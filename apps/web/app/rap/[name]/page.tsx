import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import RapSheetView from "./RapSheetView";
import { rapLink, STATUS, type RapSheet } from "../../../lib/rapSheet";
import { askApi } from "@/lib/serverApi";

// weered.ca/rap/<name>: a player's rap sheet, the page a shared link opens
// (2026-11-01). Read from the API on this machine, like the middleware does.
const fetchSheet = cache(async (name: string): Promise<RapSheet | null | "unsaid"> => {
  const said = await askApi<any>(`/rapsheet/${encodeURIComponent(name)}`);
  if (said === "unsaid") return said;
  return said !== "none" && said.got?.ok ? (said.got.sheet as RapSheet) : null;
});

export async function generateMetadata(props: {
  params: Promise<{ name: string }>;
}): Promise<Metadata> {
  const { name } = await props.params;
  const s = await fetchSheet(name);
  if (!s || s === "unsaid")
    return { title: { absolute: "Rap sheet | Weered" }, robots: { index: false } };
  const title = `${s.name}'s rap sheet | Weered`;
  const description = [
    `${s.rank.title}, ${STATUS[s.tier] || "Innocent"}.`,
    s.crew ? `Rides with ${s.crew.tag ? `[${s.crew.tag}] ` : ""}${s.crew.name}.` : "",
    s.playstyles.length ? `Into ${s.playstyles.slice(0, 3).join(", ").toLowerCase()}.` : "",
    s.lookingForLabel ? `Wants: ${s.lookingForLabel.toLowerCase()}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  // The card as a picture (app/og/rap/[name]/route.tsx), by its full address.
  const image = {
    url: `https://weered.ca/og/rap/${encodeURIComponent(s.username)}`,
    width: 1200,
    height: 630,
    alt: `${s.name}'s rap sheet`,
  };
  return {
    // Already names Weered; the layout's "%s | Weered" would double it.
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      url: rapLink(s),
      type: "profile",
      siteName: "Weered",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
    alternates: { canonical: rapLink(s) },
  };
}

export default async function RapSheetPage(props: { params: Promise<{ name: string }> }) {
  const { name } = await props.params;
  const s = await fetchSheet(name);
  // "Not found" takes a page out of search, so it's only said when it's true.
  if (s === "unsaid") throw new Error("The API didn't answer for this rap sheet.");
  if (!s) notFound();
  return <RapSheetView sheet={s} />;
}
