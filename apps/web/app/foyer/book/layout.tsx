import type { Metadata } from "next";
import { OFFICE_FIRM, OWNER } from "@/lib/owner";

// The booking page's own name in the tab and in a shared link's preview.
export const metadata: Metadata = {
  title: { absolute: `Book time with ${OWNER} · ${OFFICE_FIRM}` },
  description: `Pick 30 minutes with ${OWNER} in his online office. No app, no sign-in.`,
  openGraph: {
    title: `Book time with ${OWNER}`,
    description: `Pick 30 minutes with ${OWNER} in his online office. No app, no sign-in.`,
    siteName: OFFICE_FIRM,
    images: [],
  },
  twitter: {
    card: "summary",
    title: `Book time with ${OWNER}`,
    description: `Pick 30 minutes with ${OWNER} in his online office.`,
  },
};

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
