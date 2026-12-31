"use client";

// "Your window", in the building bar's Look menu: what the window looks out on
// (components/office/WeatherWindow.tsx), a city to put it in, the browser's own
// location if a member would rather, and a switch to draw the blind.
// Kept in this browser (lib/officeWindow.ts).
import { useEffect, useMemo, useState } from "react";
import type { OfficeCity } from "@/lib/officeCities";
import {
  cityPlace,
  fetchSky,
  keepWindow,
  locateMe,
  readWindow,
  windowPlace,
  type Sky,
  type WindowPrefs,
} from "@/lib/officeWindow";

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function WindowPicker() {
  const [prefs, setPrefs] = useState<WindowPrefs>({ place: null, off: false });
  const [sky, setSky] = useState<Sky | null>(null);
  const [q, setQ] = useState("");
  const [cities, setCities] = useState<OfficeCity[] | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const p = readWindow();
    setPrefs(p);
    void fetchSky(windowPlace(p)).then(setSky);
  }, []);

  useEffect(() => {
    if (!q || cities) return;
    void import("@/lib/officeCities").then((m) => setCities(m.OFFICE_CITIES));
  }, [q, cities]);

  const found = useMemo(() => {
    const n = fold(q.trim());
    if (!n || !cities) return [];
    const starts = cities.filter((c) => fold(c[0]).startsWith(n));
    const has = cities.filter((c) => !fold(c[0]).startsWith(n) && fold(c[0]).includes(n));
    return [...starts, ...has].slice(0, 6);
  }, [q, cities]);

  const save = (next: WindowPrefs) => {
    setPrefs(next);
    keepWindow(next);
    setSky(null);
    if (!next.off) void fetchSky(windowPlace(next)).then(setSky);
  };

  const here = windowPlace(prefs);
  const reading = sky
    ? [sky.place, sky.tempC != null ? `${Math.round(sky.tempC)}°` : "", sky.condition]
        .filter(Boolean)
        .join(" · ")
    : prefs.off
      ? "The blind is down."
      : "Looking outside…";

  return (
    <div className="ofc-window-pick">
      <div className="ofc-menu-title">Your window</div>
      <div className="ofc-window-now">
        <span>
          {prefs.place
            ? prefs.place.mine
              ? "Where you are"
              : here.name
            : `${here.name}, by your time zone`}
        </span>
        <b>{reading}</b>
      </div>
      <input
        className="ofc-window-find"
        type="search"
        placeholder="Put it in another city"
        aria-label="Find a city"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {found.length > 0 && (
        <div className="ofc-window-found" role="listbox" aria-label="Cities">
          {found.map((c) => (
            <button
              key={`${c[0]}-${c[1]}`}
              type="button"
              role="option"
              aria-selected={false}
              className="ofc-menu-item"
              onClick={() => {
                setQ("");
                save({ place: cityPlace(c), off: false });
              }}
            >
              {c[0]}, {c[1]}
            </button>
          ))}
        </div>
      )}
      <div className="ofc-window-acts">
        <button
          type="button"
          className="ofc-chip"
          onClick={() => {
            setNote("");
            locateMe().then(
              (p) => save({ place: p, off: false }),
              (e: Error) => setNote(e.message),
            );
          }}
        >
          Use my location
        </button>
        {prefs.place && (
          <button
            type="button"
            className="ofc-chip"
            onClick={() => save({ place: null, off: prefs.off })}
          >
            By time zone
          </button>
        )}
        <button
          type="button"
          className={`ofc-chip${prefs.off ? "" : " is-on"}`}
          aria-pressed={!prefs.off}
          onClick={() => save({ ...prefs, off: !prefs.off })}
        >
          {prefs.off ? "Open the window" : "Window open"}
        </button>
      </div>
      <div className="ofc-menu-note">
        {note ||
          "Kept in this browser. Only your area, to about 50 km, is used to read Environment Canada's weather."}
      </div>
    </div>
  );
}
