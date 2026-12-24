export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function formatPrice(price: number | null): string {
  if (price === null || Number.isNaN(Number(price))) {
    return "Quote only";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(price));
}

export function extractStoragePath(publicUrl: string): string | null {
  const marker = "/storage/v1/object/public/product-images/";
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length));
}

/**
 * Triggers the main site's instant revalidation via this admin app's
 * server-side proxy so REVALIDATE_SECRET is never exposed to the browser.
 */
export async function triggerMainSiteRevalidation(payload?: {
  slug?: string;
  paths?: string[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("/api/revalidate-trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && data.ok), error: data.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to trigger sync.",
    };
  }
}
