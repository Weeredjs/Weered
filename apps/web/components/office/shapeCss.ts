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
  --o-r:10px;--o-r-s:4px;--o-r-t:2px;
  --o-font:var(--font-rajdhani),"Rajdhani",system-ui,sans-serif;
  --o-font-weight:500;
}
/* Round: 14px, never a full pill. The small corner goes on every box in the
   page, and a whole panel at 999px was an egg with its text cut off. */
html[data-pro-host][data-office-shape="round"]{--o-r:18px;--o-r-s:14px;--o-r-t:999px}
html[data-pro-host][data-office-shape="square"]{--o-r:0px;--o-r-s:0px;--o-r-t:0px}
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
/* A pop-up's dimmed page runs edge to edge. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.ofc-dir-veil, .ofc-setup-veil){border-radius:0!important}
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

/* ============ SHARP, NOT PILLS (James 2026-12-10) ============ */
/* "Not pills. They are everywhere, on everyone's site ... something more
   unique, sharp and professional", after the booking page's day and time
   tiles. Controls are tiles: a hairline, a flat fill, small square corners
   (--o-r-s, 4px). Tags are square-cornered labels (--o-r-t, 2px). Nothing is
   a capsule unless a member picks round corners for their own look. Four ids:
   these settle what the rail's corner and the room layers say with three. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) :is(.ofc-ucard-chip, .frl-pill, .ofc-office-bar, .ofc-office-knock, .ofc-office-shelf, .ofc-setup-person, .ofc-spot,
  .ofc-door, .ofc-chip, .ofc-ticker-clock, .ofc-mcard-edit, .ofc-member, .ofc-nav-edit, .ofc-getone, .ars-pill, .ofc-forum-switch,
  .ofc-setup-bar, .ofc-mate-fab){border-radius:var(--o-r-s)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) :is(.ofc-desk-tag, .ofc-setup-chip, .ofc-dir-h span, .ofc-ucard-plus, .frl-tag){border-radius:var(--o-r-t)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-desk-tag{letter-spacing:.08em}
/* The insurer desk: each sign-in door a small tile, like a time slot. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-carrier-doors{gap:5px;margin-top:4px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) a.ofc-carrier-door{display:inline-flex;align-items:center;height:22px;padding:0 8px;font-size:11px;font-weight:600;
  color:rgba(222,231,242,.9)!important;text-decoration:none;background:rgba(255,255,255,.04)!important;
  border:1px solid rgba(255,255,255,.14)!important;border-radius:var(--o-r-t)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) a.ofc-carrier-door:hover{color:#fff!important;border-color:color-mix(in srgb,var(--o-c6a15b) 65%,transparent)!important;
  background:color-mix(in srgb,var(--o-c6a15b) 10%,transparent)!important}
/* The insurer's own icon on a white tile, the same size for all of them. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-plate.has-logo{width:32px;height:32px;padding:3px;background:#fff!important;border:0!important;box-shadow:none;border-radius:var(--o-r-s)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-plate.has-logo img{width:100%;height:100%;object-fit:contain;border-radius:var(--o-r-t)!important}
/* The account corner: the firm's mark beside its name and the status. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-ucard-co{display:flex;align-items:center;gap:10px;min-width:0}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-ucard-co > span[aria-hidden]{width:32px!important;height:32px!important;border-radius:var(--o-r-s)!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c):not(#o-d) .ofc-ucard-co > span[aria-hidden] img{padding:2px!important}
`;
