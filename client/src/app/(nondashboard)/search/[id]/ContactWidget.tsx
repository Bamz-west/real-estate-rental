import { Button } from '@/components/ui/button';
import { useGetAuthUserQuery, useGetPropertyQuery, useStartPropertyConversationMutation } from '@/state/api';
import { Building2, MessageCircle, Clock, CheckCircle } from 'lucide-react';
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
    const isVerified = property?.manager?.isVerified;

    return (
        <div className="bg-card border border-border/50 rounded-2xl p-7 h-fit min-w-[280px]">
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
                {(!authUser || isTenant) && (
                    <Button
                        className="w-full bg-primary-700 text-white hover:bg-primary-600 rounded-xl h-11"
                        onClick={handleApplyClick}
                    >
                        {authUser ? "Submit Application" : "Sign In to Apply"}
                    </Button>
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
