"use client";

// The forum, read and written right on a floor and in its rooms (James
// 2026-12-06: "Have a read and write feed available right in the lobby/floor
// AND a tab in the rooms"; to me: the floor's own forum and the Commons',
// switchable, as a panel beside the rooms). A floor's posts carry its id
// (api routes/forum.ts).
//
// James 2026-12-13: "make the module for the forum in the lobby/floor a full
// forum. Not just a bullet point feed." It is the community forum itself
// (components/forum/ForumPage): sections, search, sort, previews with their
// pictures, threads with replies, the full composer. A thread opens inside
// the module, so reading one never takes the page off the floor.

import Portal from "./Portal";
import React, { useState } from "react";
import ForumPage from "../forum/ForumPage";

const COMMONS = "commons";

export default function FloorForum({
  lobbyId,
  floorName,
  onClose,
}: {
  lobbyId: string;
  floorName: string;
  /** In a room it's a panel with a close button. */
  onClose?: () => void;
}) {
  const own = lobbyId !== COMMONS;
  const [scope, setScope] = useState<"floor" | "commons">(own ? "floor" : "commons");
  const where = scope === "floor" ? lobbyId : COMMONS;

  const view = (
    <section className={`ofc-forum${onClose ? " is-panel" : ""}`} aria-label="Forum">
      <style>{CSS}</style>
      <header>
        <b>Forum</b>
        {own && (
          <div className="ofc-forum-switch" role="tablist" aria-label="Which forum">
            <button
              type="button"
              role="tab"
              aria-selected={scope === "floor"}
              className={scope === "floor" ? "is-on" : ""}
              onClick={() => setScope("floor")}
              title={floorName}
            >
              This floor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === "commons"}
              className={scope === "commons" ? "is-on" : ""}
              onClick={() => setScope("commons")}
            >
              Commons
            </button>
          </div>
        )}
        {onClose && (
          <button
            type="button"
            className="ofc-forum-x"
            aria-label="Close the forum"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>
      <div className="ofc-forum-body">
        <ForumPage
          key={where}
          lobbyId={where}
          lobbyName={scope === "floor" ? floorName : "Commons"}
          inPlace
        />
      </div>
    </section>
  );
  // In a room or on a narrow floor it's a panel: drawn on the page itself (Portal.tsx).
  return onClose ? <Portal>{view}</Portal> : view;
}

const CSS = `
.ofc-forum{display:flex;flex-direction:column;min-height:0;height:100%;border-radius:12px;overflow:hidden;color:#EEF3F9;
  background:color-mix(in srgb,var(--o-0c2140,#0c2140) 92%,transparent);border:1px solid var(--o-1e3a5f,#1e3a5f)}
.ofc-forum.is-panel{position:fixed;top:72px;right:14px;bottom:14px;width:min(520px,calc(100vw - 28px));height:auto;z-index:9000;box-shadow:0 24px 60px rgba(0,0,0,.55);background:var(--o-0c2140,#0c2140)}
.ofc-forum header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.07)}
.ofc-forum header b{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:rgba(214,226,240,.9)}
.ofc-forum-switch{margin-left:auto;display:inline-flex;border:1px solid rgba(239,159,39,.4);border-radius:999px;overflow:hidden}
.ofc-forum-switch button{appearance:none;cursor:pointer;background:none;border:none;color:rgba(214,226,240,.85);font:inherit;font-size:11.5px;font-weight:700;padding:4px 10px}
.ofc-forum-switch button.is-on{background:#EF9F27;color:#14121F}
.ofc-forum-x{appearance:none;background:none;border:none;color:rgba(170,186,206,.95);font-size:20px;cursor:pointer;margin-left:4px}
.ofc-forum:not(.is-panel) .ofc-forum-x{display:none}
.ofc-forum-body{flex:1;min-height:0;display:flex;flex-direction:column}
.ofc-forum-body > *{flex:1;min-height:0}
`;
