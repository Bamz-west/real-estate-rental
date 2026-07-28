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
import { SHORTLET_MAX_NIGHTS } from "../lib/fees";
import { SUBSCRIPTION_TIERS } from "../lib/subscriptionTiers";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";
import { clauseCatalog, defaultClauses } from "../lib/leaseClauses";
import { VERIFICATION_FEE_NAIRA, legalFeeForProperty, effectiveAgencyPct, independentAgencyFee, AGENCY_FEE_CAP_PCT } from "../lib/fees";
import { HAVYN_AGENT_COGNITO_ID, isHavynAgent } from "../lib/havynAgent";
import { analyzeListingFraud } from "../lib/fraudDetection";
import { getCityCentroid, isPlausibleNigerianCoordinate } from "../lib/cityCentroids";
import { normalizeTourUrl } from "../lib/tourEmbeds";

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
            radius,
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
                // Cast the text[] param to the Amenity[] enum array so the
                // `@>` containment operator has matching operand types.
                Prisma.sql`p."amenities" @> ${amenitiesArray}::"Amenity"[]`
            );
        };

        if (availableFrom && availableFrom !== "any") {
            const availableFromDate = typeof availableFrom === "string" ? availableFrom : null;

            if (availableFromDate) {
                const date = new Date(availableFromDate);

                if (!isNaN(date.getTime())) {
                    whereConditions.push(
                        // Bind the JS Date directly so Prisma sends a timestamp
                        // param (comparing timestamp <= text otherwise errors).
                        Prisma.sql`EXISTS (
                            SELECT 1 FROM "Lease" lease
                            WHERE lease."propertyId" = p.id
                            AND lease."startDate" <= ${date}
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

        // Location-based filtering. `coordinates` is geography(Point, 4326), so we
        // compare against a geography literal and work in metres: that is both
        // accurate (a degree of longitude is not a degree of latitude) and able to
        // use a GiST index on the column.
        let locationSearched = false;
        let searchPoint: Prisma.Sql = Prisma.empty;
        // Default ~12km keeps results tied to the searched neighbourhood rather
        // than returning an entire metro area. Clients may narrow/widen it.
        const radiusKm = Math.min(100, Math.max(1, parseFloat(radius as string) || 12));

        if (latitude && longitude) {
            const lat = parseFloat(latitude as string);
            const lng = parseFloat(longitude as string);

            if (Number.isFinite(lat) && Number.isFinite(lng)) {
                searchPoint = Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
                whereConditions.push(
                    Prisma.sql`ST_DWithin(l.coordinates, ${searchPoint}, ${radiusKm * 1000})`
                );
                locationSearched = true;
            }
        }

        // When a location is searched, proximity is the whole point: the listings
        // closest to the searched spot must lead, otherwise a fresh listing on the
        // far edge of the radius buries everything actually in the neighbourhood.
        // Recency only breaks ties. Promoted placement is paid for, so it stays on top.
        const distanceSelect = locationSearched
            ? Prisma.sql`, ROUND(ST_Distance(l.coordinates, ${searchPoint})::numeric)::int as "distanceMeters"`
            : Prisma.empty;

        const orderByClause = locationSearched
            ? Prisma.sql`ORDER BY
                CASE WHEN p."promotedUntil" > NOW() THEN 0 ELSE 1 END,
                ST_Distance(l.coordinates, ${searchPoint}) ASC,
                p."postedDate" DESC`
            : Prisma.sql`ORDER BY
                CASE WHEN p."promotedUntil" > NOW() THEN 0 ELSE 1 END,
                p."postedDate" DESC`;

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
        if (total === 0 && locationSearched) {
            const nearby = await prisma.$queryRaw<{ city: string; count: number }[]>(Prisma.sql`
                SELECT l.city, COUNT(*)::int as count
                FROM "Property" p
                JOIN "Location" l ON p."locationId" = l.id
                WHERE p.status = 'Live'::"ListingStatus"
                AND ST_DWithin(l.coordinates, ${searchPoint}, 150000)
                GROUP BY l.city
                ORDER BY MIN(ST_Distance(l.coordinates, ${searchPoint})) ASC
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
                GREATEST(0, p."totalUnits" - (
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
                ))::int as "availableUnits",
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
                ${distanceSelect}
            FROM "Property" p
            JOIN "Location" l ON p."locationId" = l.id
            ${finalWhereClause}
            ${orderByClause}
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
            // The "Verified" badge reflects a real trust signal: an admin has
            // verified this property's ownership/authority document. It is NOT
            // tied to subscription tier. Grandfathered listings (verified null)
            // simply don't carry the badge until backfilled.
            isOwnershipVerified: !!p.ownershipVerifiedAt,
        }));

        res.json({
            properties: enrichedProperties,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                totalPages: Math.ceil(total / limitNum),
            },
            ...(locationSearched && { searchRadiusKm: radiusKm }),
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
                            agencyLogoUrl: true,
                            agencyBrandColor: true,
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

            // Agent (manager) verified badge AND agency branding both depend on the
            // agent's subscription tier — resolve the active plan once.
            // Havyn is always verified but is not an independent agency (no branding).
            let managerVerifiedBadge = isHavynAgent(property.managerCognitoId);
            let agencyBranding: { name: string | null; logoUrl: string | null; brandColor: string | null } | null = null;
            if (!isHavynAgent(property.managerCognitoId) && property.manager) {
                const mgrSub = await prisma.subscription.findFirst({
                    where: { managerCognitoId: property.managerCognitoId, status: "Active" },
                    select: { plan: true },
                });
                const tier = mgrSub ? SUBSCRIPTION_TIERS[mgrSub.plan] : null;
                if (property.manager.isVerified && tier?.hasVerifiedBadge) managerVerifiedBadge = true;
                if (tier?.hasAgencyBranding && property.manager.agencyName) {
                    agencyBranding = {
                        name: property.manager.agencyName,
                        logoUrl: property.manager.agencyLogoUrl,
                        brandColor: property.manager.agencyBrandColor,
                    };
                }
            }

            return {
                ...property,
                availableUnits,
                landlordBadge,
                // Real per-property trust signal — admin-verified ownership/authority
                // document (see ownership-verification gate), not subscription tier.
                isOwnershipVerified: !!property.ownershipVerifiedAt,
                manager: property.manager
                    ? { ...property.manager, hasVerifiedBadge: managerVerifiedBadge, agencyBranding }
                    : property.manager,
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

        // Determine who manages this property.
        // Landlord listings: Havyn is ALWAYS the managing agent (landlords no
        // longer self-manage or pick an independent agent). Agent listings:
        // the agent manages their own listing.
        let managerCognitoId = bodyManagerId || userCognitoId;
        let landlordCognitoId: string | null = null;

        if (userRole === "landlord") {
            landlordCognitoId = userCognitoId;
            managerCognitoId = HAVYN_AGENT_COGNITO_ID; // ignore any client-supplied manager
        }

        // ── Listing limit check ──
        // Landlords list freely — Havyn manages and earns on every listing, so
        // there's no limit. Independent agents are still limited by their plan.
        if (userRole !== "landlord") {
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

        // A failed geocode used to leave the listing at (0, 0) — off the coast of
        // Ghana — where no proximity search can ever reach it. Fall back to the
        // city centroid so the listing is at least findable in its own city.
        if (!isPlausibleNigerianCoordinate(longitude, latitude)) {
            const centroid = getCityCentroid(city);
            if (centroid) {
                console.warn(
                    `[createProperty] Geocoding failed for "${address}, ${city}" — falling back to ${city} centroid.`
                );
                longitude = centroid.longitude;
                latitude = centroid.latitude;
            } else {
                res.status(400).json({
                    message:
                        "We couldn't locate that address. Please pick the address from the suggestions so we can place it on the map.",
                });
                return;
            }
        }

        // Create Location
        const [location] = await prisma.$queryRaw<Location[]>`
            INSERT INTO "Location" (address, city, state, country, "postalCode", coordinates)
            VALUES (${address}, ${city}, ${state}, ${country}, ${postalCode}, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
            RETURNING id, address, city, state, country, "postalCode", ST_AsText(coordinates) as coordinates;
        `;

        // Every new listing now starts as a Draft. Identity (KYC) verification
        // is necessary but NOT sufficient to publish — proving you are who you
        // say does not prove you own, or are authorised to let, THIS property.
        // The owner/agent must upload an ownership/authority document, submit for
        // review, and have an admin approve it before the listing can go Live
        // (see submitForReview / approveListing). This matches the global
        // standard: lister KYC + per-property ownership/authority review.
        const initialStatus = "Draft";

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
        // Use the explicit annual rent when given (and positive), otherwise derive
        // it from the monthly rent so the yearly figure always matches the monthly.
        const explicitAnnum = toFloat(propertyData.pricePerAnnum);
        const pricePerAnnum =
            explicitAnnum != null && explicitAnnum > 0
                ? explicitAnnum
                : pricePerMonth != null
                    ? pricePerMonth * 12
                    : null;
        const beds = toInt(propertyData.beds);
        const baths = toFloat(propertyData.baths);
        const squareFeet = toInt(propertyData.squareFeet);
        if (
            pricePerMonth == null || pricePerMonth <= 0 ||
            securityDeposit == null || securityDeposit < 0 ||
            beds == null || baths == null || squareFeet == null
        ) {
            res.status(400).json({ message: "Missing or invalid required pricing/size fields" });
            return;
        }

        // Tour links are iframed on the public listing page, so the host has to
        // be allow-listed before it is ever stored (see lib/tourEmbeds.ts).
        const videoTour = normalizeTourUrl(propertyData.videoTourUrl, "video");
        if ("error" in videoTour) {
            res.status(400).json({ message: videoTour.error });
            return;
        }
        const virtualTour = normalizeTourUrl(propertyData.virtualTourUrl, "virtual");
        if ("error" in virtualTour) {
            res.status(400).json({ message: virtualTour.error });
            return;
        }

        // Platform-controlled, uniform fees — not agent-set (see lib/fees.ts).
        const applicationFee = VERIFICATION_FEE_NAIRA;
        const legalFee = legalFeeForProperty({ pricePerMonth, pricePerAnnum });
        // Agency fee is a PERCENTAGE of annual rent. Landlord (Havyn-managed)
        // listings are pinned to the full cap; independent agents default to the
        // standard 10% unless they explicitly choose a lower rate (or 0 to waive).
        // The naira figure is derived for display.
        const agencyFeePct =
            userRole === "landlord"
                ? AGENCY_FEE_CAP_PCT
                : effectiveAgencyPct(toFloat(propertyData.agencyFeePct));
        const agencyFee =
            userRole === "landlord"
                ? null // Havyn-managed: computed live at invoice time (havynAgencyFee)
                : independentAgencyFee({ pricePerMonth, pricePerAnnum }, agencyFeePct);

        const newProperty = await prisma.property.create({
            data: {
                name: toStr(propertyData.name) || "Untitled",
                description: toStr(propertyData.description) || "",
                propertyType: propertyData.propertyType,
                photoUrls: safePhotoUrls,
                status: initialStatus,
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
                pricePerAnnum,
                securityDeposit,
                applicationFee,
                serviceFee: toFloat(propertyData.serviceFee),
                agencyFee,
                agencyFeePct,
                legalFee,
                beds,
                baths,
                squareFeet,
                neighborhood: toStr(propertyData.neighborhood),
                videoTourUrl: videoTour.url,
                virtualTourUrl: virtualTour.url,
                totalUnits: toInt(propertyData.totalUnits) ?? 1,
                listingMode: propertyData.listingMode || "LongTerm",
                nightlyPrice: toFloat(propertyData.nightlyPrice),
                minNights: toInt(propertyData.minNights) ?? 1,
                // Shortlets cap at SHORTLET_MAX_NIGHTS — longer stays use the lease rail.
                maxNights: Math.min(toInt(propertyData.maxNights) ?? 30, SHORTLET_MAX_NIGHTS),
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
        // Verification fee is platform-fixed, not agent-set.
        updateData.applicationFee = VERIFICATION_FEE_NAIRA;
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
        // Annual rent: honour an explicit positive value when supplied, otherwise
        // keep it in sync with the monthly rent (×12). This ensures an edited
        // monthly rent is always reflected in the yearly figure instead of
        // leaving a stale value behind (the edit form omits pricePerAnnum).
        {
            const rawAnnum = propertyData.pricePerAnnum;
            const annumNum =
                rawAnnum !== undefined && rawAnnum !== null && rawAnnum !== ""
                    ? parseFloat(rawAnnum)
                    : NaN;
            if (Number.isFinite(annumNum) && annumNum > 0) {
                updateData.pricePerAnnum = annumNum;
            } else if (updateData.pricePerMonth !== undefined) {
                updateData.pricePerAnnum = updateData.pricePerMonth * 12;
            }
        }
        if (propertyData.serviceFee !== undefined) updateData.serviceFee = propertyData.serviceFee ? parseFloat(propertyData.serviceFee) : null;
        // Legal fee = 10% of annual rent (recomputed); agency fee = a percentage
        // of annual rent. Landlord (Havyn-managed) listings are pinned to the full
        // cap; independent agents may set their own rate (clamped to 10%). The
        // naira figure is re-derived from the effective price + percentage.
        {
            const effMonthly = updateData.pricePerMonth ?? existingProperty.pricePerMonth;
            const effAnnum =
                updateData.pricePerAnnum !== undefined ? updateData.pricePerAnnum : existingProperty.pricePerAnnum;
            const effPrice = { pricePerMonth: effMonthly, pricePerAnnum: effAnnum };
            updateData.legalFee = legalFeeForProperty(effPrice);

            if (isHavynAgent(existingProperty.managerCognitoId)) {
                // Havyn-managed: pin to the full cap; naira computed live at invoice.
                updateData.agencyFeePct = AGENCY_FEE_CAP_PCT;
                updateData.agencyFee = null;
            } else {
                // Independent agent: take the new percentage if supplied, else keep
                // the existing one — defaulting an unset rate to the standard 10%.
                // Re-derive the naira amount off the new price.
                const effPct =
                    propertyData.agencyFeePct !== undefined
                        ? effectiveAgencyPct(parseFloat(propertyData.agencyFeePct))
                        : effectiveAgencyPct(existingProperty.agencyFeePct);
                updateData.agencyFeePct = effPct;
                updateData.agencyFee = independentAgencyFee(effPrice, effPct);
            }
        }
        // Same allow-list gate as create — an edit is just as capable of pointing
        // the listing's iframe somewhere hostile.
        for (const [field, kind] of [
            ["videoTourUrl", "video"],
            ["virtualTourUrl", "virtual"],
        ] as const) {
            if (propertyData[field] === undefined) continue;
            const result = normalizeTourUrl(propertyData[field], kind);
            if ("error" in result) {
                res.status(400).json({ message: result.error });
                return;
            }
            updateData[field] = result.url;
        }
        if (propertyData.listingMode !== undefined) updateData.listingMode = propertyData.listingMode;
        if (propertyData.nightlyPrice !== undefined) updateData.nightlyPrice = propertyData.nightlyPrice ? parseFloat(propertyData.nightlyPrice) : null;
        if (propertyData.minNights !== undefined) updateData.minNights = parseInt(propertyData.minNights);
        if (propertyData.maxNights !== undefined) updateData.maxNights = Math.min(parseInt(propertyData.maxNights), SHORTLET_MAX_NIGHTS);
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

        // Gate: a listing cannot enter the review queue without an ownership or
        // authority-to-let document on file. We accept a Pending OR already
        // Verified document (a Rejected one alone is not enough — the owner must
        // re-upload). The admin still has to approve it before the listing goes
        // Live (see approveListing).
        const ownershipDoc = await prisma.ownershipVerification.findFirst({
            where: { propertyId: Number(id), status: { in: ["Pending", "Verified"] } },
        });
        if (!ownershipDoc) {
            res.status(400).json({
                code: "ownership_document_required",
                message:
                    "Upload a proof-of-ownership (or authority-to-let) document for this property before submitting it for review.",
            });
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

// ─── LEASE-AGREEMENT CLAUSE CUSTOMIZATION ───────────────────────────────────
// Managers/landlords tailor the tenancy agreement per property: add their own
// clauses and remove non-core defaults. Core clauses can never be removed.

const propertyClauseAccess = async (
  id: number,
  callerId?: string,
  callerRole?: string
): Promise<{ ok: boolean; property?: any; status?: number; message?: string }> => {
  const property = await prisma.property.findUnique({ where: { id } });
  if (!property) return { ok: false, status: 404, message: "Property not found" };
  const isManager = property.managerCognitoId === callerId;
  const isLandlord = property.landlordCognitoId === callerId;
  if (callerRole !== "admin" && !isManager && !isLandlord) {
    return { ok: false, status: 403, message: "You can only edit your own properties" };
  }
  return { ok: true, property };
};

export const getLeaseClauses = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const access = await propertyClauseAccess(id, req.user?.id, req.user?.role);
    if (!access.ok) {
      res.status(access.status!).json({ message: access.message });
      return;
    }
    res.json(clauseCatalog(access.property));
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching lease clauses: ${error.message}` });
  }
};

export const updateLeaseClauses = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const access = await propertyClauseAccess(id, req.user?.id, req.user?.role);
    if (!access.ok) {
      res.status(access.status!).json({ message: access.message });
      return;
    }

    const { customLeaseClauses, excludedClauseKeys } = req.body as {
      customLeaseClauses?: Array<{ category: string; text: string }>;
      excludedClauseKeys?: string[];
    };

    // Validate custom clauses.
    const cleanCustom = Array.isArray(customLeaseClauses)
      ? customLeaseClauses
          .filter(
            (c) =>
              c &&
              typeof c.text === "string" &&
              c.text.trim().length > 0 &&
              ["tenant", "landlord", "general"].includes(c.category)
          )
          .map((c) => ({ category: c.category, text: c.text.trim().slice(0, 2000) }))
      : [];

    // Reject attempts to exclude core clauses.
    const defaults = defaultClauses(access.property);
    const coreKeys = new Set(defaults.filter((c) => c.isCore).map((c) => c.key));
    const validKeys = new Set(defaults.map((c) => c.key));
    const cleanExcluded = Array.isArray(excludedClauseKeys)
      ? excludedClauseKeys.filter((k) => validKeys.has(k) && !coreKeys.has(k))
      : [];

    const requestedCore = (excludedClauseKeys ?? []).filter((k) => coreKeys.has(k));
    if (requestedCore.length > 0) {
      res.status(400).json({
        message: `These clauses are mandatory and cannot be removed: ${requestedCore.join(", ")}`,
      });
      return;
    }

    await prisma.property.update({
      where: { id },
      data: {
        customLeaseClauses: cleanCustom,
        excludedClauseKeys: cleanExcluded,
      },
    });

    res.json(clauseCatalog({ ...access.property, customLeaseClauses: cleanCustom, excludedClauseKeys: cleanExcluded }));
  } catch (error: any) {
    res.status(500).json({ message: `Error updating lease clauses: ${error.message}` });
  }
};
