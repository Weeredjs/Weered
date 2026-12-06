"use client";

// "My office" in the office menu (James 2026-12-05): the member's own room, the
// briefcase. The first press opens it; after that the row goes there, and
// Edit opens its settings (status, door, where it sits).
import { openCalendar } from "./CalendarOverlay";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWeered } from "../WeeredProvider";
import { openMyOffice, useMyOffice } from "@/lib/myOffice";
import StatusDot from "./StatusDot";
import OfficeSettings from "./OfficeSettings";

const CLS =
  "weered-left-link rounded-xl border px-3 py-2.5 transition-all flex items-center gap-2.5 ";

export default function MyOfficeRow({ pathname }: { pathname: string }) {
  const w = useWeered() as any;
  const me = w?.me?.id ? String(w.me.id) : "";
  const router = useRouter();
  const [office] = useMyOffice(!!me);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!me) return null;

  const here = hereFloor(pathname, w?.currentLobbyId);
  const active = !!office && pathname === `/room/${office.roomId}`;

  const open = async (e: React.MouseEvent) => {
    if (office) return;
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const o = await openMyOffice(here);
      router.push(`/room/${o.roomId}`);
    } catch (err: any) {
      setNote(String(err?.message || "That didn't open. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ofc-nav-mine">
      <Link
        href={office ? `/room/${office.roomId}` : "#"}
        onClick={open}
        className={
          CLS +
          (active
            ? "weered-left-link-active border-violet-500/25 bg-violet-500/12"
            : "border-white/[.06] bg-white/[.02] hover:bg-white/[.06] hover:border-white/[.12]")
        }
      >
        <span className="text-[15px] opacity-70">▣</span>
        <span className="flex-1 font-semibold text-[13px]">{busy ? "Opening…" : "My office"}</span>
        <StatusDot userId={me} />
        {/* Your calendar, big (CalendarOverlay.tsx; James 2026-12-06). */}
        <button
          type="button"
          className="ofc-nav-edit"
          title="Your calendar"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openCalendar();
          }}
        >
          Calendar
        </button>
        {office && (
          <button
            type="button"
            className="ofc-nav-edit"
            aria-expanded={editing}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setEditing((v) => !v);
            }}
          >
            Edit
          </button>
        )}
      </Link>
      {editing && office && <OfficeSettings office={office} here={here} />}
      {!office && <div className="ofc-nav-hint">{note || "Your own room. Take it anywhere."}</div>}
    </div>
  );
}

/** The floor this page is on, to pin to. */
export function hereFloor(pathname: string, currentLobbyId?: string): string {
  const m = pathname.match(/^\/lobby\/([A-Za-z0-9_-]{1,64})/);
  if (m) return m[1];
  return String(currentLobbyId || "");
}
