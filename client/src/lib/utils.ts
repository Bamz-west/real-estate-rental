import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { toast } from "sonner";
import { fetchAuthSession } from "aws-amplify/auth";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatEnumString(str: string) {
  return str.replace(/([A-Z])/g, " $1").trim();
}

export function formatNaira(value: number): string {
  return `₦${value.toLocaleString("en-NG")}`;
}

/** Distance from the searched point, as returned by the search API in metres. */
export function formatDistance(metres: number): string {
  if (metres < 950) return `${Math.round(metres / 50) * 50}m away`;
  const km = metres / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)}km away`;
}

export function formatDateSafe(
  value: string | Date | null | undefined,
  fallback = "Not set"
): string {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleDateString();
}

export function formatPriceValue(value: number | null, isMin: boolean) {
  if (value === null || value === 0)
    return isMin ? "Any Min Price" : "Any Max Price";
  if (value >= 1000000) {
    const mValue = value / 1000000;
    return isMin ? `₦${mValue}M+` : `<₦${mValue}M`;
  }
  if (value >= 1000) {
    const kValue = value / 1000;
    return isMin ? `₦${kValue}k+` : `<₦${kValue}k`;
  }
  return isMin ? `₦${value}+` : `<₦${value}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function cleanParams(params: Record<string, any>): Record<string, any> {
  return Object.fromEntries(
    Object.entries(params).filter(
      (
        [_, value] // eslint-disable-line @typescript-eslint/no-unused-vars
      ) =>
        value !== undefined &&
        value !== "any" &&
        value !== "" &&
        (Array.isArray(value) ? value.some((v) => v !== null) : value !== null)
    )
  );
}

type MutationMessages = {
  success?: string;
  error: string;
};

export const withToast = async <T>(
  mutationFn: Promise<T>,
  messages: Partial<MutationMessages>
) => {
  const { success, error } = messages;

  try {
    const result = await mutationFn;
    if (success) toast.success(success);
    return result;
  } catch (err: any) {
    if (error) {
      // Prefer the server's specific message (e.g. "Only 0 unit(s) available")
      // over the generic fallback so the user understands why it failed.
      const serverMsg =
        err?.error?.data?.message ?? err?.data?.message ?? err?.message;
      toast.error(serverMsg || error);
    }
    throw err;
  }
};

export const downloadWithAuth = async (url: string, filename: string) => {
  try {
    const headers: Record<string, string> = {};
    const isDevBypass = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";
    if (isDevBypass) {
      const raw = localStorage.getItem("dev_user");
      if (raw) {
        const devUser = JSON.parse(raw);
        headers["x-dev-user-id"] = devUser.id;
        headers["x-dev-user-role"] = devUser.role;
      }
    } else {
      const session = await fetchAuthSession();
      const idToken = session.tokens?.idToken;
      if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
    }

    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error("Download failed");
    const blob = await res.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  } catch {
    toast.error("Failed to download file");
  }
};

export const createNewUserInDatabase = async (
  user: any,
  idToken: any,
  userRole: string,
  fetchWithBQ: any
) => {
  const role = userRole?.toLowerCase();
  const createEndpoint =
    role === "manager" ? "/managers" : role === "landlord" ? "/landlords" : "/tenants";

  const emailClaim = (idToken?.payload?.email as string | undefined) || "";
  const nameClaim = (idToken?.payload?.name as string | undefined)?.trim();
  const phoneClaim =
    (idToken?.payload?.phone_number as string | undefined)?.trim() || "";
  // Prefer the verified 'name' attribute from the ID token. Fall back to the
  // local-part of the email (better than dumping the full email into the name
  // column for legacy accounts that never collected a name).
  const displayName =
    nameClaim || emailClaim.split("@")[0] || user.username;

  const createUserResponse = await fetchWithBQ({
    url: createEndpoint,
    method: "POST",
    body: {
      cognitoId: user.userId,
      name: displayName,
      email: emailClaim,
      phoneNumber: phoneClaim,
    },
  });

  if (createUserResponse.error) {
    throw new Error("Failed to create user record");
  }

  return createUserResponse;
};
