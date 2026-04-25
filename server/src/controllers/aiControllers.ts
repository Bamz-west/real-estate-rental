import { Request, Response } from "express";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;
function getClient() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
  return client;
}

export const generateDescription = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      name, propertyType, beds, baths, squareFeet, neighborhood,
      amenities, highlights, isFurnished, isServiced, pricePerMonth,
    } = req.body;

    const prompt = `You are a Nigerian real estate copywriter. Write a compelling, professional property listing description (150-200 words) for:

Property: ${name}
Type: ${propertyType}
Location: ${neighborhood || "Lagos"}
Bedrooms: ${beds}, Bathrooms: ${baths}, Area: ${squareFeet} sqm
Furnished: ${isFurnished ? "Yes" : "No"}, Serviced: ${isServiced ? "Yes" : "No"}
Rent: ₦${Number(pricePerMonth).toLocaleString()}/month
Amenities: ${amenities?.join(", ") || "N/A"}
Highlights: ${highlights?.join(", ") || "N/A"}

Write in a warm, professional tone that appeals to Lagos renters. Mention the neighborhood's character if known. Do not use excessive superlatives. Return ONLY the description text, no title or headers.`;

    const message = await getClient().messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{ role: "user", content: prompt }],
    });

    const description = message.content[0].type === "text" ? message.content[0].text : "";
    res.json({ description });
  } catch (error: any) {
    res.status(500).json({ message: `Error generating description: ${error.message}` });
  }
};

export const parseSearchQuery = async (req: Request, res: Response): Promise<void> => {
  try {
    const { query } = req.body;
    if (!query || typeof query !== "string") {
      res.status(400).json({ message: "Query string is required" });
      return;
    }
    // Cap to prevent excess token billing and prompt-injection payload size.
    const trimmed = query.slice(0, 300);

    const prompt = `You are a Lagos, Nigeria rental search assistant. Parse the user's natural language query into structured search filters.

User query: "${trimmed}"

Valid property types: Rooms, Apartment, Villa, Townhouse, Cottage, Bungalow, Duplex, Penthouse, Studio, Loft, MiniFlat
Valid neighborhoods: Lekki, Victoria Island, Ikoyi, Ajah, Banana Island, Ikeja, Yaba, Surulere, Maryland, Gbagada, Magodo, Ogba, Festac, Amuwo-Odofin, Isolo, Ilupeju, Anthony, Berger, Ojodu, Agege, Mushin, Oshodi, Ikotun, Ikorodu, Epe, Badagry, Sangotedo, Ibeju-Lekki, Abijo, Awoyaya, Lakowe

Respond in this exact JSON format only (no markdown, no explanation):
{
  "beds": "<number or 'any'>",
  "baths": "<number or 'any'>",
  "propertyType": "<type or 'any'>",
  "neighborhood": "<neighborhood or 'any'>",
  "priceRange": [<min or null>, <max or null>],
  "isFurnished": "<'true', 'false', or 'any'>",
  "isServiced": "<'true', 'false', or 'any'>",
  "location": "<extracted location name or ''>"
}

Only include fields you can confidently extract. Use "any" or null for unspecified fields. For price, convert "2M" to 2000000, "500k" to 500000, etc. "under 2M" means [null, 2000000]. "gen" or "generator" means isServiced: "true".`;

    const message = await getClient().messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 300,
      messages: [{ role: "user", content: prompt }],
    });

    const text = message.content[0].type === "text" ? message.content[0].text : "{}";
    const filters = JSON.parse(text);
    res.json(filters);
  } catch (error: any) {
    res.status(500).json({ message: `Error parsing search query: ${error.message}` });
  }
};

export const suggestPrice = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      propertyType, beds, baths, squareFeet, neighborhood,
      isFurnished, isServiced, amenities,
    } = req.body;

    const prompt = `You are a Lagos, Nigeria real estate pricing expert. Based on current 2024-2025 Lagos rental market data, suggest a monthly rent range for:

Type: ${propertyType}
Location: ${neighborhood || "Lagos"}
Bedrooms: ${beds}, Bathrooms: ${baths}, Area: ${squareFeet} sqm
Furnished: ${isFurnished ? "Yes" : "No"}, Serviced: ${isServiced ? "Yes" : "No"}
Amenities: ${amenities?.join(", ") || "Standard"}

Respond in this exact JSON format only (no markdown, no explanation):
{"low": <number>, "mid": <number>, "high": <number>, "reasoning": "<1 sentence>"}

All prices should be monthly rent in Naira. Use realistic Lagos market rates.`;

    const message = await getClient().messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 200,
      messages: [{ role: "user", content: prompt }],
    });

    const text = message.content[0].type === "text" ? message.content[0].text : "{}";
    const suggestion = JSON.parse(text);
    res.json(suggestion);
  } catch (error: any) {
    res.status(500).json({ message: `Error suggesting price: ${error.message}` });
  }
};
