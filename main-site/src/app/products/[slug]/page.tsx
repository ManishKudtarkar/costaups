import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Package, Phone } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import {
  formatPrice,
  getPublishedProductBySlug,
  getRelatedProducts,
  getSiteContent,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

interface ProductDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ProductDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublishedProductBySlug(slug);

  if (!product) {
    return { title: "Product Not Found" };
  }

  return {
    title: product.name,
    description: product.description,
    openGraph: {
      title: product.name,
      description: product.description,
      images: product.image_url ? [{ url: product.image_url }] : undefined,
    },
  };
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { slug } = await params;
  const [product, site] = await Promise.all([
    getPublishedProductBySlug(slug),
    getSiteContent(),
  ]);

  if (!product) {
    notFound();
  }

  const related = await getRelatedProducts(product.category, product.id, 3);
  const specEntries = Object.entries(product.specs ?? {});

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <Link
        href="/products"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-brand-600"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Catalog
      </Link>

      <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:items-start">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {product.image_url ? (
            <Image
              src={product.image_url}
              alt={product.name}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-contain p-6"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-300">
              <Package className="h-16 w-16" aria-hidden="true" />
            </div>
          )}
        </div>

        <div>
          <span className="inline-flex rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            {product.category}
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {product.name}
          </h1>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {formatPrice(product.price)}
          </p>
          <p className="mt-5 whitespace-pre-line text-base leading-7 text-slate-600">
            {product.description}
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={`mailto:${site.contact.email}?subject=${encodeURIComponent(
                `Enquiry: ${product.name}`
              )}`}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              Request a Quote
            </a>
            {site.contact.phone && (
              <a
                href={`tel:${site.contact.phone.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                {site.contact.phone}
              </a>
            )}
          </div>

          {specEntries.length > 0 && (
            <div className="mt-10 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Specifications
                </h2>
              </div>
              <dl className="divide-y divide-slate-100">
                {specEntries.map(([key, value]) => (
                  <div
                    key={key}
                    className="grid grid-cols-3 gap-4 px-5 py-3 text-sm"
                  >
                    <dt className="font-medium text-slate-500">{key}</dt>
                    <dd className="col-span-2 text-slate-900">{String(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-16 border-t border-slate-200 pt-12">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Related in {product.category}
          </h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
