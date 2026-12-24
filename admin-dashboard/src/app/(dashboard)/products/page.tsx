import { ProductsTable } from "@/components/ProductsTable";
import { createClient } from "@/lib/supabase/server";
import type { Product } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select(
      "id, name, slug, category, price, description, image_url, specs, is_published, created_at, updated_at"
    )
    .order("created_at", { ascending: false });

  return <ProductsTable initialProducts={(data ?? []) as Product[]} />;
}
