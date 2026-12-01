// The office's window onto the weather (components/office/WeatherWindow.tsx):
// the sky behind every page of the office's own host, the glass in front of
// it, and the office's panels as frosted glass over that. Joined to the office
// skin (components/officeSkinCss.ts) before the corners and type
// (./shapeCss.ts). All of it waits for data-office-window, which the window
// sets only once it has a sky to show.
export const OFFICE_WINDOW_CSS = String.raw`

/* ============ THE WINDOW ============ */
.ofc-window{position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden}
.ofc-window-sky{position:absolute;inset:0;background:linear-gradient(180deg,var(--wx-top) 0%,var(--wx-low) 100%);transition:background 2s ease}
.ofc-window-fx{position:absolute;inset:0;display:block}
/* The glass: a sheen across it, frost at its edges in the deep cold, and the
   room's own dimness, so the office reads in front of a bright day. */
.ofc-window-glass{position:absolute;inset:0;
  background:
    linear-gradient(112deg,transparent 22%,rgba(255,255,255,.045) 34%,rgba(255,255,255,.012) 41%,transparent 48%,transparent 62%,rgba(255,255,255,.03) 70%,transparent 76%),
    radial-gradient(ellipse 75% 70% at 50% 45%,transparent 52%,rgba(226,238,255,calc(var(--wx-frost,0) * .34)) 100%),
    rgba(4,10,22,var(--wx-dim,.4))}

html[data-office-window] body,
html[data-office-window]:not(#o-a):not(#o-b) .weered-shell{background:transparent!important}
/* The office in front of it: frosted glass. */
html[data-office-window]:not(#o-a):not(#o-b) :is(aside.weered-left, aside.weered-right){
  background:linear-gradient(180deg,color-mix(in srgb,var(--o-152f52) 72%,transparent) 0%,color-mix(in srgb,var(--o-122a4a) 80%,transparent) 100%)!important;
  -webkit-backdrop-filter:blur(18px) saturate(1.2);backdrop-filter:blur(18px) saturate(1.2);
}
html[data-office-window]:not(#o-a):not(#o-b) .weered-lobby-body{
  background:color-mix(in srgb,var(--o-0c2140) 70%,transparent)!important;
  -webkit-backdrop-filter:blur(18px) saturate(1.2);backdrop-filter:blur(18px) saturate(1.2);
}

/* "Your window" in the Look menu. */
.ofc-window-pick{margin-top:12px;padding-top:12px;border-top:1px solid color-mix(in srgb,var(--o-c6a15b) 22%,transparent)}
.ofc-window-now{display:flex;flex-direction:column;gap:2px;margin-bottom:9px;font-size:11.5px;color:rgba(163,180,202,.85)}
.ofc-window-now b{font-weight:600;font-size:13px;color:rgba(241,245,250,.96)}
html[data-office-skin] .ofc-window-find{width:100%;padding:7px 10px!important;font-size:12.5px;color:#EEF3F9!important;
  background:var(--o-0c2140)!important;border:1px solid var(--o-1e3a5f)!important;outline:none}
html[data-office-skin] .ofc-window-find:focus{border-color:color-mix(in srgb,var(--o-c6a15b) 60%,transparent)!important}
.ofc-window-found{display:flex;flex-direction:column;gap:3px;margin-top:6px;max-height:190px;overflow:auto}
.ofc-window-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
`;
