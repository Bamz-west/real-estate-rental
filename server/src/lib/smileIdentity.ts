import { prisma } from "./prisma";
import { emitToUser } from "./socket";
import { sendVerificationApproved, sendVerificationRejected } from "./email";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const smileIdentityCore = require("smile-identity-core");
const WebApi = smileIdentityCore.WebApi;
const Signature = smileIdentityCore.Signature;

const PARTNER_ID = process.env.SMILE_PARTNER_ID || "";
const API_KEY = process.env.SMILE_API_KEY || "";
const CALLBACK_URL = process.env.SMILE_CALLBACK_URL || "";
// Which Smile Identity environment to use. SMILE_ENV=sandbox|production wins;
// otherwise production when NODE_ENV=production. A demo deployment runs
// NODE_ENV=production (for the security checks) but must set
// SMILE_ENV=sandbox, or every test verification is a real, billed check.
export function isSmileProduction(): boolean {
  const flag = process.env.SMILE_ENV?.trim().toLowerCase();
  if (flag === "sandbox") return false;
  if (flag === "production") return true;
  return process.env.NODE_ENV === "production";
}

// 0 = sandbox, 1 = production
const SID_SERVER = isSmileProduction() ? 1 : 0;

/**
 * Generate a web token for the Smile Identity hosted widget.
 * Called from the client before launching the verification UI.
 */
export async function generateSmileWebToken(params: {
  userId: string;
  jobType: "biometric_kyc" | "doc_verification";
  product: string;
}) {
  const connection = new WebApi(PARTNER_ID, CALLBACK_URL, API_KEY, SID_SERVER);

  const requestParams = {
    user_id: params.userId,
    job_id: `job-${params.userId}-${Date.now()}`,
    product: params.product,
    callback_url: CALLBACK_URL,
  };

  const result = await connection.get_web_token(requestParams);
  return { token: result.token, jobId: requestParams.job_id };
}

/**
 * Verify the signature on a Smile Identity callback payload.
 */
export function verifySmileSignature(timestamp: string, signature: string): boolean {
  try {
    const sig = new Signature(PARTNER_ID, API_KEY);
    return sig.confirm_signature(timestamp, signature);
  } catch {
    return false;
  }
}

// Result codes that indicate a successful verification
const APPROVED_CODES = new Set([
  "1020", // Exact Match
  "1021", // Partial Match (still good — names may differ slightly)
  "1210", // Biometric Enroll User (approved)
  "1220", // Biometric Auth Passed
]);

const RETRY_CODES = new Set([
  "1015", // ID Authority unavailable — temporary
]);

/**
 * Process a Smile Identity webhook callback.
 * Updates the user's verification status based on the result.
 */
export async function processSmileCallback(payload: any) {
  const { result, timestamp, signature } = payload;

  // Signature must be present and valid in EVERY environment. A missing or
  // invalid signature means we cannot trust the caller, so we refuse to
  // mutate any user verification state.
  if (!timestamp || !signature || !verifySmileSignature(timestamp, signature)) {
    console.error("[SMILE] Invalid or missing callback signature");
    throw new Error("Invalid callback signature");
  }

  const partnerParams = result?.PartnerParams || {};
  const userId = partnerParams.user_id;
  const jobId = partnerParams.job_id;
  const resultCode = String(result?.ResultCode || "");
  const resultText = result?.ResultText || "";
  const confidence = parseFloat(result?.ConfidenceValue) || null;
  const actions = result?.Actions || {};

  if (!userId) {
    console.error("[SMILE] Callback missing user_id");
    return;
  }

  // Determine which user type this belongs to
  const userType = userId.startsWith("mgr-") ? "manager" : userId.startsWith("lnd-") ? "landlord" : "tenant";
  const authId = userId.replace(/^(mgr-|lnd-|tnt-)/, "");

  const isApproved = APPROVED_CODES.has(resultCode);
  const isRetry = RETRY_CODES.has(resultCode);

  const smileData = {
    smileJobId: jobId,
    smileUserId: userId,
    smileResultCode: resultCode,
    smileResultText: resultText,
    smileConfidence: confidence,
  };

  if (isRetry) {
    // Temporary failure — don't reject, keep status pending
    console.warn(`[SMILE] Temporary failure for ${userId}: ${resultCode} ${resultText}`);
    return;
  }

  if (userType === "tenant") {
    const tenant = await prisma.tenant.update({
      where: { authId },
      data: {
        ...smileData,
        isVerified: isApproved,
        ninVerified: isApproved && (actions.Verify_ID_Number === "Verified"),
        verificationStatus: isApproved ? "approved" : "rejected",
        verificationNote: isApproved
          ? null
          : `Verification failed: ${resultText}. Liveness: ${actions.Liveness_Check || "N/A"}`,
        ...(isApproved ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
      },
    });

    emitToUser(authId, "verification_update", {
      status: isApproved ? "approved" : "rejected",
      userType: "tenant",
    });

    if (isApproved) {
      sendVerificationApproved({ email: tenant.email, name: tenant.name, userType: "tenant" })
        .catch((err) => console.error("[SMILE] Email error:", err.message));
    } else {
      sendVerificationRejected({
        email: tenant.email,
        name: tenant.name,
        userType: "tenant",
        note: `Automated check failed: ${resultText}`,
      }).catch((err) => console.error("[SMILE] Email error:", err.message));
    }
  } else if (userType === "landlord") {
    const landlord = await prisma.landlord.update({
      where: { authId },
      data: {
        ...smileData,
        isVerified: isApproved,
        ninVerified: isApproved && (actions.Verify_ID_Number === "Verified"),
        verificationStatus: isApproved ? "approved" : "rejected",
        verificationNote: isApproved
          ? null
          : `Verification failed: ${resultText}. Liveness: ${actions.Liveness_Check || "N/A"}`,
        ...(isApproved ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
      },
    });

    emitToUser(authId, "verification_update", {
      status: isApproved ? "approved" : "rejected",
      userType: "landlord",
    });

    if (isApproved) {
      sendVerificationApproved({ email: landlord.email, name: landlord.name, userType: "landlord" })
        .catch((err) => console.error("[SMILE] Email error:", err.message));
    } else {
      sendVerificationRejected({
        email: landlord.email,
        name: landlord.name,
        userType: "landlord",
        note: `Automated check failed: ${resultText}`,
      }).catch((err) => console.error("[SMILE] Email error:", err.message));
    }
  } else {
    const manager = await prisma.manager.update({
      where: { authId },
      data: {
        ...smileData,
        isVerified: isApproved,
        verificationStatus: isApproved ? "approved" : "rejected",
        verificationNote: isApproved
          ? null
          : `Verification failed: ${resultText}. Liveness: ${actions.Liveness_Check || "N/A"}`,
        ...(isApproved ? { verifiedAt: new Date(), verificationAttempts: 0 } : {}),
      },
    });

    emitToUser(authId, "verification_update", {
      status: isApproved ? "approved" : "rejected",
      userType: "manager",
    });

    if (isApproved) {
      sendVerificationApproved({ email: manager.email, name: manager.name, userType: "manager" })
        .catch((err) => console.error("[SMILE] Email error:", err.message));
    } else {
      sendVerificationRejected({
        email: manager.email,
        name: manager.name,
        userType: "manager",
        note: `Automated check failed: ${resultText}`,
      }).catch((err) => console.error("[SMILE] Email error:", err.message));
    }
  }

  console.log(`[SMILE] Processed ${userId}: ${resultCode} ${resultText} → ${isApproved ? "APPROVED" : "REJECTED"}`);
}
