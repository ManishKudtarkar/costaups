import Link from "next/link";
import {
  CheckCircle2,
  FileEdit,
  Package,
  PlusCircle,
  Settings,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const supabase = await createClient();

  const [totalRes, publishedRes, draftRes, recentRes] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("is_published", false),
    supabase
      .from("products")
      .select("id, name, category, is_published, updated_at")
      .order("updated_at", { ascending: false })
      .limit(5),
  ]);

  const total = totalRes.count ?? 0;
  const published = publishedRes.count ?? 0;
  const drafts = draftRes.count ?? 0;
  const recent = recentRes.data ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Every change syncs to the public storefront instantly.
          </p>
        </div>
        <Link
          href="/products/new"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Add Product
        </Link>
      </div>

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Total Products</span>
            <Package className="h-5 w-5 text-brand-600" aria-hidden="true" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">{total}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Published</span>
            <CheckCircle2
              className="h-5 w-5 text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <p className="mt-3 text-3xl font-bold text-emerald-700">{published}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Drafts</span>
            <FileEdit className="h-5 w-5 text-amber-500" aria-hidden="true" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-700">{drafts}</p>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/products"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md"
        >
          <Package className="h-5 w-5 text-brand-600" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Manage Products
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Search, edit, publish, or delete catalog items.
          </p>
        </Link>
        <Link
          href="/products/new"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md"
        >
          <PlusCircle className="h-5 w-5 text-brand-600" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Add New Product
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Upload an image, edit specs, and publish live.
          </p>
        </Link>
        <Link
          href="/site-settings"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md"
        >
          <Settings className="h-5 w-5 text-brand-600" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Edit Site Settings
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Update hero headline, banner, and contact info.
          </p>
        </Link>
      </div>

      {/* Recently updated */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Recently Updated Products
          </h2>
        </div>
        {recent.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No products yet. Create your first product to get started.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-4 px-6 py-3.5 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    href={`/products/${item.id}`}
                    className="truncate font-semibold text-slate-900 hover:text-brand-600"
                  >
                    {item.name}
                  </Link>
                  <p className="text-xs text-slate-500">{item.category}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    item.is_published
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {item.is_published ? "Published" : "Draft"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
