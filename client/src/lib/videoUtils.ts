/**
 * Converts a YouTube or Vimeo watch/share URL into an embeddable URL.
 * Returns null if the URL is not recognised.
 */
export function getEmbedUrl(url: string): string | null {
  if (!url) return null;

  try {
    const parsed = new URL(url);

    // YouTube: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID
    if (
      parsed.hostname.includes("youtube.com") ||
      parsed.hostname.includes("youtu.be")
    ) {
      let videoId: string | null = null;

      if (parsed.hostname.includes("youtu.be")) {
        videoId = parsed.pathname.slice(1);
      } else if (parsed.pathname.startsWith("/embed/")) {
        // Already an embed URL — return as-is
        return url;
      } else {
        videoId = parsed.searchParams.get("v");
      }

      if (videoId) {
        return `https://www.youtube.com/embed/${videoId}`;
      }
    }

    // Vimeo: vimeo.com/ID, player.vimeo.com/video/ID
    if (parsed.hostname.includes("vimeo.com")) {
      if (parsed.hostname === "player.vimeo.com") {
        // Already an embed URL
        return url;
      }

      const match = parsed.pathname.match(/\/(\d+)/);
      if (match) {
        return `https://player.vimeo.com/video/${match[1]}`;
      }
    }
  } catch {
    // Invalid URL
  }

  return null;
}

/**
 * Hosts whose 360°/VR tours we embed. Mirrors the server-side allow-list in
 * server/src/lib/tourEmbeds.ts — the server is the gate that decides what can
 * be stored, this is the last check before the URL reaches an iframe src.
 * Keep both lists, and next.config.ts's frame-src, in step.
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

/**
 * Returns an embeddable 360°/VR tour URL, or null if the link isn't from a
 * platform we embed. These platforms all serve their share URL directly in an
 * iframe, so there's no per-provider rewriting to do — only validation.
 */
export function getVirtualTourEmbedUrl(url: string): string | null {
  if (!url) return null;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;

    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const allowed = VIRTUAL_TOUR_HOSTS.some(
      (h) => host === h || host.endsWith(`.${h}`)
    );
    return allowed ? parsed.toString() : null;
  } catch {
    return null;
  }
}
