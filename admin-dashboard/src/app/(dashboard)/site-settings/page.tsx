import { SiteSettingsForm } from "@/components/SiteSettingsForm";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_ANNOUNCEMENT,
  DEFAULT_CONTACT,
  DEFAULT_HERO,
  type AnnouncementContent,
  type ContactContent,
  type HeroContent,
  type SiteContent,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SiteSettingsPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("site_data").select("key, value");

  const map = new Map<string, Record<string, unknown>>();
  for (const row of data ?? []) {
    if (row.key && row.value && typeof row.value === "object") {
      map.set(row.key, row.value as Record<string, unknown>);
    }
  }

  const initialContent: SiteContent = {
    hero: { ...DEFAULT_HERO, ...(map.get("hero") ?? {}) } as HeroContent,
    announcement: {
      ...DEFAULT_ANNOUNCEMENT,
      ...(map.get("announcement") ?? {}),
    } as AnnouncementContent,
    contact: {
      ...DEFAULT_CONTACT,
      ...(map.get("contact") ?? {}),
    } as ContactContent,
  };

  return <SiteSettingsForm initialContent={initialContent} />;
}
