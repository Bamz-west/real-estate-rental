import React, { useEffect } from 'react';
import { Amplify } from 'aws-amplify';

import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import { usePathname, useRouter } from 'next/navigation';


Amplify.configure({
    Auth: {
        Cognito: {
            userPoolId: process.env.NEXT_PUBLIC_AWS_COGNITO_USER_POOL_ID!,
            userPoolClientId: process.env.NEXT_PUBLIC_AWS_COGNITO_USER_POOL_CLIENT_ID!
        }
    }
});

const Auth = ({ children }: { children: React.ReactNode }) => {

    const { user } = useAuthenticator((context) => [context.user]);
    const router = useRouter();
    const pathname = usePathname();

    const isAuthPage = pathname.match(/^\/(signin|signup|admin-login)$/);
    const isAdminLogin = pathname === '/admin-login';
    // /admin-login is an auth page, not a dashboard page — exclude it explicitly
    // so this provider doesn't wrap it in Amplify's Authenticator.
    const isDashboardPage = !isAdminLogin && (pathname.startsWith('/manager') || pathname.startsWith('/tenant') || pathname.startsWith('/landlord') || pathname.startsWith('/admin') || pathname.startsWith('/messages'));
    const isDevLogin = pathname === '/dev-login';

    // Dev bypass mode: handle redirects using localStorage dev_user
    if (process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true") {
        const hasDevUser = typeof window !== "undefined" && !!localStorage.getItem("dev_user");

        // eslint-disable-next-line react-hooks/rules-of-hooks
        useEffect(() => {
            // Logged-in dev user visiting auth pages → redirect to home
            if (hasDevUser && isAuthPage) {
                router.replace("/");
            }
            // Auth pages or protected pages without dev user → redirect to dev-login
            if (!hasDevUser && (isDashboardPage || isAuthPage)) {
                router.replace("/dev-login");
            }
        }, [hasDevUser, isAuthPage, isDashboardPage, router]);

        return <>{children}</>;
    }

    // Cognito mode: redirect authenticated users away from auth pages
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
        if (user && isAuthPage) {
            router.replace("/");
        }
    }, [user, isAuthPage, router]);

    // Allow dev-login page, auth pages, and public pages without wrapping
    // Auth pages render their own Authenticator inside (auth)/layout.tsx
    if (isDevLogin || isAuthPage || (!isAuthPage && !isDashboardPage)) {
        return <>{children}</>;
    }

    // Dashboard pages require Cognito authentication
    return (
        <div className="h-full">
            <Authenticator initialState="signIn">
                {() => <>{children}</>}
            </Authenticator>
        </div>
    );
}

export default Auth;
