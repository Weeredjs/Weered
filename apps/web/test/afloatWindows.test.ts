import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

// The look (corners, colourway, lines) stopped at the centre column on a phone:
// its Menu, Panel and tab bar are drawn outside .weered-shell, which the rules
// were written for (James 2026-12-24: "It does work on the center column").
// Whatever is drawn outside the page wears .weered-afloat, and every rule that
// shapes the page names it.
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8").replace(/\r\n/g, "\n");
/** Each `:is(...)` list in a stylesheet that starts from the page's columns. */
const lists = (css: string, first: string) =>
  (css.replace(/\/\*[\s\S]*?\*\//g, "").match(/:is\([^()]*\)/g) || []).filter((l) =>
    new RegExp(`:is\\(\\s*\\${first}(?![-\\w])`).test(l),
  );

describe("windows drawn outside the page wear the look too", () => {
  it("every Corners and Lines rule for the page reaches them", () => {
    const found = lists(read("app/styles/98-nebula-structure.css"), ".weered-shell");
    expect(found.length).toBeGreaterThanOrEqual(6);
    for (const l of found) expect(l).toMatch(/\.weered-afloat\b/);
  });

  it("no rule for a rail leaves out the same rail on a phone", () => {
    for (const f of ["95-nebula.css", "99-nebula-blizzard.css"]) {
      const css = read(`app/styles/${f}`).replace(/\/\*[\s\S]*?\*\//g, "");
      // `.weered-left .something`: written for the computer's rail alone.
      expect(css.match(/(?<!, |:is\()\.weered-(left|right)\s+\.weered-[\w-]+/g) || []).toEqual([]);
    }
  });

  it("the phone's Menu, Panel and tab bar, and the pop-ups, are marked", () => {
    const marked: [string, RegExp][] = [
      ["components/ShellGate.tsx", /weered-afloat weered-overlay-panel/],
      ["components/ShellGate.tsx", /weered-afloat weered-mobile-nav/],
      ["components/LogoMenu.tsx", /weered-afloat weered-logo-menu-panel/],
      ["components/LobbyBrowser.tsx", /weered-afloat weered-dt-overlay/],
      ["components/search/UniversalSearch.tsx", /weered-afloat weered-find-list/],
      ["components/UserHoverCard.tsx", /weered-afloat/],
      ["components/InviteModal.tsx", /weered-afloat/],
      ["components/MicSettings.tsx", /weered-afloat/],
      ["components/PushPrompt.tsx", /weered-afloat/],
      ["components/InstallPrompt.tsx", /weered-afloat/],
      ["components/SystemBroadcast.tsx", /weered-afloat weered-broadcast/],
      ["components/CallNote.tsx", /weered-afloat/],
      ["components/UpdateNotice.tsx", /weered-afloat/],
      ["components/NotorietyToast.tsx", /weered-afloat/],
      ["components/VoiceDock.tsx", /weered-afloat weered-voicedock/],
    ];
    for (const [file, mark] of marked) expect(read(file), file).toMatch(mark);
  });
});
