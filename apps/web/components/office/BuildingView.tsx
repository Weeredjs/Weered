"use client";

// The building: a tower on Halifax harbour, in three dimensions. Where motion
// is turned off, or there is no graphics card to draw it, it is the drawing it
// was (./BuildingFlat.tsx). The scene is a large download, so it is only
// fetched when the building is opened.

import React, { useCallback, useEffect, useState } from "react";
import { useMotionOff } from "@/lib/motion";
import BuildingFlat from "./BuildingFlat";

type Scene = typeof import("./building/Building3D").default;

export default function BuildingView({
  className = "",
  whole = false,
}: {
  className?: string;
  /** Opened in a window of its own, not a panel on the page. */
  whole?: boolean;
}) {
  const still = useMotionOff();
  const [ready, setReady] = useState(false);
  const [Scene, setScene] = useState<Scene | null>(null);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  // The motion switches are read after the first draw: nothing is fetched before.
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (!ready || still) return;
    let live = true;
    import("./building/Building3D").then(
      (m) => live && setScene(() => m.default),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [ready, still]);

  if (still || failed) return <BuildingFlat className={className} />;
  if (Scene) return <Scene className={className} whole={whole} onFail={fail} />;
  return (
    <section className={`ofc-card ofc-b3 ${className}`} aria-label="The building" aria-busy="true">
      <div className="ofc-head">
        <span className="ofc-title">The building</span>
      </div>
      <div className="ofc-building" />
    </section>
  );
}
