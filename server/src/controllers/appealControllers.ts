import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

/**
 * POST /appeals
 * Submit a verification appeal (tenant or manager).
 */
export const submitAppeal = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const userType = req.user?.role;
    const { reason, documentUrls } = req.body;

    if (!cognitoId || !userType) {
      res.status(400).json({ message: "Invalid request" });
      return;
    }

    if (!reason || reason.trim().length < 10) {
      res.status(400).json({ message: "Please provide a detailed reason for your appeal (at least 10 characters)" });
      return;
    }

    // Check user's verification status — only rejected users can appeal
    const model = userType === "tenant" ? prisma.tenant : prisma.manager;
    const user = await (model as any).findUnique({ where: { cognitoId } });

    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    if (user.verificationStatus !== "rejected") {
      res.status(400).json({ message: "Only rejected verifications can be appealed" });
      return;
    }

    // Check for existing pending appeal
    const existingAppeal = await prisma.verificationAppeal.findFirst({
      where: { cognitoId, status: "Pending" },
    });

    if (existingAppeal) {
      res.status(409).json({ message: "You already have a pending appeal" });
      return;
    }

    // Create the appeal
    const appeal = await prisma.verificationAppeal.create({
      data: {
        cognitoId,
        userType,
        reason: reason.trim(),
        documentUrls: documentUrls || [],
      },
    });

    // Update user status to appeal_pending
    await (model as any).update({
      where: { cognitoId },
      data: { verificationStatus: "appeal_pending" },
    });

    res.status(201).json(appeal);
  } catch (error: any) {
    res.status(500).json({ message: `Error submitting appeal: ${error.message}` });
  }
};

/**
 * GET /appeals/my-appeal
 * Get the current user's latest appeal.
 */
export const getMyAppeal = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    if (!cognitoId) {
      res.status(400).json({ message: "Invalid request" });
      return;
    }

    const appeal = await prisma.verificationAppeal.findFirst({
      where: { cognitoId },
      orderBy: { createdAt: "desc" },
    });

    res.json(appeal);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching appeal: ${error.message}` });
  }
};
