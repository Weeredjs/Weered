"use client";

// Where a finished census goes next. Fathom prices it, and only someone with a
// Fathom desk can: for them, their desk. A member without one used to land on
// Fathom's front page with a live group in hand and nothing to do there
// (2026-12-15); now they can say so to us, or link a login they have. A visitor
// gets the contact page, in a new tab so the census stays put.
import { useEffect, useState } from "react";
import FathomAsk from "@/components/office/FathomAsk";
import { hasAccount } from "@/lib/hasAccount";
import { OWNER_FIRST } from "@/lib/owner";

const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

export default function FathomNext({ onDownload }: { onDownload: () => void }) {
  const [desk, setDesk] = useState("");
  const [member, setMember] = useState(false);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!hasAccount()) return;
    setMember(true);
    let off = false;
    fetch(`${API}/fathom/me`, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then(
        (j) =>
          !off && j?.linked && setDesk(String(j.deskUrl || "https://fathom.scotiablue.com/desk")),
      )
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  return (
    <>
      <div className="pc-acts">
        <button type="button" onClick={onDownload}>
          Download in Fathom&apos;s template
        </button>
        {desk ? (
          <a className="cr-btn cr-ghost" href={desk} target="_blank" rel="noopener">
            Price it on your Fathom desk →
          </a>
        ) : member ? (
          <button type="button" className="pc-ghost" onClick={() => setAsk(true)}>
            Have this group priced →
          </button>
        ) : (
          <a className="cr-btn cr-ghost" href="/contact" target="_blank" rel="noopener">
            Ask about having it priced →
          </a>
        )}
      </div>
      <p className="pc-fine">
        {desk
          ? "Upload the template file there: Fathom prices the group, reads its current plan and builds the client deck."
          : `Fathom prices a group from its census, reads its current plan and builds the client deck. No Fathom desk yet? Tell ${OWNER_FIRST} about the group.`}{" "}
        This page read the census in your browser and sent nothing.
      </p>
      {ask && <FathomAsk onClose={() => setAsk(false)} />}
    </>
  );
}
