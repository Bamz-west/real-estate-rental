import { Request, Response } from "express";
import axios from "axios";

const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY;

/**
 * Autocomplete address suggestions.
 * GET /places/autocomplete?input=...
 */
export const autocomplete = async (req: Request, res: Response): Promise<void> => {
  try {
    const { input } = req.query;

    if (!input || typeof input !== "string" || input.length < 3) {
      res.json({ predictions: [] });
      return;
    }

    if (!GOOGLE_PLACES_API_KEY) {
      res.status(503).json({ message: "Google Places API key not configured" });
      return;
    }

    const response = await axios.get(
      "https://maps.googleapis.com/maps/api/place/autocomplete/json",
      {
        params: {
          input,
          types: "address",
          components: "country:ng",
          key: GOOGLE_PLACES_API_KEY,
        },
      }
    );

    res.json({ predictions: response.data.predictions });
  } catch (error: any) {
    res.status(500).json({ message: `Autocomplete error: ${error.message}` });
  }
};

/**
 * Get place details (address components + lat/lng).
 * GET /places/details?place_id=...
 */
export const placeDetails = async (req: Request, res: Response): Promise<void> => {
  try {
    const { place_id } = req.query;

    if (!place_id || typeof place_id !== "string") {
      res.status(400).json({ message: "place_id is required" });
      return;
    }

    if (!GOOGLE_PLACES_API_KEY) {
      res.status(503).json({ message: "Google Places API key not configured" });
      return;
    }

    const response = await axios.get(
      "https://maps.googleapis.com/maps/api/place/details/json",
      {
        params: {
          place_id,
          fields: "formatted_address,geometry,address_components",
          key: GOOGLE_PLACES_API_KEY,
        },
      }
    );

    const result = response.data.result;
    if (!result) {
      res.status(404).json({ message: "Place not found" });
      return;
    }

    // Extract structured address components
    const components = result.address_components || [];
    const getComponent = (type: string) =>
      components.find((c: any) => c.types.includes(type))?.long_name || "";

    res.json({
      formattedAddress: result.formatted_address,
      latitude: result.geometry?.location?.lat,
      longitude: result.geometry?.location?.lng,
      address: `${getComponent("street_number")} ${getComponent("route")}`.trim(),
      city: getComponent("locality") || getComponent("administrative_area_level_2"),
      state: getComponent("administrative_area_level_1"),
      country: getComponent("country"),
      postalCode: getComponent("postal_code"),
    });
  } catch (error: any) {
    res.status(500).json({ message: `Place details error: ${error.message}` });
  }
};
