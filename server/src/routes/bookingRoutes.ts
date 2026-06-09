import express from "express";
import {
  createBooking,
  confirmBooking,
  cancelBooking,
  getMyBookings,
  getPropertyBookings,
  getManagerBookings,
  checkPropertyAvailability,
  initiateBookingPayment,
  verifyBookingPayment,
} from "../controllers/bookingControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

// Public
router.get("/availability/:propertyId", checkPropertyAvailability);

// Payment verification after Paystack redirect
router.get("/verify", authMiddleware(["tenant", "manager", "landlord", "admin"]), verifyBookingPayment);

// Tenant
router.get("/my", authMiddleware(["tenant"]), getMyBookings);
router.post("/", authMiddleware(["tenant"]), createBooking);
router.post("/:id/pay", authMiddleware(["tenant"]), initiateBookingPayment);
router.put("/:id/cancel", authMiddleware(["tenant", "manager"]), cancelBooking);

// Manager
router.get("/manager", authMiddleware(["manager"]), getManagerBookings);
router.get("/property/:propertyId", authMiddleware(["manager"]), getPropertyBookings);
router.put("/:id/confirm", authMiddleware(["manager"]), confirmBooking);

export default router;
