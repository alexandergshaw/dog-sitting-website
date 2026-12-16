import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { Geist, Newsreader } from "next/font/google";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { foregroundForBackground } from "@/lib/site-appearance";
import { brandUrl, publicBrand } from "@/lib/site-brand";
import { publicAppearance, publicTypography } from "@/lib/site-content";
import { publicTypographyCss } from "@/lib/site-typography";
import { siteName, siteUrl } from "@/lib/site";
import "./globals.css";

const sans = Geist({ variable: "--font-site-sans", subsets: ["latin"] });
const serif = Newsreader({ variable: "--font-site-serif", subsets: ["latin"], weight: ["400", "500", "600"] });
const description = "In-home dog boarding and daycare with Alex and Sarah in Elkhorn, Nebraska.";

const siteMetadata: Metadata = {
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
};

export async function generateMetadata(): Promise<Metadata> {
  const brand = await publicBrand();
  return { ...siteMetadata, icons: { icon: { url: brandUrl(brand, "favicon"), type: "image/png" } } };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [{ order, background, buttonRadius, photoRadius }, brand, typography] =
    await Promise.all([publicAppearance(), publicBrand(), publicTypography()]);
  const logo = brandUrl(brand, "logo");
  const style = {
    "--owner-background": background ?? undefined,
    "--owner-ink": background ? foregroundForBackground(background) : undefined,
    "--owner-button-radius": buttonRadius === null ? undefined : buttonRadius + "px",
    "--owner-photo-radius": photoRadius === null ? undefined : photoRadius + "px",
  } as CSSProperties;
  const typographyCss = publicTypographyCss(typography);
  return (
    <html lang="en">
      <body className={`${sans.variable} ${serif.variable}`} style={style} data-custom-background={background ? "" : undefined}>
        {typographyCss && <style>{typographyCss}</style>}
        <SiteHeader order={order} logo={logo} />
        {children}
        <SiteFooter logo={logo} />
      </body>
    </html>
  );
}
