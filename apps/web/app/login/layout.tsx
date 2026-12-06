import { Metadata } from "next";

// The sign-in page is served on Weered's hosts and on Reply All's, from one
// build, so it names neither in the server's copy (OfficeBrand titles it on
// Reply All). Kept out of search engines (Daily Ops for James, 2026-12-05): with
// ?next=/lobby/<firm> in its address it shows a firm's mark, and a sign-in page
// is nothing to find in search anyway.
export const metadata: Metadata = {
  title: { absolute: "Sign in" },
  description: "Sign in, or make a free account.",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
