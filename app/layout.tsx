import type { Metadata } from "next";
import { Geist, Newsreader } from "next/font/google";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { siteName, siteUrl } from "@/lib/site";
import "./globals.css";

const sans = Geist({ variable: "--font-site-sans", subsets: ["latin"] });
const serif = Newsreader({ variable: "--font-site-serif", subsets: ["latin"], weight: ["400", "500", "600"] });
const description = "In-home dog boarding and daycare with Alex and Sarah in Elkhorn, Nebraska.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Omaha Dog Den | Dog Boarding & Daycare in Elkhorn", template: "%s | Omaha Dog Den" },
  description,
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName,
    title: siteName,
    description,
    images: [{ url: "/dogs/george-on-deck.webp", alt: "George on the deck at Omaha Dog Den" }],
  },
  icons: { icon: { url: "/omaha-dog-den-logo.jpeg", type: "image/jpeg" } },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${serif.variable}`}>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
