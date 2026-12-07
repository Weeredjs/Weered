import type { Metadata } from "next";
import { Suspense } from "react";
import NetShell from "../NetShell";
import VerifyBox from "./VerifyBox";

export const metadata: Metadata = {
  title: { absolute: "Confirm your email · Reply All" },
  robots: { index: false },
};

// Reply All's own confirm page (James 2026-12-06: a broker never sees
// "Weered"); the web middleware serves it at /verify-email on Reply All.
export default function VerifyEmail() {
  return (
    <NetShell page="account">
      <Suspense fallback={<p className="net-lead">Confirming…</p>}>
        <VerifyBox />
      </Suspense>
    </NetShell>
  );
}
