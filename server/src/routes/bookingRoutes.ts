import express from "express";
import {
  createBooking,
  confirmBooking,
  cancelBooking,
  getMyBookings,
  getPropertyBookings,
  getManagerBookings,
  checkPropertyAvailability,
} from "../controllers/bookingControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

// Public
router.get("/availability/:propertyId", checkPropertyAvailability);

// Tenant
router.get("/my", authMiddleware(["tenant"]), getMyBookings);
router.post("/", authMiddleware(["tenant"]), createBooking);
router.put("/:id/cancel", authMiddleware(["tenant", "manager"]), cancelBooking);

// Manager
router.get("/manager", authMiddleware(["manager"]), getManagerBookings);
router.get("/property/:propertyId", authMiddleware(["manager"]), getPropertyBookings);
router.put("/:id/confirm", authMiddleware(["manager"]), confirmBooking);

export default router;
