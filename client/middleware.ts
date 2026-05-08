import { NextRequest, NextResponse } from "next/server";

// ─── HOSTNAME-BASED ADMIN SUBDOMAIN SPLIT ───────────────────
// Production has two custom domains in Amplify pointing at the SAME build:
//   * app.havyn.ng  — tenants/managers/landlords (everything except /admin)
//   * admin.havyn.ng — admins only (/admin/* and the invite-accept page)
//
// This middleware reads the request Host header and:
//   - On the admin host → block any non-admin route. Send /, /signin, etc.
//     into /admin/dashboard (or /sign-in if the user isn't authed yet).
//   - On the app host → block /admin/* and /dev-login. 302 to admin host.
//   - On localhost or 127.0.0.1 → no-op. Single host for local dev.
//
// The split is defense-in-depth on top of:
//   * server adminOriginMiddleware which rejects /admin requests whose Origin
//     header is not in ADMIN_ALLOWED_ORIGINS
//   * AdminTier guards on each admin page client-side

const ADMIN_HOST = process.env.NEXT_PUBLIC_ADMIN_HOST; // e.g. "admin.havyn.ng"
const APP_HOST = process.env.NEXT_PUBLIC_APP_HOST; // e.g. "app.havyn.ng"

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
    pathname.startsWith("/admin-invite/") ||
    pathname === "/admin-login" ||
    pathname.startsWith("/admin-login/")
  );
}

export function middleware(req: NextRequest) {
  const url = req.nextUrl;
  const hostHeader = req.headers.get("host") || "";
  const host = hostHeader.split(":")[0].toLowerCase();

  // Localhost / no-config → no-op. Lets `npm run dev` work without env vars.
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
    return NextResponse.next();
  }
  if (!ADMIN_HOST && !APP_HOST) {
    return NextResponse.next();
  }

  if (isShared(url.pathname)) {
    return NextResponse.next();
  }

  const onAdminHost = ADMIN_HOST && host === ADMIN_HOST.toLowerCase();
  const onAppHost = APP_HOST && host === APP_HOST.toLowerCase();

  if (onAdminHost) {
    // Admin host: only admin routes allowed. Bare host or any non-admin path
    // gets sent to the admin dashboard (auth guard inside the dashboard layout
    // will redirect to /sign-in if not authed).
    if (!isAdminPath(url.pathname)) {
      const dest = url.clone();
      dest.pathname = "/admin/dashboard";
      dest.search = "";
      return NextResponse.redirect(dest);
    }
    return NextResponse.next();
  }

  if (onAppHost) {
    // App host: admin routes are off-limits. Bounce to admin host so the user
    // doesn't get a confusing "section restricted" page.
    if (isAdminPath(url.pathname) || url.pathname.startsWith("/dev-login")) {
      if (ADMIN_HOST) {
        const adminUrl = new URL(`https://${ADMIN_HOST}${url.pathname}${url.search}`);
        return NextResponse.redirect(adminUrl);
      }
      // No admin host configured — return 404-equivalent.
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
