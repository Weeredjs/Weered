"use client";

// A member's professional profile on the network's hosts (James 2026-12-05:
// "your company profile, your bio, basically your linked in without your entire
// history of work experience. It should also show recent forum posts... so
// clicking on someones name is legit"). It takes the place of Weered's profile
// sheet on Reply All (components/overlays/sheets/ProfileSheet.tsx).
//
// What they do and where, their own words about themselves and their firm,
// what they specialise in, and what they have posted on the building's open
// floors. The member edits it here; the title, firm and LinkedIn page are the
// same lines as their card (api routes/officeAuth.ts), the rest is
// api routes/proProfile.ts.

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import StatusDot from "./StatusDot";
import FavouriteSpots from "./FavouriteSpots";
import { useMyCard } from "./MemberCard";
import { ago } from "@/lib/officeNews";
import { weeredToast } from "@/lib/toast";
import { onActivate } from "@/lib/a11y";

// The office host's fetch shim sends api.weered.ca to its own /api.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

const SIZES = ["", "1", "2-10", "11-50", "51-200", "201-1000", "1000+"];

type Pro = {
  about: string;
  bio?: string;
  location: string;
  website: string;
  specialties: string[];
  designations: string[];
  languages: string[];
  company: { about: string; website: string; size: string; lines: string[] };
};
type Post = {
  id: string;
  title: string;
  category: string;
  createdAt: string;
  comments: number;
  score: number;
  where: string;
};
type CardData = {
  card: { id: string; name: string; title: string; firm: string; link: string; since?: string };
  pro: Pro;
  posts: Post[];
  counts: { posts: number; replies: number };
  /** Their firm's floor, once its owner (or its domain) confirmed them. */
  affiliation?: { floor: string; name: string; logoUrl: string | null } | null;
};

const safePicture = (v: unknown): string =>
  typeof v === "string" && /^(https:\/\/|\/(?!\/))/.test(v) ? v : "";
const safeWeb = (v: unknown): string => (typeof v === "string" && /^https:\/\//.test(v) ? v : "");
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

function useCardData(id: string) {
  const [data, setData] = useState<CardData | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useCallback(() => {
    fetch(`${API}/office/card/${encodeURIComponent(id)}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.ok) setData(j);
        else setFailed(true);
      })
      .catch(() => setFailed(true));
  }, [id]);
  useEffect(() => {
    if (id) read();
  }, [id, read]);
  return { data, failed, read };
}

function Chips({ list, tone }: { list: string[]; tone?: "gold" }) {
  if (!list.length) return null;
  return (
    <div className="ofc-pp-chips">
      {list.map((t) => (
        <span key={t} className={`ofc-pp-chip${tone ? ` is-${tone}` : ""}`}>
          {t}
        </span>
      ))}
    </div>
  );
}

export default function ProProfile({
  userId,
  isMe,
  name,
  avatar,
  banner,
  onMessage,
  actions,
  ownTools,
  firmLogo,
}: {
  userId: string;
  isMe: boolean;
  name: string;
  avatar?: string | null;
  banner?: string | null;
  onMessage?: () => void;
  /** Friend and block, from the sheet (someone else's profile only). */
  actions?: React.ReactNode;
  /** Their team's logo (the Team tab's editor uploads it), on the firm's card. */
  firmLogo?: string | null;
  /** The member's own picture and look tools, shown in the editor. */
  ownTools?: React.ReactNode;
}) {
  const { data, failed, read } = useCardData(userId);
  const [editing, setEditing] = useState(false);
  const pic = safePicture(avatar);
  const bannerPic = safePicture(banner);

  if (failed && !data)
    return (
      <div className="ofc-pp-empty">
        This profile couldn&apos;t be loaded. Try again in a moment.
      </div>
    );
  if (!data)
    return (
      <div className="ofc-pp">
        <div className="ofc-pp-hero is-loading" />
      </div>
    );

  const { card, pro, posts, counts } = data;
  const aff = data.affiliation || null;
  const headline = [card.title, card.firm].filter(Boolean).join(" · ");
  const web = safeWeb(pro.website);
  const firmWeb = safeWeb(pro.company.website);
  const linkedin = safeWeb(card.link);
  const since = card.since
    ? new Date(card.since).toLocaleDateString("en-CA", { year: "numeric", month: "short" })
    : "";
  const hasFirm = !!(aff || card.firm || pro.company.about || firmWeb || pro.company.lines.length);

  return (
    <div className="ofc-pp">
      <div className="ofc-pp-hero">
        {bannerPic && <img className="ofc-pp-banner" src={bannerPic} alt="" />}
        <div className="ofc-pp-scrim" />
      </div>

      <div className="ofc-pp-head">
        <div
          className={`ofc-pp-face${isMe ? " is-mine" : ""}`}
          title={isMe ? "Change your picture and look" : undefined}
          onClick={isMe ? () => setEditing(true) : undefined}
          onKeyDown={isMe ? onActivate(() => setEditing(true)) : undefined}
          role={isMe ? "button" : undefined}
          tabIndex={isMe ? 0 : undefined}
          aria-label={isMe ? "Change your picture and look" : undefined}
        >
          {pic ? <img src={pic} alt="" /> : <span>{(name || "?").charAt(0).toUpperCase()}</span>}
        </div>
        <div className="ofc-pp-who">
          <h2 className="ofc-pp-name">{name}</h2>
          {headline ? (
            <div className="ofc-pp-headline">{headline}</div>
          ) : isMe ? (
            <div className="ofc-pp-headline is-empty">Add what you do and where.</div>
          ) : null}
          <div className="ofc-pp-meta">
            <StatusDot userId={userId} withLabel size={8} />
            {pro.location && <span>📍 {pro.location}</span>}
            {since && <span>Member since {since}</span>}
          </div>
        </div>
      </div>

      <div className="ofc-pp-actions">
        {isMe ? (
          <button
            type="button"
            className="ofc-pp-btn is-main"
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? "Close the editor" : "Edit profile"}
          </button>
        ) : (
          onMessage && (
            <button type="button" className="ofc-pp-btn is-main" onClick={onMessage}>
              Message
            </button>
          )
        )}
        {linkedin && (
          <a className="ofc-pp-btn" href={linkedin} target="_blank" rel="noopener noreferrer">
            LinkedIn
          </a>
        )}
        {web && (
          <a className="ofc-pp-btn" href={web} target="_blank" rel="noopener noreferrer">
            {hostOf(web)}
          </a>
        )}
        {actions}
      </div>

      <div className="ofc-pp-stats">
        <div>
          <b>{counts.posts}</b>
          <span>{counts.posts === 1 ? "post" : "posts"}</span>
        </div>
        <div>
          <b>{counts.replies}</b>
          <span>{counts.replies === 1 ? "reply" : "replies"}</span>
        </div>
        {pro.designations.length > 0 && (
          <div>
            <b>{pro.designations.slice(0, 3).join(", ")}</b>
            <span>designations</span>
          </div>
        )}
      </div>

      {isMe && editing && ownTools}
      {isMe && editing && (
        <ProEditor
          pro={pro}
          onSaved={() => {
            read();
            setEditing(false);
          }}
        />
      )}

      <div className="ofc-pp-grid">
        <div className="ofc-pp-main">
          <section className="ofc-pp-sec">
            <h3>About</h3>
            {pro.bio && (
              <p className="ofc-pp-text" style={{ fontWeight: 600 }}>
                {pro.bio}
              </p>
            )}
            {pro.about ? (
              <p className="ofc-pp-text">{pro.about}</p>
            ) : (
              <p className="ofc-pp-none">
                {isMe
                  ? "A few lines about you and the work you do. Press Edit profile."
                  : "Nothing here yet."}
              </p>
            )}
          </section>

          {(hasFirm || isMe) && (
            <section className="ofc-pp-sec ofc-pp-firm">
              <h3>The firm</h3>
              {aff && (
                <a className="ofc-pp-aff" href={`/lobby/${encodeURIComponent(aff.floor)}`}>
                  {safePicture(aff.logoUrl) ? (
                    <img src={safePicture(aff.logoUrl)} alt="" />
                  ) : (
                    <span>{aff.name.charAt(0).toUpperCase()}</span>
                  )}
                  <b>{aff.name}</b>
                  <em title="Confirmed by the firm's floor on Reply All">
                    ✓ Confirmed by the firm
                  </em>
                </a>
              )}
              {card.firm && (
                <div className="ofc-pp-firm-head">
                  {safePicture(firmLogo) ? (
                    <img className="ofc-pp-firm-mark is-logo" src={safePicture(firmLogo)} alt="" />
                  ) : (
                    <span className="ofc-pp-firm-mark">{card.firm.charAt(0).toUpperCase()}</span>
                  )}
                  <div>
                    <b>{card.firm}</b>
                    <span>
                      {[
                        pro.company.size && `${pro.company.size} people`,
                        firmWeb && hostOf(firmWeb),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  {firmWeb && (
                    <a
                      className="ofc-pp-btn is-small"
                      href={firmWeb}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Website
                    </a>
                  )}
                </div>
              )}
              {pro.company.about && <p className="ofc-pp-text">{pro.company.about}</p>}
              {pro.company.lines.length > 0 && (
                <>
                  <div className="ofc-pp-label">What the firm does</div>
                  <Chips list={pro.company.lines} />
                </>
              )}
              {!hasFirm && <p className="ofc-pp-none">Your firm, what it does and its website.</p>}
              {isMe && !safePicture(firmLogo) && (
                <p className="ofc-pp-none">
                  Your firm&apos;s logo is your team&apos;s: open Team on the right, then &quot;Edit
                  your team&apos;s look and logo&quot;.
                </p>
              )}
            </section>
          )}

          <section className="ofc-pp-sec">
            <h3>
              On the forum
              {counts.posts > posts.length && <small>{counts.posts} posts</small>}
            </h3>
            {posts.length ? (
              <ul className="ofc-pp-posts">
                {posts.map((p) => (
                  <li key={p.id}>
                    <Link href={`/forum/${p.id}`}>
                      {p.category === "ANNOUNCEMENT" && <span className="ofc-pp-tag">Notice</span>}
                      <b>{p.title}</b>
                    </Link>
                    <span className="ofc-pp-post-meta">
                      {[
                        p.where,
                        ago(String(p.createdAt)),
                        `${p.comments} ${p.comments === 1 ? "reply" : "replies"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ofc-pp-none">
                {isMe ? (
                  <>
                    Nothing posted yet. <Link href="/forum">Start a thread</Link>: what you post on
                    the open floors shows here.
                  </>
                ) : (
                  "Nothing posted on the open floors yet."
                )}
              </p>
            )}
          </section>
        </div>

        {
          <aside className="ofc-pp-side">
            {pro.specialties.length > 0 && (
              <section className="ofc-pp-sec">
                <h3>Specialties</h3>
                <Chips list={pro.specialties} tone="gold" />
              </section>
            )}
            {pro.designations.length > 0 && (
              <section className="ofc-pp-sec">
                <h3>Designations</h3>
                <Chips list={pro.designations} />
              </section>
            )}
            {pro.languages.length > 0 && (
              <section className="ofc-pp-sec">
                <h3>Languages</h3>
                <Chips list={pro.languages} />
              </section>
            )}
            <section className="ofc-pp-sec">
              <h3>Find them</h3>
              <FavouriteSpots userId={userId} />
            </section>
          </aside>
        }
      </div>
    </div>
  );
}

/** The member's own editor: the card's three lines, then the profile. */
function ProEditor({ pro, onSaved }: { pro: Pro; onSaved: () => void }) {
  const { card, save: saveCard } = useMyCard(true);
  const [title, setTitle] = useState("");
  const [firm, setFirm] = useState("");
  const [link, setLink] = useState("");
  const [f, setF] = useState(() => ({
    about: pro.about,
    location: pro.location,
    website: pro.website,
    specialties: pro.specialties.join(", "),
    designations: pro.designations.join(", "),
    languages: pro.languages.join(", "),
    cAbout: pro.company.about,
    cWebsite: pro.company.website,
    cSize: pro.company.size,
    cLines: pro.company.lines.join(", "),
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!card) return;
    setTitle(card.title);
    setFirm(card.firm);
    setLink(card.link);
  }, [card]);
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF((v) => ({ ...v, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const cardErr = await saveCard({ title, firm, link });
    if (cardErr) {
      setErr(cardErr);
      setBusy(false);
      return;
    }
    const r = await fetch(`${API}/office/card`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        about: f.about,
        location: f.location,
        website: f.website,
        specialties: f.specialties,
        designations: f.designations,
        languages: f.languages,
        company: { about: f.cAbout, website: f.cWebsite, size: f.cSize, lines: f.cLines },
      }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (!j?.ok) {
      setErr(j?.message || "That didn't save. Try again.");
      return;
    }
    weeredToast.success("Profile saved.");
    onSaved();
  };

  return (
    <form className="ofc-pp-edit" onSubmit={submit}>
      <div className="ofc-pp-edit-grid">
        <label>
          What you do
          <input
            className="ofc-text"
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Group benefits advisor"
          />
        </label>
        <label>
          Firm
          <input
            className="ofc-text"
            value={firm}
            maxLength={80}
            onChange={(e) => setFirm(e.target.value)}
            placeholder="Your firm"
          />
        </label>
        <label>
          Where
          <input
            className="ofc-text"
            value={f.location}
            maxLength={60}
            onChange={set("location")}
            placeholder="Halifax, NS"
          />
        </label>
        <label>
          LinkedIn
          <input
            className="ofc-text"
            value={link}
            maxLength={200}
            onChange={(e) => setLink(e.target.value)}
            placeholder="linkedin.com/in/your-name"
          />
        </label>
        <label className="is-wide">
          About you
          <textarea
            className="ofc-text"
            rows={4}
            value={f.about}
            maxLength={1500}
            onChange={set("about")}
            placeholder="Who you work with, what you're known for, what you like to talk about."
          />
        </label>
        <label>
          Your website
          <input
            className="ofc-text"
            value={f.website}
            maxLength={200}
            onChange={set("website")}
            placeholder="yourfirm.ca"
          />
        </label>
        <label>
          Languages
          <input
            className="ofc-text"
            value={f.languages}
            onChange={set("languages")}
            placeholder="English, French"
          />
        </label>
        <label className="is-wide">
          Specialties <small>commas between</small>
          <input
            className="ofc-text"
            value={f.specialties}
            onChange={set("specialties")}
            placeholder="Group benefits, ASO, pooled drug, small business"
          />
        </label>
        <label className="is-wide">
          Designations
          <input
            className="ofc-text"
            value={f.designations}
            onChange={set("designations")}
            placeholder="CEBS, CHS, CFP"
          />
        </label>
        <div className="ofc-pp-label is-wide">The firm</div>
        <label className="is-wide">
          About the firm
          <textarea
            className="ofc-text"
            rows={3}
            value={f.cAbout}
            maxLength={1000}
            onChange={set("cAbout")}
            placeholder="What the firm does and who for."
          />
        </label>
        <label>
          Firm website
          <input
            className="ofc-text"
            value={f.cWebsite}
            maxLength={200}
            onChange={set("cWebsite")}
            placeholder="yourfirm.ca"
          />
        </label>
        <label>
          People at the firm
          <select className="ofc-text" value={f.cSize} onChange={set("cSize")}>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s || "Not said"}
              </option>
            ))}
          </select>
        </label>
        <label className="is-wide">
          What the firm does <small>commas between</small>
          <input
            className="ofc-text"
            value={f.cLines}
            onChange={set("cLines")}
            placeholder="Group benefits, group retirement, life, disability"
          />
        </label>
      </div>
      {err && <div className="ofc-pp-err">{err}</div>}
      <div className="ofc-pp-edit-foot">
        <button type="submit" className="ofc-pp-btn is-main" disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </button>
      </div>
    </form>
  );
}
