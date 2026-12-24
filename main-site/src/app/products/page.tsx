import type { Metadata } from "next";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import { getPublishedProducts } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Product Catalog",
  description: "Browse all published products with live search and category filtering.",
};

export default async function ProductsPage() {
  const products = await getPublishedProducts();

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mb-8 max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">
          Catalog
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          All Products
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Filter by category or search by product name, description, and specifications.
        </p>
      </div>

      <CatalogBrowser products={products} />
    </section>
  );
}
