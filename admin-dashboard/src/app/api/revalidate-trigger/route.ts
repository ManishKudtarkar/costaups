import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Authenticated server-side webhook proxy.
 * Verifies the logged-in admin session before forwarding the POST request
 * with the server-only REVALIDATE_SECRET header to main-site/api/revalidate.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  if (user.app_metadata?.role !== "admin") {
    return NextResponse.json(
      { ok: false, error: "Forbidden: admin role required" },
      { status: 403 }
    );
  }

  const mainSiteUrl = process.env.NEXT_PUBLIC_MAIN_SITE_URL?.replace(/\/+$/, "");
  const secret = process.env.REVALIDATE_SECRET;

  if (!mainSiteUrl || !secret) {
    return NextResponse.json(
      {
        ok: false,
        error: "NEXT_PUBLIC_MAIN_SITE_URL or REVALIDATE_SECRET is not configured.",
      },
      { status: 500 }
    );
  }

  let body: { slug?: string; paths?: string[] } = {};
  try {
    body = (await request.json()) as { slug?: string; paths?: string[] };
  } catch {
    body = {};
  }

  try {
    const res = await fetch(`${mainSiteUrl}/api/revalidate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidate-secret": secret,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error:
            (data as { error?: string }).error ||
            `Main site returned HTTP ${res.status}`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, result: data });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not reach main site revalidation endpoint.",
      },
      { status: 502 }
    );
  }
}
