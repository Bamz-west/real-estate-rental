import { Request, Response } from "express";
import { generateSmileWebToken, processSmileCallback } from "../lib/smileIdentity";
import { prisma } from "../lib/prisma";

const MAX_VERIFICATION_ATTEMPTS = 3;
const RATE_LIMIT_WINDOW_HOURS = 24;

/**
 * POST /verification/token
 * Generates a Smile Identity web token for the hosted verification widget.
 * Requires authentication. Rate-limited to 3 attempts per 24 hours.
 */
export const getVerificationToken = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { userType } = req.body;

    if (!cognitoId || !["tenant", "manager", "landlord"].includes(userType)) {
      res.status(400).json({ message: "Invalid request" });
      return;
    }

    const model = userType === "tenant" ? prisma.tenant : userType === "landlord" ? prisma.landlord : prisma.manager;
    const user = await (model as any).findUnique({ where: { cognitoId } });

    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    if (user.verificationStatus === "pending") {
      res.status(400).json({ message: "You already have a pending verification" });
      return;
    }

    // Allow re-verification for expired status, block already verified
    if (user.isVerified && user.verificationStatus !== "expired") {
      res.status(400).json({ message: "You are already verified" });
      return;
    }

    // Rate limiting: max attempts per 24h window
    const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_HOURS * 60 * 60 * 1000);
    let attempts = user.verificationAttempts || 0;

    if (user.lastVerificationAt && new Date(user.lastVerificationAt) > windowStart) {
      if (attempts >= MAX_VERIFICATION_ATTEMPTS) {
        const retryAfter = new Date(new Date(user.lastVerificationAt).getTime() + RATE_LIMIT_WINDOW_HOURS * 60 * 60 * 1000);
        res.status(429).json({
          message: `Too many verification attempts. Please try again after ${retryAfter.toLocaleString()}.`,
          retryAfter: retryAfter.toISOString(),
          attemptsUsed: attempts,
          maxAttempts: MAX_VERIFICATION_ATTEMPTS,
        });
        return;
      }
    } else {
      // Outside window — reset counter
      attempts = 0;
    }

    const smileUserId = userType === "manager" ? `mgr-${cognitoId}` : userType === "landlord" ? `lnd-${cognitoId}` : `tnt-${cognitoId}`;
    const product = "biometric_kyc";

    const { token, jobId } = await generateSmileWebToken({
      userId: smileUserId,
      jobType: "biometric_kyc",
      product,
    });

    // Mark status as pending, increment attempts
    await (model as any).update({
      where: { cognitoId },
      data: {
        verificationStatus: "pending",
        smileJobId: jobId,
        smileUserId: smileUserId,
        verificationAttempts: attempts + 1,
        lastVerificationAt: new Date(),
      },
    });

    res.json({
      token,
      partnerId: process.env.SMILE_PARTNER_ID,
      environment: process.env.NODE_ENV === "production" ? "production" : "sandbox",
      attemptsRemaining: MAX_VERIFICATION_ATTEMPTS - (attempts + 1),
    });
  } catch (error: any) {
    console.error("[SMILE] Token error:", error.message);
    res.status(500).json({ message: `Failed to initialize verification: ${error.message}` });
  }
};

/**
 * POST /verification/callback
 * Smile Identity webhook — receives verification results.
 * No auth — secured by signature verification.
 */
export const handleSmileCallback = async (req: Request, res: Response): Promise<void> => {
  try {
    await processSmileCallback(req.body);
    res.json({ success: true });
  } catch (error: any) {
    console.error("[SMILE] Callback processing error:", error.message);
    // Reject unsigned/forged callbacks with a 4xx so Smile treats them as
    // failed and our monitoring can surface them. Only transient/unknown
    // errors should 200.
    const msg = String(error?.message || "");
    if (msg.includes("Invalid callback signature")) {
      res.status(401).json({ success: false, message: "Invalid signature" });
      return;
    }
    res.status(500).json({ success: false });
  }
};
