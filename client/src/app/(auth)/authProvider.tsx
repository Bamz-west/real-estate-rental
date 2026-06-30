import React, { useEffect } from 'react';
import { Amplify } from 'aws-amplify';

import { useAuthenticator } from '@aws-amplify/ui-react';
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

// Branded full-screen loader shown while Amplify resolves the auth session.
// We deliberately render this (never Amplify's built-in <Authenticator> form)
// so a freshly signed-in user navigating to the dashboard never sees a stray
// sign-in form flash before their session propagates.
function AuthLoader() {
    return (
        <div className="min-h-screen w-full bg-background flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
                <p className="text-sm text-muted-foreground font-medium animate-pulse">Loading…</p>
            </div>
        </div>
    );
}

const Auth = ({ children }: { children: React.ReactNode }) => {

    // authStatus: 'configuring' (resolving session) | 'authenticated' | 'unauthenticated'.
    // Driving off this instead of <Authenticator> lets us control exactly what
    // renders during each phase — a loader, a redirect, or the children — and
    // never Amplify's default form.
    const { authStatus } = useAuthenticator((context) => [context.authStatus]);
    const router = useRouter();
    const pathname = usePathname();

    const isAuthPage = pathname.match(/^\/(signin|signup|admin-login)$/);
    const isAdminLogin = pathname === '/admin-login';
    // /admin-login runs a multi-step flow (Cognito signIn → admin/me check →
    // MFA enroll/verify → /admin/dashboard) and *must* keep rendering after
    // Cognito returns a `user`. So it's an auth page for layout purposes
    // (don't gate it) but not for redirect purposes (don't bounce a mid-flow
    // signed-in user away).
    const isPostSignInRedirectPage = isAuthPage && !isAdminLogin;
    // /admin-login is an auth page, not a dashboard page — exclude it explicitly.
    const isDashboardPage = !isAdminLogin && (pathname.startsWith('/manager') || pathname.startsWith('/tenant') || pathname.startsWith('/landlord') || pathname.startsWith('/admin') || pathname.startsWith('/messages'));
    const isDevLogin = pathname === '/dev-login';

    // Dev bypass mode: handle redirects using localStorage dev_user
    if (process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true") {
        const hasDevUser = typeof window !== "undefined" && !!localStorage.getItem("dev_user");

        // eslint-disable-next-line react-hooks/rules-of-hooks
        useEffect(() => {
            // Logged-in dev user visiting auth pages → redirect to home
            // (skip /admin-login — it owns its own post-signin flow)
            if (hasDevUser && isPostSignInRedirectPage) {
                router.replace("/");
            }
            // Auth pages or protected pages without dev user → redirect to dev-login
            if (!hasDevUser && (isDashboardPage || isPostSignInRedirectPage)) {
                router.replace("/dev-login");
            }
        }, [hasDevUser, isPostSignInRedirectPage, isDashboardPage, router]);

        return <>{children}</>;
    }

    // Cognito mode redirects, keyed off authStatus:
    //  - signed-in user sitting on /signin or /signup → bounce home
    //  - signed-out user hitting a dashboard route → bounce to custom /signin
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
        if (authStatus === 'authenticated' && isPostSignInRedirectPage) {
            router.replace("/");
        }
        if (authStatus === 'unauthenticated' && isDashboardPage) {
            router.replace("/signin");
        }
    }, [authStatus, isPostSignInRedirectPage, isDashboardPage, router]);

    // Dashboard routes are gated on a resolved, authenticated session.
    if (isDashboardPage) {
        // Still resolving the session, or signed-out (redirect effect above is
        // about to fire) → show the loader rather than flashing protected UI or
        // Amplify's stock form.
        if (authStatus !== 'authenticated') {
            return <AuthLoader />;
        }
        return <>{children}</>;
    }

    // Auth pages, dev-login, and all public pages render their own UI directly.
    return <>{children}</>;
}

export default Auth;
