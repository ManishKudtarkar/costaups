import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { getSiteContent } from "@/lib/queries";
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { contact, hero } = await getSiteContent();
  return {
    title: {
      default: `${contact.brand_name} | ${hero.title}`,
      template: `%s | ${contact.brand_name}`,
    },
    description: hero.subtitle,
    metadataBase: new URL(
      process.env.NEXT_PUBLIC_SITE_URL || "https://mybrand.vercel.app"
    ),
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const site = await getSiteContent();

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <Navbar contact={site.contact} announcement={site.announcement} />
        <main className="flex-1">{children}</main>
        <Footer contact={site.contact} />
      </body>
    </html>
  );
}
