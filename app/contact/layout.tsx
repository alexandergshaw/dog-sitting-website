import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact",
  description: "Email Alex and Sarah about dog boarding, daycare, and meet-and-greets in Elkhorn.",
  alternates: { canonical: "/contact" },
};

export default function ContactLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
