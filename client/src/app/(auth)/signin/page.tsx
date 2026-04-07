"use client";

import { Authenticator } from "@aws-amplify/ui-react";
import { authComponents, authFormFields } from "../authConfig";

export default function SignInPage() {
  return (
    <Authenticator initialState="signIn" components={authComponents} formFields={authFormFields}>
      {() => <div />}
    </Authenticator>
  );
}
