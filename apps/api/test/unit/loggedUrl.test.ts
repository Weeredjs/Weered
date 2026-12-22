import { describe, expect, it } from "vitest";
import { loggedUrl } from "../../src/lib/logger";

describe("an address in the log", () => {
  it("keeps the page and loses what lets someone in", () => {
    expect(loggedUrl("/auth/eve?token=abc.def&next=/home")).toBe(
      "/auth/eve?token=[hidden]&next=/home",
    );
    expect(loggedUrl("/auth/google/callback?state=s1&code=c1")).toBe(
      "/auth/google/callback?state=[hidden]&code=[hidden]",
    );
    expect(loggedUrl("/public/overlay/k3y?x=1")).toBe("/public/overlay/[hidden]?x=1");
    expect(loggedUrl("/lobbies/search?q=token")).toBe("/lobbies/search?q=token");
    expect(loggedUrl(undefined)).toBe("");
  });
});
