"use client";

import SettingsForm from "@/components/SettingsForm";
import { useGetAuthUserQuery, useUpdateTenantSettingsMutation } from "@/state/api";

const TenantSettings = () => {
    const { data: authUser, isLoading } = useGetAuthUserQuery();
    // Mutation calls use []
    const [updateTenant] = useUpdateTenantSettingsMutation();

    if (isLoading) return <>Loading...</>

    const initialData = {
        name: authUser?.userInfo.name,
        email: authUser?.userInfo.email,
        phoneNumber: authUser?.userInfo.phoneNumber,
    };

    const handleSubmit = async (data: typeof initialData) => {
        await updateTenant({
            cognitoId: authUser?.cognitoInfo.userId,
            ...data
        });
    }
    
    return (
        <SettingsForm
            initialData={initialData}
            onSubmit={handleSubmit}
            userType="tenant"
        />
    );
}

export default TenantSettings;