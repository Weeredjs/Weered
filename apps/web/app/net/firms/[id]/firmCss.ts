// The firm's public page (page.tsx). --a is the firm's colour, --ink what reads
// on it, --at the same colour light enough to be words on the navy.
export const FIRM_CSS = `
.fpg{min-height:100vh;box-sizing:border-box;padding:28px 18px 44px;color:#E9EEF5;font-family:var(--font-rajdhani),"Rajdhani",system-ui,sans-serif}
.fpg *{box-sizing:border-box}
.fpg-col{width:min(1060px,100%);margin:0 auto;display:flex;flex-direction:column;gap:16px}
.fpg-demo{margin:0;padding:9px 14px;border-radius:10px;font-size:14.5px;text-align:center;background:rgba(10,24,44,.86);border:1px solid rgba(239,159,39,.4)}
.fpg-sheet,.fpg-head{background:linear-gradient(180deg,rgba(14,35,64,.92),rgba(10,27,50,.94));border:1px solid rgba(255,255,255,.1);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.3)}
.fpg-head{position:relative;overflow:hidden;padding:30px clamp(18px,4vw,36px) 28px;border-top:4px solid var(--a)}
/* The banner is a strip and the name sits under it: whatever picture a firm
   has, the words are never on top of it. */
.fpg-head.has-banner{--strip:190px;padding-top:calc(var(--strip) - 30px)}
.fpg-banner{position:absolute;left:0;right:0;top:0;width:100%;height:var(--strip);object-fit:cover}
.fpg-head.has-banner .fpg-id{align-items:flex-start}
.fpg-head.has-banner .fpg-id>div{padding-top:42px}
.fpg-id{position:relative;z-index:1;display:flex;align-items:center;gap:20px}
.fpg-id>div{min-width:0}
.fpg-logo{flex:0 0 92px;width:92px;height:92px;object-fit:contain;padding:9px;border-radius:16px;background:rgba(8,20,38,.85);border:1px solid rgba(255,255,255,.16)}
.fpg-logo.is-letters{display:grid;place-items:center;font-size:34px;font-weight:700;color:var(--ink);background:var(--a)}
.fpg h1{margin:0;font-size:clamp(30px,5vw,46px);line-height:1.06;font-weight:700;color:#fff;overflow-wrap:anywhere}
.fpg-where{margin:6px 0 0;font-size:17.5px;line-height:1.4;color:rgba(233,238,245,.9)}
.fpg-door{position:absolute;z-index:2;top:14px;right:14px;padding:6px 12px;border-radius:8px;font-size:14px;font-weight:600;background:rgba(8,20,38,.75);border:1px solid rgba(255,255,255,.2)}
.fpg-body{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
.fpg .fpg-main,.fpg .fpg-side{margin:0;padding:0;display:flex;flex-direction:column;gap:16px;min-width:0}
.fpg-sheet{padding:22px clamp(18px,3vw,28px) 24px}
.fpg h2{margin:0 0 10px;font-size:21px;font-weight:700;color:#fff}
.fpg h3{margin:22px 0 10px;font-size:17px;font-weight:700;color:#fff}
.fpg-para{margin:0 0 12px;font-size:17px;line-height:1.6;color:rgba(233,238,245,.92);white-space:pre-line;overflow-wrap:anywhere}
.fpg-para:last-child{margin-bottom:0}
.fpg-do{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px 18px}
.fpg-do li{position:relative;padding-left:18px;font-size:16px;line-height:1.4;overflow-wrap:anywhere}
.fpg-do li:before{content:"";position:absolute;left:0;top:8px;width:8px;height:8px;border-radius:2px;background:var(--a);box-shadow:0 0 0 1px rgba(255,255,255,.25)}
.fpg-people{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.fpg-people li{display:flex;gap:12px;align-items:flex-start;min-width:0}
.fpg-people img,.fpg-face{flex:0 0 52px;width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--a)}
.fpg-face{display:grid;place-items:center;font-size:18px;font-weight:700;background:rgba(255,255,255,.07)}
.fpg-people div{display:flex;flex-direction:column;gap:1px;min-width:0;overflow-wrap:anywhere}
.fpg-people b{font-size:17px;color:#fff}
.fpg-people span{font-size:15px;color:rgba(233,238,245,.88)}
.fpg-people span.fpg-face{color:#fff;font-size:18px}
.fpg-people small{font-size:14px;color:rgba(233,238,245,.72)}
.fpg-people a{font-size:14.5px}
.fpg-btn{display:flex;align-items:center;justify-content:center;min-height:48px;margin:2px 0 16px;border-radius:10px;font-size:17.5px;font-weight:700}
.fpg-reach{margin:0;display:flex;flex-direction:column;gap:10px}
.fpg-reach dt{font-size:13.5px;color:rgba(233,238,245,.7)}
.fpg-reach dd{margin:0;font-size:17px;overflow-wrap:anywhere}
.fpg-map{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;margin:2px 0 12px}
.fpg-map i{display:grid;place-items:center;aspect-ratio:1;border-radius:5px;font-style:normal;font-size:12.5px;font-weight:700;color:rgba(233,238,245,.5);background:rgba(255,255,255,.05)}
.fpg-map i.is-on{color:var(--ink);background:var(--a);box-shadow:0 0 0 1px rgba(255,255,255,.3)}
.fpg-places{margin:0;font-size:15px;line-height:1.5;color:rgba(233,238,245,.88)}
.fpg-foot{display:flex;flex-wrap:wrap;gap:8px 20px;justify-content:space-between;padding:11px 16px;border-radius:10px;background:rgba(10,27,50,.82);font-size:14.5px;color:rgba(233,238,245,.88)}
.fpg-foot nav{display:flex;flex-wrap:wrap;gap:16px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .fpg a{color:var(--at)!important;text-decoration:underline;text-underline-offset:3px}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .fpg a.fpg-door{color:#fff!important;text-decoration:none}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .fpg a.fpg-btn{color:var(--ink)!important;background:var(--a)!important;text-decoration:none;box-shadow:0 0 0 1px rgba(255,255,255,.22)}
html[data-pro-host]:not(#o-a):not(#o-b):not(#o-c) .fpg-foot a{color:#fff!important}
.fpg a:focus-visible{outline:3px solid #fff;outline-offset:2px}
/* One column: how to reach the firm first, then the firm, its people and where. */
@media (max-width:860px){.fpg-body{grid-template-columns:minmax(0,1fr)}.fpg .fpg-main,.fpg .fpg-side{display:contents}.fpg-sheet{order:2}.fpg-sheet.is-reach{order:1}.fpg-map{max-width:340px}}
@media (max-width:560px){.fpg{padding:14px 12px 32px}.fpg-head{padding:58px 16px 20px}.fpg-head.has-banner{--strip:130px}.fpg-id{gap:14px}.fpg-logo{flex-basis:66px;width:66px;height:66px;padding:7px;border-radius:13px}.fpg-logo.is-letters{font-size:25px}}
`;
