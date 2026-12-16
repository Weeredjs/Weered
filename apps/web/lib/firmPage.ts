// A firm's public page (app/net/firms/[id]/page.tsx) and the card its owner
// writes it in (components/office/FirmPageCard.tsx): what the two share.

export type FirmPage = {
  id: string;
  name: string;
  demo: boolean;
  logoUrl: string | null;
  bannerUrl: string | null;
  accent: string | null;
  about: string;
  services: string[];
  places: string[];
  town: string;
  website: string;
  phone: string;
  email: string;
  booking: boolean;
  people: {
    name: string;
    avatar: string | null;
    title: string;
    designations: string[];
    link: string;
  }[];
  updatedAt: string;
};

/** The address our own proxy saw: the last one in the list. The ones before it
 *  are whatever the visitor wrote. "" when there's nothing usable. */
export function visitorHop(forwarded: string | null | undefined): string {
  const last = String(forwarded || "")
    .split(",")
    .pop()!
    .trim();
  return /^[0-9a-f.:]{3,45}$/i.test(last) ? last : "";
}

/** Canada as a board of squares: code, name, column, row. */
export const MAP: [string, string, number, number][] = [
  ["YT", "Yukon", 1, 1],
  ["NT", "Northwest Territories", 2, 1],
  ["NU", "Nunavut", 3, 1],
  ["BC", "British Columbia", 1, 2],
  ["AB", "Alberta", 2, 2],
  ["SK", "Saskatchewan", 3, 2],
  ["MB", "Manitoba", 4, 2],
  ["ON", "Ontario", 5, 2],
  ["QC", "Quebec", 6, 2],
  ["NL", "Newfoundland and Labrador", 8, 1],
  ["NB", "New Brunswick", 7, 2],
  ["PE", "Prince Edward Island", 8, 2],
  ["NS", "Nova Scotia", 8, 3],
];
const TERRITORIES = new Set(["Yukon", "Northwest Territories", "Nunavut"]);

/** "Nova Scotia and New Brunswick", "every province", "6 provinces". */
export function whereLine(places: string[]): string {
  const provinces = places.filter((p) => !TERRITORIES.has(p)).length;
  const north = places.length - provinces;
  if (places.length === MAP.length) return "all of Canada";
  if (provinces === 10) return north ? "every province and the North" : "every province";
  if (places.length <= 3)
    return places.length < 2
      ? places.join("")
      : `${places.slice(0, -1).join(", ")} and ${places[places.length - 1]}`;
  return north ? `${places.length} provinces and territories` : `${places.length} provinces`;
}

const GOLD = "#ef9f27";
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** WCAG relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const toWhite = (hex: string, by: number) =>
  `#${rgb(hex)
    .map((c) =>
      Math.round((c + (1 - c) * by) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** The firm's colour as the page uses it: the colour itself, the ink that
 *  reads on it, and a version light enough to be words on the navy sheet. */
export function firmLook(accent: string | null | undefined): Record<string, string> {
  const a = /^#[0-9a-f]{6}$/i.test(accent || "") ? String(accent).toLowerCase() : GOLD;
  const dark = "#07060b";
  const ink = contrast(a, dark) >= contrast(a, "#ffffff") ? dark : "#ffffff";
  let words = a;
  for (let by = 0.1; contrast(words, "#132c4d") < 4.5 && by <= 1; by += 0.1) words = toWhite(a, by);
  return { "--a": a, "--ink": ink, "--at": words };
}
