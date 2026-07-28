import { useCallback, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { SettingsFormData, settingsSchema } from "@/lib/schemas";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form } from "./ui/form";
import { CustomFormField } from "./FormField";
import { Button } from "./ui/button";
import { Camera, ShieldCheck, ShieldAlert, User, Upload, Clock, FileCheck, Loader2, XCircle, Fingerprint, ScanFace, AlertTriangle, Scale, PenLine } from "lucide-react";
import Image from "next/image";
import {
    useUploadProfileImageMutation,
    useSubmitVerificationDocMutation,
    useGetSmileVerificationTokenMutation,
    useSubmitAppealMutation,
    useGetMyAppealQuery,
    useUploadSignatureMutation,
    useGetSignatureQuery,
} from "@/state/api";
import dynamic from "next/dynamic";

const SignaturePad = dynamic(() => import("./SignaturePad"), { ssr: false });

const verificationTierConfig = {
    unverified: {
        label: "Unverified",
        description: "Complete your profile, then verify your identity to unlock all features.",
        icon: ShieldAlert,
        color: "text-red-500 dark:text-red-400",
        bg: "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800",
    },
    profile_complete: {
        label: "Profile Complete",
        description: "Your profile is complete. Verify your identity to get full access.",
        icon: User,
        color: "text-yellow-600 dark:text-yellow-400",
        bg: "bg-yellow-50 dark:bg-yellow-950/30 border-yellow-200 dark:border-yellow-800",
    },
    id_verified: {
        label: "ID Verified",
        description: "Your identity has been verified. You have full platform access.",
        icon: ShieldCheck,
        color: "text-green-600 dark:text-green-400",
        bg: "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800",
    },
    verified_agent: {
        label: "Verified Agent",
        description: "Your agency is verified. Your listings are auto-approved.",
        icon: ShieldCheck,
        color: "text-green-600 dark:text-green-400",
        bg: "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800",
    },
    expired: {
        label: "Verification Expired",
        description: "Your verification has expired. Please re-verify your identity to maintain full access.",
        icon: AlertTriangle,
        color: "text-orange-600 dark:text-orange-400",
        bg: "bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800",
    },
};

declare global {
    interface Window {
        SmileIdentity: (config: any) => void;
    }
}

const SettingsForm = ({ initialData, onSubmit, userType, cognitoId, profileImageUrl, verificationTier }: SettingsFormProps) => {
    const [editMode, setEditMode] = useState(false);
    const [uploadProfileImage] = useUploadProfileImageMutation();
    const [submitVerificationDoc, { isLoading: submittingDoc }] = useSubmitVerificationDocMutation();
    const [getSmileToken, { isLoading: loadingSmile }] = useGetSmileVerificationTokenMutation();
    const [uploadSignature] = useUploadSignatureMutation();
    const { data: signatureData } = useGetSignatureQuery(
        { cognitoId: cognitoId!, userType },
        { skip: !cognitoId }
    );
    const [submitAppeal, { isLoading: submittingAppeal }] = useSubmitAppealMutation();
    const { data: myAppeal } = useGetMyAppealQuery(undefined, {
        skip: !["rejected", "appeal_pending"].includes((initialData as any)?.verificationStatus || ""),
    });
    const [showManualUpload, setShowManualUpload] = useState(false);
    const [showAppealForm, setShowAppealForm] = useState(false);
    const [appealReason, setAppealReason] = useState("");
    const fileInputRef = useRef<HTMLInputElement>(null);
    const verificationInputRef = useRef<HTMLInputElement>(null);
    const formRef = useRef<HTMLFormElement>(null);
    const form = useForm<SettingsFormData>({
        resolver: zodResolver(settingsSchema),
        defaultValues: initialData
    });

    const verificationStatus = (initialData as any)?.verificationStatus;

    /** Mirrors the server's profile-completeness check (see
     * server/src/lib/profileCompleteness.ts) so we can tell the user exactly
     * what is blocking identity verification instead of just flagging it. */
    const missingProfileFields = (
        [
            ["name", "Full name"],
            ["email", "Email address"],
            ["phoneNumber", "Phone number"],
        ] as const
    )
        .filter(([key]) => !((initialData as any)?.[key] || "").toString().trim())
        .map(([, label]) => label);

    const startEditingProfile = () => {
        setEditMode(true);
        // Give the fields a frame to enable before scrolling them into view.
        requestAnimationFrame(() => {
            formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
    };

    const toggleEditMode = () => {
        setEditMode((prev) => !prev);
        if (editMode) {
            form.reset(initialData);
        }
    };

    const handleSubmit = async (data: SettingsFormData) => {
        await onSubmit(data);
        setEditMode(false);
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !cognitoId) return;

        const formData = new FormData();
        formData.append("profileImage", file);

        await uploadProfileImage({
            cognitoId,
            userType,
            file: formData,
        });
    };

    const handleVerificationUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !cognitoId) return;

        const formData = new FormData();
        formData.append("verificationDoc", file);

        await submitVerificationDoc({
            cognitoId,
            userType,
            file: formData,
        });
    };

    /**
     * Launch Smile Identity hosted widget for biometric KYC
     */
    const handleSmileVerification = useCallback(async () => {
        try {
            const result = await getSmileToken({ userType }).unwrap();

            // Load Smile Identity script if not already loaded
            if (!window.SmileIdentity) {
                await new Promise<void>((resolve, reject) => {
                    const script = document.createElement("script");
                    script.src = "https://cdn.smileidentity.com/inline/v1/js/v1.0.0/smile-identity-verify.js";
                    script.onload = () => resolve();
                    script.onerror = () => reject(new Error("Failed to load Smile Identity"));
                    document.head.appendChild(script);
                });
            }

            window.SmileIdentity({
                token: result.token,
                product: "biometric_kyc",
                callback_url: `${process.env.NEXT_PUBLIC_API_BASE_URL}/verification/callback`,
                environment: result.environment === "production" ? undefined : "sandbox",
                partner_details: {
                    partner_id: result.partnerId,
                    name: "Havyn",
                    logo_url: `${window.location.origin}/logo.png`,
                    policy_url: `${window.location.origin}/privacy`,
                    theme_color: "#0F766E",
                },
                id_selection: {
                    NG: ["NIN_V2", "V_NIN", "BVN"],
                },
                consent_required: {
                    NG: ["NIN_V2", "BVN"],
                },
                document_capture_modes: ["camera", "upload"],
                onSuccess: () => {
                    // Widget completed — result comes via webhook
                    window.location.reload();
                },
                onClose: () => {
                    // User closed without completing
                },
                onError: (error: any) => {
                    console.error("[SMILE] Widget error:", error);
                },
            });
        } catch {
            // Error toast already handled by RTK Query
        }
    }, [getSmileToken, userType]);

    const handleSignatureSave = async (blob: Blob) => {
        if (!cognitoId) return;
        const formData = new FormData();
        formData.append("signature", blob, "signature.png");
        await uploadSignature({
            cognitoId,
            userType,
            file: formData,
        });
    };

    // Unverified users used to see a warning with no way to act on it. They now
    // get the same section, with the profile step surfaced as the blocker.
    const showVerificationSection =
        (verificationTier === "unverified" ||
            verificationTier === "profile_complete" ||
            verificationTier === "expired") &&
        verificationStatus !== "pending" &&
        verificationStatus !== "appeal_pending";

    const profileBlocksVerification =
        verificationTier === "unverified" || missingProfileFields.length > 0;

    const showPendingStatus = verificationStatus === "pending";
    const showRejectionNotice = verificationStatus === "rejected";
    const showAppealPending = verificationStatus === "appeal_pending";
    const showExpiredNotice = verificationStatus === "expired";

    const handleSubmitAppeal = async () => {
        if (!appealReason.trim() || appealReason.trim().length < 10) return;
        try {
            await submitAppeal({ reason: appealReason.trim() }).unwrap();
            setShowAppealForm(false);
            setAppealReason("");
        } catch {
            // Error toast handled by RTK Query
        }
    };

    return (
        <div className="pt-8 pb-5 px-8">
            <div className="mb-5">
                <h1 className="text-xl font-semibold">
                    {`${userType.charAt(0).toUpperCase() + userType.slice(1)} Settings`}
                </h1>
                <p className="text-sm text-muted-foreground mt-1">
                    Manage your account preferences and personal information
                </p>
            </div>

            <div className="bg-card rounded-xl p-6 border border-border/50">
                {/* Profile Image */}
                <div className="flex items-center gap-5 mb-8 pb-6 border-b border-border/50">
                    <div className="relative group">
                        <div className="w-20 h-20 rounded-full overflow-hidden bg-primary-100 dark:bg-primary-900/50 flex items-center justify-center">
                            {profileImageUrl ? (
                                <Image
                                    src={profileImageUrl}
                                    alt="Profile"
                                    width={80}
                                    height={80}
                                    className="object-cover w-full h-full"
                                />
                            ) : (
                                <span className="text-2xl font-semibold text-primary-700 dark:text-primary-300">
                                    {initialData.name?.charAt(0)?.toUpperCase() || "?"}
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
                        >
                            <Camera className="w-5 h-5 text-white" />
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleImageUpload}
                        />
                    </div>
                    <div>
                        <p className="font-semibold text-foreground">{initialData.name}</p>
                        <p className="text-sm text-muted-foreground">{initialData.email}</p>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="text-xs text-primary-600 dark:text-primary-400 hover:underline mt-1"
                        >
                            Change photo
                        </button>
                    </div>
                </div>

                {/* Verification Tier Banner */}
                {verificationTier && (() => {
                    const config = verificationTierConfig[verificationTier];
                    if (!config) return null;
                    const Icon = config.icon;
                    return (
                        <div className={`flex items-center gap-3 p-4 rounded-lg border mb-6 ${config.bg}`}>
                            <Icon className={`w-5 h-5 flex-shrink-0 ${config.color}`} />
                            <div>
                                <p className={`font-medium text-sm ${config.color}`}>{config.label}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{config.description}</p>
                            </div>
                        </div>
                    );
                })()}

                {/* Pending Verification Status */}
                {showPendingStatus && (
                    <div className="flex items-center gap-3 p-4 rounded-lg border mb-6 bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
                        <Clock className="w-5 h-5 flex-shrink-0 text-blue-500 dark:text-blue-400" />
                        <div>
                            <p className="font-medium text-sm text-blue-600 dark:text-blue-400">Verification In Progress</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Your identity is being verified. This usually completes within a few minutes.
                            </p>
                        </div>
                    </div>
                )}

                {/* Expired Verification Notice */}
                {showExpiredNotice && (
                    <div className="flex items-start gap-3 p-4 rounded-lg border mb-6 bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800">
                        <AlertTriangle className="w-5 h-5 flex-shrink-0 text-orange-500 dark:text-orange-400 mt-0.5" />
                        <div>
                            <p className="font-medium text-sm text-orange-600 dark:text-orange-400">Verification Expired</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Your verification has expired. Please re-verify your identity below to maintain full access.
                            </p>
                        </div>
                    </div>
                )}

                {/* Rejection Notice */}
                {showRejectionNotice && (
                    <div className="flex items-start gap-3 p-4 rounded-lg border mb-6 bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800">
                        <XCircle className="w-5 h-5 flex-shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
                        <div>
                            <p className="font-medium text-sm text-red-600 dark:text-red-400">Verification Failed</p>
                            {(initialData as any)?.verificationNote && (
                                <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-1">
                                    Reason: {(initialData as any).verificationNote}
                                </p>
                            )}
                            <p className="text-xs text-muted-foreground mt-1">
                                Please try again below, or submit an appeal if you believe this was an error.
                            </p>

                            {/* Appeal Button */}
                            {!showAppealForm && !myAppeal && (
                                <button
                                    type="button"
                                    onClick={() => setShowAppealForm(true)}
                                    className="mt-2 text-xs text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1"
                                >
                                    <Scale className="w-3 h-3" />
                                    Appeal this decision
                                </button>
                            )}

                            {/* Appeal Form */}
                            {showAppealForm && (
                                <div className="mt-3 p-3 bg-white dark:bg-gray-900 rounded-lg border border-border/50 space-y-2">
                                    <p className="text-xs font-medium text-foreground">Submit an Appeal</p>
                                    <textarea
                                        className="w-full border border-border/50 rounded-lg p-2.5 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-primary-300 bg-background"
                                        rows={3}
                                        placeholder="Explain why you believe the verification decision was incorrect..."
                                        value={appealReason}
                                        onChange={(e) => setAppealReason(e.target.value)}
                                    />
                                    <div className="flex gap-2">
                                        <Button
                                            type="button"
                                            onClick={handleSubmitAppeal}
                                            disabled={submittingAppeal || appealReason.trim().length < 10}
                                            className="text-xs h-7 px-3 bg-primary-700 text-white hover:bg-primary-800"
                                        >
                                            {submittingAppeal ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : null}
                                            Submit Appeal
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => { setShowAppealForm(false); setAppealReason(""); }}
                                            className="text-xs h-7 px-3"
                                        >
                                            Cancel
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Appeal Pending Status */}
                {showAppealPending && (
                    <div className="flex items-center gap-3 p-4 rounded-lg border mb-6 bg-purple-50 dark:bg-purple-950/30 border-purple-200 dark:border-purple-800">
                        <Scale className="w-5 h-5 flex-shrink-0 text-purple-500 dark:text-purple-400" />
                        <div>
                            <p className="font-medium text-sm text-purple-600 dark:text-purple-400">Appeal Under Review</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Your appeal has been submitted and is being reviewed by our team. We&apos;ll notify you once a decision is made.
                            </p>
                        </div>
                    </div>
                )}

                {/* Smile Identity Verification Section */}
                {showVerificationSection && (
                    <div className="p-5 rounded-lg border border-dashed border-primary-300 dark:border-primary-700 bg-primary-50/50 dark:bg-primary-950/20 mb-6">
                        <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/50 flex items-center justify-center flex-shrink-0">
                                <Fingerprint className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                            </div>
                            <div className="flex-1">
                                <h3 className="font-semibold text-foreground text-sm">Verify Your Identity</h3>
                                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                                    {userType === "tenant"
                                        ? "Verify with your NIN or BVN and a quick selfie. Verified tenants get priority access and trusted status."
                                        : userType === "landlord"
                                        ? "Verify with your NIN or BVN and a quick selfie. Verified landlords get auto-approved listings and a trusted badge."
                                        : "Verify with your NIN or BVN and a quick selfie. Verified agents get auto-approved listings and a trusted badge."
                                    }
                                </p>

                                {/* Step 1 (only when it's actually blocking): finish the profile */}
                                {profileBlocksVerification && (
                                    <div className="mt-3 p-3 rounded-lg bg-background/70 border border-border/60">
                                        <p className="text-xs font-medium text-foreground">
                                            First, finish your profile
                                        </p>
                                        <p className="text-[11px] text-muted-foreground mt-1">
                                            {missingProfileFields.length > 0
                                                ? `We still need your ${missingProfileFields
                                                      .join(", ")
                                                      .replace(/, ([^,]*)$/, " and $1")
                                                      .toLowerCase()} before you can verify.`
                                                : "Add the missing details below, then come back to verify."}
                                        </p>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={startEditingProfile}
                                            className="text-xs h-8 px-3 mt-2"
                                        >
                                            <User className="w-3 h-3 mr-1.5" />
                                            Complete profile
                                        </Button>
                                    </div>
                                )}

                                {/* Primary: Smile Identity biometric KYC */}
                                <div className="mt-3 space-y-2">
                                    <Button
                                        type="button"
                                        onClick={handleSmileVerification}
                                        disabled={loadingSmile || profileBlocksVerification}
                                        className="bg-primary-700 text-white hover:bg-primary-800 text-xs h-9 px-4 disabled:opacity-50"
                                    >
                                        {loadingSmile ? (
                                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                        ) : (
                                            <ScanFace className="w-3.5 h-3.5 mr-1.5" />
                                        )}
                                        {loadingSmile ? "Starting..." : "Verify with NIN / BVN"}
                                    </Button>

                                    <p className="text-[11px] text-muted-foreground">
                                        Powered by Smile Identity. You&apos;ll need your NIN or BVN and access to your camera for a selfie.
                                    </p>

                                    {/* Fallback: manual document upload */}
                                    <div className={`pt-2 border-t border-border/50 mt-3 ${profileBlocksVerification ? "hidden" : ""}`}>
                                        {!showManualUpload ? (
                                            <button
                                                type="button"
                                                onClick={() => setShowManualUpload(true)}
                                                className="text-[11px] text-muted-foreground hover:text-foreground underline transition-colors"
                                            >
                                                Having issues? Upload a document manually instead
                                            </button>
                                        ) : (
                                            <div className="mt-2">
                                                <p className="text-xs text-muted-foreground mb-2">
                                                    {userType === "tenant"
                                                        ? "Upload a valid government-issued ID (NIN slip, driver's license, or passport)."
                                                        : "Upload a valid government-issued ID (NIN slip, driver's license, or passport) or CAC registration document."
                                                    }
                                                </p>
                                                <input
                                                    ref={verificationInputRef}
                                                    type="file"
                                                    accept="image/jpeg,image/png,image/webp,application/pdf"
                                                    className="hidden"
                                                    onChange={handleVerificationUpload}
                                                />
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => verificationInputRef.current?.click()}
                                                    disabled={submittingDoc}
                                                    className="text-xs h-8 px-3"
                                                >
                                                    {submittingDoc ? (
                                                        <Loader2 className="w-3 h-3 mr-1.5 animate-spin" />
                                                    ) : (
                                                        <Upload className="w-3 h-3 mr-1.5" />
                                                    )}
                                                    {submittingDoc ? "Uploading..." : "Upload Document"}
                                                </Button>
                                                <p className="text-[10px] text-muted-foreground mt-1">
                                                    Manual uploads require admin review (1-2 business days).
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <Form {...form}>
                    <form
                        ref={formRef}
                        onSubmit={form.handleSubmit(handleSubmit)}
                        className="space-y-6"
                    >
                        <CustomFormField name="name" label="Name" disabled={!editMode} />

                        <CustomFormField name="email" label="Email" type="email" disabled={!editMode} />

                        <CustomFormField name="phoneNumber" label="Phone Number" type="phone" disabled={!editMode} />

                        {userType === "tenant" && (
                            <CustomFormField name="currentAddress" label="Current Address" disabled={!editMode} />
                        )}

                        {userType === "manager" && (
                            <>
                                <CustomFormField name="agencyName" label="Agency Name" disabled={!editMode} />
                                <CustomFormField name="agencyLicense" label="Agency License Number" disabled={!editMode} />
                            </>
                        )}

                        <div className="pt-4 flex justify-between">
                            <Button
                                type="button"
                                onClick={toggleEditMode}
                                className="bg-secondary-500 text-white hover:bg-secondary-600"
                            >
                                {editMode ? "Cancel" : "Edit"}
                            </Button>

                            {editMode && (
                                <Button type="submit" className="bg-primary-700 text-white hover:bg-primary-800">
                                    Save Changes
                                </Button>
                            )}
                        </div>
                    </form>
                </Form>

                {/* Signature Section */}
                {(userType === "tenant" || userType === "manager" || userType === "landlord") && (
                    <div className="mt-8 pt-6 border-t border-border/50">
                        <div className="flex items-center gap-2 mb-3">
                            <PenLine className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                            <h3 className="font-semibold text-sm text-foreground">Digital Signature</h3>
                        </div>
                        <p className="text-xs text-muted-foreground mb-4">
                            Your signature is required for signing lease agreements. It will be embedded in the official lease PDF document.
                        </p>
                        <SignaturePad
                            onSave={handleSignatureSave}
                            existingSignatureUrl={signatureData?.signatureUrl}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}

export default SettingsForm;
