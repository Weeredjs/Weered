"use client";

// The lobby builder (James 2026-11-28: "step up the lobby construction
// experience. Make it a full screen overlay, crazy graphics, drag and drop
// modules. Just move shit around the way you want. Color pallets. Full thing.
// Not even rails."). One builder for every lobby: it covers the whole app,
// the lobby's Home is the canvas (components/builder/BuilderCanvas.tsx), and
// every tool is a floating card opened from the dock at the bottom: Blocks,
// Palette, Look, Tabs, Words & rooms, Door, Domain. The draft, undo, redo,
// publish and discard are Design mode's (components/lobby-design/useLobbyDesign).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  newBlock,
  starterBlocks,
  type Block,
  type BlockType,
  type LobbyLayout,
  type TabId,
} from "../../lib/lobbyLayout";
import { PRESET_BY_ID } from "../../lib/lobbyThemePresets";
import { insertAt, moveTo, placeAll, sortReading, tidy, type Placed } from "../../lib/blockGrid";
import type { DesignState } from "../lobby-design/useLobbyDesign";
import { BlocksPalette, LobbyWords, TabsEditor } from "../lobby-design/DesignerPanels";
import { Inspector } from "../lobby-design/DesignerInspector";
import { ThemeDock } from "../lobby-design/DesignerTheme";
import { Confetti, DomainModal } from "../lobby-design/DesignerDomain";
import DescribeBox from "../build/DescribeBox";
import { applyOps, editLobbyByWords } from "../../lib/aiBuild";
import { apiFetch } from "../../lib/apiClient";
import BuilderCanvas from "./BuilderCanvas";
import FloatPanel from "./FloatPanel";
import PalettePod from "./PalettePod";
import type { CanvasProps } from "../lobby-design/LobbyHomeCanvas";
import { FrontDoorTab } from "../../app/lobby/[id]/admin/FrontDoorTab";

type Pod = "blocks" | "palette" | "look" | "tabs" | "words" | "door";

const PODS: { id: Pod; icon: string; name: string }[] = [
  { id: "blocks", icon: "🧱", name: "Blocks" },
  { id: "palette", icon: "🎨", name: "Palette" },
  { id: "look", icon: "✨", name: "Look" },
  { id: "tabs", icon: "🗂", name: "Tabs" },
  { id: "words", icon: "✍️", name: "Words & rooms" },
  { id: "door", icon: "🚪", name: "Door & finding" },
];

export type LobbyBuilderProps = {
  lobbyId: string;
  lobbyName: string;
  description: string;
  accent: string;
  design: DesignState;
  availableTabs: TabId[];
  hasGame: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  domain: { host: string | null; status: string | null };
  onDomainChange: (d: { host: string | null; status: string | null }) => void;
  onPublished: (fields: { name?: string; description?: string }) => void;
  /** Shows a tab of the lobby page once the builder closes. */
  onShowTab?: (t: TabId) => void;
  logoUrl?: string | null;
  /** What the blocks draw with: the same as the lobby's Home tab. */
  canvas: Pick<CanvasProps, "displayFont" | "counts" | "gameEl">;
};

export default function LobbyBuilder(p: LobbyBuilderProps) {
  const { design, accent } = p;
  const d = design.draft;
  const set = design.setDraft;
  const th = d.theme;
  const preset = th.preset ? PRESET_BY_ID[th.preset] : null;
  const a1 = th.accent || accent;
  const a2 = th.accent2 || preset?.swatches?.[1] || a1;
  const base = th.base || "#07060d";

  const [open, setOpen] = useState<Pod[]>([]);
  const [front, setFront] = useState<string>("");
  const [phone, setPhone] = useState(false);
  const [describe, setDescribe] = useState(true);
  // Phones get the phone stack, one card at a time, and Describe closed.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const on = () => setNarrow(mq.matches);
    on();
    if (mq.matches) setDescribe(false);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [domainOpen, setDomainOpen] = useState(false);
  const [name, setName] = useState(p.lobbyName);
  const [desc, setDesc] = useState(p.description);
  const [confetti, setConfetti] = useState(0);
  const [flash, setFlash] = useState(0);
  const [armed, setArmed] = useState(false);
  const draftRef = useRef(d);
  draftRef.current = d;

  useEffect(() => setName(p.lobbyName), [p.lobbyName]);
  useEffect(() => setDesc(p.description), [p.description]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  // The app underneath doesn't scroll while the builder is up.
  useEffect(() => {
    const el = document.documentElement;
    el.setAttribute("data-weered-building", "1");
    return () => el.removeAttribute("data-weered-building");
  }, []);

  // Ctrl+Z / Ctrl+Shift+Z, as everywhere else.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.closest?.("input, textarea, [contenteditable]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) design.redo();
        else design.undo();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [design]);

  const toggle = (id: Pod) => {
    setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : narrow ? [id] : [...o, id]));
    setFront(id);
    if (narrow) p.onSelect(null);
  };

  /** New blocks onto the canvas. The first ones also switch Home on and make
   *  it where the lobby opens, so what was built is what members land on. */
  const withBlocks = (l: LobbyLayout, blocks: Block[]): LobbyLayout => {
    const homeHidden = l.tabs.find((t) => t.id === "home")?.hidden !== false;
    const first = l.blocks.length === 0 && blocks.length > 0;
    return {
      ...l,
      blocks,
      tabs: l.tabs.map((t) => (t.id === "home" ? { ...t, hidden: false } : t)),
      landing: first && (homeHidden || l.landing === "rooms") ? "home" : l.landing,
    };
  };
  const place = (blocks: Placed[]) => set((l) => withBlocks(l, sortReading(blocks) as Block[]));
  const placed = useMemo(() => placeAll(d.blocks), [d.blocks]);

  const addBlock = (type: BlockType) => {
    const b = newBlock(type);
    place(insertAt(placed, b));
    p.onSelect(b.id);
  };

  const selected = d.blocks.find((b) => b.id === p.selectedId) || null;
  const selIndex = selected ? sortReading(placed).findIndex((b) => b.id === selected.id) : -1;

  const pickPreset = (id: string) => {
    const pr = PRESET_BY_ID[id];
    if (!pr) return;
    set((l) => ({
      ...l,
      theme: {
        ...l.theme,
        preset: id,
        accent: pr.accent,
        accent2: undefined,
        base: undefined,
        effect: pr.effect,
        font: pr.font,
      },
    }));
  };

  const publish = async () => {
    const extra: { name?: string; description?: string } = {};
    if (name.trim() && name.trim() !== p.lobbyName) extra.name = name.trim();
    if (desc !== p.description) extra.description = desc;
    const ok = await design.publish(extra);
    if (ok) {
      setConfetti((n) => n + 1);
      setFlash((n) => n + 1);
      p.onPublished(extra);
    }
  };
  const canDiscard = design.dirty || name.trim() !== p.lobbyName || desc !== p.description;
  const tabsShown = d.tabs.filter((t) => p.availableTabs.includes(t.id));

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const status =
    design.saving === "saving"
      ? "Publishing…"
      : design.saving === "saved"
        ? "● Live"
        : design.saving === "error"
          ? "Couldn't publish"
          : design.dirty
            ? "Unpublished changes"
            : "Up to date";

  // Cards open side by side across the top, three to a row, then step down.
  const podStart = (i: number) => {
    const ww = typeof window !== "undefined" ? window.innerWidth : 1200;
    return {
      x: Math.max(12, Math.min(16 + (i % 3) * 360, ww - 380)),
      y: 84 + Math.floor(i / 3) * 48,
    };
  };

  return createPortal(
    <div
      className="wb-root"
      style={
        {
          "--wb-a": a1,
          "--wb-b": a2,
          "--wb-base": base,
          position: "fixed",
          inset: 0,
          top: "var(--wtb-h, 0px)",
          zIndex: 99960,
          // Clip, not hidden: a hidden box can still be scrolled by focus or
          // scrollIntoView, and the art hangs past its edges.
          overflow: "clip",
          background: base,
          color: "rgba(243,244,246,.94)",
          animation: "wbEnter .5s cubic-bezier(.2,.9,.3,1) both",
        } as React.CSSProperties
      }
    >
      <Backdrop art={preset?.art} />

      {/* ── The stage: the lobby's Home, live ─────────────────────────────── */}
      <div
        className="wb-stage"
        style={{
          position: "absolute",
          inset: `${describe ? (narrow ? 170 : 136) : narrow ? 64 : 72}px 0 96px`,
          overflow: "auto",
          zIndex: 1,
          transition: "inset .25s ease",
        }}
      >
        <div
          style={{
            margin: "0 auto",
            width:
              phone && !narrow
                ? 390
                : narrow
                  ? "calc(100% - 24px)"
                  : "min(1180px, calc(100% - 40px))",
            padding: "18px 0 140px",
            transition: "width .35s cubic-bezier(.2,.9,.3,1)",
          }}
        >
          <div
            style={{
              marginBottom: 16,
              display: "flex",
              alignItems: "baseline",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                fontFamily: p.canvas.displayFont,
                fontSize: phone ? 26 : 40,
                fontWeight: 900,
                lineHeight: 1.05,
                letterSpacing: "-.01em",
                // backgroundImage, not the shorthand: re-setting the shorthand on
                // a palette change wipes the text clip and paints a bar.
                backgroundImage: `linear-gradient(90deg, #fff, ${a1}, ${a2})`,
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              {name || p.lobbyId}
            </div>
            {desc && (
              <div style={{ fontSize: 13, opacity: 0.6, maxWidth: 560 }}>{desc.slice(0, 140)}</div>
            )}
          </div>
          <BuilderCanvas
            lobbyId={p.lobbyId}
            layout={d}
            accent={a1}
            displayFont={p.canvas.displayFont}
            counts={p.canvas.counts}
            gameEl={p.canvas.gameEl}
            onNavigate={() => {}}
            selectedId={p.selectedId}
            onSelect={p.onSelect}
            onPlace={place}
            phone={phone || narrow}
          />
        </div>
      </div>

      {/* ── Top islands ───────────────────────────────────────────────────── */}
      <div style={{ ...island, left: 14, top: 14, display: narrow ? "none" : "flex" }}>
        <span className="wb-mark" aria-hidden>
          ✦
        </span>
        <span style={{ fontWeight: 900, letterSpacing: ".04em" }}>Builder</span>
        <span style={{ fontSize: 12, opacity: 0.6, whiteSpace: "nowrap" }}>{status}</span>
      </div>

      <div
        style={{
          ...island,
          ...(narrow
            ? {
                left: 8,
                right: 8,
                top: 10,
                flexWrap: "nowrap",
                padding: "6px 8px",
                justifyContent: "flex-end",
              }
            : { right: 14, top: 14 }),
        }}
      >
        <Round title="Undo (Ctrl+Z)" disabled={!design.canUndo} onClick={design.undo}>
          ↶
        </Round>
        <Round title="Redo (Ctrl+Shift+Z)" disabled={!design.canRedo} onClick={design.redo}>
          ↷
        </Round>
        <Pill
          on={describe}
          onClick={() => setDescribe((v) => !v)}
          title="Say what you want and it changes"
        >
          ✦ Describe
        </Pill>
        {!narrow && (
          <Pill on={phone} onClick={() => setPhone((v) => !v)} title="See it the way phones do">
            {phone ? "🖥 Desktop" : "📱 Phone"}
          </Pill>
        )}
        {!narrow && (
          <Pill
            on={false}
            onClick={() => place(tidy(placed))}
            title="Close the gaps between blocks"
          >
            ⇡ Tidy
          </Pill>
        )}
        {!narrow && (
          <Pill
            on={false}
            onClick={() => setDomainOpen(true)}
            title="Put the lobby on your own domain"
          >
            {p.domain.host ? `🌐 ${p.domain.host}` : "🌐 Domain"}
          </Pill>
        )}
        <button
          type="button"
          disabled={!canDiscard}
          hidden={narrow}
          onClick={() => {
            if (!armed) return setArmed(true);
            setArmed(false);
            design.discard();
            setName(p.lobbyName);
            setDesc(p.description);
            p.onSelect(null);
          }}
          style={{
            ...pill(false),
            ...(armed ? { background: "#dc2626", border: "1px solid #dc2626", color: "#fff" } : {}),
            opacity: canDiscard ? 1 : 0.4,
          }}
        >
          {armed ? "Throw it away?" : "Discard"}
        </button>
        <button
          type="button"
          onClick={publish}
          disabled={design.saving === "saving"}
          className="wb-publish"
          style={{
            padding: "10px 20px",
            borderRadius: 999,
            border: "none",
            background: `linear-gradient(90deg, ${a1}, ${a2})`,
            color: "#0b0b0f",
            fontWeight: 900,
            cursor: "pointer",
            boxShadow: `0 8px 28px ${a1}77`,
          }}
        >
          Publish
        </button>
        <Round
          title="Close the builder (unpublished work stays as a draft)"
          onClick={() => {
            design.setDesigning(false);
            p.onSelect(null);
            // Back on the page, where the building happened.
            if (d.blocks.length) p.onShowTab?.("home");
          }}
        >
          ✕
        </Round>
      </div>

      {describe && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: narrow ? 62 : 76,
            transform: "translateX(-50%)",
            width: "min(640px, calc(100% - 28px))",
            zIndex: 6,
          }}
        >
          <DescribeBox
            kind="edit"
            variant="bar"
            accent={a1}
            placeholder="Describe it: “dark and loud, rules up top, a countdown to Friday 8pm”"
            placeholderAfter="Keep going: bigger rooms, swap the colours, add a welcome…"
            onClose={() => setDescribe(false)}
            onBuild={async (prompt) => {
              const r = await editLobbyByWords(p.lobbyId, prompt, draftRef.current, {
                name,
                description: desc,
              });
              if (!r.ops.length) return { summary: r.summary || "Nothing to change there." };
              const out = applyOps(draftRef.current, r.ops);
              const was = { name, desc };
              set(() => out.layout);
              if (out.rename.name) setName(out.rename.name);
              if (out.rename.description !== undefined) setDesc(out.rename.description);
              return {
                summary: r.summary || "Done.",
                undo: () => {
                  design.undo();
                  setName(was.name);
                  setDesc(was.desc);
                },
              };
            }}
          />
        </div>
      )}

      {/* ── Floating cards ────────────────────────────────────────────────── */}
      {open.includes("blocks") && (
        <FloatPanel
          sheet={narrow}
          id="blocks"
          title="Blocks"
          icon="🧱"
          accent={a1}
          start={podStart(0)}
          width={320}
          onClose={() => toggle("blocks")}
          z={front === "blocks" ? 9 : 4}
          onFront={() => setFront("blocks")}
        >
          <div style={{ fontSize: 12, opacity: 0.6, margin: "8px 0 2px" }}>
            Drag one onto the canvas, or click to drop it at the bottom.
          </div>
          <BlocksPalette
            accent={a1}
            onAdd={addBlock}
            hasBlocks={d.blocks.length > 0}
            onStarter={() =>
              set((l) => withBlocks(l, sortReading(placeAll(starterBlocks(p.hasGame))) as Block[]))
            }
          />
        </FloatPanel>
      )}
      {open.includes("palette") && (
        <FloatPanel
          sheet={narrow}
          id="palette"
          title="Palette"
          icon="🎨"
          accent={a1}
          start={podStart(1)}
          onClose={() => toggle("palette")}
          z={front === "palette" ? 9 : 4}
          onFront={() => setFront("palette")}
        >
          <PalettePod layout={d} set={set} accent={a1} />
        </FloatPanel>
      )}
      {open.includes("look") && (
        <FloatPanel
          sheet={narrow}
          id="look"
          title="Look"
          icon="✨"
          accent={a1}
          start={podStart(2)}
          width={420}
          onClose={() => toggle("look")}
          z={front === "look" ? 9 : 4}
          onFront={() => setFront("look")}
        >
          <ThemeDock
            embedded
            accent={a1}
            layout={d}
            logoUrl={p.logoUrl}
            set={set}
            onPreset={pickPreset}
            onClose={() => toggle("look")}
          />
        </FloatPanel>
      )}
      {open.includes("tabs") && (
        <FloatPanel
          sheet={narrow}
          id="tabs"
          title="Tabs"
          icon="🗂"
          accent={a1}
          start={podStart(3)}
          onClose={() => toggle("tabs")}
          z={front === "tabs" ? 9 : 4}
          onFront={() => setFront("tabs")}
        >
          <TabsEditor
            accent={a1}
            layout={d}
            tabs={tabsShown}
            onMove={(from, to) => {
              const a = d.tabs.findIndex((t) => t.id === tabsShown[from].id);
              const b = d.tabs.findIndex((t) => t.id === tabsShown[to].id);
              set((l) => {
                const tabs = [...l.tabs];
                const [t] = tabs.splice(a, 1);
                tabs.splice(b, 0, t);
                return { ...l, tabs };
              });
            }}
            onPatch={(id, patch) =>
              set((l) => ({
                ...l,
                tabs: l.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
              }))
            }
            onLanding={(id) =>
              set((l) => ({
                ...l,
                landing: id,
                tabs: l.tabs.map((t) => (t.id === id ? { ...t, hidden: false } : t)),
              }))
            }
            onHero={(h) => set((l) => ({ ...l, hero: h }))}
            onCards={(c) => set((l) => ({ ...l, cards: c === "m" ? undefined : c }))}
            onShow={() => {}}
          />
        </FloatPanel>
      )}
      {open.includes("words") && (
        <FloatPanel
          sheet={narrow}
          id="words"
          title="Words & rooms"
          icon="✍️"
          accent={a1}
          start={podStart(4)}
          onClose={() => toggle("words")}
          z={front === "words" ? 9 : 4}
          onFront={() => setFront("words")}
        >
          <LobbyWords
            accent={a1}
            lobbyId={p.lobbyId}
            name={name}
            desc={desc}
            onName={setName}
            onDesc={setDesc}
            roomOrder={d.roomOrder}
            onRoomOrder={(ids) => set((l) => ({ ...l, roomOrder: ids }))}
          />
        </FloatPanel>
      )}
      {open.includes("door") && (
        <FloatPanel
          sheet={narrow}
          id="door"
          title="Door & finding"
          icon="🚪"
          accent={a1}
          start={podStart(5)}
          width={440}
          onClose={() => toggle("door")}
          z={front === "door" ? 9 : 4}
          onFront={() => setFront("door")}
        >
          <DoorPod lobbyId={p.lobbyId} />
        </FloatPanel>
      )}

      {selected && (
        <FloatPanel
          sheet={narrow}
          id="inspector"
          title={selected.type === "custom" ? "Your block" : "Block"}
          icon="◆"
          accent={a1}
          start={{ x: (typeof window !== "undefined" ? window.innerWidth : 1200) - 360, y: 84 }}
          onClose={() => p.onSelect(null)}
          z={front === "inspector" ? 9 : 5}
          onFront={() => setFront("inspector")}
        >
          <Inspector
            inCard
            lobbyId={p.lobbyId}
            accent={a1}
            block={selected}
            index={selIndex}
            count={placed.length}
            onPatch={(fn) =>
              set((l) => ({
                ...l,
                blocks: l.blocks.map((b) => (b.id === selected.id ? fn(b) : b)),
              }))
            }
            onMove={(dir) => {
              const order = sortReading(placed);
              const i = order.findIndex((b) => b.id === selected.id);
              const me = order[i];
              const other = order[i + dir];
              if (!me || !other) return;
              // Earlier: take the spot of the one before. Later: the one after takes mine.
              place(
                dir < 0
                  ? moveTo(placed, me.id, other.x, other.y)
                  : moveTo(placed, other.id, me.x, me.y),
              );
            }}
            onDuplicate={() => {
              const me = placed.find((b) => b.id === selected.id);
              const copy = {
                ...newBlock(selected.type),
                size: selected.size,
                props: { ...selected.props },
              };
              place(insertAt(placed, copy, me?.x, me ? me.y + me.h : undefined));
              p.onSelect(copy.id);
            }}
            onRemove={() => {
              place(placed.filter((b) => b.id !== selected.id));
              p.onSelect(null);
            }}
            onClose={() => p.onSelect(null)}
          />
        </FloatPanel>
      )}

      {/* ── The dock ──────────────────────────────────────────────────────── */}
      <nav
        aria-label="Builder tools"
        className="wb-dock"
        style={{
          position: "absolute",
          left: "50%",
          bottom: 18,
          transform: "translateX(-50%)",
          zIndex: 8,
          display: "flex",
          gap: 6,
          padding: 8,
          borderRadius: 22,
          background: "rgba(10,10,18,.72)",
          backdropFilter: "blur(18px) saturate(160%)",
          border: "1px solid rgba(255,255,255,.1)",
          boxShadow: `0 20px 60px rgba(0,0,0,.55), 0 0 40px ${a1}33`,
          maxWidth: "calc(100vw - 20px)",
          overflowX: "auto",
        }}
      >
        {PODS.map((pod) => {
          const on = open.includes(pod.id);
          return (
            <button
              key={pod.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(pod.id)}
              className="wb-pod"
              style={{
                display: "grid",
                justifyItems: "center",
                gap: 3,
                minWidth: 74,
                padding: "8px 10px 7px",
                borderRadius: 15,
                border: `1px solid ${on ? a1 : "transparent"}`,
                background: on ? `linear-gradient(180deg, ${a1}44, ${a2}22)` : "transparent",
                color: "#fff",
                cursor: "pointer",
                boxShadow: on ? `0 0 24px ${a1}55` : "none",
              }}
            >
              <span style={{ fontSize: 20, lineHeight: 1 }}>{pod.icon}</span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  letterSpacing: ".03em",
                  whiteSpace: "nowrap",
                  opacity: on ? 1 : 0.75,
                }}
              >
                {pod.name}
              </span>
            </button>
          );
        })}
      </nav>

      {domainOpen && (
        <DomainModal
          lobbyId={p.lobbyId}
          accent={a1}
          domain={p.domain}
          onChange={p.onDomainChange}
          onClose={() => setDomainOpen(false)}
        />
      )}
      {confetti > 0 && <Confetti key={confetti} accent={a1} />}
      {flash > 0 && <div key={flash} className="wb-flash" aria-hidden />}
      <style>{BUILDER_CSS}</style>
    </div>,
    document.body,
  );
}

/** Admin's Front door tab (with Who can find it at the top), in a card. */
function DoorPod({ lobbyId }: { lobbyId: string }) {
  const [data, setData] = useState<any>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let dead = false;
    apiFetch(`/lobbies/${encodeURIComponent(lobbyId)}/admin`)
      .then((j: any) => !dead && setData(j?.lobby || null))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [lobbyId, n]);
  if (!data) return <div style={{ padding: 16, opacity: 0.6 }}>Opening the door…</div>;
  return (
    <div style={{ paddingTop: 10 }}>
      <FrontDoorTab lobby={data} onRefresh={() => setN((x) => x + 1)} />
    </div>
  );
}

/** The art behind everything: the preset's own, then light that moves. */
function Backdrop({ art }: { art?: string }) {
  return (
    <div
      aria-hidden
      style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", overflow: "clip" }}
    >
      {art && <div style={{ position: "absolute", inset: 0, background: art, opacity: 0.55 }} />}
      <div className="wb-aurora wb-aurora-1" />
      <div className="wb-aurora wb-aurora-2" />
      <div className="wb-aurora wb-aurora-3" />
      <div className="wb-floor" />
      <div className="wb-sweep" />
      <div className="wb-stars" />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,.45) 100%)",
        }}
      />
    </div>
  );
}

const island: React.CSSProperties = {
  position: "absolute",
  zIndex: 7,
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "7px 8px 7px 14px",
  borderRadius: 999,
  background: "rgba(10,10,18,.72)",
  backdropFilter: "blur(18px) saturate(160%)",
  border: "1px solid rgba(255,255,255,.1)",
  boxShadow: "0 14px 40px rgba(0,0,0,.45)",
  maxWidth: "calc(100vw - 28px)",
  flexWrap: "wrap",
};

const pill = (on: boolean): React.CSSProperties => ({
  padding: "8px 12px",
  borderRadius: 999,
  border: `1px solid ${on ? "var(--wb-a)" : "rgba(255,255,255,.12)"}`,
  background: on ? "color-mix(in srgb, var(--wb-a) 22%, transparent)" : "rgba(255,255,255,.04)",
  color: "#fff",
  fontSize: 12,
  fontWeight: 800,
  cursor: "pointer",
  whiteSpace: "nowrap",
});

function Pill({
  on,
  onClick,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-pressed={on} title={title} onClick={onClick} style={pill(on)}>
      {children}
    </button>
  );
}

function Round({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 34,
        height: 34,
        borderRadius: 999,
        border: "1px solid rgba(255,255,255,.12)",
        background: "rgba(255,255,255,.05)",
        color: "#fff",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.35 : 1,
        fontSize: 15,
      }}
    >
      {children}
    </button>
  );
}

const BUILDER_CSS = `
html[data-weered-building], html[data-weered-building] body { overflow: hidden !important; }
@keyframes wbEnter { from { opacity: 0; transform: scale(1.03); filter: blur(6px) } to { opacity: 1; transform: none; filter: none } }
@keyframes wbPop { from { opacity: 0; transform: translateY(10px) scale(.96) } to { opacity: 1; transform: none } }
@keyframes wbDrift1 { 0%,100% { transform: translate(-10%, -8%) scale(1) } 50% { transform: translate(12%, 6%) scale(1.25) } }
@keyframes wbDrift2 { 0%,100% { transform: translate(8%, 10%) scale(1.1) } 50% { transform: translate(-14%, -4%) scale(.9) } }
@keyframes wbDrift3 { 0%,100% { transform: translate(0, 0) rotate(0deg) } 50% { transform: translate(-6%, 8%) rotate(25deg) } }
@keyframes wbFloor { from { background-position: 0 0, 0 0 } to { background-position: 0 64px, 0 0 } }
@keyframes wbTwinkle { 0%,100% { opacity: .35 } 50% { opacity: .9 } }
@keyframes wbSpin { to { transform: rotate(360deg) } }
@keyframes wbFlash { 0% { opacity: .0 } 12% { opacity: .55 } 100% { opacity: 0 } }
.wb-aurora { position: absolute; width: 70vmax; height: 70vmax; border-radius: 50%; filter: blur(70px); opacity: .7; mix-blend-mode: screen; }
.wb-aurora-1 { left: -15vmax; top: -25vmax; background: radial-gradient(circle, var(--wb-a) 0%, transparent 65%); animation: wbDrift1 22s ease-in-out infinite; }
.wb-aurora-2 { right: -20vmax; bottom: -30vmax; background: radial-gradient(circle, var(--wb-b) 0%, transparent 65%); animation: wbDrift2 28s ease-in-out infinite; }
.wb-aurora-3 { left: 30vw; top: 20vh; width: 45vmax; height: 45vmax; background: conic-gradient(from 0deg, var(--wb-a), var(--wb-b), transparent, var(--wb-a)); opacity: .3; animation: wbDrift3 34s ease-in-out infinite; }
.wb-sweep { position: absolute; inset: -20%; background: linear-gradient(115deg, transparent 42%, color-mix(in srgb, var(--wb-a) 22%, transparent) 50%, transparent 58%); animation: wbSweep 9s ease-in-out infinite; mix-blend-mode: screen; }
@keyframes wbSweep { 0% { transform: translateX(-40%) } 60%,100% { transform: translateX(40%) } }
.wb-floor { position: absolute; left: -50%; right: -50%; bottom: -10%; height: 55%; transform: perspective(420px) rotateX(62deg); transform-origin: 50% 100%;
  background-image: linear-gradient(color-mix(in srgb, var(--wb-a) 45%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--wb-b) 35%, transparent) 1px, transparent 1px);
  background-size: 100% 64px, 64px 100%; opacity: .55; animation: wbFloor 3.2s linear infinite;
  mask-image: linear-gradient(transparent, #000 70%); -webkit-mask-image: linear-gradient(transparent, #000 70%); }
.wb-stars { position: absolute; inset: 0; background-image:
  radial-gradient(1.5px 1.5px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 72% 12%, #fff, transparent),
  radial-gradient(1.5px 1.5px at 38% 64%, #fff, transparent), radial-gradient(1px 1px at 88% 48%, #fff, transparent),
  radial-gradient(1px 1px at 22% 82%, #fff, transparent), radial-gradient(1.5px 1.5px at 58% 34%, #fff, transparent),
  radial-gradient(1px 1px at 8% 52%, #fff, transparent), radial-gradient(1px 1px at 94% 86%, #fff, transparent);
  animation: wbTwinkle 5s ease-in-out infinite; }
.wb-mark { display: inline-block; color: var(--wb-a); font-size: 17px; animation: wbSpin 8s linear infinite; text-shadow: 0 0 12px var(--wb-a); }
.wb-pod { transition: transform .15s, background .2s, box-shadow .2s; }
.wb-pod:hover { transform: translateY(-3px) scale(1.04); }
.wb-block:hover { box-shadow: 0 0 0 1px var(--wb-a), 0 0 34px color-mix(in srgb, var(--wb-a) 35%, transparent) !important; }
.wb-block:focus-visible { outline: 2px solid var(--wb-a); outline-offset: 3px; }
.wb-canvas.is-dragging .wb-block:not(:hover) { filter: saturate(.85); }
.wb-publish { transition: transform .15s, box-shadow .2s; }
.wb-publish:hover { transform: translateY(-1px) scale(1.03); }
.wb-flash { position: absolute; inset: 0; z-index: 50; pointer-events: none; background: radial-gradient(circle at 50% 60%, var(--wb-a), transparent 60%); animation: wbFlash 1.1s ease-out both; }
.wb-stage::-webkit-scrollbar { width: 10px } .wb-stage::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--wb-a) 40%, transparent); border-radius: 10px }
@media (prefers-reduced-motion: reduce) {
  .wb-aurora, .wb-floor, .wb-stars, .wb-mark, .wb-sweep { animation: none !important; }
}
@media (max-width: 700px) {
  .wb-pod { min-width: 58px !important; }
}
`;
