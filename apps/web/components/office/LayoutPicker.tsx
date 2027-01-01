"use client";

// How the open floor's middle is arranged, as buttons: in the bar's Customize
// menu for a visitor (BarMenus.tsx), and on the designer's Layouts tab for a
// member (components/shell/ShellDesignPanels.tsx).

import React, { useEffect, useState } from "react";
import { hasAccount } from "@/lib/hasAccount";
import {
  FIRST_LAYOUT,
  LAYOUT_CHANGED,
  OFFICE_LAYOUTS,
  keepLayout,
  myLayout,
} from "@/lib/officeLayout";

/** A layout as a small diagram of what it puts on the floor. */
function LayoutGlyph({ id }: { id: string }) {
  const s = { fill: "currentColor", opacity: 0.85 };
  const dim = { fill: "currentColor", opacity: 0.28 };
  return (
    <svg width="46" height="30" viewBox="0 0 46 30" aria-hidden>
      <rect x="0" y="0" width="8" height="30" rx="1.5" {...dim} />
      <rect x="38" y="0" width="8" height="30" rx="1.5" {...dim} />
      {id === "feed" && (
        <>
          <rect x="11" y="0" width="24" height="12" rx="1.5" {...s} />
          <rect x="11" y="14" width="24" height="7" rx="1.5" {...s} />
          <rect x="11" y="23" width="24" height="7" rx="1.5" {...s} />
        </>
      )}
      {id === "building" && (
        <>
          <rect x="10" y="0" width="26" height="24" rx="1.5" {...s} />
          <rect x="10" y="26" width="7.5" height="4" rx="1.2" {...s} />
          <rect x="19.25" y="26" width="7.5" height="4" rx="1.2" {...s} />
          <rect x="28.5" y="26" width="7.5" height="4" rx="1.2" {...s} />
        </>
      )}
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
export default function LayoutPicker({ note = "" }: { note?: string }) {
  const [mine, setMine] = useState(FIRST_LAYOUT);
  const [member, setMember] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const read = () => setMine(myLayout());
    read();
    setMember(hasAccount());
    window.addEventListener(LAYOUT_CHANGED, read);
    return () => window.removeEventListener(LAYOUT_CHANGED, read);
  }, []);
  const pick = async (id: string) => {
    setMine(id);
    const kept = await keepLayout(id);
    setFailed(!kept);
    if (!kept) setMine(myLayout());
  };
  return (
    <>
      {OFFICE_LAYOUTS.map((l) => (
        <button
          key={l.id}
          type="button"
          className={`ofc-layout${mine === l.id ? " is-on" : ""}`}
          aria-pressed={mine === l.id}
          onClick={() => void pick(l.id)}
        >
          <LayoutGlyph id={l.id} />
          <span>
            <b>{l.name}</b>
            <i>{l.note}</i>
          </span>
        </button>
      ))}
      <div className="ofc-menu-note" role={failed ? "alert" : undefined}>
        {failed
          ? "That didn't save, so it's still as it was. Try again."
          : `${member ? "Kept with your account, on every device." : "Kept in this browser."} ${note}`}
      </div>
    </>
  );
}
