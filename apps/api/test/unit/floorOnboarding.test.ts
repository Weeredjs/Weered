import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sent: Array<{ to: string; subject: string; text?: string }> = [];
vi.mock("../../src/lib/email", () => ({
  sendMail: async (m: { to: string; subject: string }) => void sent.push(m),
}));
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    lobby: { findUnique: async () => ({ logoUrl: null, ownerId: "u2" }) },
    room: { count: async () => 2 },
    lobbyMember: { count: async () => 1, findMany: async () => [] },
    invite: { count: async () => 0 },
    event: { count: async () => 0 },
    user: { findUnique: async () => ({ name: "James Stirling", email: "owner@example.com" }) },
  },
}));
import { firstDayPass, mailOn, stopSetupMail, stopToken } from "../../src/lib/floorOnboarding";

// A new floor owner's mail (2026-12-06): off for real owners until James has
// walked the path himself, on for the floor his test code opens.
describe("onboarding mail", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "onboard-"));
    process.env.OFFICE_FLOORS_FILE = join(dir, "office-floors.json");
    process.env.FLOOR_ONBOARDING_FILE = join(dir, "onboarding.json");
    sent.length = 0;
    writeFileSync(
      process.env.OFFICE_FLOORS_FILE,
      JSON.stringify({
        floors: [
          {
            id: "realfirm",
            name: "Real",
            tier: "brokerage",
            plan: "founding",
            ownerId: "u1",
            code: "REAL-1",
            status: "active",
            at: "2026-12-06T00:00:00Z",
          },
          {
            id: "jamestest",
            name: "Test",
            tier: "brokerage",
            plan: "founding",
            ownerId: "u2",
            code: "TEST-1",
            status: "active",
            at: "2026-12-06T00:00:00Z",
          },
          {
            id: "paid",
            name: "Paid",
            tier: "brokerage",
            plan: "month",
            ownerId: "u3",
            code: "session:cs_1",
            status: "active",
            at: "2026-12-06T00:00:00Z",
          },
        ],
        codes: [
          { code: "REAL-1", usedBy: "u1", floor: "realfirm" },
          { code: "TEST-1", test: true, usedBy: "u2", floor: "jamestest" },
        ],
        pending: [],
      }),
    );
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.OFFICE_FLOORS_FILE;
    delete process.env.FLOOR_ONBOARDING_FILE;
    delete process.env.ONBOARDING_MAIL;
  });

  it("goes only to a test code's floor while the switch is off", () => {
    expect(mailOn("jamestest")).toBe(true);
    expect(mailOn("realfirm")).toBe(false);
    expect(mailOn("paid")).toBe(false);
    expect(mailOn("nosuch")).toBe(false);
  });

  it("goes to everyone once the switch is on", () => {
    process.env.ONBOARDING_MAIL = "on";
    expect(mailOn("realfirm")).toBe(true);
    expect(mailOn("paid")).toBe(true);
  });

  // James 2026-12-06: "24 hours should be fine for this". One nudge, once.
  it("nudges a floor a day old with steps left, once", async () => {
    const opened = Date.parse("2026-12-06T00:00:00Z");
    writeFileSync(
      process.env.FLOOR_ONBOARDING_FILE!,
      JSON.stringify({ floors: { jamestest: { openedAt: new Date(opened).toISOString() } } }),
    );
    await firstDayPass(opened + 23 * 3600_000);
    expect(sent).toHaveLength(0);
    await firstDayPass(opened + 25 * 3600_000);
    expect(sent.map((m) => m.subject).sort()).toEqual([
      "Floors stuck in setup: 1",
      "Test's floor: 5 steps to go",
    ]);
    expect(sent.find((m) => m.subject.startsWith("Floors"))?.to).toBe("james@scotiablue.com");
    await firstDayPass(opened + 48 * 3600_000);
    expect(sent).toHaveLength(2);
  });

  // CASL (James 2026-12-06): who it's from, a postal address, one-click stop.
  it("carries the address and a stop link, and a stop is kept", async () => {
    const opened = Date.parse("2026-12-06T00:00:00Z");
    writeFileSync(
      process.env.FLOOR_ONBOARDING_FILE!,
      JSON.stringify({ floors: { jamestest: { openedAt: new Date(opened).toISOString() } } }),
    );
    await firstDayPass(opened + 25 * 3600_000);
    const nudge = sent.find((m) => m.subject.includes("steps to go"));
    expect(nudge?.text).toMatch(/Scotia Blue Technology, 40 Loon Terrace, Bedford/);
    expect(nudge?.text).toMatch(/setup-mail\/stop\?u=u2&t=/);
  });

  it("stops only with the link made for that person", async () => {
    expect(stopSetupMail("u2", "not-the-token-at-all-xxxx")).toBe(false);
    expect(stopSetupMail("u2", stopToken("u1"))).toBe(false);
    expect(stopSetupMail("u2", stopToken("u2"))).toBe(true);
    const opened = Date.parse("2026-12-06T00:00:00Z");
    writeFileSync(
      process.env.FLOOR_ONBOARDING_FILE!,
      JSON.stringify({
        floors: { jamestest: { openedAt: new Date(opened).toISOString() } },
        stopped: { u2: "x" },
      }),
    );
    await firstDayPass(opened + 25 * 3600_000);
    expect(sent.map((m) => m.subject)).toEqual(["Floors stuck in setup: 1"]);
  });
});
