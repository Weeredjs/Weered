"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import SiteFooter from "./SiteFooter";
import { LogoMenu } from "./LogoMenu";
import { onActivate } from "@/lib/a11y";
import { poll } from "@/lib/floodMode";
import { NO_SHELL_ROUTES } from "../lib/lobbyThemes";
import { useShellDesign } from "../lib/shellDesign";
import { useWeered } from "./WeeredProvider";
import { isGuestSession } from "../lib/guestSession";
import { hasAccount } from "../lib/hasAccount";
import { isProHost } from "../lib/officeFloors";
import LeftRailStack from "./shell/LeftRailStack";
import UniversalBar from "./shell/UniversalBar";
import CalendarOverlay from "./office/CalendarOverlay";
import { useOfficeSkin } from "./useOfficeSkin";

// Folded, the sidebar stays mounted and only hides: its card sets the page's
// avatar frame and colours (UserCorner), and it opens again where it was.
function LeftRailScroll({ children, folded }: { children: React.ReactNode; folded: boolean }) {
  const [hovered, setHovered] = useState(false);
  // The rail opens at its top, its card whole (it opened scrolled, the name
  // half cut off); late content never pulls it down.
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!folded && ref.current) ref.current.scrollTop = 0;
  }, [folded]);

  return (
    <aside
      ref={ref}
      className={`weered-left${folded ? " is-folded" : ""}`}
      aria-hidden={folded || undefined}
      data-rail-hover={hovered ? "1" : "0"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <style>{`
        .weered-left {
          overflow-y: scroll !important;
          overflow-x: hidden !important;
          scrollbar-gutter: stable !important;
          scrollbar-width: thin !important;
          scrollbar-color: transparent transparent !important;
          overflow-anchor: none;
        }
        .weered-left::-webkit-scrollbar { width: 6px !important; }
        .weered-left::-webkit-scrollbar-track { background: transparent !important; }
        .weered-left::-webkit-scrollbar-thumb { background: transparent !important; border: none !important; background-clip: unset !important; }
        .weered-left[data-rail-hover="1"] {
          scrollbar-color: rgba(148,163,184,.25) transparent !important;
        }
        .weered-left[data-rail-hover="1"]::-webkit-scrollbar-thumb {
          background: rgba(148,163,184,.25) !important;
          border-radius: 999px !important;
        }
      `}</style>
      {children}
    </aside>
  );
}

// Hide, as a handle in the gap beside the sidebar, halfway down: never over
// its card's banner or a section's title. A zero-width item that gives back the
// gap it sits in (styles/51-start.css).
function LeftRailHandle({ onHide }: { onHide: () => void }) {
  return (
    <div className="weered-left-handle">
      <button type="button" title="Hide sidebar" aria-label="Hide sidebar" onClick={onHide}>
        {ICO_COLLAPSE_LEFT}
      </button>
    </div>
  );
}

// The bare-route list lives in lib/lobbyThemes, shared with the pre-paint script.

const ICO_NAV = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
  >
    <path d="M4 7h16M4 12h12M4 17h16" />
  </svg>
);
const ICO_PRESENCE = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5.5 21v-1.5A5 5 0 0110.5 14h3a5 5 0 015 5.5V21" />
  </svg>
);
const ICO_STAR = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="currentColor"
    stroke="currentColor"
    strokeWidth="1"
    strokeLinejoin="round"
    opacity=".85"
  >
    <polygon points="12 2.5 14.9 8.5 21.5 9.3 16.7 13.9 17.8 20.5 12 17.3 6.2 20.5 7.3 13.9 2.5 9.3 9.1 8.5 12 2.5" />
  </svg>
);

const LEFT_ICONS = [
  { id: "nav", icon: ICO_NAV, label: "Navigate" },
  { id: "presence", icon: ICO_PRESENCE, label: "Presence" },
  { id: "favs", icon: ICO_STAR, label: "Favorites" },
];

function IconStrip({
  side,
  icons,
  active,
  onToggle,
}: {
  side: "left" | "right";
  icons: { id: string; icon: React.ReactNode; label: string }[];
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={`weered-icon-strip weered-icon-strip-${side}`}>
      {icons.map((item) => (
        <button
          key={item.id}
          type="button"
          title={item.label}
          onClick={onToggle}
          className={`weered-icon-strip-btn ${active ? "weered-icon-strip-btn-active" : ""}`}
        >
          {item.icon}
        </button>
      ))}
    </div>
  );
}

function OverlayPanel({
  side,
  open,
  onClose,
  children,
}: {
  side: "left" | "right";
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = panelRef.current;
    if (!el || !open) return;

    let start: { x: number; y: number; t: number } | null = null;
    let dx = 0;

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, t: Date.now() };
      dx = 0;
      el.style.transition = "none";
    };

    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const moveX = e.touches[0].clientX - start.x;
      const moveY = e.touches[0].clientY - start.y;
      if (Math.abs(moveY) > Math.abs(moveX) && dx === 0) {
        start = null;
        return;
      }
      const dismiss = side === "left" ? -moveX : moveX;
      if (dismiss > 0) {
        dx = dismiss;
        el.style.transform = side === "left" ? `translateX(${-dx}px)` : `translateX(${dx}px)`;
        el.style.opacity = String(Math.max(0, 1 - dx / 250));
      }
    };

    const onEnd = () => {
      if (!start) return;
      const dt = Date.now() - start.t;
      const velocity = dx / Math.max(1, dt);
      el.style.transition = "transform 220ms ease, opacity 180ms ease";
      if (dx > 80 || velocity > 0.4) {
        el.style.transform = side === "left" ? "translateX(-100%)" : "translateX(100%)";
        el.style.opacity = "0";
        setTimeout(onClose, 200);
      } else {
        el.style.transform = "translateX(0)";
        el.style.opacity = "1";
      }
      start = null;
      dx = 0;
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
    };
  }, [open, side, onClose]);

  if (!open) return null;
  return (
    <>
      <div
        className="weered-overlay-backdrop"
        onClick={onClose}
        onKeyDown={onActivate(() => {
          onClose();
        })}
        tabIndex={0}
        role="button"
      />
      {/* A link tapped in the sheet closes it, so its page shows
          (2026-12-13: Town Square, Home, Forum and Locator changed the page
          behind the Menu and left it open). It runs after the link's own
          click, so the link still does its thing. */}
      <div
        ref={panelRef}
        className={`weered-afloat weered-overlay-panel weered-overlay-panel-${side}`}
        role="presentation"
        onClick={(e) => {
          if ((e.target as Element | null)?.closest?.("a[href]")) onClose();
        }}
      >
        <button
          type="button"
          onClick={onClose}
          className="weered-overlay-close"
          aria-label="Close panel"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
        {children}
      </div>
    </>
  );
}

const MOB_ICO_HOME = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 10l9-7 9 7v10a2 2 0 01-2 2H5a2 2 0 01-2-2V10z" />
    <path d="M9 22V13h6v9" />
  </svg>
);
const MOB_ICO_DOCK = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
    <path d="M8 9h8M8 13h5" opacity=".5" />
  </svg>
);

const MOB_ICO_PANEL = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <circle cx="17.5" cy="17.5" r="3.5" />
    <path d="M17.5 15.5v4M15.5 17.5h4" opacity=".7" />
  </svg>
);

function MobileNav({
  overlay,
  setOverlay,
}: {
  overlay: "left" | "right" | null;
  setOverlay: React.Dispatch<React.SetStateAction<"left" | "right" | null>>;
}) {
  const router = useRouter();
  // The bar stays in view over Messages, Communities and sheets like Settings
  // (43-phone.css), so each button first clears whichever is open: it does what
  // it says, not something under the open window.
  const clear = (keepDms = false) => {
    window.dispatchEvent(new CustomEvent("weered:sheets:clear"));
    window.dispatchEvent(new CustomEvent("weered:lobby:browse:close"));
    if (!keepDms) window.dispatchEvent(new CustomEvent("weered:dock:close"));
  };
  return (
    <nav className="weered-afloat weered-mobile-nav">
      <button
        type="button"
        className={`weered-mobile-nav-btn ${overlay === "left" ? "weered-mobile-nav-btn-active" : ""}`}
        onClick={() => {
          clear();
          setOverlay((o) => (o === "left" ? null : "left"));
        }}
      >
        {ICO_NAV}
        <span>Menu</span>
      </button>
      <button
        type="button"
        className="weered-mobile-nav-btn"
        onClick={() => {
          clear();
          setOverlay(null);
          router.push("/home");
        }}
      >
        {MOB_ICO_HOME}
        <span>Home</span>
      </button>
      <button
        type="button"
        className={`weered-mobile-nav-btn ${overlay === "right" ? "weered-mobile-nav-btn-active" : ""}`}
        onClick={() => {
          clear();
          setOverlay((o) => (o === "right" ? null : "right"));
        }}
      >
        {MOB_ICO_PANEL}
        <span>Panel</span>
      </button>
      <button
        type="button"
        className="weered-mobile-nav-btn"
        onClick={() => {
          clear(true);
          setOverlay(null);
          window.dispatchEvent(new CustomEvent("weered:dock:toggle"));
        }}
      >
        {MOB_ICO_DOCK}
        <span>DMs</span>
      </button>
    </nav>
  );
}

const ICO_COLLAPSE_RIGHT = (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="9 18 15 12 9 6" />
  </svg>
);
const ICO_COLLAPSE_LEFT = (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

export default function ShellGate({
  left,
  right,
  children,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "";
  // On Reply All a client opening a link to a firm's floor has no account, and
  // nothing in the rails is for them: the invitation stands alone.
  const [invited, setInvited] = useState(false);
  useEffect(
    () => setInvited(isProHost() && pathname.startsWith("/invite/") && !hasAccount()),
    [pathname],
  );
  const bare =
    invited ||
    NO_SHELL_ROUTES.some(
      (r) => pathname === r || pathname.startsWith(r + "/") || pathname.startsWith(r + "?"),
    );
  // A guest (a lobby's guest link) sees the lobby alone: no rails, no footer.
  const [guest, setGuest] = useState(false);
  useEffect(() => setGuest(isGuestSession()), [pathname]);
  // The ECEB office (its own host, or a meeting room on ours) isn't a Weered
  // page: no Weered bar over it.
  const office = useOfficeSkin();
  // On the office's own host a floor has the building's bar over it, for
  // someone signed in as for a visitor (the bar there is the building's).
  const [proHost, setProHost] = useState(false);
  useEffect(() => {
    try {
      setProHost(document.documentElement.hasAttribute("data-pro-host"));
    } catch {}
  }, []);
  const proFloor = proHost && pathname.startsWith("/lobby/");

  useEffect(() => {
    const parts = pathname.split("/").filter(Boolean);
    const isLobbyView = parts[0] === "lobby" && parts.length === 2 && parts[1] !== "create";
    // A lobby view and a room settle their own skin and chrome (they know the
    // member and the room's lobby); setting min here undid that on every load.
    if (isLobbyView || parts[0] === "room") return;
    const forceFull = new URLSearchParams(window.location.search).get("chrome") === "full";
    const d = document.documentElement;
    if (!bare && !forceFull) d.setAttribute("data-weered-chrome", "min");
    else d.removeAttribute("data-weered-chrome");
  }, [pathname, bare]);

  const [overlay, setOverlay] = useState<"left" | "right" | null>(null);
  // And a new page closes it whatever opened the page (a button, not a link).
  useEffect(() => setOverlay(null), [pathname]);
  // An alert opened in the phone app can land on the page you were on.
  useEffect(() => {
    const shut = () => setOverlay(null);
    window.addEventListener("weered:menu:close", shut);
    return () => window.removeEventListener("weered:menu:close", shut);
  }, []);
  const [rightCollapsed, setRightCollapsed] = useState(true);
  // Design your Weered lays out both sidebars, so the panel stays open while
  // designing (the viewer's own open/closed choice is left as it was).
  const designing = useShellDesign().designing;
  // Knocks at the door of the room you moderate: the collapsed Panel tab shows
  // them, so nobody waits unseen while the panel is closed.
  const knockCount = Number(((useWeered() as any)?.admin?.knocks || []).length || 0);

  // 0 on both sides, then the stored count before paint (see UserCorner).
  const [dmUnreadOnly, setDmUnreadOnly] = useState<number>(0);
  useLayoutEffect(() => {
    try {
      setDmUnreadOnly(Math.max(0, Number(localStorage.getItem("weered:dock:unread")) || 0));
    } catch {}
  }, []);
  const [groupUnread, setGroupUnread] = useState<number>(0);
  const dmUnread = dmUnreadOnly + groupUnread;
  useEffect(() => {
    const onDm = (e: Event) => {
      setDmUnreadOnly(Math.max(0, Number((e as CustomEvent).detail?.count) || 0));
    };
    const onGroup = (e: Event) => {
      setGroupUnread(Math.max(0, Number((e as CustomEvent).detail?.count) || 0));
    };
    window.addEventListener("weered:dock:unread", onDm);
    window.addEventListener("weered:groups:unread", onGroup);
    return () => {
      window.removeEventListener("weered:dock:unread", onDm);
      window.removeEventListener("weered:groups:unread", onGroup);
    };
  }, []);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
    let cancelled = false;
    const tick = async () => {
      try {
        const loggedIn = typeof window !== "undefined" && !!localStorage.getItem("weered_user");
        if (!loggedIn) return;
        const r = await fetch(`${API}/groups`, { credentials: "include" });
        if (!r.ok) return;
        const j = await r.json();
        if (cancelled) return;
        const total = (j?.threads || []).reduce(
          (s: number, t: any) => s + (Number(t?.unread) || 0),
          0,
        );
        setGroupUnread(Math.max(0, total));
      } catch {}
    };
    void tick();
    // Through poll (lib/floodMode.ts), like every other timed refresh. This one
    // ran on a bare timer, in hidden tabs too, and was the busiest call the
    // API answered: 60,000 in a quiet week (2026-11-12).
    const stop = poll(() => void tick(), 30_000);
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("weered_right_collapsed");
    if (saved === "0") setRightCollapsed(false);
    else if (saved === "1") setRightCollapsed(true);
  }, []);
  // Design your Weered asks for the panel open when it saved changes to it,
  // so what was just put there isn't hidden behind a closed panel.
  useEffect(() => {
    const open = () => {
      setRightCollapsed(false);
      try {
        localStorage.setItem("weered_right_collapsed", "0");
      } catch {}
    };
    window.addEventListener("weered:rail:open-right", open);
    return () => window.removeEventListener("weered:rail:open-right", open);
  }, []);
  const toggleRight = () => {
    setRightCollapsed((v) => {
      localStorage.setItem("weered_right_collapsed", v ? "0" : "1");
      return !v;
    });
  };

  // The left sidebar folds the same way. Open until the person folds it, the
  // right closed. A saved choice wins. Read before paint, so it doesn't flash
  // on every load.
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  useLayoutEffect(() => {
    try {
      if (localStorage.getItem("weered_left_collapsed") === "1") setLeftCollapsed(true);
    } catch {}
  }, []);
  const setLeft = React.useCallback((folded: boolean) => {
    setLeftCollapsed(folded);
    try {
      localStorage.setItem("weered_left_collapsed", folded ? "1" : "0");
    } catch {}
  }, []);
  // Opens it, at a section when the folded icons ask for one ("card" is the top).
  const openLeft = React.useCallback(
    (at?: string) => {
      setLeft(false);
      if (!at) return;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el =
            at === "card"
              ? document.querySelector(".weered-left .weered-usercorner")
              : document.querySelector(`.weered-left [data-shell-key="${CSS.escape(at)}"]`);
          el?.scrollIntoView({ block: "start", behavior: "smooth" });
        }),
      );
    },
    [setLeft],
  );
  useEffect(() => {
    const open = (e: Event) => openLeft((e as CustomEvent).detail?.at);
    window.addEventListener("weered:rail:open-left", open);
    return () => window.removeEventListener("weered:rail:open-left", open);
  }, [openLeft]);
  const leftFolded = leftCollapsed && !designing;

  // The page's box scrolls (42-bar.css) and stays as pages change in it, so
  // each new page starts at its top.
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [pathname]);

  if (bare || guest) {
    const isOverlay = pathname.startsWith("/overlay");
    return (
      <>
        <div className="legal-root" aria-hidden="true" style={{ display: "none" }} />
        {guest && !bare ? (
          <div className="weered-guest-frame">
            <UniversalBar />
            <div ref={bodyRef} className="weered-center-body">
              {children}
            </div>
          </div>
        ) : (
          children
        )}
        {!isOverlay && !guest && <SiteFooter />}
      </>
    );
  }

  const NO_FOOTER_ROUTES = ["/room/", "/lobby/"];
  const hideFooter = NO_FOOTER_ROUTES.some((r) => pathname.startsWith(r));

  return (
    <>
      <div
        className={`weered-shell${hideFooter ? "" : " has-footer"}${leftFolded ? " is-left-folded" : ""}`}
      >
        <LeftRailScroll folded={leftFolded}>{left}</LeftRailScroll>
        {!leftFolded && !designing && <LeftRailHandle onHide={() => setLeft(true)} />}
        {leftFolded && <LeftRailStack onOpen={openLeft} />}

        <IconStrip
          side="left"
          icons={LEFT_ICONS}
          active={overlay === "left"}
          onToggle={() => setOverlay((o) => (o === "left" ? null : "left"))}
        />

        {/* The same bar over every page, the page under it. */}
        <main className="weered-center">
          {(!office || proFloor) && <UniversalBar />}
          {/* In a room the bar isn't there, and its calendar went with it, so
              the room's Calendar tab did nothing. */}
          {office && !proFloor && proHost && <CalendarOverlay />}
          <div ref={bodyRef} className="weered-center-body">
            {children}
          </div>
        </main>

        {rightCollapsed && !designing ? (
          <div className="weered-rail-stack">
            <LogoMenu />
            {
              <RailQuickButton
                kind="crew"
                label={proHost ? "Team" : "Crew"}
                title={proHost ? "Open Team" : "Open Crew"}
                onClick={() => {
                  try {
                    window.dispatchEvent(
                      new CustomEvent("weered:dock:open", { detail: { tab: "crew" } }),
                    );
                  } catch {}
                }}
              />
            }
            <RailQuickButton
              kind="friends"
              label={proHost ? "People" : "Friends"}
              title={proHost ? "Open Contacts" : "Open Friends"}
              onClick={() => {
                try {
                  window.dispatchEvent(
                    new CustomEvent("weered:dock:open", { detail: { tab: "friends" } }),
                  );
                } catch {}
              }}
            />
            <RailQuickButton
              kind="dms"
              label="DMs"
              title={
                dmUnread > 0
                  ? `${dmUnreadOnly > 0 ? `${dmUnreadOnly} DM${dmUnreadOnly === 1 ? "" : "s"}` : ""}${dmUnreadOnly > 0 && groupUnread > 0 ? " · " : ""}${groupUnread > 0 ? `${groupUnread} group` : ""} unread`
                  : "Open Messages"
              }
              badge={dmUnreadOnly}
              groupBadge={groupUnread}
              onClick={() => {
                try {
                  window.dispatchEvent(
                    new CustomEvent("weered:dock:open", { detail: { tab: "dms" } }),
                  );
                } catch {}
              }}
            />
            <button
              type="button"
              title={
                knockCount > 0
                  ? `${knockCount} waiting at the door: open the panel`
                  : "Expand panel"
              }
              onClick={toggleRight}
              className={`weered-rail-tab weered-rail-tab-glow${knockCount > 0 ? " has-knocks" : ""}`}
              style={{ position: "relative" }}
            >
              {knockCount > 0 && (
                <span className="weered-rail-quick-badge" aria-label={`${knockCount} knocking`}>
                  {knockCount > 99 ? "99+" : knockCount}
                </span>
              )}
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M15 3v18" />
                <polyline points="10 8 7 12 10 16" />
              </svg>
              <span className="weered-rail-tab-label">Panel</span>
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <circle cx="12" cy="12" r="2" />
                <circle cx="12" cy="5" r="2" />
                <circle cx="12" cy="19" r="2" />
              </svg>
            </button>
          </div>
        ) : (
          <aside className="weered-right">
            <button
              type="button"
              title="Hide panel"
              onClick={toggleRight}
              className="weered-rail-close"
            >
              {ICO_COLLAPSE_RIGHT}
              <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: ".5px" }}>HIDE</span>
            </button>
            {right}
          </aside>
        )}
      </div>

      <OverlayPanel side="left" open={overlay === "left"} onClose={() => setOverlay(null)}>
        {left}
      </OverlayPanel>
      <OverlayPanel side="right" open={overlay === "right"} onClose={() => setOverlay(null)}>
        {right}
      </OverlayPanel>

      <MobileNav overlay={overlay} setOverlay={setOverlay} />

      {!hideFooter && <SiteFooter />}
    </>
  );
}

type QuickKind = "crew" | "friends" | "dms";

function RailQuickButton({
  kind,
  label,
  title,
  onClick,
  badge,
  groupBadge,
}: {
  kind: QuickKind;
  label: string;
  title: string;
  onClick: () => void;
  badge?: number;
  groupBadge?: number;
}) {
  const palette = QUICK_PALETTE[kind];
  const hot = (badge ?? 0) + (groupBadge ?? 0) > 0;
  const hasGroup = (groupBadge ?? 0) > 0;
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`weered-rail-quick${hot ? " is-hot" : ""}`}
      style={{
        background: palette.bg,
        borderColor: palette.border,
        boxShadow: `0 0 16px ${palette.glow}, inset 0 1px 0 rgba(255,255,255,.12), inset 0 -1px 0 rgba(0,0,0,.35)`,
        color: palette.fg,
        position: "relative",
      }}
    >
      {(badge ?? 0) > 0 && (
        <span className="weered-rail-quick-badge">{badge! > 99 ? "99+" : badge}</span>
      )}
      {hasGroup && (
        <span
          className="weered-rail-quick-group-dot"
          title={`${groupBadge} group unread`}
          style={{
            position: "absolute",
            top: 18,
            right: -3,
            width: 9,
            height: 9,
            borderRadius: "50%",
            background: "#3b82f6",
            border: "2px solid rgba(10,10,15,.9)",
            boxShadow: "0 0 8px rgba(59,130,246,.6)",
            zIndex: 2,
            pointerEvents: "none",
          }}
        />
      )}
      <span className="weered-rail-quick-icon">
        {kind === "crew" ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3 L20 6 V12 C20 16.5 16.5 20 12 21 C7.5 20 4 16.5 4 12 V6 Z" />
            <path d="M9 11 L11 13 L15 9" />
          </svg>
        ) : kind === "friends" ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3.5 20 C4 16.5 6 15 9 15 C12 15 14 16.5 14.5 20" />
            <circle cx="16.5" cy="9" r="2.4" />
            <path d="M15 20.5 C15.5 17.5 17 16.5 19 16.5 C20.3 16.5 21.3 17.1 21.7 18" />
          </svg>
        ) : (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 6 C4 4.9 4.9 4 6 4 H18 C19.1 4 20 4.9 20 6 V15 C20 16.1 19.1 17 18 17 H11 L7 21 V17 H6 C4.9 17 4 16.1 4 15 Z" />
            <line x1="8" y1="9" x2="16" y2="9" opacity=".6" />
            <line x1="8" y1="12" x2="14" y2="12" opacity=".6" />
          </svg>
        )}
      </span>
      <span className="weered-rail-quick-label">{label}</span>
    </button>
  );
}

const QUICK_PALETTE: Record<QuickKind, { bg: string; border: string; glow: string; fg: string }> = {
  crew: {
    bg: "linear-gradient(180deg, rgba(217,169,66,0.25) 0%, rgba(138,107,62,0.32) 100%)",
    border: "rgba(217,169,66,0.55)",
    glow: "rgba(217,169,66,0.18)",
    fg: "#f3d48a",
  },
  friends: {
    bg: "linear-gradient(180deg, rgba(52,211,153,0.22) 0%, rgba(16,122,88,0.30) 100%)",
    border: "rgba(52,211,153,0.50)",
    glow: "rgba(52,211,153,0.16)",
    fg: "#a7f3d0",
  },
  dms: {
    bg: "linear-gradient(180deg, rgba(167,139,250,0.26) 0%, rgba(124,58,237,0.32) 100%)",
    border: "rgba(167,139,250,0.52)",
    glow: "rgba(124,58,237,0.22)",
    fg: "#d8caff",
  },
};
