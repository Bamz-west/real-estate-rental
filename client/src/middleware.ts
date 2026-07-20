import { NextRequest, NextResponse } from "next/server";

// ─── HOSTNAME-BASED ADMIN SUBDOMAIN SPLIT ───────────────────
// Production has multiple custom domains in Amplify pointing at the SAME build:
//   * havyn.homes / dev.havyn.homes        — tenants/managers/landlords
//   * admin.havyn.homes / admin-dev.havyn.homes — admins only
//
// Detection order:
//   1. Explicit envs NEXT_PUBLIC_ADMIN_HOST / NEXT_PUBLIC_APP_HOST (CSV-allowed)
//   2. Convention: any host whose first label is "admin" or starts with "admin-"
//      is treated as an admin host; everything else as an app host.
//
// On the admin host → block any non-admin route (redirect to /admin/dashboard).
// On the app host  → block /admin/*, /admin-login, /admin-invite/*, /dev-login
//                    (redirect to the admin host if known, otherwise 404).
// On localhost     → no-op. Single host for local dev.

function parseHosts(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

const ADMIN_HOSTS = parseHosts(process.env.NEXT_PUBLIC_ADMIN_HOST);
const APP_HOSTS = parseHosts(process.env.NEXT_PUBLIC_APP_HOST);

// Convention fallback: "admin.foo.com" or "admin-dev.foo.com" → admin host.
function isAdminHostByConvention(host: string): boolean {
  const first = host.split(".")[0];
  return first === "admin" || first.startsWith("admin-");
}

// Given an app host, derive the matching admin host by convention.
//   "havyn.homes"      → "admin.havyn.homes"
//   "dev.havyn.homes"  → "admin-dev.havyn.homes"
//   "www.havyn.homes"  → "admin.havyn.homes"
function synthesizeAdminHost(host: string): string | null {
  const parts = host.split(".");
  if (parts.length < 2) return null;
  if (parts.length === 2) {
    // Bare apex (havyn.homes).
    return `admin.${host}`;
  }
  const first = parts[0];
  parts[0] = first === "www" ? "admin" : `admin-${first}`;
  return parts.join(".");
}

// Routes that should be reachable on EITHER host. These don't leak admin
// surface area and are needed during sign-in / Cognito callbacks.
const SHARED_PATH_PREFIXES = ["/_next", "/api", "/favicon", "/sign-in", "/signin", "/sign-up", "/signup"];

function isShared(pathname: string): boolean {
  return SHARED_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

function isAdminPath(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/admin-invite" ||
    pathname.startsWith("/admin-invite/") ||
    pathname === "/admin-login" ||
    pathname.startsWith("/admin-login/")
  );
}

export function middleware(req: NextRequest) {
  const url = req.nextUrl;
  const hostHeader = req.headers.get("host") || "";
  const host = hostHeader.split(":")[0].toLowerCase();

  // Localhost / dev → no-op. Lets `npm run dev` work without env vars.
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".amplifyapp.com")
  ) {
    return NextResponse.next();
  }

  if (isShared(url.pathname)) {
    return NextResponse.next();
  }

  // Explicit env lookup, then convention fallback.
  const onAdminHost =
    ADMIN_HOSTS.includes(host) ||
    (ADMIN_HOSTS.length === 0 && isAdminHostByConvention(host));
  const onAppHost =
    APP_HOSTS.includes(host) ||
    (APP_HOSTS.length === 0 && !isAdminHostByConvention(host));

  if (onAdminHost) {
    if (!isAdminPath(url.pathname)) {
      const dest = url.clone();
      dest.pathname = "/admin/dashboard";
      dest.search = "";
      return NextResponse.redirect(dest);
    }
    return NextResponse.next();
  }

  if (onAppHost) {
    if (isAdminPath(url.pathname) || url.pathname.startsWith("/dev-login")) {
      // Prefer an explicit admin host; otherwise infer one by swapping the
      // first label to "admin" (havyn.homes → admin.havyn.homes,
      // dev.havyn.homes → admin-dev.havyn.homes).
      const targetHost = ADMIN_HOSTS[0] || synthesizeAdminHost(host);
      if (targetHost) {
        const adminUrl = new URL(`https://${targetHost}${url.pathname}${url.search}`);
        return NextResponse.redirect(adminUrl);
      }
      return new NextResponse("Not found", { status: 404 });
    }
    return NextResponse.next();
  }

  // Unknown host (preview deploys, IP probes) → behave like the app host.
  if (isAdminPath(url.pathname)) {
    return new NextResponse("Not found", { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  // Skip Next internals and static assets — we'd waste cycles checking the
  // host on every chunk request.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)"],
};
