import { randomUUID } from "node:crypto";

// The draw, worked out whole before anything is saved (routes/tournaments.ts).

export type DrawnMatch = {
  id: string;
  round: number;
  bracketPosition: number;
  entryAId: string | null;
  entryBId: string | null;
  status: "PENDING" | "READY" | "CONFIRMED";
  winnerEntryId: string | null;
  confirmedAt: Date | null;
  nextMatchId: string | null;
};

const match = (round: number, bracketPosition: number): DrawnMatch => ({
  id: randomUUID(),
  round,
  bracketPosition,
  entryAId: null,
  entryBId: null,
  status: "PENDING",
  winnerEntryId: null,
  confirmedAt: null,
  nextMatchId: null,
});

/** Seeds in bracket order, so the best two meet last: 1 8 4 5 2 7 3 6. */
function seedOrder(size: number): number[] {
  if (size === 1) return [1];
  return seedOrder(size / 2).flatMap((s) => [s, size + 1 - s]);
}

/** Lose once and you're out. The top seeds get the byes, already through. */
export function drawSingle(entryIds: string[], now = new Date()): DrawnMatch[] {
  let size = 2;
  while (size < entryIds.length) size *= 2;
  const rounds: DrawnMatch[][] = [];
  for (let n = size / 2, r = 1; n >= 1; n /= 2, r++)
    rounds.push(Array.from({ length: n }, (_, pos) => match(r, pos)));
  const seeds = seedOrder(size);
  rounds.forEach((round, r) =>
    round.forEach((m, pos) => {
      if (r === 0) {
        m.entryAId = entryIds[seeds[pos * 2] - 1] ?? null;
        m.entryBId = entryIds[seeds[pos * 2 + 1] - 1] ?? null;
      }
      const next = rounds[r + 1]?.[Math.floor(pos / 2)];
      if (next) m.nextMatchId = next.id;
      if (m.entryAId && m.entryBId) m.status = "READY";
      else if (r === 0) {
        m.status = "CONFIRMED";
        m.winnerEntryId = m.entryAId || m.entryBId;
        m.confirmedAt = now;
        if (next) next[pos % 2 === 0 ? "entryAId" : "entryBId"] = m.winnerEntryId;
      }
    }),
  );
  return rounds.flat();
}

/** Everyone plays everyone once. */
export function drawRoundRobin(entryIds: string[]): DrawnMatch[] {
  const out: DrawnMatch[] = [];
  for (let i = 0; i < entryIds.length; i++)
    for (let j = i + 1; j < entryIds.length; j++)
      out.push({
        ...match(1, out.length),
        entryAId: entryIds[i],
        entryBId: entryIds[j],
        status: "READY",
      });
  return out;
}
