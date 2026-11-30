// The landing floor's own styles (James 2026-11-30): the wire, the news board,
// the insurer desk, the renewal tools and the live building. Joined to the end
// of the office skin (components/officeSkinCss.ts), so they sit after its
// general rules for inputs, links and buttons. Every class starts "ofc-".
//
// The finish is the office's: ink navy panels with a gold hairline let in
// along the top edge, serif for names and figures, small caps for labels.

export const OFFICE_FLOOR_CSS = `
/* ============ THE LANDING FLOOR ============ */
.ofc-floor{display:flex;gap:14px;align-items:stretch;min-height:0}
.ofc-col-left{flex:0 0 330px;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px}
.ofc-col-board{flex:1 1 0;min-width:0;min-height:0;overflow-y:auto;overflow-x:hidden;padding-right:2px;scrollbar-width:thin}
.ofc-col-chat{flex:0 0 372px;min-width:0;min-height:0;display:flex;flex-direction:column}
/* A suite has no board: its rooms beside its chat, as the floors first were. */
.ofc-floor.is-suite .ofc-col-left{flex:0 1 420px}
.ofc-floor.is-suite .ofc-col-chat{flex:1 1 0%}
.ofc-board{display:grid;gap:12px;height:100%;min-height:652px;
  grid-template-columns:292px minmax(0,1fr) minmax(0,1fr);
  grid-template-rows:auto minmax(0,1fr);
  grid-template-areas:"building wire wire" "building desk tools"}
.ofc-board > .ofc-area-wire{grid-area:wire}
.ofc-board > .ofc-area-building{grid-area:building}
.ofc-board > .ofc-area-desk{grid-area:desk}
.ofc-board > .ofc-area-tools{grid-area:tools}
/* A narrower board: the building beside the insurers, the tools below. */
@media (max-width:1640px){
  .ofc-board{height:auto;min-height:0;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 470px auto;
    grid-template-areas:"wire wire" "building desk" "tools tools"}
}
@media (max-width:1400px){
  .ofc-board{grid-template-columns:minmax(0,1fr);grid-template-rows:auto 470px 420px auto;
    grid-template-areas:"wire" "building" "desk" "tools"}
}
/* Under 1280 the board is a row of doors: each panel opens as a sheet. */
.ofc-doors{display:none;gap:6px;flex-wrap:wrap}
@media (max-width:1279px){
  .ofc-col-board{display:none}
  .ofc-doors{display:flex}
  .ofc-col-chat{flex:1 1 0%}
  .ofc-col-left{flex:0 1 400px}
}
@media (max-width:1100px){
  .ofc-floor{flex-direction:column}
  .ofc-col-left{flex:0 1 auto;max-height:46%}
  .ofc-col-chat{flex:1 1 0%}
}
/* A phone: the page scrolls, so the rooms take what they need and the chat
   under them is always tall enough to read and write in. */
@media (max-width:700px){
  .ofc-col-left{max-height:none}
  .ofc-col-chat{flex:0 0 auto;height:min(520px,72vh)}
}
.ofc-door{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;cursor:pointer;
  border:1px solid rgba(198,161,91,.42);background:rgba(198,161,91,.08);color:#D9B878;
  font-size:12px;font-weight:600;line-height:1}
.ofc-door:hover{background:rgba(198,161,91,.16)}
.ofc-door svg{width:13px;height:13px}

/* ---- a panel ---- */
.ofc-card{position:relative;display:flex;flex-direction:column;min-width:0;border-radius:14px;overflow:hidden;
  background:linear-gradient(180deg,rgba(22,49,86,.94),rgba(13,33,61,.96));
  border:1px solid #1E3A5F;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.055),0 12px 30px rgba(3,10,22,.34)}
.ofc-card::before{content:"";position:absolute;left:16px;right:16px;top:0;height:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent,rgba(217,184,120,.6),transparent)}
.ofc-head{display:flex;align-items:center;gap:10px;padding:13px 16px 9px;min-width:0}
.ofc-kicker{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:rgba(163,180,202,.78);white-space:nowrap}
.ofc-title{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:19px;line-height:1.15;
  color:rgba(241,245,250,.97);font-weight:400;white-space:nowrap}
.ofc-head-right{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0}
.ofc-body{padding:0 16px 14px;min-height:0}
.ofc-body.is-fill{flex:1;display:flex;flex-direction:column}
.ofc-foot{margin-top:auto;padding:9px 16px 11px;border-top:1px solid rgba(30,58,95,.85);
  font-size:11px;line-height:1.45;color:rgba(163,180,202,.72)}
html[data-office-skin] .ofc-foot a{color:#D9B878;text-decoration:none}
html[data-office-skin] .ofc-foot a:hover{text-decoration:underline}
.ofc-live{display:inline-block;width:7px;height:7px;border-radius:50%;background:#4FBF8A;flex-shrink:0;
  box-shadow:0 0 0 0 rgba(79,191,138,.55);animation:ofc-pulse 2.4s ease-out infinite}
@keyframes ofc-pulse{0%{box-shadow:0 0 0 0 rgba(79,191,138,.5)}70%{box-shadow:0 0 0 7px rgba(79,191,138,0)}100%{box-shadow:0 0 0 0 rgba(79,191,138,0)}}
.ofc-chips{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
html[data-office-skin] .ofc-chip{padding:4px 9px;border-radius:999px;cursor:pointer;font-size:11px;font-weight:600;line-height:1.1;
  border:1px solid rgba(44,78,124,.9);background:transparent;color:rgba(163,180,202,.85)}
html[data-office-skin] .ofc-chip:hover{color:rgba(236,242,250,.95);border-color:rgba(198,161,91,.45)}
html[data-office-skin] .ofc-chip.is-on{background:rgba(198,161,91,.14);border-color:rgba(198,161,91,.6);color:#D9B878}

@media (max-width:1640px){.ofc-wide-only{display:none}}

/* ---- the wire: a ticker in the floor's tab row ---- */
.ofc-ticker{flex:1 1 320px;min-width:0;display:flex;align-items:center;gap:10px;height:28px;margin-left:10px;
  padding-left:12px;border-left:1px solid rgba(44,78,124,.8)}
.ofc-ticker-tag{display:inline-flex;align-items:center;gap:7px;flex-shrink:0;font-size:10px;letter-spacing:.16em;
  text-transform:uppercase;color:#D9B878;font-weight:700}
.ofc-ticker-view{flex:1;min-width:0;overflow:hidden;white-space:nowrap;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 36px),transparent);
  mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 36px),transparent)}
.ofc-ticker-track{display:inline-flex;align-items:center;will-change:transform;animation:ofc-ticker linear infinite}
.ofc-ticker-view:hover .ofc-ticker-track,.ofc-ticker-view:focus-within .ofc-ticker-track{animation-play-state:paused}
@keyframes ofc-ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
html[data-office-skin] a.ofc-ticker-item{display:inline-flex;align-items:baseline;gap:8px;padding:0 4px;text-decoration:none;
  font-size:12.5px;color:rgba(226,234,245,.9)}
html[data-office-skin] a.ofc-ticker-item:hover{color:#fff}
.ofc-ticker-src{font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:rgba(217,184,120,.92);font-weight:700}
.ofc-ticker-age{font-size:10.5px;color:rgba(163,180,202,.6)}
.ofc-ticker-sep{display:inline-block;width:4px;height:4px;margin:0 16px;transform:rotate(45deg);background:rgba(198,161,91,.55);flex-shrink:0}
.ofc-ticker-clock{flex-shrink:0;display:inline-flex;align-items:baseline;gap:6px;padding:4px 10px;border-radius:999px;
  border:1px solid rgba(44,78,124,.9);font-size:11px;color:rgba(163,180,202,.85);white-space:nowrap}
.ofc-ticker-clock b{font-family:Georgia,'Iowan Old Style',Cambria,serif;font-size:13px;font-weight:400;color:#D9B878}
@media (max-width:900px){.ofc-ticker{flex-basis:100%;margin-left:0;padding-left:0;border-left:0}.ofc-ticker-clock{display:none}}
@media (prefers-reduced-motion:reduce){.ofc-ticker-track{animation:none}.ofc-ticker-view{overflow-x:auto}.ofc-live{animation:none}}

/* ---- the news board ---- */
.ofc-wire{display:grid;grid-template-columns:minmax(0,.92fr) minmax(0,1fr);gap:18px;padding:0 16px 12px}
@media (max-width:1400px){.ofc-wire{grid-template-columns:minmax(0,1fr)}}
.ofc-lead{position:relative;display:block;border-radius:10px;overflow:hidden;min-height:204px;
  background:#0A1D35;border:1px solid rgba(44,78,124,.9);transition:border-color .2s}
.ofc-lead:hover{border-color:rgba(198,161,91,.6)}
.ofc-lead-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transform:scale(1.04);
  transition:opacity .9s ease,transform 9s linear}
.ofc-lead-img.is-on{opacity:1;transform:scale(1)}
.ofc-lead-plate{position:absolute;inset:0;background:
  radial-gradient(120% 90% at 85% 0%,rgba(198,161,91,.22),transparent 60%),
  repeating-linear-gradient(135deg,rgba(255,255,255,.022) 0 2px,transparent 2px 9px),
  linear-gradient(160deg,#17365F,#0A1D35)}
.ofc-lead-scrim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,16,31,.12) 0%,rgba(6,16,31,.74) 36%,rgba(6,16,31,.96) 100%)}
html[data-office-skin] a.ofc-lead-text{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;
  padding:16px 16px 14px;text-decoration:none;color:#fff}
.ofc-lead-src{display:flex;align-items:center;gap:8px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;
  color:#E6C98C;font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,.6)}
.ofc-lead-src i{font-style:normal;font-weight:400;letter-spacing:.04em;text-transform:none;color:rgba(226,234,245,.75)}
.ofc-lead-title{display:block;margin-top:6px;font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;font-size:19.5px;line-height:1.22;
  color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ofc-lead-deck{margin-top:6px;font-size:12.5px;line-height:1.45;color:rgba(226,234,245,.86);
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ofc-lead-pips{position:absolute;top:10px;right:10px;z-index:2;display:flex;gap:4px}
html[data-office-skin] .ofc-pip{width:18px;height:3px;border-radius:2px;padding:0;border:0;cursor:pointer;background:rgba(255,255,255,.3)}
html[data-office-skin] .ofc-pip.is-on{background:#D9B878}
.ofc-list{display:flex;flex-direction:column;min-width:0}
html[data-office-skin] a.ofc-story{display:block;padding:6px 0 7px;border-bottom:1px solid rgba(30,58,95,.75);text-decoration:none}
html[data-office-skin] a.ofc-story:last-of-type{border-bottom:0}
.ofc-story-meta{display:flex;align-items:baseline;gap:8px;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;
  color:rgba(217,184,120,.9);font-weight:700}
.ofc-story-meta i{font-style:normal;font-weight:400;letter-spacing:.02em;text-transform:none;font-size:10.5px;color:rgba(163,180,202,.62)}
.ofc-story-title{margin-top:1px;font-size:13px;line-height:1.34;color:rgba(236,242,250,.94);
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;transition:color .15s}
a.ofc-story:hover .ofc-story-title{color:#E6C98C}
.ofc-list-note{margin-top:auto;padding-top:7px;font-size:10.5px;line-height:1.4;color:rgba(163,180,202,.6)}
.ofc-empty{padding:22px 4px;font-size:12.5px;color:rgba(163,180,202,.75)}

/* ---- the insurer desk ---- */
html[data-office-skin] input.ofc-search{width:100%;height:32px;padding:0 10px;font-size:12.5px;border-radius:8px!important}
.ofc-desk{flex:1 1 0;min-height:120px;display:flex;flex-direction:column;overflow-y:auto;margin:8px -6px 0;padding:0 6px;scrollbar-width:thin}
.ofc-carrier{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid rgba(30,58,95,.7);min-width:0}
.ofc-carrier:last-child{border-bottom:0}
.ofc-plate{width:30px;height:30px;flex-shrink:0;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;
  font-family:Georgia,'Iowan Old Style',Cambria,serif;font-size:12px;letter-spacing:.02em;color:#E6C98C;
  background:linear-gradient(160deg,rgba(198,161,91,.2),rgba(198,161,91,.05));border:1px solid rgba(198,161,91,.42);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}
.ofc-carrier-main{flex:1;min-width:0}
html[data-office-skin] a.ofc-carrier-name{display:block;font-size:13.5px;font-weight:600;color:rgba(236,242,250,.95);text-decoration:none;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-office-skin] a.ofc-carrier-name:hover{color:#E6C98C}
.ofc-carrier-doors{display:flex;gap:10px;flex-wrap:wrap;margin-top:1px}
html[data-office-skin] a.ofc-carrier-door{font-size:11.5px;color:rgba(163,180,202,.9);text-decoration:none;border-bottom:1px dotted rgba(163,180,202,.4)}
html[data-office-skin] a.ofc-carrier-door:hover{color:#E6C98C;border-bottom-color:#E6C98C}
html[data-office-skin] .ofc-pin{flex-shrink:0;width:26px;height:26px;border-radius:6px;border:0;background:transparent;cursor:pointer;
  color:rgba(163,180,202,.38);display:inline-flex;align-items:center;justify-content:center}
html[data-office-skin] .ofc-pin:hover{color:#D9B878;background:rgba(198,161,91,.1)}
html[data-office-skin] .ofc-pin.is-on{color:#D9B878}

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
.ofc-bridge-bar i.claims{background:linear-gradient(90deg,#C6A15B,#E6C98C)}
.ofc-bridge-bar i.manual{background:linear-gradient(90deg,#3F6FA8,#6C9BD1)}
.ofc-bridge-key{display:flex;justify-content:space-between;gap:10px;margin-top:6px;font-size:11.5px;color:rgba(203,214,228,.9)}
.ofc-bridge-key b{font-weight:600;font-variant-numeric:tabular-nums}
.ofc-bridge-key .dot{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;vertical-align:baseline}
.ofc-rows{margin-top:12px;display:grid;grid-template-columns:1fr auto;gap:7px 12px;font-size:12.5px;color:rgba(203,214,228,.9)}
.ofc-rows b{font-family:Georgia,'Iowan Old Style',Cambria,serif;font-weight:400;font-size:15px;color:#F1F5FA;
  font-variant-numeric:tabular-nums;text-align:right}
.ofc-rows .is-total{padding-top:7px;border-top:1px solid rgba(30,58,95,.85)}
.ofc-rows b.is-total{color:#E6C98C;font-size:18px}

/* ---- the building ---- */
.ofc-building{position:relative;flex:1 1 0;min-height:300px;margin:0 12px 12px;border-radius:10px;overflow:hidden;
  border:1px solid rgba(44,78,124,.9);background:#06142A}
.ofc-building svg{position:absolute;inset:0;display:block;width:100%;height:100%}
.ofc-bld-floor{cursor:pointer}
.ofc-bld-floor:focus{outline:none}
.ofc-bld-floor .ofc-bld-face{transition:fill .25s,stroke .25s}
.ofc-bld-floor:hover .ofc-bld-face,.ofc-bld-floor:focus-visible .ofc-bld-face{stroke:#D9B878}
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
.ofc-sheet-back{position:fixed;inset:0;z-index:8900;background:rgba(4,12,24,.66);backdrop-filter:blur(3px);
  display:flex;align-items:flex-start;justify-content:center;padding:64px 12px 12px}
.ofc-sheet{width:100%;max-width:560px;max-height:calc(100vh - 80px);overflow:auto;border-radius:14px}
.ofc-sheet .ofc-desk{flex:none;overflow:visible}
.ofc-sheet .ofc-head{padding-right:50px;flex-wrap:wrap}
.ofc-sheet .ofc-building{flex:none;height:460px}
.ofc-sheet .ofc-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
.ofc-sheet .ofc-wire{grid-template-columns:minmax(0,1fr)}
html[data-office-skin] .ofc-sheet-close{position:absolute;top:8px;right:8px;z-index:2;width:30px;height:30px;border-radius:8px;cursor:pointer;
  border:1px solid rgba(44,78,124,.9);background:rgba(10,29,53,.8);color:rgba(203,214,228,.9);font-size:17px;line-height:1}

/* ---- someone signed in (the host) sees a floor as a visitor does ---- */
html[data-pro-host][data-office-floor] .weered-left,
html[data-pro-host][data-office-floor] .weered-left-handle,
html[data-pro-host][data-office-floor] .weered-rail-stack,
html[data-pro-host][data-office-floor] .weered-right,
html[data-pro-host][data-office-floor] .weered-icon-strip,
html[data-pro-host][data-office-floor] .weered-joinbar{display:none!important}
`;
