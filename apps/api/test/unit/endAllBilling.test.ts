import { describe, expect, it, vi } from "vitest";

const updates: string[] = [];
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    subscription: {
      findUnique: async () => ({ id: "s1", stripeSubId: "sub_plan", status: "active" }),
      update: async ({ where }: any) => void updates.push(`plan:${where.id}`),
    },
    lobbyTierSub: {
      findMany: async ({ where }: any) =>
        where.lobbyId
          ? [{ id: `t-${where.lobbyId}`, stripeSubId: `sub_${where.lobbyId}` }]
          : [{ lobbyId: "a" }, { lobbyId: "b" }, { lobbyId: "a" }],
      update: async ({ where }: any) => void updates.push(`tier:${where.id}`),
    },
  },
}));
import { endAllBillingFor } from "../../src/lib/lobbyTierEnd";

// Deleting an account ends what it pays for, at the close of the period paid
// for: its own plan and each lobby tier once (hardening 2026-12-11).
describe("a deleted account's billing", () => {
  it("asks Stripe to end the plan and every tier at the period's close", async () => {
    const calls: Array<{ path: string; body: Record<string, string> }> = [];
    await endAllBillingFor("u1", async (path, body) => {
      calls.push({ path, body });
      return { id: "ok" };
    });
    expect(calls.map((c) => c.path).sort()).toEqual([
      "/subscriptions/sub_a",
      "/subscriptions/sub_b",
      "/subscriptions/sub_plan",
    ]);
    expect(calls.every((c) => c.body.cancel_at_period_end === "true")).toBe(true);
    expect(updates.sort()).toEqual(["plan:s1", "tier:t-a", "tier:t-b"]);
  });

  it("never throws when Stripe fails", async () => {
    await expect(
      endAllBillingFor("u1", async () => {
        throw new Error("down");
      }),
    ).resolves.toBeUndefined();
  });
});
