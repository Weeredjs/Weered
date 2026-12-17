import { describe, expect, it } from "vitest";
import { OPERATOR_MODEL, buildOperatorSystemPrompt } from "../../src/lib/operatorPrompt";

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

  it("can say what Paper and challenges are, in every community", () => {
    for (const lobby of ["", "destiny2", "chess"]) {
      const p = buildOperatorSystemPrompt(lobby);
      expect(p).toMatch(/Paper is Weered's play currency/);
      expect(p).toMatch(/nobody can buy it, and it can't be cashed out/);
      expect(p).toMatch(/A challenge is a goal set in a game's community/);
    }
  });

  it("names the model it actually runs on", () => {
    expect(OPERATOR_MODEL).toBe("claude-haiku-4-5-20251001");
    expect(room).toMatch(/Anthropic's Claude Haiku 4\.5 model/);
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
