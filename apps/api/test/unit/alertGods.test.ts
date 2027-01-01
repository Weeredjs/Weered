import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// An email to the site's owners that doesn't go is tried again: each watch says
// a thing once and counts it said (lib/alertGods.ts, 2027-01-01).
const state = { mailUp: true, dbUp: true, down: "", noMail: false };
const sent: string[] = [];
vi.mock("../../src/lib/email", () => ({
  sendMail: async ({ to, subject }: { to: string; subject: string }) => {
    // It answers, and doesn't throw, when a mail didn't go (lib/email.ts).
    if (!state.mailUp || state.down === to) return { ok: false, error: "mail is down" };
    if (state.noMail) return { ok: false, error: "no mail here", logOnly: true };
    sent.push(`${to}: ${subject}`);
    return { ok: true, messageId: "m" };
  },
}));
vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: async () => {
        if (!state.dbUp) throw new Error("db is down");
        return [{ email: "a@example.com" }, { email: "b@example.com" }];
      },
    },
  },
}));
import { alertGods, RETRY_MS } from "../../src/lib/alertGods";

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(state, { mailUp: true, dbUp: true, down: "", noMail: false });
  sent.length = 0;
});
afterEach(() => vi.useRealTimers());

describe("an email to the owners", () => {
  it("goes once to each, and that's the end of it", async () => {
    await alertGods("the backup is late", "Look today.");
    expect(sent).toEqual([
      "a@example.com: the backup is late",
      "b@example.com: the backup is late",
    ]);
    await vi.advanceTimersByTimeAsync(3 * RETRY_MS);
    expect(sent).toHaveLength(2);
  });

  it("is tried again when the mail service, or the database, was down", async () => {
    for (const what of ["mailUp", "dbUp"] as const) {
      sent.length = 0;
      state[what] = false;
      await alertGods("the disk is full", "Look now.");
      await vi.advanceTimersByTimeAsync(2 * RETRY_MS);
      expect(sent).toEqual([]);
      state[what] = true;
      await vi.advanceTimersByTimeAsync(RETRY_MS);
      expect(sent).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(5 * RETRY_MS);
      expect(sent).toHaveLength(2);
    }
  });

  it("goes again only to the one it didn't reach", async () => {
    state.down = "b@example.com";
    await alertGods("x", "y");
    expect(sent).toEqual(["a@example.com: x"]);
    state.down = "";
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(sent).toEqual(["a@example.com: x", "b@example.com: x"]);
  });

  it("isn't held for a copy of the site with no mail set up", async () => {
    state.noMail = true;
    await alertGods("x", "y");
    state.noMail = false;
    await vi.advanceTimersByTimeAsync(3 * RETRY_MS);
    expect(sent).toEqual([]);
  });

  it("is given up on after a day", async () => {
    state.mailUp = false;
    await alertGods("x", "y");
    await vi.advanceTimersByTimeAsync(25 * 60 * 60_000);
    state.mailUp = true;
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
    expect(sent).toEqual([]);
  });
});
