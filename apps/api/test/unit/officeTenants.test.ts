import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Firms' own floors on Reply All (2026-12-04): the builder's floors join the
// building, founding codes are one floor each, and a firm paying through
// Stripe always comes back to one of our own hosts.
describe("a firm's own floor", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "floors-"));
    process.env.OFFICE_FLOORS_FILE = join(dir, "office-floors.json");
    process.env.OFFICE_COMMONS_LOBBY = "commons";
    process.env.OFFICE_SUITES = "ravelstone:demo:brokerage";
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    delete process.env.OFFICE_FLOORS_FILE;
  });

  it("joins the building when it's active, and not when it's lapsed", async () => {
    writeFileSync(
      process.env.OFFICE_FLOORS_FILE!,
      JSON.stringify({
        floors: [
          {
            id: "northwind",
            name: "Northwind",
            tier: "mga",
            plan: "founding",
            ownerId: "u1",
            status: "active",
            at: "2026-12-04T00:00:00Z",
          },
          {
            id: "gone",
            name: "Gone",
            tier: "",
            plan: "month",
            ownerId: "u2",
            status: "lapsed",
            at: "2026-12-04T00:00:00Z",
          },
        ],
        codes: [{ code: "FOUND-1" }, { code: "USED-1", usedBy: "u9" }],
        pending: [],
      }),
    );
    const { officeFloors } = await import("../../src/lib/officeFloors");
    const ids = officeFloors().map((f) => f.id);
    expect(ids).toEqual(["commons", "ravelstone", "northwind"]);
    expect(officeFloors().find((f) => f.id === "northwind")).toMatchObject({
      kind: "suite",
      tier: "mga",
      demo: false,
      preview: false,
    });

    const { freeCode } = await import("../../src/lib/officeTenants");
    expect(freeCode("found-1")?.code).toBe("FOUND-1");
    expect(freeCode("USED-1")).toBeNull();
    expect(freeCode("")).toBeNull();
  });

  it("sends a paying firm back only to one of our own hosts", async () => {
    const { floorOrigin } = await import("../../src/routes/officeFloorBuy");
    expect(floorOrigin("replyall.group")).toBe("https://replyall.group");
    expect(floorOrigin("www.replyall.group")).toBe("https://replyall.group");
    expect(floorOrigin("office.eastcoastemployeebenefits.com")).toBe(
      "https://office.eastcoastemployeebenefits.com",
    );
    expect(floorOrigin("evil.example")).toBe("https://replyall.group");
    expect(floorOrigin("ravelstone.replyall.group")).toBe("https://replyall.group");
    // The route's first import pulls in the onboarding and calendar modules:
    // slow under a full parallel run, never wrong.
  }, 30_000);

  it("keeps a floor while Stripe still holds the subscription, and lets it go when it ends", async () => {
    const { subscriptionHolds } = await import("../../src/lib/officeFloorBilling");
    for (const held of ["active", "trialing", "past_due"])
      expect(subscriptionHolds(held)).toBe(true);
    for (const ended of ["canceled", "unpaid", "incomplete_expired"])
      expect(subscriptionHolds(ended)).toBe(false);
  });
});
