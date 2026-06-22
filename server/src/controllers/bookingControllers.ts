import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { CancellationPolicy } from "@prisma/client";
import { tripleNotify } from "../lib/notifications";
import { initializeTransaction, verifyTransaction } from "../lib/paystack";
import { handleBookingPaymentSuccess } from "../lib/bookingPayments";
import { createPayoutsForBooking } from "../lib/payoutService";
import { SHORTLET_MAX_NIGHTS } from "../lib/fees";

// ─── Cancellation Refund Matrix ─────────────────────────────
// Returns percentage of accommodation cost refunded
function getRefundPercentage(
  policy: CancellationPolicy,
  daysUntilCheckIn: number
): number {
  switch (policy) {
    case "Flexible":
      return daysUntilCheckIn >= 1 ? 100 : 0;
    case "Moderate":
      return daysUntilCheckIn >= 5 ? 100 : 50;
    case "Strict":
      return daysUntilCheckIn >= 14 ? 100 : daysUntilCheckIn >= 5 ? 50 : 0;
    case "NonRefundable":
      return 0;
    default:
      return 0;
  }
}

// ─── Check Availability ─────────────────────────────────────
async function checkAvailability(
  propertyId: number,
  checkIn: Date,
  checkOut: Date,
  unitsRequested: number,
  excludeBookingId?: number
): Promise<{ available: boolean; overlapping: number }> {
  const whereClause: any = {
    propertyId,
    status: { in: ["Pending", "Confirmed", "CheckedIn"] },
    checkIn: { lt: checkOut },
    checkOut: { gt: checkIn },
  };
  if (excludeBookingId) {
    whereClause.id = { not: excludeBookingId };
  }

  const overlappingBookings = await prisma.booking.findMany({
    where: whereClause,
    select: { unitsBooked: true },
  });

  const overlapping = overlappingBookings.reduce(
    (sum, b) => sum + b.unitsBooked,
    0
  );

  const property = await prisma.property.findUnique({
    where: { id: propertyId },
    select: { totalUnits: true },
  });

  const totalUnits = property?.totalUnits || 1;
  // Also count active leases that overlap
  const activeLeases = await prisma.lease.count({
    where: {
      propertyId,
      startDate: { lt: checkOut },
      endDate: { gt: checkIn },
    },
  });

  const available =
    overlapping + activeLeases + unitsRequested <= totalUnits;

  return { available, overlapping: overlapping + activeLeases };
}

// ─── Create Booking ─────────────────────────────────────────
export const createBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const tenantCognitoId = req.user!.id;
    const {
      propertyId,
      checkIn,
      checkOut,
      guests,
      unitsBooked = 1,
    } = req.body;

    const property = await prisma.property.findUnique({
      where: { id: Number(propertyId) },
    });

    if (!property) {
      res.status(404).json({ message: "Property not found" });
      return;
    }

    if (
      property.listingMode !== "Shortlet" &&
      property.listingMode !== "Both"
    ) {
      res
        .status(400)
        .json({ message: "This property does not accept bookings" });
      return;
    }

    if (property.status !== "Live") {
      res.status(400).json({ message: "Property is not available" });
      return;
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    if (checkInDate >= checkOutDate) {
      res
        .status(400)
        .json({ message: "Check-out must be after check-in" });
      return;
    }

    const nights = Math.ceil(
      (checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (property.minNights && nights < property.minNights) {
      res.status(400).json({
        message: `Minimum stay is ${property.minNights} night(s)`,
      });
      return;
    }

    // Shortlets are the booking rail (nightly), not tenancies. Anything beyond
    // 90 nights (~3 months) belongs on the long-let/lease rail and must not be
    // booked here, regardless of a listing's own maxNights.
    const effectiveMaxNights = Math.min(property.maxNights || SHORTLET_MAX_NIGHTS, SHORTLET_MAX_NIGHTS);
    if (nights > effectiveMaxNights) {
      res.status(400).json({
        message:
          effectiveMaxNights === SHORTLET_MAX_NIGHTS
            ? `Maximum shortlet stay is ${SHORTLET_MAX_NIGHTS} nights. For longer stays, apply for a lease.`
            : `Maximum stay is ${effectiveMaxNights} night(s)`,
      });
      return;
    }

    // Check availability
    const { available } = await checkAvailability(
      Number(propertyId),
      checkInDate,
      checkOutDate,
      unitsBooked
    );

    if (!available) {
      res
        .status(409)
        .json({ message: "No units available for the selected dates" });
      return;
    }

    const nightlyRate = property.nightlyPrice || 0;
    const cleaningFee = (property.cleaningFee || 0) * unitsBooked;
    const cautionDeposit = (property.cautionDeposit || 0) * unitsBooked;
    const totalAmount =
      nightlyRate * nights * unitsBooked + cleaningFee + cautionDeposit;

    // A booking is created unpaid and Pending. It is only Confirmed once paid
    // (instant-book) or once the host confirms a paid request — payment is
    // driven by POST /bookings/:id/pay.
    const booking = await prisma.booking.create({
      data: {
        propertyId: Number(propertyId),
        tenantCognitoId,
        checkIn: checkInDate,
        checkOut: checkOutDate,
        nights,
        guests: Number(guests) || 1,
        unitsBooked: Number(unitsBooked),
        nightlyRate,
        cleaningFee,
        cautionDeposit,
        totalAmount,
        status: "Pending",
      },
      include: {
        property: { include: { location: true } },
      },
    });

    res.status(201).json(booking);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error creating booking: ${error.message}` });
  }
};

// ─── Initiate Booking Payment (Tenant) ──────────────────────
export const initiateBookingPayment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const tenantCognitoId = req.user!.id;

    const booking = await prisma.booking.findUnique({
      where: { id: Number(id) },
      include: { property: true, tenant: true },
    });

    if (!booking) {
      res.status(404).json({ message: "Booking not found" });
      return;
    }
    if (booking.tenantCognitoId !== tenantCognitoId) {
      res.status(403).json({ message: "You can only pay for your own bookings" });
      return;
    }
    if (booking.paidAt) {
      res.status(400).json({ message: "This booking has already been paid" });
      return;
    }
    if (booking.status !== "Pending") {
      res.status(400).json({ message: `Cannot pay for a booking with status "${booking.status}"` });
      return;
    }

    const reference = `BOOKING-${booking.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const callbackUrl = `${process.env.CLIENT_URL}/bookings/verify?reference=${reference}`;

    const paystackResponse = await initializeTransaction({
      email: booking.tenant.email,
      amount: booking.totalAmount,
      reference,
      callback_url: callbackUrl,
      metadata: { bookingId: booking.id, type: "booking", propertyName: booking.property.name },
    });

    await prisma.booking.update({
      where: { id: booking.id },
      data: { paymentReference: reference },
    });

    res.json({
      authorization_url: paystackResponse.data.authorization_url,
      reference: paystackResponse.data.reference,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error initiating booking payment: ${error.message}` });
  }
};

// ─── Verify Booking Payment (redirect) ──────────────────────
export const verifyBookingPayment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { reference } = req.query;
    if (!reference || typeof reference !== "string") {
      res.status(400).json({ message: "Reference is required" });
      return;
    }

    const booking = await prisma.booking.findUnique({
      where: { paymentReference: reference },
      include: { property: { select: { managerCognitoId: true, landlordCognitoId: true } } },
    });
    if (!booking) {
      res.status(404).json({ message: "Booking not found for this reference" });
      return;
    }

    const callerId = req.user?.id;
    const callerRole = req.user?.role;
    const isTenant = booking.tenantCognitoId === callerId;
    const isMgr = booking.property.managerCognitoId === callerId;
    const isOwner = booking.property.landlordCognitoId === callerId;
    if (callerRole !== "admin" && !isTenant && !isMgr && !isOwner) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const verification = await verifyTransaction(reference);
    if (verification.data.status !== "success") {
      res.status(400).json({ message: "Payment not successful" });
      return;
    }

    const result = await handleBookingPaymentSuccess(booking.id, reference);
    res.json({
      message: result.alreadyProcessed ? "Already processed" : "Booking payment confirmed",
      bookingId: booking.id,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error verifying booking payment: ${error.message}` });
  }
};

// ─── Confirm Booking (Manager) ──────────────────────────────
export const confirmBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const managerCognitoId = req.user!.id;

    const booking = await prisma.booking.findUnique({
      where: { id: Number(id) },
      include: { property: true },
    });

    if (!booking) {
      res.status(404).json({ message: "Booking not found" });
      return;
    }

    const isMgr = booking.property.managerCognitoId === managerCognitoId;
    const isOwner = booking.property.landlordCognitoId === managerCognitoId;
    const callerRole = req.user?.role;
    if (callerRole !== "admin" && !isMgr && !isOwner) {
      res
        .status(403)
        .json({ message: "You can only manage bookings for your properties" });
      return;
    }

    if (booking.status !== "Pending") {
      res.status(400).json({
        message: `Cannot confirm a booking with status "${booking.status}"`,
      });
      return;
    }
    if (!booking.paidAt) {
      res.status(400).json({
        message: "Cannot confirm an unpaid booking — the guest must pay first.",
      });
      return;
    }

    const updated = await prisma.booking.update({
      where: { id: Number(id) },
      data: { status: "Confirmed" },
      include: { property: { include: { location: true } } },
    });

    // Release the host payout now that the paid request is accepted.
    await createPayoutsForBooking(booking.id).catch((err) =>
      console.error("[PAYOUT] Booking confirm payout error:", err.message)
    );

    // Triple-notify tenant: booking confirmed
    await tripleNotify({
      userCognitoId: booking.tenantCognitoId,
      userType: "tenant",
      type: "BookingConfirmed",
      title: "Booking Confirmed",
      message: `Your booking for "${booking.property.name}" has been confirmed.`,
      metadata: { bookingId: booking.id, propertyName: booking.property.name },
      socketEvent: "booking_confirmed",
      socketData: { bookingId: booking.id, propertyName: booking.property.name },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error confirming booking: ${error.message}` });
  }
};

// ─── Cancel Booking ─────────────────────────────────────────
export const cancelBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const { reason } = req.body;

    const booking = await prisma.booking.findUnique({
      where: { id: Number(id) },
      include: { property: true },
    });

    if (!booking) {
      res.status(404).json({ message: "Booking not found" });
      return;
    }

    // Allow tenant, property manager, owning landlord, or admin to cancel.
    const isTenant = booking.tenantCognitoId === userId;
    const isManager = booking.property.managerCognitoId === userId;
    const isLandlord = booking.property.landlordCognitoId === userId;
    const callerRole = req.user?.role;

    if (!isTenant && !isManager && !isLandlord && callerRole !== "admin") {
      res.status(403).json({ message: "Not authorized to cancel this booking" });
      return;
    }

    if (booking.status === "Cancelled" || booking.status === "Completed") {
      res.status(400).json({
        message: `Cannot cancel a booking with status "${booking.status}"`,
      });
      return;
    }

    // Calculate refund based on cancellation policy
    let refundAmount = 0;
    const policy =
      booking.property.cancellationPolicy || "NonRefundable";
    const now = new Date();
    const daysUntilCheckIn = Math.ceil(
      (booking.checkIn.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );

    const refundPct = getRefundPercentage(policy, daysUntilCheckIn);

    // Refund applies to accommodation cost only; cleaning fee is non-refundable; caution deposit always refundable
    const accommodationCost =
      booking.nightlyRate * booking.nights * booking.unitsBooked;
    refundAmount =
      (accommodationCost * refundPct) / 100 + booking.cautionDeposit;

    // Manager/landlord/admin-initiated cancellation always gives full refund
    if (isManager || isLandlord || callerRole === "admin") {
      refundAmount = booking.totalAmount;
    }

    const updated = await prisma.booking.update({
      where: { id: Number(id) },
      data: {
        status: "Cancelled",
        cancellationReason: reason || null,
        cancelledAt: new Date(),
        refundAmount,
      },
      include: { property: { include: { location: true } } },
    });

    // Triple-notify tenant: booking cancelled
    await tripleNotify({
      userCognitoId: booking.tenantCognitoId,
      userType: "tenant",
      type: "BookingCancelled",
      title: "Booking Cancelled",
      message: `Your booking for "${booking.property.name}" has been cancelled.${refundAmount > 0 ? ` Refund: ₦${refundAmount.toLocaleString()}.` : ""}`,
      metadata: { bookingId: booking.id, propertyName: booking.property.name, refundAmount },
      socketEvent: "booking_cancelled",
      socketData: { bookingId: booking.id, propertyName: booking.property.name, refundAmount },
    });

    // Triple-notify manager if tenant cancelled
    if (isTenant && booking.property.managerCognitoId) {
      await tripleNotify({
        userCognitoId: booking.property.managerCognitoId,
        userType: "manager",
        type: "BookingCancelled",
        title: "Booking Cancelled by Tenant",
        message: `A booking for "${booking.property.name}" has been cancelled by the tenant.`,
        metadata: { bookingId: booking.id, propertyName: booking.property.name },
        socketEvent: "booking_cancelled",
        socketData: { bookingId: booking.id, propertyName: booking.property.name },
      });
    }

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error cancelling booking: ${error.message}` });
  }
};

// ─── Get My Bookings (Tenant) ───────────────────────────────
export const getMyBookings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const tenantCognitoId = req.user!.id;
    const { status } = req.query;

    const where: any = { tenantCognitoId };
    if (status) {
      where.status = status as string;
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        property: { include: { location: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(bookings);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching bookings: ${error.message}` });
  }
};

// ─── Get Property Bookings (Manager) ────────────────────────
export const getPropertyBookings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { propertyId } = req.params;
    const managerCognitoId = req.user!.id;

    const property = await prisma.property.findUnique({
      where: { id: Number(propertyId) },
    });

    if (!property) {
      res.status(404).json({ message: "Property not found" });
      return;
    }

    const propCallerRole = req.user?.role;
    const propIsMgr = property.managerCognitoId === managerCognitoId;
    const propIsOwner = property.landlordCognitoId === managerCognitoId;
    if (propCallerRole !== "admin" && !propIsMgr && !propIsOwner) {
      res.status(403).json({ message: "Not authorized" });
      return;
    }

    const bookings = await prisma.booking.findMany({
      where: { propertyId: Number(propertyId) },
      include: {
        tenant: {
          select: {
            cognitoId: true,
            name: true,
            email: true,
            phoneNumber: true,
            profileImageUrl: true,
          },
        },
      },
      orderBy: { checkIn: "asc" },
    });

    res.json(bookings);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching property bookings: ${error.message}` });
  }
};

// ─── Get Manager's All Bookings ─────────────────────────────
export const getManagerBookings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const managerCognitoId = req.user!.id;
    const { status } = req.query;

    const where: any = {
      property: { managerCognitoId },
    };
    if (status) {
      where.status = status as string;
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        property: { include: { location: true } },
        tenant: {
          select: {
            cognitoId: true,
            name: true,
            email: true,
            phoneNumber: true,
            profileImageUrl: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(bookings);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching manager bookings: ${error.message}` });
  }
};

// ─── Check Availability (Public) ────────────────────────────
export const checkPropertyAvailability = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { propertyId } = req.params;
    const { checkIn, checkOut, units = "1" } = req.query;

    if (!checkIn || !checkOut) {
      res
        .status(400)
        .json({ message: "checkIn and checkOut are required" });
      return;
    }

    const { available, overlapping } = await checkAvailability(
      Number(propertyId),
      new Date(checkIn as string),
      new Date(checkOut as string),
      Number(units)
    );

    const property = await prisma.property.findUnique({
      where: { id: Number(propertyId) },
      select: { totalUnits: true },
    });

    res.json({
      available,
      totalUnits: property?.totalUnits || 1,
      bookedUnits: overlapping,
      availableUnits: (property?.totalUnits || 1) - overlapping,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error checking availability: ${error.message}` });
  }
};
