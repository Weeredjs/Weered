import { afterEach, describe, expect, it, vi } from "vitest";
import { nudgePage } from "../lib/nudgeSlot";

// The alerts question shows on one page only, and that page has to be one a
// member of the site is ever on. Reply All sends /home to the Commons, so with
// Weered's page for both, nobody there was asked (James 2026-12-22).
const on = (hostname: string) => vi.stubGlobal("location", { hostname });
afterEach(() => vi.unstubAllGlobals());

describe("the page a nudge waits for", () => {
  it("is where that site's members land", () => {
    on("weered.ca");
    expect(nudgePage()).toBe("/home");
    on("replyall.group");
    expect(nudgePage()).toBe("/lobby/commons");
  });
});
