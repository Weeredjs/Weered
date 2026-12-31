import { describe, expect, it } from "vitest";
import {
  isApi,
  isOurs,
  opensAnotherApp,
  pageForLink,
  staysInside,
  toSite,
} from "../../mobile/src/shell/links";

// Where the phone app sends an address (apps/mobile/src/shell/links.ts).
describe("links in the phone app", () => {
  it("knows Weered's own pages from everything else's", () => {
    expect(isOurs("https://weered.ca/lobby/x")).toBe(true);
    expect(isOurs("https://www.weered.ca/")).toBe(true);
    for (const no of [
      "http://weered.ca/",
      "https://weered.ca.evil.com/",
      "https://evil.com/weered.ca",
      "https://weered.ca@evil.com/",
      "https://api.weered.ca/x",
      "https://replyall.group/",
      "javascript:alert(1)",
      "",
    ])
      expect(isOurs(no), no).toBe(false);
    expect(isApi("https://api.weered.ca/me/export")).toBe(true);
    expect(isApi("https://api.weered.ca.evil.com/")).toBe(false);
  });

  it("hands files to the browser and keeps pages", () => {
    expect(staysInside("https://weered.ca/room/a?x=1")).toBe(true);
    expect(staysInside("https://weered.ca/forum-img/a.PNG?x=1")).toBe(false);
  });

  it("lets a page open mail or a map, and starts nothing else on the phone", () => {
    expect(opensAnotherApp("mailto:a@b.ca")).toBe(true);
    for (const no of ["intent://x#Intent;end", "javascript:1", "file:///etc", "weered://x"])
      expect(opensAnotherApp(no), no).toBe(false);
  });

  it("finds the page for a link that opened the app", () => {
    expect(pageForLink("https://weered.ca/lobby/fortnite?a=1#b")).toBe("/lobby/fortnite?a=1#b");
    expect(pageForLink("https://evil.com/lobby/x")).toBeNull();
    // The first word used to be lost: it was read as a host's name.
    expect(pageForLink("weered://lobby/fortnite")).toBe("/lobby/fortnite");
    expect(pageForLink("weered:///room/a?x=1")).toBe("/room/a?x=1");
    expect(pageForLink("weered://")).toBe("/home");
    expect(pageForLink("mailto:a@b.ca")).toBeNull();
  });

  it("brings a sign-in back with its code after the #", () => {
    expect(pageForLink("weered://signed-in?code=abc_-1")).toBe("/auth/app#code=abc_-1");
    expect(pageForLink("weered://signed-in/?error=no&appeal=x")).toBe(
      "/auth/app#error=no&appeal=x",
    );
  });

  it("only ever makes an address on Weered", () => {
    expect(toSite("/dm")).toBe("https://weered.ca/dm");
    expect(toSite("https://weered.ca/a")).toBe("https://weered.ca/a");
    for (const no of ["//evil.com", "/\\evil.com", "https://evil.com/", "javascript:1", ""])
      expect(toSite(no), no).toBe("https://weered.ca/home");
    expect(toSite(pageForLink("weered:////evil.com") || "")).toBe("https://weered.ca/evil.com");
  });
});
