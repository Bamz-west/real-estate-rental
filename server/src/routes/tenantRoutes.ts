import express from "express";

import { getTenant, createTenant, updateTenant } from "../controllers/tenantControllers";

const router = express.Router();

// Define your tenant routes here
router.get("/:cognitoId", getTenant);

router.put("/:cognitoId", updateTenant);

router.post("/", createTenant);


export default router;