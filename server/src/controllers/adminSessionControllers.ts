import { Request, Response } from "express";
import { startAdminSession, endAdminSession } from "../lib/adminSession";
import { prisma } from "../lib/prisma";

// POST /admin/session/start
// Called by the admin login page after Cognito sign-in + TOTP verification
// both succeed. Records the token hash so subsequent requests pass the session
// middleware, and supersedes any prior Active session for this admin.
export async function startSessionController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      res.status(400).json({ message: "Missing bearer token" });
      return;
    }

    // Confirm the caller is an active admin row before granting a session.
    const admin = await prisma.admin.findUnique({
      where: { cognitoId: req.user.id },
      select: { isActive: true },
    });
    if (!admin?.isActive) {
      res.status(403).json({ message: "Admin account is not active." });
      return;
    }

    const { sessionId } = await startAdminSession({
      adminCognitoId: req.user.id,
      token,
    });
    res.json({ sessionId, idleMinutes: 15, absoluteHours: 8 });
  } catch (err) {
    console.error("[adminSession] startSession error:", err);
    res.status(500).json({ message: "Failed to start admin session" });
  }
}

// POST /admin/session/end
// Logout. Marks the current token's session as LoggedOut.
export async function endSessionController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      res.status(400).json({ message: "Missing bearer token" });
      return;
    }
    await endAdminSession(token);
    res.json({ ok: true });
  } catch (err) {
    console.error("[adminSession] endSession error:", err);
    res.status(500).json({ message: "Failed to end admin session" });
  }
}
