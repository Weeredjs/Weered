"use client";

// Reply All's search, in the top bar (James 2026-12-06: "Should we have a
// search bar? Up top like weered?"). People, floors, rooms and forum posts,
// only what the asker may see (api routes/officeSearch.ts). On a phone it's a
// button that opens the box across the screen.

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useOverlay } from "../overlays/OverlayProvider";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Person = {
  id: string;
  name: string;
  avatar: string | null;
  title: string;
  firm: string;
  confirmed: boolean;
  credentials: string;
};
type Floor = { id: string; name: string; logoUrl: string | null };
type Room = { id: string; name: string; floor: string; floorName: string };
type Post = { id: string; title: string; floor: string; floorName: string };
type Found = { people: Person[]; floors: Floor[]; rooms: Room[]; posts: Post[] };

const safeImg = (u: string | null) => (u && /^(https:\/\/|\/(?!\/))/.test(u) ? u : "");

export default function OfficeSearch() {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const router = useRouter();
  const { openSheet } = useOverlay();

  useEffect(() => {
    const k = q.trim();
    if (k.length < 2) return setFound(null);
    let off = false;
    const t = setTimeout(() => {
      fetch(`${API}/office/search?q=${encodeURIComponent(k)}`, {
        credentials: "include",
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => !off && j?.ok && setFound(j))
        .catch(() => {});
    }, 220);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [q]);

  useEffect(() => {
    const down = (e: MouseEvent) =>
      box.current && !box.current.contains(e.target as Node) && (setOpen(false), setWide(false));
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setWide(false);
        input.current?.blur();
      }
    };
    document.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const go = (fn: () => void) => {
    setOpen(false);
    setWide(false);
    setQ("");
    fn();
  };
  const none =
    found &&
    !found.people.length &&
    !found.floors.length &&
    !found.rooms.length &&
    !found.posts.length;

  return (
    <div ref={box} className={`ofc-search${wide ? " is-wide" : ""}`}>
      <style>{CSS}</style>
      <button
        type="button"
        className="ofc-search-btn"
        aria-label="Search Reply All"
        onClick={() => {
          setWide(true);
          setTimeout(() => input.current?.focus(), 30);
        }}
      >
        <Lens />
      </button>
      <div className="ofc-search-field">
        <Lens />
        <input
          ref={input}
          value={q}
          placeholder="Search people, firms, rooms, posts"
          aria-label="Search Reply All"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
        />
      </div>
      {open && q.trim().length >= 2 && (
        <div className="ofc-search-pop" role="listbox" aria-label="Results">
          {!found ? (
            <div className="ofc-search-none">Looking…</div>
          ) : none ? (
            <div className="ofc-search-none">Nothing for &ldquo;{q.trim()}&rdquo;.</div>
          ) : (
            <>
              {found.people.length > 0 && <div className="ofc-search-h">People</div>}
              {found.people.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="ofc-search-row"
                  onClick={() => go(() => openSheet("profile", { userId: p.id }))}
                >
                  {safeImg(p.avatar) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={safeImg(p.avatar)} alt="" />
                  ) : (
                    <i>{p.name.charAt(0).toUpperCase()}</i>
                  )}
                  <span>
                    <b>
                      {p.name}
                      {p.credentials && <small> {p.credentials}</small>}
                    </b>
                    <em>
                      {[p.title, p.firm].filter(Boolean).join(" · ")}
                      {p.confirmed && <span className="ofc-search-tick"> ✓</span>}
                    </em>
                  </span>
                </button>
              ))}
              {found.floors.length > 0 && <div className="ofc-search-h">Floors</div>}
              {found.floors.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="ofc-search-row"
                  onClick={() => go(() => router.push(`/lobby/${encodeURIComponent(f.id)}`))}
                >
                  {safeImg(f.logoUrl) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={safeImg(f.logoUrl)} alt="" className="is-mark" />
                  ) : (
                    <i>▤</i>
                  )}
                  <span>
                    <b>{f.name}</b>
                  </span>
                </button>
              ))}
              {found.rooms.length > 0 && <div className="ofc-search-h">Rooms</div>}
              {found.rooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="ofc-search-row"
                  onClick={() => go(() => router.push(`/room/${encodeURIComponent(r.id)}`))}
                >
                  <i>◉</i>
                  <span>
                    <b>{r.name}</b>
                    {r.floorName && <em>{r.floorName}</em>}
                  </span>
                </button>
              ))}
              {found.posts.length > 0 && <div className="ofc-search-h">Forum</div>}
              {found.posts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="ofc-search-row"
                  onClick={() => go(() => router.push(`/forum/${encodeURIComponent(p.id)}`))}
                >
                  <i>☷</i>
                  <span>
                    <b>{p.title}</b>
                    {p.floorName && <em>{p.floorName}</em>}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Lens() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

const CSS = `
div.ofc-search{position:relative;flex:0 1 320px;min-width:150px}
/* The bar's other buttons keep their words on one line; the search gives way
   first (James 2026-12-06: it squished his name onto two lines). */
html[data-pro-host] .ofc-member, html[data-pro-host] .ofc-member .office-ubar-word{white-space:nowrap;flex-shrink:0}
html[data-pro-host] .ofc-menu-box, html[data-pro-host] .office-ubar-directory{flex-shrink:0}
.ofc-search-btn{display:none;appearance:none;cursor:pointer;width:36px;height:36px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:rgba(10,29,53,.75);color:#EEF3F9;align-items:center;justify-content:center}
.ofc-search-field{display:flex;align-items:center;gap:8px;height:36px;padding:0 12px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:rgba(10,29,53,.75);color:rgba(170,186,206,.9)}
.ofc-search-field:focus-within{border-color:rgba(239,159,39,.6)}
div.ofc-search .ofc-search-field input{flex:1;min-width:0;height:auto!important;appearance:none;border:none!important;background:transparent!important;box-shadow:none!important;padding:0!important;margin:0!important;border-radius:0!important;color:#EEF3F9;font:inherit;font-size:13.5px;outline:none}
.ofc-search-pop{position:absolute;top:calc(100% + 6px);left:0;right:0;min-width:320px;z-index:9200;max-height:min(70vh,520px);overflow:auto;padding:6px;border-radius:12px;background:linear-gradient(180deg,#132c4d,#0e2340);border:1px solid rgba(239,159,39,.35);box-shadow:0 20px 50px rgba(0,0,0,.55)}
.ofc-search-h{padding:8px 8px 4px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:rgba(170,186,206,.85);font-weight:700}
.ofc-search-row{appearance:none;cursor:pointer;width:100%;display:flex;align-items:center;gap:10px;padding:7px 8px;border:none;border-radius:8px;background:none;color:#EEF3F9;font:inherit;text-align:left}
.ofc-search-row:hover,.ofc-search-row:focus-visible{background:rgba(255,255,255,.06);outline:none}
.ofc-search-row img,.ofc-search-row i{width:30px;height:30px;flex:0 0 30px;border-radius:50%;object-fit:cover;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-weight:800;font-size:13px;background:rgba(239,159,39,.16);color:#F6C36A}
.ofc-search-row img.is-mark{border-radius:7px;object-fit:contain;background:rgba(255,255,255,.04)}
.ofc-search-row span{display:flex;flex-direction:column;min-width:0}
.ofc-search-row b{font-size:13.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-search-row b small{font-size:11px;color:#F6C36A;font-weight:700}
.ofc-search-row em{font-style:normal;font-size:12px;color:rgba(170,186,206,.88);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-search-tick{color:#EF9F27;font-weight:900}
.ofc-search-none{padding:12px 10px;font-size:13px;color:rgba(170,186,206,.9)}
@media (max-width:820px){
  div.ofc-search{flex:0 0 auto;min-width:0}
  .ofc-search-btn{display:inline-flex}
  .ofc-search-field{display:none}
  div.ofc-search.is-wide{position:fixed;top:10px;left:10px;right:10px;z-index:9300}
  .ofc-search.is-wide .ofc-search-btn{display:none}
  .ofc-search.is-wide .ofc-search-field{display:flex;height:44px;background:#0e2340}
  .ofc-search-pop{min-width:0}
}
`;
