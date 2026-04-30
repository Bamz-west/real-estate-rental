import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
  resolvePayoutConfig,
  upsertPayoutConfig,
  ensureMultiSplitForProperty,
} from "../lib/propertyPayoutConfig";
import { recordAudit } from "../lib/audit";

// Admin-only. Auth + admin role tier are enforced at the router level.

// GET /admin/properties/:propertyId/payout-config
export async function getPayoutConfig(req: Request, res: Response): Promise<void> {
  try {
    const propertyId = parseInt(req.params.propertyId, 10);
    if (isNaN(propertyId)) {
      res.status(400).json({ message: "Invalid property id" });
      return;
    }
    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: {
        id: true,
        name: true,
        managerCognitoId: true,
        landlordCognitoId: true,
      },
    });
    if (!property) {
      res.status(404).json({ message: "Property not found" });
      return;
    }
    const cfg = await resolvePayoutConfig(propertyId);
    res.json({ property, config: cfg });
  } catch (err) {
    console.error("[payout-config] get error:", err);
    res.status(500).json({ message: "Failed to load payout config" });
  }
}

// PUT /admin/properties/:propertyId/payout-config
// Body: { landlordRentSharePct, managerRentSharePct, agentFeeRecipientCognitoId?,
//         agentFeeRecipientType?, latePenaltyHavynPct?, latePenaltyLandlordPct? }
export async function updatePayoutConfig(req: Request, res: Response): Promise<void> {
  try {
    const propertyId = parseInt(req.params.propertyId, 10);
    if (isNaN(propertyId)) {
      res.status(400).json({ message: "Invalid property id" });
      return;
    }

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      res.status(404).json({ message: "Property not found" });
      return;
    }

    const adminRow = await prisma.admin.findUnique({ where: { cognitoId: req.user!.id } });

    const before = await prisma.propertyPayoutConfig.findUnique({ where: { propertyId } });

    const updated = await upsertPayoutConfig({
      propertyId,
      landlordRentSharePct: req.body.landlordRentSharePct,
      managerRentSharePct: req.body.managerRentSharePct,
      agentFeeRecipientCognitoId: req.body.agentFeeRecipientCognitoId,
      agentFeeRecipientType: req.body.agentFeeRecipientType,
      latePenaltyHavynPct: req.body.latePenaltyHavynPct,
      latePenaltyLandlordPct: req.body.latePenaltyLandlordPct,
      updatedByAdminId: adminRow?.id ?? null,
    });

    await recordAudit({
      action: "property_payout_config.admin_updated",
      entityType: "PropertyPayoutConfig",
      entityId: updated.id,
      before: before ?? undefined,
      after: updated,
      metadata: { adminId: adminRow?.id, propertyId },
    });

    res.json({ config: updated });
  } catch (err) {
    console.error("[payout-config] update error:", err);
    res.status(400).json({ message: (err as Error).message });
  }
}

// POST /admin/properties/:propertyId/payout-config/sync-paystack-split
// Idempotent: creates the Paystack Multi-Split group if Variant 2 is enabled,
// or updates the share allocation if shares changed.
export async function syncPaystackSplit(req: Request, res: Response): Promise<void> {
  try {
    const propertyId = parseInt(req.params.propertyId, 10);
    if (isNaN(propertyId)) {
      res.status(400).json({ message: "Invalid property id" });
      return;
    }
    const result = await ensureMultiSplitForProperty(propertyId);
    res.json(result);
  } catch (err) {
    console.error("[payout-config] sync-split error:", err);
    res.status(500).json({ message: (err as Error).message });
  }
}
