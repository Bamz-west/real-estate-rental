"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import StoreProvider from "@/state/redux";
import { Authenticator } from "@aws-amplify/ui-react";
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

    // The Authenticator provider needs to surround the Auth becos it uses react context

    return (
        <StoreProvider>
            <ThemeProvider>
                <PostHogProvider>
                    <Authenticator.Provider>
                        <Auth>
                            <ScrollToTop />
                            {children}
                            <CookieConsent />
                        </Auth>
                    </Authenticator.Provider>
                </PostHogProvider>
            </ThemeProvider>
        </StoreProvider>
    );
};

export default Providers;