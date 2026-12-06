import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("../../src/lib/prisma", () => ({ prisma: {} }));
import { mailOn } from "../../src/lib/floorOnboarding";

// A new floor owner's mail (2026-12-06): off for real owners until James has
// walked the path himself, on for the floor his test code opens.
describe("onboarding mail", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "onboard-"));
    process.env.OFFICE_FLOORS_FILE = join(dir, "office-floors.json");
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
});
