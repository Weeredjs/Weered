import { alertGods } from "./alertGods";
import { swallow } from "./logger";

/**
 * Someone trying locked doors. A refusal is one line among tens of thousands of
 * requests a day, so a patient stranger asking for one thing after another
 * leaves nothing anybody would see. This counts, per address, the different
 * things that turned it away (401 or 403) in a day, and at the line the GOD
 * accounts get one email.
 *
 * The line comes from eight days of real traffic (2026-12-28): a page left open
 * when its session ends is refused a dozen things at once, everyone else four at
 * most. An address people sign in from gets twice the room, for a page that
 * polls more than today's do.
 *
 * Kept in memory only, and the email leaves the address out: the server's log
 * has it for as long as the log is kept.
 */
const DAY_MS = 24 * 60 * 60_000;
export const DOORS = 20;
export const DOORS_KNOWN = 40;
const MAILS_A_DAY = 3;
const MOST_ADDRESSES = 5_000;

type Alert = (subject: string, body: string) => Promise<void>;

/** Adds one, and lets the oldest go when there are too many. */
function keep<V>(map: Map<string, V>, key: string, value: V): V {
  map.delete(key);
  map.set(key, value);
  if (map.size > MOST_ADDRESSES) map.delete(map.keys().next().value as string);
  return value;
}

/** What the watch does with each refusal; pure apart from the mail. */
export function makeDoorWatch(alert: Alert, now: () => number = Date.now) {
  const tried = new Map<string, { since: number; doors: Set<string>; told: boolean }>();
  const known = new Map<string, number>();
  let mails: number[] = [];
  return {
    /** Someone is signed in from here. */
    known(address: string) {
      keep(known, address, now());
    },
    async refused(address: string, door: string) {
      const at = now();
      let t = tried.get(address);
      if (!t || at - t.since > DAY_MS)
        t = keep(tried, address, { since: at, doors: new Set<string>(), told: false });
      if (t.told) return;
      t.doors.add(door);
      const line = at - (known.get(address) ?? -Infinity) < DAY_MS ? DOORS_KNOWN : DOORS;
      if (t.doors.size < line) return;
      t.told = true;
      mails = mails.filter((m) => at - m < DAY_MS);
      if (mails.length >= MAILS_A_DAY) return;
      mails.push(at);
      await alert(
        "Weered: someone is trying locked doors",
        `One address has been turned away from ${t.doors.size} different things on Weered or Reply All in a day. ` +
          "Each needs a sign-in or a staff role, and each was refused. " +
          "An ordinary visitor is refused a handful at most, so this looks like somebody trying to find a way in. " +
          "The server's log keeps every request for about eight days: have it looked at this week.",
      );
    },
  };
}

export function registerDoorWatch(
  app: { addHook: (name: any, fn: (req: any, reply: any) => Promise<unknown>) => unknown },
  authFromHeader: (h?: string) => unknown,
  watch = makeDoorWatch(alertGods),
) {
  app.addHook("onResponse", async (req, reply) => {
    try {
      const address = String(req.ip || "");
      if (!address) return;
      if (req.headers.authorization && authFromHeader(req.headers.authorization))
        watch.known(address);
      // Only what exists: robots ask for made-up pages all day, and get a 404.
      const door = req.routeOptions?.url;
      if (door && (reply.statusCode === 401 || reply.statusCode === 403))
        await watch.refused(address, `${req.method} ${door}`);
    } catch (e) {
      swallow(e);
    }
  });
}
