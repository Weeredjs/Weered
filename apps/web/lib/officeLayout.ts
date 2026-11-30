// How a visitor lays out the landing floor's board (James 2026-11-30: "Add
// back customize layout (drip) just buttons"). A few arrangements, each drawn
// to fit the screen, picked from a button in the building's bar and kept in
// this browser. <html data-office-layout> carries the choice; the board's grid
// answers to it (components/office/floorCss.ts).

export type OfficeLayout = { id: string; name: string; note: string };

export const OFFICE_LAYOUTS: OfficeLayout[] = [
  { id: "board", name: "Full board", note: "News, the building, insurers and renewal math" },
  { id: "news", name: "News desk", note: "The wire up top, the building and insurers under it" },
  { id: "desk", name: "Working desk", note: "Insurer sign-ins and renewal math, side by side" },
  { id: "quiet", name: "Rooms and chat", note: "No board: the rooms and the conversation" },
];

const KEY = "office:layout";
const IDS = new Set(OFFICE_LAYOUTS.map((l) => l.id));

export function myLayout(): string {
  try {
    const v = localStorage.getItem(KEY) || "";
    return IDS.has(v) ? v : "board";
  } catch {
    return "board";
  }
}

/** Put a layout on the page, and keep it when the visitor chose it. */
export function applyLayout(id: string, keep = false): void {
  const layout = IDS.has(id) ? id : "board";
  try {
    if (layout === "board") document.documentElement.removeAttribute("data-office-layout");
    else document.documentElement.setAttribute("data-office-layout", layout);
    if (keep) localStorage.setItem(KEY, layout);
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
