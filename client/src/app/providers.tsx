"use client";

import StoreProvider from "@/state/redux";
import { Authenticator } from "@aws-amplify/ui-react";
import Auth from "./(auth)/authProvider";

const Providers = ({ children }: { children: React.ReactNode }) => {

    // The Authenticator provider needs to surround the Auth becos it uses react context

    return (
        <StoreProvider>
            <Authenticator.Provider>
                <Auth>
                    {children}
                </Auth>
            </Authenticator.Provider>
        </StoreProvider>
    );
};

export default Providers;