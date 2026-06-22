import { Request, Response } from "express";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { sendMaintenanceStatusUpdate } from "../lib/email";
import { tripleNotify } from "../lib/notifications";
import { compressPropertyImage } from "../lib/imageCompression";

const s3Client = new S3Client({ region: process.env.AWS_REGION });

export const createMaintenanceRequest = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { title, description, category, priority, propertyId } = req.body;

    // Verify tenant has a lease on the property
    const lease = await prisma.lease.findFirst({
      where: { propertyId: Number(propertyId), tenantCognitoId: cognitoId, endDate: { gte: new Date() } },
    });

    if (!lease) {
      res.status(403).json({ message: "You can only submit requests for properties you currently rent" });
      return;
    }

    // Photos of the issue (optional, multipart "photos" field)
    const files = (req.files as Express.Multer.File[]) || [];
    const photoUrls = (
      await Promise.all(
        files.map(async (file) => {
          const compressed = await compressPropertyImage(file.buffer);
          const baseName = (file.originalname || "img")
            .replace(/\.[^.]+$/, "")
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .slice(0, 80) || "img";
          const uploadResult = await new Upload({
            client: s3Client,
            params: {
              Bucket: process.env.S3_BUCKET_NAME!,
              Key: `maintenance/${Date.now()}-${baseName}.${compressed.ext}`,
              Body: compressed.data,
              ContentType: compressed.contentType,
            },
          }).done();
          return uploadResult.Location as string;
        })
      )
    ).filter((u): u is string => !!u);

    const request = await prisma.maintenanceRequest.create({
      data: {
        title, description,
        category: category || "General",
        priority: priority || "Medium",
        propertyId: Number(propertyId),
        tenantCognitoId: cognitoId,
        photoUrls,
      },
      include: { property: { select: { name: true } } },
    });

    res.status(201).json(request);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getMyMaintenanceRequests = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const requests = await prisma.maintenanceRequest.findMany({
      where: { tenantCognitoId: cognitoId },
      include: { property: { select: { id: true, name: true, photoUrls: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getPropertyMaintenanceRequests = async (req: Request, res: Response): Promise<void> => {
  try {
    const { propertyId } = req.params;
    const cognitoId = req.user?.id;

    // Verify manager owns the property
    const property = await prisma.property.findUnique({ where: { id: Number(propertyId) } });
    if (!property || property.managerCognitoId !== cognitoId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const requests = await prisma.maintenanceRequest.findMany({
      where: { propertyId: Number(propertyId) },
      include: { tenant: { select: { name: true, phoneNumber: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getManagerMaintenanceRequests = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const requests = await prisma.maintenanceRequest.findMany({
      where: { property: { managerCognitoId: cognitoId } },
      include: {
        property: { select: { id: true, name: true } },
        tenant: { select: { name: true, phoneNumber: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const updateMaintenanceStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { status, estimatedCost } = req.body;
    const callerId = req.user?.id;
    const callerRole = req.user?.role;
    if (!callerId || !callerRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const request = await prisma.maintenanceRequest.findUnique({
      where: { id: Number(id) },
      include: { property: true },
    });

    if (!request) {
      res.status(404).json({ message: "Request not found" });
      return;
    }

    const isMgr = request.property.managerCognitoId === callerId;
    const isOwner = request.property.landlordCognitoId === callerId;
    if (callerRole !== "admin" && !isMgr && !isOwner) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const updated = await prisma.maintenanceRequest.update({
      where: { id: Number(id) },
      data: {
        ...(status && { status }),
        ...(estimatedCost !== undefined && { estimatedCost: Number(estimatedCost) }),
        ...(status === "Completed" && { resolvedAt: new Date() }),
      },
      include: { tenant: true, property: true },
    });

    // Triple-notify tenant of maintenance status change
    if (status) {
      await tripleNotify({
        userCognitoId: updated.tenantCognitoId,
        userType: "tenant",
        type: "MaintenanceUpdate",
        title: "Maintenance Update",
        message: `Your maintenance request "${updated.title}" for "${updated.property.name}" is now ${status}.`,
        metadata: { requestId: updated.id, requestTitle: updated.title, status, propertyName: updated.property.name },
        socketEvent: "maintenance_update",
        socketData: { requestId: updated.id, requestTitle: updated.title, status, propertyName: updated.property.name },
        emailFn: () =>
          sendMaintenanceStatusUpdate({
            tenantEmail: updated.tenant.email,
            tenantName: updated.tenant.name,
            requestTitle: updated.title,
            status,
            propertyName: updated.property.name,
          }),
      });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
