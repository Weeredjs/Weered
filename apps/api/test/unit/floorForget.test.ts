import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A floor erased for good leaves nothing filed under its address (2026-12-22):
// the next firm there would have opened onto the last one's clients.
let dir = "";
const FILES: Record<string, [string, object]> = {
  OFFICE_FLOORS_FILE: [
    "floors.json",
    { floors: [{ id: "old" }, { id: "other" }], codes: [], pending: [] },
  ],
  FLOOR_CALENDARS_FILE: [
    "cal.json",
    {
      floors: { old: { bookings: [] }, other: { bookings: [] } },
      rsvps: { "ev-old": [{ email: "client@old" }], "ev-other": [] },
      invited: { "ev-old": "x" },
    },
  ],
  FLOOR_AFFILIATIONS_FILE: [
    "aff.json",
    { floors: { old: { domains: [], people: {} }, other: {} } },
  ],
  FLOOR_CLAIMS_FILE: [
    "claims.json",
    { floors: { old: { open: true } }, links: [{ floor: "old" }, { floor: "other" }] },
  ],
  FLOOR_ROSTERS_FILE: ["rosters.json", { floors: { old: { people: [] }, other: {} }, applied: {} }],
  FLOOR_PAGES_FILE: ["pages.json", { floors: { old: { on: true }, other: {} } }],
  FLOOR_CALLS_FILE: ["calls.json", { floors: { old: { asks: [] }, other: {} } }],
  FLOOR_ONBOARDING_FILE: ["onb.json", { floors: { old: {}, other: {} } }],
  ROOM_ACCESS_FILE: ["access.json", { rooms: { "r-old": { privacy: "private" }, "r-other": {} } }],
};
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "forget-"));
  for (const [env, [name, data]] of Object.entries(FILES)) {
    process.env[env] = join(dir, name);
    writeFileSync(join(dir, name), JSON.stringify(data));
  }
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  for (const env of Object.keys(FILES)) delete process.env[env];
});

it("clears every file, and only that floor's part of it", async () => {
  const { forgetFloor } = await import("../../src/lib/floorForget");
  forgetFloor("old", ["r-old", "old"], ["ev-old"]);
  for (const name of readdirSync(dir)) {
    const text = readFileSync(join(dir, name), "utf8");
    expect(text, name).not.toMatch(/\bold\b|ev-old/);
    expect(text, name).toMatch(/other/);
  }
}, 60_000);

it("keeps the record of a card that may still be charged", async () => {
  const { writeTenants, readTenants } = await import("../../src/lib/officeTenants");
  const { forgetFloor } = await import("../../src/lib/floorForget");
  writeTenants({ floors: [{ id: "old", stopBilling: true } as any], codes: [], pending: [] });
  expect(() => forgetFloor("old")).toThrow();
  expect(readTenants().floors).toHaveLength(1);
}, 60_000);
