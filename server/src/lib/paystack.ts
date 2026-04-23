import axios from "axios";
import crypto from "crypto";

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY!;
const PAYSTACK_BASE_URL = "https://api.paystack.co";

const paystackApi = axios.create({
  baseURL: PAYSTACK_BASE_URL,
  headers: {
    Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
    "Content-Type": "application/json",
  },
});

export interface PaystackInitResponse {
  status: boolean;
  message: string;
  data: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

export interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data: {
    id: number;
    status: "success" | "failed" | "abandoned";
    reference: string;
    amount: number; // in kobo
    currency: string;
    channel: string;
    paid_at: string;
    customer: {
      email: string;
    };
    metadata: Record<string, any>;
  };
}

export async function initializeTransaction(params: {
  email: string;
  amount: number; // in Naira — will be converted to kobo
  reference: string;
  callback_url: string;
  metadata?: Record<string, any>;
}): Promise<PaystackInitResponse> {
  const { data } = await paystackApi.post("/transaction/initialize", {
    email: params.email,
    amount: Math.round(params.amount * 100), // Convert Naira to kobo
    reference: params.reference,
    callback_url: params.callback_url,
    metadata: params.metadata,
  });
  return data;
}

export async function verifyTransaction(
  reference: string
): Promise<PaystackVerifyResponse> {
  const { data } = await paystackApi.get(
    `/transaction/verify/${encodeURIComponent(reference)}`
  );
  return data;
}

export function validateWebhookSignature(
  body: string | Buffer,
  signature: string | undefined
): boolean {
  if (!signature || typeof signature !== "string") return false;
  const computed = crypto
    .createHmac("sha512", PAYSTACK_SECRET_KEY)
    .update(body)
    .digest("hex");
  // Both operands must be the same byte length for timingSafeEqual.
  const sigBuf = Buffer.from(signature, "hex");
  const compBuf = Buffer.from(computed, "hex");
  if (sigBuf.length !== compBuf.length) return false;
  try {
    return crypto.timingSafeEqual(sigBuf, compBuf);
  } catch {
    return false;
  }
}

// ─── Subscription helpers ──────────────────────────────────

export async function createPaystackSubscription(params: {
  customer: string; // customer email or code
  plan: string; // plan code
  start_date?: string;
}): Promise<any> {
  const { data } = await paystackApi.post("/subscription", params);
  return data;
}

export async function disablePaystackSubscription(params: {
  code: string;
  token: string;
}): Promise<any> {
  const { data } = await paystackApi.post("/subscription/disable", params);
  return data;
}

export async function getPaystackSubscription(
  idOrCode: string
): Promise<any> {
  const { data } = await paystackApi.get(
    `/subscription/${encodeURIComponent(idOrCode)}`
  );
  return data;
}

export async function getPaystackCustomer(
  emailOrCode: string
): Promise<any> {
  const { data } = await paystackApi.get(
    `/customer/${encodeURIComponent(emailOrCode)}`
  );
  return data;
}

export async function createPaystackCustomer(params: {
  email: string;
  first_name?: string;
  last_name?: string;
}): Promise<any> {
  const { data } = await paystackApi.post("/customer", params);
  return data;
}

// ─── Subaccount helpers ───────────────────────────────────

export async function createSubaccount(params: {
  business_name: string;
  bank_code: string;
  account_number: string;
  percentage_charge: number;
}): Promise<any> {
  const { data } = await paystackApi.post("/subaccount", params);
  return data;
}

export async function updateSubaccount(
  idOrCode: string,
  params: Record<string, any>
): Promise<any> {
  const { data } = await paystackApi.put(
    `/subaccount/${encodeURIComponent(idOrCode)}`,
    params
  );
  return data;
}

// ─── Transfer helpers ─────────────────────────────────────

export async function createTransferRecipient(params: {
  type: string;
  name: string;
  account_number: string;
  bank_code: string;
  currency?: string;
}): Promise<any> {
  const { data } = await paystackApi.post("/transferrecipient", {
    ...params,
    currency: params.currency || "NGN",
  });
  return data;
}

export async function initiateTransfer(params: {
  amount: number; // in kobo
  recipient: string; // recipient code
  reason?: string;
  reference?: string;
}): Promise<any> {
  const { data } = await paystackApi.post("/transfer", {
    source: "balance",
    ...params,
  });
  return data;
}

// ─── Split Payment helpers ────────────────────────────────

export async function createSplitGroup(params: {
  name: string;
  type: "percentage" | "flat";
  currency: string;
  subaccounts: Array<{ subaccount: string; share: number }>;
  bearer_type: string;
  bearer_subaccount?: string;
}): Promise<any> {
  const { data } = await paystackApi.post("/split", params);
  return data;
}

export async function updateSplitGroup(
  idOrCode: string,
  params: Record<string, any>
): Promise<any> {
  const { data } = await paystackApi.put(
    `/split/${encodeURIComponent(idOrCode)}`,
    params
  );
  return data;
}

// ─── Bank helpers ─────────────────────────────────────────

export async function listBanks(): Promise<any> {
  const { data } = await paystackApi.get("/bank?country=nigeria");
  return data;
}

export async function resolveAccountNumber(params: {
  account_number: string;
  bank_code: string;
}): Promise<any> {
  const { data } = await paystackApi.get(
    `/bank/resolve?account_number=${params.account_number}&bank_code=${params.bank_code}`
  );
  return data;
}

export async function initiateRefund(params: {
  transaction: string; // transaction reference
  amount?: number; // partial refund in kobo; omit for full
}): Promise<any> {
  const { data } = await paystackApi.post("/refund", params);
  return data;
}
