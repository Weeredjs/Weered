import { afterEach, describe, expect, it, vi } from "vitest";
import { followDockLink, readDockLink } from "../lib/dockLink";

afterEach(() => vi.unstubAllGlobals());

describe("a tapped message alert", () => {
  it("reads who it's from, and nothing odd", () => {
    expect(readDockLink("?dm=cm123abc")).toEqual({ dm: "cm123abc" });
    expect(readDockLink("?dock=crew")).toEqual({ tab: "crew" });
    for (const no of ["", "?dm=", "?dm=../x", "?dock=room", "?dm=a%20b%20c%20d"])
      expect(readDockLink(no), no).toBeNull();
  });

  it("opens the conversation once and leaves a clean address", async () => {
    const seen: any[] = [];
    const replaced: string[] = [];
    vi.stubGlobal("window", {
      location: { href: "https://weered.ca/home?dm=cm123abc&x=1" },
      history: {
        state: null,
        replaceState: (_s: unknown, _t: string, u: string) => replaced.push(u),
      },
      dispatchEvent: (e: CustomEvent) => seen.push([e.type, e.detail]),
    });
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify({ id: "cm123abc", name: "Kay" })),
    );
    await followDockLink("?dm=cm123abc&x=1");
    expect(replaced).toEqual(["/home?x=1"]);
    expect(seen).toEqual([
      ["weered:dock:open", { mode: "dm", peer: { id: "cm123abc", name: "Kay" } }],
    ]);
    await followDockLink("?x=1");
    expect(seen).toHaveLength(1);
  });
});
