// ─── havynAgent ─────────────────────────────────────────────
// Havyn acts as the managing agent for EVERY landlord property. This is a real
// Manager row (so the Property.managerAuthId FK resolves and all manager-
// scoped operations route to it), distinct from the HAVYN_PLATFORM settlement
// bucket used for revenue payouts. Havyn staff act on its behalf via the Ops
// Console (a scoped admin role), with each action attributed in the audit log.

export const HAVYN_AGENT_AUTH_ID =
  process.env.HAVYN_AGENT_AUTH_ID || "HAVYN_AGENT";

export function isHavynAgent(authId: string | null | undefined): boolean {
  return !!authId && authId === HAVYN_AGENT_AUTH_ID;
}

// Canonical profile for the Havyn managing-agent Manager record.
export const HAVYN_AGENT_PROFILE = {
  authId: HAVYN_AGENT_AUTH_ID,
  name: "Havyn Property Management",
  email: process.env.HAVYN_AGENT_EMAIL || "agency@havyn.ng",
  phoneNumber: process.env.HAVYN_AGENT_PHONE || "+2340000000000",
  agencyName: "Havyn",
  isVerified: true,
};
