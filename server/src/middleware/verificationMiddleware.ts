import { Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma";
import { isTenantProfileComplete, isManagerProfileComplete, isLandlordProfileComplete } from "../lib/profileCompleteness";

export const requireTenantProfileComplete = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const tenant = await prisma.tenant.findUnique({
      where: { cognitoId },
    });

    if (!tenant) {
      res.status(404).json({ message: "Tenant profile not found" });
      return;
    }

    const { complete, missing } = isTenantProfileComplete(tenant);
    if (!complete) {
      res.status(403).json({
        message: "Please complete your profile before performing this action",
        missingFields: missing,
      });
      return;
    }

    (req as any).tenantProfile = tenant;
    next();
  } catch (error: any) {
    res.status(500).json({ message: `Verification check failed: ${error.message}` });
  }
};

export const requireManagerProfileComplete = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const manager = await prisma.manager.findUnique({
      where: { cognitoId },
    });

    if (!manager) {
      res.status(404).json({ message: "Manager profile not found" });
      return;
    }

    const { complete, missing } = isManagerProfileComplete(manager);
    if (!complete) {
      res.status(403).json({
        message: "Please complete your profile before performing this action",
        missingFields: missing,
      });
      return;
    }

    (req as any).managerProfile = manager;
    next();
  } catch (error: any) {
    res.status(500).json({ message: `Verification check failed: ${error.message}` });
  }
};

export const requireProfileComplete = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const role = req.user?.role;

    if (!cognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    if (role === "manager") {
      const manager = await prisma.manager.findUnique({ where: { cognitoId } });
      if (!manager) { res.status(404).json({ message: "Manager profile not found" }); return; }
      const { complete, missing } = isManagerProfileComplete(manager);
      if (!complete) { res.status(403).json({ message: "Please complete your profile", missingFields: missing }); return; }
      (req as any).managerProfile = manager;
    } else if (role === "landlord") {
      const landlord = await prisma.landlord.findUnique({ where: { cognitoId } });
      if (!landlord) { res.status(404).json({ message: "Landlord profile not found" }); return; }
      const { complete, missing } = isLandlordProfileComplete(landlord);
      if (!complete) { res.status(403).json({ message: "Please complete your profile", missingFields: missing }); return; }
      (req as any).landlordProfile = landlord;
    } else {
      res.status(403).json({ message: "Only managers and landlords can perform this action" });
      return;
    }

    next();
  } catch (error: any) {
    res.status(500).json({ message: `Verification check failed: ${error.message}` });
  }
};
