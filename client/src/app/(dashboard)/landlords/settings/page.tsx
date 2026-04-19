"use client";

import SettingsForm from "@/components/SettingsForm";
import DangerZoneDeleteAccount from "@/components/DangerZoneDeleteAccount";
import { useGetAuthUserQuery, useUpdateLandlordMutation } from "@/state/api";

const LandlordSettings = () => {
    const { data: authUser, isLoading } = useGetAuthUserQuery();
    const [updateLandlord] = useUpdateLandlordMutation();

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
        verificationStatus: (authUser?.userInfo as any)?.verificationStatus || null,
        verificationNote: (authUser?.userInfo as any)?.verificationNote || null,
    };

    const handleSubmit = async (data: typeof initialData) => {
        await updateLandlord({
            cognitoId: authUser?.cognitoInfo.userId as string,
            ...data,
        });
    };

    return (
        <div>
            <SettingsForm
                initialData={initialData}
                onSubmit={handleSubmit}
                userType="landlord"
                cognitoId={authUser?.cognitoInfo.userId}
                profileImageUrl={authUser?.userInfo.profileImageUrl}
                verificationTier={(authUser?.userInfo as any)?.verificationTier}
            />
            <DangerZoneDeleteAccount />
        </div>
    );
};

export default LandlordSettings;
