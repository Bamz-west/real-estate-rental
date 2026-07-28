import { describe, it, expect } from "vitest";
import { normalizeTourUrl } from "./tourEmbeds";

const ok = (r: ReturnType<typeof normalizeTourUrl>) => {
  if ("error" in r) throw new Error(`expected acceptance, got: ${r.error}`);
  return r.url;
};

const rejected = (r: ReturnType<typeof normalizeTourUrl>) => "error" in r;

describe("normalizeTourUrl", () => {
  it("treats blank input as clearing the field", () => {
    expect(ok(normalizeTourUrl("", "video"))).toBeNull();
    expect(ok(normalizeTourUrl("   ", "virtual"))).toBeNull();
    expect(ok(normalizeTourUrl(null, "virtual"))).toBeNull();
    expect(ok(normalizeTourUrl(undefined, "video"))).toBeNull();
  });

  it("accepts the video platforms we embed", () => {
    expect(ok(normalizeTourUrl("https://www.youtube.com/watch?v=abc123", "video"))).toContain(
      "youtube.com"
    );
    expect(ok(normalizeTourUrl("https://youtu.be/abc123", "video"))).toContain("youtu.be");
    expect(ok(normalizeTourUrl("https://vimeo.com/123456", "video"))).toContain("vimeo.com");
  });

  it("accepts the 360° platforms we embed, including subdomains", () => {
    expect(
      ok(normalizeTourUrl("https://kuula.co/share/collection/7Tfh4?fs=1", "virtual"))
    ).toContain("kuula.co");
    expect(ok(normalizeTourUrl("https://my.matterport.com/show/?m=abc", "virtual"))).toContain(
      "matterport.com"
    );
    expect(ok(normalizeTourUrl("https://momento360.com/e/u/abc", "virtual"))).toContain(
      "momento360.com"
    );
  });

  it("rejects hosts outside the allow-list", () => {
    expect(rejected(normalizeTourUrl("https://evil.example.com/login", "virtual"))).toBe(true);
    // A video host is not automatically a valid 360° host, and vice versa.
    expect(rejected(normalizeTourUrl("https://kuula.co/share/abc", "video"))).toBe(true);
    expect(rejected(normalizeTourUrl("https://www.youtube.com/watch?v=abc", "virtual"))).toBe(
      true
    );
  });

  it("rejects lookalike hosts that merely contain an allowed name", () => {
    expect(rejected(normalizeTourUrl("https://kuula.co.evil.com/x", "virtual"))).toBe(true);
    expect(rejected(normalizeTourUrl("https://notkuula.co/x", "virtual"))).toBe(true);
    expect(rejected(normalizeTourUrl("https://youtube.com.attacker.io/x", "video"))).toBe(true);
  });

  it("rejects non-https and credential-bearing URLs", () => {
    expect(rejected(normalizeTourUrl("http://kuula.co/share/abc", "virtual"))).toBe(true);
    expect(rejected(normalizeTourUrl("javascript:alert(1)", "virtual"))).toBe(true);
    expect(rejected(normalizeTourUrl("https://user:pass@kuula.co/share/abc", "virtual"))).toBe(
      true
    );
  });

  it("rejects anything that isn't a URL at all", () => {
    expect(rejected(normalizeTourUrl("kuula.co/share/abc", "virtual"))).toBe(true);
    expect(rejected(normalizeTourUrl("not a url", "video"))).toBe(true);
  });
});
