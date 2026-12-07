import type { Metadata } from "next";
import { Suspense } from "react";
import NetShell from "../NetShell";
import ResetBox from "./ResetBox";

export const metadata: Metadata = {
  title: { absolute: "Choose a new password · Reply All" },
  robots: { index: false },
};

// Reply All's own reset page (James 2026-12-06); the web middleware serves it
// at /reset-password on Reply All.
export default function ResetPassword() {
  return (
    <NetShell page="account">
      <p className="net-kicker">Your account</p>
      <h1>Choose a new password.</h1>
      <Suspense fallback={null}>
        <ResetBox />
      </Suspense>
    </NetShell>
  );
}
