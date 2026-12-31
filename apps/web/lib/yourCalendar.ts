// Whose calendar "Your calendar" opens (components/office/CalendarOverlay.tsx).
// Calendars belong to firms' floors. Yours is the floor you run, then the firm
// you've set as your own. A floor you only joined is somewhere you can book
// time, never yours: someone who joined one firm's floor to look round had that
// firm's booking page open as "Your calendar" (reported 2026-12-14).

export type CalendarFloor = {
  id: string;
  name: string;
  /** Its owner or an admin: they see what's booked. */
  runs: boolean;
  /** The firm this member set as their own. */
  firm: boolean;
};

export const isYours = (f: CalendarFloor | undefined): boolean => !!f && (f.runs || f.firm);

/** Yours first (the ones you run, then your firm), then the rest. */
export function sortCalendars(list: CalendarFloor[]): CalendarFloor[] {
  return [...list].sort(
    (a, b) => Number(b.runs) - Number(a.runs) || Number(b.firm) - Number(a.firm),
  );
}

/** The floor to open on: the one asked for, or yours; "" when none is yours. */
export function firstCalendar(list: CalendarFloor[], want = ""): string {
  return want || sortCalendars(list).find(isYours)?.id || "";
}
