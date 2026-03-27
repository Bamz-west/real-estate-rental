"use client";

import StoreProvider from "@/state/redux";
import { Authenticator } from "@aws-amplify/ui-react";
import Auth from "./(auth)/authProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import PostHogProvider from "@/components/PostHogProvider";

const Providers = ({ children }: { children: React.ReactNode }) => {

    // The Authenticator provider needs to surround the Auth becos it uses react context

    return (
        <StoreProvider>
            <ThemeProvider>
                <PostHogProvider>
                    <Authenticator.Provider>
                        <Auth>
                            {children}
                        </Auth>
                    </Authenticator.Provider>
                </PostHogProvider>
            </ThemeProvider>
        </StoreProvider>
    );
};

export default Providers;