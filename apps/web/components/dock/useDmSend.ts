"use client";

import React from "react";
import { weeredToast } from "@/lib/toast";
import { DIRECT_MAX, fits } from "@/lib/messageLimits";
import { __id } from "./shellHelpers";
import { dropDm, failDm, mergeDms, retryDm, settleDm } from "./dmList";
import type { DmMsg, DmReplyTo, DmThread } from "./types";

/** How long the live connection has to say a message arrived. */
const ANSWER_MS = 10_000;

type SetThreads = React.Dispatch<React.SetStateAction<DmThread[]>>;

/** Sending a direct message, and what becomes of it (see dmList.ts): the real
 *  message once the server has it, or "Not sent" with a way to try again. */
export function useDmSend(o: {
  ctx: any;
  meId: string;
  apiBase: string;
  token: string;
  threads: DmThread[];
  setThreads: SetThreads;
}) {
  const { ctx, meId, apiBase, token, threads, setThreads } = o;
  const latest = React.useRef(threads);
  React.useEffect(() => {
    latest.current = threads;
  }, [threads]);

  React.useEffect(() => {
    const sent = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.message?.id)
        setThreads((cur) => settleDm(cur, String(d.clientId || ""), d.message, meId));
    };
    const refused = (e: Event) => {
      const id = String((e as CustomEvent).detail?.clientId || "");
      if (id) setThreads((cur) => failDm(cur, id)); // the reason is a toast (WeeredProvider)
    };
    window.addEventListener("weered:dm:sent", sent);
    window.addEventListener("weered:dm:rejected", refused);
    return () => {
      window.removeEventListener("weered:dm:sent", sent);
      window.removeEventListener("weered:dm:rejected", refused);
    };
  }, [meId, setThreads]);

  const url = (m: DmMsg) => `${apiBase}/dm/${encodeURIComponent(m.toId)}`;
  const auth = { Authorization: `Bearer ${token}` };

  /** No answer: whether the server has it after all. */
  const look = async (m: DmMsg): Promise<boolean> => {
    const j = await fetch(url(m), { headers: auth })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!Array.isArray(j?.messages) || mergeDms(j.messages, [m]).some((x) => x.id === m.id))
      return false;
    setThreads((cur) =>
      cur.map((t) =>
        t.msgs.some((x) => x.id === m.id) ? { ...t, msgs: mergeDms(j.messages, t.msgs) } : t,
      ),
    );
    return true;
  };

  const hand = async (m: DmMsg) => {
    const env = {
      type: "dm:send",
      toId: m.toId,
      body: m.body,
      clientId: m.id,
      ...(m.replyToId ? { replyToId: m.replyToId } : {}),
    };
    if (ctx?.wsReady && ctx?.sendRaw?.(env)) {
      setTimeout(() => {
        const waits = latest.current.some((t) => t.msgs.some((x) => x.id === m.id && x.pending));
        if (waits)
          void look(m).then((there) => {
            if (!there) setThreads((cur) => failDm(cur, m.id));
          });
      }, ANSWER_MS);
      return;
    }
    // The live connection is down for a moment: the ordinary way.
    try {
      const { type: _type, toId: _toId, ...body } = env;
      const r = await fetch(url(m), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.message?.id) {
        setThreads((cur) => settleDm(cur, m.id, j.message, meId));
        return;
      }
      if (j?.error) weeredToast.warn(String(j.error));
    } catch {
      // Offline: the message itself says it didn't go.
    }
    setThreads((cur) => failDm(cur, m.id));
  };

  /** Draws it and sends it. False when there's nothing to send, or too much. */
  const send = (to: DmThread | null, draft: string, reply: DmReplyTo | null): boolean => {
    const body = draft.trim();
    if (!to || !body || !token || !apiBase || !fits(body, DIRECT_MAX)) return false;
    const m: DmMsg = {
      id: __id(),
      fromId: meId,
      toId: to.peerId,
      body,
      createdAt: new Date().toISOString(),
      readAt: null,
      pending: true,
      ...(reply
        ? {
            replyToId: reply.id,
            replyToUserName: reply.userName,
            replyToBody: reply.body.slice(0, 120),
          }
        : {}),
    };
    setThreads((cur) =>
      cur.map((t) => (t.peerId === to.peerId ? { ...t, msgs: [...t.msgs, m] } : t)),
    );
    void hand(m);
    return true;
  };

  /** Once more, unless it turns out to have arrived the first time. */
  const retry = async (m: DmMsg) => {
    setThreads((cur) => retryDm(cur, m));
    if (await look(m)) return;
    const again = { ...m, createdAt: new Date().toISOString() };
    setThreads((cur) => retryDm(cur, again));
    await hand(again);
  };

  const drop = (m: DmMsg) => setThreads((cur) => dropDm(cur, m.id));

  return { send, retry, drop };
}
