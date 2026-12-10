"use client";

import { poll } from "@/lib/floodMode";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useOverlay } from "./overlays/OverlayProvider";
import { useWeered, useRoomUsers } from "./WeeredProvider";
import UserCorner from "./UserCorner";
import { useUserHover } from "./UserHoverCard";
import PresenceRow from "./PresenceRow";
import { useOfficeSkin } from "./useOfficeSkin";
import AdvisorCredentialCard from "./AdvisorCredentialCard";
import MemberCard from "./office/MemberCard";
import OfficeNav from "./office/OfficeNav";
import { useBuildingRail } from "./office/useBuildingRail";
import { useLobbyLang, pick } from "../lib/lobbyLang";
import { TIMBOS_NAV, TIMBOS_NAV_ICONS, TIMBOS_LOBBY_ID } from "../lib/timbosCopy";
import { isScopedRailLobby } from "../lib/lobbyChrome";
import { SECTION_ORDER, sectionLabel, sectionIcon, HOME_LINK } from "../lib/lobbySections";
import { isOfficeRoomPath } from "@/lib/officeRooms";
import { accentForRoom, groupRank, lobbyHref, normRoomKey, pickFirstString } from "../lib/leftRail";
import ShellSlot from "./shell/ShellSlot";
import { RailPanel, isPanelCore, useRailScope } from "./RightRail";
import { useShellDesign } from "../lib/shellDesign";
import MobileLegalLinks from "./MobileLegalLinks";
import {
  LEFT_CORES,
  isCore,
  keyOf,
  stockShell,
  type LeftCore,
  type ShellLayout,
} from "../lib/shellLayout";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE as string) || "http://127.0.0.1:4000";

function authHeaders(): Record<string, string> {
  try {
    const t = localStorage.getItem("weered_token") || "";
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

export default function LeftRail() {
  const { openSheet: _openSheet, replaceTop } = useOverlay();
  const pathname = usePathname() || "";
  const router = useRouter();
  const {
    joinedRoomId,
    activeRoomId,
    me,
    globalRole,
    currentLobbyId,
    joinStatus,
    leave,
    metaByRoom,
  } = useWeered() as any;
  const users = useRoomUsers(activeRoomId);
  // The Review Room gate: true only inside an office room or on the office host.
  // Every office-context divergence below checks this flag and nothing else.
  const office = useOfficeSkin();
  const { pro, cards } = useBuildingRail(users, pathname);

  const [lobbyTheme, setLobbyTheme] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setLobbyTheme(document.documentElement.getAttribute("data-weered-lobby"));
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-weered-lobby"],
    });
    return () => obs.disconnect();
  }, []);

  // The active section of a scoped rail. Published by useLobbyView as an
  // attribute, not read from the query string — see lib/lobbyChrome.ts.
  useEffect(() => {
    const read = () => setSearchView(document.documentElement.getAttribute("data-weered-view"));
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-weered-view"],
    });
    return () => obs.disconnect();
  }, []);

  // Which sections this lobby actually has. Published by the lobby page so the
  // rail never offers a tab that would render empty.
  useEffect(() => {
    const read = () => {
      const raw = document.documentElement.getAttribute("data-weered-views") || "";
      setAvailableViews(raw ? raw.split(",").filter(Boolean) : []);
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-weered-views"],
    });
    return () => obs.disconnect();
  }, []);

  const isWindrose = lobbyTheme === "windrose";
  const isDestiny = lobbyTheme === "destiny2";
  const isDnd = lobbyTheme === "dnd";
  // Timbo's is the first BILINGUAL lobby: its vocabulary varies by language as
  // well as by theme, so its labels come from a map keyed on both rather than
  // from another arm of the ternary chain. See lib/timbosCopy.ts.
  const isTimbos = lobbyTheme === TIMBOS_LOBBY_ID;
  const lang = useLobbyLang();
  // Scoped rail: inside a community the rail lists that lobby's sections
  // instead of platform navigation. See lib/lobbyChrome.ts for why.
  //
  // Rooms count. A room belongs to a lobby, so standing in one is still
  // standing in that community — leaving the platform rail there was the last
  // door out, and it is the one a member is most likely to be looking at.
  // pathname, not isLobbyActive — that is declared further down.
  const scopedLobbyId = String(currentLobbyId || "");
  const inCommunity = pathname.startsWith("/lobby") || pathname.startsWith("/room");
  const scopedRail = isScopedRailLobby(scopedLobbyId) && inCommunity;
  const [searchView, setSearchView] = useState<string | null>(null);
  const [availableViews, setAvailableViews] = useState<string[]>([]);
  const tb = (key: string, fallback: string) =>
    isTimbos && TIMBOS_NAV[key] ? pick(TIMBOS_NAV[key], lang) : fallback;

  const navLabels = {
    // Outside a lobby this link is the Town Square (lobbyHrefMain), so it says so.
    lobby: tb(
      "lobby",
      isWindrose
        ? "Port"
        : isDestiny
          ? "Tower"
          : isDnd
            ? "Tavern"
            : (!currentLobbyId || currentLobbyId === "lobby") && !/^\/r\//i.test(pathname)
              ? "Town Square"
              : "Lobby",
    ),
    home: tb("home", isWindrose ? "Home" : isDestiny ? "Relay" : isDnd ? "Hearth" : "Home"),
    forum: tb(
      "forum",
      isWindrose ? "Ship's Log" : isDestiny ? "Vanguard Report" : isDnd ? "Tales" : "Forum",
    ),
    downtown: tb("downtown", "Downtown"),
    locator: tb(
      "locator",
      isWindrose ? "Sextant" : isDestiny ? "Ghost" : isDnd ? "Compass" : "Locator",
    ),
    ops: tb(
      "ops",
      isWindrose ? "Quartermaster" : isDestiny ? "Vanguard" : isDnd ? "DM Screen" : "Ops",
    ),
    communities: tb(
      "communities",
      isWindrose ? "Fleet" : isDestiny ? "Clans" : isDnd ? "Parties" : "Communities",
    ),
  };
  const ti = (key: string, fallback: string) =>
    isTimbos && TIMBOS_NAV_ICONS[key] ? TIMBOS_NAV_ICONS[key] : fallback;
  const navIcons = {
    lobby: ti("lobby", isWindrose ? "⚓" : isDestiny ? "🛡" : isDnd ? "🍺" : "🏠"),
    home: ti("home", isWindrose ? "🏴‍☠️" : isDestiny ? "🛰" : isDnd ? "🔥" : "📡"),
    forum: ti("forum", isWindrose ? "📜" : isDestiny ? "📖" : isDnd ? "📜" : "💬"),
    downtown: ti("downtown", "🏙"),
    locator: ti("locator", isWindrose ? "🧭" : isDestiny ? "👁" : isDnd ? "🗺" : "🎯"),
    ops: ti("ops", isWindrose ? "🗝" : isDestiny ? "⚔" : isDnd ? "🎲" : "⚙"),
  };

  const profileUserId = (me?.id ?? me?.userId ?? me?.name ?? me?.username ?? "me").toString();

  const [q, setQ] = useState("");

  const sub = useMemo(() => {
    const m = pathname.match(/^\/r\/([^/?#]+)/i);
    return m ? `r/${m[1]}` : "";
  }, [pathname]);

  const lobbyHrefMain =
    currentLobbyId && currentLobbyId !== "lobby"
      ? `/lobby/${encodeURIComponent(currentLobbyId)}`
      : sub
        ? `/lobby?sub=${encodeURIComponent(sub)}`
        : "/lobby";

  const isLobbyActive = pathname.startsWith("/lobby");
  const isHomeActive = pathname.startsWith("/home") || pathname === "/";

  const rawRoomKey = pickFirstString(joinedRoomId, activeRoomId, "");

  const [lobbyPresence, setLobbyPresence] = useState<any[]>([]);
  const lobbyPresenceId = isLobbyActive ? currentLobbyId || "" : "";

  useEffect(() => {
    if (!lobbyPresenceId || lobbyPresenceId === "lobby") {
      setLobbyPresence([]);
      return;
    }
    let cancelled = false;
    const fetchPresence = async () => {
      try {
        const r = await fetch(
          `${API_BASE}/lobbies/${encodeURIComponent(lobbyPresenceId)}/presence`,
          { headers: authHeaders() },
        );
        const j = await r.json();
        if (!cancelled && j.ok && Array.isArray(j.users)) setLobbyPresence(j.users);
      } catch {}
    };
    void fetchPresence();
    const stopPoll = poll(fetchPresence, 20000);
    // And soon after someone's rank changes, so a promotion shows. Only then:
    // every open page refetching on every arrival or departure is a request
    // per viewer per join in a busy lobby; the poll above covers those.
    // Spread out so a whole lobby doesn't ask in the same instant.
    let soon: ReturnType<typeof setTimeout> | null = null;
    const nudge = () => {
      if (soon) return;
      soon = setTimeout(
        () => {
          soon = null;
          void fetchPresence();
        },
        700 + Math.random() * 2300,
      );
    };
    const kinds = ["weered:presence:role", "weered:lobby:activity"];
    for (const k of kinds) window.addEventListener(k, nudge);
    return () => {
      cancelled = true;
      stopPoll();
      if (soon) clearTimeout(soon);
      for (const k of kinds) window.removeEventListener(k, nudge);
    };
  }, [lobbyPresenceId]);

  // The lobby's role titles + icons, so a member's level (which presence
  // carries) can be shown as this community's own rank beside their name.
  // Fetched once per lobby — it changes only when an owner edits it.
  const [roleNames, setRoleNames] = useState<Record<string, string>>({});
  const [roleIcons, setRoleIcons] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!lobbyPresenceId || lobbyPresenceId === "lobby") {
      setRoleNames({});
      setRoleIcons({});
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE}/lobbies/${encodeURIComponent(lobbyPresenceId)}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || !j?.ok || !j.lobby) return;
        setRoleNames((j.lobby.roleNames as Record<string, string>) || {});
        setRoleIcons((j.lobby.roleIcons as Record<string, string>) || {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lobbyPresenceId]);

  const effectiveUsers = useMemo(() => {
    if (!isLobbyActive || !lobbyPresence.length) return users;
    const seen = new Map<string, any>();
    for (const u of lobbyPresence) {
      if (u?.id) seen.set(u.id, { ...u, role: undefined }); // a room's star stays in that room
    }
    for (const u of Array.isArray(users) ? users : []) {
      if (u?.id) seen.set(u.id, seen.has(u.id) ? { ...seen.get(u.id), role: u.role } : u);
    }
    return Array.from(seen.values());
  }, [isLobbyActive, lobbyPresence, users]);

  const filtered = useMemo(() => {
    const arr0 = Array.isArray(effectiveUsers) ? effectiveUsers : [];
    const arr = (() => {
      const a = [...arr0];
      try {
        const meId = String(me?.id || "");
        if (meId && !a.some((u: any) => String(u?.id || "") === meId)) a.unshift(me);
      } catch {}
      return a;
    })();

    const qq = q.trim().toLowerCase();
    if (!qq) return arr;
    return arr.filter((u: any) => {
      const nm = pickFirstString(u?.name, u?.username, u?.id).toLowerCase();
      return nm.includes(qq);
    });
  }, [effectiveUsers, q, me]);

  // Office Reception sub-line: the UNFILTERED room count (the search box must never
  // make "Door open · no one waiting" appear while people are actually in the room).
  const roomCount = useMemo(() => {
    const arr0 = Array.isArray(effectiveUsers) ? effectiveUsers : [];
    try {
      const meId = String(me?.id || "");
      if (meId && !arr0.some((u: any) => String(u?.id || "") === meId)) return arr0.length + 1;
    } catch {}
    return arr0.length;
  }, [effectiveUsers, me]);

  const listed = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a: any, b: any) => {
      const ra = groupRank(a);
      const rb = groupRank(b);
      if (ra !== rb) return ra - rb;
      const na = pickFirstString(a?.name, a?.username, a?.id).toLowerCase();
      const nb = pickFirstString(b?.name, b?.username, b?.id).toLowerCase();
      return na.localeCompare(nb);
    });
    return arr;
  }, [filtered]);

  const FAVS_KEY = "weered:favs:v1";

  const [serverRecents, setServerRecents] = useState<any[]>([]);
  const recentsLoaded = useRef(false);

  // The visits as they last loaded, before paint: they carry the names, so a
  // refresh showed Favorites as bare slugs ("timbos", "eve") for a few seconds
  // until /recents answered (James's walkthrough 2026-11-09).
  const recentsKey = me?.id ? `weered:recents:v1:${me.id}` : "";
  useLayoutEffect(() => {
    if (!recentsKey) return;
    try {
      const raw = localStorage.getItem(recentsKey);
      const list = raw ? JSON.parse(raw) : null;
      if (Array.isArray(list) && !recentsLoaded.current) setServerRecents(list);
    } catch {}
  }, [recentsKey]);
  useEffect(() => {
    if (!recentsKey) return;
    try {
      if (serverRecents.length) localStorage.setItem(recentsKey, JSON.stringify(serverRecents));
    } catch {}
  }, [serverRecents, recentsKey]);

  useEffect(() => {
    // Auth via the httpOnly cookie (global fetch-patch adds credentials+cookie
    // for api.weered.ca); gate on the user, not the boot-deleted weered_token.
    if (!me?.id) return;
    fetch(`${API_BASE}/recents`)
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j?.recents)) {
          setServerRecents(j.recents);
          recentsLoaded.current = true;
        }
      })
      .catch(() => {});
  }, [me?.id]);

  useEffect(() => {
    const raw = normRoomKey(joinedRoomId || activeRoomId || "");
    if (!raw || raw === "lobby") return;
    const room = raw.startsWith("room:") ? raw.slice(5) : raw;
    if (!me?.id) return;

    // Sub-pages (16thir/admin) and socket rooms (@admin-16thir) are not
    // destinations; the API decides lobby-vs-room from the id itself.
    if (room.includes("/") || room.startsWith("@")) return;

    fetch(`${API_BASE}/recents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: room }),
    })
      .then((r) => r.json())
      .then(() => {
        fetch(`${API_BASE}/recents`)
          .then((r) => r.json())
          .then((j) => {
            if (Array.isArray(j?.recents)) setServerRecents(j.recents);
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, [joinedRoomId, activeRoomId, me?.id]);

  // A room visit is keyed by its ROOM id. Keying it by its lobby made the
  // room and the lobby the same row, so a lobby showed twice with two names.
  const recentKey = (r: any): string => String(r?.roomId || r?.lobbyId || "");
  const recents = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of serverRecents) {
      const id = recentKey(r);
      if (!id || id.includes("/") || id.startsWith("@") || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  }, [serverRecents]);

  const serverRecentMap = useMemo(() => {
    const m = new Map<string, any>();
    for (const r of serverRecents) {
      const id = recentKey(r);
      if (id && !m.has(id)) m.set(id, r);
    }
    return m;
  }, [serverRecents]);

  // Empty on both sides, then the stored list before paint: the rail is server
  // rendered, so a first render read from localStorage broke hydration.
  const [favs, setFavs] = useState<string[]>([]);
  useLayoutEffect(() => {
    const read = () => {
      try {
        const r = localStorage.getItem(FAVS_KEY);
        if (r) setFavs(JSON.parse(r));
      } catch {}
    };
    read();
    // Setup pins favourites from outside the rail; re-read when it does.
    window.addEventListener("weered:favs", read);
    return () => window.removeEventListener("weered:favs", read);
  }, []);

  const favsSynced = useRef(false);
  useEffect(() => {
    // Gate on the user, not the boot-deleted weered_token (cookie carries auth).
    const token = typeof window !== "undefined" ? localStorage.getItem("weered_token") : null;
    if (!me?.id || favsSynced.current) return;
    favsSynced.current = true;
    void (async () => {
      try {
        let local: string[] = [];
        try {
          local = JSON.parse(localStorage.getItem(FAVS_KEY) || "[]");
        } catch {}
        const res = await fetch(`${API_BASE}/me/favorites/merge`, {
          method: "POST",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ids: local }),
        });
        const j = await res.json();
        if (j?.ok && Array.isArray(j.ids)) {
          setFavs(j.ids);
          try {
            localStorage.setItem(FAVS_KEY, JSON.stringify(j.ids));
          } catch {}
        }
      } catch {}
    })();
  }, [me?.id]);

  function toggleFav(room: string) {
    setFavs((prev) => {
      const adding = !prev.includes(room);
      const next = adding ? [room, ...prev] : prev.filter((r) => r !== room);
      try {
        localStorage.setItem(FAVS_KEY, JSON.stringify(next));
      } catch {}
      const token = typeof window !== "undefined" ? localStorage.getItem("weered_token") : null;
      if (me?.id) {
        fetch(`${API_BASE}/me/favorites/${encodeURIComponent(room)}`, {
          method: adding ? "POST" : "DELETE",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }).catch(() => {});
      }
      return next;
    });
  }

  const recentRooms = recents.filter((r) => !favs.includes(r));

  // Favourites the public index cannot name. /lobbies lists public lobbies
  // only, and the recents map only knows rooms the user has actually sat in,
  // so an UNLISTED lobby favourited from its front page (a prospect preview,
  // a private community) rendered as its bare id with no logo and no
  // sublabel. One /lobbies/:id per unresolved favourite, once, fixes that;
  // room ids simply 404 and are ignored.
  const [favMeta, setFavMeta] = useState<Record<string, { name: string; logoUrl: string | null }>>(
    {},
  );
  // Each is asked about once. A rerun of this effect dropped the answer already
  // on its way and asked again: four requests per favourite on every page load.
  const favAsked = useRef(new Set<string>());
  useEffect(() => {
    const missing = favs.filter(
      (id) => !favMeta[id] && !serverRecentMap.get(id)?.name && !favAsked.current.has(id),
    );
    if (!missing.length) return;
    for (const id of missing) favAsked.current.add(id);
    void Promise.all(
      missing.map((id) =>
        fetch(`${API_BASE}/lobbies/${encodeURIComponent(id)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => (j?.ok && j.lobby?.id ? [id, j.lobby] : null))
          .catch(() => null),
      ),
    ).then((rows) => {
      const add: Record<string, { name: string; logoUrl: string | null }> = {};
      for (const row of rows) {
        if (!row) continue;
        const [id, l] = row as [string, any];
        add[id] = { name: String(l.name || id), logoUrl: l.logoUrl ? String(l.logoUrl) : null };
      }
      if (Object.keys(add).length) setFavMeta((m) => ({ ...m, ...add }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favs, serverRecentMap]);

  const [lobbyLogos, setLobbyLogos] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch(`${API_BASE}/lobbies`)
      .then((r) => r.json())
      .then((j) => {
        if (!Array.isArray(j?.lobbies)) return;
        const map: Record<string, string> = {};
        for (const l of j.lobbies) {
          if (l.id && l.logoUrl) map[l.id] = l.logoUrl;
        }
        setLobbyLogos(map);
      })
      .catch(() => {});
  }, []);

  const [roomNameCache, setRoomNameCache] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem("weered:roomnames:v1") || "{}");
    } catch {
      return {};
    }
  });
  useEffect(() => {
    const onFocus = () => {
      try {
        setRoomNameCache(JSON.parse(localStorage.getItem("weered:roomnames:v1") || "{}"));
      } catch {}
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  const getRoomName = (id: string) => {
    const sr = serverRecentMap.get(id);
    if (sr?.name && sr.name !== id) return sr.name;
    if (favMeta[id]?.name) return favMeta[id].name;
    const v = roomNameCache[id];
    if (!v) return id;
    if (typeof v === "string") return v;
    if (typeof v === "object" && v !== null) return (v as any).name || id;
    return id;
  };
  const getRoomLobby = (id: string): string => {
    const sr = serverRecentMap.get(id);
    if (sr?.lobbyId && sr.lobbyId !== id) return sr.lobbyName || sr.lobbyId;
    if (sr?.lobbyId === id) return "lobby";
    const v = roomNameCache[id];
    if (typeof v === "object" && v !== null) return (v as any).lobbyId || (v as any).lobby || "";
    return "";
  };
  const getRoomSublabel = (id: string): string => {
    const sr = serverRecentMap.get(id);
    if (sr?.lobbyId === id) return id;
    if (favMeta[id]) return id; // resolved as a lobby: its own slug, like the others
    if (sr?.lobbyName) return sr.lobbyName;
    if (sr?.lobbyId) return sr.lobbyId;
    const lobby = getRoomLobby(id);
    if (lobby) return lobby;
    // Slugs may start with a digit — "16thir" is a lobby, not a room.
    const isLobbySlug = /^[a-z0-9][a-z0-9._-]*$/.test(id) && id.length > 2;
    if (isLobbySlug) return "lobby";
    return "";
  };
  const getLobbyLogo = (id: string): string | null => {
    const sr = serverRecentMap.get(id);
    if (sr?.logoUrl) return sr.logoUrl;
    if (favMeta[id]?.logoUrl) return favMeta[id].logoUrl;
    if (lobbyLogos[id]) return lobbyLogos[id];
    const lobby = getRoomLobby(id);
    if (lobby && lobbyLogos[lobby]) return lobbyLogos[lobby];
    return null;
  };

  const [roomCounts, setRoomCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const ids = [...new Set([...favs, ...recentRooms])];
    if (!ids.length) return;
    const fetchCounts = async () => {
      try {
        const j = await fetch(`${API_BASE}/rooms`, { headers: authHeaders() }).then((r) =>
          r.json(),
        );
        const rooms = Array.isArray(j?.rooms) ? j.rooms : [];
        const counts: Record<string, number> = {};
        for (const rm of rooms) {
          if (rm.id) counts[rm.id] = Number(rm.onlineCount ?? rm.users ?? rm.memberCount ?? 0);
        }
        setRoomCounts(counts);
      } catch {}
    };
    void fetchCounts();
    return poll(fetchCounts, 20000);
  }, [favs.length, recentRooms.length]);

  const [pendingRooms, setPendingRooms] = useState<Set<string>>(new Set());
  useEffect(() => {
    const onKnockQueued = (e: Event) => {
      const rid = (e as CustomEvent)?.detail?.roomId;
      if (rid) setPendingRooms((prev) => new Set(prev).add(String(rid)));
    };
    const onAdmitted = (e: Event) => {
      const rid = (e as CustomEvent)?.detail?.roomId;
      if (rid)
        setPendingRooms((prev) => {
          const next = new Set(prev);
          next.delete(String(rid));
          return next;
        });
    };
    const onDenied = (e: Event) => {
      const rid = (e as CustomEvent)?.detail?.roomId;
      if (rid)
        setPendingRooms((prev) => {
          const next = new Set(prev);
          next.delete(String(rid));
          return next;
        });
    };
    window.addEventListener("weered:knock:queued", onKnockQueued);
    window.addEventListener("weered:knock:admitted", onAdmitted);
    window.addEventListener("weered:knock:denied", onDenied);
    return () => {
      window.removeEventListener("weered:knock:queued", onKnockQueued);
      window.removeEventListener("weered:knock:admitted", onAdmitted);
      window.removeEventListener("weered:knock:denied", onDenied);
    };
  }, []);

  const pendingFromProvider =
    typeof joinStatus === "object" && joinStatus !== null ? joinStatus : {};
  const isRoomPending = (room: string): boolean => {
    if (pendingRooms.has(room)) return true;
    const clean = room.startsWith("room:") ? room.slice(5) : room;
    if (pendingRooms.has(clean) || pendingRooms.has(`room:${clean}`)) return true;
    if (
      pendingFromProvider[room] === "knocking" ||
      pendingFromProvider[clean] === "knocking" ||
      pendingFromProvider[`room:${clean}`] === "knocking"
    )
      return true;
    return false;
  };

  const _lobbyMod =
    String(currentLobbyId || "").toLowerCase() === "windrose" ? "WINDROSE" : undefined;
  const {
    openHover,
    scheduleClose,
    cancelClose: _cancelClose,
    card: hoverCard,
  } = useUserHover({
    lobbyModuleType: _lobbyMod,
    onViewProfile: (id) => replaceTop("profile", { userId: id }),
    onMessage: (id, name) => {
      try {
        window.dispatchEvent(
          new CustomEvent("weered:dock:open", { detail: { mode: "dm", peer: { id, name } } }),
        );
      } catch {}
    },
  });

  const activeRoomNorm = normRoomKey(joinedRoomId || activeRoomId || "");

  // The viewer's own layout (lib/shellLayout.ts, set in setup and Design
  // mode). The rail's built-in sections are drawn in JSX order and placed
  // with flex `order`; panel sections and blocks the viewer moved here sit
  // in slots between them. The office desk keeps the stock rail; its own host doesn't.
  const design = useShellDesign();
  const designing = design.designing && (pro || !office);
  const stock = useMemo(() => (office && !pro ? stockShell() : null), [office, pro]);
  const own = design.preview ?? ((design.designing && design.draft?.layout) || design.saved);
  const layout: ShellLayout = stock ?? own;
  const scope = useRailScope();
  const isLeftCore = (v: unknown): v is LeftCore =>
    typeof v === "string" && (LEFT_CORES as readonly string[]).includes(v);
  const railCss = useMemo(() => {
    const sel = (s: LeftCore) =>
      s === "card"
        ? ".weered-left-inner > .weered-usercorner,.weered-left-inner > [data-rail='card']"
        : `.weered-left-inner > [data-rail="${s}"]`;
    const at = new Map<LeftCore, number>();
    layout.left.forEach((it, i) => {
      if (isLeftCore(it)) at.set(it, i);
    });
    return LEFT_CORES.map((s) => {
      const i = at.get(s);
      if (i === undefined) return `${sel(s)}{display:none!important}`;
      return (
        `${sel(s)}{order:${i + 1}}` +
        // The card bleeds up into the rail's top padding; only when first.
        (s === "card" && i > 0 ? `${sel(s)}{margin-top:0!important}` : "")
      );
    }).join("");
  }, [layout]);

  return (
    <div className="weered-left-inner">
      <style>{railCss}</style>
      {pro ? <MemberCard /> : office ? <AdvisorCredentialCard /> : <UserCorner />}

      <div
        className="weered-left-section"
        data-rail="nav"
        data-shell-key="nav"
        data-shell-region="left"
      >
        <div className="weered-left-title">
          {pro ? "Your desk" : office ? "Practice" : navLabels.communities}
        </div>
        {pro && <OfficeNav pathname={pathname} />}

        {(pro
          ? []
          : scopedRail
            ? // A branded lobby's rail lists THIS lobby's sections. Real links
              // carrying ?view= rather than click handlers, so a member can
              // bookmark or share a section. See lib/lobbyChrome.ts.
              [
                ...SECTION_ORDER.filter((k) => availableViews.includes(k)).map((k) => ({
                  href: `${lobbyHrefMain}?view=${k}`,
                  label: pick(sectionLabel(scopedLobbyId, k), lang),
                  icon: sectionIcon(scopedLobbyId, k),
                  active: searchView === k,
                  onClick: undefined as any,
                  key: k,
                })),
                // The single way out. Browse and search stay in the top bar for
                // anyone who wants to go looking; this is just the door.
                {
                  href: HOME_LINK.href,
                  label: pick(HOME_LINK.label, lang),
                  icon: HOME_LINK.icon,
                  active: false,
                  onClick: (e: any) => {
                    e.preventDefault();
                    try {
                      leave();
                    } catch {}
                    router.push(HOME_LINK.href);
                  },
                  key: "weered-home",
                },
              ]
            : office
              ? [
                  {
                    href: "/room/mtg-eceb-office",
                    label: "The Desk",
                    icon: "▤",
                    active: isOfficeRoomPath(pathname),
                    onClick: undefined as any,
                    key: "lobby",
                  },
                  {
                    href: "https://agent.eastcoastemployeebenefits.com",
                    label: "Book of Business",
                    icon: "☰",
                    active: false,
                    onClick: undefined as any,
                    key: "book",
                    target: "_blank",
                    rel: "noopener noreferrer",
                  },
                  ...(globalRole === "GOD" || globalRole === "STAFF" || globalRole === "SUPPORT"
                    ? [
                        {
                          href: "/staff",
                          label: "Admin",
                          icon: "⚙",
                          active: pathname.startsWith("/staff"),
                          onClick: undefined as any,
                          key: "ops",
                        },
                      ]
                    : []),
                ]
              : [
                  {
                    href: lobbyHrefMain,
                    label: navLabels.lobby,
                    icon: navIcons.lobby,
                    active: isLobbyActive && !pathname.startsWith("/lobby/create"),
                    onClick: undefined as any,
                    key: "lobby",
                  },
                  {
                    href: "/home",
                    label: navLabels.home,
                    icon: navIcons.home,
                    active: isHomeActive,
                    onClick: (e: any) => {
                      e.preventDefault();
                      try {
                        leave();
                      } catch {}
                      router.push("/home");
                    },
                    key: "home",
                  },
                  {
                    // Every lobby (components/LobbyBrowser.tsx), over the page.
                    href: "/home",
                    label: navLabels.downtown,
                    icon: navIcons.downtown,
                    active: false,
                    onClick: (e: any) => {
                      e.preventDefault();
                      window.dispatchEvent(new CustomEvent("weered:lobby:browse"));
                    },
                    key: "downtown",
                  },
                  {
                    href: "/forum",
                    label: navLabels.forum,
                    icon: navIcons.forum,
                    active: pathname.startsWith("/forum"),
                    onClick: undefined as any,
                    key: "forum",
                  },
                  {
                    href: "/map",
                    label: navLabels.locator,
                    icon: navIcons.locator,
                    active: pathname.startsWith("/map"),
                    onClick: undefined as any,
                    key: "locator",
                  },
                  ...(globalRole === "GOD" || globalRole === "STAFF" || globalRole === "SUPPORT"
                    ? [
                        {
                          href: "/staff",
                          label: navLabels.ops,
                          icon: navIcons.ops,
                          active: pathname.startsWith("/staff"),
                          onClick: undefined as any,
                          key: "ops",
                        },
                        // The ECEB office, one click from anywhere (James
                        // 2026-11-11: "I have to blind nav to it everytime"):
                        // a host pass for office staff, into the Review Room
                        // itself, the room clients sit in (api /office/host-pass).
                        {
                          href: "/api/office/host-pass",
                          label: "ECEB office",
                          icon: "⚓",
                          active: false,
                          // A full load: it's an API redirect to another host.
                          onClick: (e: any) => {
                            e.preventDefault();
                            window.location.assign("/api/office/host-pass");
                          },
                          key: "eceb-office",
                        },
                      ]
                    : []),
                ]
        ).map((item: any) => (
          <Link
            key={item.key}
            className={
              "weered-left-link rounded-xl border px-3 py-2.5 transition-all flex items-center gap-2.5 " +
              (item.active
                ? "weered-left-link-active border-violet-500/25 bg-violet-500/12"
                : "border-white/[.06] bg-white/[.02] hover:bg-white/[.06] hover:border-white/[.12]")
            }
            href={item.href}
            onClick={item.onClick}
            target={item.target}
            rel={item.rel}
          >
            <span className="text-[15px] opacity-70">{item.icon}</span>
            <span className="flex-1 font-semibold text-[13px]">{item.label}</span>
            {item.active && (
              <span className="h-2 w-2 rounded-full bg-violet-400/90 shadow-[0_0_6px_rgba(124,58,237,.4)]" />
            )}
          </Link>
        ))}
        <div className="weered-left-hint mt-2">
          {sub ? (
            <span className="text-[11px] rounded-full border border-white/10 bg-black/10 px-2 py-0.5 opacity-80">
              context: {sub}
            </span>
          ) : null}
        </div>
      </div>

      <div
        className="weered-presence"
        data-rail="presence"
        data-shell-key="presence"
        data-shell-region="left"
      >
        <div className="weered-presence-head">
          <div className="weered-presence-title">
            {pro ? "On this floor" : office ? "Reception" : "Presence"}
          </div>
          <div className="weered-presence-sub">
            {office ? (
              roomCount > 0 ? (
                `in the room · ${roomCount}`
              ) : (
                "Door open · no one waiting"
              )
            ) : (
              <>
                {isLobbyActive && lobbyPresence.length > 0
                  ? `${lobbyPresenceId} · all rooms`
                  : `context: ${getRoomName(rawRoomKey) || (isLobbyActive ? "lobby" : "—")}`}{" "}
                {/* A big room sends a sample of names; its head count is everyone. */}•{" "}
                {!q && metaByRoom?.[activeRoomId]?.sampled
                  ? metaByRoom[activeRoomId].count
                  : listed.length}
              </>
            )}
          </div>
        </div>

        <input
          className="weered-presence-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search users..."
        />

        <div
          className="weered-presence-list"
          style={{ maxHeight: "calc(100vh - 440px)", overflowY: "auto" }}
        >
          {listed.map((u: any) => {
            const nm = pickFirstString(u?.name, u?.username, "Unknown");
            const rid = pickFirstString(u?.id, nm);
            const you = me?.id && u?.id && me.id === u.id;
            const uid = String(u?.id || u?.userId || "");

            const platforms = {
              steam: !!u?.steamId,
              twitch: !!u?.twitchLogin,
              xbox: !!u?.xboxGamertag,
              psn: !!u?.psnAccountId,
            };

            const isOperator = uid === "operator";
            // Office context only: The Operator presents as the house analyst.
            // Display-level rename; the underlying user object is untouched.
            // Matched STRICTLY on uid/username "operator" (never by display name,
            // so a real user named "The Operator" is never silently renamed).
            const isFathom =
              office && (isOperator || String(u?.username || "").toLowerCase() === "operator");
            const displayName = isFathom ? "Fathom" : nm;
            const secondary: React.ReactNode | undefined = isFathom ? (
              <span style={{ color: "rgba(163,180,202,.72)" }}>Analyst · ask @fathom</span>
            ) : isOperator ? (
              <span style={{ color: "rgba(212,160,23,.7)", fontStyle: "italic" }}>
                AI · @operator
              </span>
            ) : undefined;

            return (
              <div
                key={rid}
                onMouseEnter={(e) => {
                  // Fathom's hover card would fetch the real Operator profile
                  // (name, AI badge, tier chrome), breaking the office rename
                  // mid-meeting; suppress it there.
                  if (uid && !isFathom)
                    openHover(uid, displayName, e.currentTarget, { isAway: !!u?.isAway });
                }}
                onMouseLeave={() => scheduleClose(160)}
                style={
                  you && !office
                    ? { background: "rgba(124,58,237,0.04)", borderRadius: 10 }
                    : undefined
                }
                className="weered-presence-row"
              >
                <PresenceRow
                  name={displayName}
                  userId={u?.id}
                  avatar={u?.avatar}
                  avatarColor={u?.avatarColor}
                  globalRole={u?.globalRole}
                  tier={u?.tier}
                  roomRole={u?.role}
                  roleIcon={
                    u?.lobbyRoleLevel != null ? roleIcons[String(u.lobbyRoleLevel)] : undefined
                  }
                  roleTitle={
                    u?.lobbyRoleLevel != null ? roleNames[String(u.lobbyRoleLevel)] : undefined
                  }
                  online={true}
                  isAway={!!u?.isAway}
                  livePresence={u?.livePresence}
                  statusText={u?.statusText}
                  statusEmoji={u?.statusEmoji}
                  nameEffect={u?.nameEffect}
                  avatarFrame={u?.avatarFrame}
                  secondaryText={cards[String(u?.id || "")] ?? secondary}
                  platforms={platforms}
                  pillBgColor={u?.pillBgColor}
                  pillAccentColor={u?.pillAccentColor}
                  lookBg={u?.lookBg}
                  bannerUrl={u?.bannerUrl}
                  onClick={() =>
                    replaceTop("profile", { userId: String(u?.id ?? rid ?? nm ?? "unknown") })
                  }
                  compact
                />
              </div>
            );
          })}
          {!listed.length ? (
            office ? null : (
              <div className="weered-muted" style={{ padding: 10 }} data-boot-hide>
                No users.
              </div>
            )
          ) : null}
        </div>
      </div>

      {hoverCard}

      {/* Favourites and Recent are two groups, so they are two sections. The
          chrome-min skin paints a 28px banner on .weered-left-section::before,
          which means one section can only ever wear one hat: sharing a section
          gave Favourites a purple header and left Recent bare. */}
      {(favs.length > 0 || designing) && (
        <div
          className="weered-left-section"
          data-rail="favs"
          data-shell-key="favs"
          data-shell-region="left"
        >
          <>
            <div
              className="weered-left-title"
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
            >
              <span>{office ? "Clients" : "Favorites"}</span>
              <span style={{ fontSize: 10, opacity: 0.4 }}>{favs.length}</span>
            </div>
            {favs.length === 0 && (
              <div className="weered-shell-empty">Star a place and it lands here.</div>
            )}
            {favs.map((room) => {
              const href = lobbyHref(room, !!favMeta[room] || !!lobbyLogos[room]);
              const isActive = activeRoomNorm === room;
              const label = getRoomName(room);
              const accent = accentForRoom(room);
              const count = roomCounts[room] ?? 0;
              const isLive = count > 0;
              return (
                <div
                  key={room}
                  style={{ display: "flex", alignItems: "stretch", gap: 3, marginBottom: 4 }}
                >
                  <Link
                    href={href}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: "block",
                      textDecoration: "none",
                      borderRadius: 10,
                      border: isActive ? `1px solid ${accent}55` : `1px solid ${accent}22`,
                      background: isActive ? `${accent}14` : `${accent}08`,
                      padding: "9px 10px 8px 11px",
                      position: "relative",
                      overflow: "hidden",
                      transition: "background 0.12s, border-color 0.12s",
                      boxShadow: isActive ? `inset 2px 0 0 ${accent}` : `inset 2px 0 0 ${accent}55`,
                    }}
                    onMouseEnter={(e) => {
                      const el = e.currentTarget as HTMLElement;
                      el.style.background = isActive ? `${accent}1c` : `${accent}10`;
                      el.style.borderColor = isActive ? `${accent}66` : `${accent}33`;
                    }}
                    onMouseLeave={(e) => {
                      const el = e.currentTarget as HTMLElement;
                      el.style.background = isActive ? `${accent}14` : `${accent}08`;
                      el.style.borderColor = isActive ? `${accent}55` : `${accent}22`;
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {(() => {
                        const logo = getLobbyLogo(room);
                        return logo ? (
                          <img
                            src={logo}
                            alt={label + " logo"}
                            style={{
                              width: 16,
                              height: 16,
                              borderRadius: 4,
                              objectFit: "contain",
                              flexShrink: 0,
                              background: "rgba(0,0,0,.3)",
                            }}
                          />
                        ) : null;
                      })()}
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 12,
                          fontWeight: 700,
                          color: isActive ? "rgba(243,244,246,.98)" : "rgba(203,213,225,.82)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          lineHeight: 1.35,
                        }}
                      >
                        {label}
                      </div>
                      {isLive && (
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 9,
                            fontWeight: 700,
                            padding: "1px 5px",
                            borderRadius: 999,
                            letterSpacing: "0.04em",
                            background: "rgba(34,197,94,.10)",
                            border: "1px solid rgba(34,197,94,.25)",
                            color: "rgba(134,239,172,.9)",
                          }}
                        >
                          {count} live
                        </span>
                      )}
                      {isRoomPending(room) && (
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 8,
                            fontWeight: 800,
                            padding: "2px 6px",
                            borderRadius: 99,
                            letterSpacing: "0.04em",
                            background: "rgba(245,158,11,.12)",
                            border: "1px solid rgba(245,158,11,.30)",
                            color: "rgba(251,191,36,.9)",
                            animation: "weered-pending-pulse 2s ease-in-out infinite",
                          }}
                        >
                          PENDING
                        </span>
                      )}
                    </div>
                    {(() => {
                      const sub = getRoomSublabel(room);
                      const logo = getLobbyLogo(room);
                      return sub ? (
                        <div
                          style={{
                            fontSize: 10,
                            opacity: 0.32,
                            marginTop: 2,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            fontFamily: "monospace",
                            paddingLeft: logo ? 22 : 0,
                          }}
                        >
                          {sub}
                        </div>
                      ) : null;
                    })()}
                  </Link>
                  <button
                    onClick={() => toggleFav(room)}
                    title="Unpin"
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: "4px 7px",
                      flexShrink: 0,
                      color: "#FFD24A",
                      opacity: 0.9,
                      fontSize: 13,
                      lineHeight: 1,
                      transition: "opacity 0.12s",
                      borderRadius: 8,
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.opacity = "1";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.opacity = "0.9";
                    }}
                  >
                    ★
                  </button>
                </div>
              );
            })}
          </>
        </div>
      )}

      {(recentRooms.length > 0 || designing) && (
        <div
          className="weered-left-section"
          data-rail="recent"
          data-shell-key="recent"
          data-shell-region="left"
        >
          <>
            <div
              className="weered-left-title"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span>{office ? "Recent reviews" : "Recent"}</span>
              <span style={{ fontSize: 10, opacity: 0.4 }}>{recentRooms.length}</span>
            </div>
            {recentRooms.length === 0 && (
              <div className="weered-shell-empty">Places you visit show up here.</div>
            )}
            {recentRooms.map((room) => {
              // The visit record knows what it was: a room visit carries roomId,
              // a lobby visit lobbyId. Guessing from the slug sent rooms such as
              // vocn-crew-lounge to /lobby/vocn-crew-lounge, a dead page.
              const visit = serverRecentMap.get(room);
              const href = visit?.roomId
                ? `/room/${encodeURIComponent(room)}`
                : lobbyHref(room, !!visit?.lobbyId);
              const isActive = activeRoomNorm === room;
              const label = getRoomName(room);
              const count = roomCounts[room] ?? 0;
              const isLive = count > 0;
              return (
                <div
                  key={room}
                  style={{ display: "flex", alignItems: "stretch", gap: 3, marginBottom: 4 }}
                >
                  <Link
                    href={href}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: "block",
                      textDecoration: "none",
                      borderRadius: 10,
                      border: isActive
                        ? "1px solid rgba(124,58,237,.40)"
                        : "1px solid rgba(148,163,184,.09)",
                      background: isActive ? "rgba(124,58,237,.10)" : "rgba(148,163,184,.03)",
                      padding: "9px 10px 8px 11px",
                      position: "relative",
                      overflow: "hidden",
                      transition: "background 0.12s, border-color 0.12s",
                      boxShadow: isActive
                        ? "inset 2px 0 0 #5800E5"
                        : "inset 2px 0 0 rgba(148,163,184,.12)",
                    }}
                    onMouseEnter={(e) => {
                      const el = e.currentTarget as HTMLElement;
                      el.style.background = isActive
                        ? "rgba(124,58,237,.14)"
                        : "rgba(255,255,255,.04)";
                      el.style.borderColor = isActive
                        ? "rgba(124,58,237,.50)"
                        : "rgba(148,163,184,.16)";
                    }}
                    onMouseLeave={(e) => {
                      const el = e.currentTarget as HTMLElement;
                      el.style.background = isActive
                        ? "rgba(124,58,237,.10)"
                        : "rgba(148,163,184,.03)";
                      el.style.borderColor = isActive
                        ? "rgba(124,58,237,.40)"
                        : "rgba(148,163,184,.09)";
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {(() => {
                        const logo = getLobbyLogo(room);
                        return logo ? (
                          <img
                            src={logo}
                            alt={label + " logo"}
                            style={{
                              width: 16,
                              height: 16,
                              borderRadius: 4,
                              objectFit: "contain",
                              flexShrink: 0,
                              background: "rgba(0,0,0,.3)",
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 5,
                              height: 5,
                              borderRadius: "50%",
                              flexShrink: 0,
                              background: isLive ? "#22c55e" : "rgba(255,255,255,.12)",
                              boxShadow: isLive ? "0 0 4px #22c55e" : "none",
                            }}
                          />
                        );
                      })()}
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 12,
                          fontWeight: isActive ? 700 : 500,
                          color: isActive ? "rgba(243,244,246,.97)" : "rgba(203,213,225,.72)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          lineHeight: 1.35,
                        }}
                      >
                        {label}
                      </div>
                      {isLive && (
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 9,
                            fontWeight: 700,
                            color: "rgba(134,239,172,.8)",
                            fontFamily: "monospace",
                          }}
                        >
                          {count}
                        </span>
                      )}
                      {isRoomPending(room) && (
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 8,
                            fontWeight: 800,
                            padding: "2px 6px",
                            borderRadius: 99,
                            letterSpacing: "0.04em",
                            background: "rgba(245,158,11,.12)",
                            border: "1px solid rgba(245,158,11,.30)",
                            color: "rgba(251,191,36,.9)",
                            animation: "weered-pending-pulse 2s ease-in-out infinite",
                          }}
                        >
                          PENDING
                        </span>
                      )}
                    </div>
                    {(() => {
                      const sub = getRoomSublabel(room);
                      const logo = getLobbyLogo(room);
                      return sub ? (
                        <div
                          style={{
                            fontSize: 10,
                            opacity: 0.32,
                            marginTop: 2,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            fontFamily: "monospace",
                            paddingLeft: logo ? 22 : 10,
                          }}
                        >
                          {sub}
                        </div>
                      ) : null;
                    })()}
                  </Link>
                  <button
                    onClick={() => toggleFav(room)}
                    title="Pin to favorites"
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: "4px 7px",
                      flexShrink: 0,
                      color: "rgba(255,255,255,.2)",
                      fontSize: 13,
                      lineHeight: 1,
                      transition: "color 0.12s",
                      borderRadius: 8,
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.color = "rgba(255,255,255,.55)";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.color = "rgba(255,255,255,.2)";
                    }}
                  >
                    ☆
                  </button>
                </div>
              );
            })}
          </>
        </div>
      )}

      {favs.length === 0 && recentRooms.length === 0 && !designing && (
        <div
          style={{
            order: 98,
            fontSize: 11,
            opacity: 0.3,
            padding: "2px 14px 4px",
            fontStyle: "italic",
          }}
        >
          {office ? "Reviews you open will appear here" : "Join a room to build your history"}
        </div>
      )}

      {/* Panel sections and blocks the viewer moved into this sidebar. */}
      {layout.left.map((it, i) =>
        isLeftCore(it) ? null : (
          <ShellSlot key={keyOf(it)} item={it} region="left" order={i + 1}>
            {isCore(it) ? (
              isPanelCore(it) ? (
                <RailPanel id={it} lobbyId={scope.lobbyId} currentRoomId={scope.currentRoomId} />
              ) : null
            ) : undefined}
          </ShellSlot>
        ),
      )}

      <div
        style={{
          order: 99,
          marginTop: "auto",
          padding: "12px 0 4px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
        }}
      >
        <div
          style={{
            width: "100%",
            height: 1,
            background:
              "linear-gradient(90deg, transparent, var(--weered-border) 20%, var(--weered-border) 80%, transparent)",
          }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            opacity: 0.25,
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase" as const,
            color: "var(--weered-muted)",
          }}
        >
          <span>Weered</span>
          <span style={{ opacity: 0.4 }}>&middot;</span>
          <span
            style={{ fontWeight: 500, letterSpacing: "0.02em", textTransform: "none" as const }}
          >
            est. 2025
          </span>
        </div>
      </div>
      <MobileLegalLinks />

      <style>{`@keyframes weered-pending-pulse{0%,100%{opacity:1}50%{opacity:.5}}`}</style>
    </div>
  );
}
