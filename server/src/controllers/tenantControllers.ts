import { Request, Response } from "express";
import { wktToGeoJSON } from "@terraformer/wkt";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { getTenantVerificationTier } from "../lib/profileCompleteness";
import { compressProfileImage } from "../lib/imageCompression";
import { findConflictingProfileRole } from "../lib/roleGuard";
import { sendWelcomeEmail } from "../lib/email";

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

export const getTenant = async (req: Request, res: Response): Promise<void> => {

    try {
        const { cognitoId } = req.params;

        const tenant = await prisma.tenant.findUnique({
            where: { cognitoId },
            include: {
                favorites: true
            }
        });

        if (tenant) {
            res.json({
                ...tenant,
                verificationTier: getTenantVerificationTier(tenant),
            });
        } else {
            res.status(404).json({ message: "Tenant not found" });
        }

    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving tenant: ${error.message}` });
    }
};

export const createTenant = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId, name, email, phoneNumber } = req.body;

        // Enforce that the caller is creating a record for themselves
        if (!req.user || req.user.id !== cognitoId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        // Check if tenant already exists
        const existingTenant = await prisma.tenant.findUnique({
            where: { cognitoId }
        });

        if (existingTenant) {
            res.status(400).json({ message: "Tenant already exists" });
            return;
        }

        // Cross-role exclusivity — a sub that already holds a manager/landlord
        // profile cannot also become a tenant (defense against role self-assignment).
        const conflict = await findConflictingProfileRole(cognitoId, "tenant");
        if (conflict) {
            res.status(409).json({ message: `This account is already registered as a ${conflict}.` });
            return;
        }

        // Create new tenant
        const newTenant = await prisma.tenant.create({
            data: {
                cognitoId,
                name,
                email,
                phoneNumber
            }
        });

        // Welcome email — fire-and-forget so signup never blocks on SES.
        if (newTenant.email) {
            sendWelcomeEmail({ email: newTenant.email, name: newTenant.name, userType: "tenant" })
                .catch((err) => console.error("Welcome email error:", err.message));
        }

        res.status(201).json(newTenant);
    } catch (error: any) {
        res.status(500).json({ message: `Error creating tenant: ${error.message}` });
    }
};

export const updateTenant = async (req: Request, res: Response): Promise<void> => {
    try {
        const { name, email, phoneNumber, profileImageUrl, currentAddress } = req.body;
        const { cognitoId } = req.params;

        // Update tenant
        const updatedTenant = await prisma.tenant.update({
            where: { cognitoId },
            data: {
                name,
                email,
                phoneNumber,
                profileImageUrl,
                currentAddress,
            }
        });

        res.json(updatedTenant);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating tenant: ${error.message}` });
    }
};

export const getCurrentResidences = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;

        const properties = await prisma.property.findMany({
            where: {
                tenants: {
                    some: {
                        cognitoId
                    }
                }
            },
            include: {
                location: true
            }
        })

        const residencesWithFormattedLocation = await Promise.all(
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

        res.json(residencesWithFormattedLocation);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving manager's properties: ${error.message}` });
    }
}

export const addFavoriteProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId, propertyId } = req.params;

        const tenant = await prisma.tenant.findUnique({
            where: {
                cognitoId
            },
            include: {
                favorites: true
            }
        });

        const propertyIdNumber = Number(propertyId);
        const existingFavorites = tenant?.favorites || [];

        if (!existingFavorites.some((fav) => fav.id === propertyIdNumber)) {
            const updatedTenant = await prisma.tenant.update({
                where: {
                    cognitoId
                },
                data: {
                    favorites: {
                        connect: {
                            id: propertyIdNumber    
                        }
                    }
                },
                include: {
                    favorites: true
                }
            });

            res.json(updatedTenant);
        } else {
            res.status(409).json({ message: "Property already added as favorite" });
        }
    } catch (error: any) {
        res.status(500).json({ message: `Error adding favorite property: ${error.message}` });
    }
}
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
            Key: `profiles/tenants/${cognitoId}-${Date.now()}.${compressed.ext}`,
            Body: compressed.data,
            ContentType: compressed.contentType,
        };

        const uploadResult = await new Upload({
            client: s3Client,
            params: uploadParams,
        }).done();

        const profileImageUrl = uploadResult.Location;

        const updatedTenant = await prisma.tenant.update({
            where: { cognitoId },
            data: { profileImageUrl },
        });

        res.json(updatedTenant);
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

        const tenant = await prisma.tenant.findUnique({ where: { cognitoId } });
        if (!tenant) {
            res.status(404).json({ message: "Tenant not found" });
            return;
        }

        if (tenant.verificationStatus === "pending") {
            res.status(400).json({ message: "You already have a pending verification request" });
            return;
        }

        // Sanitise original name: strip path separators, control bytes, and
        // any character outside a safe filename charset.
        const safeName = (file.originalname || "file")
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .slice(0, 120);
        const uploadParams = {
            Bucket: process.env.S3_BUCKET_NAME!,
            Key: `verification/tenants/${cognitoId}-${Date.now()}-${safeName}`,
            Body: file.buffer,
            ContentType: file.mimetype,
        };

        const uploadResult = await new Upload({
            client: s3Client,
            params: uploadParams,
        }).done();

        const updated = await prisma.tenant.update({
            where: { cognitoId },
            data: {
                verificationDocUrl: uploadResult.Location,
                verificationStatus: "pending",
            },
        });

        res.json({ ...updated, verificationTier: getTenantVerificationTier(updated) });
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
            Key: `signatures/tenants/${cognitoId}-${Date.now()}.png`,
            Body: file.buffer,
            ContentType: "image/png",
        };

        const uploadResult = await new Upload({
            client: s3Client,
            params: uploadParams,
        }).done();

        const updated = await prisma.tenant.update({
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
        const tenant = await prisma.tenant.findUnique({
            where: { cognitoId },
            select: { signatureUrl: true },
        });

        if (!tenant) { res.status(404).json({ message: "Tenant not found" }); return; }

        res.json({ signatureUrl: tenant.signatureUrl });
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving signature: ${error.message}` });
    }
};

export const removeFavoriteProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId, propertyId } = req.params;

        const propertyIdNumber = Number(propertyId);

        const updatedTenant = await prisma.tenant.update({
            where: {
                cognitoId
            },
            data: {
                favorites: {
                    disconnect: {
                        id: propertyIdNumber    
                    }
                }
            },
            include: {
                favorites: true
            }
        });

        res.json(updatedTenant);
    } catch (error: any) {
        res.status(500).json({ message: `Error removing favorite property: ${error.message}` });
    }
}