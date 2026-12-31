import Fastify from "fastify";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import desktopRoutes, { KEY_CHANGE, offeredTo } from "../../src/routes/desktop";
import { compareVersions } from "../../src/lib/desktopFiles";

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
let theirs: string[] | "down" = [];
vi.mock("../../src/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: async (url: string) => {
    if (theirs === "down") throw new Error("no answer");
    const named = /releases\/tags\/desktop-v(.+)$/.exec(url)?.[1];
    if (named && !theirs.includes(named)) return { ok: false, status: 404 };
    const body = named ? rel(named) : theirs.map(rel);
    return { ok: true, json: async () => body, text: async () => `signed ${url.split("/").pop()}` };
  },
}));

let dir = "";
beforeEach(() => {
  theirs = ["0.1.13", "0.1.12", "0.1.11"];
  dir = mkdtempSync(join(tmpdir(), "desktop-"));
  process.env.DESKTOP_FILES_DIR = join(dir, "installers");
});
afterEach(() => {
  delete process.env.DESKTOP_FILES_DIR;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
/** Installers kept on the server, as they're laid out there. */
function keep(...versions: string[]) {
  for (const v of versions) {
    const at = join(dir, "installers", v);
    mkdirSync(at, { recursive: true });
    writeFileSync(join(at, `Weered_${v}_x64-setup.exe`), `installer ${v}`);
    writeFileSync(join(at, `Weered_${v}_x64-setup.exe.sig`), `our signature ${v}\n`);
    writeFileSync(
      join(at, "release.json"),
      JSON.stringify({ published_at: "2026-12-28T17:50:33Z" }),
    );
  }
}
async function site() {
  const app = Fastify();
  await app.register(desktopRoutes);
  const update = async (v: string) => {
    const r = await app.inject(`/desktop/updates/windows-x86_64/${v}`);
    return r.statusCode === 204 ? null : r.json();
  };
  return { app, update };
}

// An app that only knows the old key must take the release that brings the new
// one before anything signed with it (2026-12-22).
describe("the change of signing key", () => {
  it("is a step no older app skips", async () => {
    expect(offeredTo("0.1.11", "0.1.13")).toBe(KEY_CHANGE);
    expect(offeredTo("0.1.11", KEY_CHANGE)).toBe(KEY_CHANGE);
    expect(offeredTo(KEY_CHANGE, "0.1.13")).toBe("0.1.13");
    expect(offeredTo("0.1.9", "0.1.11")).toBe("0.1.11");
    const { app, update } = await site();
    const old = await update("0.1.10");
    expect(old.version).toBe(KEY_CHANGE);
    expect(old.platforms["windows-x86_64"].signature).toContain(`Weered_${KEY_CHANGE}_`);
    expect((await update(KEY_CHANGE)).version).toBe("0.1.13");
    expect((await app.inject("/desktop/latest")).json().release.version).toBe("0.1.13");
    await app.close();
  });
});

// Apps keep updating when GitHub has no release to give, or doesn't answer.
describe("the installers kept here", () => {
  const ours = (v: string) => `https://api.weered.ca/desktop/files/${v}/Weered_${v}_x64-setup.exe`;

  it.each([
    ["has none", []],
    ["is down", "down"],
  ] as const)("are offered in the same two steps when GitHub %s", async (_, state) => {
    theirs = state as typeof theirs;
    keep("0.1.12", "0.1.13");
    const { app, update } = await site();
    expect((await update("0.1.9")).version).toBe(KEY_CHANGE);
    const next = await update(KEY_CHANGE);
    expect(next).toMatchObject({ version: "0.1.13", pub_date: "2026-12-28T17:50:33Z" });
    expect(next.platforms["windows-x86_64"]).toEqual({
      signature: "our signature 0.1.13",
      url: ours("0.1.13"),
      downloadUrl: ours("0.1.13"),
    });
    expect(await update("0.1.13")).toBeNull();
    await app.close();
  });

  it("give way to a newer release on GitHub", async () => {
    theirs = ["0.1.14"];
    keep("0.1.12", "0.1.13");
    const { app, update } = await site();
    expect((await update("0.1.13")).platforms["windows-x86_64"].url).toMatch(/^https:\/\/github/);
    expect((await update("0.1.11")).platforms["windows-x86_64"].url).toBe(ours(KEY_CHANGE));
    await app.close();
  });

  it("are handed out by name, and nothing else is", async () => {
    keep("0.1.13");
    writeFileSync(join(dir, "secret.txt"), "not yours");
    const { app } = await site();
    const got = await app.inject("/desktop/files/0.1.13/Weered_0.1.13_x64-setup.exe");
    expect(got.body).toBe("installer 0.1.13");
    expect(got.headers["content-length"]).toBe(String("installer 0.1.13".length));
    expect(got.headers["content-disposition"]).toContain("attachment");
    for (const path of [
      "0.1.13/nothing.exe",
      "0.1.12/Weered_0.1.12_x64-setup.exe",
      "0.1.13/..%2F..%2Fsecret.txt",
      "..%2F..%2Fsecret.txt/x",
      "%2E%2E/secret.txt",
    ])
      expect((await app.inject(`/desktop/files/${path}`)).statusCode, path).toBe(404);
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
