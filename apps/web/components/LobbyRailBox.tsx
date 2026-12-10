"use client";

// A community's own sections, in a box of their own under the site's links
// (r/weered review, 2026-12-10: "Let the top-most box show buttons for site
// navigation. Then a box under it for navigating the lobby."). Before, the
// rail BECAME the lobby inside one, with a single way out at its foot, and a
// lobby could rename the site's own links; leaving one was confusing. The
// site's links now stay put and plain (components/LeftRail.tsx), and this box
// carries the community's own words (lib/lobbySections.ts).
import Link from "next/link";
import { SECTION_ORDER, sectionIcon, sectionLabel } from "@/lib/lobbySections";
import { pick, type LobbyLang } from "@/lib/lobbyLang";

export default function LobbyRailBox({
  lobbyId,
  title,
  views,
  active,
  hrefBase,
  lang,
}: {
  lobbyId: string;
  title: string;
  views: string[];
  active: string | null;
  hrefBase: string;
  lang: LobbyLang;
}) {
  const keys = SECTION_ORDER.filter((k) => views.includes(k));
  // A room on its own, before its lobby has said what it has: at least its Lobby.
  const list = keys.length ? keys : ["rooms"];
  return (
    <div
      data-rail-sub="lobby-nav"
      style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,.07)" }}
    >
      <div className="weered-left-title">{title}</div>
      {list.map((k) => {
        // On the lobby's own page; in one of its rooms, none of these is lit.
        const on = active === k || (!active && k === "rooms");
        return (
          <Link
            key={k}
            className={
              "weered-left-link rounded-xl border px-3 py-2.5 transition-all flex items-center gap-2.5 " +
              (on
                ? "weered-left-link-active border-violet-500/25 bg-violet-500/12"
                : "border-white/[.06] bg-white/[.02] hover:bg-white/[.06] hover:border-white/[.12]")
            }
            href={`${hrefBase}?view=${k}`}
          >
            <span className="text-[15px] opacity-70">{sectionIcon(lobbyId, k)}</span>
            <span className="flex-1 font-semibold text-[13px]">
              {pick(sectionLabel(lobbyId, k), lang)}
            </span>
            {on && (
              <span className="h-2 w-2 rounded-full bg-violet-400/90 shadow-[0_0_6px_rgba(124,58,237,.4)]" />
            )}
          </Link>
        );
      })}
    </div>
  );
}
