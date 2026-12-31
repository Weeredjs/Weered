// The building's own styles: the scene, the card for a floor, the controls
// over the water and the window it opens in. Joined to the office's skin.

export const BUILDING_CSS = `
/* ---- the building, in three dimensions ---- */
.ofc-b3 .ofc-building{background:#070d1c;cursor:grab}
.ofc-b3 .ofc-building canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:pan-y;outline:none}
.ofc-b3.is-whole .ofc-building canvas{touch-action:none}
.ofc-b3 .ofc-building canvas:active{cursor:grabbing!important}
.ofc-b3-tip{position:absolute;z-index:3;width:264px;box-sizing:border-box;padding:11px 13px 12px;border-radius:11px;pointer-events:none;
  background:rgba(7,13,28,.86);border:1px solid rgba(217,184,120,.42);box-shadow:0 14px 40px rgba(0,0,0,.5);
  color:rgba(222,230,242,.94);font-size:12.5px;line-height:1.45;animation:ofc-b3-in .16s ease-out}
.ofc-b3-tip b{display:block;font-size:16px;font-weight:700;color:#fff;line-height:1.25}
.ofc-b3-tip i{display:block;margin-top:1px;font-style:normal;font-size:11.5px;color:#e6c98c}
.ofc-b3-tip p{margin:6px 0 0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ofc-b3-tip span{display:block;margin-top:7px;color:rgba(163,180,202,.95)}
.ofc-b3-tip span.is-lit{color:#7ff0b4;font-weight:600}
.ofc-b3-tip em{display:block;margin-top:7px;font-style:normal;font-weight:700;color:#ffd98a}
.ofc-b3-tip.is-touch{left:50%;transform:translateX(-50%);bottom:12px;top:auto;width:min(340px,calc(100% - 20px));pointer-events:auto;animation:none}
.ofc-b3.is-whole .ofc-b3-tip.is-touch{bottom:66px}
html[data-office-skin] .ofc-b3-tip button{margin-top:10px;width:100%;min-height:42px;border:0;border-radius:9px;cursor:pointer;
  background:#e2b659;color:#17120a;font-weight:700;font-size:14px}
@keyframes ofc-b3-in{from{opacity:0;margin-top:5px}to{opacity:1;margin-top:0}}
/* In the corner: the middle of the water is the tower's reflection. */
.ofc-b3-hud{position:absolute;z-index:2;left:12px;bottom:12px;display:flex;align-items:center;gap:8px;max-width:calc(100% - 20px);
  padding:7px 8px 7px 14px;border-radius:13px;background:rgba(7,13,28,.72);border:1px solid rgba(140,170,215,.24);backdrop-filter:blur(8px)}
.ofc-b3-time{display:flex;align-items:center;gap:11px;color:#f1f5fa;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.ofc-b3-time span{min-width:66px;text-align:right}
html[data-office-skin] .ofc-b3-time input{width:190px;margin:0;padding:0;accent-color:#e2b659;cursor:pointer;background:none;border:0;box-shadow:none}
html[data-office-skin] .ofc-b3-hud :is(button,select){height:34px;padding:0 12px;border-radius:9px;cursor:pointer;font-size:12.5px;font-weight:600;
  border:1px solid rgba(140,170,215,.28);background:rgba(24,40,70,.72);color:#eaf0f9}
html[data-office-skin] .ofc-b3-hud select{max-width:210px}
html[data-office-skin] .ofc-b3-hud select option{background:#0c1830;color:#eaf0f9}
html[data-office-skin] .ofc-b3-hud :is(button,select):hover{border-color:rgba(226,182,89,.8)}
html[data-office-skin] .ofc-b3-hud button:disabled{opacity:.42;cursor:default;border-color:rgba(140,170,215,.28)}
html[data-office-skin] .ofc-b3-hud button.is-fire{border-color:transparent;background:linear-gradient(120deg,#e4566e,#e2a03f);color:#fff}
/* The floors as a list: for the keyboard and a screen reader, shown when it's in use. */
.ofc-b3-list{position:absolute;z-index:3;left:12px;top:12px;margin:0;padding:6px;list-style:none;width:250px;max-height:calc(100% - 24px);overflow:auto;border-radius:11px;
  background:rgba(7,13,28,.9);border:1px solid rgba(140,170,215,.3)}
.ofc-b3-list:not(:focus-within){width:1px;height:1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);opacity:0}
html[data-office-skin] .ofc-b3-list button{display:block;width:100%;padding:6px 9px;border:0;border-radius:7px;background:none;color:#f1f5fa;text-align:left;font-size:13.5px;font-weight:600;cursor:pointer}
html[data-office-skin] .ofc-b3-list button:focus{background:rgba(226,182,89,.2);outline:2px solid #e2b659;outline-offset:-2px}
.ofc-b3-list small{display:block;font-weight:400;font-size:11.5px;color:rgba(163,180,202,.95)}
/* In through the window: the room's light fills the picture. */
.ofc-b3-veil{position:absolute;inset:0;z-index:4;pointer-events:none;opacity:0;background:radial-gradient(circle,#ffe9bf,#d59a45 70%)}
.ofc-b3-veil.is-on{opacity:1;transition:opacity .5s ease-in .95s}
/* The window it opens in is most of the screen. */
.ofc-sheet-back:has(> .is-building){padding:26px 14px 14px;align-items:center}
.ofc-sheet.is-building{max-width:min(1560px,100%);height:100%;overflow:hidden;display:flex}
.ofc-sheet.is-building > .ofc-card{flex:1 1 0;min-height:0}
.ofc-sheet.is-building .ofc-b3 .ofc-building{flex:1 1 0;height:auto;min-height:0}
.ofc-sheet.is-building:has(> .ofc-card:not(.ofc-b3)){max-width:560px;height:auto;overflow:auto}
@media (max-width:760px){
  .ofc-sheet-back:has(> .is-building){padding:0}
  .ofc-sheet.is-building{border-radius:0}
  .ofc-sheet.is-building .ofc-b3 .ofc-building{margin:0;border-radius:0;border-left:0;border-right:0}
  .ofc-b3-hud{gap:6px;padding:7px;left:8px;right:8px;max-width:none;flex-wrap:wrap}
  .ofc-b3-time{flex:1 1 100%}
  .ofc-b3-time span{min-width:62px}
  html[data-office-skin] .ofc-b3-time input{flex:1 1 0;width:auto;min-width:0;height:26px}
  html[data-office-skin] .ofc-b3-hud :is(button,select){height:38px;flex:1 1 auto;min-width:0}
  .ofc-b3.is-whole .ofc-b3-tip.is-touch{bottom:112px}
}
`;
