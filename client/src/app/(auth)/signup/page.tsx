"use client";

import { Authenticator } from "@aws-amplify/ui-react";
import { authComponents, authFormFields } from "../authConfig";

export default function SignUpPage() {
  return (
    <Authenticator initialState="signUp" components={authComponents} formFields={authFormFields}>
      {() => <div />}
    </Authenticator>
  );
}
