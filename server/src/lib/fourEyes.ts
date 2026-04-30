import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { recordAudit } from "./audit";

// ─── 4-EYES (DUAL-CONTROL) APPROVAL ─────────────────────────
// Sensitive operations propose a FourEyesApproval row. A SECOND admin reviews
// and approves. Only after approval does the original action execute.
//
// Used for: refunds ≥ ₦1M, escrow releases ≥ ₦1M, admin role changes, admin
// creation/revocation, commission rate changes, platform setting changes.

const DEFAULT_THRESHOLD_KOBO = 100_000_000n; // ₦1,000,000 in kobo
const DEFAULT_EXPIRY_HOURS = 48;

export function getFourEyesThresholdKobo(): bigint {
  const env = process.env.FOUR_EYES_THRESHOLD_KOBO;
  if (env) {
    try {
      return BigInt(env);
    } catch {
      // fallthrough
    }
  }
  return DEFAULT_THRESHOLD_KOBO;
}

export function requiresFourEyes(args: {
  action: string;
  amountKobo?: bigint;
}): boolean {
  // These actions ALWAYS require 4-eyes regardless of amount
  const ALWAYS_FOUR_EYES = new Set([
    "admin.create",
    "admin.role_change",
    "admin.revoke",
    "platform_setting.change",
    "commission_rate.change",
    "lawyer_stamp.replace",
  ]);
  if (ALWAYS_FOUR_EYES.has(args.action)) return true;

  // Money operations require 4-eyes only above the threshold
  const MONEY_OPS = new Set([
    "refund.process",
    "escrow.release",
    "payout.manual_transfer",
  ]);
  if (MONEY_OPS.has(args.action)) {
    if (args.amountKobo === undefined) return true; // unknown amount → require approval
    return args.amountKobo >= getFourEyesThresholdKobo();
  }

  return false;
}

// ─── PROPOSE ────────────────────────────────────────────────

export interface ProposeArgs {
  action: string;
  payload: object;        // serialized parameters (executor reconstructs the call)
  amountKobo?: bigint;
  proposedBy: string;     // cognitoId
  proposalReason?: string;
  expiryHours?: number;
}

export async function proposeFourEyes(args: ProposeArgs) {
  const expiresAt = new Date(Date.now() + (args.expiryHours ?? DEFAULT_EXPIRY_HOURS) * 60 * 60 * 1000);

  const approval = await prisma.fourEyesApproval.create({
    data: {
      action: args.action,
      payload: args.payload as Prisma.InputJsonValue,
      amountKobo: args.amountKobo,
      proposedBy: args.proposedBy,
      proposalReason: args.proposalReason,
      expiresAt,
    },
  });

  await recordAudit({
    action: "four_eyes.proposed",
    entityType: "FourEyesApproval",
    entityId: approval.id,
    after: {
      action: args.action,
      amountKobo: args.amountKobo?.toString(),
      proposedBy: args.proposedBy,
      reason: args.proposalReason,
    },
  });

  return approval;
}

// ─── APPROVE ────────────────────────────────────────────────

export async function approveFourEyes(args: {
  approvalId: number;
  approverCognitoId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const approval = await tx.fourEyesApproval.findUnique({
      where: { id: args.approvalId },
    });
    if (!approval) throw new Error("Approval not found");
    if (approval.status !== "Pending") {
      throw new Error(`Approval is ${approval.status}, cannot approve`);
    }
    if (approval.expiresAt < new Date()) {
      await tx.fourEyesApproval.update({
        where: { id: args.approvalId },
        data: { status: "Expired" },
      });
      throw new Error("Approval has expired");
    }
    if (approval.proposedBy === args.approverCognitoId) {
      throw new Error("Approver cannot be the proposer (4-eyes principle)");
    }

    return tx.fourEyesApproval.update({
      where: { id: args.approvalId },
      data: {
        status: "Approved",
        approvedBy: args.approverCognitoId,
        approvedAt: new Date(),
      },
    });
  });
}

// ─── REJECT ─────────────────────────────────────────────────

export async function rejectFourEyes(args: {
  approvalId: number;
  rejecterCognitoId: string;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    const approval = await tx.fourEyesApproval.findUnique({
      where: { id: args.approvalId },
    });
    if (!approval) throw new Error("Approval not found");
    if (approval.status !== "Pending") {
      throw new Error(`Approval is ${approval.status}, cannot reject`);
    }
    if (approval.proposedBy === args.rejecterCognitoId) {
      throw new Error("Rejecter cannot be the proposer");
    }

    return tx.fourEyesApproval.update({
      where: { id: args.approvalId },
      data: {
        status: "Rejected",
        rejectedBy: args.rejecterCognitoId,
        rejectedAt: new Date(),
        rejectReason: args.reason,
      },
    });
  });
}

// ─── EXECUTE ────────────────────────────────────────────────
// Marks an Approved approval as Executed and records the result.
// Caller is responsible for performing the actual side effect.

export async function markFourEyesExecuted(args: {
  approvalId: number;
  result: object;
}) {
  return prisma.fourEyesApproval.update({
    where: { id: args.approvalId },
    data: {
      status: "Executed",
      executedAt: new Date(),
      executionResult: args.result as Prisma.InputJsonValue,
    },
  });
}

// ─── CONSUME ────────────────────────────────────────────────
// One-shot helper: load an Approved approval, mark executed, and return its
// payload so the caller can reconstruct the action. Atomic — prevents the
// same approval from being used twice (race-safe).

export async function consumeApproval(args: {
  approvalId: number;
  expectedAction: string;
}) {
  return prisma.$transaction(async (tx) => {
    const approval = await tx.fourEyesApproval.findUnique({
      where: { id: args.approvalId },
    });
    if (!approval) throw new Error("Approval not found");
    if (approval.action !== args.expectedAction) {
      throw new Error(
        `Approval is for ${approval.action}, expected ${args.expectedAction}`
      );
    }
    if (approval.status !== "Approved") {
      throw new Error(`Approval is ${approval.status}, cannot consume`);
    }

    // Atomically move from Approved → Executed (acts as a lock)
    const updated = await tx.fourEyesApproval.updateMany({
      where: { id: args.approvalId, status: "Approved" },
      data: { status: "Executed", executedAt: new Date() },
    });
    if (updated.count !== 1) {
      throw new Error("Approval was already consumed");
    }

    return approval;
  });
}
