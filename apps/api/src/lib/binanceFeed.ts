import { WebSocket as WsClient } from "ws";
import { sendRaw, withPayload, type Sock } from "./roomState";
import { log, swallow } from "./logger";

// Binance live-price feed (FakeOut paper-trading source), extracted from
// main(). Maintains one upstream WS per subscribed symbol and fans out
// trade/kline ticks to the Socks in symbolSubscribers. State maps are
// exported so the trading routes + WS dispatcher + shutdown loop share them.

export const BINANCE_WS_BASE = "wss://stream.binance.com:9443";
export const BINANCE_REST = "https://api.binance.com";

export const livePrices = new Map<string, { price: number; time: number }>();
export const binanceSubs = new Map<string, WsClient>();
export const symbolSubscribers = new Map<string, Set<Sock>>();

export const DEFAULT_SYMBOLS = [
  "btcusdt",
  "ethusdt",
  "solusdt",
  "dogeusdt",
  "bnbusdt",
  "xrpusdt",
  "adausdt",
  "avaxusdt",
  "maticusdt",
  "linkusdt",
];

// The symbols FakeOut trades. routes/trading.ts registers its TRADING_SYMBOLS
// list here, so that list stays the one source of truth. A socket may subscribe
// to these and nothing else: every new symbol opens a permanent upstream
// connection that reconnects itself, and the set used to grow with whatever
// names a socket sent (audit 2026-09-26, from an unauthenticated socket).
const tradable = new Set<string>(DEFAULT_SYMBOLS);
export function setTradableSymbols(symbols: string[]) {
  for (const s of symbols) tradable.add(String(s).toLowerCase());
}
export function isTradableSymbol(symbol: string): boolean {
  return tradable.has(String(symbol || "").toLowerCase());
}

/** A busy coin trades hundreds of times a second: the page is told its price
 *  this often at most, the newest each time. */
const PRICE_EVERY_MS = 250;

/** To everyone watching a symbol, packaged once. */
function tell(sym: string, msg: object) {
  const raw = JSON.stringify(withPayload(msg));
  for (const sock of symbolSubscribers.get(sym) || []) sendRaw(sock, raw);
}

/** Symbols told a moment ago, with the newest price since, if there's been one. */
const justTold = new Map<string, object | null>();
function tellPrice(sym: string, msg: object) {
  if (justTold.has(sym)) return void justTold.set(sym, msg);
  justTold.set(sym, null);
  tell(sym, msg);
  setTimeout(() => {
    const since = justTold.get(sym);
    justTold.delete(sym);
    if (since) tellPrice(sym, since);
  }, PRICE_EVERY_MS).unref();
}

/** What Binance said about a symbol, passed on to whoever is watching it. */
export function onBinance(sym: string, data: any) {
  const watched = !!symbolSubscribers.get(sym)?.size;
  if (data.e === "trade") {
    const price = Number.parseFloat(data.p);
    livePrices.set(sym, { price, time: Date.now() });
    if (watched)
      tellPrice(sym, {
        type: "trading:price",
        symbol: sym.toUpperCase(),
        price,
        time: data.T,
        qty: Number.parseFloat(data.q),
      });
  } else if (data.e === "kline" && watched) {
    const k = data.k;
    tell(sym, {
      type: "trading:kline",
      symbol: sym.toUpperCase(),
      time: k.t / 1000,
      open: Number.parseFloat(k.o),
      high: Number.parseFloat(k.h),
      low: Number.parseFloat(k.l),
      close: Number.parseFloat(k.c),
      volume: Number.parseFloat(k.v),
      closed: k.x,
    });
  }
}

export function subscribeBinanceSymbol(symbol: string) {
  const sym = symbol.toLowerCase();
  if (binanceSubs.has(sym)) return;

  const wsUrl = `${BINANCE_WS_BASE}/ws/${sym}@kline_1m/${sym}@trade`;
  const upstream = new WsClient(wsUrl);

  upstream.on("open", () => {
    log.log(`[trading] Binance WS connected: ${sym}`);
  });

  upstream.on("message", (raw: Buffer) => {
    try {
      onBinance(sym, JSON.parse(raw.toString()));
    } catch (e) {
      swallow(e);
    }
  });

  upstream.on("close", () => {
    log.log(`[trading] Binance WS closed: ${sym}, reconnecting in 5s`);
    binanceSubs.delete(sym);
    setTimeout(() => subscribeBinanceSymbol(sym), 5000);
  });

  upstream.on("error", (e: any) => {
    log.error(`[trading] Binance WS error: ${sym}`, e.message);
  });

  binanceSubs.set(sym, upstream);
}
