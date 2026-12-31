import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeJobWatch } from "../../src/lib/jobWatch";

// The job watch (lib/jobWatch.ts): a nightly job that didn't run sends one
// email, and a reminder now and then until it runs again.
const HOUR = 60 * 60_000;
const START = Date.UTC(2026, 11, 31, 12);

let dir: string;
let clock: number;
let mails: { subject: string; body: string }[];

const watch = () =>
  makeJobWatch(
    async (subject, body) => {
      mails.push({ subject, body });
    },
    () => clock,
  );
const ran = (mark: string, hoursAgo = 0) => {
  const at = new Date(clock - hoursAgo * HOUR);
  writeFileSync(join(dir, mark), "");
  utimesSync(join(dir, mark), at, at);
};
const list = (jobs: unknown) => writeFileSync(join(dir, "jobs.json"), JSON.stringify(jobs));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "jobs-"));
  clock = START;
  mails = [];
  list([
    { mark: "nightly", name: "the nightly backup", hours: 30, note: "Have it looked at today." },
    { mark: "away", name: "the copy kept elsewhere", hours: 76, again: 168 },
  ]);
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

describe("the job watch", () => {
  it("says nothing while every job is on time", async () => {
    ran("nightly", 29);
    ran("away", 75);
    await watch()(dir);
    expect(mails).toEqual([]);
  });

  it("says which job is late, since when, and what to do", async () => {
    ran("nightly", 31);
    ran("away", 80);
    await watch()(dir);
    expect(mails).toEqual([
      {
        subject: "Weered: the nightly backup is late",
        body: "It last finished 31 hours ago. Have it looked at today.",
      },
      { subject: "Weered: the copy kept elsewhere is late", body: "It last finished 3 days ago." },
    ]);
  });

  it("counts a job that never left its mark as late", async () => {
    ran("away");
    await watch()(dir);
    expect(mails).toHaveLength(1);
    expect(mails[0].body).toBe("There is no record of it finishing. Have it looked at today.");
  });

  it("reminds once a day, or as seldom as the list says, not every hour", async () => {
    ran("nightly", 31);
    ran("away", 80);
    const look = watch();
    for (let h = 0; h < 72; h++) {
      await look(dir);
      clock += HOUR;
    }
    expect(mails.filter((m) => m.subject.includes("nightly"))).toHaveLength(3);
    expect(mails.filter((m) => m.subject.includes("elsewhere"))).toHaveLength(1);
  });

  it("doesn't send the same email again because the site was released", async () => {
    ran("nightly", 31);
    ran("away");
    await watch()(dir);
    clock += HOUR;
    await watch()(dir);
    expect(mails).toHaveLength(1);
  });

  it("goes quiet when the job runs again, and speaks up the next time", async () => {
    ran("nightly", 31);
    ran("away");
    const look = watch();
    await look(dir);
    ran("nightly");
    clock += 25 * HOUR;
    await look(dir);
    expect(mails).toHaveLength(1);
    clock += 6 * HOUR;
    await look(dir);
    expect(mails).toHaveLength(2);
  });

  it("says so, once a day, when it can't read its own list", async () => {
    writeFileSync(join(dir, "jobs.json"), "not a list");
    const look = watch();
    await look(dir);
    clock += HOUR;
    await look(dir);
    expect(mails.map((m) => m.subject)).toEqual(["Weered: the backup watch can't read its list"]);
  });

  it("does nothing where there are no jobs to watch", async () => {
    await watch()("");
    expect(mails).toEqual([]);
  });
});
