import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

const sesClient = new SESClient({
  region: process.env.AWS_REGION,
});

const FROM_EMAIL = process.env.SES_FROM_EMAIL || "noreply@havyn.ng";
const APP_NAME = "Havyn";
const APP_URL = process.env.APP_URL || "https://havyn.ng";

interface EmailParams {
  to: string;
  subject: string;
  html: string;
}

async function sendEmail({ to, subject, html }: EmailParams): Promise<void> {
  const command = new SendEmailCommand({
    Source: `${APP_NAME} <${FROM_EMAIL}>`,
    Destination: { ToAddresses: [to] },
    Message: {
      Subject: { Data: subject, Charset: "UTF-8" },
      Body: {
        Html: { Data: wrapInLayout(html), Charset: "UTF-8" },
      },
    },
  });

  await sesClient.send(command);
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

// ── Application Emails ──

export async function sendApplicationConfirmation(params: {
  tenantEmail: string;
  tenantName: string;
  propertyName: string;
  propertyAddress: string;
}): Promise<void> {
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

// ── Maintenance Emails ──

export async function sendMaintenanceStatusUpdate(params: {
  tenantEmail: string;
  tenantName: string;
  requestTitle: string;
  status: string;
  propertyName: string;
}): Promise<void> {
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

// ── Verification Emails ──

export async function sendVerificationApproved(params: {
  email: string;
  name: string;
  userType: string;
}): Promise<void> {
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

export async function sendVerificationExpired(params: {
  email: string;
  name: string;
  userType: string;
}): Promise<void> {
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
