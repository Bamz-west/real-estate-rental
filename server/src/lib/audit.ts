import crypto from "crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaClient, ActorType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

// ─── ACTOR CONTEXT (AsyncLocalStorage) ──────────────────────
// Carries actor info from Express request → controller → audit write
// without having to pass req down through every function.
// The store holds a mutable wrapper so auth middleware can upgrade the
// actor (System → User with cognitoId) AFTER auditContextMiddleware ran.

export interface AuditContext {
  actorType: ActorType;
  actorId?: string | null;
  actorIp?: string | null;
  actorUserAgent?: string | null;
}

interface MutableAuditContext {
  current: AuditContext;
}

const auditContextStorage = new AsyncLocalStorage<MutableAuditContext>();

export function withAuditContext<T>(ctx: AuditContext, fn: () => Promise<T> | T): Promise<T> | T {
  return auditContextStorage.run({ current: { ...ctx } }, fn);
}

export function getAuditContext(): AuditContext | undefined {
  return auditContextStorage.getStore()?.current;
}

export function updateAuditContext(updates: Partial<AuditContext>): void {
  const store = auditContextStorage.getStore();
  if (store) {
    store.current = { ...store.current, ...updates };
  }
}

// ─── HASH CHAIN ─────────────────────────────────────────────
// Each row's hash = SHA256( prevHash || canonicalJson(content) )
// Daily integrity job walks the chain to detect tampering.

function canonicalJson(obj: unknown): string {
  // Deterministic JSON: keys sorted recursively. JSON.stringify with a replacer
  // that returns sorted keys. Different from naive stringify so reorderings
  // don't change the hash.
  return JSON.stringify(obj, (_key, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(value as Record<string, unknown>).sort()) {
        sorted[k] = (value as Record<string, unknown>)[k];
      }
      return sorted;
    }
    if (typeof value === "bigint") return value.toString();
    return value;
  });
}

function computeHash(prevHash: string | null, content: object): string {
  const canonical = canonicalJson(content);
  return crypto
    .createHash("sha256")
    .update((prevHash ?? "") + canonical)
    .digest("hex");
}

// ─── recordAudit() ──────────────────────────────────────────
// Primary audit-write API. Use a Postgres advisory lock to serialize writes
// so two concurrent transactions can't compute hashes against the same prev.

export interface RecordAuditParams {
  action: string;
  entityType: string;
  entityId: string | number | bigint;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  // Override actor info (e.g. for system/cron jobs). Otherwise pulled from ALS.
  actor?: AuditContext;
}

const AUDIT_LOCK_KEY = 8675309; // arbitrary constant, just needs to be stable

export async function recordAudit(params: RecordAuditParams) {
  const ctx = params.actor ?? getAuditContext();
  const actorType: ActorType = ctx?.actorType ?? "System";

  return prisma.$transaction(async (tx) => {
    // Serialize chain writes — no two transactions can compute hash against the
    // same prev simultaneously. Released at transaction end.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`;

    const last = await tx.auditLog.findFirst({
      orderBy: { id: "desc" },
      select: { hash: true },
    });
    const prevHash = last?.hash ?? null;

    const eventTime = new Date();
    const content = {
      eventTime: eventTime.toISOString(),
      actorType,
      actorId: ctx?.actorId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      before: params.before ?? null,
      after: params.after ?? null,
    };
    const hash = computeHash(prevHash, content);

    return tx.auditLog.create({
      data: {
        eventTime,
        actorType,
        actorId: ctx?.actorId ?? null,
        actorIp: ctx?.actorIp ?? null,
        actorUserAgent: ctx?.actorUserAgent ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: String(params.entityId),
        before: params.before === undefined ? Prisma.DbNull : (params.before as Prisma.InputJsonValue),
        after: params.after === undefined ? Prisma.DbNull : (params.after as Prisma.InputJsonValue),
        metadata: params.metadata === undefined ? Prisma.DbNull : (params.metadata as Prisma.InputJsonValue),
        hash,
        prevHash,
      },
    });
  });
}

// ─── safeRecordAudit() ──────────────────────────────────────
// Best-effort version: catches errors so audit failures never crash the
// surrounding business operation. Use this when audit is a side-effect of a
// successful mutation.

export async function safeRecordAudit(params: RecordAuditParams) {
  try {
    await recordAudit(params);
  } catch (err) {
    console.error("[AUDIT] Failed to record audit entry:", err);
  }
}

// ─── INTEGRITY VERIFICATION ─────────────────────────────────
// Walk the chain, verify each row's hash matches its content + prevHash.
// Run as daily cron. Any failure = tampering or DB corruption.

export interface IntegrityResult {
  ok: boolean;
  rowsChecked: number;
  firstBrokenId: bigint | null;
  message: string;
}

export async function verifyAuditChainIntegrity(batchSize = 1000): Promise<IntegrityResult> {
  let lastSeenId: bigint = BigInt(0);
  let expectedPrevHash: string | null = null;
  let rowsChecked = 0;

  while (true) {
    const batch = await prisma.auditLog.findMany({
      where: { id: { gt: lastSeenId } },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    if (batch.length === 0) break;

    for (const row of batch) {
      // Check prevHash matches the previously seen row's hash (chain continuity)
      if (row.prevHash !== expectedPrevHash) {
        return {
          ok: false,
          rowsChecked,
          firstBrokenId: row.id,
          message: `Chain broken at id=${row.id}: prevHash mismatch (expected ${expectedPrevHash}, got ${row.prevHash})`,
        };
      }
      // Recompute the row's hash from its content + prevHash and verify it matches
      const recomputed = computeHash(row.prevHash, {
        eventTime: row.eventTime.toISOString(),
        actorType: row.actorType,
        actorId: row.actorId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        before: row.before,
        after: row.after,
      });
      if (recomputed !== row.hash) {
        return {
          ok: false,
          rowsChecked,
          firstBrokenId: row.id,
          message: `Hash mismatch at id=${row.id}: row content does not match stored hash`,
        };
      }
      expectedPrevHash = row.hash;
      rowsChecked++;
      lastSeenId = row.id;
    }

    if (batch.length < batchSize) break;
  }

  return {
    ok: true,
    rowsChecked,
    firstBrokenId: null,
    message: `Audit chain verified: ${rowsChecked} rows OK`,
  };
}

// ─── PRISMA SAFETY-NET MIDDLEWARE ───────────────────────────
// Best-effort auto-audit for writes to tracked models when a controller forgets
// to call recordAudit() explicitly. Records AFTER the operation succeeds, with
// minimal context (after-state only). Explicit recordAudit() should always be
// preferred since it captures full action semantics, before-state, and metadata.

const TRACKED_MODELS = new Set([
  "Payment",
  "Tenant",
  "Manager",
  "Landlord",
  "Admin",
  "Lease",
  "Property",
  "Booking",
  "Refund",
  "EscrowHold",
  "Payout",
  "MoveInInvoice",
  "PaymentSplit",
  "PayoutAccount",
  "PlatformSetting",
  "AccountDeletion",
]);

const TRACKED_OPERATIONS = new Set([
  "create",
  "update",
  "upsert",
  "delete",
]);

function extractEntityId(result: unknown, args: unknown): string {
  if (result && typeof result === "object" && result !== null && "id" in result) {
    return String((result as { id: unknown }).id);
  }
  if (
    args &&
    typeof args === "object" &&
    args !== null &&
    "where" in args &&
    (args as { where: unknown }).where &&
    typeof (args as { where: unknown }).where === "object" &&
    "id" in ((args as { where: { id?: unknown } }).where ?? {})
  ) {
    return String(((args as { where: { id?: unknown } }).where as { id?: unknown }).id);
  }
  return "unknown";
}

export function attachAuditMiddleware(client: PrismaClient): void {
  // Use $use (legacy middleware API) — simple and works for our needs.
  // Note: this is fire-and-forget for safety; a failure to audit must not
  // crash the parent transaction. Explicit recordAudit() in critical paths
  // remains the primary mechanism.
  client.$use(async (params, next) => {
    const result = await next(params);

    if (!params.model || !TRACKED_MODELS.has(params.model)) return result;
    if (!TRACKED_OPERATIONS.has(params.action)) return result;

    // Skip auditing the AuditLog/RevenueLedger themselves (would recurse)
    if (params.model === "AuditLog" || params.model === "RevenueLedger") return result;

    // Don't await — if the audit write fails, it must not break the parent op.
    // The explicit recordAudit() path is the source of truth; this is safety net.
    safeRecordAudit({
      action: `${params.model.toLowerCase()}.${params.action}`,
      entityType: params.model,
      entityId: extractEntityId(result, params.args),
      after: result === undefined ? null : (result as Prisma.InputJsonValue),
      metadata: { source: "prisma_middleware_safety_net" },
    }).catch(() => {});

    return result;
  });
}
