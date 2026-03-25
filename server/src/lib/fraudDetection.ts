import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "./prisma";

let client: Anthropic | null = null;
function getClient() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
  return client;
}

interface PropertyData {
  id: number;
  name: string;
  description: string;
  pricePerMonth: number;
  neighborhood: string | null;
  propertyType: string;
  beds: number;
  squareFeet: number;
  photoUrls: string[];
  managerCognitoId: string;
}

/**
 * Analyze a property listing for potential fraud indicators.
 * Runs asynchronously — does not block property creation.
 *
 * Returns a score 0–100 (0 = clean, 100 = highly suspicious)
 * and an array of flag descriptions.
 */
export async function analyzeListingFraud(property: PropertyData): Promise<void> {
  try {
    // Gather context: how many listings does this manager have?
    const managerListingCount = await prisma.property.count({
      where: { managerCognitoId: property.managerCognitoId },
    });

    // Check for duplicate descriptions from this manager
    const duplicateDesc = await prisma.property.count({
      where: {
        managerCognitoId: property.managerCognitoId,
        description: property.description,
        id: { not: property.id },
      },
    });

    // Rule-based flags first (fast, no AI cost)
    const flags: string[] = [];
    let ruleScore = 0;

    if (property.photoUrls.length === 0) {
      flags.push("No photos uploaded");
      ruleScore += 15;
    }

    if (property.description.length < 50) {
      flags.push("Very short description");
      ruleScore += 10;
    }

    if (duplicateDesc > 0) {
      flags.push("Duplicate description found across manager listings");
      ruleScore += 25;
    }

    // Price anomaly: compare to neighborhood average
    if (property.neighborhood) {
      const avgResult = await prisma.property.aggregate({
        where: {
          neighborhood: property.neighborhood,
          status: "Live",
          id: { not: property.id },
        },
        _avg: { pricePerMonth: true },
        _count: { id: true },
      });

      if (avgResult._count.id >= 3 && avgResult._avg.pricePerMonth) {
        const avg = avgResult._avg.pricePerMonth;
        const ratio = property.pricePerMonth / avg;

        if (ratio < 0.3) {
          flags.push(`Price ${Math.round((1 - ratio) * 100)}% below neighborhood average — possible bait pricing`);
          ruleScore += 20;
        } else if (ratio > 3) {
          flags.push(`Price ${Math.round((ratio - 1) * 100)}% above neighborhood average`);
          ruleScore += 10;
        }
      }
    }

    // If rule-based score is low and no flags, skip AI analysis
    if (ruleScore <= 10 && flags.length <= 1) {
      await prisma.property.update({
        where: { id: property.id },
        data: { fraudScore: ruleScore, fraudFlags: flags },
      });
      return;
    }

    // AI analysis for borderline cases
    const prompt = `You are a rental listing fraud analyst for Lagos, Nigeria. Analyze this property listing for fraud indicators.

Property: ${property.name}
Type: ${property.propertyType}, ${property.beds} beds, ${property.squareFeet} sqm
Neighborhood: ${property.neighborhood || "Unknown"}
Monthly rent: ₦${property.pricePerMonth.toLocaleString()}
Photos: ${property.photoUrls.length} uploaded
Description: "${property.description.substring(0, 500)}"
Manager total listings: ${managerListingCount}
Existing flags: ${flags.join("; ") || "None"}

Respond in this exact JSON format only (no markdown):
{"score": <0-100>, "flags": ["<flag1>", "<flag2>"]}

Score guide: 0-20 clean, 21-40 low risk, 41-60 medium risk, 61-80 high risk, 81-100 likely fraud.
Only flag genuine concerns. Do not flag normal listings.`;

    const message = await getClient().messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 200,
      messages: [{ role: "user", content: prompt }],
    });

    const text = message.content[0].type === "text" ? message.content[0].text : "{}";
    const aiResult = JSON.parse(text);

    // Combine rule-based and AI scores (weighted average)
    const combinedScore = Math.round(ruleScore * 0.4 + (aiResult.score || 0) * 0.6);
    const combinedFlags = [...new Set([...flags, ...(aiResult.flags || [])])];

    await prisma.property.update({
      where: { id: property.id },
      data: {
        fraudScore: combinedScore,
        fraudFlags: combinedFlags,
      },
    });

    if (combinedScore >= 60) {
      console.warn(`[FRAUD] High-risk listing detected: Property #${property.id} "${property.name}" — Score: ${combinedScore}, Flags: ${combinedFlags.join("; ")}`);
    }
  } catch (error: any) {
    console.error(`[FRAUD] Error analyzing property ${property.id}:`, error.message);
  }
}
