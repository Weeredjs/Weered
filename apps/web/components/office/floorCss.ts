// The landing floor's own styles: the wire, the news board, the insurer desk,
// the renewal tools and the live building. Joined to the end of the office skin
// (components/officeSkinCss.ts), so they sit after its general rules for
// inputs, links and buttons. Every class starts "ofc-".
//
// The finish is the office's: ink navy panels with a gold hairline let in
// along the top edge, serif for names and figures, small caps for labels.

export const OFFICE_FLOOR_CSS = `
/* ============ THE LANDING FLOOR ============ */
/* The floor is laid out by the room it has, not by the screen: with a rail
   open there is less of it, and the board steps down the same way it does on
   a smaller screen. The hall measures the floor and names its width on it
   (data-w: xl, lg, md, sm, xs, phone; components/LobbyHall.tsx). */
/* The frame's foot is as wide as its sides (2026-12-26): the tighter
   spacings already pad the frame, and the page's own padding doubled it. */
@media (min-width:1100px){
  html[data-pro-host] .weered-shell > .weered-center{padding-bottom:12px}
  html[data-pro-host]:is([data-weered-density="compact"],[data-weered-density="dense"]) .weered-shell > .weered-center{padding-bottom:0}
}
/* The wrapper takes the page's sizing; the floor fills it. */
.ofc-floor-wrap{display:flex;min-width:0;min-height:0}
.ofc-floor{flex:1 1 0%;display:flex;gap:14px;align-items:stretch;min-width:0;min-height:0}
.ofc-col-left{flex:0 0 330px;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px;
  overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;padding-right:2px}
/* The column scrolls as one (2026-12-06: with the setup checklist the
   rooms were squeezed out of sight and nothing scrolled): nothing in it shrinks. */
.ofc-col-left > *{flex-shrink:0!important}
.ofc-col-left > :last-child{flex-basis:auto!important;min-height:auto!important}
.ofc-col-board{flex:1 1 0;min-width:0;min-height:0;overflow-y:auto;overflow-x:hidden;padding-right:2px;scrollbar-width:thin}
.ofc-col-chat{flex:0 0 372px;min-width:0;min-height:0;display:flex;flex-direction:column}
/* A suite has no board: its rooms beside its chat, as the floors first were. */
.ofc-floor.is-suite .ofc-col-left{flex:0 1 420px}
.ofc-floor.is-suite .ofc-col-chat{flex:0 1 400px}
/* A firm's forum, between its rooms and its chat (FloorForum.tsx). */
.ofc-col-forum{flex:1 1 0%;min-width:0;min-height:0;display:flex;flex-direction:column}
.ofc-floor.is-suite[data-w="md"] .ofc-col-left{flex-basis:320px}
.ofc-floor.is-suite[data-w="md"] .ofc-col-chat{flex-basis:340px}
.ofc-floor:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-col-forum{display:none}
.ofc-floor.is-suite:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-col-chat{flex:1 1 0%}
/* Too narrow for the column: the front desk's Forum button opens it instead. */
.ofc-floor:not(:is([data-w="sm"],[data-w="xs"],[data-w="phone"])) .ofc-forum-door{display:none!important}
.ofc-board{display:grid;gap:12px;height:100%;min-height:652px;
  grid-template-columns:292px minmax(0,1fr) minmax(0,1fr);
  grid-template-rows:auto minmax(0,1fr);
  grid-template-areas:"building wire wire" "building desk tools"}
.ofc-board > .ofc-area-wire{grid-area:wire}
.ofc-board > .ofc-area-building{grid-area:building}
.ofc-board > .ofc-area-desk{grid-area:desk}
.ofc-board > .ofc-area-tools{grid-area:tools}
/* lg: the building beside the insurers, the tools below. */
.ofc-floor[data-w="lg"] .ofc-board{height:auto;min-height:0;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 470px auto;
  grid-template-areas:"wire wire" "building desk" "tools tools"}
/* md: one panel under another, and the columns either side give a little. */
.ofc-floor[data-w="md"] .ofc-board{height:auto;min-height:0;grid-template-columns:minmax(0,1fr);grid-template-rows:auto 470px 420px auto;
  grid-template-areas:"wire" "building" "desk" "tools"}
.ofc-floor.is-commons[data-w="md"] .ofc-col-left{flex-basis:300px}
.ofc-floor.is-commons[data-w="md"] .ofc-col-chat{flex-basis:340px}
/* sm and under: too narrow for a board between the rooms and the chat. It
   becomes a row of doors, and each panel opens as a sheet. */
.ofc-doors{display:none;gap:6px;flex-wrap:wrap}
.ofc-floor:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-col-board{display:none}
/* Two by two, all one width (2026-12-06: three and one looked unfinished). */
.ofc-floor:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-doors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.ofc-doors .ofc-door{justify-content:center;min-height:36px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-floor:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-col-chat{flex:1 1 0%}
.ofc-floor:is([data-w="sm"],[data-w="xs"],[data-w="phone"]) .ofc-col-left{flex:0 1 400px}
/* xs and under: the rooms over the chat. */
.ofc-floor:is([data-w="xs"],[data-w="phone"]){flex-direction:column}
.ofc-floor:is([data-w="xs"],[data-w="phone"]) .ofc-col-left{flex:0 1 auto;max-height:46%}
/* A phone: the page scrolls, so the rooms take what they need and the chat
   under them is always tall enough to read and write in. */
.ofc-floor[data-w="phone"] .ofc-col-left{max-height:none}
.ofc-floor[data-w="phone"] .ofc-col-chat{flex:0 0 auto;height:min(520px,72vh)}
/* The rooms' heading has more on it for a floor's owner than the column is wide. */
.ofc-col-left div:has(> .weered-rooms-section-label){flex-wrap:wrap;row-gap:8px}
.ofc-door{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;cursor:pointer;
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 42%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 8%,transparent);color:var(--o-d9b878);
  font-size:12px;font-weight:600;line-height:1}
.ofc-door:hover{background:color-mix(in srgb,var(--o-c6a15b) 16%,transparent)}
.ofc-door svg{width:13px;height:13px}

/* ---- a panel ---- */
.ofc-card{position:relative;display:flex;flex-direction:column;min-width:0;border-radius:14px;overflow:hidden;
  background:linear-gradient(180deg,color-mix(in srgb,var(--o-163156) 94%,transparent),color-mix(in srgb,var(--o-0d213d) 96%,transparent));
  border:1px solid var(--o-1e3a5f);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.055),0 12px 30px color-mix(in srgb,var(--o-030a16) 34%,transparent)}
.ofc-card::before{content:"";position:absolute;left:16px;right:16px;top:0;height:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--o-d9b878) 60%,transparent),transparent)}
.ofc-head{display:flex;align-items:center;gap:10px;padding:13px 16px 9px;min-width:0}
.ofc-kicker{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:rgba(163,180,202,.78);white-space:nowrap}
.ofc-title{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:19px;line-height:1.15;
  color:rgba(241,245,250,.97);font-weight:400;white-space:nowrap}
.ofc-head-right{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0}
/* Squeezed by its row, a card's body scrolls inside it, never over its foot. */
.ofc-body{padding:0 16px 14px;min-height:0;overflow-y:auto;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--o-c6a15b) 35%,transparent) transparent}
.ofc-body.is-fill{flex:1;display:flex;flex-direction:column}
.ofc-foot{margin-top:auto;padding:9px 16px 11px;border-top:1px solid color-mix(in srgb,var(--o-1e3a5f) 85%,transparent);
  font-size:11px;line-height:1.45;color:rgba(163,180,202,.72)}
html[data-office-skin] .ofc-foot a{color:var(--o-d9b878);text-decoration:none}
html[data-office-skin] .ofc-foot a:hover{text-decoration:underline}
.ofc-live{display:inline-block;width:7px;height:7px;border-radius:50%;background:#4FBF8A;flex-shrink:0;
  box-shadow:0 0 0 0 rgba(79,191,138,.55);animation:ofc-pulse 2.4s ease-out infinite}
@keyframes ofc-pulse{0%{box-shadow:0 0 0 0 rgba(79,191,138,.5)}70%{box-shadow:0 0 0 7px rgba(79,191,138,0)}100%{box-shadow:0 0 0 0 rgba(79,191,138,0)}}
.ofc-chips{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
html[data-office-skin] .ofc-chip{padding:4px 9px;border-radius:999px;cursor:pointer;font-size:11px;font-weight:600;line-height:1.1;
  border:1px solid color-mix(in srgb,var(--o-2c4e7c) 90%,transparent);background:transparent;color:rgba(163,180,202,.85)}
html[data-office-skin] .ofc-chip:hover{color:rgba(236,242,250,.95);border-color:color-mix(in srgb,var(--o-c6a15b) 45%,transparent)}
html[data-office-skin] .ofc-chip.is-on{background:color-mix(in srgb,var(--o-c6a15b) 14%,transparent);border-color:color-mix(in srgb,var(--o-c6a15b) 60%,transparent);color:var(--o-d9b878)}

.ofc-floor:not([data-w="xl"]) .ofc-wide-only,.ofc-sheet .ofc-wide-only{display:none}

/* ---- the wire: a ticker in the floor's tab row ---- */
.ofc-ticker{flex:1 1 320px;min-width:0;display:flex;align-items:center;gap:10px;height:28px;margin-left:10px;
  padding-left:12px;border-left:1px solid color-mix(in srgb,var(--o-2c4e7c) 80%,transparent)}
.ofc-ticker-tag{display:inline-flex;align-items:center;gap:7px;flex-shrink:0;font-size:10px;letter-spacing:.16em;
  text-transform:uppercase;color:var(--o-d9b878);font-weight:700}
.ofc-ticker-view{flex:1;min-width:0;overflow:hidden;white-space:nowrap;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 36px),transparent);
  mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 36px),transparent)}
.ofc-ticker-track{display:inline-flex;align-items:center;will-change:transform;animation:ofc-ticker linear infinite}
.ofc-ticker-view:hover .ofc-ticker-track,.ofc-ticker-view:focus-within .ofc-ticker-track{animation-play-state:paused}
@keyframes ofc-ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
html[data-office-skin] a.ofc-ticker-item{display:inline-flex;align-items:baseline;gap:8px;padding:0 4px;text-decoration:none;
  font-size:12.5px;color:rgba(226,234,245,.9)}
html[data-office-skin] a.ofc-ticker-item:hover{color:#fff}
.ofc-ticker-src{font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:color-mix(in srgb,var(--o-d9b878) 92%,transparent);font-weight:700}
.ofc-ticker-age{font-size:10.5px;color:rgba(163,180,202,.6)}
.ofc-ticker-sep{display:inline-block;width:4px;height:4px;margin:0 16px;transform:rotate(45deg);background:color-mix(in srgb,var(--o-c6a15b) 55%,transparent);flex-shrink:0}
.ofc-ticker-clock{flex-shrink:0;display:inline-flex;align-items:baseline;gap:6px;padding:4px 10px;border-radius:999px;
  border:1px solid color-mix(in srgb,var(--o-2c4e7c) 90%,transparent);font-size:11px;color:rgba(163,180,202,.85);white-space:nowrap}
.ofc-ticker-clock b{font-family:Georgia,'Iowan Old Style',Cambria,serif;font-size:13px;font-weight:400;color:var(--o-d9b878)}
@media (max-width:900px){.ofc-ticker{flex-basis:100%;margin-left:0;padding-left:0;border-left:0}.ofc-ticker-clock{display:none}}
@media (prefers-reduced-motion:reduce){.ofc-ticker-track{animation:none}.ofc-ticker-view{overflow-x:auto}.ofc-live{animation:none}}

/* ---- the news board ---- */
.ofc-wire{display:grid;grid-template-columns:minmax(0,.92fr) minmax(0,1fr);gap:18px;padding:0 16px 12px}
.ofc-floor:not([data-w="xl"]):not([data-w="lg"]) .ofc-wire{grid-template-columns:minmax(0,1fr)}
.ofc-lead{position:relative;display:block;border-radius:10px;overflow:hidden;min-height:204px;
  background:var(--o-0a1d35);border:1px solid color-mix(in srgb,var(--o-2c4e7c) 90%,transparent);transition:border-color .2s}
.ofc-lead:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 60%,transparent)}
.ofc-lead-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transform:scale(1.04);
  transition:opacity .9s ease,transform 9s linear}
.ofc-lead-img.is-on{opacity:1;transform:scale(1)}
.ofc-lead-plate{position:absolute;inset:0;background:
  radial-gradient(120% 90% at 85% 0%,color-mix(in srgb,var(--o-c6a15b) 22%,transparent),transparent 60%),
  repeating-linear-gradient(135deg,rgba(255,255,255,.022) 0 2px,transparent 2px 9px),
  linear-gradient(160deg,var(--o-17365f),var(--o-0a1d35))}
.ofc-lead-scrim{position:absolute;inset:0;background:linear-gradient(180deg,color-mix(in srgb,var(--o-06101f) 12%,transparent) 0%,color-mix(in srgb,var(--o-06101f) 74%,transparent) 36%,color-mix(in srgb,var(--o-06101f) 96%,transparent) 100%)}
html[data-office-skin] a.ofc-lead-text{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;
  padding:16px 16px 14px;text-decoration:none;color:#fff}
.ofc-lead-src{display:flex;align-items:center;gap:8px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;
  color:var(--o-e6c98c);font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,.6)}
.ofc-lead-src i{font-style:normal;font-weight:400;letter-spacing:.04em;text-transform:none;color:rgba(226,234,245,.75)}
.ofc-lead-title{display:block;margin-top:6px;font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:19.5px;line-height:1.22;
  color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ofc-lead-deck{margin-top:6px;font-size:12.5px;line-height:1.45;color:rgba(226,234,245,.86);
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ofc-lead-pips{position:absolute;top:10px;right:10px;z-index:2;display:flex;gap:4px}
html[data-office-skin] .ofc-pip{width:18px;height:3px;border-radius:2px;padding:0;border:0;cursor:pointer;background:rgba(255,255,255,.3)}
html[data-office-skin] .ofc-pip.is-on{background:var(--o-d9b878)}
.ofc-list{display:flex;flex-direction:column;min-width:0}
html[data-office-skin] a.ofc-story{display:block;padding:6px 0 7px;border-bottom:1px solid color-mix(in srgb,var(--o-1e3a5f) 75%,transparent);text-decoration:none}
html[data-office-skin] a.ofc-story:last-of-type{border-bottom:0}
.ofc-story-meta{display:flex;align-items:baseline;gap:8px;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;
  color:color-mix(in srgb,var(--o-d9b878) 90%,transparent);font-weight:700}
.ofc-story-meta i{font-style:normal;font-weight:400;letter-spacing:.02em;text-transform:none;font-size:10.5px;color:rgba(163,180,202,.62)}
.ofc-story-title{margin-top:1px;font-size:13px;line-height:1.34;color:rgba(236,242,250,.94);
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;transition:color .15s}
a.ofc-story:hover .ofc-story-title{color:var(--o-e6c98c)}
.ofc-list-note{margin-top:auto;padding-top:7px;font-size:10.5px;line-height:1.4;color:rgba(163,180,202,.6)}
.ofc-empty{padding:22px 4px;font-size:12.5px;color:rgba(163,180,202,.75)}

/* ---- the insurer desk ---- */
html[data-office-skin] input.ofc-search{width:100%;height:32px;padding:0 10px;font-size:12.5px;border-radius:8px!important}
.ofc-desk{flex:1 1 0;min-height:120px;display:flex;flex-direction:column;overflow-y:auto;margin:8px -6px 0;padding:0 6px;scrollbar-width:thin}
.ofc-carrier{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid color-mix(in srgb,var(--o-1e3a5f) 70%,transparent);min-width:0}
.ofc-carrier:last-child{border-bottom:0}
.ofc-plate{width:30px;height:30px;flex-shrink:0;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;
  font-family:Georgia,'Iowan Old Style',Cambria,serif;font-size:12px;letter-spacing:.02em;color:var(--o-e6c98c);
  background:linear-gradient(160deg,color-mix(in srgb,var(--o-c6a15b) 20%,transparent),color-mix(in srgb,var(--o-c6a15b) 5%,transparent));border:1px solid color-mix(in srgb,var(--o-c6a15b) 42%,transparent);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}
.ofc-carrier-main{flex:1;min-width:0}
html[data-office-skin] a.ofc-carrier-name{display:block;font-size:13.5px;font-weight:600;color:rgba(236,242,250,.95);text-decoration:none;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-office-skin] a.ofc-carrier-name:hover{color:var(--o-e6c98c)}
.ofc-carrier-doors{display:flex;gap:10px;flex-wrap:wrap;margin-top:1px}
html[data-office-skin] a.ofc-carrier-door{font-size:11.5px;color:rgba(163,180,202,.9);text-decoration:none;border-bottom:1px dotted rgba(163,180,202,.4)}
html[data-office-skin] a.ofc-carrier-door:hover{color:var(--o-e6c98c);border-bottom-color:var(--o-e6c98c)}
html[data-office-skin] .ofc-pin{flex-shrink:0;width:26px;height:26px;border-radius:6px;border:0;background:transparent;cursor:pointer;
  color:rgba(163,180,202,.38);display:inline-flex;align-items:center;justify-content:center}
html[data-office-skin] .ofc-pin:hover{color:var(--o-d9b878);background:color-mix(in srgb,var(--o-c6a15b) 10%,transparent)}
html[data-office-skin] .ofc-pin.is-on{color:var(--o-d9b878)}

/* ---- the renewal tools ---- */
.ofc-tabs{display:flex;gap:4px}
.ofc-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 10px}
.ofc-fields.is-two{grid-template-columns:repeat(2,minmax(0,1fr))}
.ofc-field{min-width:0}
.ofc-field label{display:block;font-size:10.5px;letter-spacing:.04em;color:rgba(163,180,202,.85)!important;margin-bottom:3px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-input{position:relative}
html[data-office-skin] .ofc-input input{width:100%;height:32px;padding:0 24px 0 22px;font-size:13.5px;border-radius:8px!important;
  font-variant-numeric:tabular-nums;-moz-appearance:textfield;appearance:textfield}
html[data-office-skin] .ofc-input.is-pct input{padding:0 26px 0 10px}
.ofc-input input::-webkit-outer-spin-button,.ofc-input input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.ofc-input span{position:absolute;top:0;height:32px;display:flex;align-items:center;font-size:12px;color:rgba(163,180,202,.7);pointer-events:none}
.ofc-input span.pre{left:10px}
.ofc-input span.post{right:10px}
.ofc-gauge{display:flex;align-items:center;gap:14px;margin-top:10px}
.ofc-gauge svg{flex-shrink:0}
.ofc-figure{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-variant-numeric:tabular-nums lining-nums;
  font-size:30px;line-height:1;color:#F1F5FA}
.ofc-figure.is-up{color:#E9B38B}
.ofc-figure.is-down{color:#8FD0AE}
.ofc-figure-label{margin-top:4px;font-size:11px;color:rgba(163,180,202,.8)}
.ofc-bridge{margin-top:8px}
.ofc-bridge-bar{display:flex;height:10px;border-radius:5px;overflow:hidden;background:rgba(255,255,255,.06)}
.ofc-bridge-bar i{display:block;height:100%;transition:width .5s cubic-bezier(.22,.61,.36,1)}
.ofc-bridge-bar i.claims{background:linear-gradient(90deg,var(--o-c6a15b),var(--o-e6c98c))}
.ofc-bridge-bar i.manual{background:linear-gradient(90deg,#3F6FA8,#6C9BD1)}
.ofc-bridge-key{display:flex;justify-content:space-between;gap:10px;margin-top:6px;font-size:11.5px;color:rgba(203,214,228,.9)}
.ofc-bridge-key b{font-weight:600;font-variant-numeric:tabular-nums}
.ofc-bridge-key .dot{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;vertical-align:baseline}
.ofc-rows{margin-top:12px;display:grid;grid-template-columns:1fr auto;gap:7px 12px;font-size:12.5px;color:rgba(203,214,228,.9)}
.ofc-rows b{font-family:Georgia,'Iowan Old Style',Cambria,serif;font-weight:400;font-size:15px;color:#F1F5FA;
  font-variant-numeric:tabular-nums;text-align:right}
.ofc-rows .is-total{padding-top:7px;border-top:1px solid color-mix(in srgb,var(--o-1e3a5f) 85%,transparent)}
.ofc-rows b.is-total{color:var(--o-e6c98c);font-size:18px}

/* ---- the building ---- */
.ofc-building{position:relative;flex:1 1 0;min-height:300px;margin:0 12px 12px;border-radius:10px;overflow:hidden;
  border:1px solid color-mix(in srgb,var(--o-2c4e7c) 90%,transparent);background:var(--o-06142a)}
.ofc-building svg{position:absolute;inset:0;display:block;width:100%;height:100%}
.ofc-bld-floor{cursor:pointer}
.ofc-bld-floor:focus{outline:none}
.ofc-bld-floor .ofc-bld-face{transition:fill .25s,stroke .25s}
.ofc-bld-floor:hover .ofc-bld-face,.ofc-bld-floor:focus-visible .ofc-bld-face{stroke:var(--o-d9b878)}
.ofc-bld-floor.is-here{cursor:default}
.ofc-bld-lit{animation:ofc-window 5s ease-in-out infinite}
@keyframes ofc-window{0%,100%{opacity:1}50%{opacity:.78}}
.ofc-bld-beacon{animation:ofc-beacon 2.2s ease-in-out infinite}
@keyframes ofc-beacon{0%,100%{opacity:.25}50%{opacity:1}}
.ofc-bld-star{animation:ofc-star 4s ease-in-out infinite}
@keyframes ofc-star{0%,100%{opacity:.25}50%{opacity:.9}}
.ofc-bld-car{transition:transform .9s cubic-bezier(.22,.61,.36,1)}
.ofc-bld-shimmer{animation:ofc-shimmer 7s ease-in-out infinite}
.ofc-bld-cloud{animation:ofc-cloud linear infinite alternate}
@keyframes ofc-cloud{from{transform:translateX(-14px)}to{transform:translateX(26px)}}
@keyframes ofc-shimmer{0%,100%{transform:translateX(0);opacity:.5}50%{transform:translateX(6px);opacity:.9}}
@media (prefers-reduced-motion:reduce){
  .ofc-bld-lit,.ofc-bld-beacon,.ofc-bld-star,.ofc-bld-shimmer,.ofc-bld-cloud{animation:none}
  .ofc-bld-car{transition:none}
  .ofc-lead-img{transition:opacity .2s}
}

/* ---- a panel opened as a sheet (narrow screens) ---- */
.ofc-sheet-back{position:fixed;inset:0;z-index:8900;background:color-mix(in srgb,var(--o-040c18) 66%,transparent);backdrop-filter:blur(3px);
  display:flex;align-items:flex-start;justify-content:center;padding:64px 12px 12px}
.ofc-sheet{width:100%;max-width:560px;max-height:100%;overflow:auto;border-radius:14px}
.ofc-sheet .ofc-desk{flex:none;overflow:visible}
.ofc-sheet .ofc-head{padding-right:50px;flex-wrap:wrap}
.ofc-sheet .ofc-building{flex:none;height:460px}
.ofc-sheet .ofc-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
.ofc-sheet .ofc-wire{grid-template-columns:minmax(0,1fr)}
html[data-office-skin] .ofc-sheet-close{position:absolute;top:8px;right:8px;z-index:2;width:30px;height:30px;border-radius:8px;cursor:pointer;
  border:1px solid color-mix(in srgb,var(--o-2c4e7c) 90%,transparent);background:color-mix(in srgb,var(--o-0a1d35) 80%,transparent);color:rgba(203,214,228,.9);font-size:17px;line-height:1}

/* ---- the rails on the office's host (2026-11-30). Someone signed in has both, in the office's
   skin; a visitor with a name only has none, as before. What is Weered's own
   stays off them: its join bar, the lists of gaming lobbies (favourites,
   recent rooms) and its hot spots. Crews show, as a firm's Team. ---- */
html[data-pro-host] .weered-joinbar,
html[data-pro-host] .weered-left-section[data-rail="favs"],
html[data-pro-host] .weered-left-section[data-rail="recent"]:not(.ofc-places),
html[data-pro-host] [data-rr="hotspots"]{display:none!important}
.ofc-rail-empty{padding:10px 12px;border-radius:10px;border:1px dashed var(--o-2c4e7c);font-size:12px;line-height:1.45;color:rgba(163,180,202,.8)}

/* ---- a member's card, at the head of the left rail (components/office/MemberCard.tsx).
   The rail's own theme flattens whatever is put in it (no fill, no corners),
   so each of these says so firmly. ---- */
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard{position:relative;margin:0 0 14px;border-radius:12px!important;overflow:hidden;
  background:linear-gradient(180deg,var(--o-15315a),var(--o-0e2340))!important;border:1px solid var(--o-2c4e7c)!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 8px 20px rgba(3,10,22,.3)!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-banner{height:50px;background-size:cover!important;background-position:center!important;
  border-bottom:1px solid color-mix(in srgb,var(--o-c6a15b) 50%,transparent)!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-banner:not([style]){background-image:radial-gradient(120% 150% at 88% 0%,color-mix(in srgb,var(--o-c6a15b) 38%,transparent),transparent 62%),
    repeating-linear-gradient(135deg,rgba(255,255,255,.035) 0 2px,transparent 2px 9px),
    linear-gradient(160deg,var(--o-17365f),var(--o-0a1d35))!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-row{display:flex;align-items:flex-start;gap:10px;padding:0 12px;margin-top:-22px}
/* The name starts just under the banner, however many lines sit under it
   (2026-12-06: with no headline the banner's edge ran through a new member's name). */
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-row>div{padding-top:27px}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-face{width:54px;height:54px;flex-shrink:0;border-radius:50%!important;overflow:hidden;display:flex;align-items:center;justify-content:center;
  background:var(--o-0e2340)!important;border:2px solid var(--o-c6a15b)!important;box-shadow:0 4px 12px rgba(0,0,0,.45)!important;
  font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:22px;color:var(--o-e6c98c)}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-face img{width:100%;height:100%;object-fit:cover;border-radius:50%!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-name{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;font-size:17px;font-weight:400;line-height:1.2;letter-spacing:0;text-transform:none;
  color:rgba(241,245,250,.97);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-bottom:2px}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-line{font-size:11.5px;line-height:1.35;color:rgba(163,180,202,.92);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px 11px}
html[data-pro-host] .weered-left a.ofc-mcard-link{font-size:11.5px;color:var(--o-d9b878)!important;text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--o-c6a15b) 60%,transparent)}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-edit{padding:4px 11px!important;border-radius:999px!important;cursor:pointer;font-size:11px!important;font-weight:600!important;
  letter-spacing:0!important;text-transform:none!important;border:1px solid var(--o-2c4e7c)!important;background:transparent!important;
  color:rgba(203,214,228,.92)!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-edit:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important;color:var(--o-e6c98c)!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-form{padding:2px 12px 12px;border-top:1px solid var(--o-1e3a5f)}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-form .ofc-text{width:100%;padding:7px 10px!important;font-size:13px!important;border-radius:8px!important;
  background:var(--o-0c2140)!important;border:1px solid var(--o-2c4e7c)!important;color:rgba(236,242,250,.95)!important;
  box-shadow:inset 0 1px 2px rgba(0,0,0,.35)!important;letter-spacing:0!important;text-transform:none!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-form .ofc-text:focus{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-form .ofc-btn{padding:6px 14px!important;border-radius:8px!important;font-size:12.5px!important;
  font-weight:600!important;letter-spacing:0!important;text-transform:none!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-form .ofc-btn.is-main{background:linear-gradient(180deg,var(--o-d9b878),var(--o-c6a15b))!important;
  color:#1a1408!important;border:1px solid transparent!important}
.ofc-cardform .ofc-field-label{margin-top:8px}
/* The card dressed up (2026-11-30): the frame round the
   picture and the colours of the name are Weered's own looks (styles
   56-looks.css), chosen in the profile that Decorate opens. A frame draws its
   rings outside the picture, so the plain gold ring steps aside for it. */
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard{overflow:visible}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-banner{border-radius:11px 11px 0 0!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-face.has-frame{border-color:transparent!important;background:transparent!important;box-shadow:none!important;overflow:visible!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-pic{width:100%;height:100%;border-radius:50%!important;overflow:hidden;display:flex;align-items:center;justify-content:center;
  background:var(--o-0e2340)}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-pic.weered-frame-custom{box-shadow:var(--ffx)!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-name.weered-name-custom{background-image:var(--nfx,linear-gradient(90deg,#e5e7eb,#e5e7eb))!important;
  -webkit-background-clip:text!important;background-clip:text!important;-webkit-text-fill-color:transparent!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-name.weered-name-custom.is-shimmer{background-size:200% 100%!important}
html[data-pro-host] :is(.weered-left, .weered-overlay-panel-left) .ofc-mcard-status{padding:6px 12px 0;font-size:11.5px;font-style:italic;line-height:1.35;color:rgba(203,214,228,.9);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* ---- the account corner Reply All and Fathom share (MemberCard.tsx,
   2026-12-08). Fathom's shape: strip, dark person block, two-button foot.
   Reply All's colours (2026-12-09): Fathom's white strip and foot sit
   on its light desk, but they glared on a dark floor, so here the whole card
   is the floor's dark, the strip carries the accent as a line and its words,
   and the foot is quiet. The rail's theme flattens what's put in it, so each
   rule says so firmly. ---- */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard{margin:0 0 14px;border-radius:3px!important;overflow:hidden;background:#0C1524!important;border:0!important;
  box-shadow:0 0 0 1px rgba(255,255,255,.07),0 14px 30px -18px rgba(0,0,0,.6)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-strip{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px;
  background:color-mix(in srgb,var(--o-c6a15b) 14%,#0C1524)!important;color:var(--o-c6a15b)!important;
  box-shadow:inset 0 2px 0 var(--o-c6a15b),inset 0 -1px 0 rgba(255,255,255,.06)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-kicker{font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;opacity:.7}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-id{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;font-weight:700;letter-spacing:.1em;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:60%}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-person{position:relative;padding:14px;background:linear-gradient(180deg,#111C2E,#0C1524)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-person.has-banner{background:linear-gradient(180deg,rgba(17,28,46,.72),#0C1524 78%),var(--ucard-banner) center/cover no-repeat,#0C1524!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-tools{position:absolute;top:10px;right:10px;display:flex;gap:5px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px!important;border-radius:999px!important;cursor:pointer;
  font-size:10.5px!important;font-weight:600!important;color:#C5CDD9!important;background:rgba(255,255,255,.06)!important;border:1px solid rgba(255,255,255,.12)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-chip:hover{color:#F6F2E9!important;border-color:color-mix(in srgb,var(--o-c6a15b) 60%,transparent)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-chip.is-ready{border-color:color-mix(in srgb,var(--o-c6a15b) 70%,transparent)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-plus{color:var(--o-c6a15b);font-weight:700}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-row{display:flex;align-items:center;gap:12px;margin-top:18px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-face{width:44px;height:44px;flex-shrink:0;border-radius:50%!important;box-shadow:0 0 0 2px rgba(255,255,255,.15)}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-face.has-frame{box-shadow:none}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-pic{width:100%;height:100%;border-radius:50%!important;overflow:hidden;display:flex;align-items:center;justify-content:center;
  background:var(--ucard-fill,var(--o-c6a15b))!important;color:#0C1524!important;font-size:15px;font-weight:700}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-pic img{width:100%;height:100%;object-fit:cover;border-radius:50%!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-pic.weered-frame-custom{box-shadow:var(--ffx)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-name{font-size:16px;font-weight:600;line-height:1.2;color:#F6F2E9!important;letter-spacing:0;text-transform:none;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-name.weered-name-custom{background-image:var(--nfx,linear-gradient(90deg,#F6F2E9,#F6F2E9))!important;-webkit-background-clip:text;background-clip:text;color:transparent!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-title{margin-top:3px;font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--o-c6a15b)!important;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-rule{height:1px;margin:12px 0 10px;background:rgba(255,255,255,.08)}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-firm{font-size:12px;font-weight:500;color:#C5CDD9!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-link{color:#C5CDD9!important;text-decoration:none;border-bottom:1px dotted rgba(197,205,217,.5)}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-muted{margin-top:3px;font-size:12px;color:#8A96A8!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-foot{display:grid;grid-template-columns:1fr 1fr;background:#0C1524!important;border-top:1px solid rgba(255,255,255,.07)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-foot button{padding:9px 0!important;border:0!important;border-radius:0!important;background:transparent!important;cursor:pointer;box-shadow:none!important;
  font-size:11px!important;font-weight:600!important;color:#8A96A8!important;letter-spacing:0;text-transform:none}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-foot button+button{border-left:1px solid rgba(255,255,255,.07)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-foot button:hover{background:rgba(255,255,255,.04)!important;color:#F6F2E9!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-form{padding:2px 12px 12px;background:#0C1524!important;border-top:1px solid rgba(255,255,255,.07)}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-form .ofc-text{width:100%;padding:7px 10px!important;font-size:13px!important;border-radius:8px!important}
/* The rail's theme rounds and squares what's in it; the corner keeps its own shape. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard :is(.ofc-ucard-strip,.ofc-ucard-person,.ofc-ucard-foot,.ofc-ucard-foot button){border-radius:0!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard :is(.ofc-ucard-face,.ofc-ucard-pic,.ofc-ucard-pic img){border-radius:50%!important}

html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-strip *{color:inherit!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard-strip[data-ink="light"]{color:#F6F2E9!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard[data-accent="dark"] .ofc-ucard-title{color:color-mix(in srgb,var(--o-c6a15b) 45%,#fff)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard[data-accent="dark"] .ofc-ucard-pic{background:var(--ucard-fill,color-mix(in srgb,var(--o-c6a15b) 70%,#fff))!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-ucard :is(.ofc-ucard-kicker,.ofc-ucard-id,.ofc-ucard-title,.ofc-ucard-firm,.ofc-ucard-muted,.ofc-ucard-foot button){font-family:inherit}

/* ---- a person's profile on the office's host: their card under their name ---- */
.ofc-pcard{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:2px 0 4px;font-size:13.5px;line-height:1.4;color:rgba(236,242,250,.95)}
html[data-office-skin] .ofc-pcard a{font-size:12px;color:var(--o-d9b878);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--o-c6a15b) 60%,transparent)}

/* The rail's "Weered · est. 2025" line is not the office's. (The page arrives
   with its style written without spaces, and is rewritten with them.) */
html[data-pro-host] .weered-left-inner > div[style*="order:99"],
html[data-pro-host] .weered-left-inner > div[style*="order: 99"]{display:none!important}

/* ---- the building bar's buttons and their menus ---- */
.ofc-menu-box{position:relative;display:inline-flex}
html[data-pro-host] .office-ubar-btn{display:inline-flex;align-items:center;gap:6px}
html[data-pro-host] .weered-ubar .weered-btn{padding:8px 14px!important;border-radius:8px!important;font-size:12.5px!important;
  font-weight:600!important;letter-spacing:0!important;text-transform:none!important;line-height:1.1!important;
  background:var(--o-15315a)!important;border:1px solid var(--o-2c4e7c)!important;color:rgba(236,242,250,.95)!important;box-shadow:none!important}
html[data-pro-host] .weered-ubar .weered-btn:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important;color:var(--o-e6c98c)!important}
html[data-pro-host] .weered-ubar-actions{display:flex;align-items:center;gap:8px}
.ofc-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:9100;width:296px;padding:12px;border-radius:12px;text-align:left;
  background:linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340));border:1px solid color-mix(in srgb,var(--o-c6a15b) 35%,transparent);
  box-shadow:0 22px 50px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.05)}
.ofc-menu.is-narrow{width:224px}
.ofc-menu-title{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:16px;color:rgba(241,245,250,.97);margin-bottom:10px}
.ofc-swatches{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}
html[data-office-skin] .ofc-swatch{display:flex;flex-direction:column;align-items:center;gap:5px;padding:6px 4px 5px;border-radius:9px;cursor:pointer;
  border:1px solid var(--o-2c4e7c);background:transparent;color:rgba(203,214,228,.9);font-size:11.5px;font-weight:500}
html[data-office-skin] .ofc-swatch:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)}
html[data-office-skin] .ofc-swatch.is-on{border-color:var(--o-d9b878);color:var(--o-d9b878)}
.ofc-swatch-chip{position:relative;display:block;width:100%;height:30px;border-radius:6px;border:1px solid rgba(255,255,255,.16)}
.ofc-swatch-chip i{position:absolute;right:6px;bottom:6px;width:12px;height:12px;border-radius:50%;border:1px solid rgba(0,0,0,.3)}
.ofc-menu-row{display:flex;gap:16px;margin-top:11px}
.ofc-menu-row label{display:flex;align-items:center;gap:8px;font-size:11.5px;color:rgba(163,180,202,.9)!important}
html[data-office-skin] .ofc-menu input[type=color],html[data-office-skin] .ofc-drawer input[type=color]{width:32px;height:26px;padding:1px!important;
  border-radius:6px!important;cursor:pointer}
.ofc-menu-note{margin-top:9px;font-size:11px;line-height:1.4;color:rgba(163,180,202,.72)}
html[data-office-skin] .ofc-layout{display:flex;align-items:center;gap:12px;width:100%;padding:8px 10px;margin-bottom:6px;border-radius:9px;cursor:pointer;
  text-align:left;border:1px solid var(--o-2c4e7c);background:transparent;color:rgba(163,180,202,.8)}
html[data-office-skin] .ofc-layout:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)}
html[data-office-skin] .ofc-layout.is-on{border-color:var(--o-d9b878);color:var(--o-d9b878)}
.ofc-layout b{display:block;font-size:13px;font-weight:600;color:rgba(236,242,250,.95)}
.ofc-layout i{display:block;font-style:normal;font-weight:400;font-size:11px;line-height:1.35;color:rgba(163,180,202,.8)}
html[data-office-skin] .ofc-menu-item{display:block;width:100%;padding:8px 10px;border-radius:8px;cursor:pointer;text-align:left;
  border:1px solid var(--o-2c4e7c);background:transparent;color:rgba(236,242,250,.95);font-size:13px}
html[data-office-skin] .ofc-menu-item:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent);color:var(--o-e6c98c)}
html[data-office-skin] .ofc-member{display:inline-flex;align-items:center;gap:8px;padding:3px 11px 3px 3px;border-radius:999px;cursor:pointer;
  border:1px solid var(--o-2c4e7c);background:transparent;color:rgba(236,242,250,.95);font-size:12.5px;font-weight:600}
html[data-office-skin] .ofc-member:hover{border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)}
.ofc-member-face{width:26px;height:26px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;
  background:color-mix(in srgb,var(--o-c6a15b) 18%,transparent);color:var(--o-e6c98c);font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:13px;font-weight:400}
.ofc-member-face img{width:100%;height:100%;object-fit:cover}
/* Customize's menu (BarMenus.tsx): Colours and, on the open floor, Layout;
   a member's sidebars at its foot. */
.ofc-menu-tabs{display:flex;gap:4px;margin:-2px 0 10px}
html[data-office-skin] .ofc-menu-tabs button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;
  cursor:pointer;font-size:12px;font-weight:600;color:rgba(163,180,202,.85);background:transparent;border:1px solid var(--o-2c4e7c)}
html[data-office-skin] .ofc-menu-tabs button.is-on{color:var(--o-d9b878);border-color:var(--o-d9b878);background:color-mix(in srgb,var(--o-c6a15b) 12%,transparent)}
html[data-office-skin] .ofc-menu-item.ofc-menu-sidebars{margin-top:12px}
.ofc-menu-sidebars b{display:block;font-size:13px;font-weight:600}
.ofc-menu-sidebars i{display:block;margin-top:2px;font-style:normal;font-size:11px;color:rgba(163,180,202,.8)}
@media (max-width:640px){.office-ubar-word{display:none}}
/* With the name hidden, the picture sits in the middle of its button (the
   padding on the right was the name's). */
@media (max-width:640px){html[data-office-skin] .ofc-member{padding:3px;justify-content:center}}

/* ---- the board's arrangements (lib/officeLayout.ts) ---- */
.ofc-board > .ofc-area-doors{grid-area:doors}
html[data-office-layout="building"] :is(.ofc-area-wire,.ofc-area-desk,.ofc-area-tools){display:none}
html[data-office-layout="building"] .ofc-floor:is([data-w="xl"],[data-w="lg"],[data-w="md"]) .ofc-board{height:100%;min-height:440px;
  grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"building" "doors";padding-bottom:10px;box-sizing:border-box}
/* On a wide screen the drawing has sky to spare: the chat takes some of it. */
html[data-office-layout="building"] .ofc-floor.is-commons[data-w="xl"] .ofc-col-chat{flex:0 0 500px}
html[data-office-layout="building"] .ofc-board > .ofc-area-doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
html[data-office-layout="building"] .ofc-board > .ofc-area-doors .ofc-door{min-height:40px;font-size:12.5px}
html[data-office-layout="news"] .ofc-area-tools{display:none}
html[data-office-layout="desk"] .ofc-area-wire,html[data-office-layout="desk"] .ofc-area-building{display:none}
html[data-office-layout="quiet"] .ofc-floor:is([data-w="xl"],[data-w="lg"],[data-w="md"]) .ofc-col-board{display:none}
html[data-office-layout="quiet"] .ofc-floor.is-commons:is([data-w="xl"],[data-w="lg"],[data-w="md"]) .ofc-col-left{flex:0 1 420px}
html[data-office-layout="quiet"] .ofc-floor.is-commons:is([data-w="xl"],[data-w="lg"],[data-w="md"]) .ofc-col-chat{flex:1 1 0%}
html[data-office-layout="news"] .ofc-floor[data-w="xl"] .ofc-board{grid-template-columns:292px minmax(0,1fr);grid-template-areas:"building wire" "building desk"}
html[data-office-layout="desk"] .ofc-floor[data-w="xl"] .ofc-board{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);
  grid-template-areas:"desk tools"}
html[data-office-layout="news"] .ofc-floor[data-w="lg"] .ofc-board{grid-template-rows:auto 470px;grid-template-areas:"wire wire" "building desk"}
html[data-office-layout="desk"] .ofc-floor[data-w="lg"] .ofc-board{grid-template-rows:560px;grid-template-areas:"desk tools"}
html[data-office-layout="news"] .ofc-floor[data-w="md"] .ofc-board{grid-template-rows:auto 470px 420px;grid-template-areas:"wire" "building" "desk"}
html[data-office-layout="desk"] .ofc-floor[data-w="md"] .ofc-board{grid-template-rows:420px auto;grid-template-areas:"desk" "tools"}

/* ---- make a floor yours: the owner's panel (components/office/FloorDesign.tsx) ---- */
.ofc-drawer-back{position:fixed;inset:0;z-index:9050;background:rgba(4,12,24,.32);display:flex;justify-content:flex-end}
.ofc-drawer{width:min(440px,100vw);height:100%;display:flex;flex-direction:column;
  background:linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340));border-left:1px solid color-mix(in srgb,var(--o-c6a15b) 38%,transparent);
  box-shadow:-26px 0 60px rgba(0,0,0,.45);color:rgba(236,242,250,.95)}
.ofc-drawer-head{display:flex;align-items:flex-start;justify-content:space-between;padding:16px 18px 12px}
.ofc-drawer-head .ofc-title{font-size:23px;margin-top:3px}
.ofc-drawer-body{flex:1;min-height:0;overflow-y:auto;padding:0 18px 10px;scrollbar-width:thin}
.ofc-drawer-body section{padding:13px 0 14px;border-top:1px solid var(--o-1e3a5f)}
.ofc-drawer-body h4{margin:0 0 9px;font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:15.5px;font-weight:400;color:rgba(241,245,250,.97)}
.ofc-field-label{display:block;font-size:11px;letter-spacing:.02em;color:rgba(163,180,202,.88)!important;margin-bottom:5px}
html[data-office-skin] .ofc-text{width:100%;padding:7px 10px;font-size:13px;line-height:1.4;border-radius:8px!important;resize:vertical}
.ofc-logo-row{display:flex;gap:14px;align-items:center}
.ofc-logo-plate{width:66px;height:66px;flex-shrink:0;border-radius:12px;overflow:hidden;display:flex;align-items:center;justify-content:center;
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 50%,transparent);background:rgba(255,255,255,.04);font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:28px;color:var(--o-d9b878)}
.ofc-logo-plate img{width:100%;height:100%;object-fit:contain}
.ofc-dots{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
html[data-office-skin] .ofc-dot{width:26px;height:26px;border-radius:50%;padding:0;cursor:pointer;border:2px solid rgba(255,255,255,.2)}
html[data-office-skin] .ofc-dot.is-base{border-radius:7px}
html[data-office-skin] .ofc-dot.is-on{border-color:#fff;box-shadow:0 0 0 2px var(--o-c6a15b)}
.ofc-room-row{display:flex;gap:8px;align-items:center;margin-bottom:6px}
.ofc-room-row b{flex:0 0 116px;font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-office-skin] .ofc-btn{padding:6px 12px;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:600;white-space:nowrap;
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 50%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 10%,transparent);color:var(--o-d9b878)}
html[data-office-skin] .ofc-btn.is-plain{border-color:var(--o-2c4e7c);background:transparent;color:rgba(203,214,228,.9);margin-left:6px}
html[data-office-skin] .ofc-btn.is-main{background:linear-gradient(180deg,var(--o-d9b878),var(--o-c6a15b));color:#1a1408;border-color:transparent}
html[data-office-skin] .ofc-btn:disabled{opacity:.5;cursor:default}
.ofc-drawer-foot{display:flex;align-items:center;gap:10px;padding:12px 18px;border-top:1px solid var(--o-1e3a5f);
  font-size:12px;color:rgba(203,214,228,.9)}

/* ---- the owner's panel: what moves behind the floor, and a sample of it ---- */
.ofc-fx-chips{display:flex;gap:5px;flex-wrap:wrap}
.ofc-fx-try{position:relative;height:92px;margin-top:10px;border-radius:8px;overflow:hidden;
  border:1px solid var(--o-1e3a5f);background:linear-gradient(180deg,var(--o-0a1d35),var(--o-06142a))}

/* ---- the front desk card, in the floor's own colours ---- */
.office-frontdesk{background:linear-gradient(135deg,color-mix(in srgb,var(--o-c6a15b) 8%,transparent),rgba(255,255,255,.02));border:1px solid color-mix(in srgb,var(--o-c6a15b) 25%,transparent)}
html[data-office-skin] .office-frontdesk-btn{margin-top:8px;padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 50%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 10%,transparent);color:var(--o-d9b878)}
`;
