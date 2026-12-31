// A member's professional profile on the network's hosts
// (components/office/ProProfile.tsx). Joined to the office skin
// (components/officeSkinCss.ts) before the corners sheet, which settles the
// corners and the type.
export const OFFICE_PROFILE_CSS = String.raw`

/* ============ A MEMBER'S PROFILE ============ */
/* The sheet opens wide enough for two columns. */
html[data-pro-host] .weered-sheet.weered-sheet-profile{width:min(780px,96vw)!important;max-width:96vw!important;
  background:var(--o-0a1d35,#0a1d35)!important;border-left:1px solid var(--o-1e3a5f,#1e3a5f)!important}
.ofc-pp{display:flex;flex-direction:column;color:#EEF3F9}
.ofc-pp-hero{position:relative;height:132px;margin:-16px -16px 0;overflow:hidden;
  background:radial-gradient(120% 140% at 15% 0%,color-mix(in srgb,var(--o-c6a15b,#EF9F27) 34%,transparent) 0%,transparent 60%),
    linear-gradient(180deg,var(--o-152f52,#152f52),var(--o-0c2140,#0c2140))}
.ofc-pp-hero.is-loading{animation:ofcPpPulse 1.4s ease-in-out infinite}
@keyframes ofcPpPulse{50%{opacity:.6}}
.ofc-pp-banner{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.9}
.ofc-pp-scrim{position:absolute;inset:0;background:linear-gradient(180deg,transparent 40%,rgba(5,14,28,.75) 100%)}
.ofc-pp-head{display:flex;align-items:flex-end;gap:16px;margin-top:-46px;padding:0 4px;position:relative}
.ofc-pp-face{flex:0 0 auto;width:96px;height:96px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;
  background:var(--o-1e3a5f,#1e3a5f);border:3px solid var(--o-0a1d35,#0a1d35);box-shadow:0 0 0 2px color-mix(in srgb,var(--o-c6a15b,#EF9F27) 70%,transparent),0 12px 30px rgba(0,0,0,.45)}
.ofc-pp-face img{width:100%;height:100%;object-fit:cover}
.ofc-pp-face span{font-size:38px;font-weight:700;color:var(--o-e6c98c,#F6C36A)}
.ofc-pp-who{min-width:0;padding-bottom:4px}
html[data-pro-host] .ofc-pp-name{margin:0;font-size:26px!important;line-height:1.1;color:#fff}
.ofc-pp-headline{margin-top:4px;font-size:14.5px;font-weight:600;color:rgba(236,242,250,.92)}
.ofc-pp-headline.is-empty{font-weight:400;font-style:italic;color:rgba(163,180,202,.7)}
.ofc-pp-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin-top:6px;font-size:12px;color:rgba(163,180,202,.85)}
.ofc-pp-actions{display:flex;flex-wrap:wrap;gap:8px;margin:16px 4px 0}
html[data-pro-host] .ofc-pp-actions > button:not(.ofc-pp-btn){padding:7px 14px!important;font-size:12.5px!important}
html[data-pro-host] .ofc-pp-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;font-size:12.5px;font-weight:600;cursor:pointer;text-decoration:none;
  color:rgba(236,242,250,.95);background:var(--o-15315a,#15315a);border:1px solid var(--o-2c4e7c,#2c4e7c)}
html[data-pro-host] .ofc-pp-btn:hover{border-color:color-mix(in srgb,var(--o-c6a15b,#EF9F27) 60%,transparent);color:var(--o-e6c98c,#F6C36A)}
html[data-pro-host] .ofc-pp-btn.is-main{background:#EF9F27;border-color:#EF9F27;color:#14121F}
html[data-pro-host] .ofc-pp-btn.is-main:hover{background:#F6B04A;color:#14121F}
html[data-pro-host] .ofc-pp-btn.is-small{padding:4px 10px;font-size:11.5px;margin-left:auto}
html[data-pro-host] .ofc-pp-btn:disabled{opacity:.6;cursor:default}
.ofc-pp-stats{display:flex;flex-wrap:wrap;gap:10px;margin:16px 4px 0}
.ofc-pp-stats > div{flex:1 1 110px;padding:10px 12px;background:rgba(255,255,255,.03);border:1px solid var(--o-1e3a5f,#1e3a5f)}
.ofc-pp-stats b{display:block;font-size:18px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofc-pp-stats span{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(163,180,202,.7)}
.ofc-pp-grid{display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:14px;margin:14px 4px 4px}
@media (max-width:720px){.ofc-pp-grid{grid-template-columns:minmax(0,1fr)}}
.ofc-pp-main,.ofc-pp-side{display:flex;flex-direction:column;gap:12px;min-width:0}
.ofc-pp-sec{padding:13px 15px;background:color-mix(in srgb,var(--o-0c2140,#0c2140) 85%,transparent);border:1px solid var(--o-1e3a5f,#1e3a5f)}
html[data-pro-host] .ofc-pp-sec h3{display:flex;align-items:baseline;justify-content:space-between;margin:0 0 9px;font-size:10.5px!important;font-weight:700!important;
  letter-spacing:.16em!important;text-transform:uppercase;color:var(--o-d9b878,#E6C98C)}
.ofc-pp-sec h3 small{font-size:11px;letter-spacing:0;text-transform:none;font-weight:500;color:rgba(163,180,202,.7)}
.ofc-pp-text{margin:0;font-size:13.5px;line-height:1.55;white-space:pre-wrap;color:rgba(226,234,244,.92)}
.ofc-pp-none{margin:0;font-size:12.5px;font-style:italic;color:rgba(163,180,202,.65)}
html[data-pro-host] .ofc-pp-none a{color:var(--o-e6c98c,#F6C36A)}
.ofc-pp-label{margin:12px 0 6px;font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(163,180,202,.65)}
.ofc-pp-firm-head{display:flex;align-items:center;gap:11px;margin-bottom:10px}
.ofc-pp-firm-head b{display:block;font-size:14.5px;color:#fff}
.ofc-pp-firm-head span{font-size:12px;color:rgba(163,180,202,.8)}
.ofc-pp-firm-mark{flex:0 0 auto;width:38px;height:38px;display:inline-flex!important;align-items:center;justify-content:center;font-size:17px!important;font-weight:700;
  color:#14121F!important;background:#EF9F27}
.ofc-pp-firm-mark.is-logo{object-fit:cover;background:#fff;padding:0}
.ofc-pp-chips{display:flex;flex-wrap:wrap;gap:5px}
.ofc-pp-chip{padding:3px 9px;font-size:12px;font-weight:500;color:rgba(226,234,244,.92);background:rgba(255,255,255,.05);border:1px solid var(--o-2c4e7c,#2c4e7c)}
.ofc-pp-chip.is-gold{color:#F6C36A;background:rgba(239,159,39,.1);border-color:rgba(239,159,39,.35)}
.ofc-pp-posts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.ofc-pp-posts li{padding:9px 0;border-top:1px solid color-mix(in srgb,var(--o-1e3a5f,#1e3a5f) 80%,transparent)}
.ofc-pp-posts li:first-child{border-top:0;padding-top:2px}
html[data-pro-host] .ofc-pp-posts a{display:flex;align-items:center;gap:7px;text-decoration:none;color:#EEF3F9;font-size:13.5px}
html[data-pro-host] .ofc-pp-posts a:hover b{color:var(--o-e6c98c,#F6C36A)}
.ofc-pp-posts b{font-weight:600}
.ofc-pp-post-meta{display:block;margin-top:3px;font-size:11.5px;color:rgba(163,180,202,.7)}
.ofc-pp-tag{flex:0 0 auto;padding:2px 6px;font-size:9px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;background:#EF9F27;color:#14121F}
.ofc-pp-side .ofc-spots{margin:0}
.ofc-pp-side .ofc-spots-h{display:none}
.ofc-pp-empty{padding:40px 10px;text-align:center;font-size:13px;color:rgba(163,180,202,.75)}
/* The member's own picture and look (ProfileSheet's tools). */
.ofc-pp-face.is-mine{cursor:pointer}
/* A button to press, not one to look at: it keeps the picture's own ring. */
.ofc-pp-face.is-mine:hover{background:var(--o-1e3a5f,#1e3a5f);border-color:var(--o-0a1d35,#0a1d35)}
.ofc-pp-tools{margin:16px 4px 0;display:flex;flex-direction:column;gap:2px}
.ofc-pp-tools-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:6px}
/* The member's own editor. */
.ofc-pp-edit{margin:16px 4px 0;padding:14px 15px;background:rgba(239,159,39,.05);border:1px solid rgba(239,159,39,.3)}
.ofc-pp-edit-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px}
@media (max-width:620px){.ofc-pp-edit-grid{grid-template-columns:1fr}}
.ofc-pp-edit-grid .is-wide{grid-column:1 / -1}
.ofc-pp-edit label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:rgba(163,180,202,.9)}
.ofc-pp-edit label small{font-weight:400;opacity:.7}
html[data-pro-host] .ofc-pp-edit .ofc-text{width:100%;padding:7px 9px;font-size:13px;font-weight:400;color:#EEF3F9;
  background:var(--o-0c2140,#0c2140);border:1px solid var(--o-2c4e7c,#2c4e7c);resize:vertical}
.ofc-pp-edit-foot{display:flex;justify-content:flex-end;margin-top:12px}
.ofc-pp-err{margin-top:10px;font-size:12.5px;color:#ff9b8f}

/* A firm's confirmation (lib floorAffiliation, 2026-12-05). */
.ofc-pp-aff{display:flex;align-items:center;gap:10px;margin:0 0 12px;padding:8px 10px;border-radius:10px;text-decoration:none;color:inherit;
  background:rgba(63,185,80,.08);border:1px solid rgba(63,185,80,.35)}
.ofc-pp-aff img,.ofc-pp-aff span{width:30px;height:30px;border-radius:7px;object-fit:contain;background:rgba(255,255,255,.05);display:inline-flex;align-items:center;justify-content:center;font-weight:800}
.ofc-pp-aff b{font-size:14.5px}
.ofc-pp-aff em{margin-left:auto;font-style:normal;font-size:11.5px;font-weight:700;color:#8fe0a0}
`;
