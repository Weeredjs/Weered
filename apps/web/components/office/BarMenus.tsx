"use client";

// The building bar's own buttons (James 2026-11-30: "Add back customize layout
// (drip) just buttons"): Look, Layout and, for someone signed in, their name
// with the way out. Each opens a small menu under it. A look and a layout are
// the visitor's own and stay in their browser; a firm's floor wears the firm's
// colours whatever the visitor chose (lib/officeLooks.ts).

import React, { useEffect, useRef, useState } from "react";
import { OFFICE_LOOKS, isHex, keepMyLook, myLook } from "@/lib/officeLooks";
import { OFFICE_LAYOUTS, applyLayout, myLayout } from "@/lib/officeLayout";

/** Tell the page the visitor's look changed (the floor decides what shows). */
export const LOOK_EVENT = "office:look";

function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, setOpen, box };
}

const ICO_LOOK = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none" />
  </svg>
);
const ICO_LAYOUT = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16M9 11h12" />
  </svg>
);

export function LookMenu() {
  const { open, setOpen, box } = useMenu();
  const [mine, setMine] = useState<{ base: string; accent: string } | null>(null);
  const [onSuite, setOnSuite] = useState(false);
  useEffect(() => {
    if (!open) return;
    setMine(myLook());
    setOnSuite(document.documentElement.getAttribute("data-office-floor") === "suite");
  }, [open]);

  const pick = (look: { base: string; accent: string } | null) => {
    setMine(look);
    keepMyLook(look);
    window.dispatchEvent(new CustomEvent(LOOK_EVENT));
  };
  const base = mine?.base || OFFICE_LOOKS[0].base;
  const accent = mine?.accent || OFFICE_LOOKS[0].accent;

  return (
    <div className="ofc-menu-box" ref={box}>
      <button
        type="button"
        className="weered-btn office-ubar-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Pick a look"
        onClick={() => setOpen((v) => !v)}
      >
        {ICO_LOOK}
        <span className="office-ubar-word">Look</span>
      </button>
      {open && (
        <div className="ofc-menu" role="dialog" aria-label="Pick a look">
          <div className="ofc-menu-title">Pick a look</div>
          <div className="ofc-swatches">
            {OFFICE_LOOKS.map((l) => {
              const on = base.toUpperCase() === l.base && accent.toUpperCase() === l.accent;
              return (
                <button
                  key={l.id}
                  type="button"
                  className={`ofc-swatch${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  onClick={() =>
                    pick(l.id === "harbour" ? null : { base: l.base, accent: l.accent })
                  }
                >
                  <span className="ofc-swatch-chip" style={{ background: l.base }}>
                    <i style={{ background: l.accent }} />
                  </span>
                  {l.name}
                </button>
              );
            })}
          </div>
          <div className="ofc-menu-row">
            <label>
              Your own base
              <input
                type="color"
                value={base}
                onChange={(e) => isHex(e.target.value) && pick({ base: e.target.value, accent })}
              />
            </label>
            <label>
              Accent
              <input
                type="color"
                value={accent}
                onChange={(e) => isHex(e.target.value) && pick({ base, accent: e.target.value })}
              />
            </label>
          </div>
          <div className="ofc-menu-note">
            {onSuite
              ? "This floor wears its firm's colours. Your look shows on the open floor."
              : "Kept in this browser. A firm's own floor wears its firm's colours."}
          </div>
        </div>
      )}
    </div>
  );
}

/** A layout as a small diagram of what it puts on the floor. */
function LayoutGlyph({ id }: { id: string }) {
  const s = { fill: "currentColor", opacity: 0.85 };
  const dim = { fill: "currentColor", opacity: 0.28 };
  return (
    <svg width="46" height="30" viewBox="0 0 46 30" aria-hidden>
      <rect x="0" y="0" width="8" height="30" rx="1.5" {...dim} />
      <rect x="38" y="0" width="8" height="30" rx="1.5" {...dim} />
      {id === "board" && (
        <>
          <rect x="10" y="0" width="7" height="30" rx="1.5" {...s} />
          <rect x="19" y="0" width="17" height="13" rx="1.5" {...s} />
          <rect x="19" y="15" width="8" height="15" rx="1.5" {...s} />
          <rect x="29" y="15" width="7" height="15" rx="1.5" {...s} />
        </>
      )}
      {id === "news" && (
        <>
          <rect x="10" y="0" width="7" height="30" rx="1.5" {...s} />
          <rect x="19" y="0" width="17" height="16" rx="1.5" {...s} />
          <rect x="19" y="18" width="17" height="12" rx="1.5" {...s} />
        </>
      )}
      {id === "desk" && (
        <>
          <rect x="10" y="0" width="12" height="30" rx="1.5" {...s} />
          <rect x="24" y="0" width="12" height="30" rx="1.5" {...s} />
        </>
      )}
      {id === "quiet" && <rect x="10" y="0" width="26" height="30" rx="1.5" {...dim} />}
    </svg>
  );
}

export function LayoutMenu() {
  const { open, setOpen, box } = useMenu();
  const [mine, setMine] = useState("board");
  useEffect(() => {
    if (open) setMine(myLayout());
  }, [open]);

  return (
    <div className="ofc-menu-box office-ubar-layout" ref={box}>
      <button
        type="button"
        className="weered-btn office-ubar-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Arrange this floor"
        onClick={() => setOpen((v) => !v)}
      >
        {ICO_LAYOUT}
        <span className="office-ubar-word">Layout</span>
      </button>
      {open && (
        <div className="ofc-menu" role="dialog" aria-label="Arrange this floor">
          <div className="ofc-menu-title">Arrange this floor</div>
          {OFFICE_LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              className={`ofc-layout${mine === l.id ? " is-on" : ""}`}
              aria-pressed={mine === l.id}
              onClick={() => {
                setMine(l.id);
                applyLayout(l.id, true);
              }}
            >
              <LayoutGlyph id={l.id} />
              <span>
                <b>{l.name}</b>
                <i>{l.note}</i>
              </span>
            </button>
          ))}
          <div className="ofc-menu-note">Kept in this browser.</div>
        </div>
      )}
    </div>
  );
}

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

/** Someone signed in: their name, their card, and the way out. The card is
 *  what they do, where, and their LinkedIn page (api routes/officeAuth.ts). */
export function MemberChip({ name, avatar }: { name: string; avatar?: string | null }) {
  const { open, setOpen, box } = useMenu();
  const safe = typeof avatar === "string" && /^(https:\/\/|\/(?!\/))/.test(avatar) ? avatar : "";
  const [title, setTitle] = useState("");
  const [firm, setFirm] = useState("");
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNote("");
    fetch(`${API}/office/profile`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (!j?.ok) return;
        setTitle(String(j.profile.title || ""));
        setFirm(String(j.profile.firm || ""));
        setLink(String(j.profile.link || ""));
      })
      .catch(() => {});
  }, [open]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setNote("");
    const r = await fetch(`${API}/office/profile`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, firm, link }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (j?.ok) {
      setLink(String(j.profile.link || ""));
      setNote("Saved.");
    } else setNote(j?.message || "That didn't save. Try again.");
  };

  const signOut = async () => {
    await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
    try {
      localStorage.removeItem("weered_user");
      localStorage.removeItem("weered:role");
    } catch {}
    window.location.assign("/foyer");
  };

  return (
    <div className="ofc-menu-box" ref={box}>
      <button
        type="button"
        className="ofc-member"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ofc-member-face" aria-hidden>
          {safe ? <img src={safe} alt="" /> : (name || "?").charAt(0).toUpperCase()}
        </span>
        <span className="office-ubar-word">{name}</span>
      </button>
      {open && (
        <div className="ofc-menu" role="dialog" aria-label="Your card">
          <div className="ofc-menu-title">{name}</div>
          <label className="ofc-field-label" htmlFor="ofc-card-title">
            What you do
          </label>
          <input
            id="ofc-card-title"
            className="ofc-text"
            value={title}
            maxLength={80}
            placeholder="Group benefits advisor"
            onChange={(e) => setTitle(e.target.value)}
          />
          <label className="ofc-field-label" htmlFor="ofc-card-firm" style={{ marginTop: 8 }}>
            Your firm
          </label>
          <input
            id="ofc-card-firm"
            className="ofc-text"
            value={firm}
            maxLength={80}
            onChange={(e) => setFirm(e.target.value)}
          />
          <label className="ofc-field-label" htmlFor="ofc-card-link" style={{ marginTop: 8 }}>
            Your LinkedIn page
          </label>
          <input
            id="ofc-card-link"
            className="ofc-text"
            value={link}
            maxLength={200}
            placeholder="linkedin.com/in/your-name"
            onChange={(e) => setLink(e.target.value)}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
            <button type="button" className="ofc-btn is-main" disabled={busy} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </button>
            <span className="ofc-menu-note" style={{ marginTop: 0 }} role="status">
              {note}
            </span>
            <button
              type="button"
              className="ofc-btn is-plain"
              style={{ marginLeft: "auto" }}
              onClick={signOut}
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
