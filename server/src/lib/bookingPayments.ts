import { prisma } from "./prisma";
import { tripleNotify } from "./notifications";
import { createPayoutsForBooking } from "./payoutService";

/**
 * Handle a successful shortlet booking payment.
 * Called by both the redirect verify and the Paystack webhook. Idempotent —
 * returns early once a booking has been marked paid.
 *
 * Flow:
 *  - Marks the booking paid (paidAt).
 *  - Holds the caution deposit in escrow (released after checkout by cron).
 *  - Instant-book → Confirmed + host payout now.
 *    Request-to-book → stays Pending (paid) until the host confirms, at which
 *    point confirmBooking() creates the payout.
 */
export async function handleBookingPaymentSuccess(
  bookingId: number,
  paystackReference?: string
): Promise<{ alreadyProcessed: boolean }> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { property: { include: { manager: true } }, tenant: true },
  });

  if (!booking) throw new Error("Booking not found");
  if (booking.paidAt) return { alreadyProcessed: true };

  const property = booking.property;
  const instant = property.instantBook;

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: bookingId },
      data: {
        paidAt: new Date(),
        ...(paystackReference ? { paymentReference: paystackReference } : {}),
        status: instant ? "Confirmed" : "Pending",
      },
    });

    // Caution deposit → escrow (refundable after checkout).
    if (booking.cautionDeposit && booking.cautionDeposit > 0) {
      await tx.escrowHold.create({
        data: {
          bookingId,
          tenantCognitoId: booking.tenantCognitoId,
          amount: booking.cautionDeposit,
          type: "CautionDeposit",
          status: "Held",
        },
      });
    }
  });

  // Instant bookings are confirmed and paid out immediately. Request-to-book
  // bookings wait for the host to confirm (see confirmBooking).
  if (instant) {
    await createPayoutsForBooking(bookingId);
  }

  // Notify tenant.
  await tripleNotify({
    userCognitoId: booking.tenantCognitoId,
    userType: "tenant",
    type: "BookingConfirmed",
    title: instant ? "Booking Confirmed" : "Payment Received",
    message: instant
      ? `Your booking for "${property.name}" is confirmed.`
      : `Your payment for "${property.name}" was received. Awaiting host confirmation.`,
    metadata: { bookingId, propertyName: property.name },
    socketEvent: "booking_paid",
    socketData: { bookingId, propertyName: property.name, status: instant ? "Confirmed" : "Pending" },
  });

  // Notify host (manager).
  if (property.manager) {
    await tripleNotify({
      userCognitoId: property.managerCognitoId,
      userType: "manager",
      type: "BookingConfirmed",
      title: instant ? "New Confirmed Booking" : "New Booking Request (Paid)",
      message: `${booking.tenant.name} paid for "${property.name}" (${booking.nights} night${booking.nights === 1 ? "" : "s"}).${instant ? "" : " Please confirm or decline."}`,
      metadata: { bookingId, propertyName: property.name, tenantName: booking.tenant.name },
      socketEvent: "booking_paid",
      socketData: { bookingId, propertyName: property.name },
    });
  }

  return { alreadyProcessed: false };
}
