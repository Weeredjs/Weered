import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { swallow } from "./logger";

/**
 * Jobs that run on their own, the nightly copies above all, stop without a
 * sound: nobody goes looking for a file that isn't there. Each one touches its
 * own mark in one folder once its work is done and checked, and past the age
 * its line allows the GOD accounts get an email, then a reminder until it runs.
 *
 * The folder is JOB_MARKS_DIR, on the server, and its jobs.json lists the jobs,
 * so a new one needs no release. No setting, no watch: a copy of the site on
 * somebody's own computer has no jobs to miss.
 */
type Job = {
  /** The file it touches. */
  mark: string;
  /** What it is, as it reads mid-sentence: "the nightly backup". */
  name: string;
  /** How old the mark may get. */
  hours: number;
  /** Hours between reminders while it stays late; a day when not said. */
  again?: number;
  /** What to do about it. */
  note?: string;
};
type Alert = (subject: string, body: string) => Promise<void>;

const HOUR_MS = 60 * 60_000;
export const JOBS_EVERY_MS = HOUR_MS;

const ago = (hours: number) =>
  hours < 48 ? `${Math.round(hours)} hours ago` : `${Math.floor(hours / 24)} days ago`;

/** What the watch does each time it looks; pure apart from the folder and the mail. */
export function makeJobWatch(alert: Alert, now: () => number = Date.now) {
  // Kept in the folder, so a release doesn't send the same email again, and
  // here, so a folder that takes no writes doesn't send one every hour.
  const told = new Map<string, number>();
  const lastTold = (file: string) => {
    let kept = 0;
    try {
      kept = Number(readFileSync(file, "utf8")) || 0;
    } catch {
      // never told
    }
    return Math.max(kept, told.get(file) ?? 0);
  };
  const tell = async (file: string, again: number, subject: string, body: string) => {
    if (now() - lastTold(file) < again * HOUR_MS) return;
    told.set(file, now());
    try {
      writeFileSync(file, String(now()));
    } catch (e) {
      swallow(e);
    }
    await alert(subject, body);
  };

  return async (dir: string | undefined = process.env.JOB_MARKS_DIR) => {
    if (!dir) return;
    let jobs: Job[];
    try {
      jobs = JSON.parse(readFileSync(join(dir, "jobs.json"), "utf8"));
    } catch {
      await tell(
        join(dir, "told-list"),
        24,
        "Weered: the backup watch can't read its list",
        "It can't say whether the backups ran until its list on the server (jobs.json) is back.",
      );
      return;
    }
    for (const job of jobs) {
      const mark = statSync(join(dir, job.mark), { throwIfNoEntry: false });
      const hours = mark ? (now() - mark.mtimeMs) / HOUR_MS : Infinity;
      if (hours <= job.hours) continue;
      const when = mark ? `It last finished ${ago(hours)}.` : "There is no record of it finishing.";
      await tell(
        join(dir, `told-${job.mark}`),
        job.again ?? 24,
        `Weered: ${job.name} is late`,
        [when, job.note].filter(Boolean).join(" "),
      );
    }
  };
}
