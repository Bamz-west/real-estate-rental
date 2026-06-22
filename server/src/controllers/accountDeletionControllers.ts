import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
  scheduleAccountDeletion,
  cancelAccountDeletion,
  executeAccountDeletion,
  getDeletionStatus,
} from "../lib/accountDeletionService";
import { buildUserDataExport } from "../lib/dataExportService";
import { safeRecordAudit } from "../lib/audit";

const VALID_USER_TYPES = ["tenant", "manager", "landlord"] as const;
type UserType = (typeof VALID_USER_TYPES)[number];

const normaliseUserType = (role: string | undefined): UserType | null => {
  if (!role) return null;
  const lc = role.toLowerCase();
  return (VALID_USER_TYPES as readonly string[]).includes(lc) ? (lc as UserType) : null;
};

// GET /account/export
// Self-service data portability (NDPR/GDPR). Streams a complete JSON bundle of
// the caller's personal data as a download. The export itself is audited.
export const exportMyData = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const userType = normaliseUserType(req.user?.role);
    if (!cognitoId || !userType) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const bundle = await buildUserDataExport(cognitoId, userType);

    await safeRecordAudit({
      action: "account.data_exported",
      entityType: userType.charAt(0).toUpperCase() + userType.slice(1),
      entityId: cognitoId,
      metadata: { userType },
    });

    const filename = `havyn-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.json(bundle);
  } catch (error: any) {
    console.error("[account] exportMyData error:", error);
    res.status(500).json({ error: "Failed to export your data" });
  }
};

export const requestAccountDeletion = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const userType = normaliseUserType(req.user?.role);
    const { reason } = req.body || {};

    if (!cognitoId || !userType) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const result = await scheduleAccountDeletion(cognitoId, userType, cognitoId, reason);
    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ message: "Account deletion scheduled", scheduledFor: result.scheduledFor });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const cancelDeletion = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const userType = normaliseUserType(req.user?.role);

    if (!cognitoId || !userType) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const result = await cancelAccountDeletion(cognitoId, userType);
    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ message: "Account deletion cancelled" });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getDeletionStatusEndpoint = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const status = await getDeletionStatus(cognitoId);
    res.json(status || { status: "none" });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const adminDeleteUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const { userType, reason, skipGracePeriod } = req.body || {};
    const adminCognitoId = req.user?.id;

    if (!adminCognitoId || req.user?.role !== "admin") {
      res.status(403).json({ error: "Access Denied" });
      return;
    }

    if (!userType || !(VALID_USER_TYPES as readonly string[]).includes(userType)) {
      res.status(400).json({ error: "Invalid userType" });
      return;
    }

    // Prevent an admin from silently acting on themselves without an explicit
    // confirmation flag (separate from this endpoint).
    if (cognitoId === adminCognitoId) {
      res.status(400).json({ error: "Admins cannot delete their own account via this endpoint" });
      return;
    }

    if (skipGracePeriod) {
      const result = await scheduleAccountDeletion(cognitoId, userType, adminCognitoId, reason);
      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }
      const execResult = await executeAccountDeletion(cognitoId, userType);
      if (!execResult.success) {
        res.status(400).json({ error: execResult.error });
        return;
      }
      res.json({ message: "Account anonymized immediately" });
    } else {
      const result = await scheduleAccountDeletion(cognitoId, userType, adminCognitoId, reason);
      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ message: "Account deletion scheduled", scheduledFor: result.scheduledFor });
    }
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getAdminDeletions = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status, page = "1" } = req.query;
    const skip = (Number(page) - 1) * 20;

    const where: any = {};
    if (status && status !== "all") where.status = status;

    const [deletions, total] = await Promise.all([
      prisma.accountDeletion.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: 20,
      }),
      prisma.accountDeletion.count({ where }),
    ]);

    res.json({
      deletions,
      pagination: {
        total,
        page: Number(page),
        totalPages: Math.ceil(total / 20),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
