import { Icons } from "./Icons";

/** Who may pin here: staff, the room's owner and its moderators. The server
 *  decides again (api sockets/messaging.ts chat:pin). */
export function mayPin(me: any, meta: any): boolean {
  const id = String(me?.id || "");
  const role = String(me?.globalRole || "").toUpperCase();
  if (["GOD", "STAFF", "SUPPORT", "ADMIN"].includes(role)) return true;
  const mods = Array.isArray(meta?.mods) ? meta.mods.map(String) : [];
  return !!id && (id === String(meta?.ownerId || "") || mods.includes(id));
}

function showMessage(id: string) {
  const el = document.querySelector(`[data-msg-id="${CSS.escape(id)}"]`) as HTMLElement | null;
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  const prev = el.style.background;
  el.style.transition = "background 0.2s";
  el.style.background = "rgba(232,196,138,0.18)";
  setTimeout(() => {
    el.style.background = prev;
  }, 1200);
}

/** The room's pinned messages, above its chat. A pin comes off here as well as
 *  from the message's own menu, which may be a long way up. */
export function PinsBar(props: {
  ids: unknown;
  msgs: any[];
  canUnpin: boolean;
  unpin: (msgId: string) => void;
}) {
  const ids: string[] = Array.isArray(props.ids) ? props.ids.map(String) : [];
  const pins = ids
    .map((id) => props.msgs.find((m: any) => String(m?.id || "") === id))
    .filter((m: any) => m && !m.deletedAt) as any[];
  if (!pins.length) return null;
  return (
    <details
      style={{
        marginBottom: 8,
        background: "linear-gradient(90deg, rgba(217,169,66,.08), rgba(217,169,66,.02))",
        border: "1px solid rgba(217,169,66,.22)",
        borderRadius: 8,
        flexShrink: 0,
      }}
    >
      <summary
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "6px 12px",
          cursor: "pointer",
          fontSize: 10,
          fontWeight: 800,
          letterSpacing: "1.5px",
          textTransform: "uppercase",
          color: "rgba(232,196,138,.85)",
          listStyle: "none",
        }}
      >
        <Icons.Pin />
        Pinned · {pins.length}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 9, opacity: 0.6, letterSpacing: "1px" }}>click to expand</span>
      </summary>
      <div style={{ padding: "4px 10px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
        {pins.map((pm) => {
          const id = String(pm?.id || "");
          const who = String(pm?.user?.name || pm?.user?.id || pm?.name || pm?.author || "?");
          const body = String(pm?.body || pm?.text || "");
          return (
            <div
              key={id}
              style={{
                display: "flex",
                alignItems: "stretch",
                border: "1px solid rgba(217,169,66,.18)",
                borderRadius: 5,
                background: "rgba(0,0,0,.15)",
                overflow: "hidden",
              }}
            >
              <button
                type="button"
                onClick={() => showMessage(id)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  alignItems: "baseline",
                  gap: 8,
                  padding: "6px 10px",
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  cursor: "pointer",
                  textAlign: "left",
                  fontFamily: "inherit",
                  fontSize: 12,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ color: "rgba(232,196,138,0.9)", fontWeight: 700, flexShrink: 0 }}>
                  {who}
                </span>
                <span
                  style={{
                    opacity: 0.75,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    minWidth: 0,
                  }}
                >
                  {body.length > 140 ? `${body.slice(0, 140)}…` : body}
                </span>
              </button>
              {props.canUnpin && (
                <button
                  type="button"
                  onClick={() => props.unpin(id)}
                  style={{
                    flexShrink: 0,
                    padding: "0 10px",
                    border: "none",
                    borderLeft: "1px solid rgba(217,169,66,.18)",
                    background: "transparent",
                    color: "rgba(232,196,138,.85)",
                    cursor: "pointer",
                    fontFamily: "inherit",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  Unpin
                </button>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}
