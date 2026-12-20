import vm from "node:vm";

/**
 * Tests text against a pattern a member wrote, with a time limit.
 *
 * JavaScript's own pattern matching has none. Some patterns take a time that
 * doubles with every extra character of the text they are tried on, and this
 * process has one thread: while it works on a pattern, nothing else on the API
 * or the chat socket is answered. A pattern written by a member (a forum
 * auto-moderation rule, a challenge's filter) must therefore never run bare.
 * Here it runs inside a script with a deadline; the engine stops it there.
 *
 * `timedOut` means the pattern is unusable: the caller should turn its rule off.
 */
export type TimedMatch = { matched: boolean; timedOut: boolean; invalid: boolean };

/** Flags a member's pattern may carry: case, multi-line, dot-all, unicode. */
export const MEMBER_FLAGS = /^[imsu]{0,4}$/;

/** The longest text a member's pattern is tried on. */
export const MEMBER_PATTERN_TEXT_MAX = 20_000;

// One context for the life of the process: making one costs about a
// millisecond, running a script in one a few microseconds.
const box: { re: RegExp | null; text: string } = { re: null, text: "" };
const context = vm.createContext(box);
const script = new vm.Script("re.test(text)");

export function testWithin(pattern: string, flags: string, text: string, ms = 100): TimedMatch {
  let re: RegExp;
  try {
    re = new RegExp(pattern, MEMBER_FLAGS.test(flags) ? flags : "i");
  } catch {
    return { matched: false, timedOut: false, invalid: true };
  }
  box.re = re;
  box.text = String(text ?? "").slice(0, MEMBER_PATTERN_TEXT_MAX);
  try {
    return {
      matched: script.runInContext(context, { timeout: ms }) === true,
      timedOut: false,
      invalid: false,
    };
  } catch (e: any) {
    if (e?.code === "ERR_SCRIPT_EXECUTION_TIMEOUT")
      return { matched: false, timedOut: true, invalid: false };
    return { matched: false, timedOut: false, invalid: true };
  } finally {
    box.re = null;
    box.text = "";
  }
}

/** Texts that make a slow pattern show itself: long runs of one character, or
 *  of a pair, that end in one the pattern doesn't expect. A pattern built for
 *  real text answers each in well under a millisecond. */
const PROBES = ["a", "0", " ", "ab", "x.", "\n", "aA1"].map(
  (s) => s.repeat(Math.ceil(3000 / s.length)) + "!\u0000",
);

/** Whether a member's pattern takes too long on texts made to slow it down
 *  (repeats inside repeats, like (a+)+). Such a pattern is refused when it is
 *  saved or switched back on, rather than tried on every post (hardening
 *  2026-12-20: a rule that ran out of time could be switched straight back on). */
export function patternIsSlow(pattern: string, flags: string, ms = 50): boolean {
  // Long runs of the pattern's own letters too: (x|x)*y slows only on x's.
  const own = [...new Set((pattern.match(/[A-Za-z0-9]/g) || []).slice(0, 40))].slice(0, 8);
  const probes = [...PROBES, ...own.map((c) => c.repeat(3000) + "!\u0000")];
  // A real pattern answers a probe in microseconds; a slow one takes seconds.
  // Out of time twice running, so a busy moment isn't taken for a slow pattern.
  for (const p of probes)
    if (testWithin(pattern, flags, p, ms).timedOut && testWithin(pattern, flags, p, ms).timedOut)
      return true;
  return false;
}

/** A time allowance shared by every member pattern tried on one piece of text,
 *  so many patterns together can't hold the thread either. */
export function regexAllowance(totalMs: number, perPatternMs: number) {
  let left = totalMs;
  return {
    /** Milliseconds the next pattern may take; 0 when the allowance is spent. */
    next(): number {
      return left <= 0 ? 0 : Math.max(1, Math.min(perPatternMs, Math.floor(left)));
    },
    spend(ms: number) {
      left -= ms;
    },
  };
}
