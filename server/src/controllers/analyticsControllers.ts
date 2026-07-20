import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import Anthropic from "@anthropic-ai/sdk";

let aiClient: Anthropic | null = null;
function getAIClient() {
  if (!aiClient) aiClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
  return aiClient;
}

// Simple in-memory cache for AI-generated guides (avoids repeated API calls)
const guideCache = new Map<string, { content: string; cachedAt: number }>();
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

/**
 * GET /analytics/market-data — Public
 * Aggregates live listing prices by neighborhood.
 * Query params: neighborhood, propertyType, beds
 */
export const getMarketData = async (req: Request, res: Response): Promise<void> => {
  try {
    const { neighborhood, propertyType, beds } = req.query;

    const whereConditions: Prisma.Sql[] = [
      Prisma.sql`p.status = 'Live'::"ListingStatus"`,
      Prisma.sql`p."neighborhood" IS NOT NULL`,
    ];

    if (neighborhood && neighborhood !== "all") {
      whereConditions.push(
        Prisma.sql`p."neighborhood" = ${neighborhood as string}`
      );
    }

    if (propertyType && propertyType !== "all") {
      whereConditions.push(
        Prisma.sql`p."propertyType" = ${propertyType as string}::"PropertyType"`
      );
    }

    if (beds && beds !== "any") {
      whereConditions.push(
        Prisma.sql`p.beds = ${Number(beds)}`
      );
    }

    const whereClause = Prisma.sql`WHERE ${Prisma.join(whereConditions, " AND ")}`;

    const stats: any[] = await prisma.$queryRaw`
      SELECT
        p."neighborhood",
        COUNT(*)::int AS "listingCount",
        ROUND(AVG(p."pricePerMonth"))::float AS "avgPrice",
        ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY p."pricePerMonth"))::float AS "medianPrice",
        MIN(p."pricePerMonth")::float AS "minPrice",
        MAX(p."pricePerMonth")::float AS "maxPrice",
        ROUND(AVG(p.beds))::int AS "avgBeds"
      FROM "Property" p
      ${whereClause}
      GROUP BY p."neighborhood"
      ORDER BY "listingCount" DESC
    `;

    const totalListings = stats.reduce((sum, s) => sum + s.listingCount, 0);

    // Get the most popular property types per neighborhood
    const typeBreakdown: any[] = await prisma.$queryRaw`
      SELECT
        p."neighborhood",
        p."propertyType",
        COUNT(*)::int AS "count"
      FROM "Property" p
      ${whereClause}
      GROUP BY p."neighborhood", p."propertyType"
      ORDER BY p."neighborhood", "count" DESC
    `;

    // Attach top property type to each neighborhood stat
    const statsWithType = stats.map((s) => {
      const topType = typeBreakdown.find((t) => t.neighborhood === s.neighborhood);
      return {
        ...s,
        topPropertyType: topType?.propertyType || null,
      };
    });

    res.json({
      stats: statsWithType,
      totalListings,
      lastUpdated: new Date().toISOString(),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching market data: ${error.message}` });
  }
};

/**
 * GET /analytics/neighborhood-guide/:neighborhood — Public
 * Returns aggregated data + AI-generated description for a neighborhood.
 */
export const getNeighborhoodGuide = async (req: Request, res: Response): Promise<void> => {
  try {
    const { neighborhood } = req.params;

    if (!neighborhood) {
      res.status(400).json({ message: "Neighborhood is required" });
      return;
    }

    // Get listing stats
    const stats: any[] = await prisma.$queryRaw`
      SELECT
        COUNT(*)::int AS "listingCount",
        ROUND(AVG(p."pricePerMonth"))::float AS "avgPrice",
        ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY p."pricePerMonth"))::float AS "medianPrice",
        MIN(p."pricePerMonth")::float AS "minPrice",
        MAX(p."pricePerMonth")::float AS "maxPrice",
        ROUND(AVG(p.beds))::int AS "avgBeds",
        ROUND(AVG(p."squareFeet"))::int AS "avgSqm"
      FROM "Property" p
      WHERE p.status = 'Live'::"ListingStatus"
        AND p."neighborhood" = ${neighborhood}
    `;

    const stat = stats[0] || { listingCount: 0, avgPrice: 0, medianPrice: 0, minPrice: 0, maxPrice: 0, avgBeds: 0, avgSqm: 0 };

    // Get property type distribution
    const typeBreakdown: any[] = await prisma.$queryRaw`
      SELECT
        p."propertyType"::text,
        COUNT(*)::int AS "count"
      FROM "Property" p
      WHERE p.status = 'Live'::"ListingStatus"
        AND p."neighborhood" = ${neighborhood}
      GROUP BY p."propertyType"
      ORDER BY "count" DESC
    `;

    // Generate or retrieve cached AI guide
    const cacheKey = neighborhood.toLowerCase();
    const cached = guideCache.get(cacheKey);
    let guideContent: string;

    if (cached && Date.now() - cached.cachedAt < CACHE_TTL) {
      guideContent = cached.content;
    } else {
      try {
        const prompt = `Write a concise, SEO-friendly neighborhood guide (200-250 words) for ${neighborhood}, Lagos, Nigeria, aimed at prospective renters. Cover:
1. Location & character (1-2 sentences)
2. Who it's best for (families, professionals, etc.)
3. Key landmarks & amenities nearby
4. Transport & accessibility
5. Lifestyle & social scene

Current rental market data: ${stat.listingCount} active listings, average rent ₦${Math.round(stat.avgPrice || 0).toLocaleString()}/month, most common type: ${typeBreakdown[0]?.propertyType || "Apartment"}.

Write in a warm, informative tone. Return ONLY the guide text, no title.`;

        const message = await getAIClient().messages.create({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 400,
          messages: [{ role: "user", content: prompt }],
        });

        guideContent = message.content[0].type === "text" ? message.content[0].text : "";
        guideCache.set(cacheKey, { content: guideContent, cachedAt: Date.now() });
      } catch {
        guideContent = "";
      }
    }

    res.json({
      neighborhood,
      stats: stat,
      propertyTypes: typeBreakdown,
      guide: guideContent,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching neighborhood guide: ${error.message}` });
  }
};

/**
 * GET /analytics/agents — Public
 * Returns a searchable directory of agents with listing counts and ratings.
 */
export const getAgentDirectory = async (req: Request, res: Response): Promise<void> => {
  try {
    const { search, verified } = req.query;

    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: "insensitive" } },
        { agencyName: { contains: search as string, mode: "insensitive" } },
      ];
    }

    if (verified === "true") {
      where.isVerified = true;
    }

    const managers = await prisma.manager.findMany({
      where,
      select: {
        cognitoId: true,
        name: true,
        profileImageUrl: true,
        isVerified: true,
        agencyName: true,
        createdAt: true,
        managedProperties: {
          where: { status: "Live" },
          select: {
            id: true,
            averageRating: true,
            numberOfReviews: true,
            neighborhood: true,
          },
        },
      },
      orderBy: [
        { isVerified: "desc" },
        { createdAt: "asc" },
      ],
      take: 100,
    });

    const agents = managers.map((m) => {
      const totalReviews = m.managedProperties.reduce((sum, p) => sum + (p.numberOfReviews || 0), 0);
      const avgRating = totalReviews > 0
        ? m.managedProperties.reduce((sum, p) => sum + (p.averageRating || 0) * (p.numberOfReviews || 0), 0) / totalReviews
        : null;
      const neighborhoods = [...new Set(m.managedProperties.map((p) => p.neighborhood).filter(Boolean))];

      return {
        cognitoId: m.cognitoId,
        name: m.name,
        profileImageUrl: m.profileImageUrl,
        isVerified: m.isVerified,
        agencyName: m.agencyName,
        listingCount: m.managedProperties.length,
        avgRating: avgRating ? Math.round(avgRating * 10) / 10 : null,
        totalReviews,
        neighborhoods: neighborhoods.slice(0, 3),
        joinedAt: m.createdAt,
      };
    });

    res.json(agents);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching agent directory: ${error.message}` });
  }
};

/**
 * GET /analytics/agents/:cognitoId — Public
 * Single agent profile: identity, verification, aggregate rating, and their
 * Live listings (same shape the featured-properties endpoint returns so the
 * client can reuse the property Card).
 */
export const getAgentProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const { cognitoId } = req.params;

    const manager = await prisma.manager.findUnique({
      where: { cognitoId },
      select: {
        cognitoId: true,
        name: true,
        profileImageUrl: true,
        isVerified: true,
        verifiedAt: true,
        agencyName: true,
        agencyLogoUrl: true,
        createdAt: true,
        deletedAt: true,
      },
    });

    if (!manager || manager.deletedAt) {
      res.status(404).json({ message: "Agent not found" });
      return;
    }

    const properties = await prisma.property.findMany({
      where: { managerCognitoId: cognitoId, status: "Live" },
      include: { location: true },
      orderBy: [{ averageRating: "desc" }, { postedDate: "desc" }],
      take: 60,
    });

    const totalReviews = properties.reduce((sum, p) => sum + (p.numberOfReviews || 0), 0);
    const avgRating = totalReviews > 0
      ? properties.reduce((sum, p) => sum + (p.averageRating || 0) * (p.numberOfReviews || 0), 0) / totalReviews
      : null;
    const cities = [...new Set(properties.map((p) => p.location?.city).filter(Boolean))];
    const neighborhoods = [...new Set(properties.map((p) => p.neighborhood).filter(Boolean))];

    const { deletedAt: _deletedAt, ...agent } = manager;
    res.json({
      agent: {
        ...agent,
        joinedAt: manager.createdAt,
        listingCount: properties.length,
        avgRating: avgRating ? Math.round(avgRating * 10) / 10 : null,
        totalReviews,
        cities,
        neighborhoods,
      },
      properties,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching agent profile: ${error.message}` });
  }
};
