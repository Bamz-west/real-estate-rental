"use client";

import ApplicationCard from '@/components/ApplicationCard';
import Header from '@/components/Header';
import Loading from '@/components/Loading';
import { useGetApplicationsQuery, useGetAuthUserQuery, useUpdateApplicationStatusMutation } from '@/state/api';
import { CircleCheckBig, Download, FileText, Building, CreditCard, Clock } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { downloadWithAuth } from '@/lib/utils';

const Applications = () => {
    const { data: authUser } = useGetAuthUserQuery();
    const [activeTab, setActiveTab] = useState("all");
    const [denyingId, setDenyingId] = useState<number | null>(null);
    const [rejectionReason, setRejectionReason] = useState("");

    const {
        data: applications,
        isLoading,
        isError
    } = useGetApplicationsQuery({
        userId: authUser?.cognitoInfo.userId,
        userType: "manager"
    }, { skip: !authUser?.cognitoInfo.userId });

    const [updateApplicationStatus] = useUpdateApplicationStatusMutation();

    const handleStatusChange = async (id: number, status: string, reason?: string) => {
        try {
            await updateApplicationStatus({ id, status, rejectionReason: reason }).unwrap();
            setDenyingId(null);
            setRejectionReason("");
        } catch (error) {
            console.error("Failed to update application status:", error);
        }
    };

    if (isLoading) return <Loading />;

    if (isError || !applications) return <div>Error loading applications</div>;

    const tabs = [
        { key: "all", label: "All" },
        { key: "pending", label: "Pending" },
        { key: "approved", label: "Approved" },
        { key: "awaiting-lease", label: "Awaiting Lease" },
        { key: "denied", label: "Denied" },
    ];

    const filteredApplications = applications?.filter((application) => {
        if (activeTab === "all") return true;
        if (activeTab === "awaiting-lease") {
            return application.status === "Approved" && application.applicationFeePaid && !application.leaseId;
        }
        return application.status.toLowerCase() === activeTab;
    });

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
            <Header
                title="Manage Applications"
                subTitle="View and manage all applications submitted by users"
            />

            {/* Filter Tabs */}
            <div className="flex gap-2 overflow-x-auto pb-1">
                {tabs.map((tab) => (
                    <button
                        key={tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                            activeTab === tab.key
                                ? "bg-primary-700 text-white shadow-sm"
                                : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Applications List */}
            <div className="space-y-4">
                {filteredApplications.map((application) => (
                    <ApplicationCard
                        key={application.id}
                        application={application}
                        userType={"manager"}
                    >
                        <div className="flex flex-col sm:flex-row justify-between gap-3 p-4">
                            <div
                                className={`rounded-xl p-4 grow flex items-center text-sm ${
                                    application.status === "Approved"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : application.status === "Denied"
                                    ? "bg-rose-50 text-rose-700"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                            >
                                <FileText className="w-4 h-4 mr-2 flex-shrink-0" />
                                <span className="mr-2">
                                    Applied {new Date(application.applicationDate).toLocaleDateString()}
                                </span>
                                <span className="font-medium">
                                    {application.status === "Approved" && application.leaseId && "— Lease active"}
                                    {application.status === "Approved" && application.applicationFeePaid && !application.leaseId && "— Awaiting move-in payment"}
                                    {application.status === "Approved" && !application.applicationFeePaid && "— Awaiting application fee"}
                                    {application.status === "Denied" && "— Denied"}
                                    {application.status === "Pending" && "— Pending review"}
                                </span>
                            </div>

                            <div className="flex flex-wrap gap-2 flex-shrink-0">
                                <Link href={`/managers/properties/${application.property.id}`}>
                                    <Button variant="outline" size="sm" className="rounded-xl text-sm">
                                        <Building className="w-4 h-4 mr-1.5" />
                                        Property
                                    </Button>
                                </Link>

                                {application.status === "Approved" && application.leaseId && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="rounded-xl text-sm"
                                        onClick={() => downloadWithAuth(`${process.env.NEXT_PUBLIC_API_BASE_URL}/leases/${application.leaseId}/pdf`, `lease-agreement-${application.leaseId}.pdf`)}
                                    >
                                        <Download className="w-4 h-4 mr-1.5" />
                                        Agreement
                                    </Button>
                                )}

                                {application.status === "Pending" && denyingId !== application.id && (
                                    <>
                                        <Button
                                            size="sm"
                                            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm"
                                            onClick={() => handleStatusChange(application.id, "Approved")}
                                        >
                                            Approve
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 text-sm"
                                            onClick={() => setDenyingId(application.id)}
                                        >
                                            Deny
                                        </Button>
                                    </>
                                )}

                                {application.status === "Denied" && application.rejectionReason && (
                                    <div className="text-xs text-rose-600 dark:text-rose-400 italic">
                                        Reason: {application.rejectionReason}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Rejection reason form */}
                        {denyingId === application.id && (
                            <div className="px-4 pb-4 space-y-2">
                                <textarea
                                    value={rejectionReason}
                                    onChange={(e) => setRejectionReason(e.target.value)}
                                    placeholder="Provide a reason for denying this application (required)..."
                                    className="w-full p-3 rounded-xl border border-border bg-muted text-sm text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
                                    rows={3}
                                />
                                <div className="flex gap-2 justify-end">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="rounded-xl text-sm"
                                        onClick={() => { setDenyingId(null); setRejectionReason(""); }}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        size="sm"
                                        className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm"
                                        disabled={!rejectionReason.trim()}
                                        onClick={() => handleStatusChange(application.id, "Denied", rejectionReason)}
                                    >
                                        Confirm Deny
                                    </Button>
                                </div>
                            </div>
                        )}
                    </ApplicationCard>
                ))}

                {filteredApplications.length === 0 && (
                    <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
                        <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                        <p className="text-muted-foreground text-sm">No applications found</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Applications;
