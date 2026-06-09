import PDFDocument from "pdfkit";
import { Payment, Lease, Property, Tenant, Location } from "@prisma/client";

type PaymentWithRelations = Payment & {
  lease: Lease & {
    property: Property & { location: Location };
    tenant: Tenant;
  };
};

// ─── Helpers ───

const formatCurrency = (amount: number) =>
  `\u20A6${amount.toLocaleString("en-NG")}`;

const formatDate = (date: Date) =>
  new Date(date).toLocaleDateString("en-NG", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

const MARGIN = 60;
const PAGE_WIDTH = 595.28; // A4
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BRAND_COLOR = "#1a365d";
const ACCENT_COLOR = "#2d6a4f";
const MUTED_COLOR = "#6b7280";
const BORDER_COLOR = "#d1d5db";
const LIGHT_BG = "#f8fafc";

function drawHorizontalRule(doc: PDFKit.PDFDocument, color = BORDER_COLOR) {
  doc.moveTo(MARGIN, doc.y).lineTo(PAGE_WIDTH - MARGIN, doc.y).strokeColor(color).lineWidth(0.5).stroke();
  doc.moveDown(0.5);
}

function drawDetailRow(doc: PDFKit.PDFDocument, label: string, value: string) {
  const rowY = doc.y;
  const rowHeight = 28;

  // Alternate background
  doc.rect(MARGIN, rowY, CONTENT_WIDTH, rowHeight).fill(LIGHT_BG).strokeColor(BORDER_COLOR).stroke();

  doc.fontSize(9).font("Helvetica").fillColor(MUTED_COLOR)
    .text(label, MARGIN + 14, rowY + 8, { width: 160 });
  doc.fontSize(9).font("Helvetica-Bold").fillColor("#1f2937")
    .text(value, MARGIN + 180, rowY + 8, { width: CONTENT_WIDTH - 194, align: "right" });

  doc.y = rowY + rowHeight;
}

// ─── Main Generator ───

export async function generateReceiptPdf(payment: PaymentWithRelations): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      info: {
        Title: `Payment Receipt - ${payment.reference || payment.id}`,
        Author: "Havyn",
        Subject: "Payment Receipt",
      },
    });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { lease } = payment;
    const { property, tenant } = lease;
    const location = property.location;

    // ═══════════════════════════════════════════════════════════════
    // HEADER
    // ═══════════════════════════════════════════════════════════════

    // Top accent bar
    doc.rect(0, 0, PAGE_WIDTH, 6).fill(BRAND_COLOR);

    doc.moveDown(1.5);

    // Title block
    doc.fontSize(28).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("HAVYN", { align: "center" });
    doc.moveDown(0.2);
    doc.fontSize(9).font("Helvetica").fillColor(MUTED_COLOR).text("Nigeria's Trusted Rental Platform", { align: "center" });
    doc.moveDown(1);

    // Receipt title
    doc.fontSize(18).font("Helvetica-Bold").fillColor("#1f2937").text("PAYMENT RECEIPT", { align: "center" });
    doc.moveDown(0.4);

    // Status badge
    const isPaid = payment.paymentStatus === "Paid";
    const statusText = isPaid ? "PAID" : payment.paymentStatus.toUpperCase();
    const statusColor = isPaid ? ACCENT_COLOR : "#dc2626";
    const badgeWidth = 100;
    const badgeX = (PAGE_WIDTH - badgeWidth) / 2;
    doc.rect(badgeX, doc.y, badgeWidth, 24).fill(statusColor);
    doc.fontSize(10).font("Helvetica-Bold").fillColor("#ffffff")
      .text(statusText, badgeX, doc.y - 24 + 7, { width: badgeWidth, align: "center" });
    doc.y += 8;
    doc.moveDown(1);

    // Reference bar
    const refY = doc.y;
    doc.rect(MARGIN, refY, CONTENT_WIDTH, 32).fill(LIGHT_BG).strokeColor(BORDER_COLOR).stroke();
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR)
      .text(`Receipt No: ${payment.reference || `RCT-${String(payment.id).padStart(6, "0")}`}`, MARGIN + 12, refY + 10)
      .text(`Date: ${payment.paymentDate ? formatDate(payment.paymentDate) : "N/A"}`, MARGIN + 12, refY + 10, { width: CONTENT_WIDTH - 24, align: "right" });
    doc.y = refY + 44;

    // ═══════════════════════════════════════════════════════════════
    // TENANT DETAILS
    // ═══════════════════════════════════════════════════════════════

    doc.fontSize(11).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("TENANT DETAILS");
    doc.moveDown(0.3);
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 100, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
    doc.moveDown(0.5);
    doc.lineWidth(0.5);

    drawDetailRow(doc, "Name", tenant.name);
    drawDetailRow(doc, "Email", tenant.email);
    drawDetailRow(doc, "Phone", tenant.phoneNumber);
    doc.moveDown(0.8);

    // ═══════════════════════════════════════════════════════════════
    // PROPERTY DETAILS
    // ═══════════════════════════════════════════════════════════════

    doc.fontSize(11).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("PROPERTY DETAILS");
    doc.moveDown(0.3);
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 100, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
    doc.moveDown(0.5);
    doc.lineWidth(0.5);

    drawDetailRow(doc, "Property", property.name);
    drawDetailRow(doc, "Address", `${location.address}, ${location.city}, ${location.state}`);
    if (lease.unitNumber) drawDetailRow(doc, "Unit", lease.unitNumber);
    doc.moveDown(0.8);

    // ═══════════════════════════════════════════════════════════════
    // PAYMENT DETAILS
    // ═══════════════════════════════════════════════════════════════

    doc.fontSize(11).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("PAYMENT DETAILS");
    doc.moveDown(0.3);
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 100, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
    doc.moveDown(0.5);
    doc.lineWidth(0.5);

    drawDetailRow(doc, "Amount Due", formatCurrency(payment.amountDue));
    drawDetailRow(doc, "Amount Paid", formatCurrency(payment.amountPaid));
    if (payment.amountPaid < payment.amountDue) {
      drawDetailRow(doc, "Balance", formatCurrency(payment.amountDue - payment.amountPaid));
    }
    drawDetailRow(doc, "Due Date", formatDate(payment.dueDate));
    if (payment.paymentDate) drawDetailRow(doc, "Payment Date", formatDate(payment.paymentDate));
    if (payment.paymentMethod) drawDetailRow(doc, "Payment Method", payment.paymentMethod);
    drawDetailRow(doc, "Reference", payment.reference || "N/A");
    drawDetailRow(doc, "Lease Period", `${formatDate(lease.startDate)} — ${formatDate(lease.endDate)}`);

    doc.moveDown(1.5);

    // ═══════════════════════════════════════════════════════════════
    // TOTAL BOX
    // ═══════════════════════════════════════════════════════════════

    const totalBoxY = doc.y;
    doc.rect(MARGIN, totalBoxY, CONTENT_WIDTH, 44).fill(BRAND_COLOR);
    doc.fontSize(12).font("Helvetica-Bold").fillColor("#ffffff")
      .text("TOTAL PAID", MARGIN + 14, totalBoxY + 14);
    doc.fontSize(16).font("Helvetica-Bold").fillColor("#ffffff")
      .text(formatCurrency(payment.amountPaid), MARGIN + 14, totalBoxY + 14, { width: CONTENT_WIDTH - 28, align: "right" });

    doc.y = totalBoxY + 56;
    doc.moveDown(1);

    // ═══════════════════════════════════════════════════════════════
    // FOOTER NOTE
    // ═══════════════════════════════════════════════════════════════

    drawHorizontalRule(doc);
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR)
      .text("This is a computer-generated receipt and does not require a signature.", { align: "center" });
    doc.moveDown(0.3);
    doc.text("For questions about this payment, please contact support through the Havyn platform.", { align: "center" });

    // Bottom accent bar
    doc.rect(0, 836, PAGE_WIDTH, 6).fill(BRAND_COLOR);

    // Page footer
    doc.fontSize(7).font("Helvetica").fillColor(MUTED_COLOR)
      .text("Generated by Havyn  |  Confidential", MARGIN, 822, { width: CONTENT_WIDTH, align: "center" });

    doc.end();
  });
}

// ─── Generic receipt ───
// Used for money events that aren't a recurring Payment row — e.g. the
// application fee and the move-in invoice — so every collected payment has an
// issuable receipt (closes the "no evidence of payment" gap).

export interface GenericReceiptInput {
  receiptTitle: string; // e.g. "APPLICATION FEE RECEIPT"
  reference: string;
  date: Date;
  status: string;
  payerName: string;
  payerEmail: string;
  propertyName?: string;
  propertyAddress?: string;
  lineItems: { label: string; amount: number }[];
  total: number;
}

export async function generateGenericReceiptPdf(
  input: GenericReceiptInput
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      info: { Title: `${input.receiptTitle} - ${input.reference}`, Author: "Havyn", Subject: input.receiptTitle },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.rect(0, 0, PAGE_WIDTH, 6).fill(BRAND_COLOR);
    doc.moveDown(1.5);
    doc.fontSize(28).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("HAVYN", { align: "center" });
    doc.moveDown(0.2);
    doc.fontSize(9).font("Helvetica").fillColor(MUTED_COLOR).text("Nigeria's Trusted Rental Platform", { align: "center" });
    doc.moveDown(1);
    doc.fontSize(18).font("Helvetica-Bold").fillColor("#1f2937").text(input.receiptTitle, { align: "center" });
    doc.moveDown(0.4);

    const isPaid = input.status.toLowerCase() === "paid";
    const badgeWidth = 100;
    const badgeX = (PAGE_WIDTH - badgeWidth) / 2;
    doc.rect(badgeX, doc.y, badgeWidth, 24).fill(isPaid ? ACCENT_COLOR : "#dc2626");
    doc.fontSize(10).font("Helvetica-Bold").fillColor("#ffffff")
      .text(input.status.toUpperCase(), badgeX, doc.y - 24 + 7, { width: badgeWidth, align: "center" });
    doc.y += 8;
    doc.moveDown(1);

    const refY = doc.y;
    doc.rect(MARGIN, refY, CONTENT_WIDTH, 32).fill(LIGHT_BG).strokeColor(BORDER_COLOR).stroke();
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR)
      .text(`Receipt No: ${input.reference}`, MARGIN + 12, refY + 10)
      .text(`Date: ${formatDate(input.date)}`, MARGIN + 12, refY + 10, { width: CONTENT_WIDTH - 24, align: "right" });
    doc.y = refY + 44;

    doc.fontSize(11).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("PAID BY");
    doc.moveDown(0.3);
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 100, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
    doc.moveDown(0.5);
    doc.lineWidth(0.5);
    drawDetailRow(doc, "Name", input.payerName);
    drawDetailRow(doc, "Email", input.payerEmail);
    if (input.propertyName) drawDetailRow(doc, "Property", input.propertyName);
    if (input.propertyAddress) drawDetailRow(doc, "Address", input.propertyAddress);
    doc.moveDown(0.8);

    doc.fontSize(11).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("PAYMENT DETAILS");
    doc.moveDown(0.3);
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 100, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
    doc.moveDown(0.5);
    doc.lineWidth(0.5);
    for (const li of input.lineItems) {
      if (li.amount > 0) drawDetailRow(doc, li.label, formatCurrency(li.amount));
    }
    doc.moveDown(1.5);

    const totalBoxY = doc.y;
    doc.rect(MARGIN, totalBoxY, CONTENT_WIDTH, 44).fill(BRAND_COLOR);
    doc.fontSize(12).font("Helvetica-Bold").fillColor("#ffffff").text("TOTAL PAID", MARGIN + 14, totalBoxY + 14);
    doc.fontSize(16).font("Helvetica-Bold").fillColor("#ffffff")
      .text(formatCurrency(input.total), MARGIN + 14, totalBoxY + 14, { width: CONTENT_WIDTH - 28, align: "right" });
    doc.y = totalBoxY + 56;
    doc.moveDown(1);

    drawHorizontalRule(doc);
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR)
      .text("This is a computer-generated receipt and does not require a signature.", { align: "center" });
    doc.rect(0, 836, PAGE_WIDTH, 6).fill(BRAND_COLOR);
    doc.fontSize(7).font("Helvetica").fillColor(MUTED_COLOR)
      .text("Generated by Havyn  |  Confidential", MARGIN, 822, { width: CONTENT_WIDTH, align: "center" });
    doc.end();
  });
}
