import { OrderSide } from "@prisma/client";
import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";
import { prisma } from "../lib/prisma";
import { setTradableSymbols } from "../lib/binanceFeed";
import { z } from "zod";
import { payFakeoutProfit } from "../lib/fakeoutPaper";
import { canManageLobby } from "../lib/lobbyAccess";
import { listLimit } from "../lib/listLimit";

type Opts = {
  authFromHeader: (h?: string) => { id: string; name: string } | null;
  awardPaper: (
    userId: string,
    type: string,
    amount: number,
    description: string,
    refId?: string,
  ) => Promise<{ balance: number } | null>;
  awardNotoriety: (userId: string, action: string) => Promise<number | null>;
  livePrices: Map<string, { price: number; time: number }>;
  broadcastToLobby: (lobbyId: string, event: any) => void;
  notifyUser: (userId: string, event: any) => void;
  operatorCommentateOnTrade?: (lobbyId: string, context: string) => Promise<void>;
};

/**
 * Change an open position only if it is still the one that was read: open, and
 * the same size. Two orders at once otherwise each closed the same long and each
 * got its value back (fan-out audit, 2026-11-13). Throws inside the transaction,
 * so the whole order rolls back.
 */
export async function movePosition(
  tx: any,
  pos: { id: string; quantity: number },
  data: Record<string, unknown>,
): Promise<void> {
  const r = await tx.paperPosition.updateMany({
    where: { id: pos.id, status: "OPEN", quantity: pos.quantity },
    data,
  });
  if (r.count === 0) throw new Error("POSITION_MOVED");
}

export default async function tradingRoutes(app: FastifyInstance, opts: Opts) {
  const {
    authFromHeader,
    awardPaper,
    awardNotoriety,
    livePrices,
    broadcastToLobby,
    notifyUser,
    operatorCommentateOnTrade,
  } = opts;
  const BINANCE_REST = "https://api.binance.com";
  const fakeoutDeps = { db: prisma as any, awardPaper };

  /**
   * A FakeOut account belongs to a real place: a lobby, or a room (the panel
   * passes either). Any made-up id used to open a fresh funded account.
   */
  async function placeExists(id: string): Promise<boolean> {
    if (!id || id.length > 128) return false;
    const [lobby, room] = await Promise.all([
      prisma.lobby.findUnique({ where: { id }, select: { id: true } }).catch(() => null),
      prisma.room.findUnique({ where: { id }, select: { id: true } }).catch(() => null),
    ]);
    return !!(lobby || room);
  }

  function getLivePrice(symbol: string): number | null {
    const p = livePrices.get(symbol.toLowerCase());
    return p ? p.price : null;
  }

  type PaperMode = "CASUAL" | "RANKED";
  function parseMode(req: any): PaperMode {
    const m = String(req?.query?.mode || req?.body?.mode || "CASUAL").toUpperCase();
    return m === "RANKED" ? "RANKED" : "CASUAL";
  }
  function startBalanceFor(mode: PaperMode): number {
    return mode === "RANKED" ? 1000 : 100000;
  }
  function paperRateMultiplierFor(mode: PaperMode): number {
    return mode === "RANKED" ? 10 : 1;
  }

  // Binance counts every request against this server's one address, so a
  // symbol must look like one, the interval is one of Binance's, and the same
  // chart is fetched at most every 15 s (hardening 2026-12-20: anyone could
  // send random symbols, unencoded, as fast as they liked).
  const INTERVALS = new Set([
    "1m",
    "3m",
    "5m",
    "15m",
    "30m",
    "1h",
    "2h",
    "4h",
    "6h",
    "8h",
    "12h",
    "1d",
    "3d",
    "1w",
    "1M",
  ]);
  const candleCache = new Map<string, { at: number; body: any }>();
  app.get(
    "/trading/candles",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const q: any = (req as any).query || {};
      const symbol = String(q.symbol || "BTCUSDT").toUpperCase();
      const interval = String(q.interval || "1m");
      const limit = listLimit(q.limit, 200, 1000);
      if (!/^[A-Z0-9]{2,20}$/.test(symbol) || !INTERVALS.has(interval))
        return reply.code(400).send({ ok: false, error: "bad_symbol" });
      const key = `${symbol}:${interval}:${limit}`;
      const hit = candleCache.get(key);
      if (hit && Date.now() - hit.at < 15_000) return reply.send(hit.body);

      try {
        const url = `${BINANCE_REST}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
        const resp = await fetchWithTimeout(url);
        const data = await resp.json();
        if (!Array.isArray(data)) return reply.send({ ok: false, error: "binance_error" });

        const candles = data.map((c: any) => ({
          time: c[0] / 1000,
          open: Number.parseFloat(c[1]),
          high: Number.parseFloat(c[2]),
          low: Number.parseFloat(c[3]),
          close: Number.parseFloat(c[4]),
          volume: Number.parseFloat(c[5]),
        }));
        if (candleCache.size > 500) candleCache.clear();
        candleCache.set(key, { at: Date.now(), body: { ok: true, candles } });
        return reply.send({ ok: true, candles });
      } catch (e) {
        log.error("[trading/candles]", e);
        return reply.send({ ok: false, error: "fetch_failed" });
      }
    },
  );

  const TRADING_SYMBOLS: {
    symbol: string;
    name: string;
    icon: string;
    assetClass?: "crypto" | "fx" | "metal";
    comingSoon?: boolean;
  }[] = [
    { symbol: "BTCUSDT", name: "Bitcoin", icon: "₿", assetClass: "crypto" },
    { symbol: "ETHUSDT", name: "Ethereum", icon: "Ξ", assetClass: "crypto" },
    { symbol: "SOLUSDT", name: "Solana", icon: "◎", assetClass: "crypto" },
    { symbol: "BNBUSDT", name: "BNB", icon: "⬡", assetClass: "crypto" },
    { symbol: "XRPUSDT", name: "XRP", icon: "✕", assetClass: "crypto" },
    { symbol: "DOGEUSDT", name: "Dogecoin", icon: "Ð", assetClass: "crypto" },
    { symbol: "ADAUSDT", name: "Cardano", icon: "₳", assetClass: "crypto" },
    { symbol: "AVAXUSDT", name: "Avalanche", icon: "🔺", assetClass: "crypto" },
    { symbol: "MATICUSDT", name: "Polygon", icon: "⬡", assetClass: "crypto" },
    { symbol: "LINKUSDT", name: "Chainlink", icon: "⬡", assetClass: "crypto" },
    { symbol: "DOTUSDT", name: "Polkadot", icon: "●", assetClass: "crypto" },
    { symbol: "LTCUSDT", name: "Litecoin", icon: "Ł", assetClass: "crypto" },
    { symbol: "NEARUSDT", name: "NEAR", icon: "Ⓝ", assetClass: "crypto" },
    { symbol: "APTUSDT", name: "Aptos", icon: "◈", assetClass: "crypto" },
    { symbol: "ARBUSDT", name: "Arbitrum", icon: "⬡", assetClass: "crypto" },
    { symbol: "OPUSDT", name: "Optimism", icon: "⭕", assetClass: "crypto" },
    { symbol: "SUIUSDT", name: "Sui", icon: "💧", assetClass: "crypto" },
    { symbol: "PEPEUSDT", name: "Pepe", icon: "🐸", assetClass: "crypto" },
    { symbol: "SHIBUSDT", name: "Shiba Inu", icon: "🐕", assetClass: "crypto" },
    { symbol: "TRUMPUSDT", name: "Trump", icon: "🇺🇸", assetClass: "crypto" },

    { symbol: "EURUSD", name: "EUR/USD", icon: "€", assetClass: "fx", comingSoon: true },
    { symbol: "GBPUSD", name: "GBP/USD", icon: "£", assetClass: "fx", comingSoon: true },
    { symbol: "USDJPY", name: "USD/JPY", icon: "¥", assetClass: "fx", comingSoon: true },
    { symbol: "USDCAD", name: "USD/CAD", icon: "C$", assetClass: "fx", comingSoon: true },
    { symbol: "AUDUSD", name: "AUD/USD", icon: "A$", assetClass: "fx", comingSoon: true },
    { symbol: "EURJPY", name: "EUR/JPY", icon: "€¥", assetClass: "fx", comingSoon: true },
    { symbol: "EURGBP", name: "EUR/GBP", icon: "€£", assetClass: "fx", comingSoon: true },
    { symbol: "XAUUSD", name: "Gold", icon: "Au", assetClass: "metal", comingSoon: true },
  ];
  setTradableSymbols(TRADING_SYMBOLS.filter((s) => !s.comingSoon).map((s) => s.symbol));

  app.get("/trading/symbols", async (_req, reply) => {
    const out = TRADING_SYMBOLS.map((s) => ({
      ...s,
      price: s.comingSoon ? null : livePrices.get(s.symbol.toLowerCase())?.price || null,
    }));
    return reply.send({ ok: true, symbols: out });
  });

  app.get("/trading/account/:lobbyId", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const lobbyId = String((req as any).params?.lobbyId || "");
    const mode = parseMode(req);
    const startBal = startBalanceFor(mode);

    let account = await prisma.paperAccount.findFirst({
      where: { userId: u.id, lobbyId, competitionId: null, mode },
      include: {
        positions: { where: { status: "OPEN" } },
        orders: { where: { status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 20 },
      },
    });

    if (!account) {
      if (!(await placeExists(lobbyId)))
        return reply.code(404).send({ ok: false, error: "not_found" });
      account = await prisma.paperAccount.create({
        data: {
          userId: u.id,
          lobbyId,
          mode,
          cashBalance: startBal,
          startBalance: startBal,
          realizedPnl: 0,
        },
        include: {
          positions: { where: { status: "OPEN" } },
          orders: { where: { status: "PENDING" } },
        },
      });
    }

    let unrealizedPnl = 0;
    const positionsWithPnl = account.positions.map((p: any) => {
      const currentPrice = getLivePrice(p.symbol);
      let pnl = 0;
      if (currentPrice) {
        pnl =
          p.side === "BUY"
            ? (currentPrice - p.entryPrice) * p.quantity
            : (p.entryPrice - currentPrice) * p.quantity;
      }
      unrealizedPnl += pnl;
      return { ...p, currentPrice, unrealizedPnl: pnl, openedAt: p.openedAt?.toISOString() };
    });

    const equity = account.cashBalance + unrealizedPnl;
    const totalPnl = equity - account.startBalance;
    const pnlPercent = account.startBalance > 0 ? (totalPnl / account.startBalance) * 100 : 0;

    return reply.send({
      ok: true,
      account: {
        id: account.id,
        mode: account.mode,
        cashBalance: account.cashBalance,
        startBalance: account.startBalance,
        equity,
        realizedPnl: account.realizedPnl,
        unrealizedPnl,
        totalPnl,
        pnlPercent,
        positions: positionsWithPnl,
        pendingOrders: account.orders.map((o: any) => ({
          ...o,
          createdAt: o.createdAt?.toISOString(),
        })),
        createdAt: account.createdAt?.toISOString(),
      },
    });
  });

  app.post(
    "/trading/order/:lobbyId",
    {
      schema: {
        tags: ["trading"],
        summary: "Place a market / limit / stop order (FakeOut paper trading)",
        body: z
          .object({
            symbol: z.string().min(1).max(20),
            side: z.string().min(1),
            orderType: z.string().optional(),
            quantity: z.coerce.number(),
          })
          .passthrough(),
      },
    },
    async (req, reply) => {
      const u = authFromHeader((req as any).headers?.authorization);
      if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
      const lobbyId = String((req as any).params?.lobbyId || "");
      const body: any = (req as any).body || {};

      const symbol = String(body.symbol || "").toUpperCase();
      const side: string = String(body.side || "").toUpperCase();
      const orderType = String(body.orderType || "MARKET").toUpperCase();
      const quantity = Number.parseFloat(body.quantity);
      const limitPrice = body.price ? Number.parseFloat(body.price) : null;
      const rawStopLoss =
        body.stopLoss !== undefined && body.stopLoss !== null && body.stopLoss !== ""
          ? Number.parseFloat(body.stopLoss)
          : null;
      const rawTakeProfit =
        body.takeProfit !== undefined && body.takeProfit !== null && body.takeProfit !== ""
          ? Number.parseFloat(body.takeProfit)
          : null;
      const stopLoss =
        rawStopLoss !== null && Number.isFinite(rawStopLoss) && rawStopLoss > 0
          ? rawStopLoss
          : null;
      const takeProfit =
        rawTakeProfit !== null && Number.isFinite(rawTakeProfit) && rawTakeProfit > 0
          ? rawTakeProfit
          : null;

      if (!symbol || !["BUY", "SELL"].includes(side)) {
        return reply.code(400).send({ ok: false, error: "invalid_params" });
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return reply.code(400).send({ ok: false, error: "invalid_quantity" });
      }

      const mode = parseMode(req);
      const startBal = startBalanceFor(mode);
      const paperMul = paperRateMultiplierFor(mode);
      let account = await prisma.paperAccount.findFirst({
        where: { userId: u.id, lobbyId, competitionId: null, mode },
        include: { positions: { where: { status: "OPEN", symbol } } },
      });
      if (!account) {
        if (!(await placeExists(lobbyId)))
          return reply.code(404).send({ ok: false, error: "not_found" });
        account = await prisma.paperAccount.create({
          data: {
            userId: u.id,
            lobbyId,
            mode,
            cashBalance: startBal,
            startBalance: startBal,
            realizedPnl: 0,
          },
          include: { positions: { where: { status: "OPEN", symbol } } },
        });
      }

      if (orderType === "LIMIT" || orderType === "STOP") {
        if (!limitPrice || !Number.isFinite(limitPrice) || limitPrice <= 0) {
          return reply.code(400).send({ ok: false, error: "limit_price_required" });
        }
        // A pending order names a market that trades, at a price near where it
        // trades now, and an account keeps a handful of them. It fills at the
        // market's price when its trigger is met (the worker below), never at
        // the price the member typed: that let a stop "fill" at a millionth of
        // the real price (fan-out audit, 2026-11-13).
        const mark = getLivePrice(symbol);
        if (!mark) return reply.code(400).send({ ok: false, error: "symbol_not_trading" });
        if (limitPrice < mark * 0.5 || limitPrice > mark * 2)
          return reply.code(400).send({
            ok: false,
            error: "price_out_of_range",
            message: "A limit or stop price must be within half and double the current price.",
          });
        const pendingNow = await prisma.paperOrder.count({
          where: { accountId: account.id, status: "PENDING" },
        });
        if (pendingNow >= 25)
          return reply.code(400).send({
            ok: false,
            error: "too_many_pending",
            message: "An account can hold 25 pending orders. Cancel one to place another.",
          });
        const order = await prisma.paperOrder.create({
          data: {
            accountId: account.id,
            symbol,
            side: side as OrderSide,
            orderType,
            quantity,
            price: limitPrice,
            status: "PENDING",
          },
        });
        return reply.send({
          ok: true,
          order: { ...order, createdAt: order.createdAt?.toISOString() },
        });
      }

      const currentPrice = getLivePrice(symbol);
      if (!currentPrice) {
        return reply.code(400).send({
          ok: false,
          error: "no_price_data",
          message: "No live price available for " + symbol,
        });
      }

      if (stopLoss !== null) {
        if (side === "BUY" && stopLoss >= currentPrice)
          return reply.code(400).send({
            ok: false,
            error: "sl_must_be_below_entry",
            message: `For a long, stop loss must be below ${currentPrice}.`,
          });
        if (side === "SELL" && stopLoss <= currentPrice)
          return reply.code(400).send({
            ok: false,
            error: "sl_must_be_above_entry",
            message: `For a short, stop loss must be above ${currentPrice}.`,
          });
      }
      if (takeProfit !== null) {
        if (side === "BUY" && takeProfit <= currentPrice)
          return reply.code(400).send({
            ok: false,
            error: "tp_must_be_above_entry",
            message: `For a long, take profit must be above ${currentPrice}.`,
          });
        if (side === "SELL" && takeProfit >= currentPrice)
          return reply.code(400).send({
            ok: false,
            error: "tp_must_be_below_entry",
            message: `For a short, take profit must be below ${currentPrice}.`,
          });
      }

      const cost = currentPrice * quantity;

      // Awards are fired AFTER the DB transaction commits, so a rolled-back trade
      // never leaks Paper / notoriety.
      const pendingAwards: { paper: number; desc: string; refId: string }[] = [];

      try {
        if (side === "BUY") {
          // Fast-path UX rejection; the authoritative overdraft guard is the conditional debit below.
          if (cost > account.cashBalance) {
            return reply.code(400).send({
              ok: false,
              error: "insufficient_funds",
              available: account.cashBalance,
              required: cost,
            });
          }
          await prisma.$transaction(async (tx: any) => {
            const existing = account.positions.find((p: any) => p.side === "BUY");
            if (existing) {
              // Averaging into an existing long: debit the added cost (guarded) THEN grow the position.
              const debited = await tx.paperAccount.updateMany({
                where: { id: account.id, cashBalance: { gte: cost } },
                data: { cashBalance: { decrement: cost } },
              });
              if (debited.count === 0) throw new Error("INSUFFICIENT_FUNDS");
              const newQty = existing.quantity + quantity;
              const newEntry =
                (existing.entryPrice * existing.quantity + currentPrice * quantity) / newQty;
              await movePosition(tx, existing, {
                quantity: newQty,
                entryPrice: newEntry,
                entryValue: newEntry * newQty,
              });
            } else {
              const shortPos = account.positions.find((p: any) => p.side === "SELL");
              if (shortPos) {
                const pnl = (shortPos.entryPrice - currentPrice) * shortPos.quantity;
                await movePosition(tx, shortPos, {
                  status: "CLOSED",
                  exitPrice: currentPrice,
                  realizedPnl: pnl,
                  closedAt: new Date(),
                });
                await tx.paperAccount.update({
                  where: { id: account.id },
                  data: {
                    cashBalance: { increment: shortPos.entryValue + pnl },
                    realizedPnl: { increment: pnl },
                  },
                });
                if (pnl > 0)
                  pendingAwards.push({
                    paper: Math.max(1, Math.floor(pnl / 100)) * paperMul,
                    desc: `FakeOut short profit: $${pnl.toFixed(2)} on ${symbol}`,
                    refId: shortPos.id,
                  });
                const remaining = quantity - shortPos.quantity;
                if (remaining > 0) {
                  const remainCost = currentPrice * remaining;
                  const debited = await tx.paperAccount.updateMany({
                    where: { id: account.id, cashBalance: { gte: remainCost } },
                    data: { cashBalance: { decrement: remainCost } },
                  });
                  if (debited.count === 0) throw new Error("INSUFFICIENT_FUNDS");
                  await tx.paperPosition.create({
                    data: {
                      accountId: account.id,
                      symbol,
                      side: "BUY",
                      quantity: remaining,
                      entryPrice: currentPrice,
                      entryValue: remainCost,
                      stopLoss,
                      takeProfit,
                    },
                  });
                }
              } else {
                const debited = await tx.paperAccount.updateMany({
                  where: { id: account.id, cashBalance: { gte: cost } },
                  data: { cashBalance: { decrement: cost } },
                });
                if (debited.count === 0) throw new Error("INSUFFICIENT_FUNDS");
                await tx.paperPosition.create({
                  data: {
                    accountId: account.id,
                    symbol,
                    side: "BUY",
                    quantity,
                    entryPrice: currentPrice,
                    entryValue: cost,
                    stopLoss,
                    takeProfit,
                  },
                });
              }
            }
          });
        } else {
          await prisma.$transaction(async (tx: any) => {
            const longPos = account.positions.find((p: any) => p.side === "BUY");
            if (longPos) {
              if (quantity >= longPos.quantity) {
                const pnl = (currentPrice - longPos.entryPrice) * longPos.quantity;
                await movePosition(tx, longPos, {
                  status: "CLOSED",
                  exitPrice: currentPrice,
                  realizedPnl: pnl,
                  closedAt: new Date(),
                });
                await tx.paperAccount.update({
                  where: { id: account.id },
                  data: {
                    cashBalance: { increment: longPos.entryValue + pnl },
                    realizedPnl: { increment: pnl },
                  },
                });
                if (pnl > 0)
                  pendingAwards.push({
                    paper: Math.max(1, Math.floor(pnl / 100)) * paperMul,
                    desc: `FakeOut long profit: $${pnl.toFixed(2)} on ${symbol}`,
                    refId: longPos.id,
                  });
                const remaining = quantity - longPos.quantity;
                if (remaining > 0) {
                  const remainValue = currentPrice * remaining;
                  const debited = await tx.paperAccount.updateMany({
                    where: { id: account.id, cashBalance: { gte: remainValue } },
                    data: { cashBalance: { decrement: remainValue } },
                  });
                  if (debited.count === 0) throw new Error("INSUFFICIENT_FUNDS");
                  await tx.paperPosition.create({
                    data: {
                      accountId: account.id,
                      symbol,
                      side: "SELL",
                      quantity: remaining,
                      entryPrice: currentPrice,
                      entryValue: remainValue,
                      stopLoss,
                      takeProfit,
                    },
                  });
                }
              } else {
                const pnl = (currentPrice - longPos.entryPrice) * quantity;
                const newQty = longPos.quantity - quantity;
                await movePosition(tx, longPos, {
                  quantity: newQty,
                  entryValue: longPos.entryPrice * newQty,
                });
                await tx.paperAccount.update({
                  where: { id: account.id },
                  data: {
                    cashBalance: { increment: longPos.entryPrice * quantity + pnl },
                    realizedPnl: { increment: pnl },
                  },
                });
                if (pnl > 0)
                  pendingAwards.push({
                    paper: Math.max(1, Math.floor(pnl / 100)) * paperMul,
                    desc: `FakeOut partial profit: $${pnl.toFixed(2)} on ${symbol}`,
                    refId: longPos.id,
                  });
              }
            } else {
              // Opening / adding to a short requires margin = notional; guarded so it can't overdraft.
              const debited = await tx.paperAccount.updateMany({
                where: { id: account.id, cashBalance: { gte: cost } },
                data: { cashBalance: { decrement: cost } },
              });
              if (debited.count === 0) throw new Error("INSUFFICIENT_FUNDS");
              const existingShort = account.positions.find((p: any) => p.side === "SELL");
              if (existingShort) {
                const newQty = existingShort.quantity + quantity;
                const newEntry =
                  (existingShort.entryPrice * existingShort.quantity + currentPrice * quantity) /
                  newQty;
                await movePosition(tx, existingShort, {
                  quantity: newQty,
                  entryPrice: newEntry,
                  entryValue: newEntry * newQty,
                });
              } else {
                await tx.paperPosition.create({
                  data: {
                    accountId: account.id,
                    symbol,
                    side: "SELL",
                    quantity,
                    entryPrice: currentPrice,
                    entryValue: cost,
                    stopLoss,
                    takeProfit,
                  },
                });
              }
            }
          });
        }
      } catch (e: any) {
        if (e && e.message === "INSUFFICIENT_FUNDS") {
          return reply.code(400).send({
            ok: false,
            error: "insufficient_funds",
            available: account.cashBalance,
            required: cost,
          });
        }
        if (e && e.message === "POSITION_MOVED") {
          return reply.code(409).send({ ok: false, error: "position_changed" });
        }
        throw e;
      }

      // Economy awards fire only after the trade is durably committed, and only
      // for a new high of the account's realized profit (lib/fakeoutPaper).
      if (pendingAwards.length > 0) {
        const desc = pendingAwards[pendingAwards.length - 1].desc;
        payFakeoutProfit(fakeoutDeps, u.id, account.id, paperMul, desc)
          .then((paid) => {
            if (paid > 0 && mode === "RANKED")
              awardNotoriety(u.id, "FAKEOUT_PROFIT").catch(swallow);
          })
          .catch(swallow);
      }
      await prisma.paperOrder.create({
        data: {
          accountId: account.id,
          symbol,
          side: side as OrderSide,
          orderType: "MARKET",
          quantity,
          filledPrice: currentPrice,
          filledAt: new Date(),
          status: "FILLED",
        },
      });

      if (mode === "RANKED") {
        awardNotoriety(u.id, "FIRST_FAKEOUT_TRADE").catch(swallow);
        awardNotoriety(u.id, "FAKEOUT_TRADE").catch(swallow);
      }

      const tradeEvent = {
        type: "trading:trade",
        userId: u.id,
        userName: u.name,
        symbol,
        side,
        quantity,
        price: currentPrice,
        notional: currentPrice * quantity,
        time: Date.now(),
      };
      broadcastToLobby(lobbyId, tradeEvent);

      if (operatorCommentateOnTrade) {
        void (async () => {
          try {
            const recentClose = await prisma.paperPosition.findFirst({
              where: {
                accountId: account.id,
                status: "CLOSED",
                closedAt: { gte: new Date(Date.now() - 5000) },
              },
              orderBy: { closedAt: "desc" },
            });
            const closedPnl: number | null = recentClose?.realizedPnl ?? null;
            const sym = symbol.replace(/USDT$/, "");
            const sideLabel = side === "BUY" ? "long" : "short";
            let ctx = "";
            if (closedPnl !== null && Math.abs(closedPnl) >= 500) {
              if (closedPnl > 0) {
                ctx = `${u.name} just closed a ${sym} trade for a +$${closedPnl.toFixed(0)} profit.`;
              } else {
                ctx = `${u.name} just closed a ${sym} trade taking a -$${Math.abs(closedPnl).toFixed(0)} loss.`;
              }
            } else if (cost >= 20000) {
              ctx = `${u.name} just opened a $${cost.toFixed(0)} ${sideLabel} on ${sym} at $${currentPrice.toFixed(2)}.`;
            }
            if (ctx) await operatorCommentateOnTrade(lobbyId, ctx);
          } catch (e) {
            swallow(e);
          }
        })();
      }

      return reply.send({ ok: true, filled: { symbol, side, quantity, price: currentPrice } });
    },
  );

  app.post("/trading/close/:lobbyId/:positionId", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const positionId = String((req as any).params?.positionId || "");

    const pos = await prisma.paperPosition.findUnique({
      where: { id: positionId },
      include: { account: true },
    });
    if (!pos || pos.account.userId !== u.id)
      return reply.code(404).send({ ok: false, error: "not_found" });
    if (pos.status !== "OPEN") return reply.code(400).send({ ok: false, error: "already_closed" });

    const currentPrice = getLivePrice(pos.symbol);
    if (!currentPrice) return reply.code(400).send({ ok: false, error: "no_price_data" });

    const pnl =
      pos.side === "BUY"
        ? (currentPrice - pos.entryPrice) * pos.quantity
        : (pos.entryPrice - currentPrice) * pos.quantity;

    // Idempotent close: only the request that actually flips OPEN->CLOSED credits
    // the account, so two concurrent closes cannot double-pay.
    const claimed = await prisma.paperPosition.updateMany({
      where: { id: positionId, status: "OPEN" },
      data: {
        status: "CLOSED",
        exitPrice: currentPrice,
        realizedPnl: pnl,
        closedAt: new Date(),
        closeReason: "MANUAL",
      },
    });
    if (claimed.count === 0) return reply.code(400).send({ ok: false, error: "already_closed" });
    await prisma.paperAccount.update({
      where: { id: pos.accountId },
      data: { cashBalance: { increment: pos.entryValue + pnl }, realizedPnl: { increment: pnl } },
    });

    const accountMode: PaperMode = pos.account?.mode === "RANKED" ? "RANKED" : "CASUAL";
    const paperMul = paperRateMultiplierFor(accountMode);
    if (pnl > 0) {
      payFakeoutProfit(
        fakeoutDeps,
        u.id,
        pos.accountId,
        paperMul,
        `FakeOut profit: $${pnl.toFixed(2)} on ${pos.symbol}`,
      )
        .then((paid) => {
          if (paid > 0 && accountMode === "RANKED")
            awardNotoriety(u.id, "FAKEOUT_PROFIT").catch(swallow);
        })
        .catch(swallow);
    }

    if (operatorCommentateOnTrade && Math.abs(pnl) >= 500) {
      const lobbyId = String((req as any).params?.lobbyId || pos.account.lobbyId || "");
      if (lobbyId) {
        const sym = pos.symbol.replace(/USDT$/, "");
        const ctx =
          pnl > 0
            ? `${u.name} just closed a ${sym} trade for a +$${pnl.toFixed(0)} profit.`
            : `${u.name} just closed a ${sym} trade taking a -$${Math.abs(pnl).toFixed(0)} loss.`;
        operatorCommentateOnTrade(lobbyId, ctx).catch(swallow);
      }
    }

    return reply.send({ ok: true, pnl, exitPrice: currentPrice });
  });

  app.patch("/trading/position/:positionId/exits", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const positionId = String((req as any).params?.positionId || "");
    const body: any = (req as any).body || {};

    const pos = await prisma.paperPosition.findUnique({
      where: { id: positionId },
      include: { account: true },
    });
    if (!pos || pos.account.userId !== u.id)
      return reply.code(404).send({ ok: false, error: "not_found" });
    if (pos.status !== "OPEN") return reply.code(400).send({ ok: false, error: "already_closed" });

    const data: any = {};
    if (Object.prototype.hasOwnProperty.call(body, "stopLoss")) {
      if (body.stopLoss === null || body.stopLoss === "") {
        data.stopLoss = null;
      } else {
        const sl = Number.parseFloat(body.stopLoss);
        if (!Number.isFinite(sl) || sl <= 0)
          return reply.code(400).send({ ok: false, error: "invalid_stopLoss" });
        if (pos.side === "BUY" && sl >= pos.entryPrice)
          return reply.code(400).send({
            ok: false,
            error: "sl_must_be_below_entry",
            message: `For a long, stop loss must be below ${pos.entryPrice}.`,
          });
        if (pos.side === "SELL" && sl <= pos.entryPrice)
          return reply.code(400).send({
            ok: false,
            error: "sl_must_be_above_entry",
            message: `For a short, stop loss must be above ${pos.entryPrice}.`,
          });
        data.stopLoss = sl;
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, "takeProfit")) {
      if (body.takeProfit === null || body.takeProfit === "") {
        data.takeProfit = null;
      } else {
        const tp = Number.parseFloat(body.takeProfit);
        if (!Number.isFinite(tp) || tp <= 0)
          return reply.code(400).send({ ok: false, error: "invalid_takeProfit" });
        if (pos.side === "BUY" && tp <= pos.entryPrice)
          return reply.code(400).send({
            ok: false,
            error: "tp_must_be_above_entry",
            message: `For a long, take profit must be above ${pos.entryPrice}.`,
          });
        if (pos.side === "SELL" && tp >= pos.entryPrice)
          return reply.code(400).send({
            ok: false,
            error: "tp_must_be_below_entry",
            message: `For a short, take profit must be below ${pos.entryPrice}.`,
          });
        data.takeProfit = tp;
      }
    }
    if (Object.keys(data).length === 0)
      return reply.code(400).send({ ok: false, error: "no_changes" });

    const updated = await prisma.paperPosition.update({
      where: { id: positionId },
      data,
    });
    return reply.send({
      ok: true,
      position: { id: updated.id, stopLoss: updated.stopLoss, takeProfit: updated.takeProfit },
    });
  });

  app.get("/trading/leaderboard/:lobbyId", async (req, reply) => {
    const lobbyId = String((req as any).params?.lobbyId || "");
    const mode = parseMode(req);

    const accounts = await prisma.paperAccount.findMany({
      where: { lobbyId, competitionId: null, mode },
      include: { positions: { where: { status: "OPEN" } } },
    });

    const userIds = accounts.map((a: any) => a.userId);
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, avatarColor: true, avatar: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const leaderboard = accounts.map((a: any) => {
      let unrealizedPnl = 0;
      for (const p of a.positions) {
        const cp = getLivePrice(p.symbol);
        if (cp) {
          unrealizedPnl +=
            p.side === "BUY" ? (cp - p.entryPrice) * p.quantity : (p.entryPrice - cp) * p.quantity;
        }
      }
      const equity = a.cashBalance + unrealizedPnl;
      const totalPnl = equity - a.startBalance;
      const pnlPercent = a.startBalance > 0 ? (totalPnl / a.startBalance) * 100 : 0;
      const user = userMap.get(a.userId);

      return {
        userId: a.userId,
        userName: user?.name || "Unknown",
        avatarColor: user?.avatarColor || null,
        avatar: user?.avatar || null,
        equity,
        totalPnl,
        pnlPercent,
        realizedPnl: a.realizedPnl,
        unrealizedPnl,
        openPositions: a.positions.length,
      };
    });

    leaderboard.sort((a: any, b: any) => b.totalPnl - a.totalPnl);

    return reply.send({ ok: true, leaderboard });
  });

  app.get("/trading/history/:lobbyId", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const lobbyId = String((req as any).params?.lobbyId || "");
    const mode = parseMode(req);

    const account = await prisma.paperAccount.findFirst({
      where: { userId: u.id, lobbyId, competitionId: null, mode },
    });
    if (!account) return reply.send({ ok: true, orders: [], closedPositions: [] });

    const orders = await prisma.paperOrder.findMany({
      where: { accountId: account.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const closedPositions = await prisma.paperPosition.findMany({
      where: { accountId: account.id, status: "CLOSED" },
      orderBy: { closedAt: "desc" },
      take: 50,
    });

    return reply.send({
      ok: true,
      orders: orders.map((o: any) => ({
        ...o,
        createdAt: o.createdAt?.toISOString(),
        filledAt: o.filledAt?.toISOString(),
      })),
      closedPositions: closedPositions.map((p: any) => ({
        ...p,
        openedAt: p.openedAt?.toISOString(),
        closedAt: p.closedAt?.toISOString(),
      })),
    });
  });

  app.get("/trading/lobby-feed/:lobbyId", async (req, reply) => {
    const lobbyId = String((req as any).params?.lobbyId || "");
    const mode = parseMode(req);

    const since = new Date(Date.now() - 6 * 60 * 60 * 1000);

    const [orders, closedPositions] = await Promise.all([
      prisma.paperOrder.findMany({
        where: {
          status: "FILLED",
          filledAt: { gte: since },
          account: { lobbyId, competitionId: null, mode },
        },
        include: { account: { select: { userId: true, mode: true } } },
        orderBy: { filledAt: "desc" },
        take: 60,
      }),
      prisma.paperPosition.findMany({
        where: {
          status: "CLOSED",
          closedAt: { gte: since },
          account: { lobbyId, competitionId: null, mode },
        },
        include: { account: { select: { userId: true, mode: true } } },
        orderBy: { closedAt: "desc" },
        take: 60,
      }),
    ]);

    const userIds = Array.from(
      new Set([
        ...orders.map((o: any) => o.account.userId),
        ...closedPositions.map((p: any) => p.account.userId),
      ]),
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, avatarColor: true, avatar: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    type FeedItem = {
      type: "open" | "close";
      ts: number;
      userId: string;
      userName: string;
      avatar?: string | null;
      avatarColor?: string | null;
      symbol: string;
      side: string;
      quantity: number;
      price: number;
      pnl?: number;
      mode: string;
    };
    const items: FeedItem[] = [];
    for (const o of orders) {
      const u = userMap.get(o.account.userId);
      items.push({
        type: "open",
        ts: o.filledAt ? new Date(o.filledAt).getTime() : Date.now(),
        userId: o.account.userId,
        userName: u?.name || "trader",
        avatar: u?.avatar || null,
        avatarColor: u?.avatarColor || null,
        symbol: o.symbol,
        side: o.side,
        quantity: o.quantity,
        price: o.filledPrice || 0,
        mode: o.account.mode,
      });
    }
    for (const p of closedPositions) {
      const u = userMap.get(p.account.userId);
      items.push({
        type: "close",
        ts: p.closedAt ? new Date(p.closedAt).getTime() : Date.now(),
        userId: p.account.userId,
        userName: u?.name || "trader",
        avatar: u?.avatar || null,
        avatarColor: u?.avatarColor || null,
        symbol: p.symbol,
        side: p.side,
        quantity: p.quantity,
        price: p.exitPrice || 0,
        pnl: p.realizedPnl ?? undefined,
        mode: p.account.mode,
      });
    }
    items.sort((a, b) => b.ts - a.ts);
    return reply.send({ ok: true, items: items.slice(0, 80) });
  });

  app.post("/trading/reset/:lobbyId", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const lobbyId = String((req as any).params?.lobbyId || "");
    const mode = parseMode(req);
    const startBal = startBalanceFor(mode);

    const account = await prisma.paperAccount.findFirst({
      where: { userId: u.id, lobbyId, competitionId: null, mode },
    });
    if (!account) return reply.send({ ok: true });

    await prisma.paperPosition.deleteMany({ where: { accountId: account.id } });
    await prisma.paperOrder.deleteMany({ where: { accountId: account.id } });
    await prisma.paperAccount.update({
      where: { id: account.id },
      data: { cashBalance: startBal, startBalance: startBal, realizedPnl: 0 },
    });

    return reply.send({ ok: true });
  });

  app.post("/trading/competition/:lobbyId", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const lobbyId = String((req as any).params?.lobbyId || "");
    const body: any = (req as any).body || {};
    // A competition goes up in a lobby by someone who runs it, with a sane
    // balance and real dates (fan-out audit, 2026-11-13: anyone could post one
    // anywhere, with any balance).
    if (!(await canManageLobby(u.id, lobbyId)))
      return reply.code(403).send({ ok: false, error: "forbidden" });
    const startBalance = Number.parseFloat(body.startBalance) || 100000;
    if (!Number.isFinite(startBalance) || startBalance < 1000 || startBalance > 10_000_000)
      return reply.code(400).send({ ok: false, error: "invalid_start_balance" });
    const startTime = new Date(body.startTime || Date.now());
    const endTime = new Date(body.endTime);
    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      endTime <= startTime ||
      endTime.getTime() - startTime.getTime() > 90 * 24 * 60 * 60 * 1000
    )
      return reply.code(400).send({ ok: false, error: "invalid_dates" });
    const name = String(body.name || "Trading Competition").slice(0, 100);

    const comp = await prisma.tradingCompetition.create({
      data: {
        lobbyId,
        name,
        description: String(body.description || "").slice(0, 500),
        startBalance,
        startTime,
        endTime,
        status: startTime <= new Date() ? "ACTIVE" : "UPCOMING",
        createdById: u.id,
      },
    });

    return reply.send({
      ok: true,
      competition: {
        ...comp,
        startTime: comp.startTime.toISOString(),
        endTime: comp.endTime.toISOString(),
        createdAt: comp.createdAt.toISOString(),
      },
    });
  });

  app.get("/trading/competitions/:lobbyId", async (req, reply) => {
    const lobbyId = String((req as any).params?.lobbyId || "");

    const comps = await prisma.tradingCompetition.findMany({
      where: { lobbyId },
      orderBy: { startTime: "desc" },
      take: 20,
    });

    return reply.send({
      ok: true,
      competitions: comps.map((c: any) => ({
        ...c,
        startTime: c.startTime?.toISOString(),
        endTime: c.endTime?.toISOString(),
        createdAt: c.createdAt?.toISOString(),
      })),
    });
  });

  app.post("/trading/competition/:compId/join", async (req, reply) => {
    const u = authFromHeader((req as any).headers?.authorization);
    if (!u) return reply.code(401).send({ ok: false, error: "unauthorized" });
    const compId = String((req as any).params?.compId || "");

    const comp = await prisma.tradingCompetition.findUnique({ where: { id: compId } });
    if (!comp) return reply.code(404).send({ ok: false, error: "not_found" });
    if (comp.status === "ENDED")
      return reply.code(400).send({ ok: false, error: "competition_ended" });

    const existing = await prisma.paperAccount.findFirst({
      where: { userId: u.id, lobbyId: comp.lobbyId, competitionId: compId },
    });
    if (existing)
      return reply.send({ ok: true, accountId: existing.id, message: "already_enrolled" });

    const account = await prisma.paperAccount.create({
      data: {
        userId: u.id,
        lobbyId: comp.lobbyId,
        competitionId: compId,
        cashBalance: comp.startBalance,
        startBalance: comp.startBalance,
        realizedPnl: 0,
      },
    });

    return reply.send({ ok: true, accountId: account.id });
  });

  app.get("/trading/competition/:compId/leaderboard", async (req, reply) => {
    const compId = String((req as any).params?.compId || "");

    const accounts = await prisma.paperAccount.findMany({
      where: { competitionId: compId },
      include: { positions: { where: { status: "OPEN" } } },
    });

    const userIds = accounts.map((a: any) => a.userId);
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, avatarColor: true, avatar: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const leaderboard = accounts.map((a: any) => {
      let unrealizedPnl = 0;
      for (const p of a.positions) {
        const cp = getLivePrice(p.symbol);
        if (cp) {
          unrealizedPnl +=
            p.side === "BUY" ? (cp - p.entryPrice) * p.quantity : (p.entryPrice - cp) * p.quantity;
        }
      }
      const equity = a.cashBalance + unrealizedPnl;
      const totalPnl = equity - a.startBalance;
      const pnlPercent = a.startBalance > 0 ? (totalPnl / a.startBalance) * 100 : 0;
      const user = userMap.get(a.userId);
      return {
        userId: a.userId,
        userName: user?.name || "Unknown",
        avatarColor: user?.avatarColor || null,
        avatar: user?.avatar || null,
        equity,
        totalPnl,
        pnlPercent,
        openPositions: a.positions.length,
      };
    });

    leaderboard.sort((a: any, b: any) => b.totalPnl - a.totalPnl);
    return reply.send({ ok: true, leaderboard });
  });

  setInterval(async () => {
    try {
      const now = new Date();
      await prisma.tradingCompetition.updateMany({
        where: { status: "UPCOMING", startTime: { lte: now } },
        data: { status: "ACTIVE" },
      });
      const ending = await prisma.tradingCompetition.findMany({
        where: { status: "ACTIVE", endTime: { lte: now } },
      });
      for (const comp of ending) {
        await prisma.tradingCompetition.update({
          where: { id: comp.id },
          data: { status: "ENDED" },
        });
        const accounts = await prisma.paperAccount.findMany({
          where: { competitionId: comp.id },
          include: { positions: { where: { status: "OPEN" } } },
        });
        const ranked = accounts
          .map((a: any) => {
            let unrealizedPnl = 0;
            for (const p of a.positions) {
              const cp = getLivePrice(p.symbol);
              if (cp)
                unrealizedPnl +=
                  p.side === "BUY"
                    ? (cp - p.entryPrice) * p.quantity
                    : (p.entryPrice - cp) * p.quantity;
            }
            return { userId: a.userId, totalPnl: a.cashBalance + unrealizedPnl - a.startBalance };
          })
          .sort((a: any, b: any) => b.totalPnl - a.totalPnl);
        const prizes = [500, 250, 100];
        for (let i = 0; i < Math.min(3, ranked.length); i++) {
          if (ranked[i].totalPnl > 0) {
            awardPaper(
              ranked[i].userId,
              "EARN_COMPETITION",
              prizes[i],
              `${i === 0 ? "1st" : i === 1 ? "2nd" : "3rd"} place: ${comp.name}`,
              comp.id,
            ).catch(swallow);
          }
        }
        log.log(`[trading] Competition "${comp.name}" ended — ${ranked.length} participants`);
      }
    } catch (e) {
      log.error("[trading] competition worker error:", e);
    }
  }, 60 * 1000);

  setInterval(async () => {
    try {
      const pending = await prisma.paperOrder.findMany({
        where: { status: "PENDING" },
        include: { account: { include: { positions: { where: { status: "OPEN" } } } } },
      });
      for (const order of pending) {
        const cp = getLivePrice(order.symbol);
        if (!cp) continue;
        if (order.price == null) continue;

        let shouldFill = false;
        if (order.orderType === "LIMIT") {
          if (order.side === "BUY" && cp <= order.price) shouldFill = true;
          if (order.side === "SELL" && cp >= order.price) shouldFill = true;
        } else if (order.orderType === "STOP") {
          if (order.side === "BUY" && cp >= order.price) shouldFill = true;
          if (order.side === "SELL" && cp <= order.price) shouldFill = true;
        }

        if (shouldFill) {
          // Filled at the market, as a real order is (see the order route).
          const fillPrice = cp;
          const cost = fillPrice * order.quantity;
          if (!Number.isFinite(cost) || cost <= 0) continue;

          // Guarded margin debit + fill in one transaction: a concurrent market order
          // can't overdraft the account, and a filled order can't be double-counted.
          try {
            await prisma.$transaction(async (tx: any) => {
              const debited = await tx.paperAccount.updateMany({
                where: { id: order.accountId, cashBalance: { gte: cost } },
                data: { cashBalance: { decrement: cost } },
              });
              if (debited.count === 0) throw new Error("INSUFFICIENT_FUNDS");
              await tx.paperPosition.create({
                data: {
                  accountId: order.accountId,
                  symbol: order.symbol,
                  side: order.side,
                  quantity: order.quantity,
                  entryPrice: fillPrice,
                  entryValue: cost,
                },
              });
              // Only a still-pending order fills: one cancelled meanwhile, or one
              // an overlapping tick already filled, rolls the whole fill back.
              const filled = await tx.paperOrder.updateMany({
                where: { id: order.id, status: "PENDING" },
                data: { status: "FILLED", filledPrice: fillPrice, filledAt: new Date() },
              });
              if (filled.count === 0) throw new Error("ORDER_GONE");
            });
          } catch (e: any) {
            if (e && e.message === "INSUFFICIENT_FUNDS") continue; // can't afford now; leave PENDING for a later tick
            if (e && e.message === "ORDER_GONE") continue;
            throw e;
          }

          notifyUser(order.account.userId, {
            type: "trading:order_filled",
            orderId: order.id,
            symbol: order.symbol,
            side: order.side,
            quantity: order.quantity,
            price: fillPrice,
          });
        }
      }
    } catch (e) {
      log.error("[trading] limit fill check error:", e);
    }
  }, 5000);

  setInterval(async () => {
    try {
      const positions = await prisma.paperPosition.findMany({
        where: {
          status: "OPEN",
          OR: [{ stopLoss: { not: null } }, { takeProfit: { not: null } }],
        },
        include: { account: true },
      });
      for (const pos of positions) {
        const cp = getLivePrice(pos.symbol);
        if (!cp) continue;

        let trigger: "STOP_LOSS" | "TAKE_PROFIT" | null = null;
        if (pos.side === "BUY") {
          if (pos.stopLoss !== null && cp <= pos.stopLoss) trigger = "STOP_LOSS";
          else if (pos.takeProfit !== null && cp >= pos.takeProfit) trigger = "TAKE_PROFIT";
        } else {
          if (pos.stopLoss !== null && cp >= pos.stopLoss) trigger = "STOP_LOSS";
          else if (pos.takeProfit !== null && cp <= pos.takeProfit) trigger = "TAKE_PROFIT";
        }
        if (!trigger) continue;

        const exitPrice = trigger === "STOP_LOSS" ? pos.stopLoss : pos.takeProfit;
        if (exitPrice == null) continue;
        const pnl =
          pos.side === "BUY"
            ? (exitPrice - pos.entryPrice) * pos.quantity
            : (pos.entryPrice - exitPrice) * pos.quantity;

        try {
          await prisma.$transaction(async (tx: any) => {
            await movePosition(tx, pos, {
              status: "CLOSED",
              exitPrice,
              realizedPnl: pnl,
              closedAt: new Date(),
              closeReason: trigger,
            });
            await tx.paperAccount.update({
              where: { id: pos.accountId },
              data: {
                cashBalance: { increment: pos.entryValue + pnl },
                realizedPnl: { increment: pnl },
              },
            });
          });
        } catch (e: any) {
          // Closed or resized by the owner meanwhile: their close stands.
          if (e?.message !== "POSITION_MOVED") log.error("[trading] sl/tp close error:", e);
          continue;
        }

        const accountMode: PaperMode = pos.account?.mode === "RANKED" ? "RANKED" : "CASUAL";
        const paperMul = paperRateMultiplierFor(accountMode);
        if (pnl > 0) {
          const owner = pos.account.userId;
          payFakeoutProfit(
            fakeoutDeps,
            owner,
            pos.accountId,
            paperMul,
            `FakeOut ${trigger === "TAKE_PROFIT" ? "TP" : "SL"} hit: $${pnl.toFixed(2)} on ${pos.symbol}`,
          )
            .then((paid) => {
              if (paid > 0 && accountMode === "RANKED")
                awardNotoriety(owner, "FAKEOUT_PROFIT").catch(swallow);
            })
            .catch(swallow);
        }

        notifyUser(pos.account.userId, {
          type: "trading:position_closed",
          positionId: pos.id,
          reason: trigger,
          pnl,
          exitPrice,
        });
        const lookupUser = await prisma.user.findUnique({
          where: { id: pos.account.userId },
          select: { name: true },
        });
        const userName = lookupUser?.name || "trader";
        broadcastToLobby(pos.account.lobbyId, {
          type: "trading:trade",
          userId: pos.account.userId,
          userName,
          symbol: pos.symbol,
          side: pos.side === "BUY" ? "SELL" : "BUY",
          quantity: pos.quantity,
          price: exitPrice,
          notional: pos.quantity * exitPrice,
          time: Date.now(),
          closeReason: trigger,
          pnl,
        });

        if (operatorCommentateOnTrade && Math.abs(pnl) >= 500) {
          const sym = pos.symbol.replace(/USDT$/, "");
          const ctx =
            trigger === "TAKE_PROFIT"
              ? `${userName} just hit take-profit on ${sym} for +$${pnl.toFixed(0)}.`
              : `${userName} just got stopped out on ${sym} for -$${Math.abs(pnl).toFixed(0)}.`;
          operatorCommentateOnTrade(pos.account.lobbyId, ctx).catch(swallow);
        }
      }
    } catch (e) {
      log.error("[trading] sl/tp worker error:", e);
    }
  }, 5000);
}
