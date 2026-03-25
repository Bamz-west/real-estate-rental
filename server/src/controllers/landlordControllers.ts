import { Request, Response } from "express";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { getLandlordVerificationTier } from "../lib/profileCompleteness";
import { compressProfileImage } from "../lib/imageCompression";

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

// ─── Get Landlord ────────────────────────────────────────────
export const getLandlord = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;

    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId },
      include: {
        properties: {
          select: { id: true, name: true, status: true },
        },
      },
    });

    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    const verificationTier = getLandlordVerificationTier(landlord);
    res.json({ ...landlord, verificationTier });
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving landlord: ${error.message}` });
  }
};

// ─── Create Landlord ─────────────────────────────────────────
export const createLandlord = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId, name, email, phoneNumber } = req.body;

    const existing = await prisma.landlord.findUnique({
      where: { cognitoId },
    });

    if (existing) {
      res.status(400).json({ message: "Landlord already exists" });
      return;
    }

    const landlord = await prisma.landlord.create({
      data: { cognitoId, name, email, phoneNumber },
    });

    res.status(201).json(landlord);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error creating landlord: ${error.message}` });
  }
};

// ─── Update Landlord ─────────────────────────────────────────
export const updateLandlord = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const { name, email, phoneNumber, profileImageUrl } = req.body;

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: { name, email, phoneNumber, profileImageUrl },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error updating landlord: ${error.message}` });
  }
};

// ─── Upload Profile Image ───────────────────────────────────
export const uploadProfileImage = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No image file provided" });
      return;
    }

    const compressed = await compressProfileImage(file.buffer);
    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `profiles/landlords/${cognitoId}-${Date.now()}.${compressed.ext}`,
        Body: compressed.data,
        ContentType: compressed.contentType,
      },
    }).done();

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: { profileImageUrl: uploadResult.Location },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error uploading profile image: ${error.message}` });
  }
};

// ─── Submit Verification Document ────────────────────────────
export const submitVerificationDoc = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No document file provided" });
      return;
    }

    const landlord = await prisma.landlord.findUnique({ where: { cognitoId } });
    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    if (landlord.verificationStatus === "pending") {
      res.status(400).json({ message: "You already have a pending verification request" });
      return;
    }

    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `verification/landlords/${cognitoId}-${Date.now()}-${file.originalname}`,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const updated = await prisma.landlord.update({
      where: { cognitoId },
      data: {
        verificationDocUrl: uploadResult.Location,
        verificationStatus: "pending",
      },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error submitting verification document: ${error.message}` });
  }
};

// ─── Get Landlord Properties ─────────────────────────────────
export const getLandlordProperties = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { cognitoId } = req.params;

    const properties = await prisma.property.findMany({
      where: { landlordCognitoId: cognitoId },
      include: { location: true, manager: { select: { name: true, email: true } } },
    });

    res.json(properties);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving landlord properties: ${error.message}` });
  }
};

// ─── Assign Agent to Property ────────────────────────────────
export const assignAgent = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;
    const { propertyId, managerCognitoId, agentCommission } = req.body;

    // Verify property belongs to this landlord
    const property = await prisma.property.findFirst({
      where: { id: Number(propertyId), landlordCognitoId },
    });

    if (!property) {
      res
        .status(404)
        .json({ message: "Property not found or not owned by you" });
      return;
    }

    // Verify manager exists
    const manager = await prisma.manager.findUnique({
      where: { cognitoId: managerCognitoId },
    });

    if (!manager) {
      res.status(404).json({ message: "Agent/Manager not found" });
      return;
    }

    const updated = await prisma.property.update({
      where: { id: Number(propertyId) },
      data: {
        managerCognitoId,
        agentCommission: agentCommission ? Number(agentCommission) : null,
      },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error assigning agent: ${error.message}` });
  }
};

// ─── Submit Ownership Verification ──────────────────────────
export const submitOwnershipVerification = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;
    const { propertyId, documentType } = req.body;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No document file provided" });
      return;
    }

    // Verify property belongs to this landlord
    const property = await prisma.property.findFirst({
      where: { id: Number(propertyId), landlordCognitoId },
    });

    if (!property) {
      res
        .status(404)
        .json({ message: "Property not found or not owned by you" });
      return;
    }

    // Check for existing pending verification
    const existing = await prisma.ownershipVerification.findFirst({
      where: {
        propertyId: Number(propertyId),
        landlordCognitoId,
        status: "Pending",
      },
    });

    if (existing) {
      res
        .status(409)
        .json({ message: "A pending verification already exists for this property" });
      return;
    }

    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `ownership/${landlordCognitoId}/${propertyId}-${Date.now()}-${file.originalname}`,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const verification = await prisma.ownershipVerification.create({
      data: {
        propertyId: Number(propertyId),
        landlordCognitoId,
        documentType: documentType as any,
        documentUrl: uploadResult.Location!,
      },
    });

    res.status(201).json(verification);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error submitting ownership verification: ${error.message}` });
  }
};

// ─── Get My Ownership Verifications ─────────────────────────
export const getMyOwnershipVerifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;

    const verifications = await prisma.ownershipVerification.findMany({
      where: { landlordCognitoId },
      include: { property: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json(verifications);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching verifications: ${error.message}` });
  }
};

// ─── Review Ownership Verification (Admin) ──────────────────
export const reviewOwnershipVerification = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, reviewNotes } = req.body;
    const adminCognitoId = req.user!.id;

    const verification = await prisma.ownershipVerification.findUnique({
      where: { id: Number(id) },
    });

    if (!verification) {
      res.status(404).json({ message: "Verification not found" });
      return;
    }

    if (verification.status !== "Pending") {
      res.status(400).json({
        message: `Cannot review a verification with status "${verification.status}"`,
      });
      return;
    }

    const newStatus = action === "approve" ? "Verified" : "Rejected";

    const updated = await prisma.ownershipVerification.update({
      where: { id: Number(id) },
      data: {
        status: newStatus,
        reviewedBy: adminCognitoId,
        reviewNotes: reviewNotes || null,
        reviewedAt: new Date(),
      },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error reviewing verification: ${error.message}` });
  }
};

// ─── Get All Ownership Verifications (Admin) ────────────────
export const getAllOwnershipVerifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status } = req.query;

    const verifications = await prisma.ownershipVerification.findMany({
      where: status ? { status: status as any } : undefined,
      include: {
        property: { select: { id: true, name: true } },
        landlord: { select: { name: true, email: true, cognitoId: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(verifications);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching verifications: ${error.message}` });
  }
};

// ─── Upload Management Agreement ─────────────────────────────
export const uploadManagementAgreement = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const landlordCognitoId = req.user!.id;
    const { propertyId } = req.body;
    const file = req.file;

    if (!file) {
      res.status(400).json({ message: "No document file provided" });
      return;
    }

    const property = await prisma.property.findFirst({
      where: { id: Number(propertyId), landlordCognitoId },
    });

    if (!property) {
      res
        .status(404)
        .json({ message: "Property not found or not owned by you" });
      return;
    }

    const uploadResult = await new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.S3_BUCKET_NAME!,
        Key: `agreements/${landlordCognitoId}/${propertyId}-${Date.now()}-${file.originalname}`,
        Body: file.buffer,
        ContentType: file.mimetype,
      },
    }).done();

    const updated = await prisma.property.update({
      where: { id: Number(propertyId) },
      data: { managementAgreementUrl: uploadResult.Location },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error uploading agreement: ${error.message}` });
  }
};
