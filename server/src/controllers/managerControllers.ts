import { Request, Response } from "express";
import { wktToGeoJSON } from "@terraformer/wkt";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { getManagerVerificationTier } from "../lib/profileCompleteness";
import { compressProfileImage } from "../lib/imageCompression";

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

export const getManager = async (req: Request, res: Response): Promise<void> => {

    try {
        const { cognitoId } = req.params;

        const manager = await prisma.manager.findUnique({
            where: { cognitoId }
        });

        if (manager) {
            res.json({
                ...manager,
                verificationTier: getManagerVerificationTier(manager),
            });
        } else {
            res.status(404).json({ message: "Manager not found" });
        }

    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving manager: ${error.message}` });
    }
};

export const createManager = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId, name, email, phoneNumber } = req.body;

        if (!req.user || req.user.id !== cognitoId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        // Check if Manager already exists
        const existingManager = await prisma.manager.findUnique({
            where: { cognitoId }
        });

        if (existingManager) {
            res.status(400).json({ message: "Manager already exists" });
            return;
        }

        // Create new manager
        const newManager = await prisma.manager.create({
            data: {
                cognitoId,
                name,
                email,
                phoneNumber
            }
        });

        res.status(201).json(newManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error creating manager: ${error.message}` });
    }
};

export const updateManager = async (req: Request, res: Response): Promise<void> => {
    try {
        const { name, email, phoneNumber, agencyName, agencyLicense, profileImageUrl } = req.body;
        const { cognitoId } = req.params;

        // Update Manager
        const updatedManager = await prisma.manager.update({
            where: { cognitoId },
            data: {
                name,
                email,
                phoneNumber,
                agencyName,
                agencyLicense,
                profileImageUrl,
            }
        });

        res.json(updatedManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating manager: ${error.message}` });
    }
};

export const uploadProfileImage = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;
        const file = req.file;

        if (!file) {
            res.status(400).json({ message: "No image file provided" });
            return;
        }

        const compressed = await compressProfileImage(file.buffer);
        const uploadParams = {
            Bucket: process.env.S3_BUCKET_NAME!,
            Key: `profiles/managers/${cognitoId}-${Date.now()}.${compressed.ext}`,
            Body: compressed.data,
            ContentType: compressed.contentType,
        };

        const uploadResult = await new Upload({
            client: s3Client,
            params: uploadParams,
        }).done();

        const profileImageUrl = uploadResult.Location;

        const updatedManager = await prisma.manager.update({
            where: { cognitoId },
            data: { profileImageUrl },
        });

        res.json(updatedManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error uploading profile image: ${error.message}` });
    }
};

export const submitVerificationDoc = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;
        const file = req.file;

        if (!file) {
            res.status(400).json({ message: "No document file provided" });
            return;
        }

        const manager = await prisma.manager.findUnique({ where: { cognitoId } });
        if (!manager) {
            res.status(404).json({ message: "Manager not found" });
            return;
        }

        if (manager.verificationStatus === "pending") {
            res.status(400).json({ message: "You already have a pending verification request" });
            return;
        }

        const uploadParams = {
            Bucket: process.env.S3_BUCKET_NAME!,
            Key: `verification/managers/${cognitoId}-${Date.now()}-${file.originalname}`,
            Body: file.buffer,
            ContentType: file.mimetype,
        };

        const uploadResult = await new Upload({
            client: s3Client,
            params: uploadParams,
        }).done();

        const updated = await prisma.manager.update({
            where: { cognitoId },
            data: {
                verificationDocUrl: uploadResult.Location,
                verificationStatus: "pending",
            },
        });

        res.json({ ...updated, verificationTier: getManagerVerificationTier(updated) });
    } catch (error: any) {
        res.status(500).json({ message: `Error submitting verification: ${error.message}` });
    }
};

export const uploadSignature = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;
        const file = req.file;

        if (!file) {
            res.status(400).json({ message: "No signature file provided" });
            return;
        }

        const uploadParams = {
            Bucket: process.env.S3_BUCKET_NAME!,
            Key: `signatures/managers/${cognitoId}-${Date.now()}.png`,
            Body: file.buffer,
            ContentType: "image/png",
        };

        const uploadResult = await new Upload({
            client: s3Client,
            params: uploadParams,
        }).done();

        const updated = await prisma.manager.update({
            where: { cognitoId },
            data: { signatureUrl: uploadResult.Location },
        });

        res.json({ signatureUrl: updated.signatureUrl });
    } catch (error: any) {
        res.status(500).json({ message: `Error uploading signature: ${error.message}` });
    }
};

export const getSignature = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;
        const manager = await prisma.manager.findUnique({
            where: { cognitoId },
            select: { signatureUrl: true },
        });

        if (!manager) { res.status(404).json({ message: "Manager not found" }); return; }

        res.json({ signatureUrl: manager.signatureUrl });
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving signature: ${error.message}` });
    }
};

export const getManagerProperties = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;

        const properties = await prisma.property.findMany({
            where: {
                managerCognitoId: cognitoId
            },
            include: {
                location: true
            }
        })

        const propertiesWithFormattedLocation = await Promise.all(
            properties.map(async (property) => {
                const coordinates: { coordinates: string }[] = await prisma.$queryRaw`SELECT ST_asText(coordinates) as coordinates from "Location" where id = ${property.location.id}`;

                // Changing the format of the coordinates
                const geoJSON: any = wktToGeoJSON(coordinates[0]?.coordinates || "");
                const longitude = geoJSON.coordinates[0];
                const latitude = geoJSON.coordinates[1];

                return {
                    ...property,
                    location: { // We are adding the coordinates to the property becos it is saved in a different format
                        ...property.location,
                        coordinates: {
                            longitude,
                            latitude
                        }
                    }
                }
            })
        )

        res.json(propertiesWithFormattedLocation);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving manager's properties: ${error.message}` });
    }
}

export const searchManagers = async (req: Request, res: Response): Promise<void> => {
    try {
        const { q } = req.query;
        if (!q || typeof q !== "string" || q.trim().length < 2) {
            res.json([]);
            return;
        }

        const managers = await prisma.manager.findMany({
            where: {
                OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { email: { contains: q, mode: "insensitive" } },
                    { agencyName: { contains: q, mode: "insensitive" } },
                ],
            },
            select: {
                cognitoId: true,
                name: true,
                email: true,
                phoneNumber: true,
                agencyName: true,
                isVerified: true,
                profileImageUrl: true,
            },
            take: 10,
        });

        res.json(managers);
    } catch (error: any) {
        res.status(500).json({ message: `Error searching managers: ${error.message}` });
    }
}