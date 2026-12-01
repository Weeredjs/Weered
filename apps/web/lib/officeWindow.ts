// The office's window (James 2026-12-01: "glass window that is a
// representation of the current weather in their location"): where it looks
// out, whether it is open, and what the sky is doing there.
//
// The place is a member's own and stays in their browser. Until they choose
// one it is the city their device's time zone points at (Vancouver, Calgary,
// Regina, Winnipeg, Toronto, Halifax, Moncton, St. John's, Whitehorse), so no
// one is asked for their location to see a window. "Use my location" asks the
// browser once and keeps only half a degree (about 50 km). The weather comes
// from the office's own API (apps/api/src/lib/officeWeather.ts), which is
// sent that half-degree and nothing finer.
import type { OfficeCity } from "./officeCities";

export type WindowPlace = { name: string; lat: number; lon: number; mine?: boolean };
export type WindowPrefs = { place: WindowPlace | null; off: boolean };

export type Sky = {
  place: string;
  condition: string;
  tempC: number | null;
  windKmh: number;
  windFrom: number | null;
  cloud: number;
  precip: "none" | "drizzle" | "rain" | "snow" | "mix" | "hail";
  amount: number;
  fog: number;
  thunder: boolean;
  sunrise: string | null;
  sunset: string | null;
};

const KEY = "office:window:v1";
/** The page hears this when the window's place or switch changes. */
export const WINDOW_EVENT = "office:window";

const ZONES: Record<string, WindowPlace> = {
  "America/Vancouver": { name: "Vancouver, BC", lat: 49.25, lon: -123.12 },
  "America/Dawson_Creek": { name: "Dawson Creek, BC", lat: 55.76, lon: -120.24 },
  "America/Fort_Nelson": { name: "Fort Nelson, BC", lat: 58.8, lon: -122.7 },
  "America/Creston": { name: "Creston, BC", lat: 49.1, lon: -116.5 },
  "America/Edmonton": { name: "Calgary, AB", lat: 51.05, lon: -114.07 },
  "America/Yellowknife": { name: "Yellowknife, NT", lat: 62.45, lon: -114.37 },
  "America/Inuvik": { name: "Inuvik, NT", lat: 68.36, lon: -133.72 },
  "America/Whitehorse": { name: "Whitehorse, YT", lat: 60.72, lon: -135.05 },
  "America/Dawson": { name: "Dawson, YT", lat: 64.06, lon: -139.43 },
  "America/Regina": { name: "Regina, SK", lat: 50.45, lon: -104.61 },
  "America/Swift_Current": { name: "Swift Current, SK", lat: 50.29, lon: -107.8 },
  "America/Winnipeg": { name: "Winnipeg, MB", lat: 49.9, lon: -97.14 },
  "America/Rankin_Inlet": { name: "Rankin Inlet, NU", lat: 62.81, lon: -92.09 },
  "America/Toronto": { name: "Toronto, ON", lat: 43.65, lon: -79.38 },
  "America/Montreal": { name: "Montréal, QC", lat: 45.5, lon: -73.57 },
  "America/Thunder_Bay": { name: "Thunder Bay, ON", lat: 48.38, lon: -89.25 },
  "America/Iqaluit": { name: "Iqaluit, NU", lat: 63.75, lon: -68.52 },
  "America/Halifax": { name: "Halifax, NS", lat: 44.65, lon: -63.6 },
  "America/Glace_Bay": { name: "Sydney, NS", lat: 46.14, lon: -60.19 },
  "America/Moncton": { name: "Moncton, NB", lat: 46.09, lon: -64.78 },
  "America/Goose_Bay": { name: "Happy Valley-Goose Bay, NL", lat: 53.3, lon: -60.42 },
  "America/St_Johns": { name: "St. John's, NL", lat: 47.56, lon: -52.71 },
};
/** The building's own city. */
export const HALIFAX: WindowPlace = ZONES["America/Halifax"];

/** The city a device's time zone points at; the building's own elsewhere. */
export function placeForZone(zone: string | undefined): WindowPlace {
  return (zone && ZONES[zone]) || HALIFAX;
}

const half = (n: number) => Math.round(n * 2) / 2;

function clean(raw: unknown): WindowPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const p = r.place;
  const place =
    p &&
    typeof p.name === "string" &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lon) <= 180
      ? { name: p.name.slice(0, 60), lat: half(p.lat), lon: half(p.lon), mine: p.mine === true }
      : null;
  return { place, off: r.off === true };
}

export function readWindow(): WindowPrefs {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) || "null"));
  } catch {
    return { place: null, off: false };
  }
}

export function keepWindow(next: WindowPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(clean(next)));
  } catch {}
  window.dispatchEvent(new CustomEvent(WINDOW_EVENT));
}

/** Where the window looks out: the member's choice, else their time zone's city. */
export function windowPlace(p: WindowPrefs = readWindow()): WindowPlace {
  if (p.place) return p.place;
  let zone: string | undefined;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {}
  return placeForZone(zone);
}

export const cityPlace = (c: OfficeCity): WindowPlace => ({
  name: `${c[0]}, ${c[1]}`,
  lat: c[2],
  lon: c[3],
});

/** Ask the browser once; keep half a degree. */
export function locateMe(): Promise<WindowPlace> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser can't say where it is."));
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          name: "Where you are",
          lat: half(pos.coords.latitude),
          lon: half(pos.coords.longitude),
          mine: true,
        }),
      () => reject(new Error("The browser didn't share a location.")),
      { enableHighAccuracy: false, maximumAge: 60 * 60_000, timeout: 12_000 },
    );
  });
}

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export async function fetchSky(place: WindowPlace): Promise<Sky | null> {
  try {
    const r = await fetch(`${API}/office/weather?lat=${half(place.lat)}&lon=${half(place.lon)}`);
    const j = await r.json().catch(() => null);
    return j?.ok ? (j as Sky) : null;
  } catch {
    return null;
  }
}

/** The sun's part of the day, 0 night .. 1 full day, and whether it is rising or setting. */
export function daylight(sky: Pick<Sky, "sunrise" | "sunset"> | null, now = Date.now()) {
  const rise = sky?.sunrise ? Date.parse(sky.sunrise) : NaN;
  const set = sky?.sunset ? Date.parse(sky.sunset) : NaN;
  if (!Number.isFinite(rise) || !Number.isFinite(set) || set <= rise) {
    const h = new Date(now).getHours() + new Date(now).getMinutes() / 60;
    const light = h < 6 || h > 19 ? 0 : h < 8 ? (h - 6) / 2 : h > 17 ? (19 - h) / 2 : 1;
    return { light, warm: light > 0 && light < 1 ? 1 - Math.abs(light - 0.5) * 2 : 0 };
  }
  // The clock's time of day mapped onto today's sunrise and sunset, so a
  // sunrise read yesterday still lands at the right hour.
  const DAY = 86_400_000;
  const t = (((now - rise) % DAY) + DAY) % DAY;
  const len = set - rise;
  const EDGE = 50 * 60_000;
  let light: number;
  if (t < len) light = Math.min(1, Math.min(t, len - t) / EDGE + 0.15);
  else {
    const dark = Math.min(t - len, DAY - t);
    light = Math.max(0, 0.15 - dark / EDGE);
  }
  light = Math.max(0, Math.min(1, light));
  const warm = light > 0.02 && light < 0.9 ? 1 - Math.abs(light - 0.4) / 0.5 : 0;
  return { light, warm: Math.max(0, Math.min(1, warm)) };
}
