// A floor's rooms on the office's own host, dressed as part of the floor they
// are on. Joined to the office skin (components/officeSkinCss.ts), after the
// floor's own sheet. Everything here is under html[data-pro-host]
// [data-office-space], which components/office/FloorLook.tsx sets on a floor's
// page and in each of its rooms: the office's meeting room is neither, and
// keeps the look it has.
//
// Colours are the office's variables (lib/officeLooks.ts), so a firm's room
// wears the firm's base and accent.
export const OFFICE_ROOM_CSS = String.raw`

/* ============ A FLOOR AND ITS ROOMS: THE GROUND ============ */
/* A visitor's frame is fixed in place, so the page behind it is <html>'s to
   paint. Without this the base theme's charcoal shows around every floor a
   visitor sees, and a room's see-through stage goes black over it. */
html[data-pro-host][data-office-space]{background:var(--o-0a1d35)!important;--weered-room-stage:var(--o-06142a)}

/* ============ THE ROOM'S HEAD ============ */
/* Weered tints a room's head with the colour of whatever is playing in it.
   Here it is the firm's: an ink band under an accent hairline, the room's name
   in the office's serif, the firm's name under it. */
html[data-pro-host][data-office-space] [data-room-head]{
  background:linear-gradient(180deg,var(--o-132c4d),var(--o-0e2340))!important;
  border-bottom:1px solid var(--o-1e3a5f)!important;
  box-shadow:inset 0 2px 0 var(--o-c6a15b);
}
html[data-pro-host][data-office-space] [data-room-head]>div[style*="pointer-events"],
html[data-pro-host][data-office-space] [data-room-head]>div[style*="height: 2px"],
html[data-pro-host][data-office-space] [data-room-head]>div[style*="height:2px"]{display:none!important}
html[data-pro-host][data-office-space] [data-room-head] h1{
  font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;
  font-size:22px!important;font-weight:500!important;letter-spacing:0!important;line-height:1.15!important;
  color:rgba(236,242,250,.97)!important;
}
html[data-pro-host][data-office-space] [data-room-of]{
  font-size:10.5px!important;font-weight:700!important;letter-spacing:.16em!important;text-transform:uppercase;
  color:var(--o-d9b878)!important;margin-top:4px!important;
}

/* ============ THE FLOOR'S LIST OF ROOMS ============ */
/* A room's card in the office's own type: its name in the serif, the line
   under it plain. (Weered draws these in its display face.) */
html[data-pro-host] .ofc-floor .weered-room-card,
html[data-pro-host] .ofc-floor .weered-room-card *{
  font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif!important;letter-spacing:0!important;
}
html[data-pro-host] .ofc-floor .weered-room-card div:has(+ .weered-room-subtitle),
html[data-pro-host] .ofc-floor .weered-room-card div:has(+ .weered-room-subtitle) *:not(.weered-event-badge):not(.ofc-room-privacy){
  font-family:Georgia,'Iowan Old Style',Cambria,'Times New Roman',serif!important;
  font-weight:500!important;font-size:15.5px!important;color:rgba(236,242,250,.96)!important;
}
html[data-pro-host] .ofc-floor .weered-room-card .weered-room-subtitle{
  font-weight:400!important;font-size:12px!important;color:rgba(163,180,202,.82)!important;
}
html[data-pro-host] .ofc-floor .weered-room-card .weered-room-join{
  font-weight:600!important;color:var(--o-d9b878)!important;
}

/* ============ THE STAGE ============ */
html[data-pro-host][data-office-space] .weered-center-body .bg-black\/30{
  background:color-mix(in srgb,var(--o-06142a) 70%,transparent)!important;
}

/* ============ A FLOOR'S ADMIN ============ */
/* The name-and-logo editor's preview draws a Weered lobby's head, which is
   hidden here ([data-pro-hide]); the editor takes the room it leaves. */
html[data-pro-host] .weered-lobby-branding{grid-template-columns:minmax(0,560px)!important}
`;
