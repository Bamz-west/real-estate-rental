import PDFDocument from "pdfkit";
import { Lease, Property, Tenant, Manager, Location } from "@prisma/client";
import { prisma } from "./prisma";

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

function drawSectionHeader(doc: PDFKit.PDFDocument, number: number, title: string) {
  doc.moveDown(0.5);
  doc.fontSize(12).font("Helvetica-Bold").fillColor(BRAND_COLOR).text(`${number}. ${title.toUpperCase()}`);
  doc.moveDown(0.3);
  doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + 120, doc.y).strokeColor(BRAND_COLOR).lineWidth(1.5).stroke();
  doc.moveDown(0.6);
  doc.fillColor("#000000").lineWidth(0.5);
}

function drawInfoRow(doc: PDFKit.PDFDocument, label: string, value: string, x = MARGIN) {
  doc.fontSize(9).font("Helvetica-Bold").fillColor(MUTED_COLOR).text(label, x, doc.y, { continued: true });
  doc.font("Helvetica").fillColor("#1f2937").text(`  ${value}`);
  doc.moveDown(0.15);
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

    // ═══════════════════════════════════════════════════════════════
    // COVER / TITLE SECTION
    // ═══════════════════════════════════════════════════════════════

    // Top accent bar
    doc.rect(0, 0, PAGE_WIDTH, 6).fill(BRAND_COLOR);

    doc.moveDown(2);

    // Title block
    doc.fontSize(28).font("Helvetica-Bold").fillColor(BRAND_COLOR).text("HAVYN", { align: "center" });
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

    drawSectionHeader(doc, 4, "Rent and Financial Obligations");

    // Financial table
    const colWidths = [CONTENT_WIDTH * 0.55, CONTENT_WIDTH * 0.25, CONTENT_WIDTH * 0.20];
    let tableY = doc.y;

    // Header row
    tableY = drawTableRow(doc, ["Item", "Amount", "Frequency"], colWidths, tableY, { bold: true, bg: BRAND_COLOR.replace("1a365d", "e2e8f0") });

    // Data rows
    const rentLabel = frequency === "Annually" ? "Annual Rent" : frequency === "Monthly" ? "Monthly Rent" : `${frequency} Rent`;
    tableY = drawTableRow(doc, [rentLabel, formatCurrency(lease.rent), frequency], colWidths, tableY);
    tableY = drawTableRow(doc, ["Security Deposit", formatCurrency(lease.deposit), "One-time"], colWidths, tableY, { bg: LIGHT_BG });

    if (property.serviceFee) {
      tableY = drawTableRow(doc, ["Service Charge", formatCurrency(property.serviceFee), "Per annum"], colWidths, tableY);
    }
    if (property.agencyFee) {
      tableY = drawTableRow(doc, ["Agency Fee", formatCurrency(property.agencyFee), "One-time"], colWidths, tableY, { bg: LIGHT_BG });
    }
    if (property.legalFee) {
      tableY = drawTableRow(doc, ["Legal Fee", formatCurrency(property.legalFee), "One-time"], colWidths, tableY);
    }

    // Total row
    const total = lease.rent + lease.deposit + (property.serviceFee || 0) + (property.agencyFee || 0) + (property.legalFee || 0);
    tableY = drawTableRow(doc, ["TOTAL (Move-in Cost)", formatCurrency(total), ""], colWidths, tableY, { bold: true, bg: "#e2e8f0" });

    doc.y = tableY + 10;

    // ═══════════════════════════════════════════════════════════════
    // 5. COVENANTS BY THE TENANT
    // ═══════════════════════════════════════════════════════════════

    drawSectionHeader(doc, 5, "Covenants by the Tenant");
    doc.fontSize(9).font("Helvetica").fillColor("#374151");

    const tenantClauses = [
      "The Tenant shall pay rent on or before the due date as specified in this agreement. Late payments may attract penalties as mutually agreed upon by both parties.",
      "The Tenant shall use the property solely as a residential dwelling and shall not use it for any commercial, illegal, or immoral purposes.",
      "The Tenant shall not sublet, assign, or transfer this tenancy or any part thereof without the prior written consent of the Landlord.",
      "The Tenant shall maintain the property in good and tenantable condition and shall be responsible for minor repairs arising from normal wear and tear.",
      "The Tenant shall promptly report any maintenance issues, structural defects, or damage to the property through the Havyn platform.",
      `Pets are ${property.isPetsAllowed ? "permitted subject to the Landlord's guidelines" : "strictly not permitted"} on the premises.`,
      "The Tenant shall not make any structural alterations or additions to the property without the prior written consent of the Landlord.",
      "The Tenant shall allow the Landlord or their agent access to the property for inspection upon 24 hours written notice.",
    ];

    tenantClauses.forEach((clause, i) => {
      if (doc.y > 740) doc.addPage();
      const label = `5.${i + 1}`;
      const indent = 30;
      doc.text(label, MARGIN, doc.y);
      doc.text(clause, MARGIN + indent, doc.y - doc.currentLineHeight(), { width: CONTENT_WIDTH - indent, lineGap: 2 });
      doc.moveDown(0.4);
    });

    // ═══════════════════════════════════════════════════════════════
    // 6. COVENANTS BY THE LANDLORD
    // ═══════════════════════════════════════════════════════════════

    if (doc.y > 720) doc.addPage();
    drawSectionHeader(doc, 6, "Covenants by the Landlord");
    doc.fontSize(9).font("Helvetica").fillColor("#374151");

    const landlordClauses = [
      "The Landlord shall ensure the property is in a habitable condition at the commencement of this tenancy.",
      "The Landlord shall be responsible for major structural repairs including the roof, walls, plumbing, and electrical systems.",
      "The Landlord shall not interfere with the Tenant's quiet enjoyment of the property during the term of this agreement.",
      "The Landlord shall refund the security deposit within 30 days of the termination of this tenancy, less any deductions for damages beyond normal wear and tear, duly documented with evidence.",
      "The Landlord shall provide at least 30 days written notice before any intended increase in rent upon renewal.",
    ];

    landlordClauses.forEach((clause, i) => {
      if (doc.y > 740) doc.addPage();
      const label = `6.${i + 1}`;
      const indent = 30;
      doc.text(label, MARGIN, doc.y);
      doc.text(clause, MARGIN + indent, doc.y - doc.currentLineHeight(), { width: CONTENT_WIDTH - indent, lineGap: 2 });
      doc.moveDown(0.4);
    });

    // ═══════════════════════════════════════════════════════════════
    // 7. GENERAL PROVISIONS
    // ═══════════════════════════════════════════════════════════════

    if (doc.y > 720) doc.addPage();
    drawSectionHeader(doc, 7, "General Provisions");
    doc.fontSize(9).font("Helvetica").fillColor("#374151");

    const generalClauses = [
      "Either party may terminate this agreement by providing a minimum of 30 days written notice before the lease expiration date.",
      "In the event of early termination by the Tenant without sufficient notice, the Tenant shall forfeit the security deposit unless otherwise agreed.",
      "Any disputes arising from or in connection with this agreement shall first be resolved through mediation. If mediation fails, the dispute shall be referred to arbitration in accordance with the Arbitration and Conciliation Act (Cap A18, Laws of the Federation of Nigeria, 2004).",
      "This agreement shall be governed by and construed in accordance with the laws of the Federal Republic of Nigeria, and the applicable state tenancy laws.",
      "All notices under this agreement shall be in writing and delivered to the addresses stated herein or through the Havyn platform messaging system.",
      "This agreement constitutes the entire understanding between the parties and supersedes all prior negotiations, representations, or agreements relating to this property.",
    ];

    generalClauses.forEach((clause, i) => {
      if (doc.y > 740) doc.addPage();
      const label = `7.${i + 1}`;
      const indent = 30;
      doc.text(label, MARGIN, doc.y);
      doc.text(clause, MARGIN + indent, doc.y - doc.currentLineHeight(), { width: CONTENT_WIDTH - indent, lineGap: 2 });
      doc.moveDown(0.4);
    });

    // ═══════════════════════════════════════════════════════════════
    // 8. EXECUTION
    // ═══════════════════════════════════════════════════════════════

    if (doc.y > 620) doc.addPage();
    drawSectionHeader(doc, 8, "Execution");

    doc.fontSize(9).font("Helvetica").fillColor("#374151")
      .text("IN WITNESS WHEREOF, the parties have executed this agreement on the date first written above.", { width: CONTENT_WIDTH });
    doc.moveDown(1.5);

    // Signature boxes
    const sigBoxWidth = (CONTENT_WIDTH - 20) / 2;
    const sigY = doc.y;
    const sigBoxHeight = 120;

    // ── Manager / Agent signature box ──
    if (lease.managerSignedAt && managerSigBuffer) {
      // Digitally signed by manager
      doc.rect(MARGIN, sigY, sigBoxWidth, sigBoxHeight).strokeColor(ACCENT_COLOR).lineWidth(1.5).stroke();
      doc.rect(MARGIN, sigY, sigBoxWidth, 20).fill(ACCENT_COLOR);
      doc.fontSize(8).font("Helvetica-Bold").fillColor("#ffffff")
        .text("\u2713  LANDLORD / AGENT — SIGNED", MARGIN + 12, sigY + 6);

      doc.lineWidth(0.5);
      doc.fontSize(9).font("Helvetica").fillColor("#1f2937");
      doc.text(`Name: ${lease.managerSignedByName || manager.name}`, MARGIN + 12, sigY + 26);
      doc.image(managerSigBuffer, MARGIN + 12, sigY + 42, { width: sigBoxWidth - 40, height: 36, fit: [sigBoxWidth - 40, 36] });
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
      if (doc.y > 620) doc.addPage();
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

    const totalPages = doc.bufferedPageRange().count;
    for (let i = 0; i < totalPages; i++) {
      doc.switchToPage(i);

      // Bottom accent bar
      doc.rect(0, 836, PAGE_WIDTH, 6).fill(BRAND_COLOR);

      // Page number
      doc.fontSize(7).font("Helvetica").fillColor(MUTED_COLOR)
        .text(
          `Page ${i + 1} of ${totalPages}`,
          MARGIN,
          810,
          { width: CONTENT_WIDTH, align: "center" }
        );

      // Footer text
      doc.fontSize(7).fillColor(MUTED_COLOR)
        .text("Generated by Havyn  |  Confidential", MARGIN, 822, { width: CONTENT_WIDTH, align: "center" });
    }

    doc.end();
  });
}
