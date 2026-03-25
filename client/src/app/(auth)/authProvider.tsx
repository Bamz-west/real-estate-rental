import React, { useEffect } from 'react';
import { Amplify } from 'aws-amplify';

import { Authenticator, View, Heading, useAuthenticator, RadioGroupField, Radio } from '@aws-amplify/ui-react';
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

const components = {
    Header() {
        return (
            <View className="mt-4 mb-7">
                <Heading level={3} className='!text-2xl !font-bold'>
                    RENT
                    <span className="text-secondary-500 font-light hover:!text-primary-300">
                        IFUL
                    </span>
                </Heading>

                <p className="text-muted-foreground mt-2">
                    <span className="font-bold">Welcome!</span> Please sign in to continue
                </p>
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