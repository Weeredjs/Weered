// The Fathom desk framed in a Reply All room (components/office/FathomRoomLayer.tsx).
// Fathom ties the frame to the linked login (Fathom Build, 2026-12-07): the desk
// URL it hands us (/api/replyall/me deskUrl) carries ?ra_for=<fathomUserId>, and
// a frame signed in as anyone else is sent to /login?linked=other. Every page
// we frame keeps that tie: the Workflows page takes the desk URL's query.

/** The URL for the room's desk frame: the linked desk, or its Workflows page. */
export function deskFrameSrc(
  origin: string,
  deskUrl: string | undefined,
  workflows: boolean,
): string {
  let desk: URL | null = null;
  try {
    if (deskUrl && deskUrl.startsWith(`${origin}/`)) desk = new URL(deskUrl);
  } catch {
    desk = null;
  }
  if (!workflows) return desk ? desk.toString() : `${origin}/desk`;
  return `${origin}/desk/workflows${desk?.search || ""}`;
}
