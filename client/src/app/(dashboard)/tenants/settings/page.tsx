"use client";

import SettingsForm from "@/components/SettingsForm";
import DangerZoneDeleteAccount from "@/components/DangerZoneDeleteAccount";
import { useGetAuthUserQuery, useUpdateTenantSettingsMutation } from "@/state/api";
import { Star } from "lucide-react";

const TenantSettings = () => {
    const { data: authUser, isLoading } = useGetAuthUserQuery();
    const [updateTenant] = useUpdateTenantSettingsMutation();

    if (isLoading) return (
        <div className="flex items-center justify-center h-full py-20">
            <div className="flex flex-col items-center gap-3">
                <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
                <p className="text-sm text-muted-foreground">Loading settings...</p>
            </div>
        </div>
    );

    const initialData = {
        name: authUser?.userInfo.name,
        email: authUser?.userInfo.email,
        phoneNumber: authUser?.userInfo.phoneNumber,
        currentAddress: (authUser?.userInfo as any)?.currentAddress || "",
        verificationStatus: (authUser?.userInfo as any)?.verificationStatus || null,
        verificationNote: (authUser?.userInfo as any)?.verificationNote || null,
    };

    const handleSubmit = async (data: typeof initialData) => {
        await updateTenant({
            cognitoId: authUser?.cognitoInfo.userId,
            ...data
        });
    }

    const rentScore = (authUser?.userInfo as any)?.rentScore as number | null;

    const getScoreConfig = (score: number) => {
        if (score >= 85) return {
            label: "Excellent",
            wrapper: "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800",
            circle: "bg-emerald-100 dark:bg-emerald-900/50",
            num: "text-emerald-700 dark:text-emerald-400",
            icon: "text-emerald-600 dark:text-emerald-400",
        };
        if (score >= 70) return {
            label: "Good",
            wrapper: "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800",
            circle: "bg-blue-100 dark:bg-blue-900/50",
            num: "text-blue-700 dark:text-blue-400",
            icon: "text-blue-600 dark:text-blue-400",
        };
        if (score >= 50) return {
            label: "Fair",
            wrapper: "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800",
            circle: "bg-amber-100 dark:bg-amber-900/50",
            num: "text-amber-700 dark:text-amber-400",
            icon: "text-amber-600 dark:text-amber-400",
        };
        return {
            label: "Needs Improvement",
            wrapper: "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800",
            circle: "bg-red-100 dark:bg-red-900/50",
            num: "text-red-700 dark:text-red-400",
            icon: "text-red-600 dark:text-red-400",
        };
    };

    const scoreConfig = rentScore != null ? getScoreConfig(rentScore) : null;

    return (
        <div>
            {rentScore != null && scoreConfig && (
                <div className="px-8 pt-8">
                    <div className={`border rounded-xl p-5 flex items-center gap-4 ${scoreConfig.wrapper}`}>
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center ${scoreConfig.circle}`}>
                            <span className={`text-xl font-bold ${scoreConfig.num}`}>{rentScore}</span>
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <Star className={`w-4 h-4 ${scoreConfig.icon}`} />
                                <h3 className="font-semibold text-foreground text-sm">RentScore: {scoreConfig.label}</h3>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Your RentScore reflects your rental payment history. Pay on time to improve it.
                            </p>
                        </div>
                    </div>
                </div>
            )}
            <SettingsForm
                initialData={initialData}
                onSubmit={handleSubmit}
                userType="tenant"
                cognitoId={authUser?.cognitoInfo.userId}
                profileImageUrl={authUser?.userInfo.profileImageUrl}
                verificationTier={(authUser?.userInfo as any)?.verificationTier}
            />
            <DangerZoneDeleteAccount />
        </div>
    );
}

export default TenantSettings;
