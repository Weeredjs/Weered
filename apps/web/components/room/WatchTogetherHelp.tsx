"use client";
// The "?" beside Watching together. It said what it means only as a hover
// tooltip, so on a phone pressing it did nothing (a tester, 2026-12-20). A tap
// now opens the explanation; another tap, a tap elsewhere or Escape closes it.
import { useEffect, useRef, useState } from "react";

export default function WatchTogetherHelp() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <span ref={box} style={{ position: "relative", display: "inline-flex", marginLeft: -2 }}>
      <button
        type="button"
        aria-label="What does watching together mean?"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.02] text-white/40 hover:text-white/70 hover:bg-white/[0.06] transition-colors"
        style={{ width: 22, height: 22, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
      >
        ?
      </button>
      {open && (
        <span
          role="note"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 60,
            width: "min(280px, calc(100vw - 32px))",
            padding: "10px 12px",
            borderRadius: 10,
            background: "rgba(14,13,20,.97)",
            border: "1px solid rgba(255,255,255,.12)",
            boxShadow: "0 10px 28px rgba(0,0,0,.45)",
            fontSize: 12.5,
            lineHeight: 1.45,
            color: "rgba(237,233,255,.9)",
            textTransform: "none",
            letterSpacing: 0,
            fontWeight: 400,
          }}
        >
          <b>Watching together</b> (the usual way): when someone switches tabs (YouTube, People and
          the rest), everyone in the room switches with them.
          <br />
          <br />
          <b>Watching solo</b>: you switch tabs on your own and nobody pulls you along. Voice and
          chat work as normal. Press the button beside this to change.
        </span>
      )}
    </span>
  );
}
