import { timingSafeEqual } from "crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

function secretsMatch(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const providedSecret = request.headers.get("x-revalidate-secret");
  const expectedSecret = process.env.REVALIDATE_SECRET;

  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: "REVALIDATE_SECRET is not configured on main-site." },
      { status: 500 }
    );
  }

  if (!secretsMatch(providedSecret, expectedSecret)) {
    return NextResponse.json(
      { ok: false, error: "Invalid revalidation secret." },
      { status: 401 }
    );
  }

  let body: { slug?: string; paths?: string[] } = {};
  try {
    body = (await request.json()) as { slug?: string; paths?: string[] };
  } catch {
    // Empty body is valid — we still revalidate core routes below
  }

  const revalidated: string[] = [];

  revalidatePath("/");
  revalidated.push("/");

  revalidatePath("/products");
  revalidated.push("/products");

  revalidatePath("/products/[slug]", "page");
  revalidated.push("/products/[slug]");

  if (body.slug && typeof body.slug === "string") {
    const cleanSlug = body.slug.replace(/[^a-z0-9-]/gi, "");
    if (cleanSlug) {
      revalidatePath(`/products/${cleanSlug}`);
      revalidated.push(`/products/${cleanSlug}`);
    }
  }

  if (Array.isArray(body.paths)) {
    for (const path of body.paths) {
      if (typeof path === "string" && path.startsWith("/") && !path.startsWith("//")) {
        revalidatePath(path);
        if (!revalidated.includes(path)) {
          revalidated.push(path);
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    revalidated,
    timestamp: new Date().toISOString(),
  });
}
