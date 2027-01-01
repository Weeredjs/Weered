// The picture in Home's "Change your drip" card: one small Weered, cut on the
// same slants as the art strip above it, each cut in a colourway of its own.
// The layout carries on across the cuts, a block is on its way from one side to
// the other, and a cut changes colour as the block comes by. Drawn from the
// real colourways (lib/uiPrefs.ts), so it can't show one Weered doesn't have.
// Styles: app/styles/52-home-drip.css.
import React from "react";
import { PALETTES, type NamedPalette } from "../lib/uiPrefs";

/** Each cut's two colourways, left to right. They change one cut at a time, and
 *  all three differ at every step. */
const CUTS: [NamedPalette, NamedPalette][] = [
  ["violet", "ocean"],
  ["ocean", "ember"],
  ["ember", "aurora"],
];

export default function HomeDrip() {
  return (
    <div className="home-drip" aria-hidden>
      {CUTS.map((pair, i) => (
        <span key={i} className="home-drip-cut">
          {pair.map((id) => (
            <SmallWeered key={id} id={id} />
          ))}
        </span>
      ))}
      <em className="home-drip-block" />
    </div>
  );
}

/** The sidebar, Home and the right panel, in one colourway. */
function SmallWeered({ id }: { id: NamedPalette }) {
  const p = PALETTES[id];
  const colours = { "--d-a": p.a, "--d-b": p.b, "--d-c": p.c, "--d-hi": p.hi, "--d-bg": p.bg };
  return (
    <span className="home-drip-skin" style={colours as React.CSSProperties}>
      <span className="home-drip-page">
        <span className="hdp-side">
          <b />
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="hdp-home">
          <b />
          <span>
            <i />
            <i />
          </span>
          <span>
            <i />
            <i />
            <i />
          </span>
        </span>
        <span className="hdp-side is-people">
          <i />
          <i />
          <i />
          <i />
        </span>
      </span>
    </span>
  );
}
