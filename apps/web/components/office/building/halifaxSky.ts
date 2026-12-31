// Where the sun and the moon are over Halifax, for the building's sky. The
// usual low-precision formulas (about a degree): plenty for a drawing.
//
// The scene looks west across the harbour at the waterfront, as Halifax lies:
// west is away from the viewer (-z), north to the right (+x), south to the
// left. So the sun comes up behind the viewer and sets behind the tower.

export type Dir = [number, number, number];

const RAD = Math.PI / 180;
const LAT = 44.65 * RAD;
const LON = -63.57;
const TILT = 23.4397 * RAD;

/** Days since noon on January 1, 2000. */
const days = (ms: number) => ms / 86_400_000 - 10957.5;

type Place = { alt: number; az: number };

/** Height and compass bearing (from north, clockwise), in radians. */
function overHalifax(d: number, ra: number, dec: number): Place {
  const hour = (280.16 + 360.9856235 * d + LON) * RAD - ra;
  const alt = Math.asin(
    Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(hour),
  );
  const az =
    Math.PI +
    Math.atan2(Math.sin(hour), Math.cos(hour) * Math.sin(LAT) - Math.tan(dec) * Math.cos(LAT));
  return { alt, az };
}

export function sunAt(ms: number): Place {
  const d = days(ms);
  const m = (357.5291 + 0.98560028 * d) * RAD;
  const centre = 1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m);
  const l = m + (centre + 102.9372 + 180) * RAD;
  return overHalifax(
    d,
    Math.atan2(Math.sin(l) * Math.cos(TILT), Math.cos(l)),
    Math.asin(Math.sin(TILT) * Math.sin(l)),
  );
}

export function moonAt(ms: number): Place {
  const d = days(ms);
  const m = (134.963 + 13.064993 * d) * RAD;
  const l = (218.316 + 13.176396 * d + 6.289 * Math.sin(m)) * RAD;
  const b = 5.128 * RAD * Math.sin((93.272 + 13.22935 * d) * RAD);
  return overHalifax(
    d,
    Math.atan2(Math.sin(l) * Math.cos(TILT) - Math.tan(b) * Math.sin(TILT), Math.cos(l)),
    Math.asin(Math.sin(b) * Math.cos(TILT) + Math.cos(b) * Math.sin(TILT) * Math.sin(l)),
  );
}

/** A place in the sky as a direction in the scene. */
export function toScene({ alt, az }: Place): Dir {
  return [Math.cos(az) * Math.cos(alt), Math.sin(alt), Math.sin(az) * Math.cos(alt)];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How light it is (0 night, 1 day) and how golden, from the sun's height. */
export function lightAt(ms: number): { light: number; warm: number } {
  const alt = sunAt(ms).alt / RAD;
  return { light: smooth(-7, 9, alt), warm: Math.exp(-(((alt - 1) / 5.5) ** 2)) };
}

/** The hour in Halifax, with its minutes as a fraction. */
export function halifaxHours(ms: number): number {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Halifax",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    }).formatToParts(new Date(ms));
    const n = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    return (n("hour") % 24) + n("minute") / 60;
  } catch {
    const at = new Date(ms);
    return at.getHours() + at.getMinutes() / 60;
  }
}

/** The moment it is, or was, that hour in Halifax on the day it is at `now`. */
export const atHour = (now: number, hour: number): number =>
  now + (hour - halifaxHours(now)) * 3_600_000;

/** "4:40 pm" for 16.67. */
export function clockWords(hour: number): string {
  const total = Math.round((((hour % 24) + 24) % 24) * 60) % 1440;
  const h = Math.floor(total / 60);
  return `${h % 12 || 12}:${String(total % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Nights the harbour has fireworks by itself: New Year's Eve and Canada Day. */
export function fireworksNight(ms: number): boolean {
  let day = "";
  try {
    day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Halifax",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    return false;
  }
  const md = day.replace(/\D/g, "");
  const h = halifaxHours(ms);
  return (md === "1231" && h >= 21) || (md === "0101" && h < 1) || (md === "0701" && h >= 22);
}
