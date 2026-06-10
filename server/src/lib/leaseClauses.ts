// ─── leaseClauses ───────────────────────────────────────────
// Single source of truth for tenancy-agreement clauses. Managers/landlords may
// add their own clauses and remove non-core defaults per property; core clauses
// (statutory / platform-critical) can never be removed. At lease creation the
// fully-resolved set is frozen onto Lease.clausesSnapshot so historical leases
// never change when a property's customization is later edited.

export type ClauseCategory = "tenant" | "landlord" | "general";

export interface LeaseClause {
  key: string;
  category: ClauseCategory;
  text: string;
  isCore: boolean; // core clauses cannot be removed by managers/landlords
}

export interface ResolvedClauses {
  tenant: string[];
  landlord: string[];
  general: string[];
}

interface ClausePropertyInput {
  isPetsAllowed: boolean;
  customLeaseClauses?: unknown;
  excludedClauseKeys?: string[];
}

// Default clause set. Keys are stable identifiers used for exclusion.
export function defaultClauses(property: { isPetsAllowed: boolean }): LeaseClause[] {
  return [
    // ── Tenant covenants ──
    { key: "tenant.rent", category: "tenant", isCore: true, text: "The Tenant shall pay rent on or before the due date as specified in this agreement. Late payments may attract penalties as mutually agreed upon by both parties." },
    { key: "tenant.residential", category: "tenant", isCore: true, text: "The Tenant shall use the property solely as a residential dwelling and shall not use it for any commercial, illegal, or immoral purposes." },
    { key: "tenant.sublet", category: "tenant", isCore: false, text: "The Tenant shall not sublet, assign, or transfer this tenancy or any part thereof without the prior written consent of the Landlord." },
    { key: "tenant.maintenance", category: "tenant", isCore: false, text: "The Tenant shall maintain the property in good and tenantable condition and shall be responsible for minor repairs arising from normal wear and tear." },
    { key: "tenant.report", category: "tenant", isCore: false, text: "The Tenant shall promptly report any maintenance issues, structural defects, or damage to the property through the Havyn platform." },
    { key: "tenant.pets", category: "tenant", isCore: false, text: `Pets are ${property.isPetsAllowed ? "permitted subject to the Landlord's guidelines" : "strictly not permitted"} on the premises.` },
    { key: "tenant.alterations", category: "tenant", isCore: false, text: "The Tenant shall not make any structural alterations or additions to the property without the prior written consent of the Landlord." },
    { key: "tenant.access", category: "tenant", isCore: false, text: "The Tenant shall allow the Landlord or their agent access to the property for inspection upon 24 hours written notice." },

    // ── Landlord covenants ──
    { key: "landlord.habitable", category: "landlord", isCore: true, text: "The Landlord shall ensure the property is in a habitable condition at the commencement of this tenancy." },
    { key: "landlord.repairs", category: "landlord", isCore: false, text: "The Landlord shall be responsible for major structural repairs including the roof, walls, plumbing, and electrical systems." },
    { key: "landlord.quietEnjoyment", category: "landlord", isCore: true, text: "The Landlord shall not interfere with the Tenant's quiet enjoyment of the property during the term of this agreement." },
    { key: "landlord.depositRefund", category: "landlord", isCore: true, text: "The Landlord shall refund the security deposit within 30 days of the termination of this tenancy, less any deductions for damages beyond normal wear and tear, duly documented with evidence." },
    { key: "landlord.rentNotice", category: "landlord", isCore: false, text: "The Landlord shall provide at least 30 days written notice before any intended increase in rent upon renewal." },

    // ── General provisions ──
    { key: "general.termination", category: "general", isCore: false, text: "Either party may terminate this agreement by providing a minimum of 30 days written notice before the lease expiration date." },
    { key: "general.earlyTermination", category: "general", isCore: false, text: "In the event of early termination by the Tenant without sufficient notice, the Tenant shall forfeit the security deposit unless otherwise agreed." },
    { key: "general.dispute", category: "general", isCore: true, text: "Any disputes arising from or in connection with this agreement shall first be resolved through mediation. If mediation fails, the dispute shall be referred to arbitration in accordance with the Arbitration and Conciliation Act (Cap A18, Laws of the Federation of Nigeria, 2004)." },
    { key: "general.governingLaw", category: "general", isCore: true, text: "This agreement shall be governed by and construed in accordance with the laws of the Federal Republic of Nigeria, and the applicable state tenancy laws." },
    { key: "general.notices", category: "general", isCore: false, text: "All notices under this agreement shall be in writing and delivered to the addresses stated herein or through the Havyn platform messaging system." },
    { key: "general.entireAgreement", category: "general", isCore: false, text: "This agreement constitutes the entire understanding between the parties and supersedes all prior negotiations, representations, or agreements relating to this property." },
  ];
}

function parseCustomClauses(raw: unknown): Array<{ category: ClauseCategory; text: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (c): c is { category: ClauseCategory; text: string } =>
        !!c &&
        typeof (c as any).text === "string" &&
        ["tenant", "landlord", "general"].includes((c as any).category)
    )
    .map((c) => ({ category: c.category, text: c.text.trim() }))
    .filter((c) => c.text.length > 0);
}

// Compose the final clause set: defaults minus removed non-core clauses, with
// the manager's custom clauses appended per category. Returns fully-rendered
// text arrays ready for the PDF.
export function resolveLeaseClauses(property: ClausePropertyInput): ResolvedClauses {
  const excluded = new Set(property.excludedClauseKeys ?? []);
  const custom = parseCustomClauses(property.customLeaseClauses);

  const result: ResolvedClauses = { tenant: [], landlord: [], general: [] };
  for (const clause of defaultClauses(property)) {
    // Core clauses are always included even if an exclusion sneaks in.
    if (excluded.has(clause.key) && !clause.isCore) continue;
    result[clause.category].push(clause.text);
  }
  for (const c of custom) {
    result[c.category].push(c.text);
  }
  return result;
}

// Catalog for the management UI: defaults flagged with whether they're core and
// whether the property currently excludes them.
export function clauseCatalog(property: ClausePropertyInput & { isPetsAllowed: boolean }) {
  const excluded = new Set(property.excludedClauseKeys ?? []);
  return {
    defaults: defaultClauses(property).map((c) => ({
      key: c.key,
      category: c.category,
      text: c.text,
      isCore: c.isCore,
      excluded: excluded.has(c.key) && !c.isCore,
    })),
    custom: parseCustomClauses(property.customLeaseClauses),
  };
}
