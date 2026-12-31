// For the model calls that answer in a few sentences under a small limit.

/** Thinking off, in the words each model takes. Thinking counts against
 *  max_tokens, so under a small limit it can use up the answer's room: Mate's
 *  came back cut short, or empty, until 2026-12-30. */
export function withoutThinking(model: string): { thinking?: { type: string } } {
  if (/^claude-haiku-5-/.test(model)) return { thinking: { type: "disabled" } };
  if (/^claude-sonnet-5-5/.test(model)) return { thinking: { type: "between_tools" } };
  // The 4.5 models don't think unless asked, and the rest can't be stopped:
  // one of those needs a bigger max_tokens instead.
  return {};
}

/** The small, quick model and how it's asked: the Operator and its one-line
 *  remarks, the search box, quizzes, tavern characters and the weekly recap. */
export const QUICK_MODEL = "claude-haiku-5-5";
export const quick = { model: QUICK_MODEL, ...withoutThinking(QUICK_MODEL) };

/** An answer cut off at the token limit ends at its last full sentence. */
export function trimToSentence(text: string, cut: boolean): string {
  const t = String(text || "").trim();
  if (!cut || /[.!?؟。！？]$/.test(t)) return t;
  const end = [...t.matchAll(/[.!?؟](?=\s)|[。！？]/g)].at(-1)?.index ?? 0;
  return end > 40 ? t.slice(0, end + 1) : t;
}

/** What a model said, as text: "" when it declined and said nothing. */
export const saidBy = (res: any): string =>
  trimToSentence(
    (res?.content || [])
      .filter((c: any) => c?.type === "text")
      .map((c: any) => String(c.text || ""))
      .join("\n"),
    res?.stop_reason === "max_tokens",
  );
