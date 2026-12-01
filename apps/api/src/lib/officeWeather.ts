// The office's window (James 2026-12-01: "glass window that is a
// representation of the current weather in their location"). What the sky is
// doing where a member is: Environment and Climate Change Canada's own current
// conditions for its city pages (api.weather.gc.ca, Open Government Licence -
// Canada), read for the reporting city nearest the place asked about.
//
// The place comes in rounded to half a degree (about 50 km) and only a box
// around that half-degree goes to the weather service, from this server, never
// a member's own coordinates. One answer per half-degree is kept 15 minutes,
// whoever asks. Outside Canada, or when the service fails, the window shows
// the building's own city, Halifax.
import { fetchWithTimeout } from "./fetchWithTimeout";
import { readCapped } from "./htmlScan";
import { swallow } from "./logger";

export type Precip = "none" | "drizzle" | "rain" | "snow" | "mix" | "hail";

export type OfficeWeather = {
  /** "Halifax, NS". */
  place: string;
  /** The service's own words: "Mostly Cloudy". */
  condition: string;
  tempC: number | null;
  windKmh: number;
  /** Where the wind comes from, degrees. */
  windFrom: number | null;
  /** 0 clear .. 1 overcast. */
  cloud: number;
  precip: Precip;
  /** 0 .. 1: light, moderate, heavy. */
  amount: number;
  /** 0 .. 1: mist and haze low, fog high. */
  fog: number;
  thunder: boolean;
  /** ISO, today's, for the sky's colour. */
  sunrise: string | null;
  sunset: string | null;
  observedAt: string | null;
};

/** The building's own city, for a place outside Canada or a bad hour. */
export const HALIFAX = { lat: 44.65, lon: -63.6 };

const BASE = "https://api.weather.gc.ca/collections/citypageweather-realtime/items";
const FRESH_MS = 15 * 60_000;
const UA = { "User-Agent": "office-window/1.0", Accept: "application/geo+json, application/json" };

/** A place in Canada, rounded to the half-degree that is asked about. */
export function cellOf(lat: unknown, lon: unknown): { lat: number; lon: number } {
  const a = Number(lat);
  const o = Number(lon);
  const inCanada =
    Number.isFinite(a) && Number.isFinite(o) && a >= 41.5 && a <= 83.5 && o >= -141.5 && o <= -52;
  const p = inCanada ? { lat: a, lon: o } : HALIFAX;
  return { lat: Math.round(p.lat * 2) / 2, lon: Math.round(p.lon * 2) / 2 };
}

const en = (v: any): string => (v && typeof v === "object" ? String(v.en ?? "") : String(v ?? ""));
const num = (v: any): number | null => {
  const s = (v && typeof v === "object" && "value" in v ? en(v.value) : en(v)).trim();
  const n = s ? Number(s) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** What the service's words say the sky is doing. */
export function readSky(
  condition: string,
  icon: number | null,
): Pick<OfficeWeather, "cloud" | "precip" | "amount" | "fog" | "thunder"> {
  const c = condition.toLowerCase();
  const has = (...w: string[]) => w.some((x) => c.includes(x));
  const thunder = has("thunder") || [19, 39, 46, 47].includes(icon ?? -1);
  let precip: Precip = "none";
  if (has("hail", "ice pellet")) precip = "hail";
  else if (has("freezing") && has("rain", "drizzle")) precip = "mix";
  else if (has("rain") && has("snow", "flurr")) precip = "mix";
  else if (has("snow", "flurr", "ice crystal")) precip = "snow";
  else if (has("drizzle")) precip = "drizzle";
  else if (has("rain", "shower", "thunder")) precip = "rain";
  else if (icon != null) {
    if ([12, 13, 6, 36].includes(icon)) precip = "rain";
    else if ([16, 17, 18, 8, 38, 25, 26, 40].includes(icon)) precip = "snow";
    else if ([14, 15, 7, 37].includes(icon)) precip = "mix";
    else if (icon === 28) precip = "drizzle";
    else if (icon === 27) precip = "hail";
  }
  const heavy = has("heavy") ? 1 : has("light") ? 0.35 : has("drifting", "blowing") ? 0.55 : 0.65;
  const amount = precip === "none" ? 0 : precip === "drizzle" ? Math.min(heavy, 0.4) : heavy;
  const fog = has("fog")
    ? 0.8
    : has("mist", "haze", "smoke")
      ? 0.4
      : has("blowing snow")
        ? 0.35
        : 0;
  let cloud: number;
  if (has("sunny", "clear")) cloud = has("mainly") ? 0.15 : 0;
  else if (has("a few clouds")) cloud = 0.25;
  else if (has("partly")) cloud = 0.45;
  else if (has("mostly cloudy")) cloud = 0.72;
  else if (has("cloudy", "overcast")) cloud = 0.92;
  else if (icon != null && [0, 30].includes(icon)) cloud = 0;
  else if (icon != null && [1, 31].includes(icon)) cloud = 0.15;
  else if (icon != null && [2, 32].includes(icon)) cloud = 0.45;
  else if (icon != null && [3, 33].includes(icon)) cloud = 0.72;
  else cloud = precip === "none" && !fog ? 0.6 : 0.95;
  if (precip !== "none" || thunder) cloud = Math.max(cloud, 0.9);
  return { cloud, precip, amount, fog, thunder };
}

/** The reporting city nearest a place, from one page of the service's answer:
 *  the nearest that says what the sky is doing, else the nearest with a reading. */
export function nearestReport(geo: any, at: { lat: number; lon: number }): OfficeWeather | null {
  return nearest(geo, at, true) ?? nearest(geo, at, false);
}

function nearest(
  geo: any,
  at: { lat: number; lon: number },
  worded: boolean,
): OfficeWeather | null {
  let best: { d: number; w: OfficeWeather } | null = null;
  const k = Math.cos((at.lat * Math.PI) / 180);
  for (const f of Array.isArray(geo?.features) ? geo.features : []) {
    const p = f?.properties || {};
    const cc = p.currentConditions || {};
    const condition = en(cc.condition).trim();
    const tempC = num(cc.temperature);
    if (worded ? !condition : tempC == null) continue;
    const [lon, lat] = Array.isArray(f?.geometry?.coordinates)
      ? f.geometry.coordinates
      : [NaN, NaN];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const d = (lat - at.lat) ** 2 + ((lon - at.lon) * k) ** 2;
    if (best && d >= best.d) continue;
    const prov = String(p.identifier || "")
      .split("-")[0]
      .toUpperCase();
    const icon = num(cc.iconCode);
    best = {
      d,
      w: {
        place: [en(p.name).trim(), /^[A-Z]{2}$/.test(prov) ? prov : ""].filter(Boolean).join(", "),
        condition,
        tempC,
        windKmh: num(cc.wind?.speed) ?? 0,
        windFrom: num(cc.wind?.bearing),
        ...readSky(condition, icon),
        sunrise: en(p.riseSet?.sunrise) || null,
        sunset: en(p.riseSet?.sunset) || null,
        observedAt: en(cc.timestamp) || null,
      },
    };
  }
  return best?.w ?? null;
}

const kept = new Map<string, { at: number; w: OfficeWeather }>();
const asking = new Map<string, Promise<OfficeWeather | null>>();

async function ask(
  cell: { lat: number; lon: number },
  span: number,
): Promise<OfficeWeather | null> {
  const bbox = [cell.lon - span, cell.lat - span, cell.lon + span, cell.lat + span]
    .map((n) => n.toFixed(2))
    .join(",");
  const res = await fetchWithTimeout(`${BASE}?f=json&limit=80&bbox=${bbox}`, { headers: UA }, 9000);
  if (!res.ok) return null;
  const text = await readCapped(res, 6_000_000);
  return nearestReport(JSON.parse(text), cell);
}

/** The weather at the window for a place; the last good answer when the service fails. */
export async function officeWeather(lat: unknown, lon: unknown): Promise<OfficeWeather | null> {
  const cell = cellOf(lat, lon);
  const key = `${cell.lat},${cell.lon}`;
  const had = kept.get(key);
  if (had && Date.now() - had.at < FRESH_MS) return had.w;
  let job = asking.get(key);
  if (!job) {
    job = (async () => {
      try {
        const w = (await ask(cell, 1.5)) ?? (await ask(cell, 4));
        if (w) {
          if (kept.size > 600) kept.delete(kept.keys().next().value as string);
          kept.set(key, { at: Date.now(), w });
        }
        return w;
      } catch (e) {
        swallow(e);
        return null;
      } finally {
        asking.delete(key);
      }
    })();
    asking.set(key, job);
  }
  return (await job) ?? had?.w ?? null;
}
