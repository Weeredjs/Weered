"use client";

// The network's placeholder brand on the office's own host (James 2026-12-01:
// "Reply All ... Brand away"): the tab's icon and the page title say Reply
// All, not Weered. The Review Room (/foyer and its booking page) stays East
// Coast Employee Benefits and is left alone. The site's metadata is Weered's,
// set on the server for every host, so this rewrites it in the browser. A
// lobby or a room already answers as Reply All from the server
// (lib/networkHost.ts, 2026-12-04), in the tab and in a shared link's card.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isProHost } from "@/lib/officeFloors";

const ICON = "/brand/replyall/icon-32.png";
const SVG = "/brand/replyall/icon.svg";
const APPLE = "/brand/replyall/apple-touch-180.png";
const NAME = "Reply All";

/** "The Commons | Weered" → "The Commons · Reply All"; Weered's own default → "Reply All". */
export function officeTitle(t: string): string {
  if (!t || t.includes(NAME)) return t;
  if (/^Weered\b/.test(t)) return NAME;
  const cut = t.replace(/\s*[|—–·-]\s*Weered\b.*$/i, "").trim();
  return cut ? `${cut} · ${NAME}` : NAME;
}

export default function OfficeBrand() {
  const path = usePathname() || "/";
  const review = path.startsWith("/foyer");
  useEffect(() => {
    if (!isProHost() || review) return;
    const head = document.head;
    const paint = () => {
      const t = officeTitle(document.title);
      if (t !== document.title) document.title = t;
      for (const l of head.querySelectorAll<HTMLLinkElement>(
        'link[rel~="icon"], link[rel="shortcut icon"]',
      )) {
        const want = l.type === "image/svg+xml" ? SVG : ICON;
        if (!l.href.endsWith(want)) l.href = want;
      }
      for (const l of head.querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-icon"]'))
        if (!l.href.endsWith(APPLE)) l.href = APPLE;
    };
    paint();
    const obs = new MutationObserver(paint);
    obs.observe(head, { subtree: true, childList: true, characterData: true, attributes: true });
    return () => obs.disconnect();
  }, [path, review]);
  return null;
}
