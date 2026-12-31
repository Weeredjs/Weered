// "Arrange your sidebars" on the office's own host (components/office/
// OfficeDesigner.tsx): Weered's Design mode panels and a member's own blocks,
// in the office's ink, accent and type. Joined to the office skin
// (components/officeSkinCss.ts) after the floor's and the rooms' sheets.
// Colours are the office's variables (lib/officeLooks.ts), so on a firm's
// floor the panels wear the firm's.
export const OFFICE_DESIGN_CSS = String.raw`

/* ============ ARRANGE YOUR SIDEBARS: THE PANELS ============ */
html[data-pro-host] .weered-shell-design-bar,
html[data-pro-host] .weered-shell-design-panel{
  background:linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340))!important;
  border:1px solid var(--o-2c4e7c)!important;
  box-shadow:0 18px 50px rgba(0,0,0,.5),inset 0 1px 0 color-mix(in srgb,var(--o-c6a15b) 35%,transparent)!important;
  color:rgba(236,242,250,.95)!important;
  backdrop-filter:none!important;
}
html[data-pro-host] .weered-shell-design-bar,
html[data-pro-host] .weered-shell-design-bar *,
html[data-pro-host] .weered-shell-design-panel,
html[data-pro-host] .weered-shell-design-panel *{
  font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;
}
/* its name, and the name of what is picked, in the office's serif */
html[data-pro-host] .weered-shell-design-bar>span:first-child,
html[data-pro-host] .weered-shell-design-panel div[style*="font-size: 20px"],
html[data-pro-host] .weered-shell-design-panel div[style*="font-size:20px"]{
  font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;
  font-weight:500!important;letter-spacing:0!important;
}
html[data-pro-host] .weered-shell-design-bar>span:first-child{font-size:17px}
/* the catalogue's cards, and anything typed into */
html[data-pro-host] .weered-shell-design-panel button[title^="Click to add"]{
  background:color-mix(in srgb,var(--o-0a1d35) 55%,transparent)!important;
  box-shadow:0 0 0 1px var(--o-1e3a5f)!important;border-radius:9px!important;
}
html[data-pro-host] .weered-shell-design-panel button[title^="Click to add"]:hover{
  box-shadow:0 0 0 1px color-mix(in srgb,var(--o-c6a15b) 55%,transparent)!important;
}
html[data-pro-host] .weered-shell-design-panel button[title^="Click to add"] span{color:rgba(236,242,250,.95)}
html[data-pro-host] .weered-shell-design-panel button[title^="Click to add"]>span:nth-child(2)>span:first-child{
  font-weight:600!important;font-size:13.5px!important;
}
html[data-pro-host] .weered-shell-design-panel button[title^="Click to add"]>span:nth-child(2)>span:last-child{
  font-weight:400!important;opacity:.78!important;
}
/* Segoe at Weered's heaviest weights is a poster face: the office keeps to semibold */
html[data-pro-host] .weered-shell-design-bar button,
html[data-pro-host] .weered-shell-design-panel button{font-weight:600!important}
html[data-pro-host] .weered-shell-design-panel input,
html[data-pro-host] .weered-shell-design-panel textarea,
html[data-pro-host] .weered-shell-design-panel select{
  background:color-mix(in srgb,var(--o-06142a) 70%,transparent)!important;
  color:rgba(236,242,250,.95)!important;box-shadow:0 0 0 1px var(--o-1e3a5f)!important;border:0!important;
}
html[data-pro-host] .weered-shell-design-panel input:focus,
html[data-pro-host] .weered-shell-design-panel textarea:focus{
  box-shadow:0 0 0 1px color-mix(in srgb,var(--o-c6a15b) 70%,transparent)!important;outline:none!important;
}

/* ============ A MEMBER'S OWN BLOCKS ============ */
html[data-pro-host] .weered-shell-block .wsb-banner-title{
  font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;
  font-weight:500!important;font-size:20px!important;letter-spacing:0!important;color:rgba(236,242,250,.97)!important;
}
html[data-pro-host] .weered-shell-block .wsb-cta{
  background:linear-gradient(180deg,var(--o-d9b878),var(--o-c6a15b))!important;color:#1a1408!important;border-radius:7px!important;
}
html[data-pro-host] .weered-shell-block .wsb-links a{
  border-color:var(--o-2c4e7c)!important;background:color-mix(in srgb,var(--o-0a1d35) 45%,transparent)!important;
  color:rgba(236,242,250,.92)!important;font-weight:600!important;
}
html[data-pro-host] .weered-shell-block .wsb-links a:hover{border-color:var(--o-c6a15b)!important;color:var(--o-d9b878)!important}
html[data-pro-host] .weered-shell-slot.is-block{margin-bottom:10px}

/* ============ WHAT DESIGN MODE SHOWED UP ============ */
/* A floor with no logo yet: its initial on the plate, in the accent and the
   office's serif (Weered draws it in its own purple). */
html[data-pro-host] .weered-hero-logo>span{
  color:var(--o-d9b878)!important;font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;
  font-weight:500!important;letter-spacing:0!important;
}
`;
