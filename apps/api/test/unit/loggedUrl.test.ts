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
    expect(loggedUrl("/office/booking/decide/b1?k=s3cret&start=9")).toBe(
      "/office/booking/decide/b1?k=[hidden]&start=9",
    );
    expect(loggedUrl("/lobbies/search?q=token")).toBe("/lobbies/search?q=token");
    expect(loggedUrl(undefined)).toBe("");
  });

  it("loses the part of the path its route calls a token, whatever the page", () => {
    expect(loggedUrl("/public/overlay/k3y?x=1", "/public/overlay/:token")).toBe(
      "/public/overlay/[hidden]?x=1",
    );
    expect(loggedUrl("/invites/k3y/accept", "/invites/:token/accept")).toBe(
      "/invites/[hidden]/accept",
    );
    expect(loggedUrl("/floors/f1/claims/k3y", "/floors/:id/claims/:token")).toBe(
      "/floors/f1/claims/[hidden]",
    );
    expect(loggedUrl("/lobbies/l1", "/lobbies/:id")).toBe("/lobbies/l1");
  });
});
