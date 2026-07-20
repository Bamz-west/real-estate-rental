import PDFDocument from "pdfkit";
import { Lease, Property, Tenant, Manager, Location } from "@prisma/client";
import { prisma } from "./prisma";
import { resolveLeaseClauses, ResolvedClauses } from "./leaseClauses";
import { independentAgencyFee } from "./fees";

type LeaseWithRelations = Lease & {
  property: Property & { location: Location };
  tenant: Tenant;
};

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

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
const PAGE_HEIGHT = 841.89; // A4
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
// Content must stop above the footer band (page number ~810, accent bar 836).
const CONTENT_BOTTOM = PAGE_HEIGHT - 95;
const BRAND_COLOR = "#1a365d";
const ACCENT_COLOR = "#2d6a4f";
const MUTED_COLOR = "#6b7280";
const BORDER_COLOR = "#d1d5db";
const LIGHT_BG = "#f8fafc";

// Break to a new page only when the *upcoming* block won't fit — replaces the
// scattered `if (doc.y > N) doc.addPage()` guesses that stranded headers at the
// bottom of a page and produced near-empty / blank trailing pages.
function ensureSpace(doc: PDFKit.PDFDocument, needed: number) {
  if (doc.y + needed > CONTENT_BOTTOM) doc.addPage();
}

function drawHorizontalRule(doc: PDFKit.PDFDocument, color = BORDER_COLOR) {
  doc.moveTo(MARGIN, doc.y).lineTo(PAGE_WIDTH - MARGIN, doc.y).strokeColor(color).lineWidth(0.5).stroke();
  doc.moveDown(0.5);
}

// Brand mark drawn as native vectors (mirrors client/public/havyn-icon.svg) so
// the logo renders without an external image file or SVG rasterizer.
function drawLogoMark(doc: PDFKit.PDFDocument, centerX: number, topY: number, size = 40) {
  const s = size / 160;
  const ox = centerX - size / 2;
  const X = (v: number) => ox + v * s;
  const Y = (v: number) => topY + v * s;
  const S = (v: number) => v * s;
  doc.save();
  doc.roundedRect(X(52), Y(42), S(76), S(76), S(18)).fill("#2563eb"); // blue square
  doc.roundedRect(X(32), Y(76), S(44), S(44), S(11)).fill("#1a365d"); // navy square
  doc.rect(X(50), Y(76), S(4), S(44)).fill("#ffffff"); // door bar
  doc.circle(X(106), Y(64), S(5)).fill("#ffffff"); // window dot
  doc.restore();
}

function drawSectionHeader(doc: PDFKit.PDFDocument, number: number, title: string) {
  // Never strand a header at the very bottom: reserve room for the header plus
  // at least one following line.
  ensureSpace(doc, 50);
  doc.x = MARGIN;
  doc.moveDown(0.5);
  doc.fontSize(12).font("Helvetica-Bold").fillColor(BRAND_COLOR)
    .text(`${number}. ${title.toUpperCase()}`, MARGIN, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.3);
  doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 120, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
  doc.moveDown(0.6);
  doc.fillColor("#000000").lineWidth(0.5);
  doc.x = MARGIN;
}

function drawInfoRow(doc: PDFKit.PDFDocument, label: string, value: string, x = MARGIN) {
  doc.x = x;
  doc.fontSize(9).font("Helvetica-Bold").fillColor(MUTED_COLOR).text(label, x, doc.y, { continued: true });
  doc.font("Helvetica").fillColor("#1f2937").text(`  ${value}`);
  doc.moveDown(0.15);
  doc.x = MARGIN;
}

// A numbered clause: label in the gutter, body wrapped beside it, kept together
// on one page.
function drawClause(doc: PDFKit.PDFDocument, label: string, text: string) {
  const indent = 30;
  const width = CONTENT_WIDTH - indent;
  doc.fontSize(9).font("Helvetica").fillColor("#374151");
  const blockHeight = doc.heightOfString(text, { width, lineGap: 2 });
  ensureSpace(doc, blockHeight + 8);
  const startY = doc.y;
  doc.font("Helvetica-Bold").fillColor(BRAND_COLOR).text(label, MARGIN, startY, { width: indent });
  doc.font("Helvetica").fillColor("#374151").text(text, MARGIN + indent, startY, { width, lineGap: 2 });
  doc.x = MARGIN;
  doc.moveDown(0.4);
}

function drawTableRow(doc: PDFKit.PDFDocument, cols: string[], widths: number[], y: number, opts?: { bold?: boolean; bg?: string }) {
  const rowHeight = 22;
  if (opts?.bg) {
    doc.rect(MARGIN, y, CONTENT_WIDTH, rowHeight).fill(opts.bg);
  }
  doc.rect(MARGIN, y, CONTENT_WIDTH, rowHeight).strokeColor(BORDER_COLOR).stroke();
  let x = MARGIN;
  cols.forEach((col, i) => {
    doc.fontSize(9).font(opts?.bold ? "Helvetica-Bold" : "Helvetica").fillColor(opts?.bold ? BRAND_COLOR : "#1f2937")
      .text(col, x + 8, y + 6, { width: widths[i] - 16, align: i === cols.length - 1 ? "right" : "left" });
    x += widths[i];
  });
  return y + rowHeight;
}

// ─── Main Generator ───

export async function generateLeasePdf(
  lease: LeaseWithRelations,
  manager: Manager
): Promise<Buffer> {
  // Resolve lawyer stamp URL: per-lease override → platform default
  let stampUrl = lease.lawyerStampUrl || null;
  if (!stampUrl) {
    const setting = await prisma.platformSetting.findUnique({ where: { key: "lawyerStampUrl" } });
    stampUrl = setting?.value || null;
  }

  // Pre-fetch signature images and stamp before generating PDF
  const [managerSigBuffer, tenantSigBuffer, stampBuffer] = await Promise.all([
    lease.managerSignatureUrl ? fetchImageBuffer(lease.managerSignatureUrl) : null,
    lease.tenantSignatureUrl ? fetchImageBuffer(lease.tenantSignatureUrl) : null,
    stampUrl ? fetchImageBuffer(stampUrl) : null,
  ]);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      bufferPages: true,
      info: {
        Title: `Lease Agreement - ${lease.property.name}`,
        Author: "Havyn",
        Subject: "Residential Tenancy Agreement",
      },
    });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { property, tenant } = lease;
    const location = property.location;
    const frequency = property.paymentFrequency || "Monthly";

    // Prefer the frozen snapshot (captured at lease creation); fall back to the
    // property's current resolved clause set for older leases without one.
    const snapshot = (lease as Lease & { clausesSnapshot?: unknown }).clausesSnapshot as
      | ResolvedClauses
      | null
      | undefined;
    const clauses: ResolvedClauses =
      snapshot && Array.isArray(snapshot.tenant) ? snapshot : resolveLeaseClauses(property);

    // ═══════════════════════════════════════════════════════════════
    // COVER / TITLE SECTION
    // ═══════════════════════════════════════════════════════════════

    // Top accent bar
    doc.rect(0, 0, PAGE_WIDTH, 6).fill(BRAND_COLOR);

    doc.moveDown(2);

    // Brand logo mark
    drawLogoMark(doc, PAGE_WIDTH / 2, doc.y, 44);
    doc.y += 52;

    // Title block (wordmark)
    doc.fontSize(28).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("HAVYN", MARGIN, doc.y, { width: CONTENT_WIDTH, align: "center" });
    doc.moveDown(0.2);
    doc.fontSize(9).font("Helvetica").fillColor(MUTED_COLOR).text("Nigeria's Trusted Rental Platform", { align: "center" });
    doc.moveDown(1.2);

    // Document title
    doc.fontSize(16).font("Helvetica-Bold").fillColor("#1f2937").text("RESIDENTIAL TENANCY AGREEMENT", { align: "center" });
    doc.moveDown(0.6);

    // Reference bar
    const refY = doc.y;
    doc.rect(MARGIN, refY, CONTENT_WIDTH, 32).fill(LIGHT_BG).stroke(BORDER_COLOR);
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR)
      .text(`Agreement Ref: HVN-L${String(lease.id).padStart(5, "0")}`, MARGIN + 12, refY + 10)
      .text(`Date: ${formatDate(new Date())}`, MARGIN + 12, refY + 10, { width: CONTENT_WIDTH - 24, align: "right" });
    doc.y = refY + 44;

    // ═══════════════════════════════════════════════════════════════
    // 1. PARTIES TO THIS AGREEMENT
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 1, "Parties to this Agreement");

    // Landlord/Agent info box
    const partyBoxWidth = (CONTENT_WIDTH - 12) / 2;
    const partyY = doc.y;

    // Left box - Landlord
    doc.rect(MARGIN, partyY, partyBoxWidth, 80).fill(LIGHT_BG).strokeColor(BORDER_COLOR).stroke();
    doc.fontSize(8).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("LANDLORD / PROPERTY AGENT", MARGIN + 10, partyY + 8);
    doc.fontSize(9).font("Helvetica-Bold").fillColor("#1f2937").text(manager.name, MARGIN + 10, partyY + 22);
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR);
    doc.text(manager.email, MARGIN + 10, partyY + 35);
    doc.text(manager.phoneNumber, MARGIN + 10, partyY + 47);
    if (manager.agencyName) doc.text(manager.agencyName, MARGIN + 10, partyY + 59);

    // Right box - Tenant
    const rightX = MARGIN + partyBoxWidth + 12;
    doc.rect(rightX, partyY, partyBoxWidth, 80).fill(LIGHT_BG).strokeColor(BORDER_COLOR).stroke();
    doc.fontSize(8).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("TENANT", rightX + 10, partyY + 8);
    doc.fontSize(9).font("Helvetica-Bold").fillColor("#1f2937").text(tenant.name, rightX + 10, partyY + 22);
    doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR);
    doc.text(tenant.email, rightX + 10, partyY + 35);
    doc.text(tenant.phoneNumber, rightX + 10, partyY + 47);
    if (tenant.currentAddress) doc.text(tenant.currentAddress, rightX + 10, partyY + 59, { width: partyBoxWidth - 20 });

    doc.y = partyY + 92;

    // ═══════════════════════════════════════════════════════════════
    // 2. THE PROPERTY
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 2, "The Property");

    drawInfoRow(doc, "Property Name:", property.name);
    drawInfoRow(doc, "Address:", `${location.address}, ${location.city}, ${location.state}`);
    drawInfoRow(doc, "Property Type:", property.propertyType.replace(/([A-Z])/g, " $1").trim());
    drawInfoRow(doc, "Specifications:", `${property.beds} Bed${property.beds > 1 ? "s" : ""} | ${property.baths} Bath${property.baths > 1 ? "s" : ""} | ${property.squareFeet} sqm`);
    drawInfoRow(doc, "Furnished:", property.isFurnished ? "Yes" : "No");
    if (lease.unitNumber) drawInfoRow(doc, "Unit(s):", lease.unitNumber);

    // ═══════════════════════════════════════════════════════════════
    // 3. TERM OF TENANCY
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 3, "Term of Tenancy");

    const months = Math.round((new Date(lease.endDate).getTime() - new Date(lease.startDate).getTime()) / (1000 * 60 * 60 * 24 * 30.44));
    drawInfoRow(doc, "Commencement Date:", formatDate(lease.startDate));
    drawInfoRow(doc, "Expiration Date:", formatDate(lease.endDate));
    drawInfoRow(doc, "Duration:", `${months} month${months !== 1 ? "s" : ""}`);
    drawInfoRow(doc, "Payment Frequency:", frequency);

    // ═══════════════════════════════════════════════════════════════
    // 4. RENT AND FINANCIAL OBLIGATIONS
    // ═══════════════════════════════════════════════════════════════

    // Keep the section-4 header together with its financial table (~7 rows)
    // so the heading never strands alone at the bottom of a page.
    ensureSpace(doc, 240);
    drawSectionHeader(doc, 4, "Rent and Financial Obligations");

    const colWidths = [CONTENT_WIDTH * 0.55, CONTENT_WIDTH * 0.25, CONTENT_WIDTH * 0.20];
    let tableY = doc.y;

    // Header row
    tableY = drawTableRow(doc, ["Item", "Amount", "Frequency"], colWidths, tableY, { bold: true, bg: BRAND_COLOR.replace("1a365d", "e2e8f0") });

    // Data rows. `lease.rent` is stored as the MONTHLY rent regardless of how the
    // tenant is billed. Two figures matter and must both respect the lease TERM:
    //   • the first installment (the move-in rent line) — one billing period, but
    //     never longer than the lease itself; and
    //   • the total contract rent — monthly × the term's whole months.
    // A 6-month lease on an "Annually"-billed property must therefore show six
    // months of rent, not a full year (and a 2-year lease shows 24 months).
    const leaseStart = new Date(lease.startDate);
    const leaseEnd = new Date(lease.endDate);
    const intervalMonths =
      frequency === "Annually" ? 12 : frequency === "Biannually" ? 6 : frequency === "Quarterly" ? 3 : 1;
    const leaseMonths = Math.max(
      1,
      (leaseEnd.getFullYear() - leaseStart.getFullYear()) * 12 +
        (leaseEnd.getMonth() - leaseStart.getMonth()) -
        (leaseEnd.getDate() < leaseStart.getDate() ? 1 : 0)
    );
    const firstPeriodMonths = Math.min(intervalMonths, leaseMonths);
    const periodRent = lease.rent * firstPeriodMonths;
    const totalContractRent = lease.rent * leaseMonths;
    const periodLabel =
      firstPeriodMonths === 1
        ? "Monthly Rent"
        : firstPeriodMonths === leaseMonths
        ? `Rent (full ${leaseMonths}-month term)`
        : `Rent (first ${firstPeriodMonths}-month installment)`;
    tableY = drawTableRow(doc, [periodLabel, formatCurrency(periodRent), frequency], colWidths, tableY);
    // Show the full contract value whenever the term spans more than the first
    // installment, so the tenant sees the total rent payable over the lease.
    if (totalContractRent !== periodRent) {
      tableY = drawTableRow(
        doc,
        [`Total Rent over ${leaseMonths}-month term`, formatCurrency(totalContractRent), "Contract"],
        colWidths,
        tableY,
        { bg: LIGHT_BG }
      );
    }
    tableY = drawTableRow(doc, ["Security Deposit", formatCurrency(lease.deposit), "One-time"], colWidths, tableY, { bg: LIGHT_BG });

    if (property.serviceFee) {
      tableY = drawTableRow(doc, ["Service Charge", formatCurrency(property.serviceFee), "Per annum"], colWidths, tableY);
    }
    // Landlord (Havyn-managed) listings carry no stored naira agency fee — derive
    // it from the percentage so the agreement reflects the real move-in cost.
    const agencyFee = property.agencyFee ?? independentAgencyFee(property, property.agencyFeePct) ?? 0;
    if (agencyFee) {
      tableY = drawTableRow(doc, ["Agency Fee", formatCurrency(agencyFee), "One-time"], colWidths, tableY, { bg: LIGHT_BG });
    }
    if (property.legalFee) {
      tableY = drawTableRow(doc, ["Legal Fee", formatCurrency(property.legalFee), "One-time"], colWidths, tableY);
    }

    // Total row — uses the same period rent as the line above so the figures
    // reconcile (one billing period of rent + the one-time move-in charges).
    const total = periodRent + lease.deposit + (property.serviceFee || 0) + agencyFee + (property.legalFee || 0);
    tableY = drawTableRow(doc, ["TOTAL (Move-in Cost)", formatCurrency(total), ""], colWidths, tableY, { bold: true, bg: "#e2e8f0" });

    doc.y = tableY + 10;

    // ═══════════════════════════════════════════════════════════════
    // 5. COVENANTS BY THE TENANT
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 5, "Covenants by the Tenant");
    doc.fontSize(9).font("Helvetica").fillColor("#374151");

    const tenantClauses = clauses.tenant;

    tenantClauses.forEach((clause, i) => {
      drawClause(doc, `5.${i + 1}`, clause);
    });

    // ═══════════════════════════════════════════════════════════════
    // 6. COVENANTS BY THE LANDLORD
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 6, "Covenants by the Landlord");
    doc.fontSize(9).font("Helvetica").fillColor("#374151");

    const landlordClauses = clauses.landlord;

    landlordClauses.forEach((clause, i) => {
      drawClause(doc, `6.${i + 1}`, clause);
    });

    // ═══════════════════════════════════════════════════════════════
    // 7. GENERAL PROVISIONS
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 7, "General Provisions");
    doc.fontSize(9).font("Helvetica").fillColor("#374151");

    const generalClauses = clauses.general;

    generalClauses.forEach((clause, i) => {
      drawClause(doc, `7.${i + 1}`, clause);
    });

    // ═══════════════════════════════════════════════════════════════
    // 8. EXECUTION
    // ═══════════════════════════════════════════════════════════════

    // Keep the whole execution block (intro + both signature boxes) together.
    ensureSpace(doc, 200);
    drawSectionHeader(doc, 8, "Execution");

    doc.fontSize(9).font("Helvetica").fillColor("#374151")
      .text("IN WITNESS WHEREOF, the parties have executed this agreement on the date first written above.", { width: CONTENT_WIDTH });
    doc.moveDown(1.5);

    // Signature boxes
    const sigBoxWidth = (CONTENT_WIDTH - 20) / 2;
    const sigY = doc.y;
    const sigBoxHeight = 120;

    // ── Manager / Agent signature box ──
    if (lease.managerSignedAt) {
      // Digitally signed. A lease can be validly executed without a stored
      // signature image (platform e-signature attestation) — never render an
      // executed lease with blank signature lines.
      doc.rect(MARGIN, sigY, sigBoxWidth, sigBoxHeight).strokeColor(ACCENT_COLOR).lineWidth(1.5).stroke();
      doc.rect(MARGIN, sigY, sigBoxWidth, 20).fill(ACCENT_COLOR);
      doc.fontSize(8).font("Helvetica-Bold").fillColor("#ffffff")
        .text("\u2713  LANDLORD / AGENT — SIGNED", MARGIN + 12, sigY + 6);

      doc.lineWidth(0.5);
      doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      doc.text(`Name: ${lease.managerSignedByName || manager.name}`, MARGIN + 12, sigY + 26);
      if (managerSigBuffer) {
        doc.image(managerSigBuffer, MARGIN + 12, sigY + 42, { width: sigBoxWidth - 40, height: 36, fit: [sigBoxWidth - 40, 36] });
      } else {
        doc.fontSize(8).font("Helvetica-Oblique").fillColor(MUTED_COLOR)
          .text("Digitally executed via Havyn platform e-signature", MARGIN + 12, sigY + 54, { width: sigBoxWidth - 24 });
        doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      }
      doc.text(`Date: ${formatDate(lease.managerSignedAt)}`, MARGIN + 12, sigY + 82);
      doc.fontSize(8).fillColor(MUTED_COLOR);
      doc.text(`IP: ${lease.managerSignedIp || "N/A"}  |  via Havyn Platform`, MARGIN + 12, sigY + 96);
    } else {
      doc.rect(MARGIN, sigY, sigBoxWidth, sigBoxHeight).strokeColor(BORDER_COLOR).stroke();
      doc.fontSize(8).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("LANDLORD / AGENT", MARGIN + 12, sigY + 8);
      doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      doc.text(`Name: ${manager.name}`, MARGIN + 12, sigY + 28);
      doc.text("Signature: _________________________", MARGIN + 12, sigY + 52);
      doc.text("Date: _____________________________", MARGIN + 12, sigY + 72);
      doc.text("Witness: ___________________________", MARGIN + 12, sigY + 92);
    }

    // ── Tenant signature box ──
    const tenantSigX = MARGIN + sigBoxWidth + 20;

    if (lease.acceptedAt && tenantSigBuffer) {
      // Digital acceptance with signature image
      doc.rect(tenantSigX, sigY, sigBoxWidth, sigBoxHeight).strokeColor(ACCENT_COLOR).lineWidth(1.5).stroke();
      doc.rect(tenantSigX, sigY, sigBoxWidth, 20).fill(ACCENT_COLOR);
      doc.fontSize(8).font("Helvetica-Bold").fillColor("#ffffff")
        .text("\u2713  TENANT — SIGNED", tenantSigX + 12, sigY + 6);

      doc.lineWidth(0.5);
      doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      doc.text(`Name: ${lease.acceptedByName || tenant.name}`, tenantSigX + 12, sigY + 26);
      doc.image(tenantSigBuffer, tenantSigX + 12, sigY + 42, { width: sigBoxWidth - 40, height: 36, fit: [sigBoxWidth - 40, 36] });
      doc.text(`Date: ${formatDate(lease.acceptedAt)}`, tenantSigX + 12, sigY + 82);
      doc.fontSize(8).fillColor(MUTED_COLOR);
      doc.text(`IP: ${lease.acceptedIp || "N/A"}  |  via Havyn Platform`, tenantSigX + 12, sigY + 96);
    } else if (lease.acceptedAt) {
      // Digital acceptance without signature image (legacy)
      doc.rect(tenantSigX, sigY, sigBoxWidth, sigBoxHeight).strokeColor(ACCENT_COLOR).lineWidth(1.5).stroke();
      doc.rect(tenantSigX, sigY, sigBoxWidth, 20).fill(ACCENT_COLOR);
      doc.fontSize(8).font("Helvetica-Bold").fillColor("#ffffff")
        .text("\u2713  DIGITALLY ACCEPTED", tenantSigX + 12, sigY + 6);

      doc.lineWidth(0.5);
      doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      doc.text(`Name: ${lease.acceptedByName || tenant.name}`, tenantSigX + 12, sigY + 28);
      doc.text(`Date: ${formatDate(lease.acceptedAt)}`, tenantSigX + 12, sigY + 52);
      doc.fontSize(8).fillColor(MUTED_COLOR);
      doc.text(`IP Address: ${lease.acceptedIp || "N/A"}`, tenantSigX + 12, sigY + 72);
      doc.text("Accepted via Havyn Platform", tenantSigX + 12, sigY + 88);
    } else {
      doc.rect(tenantSigX, sigY, sigBoxWidth, sigBoxHeight).strokeColor(BORDER_COLOR).stroke();
      doc.fontSize(8).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("TENANT", tenantSigX + 12, sigY + 8);
      doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      doc.text(`Name: ${tenant.name}`, tenantSigX + 12, sigY + 28);
      doc.text("Signature: _________________________", tenantSigX + 12, sigY + 52);
      doc.text("Date: _____________________________", tenantSigX + 12, sigY + 72);
      doc.text("Witness: ___________________________", tenantSigX + 12, sigY + 92);
    }

    doc.y = sigY + sigBoxHeight + 20;

    // ═══════════════════════════════════════════════════════════════
    // LAWYER'S STAMP / LEGAL ENDORSEMENT
    // ═══════════════════════════════════════════════════════════════

    if (stampBuffer) {
      // Keep the endorsement (rule + heading + 140pt stamp + caption) together.
      ensureSpace(doc, 210);
      doc.moveDown(0.5);
      drawHorizontalRule(doc);
      doc.moveDown(0.3);

      doc.fontSize(10).font("Helvetica-Bold").fillColor(BRAND_COLOR)
        .text("LEGAL ENDORSEMENT", { align: "center" });
      doc.moveDown(0.5);

      // Center the stamp image
      const stampWidth = 140;
      const stampHeight = 140;
      const stampX = (PAGE_WIDTH - stampWidth) / 2;
      doc.image(stampBuffer, stampX, doc.y, { width: stampWidth, height: stampHeight, fit: [stampWidth, stampHeight] });
      doc.y += stampHeight + 8;

      doc.fontSize(8).font("Helvetica").fillColor(MUTED_COLOR)
        .text("This agreement has been reviewed and endorsed by a legal practitioner.", { align: "center" });
      doc.moveDown(0.8);
    }

    // ═══════════════════════════════════════════════════════════════
    // FOOTER (on every page)
    // ═══════════════════════════════════════════════════════════════

    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    for (let i = range.start; i < range.start + totalPages; i++) {
      doc.switchToPage(i);

      // The footer sits inside the bottom margin. Writing text there makes
      // pdfkit think content overflowed and append a blank page — so drop the
      // bottom margin to 0 for the duration of the footer write. This is the
      // root cause of the previous "extra blank pages".
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      // Bottom accent bar
      doc.rect(0, 836, PAGE_WIDTH, 6).fill(BRAND_COLOR);

      doc.fontSize(7).font("Helvetica").fillColor(MUTED_COLOR)
        .text(`Page ${i - range.start + 1} of ${totalPages}`, MARGIN, 810, {
          width: CONTENT_WIDTH,
          align: "center",
          lineBreak: false,
        });
      doc.fontSize(7).fillColor(MUTED_COLOR)
        .text("Generated by Havyn  |  Confidential", MARGIN, 822, {
          width: CONTENT_WIDTH,
          align: "center",
          lineBreak: false,
        });

      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}
