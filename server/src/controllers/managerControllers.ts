import { Request, Response } from "express";
import { wktToGeoJSON } from "@terraformer/wkt";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "../lib/prisma";
import { getManagerVerificationTier } from "../lib/profileCompleteness";
import { compressProfileImage } from "../lib/imageCompression";
import { SUBSCRIPTION_TIERS } from "../lib/subscriptionTiers";
import { findConflictingProfileRole } from "../lib/roleGuard";
import { sendWelcomeEmail } from "../lib/email";
import { emitToOps } from "../lib/socket";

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

        // Cross-role exclusivity — block if this sub already holds a
        // tenant/landlord profile (defense against role self-assignment).
        const conflict = await findConflictingProfileRole(cognitoId, "manager");
        if (conflict) {
            res.status(409).json({ message: `This account is already registered as a ${conflict}.` });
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

        // Welcome email — fire-and-forget so signup never blocks on SES.
        if (newManager.email) {
            sendWelcomeEmail({ email: newManager.email, name: newManager.name, userType: "manager" })
                .catch((err) => console.error("Welcome email error:", err.message));
        }

        res.status(201).json(newManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error creating manager: ${error.message}` });
    }
};

// Agency branding (logo + accent colour) is an Agency+ tier perk.
async function managerHasAgencyBranding(cognitoId: string): Promise<boolean> {
    const sub = await prisma.subscription.findFirst({
        where: { managerCognitoId: cognitoId, status: "Active" },
        select: { plan: true },
    });
    return !!(sub && SUBSCRIPTION_TIERS[sub.plan]?.hasAgencyBranding);
}

export const updateManager = async (req: Request, res: Response): Promise<void> => {
    try {
        const { name, email, phoneNumber, agencyName, agencyLicense, profileImageUrl, agencyBrandColor } = req.body;
        const { cognitoId } = req.params;

        // The brand colour is part of the Agency+ branding perk — only persist it
        // for managers whose tier includes branding.
        const brandingData: { agencyBrandColor?: string } = {};
        if (agencyBrandColor !== undefined && (await managerHasAgencyBranding(cognitoId))) {
            brandingData.agencyBrandColor = agencyBrandColor;
        }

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
                ...brandingData,
            }
        });

        res.json(updatedManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating manager: ${error.message}` });
    }
};

export const uploadAgencyLogo = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;
        const file = req.file;

        if (!file) {
            res.status(400).json({ message: "No image file provided" });
            return;
        }

        // Tier-gate: agency branding requires Agency or higher.
        if (!(await managerHasAgencyBranding(cognitoId))) {
            res.status(403).json({
                message: "Agency branding requires an Agency or Enterprise subscription",
                code: "BRANDING_UPGRADE_REQUIRED",
            });
            return;
        }

        const compressed = await compressProfileImage(file.buffer);
        const uploadParams = {
            Bucket: process.env.S3_BUCKET_NAME!,
            Key: `branding/managers/${cognitoId}-${Date.now()}.${compressed.ext}`,
            Body: compressed.data,
            ContentType: compressed.contentType,
        };

        const uploadResult = await new Upload({ client: s3Client, params: uploadParams }).done();
        const agencyLogoUrl = uploadResult.Location;

        const updatedManager = await prisma.manager.update({
            where: { cognitoId },
            data: { agencyLogoUrl },
        });

        res.json(updatedManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error uploading agency logo: ${error.message}` });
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

// ─── Submit Ownership / Authority-to-Let Document (Manager) ──
// Managing agents prove they are authorised to let a property (authorization
// letter, management agreement, power of attorney). Mirrors the landlord
// ownership-verification flow but is scoped to the property the manager runs.
export const submitOwnershipDocument = async (req: Request, res: Response): Promise<void> => {
    try {
        const managerCognitoId = req.user!.id;
        const { propertyId, documentType } = req.body;
        const file = req.file;

        if (!file) {
            res.status(400).json({ message: "No document file provided" });
            return;
        }

        const property = await prisma.property.findFirst({
            where: { id: Number(propertyId), managerCognitoId },
            select: { id: true, landlordCognitoId: true },
        });
        if (!property) {
            res.status(404).json({ message: "Property not found or not managed by you" });
            return;
        }

        const existing = await prisma.ownershipVerification.findFirst({
            where: { propertyId: Number(propertyId), status: "Pending" },
        });
        if (existing) {
            res.status(409).json({ message: "A pending verification already exists for this property" });
            return;
        }

        const uploadResult = await new Upload({
            client: s3Client,
            params: {
                Bucket: process.env.S3_BUCKET_NAME!,
                Key: `ownership/managers/${managerCognitoId}/${propertyId}-${Date.now()}-${file.originalname}`,
                Body: file.buffer,
                ContentType: file.mimetype,
            },
        }).done();

        const verification = await prisma.ownershipVerification.create({
            data: {
                propertyId: Number(propertyId),
                submittedByCognitoId: managerCognitoId,
                submitterRole: "manager",
                landlordCognitoId: property.landlordCognitoId ?? null,
                documentType: documentType as any,
                documentUrl: uploadResult.Location!,
            },
        });

        // Live-update the ownership review queue (top-level Ownership tab + ops).
        emitToOps("ownership_submitted", {
            verificationId: verification.id,
            propertyId: verification.propertyId,
        });

        res.status(201).json(verification);
    } catch (error: any) {
        res.status(500).json({ message: `Error submitting ownership document: ${error.message}` });
    }
};

// ─── Get My Ownership Submissions (Manager) ─────────────────
export const getMyOwnershipDocuments = async (req: Request, res: Response): Promise<void> => {
    try {
        const managerCognitoId = req.user!.id;
        const verifications = await prisma.ownershipVerification.findMany({
            where: { submittedByCognitoId: managerCognitoId },
            include: { property: { select: { id: true, name: true } } },
            orderBy: { createdAt: "desc" },
        });
        res.json(verifications);
    } catch (error: any) {
        res.status(500).json({ message: `Error fetching ownership documents: ${error.message}` });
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

// ─── Manager analytics dashboard ───────────────────────────────
// Tier-gated (Pro+). Mirrors the landlord analytics shape but is scoped to the
// agent's managed portfolio: their earnings are agency/legal/service payouts,
// and we surface the managed rent-roll (GMV) rather than rent-as-income.
export const getManagerAnalytics = async (req: Request, res: Response): Promise<void> => {
    try {
        const managerCognitoId = req.user!.id;

        // Tier-gate: analytics requires Pro or higher. Resolve the effective
        // subscription exactly like getMySubscription so the client gate and
        // this API gate never disagree: a still-entitled CancelPending plan
        // must count, and when more than one entitled row exists we take the
        // most recent paid one (an unordered findFirst could otherwise pick a
        // stale Free row and wrongly show the upgrade screen to a Pro agent).
        const entitledSubs = await prisma.subscription.findMany({
            where: { managerCognitoId, status: { in: ["Active", "CancelPending"] } },
            select: { plan: true },
            orderBy: { startDate: "desc" },
        });
        const managerSub = entitledSubs.find((s) => s.plan !== "Free") ?? entitledSubs[0];
        const plan = managerSub?.plan || "Free";
        const tierConfig = SUBSCRIPTION_TIERS[plan];
        // Earnings vs. analytics (uniform with getLandlordAnalytics): an agent's
        // own earnings KPIs + payout trend are ALWAYS free — never 403 here.
        // Only the deeper per-property performance/occupancy analytics are
        // tier-gated. Compute everything, attach the premium section only when
        // entitled, and flag `hasAnalytics` for the client.
        const hasAnalytics = !!tierConfig.hasAnalytics;

        // Managed properties
        const properties = await prisma.property.findMany({
            where: { managerCognitoId, status: { notIn: ["Removed"] } },
            select: { id: true, name: true, totalUnits: true, pricePerMonth: true, status: true },
        });
        const propertyIds = properties.map((p) => p.id);

        // Active leases → occupancy + managed rent roll
        const activeLeases = await prisma.lease.findMany({
            where: {
                propertyId: { in: propertyIds },
                leaseStatus: { in: ["Active", "Signed", "TenantSigned"] },
                endDate: { gte: new Date() },
            },
            select: { propertyId: true, rent: true, unitsLeased: true },
        });

        const occupancyByProperty = properties.map((p) => {
            const leases = activeLeases.filter((l) => l.propertyId === p.id);
            const occupiedUnits = leases.reduce((sum, l) => sum + l.unitsLeased, 0);
            return {
                propertyId: p.id,
                propertyName: p.name,
                totalUnits: p.totalUnits,
                occupiedUnits: Math.min(occupiedUnits, p.totalUnits),
                occupancyRate: p.totalUnits > 0 ? Math.round((Math.min(occupiedUnits, p.totalUnits) / p.totalUnits) * 100) : 0,
                monthlyRent: p.pricePerMonth,
            };
        });

        const totalUnits = properties.reduce((sum, p) => sum + p.totalUnits, 0);
        const totalOccupied = occupancyByProperty.reduce((sum, o) => sum + o.occupiedUnits, 0);
        const overallOccupancyRate = totalUnits > 0 ? Math.round((totalOccupied / totalUnits) * 100) : 0;
        const managedRentRoll = activeLeases.reduce((sum, l) => sum + l.rent, 0);

        // Earnings — agent payouts over the last 6 months
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

        const payouts = await prisma.payout.findMany({
            where: { recipientCognitoId: managerCognitoId, createdAt: { gte: sixMonthsAgo } },
            select: { amount: true, status: true, createdAt: true, feeType: true },
        });

        const monthlyEarnings: Record<string, number> = {};
        for (let i = 5; i >= 0; i--) {
            const d = new Date();
            d.setMonth(d.getMonth() - i);
            monthlyEarnings[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`] = 0;
        }
        for (const p of payouts) {
            if (p.status === "Completed" || p.status === "Sent") {
                const key = `${p.createdAt.getFullYear()}-${String(p.createdAt.getMonth() + 1).padStart(2, "0")}`;
                if (monthlyEarnings[key] !== undefined) monthlyEarnings[key] += p.amount;
            }
        }
        const earningsChart = Object.entries(monthlyEarnings).map(([month, amount]) => ({
            month,
            amount: Math.round(amount),
        }));

        const totalEarnings = payouts
            .filter((p) => p.status === "Completed" || p.status === "Sent")
            .reduce((sum, p) => sum + p.amount, 0);
        const pendingEarnings = payouts
            .filter((p) => p.status === "Pending")
            .reduce((sum, p) => sum + p.amount, 0);

        // Property views (last 30 days)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const viewCounts = await prisma.propertyView.groupBy({
            by: ["propertyId"],
            where: { propertyId: { in: propertyIds }, createdAt: { gte: thirtyDaysAgo } },
            _count: { id: true },
        });
        const viewsByProperty = viewCounts.reduce<Record<number, number>>((acc, v) => {
            acc[v.propertyId] = v._count.id;
            return acc;
        }, {});
        const totalViews = Object.values(viewsByProperty).reduce((sum, v) => sum + v, 0);

        const propertyPerformance = occupancyByProperty.map((o) => ({
            ...o,
            views30d: viewsByProperty[o.propertyId] || 0,
        }));

        res.json({
            hasAnalytics,
            summary: {
                totalProperties: properties.length,
                liveProperties: properties.filter((p) => p.status === "Live").length,
                totalUnits,
                totalOccupied,
                overallOccupancyRate,
                activeLeaseCount: activeLeases.length,
                managedRentRoll: Math.round(managedRentRoll),
                totalEarnings: Math.round(totalEarnings),
                pendingEarnings: Math.round(pendingEarnings),
                totalViews30d: totalViews,
            },
            earningsChart,
            propertyPerformance: hasAnalytics ? propertyPerformance : [],
        });
    } catch (error: any) {
        res.status(500).json({ message: `Error fetching analytics: ${error.message}` });
    }
}