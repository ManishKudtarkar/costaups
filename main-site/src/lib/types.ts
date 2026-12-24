export type ProductSpecValue = string | number | boolean | null;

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
