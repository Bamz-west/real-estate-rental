import express from "express";

import { getManager, createManager, updateManager } from "../controllers/managerControllers";

const router = express.Router();

// Define your manager routes here
router.get("/:cognitoId", getManager);

router.put("/:cognitoId", updateManager);

router.post("/", createManager);


export default router;