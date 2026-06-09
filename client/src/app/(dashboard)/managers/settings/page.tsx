"use client";

import SettingsForm from "@/components/SettingsForm";
import DangerZoneDeleteAccount from "@/components/DangerZoneDeleteAccount";
import AgencyBrandingCard from "@/components/AgencyBrandingCard";
import { useGetAuthUserQuery, useUpdateManagerSettingsMutation } from "@/state/api";

const ManagerSettings = () => {
    const { data: authUser, isLoading } = useGetAuthUserQuery();
    const [updateManager] = useUpdateManagerSettingsMutation();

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
        agencyName: authUser?.userInfo.agencyName || "",
        agencyLicense: authUser?.userInfo.agencyLicense || "",
        verificationStatus: (authUser?.userInfo as any)?.verificationStatus || null,
        verificationNote: (authUser?.userInfo as any)?.verificationNote || null,
    };

    const handleSubmit = async (data: typeof initialData) => {
        await updateManager({
            cognitoId: authUser?.cognitoInfo.userId,
            ...data
        });
    }

    return (
        <div>
            <SettingsForm
                initialData={initialData}
                onSubmit={handleSubmit}
                userType="manager"
                cognitoId={authUser?.cognitoInfo.userId}
                profileImageUrl={authUser?.userInfo.profileImageUrl}
                verificationTier={(authUser?.userInfo as any)?.verificationTier}
            />
            <AgencyBrandingCard manager={authUser?.userInfo} cognitoId={authUser?.cognitoInfo.userId} />
            <DangerZoneDeleteAccount />
        </div>
    );
}

export default ManagerSettings;
