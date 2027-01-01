"use client";

// Create a lobby: one card in the builder's own world. Name, address, what it's
// for and its first rooms; Launch posts the lobby with its layout and modules,
// opens the starter rooms, and the builder (components/builder/LobbyBuilder)
// takes over on the same backdrop. The look, the Home canvas and what's inside
// are made there.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  emptyDoor,
  newBlock,
  starterBlocks,
  stockLayout,
  type EffectId,
  type EntranceId,
  type FontId,
  type LobbyDoor,
  type LobbyLayout,
  type TabId,
} from "../../../lib/lobbyLayout";
import {
  EFFECT_LABEL,
  FONT_LABEL,
  PRESET_BY_ID,
  SWATCH_WHEEL,
  THEME_PRESETS,
  type ThemePreset,
} from "../../../lib/lobbyThemePresets";
import {
  DEFAULT_FEATURES,
  DEFAULT_ROOMS,
  GAME_BY_ID,
  moduleOf,
  MODULE_FEATURES,
  ROOM_PRESETS,
  type FeatureId,
  type GameEntry,
  type RoomPreset,
} from "../../../components/composer/catalog";
import GameGrid from "../../../components/composer/GameGrid";
import { type ThemeValue } from "../../../components/composer/ThemePicker";
import { RoomChips } from "../../../components/composer/InsidePicker";
import Confetti from "../../../components/composer/Confetti";
import CustomRooms from "../../../components/composer/CustomRooms";
import DescribeBox from "../../../components/build/DescribeBox";
import { extraBlocks, planLobby, type LobbyPlan, type RoomKind } from "../../../lib/aiBuild";
import { isKeptAddress } from "../../../lib/lobbyPath";
import { weeredToast } from "../../../lib/toast";
import {
  ComposerStyles,
  FAINT,
  MUTED,
  TEXT,
  alpha,
  inputStyle,
  labelStyle,
} from "../../../components/composer/ui";
import { Backdrop, BUILDER_CSS } from "../../../components/builder/BuilderBackdrop";

type PreviewRoom = { name: string; module: string | null };

const API = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:4000";

function authHeaders(): Record<string, string> {
  try {
    const t = localStorage.getItem("weered_token") || "";
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}
type ApiResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  merged?: boolean;
  lobby?: unknown;
};
async function apiFetch(path: string, opts?: RequestInit): Promise<ApiResult> {
  try {
    const r = await fetch(`${API}${path}`, {
      credentials: "include",
      ...opts,
      headers: {
        ...(typeof opts?.body === "string" ? { "Content-Type": "application/json" } : {}),
        ...authHeaders(),
        ...(opts?.headers || {}),
      },
    });
    return await r.json().catch(() => ({ ok: false, error: `http_${r.status}` }));
  } catch {
    return {
      ok: false,
      error: "network",
      message: "Couldn't reach Weered. Check your connection.",
    };
  }
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]/g, "-")
    .replaceAll(/-+/g, "-")
    .replaceAll(/(^-)|(-$)/g, "")
    .slice(0, 40);
}
/** While typing: keep a trailing hyphen so "my-" can become "my-lobby". */
function slugTyping(s: string): string {
  return s
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]/g, "-")
    .replaceAll(/-+/g, "-")
    .replace(/^-/, "")
    .slice(0, 40);
}

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

type SlugStatus = "idle" | "checking" | "available" | "taken" | "reserved";
type Phase = "idle" | "creating" | "rooms" | "done";

/** The room's opening module, given what the lobby has switched on. */
function roomModule(r: RoomPreset, enabled: Set<string>): string | null {
  if (!r.module) return null;
  if (enabled.has(r.module)) return r.module;
  if (r.module === "youtube" && enabled.has("video")) return "video";
  return null;
}

const DESCRIBE_EXAMPLES = [
  "Helldivers crew, dark and loud",
  "Book club, Thursdays at 7",
  "Dentist office with a front desk",
  "Poker night, invite only",
];

const DEFAULT_THEME: ThemeValue = {
  preset: "midnight",
  accent: "#7c3aed",
  effect: "stars",
  font: "default",
  entrance: "rise",
  intensity: 1,
};

/** The Digital office's front door: a sign-in, nothing required. */
function officeDoor(): LobbyDoor {
  return {
    ...emptyDoor(),
    on: true,
    body: "Sign in at the desk and someone will be right with you.",
    button: "Sign in",
    questions: [
      { id: "who", q: "Who are you here to see?", kind: "text", options: [], required: false },
      { id: "from", q: "Your name and company", kind: "text", options: [], required: false },
    ],
  };
}

export default function CreateLobbyPage() {
  const router = useRouter();

  // ── Who's here ─────────────────────────────────────────────────────────
  // Anyone signed in builds: lobbies are free, three to an account, and the
  // API is what counts them (routes/lobbies.ts). A check of the account's plan
  // stood here from when lobbies were paid. It let everyone through only
  // because /staff/me answers any member with a role, and it showed "Upgrade to
  // build a lobby" whenever that one call failed.
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    // Signed-in is the cached user: the session itself is an httpOnly cookie,
    // and the layout script deletes the old weered_token on every load, so
    // checking the token sent every signed-in visitor to /subscribe.
    let signedIn = false;
    try {
      signedIn = !!JSON.parse(localStorage.getItem("weered_user") || "null")?.id;
    } catch {}
    if (!signedIn) {
      // Create account, for a device that has never signed in; one that has
      // opens on Sign in by itself (app/login). Without mode=register a
      // stranger who followed a link to the builder met "Welcome back".
      const back = encodeURIComponent(`/lobby/create${window.location.search}`);
      router.replace(`/login?mode=register&next=${back}`);
      return;
    }
    setLoading(false);
  }, [router]);

  // ── 1. Name ─────────────────────────────────────────────────────────────
  const [name, setName] = useState("");
  const [slugRaw, setSlugRaw] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [description, setDescription] = useState("");
  const [slugStatus, setSlugStatus] = useState<SlugStatus>("idle");
  const slug = slugify(slugRaw);

  useEffect(() => {
    if (!slugManual) setSlugRaw(slugify(name));
  }, [name, slugManual]);

  useEffect(() => {
    if (!slug || slug.length < 2) {
      setSlugStatus("idle");
      return;
    }
    // Weered's own addresses (lib/lobbyPath.ts): the API would refuse at launch.
    if (isKeptAddress(slug)) {
      setSlugStatus("reserved");
      return;
    }
    setSlugStatus("checking");
    const t = setTimeout(async () => {
      const j = await apiFetch(`/lobbies/${encodeURIComponent(slug)}`);
      setSlugStatus(j?.ok && j?.lobby ? "taken" : "available");
    }, 400);
    return () => clearTimeout(t);
  }, [slug]);

  // ── 2. Game ─────────────────────────────────────────────────────────────
  const [gameId, setGameId] = useState("NONE");
  const [gameTouched, setGameTouched] = useState(false);
  const game: GameEntry = GAME_BY_ID[gameId] || GAME_BY_ID.NONE;
  const hasGame = moduleOf(game) !== "NONE";

  // ── 3. Look ─────────────────────────────────────────────────────────────
  const [theme, setTheme] = useState<ThemeValue>(DEFAULT_THEME);
  const [themeTouched, setThemeTouched] = useState(false);
  const [spinKey, setSpinKey] = useState(0);
  const [, setReplayKey] = useState(0);
  const preset: ThemePreset = PRESET_BY_ID[theme.preset] || THEME_PRESETS[0];

  const applyPreset = useCallback((p: ThemePreset) => {
    setTheme((t) => ({ ...t, preset: p.id, accent: p.accent, effect: p.effect, font: p.font }));
  }, []);

  function pickGame(g: GameEntry) {
    if (g.action === "meeting") {
      window.open("/requests?meeting=1", "_blank", "noopener");
      return;
    }
    setGameId(g.id);
    if (g.rooms) setRoomIds(g.rooms);
    setGameTouched(true);
    // Until the owner styles it themselves, the theme follows the game.
    if (!themeTouched && PRESET_BY_ID[g.preset]) {
      applyPreset(PRESET_BY_ID[g.preset]);
      setReplayKey((k) => k + 1);
    }
  }

  function surprise() {
    const p = pick(THEME_PRESETS);
    const effects = (Object.keys(EFFECT_LABEL) as EffectId[]).filter((e) => e !== "none");
    const entrances: EntranceId[] = ["fade", "rise", "glitch"];
    setTheme({
      preset: p.id,
      accent: Math.random() < 0.65 ? pick(p.swatches.slice(0, 3)) : pick(SWATCH_WHEEL),
      effect: Math.random() < 0.85 ? pick(effects) : "none",
      font: pick(Object.keys(FONT_LABEL) as FontId[]),
      entrance: pick(entrances),
      intensity: Math.round((0.7 + Math.random() * 0.7) * 10) / 10,
    });
    setThemeTouched(true);
    setSpinKey((k) => k + 1);
    setReplayKey((k) => k + 1);
  }

  // ── 4. Inside / 5. Rooms ────────────────────────────────────────────────
  const [features, setFeatures] = useState<Record<FeatureId, boolean>>(DEFAULT_FEATURES);
  const [roomIds, setRoomIds] = useState<string[]>(DEFAULT_ROOMS);

  // ── Describe it (components/build/DescribeBox.tsx) ──────────────────────
  // What a description adds beyond the steps: rooms by name, the Home
  // banner's words, extra blocks, a front door, a symbol.
  // planName: the name the builder wrote the banner around.
  type AiHome = Pick<LobbyPlan, "welcome" | "extras" | "door"> & {
    symbol?: string;
    planName?: string;
  };
  const [customRooms, setCustomRooms] = useState<{ name: string; kind: RoomKind }[] | null>(null);
  const [aiHome, setAiHome] = useState<AiHome | null>(null);
  // The banner follows the name box. A lobby launched 2026-11-16 was named by
  // the builder, its owner renamed it, and the banner kept the builder's name.
  // Whatever the name is now, the banner says it.
  const aiWelcome = React.useMemo(() => {
    if (!aiHome) return undefined;
    const from = (aiHome.planName || "").trim();
    const to = name.trim();
    if (!from || !to || from === to) return aiHome.welcome;
    const re = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const swap = (t: string) => t.replace(re, () => to);
    return {
      ...aiHome.welcome,
      title: swap(aiHome.welcome.title),
      body: swap(aiHome.welcome.body),
    };
  }, [aiHome, name]);
  const [describeAsk, setDescribeAsk] = useState("");
  // Words from Home start a new lobby, even over a draft left in this browser.
  const freshAsk = useRef(true);

  // The design survives a trip to the upgrade page (and a refresh).
  const DRAFT_KEY = "weered:composer-draft:v1";
  const restored = React.useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (!d || typeof d !== "object") return;
      if (typeof d.name === "string") setName(d.name);
      if (typeof d.slugRaw === "string") setSlugRaw(d.slugRaw);
      if (typeof d.slugManual === "boolean") setSlugManual(d.slugManual);
      if (typeof d.description === "string") setDescription(d.description);
      if (typeof d.gameId === "string") {
        setGameId(d.gameId);
        setGameTouched(true);
      }
      if (d.theme && typeof d.theme === "object") {
        setTheme({ ...DEFAULT_THEME, ...d.theme });
        setThemeTouched(true);
      }
      if (d.features && typeof d.features === "object")
        setFeatures({ ...DEFAULT_FEATURES, ...d.features });
      if (Array.isArray(d.roomIds)) setRoomIds(d.roomIds.map(String));
      if (Array.isArray(d.customRooms)) setCustomRooms(d.customRooms);
      if (d.aiHome && typeof d.aiHome === "object") setAiHome(d.aiHome);
    } catch {}
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          name,
          slugRaw,
          slugManual,
          description,
          gameId,
          theme,
          features,
          roomIds,
          customRooms,
          aiHome,
        }),
      );
    } catch {}
  }, [
    name,
    slugRaw,
    slugManual,
    description,
    gameId,
    theme,
    features,
    roomIds,
    customRooms,
    aiHome,
  ]);

  const enabledModules = useMemo(() => {
    const m: string[] = MODULE_FEATURES.filter((f) => features[f]);
    // Reddit is on for every lobby by default (Lobby.enabledModules); keep it.
    m.push("reddit");
    return m;
  }, [features]);

  const starterRooms: PreviewRoom[] = useMemo(() => {
    const on = new Set(enabledModules);
    if (customRooms)
      return customRooms.map((r) => ({
        name: r.name,
        module: r.kind === "text" ? null : roomModule({ module: r.kind } as RoomPreset, on),
      }));
    return ROOM_PRESETS.filter((r) => roomIds.includes(r.id)).flatMap((r) =>
      r.names.map((n) => ({ name: n, module: roomModule(r, on) })),
    );
  }, [roomIds, enabledModules, customRooms]);

  const tabsFor = useCallback(
    (): LobbyLayout["tabs"] =>
      stockLayout().tabs.map((t) => {
        if (t.id === "home") return { ...t, hidden: !features.home };
        if (t.id === "requests") return { ...t, hidden: !features.requests };
        if (t.id === "events") return { ...t, hidden: !features.events };
        if (t.id === "modules") return { ...t, hidden: !hasGame };
        return t;
      }),
    [features, hasGame],
  );

  const landing: TabId = features.home ? "home" : "rooms";
  function buildLayout(): LobbyLayout {
    const base = stockLayout();
    let blocks: LobbyLayout["blocks"] = [];
    if (features.home) {
      blocks = starterBlocks(hasGame).filter((b) => features.events || b.type !== "events");
      const welcome = blocks.find((b) => b.type === "welcome");
      if (welcome) {
        welcome.props = {
          ...welcome.props,
          title: (aiWelcome?.title || `Welcome to ${name.trim()}`).slice(0, 120),
          ...(aiWelcome?.cta ? { cta: aiWelcome.cta } : {}),
          body:
            aiWelcome?.body ||
            description.trim() ||
            (gameId === "OFFICE"
              ? "Take a seat in Reception and ring the desk. Someone will be right with you."
              : welcome.props.body),
        };
      }
      if (features.requests) blocks.push(newBlock("requests"));
      if (aiHome?.extras.length) blocks.push(...extraBlocks(aiHome.extras));
      // The Digital office: the front desk sits right under the welcome. Its
      // waiting room is set once Reception exists (see launch()).
      if (gameId === "OFFICE") {
        const at = blocks.findIndex((b) => b.type === "welcome");
        blocks.splice(at + 1, 0, newBlock("frontdesk"));
      }
    }
    return {
      ...base,
      ...(gameId === "OFFICE" ? { door: officeDoor() } : {}),
      ...(aiHome?.door ? { door: aiHome.door } : {}),
      tabs: tabsFor(),
      landing,
      theme: {
        preset: theme.preset,
        accent: theme.accent,
        effect: theme.effect,
        intensity: theme.intensity,
        font: theme.font,
        entrance: theme.entrance,
        ...(theme.effect === "symbol" && aiHome?.symbol ? { symbol: aiHome.symbol } : {}),
      },
      blocks,
    };
  }

  // The name box, where a launch that can't go yet sends the owner.
  const nameRef = useRef<HTMLInputElement>(null);
  const focusName = () => nameRef.current?.focus();
  const [gameOpen, setGameOpen] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);

  // Home's Build your own (components/HomeBuild.tsx) opens the composer on a
  // template (?start=OFFICE) or on a group of them (?start=games).
  const [startGroup, setStartGroup] = useState<"games" | "work" | "community" | null>(null);
  useEffect(() => {
    let start = "";
    try {
      const q = new URLSearchParams(window.location.search);
      start = q.get("start") || "";
      // Home's describe box hands its words over (?describe=).
      setDescribeAsk((q.get("describe") || "").trim().slice(0, 600));
    } catch {}
    if (start === "games" || start === "work" || start === "community") {
      setStartGroup(start);
      return;
    }
    const g = GAME_BY_ID[start];
    if (g && !g.action) pickGame(g);
    // Once, on arrival; the draft restore above has run by now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (startGroup) setGameOpen(true);
  }, [startGroup]);

  /** What's on the page now, as a plan the builder can revise. Only once a
   *  description has filled it: before that it's just the defaults. */
  function currentPlan(): LobbyPlan | null {
    if (!aiHome) return null;
    return {
      name,
      description,
      template: gameId,
      look: { ...theme, ...(aiHome.symbol ? { symbol: aiHome.symbol } : {}) },
      inside: features,
      rooms:
        customRooms ||
        starterRooms.map((r) => ({ name: r.name, kind: (r.module || "text") as RoomKind })),
      welcome: aiWelcome || aiHome.welcome,
      extras: aiHome.extras,
      door: aiHome.door,
      summary: "",
    };
  }
  /** Fill every step from a plan; returns the Undo. */
  function applyPlan(p: LobbyPlan, fresh = false): () => void {
    const was = { name, slugRaw, slugManual, description, gameId, gameTouched, theme };
    const was2 = { themeTouched, features, roomIds, customRooms, aiHome };
    // A name typed before the first description stays theirs (not over words from Home).
    if (fresh || aiHome || !name.trim()) {
      setName(p.name);
      setSlugManual(false);
    }
    setDescription(p.description);
    setGameId(GAME_BY_ID[p.template] ? p.template : "NONE");
    setGameTouched(true);
    const { symbol, ...look } = p.look;
    setTheme(look);
    setThemeTouched(true);
    setReplayKey((k) => k + 1);
    setFeatures({ ...DEFAULT_FEATURES, ...p.inside } as Record<FeatureId, boolean>);
    setCustomRooms(p.rooms);
    setAiHome({
      welcome: p.welcome,
      extras: p.extras,
      door: p.door,
      planName: p.name,
      ...(symbol ? { symbol } : {}),
    });
    return () => {
      setName(was.name);
      setSlugRaw(was.slugRaw);
      setSlugManual(was.slugManual);
      setDescription(was.description);
      setGameId(was.gameId);
      setGameTouched(was.gameTouched);
      setTheme(was.theme);
      setThemeTouched(was2.themeTouched);
      setFeatures(was2.features);
      setRoomIds(was2.roomIds);
      setCustomRooms(was2.customRooms);
      setAiHome(was2.aiHome);
      setReplayKey((k) => k + 1);
    };
  }

  // ── Toast ───────────────────────────────────────────────────────────────
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  async function requestGame(title: string) {
    const j = await apiFetch("/requests", {
      method: "POST",
      body: JSON.stringify({ kind: "game", title, note: "Asked from the create-lobby composer." }),
    });
    let r: { ok: boolean; message: string };
    if (j?.ok)
      r = {
        ok: true,
        message: j.merged
          ? `“${title}” was already on the board. Your vote is in.`
          : `“${title}” is on the request board.`,
      };
    else if (j?.error === "sign_in_to_request")
      r = { ok: false, message: "Sign in to request a game." };
    else if (j?.error === "slow_down")
      r = { ok: false, message: j.message || "Five requests a day. Vote on the rest." };
    else r = { ok: false, message: j?.message || "Couldn't send that. Try again." };
    setToast({ ok: r.ok, text: r.message });
    return r;
  }

  // ── Launch ──────────────────────────────────────────────────────────────
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [roomProgress, setRoomProgress] = useState({ made: 0, tried: 0, total: 0 });
  const [confetti, setConfetti] = useState(0);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);

  const blocker =
    name.trim().length < 2
      ? "Give it a name first"
      : slug.length < 2
        ? "It needs an address"
        : slugStatus === "checking" || slugStatus === "idle"
          ? "Checking the address…"
          : slugStatus === "taken"
            ? "That address is taken"
            : slugStatus === "reserved"
              ? "That address is reserved"
              : "";
  const canCreate = !blocker && phase === "idle";

  async function launch(e: React.MouseEvent<HTMLButtonElement>) {
    if (!canCreate) {
      if (blocker) focusName();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    setPhase("creating");
    setError("");

    const sentLayout = buildLayout();
    const j = await apiFetch("/lobbies", {
      method: "POST",
      body: JSON.stringify({
        id: slug,
        name: name.trim(),
        description: description.trim(),
        moduleType: moduleOf(game),
        accentColor: theme.accent,
        layout: sentLayout,
        enabledModules,
      }),
    });
    if (!j?.ok) {
      setPhase("idle");
      const code = String(j?.error || "");
      if (code === "lobby_limit") {
        setBlocked(true);
        return;
      }
      if (code === "lobby_exists") {
        setSlugStatus("taken");
        setError("Someone just took that address. Pick another and launch again.");
        focusName();
        return;
      }
      if (code === "name_reserved") {
        setSlugStatus("reserved");
        setError(j?.message || "This community name is reserved and cannot be used.");
        focusName();
        return;
      }
      if (code === "Unauthorized")
        setError("Your session has expired. Sign in again, then come back.");
      else setError(j?.message || j?.error || "Failed to create community");
      return;
    }

    // Starter rooms, one at a time (POST /rooms rate-limits bursts).
    setPhase("rooms");
    const total = starterRooms.length;
    let made = 0;
    let receptionId = "";
    const createdIds: string[] = [];
    setRoomProgress({ made: 0, tried: 0, total });
    for (let i = 0; i < starterRooms.length; i++) {
      const r = starterRooms[i];
      const rj = await apiFetch("/rooms", {
        method: "POST",
        body: JSON.stringify({
          name: r.name,
          lobbyId: slug,
          ...(r.module ? { defaultModule: r.module } : {}),
        }),
      });
      if (rj?.ok) made++;
      const madeId = (rj as { room?: { id?: string } } | null)?.room?.id;
      if (rj?.ok && madeId) {
        createdIds.push(String(madeId));
        if (r.name === "Reception") receptionId = String(madeId);
      }
      setRoomProgress({ made, tried: i + 1, total });
    }
    // Starter rooms keep the order the template lists them (the room list
    // runs newest first otherwise), and the office's front desk sends
    // visitors to wait in Reception.
    if (createdIds.length) {
      await apiFetch(`/lobbies/${encodeURIComponent(slug)}/admin/design`, {
        method: "PATCH",
        body: JSON.stringify({
          layout: {
            ...sentLayout,
            roomOrder: createdIds,
            blocks: sentLayout.blocks.map((b) =>
              b.type === "frontdesk" && receptionId
                ? { ...b, props: { ...b.props, roomId: receptionId } }
                : b,
            ),
          },
        }),
      });
    }

    if (made < total) {
      const n = total - made;
      weeredToast.error(
        `${n === 1 ? "One room wasn't" : `${n} rooms weren't`} made. Add ${n === 1 ? "it" : "them"} from the side panel.`,
      );
    }
    setPhase("done");
    setConfetti((c) => c + 1);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {}
  }

  // Launched: on into the builder once the confetti has had its moment.
  useEffect(() => {
    if (phase !== "done" || !slug) return;
    const t = setTimeout(() => router.push(`/lobby/${encodeURIComponent(slug)}?design=1`), 900);
    return () => clearTimeout(t);
  }, [phase, slug, router]);

  // ── Render ──────────────────────────────────────────────────────────────
  // One card in the builder's own world (components/builder/BuilderBackdrop):
  // Launch makes the lobby and the builder opens over the same backdrop.
  const accent = theme.accent;
  const accent2 = preset.swatches?.[1] || accent;
  const close = () => router.push("/home");

  if (loading) {
    return (
      <Stage accent={accent} accent2={accent2} art={preset.art} onClose={close}>
        <div style={{ textAlign: "center", padding: 40, color: FAINT, fontSize: 13 }}>Loading…</div>
      </Stage>
    );
  }

  // The one thing that stops a build: three lobbies already (the API says so).
  if (blocked) {
    return (
      <Stage accent={accent} accent2={accent2} art={preset.art} onClose={close}>
        <div style={{ ...card, textAlign: "center", padding: "34px 26px" }}>
          <div aria-hidden style={{ fontSize: 46, marginBottom: 14 }}>
            🏰
          </div>
          <h1 style={{ fontWeight: 900, fontSize: 24, color: TEXT, margin: "0 0 8px" }}>
            You have three lobbies
          </h1>
          <p style={{ fontSize: 14, color: MUTED, margin: "0 0 24px", lineHeight: 1.5 }}>
            {/* Lobbies are free, three each (api routes/lobbies.ts, 2026-11-02). */}
            That&apos;s the most one account can have. Reuse one you own, or talk to us about more.
          </p>
          <button
            type="button"
            className="cz-btn"
            onClick={() => router.push("/contact")}
            style={{ ...bigButton(accent, true), fontSize: 15, padding: "13px 28px" }}
          >
            Talk to us
          </button>
        </div>
      </Stage>
    );
  }

  const busyLabel =
    phase === "creating"
      ? "Opening the doors…"
      : phase === "rooms"
        ? `Making rooms… ${roomProgress.tried}/${roomProgress.total}`
        : "Into the builder…";

  return (
    <Stage
      accent={accent}
      accent2={accent2}
      art={preset.art}
      onClose={close}
      flash={phase === "done"}
      extra={
        <button
          type="button"
          className="cz-btn"
          onClick={surprise}
          title="A random look: you can change all of it in the builder"
          style={pillStyle}
        >
          <span
            key={spinKey}
            aria-hidden
            style={{
              display: "inline-block",
              marginRight: 6,
              animation: spinKey ? "cz-spin .6s cubic-bezier(.2,.8,.2,1)" : undefined,
            }}
          >
            🎲
          </span>
          Surprise me
        </button>
      }
    >
      <DescribeBox
        key={describeAsk}
        kind="lobby"
        accent={accent}
        label="Vibe code it"
        placeholder="Describe it: “A Helldivers crew, dark and loud, with a war room and a squad board.”"
        placeholderAfter="Change anything: louder, a watch party room, a new name…"
        examples={DESCRIBE_EXAMPLES}
        initial={describeAsk}
        autoRun={!!describeAsk}
        onBuild={async (prompt) => {
          const fresh = freshAsk.current && prompt === describeAsk;
          freshAsk.current = false;
          const plan = await planLobby(prompt, fresh ? null : currentPlan());
          return { summary: plan.summary, undo: applyPlan(plan, fresh) };
        }}
      />

      <div style={{ ...card, marginTop: 14 }}>
        <div style={kicker}>New community</div>
        <label htmlFor="cz-lobby-name" className="sr-only">
          Lobby name
        </label>
        <input
          id="cz-lobby-name"
          ref={nameRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name it"
          maxLength={48}
          autoComplete="off"
          autoFocus={!describeAsk}
          className="cz-title"
          style={{
            width: "100%",
            boxSizing: "border-box",
            border: "none",
            outline: "none",
            background: "transparent",
            padding: "2px 0 6px",
            fontFamily: "inherit",
            fontWeight: 900,
            fontSize: "clamp(30px, 6vw, 46px)",
            letterSpacing: "-1px",
            lineHeight: 1.08,
            backgroundImage: `linear-gradient(90deg, #fff 35%, ${accent2})`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            caretColor: "#fff",
          }}
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 0,
            fontSize: 13.5,
            borderBottom: `1px solid ${
              slugStatus === "available"
                ? "rgba(34,197,94,.45)"
                : slugStatus === "taken" || slugStatus === "reserved"
                  ? "rgba(239,68,68,.5)"
                  : "rgba(255,255,255,.1)"
            }`,
            paddingBottom: 6,
          }}
        >
          <span style={{ color: FAINT, whiteSpace: "nowrap" }}>weered.ca/lobby/</span>
          <label htmlFor="cz-slug" className="sr-only">
            Address
          </label>
          <input
            id="cz-slug"
            value={slugRaw}
            onChange={(e) => {
              setSlugRaw(slugTyping(e.target.value));
              setSlugManual(true);
            }}
            onBlur={() => setSlugRaw(slug)}
            placeholder="your-community"
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="cz-slug-status"
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              outline: "none",
              background: "transparent",
              color: TEXT,
              fontFamily: "inherit",
              fontSize: 13.5,
              fontWeight: 800,
              padding: 0,
            }}
          />
        </div>
        <div
          id="cz-slug-status"
          role="status"
          style={{ fontSize: 11.5, marginTop: 6, minHeight: 16 }}
        >
          {slugStatus === "checking" && <span style={{ color: FAINT }}>Checking…</span>}
          {slugStatus === "available" && (
            <span style={{ color: "rgba(74,222,128,.85)" }}>✓ Yours to take</span>
          )}
          {slugStatus === "taken" && (
            <span style={{ color: "rgba(252,165,165,.9)" }}>✗ Already taken. Try another.</span>
          )}
          {slugStatus === "reserved" && (
            <span style={{ color: "rgba(252,165,165,.9)" }}>✗ This name is reserved</span>
          )}
        </div>

        <label htmlFor="cz-desc" className="sr-only">
          One-line description
        </label>
        <input
          id="cz-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="One line on what it is (optional)"
          maxLength={160}
          autoComplete="off"
          style={{ ...inputStyle, marginTop: 8 }}
        />

        {/* What it's for: one line until they want to change it. */}
        <Row
          label="What it's for"
          open={gameOpen}
          onToggle={() => setGameOpen((v) => !v)}
          summary={
            <span style={chip(accent)}>
              <span aria-hidden>{game.glyph}</span> {game.name}
            </span>
          }
        >
          <GameGrid
            key={startGroup || "all"}
            initialGroup={startGroup || "all"}
            value={gameId}
            accent={accent}
            onPick={(g) => {
              pickGame(g);
              if (!g.action) setGameOpen(false);
            }}
            onRequest={requestGame}
          />
        </Row>

        <Row
          label="Starter rooms"
          open={roomsOpen}
          onToggle={() => setRoomsOpen((v) => !v)}
          summary={
            starterRooms.length ? (
              starterRooms.slice(0, 6).map((r, i) => (
                <span key={`${r.name}-${i}`} style={chip(accent)}>
                  {r.name}
                </span>
              ))
            ) : (
              <span style={{ color: FAINT, fontSize: 12.5 }}>None yet</span>
            )
          }
        >
          {customRooms ? (
            <CustomRooms
              rooms={customRooms}
              accent={accent}
              onChange={setCustomRooms}
              onPresets={() => setCustomRooms(null)}
            />
          ) : (
            <RoomChips
              value={roomIds}
              accent={accent}
              onToggle={(id) =>
                setRoomIds((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]))
              }
            />
          )}
        </Row>

        {error && (
          <div
            role="alert"
            style={{
              marginTop: 14,
              padding: "12px 16px",
              borderRadius: 12,
              background: "rgba(239,68,68,.1)",
              border: "1px solid rgba(239,68,68,.3)",
              color: "rgba(252,165,165,.95)",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <button
          type="button"
          className="cz-btn"
          onClick={launch}
          aria-disabled={!canCreate}
          style={{ ...bigButton(accent, canCreate || phase !== "idle"), marginTop: 18 }}
        >
          {phase !== "idle" ? busyLabel : canCreate ? "Create it and start building  →" : blocker}
        </button>
        <div
          style={{
            fontSize: 11.5,
            color: FAINT,
            textAlign: "center",
            marginTop: 10,
            lineHeight: 1.5,
          }}
        >
          {/* A free account's new lobby lists once people join it (api lib/listingHold.ts). */}
          Next: the builder. Drag blocks anywhere, pick colours, choose who can find it.
        </div>
      </div>

      <Confetti
        fire={confetti}
        origin={origin}
        colors={[accent, ...preset.swatches.slice(0, 4), "#ffffff"]}
      />

      {toast && (
        <div
          role="status"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 24,
            transform: "translateX(-50%)",
            zIndex: 20,
            maxWidth: "calc(100vw - 32px)",
            padding: "11px 18px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 700,
            color: "#fff",
            background: toast.ok ? "rgba(21,128,61,.92)" : "rgba(153,27,27,.92)",
            boxShadow: "0 10px 40px rgba(0,0,0,.5)",
            animation: "cz-toast .25s both",
          }}
        >
          {toast.text}
        </div>
      )}
    </Stage>
  );
}

// ── The stage: the builder's world, one column down the middle ────────────

const card: React.CSSProperties = {
  borderRadius: 22,
  padding: "22px 22px 20px",
  background: "rgba(12,12,20,.8)",
  backdropFilter: "blur(18px) saturate(160%)",
  WebkitBackdropFilter: "blur(18px) saturate(160%)",
  border: "1px solid color-mix(in srgb, var(--wb-a) 35%, transparent)",
  boxShadow:
    "0 30px 80px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.04) inset, 0 0 60px color-mix(in srgb, var(--wb-a) 18%, transparent)",
  animation: "wbPop .3s cubic-bezier(.2,1.4,.4,1) both",
};

const kicker: React.CSSProperties = {
  fontSize: 10.5,
  fontWeight: 900,
  letterSpacing: ".18em",
  textTransform: "uppercase",
  color: "var(--wb-a)",
  marginBottom: 4,
};

const pillStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  padding: "8px 13px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,.12)",
  background: "rgba(255,255,255,.05)",
  color: "#fff",
  fontSize: 12.5,
  fontWeight: 800,
  cursor: "pointer",
  fontFamily: "inherit",
  whiteSpace: "nowrap",
};

const chip = (accent: string): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "5px 11px",
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 800,
  color: "#fff",
  background: alpha(accent, 0.16),
  border: `1px solid ${alpha(accent, 0.4)}`,
  maxWidth: "100%",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

function bigButton(accent: string, on: boolean): React.CSSProperties {
  return {
    width: "100%",
    padding: "17px 22px",
    borderRadius: 16,
    border: "none",
    background: on
      ? `linear-gradient(110deg, ${accent} 0%, ${alpha(accent, 0.75)} 40%, #ffffff55 50%, ${alpha(accent, 0.75)} 60%, ${accent} 100%) 0 0 / 200% 100%`
      : "rgba(255,255,255,.06)",
    animation: on ? "cz-shimmer 3.5s linear infinite" : undefined,
    color: on ? "#fff" : "rgba(255,255,255,.4)",
    fontWeight: 900,
    fontSize: 17,
    letterSpacing: "-0.2px",
    cursor: on ? "pointer" : "not-allowed",
    fontFamily: "inherit",
    boxShadow: on ? `0 10px 40px ${alpha(accent, 0.5)}` : "none",
    textShadow: on ? "0 1px 8px rgba(0,0,0,.35)" : "none",
  };
}

/** A line of the card: what's picked, and Change to open the picker under it. */
function Row({
  label,
  summary,
  open,
  onToggle,
  children,
}: {
  label: string;
  summary: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,.07)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ ...labelStyle, marginBottom: 0, minWidth: 104 }}>{label}</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: 1, minWidth: 0 }}>
          {summary}
        </div>
        <button
          type="button"
          className="cz-btn"
          onClick={onToggle}
          aria-expanded={open}
          style={{ ...pillStyle, padding: "6px 12px", fontSize: 12 }}
        >
          {open ? "Done" : "Change"}
        </button>
      </div>
      {open && <div style={{ marginTop: 12 }}>{children}</div>}
    </div>
  );
}

function Stage({
  accent,
  accent2,
  art,
  onClose,
  extra,
  flash,
  children,
}: {
  accent: string;
  accent2: string;
  art?: string;
  onClose: () => void;
  extra?: React.ReactNode;
  flash?: boolean;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // The app underneath doesn't scroll while this is up (as in the builder).
  useEffect(() => {
    const el = document.documentElement;
    el.setAttribute("data-weered-building", "1");
    return () => el.removeAttribute("data-weered-building");
  }, []);
  if (!mounted) return null;
  return createPortal(
    <div
      className="wb-root"
      style={
        {
          "--wb-a": accent,
          "--wb-b": accent2,
          "--wb-base": "#07060d",
          position: "fixed",
          inset: 0,
          top: "var(--wtb-h, 0px)",
          zIndex: 99960,
          overflow: "clip",
          background: "#07060d",
          color: TEXT,
          animation: "wbEnter .5s cubic-bezier(.2,.9,.3,1) both",
        } as React.CSSProperties
      }
    >
      <ComposerStyles />
      <Backdrop art={art} />
      <div
        style={{
          position: "absolute",
          left: 14,
          top: 14,
          zIndex: 3,
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontWeight: 900,
          fontSize: 13,
          letterSpacing: ".04em",
        }}
      >
        <span className="wb-mark" aria-hidden>
          ✦
        </span>
        Builder
      </div>
      <div
        style={{
          position: "absolute",
          right: 14,
          top: 12,
          zIndex: 3,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        {extra}
        <button
          type="button"
          className="cz-btn"
          onClick={onClose}
          aria-label="Close"
          title="Close"
          style={{ ...pillStyle, width: 36, height: 36, padding: 0, justifyContent: "center" }}
        >
          ✕
        </button>
      </div>
      <div
        className="wb-stage"
        style={{ position: "absolute", inset: "60px 0 0", overflow: "auto", zIndex: 1 }}
      >
        <div
          style={{
            width: "min(640px, calc(100% - 24px))",
            margin: "0 auto",
            padding: "10px 0 120px",
          }}
        >
          {children}
        </div>
      </div>
      {flash && <div className="wb-flash" aria-hidden />}
      <style>{BUILDER_CSS + CREATE_CSS}</style>
    </div>,
    document.body,
  );
}

const CREATE_CSS = `
.wb-root .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.wb-root .cz-title::placeholder { color: rgba(255,255,255,.28); -webkit-text-fill-color: rgba(255,255,255,.28); }
`;
