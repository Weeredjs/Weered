"use client";
import { useState, useEffect, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useWeered } from "../../../../components/WeeredProvider";
import LobbyChatPanel from "../../../../components/LobbyChatPanel";
import RoomStage from "../../../../components/room/RoomStage";
import {
  apiFetch,
  DashboardData,
  LevelBadge,
  NAV_ITEMS,
  navAllowedFor,
  NavId,
  OverrideBadge,
  S,
} from "./shared";
import { AdminPresence } from "./AdminPresence";
import { AuditTab } from "./AuditTab";
import { BrandingTab } from "./BrandingTab";
import { ChallengesTab } from "./ChallengesTab";
import { JoinRequestsTab } from "./JoinRequestsTab";
import { LobbyEventsTab } from "./LobbyEventsTab";
import { MembersTab } from "./MembersTab";
import { ModerationTab } from "./ModerationTab";
import { ModulesTab } from "./ModulesTab";
import { FrontDoorTab } from "./FrontDoorTab";
import { HostTab } from "./HostTab";
import { AutomationsTab } from "./AutomationsTab";
import { PagesTab } from "./PagesTab";
import { DEFAULT_ROLE_NAMES, RolesTab } from "./RolesTab";
import { RoomsTab } from "./RoomsTab";
import { TiersTab } from "./TiersTab";
import { TournamentsTab } from "./TournamentsTab";
import { DeleteTab } from "./DeleteTab";
import { useProHost } from "../../../../components/office/useOffice";

/** On the office's own host a lobby is a firm's floor: tournaments and paid
 *  tiers are not offered there, and the wording is the building's. */
const OFFICE_OFF = new Set<string>(["tournaments", "tiers", "challenges"]);
const OFFICE_LABEL: Record<string, string> = {
  branding: "Name and logo",
  host: "Front desk",
  delete: "Close the floor",
};

const ADMIN_CSS = `
.lba-cols{flex:1;min-height:0;display:grid;grid-template-columns:200px minmax(0,1fr) 280px}
.lba-pick{display:none}
@media (max-width:1023px){.lba-cols{grid-template-columns:180px minmax(0,1fr) 240px}}
@media (max-width:860px){
  .lba-cols{display:flex;flex-direction:column}
  .lba-nav,.lba-title{display:none!important}
  .lba-main,.lba-chat{flex:1;min-width:0;border-left:0!important}
  .lba-cols:not(.is-chat) .lba-chat,.lba-cols.is-chat .lba-main{display:none!important}
  .lba-head{flex-wrap:wrap;gap:8px 12px;padding:10px 14px!important}
  .lba-body{padding:16px 14px 40px!important}
  .lba-two{grid-template-columns:minmax(0,1fr)!important}
  .lba-row{flex-wrap:wrap;gap:2px 12px!important}
  .lba-pick{display:flex;align-items:center;gap:10px;flex-shrink:0;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.07)}
  .lba-pick span{font-size:13px;opacity:.65}
  .lba-pick select{flex:1;min-width:0;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:inherit;font:inherit;font-size:16px;font-weight:700}
  .lba-pick option{background:#14121f;color:#f3f4f6}
}`;

export default function LobbyAdminPage() {
  const params = useParams();
  const ctx = useWeered();
  const pro = useProHost();

  const lobbyId = decodeURIComponent(String(params?.id || ""));

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nav, setNav] = useState<NavId>("branding");
  // ?tab=pages and the like open that tab (links from the lobby, e.g. Pages).
  const wantTab = useSearchParams()?.get("tab") || "";
  useEffect(() => {
    if (wantTab && NAV_ITEMS.some((n) => n.id === wantTab)) setNav(wantTab as NavId);
  }, [wantTab]);
  const [voiceOpen, setVoiceOpen] = useState(false);
  // On a phone one pane shows at a time, picked from a list at the top: the
  // three columns left the middle one no width, so the buttons seemed to do
  // nothing and the chat ran off the screen (a member's note, 2026-12-16).
  const [chatPane, setChatPane] = useState(false);

  const adminRoomId = `@admin-${lobbyId}`;

  useEffect(() => {
    try {
      ctx?.join?.(adminRoomId);
    } catch {}
    try {
      ctx?.setActiveRoomId?.(adminRoomId);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminRoomId]);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/lobbies/${encodeURIComponent(lobbyId)}/admin`);
      if (!j.ok) {
        setError(j.error || "Access denied");
        setLoading(false);
        return;
      }
      setData(j);
      setLoading(false);
    } catch {
      setError("Failed to load admin data");
      setLoading(false);
    }
  }, [lobbyId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading)
    return (
      <div
        style={{
          minHeight: "var(--weered-page-h, 100vh)",
          display: "grid",
          placeItems: "center",
          background: "var(--weered-bg, #080810)",
          color: "rgba(243,244,246,.4)",
          fontFamily: "monospace",
          fontSize: 13,
        }}
      >
        Loading admin panel...
      </div>
    );

  if (error || !data)
    return (
      <div
        style={{
          minHeight: "var(--weered-page-h, 100vh)",
          display: "grid",
          placeItems: "center",
          background: "var(--weered-bg, #080810)",
          color: "rgba(243,244,246,.5)",
          fontFamily: "monospace",
          fontSize: 13,
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>
            {error || "Access denied"}
          </div>
          <a
            href={`/lobby/${encodeURIComponent(lobbyId)}`}
            style={{ color: "rgb(216,180,254)", textDecoration: "underline" }}
          >
            {pro ? "Back to the floor" : "Back to community"}
          </a>
        </div>
      </div>
    );

  const { lobby, members, rooms: adminRooms, audit, bans, myLevel, overrideRole, perms } = data;
  const roleNames = lobby.roleNames || DEFAULT_ROLE_NAMES;
  const visibleNav = NAV_ITEMS.filter(
    (n) =>
      (overrideRole || myLevel >= n.minLevel) &&
      navAllowedFor(n, lobby.moduleType) &&
      !(pro && OFFICE_OFF.has(n.id)),
  ).map((n) => (pro && OFFICE_LABEL[n.id] ? { ...n, label: OFFICE_LABEL[n.id] } : n));
  const accent = lobby.accentColor || "rgba(124,58,237,1)";

  return (
    <div
      style={{
        // The box under the bar at the top of every page (ShellGate).
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "var(--weered-bg, #080810)",
        color: "rgba(243,244,246,.92)",
        fontFamily: "system-ui, sans-serif",
        overflow: "hidden",
      }}
    >
      <style>{ADMIN_CSS}</style>
      <div
        className="lba-head"
        style={{
          borderBottom: `1px solid ${accent}25`,
          padding: "12px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
          background: `${accent}08`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {lobby.logoUrl && (
            <img
              src={lobby.logoUrl}
              alt={`${lobby.name || lobbyId} logo`}
              style={{ width: 28, height: 28, borderRadius: 6, objectFit: "cover" }}
            />
          )}
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: "rgba(16,185,129,.85)",
              boxShadow: "0 0 6px rgba(16,185,129,.5)",
            }}
          />
          <div>
            <span style={{ fontWeight: 800, fontSize: 16, letterSpacing: "-.3px" }}>
              {lobby.name || lobbyId}
            </span>
            <span style={{ fontSize: 11, opacity: 0.4, marginLeft: 10 }}>
              {pro ? "floor admin" : "admin panel"}
            </span>
          </div>
          {lobby.verified && (
            <span
              style={{
                fontSize: 9,
                padding: "2px 6px",
                borderRadius: 999,
                border: "1px solid rgba(16,185,129,.30)",
                color: "rgb(110,231,183)",
                background: "rgba(16,185,129,.08)",
              }}
            >
              VERIFIED
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {overrideRole && <OverrideBadge role={overrideRole} />}
          <LevelBadge level={myLevel} roleNames={roleNames} />
          <button
            onClick={() => setVoiceOpen(!voiceOpen)}
            style={{ ...S.btn, fontSize: 11, display: "flex", alignItems: "center", gap: 5 }}
          >
            {voiceOpen ? "🔇" : "🎙"} Voice
          </button>
          <a
            href={`/lobby/${encodeURIComponent(lobbyId)}`}
            style={{
              fontSize: 12,
              opacity: 0.55,
              textDecoration: "none",
              padding: "5px 12px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,.10)",
              background: "rgba(255,255,255,.04)",
            }}
          >
            {pro ? "← Floor" : "← Lobby"}
          </a>
        </div>
      </div>

      {voiceOpen && (
        <RoomStage
          roomId={adminRoomId}
          mode="voice"
          onClose={() => setVoiceOpen(false)}
          style={{ flexShrink: 0 }}
        />
      )}

      <label className="lba-pick">
        <span>Show</span>
        <select
          value={chatPane ? "@chat" : nav}
          onChange={(e) => {
            const v = e.target.value;
            setChatPane(v === "@chat");
            if (v !== "@chat") setNav(v as NavId);
          }}
        >
          {visibleNav.map((item) => (
            <option key={item.id} value={item.id}>
              {item.icon} {item.label}
            </option>
          ))}
          <option value="@chat">💬 Team Chat</option>
        </select>
      </label>

      <div className={`lba-cols${chatPane ? " is-chat" : ""}`}>
        <div
          className="lba-nav"
          style={{
            borderRight: "1px solid rgba(255,255,255,.07)",
            padding: "14px 10px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 2,
            minHeight: 0,
          }}
        >
          <div style={{ ...S.label, marginBottom: 8 }}>Navigation</div>
          {visibleNav.map((item) => (
            <button
              key={item.id}
              onClick={() => setNav(item.id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                padding: "8px 10px",
                borderRadius: 9,
                border: "none",
                cursor: "pointer",
                textAlign: "left",
                width: "100%",
                background: nav === item.id ? `${accent}20` : "transparent",
                color: nav === item.id ? "rgba(216,180,254,.95)" : "rgba(148,163,184,.75)",
                fontWeight: nav === item.id ? 700 : 400,
                fontSize: 13,
                transition: "background .1s",
              }}
            >
              <span style={{ fontSize: 14 }}>{item.icon}</span>
              {item.label}
            </button>
          ))}

          <div
            style={{ marginTop: 20, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.06)" }}
          >
            <div style={S.label}>Stats</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
              <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.6 }}>
                <span>Members</span>
                <span style={{ fontWeight: 700 }}>{members.length}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.6 }}>
                <span>Rooms</span>
                <span style={{ fontWeight: 700 }}>{adminRooms.length}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.6 }}>
                <span>Bans</span>
                <span style={{ fontWeight: 700 }}>{bans.length}</span>
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: "auto",
              paddingTop: 16,
              borderTop: "1px solid rgba(255,255,255,.06)",
            }}
          >
            <AdminPresence />
          </div>
        </div>

        <div
          className="lba-main"
          style={{ display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}
        >
          <div
            className="lba-title"
            style={{
              padding: "14px 20px 12px",
              borderBottom: "1px solid rgba(255,255,255,.07)",
              flexShrink: 0,
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 15 }}>
              {visibleNav.find((n) => n.id === nav)?.icon}{" "}
              {visibleNav.find((n) => n.id === nav)?.label}
            </div>
          </div>
          <div
            className="lba-body"
            style={{ flex: 1, overflowY: "auto", padding: "20px 20px 80px" }}
          >
            {nav === "branding" && <BrandingTab lobby={lobby} onRefresh={load} />}
            {nav === "modules" && <ModulesTab lobby={lobby} onRefresh={load} />}
            {nav === "door" && <FrontDoorTab lobby={lobby} onRefresh={load} />}
            {nav === "host" && <HostTab lobby={lobby} />}
            {nav === "automations" && <AutomationsTab lobby={lobby} />}
            {nav === "pages" && <PagesTab lobby={lobby} onRefresh={load} />}
            {nav === "moderation" && <ModerationTab lobby={lobby} onRefresh={load} />}
            {nav === "rooms" && (
              <RoomsTab
                lobbyId={lobbyId}
                initialRooms={adminRooms}
                perms={perms}
                onRefresh={load}
              />
            )}
            {nav === "challenges" && <ChallengesTab lobbyId={lobbyId} />}
            {nav === "tournaments" && <TournamentsTab lobbyId={lobbyId} />}
            {nav === "roles" && <RolesTab lobby={lobby} onRefresh={load} />}
            {nav === "tiers" && (
              <TiersTab lobbyId={lobbyId} roleNames={roleNames} onRefresh={load} />
            )}
            {nav === "join-requests" && <JoinRequestsTab lobbyId={lobbyId} />}
            {nav === "events" && <LobbyEventsTab lobbyId={lobbyId} onRefresh={load} />}
            {nav === "members" && (
              <MembersTab
                lobbyId={lobbyId}
                initialMembers={members}
                roleNames={roleNames}
                myLevel={myLevel}
                perms={perms}
                overrideRole={overrideRole}
                onRefresh={load}
              />
            )}
            {nav === "audit" && <AuditTab initialLogs={audit} />}
            {nav === "delete" && (
              <DeleteTab
                lobby={lobby}
                isOwner={
                  !!lobby.ownerId && String(lobby.ownerId) === String((ctx as any)?.me?.id || "")
                }
              />
            )}
          </div>
        </div>

        <div
          className="lba-chat"
          style={{
            borderLeft: "1px solid rgba(255,255,255,.07)",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: "14px 14px 10px",
              borderBottom: "1px solid rgba(255,255,255,.07)",
              flexShrink: 0,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13 }}>Team Chat</div>
            <div style={{ fontSize: 11, opacity: 0.4, marginTop: 2 }}>
              #{adminRoomId} · admin only
            </div>
          </div>
          <div style={{ flex: 1, minHeight: 0, padding: "0 10px 10px" }}>
            <LobbyChatPanel
              roomId={adminRoomId}
              embedded
              style={{ height: "100%", display: "flex", flexDirection: "column" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
