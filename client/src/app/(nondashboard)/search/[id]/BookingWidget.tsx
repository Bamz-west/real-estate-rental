"use client";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/DatePicker";
import {
  useGetAuthUserQuery,
  useGetPropertyQuery,
  useCreateBookingMutation,
  useInitiateBookingPaymentMutation,
  useCheckAvailabilityQuery,
} from "@/state/api";
import { toast } from "sonner";
import {
  Building2,
  CalendarDays,
  Users,
  Clock,
  CheckCircle,
  MessageCircle,
  Info,
} from "lucide-react";
import { useRouter, useParams } from "next/navigation";
import Image from "next/image";
import { useState, useMemo } from "react";
import { formatNaira } from "@/lib/utils";
import { useSendMessageMutation } from "@/state/api";

const CANCELLATION_LABELS: Record<string, string> = {
  Flexible: "Free cancellation 24hrs before check-in",
  Moderate: "Free cancellation 5+ days before check-in",
  Strict: "Free cancellation 14+ days before check-in",
  NonRefundable: "Non-refundable",
};

const BookingWidget = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { id } = useParams();
  const { data: property } = useGetPropertyQuery(Number(id));
  const [createBooking, { isLoading: booking }] = useCreateBookingMutation();
  const [initiateBookingPayment, { isLoading: paying }] = useInitiateBookingPaymentMutation();
  const [sendMessage] = useSendMessageMutation();
  const router = useRouter();

  const [checkIn, setCheckIn] = useState<Date | undefined>();
  const [checkOut, setCheckOut] = useState<Date | undefined>();
  const [guests, setGuests] = useState(1);

  const checkInStr = checkIn?.toISOString().split("T")[0] || "";
  const checkOutStr = checkOut?.toISOString().split("T")[0] || "";

  const { data: availability } = useCheckAvailabilityQuery(
    {
      propertyId: Number(id),
      checkIn: checkInStr,
      checkOut: checkOutStr,
    },
    { skip: !checkIn || !checkOut }
  );

  const nights = useMemo(() => {
    if (!checkIn || !checkOut) return 0;
    return Math.ceil(
      (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)
    );
  }, [checkIn, checkOut]);

  const nightlyRate = property?.nightlyPrice || 0;
  const cleaningFee = property?.cleaningFee || 0;
  const cautionDeposit = property?.cautionDeposit || 0;
  const accommodationCost = nightlyRate * nights;
  const totalAmount = accommodationCost + cleaningFee + cautionDeposit;

  const canBook =
    checkIn &&
    checkOut &&
    nights > 0 &&
    nights >= (property?.minNights || 1) &&
    nights <= (property?.maxNights || 30) &&
    availability?.available;

  const isTenant = authUser?.userRole === "tenant";

  const handleBook = async () => {
    if (!authUser) {
      router.push("/signin");
      return;
    }
    if (!isTenant || !canBook) return;

    try {
      // Create the (unpaid) booking, then send the guest straight to Paystack.
      const created = await createBooking({
        propertyId: Number(id),
        checkIn: checkInStr,
        checkOut: checkOutStr,
        guests,
      }).unwrap();

      const pay = await initiateBookingPayment(created.id).unwrap();
      if (pay.authorization_url) {
        window.location.href = pay.authorization_url;
      } else {
        router.push("/tenants/bookings");
      }
    } catch (err: any) {
      toast.error(err?.data?.message || "Could not start booking payment");
    }
  };

  const handleMessageClick = () => {
    if (!authUser) {
      router.push("/signin");
      return;
    }
    router.push(
      `/messages?to=${property?.manager?.cognitoId}&propertyId=${id}`
    );
  };

  const agencyName = (property?.manager as any)?.agencyName;
  const managerName = (property?.manager as any)?.name;
  const managerImage = (property?.manager as any)?.profileImageUrl;
  const isVerified = (property?.manager as any)?.isVerified;

  return (
    <div className="bg-card border border-border/50 rounded-2xl p-7 h-fit min-w-[280px] space-y-5">
      {/* Price */}
      <div>
        <span className="text-2xl font-bold text-foreground">
          {formatNaira(nightlyRate)}
        </span>
        <span className="text-muted-foreground text-sm"> / night</span>
      </div>

      {/* Date Pickers */}
      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase mb-1 block">
            Check-in
          </label>
          <DatePicker
            value={checkIn}
            onChange={(date) => {
              setCheckIn(date);
              if (date && checkOut && date >= checkOut) setCheckOut(undefined);
            }}
            placeholder="Select date"
            minDate={new Date()}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase mb-1 block">
            Check-out
          </label>
          <DatePicker
            value={checkOut}
            onChange={setCheckOut}
            placeholder="Select date"
            minDate={
              checkIn
                ? new Date(
                    checkIn.getTime() +
                      (property?.minNights || 1) * 24 * 60 * 60 * 1000
                  )
                : new Date()
            }
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase mb-1 block">
            Guests
          </label>
          <div className="flex items-center border border-border rounded-lg overflow-hidden">
            <button
              type="button"
              className="px-3 py-2 text-muted-foreground hover:bg-muted transition-colors"
              onClick={() => setGuests((g) => Math.max(1, g - 1))}
            >
              -
            </button>
            <span className="flex-1 text-center text-sm font-medium text-foreground">
              {guests} guest{guests > 1 ? "s" : ""}
            </span>
            <button
              type="button"
              className="px-3 py-2 text-muted-foreground hover:bg-muted transition-colors"
              onClick={() => setGuests((g) => g + 1)}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* Price Breakdown */}
      {nights > 0 && (
        <div className="bg-muted/50 rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {formatNaira(nightlyRate)} x {nights} night{nights > 1 ? "s" : ""}
            </span>
            <span className="text-foreground font-medium">
              {formatNaira(accommodationCost)}
            </span>
          </div>
          {cleaningFee > 0 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Cleaning fee</span>
              <span className="text-foreground font-medium">
                {formatNaira(cleaningFee)}
              </span>
            </div>
          )}
          {cautionDeposit > 0 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                Caution deposit (refundable)
              </span>
              <span className="text-foreground font-medium">
                {formatNaira(cautionDeposit)}
              </span>
            </div>
          )}
          <hr className="border-border/50" />
          <div className="flex justify-between font-semibold">
            <span className="text-foreground">Total</span>
            <span className="text-foreground">{formatNaira(totalAmount)}</span>
          </div>
        </div>
      )}

      {/* Availability check result */}
      {checkIn && checkOut && availability && !availability.available && (
        <p className="text-sm text-red-500 font-medium">
          No units available for selected dates
        </p>
      )}

      {/* Min/max nights info */}
      {nights > 0 &&
        ((property?.minNights && nights < property.minNights) ||
          (property?.maxNights && nights > property.maxNights)) && (
          <p className="text-sm text-amber-500 font-medium flex items-center gap-1">
            <Info className="w-3.5 h-3.5" />
            Stay must be {property?.minNights}–{property?.maxNights} nights
          </p>
        )}

      {/* Book Button */}
      {(!authUser || isTenant) ? (
        <Button
          className="w-full bg-primary-700 text-white hover:bg-primary-600 rounded-xl h-11"
          onClick={handleBook}
          disabled={booking || paying || (!!checkIn && !!checkOut && !canBook)}
        >
          {!authUser
            ? "Sign In to Book"
            : booking || paying
            ? "Redirecting to payment…"
            : property?.instantBook
            ? "Book & Pay"
            : "Request & Pay"}
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground text-center py-2">
          Only tenants can book properties
        </p>
      )}

      {/* Cancellation Policy */}
      {property?.cancellationPolicy && (
        <p className="text-xs text-muted-foreground text-center">
          {CANCELLATION_LABELS[property.cancellationPolicy] ||
            property.cancellationPolicy}
        </p>
      )}

      <hr className="border-border/50" />

      {/* Agent Profile */}
      <div className="flex items-center gap-3">
        <div className="relative w-10 h-10 rounded-full overflow-hidden bg-primary-100 dark:bg-primary-900/50 flex-shrink-0">
          {managerImage ? (
            <Image
              src={managerImage}
              alt={managerName || "Host"}
              fill
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-primary-700 dark:text-primary-300 font-semibold">
              {managerName?.charAt(0) || "H"}
            </div>
          )}
          {isVerified && (
            <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-emerald-500 rounded-full flex items-center justify-center border-2 border-card">
              <CheckCircle className="w-2.5 h-2.5 text-white" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">
            {managerName || "Host"}
          </p>
          {agencyName && (
            <p className="text-xs text-muted-foreground truncate">
              {agencyName}
            </p>
          )}
        </div>
      </div>

      <Button
        variant="outline"
        className="w-full rounded-xl h-10 border-border text-sm"
        onClick={handleMessageClick}
      >
        <MessageCircle className="w-4 h-4 mr-2" />
        Message Host
      </Button>

      {/* House Rules */}
      {property?.houseRules && (
        <div className="text-xs text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">House Rules</p>
          <p className="whitespace-pre-line">{property.houseRules}</p>
        </div>
      )}

      {/* Check-in/out times */}
      {(property?.checkInTime || property?.checkOutTime) && (
        <div className="flex gap-4 text-xs text-muted-foreground">
          {property.checkInTime && (
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Check-in: {property.checkInTime}</span>
            </div>
          )}
          {property.checkOutTime && (
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Check-out: {property.checkOutTime}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BookingWidget;
