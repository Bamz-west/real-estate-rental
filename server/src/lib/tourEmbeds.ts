/**
 * Tour media URL validation.
 *
 * Both `videoTourUrl` and `virtualTourUrl` are agent-supplied strings that end
 * up inside an <iframe> on the public listing page. An unrestricted iframe src
 * is a phishing and clickjacking primitive on a site that takes rent payments —
 * an agent could point it at a credential form wearing Havyn's chrome. So the
 * host is checked against an allow-list here, on the server, at write time.
 * The client mirrors this for rendering, but this module is the gate.
 */

/** Hosts we accept a video walkthrough from. Must match the client renderer. */
const VIDEO_TOUR_HOSTS = ["youtube.com", "youtu.be", "vimeo.com"];

/**
 * Hosts we accept a 360°/VR walkthrough from. These are the tour platforms
 * agents actually use; each serves an iframe-able share URL.
 */
const VIRTUAL_TOUR_HOSTS = [
  "kuula.co",
  "matterport.com",
  "momento360.com",
  "theta360.com",
  "roundme.com",
  "eyespy360.com",
  "cupix.com",
  "youriguide.com",
];

export type TourKind = "video" | "virtual";

const HOSTS: Record<TourKind, string[]> = {
  video: VIDEO_TOUR_HOSTS,
  virtual: VIRTUAL_TOUR_HOSTS,
};

const LABELS: Record<TourKind, string> = {
  video: "YouTube or Vimeo",
  virtual: "Kuula, Matterport, Momento360, Theta360, Roundme, EyeSpy360, Cupix or iGuide",
};

function hostIsAllowed(hostname: string, allowed: string[]): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  return allowed.some((a) => host === a || host.endsWith(`.${a}`));
}

/**
 * Validates an agent-supplied tour URL.
 *
 * Returns `{ url: null }` for blank input (clearing the field is legitimate),
 * `{ url }` for an accepted URL, or `{ error }` with a message safe to show the
 * agent. Never throws.
 */
export function normalizeTourUrl(
  raw: unknown,
  kind: TourKind
): { url: string | null } | { error: string } {
  if (raw === null || raw === undefined) return { url: null };

  const value = String(raw).trim();
  if (!value) return { url: null };

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { error: `That doesn't look like a valid link. Paste the full ${LABELS[kind]} URL.` };
  }

  // http:// would be downgraded/blocked by the page's CSP anyway, and these
  // platforms all serve https.
  if (parsed.protocol !== "https:") {
    return { error: "Tour links must start with https://" };
  }

  // Embedded credentials (https://user:pass@host) are a spoofing trick — the
  // visible part of the URL is not the host it loads.
  if (parsed.username || parsed.password) {
    return { error: "That link isn't accepted. Paste the plain share link from the tour platform." };
  }

  if (!hostIsAllowed(parsed.hostname, HOSTS[kind])) {
    return {
      error: `We can only embed tours hosted on ${LABELS[kind]}. Upload the tour there and paste the share link.`,
    };
  }

  return { url: parsed.toString() };
}
