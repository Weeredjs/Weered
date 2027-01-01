import type { Metadata } from "next";
import { inviteCard, type Invite } from "../../../lib/shareCards";
import { askApi } from "@/lib/serverApi";
import { NETWORK_ORIGIN, networkMetadata, onNetwork } from "@/lib/networkHost";

// What an invite link unfolds into when it's shared (2026-11-12, with the share
// buttons): who invited you, where to, and that lobby's own card. The page is a
// client page with no tags of its own, so every invite used to unfold into the
// site's generic card. Invite links are never indexed. On Reply All's hosts the
// card is Reply All's (lib/networkHost.ts): a client's link into a firm's floor
// unfolded as Weered in their e-mail and in Teams.
const SITE = "https://weered.ca";

export async function generateMetadata(props: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await props.params;
  const said = await askApi<any>(`/invites/${encodeURIComponent(token)}`);
  const invite = typeof said === "object" && said.got?.ok ? (said.got.invite as Invite) : null;
  if (await onNetwork()) {
    const ra = inviteCard(invite, "Reply All");
    return networkMetadata({
      title: ra.title,
      description: ra.description,
      path: `/invite/${encodeURIComponent(token)}`,
      image: `${NETWORK_ORIGIN}/og/lobby/${encodeURIComponent(ra.lobbyId || "commons")}?brand=replyall`,
      imageAlt: ra.title,
      indexable: false,
    });
  }
  const card = inviteCard(invite);
  const image = card.lobbyId
    ? `${SITE}/og/lobby/${encodeURIComponent(card.lobbyId)}`
    : `${SITE}/og`;
  return {
    title: { absolute: card.title },
    description: card.description,
    robots: { index: false, follow: false },
    openGraph: {
      title: card.title,
      description: card.description,
      type: "website",
      siteName: "Weered",
      images: [{ url: image, width: 1200, height: 630, alt: card.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: card.title,
      description: card.description,
      images: [image],
    },
  };
}

export default function InviteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
