"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";


import { useWeered } from "../WeeredProvider";
import { useVoice } from "../VoiceContext";
import MicSettings from "../MicSettings";
import { HostShareSwitch, ShareButton, ShareSwitcher, useInThisCall, useShareRules } from "./ScreenShareBits";
import { pickShare, shownShare, sortShares, type SharePick } from "../../lib/screenShare";
import { safeImgSrc } from "../../lib/safeUrl";
import { searchVideos } from "../../lib/videoSearch";
import { onActivate } from "../../lib/a11y";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

export type StageMode = "voice" | "video" | "screen" | "youtube" | "browser" | "twitch" | "article" | "poker" | "fakeout" | "destiny" | "league" | "fortnite" | "pubg" | "hq" | "cs2" | "dota2" | "study" | "dnd" | "windrose" | "helldivers" | "hll" | "hllv" | "chess" | "gta" | "eve" | "assetto" | "office" | "va" | "forum" | "calendar" | null;

interface Props {
  roomId: string;
  mode: StageMode;
  moduleType?: string;
  roomUsers?: { id: string; name: string; role?: string; globalRole?: string; avatarColor?: string }[];
  onClose: () => void;
  style?: React.CSSProperties;
  /** Cameras and screen sharing, as the lobby's "What's inside" allows. */
  allow?: { video?: boolean; screen?: boolean };
}



import { avatarBg as avatarColor } from "../../lib/avatarColor";
import GtaModulePanel from "./GtaModulePanel";
import DndStage from "./DndStage";
import { isHostOf } from "../../lib/hostOf";

// Decode HTML entities in untrusted external titles WITHOUT executing markup:
// a <textarea> is RCDATA, so any tags inside become inert text (no XSS).
function decodeEntities(input: string): string {
  if (typeof document === "undefined") return input;
  const el = document.createElement("textarea");
  el.innerHTML = input;
  return el.value;
}

// Game panels are code-split: a room only downloads the module it runs.
const stageLoading = () => (
  <div style={{ flex: 1, display: "grid", placeItems: "center", minHeight: 200, color: "rgba(148,163,184,.4)", fontSize: 12 }}>Loading module\u2026</div>
);
const PokerTable = dynamic(() => import("../PokerTable"), { loading: stageLoading, ssr: false });
const TradingModulesPanel = dynamic(() => import("../TradingModulesPanel"), { loading: stageLoading, ssr: false });
const LobbyModulesPanel = dynamic(() => import("../LobbyModulesPanel"), { loading: stageLoading, ssr: false });
const VaModulesPanel = dynamic(() => import("../va/VaModulesPanel"), { loading: stageLoading, ssr: false });
const LeagueModulesPanel = dynamic(() => import("../LeagueModulesPanel"), { loading: stageLoading, ssr: false });
const FortniteModulesPanel = dynamic(() => import("../FortniteModulesPanel"), { loading: stageLoading, ssr: false });
const PubgModulesPanel = dynamic(() => import("../PubgModulesPanel"), { loading: stageLoading, ssr: false });
const HeadquartersModulesPanel = dynamic(() => import("../HeadquartersModulesPanel"), { loading: stageLoading, ssr: false });
const CS2ModulesPanel = dynamic(() => import("../CS2ModulesPanel"), { loading: stageLoading, ssr: false });
const Dota2ModulesPanel = dynamic(() => import("../Dota2ModulesPanel"), { loading: stageLoading, ssr: false });
const StudyModulesPanel = dynamic(() => import("../StudyModulesPanel"), { loading: stageLoading, ssr: false });
const WindroseModulesPanel = dynamic(() => import("../WindroseModulesPanel"), { loading: stageLoading, ssr: false });
const HelldiversModulesPanel = dynamic(() => import("../HelldiversModulesPanel"), { loading: stageLoading, ssr: false });
const HllModulesPanel = dynamic(() => import("../HllModulesPanel"), { loading: stageLoading, ssr: false });
const HllvModulesPanel = dynamic(() => import("../hllv/HllvModulesPanel"), { loading: stageLoading, ssr: false });
const EveModulesPanel = dynamic(() => import("../EveModulesPanel"), { loading: stageLoading, ssr: false });
const AssettoCorsaModulesPanel = dynamic(() => import("../AssettoCorsaModulesPanel"), { loading: stageLoading, ssr: false });

function extractVideoId(input: string): string | null {
  const s = String(input || "").trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const url = new URL(s.startsWith("http") ? s : `https://${s}`);
    if (isHostOf(url.hostname, "youtu.be")) return url.pathname.slice(1).split("/")[0];
    if (isHostOf(url.hostname, "youtube.com")) return url.searchParams.get("v");
  } catch {}
  return null;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

function YoutubeStage({ roomId, onClose, style }: { roomId: string; onClose: () => void; style?: React.CSSProperties }) {
  const { sendRaw, ytStateByRoom } = useWeered() as any;
  const playerRef    = useRef<any>(null);
  const playerDivRef = useRef<HTMLDivElement>(null);
  const isSyncing    = useRef(false);

  const [videoId,   setVideoId  ] = useState<string | null>(null);
  const [inputVal,  setInputVal ] = useState("");
  const [inputErr,  setInputErr ] = useState("");
  const [ytReady,   setYtReady  ] = useState(false);
  const [_playing,   setPlaying  ] = useState(false);
  const didInitFromBuffer = useRef(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMode, setSearchMode] = useState(true);
  const [searchSaid, setSearchSaid] = useState(""); // why there's nothing to show

  useEffect(() => {
    if (didInitFromBuffer.current) return;
    const buf = ytStateByRoom?.[roomId];
    if (buf?.videoId) {
      didInitFromBuffer.current = true;
      setVideoId(buf.videoId);
      setPlaying(buf.playing);
    }
  }, [ytStateByRoom, roomId]);

  useEffect(() => {
    if (window.YT?.Player) { setYtReady(true); return; }
    const existing = document.getElementById("yt-iframe-api");
    if (!existing) {
      const s = document.createElement("script");
      s.id  = "yt-iframe-api";
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
    const poll = setInterval(() => {
      if (window.YT?.Player) { setYtReady(true); clearInterval(poll); }
    }, 200);
    return () => clearInterval(poll);
  }, []);

  const currentVideoRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ytReady || !playerDivRef.current || playerRef.current) return;
    playerRef.current = new window.YT.Player(playerDivRef.current, {
      width: "100%",
      height: "100%",
      playerVars: { autoplay: 0, controls: 1, rel: 0, modestbranding: 1 },
      events: {
        onStateChange: (e: any) => {
          if (isSyncing.current) return;
          const YT = window.YT;
          const pos = playerRef.current?.getCurrentTime?.() ?? 0;
          if (e.data === YT.PlayerState.PLAYING) {
            sendRaw?.({ type: "youtube:play",  roomId, position: pos });
            setPlaying(true);
          } else if (e.data === YT.PlayerState.PAUSED) {
            sendRaw?.({ type: "youtube:pause", roomId, position: pos });
            setPlaying(false);
          }
        },
        onReady: () => {
          if (currentVideoRef.current) {
            playerRef.current?.loadVideoById?.(currentVideoRef.current);
          }
          const buf = ytStateByRoom?.[roomId];
          if (buf?.videoId && buf.videoId === currentVideoRef.current) {
            const drift = (Date.now() - (buf.updatedAt || Date.now())) / 1000;
            const target = (buf.position || 0) + (buf.playing ? drift : 0);
            if (target > 2) {
              isSyncing.current = true;
              playerRef.current?.seekTo?.(target, true);
              setTimeout(() => { isSyncing.current = false; }, 800);
            }
            if (buf.playing) {
              playerRef.current?.playVideo?.();
              setPlaying(true);
            }
          }
        },
      },
    });
    return () => {
      const p = playerRef.current;
      playerRef.current = null;
      setTimeout(() => {
        try {
          try { const iframe = p?.getIframe?.(); iframe?.parentNode?.removeChild(iframe); } catch {}
          p?.destroy?.();
        } catch {}
      }, 0);
    };
  }, [ytReady]);

  useEffect(() => {
    currentVideoRef.current = videoId;
    if (!videoId || !playerRef.current) return;
    try {
      playerRef.current.loadVideoById(videoId);
    } catch {}
  }, [videoId]);

  useEffect(() => {
    const handler = (ev: any) => {
      const d = ev.detail;
      if (!d || d.roomId !== roomId) return;

      if (d.type === "youtube:stop" || d.type === "youtube:stopped") {
        setVideoId(null);
        setPlaying(false);
        return;
      }

      if (d.type === "youtube:load") {
        if (!d.videoId) return;
        if (playerRef.current?.loadVideoById && d.videoId !== videoId) {
          isSyncing.current = true;
          playerRef.current.loadVideoById(d.videoId);
          setTimeout(() => { isSyncing.current = false; }, 800);
        }
        setVideoId(d.videoId);
        return;
      }

      if (d.type === "youtube:play") {
        const player = playerRef.current;
        if (!player?.seekTo) return;
        isSyncing.current = true;
        try {
          const drift = (Date.now() - (d.updatedAt ?? Date.now())) / 1000;
          const target = (d.position ?? 0) + drift;
          const current = player.getCurrentTime?.() ?? 0;
          if (Math.abs(current - target) > 2) player.seekTo(target, true);
          player.playVideo?.();
          setPlaying(true);
        } finally {
          setTimeout(() => { isSyncing.current = false; }, 500);
        }
        return;
      }

      if (d.type === "youtube:pause") {
        const player = playerRef.current;
        if (!player?.seekTo) return;
        isSyncing.current = true;
        try {
          const target = d.position ?? 0;
          const current = player.getCurrentTime?.() ?? 0;
          if (Math.abs(current - target) > 2) player.seekTo(target, true);
          player.pauseVideo?.();
          setPlaying(false);
        } finally {
          setTimeout(() => { isSyncing.current = false; }, 500);
        }
        return;
      }

      if (d.type === "youtube:state") {
        if (d.videoId && d.videoId !== videoId) {
          if (playerRef.current?.loadVideoById) {
            isSyncing.current = true;
            playerRef.current.loadVideoById(d.videoId);
            setVideoId(d.videoId);
            setTimeout(() => { isSyncing.current = false; }, 800);
            return;
          }
          setVideoId(d.videoId);
          return;
        }
        const player = playerRef.current;
        if (!player?.seekTo) return;
        isSyncing.current = true;
        try {
          const drift = (Date.now() - (d.updatedAt ?? Date.now())) / 1000;
          const target = (d.position ?? 0) + (d.playing ? drift : 0);
          const current = player.getCurrentTime?.() ?? 0;
          if (Math.abs(current - target) > 2) player.seekTo(target, true);
          if (d.playing) { player.playVideo?.(); setPlaying(true); }
          else           { player.pauseVideo?.(); setPlaying(false); }
        } finally {
          setTimeout(() => { isSyncing.current = false; }, 500);
        }
      }
    };

    window.addEventListener("weered:youtube", handler as any);
    return () => window.removeEventListener("weered:youtube", handler as any);
  }, [roomId, videoId]);

  const loadVideo = () => {
    const id = extractVideoId(inputVal);
    if (!id) { setInputErr("Couldn't find a YouTube video ID in that URL."); return; }
    setInputErr("");
    setVideoId(id);
    sendRaw?.({ type: "youtube:load", roomId, videoId: id });
    setInputVal("");
    setSearchMode(false);
  };

  const loadFromSearch = (id: string) => {
    setVideoId(id);
    sendRaw?.({ type: "youtube:load", roomId, videoId: id });
    setSearchMode(false);
    setSearchResults([]);
    setSearchQuery("");
  };

  const doSearch = async () => {
    const q = searchQuery.trim();
    if (!q || searching) return;
    setSearching(true);
    const { results, say } = await searchVideos(q);
    setSearchResults(results);
    setSearchSaid(say);
    setSearching(false);
  };

  const onSearchInput = (val: string) => {
    setSearchQuery(val);
    setSearchSaid("");
    if (!val.trim()) setSearchResults([]);
  };

  const stopVideo = () => {
    sendRaw?.({ type: "youtube:stop", roomId });
    try { playerRef.current?.stopVideo?.(); } catch {}
    setVideoId(null);
    setPlaying(false);
    setSearchMode(true);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--weered-room-scrim)", ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderBottom: "1px solid rgba(255,255,255,.07)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", opacity: 0.6 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: videoId ? "#22c55e" : "rgba(255,255,255,.2)", boxShadow: videoId ? "0 0 6px #22c55e" : "none", display: "inline-block" }} />
          YouTube Sync
        </div>
        {videoId && (
          <button onClick={stopVideo} style={{ marginLeft: "auto", fontSize: 11, padding: "3px 10px", borderRadius: 6, border: "1px solid rgba(239,68,68,.3)", background: "rgba(239,68,68,.1)", color: "#fca5a5", cursor: "pointer" }}>
            Stop
          </button>
        )}
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", opacity: 0.4, fontSize: 16, color: "#fff", padding: "2px 4px", marginLeft: videoId ? 0 : "auto" }}>✕</button>
      </div>

      <style>{`.yt-stage-player iframe { position:absolute !important; inset:0 !important; width:100% !important; height:100% !important; }`}</style>
      <div style={{ display: videoId ? "flex" : "none", flex: 1, minHeight: 0, gap: 0, overflow: "hidden" }}>
        <div style={{ flex: 1, background: "#000", position: "relative", minWidth: 0, overflow: "hidden" }}>
          <div ref={playerDivRef} className="yt-stage-player" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
        </div>
          <div style={{ width: 220, borderLeft: "1px solid rgba(255,255,255,.07)", background: "var(--weered-room-hollow)", padding: "10px 10px", display: "flex", flexDirection: "column", gap: 6, flexShrink: 0, overflow: "hidden" }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.35 }}>Now Playing</div>
            <div style={{ fontSize: 11, padding: "5px 8px", borderRadius: 6, border: "1px solid rgba(124,106,245,.3)", background: "rgba(124,106,245,.1)", color: "var(--weered-room-accent)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              ▶ {videoId}
            </div>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.35, marginTop: 6 }}>Search / Load Next</div>
            <input
              value={searchQuery}
              onChange={e => onSearchInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && void doSearch()}
              enterKeyHint="search"
              placeholder="Search YouTube..."
              style={{ width: "100%", background: "rgba(0,0,0,.3)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 6, padding: "5px 8px", fontSize: 11, color: "#fff", outline: "none" }}
            />
            <div style={{ flex: 1, overflow: "auto", scrollbarWidth: "thin", scrollbarColor: "rgba(148,163,184,.2) transparent" }}>
              {searching && <div style={{ fontSize: 10, opacity: 0.4, padding: 8 }}>Searching...</div>}
              {!searching && searchSaid && <div role="status" style={{ fontSize: 10, opacity: 0.7, padding: 8 }}>{searchSaid}</div>}
              {searchResults.map((r: any) => (
                <button
                  key={r.videoId}
                  onClick={() => loadFromSearch(r.videoId)}
                  style={{ display: "flex", gap: 6, padding: 5, borderRadius: 6, border: "1px solid transparent", background: "transparent", cursor: "pointer", textAlign: "left", width: "100%", marginBottom: 4 }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(124,106,245,.12)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(124,106,245,.25)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent"; (e.currentTarget as HTMLElement).style.borderColor = "transparent"; }}
                >
                  {r.thumbnail && <img src={r.thumbnail} alt="Video thumbnail" style={{ width: 64, height: 36, objectFit: "cover", borderRadius: 4, flexShrink: 0, background: "#111" }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 10, fontWeight: 600, color: "var(--weered-room-text-2)", lineHeight: 1.2, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as any }}
                    >{decodeEntities(r.title)}</div>
                    <div style={{ fontSize: 9, color: "rgba(148,163,184,.4)", marginTop: 1 }}>{r.channel}</div>
                  </div>
                </button>
              ))}
            </div>
            <div style={{ borderTop: "1px solid rgba(255,255,255,.06)", paddingTop: 6 }}>
              <input
                value={inputVal}
                onChange={e => { setInputVal(e.target.value); setInputErr(""); }}
                onKeyDown={e => e.key === "Enter" && loadVideo()}
                placeholder="Or paste URL..."
                style={{ width: "100%", background: "rgba(0,0,0,.3)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 6, padding: "5px 8px", fontSize: 10, color: "#fff", outline: "none" }}
              />
            </div>
          </div>
      </div>
      {!videoId && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 16, overflow: "hidden" }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <div style={{ flex: 1, position: "relative" }}>
              <input
                value={searchQuery}
                onChange={e => onSearchInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && void doSearch()}
                enterKeyHint="search"
                placeholder="Search YouTube..."
                style={{ width: "100%", background: "var(--weered-room-surface-2)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 8, padding: "9px 14px 9px 34px", fontSize: 13, color: "#fff", outline: "none" }}
              />
              <button type="button" onClick={() => void doSearch()} aria-label="Search" style={{ position: "absolute", left: 5, top: "50%", transform: "translateY(-50%)", padding: "4px 6px", background: "none", border: "none", cursor: "pointer", fontSize: 14, opacity: 0.55 }}>🔍</button>
            </div>
            <button onClick={() => setSearchMode(!searchMode)} style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,.1)", background: searchMode ? "transparent" : "rgba(124,106,245,.15)", color: searchMode ? "rgba(255,255,255,.5)" : "var(--weered-room-accent)", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
              {searchMode ? "Paste URL" : "Search"}
            </button>
          </div>

          {!searchMode ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: 1, gap: 12 }}>
              <div style={{ fontSize: 12, opacity: 0.4 }}>Paste a YouTube URL</div>
              <div style={{ display: "flex", gap: 8, width: "100%", maxWidth: 400 }}>
                <input
                  value={inputVal}
                  onChange={e => { setInputVal(e.target.value); setInputErr(""); }}
                  onKeyDown={e => e.key === "Enter" && loadVideo()}
                  placeholder="https://youtube.com/watch?v=…"
                  style={{ flex: 1, background: "var(--weered-room-surface-2)", border: `1px solid ${inputErr ? "rgba(239,68,68,.5)" : "rgba(255,255,255,.12)"}`, borderRadius: 8, padding: "9px 14px", fontSize: 13, color: "#fff", outline: "none" }}
                />
                <button onClick={loadVideo} style={{ padding: "9px 20px", borderRadius: 8, border: "1px solid rgba(124,106,245,.35)", background: "rgba(124,106,245,.15)", color: "var(--weered-room-accent)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                  Load
                </button>
              </div>
              {inputErr && <div style={{ fontSize: 12, color: "#fca5a5" }}>{inputErr}</div>}
            </div>
          ) : (
            <div style={{ flex: 1, overflow: "auto", scrollbarWidth: "thin", scrollbarColor: "rgba(148,163,184,.2) transparent" }}>
              {searching && <div style={{ textAlign: "center", padding: 20, fontSize: 12, opacity: 0.5 }}>Searching...</div>}
              {!searching && searchSaid && (
                <div role="status" style={{ padding: "2px 4px", fontSize: 12, opacity: 0.8 }}>{searchSaid}</div>
              )}
              {!searching && searchResults.length === 0 && !searchSaid && (
                <div style={{ textAlign: "center", padding: 40, fontSize: 13, opacity: 0.35 }}>
                  Search for music, videos, or anything on YouTube<br />
                  <span style={{ fontSize: 11, opacity: 0.7 }}>Syncs for everyone in the room</span>
                </div>
              )}
              <div style={{ display: "grid", gap: 8 }}>
                {searchResults.map((r: any) => (
                  <button
                    key={r.videoId}
                    onClick={() => loadFromSearch(r.videoId)}
                    style={{
                      display: "flex", gap: 10, padding: 8, borderRadius: 8, border: "1px solid rgba(255,255,255,.06)",
                      background: "var(--weered-room-surface)", cursor: "pointer", textAlign: "left", width: "100%",
                      transition: "all 0.12s",
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(124,106,245,.12)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(124,106,245,.3)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "var(--weered-room-surface)"; (e.currentTarget as HTMLElement).style.borderColor = "var(--weered-room-line)"; }}
                  >
                    {r.thumbnail && (
                      <img
                        src={r.thumbnail}
                        alt="Video thumbnail"
                        style={{ width: 120, height: 68, objectFit: "cover", borderRadius: 6, flexShrink: 0, background: "#111" }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "rgba(243,244,246,.9)", lineHeight: 1.3, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as any }}
                      >{decodeEntities(r.title)}</div>
                      <div style={{ fontSize: 10, color: "rgba(148,163,184,.5)", marginTop: 2 }}>{r.channel}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const guardianTileCache = new Map<string, { data: any; at: number }>();
const GUARDIAN_TTL = 120_000;

type GuardianChar = {
  className: string; light: number; raceName: string;
  emblemBackgroundPath: string | null;
  dateLastPlayed: string; minutesPlayedTotal: number;
};

type GuardianCard = {
  displayName: string;
  characters: GuardianChar[];
  guardianRank: number | null;
  guardianRankName: string | null;
  commendationScore: number | null;
  lastActivity: { name: string; mode: string; when: string } | null;
};

function useGuardianData(userId: string, moduleType?: string) {
  const [data, setData] = useState<GuardianCard | null>(null);

  useEffect(() => {
    if (moduleType !== "BUNGIE" || !userId) { setData(null); return; }
    const cached = guardianTileCache.get(userId);
    if (cached && Date.now() - cached.at < GUARDIAN_TTL) { setData(cached.data); return; }

    fetch(`${API}/bungie/card/${encodeURIComponent(userId)}`)
      .then(r => r.json())
      .then(d => {
        if (d?.ok && d?.characters?.length) {
          const info: GuardianCard = {
            displayName: d.displayName,
            characters: d.characters,
            guardianRank: d.guardianRank ?? null,
            guardianRankName: d.guardianRankName ?? null,
            commendationScore: d.commendationScore ?? null,
            lastActivity: d.lastActivity ?? null,
          };
          guardianTileCache.set(userId, { data: info, at: Date.now() });
          setData(info);
        } else {
          guardianTileCache.set(userId, { data: null, at: Date.now() });
          setData(null);
        }
      })
      .catch(() => setData(null));
  }, [userId, moduleType]);

  return data;
}

const CLASS_ICONS: Record<string, string> = { Warlock: "☀", Hunter: "🗡", Titan: "🛡" };

function VoiceCard({ tile, moduleType, roomUsers, getVideoElement, spot = false, onSpot, onStopShare }: { tile: any; moduleType?: string; roomUsers?: any[]; getVideoElement?: (sid: string) => HTMLVideoElement | null; spot?: boolean; onSpot?: () => void; onStopShare?: () => void }) {
  const guardian = useGuardianData(tile.identity, moduleType);
  const mainChar = guardian?.characters?.[0];
  const notInVoice = tile._notInVoice === true;
  const userInfo = roomUsers?.find((u: any) => u.id === tile.identity || u.userId === tile.identity);
  const userAvatar = userInfo?.avatar || null;

  // Live stream in the plate, reusing VideoTile's single-element attach pattern.
  // Screen share takes the plate when active (it's the deliberate "look at this"),
  // otherwise the camera, otherwise the avatar plate. Cam and screen are separate
  // tracks, and the Humans stage is never mounted at the same time as the big
  // Screen stage (they are different stageModes), so getVideoElement's one element
  // per track is never tugged between the two.
  const camSid = tile.hasVideo && tile.videoTrackSid ? tile.videoTrackSid : null;
  const screenSid = tile.hasScreenShare && tile.screenTrackSid ? tile.screenTrackSid : null;
  const streamSid = screenSid || camSid;
  const isScreen = !!screenSid;
  const hasStream = !!(streamSid && getVideoElement);
  const camRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = camRef.current;
    if (!host || !streamSid || !getVideoElement) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    let el = getVideoElement(streamSid);
    let retry: any;
    const attach = () => {
      if (!camRef.current) return;
      el = getVideoElement(streamSid);
      if (!el) {
        retry = setTimeout(attach, 200);
        return;
      }
      el.style.display = "block";
      el.style.width = "100%";
      el.style.height = "100%";
      // contain for a screen (show the whole desktop) or a camera made big,
      // cover for a face cam in its tile.
      el.style.objectFit = isScreen || spot ? "contain" : "cover";
      camRef.current.appendChild(el);
    };
    attach();
    return () => {
      if (retry) clearTimeout(retry);
      if (el && el.parentElement === camRef.current) {
        el.style.display = "none";
        document.body.appendChild(el);
      }
    };
  }, [streamSid, isScreen, getVideoElement, spot]);

  const borderColor = tile.isSpeaking
    ? "rgba(34,197,94,.5)"
    : tile.isLocal ? "color-mix(in srgb, var(--weered-room-accent, #7c3aed) 35%, transparent)" : "var(--weered-room-line-2)";
  const bgColor = tile.isSpeaking
    ? "rgba(34,197,94,.06)"
    : tile.isLocal ? "color-mix(in srgb, var(--weered-room-accent, #7c3aed) 6%, transparent)" : "var(--weered-room-hollow)";

  return (
    <div className={`weered-voice-card${spot ? " is-spot" : ""}`} style={{
      width: spot ? "100%" : 200, flexBasis: spot ? "100%" : undefined, borderRadius: 12, overflow: "hidden",
      border: `1.5px solid ${borderColor}`,
      background: bgColor,
      transition: "border-color .2s, background .2s, opacity .2s",
      position: "relative",
      alignSelf: "flex-start",
      opacity: notInVoice ? 0.5 : 1,
    }}>
      {hasStream ? (
        <div style={{ position: "relative" }}>
          <div
            ref={camRef}
            className="weered-voice-cam"
            onClick={onSpot}
            onKeyDown={onSpot ? onActivate(() => onSpot()) : undefined}
            role={onSpot ? "button" : undefined}
            tabIndex={onSpot ? 0 : undefined}
            aria-label={onSpot ? `Make ${tile.name} ${spot ? "smaller" : "bigger"}` : undefined}
            title={spot ? "Click to make smaller" : "Click to make bigger"}
            style={{ width: "100%", height: spot ? "min(56vh, 720px)" : 112, background: "#000", border: "none", borderRadius: 0, filter: "none", cursor: onSpot ? (spot ? "zoom-out" : "zoom-in") : undefined }}
          />
          <button
            type="button"
            className="weered-voice-full"
            aria-label={`${tile.name} full screen`}
            title="Full screen"
            onClick={(e) => {
              e.stopPropagation();
              const el = camRef.current;
              if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
              else void el?.requestFullscreen?.().catch(() => {});
            }}
            style={{ position: "absolute", top: 6, left: 6, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,.25)", background: "rgba(0,0,0,.55)", color: "#fff", fontSize: 13, cursor: "pointer", borderRadius: 4 }}
          >
            ⤢
          </button>
          {isScreen && onStopShare && (
            <button
              type="button"
              title="End this person's screen share for everyone"
              onClick={(e) => {
                e.stopPropagation();
                onStopShare();
              }}
              style={{ position: "absolute", bottom: 6, right: 6, padding: "3px 8px", border: "1px solid rgba(239,68,68,.45)", background: "rgba(0,0,0,.6)", color: "#fca5a5", fontSize: 10.5, fontWeight: 700, cursor: "pointer", borderRadius: 4 }}
            >
              Stop share
            </button>
          )}
        </div>
      ) : (
        <>
          {mainChar?.emblemBackgroundPath ? (
            <div style={{ height: 48, background: `url(${mainChar.emblemBackgroundPath}) center/cover`, opacity: 0.6 }} />
          ) : (
            <div style={{ height: 48, background: "linear-gradient(135deg, rgba(255,255,255,.06), rgba(255,255,255,.025))" }} />
          )}

          <div style={{
            width: 40, height: 40, borderRadius: "50%", position: "absolute", top: 28, left: 12,
            background: userAvatar ? "transparent" : avatarColor(tile.name, tile.isLocal),
            border: "2.5px solid rgba(10,10,20,.9)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 16, fontWeight: 900, color: "#fff",
            overflow: "hidden",
          }}>
            {userAvatar ? <img src={safeImgSrc(userAvatar)} alt={tile.name + " avatar"} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (tile.name[0]?.toUpperCase() ?? "?")}
          </div>
        </>
      )}

      {tile.isSpeaking && (
        <div style={{
          position: "absolute", top: 6, right: 8,
          display: "flex", gap: 2, alignItems: "flex-end", height: 14,
        }}>
          {[4, 8, 5].map((h, i) => (
            <div key={i} style={{
              width: 3, height: h, borderRadius: 2, background: "#22c55e", opacity: 0.9,
              animation: `waveBar .8s ease-in-out ${i * 0.15}s infinite alternate`,
            }} />
          ))}
        </div>
      )}

      <div style={{ padding: hasStream ? "10px 12px 10px" : "20px 12px 10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{
            fontSize: 13, fontWeight: 700, maxWidth: 120,
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {tile.name}
          </span>
          {tile.isLocal && <span style={{ fontSize: 9, opacity: 0.75, fontWeight: 600 }}>(you)</span>}
          {tile.isMuted && <span role="img" aria-label="Muted" style={{ fontSize: 11, opacity: 0.9 }}>🔇</span>}
        </div>

        {mainChar && (
          <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "rgba(226,232,240,.7)" }}>
                <span>{CLASS_ICONS[mainChar.className] || "⚔"}</span>
                <span style={{ fontWeight: 600 }}>{mainChar.className}</span>
                <span style={{ fontSize: 10, opacity: 0.4 }}>{mainChar.raceName}</span>
              </div>
              <span style={{ color: "#fcd34d", fontWeight: 800, fontFamily: "monospace", fontSize: 12 }}>
                ✦ {mainChar.light}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
              {guardian?.guardianRankName && (
                <span style={{
                  padding: "1px 6px", borderRadius: 4,
                  background: "rgba(250,204,21,.1)", border: "1px solid rgba(250,204,21,.2)",
                  color: "rgba(250,204,21,.8)", fontWeight: 700, fontSize: 9,
                }}>
                  ⟐ {guardian.guardianRank} {guardian.guardianRankName}
                </span>
              )}
              {guardian?.commendationScore != null && (
                <span style={{ color: "rgba(134,239,172,.6)", fontWeight: 600 }}>
                  ★ {guardian.commendationScore.toLocaleString()}
                </span>
              )}
            </div>

            {guardian?.lastActivity && (
              <div style={{
                fontSize: 9, color: "rgba(148,163,184,.45)", marginTop: 1,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>
                {guardian.lastActivity.mode} · {guardian.lastActivity.name}
              </div>
            )}
          </div>
        )}

        {!mainChar && !moduleType?.includes("BUNGIE") && (
          <div style={{ marginTop: 4, fontSize: 10, opacity: 0.8 }}>
            {tile.isSpeaking ? "speaking" : tile.isMuted ? "muted" : "connected"}
          </div>
        )}
      </div>
    </div>
  );
}

function VoiceStage({ roomId, moduleType, roomUsers, onClose, style, allow }: { roomId: string; moduleType?: string; roomUsers?: { id: string; name: string; role?: string; globalRole?: string; avatarColor?: string }[]; onClose: () => void; style?: React.CSSProperties; allow?: Props["allow"] }) {
  const voice = useVoice();
  const alreadyInRoom = voice.connState === "connected" && voice.activeRoomId === roomId;
  // Only this room's call shows here: a call brought from another room is left
  // to the dock, and this stage's buttons start this room's own.
  const here = useInThisCall(roomId);
  const hereTiles = here ? voice.tiles : [];
  const [prompted, _setPrompted] = useState(alreadyInRoom);
  // One camera made big across the stage; click it again to put it back.
  const [spot, setSpot] = useState<string | null>(null);
  // A new screen share is made big for everyone, the newest first
  // (lib/screenShare.ts); when it ends, the next share still running takes its
  // place. Clicking any card still changes it for you.
  const shares = sortShares(
    hereTiles
      .filter((t) => t.hasScreenShare && t.screenTrackSid)
      .map((t) => ({ id: t.identity, at: t.screenAt || 0, sid: t.sid })),
  );
  const newestShare = shares[0] ? `${shares[0].sid}@${shares[0].at}` : "";
  const autoSpot = useRef<string | null>(null);
  useEffect(() => {
    const top = shares[0];
    if (top) {
      autoSpot.current = top.sid;
      setSpot(top.sid);
    } else if (autoSpot.current) {
      const was = autoSpot.current;
      autoSpot.current = null;
      setSpot((s) => (s === was ? null : s));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestShare]);
  const rules = useShareRules(roomId);

  const [, forceUpdate] = useState(0);
  useEffect(() => {
    const handler = () => forceUpdate(n => n + 1);
    window.addEventListener("weered:avatarColor", handler);
    return () => window.removeEventListener("weered:avatarColor", handler);
  }, []);

  const connect = useCallback(async () => {
    await voice.connect(roomId);
  }, [roomId, voice]);

  // Leave leaves the call and nothing else. It closed this stage too, which is
  // the room's: everyone still talking lost the faces (2027-01-01). The X closes
  // the stage and leaves the call alone.
  const disconnect = useCallback(() => {
    if (here) voice.disconnect();
  }, [voice, here]);

  const toggleMute = useCallback(() => {
    voice.toggleMute();
  }, [voice]);

  // Cam/screen shouldn't require "joining voice" first. If we're not connected,
  // join the room MUTED (mic:false) and then enable the stream -- so you can
  // show your cam or share your screen without ever opening your mic. connect()
  // awaits the full room connection, so the toggle right after finds the room.
  const startCam = useCallback(async () => {
    if (!here || voice.connState !== "connected") {
      await voice.connect(roomId, { mic: false });
    }
    await voice.toggleCamera();
  }, [voice, roomId, here]);

  const startScreen = useCallback(async () => {
    if (!here || voice.connState !== "connected") {
      await voice.connect(roomId, { mic: false });
    }
    await voice.toggleScreenShare();
  }, [voice, roomId, here]);

  useEffect(() => {
    if (!prompted) return;
    const alreadyHere = voice.connState === "connected" && voice.activeRoomId === roomId;
    const inProgress  = voice.connState === "connecting";
    if (!alreadyHere && !inProgress) { void (connect()); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompted, roomId]);

  const { muted, getVideoElement } = voice;
  const connState = here ? voice.connState : "idle";
  const tiles = hereTiles;
  const cameraOn = here && voice.cameraOn;
  const live = connState === "connected";

  return (
    <div style={{ background: "color-mix(in srgb, var(--weered-room-stage, #000000) 35%, transparent)", borderBottom: "1px solid rgba(148,163,184,.12)", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 12, height: "100%", ...style }}>

      <div className="weered-stage-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, opacity: 0.5, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: live ? "#22c55e" : "rgba(255,255,255,.2)", boxShadow: live ? "0 0 6px #22c55e" : "none", display: "inline-block" }} />
          People
          {connState === "connecting" && <span style={{ opacity: 0.5 }}> connecting…</span>}
          {connState === "error"      && <span style={{ color: "#fca5a5" }}> not connected</span>}
        </div>
        <div className="weered-stage-ctl" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {/* Reply All's Record button lands here (components/room/RoomRecording.tsx). */}
          <span data-room-slot="rec" style={{ display: "contents" }} />
          {live && (
            <button onClick={toggleMute} style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: "var(--weered-room-surface-3)", color: "rgba(255,255,255,.8)" }}>
              {muted ? "🔇 Unmute" : "🎙 Mute"}
            </button>
          )}
          {connState === "idle" && (
            <button onClick={connect} style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: "color-mix(in srgb, var(--weered-room-accent, #7c3aed) 25%, transparent)", color: "#c4b5fd" }}>🎙 Join voice</button>
          )}
          {connState !== "connecting" && (
            <>
              {allow?.video !== false && (
              <button onClick={startCam} style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: cameraOn ? "rgba(239,68,68,.15)" : "var(--weered-room-surface-3)", color: cameraOn ? "#fca5a5" : "rgba(255,255,255,.8)" }}>
                {cameraOn ? "📷 Stop Cam" : "📷 Start Cam"}
              </button>
              )}
              {allow?.screen !== false && (
                <>
                  <HostShareSwitch roomId={roomId} />
                  <ShareButton
                    roomId={roomId}
                    onClick={startScreen}
                    style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: "var(--weered-room-surface-3)", color: "rgba(255,255,255,.8)" }}
                    onStyle={{ background: "rgba(239,68,68,.15)", color: "#fca5a5" }}
                  />
                </>
              )}
            </>
          )}
          {live && <MicSettings />}
          {live && (
            <button onClick={disconnect} style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: "rgba(239,68,68,.15)", color: "#fca5a5" }}>Leave</button>
          )}
          {connState === "error" && <button onClick={voice.retry} style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, background: "var(--weered-room-surface-3)", color: "rgba(255,255,255,.8)" }}>Retry</button>}
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", opacity: 0.4, fontSize: 16, padding: "2px 4px", color: "#fff" }} title="Close" aria-label="Close">✕</button>
        </div>
      </div>

      {(() => {
        const voiceIdentities = new Set(tiles.map(t => t.identity));
        const nonVoiceUsers = (roomUsers || [])
          .filter(u => !voiceIdentities.has(u.id))
          .map(u => ({
            sid: `room-${u.id}`, identity: u.id, name: u.name,
            isSpeaking: false, isMuted: true, isLocal: false,
            hasVideo: false, hasScreenShare: false,
            videoTrackSid: null, screenTrackSid: null, screenAt: 0,
            _notInVoice: true,
          }));
        const allTiles = [...tiles, ...nonVoiceUsers];

        return allTiles.length > 0 ? (
          <div className="weered-voice-grid" style={{
            display: "flex", gap: 10, flexWrap: "wrap" as const,
            alignContent: "start", flex: 1, overflow: "auto", padding: "4px 0",
          }}>
            {allTiles.map(t => (
              <VoiceCard
                key={t.sid}
                tile={t}
                moduleType={moduleType}
                roomUsers={roomUsers}
                getVideoElement={getVideoElement}
                spot={spot === t.sid}
                onSpot={() => setSpot((s) => (s === t.sid ? null : t.sid))}
                onStopShare={
                  rules.isHost && t.hasScreenShare && !t.isLocal && !rules.isHostId(t.identity)
                    ? () => rules.stopShare(t.identity)
                    : undefined
                }
              />
            ))}
          </div>
        ) : (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.45, fontSize: 12, letterSpacing: ".04em" }}>
            {live ? "Waiting for others to join…" : "You're the first one here."}
          </div>
        );
      })()}

      <style>{`@keyframes waveBar { from { transform: scaleY(0.4); } to { transform: scaleY(1.2); } }`}</style>
    </div>
  );
}

function VideoTile({ tile, getVideoElement }: { tile: any; getVideoElement: (sid: string) => HTMLVideoElement | null }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    while (ref.current.firstChild) ref.current.removeChild(ref.current.firstChild);

    const trackSid = tile.videoTrackSid || tile.screenTrackSid;
    if (!trackSid) return;

    let el = getVideoElement(trackSid);
    let retryTimer: any;

    const attach = () => {
      if (!ref.current) return;
      el = getVideoElement(trackSid);
      if (!el) { retryTimer = setTimeout(attach, 200); return; }
      el.style.display = "block";
      el.style.width = "100%";
      el.style.height = "100%";
      el.style.objectFit = "contain";
      el.style.borderRadius = "8px";
      ref.current.appendChild(el);
    };
    attach();

    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      if (el && el.parentElement === ref.current) {
        el.style.display = "none";
        document.body.appendChild(el);
      }
    };
  }, [tile.videoTrackSid, tile.screenTrackSid, getVideoElement]);

  const hasVideo = tile.hasVideo || tile.hasScreenShare;

  return (
    <div style={{
      position: "relative", borderRadius: 10, overflow: "hidden",
      background: "var(--weered-room-scrim)", border: "1px solid rgba(255,255,255,.06)",
      aspectRatio: tile.hasScreenShare ? undefined : "16/10",
      width: "100%", height: tile.hasScreenShare ? "100%" : undefined,
      display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      {hasVideo ? (
        <div ref={ref} style={{ width: "100%", height: "100%", position: "absolute", inset: 0 }} />
      ) : (
        <div style={{
          width: 48, height: 48, borderRadius: "50%",
          background: "color-mix(in srgb, var(--weered-room-accent, #7c3aed) 20%, transparent)", border: "1px solid color-mix(in srgb, var(--weered-room-accent, #7c3aed) 30%, transparent)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 20, fontWeight: 900, color: "color-mix(in srgb, var(--weered-room-accent-2, #a78bfa) 70%, transparent)",
        }}>
          {tile.name?.[0]?.toUpperCase() || "?"}
        </div>
      )}
      <div style={{
        position: "absolute", bottom: 4, left: 6, right: 6,
        display: "flex", alignItems: "center", gap: 4,
        fontSize: 10, fontWeight: 700, color: "#fff",
        textShadow: "0 1px 4px rgba(0,0,0,.8)",
      }}>
        {tile.isSpeaking && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 6px #22c55e" }} />}
        {tile.isMuted && <span style={{ opacity: 0.4 }}>🔇</span>}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tile.name}</span>
        {tile.isLocal && <span style={{ opacity: 0.4 }}>(you)</span>}
      </div>
    </div>
  );
}

function VideoStage({ roomId, style }: { roomId: string; style?: React.CSSProperties }) {
  const voice = useVoice();
  const { muted, toggleMute, toggleCamera, connect, disconnect, getVideoElement } = voice;
  // Only this room's call (useInThisCall): a call in another room isn't joined
  // for you by opening this one's video; "Join video" does that.
  const here = useInThisCall(roomId);
  const connState = here ? voice.connState : "idle";
  const tiles = here ? voice.tiles : [];
  const cameraOn = here && voice.cameraOn;
  const elsewhere = !here && voice.connState !== "idle" && voice.connState !== "error";

  useEffect(() => {
    if (!elsewhere && (connState === "idle" || connState === "error")) {
      void (connect(roomId, { mic: false }));
    }
  }, [roomId]); // eslint-disable-line react-hooks/exhaustive-deps

  const cameraTiles = tiles.filter(t => t.hasVideo || !t.hasScreenShare);

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, ...style }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 6, padding: "6px 10px",
        borderBottom: "1px solid rgba(255,255,255,.06)", flexShrink: 0,
      }}>
        <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.5 }}>📹 Video</span>
        <div style={{ flex: 1 }} />
        {here && connState !== "error" ? (
          <>
            <button onClick={toggleMute} style={ctrlBtn}>{muted ? "🔇 Unmute" : "🎙 Mute"}</button>
            <MicSettings />
            <button onClick={toggleCamera} style={{ ...ctrlBtn, ...(cameraOn ? { background: "rgba(239,68,68,.15)", borderColor: "rgba(239,68,68,.3)", color: "rgba(252,165,165,.9)" } : {}) }}>
              {cameraOn ? "📷 Stop Cam" : "📷 Start Cam"}
            </button>
            <button onClick={disconnect} style={{ ...ctrlBtn, color: "rgba(239,68,68,.7)" }}>Leave</button>
          </>
        ) : (
          <button onClick={() => void connect(roomId, { mic: false })} style={ctrlBtn}>📹 Join video</button>
        )}
      </div>

      <div style={{
        flex: 1, padding: 8, overflow: "auto",
        display: "grid",
        gridTemplateColumns: cameraTiles.length <= 1 ? "1fr" : cameraTiles.length <= 4 ? "1fr 1fr" : "1fr 1fr 1fr",
        gap: 6, alignContent: "start",
      }}>
        {cameraTiles.map(t => (
          <VideoTile key={t.sid} tile={{ ...t, hasScreenShare: false, screenTrackSid: null }} getVideoElement={getVideoElement} />
        ))}
        {cameraTiles.length === 0 && (
          <div style={{ gridColumn: "1/-1", textAlign: "center", padding: 24, opacity: 0.3, fontSize: 12 }}>
            {connState === "connecting" ? "Connecting..." : "No participants yet"}
          </div>
        )}
      </div>
    </div>
  );
}

function ScreenStage({ roomId, style }: { roomId: string; style?: React.CSSProperties }) {
  const voice = useVoice();
  const { muted, toggleMute, toggleScreenShare, connect, disconnect, getVideoElement } = voice;
  // Only this room's call (useInThisCall); sharing here joins this room's.
  const here = useInThisCall(roomId);
  const connState = here ? voice.connState : "idle";
  const tiles = here ? voice.tiles : [];
  const screenShareOn = here && voice.screenShareOn;
  const screenAllowed = !here || voice.screenAllowed;
  const { screenSupported } = voice;
  const screenRef = useRef<HTMLDivElement>(null);
  // This viewer's own pick among several shares; a newer share replaces it.
  const [pick, setPick] = useState<SharePick>(null);

  const handleShareScreen = useCallback(async () => {
    if (connState === "idle" || connState === "error") {
      await connect(roomId, { mic: false });
    }
    toggleScreenShare();
  }, [connState, roomId, connect, toggleScreenShare]);

  // The newest share is what everyone sees (lib/screenShare.ts), not the
  // first in this page's list: that differed from viewer to viewer.
  const shares = tiles
    .filter((t) => t.hasScreenShare && t.screenTrackSid)
    .map((t) => ({ id: t.identity, at: t.screenAt || 0, tile: t }));
  const presenter = shownShare(shares, pick)?.tile;
  const screenSid = presenter?.screenTrackSid;

  useEffect(() => {
    if (!screenRef.current || !screenSid) return;
    while (screenRef.current.firstChild) screenRef.current.removeChild(screenRef.current.firstChild);

    let el: HTMLVideoElement | null = null;
    let retryTimer: any;
    let attempts = 0;

    const attach = () => {
      if (!screenRef.current) return;
      el = getVideoElement(screenSid);
      if (!el) {
        if (attempts++ < 30) retryTimer = setTimeout(attach, 200);
        return;
      }
      el.style.display = "block";
      el.style.position = "absolute";
      el.style.inset = "0";
      el.style.width = "100%";
      el.style.height = "100%";
      el.style.objectFit = "contain";
      screenRef.current.appendChild(el);
    };
    attach();

    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      if (el && el.parentElement === screenRef.current) {
        el.style.display = "none";
        el.style.position = "";
        document.body.appendChild(el);
      }
    };
  }, [screenSid, getVideoElement]);

  return (
    <div style={{ height: "100%", position: "relative", ...style }}>
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, zIndex: 2,
        display: "flex", alignItems: "center", gap: 6, padding: "6px 10px",
        borderBottom: "1px solid rgba(255,255,255,.06)",
        background: "rgba(0,0,0,.5)", backdropFilter: "blur(8px)",
      }}>
        <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.5 }}>🖥 Screen Share</span>
        <div style={{ flex: 1 }} />
        {connState === "connected" && <button onClick={toggleMute} style={ctrlBtn}>{muted ? "🔇 Unmute" : "🎙 Mute"}</button>}
        {connState === "connected" && <MicSettings />}
        <HostShareSwitch roomId={roomId} />
        <ShareButton
          roomId={roomId}
          onClick={handleShareScreen}
          label={["🖥 Share Screen", "🖥 Stop Sharing"]}
          style={{ ...ctrlBtn, background: "rgba(34,197,94,.12)", borderColor: "rgba(34,197,94,.25)", color: "rgba(134,239,172,.9)" }}
          onStyle={{ background: "rgba(239,68,68,.15)", borderColor: "rgba(239,68,68,.3)", color: "rgba(252,165,165,.9)" }}
        />
        {connState === "connected" && (
          <button onClick={disconnect} style={{ ...ctrlBtn, color: "rgba(239,68,68,.7)" }}>Leave</button>
        )}
      </div>

      {presenter ? (
        <div
          ref={screenRef}
          style={{
            position: "absolute", inset: 0,
            background: "var(--weered-room-scrim)",
            overflow: "hidden",
          }}
        />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ textAlign: "center", opacity: 0.3 }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🖥</div>
            <div style={{ fontSize: 13 }}>
              {connState === "connecting" ? "Connecting..." : screenShareOn ? "You are sharing your screen" : "No one is sharing their screen"}
            </div>
            {!screenShareOn && connState === "connected" && screenSupported && screenAllowed && (
              <button onClick={toggleScreenShare} style={{ ...ctrlBtn, marginTop: 12, padding: "8px 20px" }}>
                Share Your Screen
              </button>
            )}
          </div>
        </div>
      )}

      {presenter && (
        <ShareSwitcher
          roomId={roomId}
          shown={presenter}
          shares={sortShares(shares).map((s) => s.tile)}
          onShow={(id) => setPick(pickShare(shares, id))}
        />
      )}
    </div>
  );
}

const ctrlBtn: React.CSSProperties = {
  padding: "4px 10px", borderRadius: 6, border: "1px solid rgba(255,255,255,.1)",
  background: "var(--weered-room-surface-2)", color: "rgba(255,255,255,.6)",
  fontSize: 10, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
};

export default function RoomStage({ roomId, mode, moduleType, roomUsers, onClose, style, allow }: Props) {
  const ctx = useWeered() as any;
  if (mode === "poker") return <PokerTable roomId={roomId} myId={ctx?.me?.id || ""} myName={ctx?.me?.name || ""} />;
  if (mode === "fakeout") return <TradingModulesPanel lobbyId={ctx?.currentLobbyId || roomId} accent="#22c55e" />;
  if (mode === "va") return <VaModulesPanel lobbyId={ctx?.currentLobbyId || "vocn"} style={{ flex: 1, minHeight: 0, overflow: "auto" }} />;
  if (mode === "destiny") return <LobbyModulesPanel lobbyId={ctx?.currentLobbyId || "destiny2"} gameName="Destiny 2" accentColor="#5ca0c6" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "league") return <LeagueModulesPanel lobbyId={ctx?.currentLobbyId || "league-of-legends"} gameName="League of Legends" accentColor="#C89B3C" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "fortnite") return <FortniteModulesPanel lobbyId={ctx?.currentLobbyId || "fortnite"} gameName="Fortnite" accentColor="#00D4FF" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "pubg") return <PubgModulesPanel lobbyId={ctx?.currentLobbyId || "pubg"} gameName="PUBG: Battlegrounds" accentColor="#FFAA00" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "hq") return <HeadquartersModulesPanel lobbyId={ctx?.currentLobbyId || roomId} accentColor="#3B82F6" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "cs2") return <CS2ModulesPanel lobbyId={ctx?.currentLobbyId || "counter-strike-2"} gameName="Counter-Strike 2" accentColor="#DE9B35" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "dota2") return <Dota2ModulesPanel lobbyId={ctx?.currentLobbyId || "dota-2"} gameName="Dota 2" accentColor="#C23C2A" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "study") return <StudyModulesPanel lobbyId={ctx?.currentLobbyId || "study"} accentColor="#6366F1" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "windrose") return <WindroseModulesPanel slim lobbyId={ctx?.currentLobbyId || "windrose"} gameName="Windrose" accentColor="#c9a066" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "gta") return <GtaModulePanel lobbyId={ctx?.currentLobbyId || "gta6"} redditSub="gta6" accent="#e84393" currentUserId={ctx?.me?.id} style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "helldivers") return <HelldiversModulesPanel lobbyId={ctx?.currentLobbyId || "helldivers2"} accentColor="#FFD700" currentUserId={ctx?.me?.id} hideSquad style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "hll") return <HllModulesPanel lobbyId={ctx?.currentLobbyId || "hll"} accentColor="#C9A227" currentUserId={ctx?.me?.id} style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "hllv") return <HllvModulesPanel lobbyId={ctx?.currentLobbyId || "16thir"} accentColor="#8FA35A" currentUserId={ctx?.me?.id} style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "eve") return <EveModulesPanel lobbyId={ctx?.currentLobbyId || "eve"} gameName="EVE Online" accentColor="#d4af37" style={{ flex: 1, minHeight: 0 }} />;
  // No accentColor or demoData passed on purpose: a racing community brands its
  // own lobby, so the panel resolves both from the lobby rather than us pinning
  // one colour for every Assetto Corsa community.
  if (mode === "assetto") return <AssettoCorsaModulesPanel lobbyId={ctx?.currentLobbyId || "assettocorsa"} gameName="Assetto Corsa" style={{ flex: 1, minHeight: 0 }} />;
  if (mode === "dnd") return <DndStage roomId={roomId} onClose={onClose} />;
  if (mode === "youtube") return <YoutubeStage roomId={roomId} onClose={onClose} style={style} />;
  if (mode === "voice")   return <VoiceStage   roomId={roomId} moduleType={moduleType} roomUsers={roomUsers} onClose={onClose} style={style} allow={allow} />;
  if (mode === "video")   return <VideoStage   roomId={roomId} style={style} />;
  if (mode === "screen")  return <ScreenStage  roomId={roomId} style={style} />;

  return (
    <div style={{ padding: 16, opacity: 0.5, fontSize: 13 }}>
      {mode} — coming soon
      <button onClick={onClose} style={{ marginLeft: 12, background: "none", border: "none", cursor: "pointer", color: "#fff", opacity: 0.5 }}>✕</button>
    </div>
  );
}
