// One set of corners and one typeface for the whole of the office's own host
// (James, 2026-12-01: "squaring up the corners everywhere. softcorners. Use the
// Weered Font across it."). Joined LAST to the office skin
// (components/officeSkinCss.ts), so it settles what every sheet before it, and
// every inline style, left at a dozen different radii, pills and slanted bars.
//
// Two settings, read from <html>, which a member's own look sets
// (lib/officeLook.ts) and which default to soft corners in Weered's own type:
//   data-office-shape  soft (default) | round | square
//   data-office-font   rajdhani (default) | condensed | serif | stencil | clean | mono
//
// Big surfaces (rails, the centre, cards, panels, the chat) take --o-r; every
// other thing with a corner takes --o-r-s. Pictures, avatars and anything
// drawn as a circle keep their own shape.
export const OFFICE_SHAPE_CSS = String.raw`

/* ============ CORNERS AND TYPE ============ */
html[data-pro-host]{
  --o-r:12px;--o-r-s:7px;
  --o-font:var(--font-rajdhani),"Rajdhani",system-ui,sans-serif;
  --o-font-weight:500;
}
html[data-pro-host][data-office-shape="round"]{--o-r:18px;--o-r-s:999px}
html[data-pro-host][data-office-shape="square"]{--o-r:0px;--o-r-s:0px}
html[data-pro-host][data-office-font="condensed"]{--o-font:var(--font-barlow),"Barlow Condensed",sans-serif}
html[data-pro-host][data-office-font="serif"]{--o-font:var(--font-cormorant),"Cormorant Garamond",Georgia,serif;--o-font-weight:500}
html[data-pro-host][data-office-font="stencil"]{--o-font:var(--font-saira-stencil),"Saira Stencil One",Bahnschrift,sans-serif;--o-font-weight:400}
html[data-pro-host][data-office-font="clean"]{--o-font:"Inter","Segoe UI",system-ui,sans-serif;--o-font-weight:400}
html[data-pro-host][data-office-font="mono"]{--o-font:"DM Mono",ui-monospace,monospace;--o-font-weight:400}

/* Every corner: the small radius. Two ids in each rule: Weered's own sheets
   hold some corners and type with one (:not(#nb)). */
html[data-pro-host]:not(#o-a):not(#o-b) body *:not(img):not(video):not(canvas):not(iframe):not(svg):not(svg *)
  :not([class*="avatar"]):not([class*="avatar"] *):not([class*="-face"]):not([style*="50%"]):not([data-keep-shape]){
  border-radius:var(--o-r-s)!important;
}
/* The big surfaces: the large one. */
html[data-pro-host]:not(#o-a):not(#o-b) :is(
  aside.weered-left, aside.weered-right, main.weered-center, .weered-dock, .weered-sheet,
  .ofc-card, .ofc-mcard, .ofc-building, .ofc-lead, .office-frontdesk, .ofc-floor > section,
  .weered-lobby-body, .weered-lobby-chatstage, .weered-chat-layout, .lobby-chat-drawer,
  .weered-room-card, .weered-rr-room-card, .weered-rr-mod-panel, .weered-left-section,
  .weered-shell-design-panel, .weered-shell-design-bar, .ofc-design, [role="dialog"]
){border-radius:var(--o-r)!important}
/* Pictures and plates that fill a card take the card's corners. */
html[data-pro-host]:not(#o-a):not(#o-b) :is(.ofc-lead-plate, .ofc-lead-scrim, .ofc-mcard-banner){border-radius:inherit!important}
html[data-pro-host]:not(#o-a):not(#o-b) :is(.ofc-card, .ofc-lead, .ofc-mcard, .office-frontdesk, .weered-room-card, .weered-rr-room-card){overflow:hidden}
/* No slanted or cut-off bars: section heads are plain soft bars. */
html[data-pro-host]:not(#o-a):not(#o-b) body *:not(svg):not(svg *):not([class*="sr-only"]):not(.visually-hidden):not([data-keep-shape]){clip-path:none!important}
html[data-pro-host]:not(#o-a):not(#o-b) [class*="-section"]::before, html[data-pro-host]:not(#o-a):not(#o-b) [class*="-section"]::after,
html[data-pro-host]:not(#o-a):not(#o-b) [class*="-head"]::before, html[data-pro-host]:not(#o-a):not(#o-b) [class*="-head"]::after,
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence::before, html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence::after{border-radius:var(--o-r-s)!important;clip-path:none!important}

/* Type: Weered's own, everywhere but code. */
html[data-pro-host]:not(#o-a):not(#o-b) body, html[data-pro-host]:not(#o-a):not(#o-b) body svg :is(text, tspan), html[data-pro-host]:not(#o-a):not(#o-b) body *:not(svg *):not(code):not(pre):not(kbd):not(samp):not([class*="mono"]){
  font-family:var(--o-font)!important;
}
html[data-pro-host]:not(#o-a):not(#o-b) body{font-weight:var(--o-font-weight)}
/* Titles that were set in the serif keep their weight and size in the new type. */
html[data-pro-host]:not(#o-a):not(#o-b) :is(.weered-ubar-hey, .weered-hero-name, .ofc-title, .ofc-lead-title, .ofc-mcard-name, h1, h2, h3){
  font-weight:600!important;letter-spacing:.01em!important;
}
`;
