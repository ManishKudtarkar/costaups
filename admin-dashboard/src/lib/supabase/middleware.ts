import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function isAdminFromMetadata(appMetadata: unknown): boolean {
  if (!appMetadata || typeof appMetadata !== "object") return false;
  return (appMetadata as Record<string, unknown>).role === "admin";
}

function copyCookiesAndCacheHeaders(
  source: NextResponse,
  target: NextResponse
): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);
    if (value) target.headers.set(header, value);
  }
  // Never allow CDNs/proxies to cache authenticated responses or redirects.
  target.headers.set("Cache-Control", "private, no-store");
  return target;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  // Always create a new client per request (required for Vercel Fluid compute).
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    key,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          if (headers) {
            Object.entries(headers).forEach(([headerKey, value]) =>
              supabaseResponse.headers.set(headerKey, value)
            );
          }
        },
      },
    }
  );

  // Do NOT run logic between createServerClient and getClaims().
  // getClaims() verifies the JWT signature and refreshes expiring tokens.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname.startsWith("/login");
  const isAuthRoute = pathname.startsWith("/auth");
  const isPublicAuthPath = isLoginPage || isAuthRoute;
  const isAdmin = Boolean(claims) && isAdminFromMetadata(claims?.app_metadata);

  if (!claims && !isPublicAuthPath) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.redirect(loginUrl)
    );
  }

  // Authenticated user without app_metadata.role = 'admin' is denied access.
  if (claims && !isAdmin && !isPublicAuthPath) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("error", "unauthorized");
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.redirect(loginUrl)
    );
  }

  if (claims && isAdmin && isLoginPage) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    homeUrl.search = "";
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.redirect(homeUrl)
    );
  }

  supabaseResponse.headers.set("Cache-Control", "private, no-store");
  return supabaseResponse;
}
