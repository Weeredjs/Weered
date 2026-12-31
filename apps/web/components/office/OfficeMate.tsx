"use client";

// Mate on a firm's floor. Open beside the setup checklist until the floor is
// set up, then a button. Answers come from the setup guide and a map of the
// floor (api routes/officeMate.ts, lib/raMate.ts); it sees no room or message,
// and links only to our own pages.

import Portal from "./Portal";
import React, { useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Turn = { role: "user" | "assistant"; text: string; links?: { label: string; href: string }[] };

const STARTERS = [
  "How do I add my logo?",
  "How do guest passes work?",
  "How do I get my team on here?",
];

export default function OfficeMate({
  lobbyId,
  floorName,
  open,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  open: boolean;
  onClose: () => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  // The conversation's id, from Mate's last answer. What was said in it is kept
  // by the server, so nothing here is read back to Mate as its own words.
  const talk = useRef<string | undefined>(undefined);
  const list = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [turns, busy]);
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 50);
  }, [open]);

  const ask = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setTurns((v) => [...v, { role: "user", text: t }]);
    setQ("");
    setBusy(true);
    const j = await fetch(`${API}/office/mate`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: t, floor: lobbyId, talk: talk.current }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (typeof j?.talk === "string") talk.current = j.talk;
    setBusy(false);
    setTurns((v) => [
      ...v,
      {
        role: "assistant",
        text: j?.answer || j?.message || "I couldn't answer just now. Try again in a moment.",
        links: Array.isArray(j?.links)
          ? j.links.filter(
              (l: any) =>
                typeof l?.href === "string" && /^https:\/\/replyall\.group\//.test(l.href),
            )
          : [],
      },
    ]);
  };

  // Closed, Mate waits as the front desk's "Ask Mate" button (FrontDesk.tsx):
  // a floating one sat on the chat's message bar.
  if (!open) return null;

  return (
    <Portal>
      <section className="ofc-mate" aria-label="Mate, your setup helper">
        <style>{CSS}</style>
        <header>
          <div>
            <b>Mate</b>
            <span>Your setup helper</span>
          </div>
          <button type="button" aria-label="Close Mate" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="ofc-mate-list" ref={list} aria-live="polite">
          <div className="ofc-mate-msg is-mate">
            Hi, I&apos;m Mate. Ask me anything about setting up {floorName}: where a button is, what
            a step does, how guests get in.
          </div>
          {turns.length === 0 && (
            <div className="ofc-mate-starters">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => void ask(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
          {turns.map((t, n) => (
            <div
              key={n}
              className={`ofc-mate-msg${t.role === "assistant" ? " is-mate" : " is-me"}`}
            >
              {t.text}
              {!!t.links?.length && (
                <div className="ofc-mate-links">
                  {t.links.map((l) => (
                    <a key={l.href} href={l.href}>
                      {l.label} →
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
          {busy && <div className="ofc-mate-msg is-mate is-busy">Thinking…</div>}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <input
            ref={input}
            value={q}
            maxLength={500}
            placeholder="Ask about your floor"
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="submit" disabled={busy || !q.trim()}>
            Ask
          </button>
        </form>
        <p className="ofc-mate-foot">Mate reads the setup guide, never your rooms or messages.</p>
      </section>
    </Portal>
  );
}

const CSS = `
.ofc-mate{position:fixed;right:18px;bottom:18px;z-index:9350;width:min(360px,calc(100vw - 24px));height:min(480px,calc(100vh - 100px));display:flex;flex-direction:column;border-radius:14px;color:#EEF3F9;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.45);box-shadow:0 24px 60px rgba(0,0,0,.55);overflow:hidden}
.ofc-mate header{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.08);background:rgba(239,159,39,.08)}
.ofc-mate header div{display:flex;flex-direction:column}
.ofc-mate header b{font-size:15px}
.ofc-mate header span{font-size:11.5px;color:rgba(170,186,206,.9)}
.ofc-mate header button{appearance:none;background:none;border:none;color:rgba(170,186,206,.95);font-size:20px;cursor:pointer}
.ofc-mate-list{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
.ofc-mate-msg{max-width:88%;padding:8px 10px;border-radius:10px;font-size:13.5px;line-height:1.45;white-space:pre-wrap}
.ofc-mate-msg.is-mate{align-self:flex-start;background:rgba(255,255,255,.06)}
.ofc-mate-msg.is-me{align-self:flex-end;background:rgba(239,159,39,.18);color:#FFE7BF}
.ofc-mate-msg.is-busy{opacity:.7;font-style:italic}
.ofc-mate-links{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.ofc-mate-links a{font-size:12.5px;font-weight:700;color:#F6C36A;text-decoration:none;border:1px solid rgba(239,159,39,.45);border-radius:999px;padding:2px 9px}
.ofc-mate-starters{display:flex;flex-direction:column;align-items:flex-start;gap:5px}
.ofc-mate-starters button{appearance:none;cursor:pointer;border:1px solid rgba(239,159,39,.45);background:rgba(239,159,39,.08);color:#F6C36A;border-radius:999px;padding:4px 11px;font:inherit;font-size:12.5px}
.ofc-mate form{display:flex;gap:6px;padding:10px 12px 4px;border-top:1px solid rgba(255,255,255,.08)}
.ofc-mate input{flex:1;appearance:none;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.16);color:#EEF3F9;border-radius:8px;padding:8px 10px;font:inherit;font-size:13.5px}
.ofc-mate form button{appearance:none;cursor:pointer;border:1px solid #EF9F27;background:#EF9F27;color:#14121F;border-radius:8px;padding:0 14px;font:inherit;font-size:13px;font-weight:700}
.ofc-mate form button:disabled{opacity:.55}
.ofc-mate-foot{margin:0;padding:2px 12px 9px;font-size:11px;color:rgba(170,186,206,.75)}
.ofc-mate-fab{position:fixed;right:18px;bottom:18px;z-index:9050;appearance:none;cursor:pointer;display:inline-flex;align-items:center;gap:7px;border:1px solid #EF9F27;background:#132c4d;color:#F6C36A;border-radius:999px;padding:9px 16px 9px 10px;font:inherit;font-size:13.5px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.ofc-mate-fab span{width:22px;height:22px;border-radius:50%;background:#EF9F27;color:#14121F;display:inline-flex;align-items:center;justify-content:center;font-weight:800}
`;
