"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import StoreProvider from "@/state/redux";
import Auth from "./(auth)/authProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import PostHogProvider from "@/components/PostHogProvider";
import CookieConsent from "@/components/CookieConsent";

function ScrollToTop() {
    const pathname = usePathname();
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);
    return null;
}

const Providers = ({ children }: { children: React.ReactNode }) => {

    return (
        <StoreProvider>
            <ThemeProvider>
                <PostHogProvider>
                    <Auth>
                        <ScrollToTop />
                        {children}
                        <CookieConsent />
                    </Auth>
                </PostHogProvider>
            </ThemeProvider>
        </StoreProvider>
    );
};

export default Providers;