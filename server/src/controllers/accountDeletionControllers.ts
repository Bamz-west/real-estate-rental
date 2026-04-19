import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
  scheduleAccountDeletion,
  cancelAccountDeletion,
  executeAccountDeletion,
  getDeletionStatus,
} from "../lib/accountDeletionService";

export const requestAccountDeletion = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.headers["x-user-cognito-id"] as string;
    const userType = req.headers["x-user-type"] as "tenant" | "manager" | "landlord";
    const { reason } = req.body;

    if (!cognitoId || !userType) {
      res.status(400).json({ error: "Missing user identity" });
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
    const cognitoId = req.headers["x-user-cognito-id"] as string;
    const userType = req.headers["x-user-type"] as "tenant" | "manager" | "landlord";

    if (!cognitoId || !userType) {
      res.status(400).json({ error: "Missing user identity" });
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
    const cognitoId = req.headers["x-user-cognito-id"] as string;
    if (!cognitoId) {
      res.status(400).json({ error: "Missing user identity" });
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
    const { userType, reason, skipGracePeriod } = req.body;
    const adminCognitoId = req.headers["x-user-cognito-id"] as string;

    if (!userType || !["tenant", "manager", "landlord"].includes(userType)) {
      res.status(400).json({ error: "Invalid userType" });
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
