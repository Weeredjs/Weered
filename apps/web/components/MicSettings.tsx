"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useVoice } from "./VoiceContext";
import { VOICE_FX } from "../lib/voiceFx";
import { keyLabel, usableCode } from "../lib/voicePrefs";
import { useBoxFocus, useEscape } from "../lib/a11y";

export default function MicSettings() {
  const { mics, micId, inputLevel, setMic, refreshMics, muted, voiceFx, setVoiceFx, ptt, setPtt } =
    useVoice();
  // Waiting for the key (or mouse side button) to use for push to talk.
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    const take = (code: string, label: string) => {
      setPtt({ on: true, code, label });
      setListening(false);
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") return setListening(false);
      if (usableCode(e.code)) take(e.code, keyLabel(e));
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button < 3) return;
      e.preventDefault();
      const code = `Mouse${e.button + 1}`;
      take(code, keyLabel({ code }));
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse, true);
    };
  }, [listening, setPtt]);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  // While it's waiting for a key, Escape only stops the waiting.
  useEscape(open && !listening, () => setOpen(false));
  useBoxFocus(popRef, open && !!rect);

  function place() {
    const b = btnRef.current;
    if (b) setRect(b.getBoundingClientRect());
  }

  useEffect(() => {
    if (!open) return;
    void refreshMics();
    place();
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (btnRef.current?.contains(t)) return;
      if (popRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onMove() {
      place();
    }
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, refreshMics]);

  const level = muted ? 0 : inputLevel;
  const meterColor = level > 0.35 ? "#22c55e" : level > 0.12 ? "#eab308" : "#64748b";

  const popWidth = 280;
  // Opens below its button, or above it when the button sits low on the
  // screen (the voice panel's gear is at the bottom); it scrolls if it's
  // still taller than the room it has.
  const roomBelow = rect ? window.innerHeight - rect.bottom - 16 : 0;
  const roomAbove = rect ? rect.top - 16 : 0;
  const up = roomBelow < 380 && roomAbove > roomBelow;
  const popTop = rect ? rect.bottom + 8 : 0;
  const popBottom = rect ? window.innerHeight - rect.top + 8 : 0;
  const popLeft = rect
    ? Math.max(8, Math.min(rect.right - popWidth, window.innerWidth - popWidth - 8))
    : 0;

  return (
    <>
      <button
        ref={btnRef}
        onClick={() => setOpen((o) => !o)}
        title="Microphone settings"
        aria-label="Microphone settings"
        aria-expanded={open}
        style={{
          padding: "5px 10px",
          borderRadius: 8,
          border: "none",
          cursor: "pointer",
          fontSize: 12,
          fontWeight: 700,
          background: "rgba(255,255,255,.07)",
          color: "rgba(255,255,255,.8)",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        ⚙
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: meterColor,
            boxShadow: level > 0.12 ? `0 0 6px ${meterColor}` : "none",
            transition: "background .1s",
          }}
        />
      </button>

      {open &&
        rect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popRef}
            tabIndex={-1}
            role="dialog"
            aria-label="Microphone settings"
            className="weered-afloat"
            style={{
              outline: "none",
              position: "fixed",
              ...(up ? { bottom: popBottom } : { top: popTop }),
              maxHeight: Math.max(160, up ? roomAbove : roomBelow),
              overflowY: "auto",
              left: popLeft,
              zIndex: 2147483000,
              width: popWidth,
              padding: 12,
              borderRadius: 12,
              background: "rgba(12,12,20,.97)",
              border: "1px solid rgba(124,58,237,.35)",
              boxShadow: "0 12px 32px rgba(0,0,0,.55)",
              backdropFilter: "blur(12px)",
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "1px",
                textTransform: "uppercase",
                color: "rgba(167,139,250,.85)",
                marginBottom: 8,
              }}
            >
              Microphone
            </div>

            <select
              aria-label="Microphone"
              value={micId || ""}
              onChange={(e) => setMic(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(255,255,255,.05)",
                border: "1px solid rgba(255,255,255,.12)",
                color: "#e8e8ec",
                fontSize: 12,
                fontFamily: "inherit",
                outline: "none",
                cursor: "pointer",
              }}
            >
              {mics.length === 0 && <option value="">Default microphone</option>}
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label}
                </option>
              ))}
            </select>

            <div style={{ marginTop: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 9,
                  color: "rgba(148,163,184,.6)",
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  marginBottom: 5,
                }}
              >
                <span>Input level</span>
                <span>
                  {muted ? "muted" : level > 0.35 ? "good" : level > 0.12 ? "faint" : "silent"}
                </span>
              </div>
              <div
                style={{
                  height: 10,
                  borderRadius: 6,
                  background: "rgba(255,255,255,.06)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.round(level * 100)}%`,
                    background: meterColor,
                    borderRadius: 6,
                    transition: "width .08s linear, background .12s",
                  }}
                />
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: "rgba(148,163,184,.55)",
                  marginTop: 7,
                  lineHeight: 1.4,
                }}
              >
                {muted
                  ? "Unmute to test your mic."
                  : "Speak normally — the bar should turn green. If tapping the mic moves it but talking doesn't, raise your input level in Windows Sound settings or pick another device above."}
              </div>
            </div>

            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "1px",
                textTransform: "uppercase",
                color: "rgba(167,139,250,.85)",
                margin: "14px 0 8px",
              }}
            >
              Voice effect
            </div>
            <div
              style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 5 }}
            >
              {VOICE_FX.map((f) => {
                const on = voiceFx === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={on}
                    title={f.blurb}
                    onClick={() => setVoiceFx(f.id)}
                    style={{
                      padding: "6px 2px",
                      borderRadius: 8,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      fontSize: 11,
                      fontWeight: 800,
                      color: on ? "#fff" : "rgba(226,232,240,.75)",
                      border: `1px solid ${on ? "rgba(167,139,250,.8)" : "rgba(255,255,255,.1)"}`,
                      background: on ? "rgba(124,58,237,.35)" : "rgba(255,255,255,.04)",
                    }}
                  >
                    {f.name}
                  </button>
                );
              })}
            </div>
            <div
              style={{
                fontSize: 10,
                color: "rgba(148,163,184,.55)",
                marginTop: 7,
                lineHeight: 1.4,
              }}
            >
              {voiceFx === "off"
                ? "Everyone in the room hears the effect you pick. It stays on this device."
                : `${VOICE_FX.find((f) => f.id === voiceFx)?.blurb}. Everyone in the room hears it.`}
            </div>

            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "1px",
                textTransform: "uppercase",
                color: "#a78bfad9",
                margin: "14px 0 8px",
              }}
            >
              Push to talk
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {[false, true].map((on) => {
                const sel = ptt.on === on;
                return (
                  <button
                    key={String(on)}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => setPtt({ ...ptt, on })}
                    style={{
                      flex: 1,
                      padding: "6px 2px",
                      borderRadius: 8,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      fontSize: 11,
                      fontWeight: 800,
                      color: sel ? "#fff" : "#e2e8f0bf",
                      border: `1px solid ${sel ? "#a78bfacc" : "#ffffff1a"}`,
                      background: sel ? "#7c3aed59" : "#ffffff0a",
                    }}
                  >
                    {on ? "Push to talk" : "Open mic"}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setListening((v) => !v)}
                title="Pick the key or mouse side button"
                style={{
                  flex: 1,
                  padding: "6px 2px",
                  borderRadius: 8,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  fontSize: 11,
                  fontWeight: 800,
                  color: listening ? "#fff" : "#e2e8f0bf",
                  border: `1px solid ${listening ? "#a78bfacc" : "#ffffff1a"}`,
                  background: listening ? "#7c3aed59" : "#ffffff0a",
                }}
              >
                {listening ? "Press it…" : `Key: ${ptt.label}`}
              </button>
            </div>
            <div
              style={{
                fontSize: 10,
                color: "#94a3b88c",
                marginTop: 7,
                lineHeight: 1.4,
              }}
            >
              {listening
                ? "Press a key or a mouse side button. Escape cancels."
                : ptt.on
                  ? `Hold ${ptt.label} to talk while Weered is open in front. Muted still wins.`
                  : "Your mic is open whenever you're unmuted."}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
