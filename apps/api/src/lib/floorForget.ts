// A floor erased for good (lib/lobbyDelete.ts purgeLobby) takes what Reply All
// files under its address with it: its calendar and bookings, its people, its
// claim links, roster, page, calls and setup marks. The database's rows went and
// these files stayed, so the next firm to take the address would have opened
// onto the last one's clients (hardening 2026-12-22).
import { readTenants, writeTenants } from "./officeTenants";
import { readCal, writeCal } from "./floorCalendar";
import { readAff, writeAff } from "./floorAffiliation";
import { readClaims, writeClaims } from "./floorClaims";
import { readRosters, writeRosters } from "./floorRoster";
import { readPages, writePages } from "./floorPage";
import { readCalls, writeCalls } from "./floorCalls";
import { forgetOnboarding } from "./floorOnboarding";
import { roomAccess, setRoomAccess } from "./officeRoomAccess";

export function forgetFloor(id: string, roomIds: string[] = [], eventIds: string[] = []): void {
  const t = readTenants();
  const tenant = t.floors.find((f) => f.id === id);
  // Its card may still be charged: the record of whose it is stays until then.
  if (tenant?.stopBilling) throw new Error("billing not confirmed stopped");
  if (tenant) {
    t.floors = t.floors.filter((f) => f !== tenant);
    writeTenants(t);
  }
  const cal = readCal();
  // Its bookings, and who answered or was asked to its events: those are filed
  // by the event, whose own row goes with the lobby's.
  const events = eventIds.filter((e) => cal.rsvps[e] || cal.invited[e]);
  if (cal.floors[id] || events.length) {
    for (const e of events) {
      delete cal.rsvps[e];
      delete cal.invited[e];
    }
    delete cal.floors[id];
    writeCal(cal);
  }
  const claims = readClaims();
  if (claims.floors[id] || claims.links.some((l) => l.floor === id)) {
    delete claims.floors[id];
    claims.links = claims.links.filter((l) => l.floor !== id);
    writeClaims(claims);
  }
  const aff = readAff();
  if (aff.floors[id]) {
    delete aff.floors[id];
    writeAff(aff);
  }
  const rosters = readRosters();
  if (rosters.floors[id]) {
    delete rosters.floors[id];
    writeRosters(rosters);
  }
  const pages = readPages();
  if (Object.hasOwn(pages.floors, id)) {
    delete pages.floors[id];
    writePages(pages);
  }
  const calls = readCalls();
  if (Object.hasOwn(calls.floors, id)) {
    delete calls.floors[id];
    writeCalls(calls);
  }
  forgetOnboarding(id);
  for (const r of roomIds) if (roomAccess(r)) setRoomAccess(r, null);
}
