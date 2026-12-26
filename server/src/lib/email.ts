import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import nodemailer, { Transporter } from "nodemailer";
import { prisma } from "./prisma";

// ─── TRANSPORT ──────────────────────────────────────────────
// SMTP when SMTP_HOST is set (the demo deployment: Brevo, Resend, Mailgun…,
// usually the same account Supabase Auth sends its codes through). Otherwise
// AWS SES, as before. The from-address must be a verified sender/domain on
// whichever provider is used.
const SMTP_HOST = process.env.SMTP_HOST?.trim() || undefined;

let sesClient: SESClient | null = null;
let smtpTransport: Transporter | null = null;

function getSmtpTransport(): Transporter {
  if (!smtpTransport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    smtpTransport = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465, // 587 upgrades with STARTTLS
      requireTLS: port !== 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return smtpTransport;
}

function getSesClient(): SESClient {
  if (!sesClient) sesClient = new SESClient({ region: process.env.AWS_REGION });
  return sesClient;
}

// Cache suppressed addresses for 60s — bounce list rarely changes and we send
// dozens of emails per request burst. The DB lookup adds latency we don't need.
let suppressionCache: { set: Set<string>; expiresAt: number } | null = null;
async function isSuppressed(email: string): Promise<boolean> {
  const now = Date.now();
  if (!suppressionCache || suppressionCache.expiresAt < now) {
    const rows = await prisma.emailSuppression.findMany({ select: { email: true } });
    suppressionCache = {
      set: new Set(rows.map((r) => r.email.toLowerCase())),
      expiresAt: now + 60_000,
    };
  }
  return suppressionCache.set.has(email.toLowerCase());
}

export function invalidateSuppressionCache(): void {
  suppressionCache = null;
}

// The from-address MUST be an SES-verified identity on the live domain
// (havyn.homes). Set SES_FROM_EMAIL in the environment; the default below is a
// safe fallback on the correct TLD (the old default pointed at the stale
// havyn.ng domain, which SES would reject → every welcome/notification email
// silently failed).
const FROM_EMAIL = process.env.SES_FROM_EMAIL || "noreply@havyn.homes";
// SES configuration set (optional): attaches every send to an event
// destination so bounces/complaints/deliveries are tracked per-stream in
// CloudWatch + SNS. Create one in SES (e.g. "havyn-transactional") and set
// SES_CONFIGURATION_SET; sends work fine without it.
const SES_CONFIGURATION_SET = process.env.SES_CONFIGURATION_SET || undefined;
const APP_NAME = "Havyn";
const APP_URL = process.env.APP_URL || "https://havyn.homes";
// Admin-facing links (support SLA alerts, etc.) point at the admin frontend,
// which lives on its own subdomain. Falls back to APP_URL — the client
// middleware redirects /admin/* from the app host to the admin host.
const ADMIN_APP_URL = process.env.ADMIN_APP_URL || APP_URL;

interface EmailParams {
  to: string;
  subject: string;
  html: string;
}

// HTML-escape a value for safe interpolation into email bodies. Callers of
// the sendXxx helpers never hand-craft HTML, they supply plain text fields,
// so any string we receive from the caller is escaped automatically via
// escapeParams() below. Numbers and nulls pass through untouched.
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Deep-escape every string field in a params object so templates can safely
// inline them without remembering to escape each one.
export function escapeParams<T extends Record<string, any>>(params: T): T {
  const out: any = Array.isArray(params) ? [] : {};
  for (const key of Object.keys(params)) {
    const v = params[key];
    if (typeof v === "string") out[key] = escapeHtml(v);
    else if (v && typeof v === "object") out[key] = escapeParams(v);
    else out[key] = v;
  }
  return out;
}

async function sendEmail({ to, subject, html }: EmailParams): Promise<void> {
  // Drop sends to suppressed addresses (hard bounces / complaints / manual).
  // Sending to a known-bad address risks SES revoking our production access.
  if (await isSuppressed(to)) {
    console.warn(`[email] suppressed: ${to} — skipping send "${subject}"`);
    return;
  }

  if (SMTP_HOST) {
    await getSmtpTransport().sendMail({
      from: `${APP_NAME} <${FROM_EMAIL}>`,
      to,
      subject,
      html: wrapInLayout(html),
    });
    return;
  }

  const command = new SendEmailCommand({
    Source: `${APP_NAME} <${FROM_EMAIL}>`,
    Destination: { ToAddresses: [to] },
    ...(SES_CONFIGURATION_SET ? { ConfigurationSetName: SES_CONFIGURATION_SET } : {}),
    Message: {
      Subject: { Data: subject, Charset: "UTF-8" },
      Body: {
        Html: { Data: wrapInLayout(html), Charset: "UTF-8" },
      },
    },
  });

  await getSesClient().send(command);
}

function wrapInLayout(content: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f4f4f5; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; overflow: hidden; margin-top: 24px; margin-bottom: 24px; }
    .header { background: #1a1a2e; padding: 24px 32px; text-align: center; }
    .header h1 { color: #ffffff; font-size: 24px; margin: 0; font-weight: 700; }
    .body { padding: 32px; color: #27272a; line-height: 1.6; }
    .body h2 { font-size: 20px; margin: 0 0 16px; color: #18181b; }
    .body p { margin: 0 0 12px; font-size: 15px; }
    .detail-row { display: flex; padding: 8px 0; border-bottom: 1px solid #f4f4f5; font-size: 14px; }
    .detail-label { color: #71717a; min-width: 140px; }
    .detail-value { color: #18181b; font-weight: 500; }
    .btn { display: inline-block; background: #4f46e5; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 15px; margin: 16px 0; }
    .footer { padding: 24px 32px; text-align: center; color: #a1a1aa; font-size: 12px; border-top: 1px solid #f4f4f5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${APP_NAME}</h1>
    </div>
    <div class="body">
      ${content}
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} ${APP_NAME}. All rights reserved.</p>
      <p>Lagos, Nigeria</p>
    </div>
  </div>
</body>
</html>`;
}

function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString()}`;
}

// ── Onboarding Emails ──

export async function sendWelcomeEmail(params: {
  email: string;
  name: string;
  userType: "tenant" | "manager" | "landlord";
}): Promise<void> {
  params = escapeParams(params) as typeof params;

  // Role-tailored next steps + primary CTA.
  const config = {
    tenant: {
      intro: "Welcome to Havyn — the easier way to find and rent your next home in Nigeria.",
      steps: [
        "Browse verified listings and save your favourites",
        "Complete your profile and ID verification to apply faster",
        "Apply, pay and sign your lease entirely online",
      ],
      ctaLabel: "Find Your Home",
      ctaUrl: `${APP_URL}/search`,
    },
    manager: {
      intro: "Welcome to Havyn — your platform for listing, leasing and managing properties.",
      steps: [
        "Add your first property and upload its ownership/authority document",
        "Complete agent verification to build trust with tenants",
        "Manage applications, leases and payouts from one dashboard",
      ],
      ctaLabel: "List a Property",
      ctaUrl: `${APP_URL}/managers/newproperty`,
    },
    landlord: {
      intro: "Welcome to Havyn — list your property and let us handle the rest.",
      steps: [
        "Add your property and verify ownership to go live",
        "Complete your profile and payout details to receive rent",
        "Track applications, leases and earnings in real time",
      ],
      ctaLabel: "Get Started",
      ctaUrl: `${APP_URL}/landlords/properties`,
    },
  }[params.userType];

  await sendEmail({
    to: params.email,
    subject: `Welcome to ${APP_NAME}, ${params.name}!`,
    html: `
      <h2>Welcome aboard, ${params.name}! 🎉</h2>
      <p>${config.intro}</p>
      <p>Here's how to get started:</p>
      ${config.steps
        .map(
          (s, i) =>
            `<div class="detail-row"><span class="detail-label">Step ${i + 1}</span><span class="detail-value">${s}</span></div>`
        )
        .join("")}
      <a href="${config.ctaUrl}" class="btn">${config.ctaLabel}</a>
      <p style="font-size:13px;color:#71717a;margin-top:24px">Need a hand? Just reply to this email or reach us from the Support section in your dashboard.</p>
    `,
  });
}

// ── Application Emails ──

export async function sendApplicationConfirmation(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  propertyAddress: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Application Submitted — ${params.propertyName}`,
    html: `
      <h2>Application Received!</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your application for <strong>${params.propertyName}</strong> has been submitted successfully.</p>
      <div class="detail-row"><span class="detail-label">Property</span><span class="detail-value">${params.propertyName}</span></div>
      <div class="detail-row"><span class="detail-label">Location</span><span class="detail-value">${params.propertyAddress}</span></div>
      <p>The property manager will review your application and get back to you. You can track the status in your dashboard.</p>
      <a href="${APP_URL}/tenants/applications" class="btn">View Application</a>
    `,
  });
}

export async function sendNewApplicationNotification(params: {
  managerEmail: string;
  managerName: string;
  tenantName: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.managerEmail,
    subject: `New Application — ${params.propertyName}`,
    html: `
      <h2>New Application Received</h2>
      <p>Hi ${params.managerName},</p>
      <p><strong>${params.tenantName}</strong> has submitted an application for <strong>${params.propertyName}</strong>.</p>
      <p>Review the application details in your dashboard.</p>
      <a href="${APP_URL}/managers/applications" class="btn">Review Application</a>
    `,
  });
}

export async function sendApplicationStatusUpdate(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  status: "Approved" | "Denied";
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  const isApproved = params.status === "Approved";
  await sendEmail({
    to: params.tenantEmail,
    subject: `Application ${params.status} — ${params.propertyName}`,
    html: `
      <h2>Application ${params.status}</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your application for <strong>${params.propertyName}</strong> has been <strong>${params.status.toLowerCase()}</strong>.</p>
      ${
        isApproved
          ? `<p>Congratulations! The property manager will reach out with next steps regarding your lease agreement.</p>
             <a href="${APP_URL}/tenants/applications" class="btn">View Details</a>`
          : `<p>Unfortunately, your application was not approved this time. You can continue searching for other properties.</p>
             <a href="${APP_URL}/search" class="btn">Browse Properties</a>`
      }
    `,
  });
}

// ── Payment Emails ──

export async function sendPaymentReceipt(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  amount: number;
  paymentDate: string;
  reference: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Payment Receipt — ${formatNaira(params.amount)}`,
    html: `
      <h2>Payment Confirmed</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your payment has been received successfully.</p>
      <div class="detail-row"><span class="detail-label">Property</span><span class="detail-value">${params.propertyName}</span></div>
      <div class="detail-row"><span class="detail-label">Amount</span><span class="detail-value">${formatNaira(params.amount)}</span></div>
      <div class="detail-row"><span class="detail-label">Date</span><span class="detail-value">${params.paymentDate}</span></div>
      <div class="detail-row"><span class="detail-label">Reference</span><span class="detail-value">${params.reference}</span></div>
      <a href="${APP_URL}/tenants/billing" class="btn">View Billing History</a>
    `,
  });
}

// ── Lease Emails ──

export async function sendLeaseCreatedNotification(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  startDate: string;
  endDate: string;
  rent: number;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Lease Created — ${params.propertyName}`,
    html: `
      <h2>Your Lease is Ready</h2>
      <p>Hi ${params.tenantName},</p>
      <p>A lease has been created for <strong>${params.propertyName}</strong>.</p>
      <div class="detail-row"><span class="detail-label">Property</span><span class="detail-value">${params.propertyName}</span></div>
      <div class="detail-row"><span class="detail-label">Start Date</span><span class="detail-value">${params.startDate}</span></div>
      <div class="detail-row"><span class="detail-label">End Date</span><span class="detail-value">${params.endDate}</span></div>
      <div class="detail-row"><span class="detail-label">Monthly Rent</span><span class="detail-value">${formatNaira(params.rent)}</span></div>
      <a href="${APP_URL}/tenants/leases" class="btn">View Lease</a>
    `,
  });
}

// ── Move-In Invoice & Payment Emails ──

export async function sendMoveInInvoiceNotification(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  rentAmount: number;
  agencyFee: number | null;
  legalFee: number | null;
  serviceFee: number | null;
  securityDeposit: number | null;
  totalAmount: number;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Move-In Invoice — ${params.propertyName}`,
    html: `
      <h2>Your Move-In Invoice</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your application fee has been confirmed. Here is your move-in invoice for <strong>${params.propertyName}</strong>.</p>
      <div class="detail-row"><span class="detail-label">Rent</span><span class="detail-value">${formatNaira(params.rentAmount)}</span></div>
      ${params.agencyFee ? `<div class="detail-row"><span class="detail-label">Agency Fee</span><span class="detail-value">${formatNaira(params.agencyFee)}</span></div>` : ""}
      ${params.legalFee ? `<div class="detail-row"><span class="detail-label">Legal Fee</span><span class="detail-value">${formatNaira(params.legalFee)}</span></div>` : ""}
      ${params.serviceFee ? `<div class="detail-row"><span class="detail-label">Service Charge</span><span class="detail-value">${formatNaira(params.serviceFee)}</span></div>` : ""}
      ${params.securityDeposit ? `<div class="detail-row"><span class="detail-label">Security Deposit</span><span class="detail-value">${formatNaira(params.securityDeposit)}</span></div>` : ""}
      <div class="detail-row"><span class="detail-label"><strong>Total</strong></span><span class="detail-value"><strong>${formatNaira(params.totalAmount)}</strong></span></div>
      <p>Please pay this invoice to proceed with your lease.</p>
      <a href="${APP_URL}/tenants/invoices" class="btn">Pay Invoice</a>
    `,
  });
}

export async function sendMoveInPaymentReceipt(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  totalAmount: number;
  reference: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Move-In Payment Confirmed — ${params.propertyName}`,
    html: `
      <h2>Move-In Payment Received</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your move-in payment of <strong>${formatNaira(params.totalAmount)}</strong> for <strong>${params.propertyName}</strong> has been confirmed.</p>
      <div class="detail-row"><span class="detail-label">Amount</span><span class="detail-value">${formatNaira(params.totalAmount)}</span></div>
      <div class="detail-row"><span class="detail-label">Reference</span><span class="detail-value">${params.reference}</span></div>
      <p>Your lease has been created and is ready for signing. Please review and sign your lease agreement.</p>
      <a href="${APP_URL}/tenants/leases" class="btn">Sign Your Lease</a>
    `,
  });
}

export async function sendAppFeePaidManagerNotification(params: {
  managerEmail: string;
  managerName: string;
  tenantName: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.managerEmail,
    subject: `Application Fee Paid — ${params.propertyName}`,
    html: `
      <h2>Application Fee Received</h2>
      <p>Hi ${params.managerName},</p>
      <p><strong>${params.tenantName}</strong> has paid the application fee for <strong>${params.propertyName}</strong>.</p>
      <p>A move-in invoice has been generated. You will be notified once the tenant completes the move-in payment.</p>
      <a href="${APP_URL}/managers/applications" class="btn">View Applications</a>
    `,
  });
}

export async function sendLeaseReadyForSigningNotification(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  startDate: string;
  endDate: string;
  rent: number;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Lease Ready for Signing — ${params.propertyName}`,
    html: `
      <h2>Your Lease is Ready for Signing</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your move-in payment is confirmed and your lease for <strong>${params.propertyName}</strong> is now ready for your signature.</p>
      <div class="detail-row"><span class="detail-label">Property</span><span class="detail-value">${params.propertyName}</span></div>
      <div class="detail-row"><span class="detail-label">Start Date</span><span class="detail-value">${params.startDate}</span></div>
      <div class="detail-row"><span class="detail-label">End Date</span><span class="detail-value">${params.endDate}</span></div>
      <div class="detail-row"><span class="detail-label">Monthly Rent</span><span class="detail-value">${formatNaira(params.rent)}</span></div>
      <p>Please review and sign the lease to continue.</p>
      <a href="${APP_URL}/tenants/leases" class="btn">Review & Sign Lease</a>
    `,
  });
}

export async function sendLeaseTenantSignedNotification(params: {
  managerEmail: string;
  managerName: string;
  tenantName: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.managerEmail,
    subject: `Lease Signed by Tenant — ${params.propertyName}`,
    html: `
      <h2>Tenant Has Signed the Lease</h2>
      <p>Hi ${params.managerName},</p>
      <p><strong>${params.tenantName}</strong> has signed the lease for <strong>${params.propertyName}</strong>.</p>
      <p>Please review the lease and co-sign to activate it.</p>
      <a href="${APP_URL}/managers/leases" class="btn">Review & Co-Sign</a>
    `,
  });
}

export async function sendLeaseActivatedNotification(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Lease Activated — ${params.propertyName}`,
    html: `
      <h2>Your Lease is Now Active!</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Great news — the manager has co-signed your lease for <strong>${params.propertyName}</strong>. Your lease is now fully active.</p>
      <p>You can view your lease details, payment schedule, and download the lease agreement from your dashboard.</p>
      <a href="${APP_URL}/tenants/leases" class="btn">View Your Lease</a>
    `,
  });
}

export async function sendLeaseActivatedManagerConfirmation(params: {
  managerEmail: string;
  managerName: string;
  tenantName: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.managerEmail,
    subject: `Lease Activated — ${params.propertyName}`,
    html: `
      <h2>Lease Activated</h2>
      <p>Hi ${params.managerName},</p>
      <p>The lease for <strong>${params.propertyName}</strong> with <strong>${params.tenantName}</strong> is now fully active.</p>
      <a href="${APP_URL}/managers/leases" class="btn">View Lease</a>
    `,
  });
}

export async function sendDepositHeldNotification(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  amount: number;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Security Deposit Held — ${params.propertyName}`,
    html: `
      <h2>Security Deposit Secured</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your security deposit of <strong>${formatNaira(params.amount)}</strong> for <strong>${params.propertyName}</strong> is now held in escrow by Havyn.</p>
      <p>This deposit will be returned to you at the end of your lease, minus any deductions for damages if applicable.</p>
      <a href="${APP_URL}/tenants/billing" class="btn">View Billing</a>
    `,
  });
}

export async function sendPaymentReceivedManagerNotification(params: {
  managerEmail: string;
  managerName: string;
  tenantName: string;
  propertyName: string;
  amount: number;
  paymentDate: string;
  reference: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.managerEmail,
    subject: `Rent Payment Received — ${params.propertyName}`,
    html: `
      <h2>Rent Payment Received</h2>
      <p>Hi ${params.managerName},</p>
      <p><strong>${params.tenantName}</strong> has made a payment for <strong>${params.propertyName}</strong>.</p>
      <div class="detail-row"><span class="detail-label">Amount</span><span class="detail-value">${formatNaira(params.amount)}</span></div>
      <div class="detail-row"><span class="detail-label">Date</span><span class="detail-value">${params.paymentDate}</span></div>
      <div class="detail-row"><span class="detail-label">Reference</span><span class="detail-value">${params.reference}</span></div>
      <a href="${APP_URL}/managers/billing" class="btn">View Payments</a>
    `,
  });
}

export async function sendLeaseRenewalRequestNotification(params: {
  managerEmail: string;
  managerName: string;
  tenantName: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.managerEmail,
    subject: `Lease Renewal Request — ${params.propertyName}`,
    html: `
      <h2>Lease Renewal Requested</h2>
      <p>Hi ${params.managerName},</p>
      <p><strong>${params.tenantName}</strong> has requested to renew their lease for <strong>${params.propertyName}</strong>.</p>
      <p>Please review the request and respond in your dashboard.</p>
      <a href="${APP_URL}/managers/leases" class="btn">Review Request</a>
    `,
  });
}

export async function sendLeaseRenewalDecisionNotification(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  approved: boolean;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  const isApproved = params.approved;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Lease Renewal ${isApproved ? "Approved" : "Rejected"} — ${params.propertyName}`,
    html: `
      <h2>Lease Renewal ${isApproved ? "Approved" : "Rejected"}</h2>
      <p>Hi ${params.tenantName},</p>
      ${isApproved
        ? `<p>Great news — your lease renewal for <strong>${params.propertyName}</strong> has been approved! Your new lease is ready for signing.</p>
           <a href="${APP_URL}/tenants/leases" class="btn">View Lease</a>`
        : `<p>Unfortunately, your lease renewal request for <strong>${params.propertyName}</strong> was not approved.</p>
           <p>Please contact your property manager for more details or search for alternative properties.</p>
           <a href="${APP_URL}/search" class="btn">Browse Properties</a>`
      }
    `,
  });
}

// ── Maintenance Emails ──

export async function sendMaintenanceStatusUpdate(params: {
  tenantEmail: string;
  tenantName: string;
  requestTitle: string;
  status: string;
  propertyName: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Maintenance Update — ${params.requestTitle}`,
    html: `
      <h2>Maintenance Request Update</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Your maintenance request for <strong>${params.propertyName}</strong> has been updated.</p>
      <div class="detail-row"><span class="detail-label">Request</span><span class="detail-value">${params.requestTitle}</span></div>
      <div class="detail-row"><span class="detail-label">Status</span><span class="detail-value">${params.status}</span></div>
      <a href="${APP_URL}/tenants/maintenance" class="btn">View Details</a>
    `,
  });
}

export async function sendPaymentOverdueNotice(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  amount: number;
  dueDate: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.tenantEmail,
    subject: `Rent Overdue — ${params.propertyName}`,
    html: `
      <h2>Your Rent Payment is Overdue</h2>
      <p>Hi ${params.tenantName},</p>
      <p>Our records show that a rent payment for <strong>${params.propertyName}</strong> is now overdue. Please settle it as soon as possible to keep your tenancy in good standing.</p>
      <div class="detail-row"><span class="detail-label">Property</span><span class="detail-value">${params.propertyName}</span></div>
      <div class="detail-row"><span class="detail-label">Amount Due</span><span class="detail-value">${formatNaira(params.amount)}</span></div>
      <div class="detail-row"><span class="detail-label">Was Due</span><span class="detail-value">${params.dueDate}</span></div>
      <p>If you've already paid, you can ignore this message.</p>
      <a href="${APP_URL}/tenants/billing" class="btn">Pay Now</a>
    `,
  });
}

// ── Payout Emails ──

export async function sendPayoutCompletedNotification(params: {
  recipientEmail: string;
  recipientName: string;
  amount: number;
  feeType: string;
  reference?: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  const dashboardUrl = `${APP_URL}/managers/payouts`;
  await sendEmail({
    to: params.recipientEmail,
    subject: `Payout Sent — ${formatNaira(params.amount)}`,
    html: `
      <h2>Your Payout Has Been Sent</h2>
      <p>Hi ${params.recipientName},</p>
      <p>A payout of <strong>${formatNaira(params.amount)}</strong> has been transferred to your bank account.</p>
      <div class="detail-row"><span class="detail-label">Amount</span><span class="detail-value">${formatNaira(params.amount)}</span></div>
      <div class="detail-row"><span class="detail-label">Type</span><span class="detail-value">${params.feeType}</span></div>
      ${params.reference ? `<div class="detail-row"><span class="detail-label">Reference</span><span class="detail-value">${params.reference}</span></div>` : ""}
      <p>Funds typically settle within 1–2 business days depending on your bank.</p>
      <a href="${dashboardUrl}" class="btn">View Payouts</a>
    `,
  });
}

// ── Ownership / Listing Verification Emails ──

export async function sendOwnershipReviewNotification(params: {
  email: string;
  name: string;
  propertyName: string;
  approved: boolean;
  note?: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.email,
    subject: `Ownership Document ${params.approved ? "Approved" : "Rejected"} — ${params.propertyName}`,
    html: `
      <h2>Ownership ${params.approved ? "Verified ✓" : "Document Rejected"}</h2>
      <p>Hi ${params.name},</p>
      ${params.approved
        ? `<p>Your ownership/authority document for <strong>${params.propertyName}</strong> has been verified. You can now submit the listing for review to publish it.</p>
           <a href="${APP_URL}/managers/properties" class="btn">View Property</a>`
        : `<p>Unfortunately, your ownership/authority document for <strong>${params.propertyName}</strong> was rejected.</p>
           ${params.note ? `<div class="detail-row"><span class="detail-label">Reason</span><span class="detail-value">${params.note}</span></div>` : ""}
           <p>Please upload a valid document and resubmit.</p>
           <a href="${APP_URL}/managers/ownership" class="btn">Re-upload Document</a>`
      }
    `,
  });
}

// ── Messaging Emails ──

export async function sendNewMessageNotification(params: {
  recipientEmail: string;
  recipientName: string;
  senderName: string;
  preview: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.recipientEmail,
    subject: `New message from ${params.senderName}`,
    html: `
      <h2>You Have a New Message</h2>
      <p>Hi ${params.recipientName},</p>
      <p><strong>${params.senderName}</strong> sent you a message on ${APP_NAME}:</p>
      <p style="padding:12px 16px;background:#f4f4f5;border-radius:8px;color:#3f3f46;font-style:italic">"${params.preview}"</p>
      <p>Log in to read it and reply.</p>
      <a href="${APP_URL}/messages" class="btn">Open Messages</a>
    `,
  });
}

// ── Verification Emails ──

export async function sendVerificationApproved(params: {
  email: string;
  name: string;
  userType: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  const dashboardUrl = params.userType === "manager"
    ? `${APP_URL}/managers/properties`
    : `${APP_URL}/tenants/favorites`;

  await sendEmail({
    to: params.email,
    subject: "Account Verified — Welcome to Havyn!",
    html: `
      <h2>You're Verified! ✓</h2>
      <p>Hi ${params.name},</p>
      <p>Great news — your identity has been verified. You now have full access to all Havyn features.</p>
      ${params.userType === "manager"
        ? "<p>As a verified agent, your new listings will be auto-approved and you'll display a trusted badge to tenants.</p>"
        : "<p>Your verified status will be visible to property managers when you apply, boosting your credibility.</p>"
      }
      <a href="${dashboardUrl}" class="btn">Go to Dashboard</a>
    `,
  });
}

export async function sendVerificationRejected(params: {
  email: string;
  name: string;
  userType: string;
  note?: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  const settingsUrl = params.userType === "manager"
    ? `${APP_URL}/managers/settings`
    : `${APP_URL}/tenants/settings`;

  await sendEmail({
    to: params.email,
    subject: "Verification Update — Action Required",
    html: `
      <h2>Verification Update</h2>
      <p>Hi ${params.name},</p>
      <p>Unfortunately, we were unable to verify your account with the document you submitted.</p>
      ${params.note ? `<div class="detail-row"><span class="detail-label">Reason</span><span class="detail-value">${params.note}</span></div>` : ""}
      <p>You can upload a new document from your settings page and try again.</p>
      <a href="${settingsUrl}" class="btn">Upload New Document</a>
    `,
  });
}

// ── Support Ticket Emails ──

export async function sendTicketCreatedConfirmation(params: {
  email: string;
  name: string;
  ticketNumber: string;
  subject: string;
  category: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.email,
    subject: `Ticket ${params.ticketNumber} — We've Received Your Request`,
    html: `
      <h2>Support Ticket Created</h2>
      <p>Hi ${params.name},</p>
      <p>We've received your support request and a member of our team will respond shortly.</p>
      <div class="detail-row"><span class="detail-label">Ticket Number</span><span class="detail-value">${params.ticketNumber}</span></div>
      <div class="detail-row"><span class="detail-label">Subject</span><span class="detail-value">${params.subject}</span></div>
      <div class="detail-row"><span class="detail-label">Category</span><span class="detail-value">${params.category}</span></div>
      <p>You can track and reply to this ticket from your dashboard.</p>
      <a href="${APP_URL}/tenants/support" class="btn">View Ticket</a>
    `,
  });
}

export async function sendTicketNewReply(params: {
  email: string;
  name: string;
  ticketNumber: string;
  subject: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.email,
    subject: `New Reply on Ticket ${params.ticketNumber}`,
    html: `
      <h2>New Reply on Your Ticket</h2>
      <p>Hi ${params.name},</p>
      <p>There's a new reply on your support ticket <strong>${params.ticketNumber}</strong>: "${params.subject}".</p>
      <p>Log in to your dashboard to view the reply and respond.</p>
      <a href="${APP_URL}/tenants/support" class="btn">View Ticket</a>
    `,
  });
}

export async function sendTicketResolved(params: {
  email: string;
  name: string;
  ticketNumber: string;
  subject: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.email,
    subject: `Ticket ${params.ticketNumber} Resolved`,
    html: `
      <h2>Your Ticket Has Been Resolved</h2>
      <p>Hi ${params.name},</p>
      <p>Your support ticket <strong>${params.ticketNumber}</strong>: "${params.subject}" has been resolved.</p>
      <p>If you're satisfied with the resolution, we'd appreciate your feedback. You can also reopen the ticket if the issue persists.</p>
      <a href="${APP_URL}/tenants/support" class="btn">Rate & Review</a>
    `,
  });
}

export async function sendSlaWarning(params: {
  email: string;
  name: string;
  ticketNumber: string;
  subject: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  await sendEmail({
    to: params.email,
    subject: `SLA Breach Warning — Ticket ${params.ticketNumber}`,
    html: `
      <h2>SLA Breach Warning</h2>
      <p>Hi ${params.name},</p>
      <p>Ticket <strong>${params.ticketNumber}</strong>: "${params.subject}" has exceeded its SLA deadline without a first response.</p>
      <p>Please respond to this ticket immediately.</p>
      <a href="${ADMIN_APP_URL}/admin/support" class="btn">View Ticket</a>
    `,
  });
}

export async function sendVerificationExpired(params: {
  email: string;
  name: string;
  userType: string;
}): Promise<void> {
  params = escapeParams(params) as typeof params;
  const settingsUrl = params.userType === "manager"
    ? `${APP_URL}/managers/settings`
    : `${APP_URL}/tenants/settings`;

  await sendEmail({
    to: params.email,
    subject: "Verification Expired — Re-verify Your Identity",
    html: `
      <h2>Verification Expired</h2>
      <p>Hi ${params.name},</p>
      <p>Your identity verification has expired. To maintain full access to Havyn features, please re-verify your identity from your settings page.</p>
      <p>This is a routine security measure to keep the platform safe for everyone.</p>
      <a href="${settingsUrl}" class="btn">Re-verify Now</a>
    `,
  });
}

// ── Admin Invitation ──

export async function sendAdminInvitation(params: {
  toEmail: string;
  role: string;
  acceptUrl: string;
  expiresAt: Date;
}): Promise<void> {
  // The acceptUrl carries the raw invite token — never log it. Don't escape
  // the URL itself; it's our own value. Only escape the email/role for HTML.
  const safe = escapeParams({ toEmail: params.toEmail, role: params.role });
  const expiresHuman = params.expiresAt.toUTCString();
  await sendEmail({
    to: params.toEmail,
    subject: `${APP_NAME} Admin Invitation — ${params.role}`,
    html: `
      <h2>You've been invited to administer ${APP_NAME}</h2>
      <p>You've been invited to join the ${APP_NAME} admin team with the role <strong>${safe.role}</strong>.</p>
      <p>This invitation is single-use and expires at <strong>${expiresHuman}</strong>. Click below to accept and set your password.</p>
      <a href="${params.acceptUrl}" class="btn">Accept Invitation</a>
      <p style="font-size:13px;color:#71717a;margin-top:24px">If you did not expect this email, please ignore it. The link will expire automatically.</p>
    `,
  });
}
