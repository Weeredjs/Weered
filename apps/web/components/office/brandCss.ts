// The network's placeholder brand on the office's own host (Reply All, James
// 2026-12-01): the lockup over the welcome line, and the bubble where Weered's
// mark and the ECEB anchor used to sit in the rails. Joined to the office skin
// (components/officeSkinCss.ts) before the corners sheet. The Review Room keeps
// ECEB's anchor: it is not on these selectors.
export const OFFICE_BRAND_CSS = String.raw`

/* ============ REPLY ALL ============ */
html[data-pro-host] .weered-ubar-brand{display:block;height:24px;width:auto;margin:0 0 5px -3px}
@media (max-width:600px){
html[data-pro-host] .weered-ubar{gap:8px;padding:12px 12px 10px}
html[data-pro-host] .weered-ubar-greet{flex:1 1 0;min-width:0}
html[data-pro-host] .weered-ubar-hey{display:none}
html[data-pro-host] .weered-ubar-brand{width:110px;max-width:100%;margin:0;object-fit:contain;object-position:left center}
html[data-pro-host] .weered-ubar-actions{gap:6px}
}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-rail-logo img{content:url("/brand/replyall/icon.svg")!important;object-fit:contain}

/* Home (the Commons) is the network's front room: no Design, Admin, Invite or
   Report in its tab row. A firm's own floor keeps them for its owners. */
html[data-pro-host][data-office-floor="commons"] :is(.weered-lobby-design, .weered-lobby-admin, .weered-lobby-invite, .weered-lobby-report){display:none!important}

/* Staff wear the network's mark here, not Weered's rank badges. */
html[data-pro-host] :is(img[src*="/brand/roles/godfather.svg"], img[src*="/brand/roles/lieutenant.svg"], img[src*="/brand/roles/enforcer.svg"], img[src*="/brand/roles/medic.svg"]){content:url("/brand/replyall/icon.svg")}

/* The left rail's menu (components/office/OfficeNav.tsx). */
.ofc-nav, .ofc-nav-mine{display:flex;flex-direction:column;gap:6px}
.ofc-nav-head{margin:12px 2px 0;font-size:10.5px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:rgba(163,180,202,.72)}
.ofc-nav-hint{padding:0 4px 2px;font-size:11.5px;line-height:1.35;color:rgba(163,180,202,.7)}
html[data-pro-host] .ofc-nav-edit{padding:3px 9px;font-size:10.5px;font-weight:700;letter-spacing:.06em;cursor:pointer;
  color:var(--o-e6c98c);background:transparent;border:1px solid color-mix(in srgb,var(--o-c6a15b) 45%,transparent)}
html[data-pro-host] .ofc-nav-edit:hover{background:color-mix(in srgb,var(--o-c6a15b) 16%,transparent)}
.ofc-nav-form{display:flex;flex-direction:column;padding:10px;border:1px solid var(--o-1e3a5f);background:var(--o-0c2140)}
/* Buttons in the left rail, readable: Weered's slim rail (80-chrome-min.css)
   wipes every background in it, a gold Save included. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-btn{padding:6px 14px!important;font-size:12.5px!important;font-weight:700!important;
  opacity:1!important;cursor:pointer}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-btn.is-main{background:#EF9F27!important;color:#14121F!important;border:1px solid #EF9F27!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-btn.is-main:hover{background:#F6B04A!important}
/* Join voice (James 2026-12-05: "blinding"): a pale floor accent with white words glared. A tint of the accent, its edge, light words. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .weered-voice-join{background:color-mix(in srgb,var(--weered-room-accent,#EF9F27) 20%,rgba(8,18,34,.85))!important;
  border:1px solid color-mix(in srgb,var(--weered-room-accent,#EF9F27) 55%,transparent)!important;color:#EEF3F9!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .weered-voice-join:hover{background:color-mix(in srgb,var(--weered-room-accent,#EF9F27) 32%,rgba(8,18,34,.85))!important}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) :is(.weered-left, .weered-overlay-panel-left) .ofc-btn:not(.is-main){background:transparent!important;color:rgba(236,242,250,.92)!important;
  border:1px solid var(--o-2c4e7c)!important}

/* My office's settings (components/office/OfficeSettings.tsx) and its bar in the room. */
.ofc-seg{display:flex;flex-wrap:wrap;gap:4px}
html[data-pro-host] .ofc-seg-btn{padding:5px 9px;font-size:11.5px;font-weight:600;cursor:pointer;color:rgba(203,214,228,.9);
  background:var(--o-0a1d35,#0a1d35);border:1px solid var(--o-1e3a5f);border-radius:8px}
html[data-pro-host] .ofc-seg-btn.is-on{color:#fff;border-color:color-mix(in srgb,var(--o-c6a15b) 75%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 22%,transparent)}
/* Reply All's room setup (components/office/RoomSetup.tsx). */
.ofc-setup-veil{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,8,18,.72);backdrop-filter:blur(6px)}
.ofc-setup{width:min(640px,100%);max-height:100%;box-sizing:border-box;overflow:auto;display:flex;flex-direction:column;padding:20px 22px;border-radius:16px;
  background:var(--o-0c2140,#0c2140);border:1px solid var(--o-1e3a5f,#1e3a5f);box-shadow:0 30px 80px rgba(0,0,0,.5);color:#EEF3F9}
.ofc-setup-head{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:12px}
.ofc-setup-head h2{margin:2px 0 0;font-size:20px;font-weight:700}
.ofc-setup-kicker{font-size:10.5px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:rgba(163,180,202,.72)}
.ofc-setup-privacy{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
@media (max-width:560px){.ofc-setup-privacy{grid-template-columns:1fr}}
.ofc-setup-card{display:flex;flex-direction:column;gap:4px;text-align:left;padding:11px 12px;border-radius:12px;cursor:pointer;color:#EEF3F9;
  background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.1);font-size:12px;line-height:1.35}
.ofc-setup-card b{font-size:13.5px}
.ofc-setup-card span{color:rgba(203,214,228,.78)}
.ofc-setup-card .ofc-setup-card-icon{font-size:18px;color:inherit}
.ofc-setup-card.is-on{border-color:color-mix(in srgb,var(--o-c6a15b,#EF9F27) 80%,transparent);background:color-mix(in srgb,var(--o-c6a15b,#EF9F27) 14%,transparent)}
.ofc-setup-people{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;max-height:150px;overflow:auto}
.ofc-setup-person{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border-radius:999px;cursor:pointer;font-size:12.5px;color:#EEF3F9;
  background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1)}
.ofc-setup-person img,.ofc-setup-person>span{width:22px;height:22px;border-radius:50%;object-fit:cover;display:inline-flex;align-items:center;justify-content:center;background:#1e3a5f;font-size:11px}
.ofc-setup-person.is-on{border-color:#3fb950;background:rgba(63,185,80,.14)}
.ofc-setup-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.ofc-setup-chip{padding:3px 9px;border-radius:999px;font-size:11.5px;cursor:pointer;color:#EEF3F9;background:rgba(63,185,80,.16);border:1px solid rgba(63,185,80,.4)}
.ofc-setup-check{display:flex;align-items:center;gap:8px;font-size:13px;margin-top:5px;cursor:pointer}
.ofc-setup-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:18px}
.ofc-setup-foot .ofc-nav-hint{margin-right:auto}
.ofc-room-privacy{flex-shrink:0;margin-left:6px;font-size:12px}
/* The EVENT tag, wherever a room is listed: a small amber tag, its word
   centred (the trailing letter-space is made up on the left). Three ids: the
   corners sheet holds every corner with two. */
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .weered-event-badge{display:inline-flex!important;align-items:center;justify-content:center;
  height:16px;padding:0 5px 0 6px!important;margin-right:6px;vertical-align:1px;font-size:9px!important;line-height:1!important;font-weight:800!important;
  letter-spacing:.1em!important;text-transform:uppercase;border:0!important;background:#EF9F27!important;color:#14121F!important;
  box-shadow:none!important;min-width:0!important;width:auto!important;flex-shrink:0}
/* On a floor's room card the tag sits over the name, so the name keeps the
   whole line: a narrow card no longer cuts "Lounge" to "L". */
html[data-pro-host] .weered-room-card-name:has(> .weered-event-badge){flex-wrap:wrap;row-gap:3px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .weered-room-card-name > .weered-event-badge{margin-right:calc(100% - 50px)}
html[data-pro-host] .weered-room-card-name > .weered-event-badge + span{flex:1 1 auto;min-width:0}
/* A floor without Fathom (api lib/officeTenants.ts) shows no Fathom row. */
html[data-office-fathom="off"] .ofc-fathom-row{display:none!important}
/* A place's floor mark in My places and Recent shows at full strength. */
html[data-pro-host] .ofc-places .weered-left-link > span:first-child{opacity:1!important;display:inline-flex}
/* A floor's own block says who made it in the network's name. */
html[data-pro-host] .weered-block-made-w{display:none}
html[data-pro-host] .weered-block-made-ra{display:inline!important}
/* Weered's tiers aren't a professional's card. */
html[data-pro-host] .uhc-tier{display:none}
.ofc-spots{margin:2px 0 8px}
.ofc-spots-h{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;opacity:.55;margin-bottom:4px}
.ofc-spots-row{display:flex;flex-wrap:wrap;gap:4px}
.ofc-spot{padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:600;text-decoration:none;color:#F6C36A;background:rgba(239,159,39,.1);border:1px solid rgba(239,159,39,.35)}
.ofc-spot small{opacity:.7;font-weight:500}
.ofc-office-bar{position:fixed;left:50%;top:46px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:10px;
  padding:7px 8px 7px 14px;border-radius:999px;background:rgba(6,16,32,.88);border:1px solid rgba(255,255,255,.1);
  box-shadow:0 8px 28px rgba(0,0,0,.35);backdrop-filter:blur(10px);font-size:13px;color:#EEF3F9;max-width:calc(100vw - 24px)}
.ofc-office-bar b{font-weight:700}
.ofc-office-bar .ofc-office-door{font-size:12px;opacity:.75}
/* The call's people as a grid that fills the stage, a camera at least 280px
   wide in 16:9 (James 2026-12-10: "they are small to begin with"); one clicked
   spans the stage, and full screen shows the whole picture. */
html[data-pro-host] .weered-voice-grid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));grid-auto-rows:max-content;gap:10px!important;align-content:start}
html[data-pro-host] .weered-voice-card{width:auto!important;align-self:start!important}
html[data-pro-host] .weered-voice-cam{height:auto!important;aspect-ratio:16/9}
html[data-pro-host] .weered-voice-card.is-spot{grid-column:1/-1}
html[data-pro-host] .weered-voice-card.is-spot .weered-voice-cam{aspect-ratio:auto;height:min(56vh,720px)!important}
.weered-voice-cam:fullscreen{background:#000}
.weered-voice-cam:fullscreen video{object-fit:contain!important}
html[data-pro-host] .weered-voice-full{opacity:0;transition:opacity .15s}
html[data-pro-host] .weered-voice-card:hover .weered-voice-full,html[data-pro-host] .weered-voice-full:focus-visible{opacity:1}
/* A phone (James 2026-12-09, "A lot going on"): the office's status bar and
   Fathom's two buttons each take a line of the page, above and below the
   room, instead of floating over its title and its tabs. The room's own
   controls keep their words on one line, and two people sit side by side. */
@media (max-width:700px){
html[data-pro-host] .weered-center-body:has(>.ofc-office-bar,>.frl-bar,>.rec-banner){display:flex;flex-direction:column}
html[data-pro-host] .weered-center-body:has(>.ofc-office-bar,>.frl-bar,>.rec-banner)>div:not(.ofc-office-bar):not(.frl-bar):not(.rec-banner){flex:1 1 0;min-height:0}
.weered-center-body>.ofc-office-bar{position:static;transform:none;order:-1;flex-shrink:0;max-width:none;margin:8px 10px 4px;padding:6px 8px 6px 12px;
  border-radius:14px;flex-wrap:wrap;gap:6px 10px;box-shadow:none;backdrop-filter:none}
.ofc-office-pop,.ofc-office-knocks{top:96px}
html[data-pro-host] .weered-stage-head{flex-wrap:wrap;gap:8px}
html[data-pro-host] .weered-stage-ctl{flex-wrap:wrap}
html[data-pro-host] .weered-stage-ctl button{white-space:nowrap}
html[data-pro-host] .weered-voice-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}
.ofc-office-shelf{display:inline-flex;gap:2px;font-size:16px;line-height:1;padding:2px 6px;border-radius:999px;background:rgba(255,255,255,.06)}
.ofc-office-knocks{position:fixed;left:50%;top:92px;transform:translateX(-50%);z-index:62;display:flex;flex-direction:column;gap:6px}
.ofc-office-knock{display:flex;align-items:center;gap:10px;padding:8px 10px 8px 16px;border-radius:999px;font-size:13.5px;color:#EEF3F9;
  background:rgba(10,29,53,.96);border:1px solid rgba(239,159,39,.6);box-shadow:0 10px 30px rgba(0,0,0,.45);animation:ofcKnock .35s ease-out}
@keyframes ofcKnock{from{transform:translateY(-8px);opacity:0}to{transform:none;opacity:1}}
/* The front desk's board (components/office/FrontDesk.tsx): notices, rooms
   with people in them, what's new. */
.ofc-desk-board{list-style:none;margin:10px 0 0;padding:9px 0 0;display:flex;flex-direction:column;gap:7px;border-top:1px solid var(--o-1e3a5f,#1e3a5f)}
.ofc-desk-board li{display:flex;align-items:flex-start;gap:9px;font-size:12.5px;line-height:1.4;color:rgba(203,214,228,.86)}
html[data-pro-host] .ofc-desk-tag{flex:0 0 46px;display:inline-flex;align-items:center;justify-content:center;height:16px;margin-top:1px;
  padding-left:1px;font-size:9px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
html[data-pro-host] .ofc-desk-tag.is-notice{background:#EF9F27;color:#14121F}
html[data-pro-host] .ofc-desk-tag.is-live{background:rgba(63,185,80,.18);color:#7ee787;border:1px solid rgba(63,185,80,.4)}
html[data-pro-host] .ofc-desk-tag.is-new{background:rgba(88,166,255,.14);color:#a5cdff;border:1px solid rgba(88,166,255,.35)}
html[data-pro-host] .ofc-desk-text{flex:1 1 auto;min-width:0;color:inherit;text-decoration:none}
.ofc-desk-text b{font-weight:600;color:rgba(241,245,250,.97)}
/* One line each until the visitor asks for them in full. */
html[data-pro-host] .ofc-desk-board:not(.is-open) .ofc-desk-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-pro-host] a.ofc-desk-text:hover b{color:var(--o-e6c98c)}
.ofc-desk-when{flex-shrink:0;padding-top:1px;font-size:11px;color:rgba(163,180,202,.6)}
.ofc-desk-foot{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap}
/* Each button on one line; whole buttons wrap (2026-12-06: "Building
   directory" broke across three lines in a narrow front desk). */
html[data-pro-host] .ofc-desk-foot .office-frontdesk-btn{white-space:nowrap}
html[data-pro-host] .ofc-desk-more{margin-top:8px;padding:0;border:0;background:none;cursor:pointer;font-size:12px;font-weight:600;color:var(--o-d9b878)}
html[data-pro-host] .ofc-desk-more:hover{text-decoration:underline}
.ofc-office-pop{position:fixed;left:50%;top:92px;transform:translateX(-50%);z-index:61;width:min(380px,calc(100vw - 24px));
  box-shadow:0 18px 48px rgba(0,0,0,.45);border-radius:14px}

/* The status under a member's name, in the card editor. */
.ofc-status-picks{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
html[data-pro-host] .ofc-status-pick{min-width:30px;height:28px;padding:0 7px;font-size:14px;cursor:pointer;color:rgba(203,214,228,.9);
  background:var(--o-0c2140);border:1px solid var(--o-1e3a5f)}
html[data-pro-host] .ofc-status-pick.is-on{border-color:color-mix(in srgb,var(--o-c6a15b) 70%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 18%,transparent)}

/* A select's list is drawn by the browser: give its options the office's ink. */
/* Every dropdown's list on the office's ink (James 2026-12-05: white on white).
   The browser draws the list: a dark colour scheme and plain colours, no
   variables, so every select on these hosts gets it. */
html[data-pro-host] select{color-scheme:dark}
html[data-pro-host] select option,html[data-pro-host] select optgroup{background-color:#0c2140!important;color:#EEF3F9!important}
html[data-pro-host] select option:checked{background-color:#1e3a5f!important;color:#fff!important}

/* The menu's foot: Reply All's own pages. */
.ofc-nav-foot{display:flex;flex-wrap:wrap;gap:4px 10px;margin:14px 4px 2px;font-size:11.5px}
html[data-pro-host] .ofc-nav-foot a{color:rgba(163,180,202,.72);text-decoration:none}
html[data-pro-host] .ofc-nav-foot a:hover{color:var(--o-e6c98c)}

/* Weered's own footer strip has no place on the network's hosts. */
/* Weered's footer never shows here; Reply All's own does (SiteFooter.tsx). */
html[data-pro-host] .site-footer:not(.ra-footer){display:none!important}
html[data-pro-host] .ra-footer{background:rgba(6,16,32,.96)!important;border-top-color:rgba(239,159,39,.12)!important}
html[data-pro-host] .ra-footer .site-footer-left{color:rgba(214,226,240,.4)!important}
html[data-pro-host] .ra-footer .site-footer-nav a{color:rgba(214,226,240,.55)!important}
html[data-pro-host] .ra-footer .site-footer-nav a:hover{color:#F6C36A!important}

/* The bar's way in for someone not signed in: the network's amber. */
html[data-pro-host]:not(#o-a):not(#o-b) .office-ubar-signin{background:#EF9F27!important;color:#14121F!important;border-color:#EF9F27!important;text-decoration:none}
html[data-pro-host]:not(#o-a):not(#o-b) .office-ubar-signin:hover{background:#F6B04A!important}
/* Weered's own sign-in services sign people in on weered.ca, not here. */
html[data-pro-host] :is(.wa-providers, .wa-or){display:none!important}

/* Paper on the member's card: the balance, glowing when today's 25 waits. */
html[data-pro-host] .ofc-mcard{position:relative}
html[data-pro-host] .ofc-mcard-paper{position:absolute;top:8px;right:8px;z-index:3;display:inline-flex;align-items:center;gap:5px;
  padding:3px 9px;font-size:12px;font-weight:700;cursor:pointer;color:var(--o-e6c98c);
  background:color-mix(in srgb,var(--o-0c2140) 85%,transparent);border:1px solid color-mix(in srgb,var(--o-c6a15b) 40%,transparent)}
html[data-pro-host] .ofc-mcard-paper.is-ready{border-color:#EF9F27;box-shadow:0 0 12px rgba(239,159,39,.45)}
.ofc-mcard-paper-plus{font-size:10.5px;color:#EF9F27}

/* My places and Recent are the office's own "recent" section (OfficeNav):
   Weered's own Recent list never shows here. */
html[data-pro-host] .weered-left-inner > [data-rail="recent"]:not(.ofc-places){display:none!important}
/* Weered's footer links on a phone's Menu (MobileLegalLinks) sat at its top on
   Reply All, "explore" and all: Reply All's own are at the Menu's foot. */
html[data-pro-host] .weered-mobile-legal{display:none!important}
/* Every dropdown on Reply All opens dark, its choices readable (James
   2026-12-06: "Which floor" listed pale names on white). */
html[data-pro-host] select{color-scheme:dark}
html[data-pro-host] select option{background:#0C2140!important;color:#EEF3F9!important}
html[data-pro-host] select option:checked{background:#1E4A7A!important;color:#fff!important}

/* The menu's buttons fill the rail evenly: the same margin either side. */
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link{margin:0!important}
/* Closer together (James 2026-12-05): Weered's 8px above and below each, on
   top of the gap, left 22px between them. */
html[data-pro-host]:not(#o-a):not(#o-b) :is(.ofc-nav, .ofc-nav-mine){gap:5px}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav{padding:0!important;margin:0!important}
/* Room under each section's band (James 2026-12-06: Home sat "snug against
   the title bar"), and the band's words in its middle, never cut. */
html[data-pro-host]:not(#o-a):not(#o-b) [data-rail="nav"] > .ofc-nav{margin-top:10px!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence-head{height:28px;box-sizing:border-box;padding-top:0!important;padding-bottom:0!important;line-height:1}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence-head > *{line-height:1.2!important;overflow:visible!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence-search{margin-top:10px!important}
/* A firm's confirmation is a tick beside its name (James 2026-12-06: "just
   have a verified check like on instagram"). */
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .ofc-nav-name{display:flex!important;align-items:center;gap:6px}
.ofc-nav-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .ofc-nav .ofc-nav-check{flex:0 0 auto!important;width:16px!important;height:16px!important;
  border-radius:50%!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;
  background:#EF9F27!important;color:#14121F!important;font-size:10px!important;font-weight:900!important;line-height:1!important;
  opacity:1!important;letter-spacing:0!important;text-transform:none!important;padding:0!important;border:0!important;box-shadow:0 0 8px rgba(239,159,39,.45)}
/* One grid down the rail (James 2026-12-06: "a bunch of alignment problems").
   Every edge is the section's 12px; a row is 12px in, a 22px icon slot, 10px,
   then its label on one line (the rest in an ellipsis); Edit at the far right.
   Headers, the search box and the people list keep the same edges. */
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link{display:flex!important;align-items:center;gap:10px!important;
  min-height:40px;padding:8px 12px!important;box-sizing:border-box}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link > :first-child{flex:0 0 22px;width:22px;height:22px;
  display:inline-flex!important;align-items:center;justify-content:center;font-size:15px;line-height:1;opacity:.8}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link > img:first-child{padding:3px;box-sizing:border-box;object-fit:contain}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link > :nth-child(2){flex:1 1 auto;min-width:0;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link > .ofc-nav-edit{flex:0 0 auto;margin-left:auto}
html[data-pro-host]:not(#o-a):not(#o-b) :is(.ofc-nav-mine, .ofc-fathom-row) > .ofc-nav-hint{padding:0 12px 0 44px;margin-top:-2px}
html[data-pro-host]:not(#o-a):not(#o-b) [data-rail="nav"] > .weered-left-title{padding-left:12px!important;padding-right:12px!important}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav-head{margin-left:12px;margin-right:12px}
html[data-pro-host]:not(#o-a):not(#o-b) [data-rail="presence"]{padding-left:12px!important;padding-right:12px!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence-head{display:flex!important;align-items:center!important;
  justify-content:space-between;gap:8px;margin:0!important;padding-left:12px!important;padding-right:12px!important}
html[data-pro-host]:not(#o-a):not(#o-b) :is(.weered-presence-search, .weered-presence-list){margin-left:0!important;
  margin-right:0!important;width:100%!important;box-sizing:border-box}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence-list{padding-left:0!important;padding-right:0!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-presence-row{margin-left:0!important;margin-right:0!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-left-inner > [data-rail="card"]{margin-left:-2px!important;margin-right:0!important}
/* Each section's band (::before) and body (::after) stopped 8px and 24px short
   of the right, so nothing inside could line up with both: full width here. */
html[data-pro-host]:not(#o-a):not(#o-b) .weered-left-inner > :is(.weered-left-section, .weered-presence)::before,
html[data-pro-host]:not(#o-a):not(#o-b) .weered-left-inner > :is(.weered-left-section, .weered-presence)::after{right:0!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-left-inner > :is([data-rail="nav"], .ofc-places){padding-left:12px!important;padding-right:12px!important}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-places{padding-top:4px}

/* The sidebar folded to its icons (shell/LeftRailStack) took Weered's violet
   (--nb-a): the office's panel and muted ink, gold when pointed at or open. */
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-btn{
  background:var(--o-122a4a)!important;border-color:var(--o-1e3a5f)!important;
  color:rgba(163,180,202,.78)!important;box-shadow:none!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-btn:is(:hover,:focus-visible){
  background:color-mix(in srgb,var(--o-c6a15b) 12%,var(--o-122a4a))!important;
  border-color:color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important;
  color:var(--o-d9b878)!important;box-shadow:none!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-btn.is-active{
  background:color-mix(in srgb,var(--o-c6a15b) 16%,var(--o-122a4a))!important;
  border-color:color-mix(in srgb,var(--o-c6a15b) 60%,transparent)!important;color:var(--o-d9b878)!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-me{
  border-color:color-mix(in srgb,var(--o-c6a15b) 70%,transparent)!important;box-shadow:none!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-me:hover{box-shadow:0 0 12px rgba(239,159,39,.35)!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-badge{border-color:var(--o-0a1d35)!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-lstack-sep{background:var(--o-1e3a5f)!important}
/* Reply All's sign-in page (app/login) on the office's navy, its fine print amber. */
html[data-pro-host]:not(#o-a):not(#o-b) .wa{background:#0a1d35!important}
html[data-pro-host]:not(#o-a):not(#o-b) .wa-fine{color:#F6C36A!important}
html[data-pro-host]:not(#o-a):not(#o-b) .wa-card{background:rgba(12,33,64,.92)!important;border:1px solid rgba(239,159,39,.28)!important}
html[data-pro-host]:not(#o-a):not(#o-b) :is(.wa-forgot, .wa-switch button){color:#F6C36A!important}
/* Reply All's own ways in on its sign-in page (app/login): LinkedIn and Google. */
.ofc-providers{display:grid;gap:8px}
html[data-pro-host] a.ofc-provider{text-decoration:none!important}
.ofc-or{display:flex;align-items:center;gap:12px;margin:18px 0 4px;font-size:13px;color:rgba(163,180,202,.6)}
.ofc-or::before,.ofc-or::after{content:"";flex:1;height:1px;background:rgba(255,255,255,.1)}
/* The Menu and Panel tabs that open the sidebars: the office's navy, not near-black. */
html[data-pro-host]:not(#o-a):not(#o-b) .weered-rail-tab{background:var(--o-0f2440)!important}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-rail-tab:hover{background:color-mix(in srgb,var(--o-c6a15b) 8%,var(--o-0f2440))!important}
`;
