// The Review Room skin — the single stylesheet that turns the Weered chrome into
// the ECEB advisory office. Injected by RootFrame as the LAST node in <body>
// (see the ensureStyle/MutationObserver machinery there) so it wins the cascade
// over component <style> blocks and the press theme.
//
// Every rule is scoped under html[data-office-skin]; off the gate this file has
// zero effect. Mechanics preserved from the battle-tested original:
//   - inline purple matched in the BROWSER-NORMALIZED "rgb(124, 58, 237)" comma-space
//     form (hex in a style attr serializes to that; no-space forms match nothing)
//   - SVG data-URI section banners recolored via filter on the ::before/::after of
//     [class*="-section"] / [class*="-head"] / [class*="weered-uc"] / .weered-presence
//   - .weered-usercorner + .weered-presence-head whole-wrapper filters
//   - .weered-rail-logo img content-swap to the ECEB anchor
//   - Tailwind violet/purple/indigo class neutralizers
// Colors are re-tuned from the old brass/gunmetal to the ink-navy token set.

import { OFFICE_FLOOR_CSS } from "./office/floorCss";
import { OFFICE_FEED_CSS } from "./office/feed/feedCss";
import { OFFICE_COMMONS_CSS } from "./office/commonsCss";
import { BUILDING_CSS } from "./office/building/buildingCss";
import { OFFICE_ROOM_CSS } from "./office/roomCss";
import { OFFICE_DESIGN_CSS } from "./office/designCss";
import { OFFICE_SHAPE_CSS } from "./office/shapeCss";
import { OFFICE_WINDOW_CSS } from "./office/windowCss";
import { OFFICE_LOOK_CSS } from "./office/lookCss";
import { OFFICE_BRAND_CSS } from "./office/brandCss";
import { OFFICE_PROFILE_CSS } from "./office/profileCss";
import { OFFICE_DIRECTORY_CSS } from "./office/directoryCss";
import { OFFICE_VARS_CSS } from "@/lib/officeLooks";

// Weered's light purples, as words. Set inline they come back from the browser as
// "color: rgb(196, 181, 253)", first in the style or after another setting (the
// space in front is what tells a colour from a border-color).
const PURPLE_WORDS = [
  "216, 180, 254",
  "196, 181, 253",
  "167, 139, 250",
  "233, 213, 255",
  "221, 214, 254",
  "139, 92, 246",
]
  .flatMap((c) =>
    [`rgb(${c}`, `rgba(${c}`].flatMap((v) => [`[style^="color: ${v}"]`, `[style*=" color: ${v}"]`]),
  )
  .join(",");

const SKIN = `
/* The Commons (2026-11-29): on the office's own host, nothing that leads off
   to Weered (making a Weered account, its guide). */
html[data-pro-host] [data-pro-hide]{display:none!important}
/* The building (2026-11-29): the bar is the building's and a floor's name is
   set like a name plate, in the office's serif, not Weered's poster type. */
html[data-pro-host] .weered-ubar-hello{color:rgba(163,180,202,.72)!important;letter-spacing:.16em!important}
html[data-pro-host] .weered-ubar-hey{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;font-weight:400!important;letter-spacing:0!important}
html[data-pro-host] .weered-ubar-hey span{color:var(--o-d9b878)!important;-webkit-text-fill-color:var(--o-d9b878)!important;background:none!important}
html[data-pro-host] .weered-hero-name{font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;font-size:34px!important;font-weight:400!important;line-height:1.1!important;letter-spacing:0!important;text-transform:none!important}
@media (max-width:640px){
  html[data-pro-host] .weered-hero-name{font-size:26px!important}
  html[data-pro-host] .weered-ubar-hello{letter-spacing:.06em!important}
}
/* chrome-min's active-tab tick is Weered purple; in the office it's gold. */
html[data-office-skin] .weered-tab-btn.is-active::after,
html[data-office-skin] .weered-modules-tab.is-active::after{background:var(--o-c6a15b)!important}
/* ============ TOKENS ============ */
html[data-office-skin]{
  /* Fathom design tokens — shared with office-only components */
  --fathom-ink:var(--o-0a1d35);--fathom-panel:var(--o-122a4a);--fathom-hairline:var(--o-1e3a5f);
  --fathom-gold:var(--o-c6a15b);--fathom-gold-bright:var(--o-d9b878);
  --fathom-gold-grad:linear-gradient(180deg,var(--o-d9b878),var(--o-c6a15b) 55%,var(--o-a8853f));
  --fathom-paper:#F7F4EC;--fathom-paper-ink:var(--o-10233f);
  --fathom-text:rgba(236,242,250,.95);--fathom-muted:rgba(163,180,202,.72);
  --fathom-hot:#B54A44;--fathom-warn:#C99B3F;--fathom-good:#3E7D5C;
  --fathom-ease:cubic-bezier(0.22,0.61,0.36,1);
  --fathom-serif:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif;
  --fathom-ui:'Segoe UI',Inter,system-ui,-apple-system,sans-serif;
  /* Weered var remap — everything downstream of the vars inherits the room */
  --weered-bg:var(--o-0a1d35)!important;--weered-panel:var(--o-122a4a)!important;--weered-panel2:var(--o-0e2340)!important;
  --weered-border:var(--o-1e3a5f)!important;--weered-border2:var(--o-2c4e7c)!important;
  --weered-text:rgba(236,242,250,.95)!important;--weered-muted:rgba(163,180,202,.72)!important;
  --weered-accent-1:var(--o-c6a15b)!important;--weered-accent-2:var(--o-a8853f)!important;
  --weered-accent-bg:color-mix(in srgb,var(--o-c6a15b) 12%,transparent)!important;--weered-accent-ring:color-mix(in srgb,var(--o-c6a15b) 32%,transparent)!important;
  --weered-accent-grad:linear-gradient(180deg,var(--o-d9b878),var(--o-c6a15b) 55%,var(--o-a8853f))!important;
  --weered-accent-text:color-mix(in srgb,var(--o-d9b878) 95%,transparent)!important;
  --weered-scrollbar-track:rgba(255,255,255,.04)!important;
  --weered-scrollbar-thumb:rgba(163,180,202,.24)!important;
  --weered-scrollbar-thumb-hover:rgba(163,180,202,.40)!important;
  /* chrome-min re-declares these with !important at equal specificity; this sheet
     is injected last so these win. --weered-user-panel-accent/-bg color the
     chamfered section banners (the "chevron hats") + backplates directly — the
     geometry (clip-path taper, insets) is chrome-min's and stays untouched. */
  --weered-accent:var(--o-c6a15b)!important;
  --weered-user-panel-accent:var(--o-16345c)!important;
  --weered-user-panel-bg:var(--o-0f2440)!important;
}

/* ============ GROUND + TYPE ============ */
html[data-office-skin] body{
  background:var(--o-0a1d35)!important;color:rgba(236,242,250,.95)!important;
  font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;
  font-variant-numeric:tabular-nums lining-nums;
}
html[data-office-skin] button,html[data-office-skin] input,
html[data-office-skin] textarea,html[data-office-skin] select{
  font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;
}
/* Figures: serif display numerals, always tabular */
html[data-office-skin] .fathom-fig,html[data-office-skin] [data-fathom-fig]{
  font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;
  font-variant-numeric:tabular-nums lining-nums!important;
}
html[data-office-skin] a{color:rgba(236,242,250,.92);}
html[data-office-skin] a:hover{color:var(--o-d9b878);}
html[data-office-skin] ::selection{background:color-mix(in srgb,var(--o-c6a15b) 28%,transparent);color:rgba(236,242,250,.98);}
html[data-office-skin] h1,html[data-office-skin] h2,html[data-office-skin] h3,
html[data-office-skin] h4,html[data-office-skin] strong,html[data-office-skin] legend,
html[data-office-skin] label{color:rgba(236,242,250,.95);}

/* ============ MILLED PANELS ============ */
/* Press paints these with an explicit dark gradient (not the var), so override the
   surfaces directly: lifted navy, top inner-highlight hairline, weighted shadow. */
html[data-office-skin] .weered-panel,html[data-office-skin] .weered-panel2,
html[data-office-skin] .weered-left,html[data-office-skin] .weered-right,
html[data-office-skin] .weered-icon-strip,
html[data-office-skin] .weered-overlay-panel{
  background:linear-gradient(180deg,var(--o-152f52) 0%,var(--o-122a4a) 100%)!important;
  border:0!important;border-radius:8px!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-1e3a5f),0 8px 24px rgba(0,0,0,.35)!important;
}
html[data-office-skin] .weered-usercorner{
  background:linear-gradient(180deg,var(--o-152f52) 0%,var(--o-122a4a) 100%)!important;border:0!important;border-radius:8px!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-1e3a5f),0 8px 24px rgba(0,0,0,.35)!important;
}
html[data-office-skin] .weered-usercorner:hover{background:linear-gradient(180deg,var(--o-173357) 0%,var(--o-142c4e) 100%)!important;border-color:transparent!important;}
/* Chevron sections (.weered-left-section / .weered-presence): chrome-min draws them
   as a tapered banner "hat" (::before, inset right:8px) over a backplate (::after,
   inset right:24px) — DELIBERATELY narrower than the section box. Never ring or
   radius the section itself: any outline traces the invisible full-width box and
   floats past the visible plates (the "borders all around" bug). Color comes from
   the --weered-user-panel-* vars in the token block; geometry stays chrome-min's. */
html[data-office-skin] .weered-left-section,html[data-office-skin] .weered-presence{
  background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;
}
html[data-office-skin] .weered-rr-create-panel,html[data-office-skin] .weered-rr-mod-panel,
html[data-office-skin] .weered-lobby-tabs,html[data-office-skin] .weered-dock-tabs{
  background:var(--o-0c2140)!important;border:0!important;border-radius:6px!important;
  box-shadow:inset 0 1px 2px rgba(0,0,0,.35),0 0 0 1px var(--o-1e3a5f)!important;
}
html[data-office-skin] .weered-dock{
  background:linear-gradient(180deg,var(--o-152f52) 0%,var(--o-122a4a) 100%)!important;border:0!important;border-radius:8px!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-1e3a5f),0 8px 24px rgba(0,0,0,.35)!important;
}
html[data-office-skin] .weered-lobby-grid > *{
  background:linear-gradient(180deg,var(--o-152f52) 0%,var(--o-122a4a) 100%)!important;border:0!important;border-radius:8px!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-1e3a5f),0 8px 24px rgba(0,0,0,.35)!important;
  transform:none!important;
}
html[data-office-skin] .weered-lobby-grid > *:hover{
  transform:none!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-2c4e7c),0 8px 24px rgba(0,0,0,.35)!important;
}
html[data-office-skin] .weered-hero-content::before{background:var(--o-1e3a5f)!important;box-shadow:none!important;}

/* ============ KICKERS (section labels) ============ */
html[data-office-skin] .weered-left-title,html[data-office-skin] .weered-presence-title,
html[data-office-skin] .weered-rr-section-title,html[data-office-skin] .weered-rr-create-title,
html[data-office-skin] .weered-dock-title{
  background:transparent!important;color:rgba(163,180,202,.72)!important;
  font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;
  font-size:11px!important;font-weight:600!important;letter-spacing:.12em!important;
  text-transform:uppercase!important;text-shadow:none!important;box-shadow:none!important;
  border-color:var(--o-1e3a5f)!important;
}
/* Kill the press theme's editorial slash; keep a quiet hairline rule after */
html[data-office-skin] .weered-left-title::before,html[data-office-skin] .weered-presence-title::before,
html[data-office-skin] .weered-rr-section-title::before{content:none!important;}
html[data-office-skin] .weered-left-title::after,html[data-office-skin] .weered-presence-title::after,
html[data-office-skin] .weered-rr-section-title::after{
  background:linear-gradient(90deg,var(--o-1e3a5f) 0%,color-mix(in srgb,var(--o-1e3a5f) 0%,transparent) 100%)!important;height:1px!important;
}
html[data-office-skin] .weered-left-title,html[data-office-skin] .weered-presence-head{border-bottom-color:var(--o-1e3a5f)!important;}

/* ============ LEFT RAIL — hairlines, not boxes ============ */
html[data-office-skin] .weered-left-link{
  background:transparent!important;border:0!important;border-radius:6px!important;
  color:rgba(236,242,250,.85)!important;font-weight:600!important;letter-spacing:.01em!important;
  box-shadow:none!important;transform:none!important;
  transition:background-color 260ms cubic-bezier(0.22,0.61,0.36,1),color 260ms cubic-bezier(0.22,0.61,0.36,1)!important;
}
html[data-office-skin] .weered-left-link:hover{
  background:rgba(255,255,255,.04)!important;color:rgba(236,242,250,.98)!important;
  transform:none!important;box-shadow:none!important;
}
/* Active nav/tab/card: flat lift + one satin-gold hairline (the surface's accent) */
html[data-office-skin] .weered-left-link-active,html[data-office-skin] .weered-dock-tab-active,
html[data-office-skin] .weered-rr-module-btn-active,html[data-office-skin] .weered-rr-room-card-active,
html[data-office-skin] .weered-lobby-tab-active{
  background:rgba(255,255,255,.05)!important;color:rgba(236,242,250,.95)!important;
  transform:none!important;animation:none!important;
  box-shadow:inset 0 -2px 0 var(--o-c6a15b)!important;
}
/* Press paints an amber topper strip on actives — remove it */
html[data-office-skin] .weered-left-link-active::before,html[data-office-skin] .weered-dock-tab-active::before,
html[data-office-skin] .weered-rr-module-btn-active::before,html[data-office-skin] .weered-rr-room-card-active::before,
html[data-office-skin] .weered-lobby-tab-active::before{display:none!important;content:none!important;}
/* chrome-min's ".weered-left .weered-left-link-active" purple outranks the generic
   actives rule above — match its specificity (this sheet is later, so it wins).
   Nav actives read from a gold LEFT edge (an underline looks odd on full-width rows). */
html[data-office-skin] .weered-left .weered-left-link-active{
  background:rgba(255,255,255,.05)!important;border-color:transparent!important;
  color:rgba(236,242,250,.95)!important;
  box-shadow:inset 2px 0 0 var(--o-c6a15b)!important;
}
html[data-office-skin] .weered-rr-room-card-active{box-shadow:inset 2px 0 0 var(--o-c6a15b),0 0 0 1px var(--o-1e3a5f)!important;}

/* ============ BUTTONS + INPUTS ============ */
html[data-office-skin] .weered-btn,html[data-office-skin] .weered-btnX,
html[data-office-skin] .weered-uc-action,html[data-office-skin] .weered-rr-primary,
html[data-office-skin] .weered-rr-join,html[data-office-skin] .weered-rr-mod-panel button,
html[data-office-skin] .weered-dock-close,html[data-office-skin] .weered-dock-compose,
html[data-office-skin] .weered-dock-send{
  background:linear-gradient(180deg,var(--o-173254) 0%,var(--o-122a4a) 100%)!important;border:0!important;border-radius:6px!important;
  color:rgba(236,242,250,.9)!important;font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;
  font-weight:600!important;letter-spacing:.02em!important;text-transform:none!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-1e3a5f)!important;transform:none!important;
  transition:box-shadow 260ms cubic-bezier(0.22,0.61,0.36,1),color 260ms cubic-bezier(0.22,0.61,0.36,1)!important;
}
html[data-office-skin] .weered-btn:hover,html[data-office-skin] .weered-uc-action:hover,
html[data-office-skin] .weered-rr-primary:hover,html[data-office-skin] .weered-rr-join:hover,
html[data-office-skin] .weered-dock-compose:hover,html[data-office-skin] .weered-dock-send:hover{
  background:linear-gradient(180deg,var(--o-1b3a61) 0%,var(--o-152f52) 100%)!important;color:rgba(236,242,250,.98)!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 0 0 1px var(--o-2c4e7c)!important;transform:none!important;
}
html[data-office-skin] .weered-rr-primary-solid{
  background:linear-gradient(180deg,var(--o-173254) 0%,var(--o-122a4a) 100%)!important;color:rgba(236,242,250,.95)!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important;
}
html[data-office-skin] input,html[data-office-skin] textarea,html[data-office-skin] select,
html[data-office-skin] .weered-input,html[data-office-skin] .weered-presence-search{
  background:var(--o-0c2140)!important;border:1px solid var(--o-1e3a5f)!important;border-radius:6px!important;
  color:rgba(236,242,250,.95)!important;box-shadow:inset 0 1px 2px rgba(0,0,0,.35)!important;
}
html[data-office-skin] input:focus,html[data-office-skin] textarea:focus,html[data-office-skin] select:focus{
  border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important;
  box-shadow:inset 0 1px 2px rgba(0,0,0,.35),0 0 0 3px color-mix(in srgb,var(--o-c6a15b) 18%,transparent)!important;
}
html[data-office-skin] input::placeholder,html[data-office-skin] textarea::placeholder{color:rgba(163,180,202,.5)!important;}
html[data-office-skin] .weered-rr-id-chip{
  background:var(--o-0c2140)!important;border:0!important;color:rgba(163,180,202,.72)!important;
  box-shadow:inset 0 1px 2px rgba(0,0,0,.35),0 0 0 1px var(--o-1e3a5f)!important;
}
html[data-office-skin] .weered-rr-status-chip{
  background:var(--o-0c2140)!important;border:0!important;color:color-mix(in srgb,var(--o-d9b878) 90%,transparent)!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.04),0 0 0 1px var(--o-1e3a5f)!important;
}

/* ============ ROWS, CARDS, CHIPS ============ */
html[data-office-skin] .weered-rr-room-card,html[data-office-skin] .weered-rr-friend-row,
html[data-office-skin] .weered-rr-crew-row,html[data-office-skin] .weered-dock-thread{
  background:linear-gradient(180deg,var(--o-152f52) 0%,var(--o-122a4a) 100%)!important;border:0!important;border-radius:6px!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 0 0 1px var(--o-1e3a5f)!important;transform:none!important;
}
html[data-office-skin] .weered-rr-room-card:hover,html[data-office-skin] .weered-rr-friend-row:hover,
html[data-office-skin] .weered-rr-crew-row:hover,html[data-office-skin] .weered-dock-thread:hover{
  background:linear-gradient(180deg,var(--o-173357) 0%,var(--o-142c4e) 100%)!important;transform:none!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px var(--o-2c4e7c)!important;
}
html[data-office-skin] .weered-row:hover{background:rgba(255,255,255,.04)!important;border-color:var(--o-2c4e7c)!important;}
html[data-office-skin] .weered-row-active{background:rgba(255,255,255,.06)!important;border-color:var(--o-2c4e7c)!important;}
html[data-office-skin] a[href^="/room/"]:hover{border-color:var(--o-2c4e7c)!important;background:rgba(255,255,255,.03)!important;}
html[data-office-skin] .weered-chip-purple,html[data-office-skin] .weered-badge-god{
  background:rgba(255,255,255,.05)!important;border-color:var(--o-1e3a5f)!important;color:rgba(236,242,250,.9)!important;
}
html[data-office-skin] .weered-avatar{box-shadow:0 0 0 1px rgba(255,255,255,.12)!important;}
html[data-office-skin] .weered-mark{box-shadow:none!important;}
html[data-office-skin] .weered-mark-paid,html[data-office-skin] .weered-mark-owner,
html[data-office-skin] .weered-mark-god{background:rgba(163,180,202,.6)!important;border-color:rgba(163,180,202,.4)!important;}
html[data-office-skin] .weered-name-paid,html[data-office-skin] .weered-name-owner{color:rgba(236,242,250,.92)!important;}
html[data-office-skin] .weered-dock-bubble{background:var(--o-142c4e)!important;border:0!important;box-shadow:0 0 0 1px var(--o-1e3a5f)!important;}
html[data-office-skin] .weered-dock-bubble div{color:rgba(236,242,250,.92)!important;}
html[data-office-skin] .weered-dock-bubble-me{background:var(--o-1b3e6b)!important;box-shadow:0 0 0 1px var(--o-2c4e7c)!important;}
html[data-office-skin] .weered-dock-bubble-me div{color:rgba(236,242,250,.95)!important;}
html[data-office-skin] .weered-dock-conv-header{background:transparent!important;border-bottom:1px solid var(--o-1e3a5f)!important;}
html[data-office-skin] .weered-lobby-tab,html[data-office-skin] .weered-dock-tab{
  background:transparent!important;color:rgba(163,180,202,.72)!important;
  font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;
  font-weight:600!important;letter-spacing:.04em!important;
}
html[data-office-skin] .weered-lobby-tab:hover,html[data-office-skin] .weered-dock-tab:hover{color:rgba(236,242,250,.92)!important;}
html[data-office-skin] .weered-rr-module-btn{
  background:transparent!important;border:0!important;color:rgba(163,180,202,.72)!important;
  box-shadow:0 0 0 1px var(--o-1e3a5f)!important;
}
html[data-office-skin] .weered-rr-module-btn:hover{color:rgba(236,242,250,.92)!important;box-shadow:0 0 0 1px var(--o-2c4e7c)!important;}

/* ============ MODULE PILLS -> FLAT SEGMENTED CONTROL ============ */
/* The room-header pill row is inline-styled buttons inside a scroller that carries
   the distinctive inline "scrollbar-width: none". Active pills are the only ones
   whose serialized box-shadow contains "inset" (the accent glow) — that is the
   active hook. The glow dot inside the active pill is hidden; the state reads
   from the satin-gold underline alone. */
html[data-office-skin] div[style*="scrollbar-width: none"] > button{
  background:transparent!important;border:0!important;border-radius:0!important;
  color:rgba(163,180,202,.72)!important;box-shadow:none!important;
  padding:6px 12px 8px!important;font-weight:600!important;letter-spacing:.03em!important;
  transition:color 320ms cubic-bezier(0.22,0.61,0.36,1),box-shadow 320ms cubic-bezier(0.22,0.61,0.36,1)!important;
}
html[data-office-skin] div[style*="scrollbar-width: none"] > button:hover{
  background:transparent!important;color:rgba(236,242,250,.88)!important;
}
html[data-office-skin] div[style*="scrollbar-width: none"] > button:disabled{color:rgba(163,180,202,.35)!important;}
html[data-office-skin] div[style*="scrollbar-width: none"] > button[style*="inset"]{
  color:rgba(236,242,250,.95)!important;box-shadow:inset 0 -2px 0 var(--o-c6a15b)!important;
}
html[data-office-skin] div[style*="scrollbar-width: none"] > button span[style*="border-radius: 50%"]{display:none!important;}

/* ============ ICON STRIP + RAIL FURNITURE ============ */
html[data-office-skin] .weered-icon-strip-btn{
  background:transparent!important;color:rgba(163,180,202,.6)!important;
  border-radius:6px!important;box-shadow:none!important;transform:none!important;
}
html[data-office-skin] .weered-icon-strip-btn:hover{
  background:rgba(255,255,255,.05)!important;color:rgba(236,242,250,.9)!important;
  transform:none!important;box-shadow:none!important;
}
html[data-office-skin] .weered-icon-strip-btn-active{
  background:color-mix(in srgb,var(--o-c6a15b) 14%,transparent)!important;color:var(--o-d9b878)!important;box-shadow:none!important;
}
html[data-office-skin] .weered-rail-close,html[data-office-skin] .weered-rail-close:hover{
  border-color:var(--o-2c4e7c)!important;background:linear-gradient(180deg,var(--o-1b3a61),var(--o-152f52))!important;
  color:rgba(236,242,250,.9)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)!important;
}
html[data-office-skin] .weered-rail-tab{border-color:var(--o-1e3a5f)!important;}
html[data-office-skin] .weered-rail-tab:hover{border-color:var(--o-2c4e7c)!important;box-shadow:none!important;background:rgba(255,255,255,.03)!important;}
html[data-office-skin] .weered-rail-tab:hover .weered-rail-tab-label,
html[data-office-skin] .weered-overlay-close:hover{color:var(--o-d9b878)!important;}
html[data-office-skin] .weered-rail-tab-glow{animation:none!important;box-shadow:none!important;border-color:var(--o-1e3a5f)!important;}
/* chrome-min paints purple left-edge bars (inset box-shadows + a ::before strip) on
   the collapsed rail stack + quick tab — hairline navy at rest, gold on hover/active */
html[data-office-skin] .weered-rail-quick::before{background:var(--o-c6a15b)!important;}
html[data-office-skin] .weered-rail-quick,html[data-office-skin] .weered-rail-quick:hover{
  animation:none!important;
  box-shadow:inset 2px 0 0 var(--o-c6a15b),inset 0 1px 0 rgba(255,255,255,.05)!important;
}
html[data-office-skin] .weered-rail-stack .weered-rail-tab{box-shadow:inset 3px 0 0 var(--o-1e3a5f)!important;}
html[data-office-skin] .weered-rail-stack .weered-rail-tab:hover{box-shadow:inset 3px 0 0 var(--o-c6a15b)!important;}
/* chrome-min re-purples the dock's accent vars at .weered-dock/.weered-dock-tabs level */
html[data-office-skin] .weered-dock,html[data-office-skin] .weered-dock-tabs{
  --weered-accent:var(--o-c6a15b)!important;
  --weered-accent-text:color-mix(in srgb,var(--o-d9b878) 95%,transparent)!important;
  --weered-accent-bg:color-mix(in srgb,var(--o-c6a15b) 14%,transparent)!important;--weered-accent-ring:color-mix(in srgb,var(--o-c6a15b) 40%,transparent)!important;
}
html[data-office-skin] .weered-modules-chip{background:rgba(255,255,255,.05)!important;color:rgba(163,180,202,.8)!important;}
html[data-office-skin] .weered-overlay-close:hover{background:color-mix(in srgb,var(--o-c6a15b) 12%,transparent)!important;border-color:color-mix(in srgb,var(--o-c6a15b) 30%,transparent)!important;}
html[data-office-skin] .weered-mobile-nav-btn{color:rgba(163,180,202,.6)!important;}
html[data-office-skin] .weered-mobile-nav-btn-active{background:rgba(255,255,255,.06)!important;color:rgba(236,242,250,.95)!important;}
html[data-office-skin] .weered-chat-fullscreen-cta{animation:none!important;}
html[data-office-skin] .weered-chat-fullscreen-cta:hover{
  background:linear-gradient(180deg,var(--o-1b3a61),var(--o-152f52))!important;border-color:var(--o-2c4e7c)!important;transform:none!important;
}
html[data-office-skin] .weered-chat-fullscreen .weered-chat-members{border-left-color:var(--o-1e3a5f)!important;background:color-mix(in srgb,var(--o-0a1d35) 50%,transparent)!important;}

/* ============ ANCHOR MARK — quiet emboss, no glow ============ */
html[data-office-skin] .weered-rail-logo img,
html[data-office-skin] .weered-rail-logo:hover img{
  content:url("/brand/eceb-anchor-chrome.svg");object-fit:contain;
  filter:drop-shadow(0 -1px 0 rgba(255,255,255,.2)) drop-shadow(0 1px 1px rgba(0,0,0,.55))!important;
}
html[data-office-skin] .weered-rail-logo:hover{transform:none!important;}

/* ============ BANNER RECOLOR — vars, not filters ============ */
/* In rooms (chrome-min) the chamfered banners are FLAT fills of
   --weered-user-panel-accent / -bg, remapped to navy in the token block; the old
   grayscale/sepia/hue-rotate filters double-processed those flats into blue-shifted
   mud and are gone. Kept only for the UserCorner tier art (an actual SVG/image the
   vars cannot reach) — and UserCorner only renders outside office rooms anyway. */
html[data-office-skin] [class*="weered-uc"]::before,html[data-office-skin] [class*="weered-uc"]::after{
  filter:grayscale(1) sepia(1) hue-rotate(178deg) saturate(1.2) brightness(.92)!important;
}
/* The uc banner ground itself (tier art / custom banner) -> plain lifted navy */
html[data-office-skin] .weered-uc-banner{background:linear-gradient(180deg,var(--o-16335b) 0%,var(--o-122a4a) 100%)!important;}

/* ============ INLINE PURPLE (browser-normalized comma-space form) ============ */
html[data-office-skin] [style*="124, 58, 237"],
html[data-office-skin] [style*="88, 0, 229"],
html[data-office-skin] [style*="167, 139, 250"],
html[data-office-skin] [style*="139, 92, 246"],
html[data-office-skin] [style*="216, 180, 254"],
html[data-office-skin] [style*="196, 181, 253"],
html[data-office-skin] [style*="109, 40, 217"],
html[data-office-skin] [style*="91, 33, 182"],
html[data-office-skin] [style*="76, 29, 149"]{
  /* NAVY wash, not gold: gold-tinted washes on large surfaces (the voice banner,
     the bottom module bar) read as olive/brown against the ink ground. Gold stays
     reserved for the few deliberate accents declared explicitly. */
  background-image:none!important;background-color:color-mix(in srgb,var(--o-1e3a5f) 42%,transparent)!important;
  border-color:var(--o-2c4e7c)!important;box-shadow:none!important;
}
/* Solid purple buttons (Join voice #7c3aed -> rgb(124, 58, 237)): lifted navy key
   with a single gold hairline — gold is never a fill in this room */
html[data-office-skin] button[style*="124, 58, 237"]{
  background:linear-gradient(180deg,var(--o-173357) 0%,var(--o-122a4a) 100%)!important;color:rgba(236,242,250,.95)!important;
  border-color:transparent!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px color-mix(in srgb,var(--o-c6a15b) 50%,transparent)!important;
}

/* Purple words, the same: the gold the class names below get */
html[data-office-skin] :is(${PURPLE_WORDS}){color:color-mix(in srgb,var(--o-d9b878) 95%,transparent)!important;}
/* The handle that hides the left column (51-start.css) */
html[data-office-skin] .weered-left-handle > button{
  color:color-mix(in srgb,var(--o-d9b878) 85%,transparent)!important;
  border-color:color-mix(in srgb,var(--o-c6a15b) 40%,transparent)!important;box-shadow:none!important;
}
html[data-office-skin] .weered-left-handle > button:is(:hover,:focus-visible){
  color:#fff!important;background:color-mix(in srgb,var(--o-c6a15b) 22%,var(--o-122a4a))!important;
  border-color:color-mix(in srgb,var(--o-c6a15b) 75%,transparent)!important;
}
/* The builder's box and its plan (54-build.css), drawn from one accent: on the
   office's own ground, its button the same navy key as the ones above */
html[data-office-skin] :is(.db,.bp){--db-accent:var(--o-c6a15b)!important;}
html[data-office-skin] :is(.db.is-panel,.bp){
  background:color-mix(in srgb,var(--o-0c2140) 85%,transparent)!important;
  border-color:var(--o-2c4e7c)!important;box-shadow:none!important;
}
html[data-office-skin] :is(.db .db-go,.bp .bp-go){
  background:linear-gradient(180deg,var(--o-173357) 0%,var(--o-122a4a) 100%)!important;color:rgba(236,242,250,.95)!important;
  border-color:transparent!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 0 0 1px color-mix(in srgb,var(--o-c6a15b) 50%,transparent)!important;
}

/* ============ TAILWIND VIOLET/PURPLE/INDIGO NEUTRALIZERS ============ */
html[data-office-skin] [class*="bg-violet"],html[data-office-skin] [class*="bg-purple"],html[data-office-skin] [class*="bg-indigo"],html[data-office-skin] [class*="bg-fuchsia"]{background-color:rgba(198,208,220,.08)!important;background-image:none!important;}
/* the live-presence dot stays a visible solid indicator (neutral steel, not a gold slab) */
html[data-office-skin] [class*="bg-violet-400"]{background-color:rgba(163,180,202,.7)!important;}
/* brand accents on active Broadcast/Walkthrough pills (Twitch purple, YouTube red serialize inline) */
html[data-office-skin] [style*="145, 70, 255"]{background-color:color-mix(in srgb,var(--o-1e3a5f) 42%,transparent)!important;border-color:var(--o-1e3a5f)!important;box-shadow:none!important;color:rgba(236,242,250,.95)!important;}
html[data-office-skin] [class*="text-violet"],html[data-office-skin] [class*="text-purple"],html[data-office-skin] [class*="text-indigo"]{color:color-mix(in srgb,var(--o-d9b878) 95%,transparent)!important;}
html[data-office-skin] [class*="border-violet"],html[data-office-skin] [class*="border-purple"],html[data-office-skin] [class*="border-indigo"]{border-color:var(--o-2c4e7c)!important;}
html[data-office-skin] [class*="from-violet"],html[data-office-skin] [class*="via-violet"],html[data-office-skin] [class*="to-violet"],
html[data-office-skin] [class*="from-purple"],html[data-office-skin] [class*="via-purple"],html[data-office-skin] [class*="to-purple"],
html[data-office-skin] [class*="from-indigo"],html[data-office-skin] [class*="via-indigo"],html[data-office-skin] [class*="to-indigo"]{
  --tw-gradient-from:color-mix(in srgb,var(--o-2c4e7c) 35%,transparent)!important;--tw-gradient-to:color-mix(in srgb,var(--o-2c4e7c) 5%,transparent)!important;
  --tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)!important;
}
/* shadow-[...purple...] glow utilities */
html[data-office-skin] [class*="shadow-"][class*="violet"],
html[data-office-skin] [class*="shadow-"][class*="124,58,237"]{box-shadow:none!important;}

/* ============ EVENT-ROOM SIGNATURE OFF (zero gaming residue) ============ */
html[data-office-skin] .weered-rr-room-card-event,html[data-office-skin] .weered-room-card-event{
  background:linear-gradient(180deg,var(--o-152f52) 0%,var(--o-122a4a) 100%)!important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 0 0 1px var(--o-1e3a5f)!important;
}
html[data-office-skin] .weered-rr-room-card-event::before,html[data-office-skin] .weered-rr-room-card-event::after,
html[data-office-skin] .weered-room-card-event::before,html[data-office-skin] .weered-room-card-event::after{display:none!important;}
html[data-office-skin] .weered-event-badge{animation:none!important;}

/* ============ HIDE GAMING TELLS ============ */
html[data-office-skin] .weered-uc-noto,
html[data-office-skin] .weered-uc-banner-tier,
html[data-office-skin] .weered-uc-notoriety{display:none!important;}
/* Paper balance nav entry (the /store left-rail link carries the wallet chip) */
html[data-office-skin] .weered-left-link[href="/store"]{display:none!important;}
/* "WEERED est. 2025" footer — the only margin-top:auto block in the left rail */
html[data-office-skin] .weered-left-inner > div[style*="margin-top: auto"]{display:none!important;}

/* ============ SCROLLBARS ============ */
html[data-office-skin] *::-webkit-scrollbar-thumb{background:rgba(163,180,202,.24)!important;background-clip:padding-box!important;}
html[data-office-skin] *::-webkit-scrollbar-thumb:hover{background:rgba(163,180,202,.40)!important;background-clip:padding-box!important;}
html[data-office-skin] *::-webkit-scrollbar-track{background:rgba(255,255,255,.03)!important;}
`;

// The landing floor's panels (components/office/floorCss.ts) come last, after
// the skin's general rules for inputs, links and buttons.
export const OFFICE_SKIN_CSS =
  OFFICE_VARS_CSS +
  SKIN +
  OFFICE_FLOOR_CSS +
  BUILDING_CSS +
  OFFICE_FEED_CSS +
  OFFICE_ROOM_CSS +
  OFFICE_DESIGN_CSS +
  OFFICE_WINDOW_CSS +
  OFFICE_LOOK_CSS +
  OFFICE_BRAND_CSS +
  OFFICE_COMMONS_CSS +
  OFFICE_PROFILE_CSS +
  OFFICE_DIRECTORY_CSS +
  OFFICE_SHAPE_CSS;
