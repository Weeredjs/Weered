"use client";

// "Get one" (James 2026-12-06): a business owner watching a broker present in
// Reply All asks "where am I and how do I get one?". The answer is on the
// floor itself: a floor like this, opened in five minutes (app/net/firm). The
// floor it was pressed on goes along, so the broker who brought them is known.

import React from "react";
import { DeskItem } from "./DeskMenu";

export default function GetOne({
  lobbyId,
  floating = false,
  item = false,
}: {
  lobbyId: string;
  floating?: boolean;
  /** A tile in the front desk's menu (DeskMenu.tsx). */
  item?: boolean;
}) {
  const href = `/firm?ref=${encodeURIComponent(lobbyId)}`;
  if (item)
    return (
      <DeskItem
        icon="floor"
        label="Get a floor like this"
        hint="Your firm's own, in five minutes"
        href={href}
        external
      />
    );
  if (!floating)
    return (
      <a
        className="office-frontdesk-btn"
        href={href}
        title="Your own firm's floor, in five minutes"
      >
        Get a floor like this
      </a>
    );
  return (
    <a className="ofc-getone" href={href} title="Your own firm's floor, in five minutes">
      <style>{`.ofc-getone{position:fixed;left:16px;bottom:16px;z-index:60;display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;
        background:rgba(6,16,32,.9);border:1px solid rgba(239,159,39,.55);color:#F6C36A;font-size:13px;font-weight:700;text-decoration:none;
        box-shadow:0 8px 24px rgba(0,0,0,.4);backdrop-filter:blur(8px)}
      .ofc-getone:hover{background:rgba(239,159,39,.15)}
      @media (max-width:820px){.ofc-getone{bottom:72px}}`}</style>
      Get a floor like this
    </a>
  );
}
