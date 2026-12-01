// The network's placeholder brand on the office's own host (Reply All, James
// 2026-12-01): the lockup over the welcome line, and the bubble where Weered's
// mark and the ECEB anchor used to sit in the rails. Joined to the office skin
// (components/officeSkinCss.ts) before the corners sheet. The Review Room keeps
// ECEB's anchor: it is not on these selectors.
export const OFFICE_BRAND_CSS = String.raw`

/* ============ REPLY ALL ============ */
html[data-pro-host] .weered-ubar-brand{display:block;height:24px;width:auto;margin:0 0 5px -3px}
html[data-pro-host]:not(#o-a):not(#o-b) .weered-rail-logo img{content:url("/brand/replyall/icon.svg")!important;object-fit:contain}
`;
