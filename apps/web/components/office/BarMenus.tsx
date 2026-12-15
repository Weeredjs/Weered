"use client";
import { onReplyAll } from "@/lib/officeFloors";

// The building bar's own buttons (James 2026-11-30: "Add back customize layout
// (drip) just buttons"; 12-05: one button, not three): Customize and, for
// someone signed in, their name with the way out. Each opens a small menu under it. A look and a layout are
// the visitor's own and stay in their browser; a firm's floor wears the firm's
// colours whatever the visitor chose (lib/officeLooks.ts).

import React, { useEffect, useRef, useState } from "react";
import { OFFICE_LOOKS, isHex, keepMyLook, myLook } from "@/lib/officeLooks";
import { OFFICE_LAYOUTS, applyLayout, myLayout } from "@/lib/officeLayout";
import { CardForm } from "./MemberCard";
import WindowPicker from "./WindowPicker";
import { saveOfficeColours } from "@/lib/shellDesign";
import { useKeepOnScreen } from "@/lib/keepOnScreen";

let colourSave = 0;

/** Someone signed in to an account (not a guest) in this browser. */
function signedIn(): boolean {
  try {
    const u = JSON.parse(localStorage.getItem("weered_user") || "null");
    return !!(u && u.id && !u.isGuest);
  } catch {
    return false;
  }
}

/** Tell the page the visitor's look changed (the floor decides what shows). */
export const LOOK_EVENT = "office:look";

function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  useKeepOnScreen(menu, open);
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
  return { open, setOpen, box, menu };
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

/** Colours: the visitor's base and accent, and the window behind the floor. */
function LookPanel() {
  const [mine, setMine] = useState<{ base: string; accent: string } | null>(null);
  const [onSuite, setOnSuite] = useState(false);
  useEffect(() => {
    setMine(myLook());
    setOnSuite(document.documentElement.getAttribute("data-office-floor") === "suite");
  }, []);

  const pick = (look: { base: string; accent: string } | null) => {
    setMine(look);
    keepMyLook(look);
    window.dispatchEvent(new CustomEvent(LOOK_EVENT));
    // A member keeps it on their account with the rest of their office look.
    // Once the picker is let go of: a colour dragged across saves once.
    if (signedIn()) {
      window.clearTimeout(colourSave);
      colourSave = window.setTimeout(() => void saveOfficeColours(look), 900);
    }
  };
  const base = mine?.base || OFFICE_LOOKS[0].base;
  const accent = mine?.accent || OFFICE_LOOKS[0].accent;

  return (
    <>
      <div className="ofc-swatches">
        {OFFICE_LOOKS.map((l) => {
          const on = base.toUpperCase() === l.base && accent.toUpperCase() === l.accent;
          return (
            <button
              key={l.id}
              type="button"
              className={`ofc-swatch${on ? " is-on" : ""}`}
              aria-pressed={on}
              onClick={() => pick(l.id === "harbour" ? null : { base: l.base, accent: l.accent })}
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
      <WindowPicker />
    </>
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

/** The open floor's arrangements (lib/officeLayout.ts). */
function LayoutPanel() {
  const [mine, setMine] = useState("board");
  useEffect(() => setMine(myLayout()), []);
  return (
    <>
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
    </>
  );
}

/** The bar's one way to make the office yours (James 2026-12-05: "too many
 *  appearance options at the top. Look, Layout and Customize"): colours, the
 *  open floor's arrangement where the board is, and a member's own sidebars. */
export function CustomizeMenu({ member, onSidebars }: { member: boolean; onSidebars: () => void }) {
  const { open, setOpen, box, menu } = useMenu();
  const [tab, setTab] = useState<"look" | "layout">("look");
  const [canLayout, setCanLayout] = useState(false);
  const [canSidebars, setCanSidebars] = useState(false);
  useEffect(() => {
    if (!open) return;
    const wide = window.innerWidth;
    const commons = document.documentElement.getAttribute("data-office-floor") === "commons";
    setCanLayout(commons && wide >= 1280);
    setCanSidebars(member && wide >= 1180);
  }, [open, member]);
  const shown = canLayout ? tab : "look";

  return (
    <div className="ofc-menu-box" ref={box}>
      <button
        type="button"
        className="weered-btn office-ubar-btn office-ubar-customize"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Colours, layout and your sidebars"
        onClick={() => {
          // A member goes straight to the designer, on its Look tab (James
          // 2026-12-05); it needs the width for its panel beside the page.
          if (member && window.innerWidth >= 1180) {
            setOpen(false);
            onSidebars();
            return;
          }
          setOpen((v) => !v);
        }}
      >
        {ICO_LOOK}
        <span className="office-ubar-word">Customize</span>
      </button>
      {open && (
        <div className="ofc-menu" ref={menu} role="dialog" aria-label="Customize">
          <div className="ofc-menu-title">Make it yours</div>
          {canLayout && (
            <div className="ofc-menu-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={shown === "look"}
                className={shown === "look" ? "is-on" : ""}
                onClick={() => setTab("look")}
              >
                {ICO_LOOK} Colours
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={shown === "layout"}
                className={shown === "layout" ? "is-on" : ""}
                onClick={() => setTab("layout")}
              >
                {ICO_LAYOUT} Layout
              </button>
            </div>
          )}
          {shown === "layout" ? <LayoutPanel /> : <LookPanel />}
          {canSidebars && (
            <button
              type="button"
              className="ofc-menu-item ofc-menu-sidebars"
              onClick={() => {
                setOpen(false);
                onSidebars();
              }}
            >
              <b>✦ Arrange your sidebars</b>
              <i>Move things, add links, lists and pictures.</i>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

/** Someone signed in: their name, their card, and the way out
 *  (components/office/MemberCard.tsx has the card). */
export function MemberChip({ name, avatar }: { name: string; avatar?: string | null }) {
  const { open, setOpen, box, menu } = useMenu();
  const safe = typeof avatar === "string" && /^(https:\/\/|\/(?!\/))/.test(avatar) ? avatar : "";
  const signOut = async () => {
    await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
    try {
      localStorage.removeItem("weered_user");
      localStorage.removeItem("weered:role");
    } catch {}
    // Reply All's own front page; the ECEB office's door on its host.
    window.location.assign(onReplyAll() ? "/" : "/foyer");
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
        <div className="ofc-menu" ref={menu} role="dialog" aria-label="Your card">
          <div className="ofc-menu-title">{name}</div>
          <CardForm />
          <button
            type="button"
            className="ofc-btn is-plain"
            style={{ marginLeft: 0, marginTop: 10 }}
            onClick={signOut}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
