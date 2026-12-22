import { describe, expect, it } from "vitest";
import { drawRoundRobin, drawSingle } from "../../src/lib/tournamentDraw";
import { entryCap, scoringRuleFor } from "../../src/routes/tournamentRun";
import { exitProblem, worth } from "../../src/lib/tradingRules";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i + 1}`);

describe("the draw", () => {
  it("ends with one winner at every size, and everyone is in it once", () => {
    for (let n = 2; n <= 33; n++) {
      const drawn = drawSingle(ids(n));
      const by = new Map(drawn.map((m) => [m.id, m]));
      const first = drawn.filter((m) => m.round === 1);
      const seen = first.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean);
      expect(seen.sort(), `${n} in`).toEqual(ids(n).sort());
      // Play it: the first name always wins.
      for (;;) {
        const m = drawn.find(
          (x) => x.status === "READY" || (x.entryAId && x.entryBId && !x.winnerEntryId),
        );
        if (!m) break;
        m.winnerEntryId = m.entryAId;
        m.status = "CONFIRMED";
        const next = m.nextMatchId && by.get(m.nextMatchId);
        if (next) next[m.bracketPosition % 2 === 0 ? "entryAId" : "entryBId"] = m.winnerEntryId;
      }
      expect(
        drawn.filter((m) => !m.winnerEntryId),
        `${n} left waiting`,
      ).toEqual([]);
      expect(drawn.filter((m) => !m.nextMatchId)).toHaveLength(1);
    }
  });

  it("gives the top seeds the byes and keeps the best two apart", () => {
    const drawn = drawSingle(ids(6));
    const byes = drawn.filter((m) => m.round === 1 && m.status === "CONFIRMED");
    expect(byes.map((m) => m.winnerEntryId).sort()).toEqual(["e1", "e2"]);
    const half = (id: string) =>
      Math.floor(
        drawn.find((m) => m.round === 1 && (m.entryAId === id || m.entryBId === id))!
          .bracketPosition / 2,
      );
    expect(half("e1")).not.toBe(half("e2"));
  });

  it("a league has each pair once, each match in its own place", () => {
    const drawn = drawRoundRobin(ids(6));
    expect(drawn).toHaveLength(15);
    expect(new Set(drawn.map((m) => m.bracketPosition)).size).toBe(15);
    expect(new Set(drawn.map((m) => [m.entryAId, m.entryBId].sort().join())).size).toBe(15);
  });

  it("limits and rules are ones that work", () => {
    expect(entryCap("ROUND_ROBIN", 500)).toBe(32);
    expect(entryCap("BRACKET", "1e9")).toBe(2);
    expect(entryCap("BRACKET", 9999)).toBe(256);
    expect(scoringRuleFor("LEADERBOARD", { type: "manual" })).toEqual({
      type: "challenge_completions",
    });
    expect(scoringRuleFor("LEADERBOARD", { type: "total_kills", x: 1 })).toEqual({
      type: "total_kills",
    });
  });
});

describe("a trading account", () => {
  const long = {
    symbol: "BTCUSDT",
    side: "BUY",
    entryPrice: 100,
    entryValue: 50_000,
    quantity: 500,
  };
  const account = { cashBalance: 50_000, startBalance: 100_000, positions: [long] };

  it("is worth what it holds, not only its cash", () => {
    expect(worth(account, () => 100)).toMatchObject({
      equity: 100_000,
      totalPnl: 0,
      pnlPercent: 0,
    });
    expect(worth(account, () => 110).totalPnl).toBe(5_000);
    expect(worth(account, () => null).totalPnl).toBe(0);
    const short = { ...long, side: "SELL" };
    expect(worth({ ...account, positions: [short] }, () => 110).totalPnl).toBe(-5_000);
  });

  it("takes a stop on the right side of the price now", () => {
    // Bought at 100, now 80: a stop at 99.99 closed it for almost nothing.
    expect(exitProblem("BUY", 80, { stopLoss: 99.99 })?.error).toBe("sl_must_be_below_entry");
    // Bought at 100, now 150: a stop at 140 keeps most of the gain.
    expect(exitProblem("BUY", 150, { stopLoss: 140 })).toBeNull();
    expect(exitProblem("SELL", 80, { stopLoss: 90, takeProfit: 70 })).toBeNull();
    expect(exitProblem("SELL", 80, { takeProfit: 90 })?.error).toBe("tp_must_be_below_entry");
    expect(exitProblem("BUY", 80, { stopLoss: null })).toBeNull();
  });
});
