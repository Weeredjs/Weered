"use client";

// Splits the app frame so the white-label /foyer route bypasses ALL Weered chrome,
// JSON-LD, providers, the titlebar, theme, and the service worker. App Router layouts
// NEST, so a nested foyer/layout cannot escape the root chrome â€” this pathname switch
// is the escape hatch. The JSON-LD lives here as module consts (NOT props) so it is
// never serialized into the /foyer RSC payload. Non-foyer routes render the exact same
// tree as before (zero behavior change).
import SpaceTheme from "./SpaceTheme";
import FloorLook from "./office/FloorLook";
import OfficeDesigner from "./office/OfficeDesigner";
import dynamic from "next/dynamic";

// The office's window onto the weather (its own host only), loaded on its own.
const WeatherWindow = dynamic(() => import("./office/WeatherWindow"), { ssr: false });
// Its placeholder brand there (Reply All): the tab icon and title.
const OfficeBrand = dynamic(() => import("./office/OfficeBrand"), { ssr: false });
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WeeredProvider } from "./WeeredProvider";
import OverlayProvider from "./overlays/OverlayProvider";
import OverlayHost from "./overlays/OverlayHost";
import LeftRail from "./LeftRail";
import RightRailSwitch from "./RightRailSwitch";
import RecordingKeeper from "./room/RecordingKeeper";
import DockDrawer from "./DockDrawer";
import ShellGate from "./ShellGate";
import ThemeRestore from "./ThemeRestore";
import UiPrefsSync from "./UiPrefsSync";
import MyLookSync from "./MyLookSync";
import NebulaSky from "./NebulaSky";
import ShellAmbient from "./shell/ShellAmbient";
import BlizzardGuard from "./shell/BlizzardGuard";
import UpdateNotice from "./UpdateNotice";
import ChunkRecovery from "./ChunkRecovery";
import SignupSource from "./SignupSource";
import UsernameStep from "./UsernameStep";
import SetupGate from "./setup/SetupGate";
import SiteClosed from "./SiteClosed";
import DesktopTitleBar from "./DesktopTitleBar";
import LobbyBrowser from "./LobbyBrowser";
import ServiceWorkerRegister from "./ServiceWorkerRegister";
import PushPrompt from "./PushPrompt";
import PhoneApp from "./PhoneApp";
import { followDockLink } from "../lib/dockLink";
import { tellPhone } from "../lib/phoneCount";
import UnreadIndicator from "./UnreadIndicator";
import InstallPrompt from "./InstallPrompt";
import KeyboardShortcuts from "./KeyboardShortcuts";
import CookieConsent from "./CookieConsent";
import { FIRM_PAGE, NET_PAGE } from "@/lib/netPages";
import BugReportButton from "./BugReportButton";
import { OFFICE_SKIN_CSS } from "./officeSkinCss";
import { isOfficeRoomPath } from "@/lib/officeRooms";
import { watchRest } from "@/lib/rest";
import { applyLook, myLook } from "@/lib/officeLooks";
import { restoreBootMarks } from "@/lib/bootMarks";

// The ECEB office room. Hitting the meeting host root (or /home) should drop the
// operator straight into the room, not the Weered home page.
const OFFICE_ROOM_PATH = "/room/mtg-eceb-office";

// Swaps the Weered mark for the chrome ECEB anchor wherever the office skin is on
// (both the ECEB host and any mtg-* meeting room). Gated by [data-office-skin] so
// normal Weered is never touched.
const OFFICE_LOGO_STYLE = (
  <style>{`[data-office-skin] .weered-rail-logo img { content: url("/brand/eceb-anchor-chrome.svg"); object-fit: contain; }`}</style>
);

// The office skin stylesheet (the Fathom Review Room design tokens + de-purple
// mechanics) lives in ./officeSkinCss and is injected as the LAST node in <body>
// (see the effect below) so it wins the cascade over component <style> blocks.

/** Reply All's own public pages: /net/... where rendered, their short address
 *  on Reply All's hosts in the browser (lib/netPages.ts), and its front page. */
function isNetPage(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname.startsWith("/net/")) return true;
  // Made on every visit, so the server knows it by this address too, not only
  // by /net/...; Reply All's is the only site that has one.
  if (FIRM_PAGE.test(pathname)) return true;
  if (typeof document === "undefined") return false;
  if (!document.documentElement.hasAttribute("data-pro-host")) return false;
  if (
    !/^(www\.)?replyall\.group$|^(office|meet)\.eastcoastemployeebenefits\.com$/i.test(
      location.hostname,
    )
  )
    return false;
  // "/" is the landing page on replyall.group only (the office host's is the foyer).
  if (pathname === "/" || pathname === "") return /replyall\.group$/i.test(location.hostname);
  return NET_PAGE.test(pathname);
}

/** First on the page, so what the boot script wrote is back before anything
 *  reads it (lib/bootMarks.ts). */
function BootMarks() {
  useLayoutEffect(() => void restoreBootMarks(), []);
  return null;
}

export default function RootFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <BootMarks />
      <Frame>{children}</Frame>
    </>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The first page is framed as the server framed it. Behind a rewrite the
  // server knows it by another name: /forum on Reply All, for someone with no
  // session, is /net/none there, and nothing in the browser can tell.
  const [first] = useState(() =>
    typeof document === "undefined"
      ? null
      : { at: pathname, net: !!document.querySelector("[data-net-frame]") },
  );
  const router = useRouter();
  const [proHost, setProHost] = useState(false);
  useEffect(() => {
    try {
      if (document.documentElement.hasAttribute("data-pro-host")) setProHost(true);
    } catch {}
  }, []);

  // On the ECEB meeting host, the bare domain (or /home) routes the operator
  // into the office room, but ONCE only (a ref, not a loop): an unauthed
  // visitor gets bounced by the room, and without this guard the redirect would
  // re-fire forever (the page flashed between the two). Unauthed, it's the
  // guest foyer instead of the room.
  const redirectedRef = useRef(false);
  useEffect(() => {
    if (!proHost || redirectedRef.current) return;
    // Reply All's own name has no Review Room door: its server already sends
    // "/" to the front page (strangers) or the Commons. A phone with no saved
    // session used to bounce to the ECEB door.
    if (/(^|\.)replyall\.group$/i.test(window.location.hostname)) return;
    if (pathname === "/" || pathname === "/home") {
      redirectedRef.current = true;
      let authed = false;
      try {
        authed = !!localStorage.getItem("weered_user");
      } catch {}
      router.replace(authed ? OFFICE_ROOM_PATH : "/foyer");
    }
  }, [proHost, pathname, router]);

  // The office skin (professional "press" theme + chrome anchor) applies whenever the
  // operator is viewing the office â€” the ECEB host OR any mtg-* meeting room on any
  // host (so entering from a weered.ca favourite/desktop still de-purples). This only
  // toggles <html> attributes (no provider remount); the full navy ProfessionalFrame
  // stays host-scoped below. On leave, the operator's own theme is restored.
  const inOfficeRoom = !!pathname && isOfficeRoomPath(pathname);
  const officeSkin = proHost || inOfficeRoom;
  useLayoutEffect(() => {
    if (typeof document === "undefined" || !officeSkin) return;
    const de = document.documentElement;
    const prevTheme = de.getAttribute("data-weered-theme");
    const prevLobby = de.getAttribute("data-weered-lobby");

    // Keep the de-purple stylesheet the LAST node in <body> so it wins the cascade
    // over component <style> blocks (which mount deeper/later than a root <style>).
    const ensureStyle = () => {
      let s = document.getElementById("office-skin-css") as HTMLStyleElement | null;
      if (!s) {
        s = document.createElement("style");
        s.id = "office-skin-css";
        s.textContent = OFFICE_SKIN_CSS;
        document.body.appendChild(s);
      } else if (document.body.lastElementChild !== s) {
        document.body.appendChild(s);
      }
    };
    // ENFORCE the office skin. The room re-applies the purple lobby theme when its
    // WebSocket/lobby data loads (after this effect's one-shot run) â€” that was the
    // flash. A MutationObserver snaps it back the instant anything re-purples: theme
    // flipped off "press", the lobby theme re-added, or data-office-skin cleared.
    // Each fix only writes when the value is wrong, so it converges (no loop).
    const enforce = () => {
      if (de.getAttribute("data-weered-theme") !== "press")
        de.setAttribute("data-weered-theme", "press");
      if (de.hasAttribute("data-weered-lobby")) de.removeAttribute("data-weered-lobby");
      if (!de.hasAttribute("data-office-skin")) de.setAttribute("data-office-skin", "1");
      ensureStyle();
    };
    enforce();
    // The visitor's own look. This runs again on every page, so a firm's floor
    // is asked to put its own colours back over it straight away
    // (components/office/FloorLook.tsx listens), before anything is painted.
    if (proHost) {
      applyLook(myLook());
      window.dispatchEvent(new CustomEvent("office:look"));
    }
    const attrObs = new MutationObserver(enforce);
    attrObs.observe(de, {
      attributes: true,
      attributeFilter: ["data-weered-theme", "data-weered-lobby", "data-office-skin"],
    });
    const bodyObs = new MutationObserver(() => {
      const s = document.getElementById("office-skin-css");
      if (s && document.body.lastElementChild !== s) document.body.appendChild(s);
    });
    bodyObs.observe(document.body, { childList: true });

    return () => {
      attrObs.disconnect();
      bodyObs.disconnect();
      de.removeAttribute("data-office-skin");
      if (prevTheme) de.setAttribute("data-weered-theme", prevTheme);
      if (prevLobby) de.setAttribute("data-weered-lobby", prevLobby);
      document.getElementById("office-skin-css")?.remove();
    };
  }, [officeSkin, pathname]);

  // iPhone or Android, for Reply All's two totals (lib/phoneCount.ts).
  useEffect(() => tellPhone(), []);

  // A tapped message alert opens its conversation (lib/dockLink.ts).
  useEffect(() => void followDockLink(window.location.search), [pathname]);

  // The moving decoration rests while nobody is looking (lib/rest.ts). A
  // stream overlay in OBS is watched without a hand on it, so it keeps moving.
  const restful = !(
    pathname &&
    (pathname.startsWith("/overlay/") || pathname === "/foyer" || pathname.startsWith("/foyer/"))
  );
  useEffect(() => (restful ? watchRest() : undefined), [restful]);

  // Reply All's own public pages (app/net: the landing page, About, Pricing
  // ...) wear none of Weered's frame, so a search engine reading them finds
  // Reply All alone. On the server the rewritten path is /net/...; in the
  // browser it's the address (/about) on Reply All's host: both take this
  // branch, so the page hydrates as drawn.
  if (first && first.at === pathname ? first.net : isNetPage(pathname)) {
    return (
      <>
        <i data-net-frame="" hidden />
        <ChunkRecovery />
        <WeatherWindow />
        <OfficeBrand />
        {children}
      </>
    );
  }
  if (pathname === "/foyer" || (pathname && pathname.startsWith("/foyer/"))) {
    // White-label: no Weered providers, chrome, footer, JSON-LD, titlebar, or service worker.
    return (
      <>
        <ChunkRecovery />
        {children}
      </>
    );
  }
  if (pathname && pathname.startsWith("/overlay/")) {
    // The stream overlay is an OBS browser source: just the card on a
    // transparent page. The sky, the announcement bar and the prompts that
    // came later were painting over people's streams.
    return (
      <>
        <ChunkRecovery />
        {children}
      </>
    );
  }
  // Full Weered chrome everywhere (no branch swap â†’ no remount â†’ the office recolor
  // stays put). The office room is recolored in place via the injected stylesheet.
  return (
    <>
      {OFFICE_LOGO_STYLE}
      <DesktopTitleBar />
      <ThemeRestore />
      <UiPrefsSync />
      <MyLookSync />
      <NebulaSky />
      <ShellAmbient />
      <BlizzardGuard />
      <UpdateNotice />
      <ChunkRecovery />
      {/* Weered's site-wide JSON-LD moved to its home page (components/seo/
          WeeredJsonLd.tsx, 2026-12-05): from here it went out on every host,
          and told search engines replyall.group was Weered. */}
      <OverlayProvider>
        <WeeredProvider>
          {/* A designed lobby's look across its whole space (after ThemeRestore). */}
          <SpaceTheme />
          {/* On the office's host, a firm's colours through its floor and rooms. */}
          <FloorLook />
          <OfficeDesigner />
          <WeatherWindow />
          <OfficeBrand />
          <UsernameStep />
          <SetupGate />
          <SignupSource />
          <SiteClosed />
          <ShellGate left={<LeftRail />} right={<RightRailSwitch />}>
            {children}
          </ShellGate>
          <DockDrawer />
          <LobbyBrowser />
          <OverlayHost />
          <RecordingKeeper />
          <ServiceWorkerRegister />
          <PhoneApp />
          <PushPrompt />
          <UnreadIndicator />
          <InstallPrompt />
          <KeyboardShortcuts />
          <CookieConsent />
          <BugReportButton />
          {!(pathname && pathname.startsWith("/room/")) && (
            <div className="weered-trademark-footer" data-pro-hide>
              Game names, logos, and trademarks are the property of their respective owners. Weered
              is not affiliated with or endorsed by any game publisher or platform.
            </div>
          )}
        </WeeredProvider>
      </OverlayProvider>
    </>
  );
}
