import { Request, Response } from "express";
import crypto from "crypto";
import { AdminRole } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { recordAudit } from "../lib/audit";
import {
  createAdminUser,
  setUserPassword,
  disableUser,
  enableUser,
  globalSignOut,
  getUserByEmail,
  removeUserFromGroup,
  addUserToGroup,
} from "../lib/cognitoAdmin";
import { sendAdminInvitation } from "../lib/email";

// ─── ADMIN GOVERNANCE ───────────────────────────────────────
// All routes here are mounted under /admin and gated to admin role + admin
// origin by the parent router. Tier checks (SuperAdmin) happen via middleware
// applied per-route in adminRoutes.ts.

const VALID_ROLES: AdminRole[] = ["SuperAdmin", "Admin", "FinanceAdmin", "SupportAdmin", "PropertyOps"];
const INVITE_TTL_HOURS = 24;
// Invite links must land on the admin frontend (the accept page lives on
// admin.havyn.homes after the subdomain split). APP_URL is an acceptable
// fallback — the client middleware redirects /admin-invite/* from the app
// host to the admin host, preserving the token in the query string.
const ADMIN_APP_URL =
  process.env.ADMIN_APP_URL || process.env.APP_URL || "https://admin.havyn.homes";

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// ─── ADMIN ROSTER ───────────────────────────────────────────

// GET /admin/admins
export async function listAdmins(_req: Request, res: Response): Promise<void> {
  try {
    const admins = await prisma.admin.findMany({
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        cognitoId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
    res.json(admins);
  } catch (err: any) {
    res.status(500).json({ message: `Error listing admins: ${err.message}` });
  }
}

// PUT /admin/admins/:cognitoId/deactivate
export async function deactivateAdmin(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    const { cognitoId } = req.params;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (cognitoId === callerId) {
      res.status(400).json({ message: "You cannot deactivate yourself" });
      return;
    }

    const target = await prisma.admin.findUnique({ where: { cognitoId } });
    if (!target) {
      res.status(404).json({ message: "Admin not found" });
      return;
    }

    // Refuse to deactivate the last active SuperAdmin — recovery would require
    // re-running the bootstrap script.
    if (target.role === "SuperAdmin" && target.isActive) {
      const otherActiveSuper = await prisma.admin.count({
        where: { role: "SuperAdmin", isActive: true, NOT: { cognitoId } },
      });
      if (otherActiveSuper === 0) {
        res.status(409).json({ message: "Refusing to deactivate the last active SuperAdmin" });
        return;
      }
    }

    // Deactivating an ops agent must not orphan their book: a deactivated agent
    // can't log in, and their landlords would still point at them (FK not null),
    // so the work would be invisible to everyone — including the admin
    // "unassigned" triage view. Release the book to the unassigned pool in the
    // same transaction so an admin can re-triage / reassign it.
    const { updated, releasedCount } = await prisma.$transaction(async (tx) => {
      const updated = await tx.admin.update({
        where: { cognitoId },
        data: { isActive: false },
      });
      const released = await tx.landlord.updateMany({
        where: { assignedOpsAgentId: target.id },
        data: { assignedOpsAgentId: null },
      });
      return { updated, releasedCount: released.count };
    });

    // Best-effort Cognito sync — disable + force sign-out so an active session
    // can't keep using stale JWTs until expiry.
    try {
      await disableUser(target.email);
      await globalSignOut(target.email);
    } catch (err) {
      console.warn(`[admin] cognito disable failed for ${target.email}:`, err);
    }

    await recordAudit({
      action: "admin.deactivated",
      entityType: "Admin",
      entityId: target.id,
      before: { isActive: true },
      after: { isActive: false },
      metadata: { opsBookReleased: releasedCount },
    });

    res.json({ ...updated, opsBookReleased: releasedCount });
  } catch (err: any) {
    res.status(500).json({ message: `Error deactivating admin: ${err.message}` });
  }
}

// PUT /admin/admins/:cognitoId/reactivate
export async function reactivateAdmin(req: Request, res: Response): Promise<void> {
  try {
    const { cognitoId } = req.params;
    const target = await prisma.admin.findUnique({ where: { cognitoId } });
    if (!target) {
      res.status(404).json({ message: "Admin not found" });
      return;
    }

    const updated = await prisma.admin.update({
      where: { cognitoId },
      data: { isActive: true },
    });

    try {
      await enableUser(target.email);
    } catch (err) {
      console.warn(`[admin] cognito enable failed for ${target.email}:`, err);
    }

    await recordAudit({
      action: "admin.reactivated",
      entityType: "Admin",
      entityId: target.id,
      before: { isActive: false },
      after: { isActive: true },
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ message: `Error reactivating admin: ${err.message}` });
  }
}

// PUT /admin/admins/:cognitoId/role { role }
export async function changeAdminRole(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    const { cognitoId } = req.params;
    const { role } = req.body as { role?: AdminRole };
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (!role || !VALID_ROLES.includes(role)) {
      res.status(400).json({ message: `Invalid role. Must be one of: ${VALID_ROLES.join(", ")}` });
      return;
    }
    if (cognitoId === callerId) {
      res.status(400).json({ message: "You cannot change your own role" });
      return;
    }

    const target = await prisma.admin.findUnique({ where: { cognitoId } });
    if (!target) {
      res.status(404).json({ message: "Admin not found" });
      return;
    }
    if (target.role === role) {
      res.json(target);
      return;
    }

    // Last-SuperAdmin guard: don't let the only SuperAdmin downgrade themselves
    // out of existence.
    if (target.role === "SuperAdmin" && role !== "SuperAdmin") {
      const otherActiveSuper = await prisma.admin.count({
        where: { role: "SuperAdmin", isActive: true, NOT: { cognitoId } },
      });
      if (otherActiveSuper === 0) {
        res.status(409).json({ message: "Refusing to downgrade the last active SuperAdmin" });
        return;
      }
    }

    const previousRole = target.role;
    const updated = await prisma.admin.update({
      where: { cognitoId },
      data: { role },
    });

    // Sync Cognito group membership so the JWT-derived group claim matches.
    try {
      await removeUserFromGroup({ email: target.email, group: previousRole });
      await addUserToGroup({ email: target.email, group: role });
    } catch (err) {
      console.warn(`[admin] cognito group swap failed for ${target.email}:`, err);
    }

    await recordAudit({
      action: "admin.role_changed",
      entityType: "Admin",
      entityId: target.id,
      before: { role: previousRole },
      after: { role },
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ message: `Error changing admin role: ${err.message}` });
  }
}

// ─── INVITATIONS ────────────────────────────────────────────

// GET /admin/invitations
export async function listInvitations(req: Request, res: Response): Promise<void> {
  try {
    const status = req.query.status as string | undefined;
    const where: Record<string, unknown> = {};
    if (status) where.status = status;

    const invites = await prisma.adminInvitation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        role: true,
        invitedBy: true,
        expiresAt: true,
        acceptedAt: true,
        status: true,
        activatedBy: true,
        activatedAt: true,
        revokedAt: true,
        revokedReason: true,
        createdAt: true,
      },
    });
    res.json(invites);
  } catch (err: any) {
    res.status(500).json({ message: `Error listing invitations: ${err.message}` });
  }
}

// POST /admin/invitations { email, role, ipAllowlist? }
export async function createInvitation(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const { email, role, ipAllowlist } = req.body as {
      email?: string;
      role?: AdminRole;
      ipAllowlist?: string[];
    };

    if (!email || !role) {
      res.status(400).json({ message: "email and role are required" });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ message: `Invalid role. Must be one of: ${VALID_ROLES.join(", ")}` });
      return;
    }

    // Reject if there's already an active admin or pending invite for this email.
    const normalized = email.trim().toLowerCase();
    const existingAdmin = await prisma.admin.findUnique({ where: { email: normalized } });
    if (existingAdmin) {
      res.status(409).json({ message: "An admin with this email already exists" });
      return;
    }
    const pendingInvite = await prisma.adminInvitation.findFirst({
      where: { email: normalized, status: { in: ["Pending", "PendingActivation"] } },
    });
    if (pendingInvite) {
      res.status(409).json({ message: "An open invitation already exists for this email" });
      return;
    }

    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

    const invitation = await prisma.adminInvitation.create({
      data: {
        email: normalized,
        role,
        invitedBy: callerId,
        inviteTokenHash: tokenHash,
        ipAllowlist: ipAllowlist ?? [],
        expiresAt,
      },
    });

    const acceptUrl = `${ADMIN_APP_URL.replace(/\/$/, "")}/admin-invite/accept?token=${token}`;
    try {
      await sendAdminInvitation({
        toEmail: normalized,
        role,
        acceptUrl,
        expiresAt,
      });
    } catch (err) {
      console.error(`[admin] failed to send invite email to ${normalized}:`, err);
    }

    await recordAudit({
      action: "admin_invitation.created",
      entityType: "AdminInvitation",
      entityId: invitation.id,
      after: { email: normalized, role, expiresAt },
    });

    // Never return the raw token to the inviter — they shouldn't be able to
    // accept on the invitee's behalf. Email is the only delivery channel.
    res.status(201).json({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      status: invitation.status,
    });
  } catch (err: any) {
    res.status(500).json({ message: `Error creating invitation: ${err.message}` });
  }
}

// DELETE /admin/invitations/:id { reason? }
export async function revokeInvitation(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    const id = parseInt(req.params.id, 10);
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (!Number.isFinite(id)) {
      res.status(400).json({ message: "Invalid invitation id" });
      return;
    }

    const reason = (req.body?.reason as string | undefined) ?? null;

    const invite = await prisma.adminInvitation.findUnique({ where: { id } });
    if (!invite) {
      res.status(404).json({ message: "Invitation not found" });
      return;
    }
    if (invite.status === "Revoked" || invite.status === "Active") {
      res.status(409).json({ message: `Invitation is already ${invite.status}` });
      return;
    }

    const updated = await prisma.adminInvitation.update({
      where: { id },
      data: {
        status: "Revoked",
        revokedAt: new Date(),
        revokedBy: callerId,
        revokedReason: reason,
      },
    });

    await recordAudit({
      action: "admin_invitation.revoked",
      entityType: "AdminInvitation",
      entityId: id,
      before: { status: invite.status },
      after: { status: "Revoked", reason },
    });

    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ message: `Error revoking invitation: ${err.message}` });
  }
}

// POST /admin/invitations/accept { token, name, password }
// Public/unauthed — token is the secret. Creates Cognito user + Admin row in
// PendingActivation state. A second SuperAdmin must call /activate to flip
// isActive=true (4-eyes).
export async function acceptInvitation(req: Request, res: Response): Promise<void> {
  try {
    const { token, name, password } = req.body as {
      token?: string;
      name?: string;
      password?: string;
    };
    if (!token || !name || !password) {
      res.status(400).json({ message: "token, name, and password are required" });
      return;
    }
    if (password.length < 12) {
      res.status(400).json({ message: "Password must be at least 12 characters" });
      return;
    }

    const tokenHash = hashToken(token);
    const invite = await prisma.adminInvitation.findUnique({
      where: { inviteTokenHash: tokenHash },
    });
    if (!invite) {
      res.status(404).json({ message: "Invitation not found" });
      return;
    }
    if (invite.status !== "Pending") {
      res.status(409).json({ message: `Invitation is ${invite.status}` });
      return;
    }
    if (invite.expiresAt < new Date()) {
      await prisma.adminInvitation.update({
        where: { id: invite.id },
        data: { status: "Expired" },
      });
      res.status(410).json({ message: "Invitation has expired" });
      return;
    }

    // Optional IP allowlist check.
    if (invite.ipAllowlist.length > 0) {
      const reqIp = (req.ip ?? "").trim();
      if (!invite.ipAllowlist.includes(reqIp)) {
        res.status(403).json({ message: "IP not on allowlist" });
        return;
      }
    }

    // Idempotency: if the Cognito user already exists from a previous attempt
    // that crashed mid-flow, reuse it instead of failing on UsernameExists.
    let cognitoSub: string;
    const existing = await getUserByEmail(invite.email);
    if (existing) {
      cognitoSub = existing.sub;
      try {
        await setUserPassword({ email: invite.email, password, permanent: true });
      } catch (err) {
        console.warn(`[admin] setUserPassword on retry failed:`, err);
      }
    } else {
      const created = await createAdminUser({
        email: invite.email,
        name,
        role: invite.role,
        temporaryPassword: password,
      });
      cognitoSub = created.cognitoSub;
      // Promote the temp password to a permanent one immediately.
      await setUserPassword({ email: invite.email, password, permanent: true });
    }

    // Create the Admin row as inactive — second SuperAdmin must activate.
    const admin = await prisma.admin.upsert({
      where: { cognitoId: cognitoSub },
      update: { name, role: invite.role, isActive: false },
      create: {
        cognitoId: cognitoSub,
        name,
        email: invite.email,
        role: invite.role,
        isActive: false,
      },
    });

    await prisma.adminInvitation.update({
      where: { id: invite.id },
      data: {
        acceptedAt: new Date(),
        cognitoId: cognitoSub,
        status: "PendingActivation",
      },
    });

    await recordAudit({
      action: "admin_invitation.accepted",
      entityType: "AdminInvitation",
      entityId: invite.id,
      after: { cognitoId: cognitoSub, status: "PendingActivation" },
    });

    res.json({
      id: admin.id,
      email: admin.email,
      role: admin.role,
      isActive: admin.isActive,
      message: "Account created. A second SuperAdmin must approve before you can sign in.",
    });
  } catch (err: any) {
    res.status(500).json({ message: `Error accepting invitation: ${err.message}` });
  }
}

// POST /admin/invitations/:id/activate
// Second SuperAdmin signs off — flips Admin.isActive=true and invitation
// status to Active. Caller must NOT be the original inviter (4-eyes).
export async function activateInvitation(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    const id = parseInt(req.params.id, 10);
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (!Number.isFinite(id)) {
      res.status(400).json({ message: "Invalid invitation id" });
      return;
    }

    const invite = await prisma.adminInvitation.findUnique({ where: { id } });
    if (!invite) {
      res.status(404).json({ message: "Invitation not found" });
      return;
    }
    if (invite.status !== "PendingActivation") {
      res.status(409).json({ message: `Invitation is ${invite.status}, not PendingActivation` });
      return;
    }
    if (!invite.cognitoId) {
      res.status(409).json({ message: "Invitation has no associated cognitoId" });
      return;
    }
    if (invite.invitedBy === callerId) {
      res.status(403).json({
        message: "Four-eyes required: the inviter cannot also activate. A different SuperAdmin must approve.",
      });
      return;
    }

    await prisma.$transaction([
      prisma.admin.update({
        where: { cognitoId: invite.cognitoId },
        data: { isActive: true },
      }),
      prisma.adminInvitation.update({
        where: { id },
        data: {
          status: "Active",
          activatedBy: callerId,
          activatedAt: new Date(),
        },
      }),
    ]);

    await recordAudit({
      action: "admin_invitation.activated",
      entityType: "AdminInvitation",
      entityId: id,
      after: { activatedBy: callerId },
    });

    res.json({ id, status: "Active" });
  } catch (err: any) {
    res.status(500).json({ message: `Error activating invitation: ${err.message}` });
  }
}
