import type { Metadata } from "next";
import type { ReactNode } from "react";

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

export default function NetLayout({ children }: { children: ReactNode }) {
  return children;
}
