"use client";

// A room's Q&A (James 2026-12-08, webinars on Reply All; api sockets/roomQa.ts):
// the audience asks, everyone upvotes, the host marks answered. Separate from
// chat, so a question isn't lost under the talk. The host turns it on; until
// then nobody else sees it. Held in the room's memory only, never stored.
import { useEffect, useRef, useState } from "react";
import { useKeepOnScreen } from "@/lib/keepOnScreen";

type Item = {
  id: string;
  name: string;
  text: string;
  at: number;
  votes: number;
  voted: boolean;
  mine: boolean;
  answered: boolean;
};

const MAX = 300;

function send(msg: object) {
  try {
    window.dispatchEvent(new CustomEvent("weered:ws:send", { detail: msg }));
  } catch {}
}

export default function RoomQa({ roomId, host }: { roomId: string; host: boolean }) {
  const [on, setOn] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const box = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  useKeepOnScreen(panel, open);

  useEffect(() => {
    const same = (rid: string) =>
      rid === roomId || rid === `room:${roomId}` || `room:${rid}` === roomId;
    const onState = (e: Event) => {
      const m = (e as CustomEvent).detail || {};
      if (!same(String(m.roomId || ""))) return;
      setOn(!!m.on);
      setItems(Array.isArray(m.items) ? m.items : []);
    };
    window.addEventListener("weered:qa:state", onState);
    // Ask for the list now, and again shortly in case the room join lands after.
    send({ type: "qa:get", roomId });
    const t = setTimeout(() => send({ type: "qa:get", roomId }), 1500);
    return () => {
      window.removeEventListener("weered:qa:state", onState);
      clearTimeout(t);
    };
  }, [roomId]);

  // Click outside closes it.
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open]);

  if (!on && !host) return null;
  const waiting = items.filter((q) => !q.answered).length;

  const ask = () => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t) return;
    send({ type: "qa:ask", roomId, text: t.slice(0, MAX) });
    setText("");
    setNote("Sent. One question every 15 seconds.");
    setTimeout(() => setNote(""), 4000);
  };

  return (
    <div ref={box} className="weered-qa" style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={on ? "Questions for the host" : "Q&A is off. Open it to turn it on."}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[10px] font-semibold tracking-wider uppercase transition-colors ${
          on
            ? "border-sky-300/40 bg-sky-400/10 text-sky-100"
            : "border-white/[0.10] bg-white/[0.02] text-white/45 hover:bg-white/[0.05]"
        }`}
      >
        <span style={{ fontSize: 11 }}>?</span>
        Q&amp;A{on && waiting > 0 ? ` · ${waiting}` : on ? "" : " · off"}
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Questions"
          className="weered-qa-panel"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            // Over the room's own buttons beside it (Arsenal is at 70).
            zIndex: 90,
            width: 340,
            maxWidth: "calc(100vw - 16px)",
            maxHeight: "min(440px, calc(100dvh - 190px))",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: 10,
            borderRadius: 10,
            border: "1px solid rgba(255,255,255,.10)",
            // Solid: the room surface is see-through, and the people showed through it.
            background:
              "linear-gradient(var(--weered-room-surface, #12121c), var(--weered-room-surface, #12121c)), #0d1424",
            boxShadow: "0 18px 40px -16px rgba(0,0,0,.6)",
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <b style={{ fontSize: 12 }}>Questions</b>
            {host && (
              <span style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="weered-qa-btn"
                  onClick={() => send({ type: "qa:open", roomId, on: !on })}
                >
                  {on ? "Stop new questions" : "Turn on Q&A"}
                </button>
                {items.length > 0 && (
                  <button
                    type="button"
                    className="weered-qa-btn"
                    onClick={() => {
                      if (window.confirm("Clear every question?"))
                        send({ type: "qa:clear", roomId });
                    }}
                  >
                    Clear
                  </button>
                )}
              </span>
            )}
          </div>
          {on && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input
                aria-label="Your question"
                value={text}
                maxLength={MAX}
                placeholder="Ask the host a question"
                onChange={(e) => setText(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "6px 8px",
                  borderRadius: 7,
                  border: "1px solid rgba(255,255,255,.12)",
                  background: "rgba(0,0,0,.25)",
                  color: "inherit",
                }}
              />
              <button type="submit" className="weered-qa-btn" disabled={!text.trim()}>
                Ask
              </button>
            </form>
          )}
          {note && (
            <div role="status" style={{ opacity: 0.6, fontSize: 11 }}>
              {note}
            </div>
          )}
          <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
            {items.length === 0 && (
              <div style={{ opacity: 0.55, padding: "6px 2px" }}>
                {on
                  ? "No questions yet."
                  : "Turn Q&A on and everyone in the room can ask and upvote."}
              </div>
            )}
            {items.map((q) => (
              <div
                key={q.id}
                style={{
                  display: "flex",
                  gap: 8,
                  padding: "6px 8px",
                  borderRadius: 8,
                  border: "1px solid rgba(255,255,255,.06)",
                  background: "rgba(255,255,255,.02)",
                  opacity: q.answered ? 0.55 : 1,
                }}
              >
                <button
                  type="button"
                  disabled={q.answered}
                  aria-pressed={q.voted}
                  aria-label={q.voted ? "Take back your vote" : "Upvote"}
                  onClick={() => send({ type: "qa:vote", roomId, id: q.id, on: !q.voted })}
                  style={{
                    flex: "none",
                    width: 34,
                    borderRadius: 7,
                    border: `1px solid ${q.voted ? "rgba(125,211,252,.5)" : "rgba(255,255,255,.10)"}`,
                    background: q.voted ? "rgba(56,189,248,.12)" : "transparent",
                    color: "inherit",
                    cursor: q.answered ? "default" : "pointer",
                    lineHeight: 1.1,
                    padding: "3px 0",
                  }}
                >
                  <div style={{ fontSize: 10 }}>▲</div>
                  <div style={{ fontWeight: 700 }}>{q.votes}</div>
                </button>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ wordBreak: "break-word" }}>{q.text}</div>
                  <div
                    style={{ opacity: 0.5, fontSize: 10, marginTop: 2, display: "flex", gap: 8 }}
                  >
                    <span>{q.name}</span>
                    {q.answered && <span>Answered</span>}
                    {host && (
                      <button
                        type="button"
                        className="weered-qa-link"
                        onClick={() =>
                          send({ type: "qa:answer", roomId, id: q.id, answered: !q.answered })
                        }
                      >
                        {q.answered ? "Not answered" : "Mark answered"}
                      </button>
                    )}
                    {(host || q.mine) && (
                      <button
                        type="button"
                        className="weered-qa-link"
                        onClick={() => send({ type: "qa:remove", roomId, id: q.id })}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
