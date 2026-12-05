// The building directory as a board of cards (components/office/OfficeDirectory.tsx;
// James 2026-12-05: "We NEED to have more fun with this. Full profile squares").
// Each floor shows its banner, its mark and its words, like Weered's Downtown.
// Joined to the office skin (components/officeSkinCss.ts) before the corners
// sheet, which settles the corners.
export const OFFICE_DIRECTORY_CSS = String.raw`

/* ============ THE BUILDING DIRECTORY ============ */
.ofc-dir-wait{font-size:13px;color:rgba(163,180,202,.8);padding:8px 0 14px}
.ofc-dir-group{margin-top:6px}
.ofc-dir-group + .ofc-dir-group{margin-top:20px}
html[data-pro-host] .ofc-dir-h{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:11px!important;font-weight:700!important;
  letter-spacing:.18em!important;text-transform:uppercase;color:var(--o-d9b878,#E6C98C)}
.ofc-dir-h span{padding:1px 7px;font-size:10.5px;letter-spacing:0;color:rgba(163,180,202,.85);background:rgba(255,255,255,.06);border-radius:999px}
.ofc-dir-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
html[data-pro-host] .ofc-dir-card{position:relative;display:block;width:100%;aspect-ratio:16/11;min-height:200px;padding:0;overflow:hidden;
  text-align:left;cursor:pointer;color:#fff;text-decoration:none;font:inherit;background:#0a1626;
  border:1px solid rgba(255,255,255,.08);transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease}
html[data-pro-host] .ofc-dir-card:hover:not(:disabled){transform:translateY(-3px);border-color:color-mix(in srgb,var(--fa,#C6A15B) 70%,transparent);
  box-shadow:0 14px 34px rgba(0,0,0,.45),0 0 0 1px color-mix(in srgb,var(--fa,#C6A15B) 35%,transparent)}
html[data-pro-host] .ofc-dir-card.is-here{border-color:color-mix(in srgb,var(--o-c6a15b,#C6A15B) 70%,transparent);cursor:default}
html[data-pro-host] .ofc-dir-card:disabled{cursor:default}
/* The picture: the floor's banner, or its colour with its mark large. */
.ofc-dir-art{position:absolute;inset:0;background-size:cover;background-position:center;transition:transform .5s ease}
html[data-pro-host] .ofc-dir-card:hover .ofc-dir-art{transform:scale(1.04)}
.ofc-dir-art.is-plain{display:flex;align-items:flex-start;justify-content:flex-end;padding:16px;
  background:radial-gradient(120% 110% at 85% 0%,color-mix(in srgb,var(--fa,#C6A15B) 55%,transparent) 0%,transparent 60%),
    linear-gradient(160deg,color-mix(in srgb,var(--fa,#C6A15B) 30%,#0b1726) 0%,#08111d 100%)}
.ofc-dir-art.is-plain img{width:42%;max-width:130px;height:auto;opacity:.32;filter:drop-shadow(0 6px 18px rgba(0,0,0,.4))}
.ofc-dir-art.is-plain b{font-size:110px;line-height:1;font-weight:800;opacity:.18;color:#fff}
.ofc-dir-card.is-review .ofc-dir-art{display:flex;align-items:flex-start;justify-content:flex-end;padding:18px;color:rgba(239,159,39,.35);
  background:radial-gradient(110% 120% at 85% 0%,rgba(239,159,39,.32) 0%,transparent 60%),linear-gradient(160deg,#16294a,#08111d)}
/* Dark at the foot so the words read on any picture. */
.ofc-dir-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,10,20,.05) 0%,rgba(5,10,20,.25) 40%,rgba(5,10,20,.92) 100%)}
.ofc-dir-live{position:absolute;top:10px;left:10px;display:inline-flex;align-items:center;gap:6px;padding:3px 9px;font-size:11px;font-weight:700;
  color:#b6f5c3;background:rgba(5,20,12,.72);border:1px solid rgba(63,185,80,.5);border-radius:999px;backdrop-filter:blur(4px)}
.ofc-dir-live i{width:7px;height:7px;border-radius:50%;background:#3fb950;box-shadow:0 0 8px #3fb950}
.ofc-dir-body{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;gap:6px;padding:14px 14px 12px}
.ofc-dir-title{display:flex;align-items:center;gap:10px;min-width:0}
.ofc-dir-title > span:first-child{background:rgba(5,12,24,.65)!important;backdrop-filter:blur(4px)}
html[data-pro-host] .ofc-dir-name{font-size:18px;font-weight:700;line-height:1.15;color:#fff;text-shadow:0 2px 10px rgba(0,0,0,.6);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ofc-dir-desc{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12.5px;line-height:1.4;
  color:rgba(226,234,244,.86);text-shadow:0 1px 6px rgba(0,0,0,.6)}
.ofc-dir-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px}
.ofc-dir-chip{padding:2px 8px;font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;
  color:color-mix(in srgb,var(--fa,#C6A15B) 80%,#fff);background:rgba(5,12,24,.6);border:1px solid color-mix(in srgb,var(--fa,#C6A15B) 55%,transparent)}
.ofc-dir-go{font-size:12.5px;font-weight:700;color:var(--o-e6c98c,#F6C36A)}
.ofc-dir-card.is-here .ofc-dir-go{color:rgba(163,180,202,.9)}
`;
