import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FREE_LOBBIES, LISTING_MEMBERS } from "../../src/lib/listingHold";
import { buildOperatorSystemPrompt } from "../../src/lib/operatorPrompt";
import { QUICK_MODEL } from "../../src/lib/shortAnswer";

/** One of the site's own files, as text with its line breaks and entities flattened. */
const web = (file: string) =>
  readFileSync(join(__dirname, "../../../web", file), "utf8")
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ");

// The Operator's instructions after a member's review (2026-12-13): it promised
// a DM was private, invented a menu, overclaimed through the persona, named the
// wrong model and ended every reply with a question.

describe("buildOperatorSystemPrompt", () => {
  const room = buildOperatorSystemPrompt("");
  const dm = buildOperatorSystemPrompt("", "dm");

  it("never calls a conversation private, and states what happens to messages", () => {
    for (const p of [room, dm]) {
      expect(p).not.toMatch(/private direct message/i);
      expect(p).toMatch(/Never promise that a conversation is private/);
      expect(p).toMatch(/stored by Weered/);
      expect(p).toMatch(/sent to Anthropic/);
      expect(p).toMatch(/weered\.ca\/privacy/);
    }
    expect(dm).toMatch(/One-to-one is not secret/);
    expect(room).toMatch(/everyone in the room can read it/);
  });

  it("guides from a map of the real screens, and asks when the map doesn't cover it", () => {
    expect(room).toMatch(/WEERED MAP/);
    expect(room).toMatch(/A bar along the bottom: Menu, Home, Panel, DMs/);
    expect(room).toMatch(/nothing in the top left/);
    expect(room).toMatch(/ask what they see/);
    expect(room).toMatch(/Never invent a button, menu, icon or setting/);
  });

  it("lets it say I don't know, step out of the act, and stop without a question", () => {
    expect(room).toMatch(/"I don't know" is a complete answer/);
    expect(room).not.toMatch(/Never break character/i);
    expect(room).not.toMatch(/deflect with style/i);
    expect(room).toMatch(/no past, no feelings/);
    expect(room).toMatch(/Stop when the answer is done/);
  });

  // The newer model answered everything in the same flat voice until the prompt
  // said when the attitude is welcome, and when it isn't (2026-12-30).
  it("keeps its voice for light talk, and drops it for a real question or trouble", () => {
    expect(room).toMatch(/real question[^.]*, answer it straight in plain words/);
    expect(room).toMatch(/When it's light[^.]*, be The Operator/);
    expect(room).toMatch(/sounds troubled, drop the act and be kind/);
  });

  it("can say what Paper and challenges are, in every community", () => {
    for (const lobby of ["", "destiny2", "chess"]) {
      const p = buildOperatorSystemPrompt(lobby);
      expect(p).toMatch(/Paper is Weered's play currency/);
      expect(p).toMatch(/nobody can buy it, and it can't be cashed out/);
      expect(p).toMatch(/A challenge is a goal set in a game's community/);
    }
  });

  // A tester, 2026-12-29: it said "I don't know" to who Weered is for, what a
  // community costs and what a build ties you to, all of which our pages answer.
  describe("knows what our own pages say", () => {
    it("is for any kind of community, in every lobby", () => {
      for (const lobby of ["", "destiny2", "chess", "commons"]) {
        const p = buildOperatorSystemPrompt(lobby);
        expect(p).toMatch(/any kind of community/);
        expect(p).toMatch(/not a requirement/);
        expect(p).not.toMatch(/gaming communities/i);
      }
      expect(web("app/page.tsx")).toContain("A place for anything.");
    });

    it("gives the plans at the prices the plans page shows", () => {
      const page = web("app/premium/PremiumContent.tsx");
      const price = (name: string) =>
        page.match(new RegExp(`name: "${name}", price: "(\\$\\d+)", sub: "/ month"`))?.[1];
      expect(room).toContain(`Indicted is ${price("Indicted")} a month`);
      expect(room).toContain(`Felon ${price("Felon")} and`);
      expect(room).toContain(`Condemned ${price("Condemned")}.`);
      expect(FREE_LOBBIES).toBe(3);
      expect(room).toMatch(/Running your own community is free too, up to three per account/);
      expect(LISTING_MEMBERS).toBe(3);
      expect(room).toMatch(/listed for everyone once three other people have joined it/);
    });

    it("names the ways to start one as the screens do", () => {
      const ways: [string, string][] = [
        ["Vibe code your own community", "components/HomeBuild.tsx"],
        ["Build it", "components/HomeBuild.tsx"],
        ["Step by step", "components/HomeBuild.tsx"],
        ["Create Your Lobby", "components/LobbyBrowser.tsx"],
        ["Create a community", "components/search/UniversalSearch.tsx"],
      ];
      for (const [words, file] of ways) {
        expect(room, words).toContain(words);
        expect(web(file), file).toContain(words);
      }
      expect(room).not.toMatch(/Create Community/);
    });

    it("states a build's terms and who runs Weered as the pages do", () => {
      expect(room).toMatch(/month to month with no contract/);
      expect(web("app/pricing/page.tsx")).toContain("Month to month. No contract.");
      expect(room).toMatch(/shows no dollar figures/);
      const tiers = web("app/pricing/page.tsx").match(/const TIERS[^;]*;/)?.[0] ?? "";
      expect(tiers).toContain("up to 250 members");
      expect(tiers).not.toContain("$");
      expect(room).toMatch(/Weered Technologies, in Nova Scotia, Canada/);
      expect(room).toMatch(/PIPEDA/);
      const privacy = web("app/privacy/PrivacyContent.tsx");
      expect(privacy).toContain("operated by Weered Technologies, based in Nova Scotia, Canada");
      expect(privacy).toContain("(PIPEDA)");
      expect(web("app/about/AboutContent.tsx")).toContain("keep our names off the front of it");
    });

    it("says the same in every language, with the buttons in English", () => {
      expect(room).toMatch(/Answer in the language you're asked in/);
      expect(room).toMatch(/same thing in every language/);
      expect(room).toMatch(/buttons, tabs and pages stay in English/);
    });
  });

  it("names the model it actually runs on", () => {
    expect(QUICK_MODEL).toBe("claude-haiku-5-5");
    expect(room).toMatch(/Anthropic's Claude Haiku 5\.5 model/);
    expect(room).toMatch(/never name another model/);
  });

  it("keeps the rules in front of every lobby's own knowledge", () => {
    for (const lobby of ["destiny2", "chess", "commons"]) {
      const p = buildOperatorSystemPrompt(lobby);
      expect(p).toMatch(/"I don't know" is a complete answer/);
      expect(p).toMatch(/WEERED MAP/);
    }
  });
});
