"use client";

// A floor's front desk (James 2026-11-29): on the office's own host, the top
// of a floor's room list. The floor's concierge (the lobby's own host, Admin →
// Host) welcomes the visitor by name and says what the rooms are for, and the
// building directory is one press away. It says, posts and asks nothing else:
// no model is called and nothing lands in the chat.
//
// Under the welcome (James 2026-12-05: "just more. Announcements, updates"):
// the floor's own notices (its forum's Announcements, which its owner and
// moderators post), the rooms with people in them now, and on the open floor
// what's new in the building (lib/officeNews.ts).

import { DeskGroup, DeskItem, DESK_MENU_CSS } from "./DeskMenu";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FloorMark, OPEN_DIRECTORY } from "./OfficeDirectory";
import { conciergeLine, floorKind, visitorName } from "@/lib/officeFloors";
import { OFFICE_NEWS, ago } from "@/lib/officeNews";
import { useFloors } from "./useOffice";
import { peopleByRoom, useFloorPresence, type FloorPerson } from "@/lib/floorPresence";
import GuestPasses from "./GuestPasses";
import FirmPeople from "./FirmPeople";
import FloorSetup, { InviteTeam, useSetup } from "./FloorSetup";
import FloorTour, { OPEN_FLOOR_TOUR, tourSeen } from "./FloorTour";
import OfficeMate from "./OfficeMate";
import FloorForum from "./FloorForum";
import HandOver from "./HandOver";
import FloorPlanCard from "./FloorPlanCard";
import FloorCallsCard from "./FloorCallsCard";
import FirmPageCard, { useFirmPage } from "./FirmPageCard";
import type { Calls } from "./CallList";
import GetOne from "./GetOne";
import { isGuestSession } from "@/lib/guestSession";

// The office host's fetch shim sends api.weered.ca to its own /api.
const API = process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";

type Notice = { id: string; title: string; createdAt: string; authorName?: string };

/** The floor's latest notices: its forum's Announcements, newest first. */
/** "Jordan in there now", "Jordan and Priya", "Jordan, Priya and 2 more". */
function whoIsThere(people: FloorPerson[], here: number): string {
  const first = (p: FloorPerson) => String(p.name || "").split(/\s+/)[0] || "Someone";
  const names = people.map(first);
  const rest = Math.max(0, here - names.length);
  if (!names.length) return `${here} ${here === 1 ? "person" : "people"} in there now`;
  if (names.length === 1 && !rest) return `${names[0]} is in there now`;
  if (names.length === 2 && !rest) return `${names[0]} and ${names[1]}`;
  const shown = names.slice(0, 2);
  const more = names.length - shown.length + rest;
  return `${shown.join(", ")} and ${more} more`;
}

/** Their faces, small, overlapping: up to four. */
function Faces({ people }: { people: FloorPerson[] }) {
  return (
    <span
      className="ofc-desk-faces"
      aria-hidden
      style={{
        display: "inline-flex",
        alignItems: "center",
        marginLeft: "auto",
        paddingLeft: 6,
        flexShrink: 0,
      }}
    >
      {people.slice(0, 4).map((p, i) => (
        <span
          key={p.id}
          title={p.name}
          style={{
            width: 20,
            height: 20,
            borderRadius: "50%",
            marginLeft: i ? -6 : 0,
            border: "1.5px solid rgba(10,20,30,.9)",
            overflow: "hidden",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 9,
            fontWeight: 700,
            color: "#fff",
            background: p.avatarColor || "#38506b",
            flexShrink: 0,
          }}
        >
          {p.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.avatar}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            (p.name || "?")[0]?.toUpperCase()
          )}
        </span>
      ))}
    </span>
  );
}

function useNotices(lobbyId: string): Notice[] {
  const [list, setList] = useState<Notice[]>([]);
  useEffect(() => {
    let live = true;
    setList([]);
    const q = new URLSearchParams({ lobbyId, category: "ANNOUNCEMENT", sort: "new", limit: "2" });
    fetch(`${API}/forum/posts?${q}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!live || !Array.isArray(j?.posts)) return;
        setList(
          j.posts
            .filter((p: any) => p && typeof p.id === "string" && typeof p.title === "string")
            .map((p: any) => ({
              id: p.id,
              title: p.title,
              createdAt: String(p.createdAt || ""),
              authorName: p.authorName,
            })),
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lobbyId]);
  return list;
}

/** The floor's booking page, when it takes bookings or the viewer runs it
 *  (components/office/FloorBook.tsx, 2026-12-05). */
function useCalendarDoor(
  lobbyId: string,
  on: boolean,
): { open: boolean; host: boolean; owner: boolean } {
  const [s, setS] = useState({ open: false, host: false, owner: false });
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch(`${API}/floors/${encodeURIComponent(lobbyId)}/calendar`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j?.ok && setS({ open: !!j.open, host: !!j.host, owner: !!j.owner }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lobbyId, on]);
  return s;
}

/** Mate closed by hand on this floor, in this tab. */
function mateClosed(lobbyId: string): boolean {
  try {
    return sessionStorage.getItem(`ra-mate-closed:${lobbyId}`) === "1";
  } catch {
    return false;
  }
}

export default function FrontDesk({ lobbyId }: { lobbyId: string }) {
  const floors = useFloors();
  const floor = floors?.find((f) => f.id === lobbyId) || null;
  const [name, setName] = useState("");
  useEffect(() => setName(visitorName()), [lobbyId]);

  const notices = useNotices(lobbyId);
  const floorPeople = useFloorPresence(lobbyId);
  const [allNews, setAllNews] = useState(false);
  const firm = !!floor && floor.kind !== "commons" && floor.tier !== "space";
  const cal = useCalendarDoor(lobbyId, !!floor);
  const [passes, setPasses] = useState(false);
  // The owner's people (FirmPeople.tsx); the owner's email opens it (?people=1).
  const [people, setPeople] = useState(false);
  const [team, setTeam] = useState(false);
  const [plan, setPlan] = useState(false);
  const closePlan = useCallback(() => setPlan(false), []);
  // Who asked this floor for a call (room/RoomCalls.tsx): its owner's and admins'.
  const [calls, setCalls] = useState<Calls | null>(null);
  const [callsOpen, setCallsOpen] = useState(false);
  const closeCalls = useCallback(() => setCallsOpen(false), []);
  useEffect(() => {
    if (!cal.host || !firm) return setCalls(null);
    let live = true;
    fetch(`${API}/floors/${encodeURIComponent(lobbyId)}/calls`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setCalls(j?.ok ? j : null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [cal.host, firm, lobbyId]);
  const [member, setMember] = useState(false);
  useEffect(() => setMember(!isGuestSession()), []);
  // The firm's public page: the owner's to write, its people's to be on.
  const [firmPage, setFirmPage] = useFirmPage(lobbyId, firm && member);
  const [pageOpen, setPageOpen] = useState(false);
  const closePage = useCallback(() => setPageOpen(false), []);
  const toCall = calls?.calls.filter((c) => !c.doneAt).length || 0;
  // A firm floor's owner: the setup checklist (FloorSetup.tsx).
  const setup = useSetup(lobbyId, cal.owner && firm);
  useEffect(() => {
    if (cal.owner && new URLSearchParams(window.location.search).get("people") === "1")
      setPeople(true);
  }, [cal.owner]);
  // The tour and Mate (James 2026-12-06): the tour starts by itself the first
  // time an owner sees a floor with setup left; Mate stays open beside the
  // checklist until setup is done (unless closed in this tab), then waits as
  // a button for anyone signed in.
  const left = setup.steps ? setup.steps.filter((x) => !x.done).length : 0;
  const [tour, setTour] = useState(false);
  const [mateOpen, setMateOpen] = useState(false);
  const [forum, setForum] = useState(false);
  useEffect(() => {
    if (!setup.steps || !left) return;
    // The tour first, Mate when it's done (the walk 12-06: both, and the
    // cookie notice, opened on top of each other on a new owner's first look).
    if (!tourSeen(lobbyId)) return setTour(true);
    if (!mateClosed(lobbyId)) setMateOpen(true);
    // Once per floor load: steps ticking off shouldn't reopen what was closed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!setup.steps, lobbyId]);
  useEffect(() => {
    const go = () => setTour(true);
    window.addEventListener(OPEN_FLOOR_TOUR, go);
    return () => window.removeEventListener(OPEN_FLOOR_TOUR, go);
  }, []);

  // Who is in each room, live (lib/floorPresence.ts): the cards name them.
  const inRooms = peopleByRoom(floorPeople, lobbyId);
  if (!floor) return null;
  const line = conciergeLine(floor, name);
  const busy = (floor.roomList || [])
    .map((r) => {
      const people = inRooms.get(r.id) || [];
      return { ...r, people, here: Math.max(r.here, people.length) };
    })
    .filter((r) => r.here > 0)
    .sort((a, b) => b.here - a.here)
    .slice(0, 2);
  const news =
    floor.kind === "commons" ? OFFICE_NEWS.slice(0, allNews ? OFFICE_NEWS.length : 2) : [];

  return (
    <div
      className="office-frontdesk"
      style={{
        flexShrink: 0,
        borderRadius: 12,
        padding: "12px 14px",
        display: "flex",
        gap: 12,
        alignItems: "flex-start",
      }}
    >
      <FloorMark floor={floor} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 10,
            letterSpacing: ".14em",
            textTransform: "uppercase",
            color: "rgba(163,180,202,.8)",
            marginBottom: 3,
          }}
        >
          {floor.concierge
            ? `${floor.concierge.emoji ? `${floor.concierge.emoji} ` : ""}${floor.concierge.name} · front desk`
            : "Front desk"}
        </div>
        {line ? (
          <div className="office-frontdesk-line" style={{ fontSize: 13, lineHeight: 1.45 }}>
            {line}
          </div>
        ) : (
          <div className="office-frontdesk-line" style={{ fontSize: 13, lineHeight: 1.45 }}>
            Welcome{name ? `, ${name}` : ""}. Pick a room and press Join for voice and video.
          </div>
        )}
        {floor.demo && (
          <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--o-d9b878)" }}>
            {floorKind(floor)}: a made-up firm, to show what a partner's own space looks like.
          </div>
        )}
        {(notices.length > 0 || busy.length > 0 || news.length > 0) && (
          <ul className={`ofc-desk-board${allNews ? " is-open" : ""}`}>
            {notices.map((n) => (
              <li key={n.id}>
                <span className="ofc-desk-tag is-notice">Notice</span>
                <Link href={`/forum/${n.id}`} className="ofc-desk-text">
                  <b>{n.title}</b>
                </Link>
                <span className="ofc-desk-when">{ago(n.createdAt)}</span>
              </li>
            ))}
            {busy.map((r) => (
              <li key={r.id}>
                <span className="ofc-desk-tag is-live">Live</span>
                <Link href={`/room/${r.id}`} className="ofc-desk-text">
                  <b>{r.name}</b> · {whoIsThere(r.people, r.here)}
                </Link>
                {r.people.length > 0 && <Faces people={r.people} />}
              </li>
            ))}
            {news.map((n) => (
              <li key={n.title}>
                <span className="ofc-desk-tag is-new">New</span>
                <span className="ofc-desk-text" title={`${n.title}. ${n.line}`}>
                  <b>{n.title}.</b> {n.line}
                </span>
                <span className="ofc-desk-when">{ago(n.date)}</span>
              </li>
            ))}
          </ul>
        )}
        {setup.steps && (
          <FloorSetup
            lobbyId={lobbyId}
            steps={setup.steps}
            onTeam={() => setTeam(true)}
            onGuest={() => setPasses(true)}
            onTour={() => setTour(true)}
            onMate={() => setMateOpen(true)}
          />
        )}
        {tour && setup.steps && (
          <FloorTour
            lobbyId={lobbyId}
            steps={setup.steps}
            onClose={() => {
              setTour(false);
              if (left && !mateClosed(lobbyId)) setMateOpen(true);
            }}
            onMate={() => setMateOpen(true)}
          />
        )}
        {firm && member && (
          <OfficeMate
            lobbyId={lobbyId}
            floorName={floor.name}
            open={mateOpen}
            onClose={() => {
              setMateOpen(false);
              try {
                sessionStorage.setItem(`ra-mate-closed:${lobbyId}`, "1");
              } catch {}
            }}
          />
        )}
        <div className="ofc-desk-foot ofc-dm">
          <style>{DESK_MENU_CSS}</style>
          {/* The owner's tools first, then what's around the building. */}
          <DeskGroup title="Your floor">
            {firm && (cal.open || cal.host || cal.owner) && (
              <DeskItem
                icon="calendar"
                label={cal.host ? "Your calendar" : "Book a time"}
                hint={cal.host ? "Bookings and your booking link" : "Pick a time to meet"}
                href={`/lobby/${encodeURIComponent(lobbyId)}/book`}
                data-tour="meeting"
              />
            )}
            {cal.owner && (
              <DeskItem
                icon="pass"
                label="Guest passes"
                hint="Bring a client in, no account"
                onClick={() => setPasses(true)}
                data-tour="guest"
              />
            )}
            {cal.owner && firm && (
              <DeskItem
                icon="invite"
                label="Invite your team"
                hint="A link, or your email domain"
                onClick={() => setTeam(true)}
                data-tour="team"
              />
            )}
            {cal.owner && (
              <DeskItem
                icon="people"
                label="Your people"
                hint="Who's on the floor, and their access"
                onClick={() => setPeople(true)}
              />
            )}
            {calls && (
              <DeskItem
                icon="call"
                label={toCall ? `Calls to make (${toCall})` : "Calls to make"}
                hint="Guests who asked for one"
                onClick={() => setCallsOpen(true)}
              />
            )}
            {firmPage && (firmPage.owner || firmPage.on) && (
              <DeskItem
                icon="page"
                label={firmPage.owner ? "Your public page" : "The firm's public page"}
                hint={
                  firmPage.owner
                    ? firmPage.on
                      ? "On: clients can find you"
                      : "Off: let clients find you"
                    : firmPage.listing
                      ? "See it, and be on it"
                      : "What clients see"
                }
                onClick={() => setPageOpen(true)}
              />
            )}
            {cal.owner && firm && !floor.demo && (
              <DeskItem
                icon="plan"
                label="Your floor's plan"
                hint="What it costs, and cancelling"
                onClick={() => setPlan(true)}
              />
            )}
          </DeskGroup>
          <DeskGroup title="Around the building">
            <DeskItem
              icon="building"
              label="Building directory"
              hint="Every floor and who's in"
              onClick={() => window.dispatchEvent(new CustomEvent(OPEN_DIRECTORY))}
            />
            {firm && member && (
              <DeskItem
                icon="mate"
                label="Ask Mate"
                hint="Your setup helper"
                aria-pressed={mateOpen}
                onClick={() => setMateOpen((v) => !v)}
              />
            )}
            {firm && (
              <DeskItem
                icon="forum"
                label="Forum"
                hint="This floor's posts"
                className="ofc-forum-door"
                onClick={() => setForum(true)}
              />
            )}
            {/* Anyone but its owner: a floor like this of their own (GetOne.tsx). */}
            {firm && !cal.owner && <GetOne lobbyId={lobbyId} item />}
            {/* Staff: hand a founding floor to its firm (HandOver.tsx). */}
            {firm && member && <HandOver lobbyId={lobbyId} floorName={floor.name} item />}
          </DeskGroup>
          {forum && (
            <FloorForum lobbyId={lobbyId} floorName={floor.name} onClose={() => setForum(false)} />
          )}
          {callsOpen && calls && (
            <FloorCallsCard
              lobbyId={lobbyId}
              floorName={floor.name}
              calls={calls}
              onChange={setCalls}
              onClose={closeCalls}
            />
          )}
          {pageOpen && firmPage && (
            <FirmPageCard
              lobbyId={lobbyId}
              floorName={floor.name}
              state={firmPage}
              onChange={setFirmPage}
              onClose={closePage}
            />
          )}
          {plan && <FloorPlanCard lobbyId={lobbyId} floorName={floor.name} onClose={closePlan} />}
          {team && (
            <InviteTeam
              lobbyId={lobbyId}
              floorName={floor.name}
              onPeople={() => setPeople(true)}
              onClose={() => setTeam(false)}
            />
          )}
          {people && (
            <FirmPeople
              lobbyId={lobbyId}
              floorName={floor.name}
              fathomOn={floor.fathom !== false}
              onClose={() => {
                setPeople(false);
                setup.reload();
              }}
            />
          )}
          {passes && (
            <GuestPasses
              lobbyId={lobbyId}
              floorName={floor.name}
              onClose={() => {
                setPasses(false);
                setup.reload();
              }}
            />
          )}
          {floor.kind === "commons" && OFFICE_NEWS.length > 2 && (
            <button type="button" className="ofc-desk-more" onClick={() => setAllNews((v) => !v)}>
              {allNews ? "Fewer updates" : `All ${OFFICE_NEWS.length} updates in full`}
            </button>
          )}
        </div>
      </div>
      <style>{`
        @media (max-width: 1100px) {
          .office-frontdesk { padding: 9px 12px !important; }
          .office-frontdesk-line { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        }
      `}</style>
    </div>
  );
}
