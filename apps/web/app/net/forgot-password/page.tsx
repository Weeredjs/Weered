import type { Metadata } from "next";
import NetShell from "../NetShell";
import ForgotBox from "./ForgotBox";

export const metadata: Metadata = {
  title: { absolute: "Forgot your password? · Reply All" },
  robots: { index: false },
};

// Reply All's own page for a lost password (it opened Weered's); the web
// middleware serves it at /forgot-password on Reply All.
export default function ForgotPassword() {
  return (
    <NetShell page="account">
      <p className="net-kicker">Your account</p>
      <h1>Forgot your password?</h1>
      <ForgotBox />
    </NetShell>
  );
}
