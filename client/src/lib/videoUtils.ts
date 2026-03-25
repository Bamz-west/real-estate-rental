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
