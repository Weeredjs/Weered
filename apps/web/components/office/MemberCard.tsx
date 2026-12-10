"use client";

// A member's card (James 2026-11-30: "Social profile"): who someone at the
// office is. Their picture and name from the account they signed in with, and
// what they added themselves: what they do, their firm, their LinkedIn page
// (api routes/officeAuth.ts, /office/profile). It heads the left rail on the
// office's own host, where Weered's own card is, and it is where they edit it.
// Everyone else on a floor sees the same lines by their name.
//
// It is also theirs to dress up (James, same day: "Bring the toys"): the
// banner, the frame round the picture, the colours of the name and the status
// line are the ones Weered's profile already lets a person choose, and
// Decorate opens that profile.

import React, { useCallback, useEffect, useState } from "react";
import { useWeered } from "../WeeredProvider";
import { useOverlay } from "../overlays/OverlayProvider";
import { frameFx, nameFx } from "@/lib/looks";
import { usePaperBalance } from "@/lib/paperBalance";
import { weeredToast } from "@/lib/toast";
import { onReplyAll } from "@/lib/officeFloors";
import { avatarFill, MY_COLOR_KEY } from "@/lib/avatarColor";
import { readUiPrefs, PREFS_EVENT } from "@/lib/uiPrefs";
import { useFloors } from "./useOffice";
import { FloorMark } from "./OfficeDirectory";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
/** Told to every card on the page when one of them saves. */
const CARD_EVENT = "office:card";

export type Card = { title: string; firm: string; link: string; username?: string };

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
            username: String(j.profile.username || ""),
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

type Dress = {
  avatar: string;
  banner: string;
  nameEffect: string | null;
  avatarFrame: string | null;
  avatarColor: string | null;
  statusText: string;
  statusEmoji: string;
};

/** How the member has dressed their profile: read again whenever they change it. */
function useMyDress(id: string): Dress | null {
  const [dress, setDress] = useState<Dress | null>(null);
  useEffect(() => {
    if (!id) return;
    let off = false;
    const read = () =>
      fetch(`${API}/profile/${encodeURIComponent(id)}`, { credentials: "include" })
        .then((r) => r.json())
        .then((j) => {
          if (off || !j || j.error) return;
          setDress({
            avatar: safePicture(j.avatar),
            banner: safePicture(j.bannerUrl),
            nameEffect: typeof j.nameEffect === "string" ? j.nameEffect : null,
            avatarFrame: typeof j.avatarFrame === "string" ? j.avatarFrame : null,
            avatarColor:
              typeof j.avatarColor === "string" && /^#[0-9a-f]{3,8}$/i.test(j.avatarColor)
                ? j.avatarColor
                : null,
            statusText: String(j.statusText || "").slice(0, 80),
            statusEmoji: String(j.statusEmoji || "").slice(0, 8),
          });
        })
        .catch(() => {});
    void read();
    const events = ["weered:profile:updated", "weered:avatarColor", "weered:profileColors"];
    for (const e of events) window.addEventListener(e, read);
    return () => {
      off = true;
      for (const e of events) window.removeEventListener(e, read);
    };
  }, [id]);
  return dress;
}

/** A few to start from; any emoji can be typed or pasted in. */
const STATUS_PICKS = ["☕", "📞", "📅", "✈️", "🏖️", "🤝", "🎯", "🥞"];

/** The three lines of a card, to fill in, and the status under the name. */
export function CardForm({ onDone }: { onDone?: () => void }) {
  const { card, save } = useMyCard();
  const w = useWeered() as any;
  const meId = String(w?.me?.id || "");
  const [statusText, setStatusText] = useState("");
  const [statusEmoji, setStatusEmoji] = useState("");
  const [statusWas, setStatusWas] = useState("");
  useEffect(() => {
    if (!meId) return;
    fetch(`${API}/profile/${encodeURIComponent(meId)}`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        const t = String(j?.statusText || "").slice(0, 80);
        const e = String(j?.statusEmoji || "").slice(0, 24);
        setStatusText(t);
        setStatusEmoji(e);
        setStatusWas(`${e}|${t}`);
      })
      .catch(() => {});
  }, [meId]);
  // Credentials and a line of bio for the hover card (the pro profile, api
  // lib/proProfile.ts: designations and bio).
  const [creds, setCreds] = useState("");
  const [bio, setBio] = useState("");
  const [proWas, setProWas] = useState("");
  useEffect(() => {
    if (!meId) return;
    fetch(`${API}/office/card/${encodeURIComponent(meId)}`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        const p = j?.profile || j?.pro || {};
        const c = Array.isArray(p.designations) ? p.designations.join(", ") : "";
        const b = String(p.bio || "");
        setCreds(c);
        setBio(b);
        setProWas(`${c}|${b}`);
      })
      .catch(() => {});
  }, [meId]);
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
    let problem = await save({ title, firm, link });
    if (!problem && `${statusEmoji.trim()}|${statusText.trim()}` !== statusWas) {
      const r = await fetch(`${API}/profile/me`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusText: statusText.trim(), statusEmoji: statusEmoji.trim() }),
      })
        .then((x) => x.json())
        .catch(() => null);
      if (r?.ok) {
        setStatusWas(`${statusEmoji.trim()}|${statusText.trim()}`);
        window.dispatchEvent(new CustomEvent("weered:profile:updated"));
      } else problem = "Your status didn't save. Try again.";
    }
    if (!problem && `${creds.trim()}|${bio.trim()}` !== proWas) {
      const r = await fetch(`${API}/office/card`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designations: creds, bio: bio.trim() }),
      })
        .then((x) => x.json())
        .catch(() => null);
      if (r?.ok) setProWas(`${creds.trim()}|${bio.trim()}`);
      else problem = r?.message || "Your credentials and bio didn't save. Try again.";
    }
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
      <label className="ofc-field-label" htmlFor="ofc-card-creds" style={{ marginTop: 8 }}>
        Credentials (on your hover card, never beside your name)
      </label>
      <input
        id="ofc-card-creds"
        className="ofc-text"
        value={creds}
        maxLength={120}
        placeholder="CEBS, CHS"
        onChange={(e) => setCreds(e.target.value)}
      />
      <label className="ofc-field-label" htmlFor="ofc-card-bio" style={{ marginTop: 8 }}>
        A line about you
      </label>
      <input
        id="ofc-card-bio"
        className="ofc-text"
        value={bio}
        maxLength={140}
        placeholder="Twenty years in group benefits for Atlantic employers."
        onChange={(e) => setBio(e.target.value)}
      />
      <label className="ofc-field-label" htmlFor="ofc-card-status" style={{ marginTop: 8 }}>
        Your status
      </label>
      <div style={{ display: "flex", gap: 6 }}>
        <input
          aria-label="Status emoji"
          className="ofc-text"
          style={{ width: 52, textAlign: "center", flex: "none" }}
          value={statusEmoji}
          maxLength={8}
          placeholder="🙂"
          onChange={(e) => setStatusEmoji(e.target.value)}
        />
        <input
          id="ofc-card-status"
          className="ofc-text"
          value={statusText}
          maxLength={80}
          placeholder="In renewals until Friday"
          onChange={(e) => setStatusText(e.target.value)}
        />
      </div>
      <div className="ofc-status-picks" role="group" aria-label="Pick an emoji">
        {STATUS_PICKS.map((e) => (
          <button
            key={e}
            type="button"
            className={`ofc-status-pick${statusEmoji === e ? " is-on" : ""}`}
            aria-pressed={statusEmoji === e}
            onClick={() => setStatusEmoji(statusEmoji === e ? "" : e)}
          >
            {e}
          </button>
        ))}
        <button
          type="button"
          className="ofc-status-pick"
          onClick={() => {
            setStatusEmoji("");
            setStatusText("");
          }}
        >
          Clear
        </button>
      </div>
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

/** Dark or light writing on the floor's accent (each floor picks its own,
 *  pale blue to deep navy): whichever reads. "light" means the accent is dark. */
function useAccentInk(): "dark" | "light" {
  const [ink, setInk] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const read = () => {
      const v = getComputedStyle(document.documentElement).getPropertyValue("--o-c6a15b").trim();
      const hex = /^#([0-9a-f]{6})$/i.exec(v)?.[1];
      const rgb = hex
        ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
        : (/rgba?\(([^)]+)\)/.exec(v)?.[1] || "")
            .split(",")
            .slice(0, 3)
            .map((x) => parseFloat(x));
      if (rgb.length !== 3 || rgb.some((x) => !Number.isFinite(x))) return;
      const [r, g, b] = rgb.map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      setInk(0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? "dark" : "light");
    };
    read();
    // A floor's look can arrive after the card does.
    const t = setTimeout(read, 1500);
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    return () => {
      clearTimeout(t);
      mo.disconnect();
    };
  }, []);
  return ink;
}

/** Sign out here: this site, this browser. Never unlinks Fathom (James's
 *  12-06 ruling on Fathom's side, the same here). */
async function signOutHere() {
  await fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
  try {
    localStorage.removeItem("weered_user");
    localStorage.removeItem("weered:role");
  } catch {}
  window.location.assign(onReplyAll() ? "/" : "/foyer");
}

/** The card at the head of the left rail: the account corner Reply All and
 *  Fathom share (James 2026-12-08: "the same usercorner in both sites"; the
 *  shape is Fathom's, web/components/desk/UserCorner.tsx there). Top to
 *  bottom: the strip (ACCOUNT, @username), the person (face, name, title,
 *  firm, status), the foot (Edit card | Sign out). Reply All's own extras
 *  ride inside it, on James's word: the banner behind the person, the frame
 *  and name colours, Paper, Decorate, LinkedIn. */
export default function MemberCard() {
  const w = useWeered() as any;
  const { openSheet } = useOverlay() as any;
  const me = w?.me;
  const id = String(me?.id || "");
  const name = String(me?.name || me?.username || "").trim();
  const { card } = useMyCard(!!id);
  const handle = String(card?.username || me?.username || "").trim();
  const dress = useMyDress(id);
  const [editing, setEditing] = useState(false);
  const ink = useAccentInk();
  // Weered's play money on the card (James 2026-12-02: "Add the money balance
  // back"): the balance, and today's 25 to claim when it's waiting.
  const { balance: paper, dailyReady, claimDaily } = usePaperBalance();
  // Their firm's mark beside its name, 32 by 32 (James 2026-12-10): the floor
  // of the brokerage they've set as theirs, the one the rail's row shows.
  const floors = useFloors(!!id);
  const [home, setHome] = useState<{ label: string; floor: string } | null>(null);
  useEffect(() => {
    if (!id) return setHome(null);
    const read = () => setHome(readUiPrefs().officeHome ?? null);
    read();
    window.addEventListener(PREFS_EVENT, read);
    return () => window.removeEventListener(PREFS_EVENT, read);
  }, [id]);
  const firmFloor = home ? (floors || []).find((f) => f.id === home.floor) : undefined;
  if (!id) return null;
  const picture = dress?.avatar || safePicture(me?.avatar);
  const banner = dress?.banner || safePicture(me?.bannerUrl);
  const frame = frameFx(dress?.avatarFrame);
  // Behind the picture: the colour they chose in their look, as everywhere
  // else (lib/avatarColor.ts); none chosen, a picture stays see-through and an
  // initial keeps the floor's colour (James 2026-12-10: "Can't change the
  // usercorner avatar background color").
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(MY_COLOR_KEY);
  } catch {}
  const chosen = stored || dress?.avatarColor || null;
  const fill = picture || chosen ? avatarFill(!!picture, name, true, chosen) : "";
  const nfx = nameFx(dress?.nameEffect);
  const status = [dress?.statusEmoji, dress?.statusText].filter(Boolean).join(" ");
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x.charAt(0).toUpperCase())
      .join("") || "?";
  return (
    <section
      className="ofc-ucard"
      data-keep-shape
      data-accent={ink === "light" ? "dark" : "light"}
      aria-label="Your account"
      data-rail="card"
      data-shell-key="card"
      data-shell-region="left"
    >
      <div className="ofc-ucard-strip" data-keep-shape data-ink={ink}>
        <span className="ofc-ucard-kicker">Account</span>
        {handle && <span className="ofc-ucard-id">@{handle}</span>}
      </div>
      <div
        className={`ofc-ucard-person${banner ? " has-banner" : ""}`}
        data-keep-shape
        style={
          banner
            ? ({ ["--ucard-banner" as any]: `url(${banner})` } as React.CSSProperties)
            : undefined
        }
      >
        <div className="ofc-ucard-tools">
          {paper !== null && (
            <button
              type="button"
              className={`ofc-ucard-chip${dailyReady ? " is-ready" : ""}`}
              data-keep-shape
              title={
                dailyReady
                  ? `Paper: ${paper.toLocaleString()}. Claim today's 25`
                  : `Paper: ${paper.toLocaleString()}`
              }
              onClick={async () => {
                const r = await claimDaily();
                if (r.ok) weeredToast.success(`+${r.awarded} Paper. Back tomorrow for more.`);
                else if (r.nextAt) {
                  const h = Math.max(1, Math.ceil((Date.parse(r.nextAt) - Date.now()) / 3600000));
                  weeredToast(`Today's Paper is claimed. More in ${h}h.`);
                }
              }}
            >
              <span aria-hidden>💵</span>
              {paper.toLocaleString()}
              {dailyReady && <span className="ofc-ucard-plus">+25</span>}
            </button>
          )}
          <button
            type="button"
            className="ofc-ucard-chip"
            data-keep-shape
            title="Your picture, banner, frame, name colours and status"
            onClick={() => openSheet?.("profile", { userId: id })}
          >
            Decorate
          </button>
        </div>
        <div className="ofc-ucard-row">
          <span className={`ofc-ucard-face${frame.className ? " has-frame" : ""}`} aria-hidden>
            <span
              className={`ofc-ucard-pic ${frame.className || ""}`}
              style={
                fill
                  ? ({ ...frame.style, ["--ucard-fill" as any]: fill } as React.CSSProperties)
                  : frame.style
              }
              data-keep-shape
            >
              {picture ? <img src={picture} alt="" /> : initials}
            </span>
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              className={`ofc-ucard-name${nfx.className ? ` has-fx ${nfx.className}` : ""}`}
              style={nfx.style}
            >
              {name}
            </div>
            {card?.title && <div className="ofc-ucard-title">{card.title}</div>}
          </div>
        </div>
        <div className="ofc-ucard-rule" />
        <div className="ofc-ucard-co">
          {firmFloor && <FloorMark floor={firmFloor} size={32} />}
          <div style={{ minWidth: 0 }}>
            <div className="ofc-ucard-firm">
              {card?.firm || home?.label || (card ? "Add your firm on your card" : " ")}
              {card?.link && (
                <>
                  {" · "}
                  <a
                    href={card.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ofc-ucard-link"
                  >
                    LinkedIn
                  </a>
                </>
              )}
            </div>
            <div className="ofc-ucard-muted">{status || "No status set"}</div>
          </div>
        </div>
      </div>
      <div className="ofc-ucard-foot" data-keep-shape>
        <button
          type="button"
          data-keep-shape
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? "Close" : "Edit card"}
        </button>
        <button type="button" data-keep-shape onClick={() => void signOutHere()}>
          Sign out
        </button>
      </div>
      {editing && (
        <div className="ofc-ucard-form ofc-mcard-form">
          <CardForm onDone={() => setEditing(false)} />
        </div>
      )}
    </section>
  );
}
