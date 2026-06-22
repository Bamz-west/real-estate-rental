"use client";

import { Mail, MapPin, PhoneCall, Calendar, ChevronDown, ChevronUp, Briefcase, Users, PawPrint, Home, Star, User, Heart } from "lucide-react";
import Image from "next/image";
import { memo, useState } from "react";
import { formatNaira, formatDateSafe } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

const ApplicationCard = ({
    application,
    userType,
    children
}: ApplicationCardProps) => {

    const [imgSrc, setImgSrc] = useState(
        application.photoUrls?.[0] || "/placeholder.jpg"
    );
    const [showDetails, setShowDetails] = useState(false);

    const hasEnhancedDetails = application.employmentStatus || application.moveInDate || application.currentAddress;

    const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
        Approved: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
        Denied: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500" },
        Pending: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
    };

    const status = statusConfig[application.status] || statusConfig.Pending;
    const contactPerson = userType === "manager" ? application.tenant : application.manager;

    return (
        <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden mb-4">
            <div className="flex flex-col lg:flex-row gap-6 p-6">
                {/* Property Image & Info */}
                <div className="flex flex-col sm:flex-row gap-5 flex-1">
                    <div className="relative w-full sm:w-48 h-40 rounded-xl overflow-hidden flex-shrink-0">
                        <Image
                            src={imgSrc}
                            alt={application.property.name}
                            fill
                            className="object-cover"
                            sizes="(max-width: 768px) 100vw, 200px"
                            onError={() => setImgSrc("/placeholder.jpg")}
                        />
                    </div>

                    <div className="flex flex-col justify-between py-1">
                        <div>
                            <div className="flex items-center gap-2 mb-2">
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${status.bg} ${status.text}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                                    {application.status}
                                </span>
                            </div>

                            <h2 className="text-lg font-semibold text-foreground mb-1">
                                {application.property.name}
                            </h2>

                            <div className="flex items-center text-muted-foreground text-sm mb-3">
                                <MapPin className="w-4 h-4 mr-1 flex-shrink-0" />
                                <span>{`${application.property.location.city}, ${application.property.location.country}`}</span>
                            </div>
                        </div>

                        <p className="text-xl font-bold text-foreground">
                            {formatNaira(application.property.pricePerMonth)}
                            <span className="text-sm font-normal text-muted-foreground"> /month</span>
                        </p>
                    </div>
                </div>

                {/* Divider */}
                <div className="hidden lg:block w-px bg-border/50" />

                {/* Lease Details */}
                <div className="flex flex-col gap-3 lg:w-48">
                    <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Lease Details</h3>

                    <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-sm">
                            <Calendar className="w-4 h-4 text-muted-foreground" />
                            <div>
                                <p className="text-muted-foreground text-xs">Start</p>
                                <p className="text-foreground font-medium">{formatDateSafe(application.lease?.startDate, "Pending")}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                            <Calendar className="w-4 h-4 text-muted-foreground" />
                            <div>
                                <p className="text-muted-foreground text-xs">End</p>
                                <p className="text-foreground font-medium">{formatDateSafe(application.lease?.endDate, "Pending")}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                            <Calendar className="w-4 h-4 text-muted-foreground" />
                            <div>
                                <p className="text-muted-foreground text-xs">Next Payment</p>
                                <p className="text-foreground font-medium">{formatDateSafe(application.lease?.nextPaymentDate, "Pending")}</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Divider */}
                <div className="hidden lg:block w-px bg-border/50" />

                {/* Contact Person */}
                <div className="flex flex-col gap-3 lg:w-56">
                    <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        {userType === "manager" ? "Tenant" : "Manager"}
                    </h3>

                    <div className="flex items-start gap-3">
                        <Avatar className="h-10 w-10 flex-shrink-0">
                            <AvatarFallback className="bg-primary-100 text-primary-700 text-sm font-semibold">
                                {contactPerson.name?.charAt(0)?.toUpperCase()}
                            </AvatarFallback>
                        </Avatar>

                        <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2">
                                <p className="font-semibold text-foreground text-sm">{contactPerson.name}</p>
                                {userType === "manager" && application.tenant?.rentScore != null && (
                                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                                        application.tenant.rentScore >= 85
                                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                                            : application.tenant.rentScore >= 70
                                            ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                                            : application.tenant.rentScore >= 50
                                            ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
                                            : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400"
                                    }`}>
                                        <Star className="w-2.5 h-2.5" />
                                        {application.tenant.rentScore}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                                <PhoneCall className="w-3.5 h-3.5 flex-shrink-0" />
                                <span className="truncate">{contactPerson.phoneNumber}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                                <Mail className="w-3.5 h-3.5 flex-shrink-0" />
                                <span className="truncate">{contactPerson.email}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Expandable Application Details */}
            {hasEnhancedDetails && userType === "manager" && (
                <>
                    <div className="border-t border-border/50">
                        <button
                            onClick={() => setShowDetails(!showDetails)}
                            className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-primary-600 dark:text-primary-400 hover:bg-muted/50 transition-colors"
                        >
                            {showDetails ? "Hide" : "View"} Application Details
                            {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                    </div>
                    {showDetails && (
                        <div className="border-t border-border/50 px-6 py-4 bg-muted/30">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                                <div className="flex items-start gap-2">
                                    <User className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                    <div>
                                        <p className="text-muted-foreground text-xs">Applicant Name</p>
                                        <p className="text-foreground font-medium">{application.name || application.tenant?.name || "—"}</p>
                                    </div>
                                </div>
                                {application.maritalStatus && (
                                    <div className="flex items-start gap-2">
                                        <Heart className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Marital Status</p>
                                            <p className="text-foreground font-medium">{application.maritalStatus}</p>
                                        </div>
                                    </div>
                                )}
                                {application.employmentStatus && (
                                    <div className="flex items-start gap-2">
                                        <Briefcase className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Employment</p>
                                            <p className="text-foreground font-medium">
                                                {application.employmentStatus.replace("SelfEmployed", "Self-Employed")}
                                            </p>
                                            {application.employerName && (
                                                <p className="text-muted-foreground text-xs">{application.employerName}</p>
                                            )}
                                        </div>
                                    </div>
                                )}
                                {application.monthlyIncome && (
                                    <div className="flex items-start gap-2">
                                        <span className="text-muted-foreground mt-0.5 text-xs font-bold">₦</span>
                                        <div>
                                            <p className="text-muted-foreground text-xs">Monthly Income</p>
                                            <p className="text-foreground font-medium">{application.monthlyIncome.replace("-", " - ₦").replace("below-", "Below ₦").replace("above-", "Above ₦")}</p>
                                        </div>
                                    </div>
                                )}
                                {application.moveInDate && (
                                    <div className="flex items-start gap-2">
                                        <Calendar className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Move-in Date</p>
                                            <p className="text-foreground font-medium">{new Date(application.moveInDate).toLocaleDateString()}</p>
                                        </div>
                                    </div>
                                )}
                                {application.numberOfOccupants && (
                                    <div className="flex items-start gap-2">
                                        <Users className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Occupants</p>
                                            <p className="text-foreground font-medium">{application.numberOfOccupants}</p>
                                        </div>
                                    </div>
                                )}
                                {application.currentAddress && (
                                    <div className="flex items-start gap-2">
                                        <Home className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Current Address</p>
                                            <p className="text-foreground font-medium">{application.currentAddress}</p>
                                        </div>
                                    </div>
                                )}
                                {application.preferredLeaseTerm && (
                                    <div className="flex items-start gap-2">
                                        <Calendar className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Preferred Term</p>
                                            <p className="text-foreground font-medium">
                                                {application.preferredLeaseTerm.replace("SixMonths", "6 Months").replace("OneYear", "1 Year").replace("TwoYears", "2 Years")}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                {application.hasPets && (
                                    <div className="flex items-start gap-2">
                                        <PawPrint className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Pets</p>
                                            <p className="text-foreground font-medium">{application.petDetails || "Yes"}</p>
                                        </div>
                                    </div>
                                )}
                                {application.message && (
                                    <div className="flex items-start gap-2 sm:col-span-2">
                                        <Mail className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div>
                                            <p className="text-muted-foreground text-xs">Message</p>
                                            <p className="text-foreground">{application.message}</p>
                                        </div>
                                    </div>
                                )}
                                {userType === "manager" && application.tenantConcurrency && (
                                    <div className="sm:col-span-2 rounded-xl border border-border/60 bg-muted/30 p-3">
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                                            <span className="font-semibold text-foreground">Tenant commitments</span>
                                            <span className="text-muted-foreground">
                                                {application.tenantConcurrency.activeLeaseCount} active lease{application.tenantConcurrency.activeLeaseCount === 1 ? "" : "s"}
                                            </span>
                                            <span className="text-muted-foreground">
                                                Existing rent: ₦{application.tenantConcurrency.existingMonthlyCommitment.toLocaleString()}/mo
                                            </span>
                                            {application.tenantConcurrency.rentBurdenPct != null && (
                                                <span className="text-muted-foreground">
                                                    Est. rent burden: {application.tenantConcurrency.rentBurdenPct}% of income
                                                </span>
                                            )}
                                        </div>
                                        {(application.tenantConcurrency.affordabilityFlag || application.tenantConcurrency.concurrencyFlag) && (
                                            <div className="flex flex-wrap gap-2 mt-2">
                                                {application.tenantConcurrency.concurrencyFlag && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                                                        High concurrency — review
                                                    </span>
                                                )}
                                                {application.tenantConcurrency.affordabilityFlag && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                                                        Rent burden high — verify affordability
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}

            {children && (
                <>
                    <div className="border-t border-border/50" />
                    {children}
                </>
            )}
        </div>
    );
}

export default memo(ApplicationCard);
