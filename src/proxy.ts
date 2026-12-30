import NextAuth from "next-auth"
import authConfig from "./auth.config"
import { NextRequest, NextResponse } from "next/server"
import { hasAdminRouteAccess, getFirstAllowedAdminRoute } from "./lib/admin-permissions"

const { auth } = NextAuth(authConfig);

// Root domain — subdomains of this are treated as reseller stores
const ROOT_DOMAIN = (
  process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXTAUTH_URL ||
  'janopriyo.com'
)
  .replace(/^https?:\/\//i, '')
  .replace(/^www\./i, '')
  .split('/')[0]
  .split(':')[0]
  .toLowerCase();
// Subdomains reserved for the main platform (not reseller stores)
const RESERVED_SUBDOMAINS = new Set(['www', 'admin', 'api', 'app', 'mail', 'smtp', 'ftp', 'cdn', 'static']);

// Edge-local in-memory cache for custom domain -> subdomain lookups (avoids repeated serverless calls)
const customDomainCache = new Map<string, { subdomain: string | null; expiresAt: number }>();
const CUSTOM_DOMAIN_FOUND_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for confirmed domains
const CUSTOM_DOMAIN_MISS_TTL_MS = 60 * 1000; // 1 minute for not-found so newly added domains go live fast

function extractSubdomain(hostname: string): string | null {
  const host = hostname.split(':')[0];

  // During local development — skip subdomain routing
  if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return null;
  }

  if (host.endsWith(`.${ROOT_DOMAIN}`)) {
    const sub = host.slice(0, host.length - ROOT_DOMAIN.length - 1);
    if (!sub || RESERVED_SUBDOMAINS.has(sub)) return null;
    return sub;
  }

  return null;
}

function getSafeRedirectUrl(req: any, path: string): URL {
  const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || (req.url && req.url.startsWith('https:') ? 'https' : 'http');
  if (forwardedHost && !forwardedHost.startsWith('localhost:') && forwardedHost !== 'localhost' && forwardedHost !== '127.0.0.1') {
    return new URL(path, `${forwardedProto}://${forwardedHost}`);
  }
  return new URL(path, req.nextUrl);
}

export async function proxy(req: NextRequest, ctx: any) {
  const { nextUrl } = req;
  const hostname = req.headers.get('host') || '';

  // Redirect /track-order/:id -> /track-order?id=:id so all email tracking links use the main tracker route cleanly
  if (nextUrl.pathname.startsWith('/track-order/') && nextUrl.pathname.length > '/track-order/'.length) {
    const rawTrackId = nextUrl.pathname.slice('/track-order/'.length).replace(/\/+$/, '');
    if (rawTrackId && !rawTrackId.includes('/')) {
      let cleanTrackId = rawTrackId;
      try {
        cleanTrackId = decodeURIComponent(rawTrackId);
      } catch {}
      return NextResponse.redirect(getSafeRedirectUrl(req, `/track-order?id=${encodeURIComponent(cleanTrackId)}`));
    }
  }

  // ── 1. Multi-Tenant Subdomain & Custom Domain Routing ──────────────────────
  let targetSubdomain = extractSubdomain(hostname);
  const cleanHost = hostname.split(':')[0].toLowerCase();

  // If not a subdomain of ${process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'store.com'}, and not localhost/IP, check if it's a custom domain
  if (cleanHost &&
      ROOT_DOMAIN &&
      !nextUrl.pathname.startsWith('/api/') &&
      !targetSubdomain && 
      cleanHost !== 'localhost' && 
      cleanHost !== '127.0.0.1' && 
      !cleanHost.endsWith('.vercel.app') &&
      !/^\d+\.\d+\.\d+\.\d+$/.test(cleanHost) &&
      cleanHost !== ROOT_DOMAIN &&
      cleanHost !== `www.${ROOT_DOMAIN}`) {
    const cached = customDomainCache.get(cleanHost);
    if (cached && cached.expiresAt > Date.now()) {
      targetSubdomain = cached.subdomain;
    } else {
      try {
        // Lookup custom domain via internal origin fetch
        const lookupUrl = new URL(`/api/reseller/domain-lookup?domain=${encodeURIComponent(cleanHost)}`, nextUrl.origin);
        const res = await fetch(lookupUrl.toString(), {
          headers: { 'x-internal-lookup': 'true' },
          next: { revalidate: 31536000, tags: ['settings', 'reseller-domains'] } // 1 year; purged on Save Configuration
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          const resolved = data.found && data.subdomain ? data.subdomain : null;
          if (customDomainCache.size >= 500) {
            customDomainCache.clear();
          }
          customDomainCache.set(cleanHost, {
            subdomain: resolved,
            expiresAt: Date.now() + (resolved ? CUSTOM_DOMAIN_FOUND_TTL_MS : CUSTOM_DOMAIN_MISS_TTL_MS),
          });
          if (resolved) {
            targetSubdomain = resolved;
          }
        }
      } catch (err) {
        console.error('Custom domain lookup failed in proxy:', err);
      }
    }
  }

  const isAuthRoute = nextUrl.pathname.startsWith("/login") || 
                      nextUrl.pathname.startsWith("/register") || 
                      nextUrl.pathname.startsWith("/forgot-password") || 
                      nextUrl.pathname.startsWith("/reset-password");

  if (targetSubdomain) {
    if (nextUrl.pathname === '/favicon.ico') {
      const url = nextUrl.clone();
      url.pathname = `/api/store/${targetSubdomain}/favicon`;
      return NextResponse.rewrite(url);
    }

    // ── Reseller Dashboard via own domain ──────────────────────────────
    // If the reseller visits /reseller, /reseller-dashboard, /reseller-panel, or any subpath
    // from their own shop domain, rewrite it to the storefront reseller-panel route.
    const isResellerPanelRoute =
      nextUrl.pathname === '/reseller' ||
      nextUrl.pathname.startsWith('/reseller/') ||
      nextUrl.pathname === '/reseller-dashboard' ||
      nextUrl.pathname.startsWith('/reseller-dashboard/') ||
      nextUrl.pathname === '/reseller-panel' ||
      nextUrl.pathname.startsWith('/reseller-panel/');

    let resellerSubPath = '';
    if (isResellerPanelRoute) {
      const stripped = nextUrl.pathname
        .replace(/^\/(reseller-dashboard|reseller-panel|reseller)/, '')
        .replace(/^\//, '');
      if (stripped) {
        resellerSubPath = `/${stripped}`;
      }
    }

    const isStorefrontExemptPath = 
      nextUrl.pathname === '/forgot-password' || 
      nextUrl.pathname === '/reset-password';

    const rewrittenPath = isResellerPanelRoute
      ? `/store/${targetSubdomain}/reseller-panel${resellerSubPath}`
      : isStorefrontExemptPath
      ? nextUrl.pathname
      : `/store/${targetSubdomain}${nextUrl.pathname === '/' ? '' : nextUrl.pathname}`;

    const url = nextUrl.clone();
    url.pathname = rewrittenPath;
    
    // To pass headers to Server Components (like app/layout.tsx headers()), 
    // we must set them on the request object for the rewrite.
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set('x-reseller-subdomain', targetSubdomain);
    requestHeaders.set('x-pathname', nextUrl.pathname);

    const response = NextResponse.rewrite(url, {
      request: {
        headers: requestHeaders,
      }
    });

    // Also set on response just in case
    response.headers.set('x-reseller-subdomain', targetSubdomain);
    response.headers.set('x-pathname', nextUrl.pathname);
    return response;
  }

  if (nextUrl.pathname === '/reseller-dashboard' || nextUrl.pathname.startsWith('/reseller-dashboard/')) {
    const sub = nextUrl.pathname.replace(/^\/reseller-dashboard/, '') || '/dashboard';
    const target = sub === '/' ? '/dashboard' : (sub.startsWith('/') ? sub : `/${sub}`);
    return NextResponse.redirect(getSafeRedirectUrl(req, `/reseller${target}`));
  }

  const isAdminRoute = nextUrl.pathname.startsWith("/admin");
  const isResellerRoute = nextUrl.pathname.startsWith("/reseller") && !nextUrl.pathname.startsWith("/reseller-program");
  const isProtectedDashboard =
    nextUrl.pathname === "/dashboard" ||
    (nextUrl.pathname.startsWith("/dashboard/") && nextUrl.pathname !== "/dashboard/wishlist");

  if (isAuthRoute || isAdminRoute || isResellerRoute || isProtectedDashboard) {
    return (authProxy as any)(req, ctx);
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-pathname', nextUrl.pathname);
  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set('x-pathname', nextUrl.pathname);
  return response;
}

const authProxy = auth(async (req) => {
  const { nextUrl } = req;
  const isLoggedIn = !!req.auth;
  const role = (req.auth?.user as any)?.role as string | undefined;
  const isAuthRoute = nextUrl.pathname.startsWith("/login") ||
                      nextUrl.pathname.startsWith("/register") ||
                      nextUrl.pathname.startsWith("/forgot-password") ||
                      nextUrl.pathname.startsWith("/reset-password");
  const isAdminRoute = nextUrl.pathname.startsWith("/admin");
  const isResellerRoute = nextUrl.pathname.startsWith("/reseller") && !nextUrl.pathname.startsWith("/reseller-program");

  // ── 2. Reseller dashboard protection ──────────────────────────────────────
  const isResellerRegisterPage = nextUrl.pathname === '/reseller/register';

  if (isResellerRoute) {
    if (!isLoggedIn) {
      if (!isResellerRegisterPage) {
        return NextResponse.redirect(getSafeRedirectUrl(req, "/login"));
      }
    } else {
      // /reseller/register is open to any logged-in user (so customers can apply)
      if (!isResellerRegisterPage && (!role || !['reseller', 'admin', 'super_admin'].includes(role))) {
        return NextResponse.redirect(getSafeRedirectUrl(req, "/"));
      }
    }
  }

  // ── 3. Redirect logged-in users away from auth pages ──────────────────────
  if (isAuthRoute && isLoggedIn) {
    if (role === "store_manager") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/orders"));
    }
    if (role === "admin" || role === "super_admin") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/dashboard"));
    }
    if (role === "manager" || role === "moderator") {
      const adminPermissions = (req.auth?.user as any)?.adminPermissions as string[] | undefined;
      return NextResponse.redirect(getSafeRedirectUrl(req, getFirstAllowedAdminRoute(role, adminPermissions)));
    }
    if (role === "reseller") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/reseller/dashboard"));
    }
    return NextResponse.redirect(getSafeRedirectUrl(req, "/"));
  }

  // ── 4. Admin route protection ──────────────────────────────────────────────
  if (isAdminRoute) {
    if (!isLoggedIn) {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/login"));
    }

    if (role !== "admin" && role !== "super_admin" && role !== "manager" && role !== "moderator" && role !== "store_manager") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/"));
    }

    if (role === "store_manager") {
      const isAllowedForWarehouseManager =
        nextUrl.pathname === "/admin/orders" ||
        nextUrl.pathname.startsWith("/admin/orders/") ||
        nextUrl.pathname === "/admin/courier-hub" ||
        nextUrl.pathname.startsWith("/admin/courier-hub/");
      if (!isAllowedForWarehouseManager) {
        return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/orders"));
      }
    }

    if (role === "manager" || role === "moderator") {
      const adminPermissions = (req.auth?.user as any)?.adminPermissions as string[] | undefined;
      const isPathAllowed = hasAdminRouteAccess(role, adminPermissions, nextUrl.pathname, nextUrl.searchParams);
      if (!isPathAllowed) {
        const fallback = getFirstAllowedAdminRoute(role, adminPermissions);
        const fallbackPath = fallback.split("?")[0];
        if (nextUrl.pathname !== fallbackPath) {
          return NextResponse.redirect(getSafeRedirectUrl(req, fallback));
        }
      }
    }

    // /admin/system-design is strictly super_admin only; other System Settings routes are allowed for manager/moderator only if explicitly granted in adminPermissions
    if (nextUrl.pathname.startsWith("/admin/system-design") && role !== "super_admin") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/dashboard"));
    }
    const superAdminOnlyPaths = [
      "/admin/activity-logs",
      "/admin/coupons",
      "/admin/settings",
      "/admin/marketing",
      "/admin/subscribers",
      "/admin/cloud-usage",
    ];
    if (
      superAdminOnlyPaths.some(
        (p) => nextUrl.pathname === p || nextUrl.pathname.startsWith(p + "/")
      ) &&
      role !== "super_admin" &&
      role !== "manager" &&
      role !== "moderator"
    ) {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/dashboard"));
    }
  }

  // ── 5. /dashboard redirect ─────────────────────────────────────────────────
  // Note: /dashboard/wishlist is customer-facing and must never redirect away!
  if (nextUrl.pathname === "/dashboard") {
    if (role === "store_manager") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/orders"));
    }
    if (role === "admin" || role === "super_admin") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/admin/dashboard"));
    }
    if (role === "manager" || role === "moderator") {
      const adminPermissions = (req.auth?.user as any)?.adminPermissions as string[] | undefined;
      const target = getFirstAllowedAdminRoute(role, adminPermissions);
      if (target !== "/dashboard") {
        return NextResponse.redirect(getSafeRedirectUrl(req, target));
      }
    }
    if (role === "reseller") {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/reseller/dashboard"));
    }
    if (!isLoggedIn) {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/login"));
    }
  } else if (nextUrl.pathname.startsWith("/dashboard/") && nextUrl.pathname !== "/dashboard/wishlist") {
    if (!isLoggedIn) {
      return NextResponse.redirect(getSafeRedirectUrl(req, "/login"));
    }
  }

  req.headers.set('x-pathname', nextUrl.pathname);
  const response = NextResponse.next({
    request: { headers: req.headers },
  });
  response.headers.set('x-pathname', nextUrl.pathname);
  return response;
});

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|sitemap.xml|robots.txt|manifest.json|manifest.webmanifest|sw.js|assets|icons|.*\\.(?:png|jpg|jpeg|gif|webp|svg|woff|woff2|ttf|css|js)$).*)',
  ],
};
