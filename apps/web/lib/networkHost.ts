// Reply All's name on the server (2026-12-04). The tab's title, its icon and
// a shared link's preview card are written by the server before any of the
// app runs, and they said Weered on replyall.group: the tab flashed Weered's
// name and mark until components/office/OfficeBrand.tsx caught up, and a link
// pasted into LinkedIn or a message unfolded into a Weered card. A page whose
// metadata asks for the request's host here answers as Reply All on the
// network's own hosts. Only pages already rendered on every request use it
// (a lobby, a room), so nothing that was cached stops being cached.
import { headers } from "next/headers";
import type { Metadata } from "next";

/** The network's hosts: its own name, and the ECEB office it grew out of. */
const NETWORK = /^((www\.)?replyall\.group|(office|meet)\.eastcoastemployeebenefits\.com)$/i;

export const NETWORK_NAME = "Reply All";
export const NETWORK_ORIGIN = "https://replyall.group";

/** Whether this request came in on one of Reply All's hosts. */
export async function onNetwork(): Promise<boolean> {
  try {
    const h = await headers();
    const host = (h.get("x-forwarded-host") || h.get("host") || "")
      .split(",")[0]
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, "");
    return NETWORK.test(host);
  } catch {
    return false;
  }
}

/** A page's metadata as Reply All's: its title, icon and link-preview card. */
export function networkMetadata(o: {
  title: string;
  description: string;
  path: string;
  image: string;
  imageAlt: string;
  indexable?: boolean;
  /** The floor this page is on: installed from here, the app opens on it. */
  floor?: string;
}): Metadata {
  const url = `${NETWORK_ORIGIN}${o.path}`;
  const title = `${o.title} · ${NETWORK_NAME}`;
  return {
    title: { absolute: title },
    description: o.description,
    applicationName: NETWORK_NAME,
    // Reply All's own app manifest (app/replyall.webmanifest), not Weered's.
    manifest: o.floor
      ? `/replyall.webmanifest?floor=${encodeURIComponent(o.floor)}`
      : "/replyall.webmanifest",
    icons: {
      icon: [
        { url: "/brand/replyall/icon.svg", type: "image/svg+xml" },
        { url: "/brand/replyall/icon-32.png", sizes: "32x32", type: "image/png" },
      ],
      apple: "/brand/replyall/apple-touch-180.png",
      shortcut: "/brand/replyall/icon-32.png",
    },
    appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: NETWORK_NAME },
    openGraph: {
      title,
      description: o.description,
      url,
      type: "website",
      siteName: NETWORK_NAME,
      images: [{ url: o.image, width: 1200, height: 630, alt: o.imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: o.description,
      images: [o.image],
    },
    alternates: { canonical: url },
    ...(o.indexable === false ? { robots: { index: false, follow: false } } : {}),
  };
}
