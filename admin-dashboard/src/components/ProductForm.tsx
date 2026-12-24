"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { useState } from "react";
import { ImageUploader } from "./ImageUploader";
import { SpecsEditor, type SpecRow } from "./SpecsEditor";
import { createClient } from "@/lib/supabase/client";
import { PRODUCT_CATEGORIES, type Product } from "@/lib/types";
import { slugify, triggerMainSiteRevalidation } from "@/lib/utils";

interface ProductFormProps {
  initialProduct?: Product;
}

export function ProductForm({ initialProduct }: ProductFormProps) {
  const router = useRouter();
  const isEdit = Boolean(initialProduct);

  const [name, setName] = useState(initialProduct?.name ?? "");
  const [slug, setSlug] = useState(initialProduct?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(isEdit);
  const [category, setCategory] = useState(
    initialProduct?.category || PRODUCT_CATEGORIES[0].value
  );
  const selectedCategoryHint = PRODUCT_CATEGORIES.find(
    (c) => c.value === category
  )?.hint;
  const [price, setPrice] = useState(
    initialProduct?.price !== null && initialProduct?.price !== undefined
      ? String(initialProduct.price)
      : ""
  );
  const [description, setDescription] = useState(
    initialProduct?.description ?? ""
  );
  const [imageUrl, setImageUrl] = useState(initialProduct?.image_url ?? "");
  const [isPublished, setIsPublished] = useState(
    initialProduct?.is_published ?? true
  );
  const [specsRows, setSpecsRows] = useState<SpecRow[]>(() =>
    Object.entries(initialProduct?.specs ?? {}).map(([key, value]) => ({
      key,
      value: String(value ?? ""),
    }))
  );

  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugEdited) {
      setSlug(slugify(value));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);

    const cleanName = name.trim();
    const cleanSlug = slugify(slug || cleanName);
    if (!cleanName) {
      setError("Product name is required.");
      return;
    }
    if (!cleanSlug) {
      setError("A valid URL slug is required.");
      return;
    }

    const parsedPrice = price.trim() === "" ? null : Number(price);
    if (parsedPrice !== null && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      setError("Price must be blank or a non-negative number.");
      return;
    }

    const specs: Record<string, string> = {};
    for (const row of specsRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k) specs[k] = v;
    }

    const payload = {
      name: cleanName,
      slug: cleanSlug,
      category: category.trim() || "General",
      price: parsedPrice,
      description: description.trim(),
      image_url: imageUrl.trim(),
      specs,
      is_published: isPublished,
    };

    setSaving(true);
    try {
      const supabase = createClient();

      if (isEdit && initialProduct) {
        const { error: updateErr } = await supabase
          .from("products")
          .update(payload)
          .eq("id", initialProduct.id);

        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase
          .from("products")
          .insert(payload);

        if (insertErr) throw insertErr;
      }

      const syncResult = await triggerMainSiteRevalidation({ slug: cleanSlug });
      if (!syncResult.ok) {
        setStatusMessage(
          `Saved to database, but live-site sync returned an issue: ${syncResult.error ?? "unknown error"}`
        );
        return;
      }

      router.push("/products");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save product."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-600"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Products
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {isEdit ? "Edit Product" : "New Product"}
          </h1>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          {saving ? "Saving…" : isEdit ? "Update Product" : "Create Product"}
        </button>
      </div>

      {error && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}
      {statusMessage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {statusMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Basic Details
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="product-name"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Product Name *
                </label>
                <input
                  id="product-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. APC 10 kVA SRV10KUXI Online UPS"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="product-slug"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  URL Slug *
                </label>
                <input
                  id="product-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(e.target.value);
                  }}
                  placeholder="apc-10kva-srv10kuxi-online-ups"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="product-category"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Category *
                </label>
                <select
                  id="product-category"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  {PRODUCT_CATEGORIES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  {!PRODUCT_CATEGORIES.some((opt) => opt.value === category) &&
                    category && <option value={category}>{category}</option>}
                </select>
                {selectedCategoryHint && (
                  <p className="mt-1 text-xs text-slate-500">
                    {selectedCategoryHint} &amp; /catalogue
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="product-description"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="product-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe key features, ideal applications, and sizing notes…"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Product Image
            </h2>
            <ImageUploader
              value={imageUrl}
              onChange={setImageUrl}
              slugHint={slug || name}
            />
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Specifications (Key-Value JSONB)
            </h2>
            <SpecsEditor rows={specsRows} onChange={setSpecsRows} />
          </div>
        </div>

        <div className="space-y-6">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Visibility &amp; Pricing
            </h2>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {isPublished ? "Published" : "Draft"}
                </p>
                <p className="text-xs text-slate-500">
                  {isPublished
                    ? "Visible on the public website"
                    : "Hidden from public visitors"}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPublished}
                onClick={() => setIsPublished((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition ${
                  isPublished ? "bg-emerald-500" : "bg-slate-300"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    isPublished ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div>
              <label
                htmlFor="product-price"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Price (INR, optional)
              </label>
              <input
                id="product-price"
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Leave blank for Request a quote"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
