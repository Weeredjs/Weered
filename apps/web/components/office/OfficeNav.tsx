"use client";

// The left rail's menu on the office's own host (James 2026-12-01: "The
// navigation in the left rail should not be firms. ... just home I guess. Then
// your brokerage or your association ... Editable. Have 'Edit' right on the
// button. Then have a forum in there. Then a 'My places' then a Recents list").
//
//   Home              the Commons, the network's own floor
//   Your brokerage    the member's own place, named by them, with Edit on it
//                     (uiPrefs.officeHome, kept on their account)
//   Forum             the Commons' forum
//   Tools             the network's free tools (app/net/tools), the paycheque calculator first
//   My places         the office floors they belong to (api GET /me/lobbies)
//   Recent            the floors and rooms they last opened here (this browser:
//                     the office's host keeps its own, so only office places)
import FathomRow from "./FathomRow";
import MyOfficeRow from "./MyOfficeRow";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWeered } from "../WeeredProvider";
import { useFloors } from "./useOffice";
import { FloorMark } from "./OfficeDirectory";
import type { OfficeFloor } from "@/lib/officeFloors";
import { readUiPrefs, saveUiPrefsToAccount, PREFS_EVENT } from "@/lib/uiPrefs";
import { LOBBY_VIEW_EVENT } from "@/lib/lobbyChrome";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const RECENT_KEY = "office:recent:v1";
const COMMONS = "commons";

type Place = { href: string; label: string };

function readRecent(): Place[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v)
      ? v.filter((p) => p && typeof p.href === "string" && typeof p.label === "string").slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function Row({
  href,
  icon,
  label,
  active,
  onClick,
  badge,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  /** Right after the name (the firm's confirmed tick). */
  badge?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={
        "weered-left-link rounded-xl border px-3 py-2.5 transition-all flex items-center gap-2.5 " +
        (active
          ? "weered-left-link-active border-violet-500/25 bg-violet-500/12"
          : "border-white/[.06] bg-white/[.02] hover:bg-white/[.06] hover:border-white/[.12]")
      }
    >
      <span className="text-[15px] opacity-70">{icon}</span>
      <span className="flex-1 font-semibold text-[13px] ofc-nav-name" title={label}>
        <span className="ofc-nav-text">{label}</span>
        {badge}
      </span>
      {children}
    </Link>
  );
}

export default function OfficeNav({ pathname }: { pathname: string }) {
  const w = useWeered() as any;
  const signedIn = !!w?.me?.id;
  const floors = useFloors(true);
  const [home, setHome] = useState<{ label: string; floor: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [mine, setMine] = useState<string[]>([]);
  const [recent, setRecent] = useState<Place[]>([]);
  const [view, setView] = useState("");

  // Their own place, as the account keeps it. Signed out, none: the browser's
  // copy of the last member's prefs isn't the visitor's.
  useEffect(() => {
    const read = () => setHome(signedIn ? (readUiPrefs().officeHome ?? null) : null);
    read();
    window.addEventListener(PREFS_EVENT, read);
    return () => window.removeEventListener(PREFS_EVENT, read);
  }, [signedIn]);

  // Whether their firm has confirmed them (api routes/floorAffiliation.ts,
  // James 2026-12-05: only the floor's owner, or its domain, confirms).
  const [aff, setAff] = useState<{ floor: string; status: string } | null | undefined>(undefined);
  const [affTick, setAffTick] = useState(0);
  useEffect(() => {
    if (!signedIn) return setAff(null);
    let off = false;
    fetch(`${API}/office/affiliation/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !off && setAff(j?.affiliation || null))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [signedIn, affTick]);
  const askFirm = async (floor: string) => {
    await fetch(`${API}/floors/${encodeURIComponent(floor)}/people/ask`, {
      method: "POST",
      credentials: "include",
    }).catch(() => null);
    setAffTick((t) => t + 1);
  };

  // The floors they belong to.
  useEffect(() => {
    if (!signedIn) return setMine([]);
    let off = false;
    fetch(`${API}/me/lobbies`, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (!off && Array.isArray(j?.lobbies)) setMine(j.lobbies.map((l: any) => String(l.id)));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [signedIn]);

  // Each office place opened here goes to the top of Recent.
  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of floors || []) {
      m.set(`/lobby/${f.id}`, f.name);
      for (const r of f.roomList || []) m.set(`/room/${r.id}`, `${r.name} · ${f.name}`);
    }
    return m;
  }, [floors]);
  // Which floor a place is on, for its logo (James 2026-12-05: "Those return
  // icons will have to be the logos").
  const floorAt = useMemo(() => {
    const m = new Map<string, OfficeFloor>();
    for (const f of floors || []) {
      m.set(`/lobby/${f.id}`, f);
      for (const r of f.roomList || []) m.set(`/room/${r.id}`, f);
    }
    return m;
  }, [floors]);
  // Home and Forum both open the Commons; the page may already be there with
  // the other tab showing, so ask it outright (James 2026-12-10: from the
  // forum, Home in the rail didn't go home).
  const askLobby = (v: string | null) => {
    setView(v || "");
    window.dispatchEvent(
      new CustomEvent(LOBBY_VIEW_EVENT, { detail: { lobbyId: COMMONS, view: v } }),
    );
  };
  // The rail lights the tab the lobby is actually showing, whichever way it got there.
  useEffect(() => {
    const d = document.documentElement;
    const read = () => {
      const at = d.getAttribute("data-weered-view");
      if (at) setView(at === "feed" ? "feed" : "");
    };
    const mo = new MutationObserver(read);
    mo.observe(d, { attributes: true, attributeFilter: ["data-weered-view"] });
    return () => mo.disconnect();
  }, []);
  const mark = (f: OfficeFloor | undefined, fallback: string) =>
    f ? <FloorMark floor={f} size={24} /> : fallback;
  useEffect(() => {
    setView(new URLSearchParams(window.location.search).get("view") || "");
    const at = (pathname.match(/^\/(?:lobby|room)\/[A-Za-z0-9_-]{1,64}$/) || [])[0];
    const label = at && names.get(at);
    const list = readRecent();
    if (at && label) {
      const next = [{ href: at, label }, ...list.filter((p) => p.href !== at)].slice(0, 8);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      setRecent(next);
    } else setRecent(list);
  }, [pathname, names]);

  // A new member's Recent starts with somewhere to go (James 2026-12-06: "Have
  // the common spaces like poker, cowork, etc in their recents. Just up and
  // running out of the gate"): their firm's floor, the Commons, then the
  // shared spaces. Once per browser; what they open themselves comes first.
  useEffect(() => {
    if (!signedIn || !names.size || aff === undefined) return;
    try {
      if (localStorage.getItem(`${RECENT_KEY}:seeded`)) return;
      const cur = readRecent();
      const want = [
        aff?.status === "approved" ? `/lobby/${aff.floor}` : "",
        `/lobby/${COMMONS}`,
        "/lobby/cowork",
        "/lobby/poker",
        "/lobby/study-hall",
      ].filter((h) => h && names.get(h) && !cur.some((p) => p.href === h));
      const next = [...cur, ...want.map((href) => ({ href, label: names.get(href)! }))].slice(0, 8);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      localStorage.setItem(`${RECENT_KEY}:seeded`, "1");
      setRecent(next);
    } catch {}
  }, [signedIn, names, aff]);

  const suites = (floors || []).filter((f) => f.kind !== "commons");
  const firmFloor = home ? (floors || []).find((f) => f.id === home.floor) : undefined;
  const places = (floors || []).filter(
    (f) => f.id !== COMMONS && f.id !== home?.floor && mine.includes(f.id),
  );
  const onCommons = pathname === `/lobby/${COMMONS}` || pathname === "/";
  const shownRecent = recent.filter((p) => p.href !== pathname).slice(0, 5);

  // My places, Recent and Reply All's pages are a section of their own
  // ("recent"), so "On this floor" sits right under the menu as on Weered
  // (James 2026-12-02); drawn into the rail beside the others, in the order the
  // member's layout gives it.
  const box = useRef<HTMLDivElement | null>(null);
  const [rail, setRail] = useState<Element | null>(null);
  useEffect(() => setRail(box.current?.closest(".weered-left-inner") ?? null), []);

  const lower = (
    <div
      className="weered-left-section ofc-places"
      data-rail="recent"
      data-shell-key="recent"
      data-shell-region="left"
    >
      <div className="ofc-nav">
        <div className="ofc-nav-head">My places</div>
        {places.length ? (
          places.map((f) => (
            <Row
              key={f.id}
              href={`/lobby/${f.id}`}
              icon={mark(f, "◇")}
              label={f.name}
              active={pathname === `/lobby/${f.id}`}
            />
          ))
        ) : (
          <div className="ofc-nav-hint">Floors you join land here.</div>
        )}

        <div className="ofc-nav-head">Recent</div>
        {shownRecent.length ? (
          shownRecent.map((p) => (
            <Row key={p.href} href={p.href} icon={mark(floorAt.get(p.href), "↺")} label={p.label} />
          ))
        ) : (
          <div className="ofc-nav-hint">Places you open show up here.</div>
        )}

        {/* Reply All's own pages (app/net). */}
        <nav className="ofc-nav-foot" aria-label="About Reply All">
          {["About", "Features", "Pricing", "Contact", "Terms", "Privacy", "Guidelines"].map(
            (x) => (
              <Link key={x} href={`/${x.toLowerCase()}`}>
                {x}
              </Link>
            ),
          )}
        </nav>
      </div>
    </div>
  );

  return (
    <div className="ofc-nav" ref={box}>
      {/* The Commons by its own address: "/" on the ECEB host is the Review Room's door. */}
      <Row
        href={`/lobby/${COMMONS}`}
        icon="⌂"
        label="Home"
        active={onCommons && view !== "feed"}
        onClick={() => askLobby(null)}
      />

      {/* Their own office, the briefcase (James 2026-12-05). */}
      <MyOfficeRow pathname={pathname} />

      <div className="ofc-nav-mine">
        <Row
          href={home ? `/lobby/${home.floor}` : "#"}
          icon={mark(firmFloor, "▤")}
          label={home?.label || "Your brokerage"}
          // Not set yet: the button itself opens the editor.
          onClick={
            home
              ? undefined
              : (e) => {
                  e.preventDefault();
                  if (signedIn) setEditing(true);
                }
          }
          active={!!home && pathname === `/lobby/${home.floor}`}
          badge={
            home &&
            firmFloor &&
            aff?.floor === home.floor &&
            aff.status === "approved" && (
              <span
                className="ofc-nav-check"
                title={`Confirmed by ${firmFloor.name}`}
                aria-label={`Confirmed by ${firmFloor.name}`}
              >
                ✓
              </span>
            )
          }
        >
          {signedIn && (
            <button
              type="button"
              className="ofc-nav-edit"
              aria-expanded={editing}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setEditing((v) => !v);
              }}
            >
              Edit
            </button>
          )}
        </Row>
        {editing && (
          <HomeForm
            current={home}
            suites={suites.map((f) => ({ id: f.id, name: f.name }))}
            onDone={(next) => {
              setEditing(false);
              if (next !== undefined) setHome(next);
              if (next?.floor) void askFirm(next.floor);
            }}
          />
        )}
        {home &&
          firmFloor &&
          !editing &&
          aff?.floor === home.floor &&
          aff.status === "requested" && (
            <div className="ofc-nav-hint">
              Asked. Waiting for {firmFloor.name}&apos;s owner to confirm you.
            </div>
          )}
        {home && firmFloor && !editing && aff !== undefined && aff?.floor !== home.floor && (
          <div className="ofc-nav-hint">
            Not confirmed by {firmFloor.name} yet.{" "}
            <button type="button" className="ofc-nav-edit" onClick={() => void askFirm(home.floor)}>
              Ask them to confirm you
            </button>
          </div>
        )}
        {!home && !editing && (
          <div className="ofc-nav-hint">
            {signedIn
              ? "Your brokerage or association. Edit to set it."
              : "Sign in to set your brokerage or association."}
          </div>
        )}
        {home && !firmFloor && floors && (
          <div className="ofc-nav-hint">
            That floor isn&apos;t in the building any more. Edit it.
          </div>
        )}
      </div>

      <Row
        href={`/lobby/${COMMONS}?view=feed`}
        icon="☷"
        label="Forum"
        active={onCommons && view === "feed"}
        onClick={() => askLobby("feed")}
      />
      <Row href="/tools" icon="⚒" label="Tools" active={pathname.startsWith("/tools")} />
      {signedIn && <FathomRow />}

      {rail && createPortal(lower, rail)}
    </div>
  );
}

/** Name your own place and pick its floor. Saved to the account. */
function HomeForm({
  current,
  suites,
  onDone,
}: {
  current: { label: string; floor: string } | null;
  suites: { id: string; name: string }[];
  onDone: (next?: { label: string; floor: string } | null) => void;
}) {
  const [label, setLabel] = useState(current?.label || "");
  const [floor, setFloor] = useState(current?.floor || suites[0]?.id || "");
  const [note, setNote] = useState("");
  const pick = (id: string) => {
    setFloor(id);
    const named = suites.find((s) => s.id === id)?.name;
    if (named && (!label || suites.some((s) => s.name === label))) setLabel(named);
  };
  const save = async () => {
    const name = label.trim() || suites.find((s) => s.id === floor)?.name || "";
    if (!name || !floor) return setNote("Pick a floor.");
    const next = { label: name.slice(0, 48), floor };
    const res = await saveUiPrefsToAccount({ officeHome: next });
    if (res !== "ok") return setNote("That didn't save. Try again.");
    onDone(next);
  };
  return (
    <form
      className="ofc-nav-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="ofc-field-label" htmlFor="ofc-nav-floor">
        Which floor
      </label>
      <select
        id="ofc-nav-floor"
        className="ofc-text"
        value={floor}
        onChange={(e) => pick(e.target.value)}
      >
        {suites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <label className="ofc-field-label" htmlFor="ofc-nav-label" style={{ marginTop: 7 }}>
        Call it
      </label>
      <input
        id="ofc-nav-label"
        className="ofc-text"
        value={label}
        maxLength={48}
        placeholder="Your brokerage"
        onChange={(e) => setLabel(e.target.value)}
      />
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8 }}>
        <button type="submit" className="ofc-btn is-main">
          Save
        </button>
        <button type="button" className="ofc-btn" onClick={() => onDone()}>
          Cancel
        </button>
        <span className="ofc-menu-note" style={{ marginTop: 0 }} role="status">
          {note}
        </span>
      </div>
    </form>
  );
}
