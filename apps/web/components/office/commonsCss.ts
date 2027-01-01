// A floor's top and its rooms, set out in line with what's beside them. Joined
// to the office skin after the brand's sheet (components/officeSkinCss.ts).

export const OFFICE_COMMONS_CSS = `
/* ============ THE COMMONS' TITLE BAND ============ */
/* The name at the left, what's new at the right (CommonsNotices.tsx). */
html[data-office-floor="commons"] .weered-hero-content{align-items:center!important;min-height:0!important;padding:12px 16px!important;gap:24px!important;container-type:inline-size}
.ofc-hello{flex:0 1 640px;min-width:0;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 14px}
.ofc-hello-line{grid-column:1;min-width:0}
html[data-pro-host] .ofc-hello-line{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:4px 6px;cursor:pointer;
  text-align:left;text-decoration:none;font-size:13px;font-weight:500;line-height:1.35;color:rgba(203,214,228,.86);background:none;border:0}
html[data-pro-host] .ofc-hello-line:hover{background:rgba(255,255,255,.05)}
html[data-pro-host] .ofc-hello > .ofc-hello-line .ofc-desk-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-hello-line :is(.ofc-desk-tag,.ofc-desk-when){margin:0;padding-top:0}
html[data-pro-host] .ofc-hello-all{grid-column:2;grid-row:1/span 2;padding:8px 14px;cursor:pointer;white-space:nowrap;font-size:12.5px;font-weight:600;line-height:1.1;
  color:var(--o-d9b878);background:color-mix(in srgb,var(--o-c6a15b) 8%,transparent);border:1px solid color-mix(in srgb,var(--o-c6a15b) 42%,transparent)}
html[data-pro-host] .ofc-hello-all:hover{background:color-mix(in srgb,var(--o-c6a15b) 16%,transparent)}
html[data-pro-host] .ofc-hello-all:only-child{grid-column:1/-1;justify-self:end}
/* On a wide screen the band can still be narrow, between the rails or beside
   Customize. The name keeps its room: what's new gives way to it, down to the
   button that has it all, and then to nothing. */
@media (min-width:768px){
  html[data-office-floor="commons"] .weered-hero-content > :first-child{min-width:300px!important}
  @container (max-width:740px){
    .ofc-hello{flex:none}
    html[data-pro-host] .ofc-hello > .ofc-hello-line{display:none}}
  @container (max-width:480px){
    .ofc-hello{display:none}
    html[data-office-floor="commons"] .weered-hero-content > :first-child{min-width:0!important}
    html[data-office-floor="commons"] .weered-hero-logo{width:42px!important;height:42px!important}
    html[data-office-floor="commons"] .weered-hero-name{font-size:26px!important}}}
/* A phone: the name, and what's new under it; a press on one opens them all. */
@media (max-width:767px){
  html[data-office-floor="commons"] .weered-hero-content{gap:8px!important;padding:10px 12px!important}
  html[data-office-floor="commons"] .weered-hero-logo{width:42px!important;height:42px!important}
  .ofc-hello{flex:none;width:100%;grid-template-columns:minmax(0,1fr)}
  html[data-pro-host] .ofc-hello-line{padding:4px 0}
  html[data-pro-host] .ofc-hello:has(button.ofc-hello-line) .ofc-hello-all{display:none}
  html[data-pro-host] .ofc-hello-all{grid-column:1;grid-row:auto;justify-self:start}}
/* All of them, in a sheet. */
.ofc-sheet.is-updates{padding:18px 20px;box-sizing:border-box;background:linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340));
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 35%,transparent)}
.ofc-sheet.is-updates h2{margin:0}
.ofc-sheet.is-updates .ofc-desk-board{gap:14px;padding-top:14px}
.ofc-sheet.is-updates .ofc-desk-board li{font-size:14px;line-height:1.5}
/* The Commons has one tab and nobody leaves it: the row is the wire's. */
html[data-office-floor="commons"] .weered-lobby-tabrow[data-tabs="1"] > .weered-tab-btn,
html[data-office-floor="commons"] .weered-lobby-leave{display:none!important}
html[data-office-floor="commons"] .weered-lobby-tabrow[data-tabs="1"] .ofc-ticker{margin-left:0;padding-left:2px;border-left:0}

/* ============ THE FLOOR'S COLUMNS ============ */
/* A margin round them, and one line across their tops. */
.ofc-floor{box-sizing:border-box;padding:12px 14px 14px}
.ofc-floor[data-w="phone"]{padding:10px 8px 8px}
.ofc-col-left > :has(> .weered-rooms-in){display:flex;flex-direction:column}
.ofc-col-left .weered-rooms-in{flex:1 0 auto;display:flex;flex-direction:column;padding:0!important}
.ofc-col-left .weered-rooms-head{min-height:36px;margin-bottom:10px!important}
/* The Commons opens a room from the end of the list; a firm's floor, where the
   list is long, from its heading. */
.ofc-floor.is-commons .weered-rooms-create-btn.is-create,.ofc-floor.is-suite .ofc-room-new{display:none!important}
.ofc-col-left .weered-rooms-list{flex:1 0 auto;display:flex!important;flex-direction:column;gap:8px!important}
/* The floor's own rooms share the height there is, up to a point; its people's
   offices are a line each. */
.ofc-col-left .weered-room-card{flex:1 0 auto;max-height:116px;display:flex;flex-direction:column}
.ofc-col-left .weered-room-card.is-office{flex:0 0 auto}
.ofc-col-left :not(.is-office) + .weered-room-card.is-office{margin-top:8px}
.ofc-col-left .weered-room-card > :last-child{flex:1;display:flex;flex-direction:column;justify-content:center}
/* A floor's own room, read from across the page where the column is a tall one. */
@media (min-height:821px){
.ofc-floor:not([data-w="sm"]):not([data-w="xs"]) .weered-room-card .weered-room-subtitle{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
html[data-pro-host]:not(#o-a) .ofc-floor:not([data-w="sm"]):not([data-w="xs"]) .weered-room-card:not(.is-office) .weered-room-card-name :not(.weered-event-badge):not(.ofc-room-privacy){font-size:18px!important}
html[data-pro-host]:not(#o-a) .ofc-floor:not([data-w="sm"]):not([data-w="xs"]) .weered-room-card:not(.is-office) .weered-room-subtitle{font-size:13.5px!important}
}
html[data-pro-host] .ofc-room-new{flex:0 0 auto;display:flex;flex-direction:column;gap:2px;margin-top:8px;padding:11px 14px;cursor:pointer;text-align:left;
  font-size:13px;font-weight:500;line-height:1.35;color:rgba(163,180,202,.9);background:transparent;border:1px dashed color-mix(in srgb,var(--o-2c4e7c) 100%,#fff 12%)}
.ofc-room-new b{font-size:15.5px;font-weight:600;color:rgba(236,242,250,.95)}
html[data-pro-host] .ofc-room-new:hover{border-color:var(--o-d9b878);background:color-mix(in srgb,var(--o-c6a15b) 7%,transparent)}

/* ============ THE BOARD'S DOORS, A COLOUR EACH ============ */
/* Colours of their own, not the look's: the same door is the same colour in
   whatever colours a member has the place in. */
.ofc-door[data-door="wire"]{--door:#E5604D;--door-ink:#FFC9BF}
.ofc-door[data-door="desk"]{--door:#3E8BFF;--door-ink:#BBD8FF}
.ofc-door[data-door="tools"]{--door:#EF9F27;--door-ink:#FFDDA6}
.ofc-door[data-door="building"]{--door:#22B08A;--door-ink:#A8EBD6}
html[data-pro-host] .ofc-door[data-door]{gap:9px;color:#fff;border-color:color-mix(in srgb,var(--door) 70%,transparent);
  background:linear-gradient(180deg,color-mix(in srgb,var(--door) 38%,transparent),color-mix(in srgb,var(--door) 22%,transparent))}
html[data-pro-host] .ofc-door[data-door]:hover{border-color:var(--door);
  background:linear-gradient(180deg,color-mix(in srgb,var(--door) 54%,transparent),color-mix(in srgb,var(--door) 36%,transparent))}
.ofc-door[data-door] svg{width:16px;height:16px;color:var(--door-ink)}
.ofc-front-doors .ofc-door{min-height:42px;font-size:13.5px}
`;
