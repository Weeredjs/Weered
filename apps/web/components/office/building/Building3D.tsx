"use client";

// The page's side of the building's scene (./scene.ts): what the floors are and
// who is on them, the card for the floor under the pointer, going in, the hour
// and the weather, and the same floors as a list for the keyboard.
//
// Everything lit in the tower is so: a room is lit when someone is in it, and
// each figure in a window is a person who is there. The sky, the sun and moon
// and the weather are Halifax's own unless the visitor plays with them.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useNewsFeed } from "@/components/news/feedStore";
import { guestLobbyId } from "@/lib/guestSession";
import {
  founderDoor,
  goToFloor,
  onReplyAll,
  tierLabel,
  type OfficeFloor,
} from "@/lib/officeFloors";
import { fetchSky, HALIFAX, type Sky } from "@/lib/officeWindow";
import { throughResizer } from "@/lib/sizedImage";
import { useFloors } from "../useOffice";
import { clockWords } from "./halifaxSky";
import { BuildingScene, FAIR, TOP, VACANT, type Conditions } from "./scene";
import type { TowerFloor } from "./tower";
import { OWNER } from "@/lib/owner";

const WEATHERS: { id: string; label: string; sky: Conditions | null }[] = [
  { id: "now", label: "Halifax now", sky: null },
  { id: "clear", label: "Clear", sky: { ...FAIR, cloud: 0.12 } },
  {
    id: "snow",
    label: "Snow",
    sky: { ...FAIR, cloud: 0.75, precip: "snow", amount: 0.9, fog: 0.15 },
  },
  {
    id: "rain",
    label: "Rain",
    sky: { ...FAIR, cloud: 0.85, precip: "rain", amount: 0.7, windKmh: 28 },
  },
  {
    id: "storm",
    label: "Storm",
    sky: { ...FAIR, cloud: 1, precip: "rain", amount: 1, windKmh: 60, thunder: true, fog: 0.1 },
  },
  { id: "fog", label: "Fog", sky: { ...FAIR, cloud: 0.8, fog: 1, windKmh: 6 } },
];

/** A picture the scene may draw with: from this site, or through its resizer. */
function signLogo(src: string | null): string {
  const url = throughResizer(src || "", 128);
  return url.startsWith("/") ? url : "";
}

/** A floor's hall and then its rooms, as counts. */
function roomsOf(f: OfficeFloor, here: number): number[] {
  const rooms = (f.roomList || []).map((r) => r.here);
  return [Math.max(0, here - rooms.reduce((a, b) => a + b, 0)), ...rooms];
}

type Tip = { id: string; x: number; y: number; touch: boolean };

export default function Building3D({
  className = "",
  whole = false,
  onFail,
}: {
  className?: string;
  whole?: boolean;
  onFail: () => void;
}) {
  const floors = useFloors();
  const here = guestLobbyId(usePathname() || "");
  const feed = useNewsFeed("benefits");
  const [tip, setTip] = useState<Tip | null>(null);
  const [going, setGoing] = useState("");
  const [err, setErr] = useState("");
  const [hour, setHour] = useState(12);
  const [picked, setPicked] = useState<number | null>(null);
  const [weather, setWeather] = useState("now");
  const [real, setReal] = useState<Sky | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const scene = useRef<BuildingScene | null>(null);
  const [up, setUp] = useState(false);

  const ra = !!floors && onReplyAll();
  const founder = floors ? founderDoor() : null;
  // The visitor is on their own floor, whatever the last read of it said.
  const hereOn = useCallback(
    (f: OfficeFloor) => (f.id === here ? Math.max(f.here, 1) : f.here),
    [here],
  );
  const people = (floors || []).reduce((n, f) => n + hereOn(f), 0);

  const press = useRef<(id: string, touch: boolean) => void>(() => {});
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // Its own canvas each time: closing a scene gives its graphics context up
    // for good, and a canvas never gets a second one.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    box.prepend(canvas);
    const replyAll = onReplyAll();
    let made: BuildingScene;
    try {
      made = new BuildingScene(canvas, box, {
        font: getComputedStyle(box).fontFamily || "sans-serif",
        words: {
          sign: replyAll ? "REPLY ALL" : "",
          topName: OWNER,
          topLine: replyAll ? "Founder of Reply All" : "The Review Room",
        },
        whole,
        onHover: (id, x, y) => setTip(id ? { id, x, y, touch: false } : null),
        onPick: (id, touch) => press.current(id, touch),
        onLost: onFail,
      });
    } catch {
      canvas.remove();
      onFail();
      return;
    }
    made.onHour = setHour;
    scene.current = made;
    setUp(true);
    return () => {
      scene.current = null;
      setUp(false);
      made.dispose();
      canvas.remove();
    };
  }, [whole, onFail]);

  const tower = useMemo<TowerFloor[]>(
    () =>
      (floors || []).map((f) => {
        const n = hereOn(f);
        return {
          id: f.id,
          name: f.name,
          accent: f.accentColor,
          logo: signLogo(f.logoUrl),
          commons: f.kind === "commons",
          demo: f.demo,
          rooms: roomsOf(f, n),
          here: n,
          current: f.id === here,
        };
      }),
    [floors, here, hereOn],
  );
  useEffect(() => {
    if (up) scene.current?.setFloors(tower);
  }, [up, tower]);

  // Someone walks in: a wave of light goes up the tower.
  const before = useRef(0);
  useEffect(() => {
    if (before.current && people > before.current) scene.current?.cheer();
    before.current = people;
  }, [people]);

  useEffect(() => {
    if (!up || !feed) return;
    scene.current?.setHeadlines(
      feed.stories.slice(0, 6).map((s) => ({ text: s.title, href: s.links[0] })),
    );
  }, [up, feed]);

  useEffect(() => {
    let live = true;
    const load = () =>
      void fetchSky(HALIFAX).then((s) => {
        if (live && s) setReal(s);
      });
    load();
    const every = window.setInterval(load, 10 * 60_000);
    return () => {
      live = false;
      window.clearInterval(every);
    };
  }, []);
  useEffect(() => {
    if (!up) return;
    scene.current?.setSky(WEATHERS.find((w) => w.id === weather)?.sky || real || FAIR);
  }, [up, weather, real]);

  const go = async (id: string) => {
    const s = scene.current;
    if (!s || going) return;
    setErr("");
    if (id === "@blimp") {
      const href = s.headline();
      if (/^https?:/.test(href)) window.open(href, "_blank", "noopener");
      return;
    }
    if (id === VACANT) {
      window.open(ra ? "/firm" : "/book", "_blank", "noopener");
      return;
    }
    if (id === here || (id === TOP && !founder)) return s.cheer();
    setGoing(id);
    setTip(null);
    await s.enter(id);
    if (id === TOP) {
      window.location.assign(founder as string);
      return;
    }
    const problem = await goToFloor(id);
    if (problem) {
      s.leave();
      setGoing("");
      setErr(problem);
    }
  };
  press.current = (id, touch) => {
    if (!id) return setTip(null);
    // A finger has no hover: the first press shows the floor, its card goes in.
    if (touch) {
      scene.current?.point(id);
      setTip({ id, x: 0, y: 0, touch: true });
    } else void go(id);
  };

  const about = (id: string) => {
    const f = (floors || []).find((x) => x.id === id);
    if (f) {
      const n = hereOn(f);
      const busy = (f.roomList || []).filter((r) => r.here > 0);
      return {
        name: f.name,
        kind: `${tierLabel(f)}${f.demo ? " · demo, a made-up firm" : ""}`,
        line: f.description || "",
        who: [
          n === 0 ? "Nobody in right now" : n === 1 ? "1 person in" : `${n} people in`,
          ...busy.map((r) => `${r.name}: ${r.here}`),
        ].join(" · "),
        lit: n > 0,
        act: f.id === here ? "" : "Go in",
        note: f.id === here ? "You're here" : "",
      };
    }
    if (id === VACANT)
      return {
        name: "Your firm's suite",
        kind: "Vacant",
        line: "This storey is waiting for the next firm.",
        who: "",
        lit: false,
        act: "Ask for it",
        note: "",
      };
    if (id === TOP)
      return {
        name: OWNER,
        kind: ra ? "Founder of Reply All" : "The Review Room",
        line: "",
        who: "",
        lit: false,
        act: founder ? "Go in" : "",
        note: "",
      };
    return {
      name: "In the news",
      kind: "Benefits",
      line: "Today's headlines, as they go by.",
      who: "",
      lit: false,
      act: "Read this one",
      note: "",
    };
  };

  const card = tip && !going ? about(tip.id) : null;
  // Beside the pointer, inside the picture. A finger's card sits at the foot.
  const place = (): React.CSSProperties => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!tip || tip.touch || !r) return {};
    const zoom = r.width / (boxRef.current?.clientWidth || r.width) || 1;
    const x = (tip.x - r.left) / zoom;
    const y = (tip.y - r.top) / zoom;
    const w = r.width / zoom;
    const h = r.height / zoom;
    return {
      left: x + 290 > w ? Math.max(8, x - 286) : x + 22,
      top: Math.max(8, Math.min(h - 150, y - 30)),
    };
  };

  const list = [
    TOP,
    VACANT,
    ...tower
      .filter((f) => !f.commons)
      .map((f) => f.id)
      .reverse(),
    ...tower.filter((f) => f.commons).map((f) => f.id),
  ];
  const now = weather === "now" && real;
  const deg =
    real?.tempC === null || real?.tempC === undefined ? "" : `, ${Math.round(real.tempC)}°`;

  return (
    <section
      className={`ofc-card ofc-b3 ${whole ? "is-whole" : ""} ${className}`}
      aria-label="The building"
    >
      <div className="ofc-head">
        <span className="ofc-title">The building</span>
        <div className="ofc-head-right">
          {people > 0 && <span className="ofc-live" aria-hidden />}
          <span className="ofc-kicker">
            {floors === null
              ? "Reading the board"
              : people === 1
                ? "1 person in"
                : `${people} people in`}
          </span>
        </div>
      </div>
      <div className="ofc-building" ref={boxRef}>
        <ul className="ofc-b3-list" aria-label="Floors, from the top">
          {list.map((id) => {
            const a = about(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  onFocus={() => {
                    scene.current?.point(id);
                    setTip({ id, x: 0, y: 0, touch: true });
                  }}
                  onBlur={() => {
                    scene.current?.point("");
                    setTip(null);
                  }}
                  onClick={() => void go(id)}
                >
                  {a.name}
                  <small>{[a.kind, a.note || a.who].filter(Boolean).join(" · ")}</small>
                </button>
              </li>
            );
          })}
        </ul>
        {card && (
          <div className={`ofc-b3-tip${tip?.touch ? " is-touch" : ""}`} style={place()}>
            <b>{card.name}</b>
            <i>{card.kind}</i>
            {card.line && <p>{card.line}</p>}
            {card.who && <span className={card.lit ? "is-lit" : ""}>{card.who}</span>}
            {card.note && <em>{card.note}</em>}
            {card.act &&
              (tip?.touch ? (
                <button type="button" onClick={() => void go(tip.id)}>
                  {card.act}
                </button>
              ) : (
                <em>{card.act} →</em>
              ))}
          </div>
        )}
        {whole && (
          <div className="ofc-b3-hud">
            <label className="ofc-b3-time">
              <span>{clockWords(hour)}</span>
              <input
                type="range"
                min={0}
                max={23.95}
                step={0.05}
                value={picked ?? hour}
                aria-label="Time of day"
                aria-valuetext={clockWords(picked ?? hour)}
                onChange={(e) => {
                  const h = Number(e.target.value);
                  setPicked(h);
                  scene.current?.setHour(h, true);
                }}
              />
            </label>
            <button
              type="button"
              disabled={picked === null}
              onClick={() => {
                setPicked(null);
                scene.current?.setHour(null);
              }}
            >
              Now
            </button>
            <select
              aria-label="Weather"
              value={weather}
              onChange={(e) => setWeather(e.target.value)}
            >
              {WEATHERS.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.id === "now" && real
                    ? `${w.label}: ${real.condition || "fair"}${deg}`
                    : w.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="is-fire"
              onClick={() => {
                // They need the dark: the sky goes to night for the show if it isn't.
                if (hour > 6.5 && hour < 18.5) {
                  setPicked(21.5);
                  scene.current?.setHour(21.5);
                }
                scene.current?.fireworks();
              }}
            >
              Fireworks
            </button>
          </div>
        )}
        <div className={`ofc-b3-veil${going ? " is-on" : ""}`} aria-hidden="true" />
      </div>
      <div className="ofc-foot">
        {err ? (
          <span role="alert" style={{ color: "#E9A39E" }}>
            {err}
          </span>
        ) : (
          <>
            A lit window in the tower is a room with someone in it.{" "}
            {whole ? "Press a floor to go in, drag to look around." : "Press a floor to go in."}
            {tower.some((s) => s.demo) ? " Demo suites are made-up firms." : ""}
            {now ? " Weather: Environment Canada." : ""}
          </>
        )}
      </div>
    </section>
  );
}
