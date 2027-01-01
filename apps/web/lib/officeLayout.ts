// How someone lays out the landing floor's board. A few arrangements, picked
// from Customize. A member's pick is on their account with the rest of their
// look, the same on every device they use; a visitor's is in this browser.
// <html data-office-layout> carries the choice; the board's grid answers to it
// (components/office/floorCss.ts).
//
// A newcomer gets the news, with the insurers' sign-ins, the renewal math and
// the building a button each under it.
import { hasAccount } from "./hasAccount";
import { PREFS_EVENT, readUiPrefs, saveUiPrefsToAccount } from "./uiPrefs";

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
    const v = (hasAccount() ? readUiPrefs().officeLayout : localStorage.getItem(KEY)) || "";
    return IDS.has(v) ? v : FIRST_LAYOUT;
  } catch {
    return FIRST_LAYOUT;
  }
}

/** Put a layout on the page. */
export function applyLayout(id: string): void {
  try {
    document.documentElement.setAttribute("data-office-layout", IDS.has(id) ? id : FIRST_LAYOUT);
    window.dispatchEvent(new Event(LAYOUT_CHANGED));
  } catch {}
}

/** Arrange the floor this person's way while it's on screen, and again when
 *  their account brings what they picked on another device. Returns the undo. */
export function followMyLayout(): () => void {
  const arrange = () => applyLayout(myLayout());
  arrange();
  window.addEventListener(PREFS_EVENT, arrange);
  return () => {
    window.removeEventListener(PREFS_EVENT, arrange);
    document.documentElement.removeAttribute("data-office-layout");
  };
}

/** Keep the layout someone picked; false when their account didn't take it.
 *  Picking the standard one is no pick, so they follow it when it changes: a
 *  browser that had kept the old standard went on showing it after the news
 *  took its place. */
export async function keepLayout(id: string): Promise<boolean> {
  const pick = IDS.has(id) && id !== FIRST_LAYOUT ? id : "none";
  if (hasAccount()) {
    if ((await saveUiPrefsToAccount({ officeLayout: pick })) !== "ok") return false;
  } else {
    try {
      localStorage.setItem(KEY, pick);
    } catch {}
  }
  applyLayout(myLayout());
  return true;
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
