import express from "express";
import { getMarketData, getNeighborhoodGuide, getAgentDirectory, getAgentProfile } from "../controllers/analyticsControllers";

const router = express.Router();

// Public — no auth required (SEO + trust)
router.get("/market-data", getMarketData);
router.get("/neighborhood-guide/:neighborhood", getNeighborhoodGuide);
router.get("/agents", getAgentDirectory);
router.get("/agents/:cognitoId", getAgentProfile);

export default router;
