import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  QUICK_MODEL,
  quick,
  saidBy,
  trimToSentence,
  withoutThinking,
} from "../../src/lib/shortAnswer";

// Thinking counts against max_tokens: with it on, Mate's answers came back cut
// short, or empty, until 2026-12-30.
describe("a short answer", () => {
  it("is asked for without thinking, in the words each model takes", () => {
    expect(withoutThinking("claude-haiku-5-5")).toEqual({ thinking: { type: "disabled" } });
    expect(withoutThinking("claude-sonnet-5-5")).toEqual({ thinking: { type: "between_tools" } });
    // One that doesn't think unless asked, and one that can't be stopped.
    expect(withoutThinking("claude-haiku-4-5-20251001")).toEqual({});
    expect(withoutThinking("claude-sonnet-5-6")).toEqual({});
  });

  it("cut off at the limit, ends at its last full sentence", () => {
    const t = "Employer-paid life is a taxable benefit. Health and dental are not. The prem";
    const whole = "Employer-paid life is a taxable benefit. Health and dental are not.";
    expect(trimToSentence(t, true)).toBe(whole);
    expect(trimToSentence(whole, true)).toBe(whole);
    expect(trimToSentence(t, false)).toBe(t);
    // Not every language ends a sentence with a full stop and a space.
    const arabic = "نعم، في كل مجتمع غرف للصوت والفيديو والدردشة، فهل تريد أن أشرح لك؟";
    expect(trimToSentence(arabic + " افتح القائمة ثم", true)).toBe(arabic);
    const chinese =
      "可以。每个社区都有语音、视频和聊天房间，加入是免费的，创建自己的社区也是免费的，每个账号最多三个。";
    expect(trimToSentence(chinese + "打开菜单然后", true)).toBe(chinese);
  });

  it("is read as text, and as nothing when the model declined", () => {
    const said = (content: any[], stop_reason = "end_turn") => saidBy({ content, stop_reason });
    expect(said([{ type: "text", text: " Hey. " }])).toBe("Hey.");
    expect(
      said([
        { type: "thinking", thinking: "" },
        { type: "text", text: "Hey." },
      ]),
    ).toBe("Hey.");
    expect(said([], "refusal")).toBe("");
    expect(saidBy(undefined)).toBe("");
  });
});

// Ten calls each named their own model, and stayed on an older one at ten times
// the price after the rest had moved (2026-12-30).
describe("the quick model", () => {
  it("is asked without thinking", () => {
    expect(quick).toEqual({ model: QUICK_MODEL, thinking: { type: "disabled" } });
  });

  it("is the only small one the site asks for", () => {
    const dir = join(__dirname, "../../src");
    const old = (readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts") && !f.endsWith("aiSpend.ts"))
      .filter((f) => /haiku-(3|4)/.test(readFileSync(join(dir, f), "utf8")));
    expect(old).toEqual([]);
  });
});
