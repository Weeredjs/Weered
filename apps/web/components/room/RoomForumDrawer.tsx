"use client";

// A community's forum beside a room, on Weered (r/weered review, 2026-12-10:
// "Connect Feeds to Rooms ... a panel might show when the room is open,
// showing only posts within the 'Bug Reports' forum conversations"). Opened
// from the room's Forum tab; a room named like one of the community's forum
// sections opens on that section. Reply All has its own (office/FloorForum).
import ForumPage from "../forum/ForumPage";

export default function RoomForumDrawer({
  lobbyId,
  lobbyName,
  roomName,
  onClose,
}: {
  lobbyId: string;
  lobbyName?: string;
  roomName: string;
  onClose: () => void;
}) {
  return (
    <aside
      className="weered-room-forum"
      role="dialog"
      aria-label={`${lobbyName || "Community"} forum`}
      style={{
        position: "fixed",
        top: 64,
        right: 12,
        bottom: 12,
        // Over the stage's controls and the room's chat panel, under dialogs.
        zIndex: 8500,
        width: "min(680px, calc(100vw - 24px))",
        display: "flex",
        flexDirection: "column",
        background: "#0d0f1a",
        border: "1px solid rgba(255,255,255,.1)",
        borderRadius: 10,
        boxShadow: "0 24px 60px rgba(0,0,0,.55)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 12px",
          borderBottom: "1px solid rgba(255,255,255,.08)",
        }}
      >
        <span style={{ fontWeight: 800, fontSize: 13 }}>
          💬 {lobbyName ? `${lobbyName} forum` : "Forum"}
        </span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the forum"
          style={{
            background: "none",
            border: "none",
            color: "#fff",
            opacity: 0.6,
            fontSize: 16,
            cursor: "pointer",
          }}
        >
          ✕
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <ForumPage lobbyId={lobbyId} lobbyName={lobbyName} matchSection={roomName} />
      </div>
    </aside>
  );
}
