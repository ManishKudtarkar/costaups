export type ProductSpecValue = string | number | boolean | null;

export interface ProductCategoryOption {
  value: string;
  label: string;
  hint: string;
}

export const PRODUCT_CATEGORIES: ProductCategoryOption[] = [
  { value: "UPS System", label: "UPS System", hint: "Shows under /ups" },
  { value: "Battery", label: "Battery", hint: "Shows under /products" },
  { value: "Inverter", label: "Inverter", hint: "Shows under /inverters" },
  { value: "Stabilizer", label: "Stabilizer", hint: "Shows under /stabilizers" },
  { value: "UPS Battery", label: "UPS Battery", hint: "Shows under /products?category=ups" },
  { value: "Inverter Battery", label: "Inverter Battery", hint: "Shows under /products?category=inverter" },
  { value: "Voltage Stabilizer", label: "Voltage Stabilizer", hint: "Shows under /stabilizers" },
  { value: "Lithium Battery", label: "Lithium Battery", hint: "Shows under /products?category=lithium" },
  { value: "Solar Battery", label: "Solar Battery", hint: "Shows under /products?category=solar" },
  { value: "Industrial Battery", label: "Industrial Battery", hint: "Shows under /products?category=industrial" },
  { value: "Automotive Battery", label: "Automotive Battery", hint: "Shows under /products?category=automotive" },
];

export interface Product {
  id: string;
  name: string;
  slug: string;
  category: string;
  price: number | null;
  description: string;
  image_url: string;
  specs: Record<string, ProductSpecValue>;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface HeroContent {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta_label: string;
  cta_href: string;
}

export interface AnnouncementContent {
  enabled: boolean;
  text: string;
  href: string;
}

export interface ContactContent {
  brand_name: string;
  email: string;
  phone: string;
  address: string;
  footer_note: string;
}

export interface SiteContent {
  hero: HeroContent;
  announcement: AnnouncementContent;
  contact: ContactContent;
}

export const DEFAULT_HERO: HeroContent = {
  eyebrow: "Industrial & Commercial Power",
  title: "Reliable power systems built for uptime.",
  subtitle:
    "Explore UPS systems, SMF VRLA and tubular batteries, inverters, and voltage stabilizers backed by technical selection support.",
  cta_label: "Browse Catalog",
  cta_href: "/products",
};

export const DEFAULT_ANNOUNCEMENT: AnnouncementContent = {
  enabled: false,
  text: "",
  href: "/products",
};

export const DEFAULT_CONTACT: ContactContent = {
  brand_name: "Costa Power",
  email: "sales@costaups.com",
  phone: "+91 98207 10392",
  address:
    "209, 2nd Floor, Infinity Business Park, MIDC Phase 1, Dombivli East, Thane 421203",
  footer_note: "Supply, installation, and maintenance enquiries handled across India.",
};
