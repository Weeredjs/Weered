// How a visitor lays out the landing floor's board. A few arrangements, picked
// from Customize and kept in this browser. <html data-office-layout> carries
// the choice; the board's grid answers to it (components/office/floorCss.ts).
//
// A newcomer gets the news, with the insurers' sign-ins, the renewal math and
// the building a button each under it.

export type OfficeLayout = { id: string; name: string; note: string };

export const OFFICE_LAYOUTS: OfficeLayout[] = [
  { id: "feed", name: "News feed", note: "The day's stories, and what people say about them" },
  { id: "building", name: "The building", note: "The building by itself, the rest a press away" },
  { id: "board", name: "Full board", note: "News, the building, insurers and renewal math" },
  { id: "news", name: "News desk", note: "The wire up top, the building and insurers under it" },
  { id: "desk", name: "Working desk", note: "Insurer sign-ins and renewal math, side by side" },
  { id: "quiet", name: "Rooms and chat", note: "No board: the rooms and the conversation" },
];

const KEY = "office:layout";
/** Said to the page when the board is arranged another way. */
export const LAYOUT_CHANGED = "office:layout";
const IDS = new Set(OFFICE_LAYOUTS.map((l) => l.id));
/** What someone who has never picked one sees. */
export const FIRST_LAYOUT = OFFICE_LAYOUTS[0].id;

export function myLayout(): string {
  try {
    const v = localStorage.getItem(KEY) || "";
    return IDS.has(v) ? v : FIRST_LAYOUT;
  } catch {
    return FIRST_LAYOUT;
  }
}

/** Put a layout on the page, and keep it when the visitor chose it. */
export function applyLayout(id: string, keep = false): void {
  const layout = IDS.has(id) ? id : FIRST_LAYOUT;
  try {
    document.documentElement.setAttribute("data-office-layout", layout);
    if (keep) localStorage.setItem(KEY, layout);
    window.dispatchEvent(new Event(LAYOUT_CHANGED));
  } catch {}
}

/** A floor's width as the name its layout goes by (components/office/floorCss.ts):
 *  the board whole, in two columns, in one, as a row of doors, the rooms over
 *  the chat, and a phone. */
export function floorBand(width: number): "xl" | "lg" | "md" | "sm" | "xs" | "phone" {
  if (width >= 1607) return "xl";
  if (width >= 1367) return "lg";
  if (width >= 1100) return "md";
  if (width >= 821) return "sm";
  if (width >= 667) return "xs";
  return "phone";
}
