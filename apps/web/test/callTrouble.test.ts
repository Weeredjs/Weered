import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CallRefused, callTrouble } from "../lib/callTrouble";

describe("why a call didn't start", () => {
  it("every refusal the voice pass gives has its own words", () => {
    const api = readFileSync(join(__dirname, "../../api/src/routes/voice.ts"), "utf8");
    const pass = api.slice(api.indexOf('"/voice/token"'));
    const codes = [...pass.matchAll(/code\((?:401|403|404)\)\s*\.send\(\{[^}]*error: "(\w+)"/g)];
    expect(codes.length).toBeGreaterThan(8);
    const other = callTrouble(new CallRefused("something_new"));
    // And what a room's community says (lib/whoGetsIn.ts there).
    for (const code of [...codes.map((c) => c[1]), "join_first", "place_gated"])
      expect(callTrouble(new CallRefused(code)), code).not.toBe(other);
  });

  it("a voice server that can't be reached says what usually blocks it", () => {
    expect(callTrouble(new Error("could not establish pc connection"))).toMatch(
      /work networks and VPNs/,
    );
    expect(callTrouble(new CallRefused(""))).toMatch(/Try again in a moment/);
  });
});
