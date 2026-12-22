import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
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
