import { Request, Response } from "express";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { isTenantProfileComplete, isManagerProfileComplete } from "../lib/profileCompleteness";
import { emitToUser } from "../lib/socket";
import { sendVerificationApproved, sendVerificationRejected } from "../lib/email";
import { recordAudit } from "../lib/audit";
import { koboToNaira } from "../lib/revenueLedger";

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

// ─── Admin Profile ───

export const getAdmin = async (req: Request, res: Response): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const admin = await prisma.admin.findUnique({
      where: { cognitoId },
    });

    if (!admin) {
      res.status(404).json({ message: "Admin not found" });
      return;
    }

    res.json(admin);
  } catch (error: any) {
    res.status(500).json({ message: `Error retrieving admin: ${error.message}` });
  }
};

// ─── Listing Moderation ───

export const getPendingListings = async (req: Request, res: Response): Promise<void> => {
  try {
    const listings = await prisma.property.findMany({
      where: { status: "PendingReview" },
      include: {
        location: true,
        manager: true,
      },
      orderBy: { postedDate: "desc" },
    });

    res.json(listings);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching pending listings: ${error.message}` });
  }
};

export const getAllListings = async (req: Request, res: Response): Promise<void> => {
  try {
    const { status, search, page = "1", limit = "20" } = req.query;

    const where: any = {};
    if (status && status !== "all") {
      where.status = status;
    }
    if (search && typeof search === "string" && search.trim().length > 0) {
      const term = search.trim();
      where.OR = [
        { name: { contains: term, mode: "insensitive" } },
        { manager: { is: { name: { contains: term, mode: "insensitive" } } } },
        { location: { is: { city: { contains: term, mode: "insensitive" } } } },
        { location: { is: { address: { contains: term, mode: "insensitive" } } } },
        { location: { is: { state: { contains: term, mode: "insensitive" } } } },
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [listings, total] = await Promise.all([
      prisma.property.findMany({
        where,
        include: {
          location: true,
          manager: true,
        },
        orderBy: { postedDate: "desc" },
        skip,
        take: Number(limit),
      }),
      prisma.property.count({ where }),
    ]);

    res.json({
      listings,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching listings: ${error.message}` });
  }
};

export const approveListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const adminId = req.user?.id;

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });

    // Gate: a listing may only go Live once an ownership/authority document has
    // been verified for it. Approving the listing without that check would
    // defeat the whole point of the document step.
    const existing = await prisma.property.findUnique({
      where: { id: Number(id) },
      select: { ownershipVerifiedAt: true },
    });
    if (!existing) {
      res.status(404).json({ message: "Property not found" });
      return;
    }
    if (!existing.ownershipVerifiedAt) {
      const verifiedDoc = await prisma.ownershipVerification.findFirst({
        where: { propertyId: Number(id), status: "Verified" },
      });
      if (!verifiedDoc) {
        res.status(400).json({
          code: "ownership_not_verified",
          message:
            "Approve an ownership/authority document for this property before making the listing Live.",
        });
        return;
      }
    }

    const property = await prisma.property.update({
      where: { id: Number(id) },
      data: {
        status: "Live",
        verifiedAt: new Date(),
        verifiedBy: admin?.id,
      },
    });

    // Log admin action
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "approved_listing",
          targetType: "property",
          targetId: String(id),
        },
      });
    }

    res.json(property);
  } catch (error: any) {
    res.status(500).json({ message: `Error approving listing: ${error.message}` });
  }
};

export const rejectListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const adminId = req.user?.id;

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });

    const property = await prisma.property.update({
      where: { id: Number(id) },
      data: {
        status: "Rejected",
        rejectionReason: reason,
      },
    });

    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "rejected_listing",
          targetType: "property",
          targetId: String(id),
          reason,
        },
      });
    }

    res.json(property);
  } catch (error: any) {
    res.status(500).json({ message: `Error rejecting listing: ${error.message}` });
  }
};

export const setListingVerified = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { verified } = req.body as { verified: boolean };
    const adminId = req.user?.id;

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });

    const property = await prisma.property.update({
      where: { id: Number(id) },
      data: {
        verifiedAt: verified ? new Date() : null,
        verifiedBy: verified ? admin?.id ?? null : null,
      },
    });

    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: verified ? "verified_listing" : "unverified_listing",
          targetType: "property",
          targetId: String(id),
        },
      });
    }

    res.json(property);
  } catch (error: any) {
    res.status(500).json({ message: `Error updating verification: ${error.message}` });
  }
};

export const suspendListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const adminId = req.user?.id;

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });

    const property = await prisma.property.update({
      where: { id: Number(id) },
      data: { status: "Suspended" },
    });

    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "suspended_listing",
          targetType: "property",
          targetId: String(id),
          reason,
        },
      });
    }

    res.json(property);
  } catch (error: any) {
    res.status(500).json({ message: `Error suspending listing: ${error.message}` });
  }
};

// ─── User Management ───

export const getAllUsers = async (req: Request, res: Response): Promise<void> => {
  try {
    const { type, search, page = "1", limit = "20" } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    let tenants: any[] = [];
    let managers: any[] = [];
    let landlords: any[] = [];
    let totalTenants = 0;
    let totalManagers = 0;
    let totalLandlords = 0;

    const searchFilter = search
      ? {
          OR: [
            { name: { contains: String(search), mode: "insensitive" as const } },
            { email: { contains: String(search), mode: "insensitive" as const } },
          ],
        }
      : {};

    if (!type || type === "tenant") {
      [tenants, totalTenants] = await Promise.all([
        prisma.tenant.findMany({
          where: searchFilter,
          skip: type === "tenant" ? skip : 0,
          take: type === "tenant" ? Number(limit) : 10,
          orderBy: { createdAt: "desc" },
        }),
        prisma.tenant.count({ where: searchFilter }),
      ]);
    }

    if (!type || type === "manager") {
      [managers, totalManagers] = await Promise.all([
        prisma.manager.findMany({
          where: searchFilter,
          skip: type === "manager" ? skip : 0,
          take: type === "manager" ? Number(limit) : 10,
          orderBy: { createdAt: "desc" },
        }),
        prisma.manager.count({ where: searchFilter }),
      ]);
    }

    if (!type || type === "landlord") {
      [landlords, totalLandlords] = await Promise.all([
        prisma.landlord.findMany({
          where: searchFilter,
          skip: type === "landlord" ? skip : 0,
          take: type === "landlord" ? Number(limit) : 10,
          orderBy: { createdAt: "desc" },
          include: {
            properties: { select: { id: true } },
            subscriptions: { where: { status: "Active" }, take: 1 },
          },
        }),
        prisma.landlord.count({ where: searchFilter }),
      ]);
    }

    res.json({
      tenants: tenants.map((t) => ({ ...t, userType: "tenant" })),
      managers: managers.map((m) => ({ ...m, userType: "manager" })),
      landlords: landlords.map((l) => ({
        ...l,
        userType: "landlord",
        propertyCount: l.properties?.length ?? 0,
        activeSubscription: l.subscriptions?.[0] ?? null,
      })),
      total: totalTenants + totalManagers + totalLandlords,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching users: ${error.message}` });
  }
};

export const getUserDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const { cognitoId } = req.params;

    // Try tenant first
    const tenant = await prisma.tenant.findUnique({
      where: { cognitoId },
      include: {
        properties: { include: { location: true } },
        applications: { include: { property: true } },
        leases: { include: { property: true } },
      },
    });

    if (tenant) {
      res.json({ ...tenant, userType: "tenant" });
      return;
    }

    // Try manager
    const manager = await prisma.manager.findUnique({
      where: { cognitoId },
      include: {
        managedProperties: { include: { location: true } },
      },
    });

    if (manager) {
      res.json({ ...manager, userType: "manager" });
      return;
    }

    res.status(404).json({ message: "User not found" });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching user: ${error.message}` });
  }
};

// ─── Reports ───

export const getReports = async (req: Request, res: Response): Promise<void> => {
  try {
    const { status, page = "1", limit = "20" } = req.query;

    const where: any = {};
    if (status && status !== "all") {
      where.status = status;
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [reports, total] = await Promise.all([
      prisma.report.findMany({
        where,
        include: {
          property: { include: { location: true } },
          assignedAdmin: true,
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: Number(limit),
      }),
      prisma.report.count({ where }),
    ]);

    res.json({
      reports,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching reports: ${error.message}` });
  }
};

export const resolveReport = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { resolution } = req.body;
    const adminId = req.user?.id;

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });

    const report = await prisma.report.update({
      where: { id: Number(id) },
      data: {
        status: "Resolved",
        resolution,
        resolvedAt: new Date(),
        assignedAdminId: admin?.id,
      },
    });

    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "resolved_report",
          targetType: "report",
          targetId: String(id),
          reason: resolution,
        },
      });
    }

    res.json(report);
  } catch (error: any) {
    res.status(500).json({ message: `Error resolving report: ${error.message}` });
  }
};

export const dismissReport = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const adminId = req.user?.id;

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });

    const report = await prisma.report.update({
      where: { id: Number(id) },
      data: {
        status: "Dismissed",
        resolution: reason,
        resolvedAt: new Date(),
      },
    });

    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "dismissed_report",
          targetType: "report",
          targetId: String(id),
          reason,
        },
      });
    }

    res.json(report);
  } catch (error: any) {
    res.status(500).json({ message: `Error dismissing report: ${error.message}` });
  }
};

// ─── User-facing Report Submission ───

export const createReport = async (req: Request, res: Response): Promise<void> => {
  try {
    const { category, description, propertyId, reportedUserId } = req.body;
    const reporterUserId = req.user?.id;

    if (!reporterUserId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const report = await prisma.report.create({
      data: {
        category,
        description,
        propertyId: propertyId ? Number(propertyId) : null,
        reportedUserId,
        reporterUserId,
      },
    });

    // Auto-escalate: if this property has 3+ reports, suspend it
    if (propertyId) {
      const reportCount = await prisma.report.count({
        where: {
          propertyId: Number(propertyId),
          status: { in: ["Open", "Investigating"] },
        },
      });

      if (reportCount >= 3) {
        await prisma.property.update({
          where: { id: Number(propertyId) },
          data: { status: "Suspended" },
        });
      }
    }

    res.status(201).json(report);
  } catch (error: any) {
    res.status(500).json({ message: `Error creating report: ${error.message}` });
  }
};

// ─── User Verification ───

export const verifyUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const { userType, action, note } = req.body;
    const adminId = req.user?.id;

    if (!["tenant", "manager"].includes(userType) || !["verify", "unverify"].includes(action)) {
      res.status(400).json({ message: "Invalid userType or action" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });
    const isVerify = action === "verify";

    if (userType === "tenant") {
      const tenant = await prisma.tenant.update({
        where: { cognitoId },
        data: {
          isVerified: isVerify,
          ninVerified: isVerify,
          verificationStatus: isVerify ? "approved" : "rejected",
          verificationNote: isVerify ? null : (note || null),
          ...(isVerify ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
        },
      });
      if (admin) {
        await prisma.adminAction.create({
          data: {
            adminId: admin.id,
            action: isVerify ? "verified_user" : "unverified_user",
            targetType: "tenant",
            targetId: cognitoId,
          },
        });
      }
      emitToUser(cognitoId, "verification_update", {
        status: isVerify ? "approved" : "rejected",
        userType: "tenant",
      });
      // Send verification email
      if (isVerify) {
        sendVerificationApproved({ email: tenant.email, name: tenant.name, userType: "tenant" })
          .catch((err) => console.error("Email error:", err.message));
      } else {
        sendVerificationRejected({ email: tenant.email, name: tenant.name, userType: "tenant", note })
          .catch((err) => console.error("Email error:", err.message));
      }
      res.json({ ...tenant, userType: "tenant" });
    } else {
      const manager = await prisma.manager.update({
        where: { cognitoId },
        data: {
          isVerified: isVerify,
          verificationStatus: isVerify ? "approved" : "rejected",
          verificationNote: isVerify ? null : (note || null),
          ...(isVerify ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
        },
      });
      if (admin) {
        await prisma.adminAction.create({
          data: {
            adminId: admin.id,
            action: isVerify ? "verified_user" : "unverified_user",
            targetType: "manager",
            targetId: cognitoId,
          },
        });
      }
      emitToUser(cognitoId, "verification_update", {
        status: isVerify ? "approved" : "rejected",
        userType: "manager",
      });
      // Send verification email
      if (isVerify) {
        sendVerificationApproved({ email: manager.email, name: manager.name, userType: "manager" })
          .catch((err) => console.error("Email error:", err.message));
      } else {
        sendVerificationRejected({ email: manager.email, name: manager.name, userType: "manager", note })
          .catch((err) => console.error("Email error:", err.message));
      }
      res.json({ ...manager, userType: "manager" });
    }
  } catch (error: any) {
    res.status(500).json({ message: `Error verifying user: ${error.message}` });
  }
};

export const getPendingVerifications = async (req: Request, res: Response): Promise<void> => {
  try {
    const [tenants, managers] = await Promise.all([
      prisma.tenant.findMany({
        where: { isVerified: false },
        orderBy: { createdAt: "desc" },
      }),
      prisma.manager.findMany({
        where: { isVerified: false },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Only return users with complete profiles (ready for verification)
    const readyTenants = tenants
      .filter((t) => isTenantProfileComplete(t).complete)
      .map((t) => ({ ...t, userType: "tenant" as const }));

    const readyManagers = managers
      .filter((m) => isManagerProfileComplete(m).complete)
      .map((m) => ({ ...m, userType: "manager" as const }));

    res.json({
      tenants: readyTenants,
      managers: readyManagers,
      total: readyTenants.length + readyManagers.length,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching pending verifications: ${error.message}` });
  }
};

// ─── Batch Verification ───

export const batchVerifyUsers = async (req: Request, res: Response): Promise<void> => {
  try {
    const { users, action, note } = req.body;
    const adminId = req.user?.id;

    if (!Array.isArray(users) || users.length === 0) {
      res.status(400).json({ message: "No users provided" });
      return;
    }

    if (users.length > 50) {
      res.status(400).json({ message: "Maximum 50 users per batch" });
      return;
    }

    if (!["verify", "unverify"].includes(action)) {
      res.status(400).json({ message: "Invalid action" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });
    const isVerify = action === "verify";

    const results = await Promise.allSettled(
      users.map(async ({ cognitoId, userType }: { cognitoId: string; userType: string }) => {
        const model = userType === "tenant" ? prisma.tenant : prisma.manager;
        const updateData: any = {
          isVerified: isVerify,
          verificationStatus: isVerify ? "approved" : "rejected",
          verificationNote: isVerify ? null : (note || null),
          ...(isVerify ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
        };
        if (userType === "tenant") updateData.ninVerified = isVerify;

        const user = await (model as any).update({
          where: { cognitoId },
          data: updateData,
        });

        if (admin) {
          await prisma.adminAction.create({
            data: {
              adminId: admin.id,
              action: isVerify ? "verified_user" : "unverified_user",
              targetType: userType,
              targetId: cognitoId,
            },
          });
        }

        emitToUser(cognitoId, "verification_update", {
          status: isVerify ? "approved" : "rejected",
          userType,
        });

        if (isVerify) {
          sendVerificationApproved({ email: user.email, name: user.name, userType })
            .catch((err) => console.error("Email error:", err.message));
        } else {
          sendVerificationRejected({ email: user.email, name: user.name, userType, note })
            .catch((err) => console.error("Email error:", err.message));
        }

        return { cognitoId, success: true };
      })
    );

    const formatted = results.map((r, i) => {
      if (r.status === "fulfilled") return r.value;
      return { cognitoId: users[i].cognitoId, success: false, error: (r.reason as Error).message };
    });

    const successCount = formatted.filter((r) => r.success).length;
    const failCount = formatted.filter((r) => !r.success).length;

    res.json({ results: formatted, successCount, failCount });
  } catch (error: any) {
    res.status(500).json({ message: `Error batch verifying: ${error.message}` });
  }
};

// ─── Pending Appeals ───

export const getPendingAppeals = async (req: Request, res: Response): Promise<void> => {
  try {
    const appeals = await prisma.verificationAppeal.findMany({
      where: { status: "Pending" },
      orderBy: { createdAt: "asc" },
    });

    // Enrich with user info
    const enriched = await Promise.all(
      appeals.map(async (appeal) => {
        const model = appeal.userType === "tenant" ? prisma.tenant : prisma.manager;
        const user = await (model as any).findUnique({
          where: { cognitoId: appeal.cognitoId },
          select: { name: true, email: true, profileImageUrl: true, verificationDocUrl: true, verificationNote: true },
        });
        return { ...appeal, user };
      })
    );

    res.json(enriched);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching appeals: ${error.message}` });
  }
};

export const reviewAppeal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, note } = req.body;
    const adminId = req.user?.id;

    if (!["approve", "reject"].includes(action)) {
      res.status(400).json({ message: "Invalid action" });
      return;
    }

    const appeal = await prisma.verificationAppeal.findUnique({
      where: { id: Number(id) },
    });

    if (!appeal) {
      res.status(404).json({ message: "Appeal not found" });
      return;
    }

    if (appeal.status !== "Pending") {
      res.status(400).json({ message: "Appeal already reviewed" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });
    const isApprove = action === "approve";

    // Update appeal
    await prisma.verificationAppeal.update({
      where: { id: Number(id) },
      data: {
        status: isApprove ? "Approved" : "Rejected",
        adminNote: note || null,
        reviewedBy: admin?.id,
        reviewedAt: new Date(),
      },
    });

    // Update user verification status
    const model = appeal.userType === "tenant" ? prisma.tenant : prisma.manager;
    const updateData: any = {
      isVerified: isApprove,
      verificationStatus: isApprove ? "approved" : "rejected",
      verificationNote: isApprove ? null : (note || "Appeal rejected"),
      ...(isApprove ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
    };
    if (appeal.userType === "tenant") updateData.ninVerified = isApprove;

    const user = await (model as any).update({
      where: { cognitoId: appeal.cognitoId },
      data: updateData,
    });

    // Log admin action
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: isApprove ? "appeal_approved" : "appeal_rejected",
          targetType: appeal.userType,
          targetId: appeal.cognitoId,
          reason: note,
        },
      });
    }

    // Notifications
    emitToUser(appeal.cognitoId, "verification_update", {
      status: isApprove ? "approved" : "rejected",
      userType: appeal.userType,
    });

    if (isApprove) {
      sendVerificationApproved({ email: user.email, name: user.name, userType: appeal.userType })
        .catch((err) => console.error("Email error:", err.message));
    } else {
      sendVerificationRejected({ email: user.email, name: user.name, userType: appeal.userType, note })
        .catch((err) => console.error("Email error:", err.message));
    }

    res.json({ message: `Appeal ${isApprove ? "approved" : "rejected"}` });
  } catch (error: any) {
    res.status(500).json({ message: `Error reviewing appeal: ${error.message}` });
  }
};

// ─── Analytics Overview ───

export const getAnalyticsOverview = async (req: Request, res: Response): Promise<void> => {
  try {
    const [
      totalProperties,
      liveProperties,
      pendingReview,
      suspendedProperties,
      totalTenants,
      totalManagers,
      openReports,
      totalApplications,
      approvedApplications,
      activeLeases,
      netRevenueAgg,
      pendingPayments,
      maintenanceOpen,
    ] = await Promise.all([
      prisma.property.count(),
      prisma.property.count({ where: { status: "Live" } }),
      prisma.property.count({ where: { status: "PendingReview" } }),
      prisma.property.count({ where: { status: "Suspended" } }),
      prisma.tenant.count(),
      prisma.manager.count(),
      prisma.report.count({ where: { status: { in: ["Open", "Investigating"] } } }),
      prisma.application.count(),
      prisma.application.count({ where: { status: "Approved" } }),
      prisma.lease.count({ where: { endDate: { gte: new Date() } } }),
      // Net Havyn revenue from the authoritative ledger (revenue − costs ±
      // adjustments), not gross rent. Keeps this KPI consistent with the
      // finance dashboard so the two pages can't disagree.
      prisma.revenueLedger.aggregate({ _sum: { amountKobo: true } }),
      prisma.payment.aggregate({ where: { paymentStatus: { in: ["Pending", "Overdue"] } }, _sum: { amountDue: true } }),
      prisma.maintenanceRequest.count({ where: { status: { in: ["Submitted", "Acknowledged", "InProgress"] } } }),
    ]);

    // 6-month revenue trend for the dashboard chart. date_trunc keeps it cheap
    // at scale; we scaffold the full 6-month window so gaps render as zero.
    const windowStart = new Date();
    windowStart.setMonth(windowStart.getMonth() - 5, 1);
    windowStart.setHours(0, 0, 0, 0);

    const trendRows = await prisma.$queryRaw<{ month: Date; revenue: number }[]>`
      SELECT date_trunc('month', "eventTime") AS month, COALESCE(SUM("amountKobo"), 0)::float / 100 AS revenue
      FROM "RevenueLedger"
      WHERE "type"::text LIKE 'Revenue%' AND "eventTime" >= ${windowStart}
      GROUP BY 1
      ORDER BY 1
    `;
    const byMonth = new Map(
      trendRows.map((r) => [`${new Date(r.month).getFullYear()}-${new Date(r.month).getMonth()}`, r.revenue])
    );
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const revenueTrend: { month: string; revenue: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(windowStart);
      d.setMonth(windowStart.getMonth() + i);
      revenueTrend.push({ month: MONTHS[d.getMonth()], revenue: byMonth.get(`${d.getFullYear()}-${d.getMonth()}`) || 0 });
    }

    res.json({
      revenueTrend,
      listings: {
        total: totalProperties,
        live: liveProperties,
        pendingReview,
        suspended: suspendedProperties,
      },
      users: {
        totalTenants,
        totalManagers,
        total: totalTenants + totalManagers,
      },
      moderation: {
        openReports,
      },
      applications: {
        total: totalApplications,
        approved: approvedApplications,
      },
      financial: {
        activeLeases,
        totalRevenue: koboToNaira(netRevenueAgg._sum.amountKobo ?? 0n),
        pendingPayments: pendingPayments._sum.amountDue || 0,
      },
      maintenance: {
        open: maintenanceOpen,
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching analytics: ${error.message}` });
  }
};

// ─── Fraud Detection ───

export const getFlaggedListings = async (req: Request, res: Response): Promise<void> => {
  try {
    const minScore = Number(req.query.minScore) || 30;

    const flagged = await prisma.property.findMany({
      where: {
        fraudScore: { gte: minScore },
      },
      include: {
        location: true,
        manager: { select: { name: true, email: true, cognitoId: true, isVerified: true } },
      },
      orderBy: { fraudScore: "desc" },
      take: 50,
    });

    res.json(flagged);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching flagged listings: ${error.message}` });
  }
};

// ─── Platform Settings (Lawyer Stamp) ───

/**
 * Upload or update the platform lawyer stamp.
 * POST /admin/settings/lawyer-stamp
 * Expects multipart form with "stamp" file field.
 */
export const uploadLawyerStamp = async (req: Request, res: Response): Promise<void> => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ message: "No stamp file provided" });
      return;
    }

    // Only accept common raster image types; never trust client-provided
    // mimetype for SVG (script execution risk in previews).
    const allowedStampTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedStampTypes.includes(file.mimetype)) {
      res.status(400).json({ message: "Only PNG, JPEG, or WebP stamp images are allowed" });
      return;
    }
    const key = `platform/lawyer-stamp-${Date.now()}.png`;
    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const stampUrl = (uploadResult as any).Location as string;

    await prisma.platformSetting.upsert({
      where: { key: "lawyerStampUrl" },
      update: { value: stampUrl },
      create: { key: "lawyerStampUrl", value: stampUrl },
    });

    const adminId = req.user?.id;
    const admin = await prisma.admin.findUnique({ where: { cognitoId: adminId } });
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "uploaded_lawyer_stamp",
          targetType: "platform_setting",
          targetId: "lawyerStampUrl",
        },
      });
    }

    res.json({ lawyerStampUrl: stampUrl });
  } catch (error: any) {
    res.status(500).json({ message: `Error uploading lawyer stamp: ${error.message}` });
  }
};

/**
 * Get the current platform lawyer stamp URL.
 * GET /admin/settings/lawyer-stamp
 */
export const getLawyerStamp = async (req: Request, res: Response): Promise<void> => {
  try {
    const setting = await prisma.platformSetting.findUnique({
      where: { key: "lawyerStampUrl" },
    });

    res.json({ lawyerStampUrl: setting?.value || null });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching lawyer stamp: ${error.message}` });
  }
};

/**
 * Get or update any platform setting.
 * GET /admin/settings
 */
export const getPlatformSettings = async (req: Request, res: Response): Promise<void> => {
  try {
    const settings = await prisma.platformSetting.findMany();
    const settingsMap = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    res.json(settingsMap);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching settings: ${error.message}` });
  }
};

/**
 * Upsert a platform setting by key. SuperAdmin + fresh MFA gated at the route
 * level. Restricted to a fixed allowlist of keys so a slip in a payload field
 * can't quietly create new settings the rest of the codebase doesn't read.
 * PUT /admin/settings { key, value }
 */
const ALLOWED_SETTING_KEYS = new Set<string>([
  "lawyerName",
  "lawyerBarNumber",
  "lawyerStampUrl",
  // Platform e-signature used when Havyn countersigns managed leases as the
  // landlord's agent (read by autoCountersignHavynLease). Without it, the
  // fallback is the Havyn agent Manager row's signatureUrl.
  "havynAgentSignatureUrl",
]);

export const updatePlatformSetting = async (req: Request, res: Response): Promise<void> => {
  try {
    const { key, value } = (req.body ?? {}) as { key?: string; value?: string };
    if (!key || typeof value !== "string") {
      res.status(400).json({ message: "key and value are required" });
      return;
    }
    if (!ALLOWED_SETTING_KEYS.has(key)) {
      res.status(400).json({
        message: `Unknown setting key. Allowed: ${[...ALLOWED_SETTING_KEYS].join(", ")}`,
      });
      return;
    }

    const before = await prisma.platformSetting.findUnique({ where: { key } });
    const updated = await prisma.platformSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });

    // Audit-log writes are best-effort here — the platform setting change is
    // what the user asked for; an audit-write failure shouldn't 500 the call.
    try {
      await recordAudit({
        action: "platform_setting.updated",
        entityType: "PlatformSetting",
        entityId: updated.id,
        before: before ? { key, value: before.value } : null,
        after: { key, value },
      });
    } catch (err) {
      console.warn(`[admin] audit-log failed for setting update ${key}:`, err);
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error updating setting: ${error.message}` });
  }
};
