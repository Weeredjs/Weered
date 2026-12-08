"use client";

// Who is in a room, on a floor's slim room card (components/LobbyRoomDirectory.tsx):
// up to three faces beside the head count, each named on hover (James
// 2026-12-07: who's in which room, not only how many).
import React from "react";

type Person = { id?: string; name?: string; avatar?: string | null };

export default function SlimFaces({ users }: { users: Person[] }) {
  if (!users.length) return null;
  return (
    <div className="rd-slim-faces" style={{ display: "flex", flexShrink: 0 }}>
      {users.slice(0, 3).map((u, i) => (
        <span
          key={u.id || i}
          title={u.name || ""}
          style={{
            width: 22,
            height: 22,
            borderRadius: "50%",
            marginLeft: i ? -7 : 0,
            border: "1.5px solid rgba(12,18,26,.9)",
            overflow: "hidden",
            flexShrink: 0,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 9,
            fontWeight: 700,
            color: "#fff",
            background: "#38506b",
          }}
        >
          {u.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={u.avatar}
              alt={u.name || ""}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            (u.name || "?")[0]?.toUpperCase()
          )}
        </span>
      ))}
    </div>
  );
}
