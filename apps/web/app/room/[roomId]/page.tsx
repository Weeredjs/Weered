import { Metadata } from "next";
import RoomCanvas from "../../../components/room/RoomCanvas";
import FathomRoomLayer from "../../../components/office/FathomRoomLayer";
import MyOfficeBar from "../../../components/office/MyOfficeBar";
import ArsenalLayer from "../../../components/office/ArsenalLayer";
import RoomGetOne from "../../../components/office/RoomGetOne";
import RoomRecording from "../../../components/room/RoomRecording";
import { NETWORK_ORIGIN, networkMetadata, onNetwork } from "@/lib/networkHost";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export async function generateMetadata(props: {
  params: Promise<{ roomId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  let name = decodeURIComponent(params.roomId);
  try {
    const res = await fetch(`${API}/rooms/${encodeURIComponent(params.roomId)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const j = await res.json();
      if (j?.room?.name) name = String(j.room.name);
    }
  } catch {}
  // A room on Reply All's hosts is Reply All's (lib/networkHost.ts); the
  // Review Room's own meeting rooms (mtg-*) are left as they were.
  if (!params.roomId.startsWith("mtg-") && (await onNetwork()))
    return networkMetadata({
      title: name,
      description: `${name}, a room on Reply All. Voice, video and chat in the browser.`,
      path: `/room/${encodeURIComponent(params.roomId)}`,
      image: `${NETWORK_ORIGIN}/og/lobby/commons?brand=replyall`,
      imageAlt: "Reply All",
      indexable: false,
    });
  return {
    title: `${name} — Weered Room`,
    description: `Join the ${name} room on Weered. Real-time chat, modules, and presence.`,
    openGraph: {
      title: `${name} — Weered Room`,
      description: `Live room on Weered — join and be present.`,
      url: `https://weered.ca/room/${encodeURIComponent(params.roomId)}`,
    },
    alternates: { canonical: `https://weered.ca/room/${encodeURIComponent(params.roomId)}` },
  };
}

export default async function RoomPage(props: { params: Promise<{ roomId: string }> }) {
  const params = await props.params;
  return (
    <>
      <RoomCanvas roomId={params.roomId} />
      {/* A Fathom case opened in a room on Reply All's floors; nothing elsewhere. */}
      <FathomRoomLayer roomId={params.roomId} />
      {/* A member's own office: its status and door (Reply All only). */}
      <MyOfficeBar roomId={params.roomId} />
      {/* A file from someone's Arsenal on the room's screen (Reply All only). */}
      <ArsenalLayer roomId={params.roomId} />
      {/* A guest on a firm's floor: a floor of their own (Reply All only). */}
      <RoomGetOne />
      {/* A host recording the meeting on their own computer (Reply All only). */}
      <RoomRecording roomId={params.roomId} />
    </>
  );
}
