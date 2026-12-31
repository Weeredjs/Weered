import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// iPhones and Android phones on Reply All, as two totals a day. Staff's own
// phones aren't in them.
vi.mock("../../src/lib/isStaffUser", () => ({
  isStaffUser: async (id: string) => id === "staff-1",
}));
import { countPhone, phoneTotals } from "../../src/lib/phoneCount";
import phoneCountRoutes from "../../src/routes/phoneCount";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-26T15:00:00Z");
let dir = "";
const file = () => join(dir, "phone-totals.json");
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "phones-"));
  vi.stubEnv("PHONE_COUNT_FILE", file());
  countPhone("ios", "clean slate", T0 - 900 * DAY); // moves the day on, so marks from the last test go
  rmSync(file(), { force: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

describe("the phone totals", () => {
  it("counts a phone once a day, and again the next day", () => {
    expect(countPhone("ios", "1.2.3.4|iPhone", T0)).toBe(true);
    expect(countPhone("ios", "1.2.3.4|iPhone", T0 + 60_000)).toBe(false);
    expect(countPhone("android", "5.6.7.8|Pixel", T0)).toBe(true);
    expect(countPhone("ios", "1.2.3.4|iPhone", T0 + DAY)).toBe(true);
    expect(phoneTotals(T0 + DAY)).toEqual({ ios: 2, android: 1, since: "2026-12-26" });
  });

  it("writes down two numbers a day and nothing about who", () => {
    countPhone("ios", "1.2.3.4|Mozilla iPhone", T0);
    countPhone("android", "5.6.7.8|Mozilla Pixel", T0);
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({
      "2026-12-26": { ios: 1, android: 1 },
    });
  });

  it("adds up 30 days, not more", () => {
    countPhone("android", "a", T0 - 30 * DAY);
    countPhone("android", "a", T0 - 29 * DAY);
    countPhone("android", "a", T0);
    expect(phoneTotals(T0)).toEqual({ ios: 0, android: 2, since: "2026-11-27" });
  });

  it("reads nothing as none, and never writes over a file it can't read", () => {
    expect(phoneTotals(T0)).toEqual({ ios: 0, android: 0, since: null });
    writeFileSync(file(), "{half a fi");
    expect(phoneTotals(T0).since).toBeNull();
    expect(() => countPhone("ios", "a", T0)).toThrow("store_unreadable");
  });
});

describe("POST /visit/phone", () => {
  const app = async () => {
    const f = Fastify();
    await f.register(phoneCountRoutes, {
      authFromHeader: (h?: string) => (h ? { id: h } : null),
    });
    return f;
  };
  const post = (f: any, phone: unknown, headers: any = {}) =>
    f.inject({ method: "POST", url: "/visit/phone", payload: { phone }, headers });

  it("counts a visitor and a member, never staff", async () => {
    const f = await app();
    expect((await post(f, "ios", { "user-agent": "a" })).statusCode).toBe(204);
    await post(f, "android", { "user-agent": "b", authorization: "member-1" });
    await post(f, "android", { "user-agent": "c", authorization: "staff-1" });
    expect(phoneTotals()).toMatchObject({ ios: 1, android: 1 });
  });

  it("takes nothing but the two kinds", async () => {
    const f = await app();
    for (const p of ["computer", "", null, { a: 1 }, "__proto__"])
      expect((await post(f, p)).statusCode).toBe(400);
    expect(phoneTotals()).toMatchObject({ ios: 0, android: 0 });
  });

  it("answers the page even when the total can't be saved", async () => {
    writeFileSync(file(), "{half a fi");
    expect((await post(await app(), "ios")).statusCode).toBe(204);
  });
});
