import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import desktopRoutes, { compareVersions, KEY_CHANGE, offeredTo } from "../../src/routes/desktop";

// A made-up GitHub: 0.1.13 is out, signed with the new key.
const rel = (v: string) => ({
  tag_name: `desktop-v${v}`,
  body: "",
  published_at: "2026-12-22T00:00:00Z",
  draft: false,
  prerelease: false,
  assets: [`Weered_${v}_x64-setup.exe`, `Weered_${v}_x64-setup.exe.sig`].map((name) => ({
    name,
    browser_download_url: `https://github.test/${name}`,
  })),
});
vi.mock("../../src/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: async (url: string) => {
    const named = /releases\/tags\/desktop-v(.+)$/.exec(url);
    const body = named ? rel(named[1]) : ["0.1.13", "0.1.12", "0.1.11"].map(rel);
    return { ok: true, json: async () => body, text: async () => `signed ${url.split("/").pop()}` };
  },
}));

// An app that only knows the old key must take the release that brings the new
// one before anything signed with it (2026-12-22).
describe("the change of signing key", () => {
  it("is a step no older app skips", async () => {
    expect(offeredTo("0.1.11", "0.1.13")).toBe(KEY_CHANGE);
    expect(offeredTo("0.1.11", KEY_CHANGE)).toBe(KEY_CHANGE);
    expect(offeredTo(KEY_CHANGE, "0.1.13")).toBe("0.1.13");
    expect(offeredTo("0.1.9", "0.1.11")).toBe("0.1.11");
    const app = Fastify();
    await app.register(desktopRoutes);
    const ask = async (v: string) =>
      (await app.inject(`/desktop/updates/windows-x86_64/${v}`)).json();
    const old = await ask("0.1.10");
    expect(old.version).toBe(KEY_CHANGE);
    expect(old.platforms["windows-x86_64"].signature).toContain(`Weered_${KEY_CHANGE}_`);
    expect((await ask(KEY_CHANGE)).version).toBe("0.1.13");
    expect((await app.inject("/desktop/latest")).json().release.version).toBe("0.1.13");
    await app.close();
  });
});

// GitHub listed desktop-v0.1.9 ahead of desktop-v0.1.10 and the update feed
// took the first one, so 0.1.10 was never offered (2026-11-14).
describe("desktop versions", () => {
  it("compares by number, not as text", () => {
    expect(compareVersions("0.1.10", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("0.2.0", "0.1.99")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    const tags = ["0.1.9", "0.1.10", "0.1.8"].sort((a, b) => compareVersions(b, a));
    expect(tags[0]).toBe("0.1.10");
  });
});
