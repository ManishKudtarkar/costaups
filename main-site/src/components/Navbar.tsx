import Link from "next/link";
import { Zap } from "lucide-react";
import type { AnnouncementContent, ContactContent } from "@/lib/types";

interface NavbarProps {
  contact: ContactContent;
  announcement: AnnouncementContent;
}

export function Navbar({ contact, announcement }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      {announcement.enabled && announcement.text.trim() && (
        <div className="bg-brand-900 px-4 py-2 text-center text-xs font-medium text-white sm:text-sm">
          {announcement.href ? (
            <Link
              href={announcement.href}
              className="underline decoration-white/40 underline-offset-4 transition hover:decoration-white"
            >
              {announcement.text}
            </Link>
          ) : (
            <span>{announcement.text}</span>
          )}
        </div>
      )}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Zap className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>{contact.brand_name}</span>
        </Link>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link href="/" className="transition hover:text-brand-600">
            Home
          </Link>
          <Link href="/products" className="transition hover:text-brand-600">
            Products
          </Link>
          <a
            href={`mailto:${contact.email}`}
            className="hidden rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white transition hover:bg-brand-700 sm:inline-flex"
          >
            Request Quote
          </a>
        </nav>
      </div>
    </header>
  );
}
