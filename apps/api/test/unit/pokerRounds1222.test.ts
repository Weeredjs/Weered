import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activePlayersInHand,
  activeSeatCount,
  advancePokerGame,
  buildPokerStateForUser,
  getOrCreatePokerTable,
  pokerTables,
  scheduleAutoStart,
  startPokerHand,
  type PokerTable,
} from "../../src/lib/pokerTable";
import { handlePoker } from "../../src/sockets/poker";

// Who has to act, and when a round is over (hardening 2026-12-22). A round used
// to end when the bets were equal, which at zero each they are before anyone
// has acted: one check dealt the next card, and the big blind had no turn.

const ws = (id: string) => ({ user: { id, name: id }, roomId: "t1" });
const errors: string[] = [];
const opts: any = {
  getOrCreatePokerTable,
  broadcastPokerState: () => {},
  startPokerHand,
  buildPokerStateForUser,
  advancePokerGame,
  activePlayersInHand,
  activeSeatCount,
  broadcastToPokerTable: () => {},
  awardPaper: async () => ({ balance: 1 }),
  pokerTables,
  send: (_: any, m: any) => m.type === "poker:error" && errors.push(m.error),
};
const say = (id: string, msg: any) => handlePoker(ws(id), { tableId: "t1", ...msg }, opts);
const act = (id: string, action: string, amount?: number) =>
  say(id, { type: "poker:action", action, amount });
const turn = (t: PokerTable) => t.seats[t.turnIndex]?.userId;
const chipsOf = (t: PokerTable) => t.seats.map((s) => (s ? s.chips : null));

async function seated(...ids: string[]) {
  const t = getOrCreatePokerTable("t1");
  for (const id of ids) await say(id, { type: "poker:join", buyin: t.maxBuyin });
  return t;
}
/** Dealer 0, small blind 1, big blind 2 with three players; the dealer opens. */
async function hand(...ids: string[]) {
  const t = await seated(...ids);
  t.dealerIndex = ids.length - 1;
  startPokerHand(t);
  return t;
}

beforeEach(() => {
  vi.useFakeTimers();
  pokerTables.clear();
  errors.length = 0;
});
afterEach(() => {
  pokerTables.clear();
  vi.useRealTimers();
});

describe("a round of betting", () => {
  it("gives the big blind their turn, and each street a turn to everyone", async () => {
    const t = await hand("a", "b", "c");
    expect(turn(t)).toBe("a");
    await act("a", "call");
    await act("b", "call");
    expect(t.phase).toBe("preflop");
    expect(turn(t)).toBe("c");
    await act("c", "check");
    expect(t.phase).toBe("flop");
    for (const phase of ["flop", "turn", "river"]) {
      expect(t.phase).toBe(phase);
      for (const id of ["b", "c", "a"]) {
        expect(t.phase, `${id} on the ${phase}`).toBe(phase);
        expect(turn(t)).toBe(id);
        await act(id, "check");
      }
    }
    expect(t.phase).toBe("showdown");
    expect(t.handInProgress).toBe(false);
    expect(errors).toEqual([]);
  });

  it("goes round again after a raise", async () => {
    const t = await hand("a", "b", "c");
    await act("a", "call");
    await act("b", "call");
    await act("c", "raise", 40);
    expect(t.phase).toBe("preflop");
    await act("a", "call");
    expect(t.phase).toBe("preflop");
    await act("b", "call");
    expect(t.phase).toBe("flop");
  });

  it("a short all-in sent as a raise doesn't lower what there is to match", async () => {
    const t = await hand("a", "b", "c");
    t.seats[1]!.chips = 55; // 60 with the small blind
    await act("a", "raise", 100);
    await act("b", "raise", 60);
    expect(t.seats[1]!.allIn).toBe(true);
    expect(t.currentBet).toBe(100);
    await act("c", "call");
    expect(t.phase).toBe("flop");
    expect(errors).toEqual([]);
  });

  it("the last player with a bet to answer is asked, not dealt past", async () => {
    const t = await hand("a", "b");
    const first = turn(t)!;
    const other = first === "a" ? "b" : "a";
    await act(first, "allin");
    expect(t.handInProgress).toBe(true);
    expect(turn(t)).toBe(other);
    await act(other, "fold");
    expect(t.handInProgress).toBe(false);
    expect(t.seats.find((s) => s?.userId === first)!.chips).toBe(
      t.maxBuyin + t.blinds[other === t.seats[t.dealerIndex]?.userId ? "big" : "small"],
    );
  });

  it("a big blind with too few chips still leaves the full blind to match", async () => {
    const t = await seated("a", "b", "c");
    t.seats[2]!.chips = 3;
    t.dealerIndex = 2;
    startPokerHand(t);
    expect(t.currentBet).toBe(t.blinds.big);
    await act("a", "call");
    await act("b", "call");
    expect(t.phase).toBe("flop");
  });

  it("no chips appear or vanish over a hand", async () => {
    const t = await hand("a", "b", "c");
    const all = 3 * t.maxBuyin;
    await act("a", "raise", 60);
    await act("b", "allin");
    await act("c", "fold");
    await act("a", "call");
    expect(t.handInProgress).toBe(false);
    expect(chipsOf(t).reduce((n: number, c) => n + (c || 0), 0)).toBe(all);
  });
});

describe("sitting down and starting", () => {
  it("someone who sits down mid-hand waits for the next one", async () => {
    const t = await hand("a", "b", "c");
    await say("d", { type: "poker:join", buyin: t.minBuyin });
    const d = t.seats.find((s) => s?.userId === "d")!;
    expect(d.folded).toBe(true);
    await act("a", "fold");
    await act("b", "fold");
    expect(t.handInProgress).toBe(false);
    expect(d.chips).toBe(t.minBuyin);
    vi.advanceTimersByTime(5000);
    expect(d.folded).toBe(false);
    expect(d.cards).toHaveLength(2);
  });

  it("the waiting deal never lands on a hand already started", async () => {
    const t = await hand("a", "b");
    await act(turn(t)!, "fold");
    scheduleAutoStart(t);
    await say("a", { type: "poker:start" });
    const cards = t.seats[0]!.cards;
    expect(t.handInProgress).toBe(true);
    vi.advanceTimersByTime(6000);
    expect(t.seats[0]!.cards).toBe(cards);
    startPokerHand(t); // nor does a second start
    expect(t.seats[0]!.cards).toBe(cards);
  });
});
