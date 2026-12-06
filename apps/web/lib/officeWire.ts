// The wire (James 2026-11-30): trade press headlines on the office's landing
// floor (api lib/officeWire.ts). Headline, source, date, the feed's own deck
// and picture; every link opens the publisher's own page.

// Group benefits' desks (the Commons' board filters by them); another trade has its own.
export type WireDesk = string;

export type WireItem = {
  title: string;
  url: string;
  date: string;
  source: string;
  desk: WireDesk;
  snippet: string;
  image?: string;
};

export const WIRE_DESKS: { id: WireDesk | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "benefits", label: "Benefits" },
  { id: "insurance", label: "Insurance" },
  { id: "employers", label: "Employers" },
  { id: "advisors", label: "Advisors" },
  { id: "regulators", label: "Regulators" },
];

// The office host's fetch shim sends api.weered.ca to its own /api.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

const httpsOnly = (u: unknown): string => {
  const v = String(u || "");
  return /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : "";
};

/** The wire: the building's (group benefits), or a floor's own trade's when
 *  a floor is named (api lib/industries.ts). january: count down to it. */
export async function loadWire(
  floor = "",
): Promise<{ items: WireItem[]; updatedAt: string; january: boolean } | null> {
  try {
    const r = await fetch(
      `${API}/office/wire${floor ? `?floor=${encodeURIComponent(floor)}` : ""}`,
    );
    const j = await r.json();
    if (!j?.ok || !Array.isArray(j.items)) return null;
    const items: WireItem[] = [];
    for (const i of j.items) {
      const url = httpsOnly(i?.url);
      const title = String(i?.title || "").trim();
      if (!url || !title) continue;
      items.push({
        title,
        url,
        date: String(i.date || ""),
        source: String(i.source || ""),
        desk: i.desk,
        snippet: String(i.snippet || ""),
        image: httpsOnly(i.image) || undefined,
      });
    }
    return { items, updatedAt: String(j.updatedAt || ""), january: j.january !== false };
  } catch {
    return null;
  }
}

/** "12 min", "3 h", "2 d": how long ago, short enough for a ticker. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60_000));
  if (min < 1) return "now";
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.round(h / 24);
  return `${d} d`;
}

/** The same as a phrase: "12 min ago", "just now". */
export function agoText(iso: string, now = Date.now()): string {
  const a = ago(iso, now);
  return !a ? "" : a === "now" ? "just now" : `${a} ago`;
}

/** Whole days until the next January 1: the date most group plans renew. */
export function daysToJanuary(now = new Date()): number {
  const next = new Date(now.getFullYear() + 1, 0, 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((next.getTime() - today.getTime()) / 86_400_000);
}
