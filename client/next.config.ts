import type { NextConfig } from "next";

// ─── SECURITY HEADERS (audit MEDIUM-4) ──────────────────────
// The non-CSP headers below are safe to enforce immediately. The Content
// Security Policy is shipped in Report-Only mode first: it logs violations
// (so the allow-list can be tuned against real third-party usage — Mapbox,
// Paystack, Smile Identity, PostHog, Supabase, S3, the API) without breaking
// the app. Once reports are clean, switch the header name to
// "Content-Security-Policy" to enforce.
const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";

const connectSrc = [
  "'self'",
  apiBase,
  supabaseUrl,
  "https://*.supabase.co",
  "https://*.amazonaws.com",
  "https://api.paystack.co",
  "https://api.mapbox.com",
  "https://*.mapbox.com",
  "https://events.mapbox.com",
  "https://*.posthog.com",
  "https://*.smileidentity.com",
  "https://maps.googleapis.com",
  "wss:",
]
  .filter(Boolean)
  .join(" ");

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // Next.js injects inline bootstrap scripts; Mapbox/Paystack/Smile load SDKs.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.paystack.co https://*.smileidentity.com https://api.mapbox.com https://*.posthog.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  `connect-src ${connectSrc}`,
  // Listing media: video and 360° tours are embedded from third-party players.
  // This list must stay in step with the server-side allow-list that decides
  // which tour URLs may be stored at all (server/src/lib/tourEmbeds.ts).
  [
    "frame-src 'self'",
    "https://*.paystack.co",
    "https://*.smileidentity.com",
    "https://www.youtube.com https://www.youtube-nocookie.com",
    "https://player.vimeo.com",
    "https://kuula.co https://*.kuula.co",
    "https://*.matterport.com",
    "https://momento360.com https://*.momento360.com",
    "https://*.theta360.com",
    "https://roundme.com https://*.roundme.com",
    "https://*.eyespy360.com",
    "https://*.cupix.com",
    "https://*.youriguide.com",
  ].join(" "),
].join("; ");

// Flip CSP from Report-Only to enforced by setting CSP_ENFORCE=true once the
// violation reports are clean. Defaults to Report-Only so a bad allow-list
// can't break the app on deploy.
const cspHeaderKey =
  process.env.CSP_ENFORCE === "true"
    ? "Content-Security-Policy"
    : "Content-Security-Policy-Report-Only";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: cspHeaderKey, value: csp },
];

// Uploaded media host. R2 public buckets on *.r2.dev are allowed below; set
// NEXT_PUBLIC_MEDIA_HOST when the bucket is served from a custom domain
// (e.g. media.havyn.homes).
const mediaHost = process.env.NEXT_PUBLIC_MEDIA_HOST?.trim();

const nextConfig: NextConfig = {
  // Rewrites barrel-file imports (import { debounce } from "lodash") into
  // direct module imports so pages stop bundling entire libraries.
  experimental: {
    optimizePackageImports: ["lodash", "recharts", "date-fns"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  images: {
    minimumCacheTTL: 86400, // Cache remote images for 24 hours
    remotePatterns: [
      {
        protocol: "https",
        hostname: "example.com",
        port: "",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "*.amazonaws.com",
        port: "",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "*.r2.dev",
        port: "",
        pathname: "/**"
      },
      ...(mediaHost
        ? [{ protocol: "https" as const, hostname: mediaHost, port: "", pathname: "/**" }]
        : []),
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        port: "",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        port: "",
        pathname: "/**"
      }
    ]
  }
};

export default nextConfig;
