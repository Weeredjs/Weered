"use client";

// The bar at the top of every page: Home's own header, with the search
// (James 2026-11-06: "Combine them. Just have that universal bar the same
// everywhere... Just search that taps into everything", then "Other way
// around. I meant the home bar. But with the search. Keep the Hi <Username>").
// The time of day over "Hey, you", one search for everything, Downtown (every
// lobby; James 2026-11-07), and the two buttons Home's header always had. ShellGate puts it over every page in the
// frame. A lobby's own Invite and Report sit in the lobby, by Design and Admin.
// Styled in styles/42-bar.css.

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import InviteModal from "../InviteModal";
import WeeredGuide from "../guide/WeeredGuide";
import UniversalSearch, { GUIDE_EVENT, INVITE_EVENT } from "../search/UniversalSearch";
import { useWeered } from "../WeeredProvider";
import { useOverlay } from "../overlays/OverlayProvider";
import { startDesign } from "../../lib/shellDesign";
import { GUEST_LOBBY_KEY, guestLobbyId } from "../../lib/guestSession";
import { joinSignupPath } from "../../lib/afterAuth";
import { isProHost } from "../../lib/officeFloors";
import OfficeDirectory, { OPEN_DIRECTORY } from "../office/OfficeDirectory";
import { CustomizeMenu, MemberChip } from "../office/BarMenus";
import OfficeSearch from "../office/OfficeSearch";
import CalendarOverlay from "../office/CalendarOverlay";
import { isGuestSession } from "../../lib/guestSession";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Late night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  if (h < 22) return "Good evening";
  return "Late night";
}

export default function UniversalBar() {
  const pathname = usePathname() || "";
  const router = useRouter();
  const { openSheet } = useOverlay() as any;
  const w = useWeered() as any;
  const name = String(w?.me?.name || w?.me?.username || "").trim() || "there";
  // The time of day is the viewer's own, so it's read in their browser.
  const [hello, setHello] = React.useState("");
  // On the office's own host the bar is the building's (James 2026-11-29):
  // its name over the visitor's, and the directory instead of Weered's ways on.
  const [pro, setPro] = React.useState(false);
  // Someone signed in on the office's host (not a visitor with a name only).
  const [member, setMember] = React.useState(false);
  React.useEffect(() => {
    const office = isProHost();
    setPro(office);
    setMember(office && !isGuestSession() && !!w?.me?.id);
    setHello(office ? "" : greeting());
  }, [pathname, w?.me?.id]);
  const [guide, setGuide] = React.useState(false);
  const [inviting, setInviting] = React.useState(false);

  React.useEffect(() => {
    const openGuide = () => setGuide(true);
    const openInvite = () => setInviting(true);
    window.addEventListener(GUIDE_EVENT, openGuide);
    window.addEventListener(INVITE_EVENT, openInvite);
    return () => {
      window.removeEventListener(GUIDE_EVENT, openGuide);
      window.removeEventListener(INVITE_EVENT, openInvite);
    };
  }, []);

  return (
    <header className="home-topbar weered-ubar">
      <div className="home-topbar-greet weered-ubar-greet">
        {pro ? (
          // The network's own name (placeholder brand, James 2026-12-01).
          <img
            className="weered-ubar-brand"
            src="/brand/replyall/lockup-dark.png"
            alt="Reply All"
            width={110}
            height={24}
          />
        ) : (
          <div className="weered-ubar-hello">{hello}</div>
        )}
        <div className="weered-ubar-hey">
          {pro && name === "there" ? (
            // A visitor with no name yet (the walk 12-06 read "Welcome, there").
            "Welcome to Reply All"
          ) : (
            <>
              {pro ? "Welcome, " : "Hey, "}
              <span data-boot-text>{name}</span>
              <span data-boot-alt="name" />
            </>
          )}
        </div>
      </div>

      <div className="weered-ubar-search" data-guest-hide data-pro-hide>
        <UniversalSearch />
      </div>

      <div className="home-topbar-actions weered-ubar-actions">
        {/* Make it yours, from every page (James 2026-12-11: a new member who
            joins the wrong community and comes back Home found "all of the
            customization tools are gone"). The designer lives on Home. */}
        {!!w?.me?.id && (
          <button
            type="button"
            className="home-topbar-secondary weered-ubar-customize"
            data-guest-hide
            data-pro-hide
            aria-label="Customize"
            title="Your colours, your layout, your Home"
            onClick={() => (pathname === "/home" ? startDesign() : router.push("/home?design=1"))}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3-3.5 3H16a2 2 0 0 0-1.4 3.4A2 2 0 0 1 12 22z" />
              <circle cx="7.5" cy="10.5" r="1" />
              <circle cx="12" cy="7.5" r="1" />
              <circle cx="16.5" cy="10.5" r="1" />
            </svg>
            <span className="weered-ubar-label">Customize</span>
          </button>
        )}
        <button
          type="button"
          className="home-topbar-secondary weered-ubar-downtown"
          data-guest-hide
          data-pro-hide
          aria-label="Communities"
          title="Every community on Weered"
          onClick={() => window.dispatchEvent(new CustomEvent("weered:lobby:browse"))}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M3 21h18M5 21V10h4v11M9 21V4h6v17M15 21v-8h4v8M12 8v.01M12 12v.01M12 16v.01" />
          </svg>
          <span className="weered-ubar-label">Communities</span>
        </button>
        <Link
          href="/desktop"
          className="home-topbar-secondary weered-ubar-desktop"
          data-guest-hide
          data-pro-hide
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Desktop app
        </Link>
        <button
          type="button"
          className="home-topbar-secondary weered-ubar-guide"
          data-guest-hide
          data-pro-hide
          onClick={() => setGuide(true)}
        >
          What can you do here?
        </button>
        {/* A guest who wants to stay: the account is asked for after they've
            talked, not before (James 2026-11-12). The visit ends, they make an
            account, and they come back into this lobby as a member. */}
        <button
          type="button"
          className="weered-btn"
          data-guest-only
          data-pro-hide
          title="Keep your name and come back any time. Free."
          onClick={async () => {
            const lobby = guestLobbyId(pathname);
            await fetch(
              `${process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca"}/auth/logout`,
              { method: "POST", credentials: "include" },
            ).catch(() => {});
            try {
              localStorage.removeItem("weered_user");
              localStorage.removeItem("weered:role");
              localStorage.removeItem(GUEST_LOBBY_KEY);
            } catch {}
            window.location.assign(lobby ? joinSignupPath(lobby) : "/login?mode=register");
          }}
        >
          Make an account
        </button>
        {/* Reply All's own search: people, floors, rooms, posts (office/OfficeSearch.tsx). */}
        {pro && member && <OfficeSearch />}
        {pro && member && <CalendarOverlay />}
        {/* Colours, the floor's layout and a member's own sidebars, in one menu
            (components/office/BarMenus.tsx; the sidebars: OfficeDesigner.tsx). */}
        {pro && <CustomizeMenu member={!!member} onSidebars={() => startDesign("look")} />}
        {pro && (
          <button
            type="button"
            className="weered-btn office-ubar-directory"
            title="Every floor in the building"
            onClick={() => window.dispatchEvent(new CustomEvent(OPEN_DIRECTORY))}
          >
            Directory
          </button>
        )}
        {pro && member && <MemberChip name={name} avatar={w?.me?.avatar} />}
        {/* Someone not signed in: the way in, wearing the Commons' brand, and back here after. */}
        {pro && !member && (
          <a
            className="weered-btn office-ubar-btn office-ubar-signin"
            href={`/login?lobby=commons&next=${encodeURIComponent(pathname || "/lobby/commons")}`}
            data-guest-hide
          >
            Sign in
          </a>
        )}
        {/* A guest has no account menu: this is their way out. */}
        <button
          type="button"
          className="weered-btn"
          data-guest-only
          title="You're a guest here. Leave and end the visit."
          onClick={async () => {
            // The session ends first, then a fresh page: nothing of the visit
            // (its socket, its voice) carries on.
            await fetch(
              `${process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca"}/auth/logout`,
              { method: "POST", credentials: "include" },
            ).catch(() => {});
            try {
              localStorage.removeItem("weered_user");
              localStorage.removeItem("weered:role");
              localStorage.removeItem(GUEST_LOBBY_KEY);
            } catch {}
            window.location.assign("/");
          }}
        >
          Leave
        </button>
      </div>

      {inviting && <InviteModal type="PLATFORM" onClose={() => setInviting(false)} />}
      {pro && <OfficeDirectory />}

      <WeeredGuide
        open={guide}
        onClose={() => setGuide(false)}
        actions={{
          design: w?.me?.id
            ? () => (pathname === "/home" ? startDesign() : router.push("/home?design=1"))
            : undefined,
          look: () => openSheet?.("settings", { tab: "appearance" }),
          build: () => router.push("/lobby/create"),
          href: (path) => router.push(path),
        }}
      />
    </header>
  );
}
