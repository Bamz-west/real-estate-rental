import crypto from "crypto";

// ─── SNS MESSAGE SIGNATURE VERIFICATION ──────────────────────
// AWS SNS signs every message with an X.509 cert it hosts on
// sns.<region>.amazonaws.com. Verification per AWS docs:
//   1. SigningCertURL must be https on a genuine SNS host (else an attacker
//      could point us at their own cert and "validly" sign forged messages).
//   2. Rebuild the canonical string-to-sign from the message fields in the
//      documented order (which differs by message Type).
//   3. RSA-verify the base64 Signature against the cert's public key —
//      SHA1 for SignatureVersion "1", SHA256 for "2".

const SNS_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;

// Signing certs rotate rarely; cache fetched PEMs to avoid an HTTP roundtrip
// per webhook delivery.
const certCache = new Map<string, string>();

export interface SnsSignedMessage {
  Type?: string;
  MessageId?: string;
  TopicArn?: string;
  Subject?: string;
  Message?: string;
  Timestamp?: string;
  Token?: string;
  SubscribeURL?: string;
  Signature?: string;
  SignatureVersion?: string;
  SigningCertURL?: string;
}

function isValidCertUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && SNS_HOST.test(u.hostname) && u.pathname.endsWith(".pem");
  } catch {
    return false;
  }
}

/** Canonical string-to-sign: "Name\nValue\n" pairs in the documented field order. */
function buildStringToSign(msg: SnsSignedMessage): string | null {
  const fields =
    msg.Type === "Notification"
      ? ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"]
      : msg.Type === "SubscriptionConfirmation" || msg.Type === "UnsubscribeConfirmation"
      ? ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"]
      : null;
  if (!fields) return null;

  let out = "";
  for (const f of fields) {
    const v = (msg as Record<string, string | undefined>)[f];
    // Subject is optional on Notifications; absent fields are skipped entirely.
    if (v === undefined || v === null) continue;
    out += `${f}\n${v}\n`;
  }
  return out;
}

async function fetchCert(url: string): Promise<string> {
  const cachedPem = certCache.get(url);
  if (cachedPem) return cachedPem;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`cert fetch failed: HTTP ${resp.status}`);
  const pem = await resp.text();
  certCache.set(url, pem);
  return pem;
}

/**
 * Verify an SNS message's signature. Returns false (never throws) on any
 * malformed input, bad cert host, or signature mismatch.
 */
export async function verifySnsSignature(msg: SnsSignedMessage): Promise<boolean> {
  try {
    if (!msg.Signature || !msg.SigningCertURL) return false;
    if (!isValidCertUrl(msg.SigningCertURL)) return false;

    const stringToSign = buildStringToSign(msg);
    if (!stringToSign) return false;

    const algo = msg.SignatureVersion === "2" ? "RSA-SHA256" : "RSA-SHA1";
    const pem = await fetchCert(msg.SigningCertURL);
    const verifier = crypto.createVerify(algo);
    verifier.update(stringToSign, "utf8");
    return verifier.verify(pem, msg.Signature, "base64");
  } catch (err) {
    console.warn("[sns-signature] verification error:", err);
    return false;
  }
}
