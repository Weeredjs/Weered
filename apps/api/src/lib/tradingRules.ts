import { BoundedMap } from "./boundedMap";
import { rooms } from "./roomState";

// FakeOut's shared sums and rules (routes/trading.ts), as of hardening 2026-12-22.

type Pos = {
  symbol: string;
  side: string;
  entryPrice: number;
  entryValue: number;
  quantity: number;
};
type Account = { cashBalance: number; startBalance: number; positions: Pos[] };

export const pnlAt = (p: Pick<Pos, "side" | "entryPrice" | "quantity">, price: number) =>
  (p.side === "BUY" ? price - p.entryPrice : p.entryPrice - price) * p.quantity;

/** What an account is worth: its cash, what it paid for the positions still
 *  open, and what they've made since. The middle part was left out, so putting
 *  half an account into anything showed a 50% loss. */
export function worth(a: Account, priceOf: (symbol: string) => number | null) {
  let unrealizedPnl = 0;
  let held = 0;
  for (const p of a.positions) {
    held += p.entryValue || 0;
    const price = priceOf(p.symbol);
    if (price) unrealizedPnl += pnlAt(p, price);
  }
  const equity = a.cashBalance + held + unrealizedPnl;
  const totalPnl = equity - a.startBalance;
  const pnlPercent = a.startBalance > 0 ? (totalPnl / a.startBalance) * 100 : 0;
  return { equity, totalPnl, pnlPercent, unrealizedPnl };
}

/** Which side of the market's price a stop and a take-profit have to be on.
 *  The error names are the ones both apps already know. */
export function exitProblem(
  side: string,
  price: number,
  exits: { stopLoss?: number | null; takeProfit?: number | null },
): { error: string; message: string } | null {
  const long = side === "BUY";
  const { stopLoss: sl, takeProfit: tp } = exits;
  const who = long ? "a long" : "a short";
  const wrong = (what: string, code: string, below: boolean) => ({
    error: `${code}_must_be_${below ? "below" : "above"}_entry`,
    message: `For ${who}, ${what} must be ${below ? "below" : "above"} the price now, ${price}.`,
  });
  if (sl != null && (long ? sl >= price : sl <= price)) return wrong("stop loss", "sl", long);
  if (tp != null && (long ? tp <= price : tp >= price)) return wrong("take profit", "tp", !long);
  return null;
}

const lines = new BoundedMap<string, number[]>(20_000);

/** Is a trade said out loud in `place` (a lobby or a room)? Only where the
 *  trader is at that moment, and ten a minute. The id comes from the request,
 *  so a trade could otherwise be written into a room they'd never been in. */
export function sayTrade(place: string, userId: string, now = Date.now()): boolean {
  const there =
    rooms.get(place)?.users.has(userId) || rooms.get(`lobby:${place}`)?.users.has(userId);
  if (!there) return false;
  const recent = (lines.get(userId) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return false;
  recent.push(now);
  lines.set(userId, recent);
  return true;
}
