"use client";

import Header from "@/components/Header";
import {
  useGetMyBookingsQuery,
  useCancelBookingMutation,
  useGetAuthUserQuery,
} from "@/state/api";
import { useState } from "react";
import { formatNaira } from "@/lib/utils";
import { CalendarDays, MapPin, Users, Clock, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import Image from "next/image";
import Link from "next/link";

const STATUS_TABS = [
  { value: "", label: "All" },
  { value: "Pending", label: "Pending" },
  { value: "Confirmed", label: "Confirmed" },
  { value: "Completed", label: "Completed" },
  { value: "Cancelled", label: "Cancelled" },
];

const STATUS_COLORS: Record<string, string> = {
  Pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400",
  Confirmed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400",
  CheckedIn: "bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400",
  Completed: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  Cancelled: "bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400",
};

const TenantBookings = () => {
  const [statusFilter, setStatusFilter] = useState("");
  const { data: bookings, isLoading } = useGetMyBookingsQuery({ status: statusFilter || undefined });
  const [cancelBooking] = useCancelBookingMutation();

  const handleCancel = async (id: number) => {
    if (!confirm("Are you sure you want to cancel this booking?")) return;
    await cancelBooking({ id });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <Header
        title="My Bookings"
        subTitle="View and manage your shortlet bookings"
      />

      {/* Status Tabs */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setStatusFilter(tab.value)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
              statusFilter === tab.value
                ? "bg-primary-700 text-white"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">Loading bookings...</div>
      ) : !bookings?.length ? (
        <div className="text-center py-12">
          <CalendarDays className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No bookings found</p>
          <Link
            href="/search"
            className="text-primary-600 hover:text-primary-700 text-sm mt-2 inline-block"
          >
            Browse shortlets
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking: any) => (
            <div
              key={booking.id}
              className="bg-card border border-border/50 rounded-2xl p-5 flex flex-col sm:flex-row gap-4"
            >
              {/* Property Image */}
              <div className="relative w-full sm:w-40 h-32 rounded-xl overflow-hidden flex-shrink-0">
                <Image
                  src={booking.property?.photoUrls?.[0] || "/placeholder.jpg"}
                  alt={booking.property?.name || "Property"}
                  fill
                  className="object-cover"
                />
              </div>

              {/* Booking Details */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <Link
                    href={`/search/${booking.propertyId}`}
                    className="text-base font-semibold text-foreground hover:text-primary-600 truncate"
                  >
                    {booking.property?.name}
                  </Link>
                  <span
                    className={`text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${
                      STATUS_COLORS[booking.status] || ""
                    }`}
                  >
                    {booking.status}
                  </span>
                </div>

                <div className="flex items-center gap-1 text-sm text-muted-foreground mb-2">
                  <MapPin className="w-3.5 h-3.5" />
                  <span className="truncate">
                    {booking.property?.location?.address},{" "}
                    {booking.property?.location?.city}
                  </span>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-muted-foreground mb-3">
                  <span className="flex items-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5" />
                    {new Date(booking.checkIn).toLocaleDateString()} –{" "}
                    {new Date(booking.checkOut).toLocaleDateString()}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {booking.nights} night{booking.nights > 1 ? "s" : ""}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {booking.guests} guest{booking.guests > 1 ? "s" : ""}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <p className="text-base font-bold text-foreground">
                    {formatNaira(booking.totalAmount)}
                  </p>

                  {(booking.status === "Pending" || booking.status === "Confirmed") && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-500 border-red-200 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl"
                      onClick={() => handleCancel(booking.id)}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      Cancel
                    </Button>
                  )}

                  {booking.status === "Cancelled" && booking.refundAmount > 0 && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      Refund: {formatNaira(booking.refundAmount)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default TenantBookings;
