import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { HAVYN_AGENT_COGNITO_ID } from "../lib/havynAgent";
import { autoCountersignHavynLease } from "../lib/havynLeaseSigning";
import { safeRecordAudit } from "../lib/audit";
import {
  reviewLeaseTermination,
  releaseLeaseUnit,
  getLeasePayments,
} from "./leaseControllers";
import { downloadLeasePdf } from "./leasePdfControllers";
import { processRenewal } from "./leaseRenewalControllers";

// ─── HAVYN OPS CONSOLE ──────────────────────────────────────
// Operational endpoints for Havyn staff (PropertyOps role) acting as the
// managing agent. Everything here is scoped to properties Havyn manages
// (managerCognitoId = HAVYN_AGENT). Approve/deny reuses the existing
// /applications/:id/status endpoint (admins are already authorized there).
//
// Every list endpoint is paginated and returns { data, total, page, pageSize }
// so the console scales to the whole platform's workload across many landlords.

const HAVYN = HAVYN_AGENT_COGNITO_ID;
const MANAGED = { managerCognitoId: HAVYN } as const;

const OPEN_MAINTENANCE = ["Submitted", "Acknowledged", "InProgress"] as const;
const ACTIVE_LEASE_STATUSES = ["Pending", "TenantSigned", "Signed", "Active"] as const;
const LIVE_BOOKING_STATUSES = ["Pending", "Confirmed", "CheckedIn"] as const;

/** Parse ?page & ?pageSize into prisma skip/take (1-based page, capped size). */
function paging(req: Request): { page: number; pageSize: number; skip: number; take: number } {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize ?? "20"), 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** Case-insensitive contains, or undefined when the query string is empty. */
function search(req: Request): string | undefined {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  return q.length ? q : undefined;
}

function intParam(v: unknown): number | undefined {
  if (v == null) return undefined;
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? n : undefined;
}

// ─── OPS PORTFOLIO ASSIGNMENT ───────────────────────────────
// requirePropertyOps stashes the loaded admin row on req.admin.
function requesterRole(req: Request): string | undefined {
  return (req as Request & { admin?: { role?: string } }).admin?.role;
}
function requesterAdminId(req: Request): number | undefined {
  return (req as Request & { admin?: { id?: number } }).admin?.id;
}
// Identity of the ops admin authorising an action, recorded onto the lease
// row when they trigger a Havyn countersign (single or bulk).
function requesterActor(req: Request): { name?: string; ip?: string } {
  const admin = (req as Request & { admin?: { name?: string; email?: string } }).admin;
  const ip = (req.headers["x-forwarded-for"] as string) || req.socket?.remoteAddress || undefined;
  return { name: admin?.name || admin?.email, ip };
}

// Admins that can own a landlord book / be auto-routed to.
const ASSIGNABLE_OPS_ROLES = ["PropertyOps", "Admin"] as const;

/**
 * Property `where` fragment scoping the Havyn-managed portfolio to the
 * requester's ops assignment. A PropertyOps agent sees ONLY their assigned
 * book — the landlords explicitly assigned to them — for clean accountability.
 * The unassigned pool (and landlord-less properties) is an admin triage
 * concern, not something an ops agent self-serves from. SuperAdmin/Admin see
 * everything, optionally narrowed by ?assignment=mine|unassigned or
 * ?opsAgentId=. The assignment predicate is nested under AND so it never
 * clobbers a sibling search OR.
 */
function managedScope(req: Request): any {
  const base: any = { ...MANAGED };
  const role = requesterRole(req);
  const adminId = requesterAdminId(req);
  const assignment = typeof req.query.assignment === "string" ? req.query.assignment : undefined;
  const opsAgentId = intParam(req.query.opsAgentId);

  const assignedTo = (id: number) => ({ landlord: { is: { assignedOpsAgentId: id } } });
  const unassigned = {
    OR: [{ landlordCognitoId: null }, { landlord: { is: { assignedOpsAgentId: null } } }],
  };

  if (role === "PropertyOps") {
    // Strictly the agent's own book — no unassigned/landlord-less pool.
    base.AND = [assignedTo(adminId ?? -1)];
    return base;
  }
  if (assignment === "unassigned") base.AND = [unassigned];
  else if (assignment === "mine" && adminId) base.AND = [assignedTo(adminId)];
  else if (opsAgentId) base.AND = [assignedTo(opsAgentId)];
  return base;
}

/** Landlord `where` fragment for the same assignment scope (landlord entity). */
function landlordScope(req: Request): any {
  const role = requesterRole(req);
  const adminId = requesterAdminId(req);
  const assignment = typeof req.query.assignment === "string" ? req.query.assignment : undefined;
  const opsAgentId = intParam(req.query.opsAgentId);
  if (role === "PropertyOps") {
    // Strictly the agent's own book.
    return { assignedOpsAgentId: adminId ?? -1 };
  }
  if (assignment === "unassigned") return { assignedOpsAgentId: null };
  if (assignment === "mine" && adminId) return { assignedOpsAgentId: adminId };
  if (opsAgentId) return { assignedOpsAgentId: opsAgentId };
  return {};
}

/** Least-loaded assignable ops agent (fewest landlords), for auto-routing. */
async function pickLeastLoadedOpsAgent(): Promise<number | null> {
  const agents = await prisma.admin.findMany({
    where: { isActive: true, role: { in: ASSIGNABLE_OPS_ROLES as unknown as any } },
    select: { id: true, _count: { select: { opsAssignedLandlords: true } } },
  });
  if (agents.length === 0) return null;
  agents.sort((a, b) => a._count.opsAssignedLandlords - b._count.opsAssignedLandlords);
  return agents[0].id;
}

/**
 * GET /ops/applications?status=&propertyId=&q=&page=&pageSize=
 * Applications on Havyn-managed properties, with affordability/concurrency
 * signals so ops can make an informed decision.
 */
export const getOpsApplications = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);
    const propertyId = intParam(req.query.propertyId);

    const where: any = { property: { is: managedScope(req) } };
    if (typeof req.query.status === "string") where.status = req.query.status;
    if (propertyId) where.propertyId = propertyId;
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { property: { is: { name: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [total, applications] = await Promise.all([
      prisma.application.count({ where }),
      prisma.application.findMany({
        where,
        orderBy: { applicationDate: "desc" },
        skip,
        take,
        include: {
          property: { include: { location: true, landlord: { select: { name: true } } } },
          tenant: { select: { name: true, email: true, phoneNumber: true, rentScore: true } },
        },
      }),
    ]);

    // Concurrency + affordability signals (tenants may rent multiple properties).
    const withSignals = await Promise.all(
      applications.map(async (app) => {
        const activeLeases = await prisma.lease.findMany({
          where: {
            tenantCognitoId: app.tenantCognitoId,
            endDate: { gte: new Date() },
            leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
          },
          select: { rent: true },
        });
        const existingMonthly = activeLeases.reduce((s, l) => s + (l.rent || 0), 0);
        const thisRent = app.property.pricePerMonth * (app.unitsRequested || 1);
        const incomeLow = app.monthlyIncome ? parseInt(app.monthlyIncome.split("-")[0], 10) || 0 : 0;
        const totalMonthly = existingMonthly + thisRent;
        const rentBurden = incomeLow > 0 ? totalMonthly / incomeLow : null;
        return {
          ...app,
          tenantConcurrency: {
            activeLeaseCount: activeLeases.length,
            existingMonthlyCommitment: Math.round(existingMonthly),
            totalMonthlyCommitment: Math.round(totalMonthly),
            rentBurdenPct: rentBurden !== null ? Math.round(rentBurden * 100) : null,
            affordabilityFlag: rentBurden !== null && rentBurden > 0.45,
            concurrencyFlag: activeLeases.length >= 3,
          },
        };
      })
    );

    res.json({ data: withSignals, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops applications: ${error.message}` });
  }
};

/**
 * GET /ops/leases?status=&propertyId=&q=&page=&pageSize=
 * Leases on Havyn-managed properties (oversight; most auto-countersign on
 * tenant signature).
 */
export const getOpsLeases = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);
    const propertyId = intParam(req.query.propertyId);

    const where: any = { property: { is: managedScope(req) } };
    if (typeof req.query.status === "string") where.leaseStatus = req.query.status;
    if (propertyId) where.propertyId = propertyId;
    if (q) {
      where.OR = [
        { property: { is: { name: { contains: q, mode: "insensitive" } } } },
        { tenant: { is: { name: { contains: q, mode: "insensitive" } } } },
        { tenant: { is: { email: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [total, leases] = await Promise.all([
      prisma.lease.count({ where }),
      prisma.lease.findMany({
        where,
        orderBy: { id: "desc" },
        skip,
        take,
        include: {
          property: {
            select: {
              id: true,
              name: true,
              location: { select: { address: true, city: true } },
              landlord: { select: { name: true } },
            },
          },
          tenant: { select: { name: true, email: true, phoneNumber: true } },
          occupiedUnits: { select: { id: true, label: true }, orderBy: { label: "asc" } },
        },
      }),
    ]);
    res.json({ data: leases, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops leases: ${error.message}` });
  }
};

/**
 * POST /ops/leases/:id/countersign
 * Manual fallback: countersign a Havyn-managed lease that's still TenantSigned
 * (e.g. created before auto-countersign, or where it didn't fire).
 */
export const opsCountersignLease = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    // Scope to the requester's assigned book (PropertyOps) / the managed
    // portfolio (Admin/SuperAdmin) — not just "any Havyn lease".
    if (!(await leaseInOpsScope(req, id))) {
      res.status(404).json({ message: "Havyn-managed lease not found in your portfolio" });
      return;
    }
    const acted = await autoCountersignHavynLease(id, requesterActor(req));
    if (!acted) {
      res.status(400).json({ message: "Lease is not awaiting Havyn co-signature" });
      return;
    }
    await safeRecordAudit({
      action: "lease.countersigned",
      entityType: "Lease",
      entityId: id,
      after: { leaseStatus: "Active", signedBy: "Havyn (ops)", authorisedBy: requesterActor(req).name },
    });
    res.json({ message: "Lease countersigned and activated", leaseId: id });
  } catch (error: any) {
    res.status(500).json({ message: `Error countersigning lease: ${error.message}` });
  }
};

// ─── SCOPED LEASE ACTIONS ───────────────────────────────────
// The ops console performs lease lifecycle actions (terminate-review,
// release-unit, PDF, payments) through these wrappers rather than the generic
// /leases endpoints, so a PropertyOps agent can only act within their assigned
// book. Each wrapper proves the lease is inside `managedScope(req)` — which for
// PropertyOps is exactly their assigned landlords — then delegates to the
// shared lease controller (which already enforces the admin/Havyn-managed
// invariants and writes the audit entry).

/** True if `leaseId` is a Havyn-managed lease within the requester's ops scope. */
async function leaseInOpsScope(req: Request, leaseId: number): Promise<boolean> {
  if (!Number.isFinite(leaseId)) return false;
  const found = await prisma.lease.findFirst({
    where: { id: leaseId, property: { is: managedScope(req) } },
    select: { id: true },
  });
  return !!found;
}

/** PUT /ops/leases/:id/terminate-review */
export const opsReviewLeaseTermination = async (req: Request, res: Response): Promise<void> => {
  if (!(await leaseInOpsScope(req, Number(req.params.id)))) {
    res.status(404).json({ message: "Lease not found in your portfolio" });
    return;
  }
  return reviewLeaseTermination(req, res);
};

/** POST /ops/leases/:id/release-unit */
export const opsReleaseLeaseUnit = async (req: Request, res: Response): Promise<void> => {
  if (!(await leaseInOpsScope(req, Number(req.params.id)))) {
    res.status(404).json({ message: "Lease not found in your portfolio" });
    return;
  }
  return releaseLeaseUnit(req, res);
};

/** GET /ops/leases/:id/pdf */
export const opsDownloadLeasePdf = async (req: Request, res: Response): Promise<void> => {
  if (!(await leaseInOpsScope(req, Number(req.params.id)))) {
    res.status(404).json({ message: "Lease not found in your portfolio" });
    return;
  }
  return downloadLeasePdf(req, res);
};

/** GET /ops/leases/:id/payments */
export const opsGetLeasePayments = async (req: Request, res: Response): Promise<void> => {
  if (!(await leaseInOpsScope(req, Number(req.params.id)))) {
    res.status(404).json({ message: "Lease not found in your portfolio" });
    return;
  }
  return getLeasePayments(req, res);
};

/**
 * GET /ops/renewals?propertyId=&q=&page=&pageSize=
 * Pending lease-renewal requests on Havyn-managed properties. Tenants request
 * renewals against the lease; for Havyn-managed properties there is no human
 * manager inbox, so this queue is where they get processed. Approve/reject
 * reuses processRenewal (admin-allowed) via PUT /ops/renewals/:id.
 */
export const getOpsRenewals = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);
    const propertyId = intParam(req.query.propertyId);

    const where: any = { property: { is: managedScope(req) }, renewalStatus: "Requested" };
    if (propertyId) where.propertyId = propertyId;
    if (q) {
      where.OR = [
        { property: { is: { name: { contains: q, mode: "insensitive" } } } },
        { tenant: { is: { name: { contains: q, mode: "insensitive" } } } },
        { tenant: { is: { email: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [total, leases] = await Promise.all([
      prisma.lease.count({ where }),
      prisma.lease.findMany({
        where,
        // Soonest-expiring first: those tenants are closest to losing housing.
        orderBy: { endDate: "asc" },
        skip,
        take,
        include: {
          property: { select: { id: true, name: true, paymentFrequency: true } },
          tenant: { select: { name: true, email: true, phoneNumber: true } },
        },
      }),
    ]);
    res.json({ data: leases, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops renewals: ${error.message}` });
  }
};

/**
 * GET /ops/maintenance?status=&propertyId=&q=&page=&pageSize=
 * Maintenance requests on Havyn-managed properties. Status updates reuse the
 * existing /ops/maintenance/:id endpoint (updateMaintenanceStatus, admin-allowed).
 */
export const getOpsMaintenance = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);
    const propertyId = intParam(req.query.propertyId);

    const where: any = { property: { is: managedScope(req) } };
    if (typeof req.query.status === "string") where.status = req.query.status;
    if (propertyId) where.propertyId = propertyId;
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { property: { is: { name: { contains: q, mode: "insensitive" } } } },
        { tenant: { is: { name: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [total, requests] = await Promise.all([
      prisma.maintenanceRequest.count({ where }),
      prisma.maintenanceRequest.findMany({
        where,
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        skip,
        take,
        include: {
          property: { select: { id: true, name: true } },
          tenant: { select: { name: true, email: true } },
        },
      }),
    ]);
    res.json({ data: requests, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops maintenance: ${error.message}` });
  }
};

/**
 * GET /ops/bookings?status=&propertyId=&q=&page=&pageSize=
 * Shortlet bookings on Havyn-managed properties. Confirmation reuses the
 * existing confirm flow (admin-allowed) via /ops/bookings/:id/confirm.
 */
export const getOpsBookings = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);
    const propertyId = intParam(req.query.propertyId);

    const where: any = { property: { is: managedScope(req) } };
    if (typeof req.query.status === "string") where.status = req.query.status;
    if (propertyId) where.propertyId = propertyId;
    if (q) {
      where.OR = [
        { property: { is: { name: { contains: q, mode: "insensitive" } } } },
        { tenant: { is: { name: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [total, bookings] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        include: {
          property: { select: { id: true, name: true } },
          tenant: { select: { name: true, email: true } },
        },
      }),
    ]);
    res.json({ data: bookings, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops bookings: ${error.message}` });
  }
};

/**
 * GET /ops/properties?q=&page=&pageSize=
 * The Havyn-managed portfolio. Each property carries rollup counts so ops can
 * triage at a glance and drill into a single property's command center.
 */
export const getOpsProperties = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);
    const landlordCognitoId = typeof req.query.landlordCognitoId === "string" ? req.query.landlordCognitoId : undefined;

    const where: any = managedScope(req);
    if (landlordCognitoId) where.landlordCognitoId = landlordCognitoId;
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { location: { is: { city: { contains: q, mode: "insensitive" } } } },
        { landlord: { is: { name: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [total, properties] = await Promise.all([
      prisma.property.count({ where }),
      prisma.property.findMany({
        where,
        orderBy: { postedDate: "desc" },
        skip,
        take,
        select: {
          id: true,
          name: true,
          photoUrls: true,
          pricePerMonth: true,
          beds: true,
          baths: true,
          totalUnits: true,
          status: true,
          listingMode: true,
          location: { select: { city: true, state: true } },
          landlord: { select: { cognitoId: true, name: true } },
        },
      }),
    ]);

    const ids = properties.map((p) => p.id);
    const [apps, leases, maint] = ids.length
      ? await Promise.all([
          prisma.application.groupBy({
            by: ["propertyId"],
            where: { propertyId: { in: ids }, status: "Pending" },
            _count: true,
          }),
          prisma.lease.groupBy({
            by: ["propertyId"],
            where: { propertyId: { in: ids }, leaseStatus: "Active" },
            _count: true,
          }),
          prisma.maintenanceRequest.groupBy({
            by: ["propertyId"],
            where: { propertyId: { in: ids }, status: { in: [...OPEN_MAINTENANCE] } },
            _count: true,
          }),
        ])
      : [[], [], []];

    const countBy = (rows: { propertyId: number; _count: number }[]) =>
      Object.fromEntries(rows.map((r) => [r.propertyId, r._count]));
    const appCount = countBy(apps as any);
    const leaseCount = countBy(leases as any);
    const maintCount = countBy(maint as any);

    const data = properties.map((p) => ({
      ...p,
      stats: {
        pendingApplications: appCount[p.id] || 0,
        activeLeases: leaseCount[p.id] || 0,
        openMaintenance: maintCount[p.id] || 0,
        totalUnits: p.totalUnits,
      },
    }));

    res.json({ data, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops properties: ${error.message}` });
  }
};

/**
 * GET /ops/properties/:id
 * Per-property command center: the property, its landlord, and the live
 * operational picture (applications, leases, maintenance, bookings).
 */
export const getOpsProperty = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const property = await prisma.property.findUnique({
      where: { id },
      include: {
        location: true,
        landlord: { select: { cognitoId: true, name: true, email: true, phoneNumber: true } },
      },
    });
    if (!property || property.managerCognitoId !== HAVYN) {
      res.status(404).json({ message: "Havyn-managed property not found" });
      return;
    }

    const [applications, leases, maintenance, bookings, stats] = await Promise.all([
      prisma.application.findMany({
        where: { propertyId: id },
        orderBy: { applicationDate: "desc" },
        take: 25,
        include: { tenant: { select: { name: true, email: true, phoneNumber: true, rentScore: true } } },
      }),
      prisma.lease.findMany({
        where: { propertyId: id },
        orderBy: { id: "desc" },
        take: 25,
        include: { tenant: { select: { name: true, email: true } } },
      }),
      prisma.maintenanceRequest.findMany({
        where: { propertyId: id },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 25,
        include: { tenant: { select: { name: true, email: true } } },
      }),
      prisma.booking.findMany({
        where: { propertyId: id },
        orderBy: { createdAt: "desc" },
        take: 25,
        include: { tenant: { select: { name: true, email: true } } },
      }),
      Promise.all([
        prisma.application.count({ where: { propertyId: id, status: "Pending" } }),
        prisma.lease.count({ where: { propertyId: id, leaseStatus: "Active" } }),
        prisma.maintenanceRequest.count({ where: { propertyId: id, status: { in: [...OPEN_MAINTENANCE] } } }),
        prisma.booking.count({ where: { propertyId: id, status: { in: [...LIVE_BOOKING_STATUSES] } } }),
      ]),
    ]);

    res.json({
      property,
      applications,
      leases,
      maintenance,
      bookings,
      stats: {
        pendingApplications: stats[0],
        activeLeases: stats[1],
        openMaintenance: stats[2],
        liveBookings: stats[3],
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops property: ${error.message}` });
  }
};

/**
 * GET /ops/landlords?q=&page=&pageSize=
 * Landlords whose properties Havyn manages, each with portfolio rollups. Lets
 * ops work owner-by-owner rather than only property-by-property.
 */
export const getOpsLandlords = async (req: Request, res: Response): Promise<void> => {
  try {
    const { skip, take, page, pageSize } = paging(req);
    const q = search(req);

    const ands: any[] = [{ properties: { some: MANAGED } }];
    const scope = landlordScope(req);
    if (Object.keys(scope).length) ands.push(scope);
    if (q) {
      ands.push({
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      });
    }
    const where: any = { AND: ands };

    const [total, landlords] = await Promise.all([
      prisma.landlord.count({ where }),
      prisma.landlord.findMany({
        where,
        orderBy: { name: "asc" },
        skip,
        take,
        select: {
          cognitoId: true,
          name: true,
          email: true,
          phoneNumber: true,
          isVerified: true,
          profileImageUrl: true,
          assignedOpsAgentId: true,
          assignedOpsAgent: { select: { id: true, name: true } },
        },
      }),
    ]);

    // Per-landlord rollups (page is small, so a fan-out of counts is fine).
    const data = await Promise.all(
      landlords.map(async (l) => {
        const [managedProperties, liveListings, activeLeases, openMaintenance] = await Promise.all([
          prisma.property.count({ where: { ...MANAGED, landlordCognitoId: l.cognitoId } }),
          prisma.property.count({ where: { ...MANAGED, landlordCognitoId: l.cognitoId, status: "Live" } }),
          prisma.lease.count({ where: { leaseStatus: "Active", property: { is: { ...MANAGED, landlordCognitoId: l.cognitoId } } } }),
          prisma.maintenanceRequest.count({
            where: { status: { in: [...OPEN_MAINTENANCE] }, property: { is: { ...MANAGED, landlordCognitoId: l.cognitoId } } },
          }),
        ]);
        return { ...l, stats: { managedProperties, liveListings, activeLeases, openMaintenance } };
      })
    );

    res.json({ data, total, page, pageSize });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops landlords: ${error.message}` });
  }
};

/**
 * GET /ops/landlords/:cognitoId
 * One landlord's header + portfolio rollups. The property grid itself is loaded
 * via GET /ops/properties?landlordCognitoId=… so it reuses the portfolio shape.
 */
export const getOpsLandlord = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.params.cognitoId;
    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId },
      select: {
        cognitoId: true,
        name: true,
        email: true,
        phoneNumber: true,
        isVerified: true,
        profileImageUrl: true,
        assignedOpsAgentId: true,
        assignedOpsAgent: { select: { id: true, name: true } },
      },
    });
    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    const [managedProperties, liveListings, activeLeases, openMaintenance, pendingApplications] = await Promise.all([
      prisma.property.count({ where: { ...MANAGED, landlordCognitoId: cognitoId } }),
      prisma.property.count({ where: { ...MANAGED, landlordCognitoId: cognitoId, status: "Live" } }),
      prisma.lease.count({ where: { leaseStatus: "Active", property: { is: { ...MANAGED, landlordCognitoId: cognitoId } } } }),
      prisma.maintenanceRequest.count({
        where: { status: { in: [...OPEN_MAINTENANCE] }, property: { is: { ...MANAGED, landlordCognitoId: cognitoId } } },
      }),
      prisma.application.count({
        where: { status: "Pending", property: { is: { ...MANAGED, landlordCognitoId: cognitoId } } },
      }),
    ]);

    res.json({
      landlord,
      stats: { managedProperties, liveListings, activeLeases, openMaintenance, pendingApplications },
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops landlord: ${error.message}` });
  }
};

/**
 * GET /ops/summary — counts + SLA/aging signals for the ops overview.
 */
export const getOpsSummary = async (req: Request, res: Response): Promise<void> => {
  try {
    const scoped = managedScope(req);
    const propertyFilter = { property: { is: scoped } };
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

    const [
      pendingApps,
      managedProps,
      pendingLeases,
      openMaintenance,
      pendingBookings,
      staleApps,
      staleMaintenance,
      pendingRenewals,
    ] = await Promise.all([
      prisma.application.count({ where: { ...propertyFilter, status: "Pending" } }),
      prisma.property.count({ where: scoped }),
      prisma.lease.count({ where: { ...propertyFilter, leaseStatus: { in: ["Pending", "TenantSigned"] } } }),
      prisma.maintenanceRequest.count({
        where: { ...propertyFilter, status: { in: [...OPEN_MAINTENANCE] } },
      }),
      prisma.booking.count({ where: { ...propertyFilter, status: "Pending", paidAt: { not: null } } }),
      // Aging signals: items waiting longer than the SLA window.
      prisma.application.count({
        where: { ...propertyFilter, status: "Pending", applicationDate: { lt: dayAgo } },
      }),
      prisma.maintenanceRequest.count({
        where: { ...propertyFilter, status: { in: [...OPEN_MAINTENANCE] }, createdAt: { lt: threeDaysAgo } },
      }),
      prisma.lease.count({ where: { ...propertyFilter, renewalStatus: "Requested" } }),
    ]);

    res.json({
      pendingApplications: pendingApps,
      managedProperties: managedProps,
      leasesAwaitingSignature: pendingLeases,
      openMaintenance,
      bookingsAwaitingConfirmation: pendingBookings,
      staleApplications: staleApps,
      staleMaintenance,
      pendingRenewals,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops summary: ${error.message}` });
  }
};

// ─── PORTFOLIO ASSIGNMENT (SuperAdmin / Admin only) ─────────

/**
 * GET /ops/agents — assignable ops agents with their current landlord load, for
 * the assignment dropdown and load visibility. Admin/SuperAdmin only.
 */
export const getOpsAgents = async (_req: Request, res: Response): Promise<void> => {
  try {
    const agents = await prisma.admin.findMany({
      where: { isActive: true, role: { in: ASSIGNABLE_OPS_ROLES as unknown as any } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        _count: { select: { opsAssignedLandlords: true } },
      },
      orderBy: { name: "asc" },
    });
    res.json({
      data: agents.map((a) => ({
        id: a.id,
        name: a.name,
        email: a.email,
        role: a.role,
        assignedLandlords: a._count.opsAssignedLandlords,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops agents: ${error.message}` });
  }
};

/**
 * PUT /ops/landlords/:cognitoId/assignment — assign, reassign, or clear a
 * landlord's owning ops agent. Admin/SuperAdmin only (a PropertyOps agent can't
 * reassign their own book). body: { opsAgentId: number | null | "auto" }.
 */
export const assignOpsLandlord = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.params.cognitoId;
    const { opsAgentId } = req.body as { opsAgentId: number | null | "auto" };

    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId },
      select: { cognitoId: true, assignedOpsAgentId: true },
    });
    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    let agentId: number | null;
    if (opsAgentId === "auto") {
      agentId = await pickLeastLoadedOpsAgent();
      if (agentId === null) {
        res.status(400).json({ message: "No active ops agents available to auto-assign" });
        return;
      }
    } else if (opsAgentId === null || opsAgentId === undefined) {
      agentId = null;
    } else {
      const n = Number(opsAgentId);
      const agent = await prisma.admin.findFirst({
        where: { id: n, isActive: true, role: { in: ASSIGNABLE_OPS_ROLES as unknown as any } },
      });
      if (!agent) {
        res.status(400).json({ message: "Invalid ops agent" });
        return;
      }
      agentId = n;
    }

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: { assignedOpsAgentId: agentId },
      select: {
        cognitoId: true,
        name: true,
        assignedOpsAgentId: true,
        assignedOpsAgent: { select: { id: true, name: true } },
      },
    });

    await safeRecordAudit({
      action: "ops.landlord_assignment",
      entityType: "Landlord",
      entityId: cognitoId,
      metadata: { from: landlord.assignedOpsAgentId, to: agentId, by: requesterAdminId(req) },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error assigning landlord: ${error.message}` });
  }
};

// ─── GLOBAL OPS SEARCH ──────────────────────────────────────
/**
 * GET /ops/search?q=
 * Cross-entity jump search for the ops command bar. Returns a handful of top
 * matches across landlords, properties, tenants and leases — all constrained to
 * the requester's managed/assigned scope (same predicates as the list pages),
 * so an agent can never surface a record outside their book. Each hit carries a
 * `href` the command bar navigates to on select.
 */
export const getOpsSearch = async (req: Request, res: Response): Promise<void> => {
  try {
    const q = search(req);
    if (!q || q.length < 2) {
      res.json({ landlords: [], properties: [], tenants: [], leases: [] });
      return;
    }
    const like = { contains: q, mode: "insensitive" as const };
    const PER = 6;

    // Property + landlord scope for THIS requester (PropertyOps → own book).
    const propScope = managedScope(req);
    const llScope = landlordScope(req);

    const [landlords, properties, leases] = await Promise.all([
      prisma.landlord.findMany({
        where: {
          AND: [
            { properties: { some: MANAGED } },
            ...(Object.keys(llScope).length ? [llScope] : []),
            { OR: [{ name: like }, { email: like }] },
          ],
        },
        take: PER,
        select: { cognitoId: true, name: true, email: true },
      }),
      prisma.property.findMany({
        where: {
          AND: [propScope, { OR: [{ name: like }, { location: { is: { city: like } } }] }],
        },
        take: PER,
        select: { id: true, name: true, location: { select: { city: true } } },
      }),
      prisma.lease.findMany({
        where: {
          AND: [
            { property: { is: propScope } },
            {
              OR: [
                { tenant: { is: { name: like } } },
                { tenant: { is: { email: like } } },
                { property: { is: { name: like } } },
              ],
            },
          ],
        },
        orderBy: { id: "desc" },
        take: PER,
        select: {
          id: true,
          leaseStatus: true,
          property: { select: { id: true, name: true } },
          tenant: { select: { name: true } },
        },
      }),
    ]);

    // Tenants are surfaced via their leases on managed properties (a tenant has
    // no direct manager link), de-duplicated by cognitoId.
    const tenantLeases = await prisma.lease.findMany({
      where: {
        AND: [
          { property: { is: propScope } },
          { tenant: { is: { OR: [{ name: like }, { email: like }] } } },
        ],
      },
      orderBy: { id: "desc" },
      take: PER * 3,
      select: {
        tenantCognitoId: true,
        tenant: { select: { name: true, email: true } },
      },
    });
    const seen = new Set<string>();
    const tenants: { cognitoId: string; name: string; email: string }[] = [];
    for (const l of tenantLeases) {
      if (!l.tenant || seen.has(l.tenantCognitoId)) continue;
      seen.add(l.tenantCognitoId);
      tenants.push({ cognitoId: l.tenantCognitoId, name: l.tenant.name, email: l.tenant.email });
      if (tenants.length >= PER) break;
    }

    res.json({
      landlords: landlords.map((l) => ({
        type: "landlord",
        id: l.cognitoId,
        title: l.name,
        subtitle: l.email,
        href: `/admin/ops/landlords/${l.cognitoId}`,
      })),
      properties: properties.map((p) => ({
        type: "property",
        id: p.id,
        title: p.name,
        subtitle: p.location?.city ?? "",
        href: `/admin/ops/properties/${p.id}`,
      })),
      tenants: tenants.map((t) => ({
        type: "tenant",
        id: t.cognitoId,
        title: t.name,
        subtitle: t.email,
        // Tenants have no standalone ops page — jump to a lease search for them.
        href: `/admin/ops/leases?q=${encodeURIComponent(t.email)}`,
      })),
      leases: leases.map((l) => ({
        type: "lease",
        id: l.id,
        title: `${l.tenant?.name ?? "Lease"} · ${l.property?.name ?? ""}`,
        subtitle: l.leaseStatus,
        href: `/admin/ops/leases?q=${encodeURIComponent(l.tenant?.name ?? "")}`,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error running ops search: ${error.message}` });
  }
};

// ─── BULK ACTIONS ───────────────────────────────────────────
/** Coerce a request body `ids` field into a clean number[] (deduped, finite). */
function parseIds(body: unknown): number[] {
  const raw = (body as { ids?: unknown })?.ids;
  if (!Array.isArray(raw)) return [];
  const out = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isFinite(n)) out.add(n);
  }
  return [...out];
}

const MAX_BULK = 50;

/**
 * POST /ops/leases/bulk-countersign   body: { ids: number[] }
 * Countersign many TenantSigned leases at once. Each id is independently
 * scope-checked (an agent can only act within their book) and processed; the
 * response reports per-id success/failure so a partial batch is transparent.
 */
export const opsBulkCountersignLeases = async (req: Request, res: Response): Promise<void> => {
  try {
    const ids = parseIds(req.body).slice(0, MAX_BULK);
    if (ids.length === 0) {
      res.status(400).json({ message: "Provide a non-empty ids array." });
      return;
    }

    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];

    for (const id of ids) {
      try {
        if (!(await leaseInOpsScope(req, id))) {
          failed.push({ id, reason: "Not in your portfolio" });
          continue;
        }
        const acted = await autoCountersignHavynLease(id, requesterActor(req));
        if (!acted) {
          failed.push({ id, reason: "Not awaiting countersignature" });
          continue;
        }
        await safeRecordAudit({
          action: "ops.lease_countersigned",
          entityType: "Lease",
          entityId: id,
          metadata: { by: requesterAdminId(req), bulk: true },
        });
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message ?? "error" });
      }
    }

    res.json({ succeeded, failed, total: ids.length });
  } catch (error: any) {
    res.status(500).json({ message: `Error bulk-countersigning: ${error.message}` });
  }
};

/**
 * POST /ops/renewals/bulk   body: { ids: number[], action: "approve" | "reject" }
 * Approve or reject many pending renewal requests. Reuses the same
 * processRenewal logic per id via a synthesized request, each scope-checked.
 * Approvals use the tenant-requested renewalRent/term (no per-lease overrides in
 * bulk — those stay on the single-item flow).
 */
export const opsBulkProcessRenewals = async (req: Request, res: Response): Promise<void> => {
  try {
    const ids = parseIds(req.body).slice(0, MAX_BULK);
    const action = (req.body as { action?: string })?.action;
    if (ids.length === 0) {
      res.status(400).json({ message: "Provide a non-empty ids array." });
      return;
    }
    if (action !== "approve" && action !== "reject") {
      res.status(400).json({ message: "action must be 'approve' or 'reject'." });
      return;
    }

    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];

    for (const id of ids) {
      // Only act on a pending renewal that's inside the requester's scope.
      const lease = await prisma.lease.findFirst({
        where: { id, renewalStatus: "Requested", property: { is: managedScope(req) } },
        select: { id: true },
      });
      if (!lease) {
        failed.push({ id, reason: "Not a pending renewal in your portfolio" });
        continue;
      }
      // Delegate to processRenewal with a minimal synthetic req/res so one
      // failure can't abort the batch.
      const subReq = {
        ...req,
        params: { id: String(id) },
        body: { action },
      } as unknown as Request;
      let statusCode = 200;
      const subRes = {
        status(code: number) { statusCode = code; return this; },
        json() { return this; },
        send() { return this; },
      } as unknown as Response;
      try {
        await processRenewal(subReq, subRes);
        if (statusCode >= 200 && statusCode < 300) succeeded.push(id);
        else failed.push({ id, reason: `Rejected (status ${statusCode})` });
      } catch (e: any) {
        failed.push({ id, reason: e?.message ?? "error" });
      }
    }

    res.json({ succeeded, failed, total: ids.length });
  } catch (error: any) {
    res.status(500).json({ message: `Error bulk-processing renewals: ${error.message}` });
  }
};

// ─── OPS TEAM OVERSIGHT (SuperAdmin/Admin) ──────────────────
// Per-ops-agent accountability: who manages what, what their book earns, and
// what they've actually done. Powers compensation and workload decisions.

const LEDGER_REVENUE_TYPES = [
  "RevenueRentCommission",
  "RevenueApplicationFee",
  "RevenueLegalFee",
  "RevenueServiceFee",
  "RevenueAgencyFee",
  "RevenueBookingCommission",
  "RevenueLatePenalty",
  "RevenueListingPromotion",
  "RevenueSubscription",
] as const;

function sinceFromQuery(req: Request): { since: Date; days: number } {
  const days = Math.min(Math.max(intParam(req.query.days) ?? 30, 1), 365);
  return { since: new Date(Date.now() - days * 86_400_000), days };
}

/**
 * GET /admin/ops-agents?days=30
 * One row per ops agent (PropertyOps, or any admin holding a landlord book):
 * book size, active leases, gross rent collected in the window, Havyn ledger
 * revenue attributable to their properties, and audit-trail activity.
 */
export const getOpsAgentsOverview = async (req: Request, res: Response): Promise<void> => {
  try {
    const { since, days } = sinceFromQuery(req);

    const agents = await prisma.admin.findMany({
      where: {
        OR: [{ role: "PropertyOps" }, { opsAssignedLandlords: { some: {} } }],
      },
      select: {
        id: true,
        cognitoId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        opsAssignedLandlords: { select: { cognitoId: true } },
      },
      orderBy: { name: "asc" },
    });

    // Map every Havyn-managed property to the agent owning its landlord's book.
    const properties = await prisma.property.findMany({
      where: { ...MANAGED, landlord: { is: { assignedOpsAgentId: { not: null } } } },
      select: {
        id: true,
        landlord: { select: { assignedOpsAgentId: true } },
      },
    });
    const propToAgent = new Map<number, number>();
    for (const p of properties) {
      if (p.landlord?.assignedOpsAgentId) propToAgent.set(p.id, p.landlord.assignedOpsAgentId);
    }
    const allPropertyIds = [...propToAgent.keys()];

    const [leaseGroups, payments, ledgerGroups, auditGroups] = await Promise.all([
      allPropertyIds.length
        ? prisma.lease.groupBy({
            by: ["propertyId"],
            where: { propertyId: { in: allPropertyIds }, leaseStatus: { in: ["Active", "Signed"] } },
            _count: { _all: true },
          })
        : Promise.resolve([] as any[]),
      allPropertyIds.length
        ? prisma.payment.findMany({
            where: {
              paymentStatus: "Paid",
              paymentDate: { gte: since },
              lease: { is: { propertyId: { in: allPropertyIds } } },
            },
            select: { amountPaid: true, lease: { select: { propertyId: true } } },
          })
        : Promise.resolve([] as any[]),
      allPropertyIds.length
        ? prisma.revenueLedger.groupBy({
            by: ["propertyId"],
            where: {
              propertyId: { in: allPropertyIds },
              eventTime: { gte: since },
              type: { in: LEDGER_REVENUE_TYPES as any },
            },
            _sum: { amountKobo: true },
          })
        : Promise.resolve([] as any[]),
      prisma.auditLog.groupBy({
        by: ["actorId"],
        where: {
          actorId: { in: agents.map((a) => a.cognitoId) },
          eventTime: { gte: since },
        },
        _count: { _all: true },
        _max: { eventTime: true },
      }),
    ]);

    const leasesByProp = new Map(leaseGroups.map((g: any) => [g.propertyId, g._count._all]));
    const ledgerByProp = new Map(
      ledgerGroups.map((g: any) => [g.propertyId, Number(g._sum.amountKobo ?? 0n)])
    );
    const auditByActor = new Map(
      auditGroups.map((g: any) => [g.actorId, { count: g._count._all, last: g._max.eventTime }])
    );

    const grossByAgent = new Map<number, number>();
    for (const pay of payments) {
      const agentId = propToAgent.get(pay.lease.propertyId);
      if (agentId) grossByAgent.set(agentId, (grossByAgent.get(agentId) ?? 0) + (pay.amountPaid || 0));
    }

    const rows = agents.map((a) => {
      const propIds = [...propToAgent.entries()].filter(([, agentId]) => agentId === a.id).map(([pid]) => pid);
      const activeLeases = propIds.reduce((sum, pid) => sum + (Number(leasesByProp.get(pid)) || 0), 0);
      const havynRevenueKobo = propIds.reduce((sum, pid) => sum + (ledgerByProp.get(pid) ?? 0), 0);
      const audit = auditByActor.get(a.cognitoId);
      return {
        id: a.id,
        name: a.name,
        email: a.email,
        role: a.role,
        isActive: a.isActive,
        since: a.createdAt,
        landlords: a.opsAssignedLandlords.length,
        properties: propIds.length,
        activeLeases,
        grossRentNaira: Math.round(grossByAgent.get(a.id) ?? 0),
        havynRevenueNaira: Math.round(havynRevenueKobo / 100),
        actions: audit?.count ?? 0,
        lastActionAt: audit?.last ?? null,
      };
    });

    res.json({ days, agents: rows });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops agents overview: ${error.message}` });
  }
};

/**
 * GET /admin/ops-agents/:id?days=30
 * Full accountability view for one ops agent: their landlord book with
 * per-landlord property counts, revenue by ledger type, top properties by
 * revenue, open queue counts, and their recent audit trail.
 */
export const getOpsAgentDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const { since, days } = sinceFromQuery(req);

    const agent = await prisma.admin.findUnique({
      where: { id },
      select: {
        id: true,
        cognitoId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        opsAssignedLandlords: { select: { cognitoId: true, name: true, email: true } },
      },
    });
    if (!agent) {
      res.status(404).json({ message: "Ops agent not found" });
      return;
    }

    const properties = await prisma.property.findMany({
      where: {
        ...MANAGED,
        landlord: { is: { assignedOpsAgentId: id } },
      },
      select: {
        id: true,
        name: true,
        status: true,
        landlordCognitoId: true,
        location: { select: { city: true } },
      },
      orderBy: { id: "desc" },
    });
    const propertyIds = properties.map((p) => p.id);

    const [leaseGroups, revenueByType, revenueByProperty, payments, pendingCountersign, openMaintenance, pendingRenewals, auditTrail] =
      await Promise.all([
        propertyIds.length
          ? prisma.lease.groupBy({
              by: ["propertyId"],
              where: { propertyId: { in: propertyIds }, leaseStatus: { in: ["Active", "Signed"] } },
              _count: { _all: true },
            })
          : Promise.resolve([] as any[]),
        propertyIds.length
          ? prisma.revenueLedger.groupBy({
              by: ["type"],
              where: {
                propertyId: { in: propertyIds },
                eventTime: { gte: since },
                type: { in: LEDGER_REVENUE_TYPES as any },
              },
              _sum: { amountKobo: true },
            })
          : Promise.resolve([] as any[]),
        propertyIds.length
          ? prisma.revenueLedger.groupBy({
              by: ["propertyId"],
              where: {
                propertyId: { in: propertyIds },
                eventTime: { gte: since },
                type: { in: LEDGER_REVENUE_TYPES as any },
              },
              _sum: { amountKobo: true },
            })
          : Promise.resolve([] as any[]),
        propertyIds.length
          ? prisma.payment.findMany({
              where: {
                paymentStatus: "Paid",
                paymentDate: { gte: since },
                lease: { is: { propertyId: { in: propertyIds } } },
              },
              select: { amountPaid: true, lease: { select: { propertyId: true } } },
            })
          : Promise.resolve([] as any[]),
        propertyIds.length
          ? prisma.lease.count({ where: { propertyId: { in: propertyIds }, leaseStatus: "TenantSigned" } })
          : Promise.resolve(0),
        propertyIds.length
          ? prisma.maintenanceRequest.count({
              where: { propertyId: { in: propertyIds }, status: { in: [...OPEN_MAINTENANCE] } },
            })
          : Promise.resolve(0),
        propertyIds.length
          ? prisma.lease.count({ where: { propertyId: { in: propertyIds }, renewalStatus: "Requested" } })
          : Promise.resolve(0),
        prisma.auditLog.findMany({
          where: { actorId: agent.cognitoId },
          orderBy: { eventTime: "desc" },
          take: 50,
          select: {
            eventTime: true,
            action: true,
            entityType: true,
            entityId: true,
            metadata: true,
          },
        }),
      ]);

    const leasesByProp = new Map(leaseGroups.map((g: any) => [g.propertyId, g._count._all]));
    const revByProp = new Map(
      revenueByProperty.map((g: any) => [g.propertyId, Number(g._sum.amountKobo ?? 0n)])
    );
    const grossRent = payments.reduce((sum: number, p: any) => sum + (p.amountPaid || 0), 0);

    const landlordPropCounts = new Map<string, number>();
    for (const p of properties) {
      if (p.landlordCognitoId) {
        landlordPropCounts.set(p.landlordCognitoId, (landlordPropCounts.get(p.landlordCognitoId) ?? 0) + 1);
      }
    }

    res.json({
      days,
      agent: {
        id: agent.id,
        name: agent.name,
        email: agent.email,
        role: agent.role,
        isActive: agent.isActive,
        since: agent.createdAt,
      },
      landlords: agent.opsAssignedLandlords.map((l) => ({
        ...l,
        properties: landlordPropCounts.get(l.cognitoId) ?? 0,
      })),
      properties: properties.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        city: p.location?.city ?? null,
        activeLeases: Number(leasesByProp.get(p.id)) || 0,
        revenueNaira: Math.round((revByProp.get(p.id) ?? 0) / 100),
      })),
      revenue: {
        grossRentNaira: Math.round(grossRent),
        havynRevenueNaira: Math.round(
          revenueByType.reduce((sum: number, g: any) => sum + Number(g._sum.amountKobo ?? 0n), 0) / 100
        ),
        byType: revenueByType.map((g: any) => ({
          type: g.type,
          amountNaira: Math.round(Number(g._sum.amountKobo ?? 0n) / 100),
        })),
      },
      queues: {
        awaitingCountersign: pendingCountersign,
        openMaintenance,
        pendingRenewals,
      },
      recentActivity: auditTrail.map((a) => ({
        eventTime: a.eventTime,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        metadata: a.metadata,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching ops agent detail: ${error.message}` });
  }
};
