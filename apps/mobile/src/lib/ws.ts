import { WS_URL } from "./config";
import { checkSession } from "./session";
import { getAuthToken } from "./storage";

type Handler = (msg: any) => void;
type ReadyHandler = (ready: boolean) => void;

const OUTBOX_MAX = 100;

export class WeeredSocket {
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private readyHandlers = new Set<ReadyHandler>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed = false;
  // A screen has asked for the connection, signed in or not.
  private wanted = false;
  // The sign-in last sent on this socket.
  private helloToken: string | null = null;
  // The server has answered auth:ok. It takes nothing before that, so anything
  // sent sooner waits in the outbox, whether the socket is still opening or
  // only just open.
  private signedIn = false;
  private outbox: object[] = [];

  /** Signed in and able to send. */
  get ready() {
    return this.signedIn;
  }

  connect() {
    this.intentionallyClosed = false;
    this.wanted = true;
    // The server takes nothing from a socket nobody has signed in on.
    if (!getAuthToken()) return;
    if (this.ws?.readyState === WebSocket.OPEN) {
      if (this.helloToken !== getAuthToken()) this.hello(this.ws);
      return;
    }
    if (this.ws?.readyState === WebSocket.CONNECTING) return;
    this.open();
  }

  /** Someone is signed in now: connect, if a screen is waiting for it. */
  resume() {
    if (this.wanted) this.connect();
  }

  reauth() {
    if (this.ws?.readyState === WebSocket.OPEN) this.hello(this.ws);
  }

  // Force-close and reopen the socket. Use when a stale/zombied connection is
  // suspected (e.g. silent send failures, long network changes).
  forceReconnect() {
    this.drop();
    this.intentionallyClosed = false;
    this.open();
  }

  private hello(ws: WebSocket) {
    const token = getAuthToken();
    if (!token) return;
    this.helloToken = token;
    ws.send(JSON.stringify({ type: "auth:hello", token }));
  }

  private setSignedIn(ready: boolean) {
    if (this.signedIn === ready) return;
    this.signedIn = ready;
    // Screens first, so a room is joined again before what waited for it goes.
    for (const h of [...this.readyHandlers]) h(ready);
    if (!this.signedIn) return;
    const waiting = this.outbox;
    this.outbox = [];
    for (const msg of waiting) this.send(msg);
  }

  // Every handler below asks whether `ws` is still the socket in use: one that
  // was dropped closes a moment later, and must not take its successor with it.
  private open() {
    this.setSignedIn(false);
    const ws = new WebSocket(WS_URL);
    this.ws = ws;
    this.helloToken = null;
    ws.onopen = () => {
      if (this.ws === ws) this.hello(ws);
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: any;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg?.type === "auth:ok") this.setSignedIn(true);
      if (msg?.type === "auth:fail") checkSession(this.helloToken, msg.reason);
      for (const h of this.handlers) h(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.setSignedIn(false);
      if (!this.intentionallyClosed) this.scheduleReconnect();
    };
    ws.onerror = () => {};
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  send(msg: object) {
    if (this.signedIn && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    if (!getAuthToken()) return;
    this.outbox.push(msg);
    if (this.outbox.length > OUTBOX_MAX) this.outbox.shift();
    if (!this.reconnectTimer) this.connect();
  }

  on(handler: Handler) {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  /** Called at once with whether the socket is signed in, then each time that
   *  changes. Whatever a screen joins has to be joined again on every `true`:
   *  the server forgets it when a connection drops. */
  onReady(handler: ReadyHandler) {
    this.readyHandlers.add(handler);
    handler(this.signedIn);
    return () => {
      this.readyHandlers.delete(handler);
    };
  }

  private drop() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const old = this.ws;
    this.ws = null;
    try {
      old?.close();
    } catch {}
    this.setSignedIn(false);
  }

  /** Signed out: nothing of theirs is sent later as someone else. */
  close() {
    this.intentionallyClosed = true;
    this.outbox = [];
    this.drop();
  }
}

export const wsClient = new WeeredSocket();
