import {
  CognitoIdentityProviderClient,
  AdminCreateUserCommand,
  AdminAddUserToGroupCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand,
  AdminGetUserCommand,
  AdminUpdateUserAttributesCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminUserGlobalSignOutCommand,
  ListUsersCommand,
  AdminListGroupsForUserCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { randomUUID } from "crypto";

// ─── COGNITO ADMIN CLIENT ───────────────────────────────────
// Used by:
//   * Bootstrap script (creating first SuperAdmins)
//   * Admin invitation flow (creating invited admins)
//   * Admin offboarding (disabling, removing from groups, force sign-out)
//
// Requires the EC2 instance role to have cognito-idp:Admin* permissions.

const region = process.env.AWS_REGION ?? "us-east-1";
const userPoolId = process.env.COGNITO_USER_POOL_ID;

let _client: CognitoIdentityProviderClient | null = null;
function getClient(): CognitoIdentityProviderClient {
  if (!_client) {
    _client = new CognitoIdentityProviderClient({ region });
  }
  return _client;
}

function requireUserPoolId(): string {
  if (!userPoolId) {
    throw new Error("COGNITO_USER_POOL_ID is not set");
  }
  return userPoolId;
}

// ─── USER CREATION ──────────────────────────────────────────

export interface CreateAdminParams {
  email: string;
  name: string;
  role: "SuperAdmin" | "Admin" | "FinanceAdmin" | "SupportAdmin";
  temporaryPassword?: string;
}

export async function createAdminUser(params: CreateAdminParams): Promise<{ cognitoSub: string }> {
  const client = getClient();
  const poolId = requireUserPoolId();

  // Pools that have email configured as an *alias* attribute reject
  // email-format usernames. Use a UUID as the canonical username; the email
  // lives in attributes and resolves via alias for subsequent Admin* calls.
  const username = randomUUID();

  const result = await client.send(
    new AdminCreateUserCommand({
      UserPoolId: poolId,
      Username: username,
      UserAttributes: [
        { Name: "email", Value: params.email },
        { Name: "email_verified", Value: "true" },
        { Name: "name", Value: params.name },
        { Name: "custom:role", Value: "admin" },
      ],
      TemporaryPassword: params.temporaryPassword,
      MessageAction: "SUPPRESS", // we send our own invite email
    })
  );

  const sub = result.User?.Attributes?.find((a) => a.Name === "sub")?.Value;
  if (!sub) {
    throw new Error("Cognito did not return a sub for the new user");
  }

  await client.send(
    new AdminAddUserToGroupCommand({
      UserPoolId: poolId,
      Username: username,
      GroupName: params.role,
    })
  );

  return { cognitoSub: sub };
}

export async function setUserPassword(args: {
  email: string;
  password: string;
  permanent: boolean;
}): Promise<void> {
  const client = getClient();
  await client.send(
    new AdminSetUserPasswordCommand({
      UserPoolId: requireUserPoolId(),
      Username: args.email,
      Password: args.password,
      Permanent: args.permanent,
    })
  );
}

// ─── ROLE MANAGEMENT ────────────────────────────────────────

export async function addUserToGroup(args: { email: string; group: string }): Promise<void> {
  await getClient().send(
    new AdminAddUserToGroupCommand({
      UserPoolId: requireUserPoolId(),
      Username: args.email,
      GroupName: args.group,
    })
  );
}

export async function removeUserFromGroup(args: { email: string; group: string }): Promise<void> {
  await getClient().send(
    new AdminRemoveUserFromGroupCommand({
      UserPoolId: requireUserPoolId(),
      Username: args.email,
      GroupName: args.group,
    })
  );
}

export async function listUserGroups(email: string): Promise<string[]> {
  const result = await getClient().send(
    new AdminListGroupsForUserCommand({
      UserPoolId: requireUserPoolId(),
      Username: email,
    })
  );
  return (result.Groups ?? []).map((g) => g.GroupName ?? "").filter(Boolean);
}

// ─── OFFBOARDING ────────────────────────────────────────────

export async function disableUser(email: string): Promise<void> {
  await getClient().send(
    new AdminDisableUserCommand({
      UserPoolId: requireUserPoolId(),
      Username: email,
    })
  );
}

export async function enableUser(email: string): Promise<void> {
  await getClient().send(
    new AdminEnableUserCommand({
      UserPoolId: requireUserPoolId(),
      Username: email,
    })
  );
}

export async function globalSignOut(email: string): Promise<void> {
  await getClient().send(
    new AdminUserGlobalSignOutCommand({
      UserPoolId: requireUserPoolId(),
      Username: email,
    })
  );
}

// ─── LOOKUP ─────────────────────────────────────────────────

export async function getUserByEmail(email: string): Promise<{
  sub: string;
  email: string;
  enabled: boolean;
  status: string;
} | null> {
  try {
    const result = await getClient().send(
      new AdminGetUserCommand({
        UserPoolId: requireUserPoolId(),
        Username: email,
      })
    );
    const sub = result.UserAttributes?.find((a) => a.Name === "sub")?.Value;
    if (!sub) return null;
    return {
      sub,
      email,
      enabled: result.Enabled ?? false,
      status: result.UserStatus ?? "UNKNOWN",
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "UserNotFoundException") return null;
    throw err;
  }
}

export async function findUsersByEmail(email: string): Promise<{ sub: string; email: string }[]> {
  const result = await getClient().send(
    new ListUsersCommand({
      UserPoolId: requireUserPoolId(),
      Filter: `email = "${email}"`,
      Limit: 5,
    })
  );
  return (result.Users ?? [])
    .map((u) => {
      const sub = u.Attributes?.find((a) => a.Name === "sub")?.Value;
      const e = u.Attributes?.find((a) => a.Name === "email")?.Value;
      return sub && e ? { sub, email: e } : null;
    })
    .filter((u): u is { sub: string; email: string } => u !== null);
}
