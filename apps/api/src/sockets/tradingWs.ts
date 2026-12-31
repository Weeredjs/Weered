import type { WebSocketServer } from "ws";

// Trading price-stream WebSocket (extracted from index.ts). A SEPARATE
// wss.on("connection") that attaches to every socket alongside the main
// handler, serving the FakeOut live price feed (trading:subscribe/unsubscribe).
// The engine deps (subscribeBinanceSymbol + the symbolSubscribers/livePrices
// maps + send + safeJson) live inside main() in index.ts and are injected.
type Opts = {
  send: (ws: any, msg: any) => void;
  safeJson: (raw: any) => any | null;
  subscribeBinanceSymbol: (symbol: string) => void;
  /** Only symbols FakeOut trades may open an upstream stream. */
  isTradableSymbol: (symbol: string) => boolean;
  symbolSubscribers: Map<string, Set<any>>;
  livePrices: Map<string, { price: number; time: number }>;
};

export default function setupTradingSocket(wss: WebSocketServer, opts: Opts) {
  const {
    send,
    safeJson,
    subscribeBinanceSymbol,
    isTradableSymbol,
    symbolSubscribers,
    livePrices,
  } = opts;

  wss.on("connection", (rawWs) => {
    const ws = rawWs as any;
    ws._tradingSubs = new Set<string>();

    ws.on("message", (raw: any) => {
      // Only a trading frame is read here; every other frame was parsed a
      // second time for nothing (hardening 2026-12-20).
      const text = typeof raw === "string" ? raw : raw?.toString?.("utf8") || "";
      if (!text.includes('"trading:')) return;
      const msg = safeJson(text);
      if (!msg) return;

      if (msg.type === "trading:subscribe") {
        const sym = String(msg.symbol || "").toLowerCase();
        if (!sym || !isTradableSymbol(sym)) return;
        subscribeBinanceSymbol(sym);
        if (!symbolSubscribers.has(sym)) symbolSubscribers.set(sym, new Set());
        symbolSubscribers.get(sym)!.add(ws);
        ws._tradingSubs.add(sym);
        const p = livePrices.get(sym);
        if (p)
          send(ws, {
            type: "trading:price",
            symbol: sym.toUpperCase(),
            price: p.price,
            time: p.time,
          });
      }

      if (msg.type === "trading:unsubscribe") {
        const sym = String(msg.symbol || "").toLowerCase();
        symbolSubscribers.get(sym)?.delete(ws);
        ws._tradingSubs?.delete(sym);
      }
    });

    ws.on("close", () => {
      const subs = ws._tradingSubs as Set<string> | undefined;
      if (subs) {
        for (const sym of subs) {
          symbolSubscribers.get(sym)?.delete(ws);
        }
      }
    });
  });
}
