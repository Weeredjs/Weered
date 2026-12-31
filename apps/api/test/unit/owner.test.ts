import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isOwnersName, ownerFirst, ownerName } from "../../src/lib/owner";

// Who runs the site comes from the settings: the code is public and names
// nobody. A setting that's missing reads as an invented person, which no deploy
// may put in front of people.
const ROOT = join(__dirname, "../../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const API = [
  ...read("apps/api/src/lib/owner.ts").matchAll(/setting\(\s*"([A-Z_]+)",\s*"([^"]+)"/g),
];
const WEB = [
  ...read("apps/web/lib/owner.ts").matchAll(/process\.env\.([A-Z_]+)\s*\|\|\s*"([^"]+)"/g),
];

describe("who runs the site", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is read when it's used, so settings loaded after the imports count", () => {
    vi.stubEnv("OWNER_NAME", "");
    expect(ownerName()).toBe("Robin Avery");
    vi.stubEnv("OWNER_NAME", " Sam Okafor ");
    expect(ownerName()).toBe("Sam Okafor");
    expect(ownerFirst()).toBe("Sam");
  });

  it("keeps the owner's name for the owner, however it's written", () => {
    vi.stubEnv("OWNER_NAME", "Sam Okafor");
    for (const n of ["Sam Okafor", "sam  okafor", "SAM.OKAFOR", "Sam_Okafor!"])
      expect(isOwnersName(n), n).toBe(true);
    for (const n of ["Sam", "Sam Okafor Jr", "Robin Avery", "李雷"])
      expect(isOwnersName(n), n).toBe(false);
    // An owner whose name has no a to z takes nobody else's.
    vi.stubEnv("OWNER_NAME", "李雷");
    expect(isOwnersName("王芳")).toBe(false);
  });

  it("has every setting in the deploy's check and in the examples", () => {
    expect(API.length).toBe(7);
    expect(WEB.length).toBe(4);
    const [needApi, needWeb] = read("scripts/owner-settings.sh").split("need apps/").slice(1);
    // The last one names an account, not a person (lib/founderOffice.ts).
    for (const key of [...API.map((m) => m[1]), "OFFICE_FOUNDER_USERNAME"]) {
      expect(needApi, key).toMatch(new RegExp(`\\b${key}\\b`));
      expect(read("apps/api/.env.example")).toContain(`\n${key}=`);
    }
    for (const [, key] of WEB) {
      expect(needWeb, key).toMatch(new RegExp(`\\b${key}\\b`));
      expect(read("apps/web/.env.local.example")).toContain(`\n${key}=`);
    }
  });

  it("gives the same stand-ins on both halves, and the check after a deploy knows them", () => {
    const api = API.map(([, , v]) => v);
    for (const [, key, v] of WEB) expect(api, key).toContain(v);
    const looksFor =
      read("scripts/smoke.sh").match(/grep -qE '([^']*Robin Avery[^']*)'/)?.[1] || "";
    const at = (re: RegExp) => api.find((v) => re.test(v)) || "";
    expect(looksFor.split("|")[0]).toBe(at(/^Robin/));
    expect(looksFor.split("|")[1]).toBe(at(/Benefits$/));
    expect(at(/Street/)).toContain(looksFor.split("|")[2]);
  });
});
