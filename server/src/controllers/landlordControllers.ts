import { Request, Response } from "express";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { getLandlordVerificationTier } from "../lib/profileCompleteness";
import { compressProfileImage } from "../lib/imageCompression";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";
import { findConflictingProfileRole } from "../lib/roleGuard";
import { tripleNotify, resolveUserContact } from "../lib/notifications";
import { emitToOps } from "../lib/socket";
import { sendOwnershipReviewNotification, sendWelcomeEmail } from "../lib/email";

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

// ─── Get Landlord ────────────────────────────────────────────
export const getLandlord = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;

    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId },
      include: {
        properties: {
          select: { id: true, name: true, status: true },
        },
      },
    });

    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    const verificationTier = getLandlordVerificationTier(landlord);
    res.json({ ...landlord, verificationTier });
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving landlord: ${error.message}` });
  }
};

// ─── Create Landlord ─────────────────────────────────────────
export const createLandlord = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId, name, email, phoneNumber } = req.body;

    if (!req.user || req.user.id !== cognitoId) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const existing = await prisma.landlord.findUnique({
      where: { cognitoId },
    });

    if (existing) {
      res.status(400).json({ message: "Landlord already exists" });
      return;
    }

    // Cross-role exclusivity — block if this sub already holds a
    // tenant/manager profile (defense against role self-assignment).
    const conflict = await findConflictingProfileRole(cognitoId, "landlord");
    if (conflict) {
      res.status(409).json({ message: `This account is already registered as a ${conflict}.` });
      return;
    }

    const landlord = await prisma.landlord.create({
      data: { cognitoId, name, email, phoneNumber },
    });

    // Welcome email — fire-and-forget so signup never blocks on SES.
    if (landlord.email) {
      sendWelcomeEmail({ email: landlord.email, name: landlord.name, userType: "landlord" })
        .catch((err) => console.error("Welcome email error:", err.message));
    }

    res.status(201).json(landlord);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error creating landlord: ${error.message}` });
  }
};

// ─── Update Landlord ─────────────────────────────────────────
export const updateLandlord = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const { name, email, phoneNumber, profileImageUrl } = req.body;

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: { name, email, phoneNumber, profileImageUrl },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error updating landlord: ${error.message}` });
  }
};

// ─── Upload Profile Image ───────────────────────────────────
export const uploadProfileImage = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No image file provided" });
      return;
    }

    const compressed = await compressProfileImage(file.buffer);
    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `profiles/landlords/${cognitoId}-${Date.now()}.${compressed.ext}`,
        Body: compressed.data,
        ContentType: compressed.contentType,
      },
    }).done();

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: { profileImageUrl: uploadResult.Location },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error uploading profile image: ${error.message}` });
  }
};

// ─── Signature Upload / Get ─────────────────────────────────
export const uploadSignature = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const file = req.file;
    if (!file) {
      res.status(400).json({ message: "No signature file provided" });
      return;
    }
    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `signatures/landlords/${cognitoId}-${Date.now()}.png`,
        Body: file.buffer,
        ContentType: "image/png",
      },
    }).done();
    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: { signatureUrl: uploadResult.Location },
    });
    res.json({ signatureUrl: updated.signatureUrl });
  } catch (error: any) {
    res.status(500).json({ message: `Error uploading signature: ${error.message}` });
  }
};

export const getSignature = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId },
      select: { signatureUrl: true },
    });
    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }
    res.json({ signatureUrl: landlord.signatureUrl });
  } catch (error: any) {
    res.status(500).json({ message: `Error retrieving signature: ${error.message}` });
  }
};

// ─── Submit Verification Document ────────────────────────────
export const submitVerificationDoc = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No document file provided" });
      return;
    }

    const landlord = await prisma.landlord.findUnique({ where: { cognitoId } });
    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    if (landlord.verificationStatus === "pending") {
      res.status(400).json({ message: "You already have a pending verification request" });
      return;
    }

    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `verification/landlords/${cognitoId}-${Date.now()}-${file.originalname}`,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: {
        verificationDocUrl: uploadResult.Location,
        verificationStatus: "pending",
      },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error submitting verification document: ${error.message}` });
  }
};

// ─── Get Landlord Properties ─────────────────────────────────
export const getLandlordProperties = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;

    const properties = await prisma.property.findMany({
      where: { landlordCognitoId: cognitoId },
      include: { location: true, manager: { select: { name: true, email: true } } },
    });

    res.json(properties);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving landlord properties: ${error.message}` });
  }
};

// ─── Owner visibility: per-property overview ─────────────────
// Landlords are hands-off owners (Havyn manages the property), so this is
// their read-only window into what's happening: who's renting, rent payment
// health, open maintenance, and pending applications. No actions exposed.
export const getLandlordPropertyOverview = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId, id } = req.params;
    const propertyId = Number(id);

    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      include: {
        location: true,
        manager: { select: { name: true, email: true } },
      },
    });

    if (!property || property.landlordCognitoId !== cognitoId) {
      res.status(404).json({ message: "Property not found" });
      return;
    }

    const [leases, maintenance, pendingApplications] = await Promise.all([
      prisma.lease.findMany({
        where: { propertyId },
        orderBy: { endDate: "desc" },
        take: 5,
        include: {
          tenant: { select: { name: true, email: true, phoneNumber: true } },
          payments: { orderBy: { dueDate: "desc" }, take: 6 },
        },
      }),
      prisma.maintenanceRequest.findMany({
        where: { propertyId },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { tenant: { select: { name: true } } },
      }),
      prisma.application.count({ where: { propertyId, status: "Pending" } }),
    ]);

    const now = new Date();
    const activeLease =
      leases.find((l) => l.leaseStatus === "Active" && new Date(l.endDate) >= now) ||
      leases.find((l) => new Date(l.endDate) >= now && l.leaseStatus !== "Terminated") ||
      null;
    const openMaintenance = maintenance.filter((m) =>
      ["Submitted", "Acknowledged", "InProgress"].includes(m.status)
    ).length;

    res.json({
      property,
      activeLease,
      pastLeases: leases.filter((l) => l.id !== activeLease?.id),
      maintenance,
      openMaintenance,
      pendingApplications,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving property overview: ${error.message}` });
  }
};

// ─── Assign Agent to Property (RETIRED) ──────────────────────
// Havyn is now the managing agent for every landlord property. Landlords no
// longer select or change the agent. Endpoint kept to return a clear message
// for any stale clients.
export const assignAgent = async (
  _req: Request,
  res: Response
): Promise<void> => {
  res.status(409).json({
    message:
      "Havyn manages all landlord properties. Agent selection is no longer available.",
    code: "MANAGED_BY_HAVYN",
  });
};

// ─── Remove Agent from Property ─────────────────────────────
export const removeAgent = async (
  _req: Request,
  res: Response
): Promise<void> => {
  // Self-management has been retired — Havyn is the managing agent for every
  // landlord property and cannot be removed.
  res.status(409).json({
    message:
      "Havyn manages all landlord properties. Self-management is no longer available.",
    code: "MANAGED_BY_HAVYN",
  });
};

// ─── Submit Ownership Verification ──────────────────────────
export const submitOwnershipVerification = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;
    const { propertyId, documentType } = req.body;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No document file provided" });
      return;
    }

    // Verify property belongs to this landlord
    const property = await prisma.property.findFirst({
      where: { id: Number(propertyId), landlordCognitoId },
    });

    if (!property) {
      res
        .status(404)
        .json({ message: "Property not found or not owned by you" });
      return;
    }

    // Check for existing pending verification
    const existing = await prisma.ownershipVerification.findFirst({
      where: {
        propertyId: Number(propertyId),
        landlordCognitoId,
        status: "Pending",
      },
    });

    if (existing) {
      res
        .status(409)
        .json({ message: "A pending verification already exists for this property" });
      return;
    }

    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `ownership/${landlordCognitoId}/${propertyId}-${Date.now()}-${file.originalname}`,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const verification = await prisma.ownershipVerification.create({
      data: {
        propertyId: Number(propertyId),
        landlordCognitoId,
        submittedByCognitoId: landlordCognitoId,
        submitterRole: "landlord",
        documentType: documentType as any,
        documentUrl: uploadResult.Location!,
      },
    });

    // Live-update the ownership review queue (top-level Ownership tab + ops).
    emitToOps("ownership_submitted", {
      verificationId: verification.id,
      propertyId: verification.propertyId,
    });

    res.status(201).json(verification);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error submitting ownership verification: ${error.message}` });
  }
};

// ─── Get My Ownership Verifications ─────────────────────────
export const getMyOwnershipVerifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;

    const verifications = await prisma.ownershipVerification.findMany({
      where: { landlordCognitoId },
      include: { property: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json(verifications);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching verifications: ${error.message}` });
  }
};

// ─── Review Ownership Verification (Admin) ──────────────────
export const reviewOwnershipVerification = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, reviewNotes } = req.body;
    const adminCognitoId = req.user!.id;

    const verification = await prisma.ownershipVerification.findUnique({
      where: { id: Number(id) },
    });

    if (!verification) {
      res.status(404).json({ message: "Verification not found" });
      return;
    }

    if (verification.status !== "Pending") {
      res.status(400).json({
        message: `Cannot review a verification with status "${verification.status}"`,
      });
      return;
    }

    const newStatus = action === "approve" ? "Verified" : "Rejected";

    const updated = await prisma.ownershipVerification.update({
      where: { id: Number(id) },
      data: {
        status: newStatus,
        reviewedBy: adminCognitoId,
        reviewNotes: reviewNotes || null,
        reviewedAt: new Date(),
      },
      include: { property: { select: { id: true, name: true } } },
    });

    // Approving the document clears the ownership gate on the property, allowing
    // an admin to take the listing Live. Rejecting leaves the gate closed.
    if (newStatus === "Verified") {
      await prisma.property.update({
        where: { id: updated.propertyId },
        data: { ownershipVerifiedAt: new Date() },
      });
    }

    // Live-update the ownership review queue + listing surfaces for staff.
    emitToOps("ownership_reviewed", {
      verificationId: updated.id,
      propertyId: updated.propertyId,
      status: newStatus,
    });

    // Notify whoever submitted the document (landlord or managing agent).
    const recipientId = verification.submittedByCognitoId || verification.landlordCognitoId;
    if (recipientId) {
      const userType = (verification.submitterRole === "manager" ? "manager" : "landlord") as
        | "manager"
        | "landlord";
      const contact = await resolveUserContact(recipientId);
      await tripleNotify({
        userCognitoId: recipientId,
        userType,
        type: "SystemAlert",
        title: newStatus === "Verified" ? "Ownership verified" : "Ownership document rejected",
        message:
          newStatus === "Verified"
            ? `Your ownership/authority document for "${updated.property.name}" was approved. Submit the listing for review to publish it.`
            : `Your ownership/authority document for "${updated.property.name}" was rejected${
                reviewNotes ? `: ${reviewNotes}` : ""
              }. Please re-upload a valid document.`,
        metadata: { propertyId: updated.propertyId, status: newStatus },
        socketEvent: newStatus === "Verified" ? "ownership_verified" : "ownership_rejected",
        socketData: { propertyId: updated.propertyId, status: newStatus },
        emailFn: contact?.email
          ? () =>
              sendOwnershipReviewNotification({
                email: contact.email,
                name: contact.name,
                propertyName: updated.property.name,
                approved: newStatus === "Verified",
                note: reviewNotes || undefined,
              })
          : undefined,
      });
    }

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error reviewing verification: ${error.message}` });
  }
};

// ─── Get All Ownership Verifications (Admin) ────────────────
export const getAllOwnershipVerifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status } = req.query;

    const verifications = await prisma.ownershipVerification.findMany({
      where: status ? { status: status as any } : undefined,
      include: {
        property: { select: { id: true, name: true } },
        landlord: { select: { name: true, email: true, cognitoId: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(verifications);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching verifications: ${error.message}` });
  }
};

// ─── Upload Management Agreement ─────────────────────────────
export const uploadManagementAgreement = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;
    const { propertyId } = req.body;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No document file provided" });
      return;
    }

    const property = await prisma.property.findFirst({
      where: { id: Number(propertyId), landlordCognitoId },
    });

    if (!property) {
      res
        .status(404)
        .json({ message: "Property not found or not owned by you" });
      return;
    }

    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `agreements/${landlordCognitoId}/${propertyId}-${Date.now()}-${file.originalname}`,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const updated = await prisma.property.update({
      where: { id: Number(propertyId) },
      data: { managementAgreementUrl: uploadResult.Location },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error uploading agreement: ${error.message}` });
  }
};

// ─── Landlord Analytics Dashboard ───────────────────────────
export const getLandlordAnalytics = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;

    // Earnings vs. analytics: a landlord's own money (earnings KPIs, payout
    // trend, recent payouts) is ALWAYS available — it is not a premium feature.
    // Only the deeper *analytics* (per-property performance, occupancy, market
    // benchmarking and forecasting) are tier-gated. So we never 403 here; we
    // compute the free earnings payload for everyone and attach the premium
    // sections only when the plan allows, flagging `hasAnalytics` for the client.
    const landlordSub = await prisma.landlordSubscription.findFirst({
      where: { landlordCognitoId, status: "Active" },
      select: { plan: true },
    });
    const plan = landlordSub?.plan || "Basic";
    const tierConfig = LANDLORD_SUBSCRIPTION_TIERS[plan];
    const hasAnalytics = !!tierConfig.hasAnalytics;

    // Get all landlord's properties
    const properties = await prisma.property.findMany({
      where: { landlordCognitoId, status: { notIn: ["Removed"] } },
      select: { id: true, name: true, totalUnits: true, pricePerMonth: true, status: true, propertyType: true },
    });

    const propertyIds = properties.map((p) => p.id);

    // Active leases and occupancy
    const activeLeases = await prisma.lease.findMany({
      where: {
        propertyId: { in: propertyIds },
        leaseStatus: { in: ["Active", "Signed", "TenantSigned"] },
        endDate: { gte: new Date() },
      },
      select: { propertyId: true, rent: true, unitsLeased: true, startDate: true, endDate: true },
    });

    // Compute occupancy per property
    const occupancyByProperty = properties.map((p) => {
      const leases = activeLeases.filter((l) => l.propertyId === p.id);
      const occupiedUnits = leases.reduce((sum, l) => sum + l.unitsLeased, 0);
      return {
        propertyId: p.id,
        propertyName: p.name,
        totalUnits: p.totalUnits,
        occupiedUnits: Math.min(occupiedUnits, p.totalUnits),
        occupancyRate: p.totalUnits > 0 ? Math.round((Math.min(occupiedUnits, p.totalUnits) / p.totalUnits) * 100) : 0,
        monthlyRent: p.pricePerMonth,
      };
    });

    const totalUnits = properties.reduce((sum, p) => sum + p.totalUnits, 0);
    const totalOccupied = occupancyByProperty.reduce((sum, o) => sum + o.occupiedUnits, 0);
    const overallOccupancyRate = totalUnits > 0 ? Math.round((totalOccupied / totalUnits) * 100) : 0;

    // Earnings data — monthly breakdown for last 6 months
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const payouts = await prisma.payout.findMany({
      where: {
        recipientCognitoId: landlordCognitoId,
        createdAt: { gte: sixMonthsAgo },
      },
      select: { amount: true, status: true, createdAt: true, feeType: true },
    });

    // Group payouts by month
    const monthlyEarnings: Record<string, number> = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      monthlyEarnings[key] = 0;
    }
    for (const p of payouts) {
      if (p.status === "Completed" || p.status === "Sent") {
        const key = `${p.createdAt.getFullYear()}-${String(p.createdAt.getMonth() + 1).padStart(2, "0")}`;
        if (monthlyEarnings[key] !== undefined) {
          monthlyEarnings[key] += p.amount;
        }
      }
    }

    const earningsChart = Object.entries(monthlyEarnings).map(([month, amount]) => ({
      month,
      amount: Math.round(amount),
    }));

    // Total earnings
    const totalEarnings = payouts
      .filter((p) => p.status === "Completed" || p.status === "Sent")
      .reduce((sum, p) => sum + p.amount, 0);
    const pendingEarnings = payouts
      .filter((p) => p.status === "Pending")
      .reduce((sum, p) => sum + p.amount, 0);

    // Property views (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const viewCounts = await prisma.propertyView.groupBy({
      by: ["propertyId"],
      where: {
        propertyId: { in: propertyIds },
        createdAt: { gte: thirtyDaysAgo },
      },
      _count: { id: true },
    });

    const viewsByProperty = viewCounts.reduce<Record<number, number>>((acc, v) => {
      acc[v.propertyId] = v._count.id;
      return acc;
    }, {});

    const totalViews = Object.values(viewsByProperty).reduce((sum, v) => sum + v, 0);

    // Property performance (combine occupancy + views + earnings)
    const propertyPerformance = occupancyByProperty.map((o) => ({
      ...o,
      views30d: viewsByProperty[o.propertyId] || 0,
    }));

    // Active lease count and expected monthly revenue
    const expectedMonthlyRevenue = activeLeases.reduce((sum, l) => sum + l.rent, 0);

    // ── Advanced analytics (Portfolio tier only) ──────────────
    // Market benchmarking, lease-expiry forecast and a forward revenue
    // projection — the things that differentiate Portfolio from Professional.
    let advanced: any = null;
    if (tierConfig.hasAdvancedAnalytics) {
      const propNameById = new Map(properties.map((p) => [p.id, p.name]));

      // 1. Lease-expiry forecast — active leases ending within 90 days.
      const now = new Date();
      const horizon = new Date();
      horizon.setDate(horizon.getDate() + 90);
      const leaseExpiries = activeLeases
        .filter((l) => l.endDate >= now && l.endDate <= horizon)
        .map((l) => ({
          propertyName: propNameById.get(l.propertyId) || "Property",
          endDate: l.endDate,
          rent: Math.round(l.rent),
          daysUntil: Math.max(0, Math.ceil((l.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))),
        }))
        .sort((a, b) => a.daysUntil - b.daysUntil);

      // 2. Revenue forecast — expected rent for the next 3 months, declining as
      // leases expire (a lease counts toward a month if it's still active at
      // that month's end).
      const revenueForecast: { month: string; expected: number }[] = [];
      for (let i = 0; i < 3; i++) {
        const monthEnd = new Date(now.getFullYear(), now.getMonth() + i + 1, 0);
        const expected = activeLeases
          .filter((l) => l.endDate >= monthEnd)
          .reduce((sum, l) => sum + l.rent, 0);
        revenueForecast.push({
          month: monthEnd.toLocaleDateString("en-NG", { month: "short" }),
          expected: Math.round(expected),
        });
      }

      // 3. Market benchmark — your avg rent per property type vs the live-market
      // average for the same type.
      const marketAvgRows = await prisma.property.groupBy({
        by: ["propertyType"],
        where: { status: "Live" },
        _avg: { pricePerMonth: true },
      });
      const marketAvgByType = new Map(marketAvgRows.map((r) => [r.propertyType, r._avg.pricePerMonth || 0]));
      const yourByType = new Map<string, { sum: number; count: number }>();
      for (const p of properties) {
        const cur = yourByType.get(p.propertyType) || { sum: 0, count: 0 };
        cur.sum += p.pricePerMonth;
        cur.count += 1;
        yourByType.set(p.propertyType, cur);
      }
      const marketBenchmark = Array.from(yourByType.entries()).map(([type, v]) => {
        const yourAvg = Math.round(v.sum / v.count);
        const marketAvg = Math.round(marketAvgByType.get(type as any) || 0);
        const deltaPct = marketAvg > 0 ? Math.round(((yourAvg - marketAvg) / marketAvg) * 100) : 0;
        return { type, yourAvg, marketAvg, deltaPct, propertyCount: v.count };
      });

      advanced = { leaseExpiries, revenueForecast, marketBenchmark };
    }

    res.json({
      hasAnalytics,
      summary: {
        totalProperties: properties.length,
        liveProperties: properties.filter((p) => p.status === "Live").length,
        totalUnits,
        totalOccupied,
        overallOccupancyRate,
        activeLeaseCount: activeLeases.length,
        expectedMonthlyRevenue: Math.round(expectedMonthlyRevenue),
        totalEarnings: Math.round(totalEarnings),
        pendingEarnings: Math.round(pendingEarnings),
        totalViews30d: totalViews,
      },
      // Free: a landlord's own earnings over time.
      earningsChart,
      // Premium: deeper per-property performance + advanced insights are
      // withheld on plans without analytics (advanced is already tier-gated).
      propertyPerformance: hasAnalytics ? propertyPerformance : [],
      advanced,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching analytics: ${error.message}` });
  }
};
