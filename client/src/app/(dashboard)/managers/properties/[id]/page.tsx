"use client";

import Card from "@/components/Card";
import Header from "@/components/Header";
import Loading from "@/components/Loading";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useGetAuthUserQuery, useGetManagerPropertiesQuery, useGetPropertyPaymentsQuery, useGetPropertyLeasesQuery, useGetPropertyQuery, usePromotePropertyMutation, useGetMySubscriptionQuery } from "@/state/api";
import { ArrowDownToLine, ArrowLeft, Check, Download, Edit, Megaphone } from "lucide-react";
import { formatNaira } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useState } from "react";

const PropertyTenants = () => {
    const { id } = useParams();
    const propertyId = Number(id);

    const { data: property, isLoading: propertyLoading } = useGetPropertyQuery(propertyId);

    const { data: leases, isLoading: leasesLoading } = useGetPropertyLeasesQuery(propertyId);

    const { data: payments, isLoading: paymentsLoading } = useGetPropertyPaymentsQuery(propertyId);

    const [promoteProperty, { isLoading: isPromoting }] = usePromotePropertyMutation();
    const { data: subscription } = useGetMySubscriptionQuery();
    const [showPromoteOptions, setShowPromoteOptions] = useState(false);

    if (propertyLoading || leasesLoading || paymentsLoading) return <Loading />;

    const isPromoted = property?.promotedUntil && new Date(property.promotedUntil) > new Date();
    const canPromote = (subscription?.tierConfig?.featuredListingsPerMonth || 0) > 0;
    const featuredUsed = subscription?.featuredListingsUsed || 0;
    const featuredLimit = subscription?.tierConfig?.featuredListingsPerMonth || 0;

    const handlePromote = async (duration: number) => {
        await promoteProperty({ id: propertyId, duration });
        setShowPromoteOptions(false);
    };

    const getCurrentMonthPaymentStatus = (leaseId: number) => {
        const currentDate = new Date();
        
        const currentMonthPayment = payments?.find(
            (payment) =>
                payment.leaseId === leaseId &&
                new Date(payment.dueDate).getMonth() === currentDate.getMonth() &&
                new Date(payment.dueDate).getFullYear() === currentDate.getFullYear()
        );

        return currentMonthPayment?.paymentStatus || "Not Paid";
    };
    
    return (
        <div className="dashboard-container">
            {/* Back to properties page */}
            <Link
                href="/managers/properties"
                className="flex items-center mb-4 hover:text-primary-500"
                scroll={false}
            >
                <ArrowLeft className="w-4 h-4 mr-2" />

                <span>Back to Properties</span>
            </Link>

            <div className="flex justify-between items-start">
                <Header
                    title={property?.name || "Property Details"}
                    subTitle="Manage tenants and leases for this property"
                />
                <div className="flex items-center gap-2">
                    {/* Promote Button */}
                    {property?.status === "Live" && (
                        isPromoted ? (
                            <div className="flex items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400 font-medium bg-amber-50 dark:bg-amber-950/50 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800">
                                <Megaphone className="w-4 h-4" />
                                Promoted until {new Date(property.promotedUntil!).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}
                            </div>
                        ) : canPromote ? (
                            <div className="relative">
                                <Button
                                    variant="outline"
                                    className="rounded-xl"
                                    onClick={() => setShowPromoteOptions(!showPromoteOptions)}
                                    disabled={isPromoting}
                                >
                                    <Megaphone className="w-4 h-4 mr-1.5" />
                                    {isPromoting ? "Promoting..." : "Promote"}
                                    <span className="ml-1.5 text-xs text-muted-foreground">({featuredUsed}/{featuredLimit})</span>
                                </Button>
                                {showPromoteOptions && (
                                    <div className="absolute right-0 top-full mt-1 bg-popover border border-border rounded-xl shadow-lg p-1 z-10 min-w-[140px]">
                                        {[7, 14, 30].map((days) => (
                                            <button
                                                key={days}
                                                onClick={() => handlePromote(days)}
                                                className="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-accent transition-colors"
                                            >
                                                {days} days
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <Link href="/managers/subscription" scroll={false}>
                                <Button variant="outline" className="rounded-xl text-muted-foreground">
                                    <Megaphone className="w-4 h-4 mr-1.5" /> Upgrade to Promote
                                </Button>
                            </Link>
                        )
                    )}

                    <Link href={`/managers/properties/${propertyId}/edit`} scroll={false}>
                        <Button className="bg-primary-700 text-white rounded-xl hover:bg-primary-800">
                            <Edit className="w-4 h-4 mr-1.5" /> Edit Property
                        </Button>
                    </Link>
                </div>
            </div>

            <div className="w-full space-y-6">
                <div className="mt-8 bg-card rounded-xl shadow-md overflow-hidden p-6">
                    <div className="flex justify-between items-center mb-4">
                        <div>
                            <h2 className="text-2xl font-bold mb-1">Tenants Overview</h2>

                            <p className="text-sm text-muted-foreground">
                                Manage and view all tenants for this property.
                            </p>
                        </div>

                        <div>
                            <button
                                className={`bg-card border border-border/50 text-foreground py-2
                            px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50`}
                            >
                                <Download className="w-5 h-5 mr-2" />

                                <span>Download All</span>
                            </button>
                        </div>
                    </div>

                    <hr className="mt-4 mb-1" />

                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Tenant</TableHead>
                                    <TableHead>Lease Period</TableHead>
                                    <TableHead>Monthly Rent</TableHead>
                                    <TableHead>Current Month Status</TableHead>
                                    <TableHead>Contact</TableHead>
                                    <TableHead>Action</TableHead>
                                </TableRow>
                            </TableHeader>

                            <TableBody>
                                {(!leases || leases.length === 0) && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="h-32 text-center text-muted-foreground text-sm">
                                            No tenants yet — this property has no active or past leases.
                                        </TableCell>
                                    </TableRow>
                                )}
                                {leases?.map((lease) => (
                                    <TableRow key={lease.id} className="h-24">
                                        <TableCell>
                                            <div className="flex items-center space-x-3">
                                                <Image
                                                    src="/landing-i1.png"
                                                    alt={lease.tenant.name}
                                                    width={40}
                                                    height={40}
                                                    className="rounded-full"
                                                />

                                                <div>
                                                    <div className="font-semibold">
                                                        {lease.tenant.name}
                                                    </div>

                                                    <div className="text-sm text-muted-foreground">
                                                        {lease.tenant.email}
                                                    </div>
                                                </div>
                                            </div>
                                        </TableCell>

                                        <TableCell>
                                            <div>
                                                {new Date(lease.startDate).toLocaleDateString()} -
                                            </div>

                                            <div>{new Date(lease.endDate).toLocaleDateString()}</div>
                                        </TableCell>

                                        <TableCell>{formatNaira(lease.rent)}</TableCell>

                                        <TableCell>
                                            <span
                                                className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                                getCurrentMonthPaymentStatus(lease.id) === "Paid"
                                                    ? "bg-green-100 text-green-800 border-green-300"
                                                    : "bg-red-100 text-red-800 border-red-300"
                                                }`}
                                            >
                                                {getCurrentMonthPaymentStatus(lease.id) === "Paid" && (
                                                    <Check className="w-4 h-4 inline-block mr-1" />
                                                )}

                                                {getCurrentMonthPaymentStatus(lease.id)}
                                            </span>
                                        </TableCell>

                                        <TableCell>{lease.tenant.phoneNumber}</TableCell>

                                        <TableCell>
                                            <button
                                                className={`border border-border/50 text-foreground py-2 px-4 rounded-md flex
                                            items-center justify-center font-semibold hover:bg-primary-700 hover:text-primary-50`}
                                            >
                                                <ArrowDownToLine className="w-4 h-4 mr-1" />
                                                Download Agreement
                                            </button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default PropertyTenants;