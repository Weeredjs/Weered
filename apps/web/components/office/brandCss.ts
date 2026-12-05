// The network's placeholder brand on the office's own host (Reply All, James
// 2026-12-01): the lockup over the welcome line, and the bubble where Weered's
// mark and the ECEB anchor used to sit in the rails. Joined to the office skin
// (components/officeSkinCss.ts) before the corners sheet. The Review Room keeps
// ECEB's anchor: it is not on these selectors.
export const OFFICE_BRAND_CSS = String.raw`

/* ============ REPLY ALL ============ */
html[data-pro-host] .weered-ubar-brand{display:block;height:24px;width:auto;margin:0 0 5px -3px}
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

/* My office's settings (components/office/OfficeSettings.tsx) and its bar in the room. */
.ofc-seg{display:flex;flex-wrap:wrap;gap:4px}
html[data-pro-host] .ofc-seg-btn{padding:5px 9px;font-size:11.5px;font-weight:600;cursor:pointer;color:rgba(203,214,228,.9);
  background:var(--o-0a1d35,#0a1d35);border:1px solid var(--o-1e3a5f);border-radius:8px}
html[data-pro-host] .ofc-seg-btn.is-on{color:#fff;border-color:color-mix(in srgb,var(--o-c6a15b) 75%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 22%,transparent)}
/* Reply All's room setup (components/office/RoomSetup.tsx). */
.ofc-setup-veil{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,8,18,.72);backdrop-filter:blur(6px)}
.ofc-setup{width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto;display:flex;flex-direction:column;padding:20px 22px;border-radius:16px;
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
/* A room card's EVENT tag: small, so the room's name keeps its room. */
html[data-pro-host] .weered-room-card-name .weered-event-badge{font-size:9px!important;line-height:1!important;padding:3px 6px!important;
  border-radius:999px!important;border:0!important;background:#EF9F27!important;color:#14121F!important;letter-spacing:.1em!important;
  font-weight:800!important;box-shadow:none!important;min-width:0!important;width:auto!important;height:auto!important}
html[data-pro-host] .weered-room-card-name > span:last-child{flex:1 1 auto;min-width:0}
/* Weered's tiers aren't a professional's card. */
html[data-pro-host] .uhc-tier{display:none}
.ofc-spots{margin:2px 0 8px}
.ofc-spots-h{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;opacity:.55;margin-bottom:4px}
.ofc-spots-row{display:flex;flex-wrap:wrap;gap:4px}
.ofc-spot{padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:600;text-decoration:none;color:#F6C36A;background:rgba(239,159,39,.1);border:1px solid rgba(239,159,39,.35)}
.ofc-spot small{opacity:.7;font-weight:500}
.ofc-office-bar{position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:10px;
  padding:7px 8px 7px 14px;border-radius:999px;background:rgba(6,16,32,.88);border:1px solid rgba(255,255,255,.1);
  box-shadow:0 8px 28px rgba(0,0,0,.35);backdrop-filter:blur(10px);font-size:13px;color:#EEF3F9;max-width:calc(100vw - 24px)}
.ofc-office-bar b{font-weight:700}
.ofc-office-bar .ofc-office-door{font-size:12px;opacity:.75}
.ofc-office-knocks{position:fixed;left:50%;top:108px;transform:translateX(-50%);z-index:62;display:flex;flex-direction:column;gap:6px}
.ofc-office-knock{display:flex;align-items:center;gap:10px;padding:8px 10px 8px 16px;border-radius:999px;font-size:13.5px;color:#EEF3F9;
  background:rgba(10,29,53,.96);border:1px solid rgba(239,159,39,.6);box-shadow:0 10px 30px rgba(0,0,0,.45);animation:ofcKnock .35s ease-out}
@keyframes ofcKnock{from{transform:translateY(-8px);opacity:0}to{transform:none;opacity:1}}
.ofc-office-pop{position:fixed;left:50%;top:108px;transform:translateX(-50%);z-index:61;width:min(380px,calc(100vw - 24px));
  box-shadow:0 18px 48px rgba(0,0,0,.45);border-radius:14px}

/* The status under a member's name, in the card editor. */
.ofc-status-picks{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
html[data-pro-host] .ofc-status-pick{min-width:30px;height:28px;padding:0 7px;font-size:14px;cursor:pointer;color:rgba(203,214,228,.9);
  background:var(--o-0c2140);border:1px solid var(--o-1e3a5f)}
html[data-pro-host] .ofc-status-pick.is-on{border-color:color-mix(in srgb,var(--o-c6a15b) 70%,transparent);background:color-mix(in srgb,var(--o-c6a15b) 18%,transparent)}

/* A select's list is drawn by the browser: give its options the office's ink. */
html[data-pro-host] select.ofc-text option{background:var(--o-0c2140);color:#EEF3F9}

/* The menu's foot: Reply All's own pages. */
.ofc-nav-foot{display:flex;flex-wrap:wrap;gap:4px 10px;margin:14px 4px 2px;font-size:11.5px}
html[data-pro-host] .ofc-nav-foot a{color:rgba(163,180,202,.72);text-decoration:none}
html[data-pro-host] .ofc-nav-foot a:hover{color:var(--o-e6c98c)}

/* Weered's own footer strip has no place on the network's hosts. */
html[data-pro-host] .site-footer{display:none!important}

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

/* The menu's buttons fill the rail evenly: the same margin either side. */
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav .weered-left-link{margin-left:0!important;margin-right:0!important}
html[data-pro-host]:not(#o-a):not(#o-b) .ofc-nav{padding:0!important;margin:0 25px 0 0!important}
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
