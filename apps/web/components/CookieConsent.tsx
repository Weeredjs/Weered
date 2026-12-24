"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "weered_cookie_consent";
const CURRENT_VERSION = 1;

type Consent = {
  version: number;
  essential: true;
  functional: boolean;
  analytics: boolean;
  acceptedAt: string;
};

function loadConsent(): Consent | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== "object") return null;
    if (p.version !== CURRENT_VERSION) return null;
    return p as Consent;
  } catch {
    return null;
  }
}

function saveConsent(c: Consent) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent("weered:cookie:consent", { detail: c }));
  } catch {}
}

export function getConsent(): Consent | null {
  if (typeof window === "undefined") return null;
  return loadConsent();
}

/** Whether they've answered the cookie notice, on this visit or before. What
 *  else asks something at the foot of a phone waits for it. */
export function useCookiesAnswered(): boolean {
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    const look = () => setAnswered(!!loadConsent());
    look();
    window.addEventListener("weered:cookie:consent", look);
    return () => window.removeEventListener("weered:cookie:consent", look);
  }, []);
  return answered;
}

export function openConsentBanner() {
  try {
    window.dispatchEvent(new CustomEvent("weered:cookie:open"));
  } catch {}
}

export default function CookieConsent() {
  const [show, setShow] = useState(false);
  const [mount, setMount] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = loadConsent();
    if (!c) {
      const t = setTimeout(() => {
        setShow(true);
        setTimeout(() => setMount(true), 10);
      }, 700);
      return () => clearTimeout(t);
    }
  }, []);

  useEffect(() => {
    function onOpen() {
      setShow(true);
      setTimeout(() => setMount(true), 10);
    }
    window.addEventListener("weered:cookie:open", onOpen);
    return () => window.removeEventListener("weered:cookie:open", onOpen);
  }, []);

  function accept(all: boolean) {
    if (busy) return;
    setBusy(true);
    saveConsent({
      version: CURRENT_VERSION,
      essential: true,
      functional: all,
      analytics: all,
      acceptedAt: new Date().toISOString(),
    });
    setMount(false);
    setTimeout(() => {
      setShow(false);
      setBusy(false);
    }, 180);
  }

  // A slim bar, and room under the page for it: as a card it lay over whatever
  // was there, the sign-in page's own lines among them (2026-12-15). The app's
  // frame is exactly the window's height, so it keeps its size.
  const bar = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = bar.current;
    if (!show || !el || document.querySelector(".weered-shell")) return;
    const was = document.body.style.paddingBottom;
    const fit = () => (document.body.style.paddingBottom = `${el.offsetHeight}px`);
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      document.body.style.paddingBottom = was;
    };
  }, [show]);

  if (!show) return null;

  return (
    <div
      ref={bar}
      role="dialog"
      aria-label="Cookie consent"
      className="weered-cookie"
      style={{
        opacity: mount ? 1 : 0,
        transform: mount ? "translateY(0)" : "translateY(20px)",
      }}
    >
      <style>{CSS}</style>
      <p>
        This site keeps your sign-in, theme and settings in your browser. You can also allow synced
        preferences, and analytics that show us what&apos;s broken. Nothing is shared with third
        parties by default. <a href="/privacy">Privacy policy</a>
      </p>
      <div>
        <button type="button" onClick={() => accept(false)} disabled={busy}>
          Essentials only
        </button>
        <button type="button" className="is-all" onClick={() => accept(true)} disabled={busy}>
          Accept all
        </button>
      </div>
    </div>
  );
}

const CSS = `
.weered-cookie{position:fixed;left:0;right:0;bottom:0;z-index:10000;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:10px 18px;padding:8px 18px;font-family:inherit;
  color:var(--weered-text,rgba(243,244,246,.95));background:linear-gradient(var(--weered-panel,rgba(20,18,16,.98)),var(--weered-panel,rgba(20,18,16,.98))),var(--weered-bg,#0c0b0a);border-top:1px solid var(--weered-border2,rgba(148,163,184,.28));box-shadow:0 -10px 30px rgba(0,0,0,.35);
  transition:opacity .22s cubic-bezier(.22,1,.36,1),transform .26s cubic-bezier(.22,1,.36,1)}
.weered-cookie p{margin:0;max-width:880px;font-size:12px;line-height:1.45;color:var(--weered-muted,rgba(148,163,184,.88))}
.weered-cookie a{color:var(--weered-accent-text,rgba(196,181,253,.95));text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
.weered-cookie > div{display:flex;gap:8px;flex:none}
.weered-cookie button{min-height:34px;padding:0 14px;border-radius:8px;font-family:inherit;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;
  color:var(--weered-text,rgba(243,244,246,.92));background:transparent;border:1px solid var(--weered-border2,rgba(148,163,184,.32))}
.weered-cookie button.is-all{color:var(--weered-accent-text,rgba(196,181,253,.95));background:var(--weered-accent-bg,rgba(124,58,237,.18));border-color:var(--weered-accent-ring,rgba(124,58,237,.45))}
.weered-cookie button:disabled{cursor:default;opacity:.7}
@media (max-width:700px){
  .weered-cookie{flex-direction:column;align-items:stretch;gap:8px;padding:10px 12px}
  .weered-cookie p{font-size:11.5px;line-height:1.4}
  .weered-cookie button{flex:1}
}
`;
