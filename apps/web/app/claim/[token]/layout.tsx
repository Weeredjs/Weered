import type { Metadata } from "next";
import type { ReactNode } from "react";

// A floor's hand-over link (page.tsx): its own title, and never in search.
export const metadata: Metadata = {
  title: "Claim your floor",
  description: "A floor on Reply All, ready for your firm.",
  robots: { index: false, follow: false },
};

export default function ClaimLayout({ children }: { children: ReactNode }) {
  return children;
}
