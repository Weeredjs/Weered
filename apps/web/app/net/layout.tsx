import type { Metadata } from "next";
import type { ReactNode } from "react";
import { safeJsonLd } from "@/lib/jsonLd";

// Reply All's own pages (About, Pricing, Tools ...) are the network's, in a
// shared link too: its name, icon and card, not the site-wide Weered ones each
// page would otherwise inherit from app/layout.tsx. A page's own title and
// description still win.
const CARD = "https://replyall.group/og/lobby/commons?brand=replyall";
const ABOUT = "The network for people in group benefits and insurance.";

export const metadata: Metadata = {
  applicationName: "Reply All",
  icons: {
    icon: [
      { url: "/brand/replyall/icon.svg", type: "image/svg+xml" },
      { url: "/brand/replyall/icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/brand/replyall/icon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/brand/replyall/apple-touch-180.png",
    shortcut: "/brand/replyall/icon-32.png",
  },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Reply All" },
  openGraph: {
    title: "Reply All",
    description: ABOUT,
    siteName: "Reply All",
    type: "website",
    images: [{ url: CARD, width: 1200, height: 630, alt: "Reply All" }],
  },
  twitter: { card: "summary_large_image", title: "Reply All", description: ABOUT, images: [CARD] },
  alternates: { canonical: null },
};

// What Reply All is, for search engines and AI search (Daily Ops for James,
// 2026-12-05): the company, its site, no prices.
const ORG_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Reply All",
  url: "https://replyall.group",
  logo: "https://replyall.group/brand/replyall/icon-512.png",
  description:
    "A live network for Canada's group benefits and insurance professionals: every firm gets its own floor, and the Commons is the open floor.",
  foundingLocation: "Halifax, Nova Scotia",
  parentOrganization: { "@type": "Organization", name: "Scotia Blue Technology" },
};
const SITE_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Reply All",
  url: "https://replyall.group",
};

export default function NetLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(ORG_LD) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(SITE_LD) }}
      />
      {children}
    </>
  );
}
