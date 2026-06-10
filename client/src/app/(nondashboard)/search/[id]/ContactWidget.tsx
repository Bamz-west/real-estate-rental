import { Button } from '@/components/ui/button';
import { useGetAuthUserQuery, useGetPropertyQuery, useStartPropertyConversationMutation, useGetApplicationsQuery } from '@/state/api';
import { Building2, MessageCircle, Clock, CheckCircle, FileCheck2, Home } from 'lucide-react';
import { useRouter, useParams } from 'next/navigation';
import Image from 'next/image';
import { toast } from 'sonner';

const ContactWidget = ({ onOpenModal}: ContactWidgetProps) => {
    const { data: authUser } = useGetAuthUserQuery();
    const { id } = useParams();
    const { data: property } = useGetPropertyQuery(Number(id));
    const [startConversation, { isLoading: isStarting }] = useStartPropertyConversationMutation();
    const router = useRouter();

    const isTenant = authUser?.userRole === "tenant";

    // Existing application/lease state for THIS property, so we don't show
    // "Submit Application" once the tenant has already applied / been approved
    // / is leasing — the server rejects those, but the UI should reflect it too.
    const { data: applications = [] } = useGetApplicationsQuery(
        { userId: authUser?.cognitoInfo?.userId, userType: "tenant" },
        { skip: !authUser || !isTenant }
    );
    const myApp = [...applications]
        .filter((a: any) => a.propertyId === Number(id))
        .sort((a: any, b: any) =>
            new Date(b.applicationDate).getTime() - new Date(a.applicationDate).getTime()
        )[0] as any;
    const hasLease = !!myApp?.leaseId;
    const appState: "none" | "pending" | "approved" | "leased" | "maxed" = hasLease
        ? "leased"
        : myApp?.status === "Pending"
        ? "pending"
        : myApp?.status === "Approved"
        ? "approved"
        : myApp?.status === "Denied" && (myApp?.resubmissionCount ?? 0) >= 3
        ? "maxed"
        : "none";

    const handleApplyClick = () => {
        if (!authUser) {
            router.push("/signin");
            return;
        }
        if (isTenant) {
            onOpenModal();
        }
    };

    const handleMessageClick = async () => {
        if (!authUser) {
            router.push("/signin");
            return;
        }
        try {
            const result = await startConversation({ propertyId: Number(id) }).unwrap();
            router.push(`/messages?conversation=${result.conversationId}`);
        } catch (err: any) {
            toast.error(err?.data?.message || "Could not start conversation");
        }
    };

    const agencyName = property?.manager?.agencyName;
    const managerName = property?.manager?.name;
    const managerImage = property?.manager?.profileImageUrl;
    // Verified badge is subscription-gated server-side (Havyn agent always qualifies).
    const isVerified = property?.manager?.hasVerifiedBadge ?? property?.manager?.isVerified;
    // Agency branding (Agency+ tier) — server only sends this when the agent qualifies.
    const branding = (property?.manager as any)?.agencyBranding as
        | { name: string; logoUrl: string | null; brandColor: string | null }
        | null
        | undefined;

    return (
        <div className="bg-card border border-border/50 rounded-2xl p-7 h-fit min-w-[280px]">
            {/* Agency branding banner */}
            {branding?.name && (
                <div className="-mx-7 -mt-7 mb-5 rounded-t-2xl overflow-hidden">
                    <div className="h-1.5" style={{ background: branding.brandColor || "var(--primary)" }} />
                    <div className="flex items-center gap-2.5 px-7 py-3 bg-muted/30">
                        <div className="relative w-8 h-8 rounded-lg bg-card border border-border overflow-hidden flex items-center justify-center shrink-0">
                            {branding.logoUrl ? (
                                <Image src={branding.logoUrl} alt={branding.name} fill className="object-contain p-1" sizes="32px" />
                            ) : (
                                <Building2 className="w-4 h-4 text-muted-foreground" />
                            )}
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Brought to you by</p>
                            <p className="text-sm font-semibold text-foreground truncate">{branding.name}</p>
                        </div>
                    </div>
                </div>
            )}
            {/* Agent Profile */}
            <div className="flex items-center gap-3 mb-5 pb-5 border-b border-border/50">
                <div className="relative w-12 h-12 rounded-full overflow-hidden bg-primary-100 dark:bg-primary-900/50 flex-shrink-0">
                    {managerImage ? (
                        <Image
                            src={managerImage}
                            alt={managerName || "Agent"}
                            fill
                            className="object-cover"
                        />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center text-primary-700 dark:text-primary-300 font-semibold text-lg">
                            {managerName?.charAt(0) || "A"}
                        </div>
                    )}
                    {isVerified && (
                        <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-emerald-500 rounded-full flex items-center justify-center border-2 border-card">
                            <CheckCircle className="w-2.5 h-2.5 text-white" />
                        </div>
                    )}
                </div>
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{managerName || "Agent"}</p>
                    {agencyName && (
                        <div className="flex items-center gap-1 mt-0.5">
                            <Building2 className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                            <p className="text-xs text-muted-foreground truncate">{agencyName}</p>
                        </div>
                    )}
                    <div className="flex items-center gap-1 mt-1">
                        <Clock className="w-3 h-3 text-muted-foreground" />
                        <p className="text-xs text-muted-foreground">Usually responds within 2 hours</p>
                    </div>
                </div>
            </div>

            {/* Actions */}
            <div className="space-y-3">
                {!authUser && (
                    <Button
                        className="w-full bg-primary-700 text-white hover:bg-primary-600 rounded-xl h-11"
                        onClick={handleApplyClick}
                    >
                        Sign In to Apply
                    </Button>
                )}

                {authUser && isTenant && appState === "none" && (
                    <Button
                        className="w-full bg-primary-700 text-white hover:bg-primary-600 rounded-xl h-11"
                        onClick={handleApplyClick}
                    >
                        Submit Application
                    </Button>
                )}

                {authUser && isTenant && appState === "pending" && (
                    <div className="w-full">
                        <div className="flex items-center justify-center gap-2 rounded-xl h-11 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-sm font-medium">
                            <Clock className="w-4 h-4" /> Application Submitted
                        </div>
                        <button onClick={() => router.push("/tenants/applications")} className="w-full mt-2 text-xs text-primary-700 hover:underline">
                            View application status
                        </button>
                    </div>
                )}

                {authUser && isTenant && appState === "approved" && (
                    <Button
                        className="w-full bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl h-11"
                        onClick={() => router.push("/tenants/applications")}
                    >
                        <FileCheck2 className="w-4 h-4 mr-2" /> Approved — Continue to Payment
                    </Button>
                )}

                {authUser && isTenant && appState === "leased" && (
                    <div className="flex items-center justify-center gap-2 rounded-xl h-11 bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 text-sm font-medium">
                        <Home className="w-4 h-4" /> You are leasing this property
                    </div>
                )}

                {authUser && isTenant && appState === "maxed" && (
                    <div className="flex items-center justify-center gap-2 rounded-xl h-11 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-sm font-medium text-center px-3">
                        Maximum applications reached for this property
                    </div>
                )}

                {authUser && !isTenant && (
                    <p className="text-xs text-muted-foreground text-center py-2">
                        Only tenants can apply for properties
                    </p>
                )}

                <Button
                    variant="outline"
                    className="w-full rounded-xl h-11 border-border"
                    onClick={handleMessageClick}
                    disabled={isStarting}
                >
                    <MessageCircle className="w-4 h-4 mr-2" />
                    {authUser ? (isStarting ? "Opening…" : "Message Agent") : "Sign In to Message"}
                </Button>
            </div>

            <hr className="my-4 border-border/50" />

            <div className="text-sm">
                <div className="text-primary-600 dark:text-primary-400">
                    Open by appointment — Monday to Sunday
                </div>
            </div>
        </div>
    );
}

export default ContactWidget;
