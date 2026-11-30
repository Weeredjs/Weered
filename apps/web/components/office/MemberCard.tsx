"use client";

// A member's card (James 2026-11-30: "Social profile"): who someone at the
// office is. Their picture and name from the account they signed in with, and
// what they added themselves: what they do, their firm, their LinkedIn page
// (api routes/officeAuth.ts, /office/profile). It heads the left rail on the
// office's own host, where Weered's own card is, and it is where they edit it.
// Everyone else on a floor sees the same lines by their name.

import React, { useCallback, useEffect, useState } from "react";
import { useWeered } from "../WeeredProvider";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
/** Told to every card on the page when one of them saves. */
const CARD_EVENT = "office:card";

export type Card = { title: string; firm: string; link: string };

const safePicture = (v: unknown): string =>
  typeof v === "string" && /^(https:\/\/|\/(?!\/))/.test(v) ? v : "";

/** The signed-in member's own card, and a way to save it. */
export function useMyCard(on = true) {
  const [card, setCard] = useState<Card | null>(null);
  const read = useCallback(() => {
    fetch(`${API}/office/profile`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (j?.ok)
          setCard({
            title: String(j.profile.title || ""),
            firm: String(j.profile.firm || ""),
            link: String(j.profile.link || ""),
          });
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!on) return;
    read();
    window.addEventListener(CARD_EVENT, read);
    return () => window.removeEventListener(CARD_EVENT, read);
  }, [on, read]);

  const save = useCallback(async (next: Card): Promise<string> => {
    const r = await fetch(`${API}/office/profile`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!j?.ok) return j?.message || "That didn't save. Try again.";
    window.dispatchEvent(new CustomEvent(CARD_EVENT));
    return "";
  }, []);

  return { card, save };
}

/** The three lines of a card, to fill in. */
export function CardForm({ onDone }: { onDone?: () => void }) {
  const { card, save } = useMyCard();
  const [title, setTitle] = useState("");
  const [firm, setFirm] = useState("");
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!card) return;
    setTitle(card.title);
    setFirm(card.firm);
    setLink(card.link);
  }, [card]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setNote("");
    const problem = await save({ title, firm, link });
    setBusy(false);
    setNote(problem || "Saved.");
    if (!problem) onDone?.();
  };

  return (
    <form
      className="ofc-cardform"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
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
        <button type="submit" className="ofc-btn is-main" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <span className="ofc-menu-note" style={{ marginTop: 0 }} role="status">
          {note}
        </span>
      </div>
    </form>
  );
}

/** The card at the head of the left rail. */
export default function MemberCard() {
  const w = useWeered() as any;
  const me = w?.me;
  const name = String(me?.name || me?.username || "").trim();
  const picture = safePicture(me?.avatar);
  const banner = safePicture(me?.bannerUrl);
  const { card } = useMyCard(!!me?.id);
  const [editing, setEditing] = useState(false);
  if (!me?.id) return null;
  const line = [card?.title, card?.firm].filter(Boolean).join(" · ");

  return (
    <section className="ofc-mcard" aria-label="Your card" data-rail="card" data-shell-key="card">
      <div
        className="ofc-mcard-banner"
        style={banner ? { backgroundImage: `url(${banner})` } : undefined}
        aria-hidden
      />
      <div className="ofc-mcard-row">
        <span className="ofc-mcard-face" aria-hidden>
          {picture ? <img src={picture} alt="" /> : (name || "?").charAt(0).toUpperCase()}
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="ofc-mcard-name">{name}</div>
          <div className="ofc-mcard-line">
            {line || (card ? "Add what you do and your firm" : " ")}
          </div>
        </div>
      </div>
      <div className="ofc-mcard-foot">
        {card?.link ? (
          <a href={card.link} target="_blank" rel="noopener noreferrer" className="ofc-mcard-link">
            LinkedIn
          </a>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="ofc-mcard-edit"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? "Close" : "Edit card"}
        </button>
      </div>
      {editing && (
        <div className="ofc-mcard-form">
          <CardForm onDone={() => setEditing(false)} />
        </div>
      )}
    </section>
  );
}
