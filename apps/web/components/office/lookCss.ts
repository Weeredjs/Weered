// A member's own look on the office's own host (lib/officeLook.ts): what each
// of Weered's drip settings does to the office. Joined to the office skin
// (components/officeSkinCss.ts) after the window's sheet and before the
// corners and type (./shapeCss.ts). Three ids in a rule where it must settle
// what the corners sheet (two) says.
//
//   data-office-bars      off | slant (solid is the office's own), --o-bar
//   data-office-buttons   chevron | cut | pill (tile is the office's own)
//   data-office-lines     hard
//   data-office-texture   grid | lines | dots | solid (glass is the office's own)
//   data-office-frames    off
//   data-office-backdrop  grid | plain (sky is the window)
//   data-office-shape     cut
const H = "html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c)";
const BAR_PSEUDO = `:is(.weered-left-section, .weered-presence, .weered-rr-section)::before`;
const BAR_BOX = `:is(.weered-rr-section-title, .weered-left-title, .weered-presence-head)`;
const PANES = `:is(aside.weered-left, aside.weered-right)`;
// The centre column: a floor, or a page that isn't one (the forum's reports and
// its rules), which without a pane is white words on a bright day.
const CENTRE = `:is(.weered-lobby-body, .ofc-pane)`;
const CARDS = `:is(.ofc-card, .ofc-mcard, .office-frontdesk, .weered-room-card, .weered-rr-room-card, .lobby-chat-drawer, .weered-lobby-chatstage, .ofc-building)`;

export const OFFICE_LOOK_CSS = String.raw`

/* ============ A MEMBER'S OWN LOOK ============ */
/* Panes: the colours a rail is drawn in, and a texture laid over them. */
html[data-pro-host]{--o-pane-top:var(--o-152f52);--o-pane-low:var(--o-122a4a);--o-pane-mid:var(--o-0c2140);--o-tex:linear-gradient(transparent,transparent)}
html[data-pro-host][data-office-window]:not([data-office-texture="solid"]){
  --o-pane-top:color-mix(in srgb,var(--o-152f52) 72%,transparent);
  --o-pane-low:color-mix(in srgb,var(--o-122a4a) 80%,transparent);
  --o-pane-mid:color-mix(in srgb,var(--o-0c2140) 70%,transparent);
}
html[data-pro-host][data-office-texture="grid"]{--o-tex:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px) 0 0/22px 22px,linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px) 0 0/22px 22px}
html[data-pro-host][data-office-texture="lines"]{--o-tex:repeating-linear-gradient(0deg,rgba(255,255,255,.04) 0 1px,transparent 1px 6px)}
html[data-pro-host][data-office-texture="dots"]{--o-tex:radial-gradient(rgba(255,255,255,.09) 1px,transparent 1.6px) 0 0/14px 14px}
${H} ${PANES}{background:var(--o-tex),linear-gradient(180deg,var(--o-pane-top) 0%,var(--o-pane-low) 100%)!important}
${H} ${CENTRE}{background:var(--o-tex),var(--o-pane-mid)!important}
${H}[data-office-texture="solid"] :is(${PANES}, ${CENTRE}){-webkit-backdrop-filter:none!important;backdrop-filter:none!important}

/* Frames off: everything floats on what is behind. */
${H}[data-office-frames="off"] :is(${PANES}, ${CENTRE}){
  background:transparent!important;border-color:transparent!important;box-shadow:none!important;
  -webkit-backdrop-filter:none!important;backdrop-filter:none!important}

/* Hard lines: crisp edges in the accent, no glow. */
${H}[data-office-lines="hard"] :is(${PANES}, ${CENTRE}, ${CARDS}){
  border:1px solid color-mix(in srgb,var(--o-c6a15b) 42%,transparent)!important;box-shadow:none!important}

/* Section bars. */
${H}[data-office-bars="off"] ${BAR_PSEUDO}{background:none!important;box-shadow:none!important;border:0!important}
${H}[data-office-bars="off"] ${BAR_BOX}{background:none!important;box-shadow:none!important}
${H}[data-office-bars="slant"] ${BAR_PSEUDO},
${H}[data-office-bars="slant"] ${BAR_BOX}{border-radius:0!important;clip-path:polygon(0 0,100% 0,calc(100% - 16px) 100%,0 100%)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c)[style*="--o-bar"]:not([data-office-bars="off"]) ${BAR_PSEUDO},
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c)[style*="--o-bar"]:not([data-office-bars="off"]) ${BAR_BOX}{background:var(--o-bar)!important;filter:none!important}

/* Side buttons: the building's floors down the left. */
${H}[data-office-buttons="pill"] .weered-left-link{border-radius:999px!important}
${H}[data-office-buttons="cut"] .weered-left-link{border-radius:0!important;clip-path:polygon(9px 0,100% 0,100% calc(100% - 9px),calc(100% - 9px) 100%,0 100%,0 9px)!important}
${H}[data-office-buttons="chevron"] .weered-left-link{border-radius:0!important;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,10px 50%)!important;padding-left:18px!important}

/* Cut corners on the big surfaces. */
html[data-pro-host][data-office-shape="cut"]{--o-r:0px;--o-r-s:0px}
${H}[data-office-shape="cut"] :is(${PANES}, main.weered-center, ${CENTRE}, ${CARDS}){
  clip-path:polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)!important}

/* Behind: a drafting grid, or the plain base. */
${H}[data-office-backdrop="grid"]{
  background:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px) 0 0/34px 34px,
    linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px) 0 0/34px 34px,var(--o-0a1d35)!important}
`;
