import React, { useEffect } from 'react';
import { Amplify } from 'aws-amplify';

import { Authenticator, View, Heading, useAuthenticator, RadioGroupField, Radio } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';


Amplify.configure({
    Auth: {
        Cognito: {
            userPoolId: process.env.NEXT_PUBLIC_AWS_COGNITO_USER_POOL_ID!,
            userPoolClientId: process.env.NEXT_PUBLIC_AWS_COGNITO_USER_POOL_CLIENT_ID!
        }
    }
});

const components = {
    Header() {
        return (
            <View className="mt-4 mb-7">
                <div className="flex flex-col items-center text-center">
                    <Link href="/" className="flex items-center gap-2 mb-5 hover:opacity-80 transition-opacity">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" className="w-10 h-10">
                            <path d="M64 10L108 50V100C108 102.2 106.2 104 104 104H64V10Z" fill="hsl(var(--primary) / 0.8)"/>
                            <path d="M56 10L12 50V100C12 102.2 13.8 104 16 104H56V10Z" fill="hsl(var(--primary))"/>
                            <path d="M56 10L64 10L108 50L100 50L60 16L20 50L12 50L56 10Z" fill="#c9a962"/>
                            <rect x="58" y="10" width="4" height="94" fill="#c9a962" opacity="0.3"/>
                            <path d="M36 104V70C36 61.2 43.2 54 52 54V104H36Z" fill="#c9a962"/>
                            <rect x="72" y="58" width="12" height="12" rx="2" fill="#c9a962" opacity="0.5"/>
                            <rect x="72" y="76" width="12" height="12" rx="2" fill="#c9a962" opacity="0.5"/>
                        </svg>
                        <span className="text-2xl font-bold text-foreground tracking-tight">havyn</span>
                    </Link>

                    <p className="text-muted-foreground">
                        <span className="font-semibold text-foreground">Welcome!</span> Please sign in to continue
                    </p>
                </div>
            </View>
        );
    },
    SignIn: {
        Footer() {
            const { toSignUp } = useAuthenticator();
            return (
                <View className="text-center mt-4">
                    <p className="text-muted-foreground">
                        Don&apos;t have an account?{" "}
                    
                        <button className="text-primary hover:underline bg-transparent border-none p-0" onClick={toSignUp}>
                            Sign up here
                        </button>
                    </p>
                </View>
            );
        }
    },
    SignUp: {
        FormFields() {
            const { validationErrors } = useAuthenticator();

            return (
                <>
                    <Authenticator.SignUp.FormFields />
                    <RadioGroupField
                        legend="Role"
                        name="custom:role"
                        errorMessage={validationErrors?.['custom:role']}
                        hasError={!!validationErrors?.['custom:role']}
                        isRequired
                    >
                        <Radio value='tenant'>Tenant</Radio>
                        <Radio value='manager'>Agent / Manager</Radio>
                        <Radio value='landlord'>Landlord</Radio>
                    </RadioGroupField>
                </>
            );
        },
        Footer() {
            const { toSignIn } = useAuthenticator();
            return (
                <View className="text-center mt-4">
                    <p className="text-muted-foreground">
                        Already have an account?{" "}
                        <button className="text-primary hover:underline bg-transparent border-none p-0" onClick={toSignIn}>
                            Sign in here
                        </button>
                    </p>
                </View>
            );
        }
    }
};

const formFields = {
    signIn: {
        username: {
            placeholder: "Enter your email",
            label: "Email",
            isRequired: true
        },
        password: {
            placeholder: "Enter your password",
            label: "Password",
            isRequired: true
        },
    },
    signUp: {
        username: {
            order: 1,
            placeholder: "Choose a username",
            label: "Username",
            isRequired: true
        },
        email: {
            order: 2,
            placeholder: "Enter your email address",
            label: "Email",
            isRequired: true
        },
        password: {
            order: 3,
            placeholder: "Create a password",
            label: "Password",
            isRequired: true
        },
        confirm_password: {
            order: 4,
            placeholder: "confirm your password",
            label: "Confirm Password",
            isRequired: true
        },
    },
};

const Auth = ({ children }: { children: React.ReactNode }) => {

    const { user } = useAuthenticator((context) => [context.user]);
    const router = useRouter();
    const pathname = usePathname();

    const isAuthPage = pathname.match(/^\/(signin|signup)$/);
    const isDashboardPage = pathname.startsWith('/manager') || pathname.startsWith('/tenant') || pathname.startsWith('/landlord') || pathname.startsWith('/admin') || pathname.startsWith('/messages');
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

    // Allow dev-login page and public pages without authentication
    if (isDevLogin || (!isAuthPage && !isDashboardPage)) {
        return <>{children}</>;
    }

    // Auth pages and dashboard pages require Cognito authentication
    return (
        <div className="h-full">
            <Authenticator
                initialState={pathname.includes('signup') ? 'signUp' : 'signIn'}
                components={components}
                formFields={formFields}
            >
                {() => <>{children}</>}
            </Authenticator>
        </div>
    );
}

export default Auth;