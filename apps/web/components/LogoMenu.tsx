"use client";

import { poll } from "@/lib/floodMode";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useWeered } from "./WeeredProvider";
import { useOverlay } from "./overlays/OverlayProvider";
import { NotificationsView } from "./NotificationCenter";
import { FEEDBACK_EVENT } from "./BugReportButton";

type View = "menu" | "notifications";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE as string) || "http://127.0.0.1:4000";

function getToken(): string {
  try {
    return localStorage.getItem("weered_token") || localStorage.getItem("token") || "";
  } catch {
    return "";
  }
}

// Signed-in test: the cached user the login page writes. The session itself is
// an httpOnly cookie and the layout boot script deletes weered_token on every
// load, so the token's presence can no longer mean "signed in".
function hasCachedUser(): boolean {
  try {
    return !!JSON.parse(localStorage.getItem("weered_user") || "null")?.id;
  } catch {
    return false;
  }
}

/** `label`: shown beside the W, as a full-width row (a phone's Menu sheet). */
export function LogoMenu({ label }: { label?: string } = {}) {
  const { me, isAway, setAway, logout } = useWeered() as any;
  const router = useRouter();
  const { openSheet } = useOverlay() as any;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const [pos, setPos] = useState<{ top: number; right?: number; left?: number } | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const fetchUnread = useCallback(async () => {
    const tok = getToken();
    if (!hasCachedUser()) return;
    try {
      const r = await fetch(`${API_BASE}/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const j = await r.json();
      if (typeof j?.count === "number") setUnreadCount(j.count);
    } catch {}
  }, []);

  useEffect(() => {
    void fetchUnread();
    return poll(fetchUnread, 30000);
  }, [fetchUnread]);

  useEffect(() => {
    const onIncoming = () => setUnreadCount((c) => c + 1);
    const onCleared = () => setUnreadCount(0);
    const onDecrement = () => setUnreadCount((c) => Math.max(0, c - 1));
    window.addEventListener("weered:notification", onIncoming);
    window.addEventListener("weered:notifications:cleared", onCleared);
    window.addEventListener("weered:notifications:decrement", onDecrement);
    return () => {
      window.removeEventListener("weered:notification", onIncoming);
      window.removeEventListener("weered:notifications:cleared", onCleared);
      window.removeEventListener("weered:notifications:decrement", onDecrement);
    };
  }, []);

  const computePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const top = rect.bottom + 8;
    // Open toward the room there is: under the logo on the right (the
    // desktop's right rail) it hangs left; on the left (a phone's Control
    // Panel, 2026-11-01) it hung off the screen, so it hangs right instead.
    if (rect.left + rect.width / 2 < window.innerWidth / 2)
      setPos({ top, left: Math.max(8, rect.left) });
    else setPos({ top, right: Math.max(8, window.innerWidth - rect.right) });
  }, []);

  const toggleOpen = useCallback(() => {
    setOpen((o) => {
      if (!o) {
        computePos();
        setView("menu");
      }
      return !o;
    });
  }, [computePos]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => computePos();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [open, computePos]);

  const hot = unreadCount > 0;

  if (!me?.id) {
    return (
      <a href="/home" className="weered-rail-logo" title="Home" style={{ marginBottom: 0 }}>
        <img src="/brand/logo/weered-logo-128.png" alt="Weered" />
      </a>
    );
  }

  const close = () => setOpen(false);
  // In place, not a full reload: a reload re-sent the server's signed-out
  // shell and "GUEST" showed until the scripts loaded (James 2026-11-10).
  const goHome = () => {
    close();
    router.push("/home");
  };
  const openProfile = () => {
    close();
    openSheet?.("profile", { userId: me.id });
  };
  const openSettings = () => {
    close();
    openSheet?.("settings");
  };
  // The feedback form (BugReportButton), off the corner of every page since 2026-11-02.
  const sendFeedback = () => {
    close();
    window.dispatchEvent(new Event(FEEDBACK_EVENT));
  };
  // Your shareable card (app/rap, 2026-11-01).
  const openRapSheet = () => {
    close();
    router.push("/rap");
  };
  const toggleAway = () => {
    close();
    if (typeof setAway === "function") setAway(!isAway);
  };
  const showNotifs = () => setView("notifications");
  const doLogout = () => {
    close();
    if (typeof logout === "function") logout();
    else {
      try {
        localStorage.removeItem("weered_token");
        document.documentElement.removeAttribute("data-weered-authed");
        window.location.href = "/login";
      } catch {}
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleOpen}
        className={`weered-rail-logo weered-logo-menu-btn${label ? " weered-logo-menu-wide" : ""}${hot ? " is-hot" : ""}`}
        style={
          label
            ? undefined
            : {
                background: "transparent",
                border: "none",
                padding: 0,
                marginBottom: 0,
                cursor: "pointer",
              }
        }
      >
        <img src="/brand/logo/weered-logo-128.png" alt="Weered" />
        {label && <span className="weered-logo-menu-wide-label">{label}</span>}
        {hot && (
          <span className="weered-logo-menu-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>
        )}
      </button>
      {open &&
        pos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            className="weered-afloat weered-logo-menu-panel"
            role="menu"
            style={{
              position: "fixed",
              top: pos.top,
              right: pos.right,
              left: pos.left,
              maxWidth: "calc(100vw - 16px)",
            }}
          >
            {view === "menu" ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={goHome}
                >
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
                    <path d="M3 12l9-9 9 9" />
                    <path d="M5 10v10h14V10" />
                  </svg>
                  <span className="weered-logo-menu-label">Home</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={openProfile}
                >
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
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7" />
                  </svg>
                  <span className="weered-logo-menu-label">View profile</span>
                </button>
                <button
                  data-pro-hide
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={openRapSheet}
                >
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
                    <rect x="4" y="3" width="16" height="18" rx="2" />
                    <path d="M8 8h8M8 12h8M8 16h5" />
                  </svg>
                  <span className="weered-logo-menu-label">Rap sheet</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={showNotifs}
                >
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
                    <path d="M6 8a6 6 0 1112 0c0 7 3 7 3 9H3c0-2 3-2 3-9z" />
                    <path d="M10 21a2 2 0 004 0" />
                  </svg>
                  <span className="weered-logo-menu-label">Notifications</span>
                  {hot && (
                    <span className="weered-logo-menu-pill">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={toggleAway}
                >
                  <span
                    aria-hidden
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 14,
                      height: 14,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: isAway ? "#facc15" : "#22c55e",
                        boxShadow: isAway
                          ? "0 0 6px rgba(250,204,21,.7)"
                          : "0 0 6px rgba(34,197,94,.8)",
                      }}
                    />
                  </span>
                  <span className="weered-logo-menu-label">
                    {isAway ? "Come back" : "Lying low"}
                  </span>
                  <span className="weered-logo-menu-status">{isAway ? "AFK" : "Online"}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={openSettings}
                >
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
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3h.1a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5h.1a1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8v.1a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
                  </svg>
                  <span className="weered-logo-menu-label">Settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item"
                  onClick={sendFeedback}
                >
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
                    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                  </svg>
                  <span className="weered-logo-menu-label">Send feedback</span>
                </button>
                <div className="weered-logo-menu-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="weered-logo-menu-item is-danger"
                  onClick={doLogout}
                >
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
                    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span className="weered-logo-menu-label">Log out</span>
                </button>
              </>
            ) : (
              <NotificationsView onBack={() => setView("menu")} />
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
