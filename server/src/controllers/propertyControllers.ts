import { Request, Response } from "express";
import axios from "axios"
import { Prisma } from "@prisma/client";
import { Location } from "@prisma/client";
import { wktToGeoJSON } from "@terraformer/wkt";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage"
import { prisma } from "../lib/prisma";
import { compressPropertyImage } from "../lib/imageCompression";
import { cached, invalidateCache } from "../lib/cache";
import { SUBSCRIPTION_TIERS } from "../lib/subscriptionTiers";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";
import { analyzeListingFraud } from "../lib/fraudDetection";

const s3Client = new S3Client({
    region: process.env.AWS_REGION
});

export const getProperties = async (req: Request, res: Response): Promise<void> => {

    try {
        const {
            favoriteIds,
            priceMin,
            priceMax,
            beds,
            baths,
            propertyType,
            squareFeetMin,
            squareFeetMax,
            amenities,
            availableFrom,
            latitude,
            longitude,
            location,
            neighborhood,
            isFurnished,
            isServiced,
            listingMode,
            nightlyPriceMin,
            nightlyPriceMax,
            page,
            limit,
        } = req.query;

        const pageNum = Math.max(1, parseInt(page as string) || 1);
        const limitNum = Math.min(50, Math.max(1, parseInt(limit as string) || 12));
        const offset = (pageNum - 1) * limitNum;

        let whereConditions: Prisma.Sql[] = [];

        // Only show Live properties in public search (unless fetching favorites)
        if (!favoriteIds) {
            whereConditions.push(
                Prisma.sql`p.status = 'Live'::"ListingStatus"`
            );
            // Exclude fully booked/leased properties: totalUnits must exceed
            // (active leases + approved-but-not-yet-leased applications + active bookings)
            whereConditions.push(
                Prisma.sql`p."totalUnits" > (
                    COALESCE((
                        SELECT SUM(l."unitsLeased")::int FROM "Lease" l
                        WHERE l."propertyId" = p.id
                          AND l."leaseStatus" IN ('Pending'::"LeaseStatus",'TenantSigned'::"LeaseStatus",'Signed'::"LeaseStatus",'Active'::"LeaseStatus")
                          AND l."endDate" > NOW()
                    ), 0)
                    + COALESCE((
                        SELECT SUM(a."unitsRequested")::int FROM "Application" a
                        WHERE a."propertyId" = p.id
                          AND a."status" = 'Approved'::"ApplicationStatus"
                          AND a."leaseId" IS NULL
                    ), 0)
                    + COALESCE((
                        SELECT SUM(b."unitsBooked")::int FROM "Booking" b
                        WHERE b."propertyId" = p.id
                          AND b."status" IN ('Pending'::"BookingStatus",'Confirmed'::"BookingStatus",'CheckedIn'::"BookingStatus")
                          AND b."checkOut" > NOW()
                    ), 0)
                )`
            );
        }

        if (favoriteIds) {
            const favoriteIdsArray = (favoriteIds as string).split(",").map(Number);
            whereConditions.push(
                Prisma.sql`p.id IN (${Prisma.join(favoriteIdsArray)})`
            );
        };

        if (priceMin) {
            whereConditions.push(
                Prisma.sql`p."pricePerMonth" >= ${Number(priceMin)}`
            );
        };
        
        if (priceMax) {
            whereConditions.push(
                Prisma.sql`p."pricePerMonth" <= ${Number(priceMax)}`
            );
        };
        
        if (beds && beds !== "any") {
            whereConditions.push(
                Prisma.sql`p.beds >= ${Number(beds)}`
            );
        };
        
        if (baths && baths !== "any") {
            whereConditions.push(
                Prisma.sql`p.baths >= ${Number(baths)}`
            );
        };
        
        if (squareFeetMin) {
            whereConditions.push(
                Prisma.sql`p."squareFeet" >= ${Number(squareFeetMin)}`
            );
        };
        
        if (squareFeetMax) {
            whereConditions.push(
                Prisma.sql`p."squareFeet" <= ${Number(squareFeetMax)}`
            );
        };

        if (propertyType && propertyType !== "any") {
            whereConditions.push(
                Prisma.sql`p."propertyType" = ${propertyType}::"PropertyType"`
            );
        };

        if (amenities && amenities !== "any") {
            const amenitiesArray = (amenities as string).split(",");
            whereConditions.push(
                Prisma.sql`p."amenities" @> ${amenitiesArray}` // To check if one of the amenities is in the amenitiesArray
            );
        };

        if (availableFrom && availableFrom !== "any") {
            const availableFromDate = typeof availableFrom === "string" ? availableFrom : null;

            if (availableFromDate) {
                const date = new Date(availableFromDate);

                if (!isNaN(date.getTime())) {
                    whereConditions.push(
                        Prisma.sql`EXISTS (
                            SELECT 1 FROM "Lease" lease
                            WHERE lease."propertyId" = p.id
                            AND lease."startDate" <= ${date.toISOString()}
                        )`
                    );
                }
            }
        };

        if (neighborhood && neighborhood !== "any") {
            whereConditions.push(
                Prisma.sql`p."neighborhood" = ${neighborhood as string}`
            );
        }

        if (isFurnished && isFurnished !== "any") {
            whereConditions.push(
                Prisma.sql`p."isFurnished" = ${isFurnished === "true"}`
            );
        }

        if (isServiced && isServiced !== "any") {
            whereConditions.push(
                Prisma.sql`p."isServiced" = ${isServiced === "true"}`
            );
        }

        if (listingMode && listingMode !== "any") {
            if (listingMode === "Shortlet") {
                // Show Shortlet and Both
                whereConditions.push(
                    Prisma.sql`p."listingMode" IN ('Shortlet'::"ListingMode", 'Both'::"ListingMode")`
                );
            } else if (listingMode === "LongTerm") {
                // Show LongTerm and Both
                whereConditions.push(
                    Prisma.sql`p."listingMode" IN ('LongTerm'::"ListingMode", 'Both'::"ListingMode")`
                );
            }
        }

        if (nightlyPriceMin) {
            whereConditions.push(
                Prisma.sql`p."nightlyPrice" >= ${Number(nightlyPriceMin)}`
            );
        }

        if (nightlyPriceMax) {
            whereConditions.push(
                Prisma.sql`p."nightlyPrice" <= ${Number(nightlyPriceMax)}`
            );
        }

        // Location-based filtering: city match first, then coordinate radius
        let locationSearched = false;
        if (latitude && longitude) {
            const lat = parseFloat(latitude as string);
            const lng = parseFloat(longitude as string);
            const radiusInKilometers = 25;
            const degrees = radiusInKilometers / 111;

            whereConditions.push(Prisma.sql`ST_DWithin(
                    l.coordinates::geometry,
                    ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326),
                    ${degrees}
                )`);
            locationSearched = true;
        }

        const whereClause =
            whereConditions.length > 0
                ? Prisma.sql`WHERE ${Prisma.join(whereConditions, " AND ")}`
                : Prisma.empty;

        // Get total count
        const countQuery = Prisma.sql`
            SELECT COUNT(*)::int as total
            FROM "Property" p
            JOIN "Location" l ON p."locationId" = l.id
            ${whereClause}
        `;

        const countResult = await prisma.$queryRaw<[{ total: number }]>(countQuery);
        let total = countResult[0]?.total || 0;

        // If no results found with location search, find nearby cities with listings
        let nearbyCities: string[] = [];
        if (total === 0 && locationSearched && latitude && longitude) {
            const lat = parseFloat(latitude as string);
            const lng = parseFloat(longitude as string);
            const nearbyDegrees = 150 / 111; // ~150km radius for suggestions

            const nearby = await prisma.$queryRaw<{ city: string; count: number }[]>(Prisma.sql`
                SELECT l.city, COUNT(*)::int as count
                FROM "Property" p
                JOIN "Location" l ON p."locationId" = l.id
                WHERE p.status = 'Live'::"ListingStatus"
                AND ST_DWithin(
                    l.coordinates::geometry,
                    ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326),
                    ${nearbyDegrees}
                )
                GROUP BY l.city
                ORDER BY count DESC
                LIMIT 5
            `);
            nearbyCities = nearby.map((r) => r.city);
        }

        const finalWhereClause =
            whereConditions.length > 0
                ? Prisma.sql`WHERE ${Prisma.join(whereConditions, " AND ")}`
                : Prisma.empty;

        const completeQuery = Prisma.sql`
            SELECT
                p.*,
                json_build_object(
                    'id', l.id,
                    'address', l.address,
                    'city', l.city,
                    'state', l.state,
                    'country', l.country,
                    'postalCode', l."postalCode",
                    'coordinates', json_build_object(
                        'longitude', ST_X(l."coordinates"::geometry),
                        'latitude', ST_Y(l."coordinates"::geometry)
                    )
                ) as location
            FROM "Property" p
            JOIN "Location" l ON p."locationId" = l.id
            ${finalWhereClause}
            ORDER BY
                CASE WHEN p."promotedUntil" > NOW() THEN 0 ELSE 1 END,
                p."postedDate" DESC
            LIMIT ${limitNum}
            OFFSET ${offset}
        `;

        const properties: any[] = await prisma.$queryRaw(completeQuery);

        // Enrich properties with landlord badge info
        const landlordIds = [...new Set(properties.map(p => p.landlordCognitoId).filter(Boolean))];
        let badgeMap: Record<string, string | null> = {};
        if (landlordIds.length > 0) {
            const landlordSubs = await prisma.landlordSubscription.findMany({
                where: { landlordCognitoId: { in: landlordIds }, status: "Active" },
                select: { landlordCognitoId: true, plan: true },
            });
            for (const sub of landlordSubs) {
                badgeMap[sub.landlordCognitoId] = LANDLORD_SUBSCRIPTION_TIERS[sub.plan].badgeType;
            }
        }

        const enrichedProperties = properties.map(p => ({
            ...p,
            landlordBadge: p.landlordCognitoId ? (badgeMap[p.landlordCognitoId] || null) : null,
        }));

        res.json({
            properties: enrichedProperties,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                totalPages: Math.ceil(total / limitNum),
            },
            ...(nearbyCities.length > 0 && { nearbyCities }),
        });
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving properties: ${error.message}` });
    }
};

export const getProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const cacheKey = `property:${id}`;

        const result = await cached(cacheKey, 300, async () => {
            const property = await prisma.property.findUnique({
                where: {
                    id: Number(id)
                },
                include: {
                    location: true,
                    manager: {
                        select: {
                            cognitoId: true,
                            name: true,
                            email: true,
                            phoneNumber: true,
                            profileImageUrl: true,
                            isVerified: true,
                            agencyName: true,
                            agencyLicense: true,
                        }
                    }
                }
            });

            if (!property) return null;

            const coordinates: { coordinates: string }[] = await prisma.$queryRaw`SELECT ST_asText(coordinates) as coordinates from "Location" where id = ${property.location.id}`;

            const geoJSON: any = wktToGeoJSON(coordinates[0]?.coordinates || "");
            const longitude = geoJSON.coordinates[0];
            const latitude = geoJSON.coordinates[1];

            const activeLeaseUnits = await prisma.lease.aggregate({
                where: {
                    propertyId: property.id,
                    endDate: { gte: new Date() },
                    leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
                },
                _sum: { unitsLeased: true },
            });
            const reservedAppUnits = await prisma.application.aggregate({
                where: {
                    propertyId: property.id,
                    status: "Approved",
                    leaseId: null,
                },
                _sum: { unitsRequested: true },
            });
            const activeBookingUnits = await prisma.booking.aggregate({
                where: {
                    propertyId: property.id,
                    status: { in: ["Pending", "Confirmed", "CheckedIn"] },
                    checkOut: { gt: new Date() },
                },
                _sum: { unitsBooked: true },
            });
            const occupiedUnits =
                (activeLeaseUnits._sum.unitsLeased || 0) +
                (reservedAppUnits._sum.unitsRequested || 0) +
                (activeBookingUnits._sum.unitsBooked || 0);
            const availableUnits = Math.max(0, property.totalUnits - occupiedUnits);

            // Lookup landlord badge
            let landlordBadge: string | null = null;
            if (property.landlordCognitoId) {
                const landlordSub = await prisma.landlordSubscription.findFirst({
                    where: { landlordCognitoId: property.landlordCognitoId, status: "Active" },
                    select: { plan: true },
                });
                if (landlordSub) {
                    landlordBadge = LANDLORD_SUBSCRIPTION_TIERS[landlordSub.plan].badgeType;
                }
            }

            return {
                ...property,
                availableUnits,
                landlordBadge,
                location: {
                    ...property.location,
                    coordinates: { longitude, latitude }
                }
            };
        });

        if (result) {
            res.json(result);
        }
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving property: ${error.message}` });
    }
}

export const createProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const files = req.files as Express.Multer.File[];
        const { address, city, state, country, postalCode, managerCognitoId: bodyManagerId, ...propertyData } = req.body;

        const userRole = req.user!.role;
        const userCognitoId = req.user!.id;

        // Determine who manages this property
        // If landlord creates: they are the manager unless they specify one, and they are the owner
        let managerCognitoId = bodyManagerId || userCognitoId;
        let landlordCognitoId: string | null = null;

        if (userRole === "landlord") {
            landlordCognitoId = userCognitoId;
            // Landlord acts as their own manager — we need a Manager record to exist
            // If no manager record for this landlord, we skip the subscription check
            const managerExists = await prisma.manager.findUnique({
                where: { cognitoId: managerCognitoId },
            });
            if (!managerExists) {
                // Auto-create a shadow manager record for the landlord
                const landlord = (req as any).landlordProfile || await prisma.landlord.findUnique({ where: { cognitoId: userCognitoId } });
                await prisma.manager.create({
                    data: {
                        cognitoId: userCognitoId,
                        name: landlord!.name,
                        email: landlord!.email,
                        phoneNumber: landlord!.phoneNumber,
                    },
                });
            }
        }

        // ── Listing limit check + self-manage gate ──
        if (userRole === "landlord") {
            const landlordSub = await prisma.landlordSubscription.findFirst({
                where: { landlordCognitoId: userCognitoId, status: "Active" },
                orderBy: { startDate: "desc" },
            });

            const landlordPlan = landlordSub?.plan || "Basic";
            const landlordTier = LANDLORD_SUBSCRIPTION_TIERS[landlordPlan];

            // Self-manage gate: Basic landlords must assign an agent
            const isSelfManaging = !bodyManagerId || bodyManagerId === userCognitoId;
            if (!landlordTier.canSelfManage && isSelfManaging) {
                res.status(403).json({
                    message: "Your Basic plan requires you to assign a property agent. Please select an agent or upgrade to Professional.",
                    code: "AGENT_REQUIRED",
                    currentPlan: landlordPlan,
                });
                return;
            }

            const currentListingCount = await prisma.property.count({
                where: {
                    landlordCognitoId: userCognitoId,
                    status: { notIn: ["Removed"] },
                },
            });

            if (currentListingCount >= landlordTier.listingLimit) {
                res.status(403).json({
                    message: `Your ${landlordPlan} plan allows a maximum of ${landlordTier.listingLimit} listings. Please upgrade your subscription.`,
                    code: "LISTING_LIMIT_REACHED",
                    currentCount: currentListingCount,
                    limit: landlordTier.listingLimit,
                    currentPlan: landlordPlan,
                });
                return;
            }
        } else {
            const activeSubscription = await prisma.subscription.findFirst({
                where: { managerCognitoId, status: "Active" },
                orderBy: { startDate: "desc" },
            });

            const plan = activeSubscription?.plan || "Free";
            const tierConfig = SUBSCRIPTION_TIERS[plan];

            const currentListingCount = await prisma.property.count({
                where: {
                    managerCognitoId,
                    status: { notIn: ["Removed"] },
                },
            });

            if (currentListingCount >= tierConfig.listingLimit) {
                res.status(403).json({
                    message: `Your ${plan} plan allows a maximum of ${tierConfig.listingLimit} listings. Please upgrade your subscription.`,
                    code: "LISTING_LIMIT_REACHED",
                    currentCount: currentListingCount,
                    limit: tierConfig.listingLimit,
                    currentPlan: plan,
                });
                return;
            }
        }

        const photoUrls = await Promise.all(
            files.map(async (file) => {
                const compressed = await compressPropertyImage(file.buffer);
                const baseName = (file.originalname || "img")
                    .replace(/\.[^.]+$/, "")
                    .replace(/[^a-zA-Z0-9._-]/g, "_")
                    .slice(0, 80) || "img";
                const uploadParams = {
                    Bucket: process.env.S3_BUCKET_NAME!,
                    Key: `properties/${Date.now()}-${baseName}.${compressed.ext}`,
                    Body: compressed.data,
                    ContentType: compressed.contentType,
                };

                const uploadResult = await new Upload({
                    client: s3Client,
                    params: uploadParams
                }).done();

                return uploadResult.Location as string;
            })
        );
        const safePhotoUrls = photoUrls.filter((u): u is string => !!u);

        // Use client-provided lat/lng (from Google Places) or fall back to Nominatim
        let longitude = 0;
        let latitude = 0;

        if (propertyData.latitude && propertyData.longitude) {
            latitude = parseFloat(propertyData.latitude);
            longitude = parseFloat(propertyData.longitude);
        } else {
            const geocodingUrl = `https://nominatim.openstreetmap.org/search?${new URLSearchParams(
                {
                    street: address,
                    city,
                    country,
                    postalcode: postalCode,
                    format: "json",
                    limit: "1"
                }
            ).toString()}`;

            const geocodingResponse = await axios.get(geocodingUrl, {
                headers: {
                    "User-Agent": "RealEstateRental (fabamiseadeolu@gmail.com)"
                },
                timeout: 5000,
                maxRedirects: 0,
            });

            if (geocodingResponse.data[0]?.lon && geocodingResponse.data[0]?.lat) {
                longitude = parseFloat(geocodingResponse.data[0].lon);
                latitude = parseFloat(geocodingResponse.data[0].lat);
            }
        }

        // Create Location
        const [location] = await prisma.$queryRaw<Location[]>`
            INSERT INTO "Location" (address, city, state, country, "postalCode", coordinates)
            VALUES (${address}, ${city}, ${state}, ${country}, ${postalCode}, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
            RETURNING id, address, city, state, country, "postalCode", ST_AsText(coordinates) as coordinates;
        `;

        // Verified managers/landlords get auto-approved listings
        const managerProfile = (req as any).managerProfile;
        const landlordProfile = (req as any).landlordProfile;
        const initialStatus = (managerProfile?.isVerified || landlordProfile?.isVerified) ? "Live" : "Draft";

        // Build payload via explicit allow-list. NEVER spread req.body into a
        // Prisma create — fields like `status`, `verifiedAt`, `promotedUntil`,
        // `averageRating`, `numberOfReviews`, `fraudScore`, `landlordCognitoId`
        // must be set by the server, not the client.
        const toStr = (v: any) => (typeof v === "string" ? v : v == null ? null : String(v));
        const toBool = (v: any) => v === "true" || v === true;
        const toFloat = (v: any) => {
            if (v === undefined || v === null || v === "") return null;
            const n = parseFloat(v);
            return Number.isFinite(n) ? n : null;
        };
        const toInt = (v: any) => {
            if (v === undefined || v === null || v === "") return null;
            const n = parseInt(v, 10);
            return Number.isFinite(n) ? n : null;
        };

        const pricePerMonth = toFloat(propertyData.pricePerMonth);
        const securityDeposit = toFloat(propertyData.securityDeposit);
        const applicationFee = toFloat(propertyData.applicationFee);
        const beds = toInt(propertyData.beds);
        const baths = toFloat(propertyData.baths);
        const squareFeet = toInt(propertyData.squareFeet);
        if (
            pricePerMonth == null || pricePerMonth <= 0 ||
            securityDeposit == null || securityDeposit < 0 ||
            applicationFee == null || applicationFee < 0 ||
            beds == null || baths == null || squareFeet == null
        ) {
            res.status(400).json({ message: "Missing or invalid required pricing/size fields" });
            return;
        }

        const newProperty = await prisma.property.create({
            data: {
                name: toStr(propertyData.name) || "Untitled",
                description: toStr(propertyData.description) || "",
                propertyType: propertyData.propertyType,
                photoUrls: safePhotoUrls,
                status: initialStatus,
                ...(initialStatus === "Live" && { verifiedAt: new Date() }),
                locationId: location.id,
                managerCognitoId,
                ...(landlordCognitoId && { landlordCognitoId }),
                amenities: typeof propertyData.amenities === "string"
                    ? propertyData.amenities.split(",").map((s: string) => s.trim()).filter(Boolean)
                    : Array.isArray(propertyData.amenities) ? propertyData.amenities : [],
                highlights: typeof propertyData.highlights === "string"
                    ? propertyData.highlights.split(",").map((s: string) => s.trim()).filter(Boolean)
                    : Array.isArray(propertyData.highlights) ? propertyData.highlights : [],
                isPetsAllowed: toBool(propertyData.isPetsAllowed),
                isParkingIncluded: toBool(propertyData.isParkingIncluded),
                isFurnished: toBool(propertyData.isFurnished),
                isServiced: toBool(propertyData.isServiced),
                pricePerMonth,
                pricePerAnnum: toFloat(propertyData.pricePerAnnum),
                securityDeposit,
                applicationFee,
                serviceFee: toFloat(propertyData.serviceFee),
                agencyFee: toFloat(propertyData.agencyFee),
                legalFee: toFloat(propertyData.legalFee),
                beds,
                baths,
                squareFeet,
                neighborhood: toStr(propertyData.neighborhood),
                videoTourUrl: toStr(propertyData.videoTourUrl),
                totalUnits: toInt(propertyData.totalUnits) ?? 1,
                listingMode: propertyData.listingMode || "LongTerm",
                nightlyPrice: toFloat(propertyData.nightlyPrice),
                minNights: toInt(propertyData.minNights) ?? 1,
                maxNights: toInt(propertyData.maxNights) ?? 30,
                cleaningFee: toFloat(propertyData.cleaningFee),
                cautionDeposit: toFloat(propertyData.cautionDeposit),
                instantBook: toBool(propertyData.instantBook),
                checkInTime: toStr(propertyData.checkInTime),
                checkOutTime: toStr(propertyData.checkOutTime),
                houseRules: toStr(propertyData.houseRules),
                cancellationPolicy: propertyData.cancellationPolicy || null,
                paymentFrequency: propertyData.paymentFrequency || "Monthly",
            },
            include: {
                location: true,
                manager: true
            }
        });

        // Invalidate caches affected by new property
        invalidateCache("featured:");
        invalidateCache("city-stats");

        // Run fraud analysis asynchronously (does not block response)
        analyzeListingFraud({
            id: newProperty.id,
            name: newProperty.name,
            description: newProperty.description,
            pricePerMonth: newProperty.pricePerMonth,
            neighborhood: newProperty.neighborhood,
            propertyType: newProperty.propertyType,
            beds: newProperty.beds,
            squareFeet: newProperty.squareFeet,
            photoUrls: newProperty.photoUrls,
            managerCognitoId: newProperty.managerCognitoId,
        }).catch((err) => console.error("[FRAUD] Analysis failed:", err.message));

        res.status(201).json(newProperty);
    } catch (error: any) {
        res.status(500).json({ message: `Error creating property: ${error.message}` });
    }
}

export const updateProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const { address, city, state, country, postalCode, ...propertyData } = req.body;

        const existingProperty = await prisma.property.findUnique({
            where: { id: Number(id) },
            include: { location: true }
        });

        if (!existingProperty) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        // Verify ownership — manager, owning landlord, or admin
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        const isManager = existingProperty.managerCognitoId === callerId;
        const isLandlord = existingProperty.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isManager && !isLandlord) {
            res.status(403).json({ message: "You can only edit your own properties" });
            return;
        }

        // Update location if address fields provided
        if (address || city || state || country || postalCode) {
            await prisma.location.update({
                where: { id: existingProperty.locationId },
                data: {
                    ...(address && { address }),
                    ...(city && { city }),
                    ...(state && { state }),
                    ...(country && { country }),
                    ...(postalCode && { postalCode }),
                }
            });
        }

        // Build update data, only including fields that were provided
        const updateData: Record<string, any> = {};
        if (propertyData.name !== undefined) updateData.name = propertyData.name;
        if (propertyData.description !== undefined) updateData.description = propertyData.description;
        if (propertyData.pricePerMonth !== undefined) updateData.pricePerMonth = parseFloat(propertyData.pricePerMonth);
        if (propertyData.securityDeposit !== undefined) updateData.securityDeposit = parseFloat(propertyData.securityDeposit);
        if (propertyData.applicationFee !== undefined) updateData.applicationFee = parseFloat(propertyData.applicationFee);
        if (propertyData.beds !== undefined) updateData.beds = parseInt(propertyData.beds);
        if (propertyData.baths !== undefined) updateData.baths = parseFloat(propertyData.baths);
        if (propertyData.squareFeet !== undefined) updateData.squareFeet = parseInt(propertyData.squareFeet);
        if (propertyData.propertyType !== undefined) updateData.propertyType = propertyData.propertyType;
        if (propertyData.isPetsAllowed !== undefined) updateData.isPetsAllowed = propertyData.isPetsAllowed === "true" || propertyData.isPetsAllowed === true;
        if (propertyData.isParkingIncluded !== undefined) updateData.isParkingIncluded = propertyData.isParkingIncluded === "true" || propertyData.isParkingIncluded === true;
        if (propertyData.amenities !== undefined) {
            updateData.amenities = typeof propertyData.amenities === "string" ? propertyData.amenities.split(",") : propertyData.amenities;
        }
        if (propertyData.highlights !== undefined) {
            updateData.highlights = typeof propertyData.highlights === "string" ? propertyData.highlights.split(",") : propertyData.highlights;
        }
        if (propertyData.neighborhood !== undefined) updateData.neighborhood = propertyData.neighborhood;
        if (propertyData.isFurnished !== undefined) updateData.isFurnished = propertyData.isFurnished === "true" || propertyData.isFurnished === true;
        if (propertyData.isServiced !== undefined) updateData.isServiced = propertyData.isServiced === "true" || propertyData.isServiced === true;
        if (propertyData.pricePerAnnum !== undefined) updateData.pricePerAnnum = propertyData.pricePerAnnum ? parseFloat(propertyData.pricePerAnnum) : null;
        if (propertyData.serviceFee !== undefined) updateData.serviceFee = propertyData.serviceFee ? parseFloat(propertyData.serviceFee) : null;
        if (propertyData.agencyFee !== undefined) updateData.agencyFee = propertyData.agencyFee ? parseFloat(propertyData.agencyFee) : null;
        if (propertyData.legalFee !== undefined) updateData.legalFee = propertyData.legalFee ? parseFloat(propertyData.legalFee) : null;
        if (propertyData.videoTourUrl !== undefined) updateData.videoTourUrl = propertyData.videoTourUrl || null;
        if (propertyData.listingMode !== undefined) updateData.listingMode = propertyData.listingMode;
        if (propertyData.nightlyPrice !== undefined) updateData.nightlyPrice = propertyData.nightlyPrice ? parseFloat(propertyData.nightlyPrice) : null;
        if (propertyData.minNights !== undefined) updateData.minNights = parseInt(propertyData.minNights);
        if (propertyData.maxNights !== undefined) updateData.maxNights = parseInt(propertyData.maxNights);
        if (propertyData.cleaningFee !== undefined) updateData.cleaningFee = propertyData.cleaningFee ? parseFloat(propertyData.cleaningFee) : null;
        if (propertyData.cautionDeposit !== undefined) updateData.cautionDeposit = propertyData.cautionDeposit ? parseFloat(propertyData.cautionDeposit) : null;
        if (propertyData.instantBook !== undefined) updateData.instantBook = propertyData.instantBook === "true" || propertyData.instantBook === true;
        if (propertyData.checkInTime !== undefined) updateData.checkInTime = propertyData.checkInTime || null;
        if (propertyData.checkOutTime !== undefined) updateData.checkOutTime = propertyData.checkOutTime || null;
        if (propertyData.houseRules !== undefined) updateData.houseRules = propertyData.houseRules || null;
        if (propertyData.cancellationPolicy !== undefined) updateData.cancellationPolicy = propertyData.cancellationPolicy || null;

        const updatedProperty = await prisma.property.update({
            where: { id: Number(id) },
            data: updateData,
            include: {
                location: true,
                manager: true
            }
        });

        invalidateCache(`property:${id}`);
        invalidateCache("featured:");

        res.json(updatedProperty);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating property: ${error.message}` });
    }
}

export const submitForReview = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;

        const property = await prisma.property.findUnique({
            where: { id: Number(id) },
        });

        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        const submitterId = req.user?.id;
        const submitterRole = req.user?.role;
        const isPropMgr = property.managerCognitoId === submitterId;
        const isPropOwner = property.landlordCognitoId === submitterId;
        if (submitterRole !== "admin" && !isPropMgr && !isPropOwner) {
            res.status(403).json({ message: "You can only submit your own properties" });
            return;
        }

        if (property.status !== "Draft" && property.status !== "Rejected") {
            res.status(400).json({ message: `Cannot submit a property with status "${property.status}"` });
            return;
        }

        const updated = await prisma.property.update({
            where: { id: Number(id) },
            data: { status: "PendingReview" },
            include: { location: true },
        });

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: `Error submitting for review: ${error.message}` });
    }
};

export const uploadDocuments = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const files = req.files as Express.Multer.File[];

        const property = await prisma.property.findUnique({
            where: { id: Number(id) },
        });

        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        const docUploaderId = req.user?.id;
        const docUploaderRole = req.user?.role;
        const docIsMgr = property.managerCognitoId === docUploaderId;
        const docIsOwner = property.landlordCognitoId === docUploaderId;
        if (docUploaderRole !== "admin" && !docIsMgr && !docIsOwner) {
            res.status(403).json({ message: "You can only upload documents for your own properties" });
            return;
        }

        const documentUrls = await Promise.all(
            files.map(async (file) => {
                const safeName = (file.originalname || "file")
                    .replace(/[^a-zA-Z0-9._-]/g, "_")
                    .slice(0, 120);
                const uploadParams = {
                    Bucket: process.env.S3_BUCKET_NAME!,
                    Key: `documents/${Date.now()}-${safeName}`,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                };

                const uploadResult = await new Upload({
                    client: s3Client,
                    params: uploadParams,
                }).done();

                return uploadResult.Location || "";
            })
        );

        const updated = await prisma.property.update({
            where: { id: Number(id) },
            data: {
                documentUrls: [...property.documentUrls, ...documentUrls.filter(Boolean)],
            },
        });

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: `Error uploading documents: ${error.message}` });
    }
};

export const deleteProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;

        const property = await prisma.property.findUnique({
            where: { id: Number(id) },
            include: {
                leases: { where: { endDate: { gte: new Date() } } }
            }
        });

        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        // Verify ownership — manager, owning landlord, or admin
        const delCallerId = req.user?.id;
        const delCallerRole = req.user?.role;
        const delIsMgr = property.managerCognitoId === delCallerId;
        const delIsOwner = property.landlordCognitoId === delCallerId;
        if (delCallerRole !== "admin" && !delIsMgr && !delIsOwner) {
            res.status(403).json({ message: "You can only delete your own properties" });
            return;
        }

        // Prevent deletion if active leases exist
        if (property.leases.length > 0) {
            res.status(400).json({ message: "Cannot delete property with active leases" });
            return;
        }

        // Soft delete — set status to Removed
        await prisma.property.update({
            where: { id: Number(id) },
            data: { status: "Removed" }
        });

        invalidateCache(`property:${id}`);
        invalidateCache("featured:");
        invalidateCache("city-stats");

        res.json({ message: "Property removed successfully" });
    } catch (error: any) {
        res.status(500).json({ message: `Error deleting property: ${error.message}` });
    }
}

export const promoteProperty = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const { duration } = req.body as { duration: number };
        const userCognitoId = req.user?.id;
        const userRole = req.user?.role;

        if (![7, 14, 30].includes(duration)) {
            res.status(400).json({ message: "Duration must be 7, 14, or 30 days" });
            return;
        }

        const property = await prisma.property.findUnique({
            where: { id: Number(id) },
        });

        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        // Ownership check: managers must be the assigned manager, landlords must own it
        if (userRole === "landlord") {
            if (property.landlordCognitoId !== userCognitoId) {
                res.status(403).json({ message: "You can only promote your own properties" });
                return;
            }
        } else {
            if (property.managerCognitoId !== userCognitoId) {
                res.status(403).json({ message: "You can only promote your own properties" });
                return;
            }
        }

        if (property.status !== "Live") {
            res.status(400).json({ message: "Only live listings can be promoted" });
            return;
        }

        // Check subscription allocation — branch by role
        let featuredLimit = 0;
        let used = 0;
        let subscriptionId: number | null = null;
        let subscriptionTable: "subscription" | "landlordSubscription" = "subscription";
        let currentPlan = "Free";

        if (userRole === "landlord") {
            const landlordSub = await prisma.landlordSubscription.findFirst({
                where: { landlordCognitoId: userCognitoId!, status: "Active" },
                orderBy: { startDate: "desc" },
            });
            const plan = landlordSub?.plan || "Basic";
            const tierConfig = LANDLORD_SUBSCRIPTION_TIERS[plan];
            featuredLimit = tierConfig.featuredListingsPerMonth;
            used = landlordSub?.featuredListingsUsed || 0;
            subscriptionId = landlordSub?.id || null;
            subscriptionTable = "landlordSubscription";
            currentPlan = plan;
        } else {
            const subscription = await prisma.subscription.findFirst({
                where: { managerCognitoId: userCognitoId!, status: "Active" },
                orderBy: { startDate: "desc" },
            });
            const plan = subscription?.plan || "Free";
            const tierConfig = SUBSCRIPTION_TIERS[plan];
            featuredLimit = tierConfig.featuredListingsPerMonth;
            used = subscription?.featuredListingsUsed || 0;
            subscriptionId = subscription?.id || null;
            currentPlan = plan;
        }

        if (featuredLimit === 0) {
            res.status(403).json({
                message: `Your plan does not include featured listings. ${userRole === "landlord" ? "Upgrade to Professional or above." : "Upgrade to Pro or above."}`,
                code: "NO_FEATURED_ACCESS",
                currentPlan,
            });
            return;
        }

        if (used >= featuredLimit) {
            res.status(403).json({
                message: `You've used all ${featuredLimit} featured listings for this month. Resets on the 1st.`,
                code: "FEATURED_LIMIT_REACHED",
                used,
                limit: featuredLimit,
            });
            return;
        }

        if (!subscriptionId) {
            res.status(403).json({ message: "Active subscription required to promote listings." });
            return;
        }

        // Calculate promotedUntil — extend from existing if still active
        const now = new Date();
        const baseDate = property.promotedUntil && property.promotedUntil > now
            ? property.promotedUntil
            : now;
        const promotedUntil = new Date(baseDate.getTime() + duration * 24 * 60 * 60 * 1000);

        const updateSub = subscriptionTable === "landlordSubscription"
            ? prisma.landlordSubscription.update({ where: { id: subscriptionId }, data: { featuredListingsUsed: used + 1 } })
            : prisma.subscription.update({ where: { id: subscriptionId }, data: { featuredListingsUsed: used + 1 } });

        const [updatedProperty] = await prisma.$transaction([
            prisma.property.update({
                where: { id: Number(id) },
                data: { promotedUntil },
                include: { location: true },
            }),
            updateSub,
        ]);

        invalidateCache(`property:${id}`);
        invalidateCache("featured:");

        res.json(updatedProperty);
    } catch (error: any) {
        res.status(500).json({ message: `Error promoting property: ${error.message}` });
    }
}

/**
 * GET /properties/featured — Public
 * Returns promoted properties (still active) + top-rated recent listings as fallback.
 */
export const getFeaturedProperties = async (req: Request, res: Response): Promise<void> => {
    try {
        const limit = Math.min(Number(req.query.limit) || 8, 20);
        const cacheKey = `featured:${limit}`;

        const featured = await cached(cacheKey, 120, async () => {
            const promoted = await prisma.property.findMany({
                where: {
                    status: "Live",
                    promotedUntil: { gt: new Date() },
                },
                include: { location: true },
                orderBy: { promotedUntil: "desc" },
                take: limit,
            });

            let results = promoted;
            if (results.length < limit) {
                const excludeIds = results.map((p) => p.id);
                const topRated = await prisma.property.findMany({
                    where: {
                        status: "Live",
                        id: { notIn: excludeIds },
                        numberOfReviews: { gt: 0 },
                    },
                    include: { location: true },
                    orderBy: [
                        { averageRating: "desc" },
                        { numberOfReviews: "desc" },
                    ],
                    take: limit - results.length,
                });
                results = [...results, ...topRated];
            }

            if (results.length < limit) {
                const excludeIds = results.map((p) => p.id);
                const newest = await prisma.property.findMany({
                    where: {
                        status: "Live",
                        id: { notIn: excludeIds },
                    },
                    include: { location: true },
                    orderBy: { postedDate: "desc" },
                    take: limit - results.length,
                });
                results = [...results, ...newest];
            }

            return results;
        });

        res.json(featured);
    } catch (error: any) {
        res.status(500).json({ message: `Error fetching featured properties: ${error.message}` });
    }
}

/**
 * GET /properties/city-stats — Public
 * Returns listing counts per city for the Trending Cities section.
 */
export const getCityStats = async (_req: Request, res: Response): Promise<void> => {
    try {
        const stats = await cached("city-stats", 600, async () => {
            const result: { city: string; count: number }[] = await prisma.$queryRaw`
                SELECT l."city", COUNT(*)::int AS "count"
                FROM "Property" p
                JOIN "Location" l ON p."locationId" = l.id
                WHERE p.status = 'Live'::"ListingStatus"
                  AND l."city" IS NOT NULL
                GROUP BY l."city"
                ORDER BY "count" DESC
            `;
            return result;
        });

        res.json(stats);
    } catch (error: any) {
        res.status(500).json({ message: `Error fetching city stats: ${error.message}` });
    }
}