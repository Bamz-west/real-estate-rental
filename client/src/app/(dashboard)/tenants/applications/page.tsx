"use client";

import ApplicationCard from '@/components/ApplicationCard';
import Header from '@/components/Header';
import Loading from '@/components/Loading';
import { useGetApplicationsQuery, useGetAuthUserQuery, usePayApplicationFeeMutation, useVerifyApplicationFeeQuery } from '@/state/api';
import { CircleCheckBig, Clock, CreditCard, Download, ExternalLink, FileText, Loader2, Pencil, Receipt, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadWithAuth, formatDateSafe, formatNaira } from '@/lib/utils';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import ApplicationModal from '@/app/(nondashboard)/search/[id]/ApplicationModal';

const ApplicationsContent = () => {
    const { data: authUser } = useGetAuthUserQuery();
    const searchParams = useSearchParams();
    const verifyFeeRef = searchParams.get("verify_fee");
    const [payingFeeId, setPayingFeeId] = useState<number | null>(null);

    const {
        data: applications,
        isLoading,
        isError,
        refetch
    } = useGetApplicationsQuery({
        userId: authUser?.cognitoInfo.userId,
        userType: "tenant"
    });

    const [payApplicationFee] = usePayApplicationFeeMutation();
    const [editingApplication, setEditingApplication] = useState<any | null>(null);

    // Handle Paystack callback — verify fee payment
    const { data: verifyResult, isSuccess: verifySuccess, isError: verifyError } = useVerifyApplicationFeeQuery(
        verifyFeeRef!,
        { skip: !verifyFeeRef }
    );

    useEffect(() => {
        if (verifySuccess && verifyResult) {
            toast.success("Application fee paid! Your lease has been created.");
            refetch();
            // Clean up URL params
            window.history.replaceState({}, "", window.location.pathname);
        }
        if (verifyError) {
            toast.error("Failed to verify fee payment. Please contact support.");
        }
    }, [verifySuccess, verifyError]); // eslint-disable-line react-hooks/exhaustive-deps

    const handlePayFee = async (applicationId: number) => {
        setPayingFeeId(applicationId);
        try {
            const result = await payApplicationFee(applicationId).unwrap();
            // Redirect to Paystack checkout
            window.location.href = result.authorization_url;
        } catch {
            setPayingFeeId(null);
        }
    };

    if (isLoading) return <Loading />;

    if (isError || !applications) return <div>Error loading applications</div>;

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
            <Header
                title="My Applications"
                subTitle="Track the status of your submitted applications"
            />

            <div className='space-y-4'>
                {applications?.map((application) => (
                    <ApplicationCard
                        key={application.id}
                        application={application}
                        userType={"renter"}
                    >
                        {application.status === "Approved" && application.property && (
                            <div className="px-4 pt-3 border-t border-border/50">
                                <div className="bg-muted/40 rounded-xl p-3">
                                    <div className="flex items-center gap-2 mb-2">
                                        <Receipt className="w-3.5 h-3.5 text-muted-foreground" />
                                        <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Move-in Cost Breakdown</p>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs">
                                        <span className="text-muted-foreground">Application Fee</span>
                                        <span className="text-foreground font-medium sm:col-span-2 sm:text-right">{formatNaira(application.property.applicationFee || 0)}</span>
                                        <span className="text-muted-foreground">Monthly Rent</span>
                                        <span className="text-foreground font-medium sm:col-span-2 sm:text-right">{formatNaira(application.property.pricePerMonth || 0)}</span>
                                        <span className="text-muted-foreground">Security Deposit</span>
                                        <span className="text-foreground font-medium sm:col-span-2 sm:text-right">{formatNaira(application.property.securityDeposit || 0)}</span>
                                        {(() => {
                                            // Landlord listings store no naira agency fee — derive it
                                            // from the percentage of annual rent for the breakdown.
                                            const p = application.property;
                                            const annualRent = p.pricePerAnnum ?? p.pricePerMonth * 12;
                                            const pct = (p as any).agencyFeePct as number | null | undefined;
                                            const agencyNaira = p.agencyFee ?? (pct ? Math.round(annualRent * (pct / 100)) : 0);
                                            return agencyNaira ? (
                                                <>
                                                    <span className="text-muted-foreground">Agency Fee{pct ? ` (${pct}%)` : ""}</span>
                                                    <span className="text-foreground font-medium sm:col-span-2 sm:text-right">{formatNaira(agencyNaira)}</span>
                                                </>
                                            ) : null;
                                        })()}
                                        {application.property.legalFee ? (
                                            <>
                                                <span className="text-muted-foreground">Legal Fee</span>
                                                <span className="text-foreground font-medium sm:col-span-2 sm:text-right">{formatNaira(application.property.legalFee)}</span>
                                            </>
                                        ) : null}
                                        {application.property.serviceFee ? (
                                            <>
                                                <span className="text-muted-foreground">Service Fee</span>
                                                <span className="text-foreground font-medium sm:col-span-2 sm:text-right">{formatNaira(application.property.serviceFee)}</span>
                                            </>
                                        ) : null}
                                    </div>
                                </div>
                            </div>
                        )}
                        <div className="flex flex-col sm:flex-row justify-between gap-3 p-4">
                            {application.status === "Approved" && application.applicationFeePaid ? (
                                <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-xl p-4 text-emerald-700 dark:text-emerald-400 grow text-sm">
                                    <div className="flex items-center">
                                        <CircleCheckBig className="w-4 h-4 mr-2 flex-shrink-0" />
                                        {application.lease?.endDate
                                            ? `Rented until ${formatDateSafe(application.lease.endDate)}`
                                            : "Application fee paid — pay the move-in invoice to finalize your lease"}
                                    </div>
                                    {application.applicationFeePaid && !application.leaseId && (
                                        <Link href="/tenants/invoices" className="mt-2 ml-6 inline-flex items-center text-xs font-medium text-primary-700 dark:text-primary-400 hover:underline">
                                            <CreditCard className="w-3 h-3 mr-1" />
                                            View & Pay Move-In Invoice
                                        </Link>
                                    )}
                                </div>
                            ) : application.status === "Approved" && !application.applicationFeePaid ? (
                                <div className="bg-blue-50 dark:bg-blue-950/30 rounded-xl p-4 text-blue-700 dark:text-blue-400 grow flex items-center text-sm">
                                    <CreditCard className="w-4 h-4 mr-2 flex-shrink-0" />
                                    Approved! Pay the application fee to finalize your lease.
                                </div>
                            ) : application.status === "Pending" ? (
                                <div className="bg-amber-50 dark:bg-amber-950/30 rounded-xl p-4 text-amber-700 dark:text-amber-400 grow flex items-center text-sm">
                                    <Clock className="w-4 h-4 mr-2 flex-shrink-0" />
                                    Your application is pending approval
                                </div>
                            ) : (
                                <div className="bg-rose-50 dark:bg-rose-950/30 rounded-xl p-4 text-rose-700 dark:text-rose-400 grow text-sm">
                                    <div className="flex items-center">
                                        <XCircle className="w-4 h-4 mr-2 flex-shrink-0" />
                                        Your application has been denied
                                    </div>
                                    {application.rejectionReason && (
                                        <p className="mt-2 text-xs italic pl-6">
                                            Reason: {application.rejectionReason}
                                        </p>
                                    )}
                                    {(application.resubmissionCount ?? 0) < 3 && (
                                        <p className="mt-1 text-xs pl-6 text-muted-foreground">
                                            {3 - (application.resubmissionCount ?? 0)} resubmission(s) remaining
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="flex gap-2 flex-shrink-0">
                                {application.status === "Denied" && (application.resubmissionCount ?? 0) < 3 && (
                                    <Button
                                        size="sm"
                                        className="rounded-xl bg-primary-700 hover:bg-primary-800 text-white text-sm"
                                        onClick={() => setEditingApplication(application)}
                                    >
                                        <Pencil className="w-4 h-4 mr-1.5" />
                                        Edit & Resubmit
                                    </Button>
                                )}

                                {application.status === "Approved" && !application.applicationFeePaid && (
                                    <Button
                                        className="rounded-xl text-sm bg-primary-700 hover:bg-primary-800 text-white"
                                        onClick={() => handlePayFee(application.id)}
                                        disabled={payingFeeId === application.id}
                                    >
                                        {payingFeeId === application.id ? (
                                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                        ) : (
                                            <CreditCard className="w-4 h-4 mr-1.5" />
                                        )}
                                        Pay Application Fee
                                    </Button>
                                )}

                                {application.status === "Approved" && application.property?.id && (
                                    <Link href={`/search/${application.property.id}`}>
                                        <Button
                                            variant="outline"
                                            className="rounded-xl text-sm"
                                        >
                                            <ExternalLink className="w-4 h-4 mr-1.5" />
                                            View Property
                                        </Button>
                                    </Link>
                                )}

                                {application.status === "Approved" && application.leaseId && (
                                    <Button
                                        variant="outline"
                                        className="rounded-xl text-sm"
                                        onClick={() => downloadWithAuth(`${process.env.NEXT_PUBLIC_API_BASE_URL}/leases/${application.leaseId}/pdf`, `lease-agreement-${application.leaseId}.pdf`)}
                                    >
                                        <Download className="w-4 h-4 mr-1.5" />
                                        Download Agreement
                                    </Button>
                                )}
                            </div>
                        </div>
                    </ApplicationCard>
                ))}

                {applications.length === 0 && (
                    <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
                        <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                        <p className="text-muted-foreground text-sm">No applications yet</p>
                    </div>
                )}
            </div>

            {editingApplication && (
                <ApplicationModal
                    isOpen={!!editingApplication}
                    onClose={() => {
                        setEditingApplication(null);
                        refetch();
                    }}
                    propertyId={editingApplication.propertyId}
                    existingApplication={editingApplication}
                    mode="resubmit"
                />
            )}
        </div>
    );
};

const Applications = () => (
    <Suspense fallback={<Loading />}>
        <ApplicationsContent />
    </Suspense>
);

export default Applications;
