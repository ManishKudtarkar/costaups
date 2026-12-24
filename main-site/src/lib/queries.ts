import { supabasePublic } from "./supabase";
import type {
  AnnouncementContent,
  ContactContent,
  HeroContent,
  Product,
  SiteContent,
} from "./types";

const DEFAULT_HERO: HeroContent = {
  eyebrow: "Industrial & Commercial Power",
  title: "Reliable power systems built for uptime.",
  subtitle:
    "Explore UPS systems, SMF VRLA and tubular batteries, inverters, and voltage stabilizers backed by technical selection support.",
  cta_label: "Browse Catalog",
  cta_href: "/products",
};

const DEFAULT_ANNOUNCEMENT: AnnouncementContent = {
  enabled: false,
  text: "",
  href: "/products",
};

const DEFAULT_CONTACT: ContactContent = {
  brand_name: "Costa Power",
  email: "sales@costaups.com",
  phone: "+91 98207 10392",
  address:
    "209, 2nd Floor, Infinity Business Park, MIDC Phase 1, Dombivli East, Thane 421203",
  footer_note: "Supply, installation, and maintenance enquiries handled across India.",
};

export function formatPrice(price: number | null): string {
  if (price === null || Number.isNaN(Number(price))) {
    return "Request a quote";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(price));
}

export async function getPublishedProducts(): Promise<Product[]> {
  const { data, error } = await supabasePublic
    .from("products")
    .select(
      "id, name, slug, category, price, description, image_url, specs, is_published, created_at, updated_at"
    )
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[main-site] Failed to fetch published products:", error.message);
    return [];
  }

  return (data ?? []) as Product[];
}

export async function getPublishedProductBySlug(
  slug: string
): Promise<Product | null> {
  const { data, error } = await supabasePublic
    .from("products")
    .select(
      "id, name, slug, category, price, description, image_url, specs, is_published, created_at, updated_at"
    )
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();

  if (error) {
    console.error(`[main-site] Failed to fetch product "${slug}":`, error.message);
    return null;
  }

  return (data as Product | null) ?? null;
}

export async function getRelatedProducts(
  category: string,
  excludeId: string,
  limit = 4
): Promise<Product[]> {
  const { data, error } = await supabasePublic
    .from("products")
    .select(
      "id, name, slug, category, price, description, image_url, specs, is_published, created_at, updated_at"
    )
    .eq("is_published", true)
    .eq("category", category)
    .neq("id", excludeId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return [];
  }

  return (data ?? []) as Product[];
}

export async function getSiteContent(): Promise<SiteContent> {
  const { data, error } = await supabasePublic
    .from("site_data")
    .select("key, value");

  if (error || !data) {
    if (error) {
      console.error("[main-site] Failed to fetch site_data:", error.message);
    }
    return {
      hero: DEFAULT_HERO,
      announcement: DEFAULT_ANNOUNCEMENT,
      contact: DEFAULT_CONTACT,
    };
  }

  const map = new Map<string, Record<string, unknown>>();
  for (const row of data) {
    if (row.key && row.value && typeof row.value === "object") {
      map.set(row.key, row.value as Record<string, unknown>);
    }
  }

  return {
    hero: { ...DEFAULT_HERO, ...(map.get("hero") ?? {}) } as HeroContent,
    announcement: {
      ...DEFAULT_ANNOUNCEMENT,
      ...(map.get("announcement") ?? {}),
    } as AnnouncementContent,
    contact: { ...DEFAULT_CONTACT, ...(map.get("contact") ?? {}) } as ContactContent,
  };
}
