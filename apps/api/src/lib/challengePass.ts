// What the two challenge workers share (challengeWorker.ts, chessChallengeWorker.ts).

/** A challenge still running. A game finished in its last minutes can reach us
 *  late, so it's looked at for two hours past its end. */
export const stillOpen = (now = Date.now()) => ({
  status: "ACTIVE" as const,
  OR: [{ endsAt: null }, { endsAt: { gt: new Date(now - 2 * 3600_000) } }],
});

/** Runs `job`, unless the last run is still going. */
export function oneAtATime(job: () => Promise<void>): () => void {
  let busy = false;
  return () => {
    if (busy) return;
    busy = true;
    void job().finally(() => {
      busy = false;
    });
  };
}
