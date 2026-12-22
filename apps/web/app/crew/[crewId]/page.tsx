import { Metadata } from "next";
import CrewView from "./CrewView";
import { askApi } from "@/lib/serverApi";

async function fetchCrew(crewId: string) {
  const said = await askApi<any>(`/crews/${encodeURIComponent(crewId)}`);
  return typeof said === "object" && said.got?.ok ? said.got.crew : null;
}

export async function generateMetadata(props: {
  params: Promise<{ crewId: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const c = await fetchCrew(params.crewId);
  if (!c) return { title: { absolute: "Crew | Weered" }, description: "A crew on Weered." };
  const recruitStatus = c.recruiting ? "Recruiting now" : "Closed ranks";
  const tag = c.tag ? ` [${c.tag}]` : "";
  const title = `${c.name}${tag} | Weered Crew`;
  const description = c.description
    ? `${c.description.slice(0, 140)}${c.description.length > 140 ? "…" : ""}`
    : `${c.memberCount} member${c.memberCount === 1 ? "" : "s"} · ${recruitStatus}.`;
  return {
    // Already names Weered; the layout's "%s | Weered" would double it.
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      url: `https://weered.ca/crew/${params.crewId}`,
      type: "profile",
      images: c.bannerUrl ? [{ url: c.bannerUrl, alt: c.name }] : undefined,
    },
    twitter: { card: "summary_large_image", title, description },
    alternates: { canonical: `https://weered.ca/crew/${params.crewId}` },
  };
}

export default async function CrewPage(props: { params: Promise<{ crewId: string }> }) {
  const params = await props.params;
  const c = await fetchCrew(params.crewId);
  return <CrewView crewId={params.crewId} initial={c} />;
}
