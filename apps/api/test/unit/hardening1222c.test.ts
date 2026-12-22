import { describe, it, expect } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import { ERASED, KEPT } from "../../src/lib/eraseAccount";
import {
  askFloor,
  cleanDomains,
  fathomAllowed,
  floorPeople,
  onDomain,
  sharedDomain,
  takeOff,
  type AffFile,
} from "../../src/lib/floorAffiliation";
import { dayWord, feedFor, readFeed, type CalFile } from "../../src/lib/floorCalendar";
import { takeVouchedSignup } from "../../src/routes/auth";
import { goesToQueue } from "../../src/routes/forum-mod";
import { bookedAbout } from "../../src/lib/officeBooking";
import { hasSeat, keepSeats, restoreSeats } from "../../src/lib/officeSeats";
import { mayRing, withdrawKnock } from "../../src/lib/knocks";
import { rooms } from "../../src/lib/roomState";

const SRC = join(__dirname, "..", "..", "src");
function sources(dir = SRC): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("one reader for a sign-in key", () => {
  // Twenty-six routes cut "Bearer " out by hand, anywhere in the header, so a
  // key the checks couldn't read still worked in the route behind them.
  it("no route takes the header apart itself", () => {
    const own = sources().filter((f) => /replace\(\s*["'`]Bearer /.test(readFileSync(f, "utf8")));
    expect(own).toEqual([]);
  });
});

describe("deleting an account", () => {
  it("every column of an account is either cleared or knowingly kept", () => {
    const user = Prisma.dmmf.datamodel.models.find((m) => m.name === "User")!;
    const columns = user.fields.filter((f) => f.kind !== "object").map((f) => f.name);
    const listed = new Set([...Object.keys(ERASED), ...KEPT]);
    expect(columns.filter((c) => !listed.has(c))).toEqual([]);
    expect([...listed].filter((c) => !columns.includes(c))).toEqual([]);
    expect(Object.keys(ERASED).filter((c) => KEPT.includes(c))).toEqual([]);
  });
});

describe("a firm's people", () => {
  const file = (): AffFile => ({ floors: { acme: { domains: ["acme.com"], people: {} } } });
  const joe = { id: "joe", name: "Joe", verifiedEmail: "joe@acme.com" };

  it("someone the owner took off asks again and waits", () => {
    const a = file();
    expect(askFloor(a, "acme", joe).status).toBe("approved");
    expect(takeOff(a.floors.acme, "joe", "removed")).toBe(true);
    expect(askFloor(a, "acme", joe).status).toBe("requested");
  });

  it("someone who left can walk back in", () => {
    const a = file();
    askFloor(a, "acme", joe);
    takeOff(a.floors.acme, "joe", "left");
    expect(askFloor(a, "acme", joe).status).toBe("approved");
    expect(a.floors.acme.out?.joe).toBeUndefined();
  });

  it("taking the only person off doesn't open Fathom to everyone", () => {
    const a = file();
    askFloor(a, "acme", joe);
    takeOff(floorPeople(a, "acme"), "joe", "removed");
    expect(fathomAllowed(a, "acme", "sam", false)).toBe(false);
  });

  it("webmail, home internet and a province's ending are nobody's firm", () => {
    for (const d of [
      "gmail.com",
      "hotmail.ca",
      "live.ca",
      "outlook.ca",
      "yahoo.co.uk",
      "ymail.com",
      "fastmail.com",
      "ns.sympatico.ca",
      "bellaliant.net",
      "accesscable.net",
      "ns.ca",
      "gc.ca",
      "co.uk",
      "com.au",
    ])
      expect(sharedDomain(d), d).toBe(true);
    for (const d of ["acme.com", "firm.ns.ca", "atlasyork.example", "telus.com", "acme.co.uk"])
      expect(sharedDomain(d), d).toBe(false);
    expect(cleanDomains("hotmail.ca, acme.com")).toEqual({
      domains: ["acme.com"],
      refused: ["hotmail.ca"],
    });
    // One saved before the list was longer counts for nobody.
    expect(onDomain("x@hotmail.ca", ["hotmail.ca"])).toBe(false);
  });
});

describe("a floor's calendar", () => {
  it("says today on the day itself, by the floor's clock", () => {
    const start = "2026-12-23T14:00:00-04:00";
    expect(dayWord(start, "America/Halifax", Date.parse("2026-12-22T15:00:00-04:00"))).toBe(
      "tomorrow",
    );
    expect(dayWord(start, "America/Halifax", Date.parse("2026-12-23T08:00:00-04:00"))).toBe(
      "today",
    );
  });

  it("a feed's address is one person's, and nobody else can make it", () => {
    const c = {
      floors: { acme: { settings: { feedKey: "k".repeat(24) }, bookings: [] } },
      rsvps: {},
      invited: {},
    } as unknown as CalFile;
    const mine = feedFor("k".repeat(24), "user1");
    expect(readFeed(c, mine)).toEqual({ floorId: "acme", userId: "user1" });
    expect(readFeed(c, mine.replace("user1", "user2"))).toBeNull();
    expect(readFeed(c, "k".repeat(24))).toBeNull(); // the old shared address
    expect(readFeed(c, "user1.")).toBeNull();
  });
});

describe("a firm joining together", () => {
  it("gives a place back when nothing came of the try", () => {
    const ip = "198.51.100.7";
    const backs = Array.from({ length: 10 }, () => takeVouchedSignup(ip, "a@acme.example"));
    expect(backs.every(Boolean)).toBe(true);
    expect(takeVouchedSignup(ip, "a@acme.example")).toBeNull();
    backs[0]!();
    expect(takeVouchedSignup(ip, "a@acme.example")).not.toBeNull();
  });
  it("twenty on one domain, whatever the address", () => {
    const got = Array.from({ length: 25 }, (_, i) =>
      takeVouchedSignup(`198.51.100.${100 + i}`, "a@many.example"),
    );
    expect(got.filter(Boolean)).toHaveLength(20);
  });
});

describe("forum rules", () => {
  it("both kinds of flag reach the moderators' queue", () => {
    expect(goesToQueue("REPORT")).toBe(true);
    expect(goesToQueue("REQUIRE_REVIEW")).toBe(true);
    expect(goesToQueue("SHADOW_REMOVE")).toBe(false);
    expect(goesToQueue(undefined)).toBe(false);
  });
});

describe("at an office's door", () => {
  const iso = (ms: number) => new Date(Date.parse("2026-12-23T18:00:00Z") + ms).toISOString();
  it("a booked client may knock around their time, whatever the sign says", () => {
    const b = { start: iso(0), end: iso(30 * 60_000) };
    const at = (ms: number, over: object = {}) =>
      bookedAbout({ settings: {}, bookings: [{ ...b, ...over }] } as any, Date.parse(iso(ms)));
    expect(at(-20 * 60_000)).toBe(true);
    expect(at(15 * 60_000)).toBe(true);
    expect(at(-45 * 60_000)).toBe(false);
    expect(at(45 * 60_000)).toBe(false);
    expect(at(0, { status: "pending" })).toBe(false);
    expect(at(0, { cancelledAt: iso(-1) })).toBe(false);
  });

  it("a knock rings the owner once a quarter-hour, and six times in ten minutes at most", () => {
    const t = Date.now();
    expect(mayRing("own1", "v0", t)).toBe(true);
    expect(mayRing("own1", "v0", t + 60_000)).toBe(false);
    expect(mayRing("own1", "v0", t + 16 * 60_000)).toBe(true);
    const got = Array.from({ length: 9 }, (_, i) => mayRing("own2", `v${i}`, t));
    expect(got.filter(Boolean)).toHaveLength(6);
  });

  it("someone who stops waiting takes their knock with them", () => {
    const ws: any = { user: { id: "v" }, pendingRoomId: "r-knock" };
    const other: any = { user: { id: "v" }, pendingRoomId: "r-knock" };
    const room: any = {
      roomId: "r-knock",
      users: new Map(),
      sockets: new Set(),
      mods: new Set(),
      muted: new Set(),
      banned: new Set(),
      msgs: [],
      knocks: [{ userId: "v" }, { userId: "w" }],
      pending: new Map([["v", new Set([ws, other])]]),
    };
    rooms.set("r-knock", room);
    withdrawKnock(ws);
    expect(room.knocks).toHaveLength(2); // their other tab is still at the door
    withdrawKnock(other);
    expect(room.knocks.map((k: any) => k.userId)).toEqual(["w"]);
    expect(room.pending.size).toBe(0);
    expect(ws.pendingRoomId).toBeUndefined();
    rooms.delete("r-knock");
  });

  it("whoever was let in is still let in after a restart, for a few minutes, once", () => {
    const file = join(mkdtempSync(join(tmpdir(), "seats-")), "office-seats.json");
    const live = new Map<string, any>([
      [
        "mtg-eceb",
        {
          users: new Map([
            ["g1", { isGuest: true }],
            ["host", { isGuest: false }],
          ]),
        },
      ],
      ["some-room", { users: new Map([["g2", { isGuest: true }]]) }],
    ]);
    const t = Date.now();
    keepSeats(live, file, t);
    expect(hasSeat("mtg-eceb", "g1", t)).toBe(false);
    expect(restoreSeats(file, t + 20_000)).toBe(1);
    expect(hasSeat("mtg-eceb", "g1", t + 60_000)).toBe(true);
    expect(hasSeat("mtg-eceb", "g1", t + 6 * 60_000)).toBe(false);
    expect(hasSeat("some-room", "g2", t + 60_000)).toBe(false);
    expect(restoreSeats(file, t + 21_000)).toBe(0); // spent
    keepSeats(live, file, t - 3600_000);
    expect(restoreSeats(file, t)).toBe(0); // too long ago
  });
});
