"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useWeered } from "./WeeredProvider";
import LobbyChatPanel from "./LobbyChatPanel";
import { onActivate } from "@/lib/a11y";
import { dialedInHere, setDialedIn } from "@/lib/chatDialIn";

interface Props {
  roomId: string;
  title?: string;
  accentColor?: string;
  // Start closed regardless of viewport (lobby pages embed the chat inline on
  // the Lobby tab, so the drawer is a companion for the other tabs).
  defaultOpen?: boolean;
  // Hide the CHAT edge tab (used while the inline chat is on screen); the
  // drawer still listens for weered:chat:dialin to go fullscreen.
  hideTab?: boolean;
}

export default function LobbyChatDrawer({
  roomId,
  title,
  accentColor,
  defaultOpen,
  hideTab,
}: Props) {
  const [open, setOpen] = useState(() =>
    defaultOpen !== undefined
      ? defaultOpen
      : typeof window !== "undefined"
        ? window.innerWidth > 767
        : true,
  );
  const [mounted, setMounted] = useState(false);
  const [unread, setUnread] = useState(0);
  const effectiveRoomId = (() => {
    let rid = String(roomId || "").trim();
    if (rid.startsWith("room:")) rid = rid.slice(5);
    try {
      rid = decodeURIComponent(rid);
    } catch {}
    return rid;
  })();
  // Dialed in on this lobby or room, not just anywhere (lib/chatDialIn.ts).
  const [fullscreen, setFullscreen] = useState(
    () => typeof window !== "undefined" && dialedInHere(effectiveRoomId),
  );
  const openRef = useRef(false);

  const ctx = useWeered() as any;

  // On a phone the drawer is the whole screen, so it's drawn on the page itself:
  // inside a lobby's column "fixed" meant fixed to the column, and the message
  // box sat a screen further down.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 767px)");
    if (!mq) return;
    const read = () => setPhone(mq.matches);
    read();
    mq.addEventListener?.("change", read);
    return () => mq.removeEventListener?.("change", read);
  }, []);

  const toggleFullscreen = () => {
    const next = !fullscreen;
    setDialedIn(effectiveRoomId, next);
    setFullscreen(next);
    // While the lobby's own chat is on the page (hideTab), that's where Expand
    // was pressed, and Collapse goes back to it. It left this drawer open over
    // the page: the same chat twice (reported 2026-12-14).
    setOpen(next || !hideTab);
    setUnread(0);
  };

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen, hideTab]);

  // A phone's tab bar stays in view under the chat: its buttons close it first.
  useEffect(() => {
    if (!phone) return;
    const onNav = () => {
      setDialedIn(effectiveRoomId, false);
      setFullscreen(false);
      setOpen(false);
    };
    window.addEventListener("weered:sheets:clear", onNav);
    return () => window.removeEventListener("weered:sheets:clear", onNav);
  }, [phone, effectiveRoomId]);

  const ac = accentColor || "#7C3AED";
  const acDim = `${ac}33`;
  const acMid = `${ac}55`;

  // Leaving the lobby or room, or moving to another, collapses it.
  const dialRoom = useRef(effectiveRoomId);
  useEffect(() => {
    if (dialRoom.current === effectiveRoomId) return;
    setDialedIn(dialRoom.current, false);
    dialRoom.current = effectiveRoomId;
    setFullscreen(false);
  }, [effectiveRoomId]);
  useEffect(() => () => setDialedIn(dialRoom.current, false), []);

  useEffect(() => {
    openRef.current = open;
    try {
      window.dispatchEvent(new CustomEvent("weered:chat:drawer", { detail: { open } }));
    } catch {}
  }, [open]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // "Dial In" from the inline lobby chat: open the drawer straight into
  // fullscreen — the chat takes the whole stage.
  useEffect(() => {
    const onDialIn = (e: Event) => {
      // Only this chat's own Dial In, when it says whose it is.
      const want = (e as CustomEvent).detail?.roomId;
      if (want && String(want) !== effectiveRoomId) return;
      setDialedIn(effectiveRoomId, true);
      setFullscreen(true);
      setOpen(true);
      setUnread(0);
    };
    window.addEventListener("weered:chat:dialin", onDialIn);
    return () => window.removeEventListener("weered:chat:dialin", onDialIn);
  }, [effectiveRoomId]);

  useEffect(() => {
    function onChatNew(e: Event) {
      const detail = (e as CustomEvent)?.detail;
      if (!detail || String(detail.roomId || "") !== effectiveRoomId) return;
      const senderId = detail.msg?.user?.id;
      const myId = ctx?.me?.id;
      if (senderId && myId && senderId === myId) return;
      if (!openRef.current) {
        setUnread((prev) => prev + 1);
      }
    }
    window.addEventListener("weered:chat:new", onChatNew);
    return () => window.removeEventListener("weered:chat:new", onChatNew);
  }, [effectiveRoomId, ctx?.me?.id]);

  function handleOpen() {
    setOpen(true);
    setUnread(0);
  }

  function handleToggle() {
    if (open) {
      setOpen(false);
    } else {
      handleOpen();
    }
  }

  const hasUnread = unread > 0;
  const onPage = (drawer: React.ReactNode) =>
    phone ? createPortal(drawer, document.body) : drawer;

  return (
    <>
      <style>{`
        @keyframes drawerSlideIn {
          from { transform: translateX(100%); opacity: 0; }
          to   { transform: translateX(0);    opacity: 1; }
        }
        @keyframes unreadGlow {
          0%, 100% { opacity: 0.85; }
          50%      { opacity: 1; }
        }
        @keyframes unreadPulse {
          0%, 100% { transform: translateY(-50%) scale(1); }
          50%      { transform: translateY(-50%) scale(1.15); }
        }
        .lobby-chat-drawer {
          position: absolute;
          top: 0; right: 0; bottom: 4px;
          width: min(340px, 90%);
          display: flex; flex-direction: column;
          background: rgba(10, 10, 18, 0.96);
          border-left: 1px solid ${acDim};
          border-radius: 0 14px 14px 0;
          z-index: 50; overflow: hidden;
          box-shadow: -8px 0 40px rgba(0,0,0,0.45), inset 1px 0 0 rgba(255,255,255,0.04);
          animation: drawerSlideIn 0.38s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .lobby-chat-drawer.weered-chat-fullscreen {
          position: fixed !important;
          top: var(--wtb-h, 0px) !important;
          right: 0 !important;
          bottom: 0 !important;
          width: auto !important;
          max-width: none !important;
          border-radius: 0 !important;
          border-left: 1px solid ${acMid} !important;
          background: rgba(8, 8, 20, 0.97) !important;
          z-index: 120 !important;
          animation: none !important;
          box-shadow: -12px 0 60px rgba(0,0,0,0.55);
        }
        @media (max-width: 767px) {
          .lobby-chat-drawer {
            position: fixed !important;
            top: 0 !important; right: 0 !important; bottom: 56px !important; left: 0 !important;
            width: 100% !important;
            border-radius: 0 !important;
            background: rgba(10, 10, 18, 0.97) !important;
          }
        }
        .lobby-chat-tab {
          position: absolute;
          right: 0; top: 50%;
          transform: translateY(-50%);
          writing-mode: vertical-rl;
          text-orientation: mixed;
          padding: 14px 7px;
          background: ${ac}2e;
          border: 1px solid ${acMid};
          border-right: none;
          border-radius: 10px 0 0 10px;
          color: ${ac};
          font-size: 11px; font-weight: 700;
          letter-spacing: 0.12em;
          cursor: pointer; z-index: 49;
          transition: background 0.15s, right 0.38s cubic-bezier(0.22, 1, 0.36, 1);
          user-select: none;
        }
        @media (max-width: 767px) {
          .lobby-chat-tab {
            position: fixed !important;
            right: 0 !important;
            top: 40% !important;
            z-index: 100 !important;
          }
        }
        .lobby-chat-tab:hover {
          background: ${ac}44;
        }
        .lobby-chat-tab.has-unread {
          animation: unreadGlow 2s ease-in-out infinite;
          background: ${ac}3a;
          border-color: ${ac};
        }
        .lobby-chat-tab.open {
          animation: none;
          background: ${ac}3a;
        }
        .lobby-drawer-header {
          display: flex; align-items: center; justify-content: space-between;
          padding: 12px 14px 10px;
          border-bottom: 1px solid ${acDim};
          flex-shrink: 0;
        }
        .lobby-drawer-title {
          font-size: 12px; font-weight: 800;
          color: ${ac};
          letter-spacing: 0.06em;
          text-transform: uppercase;
          opacity: 0.85;
        }
        .lobby-drawer-close {
          width: 24px; height: 24px;
          border-radius: 6px;
          border: 1px solid rgba(255,255,255,0.08);
          background: rgba(255,255,255,0.04);
          color: rgba(148,163,184,0.6);
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; font-size: 12px;
          transition: all 0.15s; flex-shrink: 0;
        }
        .lobby-drawer-close:hover {
          background: rgba(255,255,255,0.08);
          color: rgba(243,244,246,0.9);
          border-color: rgba(255,255,255,0.15);
        }
        .lobby-chat-drawer::before {
          content: '';
          position: absolute; inset: 0;
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.03'/%3E%3C/svg%3E");
          pointer-events: none; z-index: 0; opacity: 0.4;
        }
      `}</style>

      {mounted && !hideTab && (
        <div
          className={`lobby-chat-tab${open ? " open" : ""}${hasUnread && !open ? " has-unread" : ""}`}
          onClick={handleToggle}
          onKeyDown={onActivate(() => handleToggle())}
          tabIndex={0}
          role="button"
          style={{ right: open ? "min(340px, 90%)" : 0 }}
        >
          CHAT
          {hasUnread && !open && (
            <div
              style={{
                position: "absolute",
                top: 8,
                left: "50%",
                transform: "translateX(-50%)",
                writingMode: "horizontal-tb",
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                background: "#ef4444",
                border: "2px solid rgba(10,10,18,0.9)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 800,
                color: "#fff",
                lineHeight: 1,
                padding: "0 4px",
                animation: "unreadPulse 2s ease-in-out infinite",
              }}
            >
              {unread > 99 ? "99+" : unread}
            </div>
          )}
        </div>
      )}

      {mounted &&
        open &&
        onPage(
          <div
            className={`lobby-chat-drawer${fullscreen ? " weered-chat-fullscreen" : ""}`}
            onTouchStart={(e) => {
              (e.currentTarget as any)._swipe = { x: e.touches[0].clientX, t: Date.now() };
            }}
            onTouchMove={(e) => {
              const s = (e.currentTarget as any)._swipe;
              if (!s) return;
              const dx = e.touches[0].clientX - s.x;
              if (dx > 0) {
                (e.currentTarget as any)._swipeDx = dx;
              }
            }}
            onTouchEnd={(e) => {
              const dx = (e.currentTarget as any)._swipeDx || 0;
              const dt = Date.now() - ((e.currentTarget as any)._swipe?.t || Date.now());
              if (dx > 60 || (dx > 20 && dx / Math.max(1, dt) > 0.3)) setOpen(false);
              (e.currentTarget as any)._swipe = null;
              (e.currentTarget as any)._swipeDx = 0;
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                opacity: 0.14,
                flexDirection: "column",
                gap: 6,
              }}
            >
              <svg
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ color: ac }}
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
              <span
                style={{
                  fontFamily: "'DM Mono', monospace",
                  fontSize: 10,
                  letterSpacing: "0.2em",
                  textTransform: "uppercase",
                  color: ac,
                }}
              >
                swipe to close
              </span>
            </div>
            <div
              className="lobby-drawer-header"
              style={{ position: "relative", zIndex: 1, gap: 8 }}
            >
              <span className="lobby-drawer-title">
                {title ?? (effectiveRoomId === "lobby" ? "Town Square" : "Lobby Chat")}
                {fullscreen ? " · Fullscreen" : ""}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title={fullscreen ? "Collapse chat (Esc)" : "Go fullscreen — room to breathe"}
                  aria-label={fullscreen ? "Collapse chat" : "Go fullscreen"}
                  className="weered-chat-fullscreen-cta"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 12px 5px 10px",
                    borderRadius: 7,
                    border: `1px solid ${fullscreen ? `${ac}b0` : acMid}`,
                    background: fullscreen
                      ? `linear-gradient(135deg, ${ac}55, ${ac}30)`
                      : `linear-gradient(135deg, ${ac}35, ${ac}18)`,
                    color: fullscreen ? "#fff" : ac,
                    fontFamily: "inherit",
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.12em",
                    textTransform: "uppercase",
                    cursor: "pointer",
                    transition: "all .15s",
                  }}
                >
                  {fullscreen ? (
                    <>
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="4 14 10 14 10 20" />
                        <polyline points="20 10 14 10 14 4" />
                        <line x1="14" y1="10" x2="21" y2="3" />
                        <line x1="3" y1="21" x2="10" y2="14" />
                      </svg>
                      <span>Collapse</span>
                    </>
                  ) : (
                    <>
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="15 3 21 3 21 9" />
                        <polyline points="9 21 3 21 3 15" />
                        <line x1="21" y1="3" x2="14" y2="10" />
                        <line x1="3" y1="21" x2="10" y2="14" />
                      </svg>
                      <span>Dial In</span>
                    </>
                  )}
                </button>
                {!fullscreen && (
                  <div
                    className="lobby-drawer-close"
                    onClick={() => setOpen(false)}
                    onKeyDown={onActivate(() => setOpen(false))}
                    tabIndex={0}
                    role="button"
                  >
                    ✕
                  </div>
                )}
              </div>
            </div>
            <div
              style={{
                flex: 1,
                minHeight: 0,
                position: "relative",
                zIndex: 1,
                paddingBottom: phone ? 0 : 32,
              }}
            >
              <LobbyChatPanel roomId={roomId} embedded={true} />
            </div>
          </div>,
        )}
    </>
  );
}
