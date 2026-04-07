"use client";

import { Authenticator, View, useAuthenticator, RadioGroupField, Radio } from "@aws-amplify/ui-react";
import Link from "next/link";

export const authComponents = {
  Header() {
    return (
      <View className="mb-6">
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="flex items-center gap-2 mb-5 hover:opacity-80 transition-opacity lg:hidden">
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
          <h2 className="text-xl font-semibold text-foreground">Welcome to Havyn</h2>
          <p className="text-muted-foreground text-sm mt-1">Sign in or create an account to continue</p>
        </div>
      </View>
    );
  },
  SignIn: {
    Footer() {
      const { toSignUp } = useAuthenticator();
      return (
        <View className="text-center mt-4">
          <p className="text-muted-foreground text-sm">
            Don&apos;t have an account?{" "}
            <button className="text-primary hover:underline bg-transparent border-none p-0 cursor-pointer" onClick={toSignUp}>
              Sign up here
            </button>
          </p>
        </View>
      );
    },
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
            errorMessage={validationErrors?.["custom:role"]}
            hasError={!!validationErrors?.["custom:role"]}
            isRequired
          >
            <Radio value="tenant">Tenant</Radio>
            <Radio value="manager">Agent / Manager</Radio>
            <Radio value="landlord">Landlord</Radio>
          </RadioGroupField>
        </>
      );
    },
    Footer() {
      const { toSignIn } = useAuthenticator();
      return (
        <View className="text-center mt-4">
          <p className="text-muted-foreground text-sm">
            Already have an account?{" "}
            <button className="text-primary hover:underline bg-transparent border-none p-0 cursor-pointer" onClick={toSignIn}>
              Sign in here
            </button>
          </p>
        </View>
      );
    },
  },
};

export const authFormFields = {
  signIn: {
    username: {
      placeholder: "Enter your email",
      label: "Email",
      isRequired: true,
    },
    password: {
      placeholder: "Enter your password",
      label: "Password",
      isRequired: true,
    },
  },
  signUp: {
    username: {
      order: 1,
      placeholder: "Choose a username",
      label: "Username",
      isRequired: true,
    },
    email: {
      order: 2,
      placeholder: "Enter your email address",
      label: "Email",
      isRequired: true,
    },
    password: {
      order: 3,
      placeholder: "Create a password",
      label: "Password",
      isRequired: true,
    },
    confirm_password: {
      order: 4,
      placeholder: "Confirm your password",
      label: "Confirm Password",
      isRequired: true,
    },
  },
};
