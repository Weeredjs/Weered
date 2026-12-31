// The desktop installers this site hands out itself: a folder a version, each
// file beside its signature, and release.json for the date and the notes. They
// sit outside the code's folder, so neither a deploy nor a fresh copy of the
// code loses them, and an app can still update when GitHub has nothing for it.
// routes/desktop.ts offers these beside GitHub's own releases, newest first.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { log } from "./logger";

const DIR = () => process.env.DESKTOP_FILES_DIR || "/opt/weered-desktop";
const BASE = () => process.env.NEXT_PUBLIC_API_BASE || "https://api.weered.ca";
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Compare "1.2.10" with "1.2.9" by number, not as text. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** A release in the shape GitHub gives one. `text` is a signature read here. */
export type DesktopRelease = {
  tag_name: string;
  body: string;
  published_at: string;
  assets: { name: string; browser_download_url: string; text?: string }[];
};

/** One of our files, or null: only what's in a version's folder, by its name. */
export function ownFile(version: string, name: string): { path: string; size: number } | null {
  if (!VERSION.test(version) || !NAME.test(name)) return null;
  const path = join(DIR(), version, name);
  const s = statSync(path, { throwIfNoEntry: false });
  return s?.isFile() ? { path, size: s.size } : null;
}

function releaseOf(version: string): DesktopRelease {
  const dir = join(DIR(), version);
  const names = readdirSync(dir).filter((n) => NAME.test(n) && n !== "release.json");
  let about: { published_at?: string; notes?: string } = {};
  try {
    about = JSON.parse(readFileSync(join(dir, "release.json"), "utf8"));
  } catch {
    // No note beside them: the folder's own date will do.
  }
  return {
    tag_name: `desktop-v${version}`,
    body: about.notes || "",
    published_at: about.published_at || statSync(dir).mtime.toISOString(),
    assets: names.map((name) => ({
      name,
      browser_download_url: `${BASE()}/desktop/files/${version}/${name}`,
      ...(name.endsWith(".sig") ? { text: readFileSync(join(dir, name), "utf8") } : {}),
    })),
  };
}

/** The releases kept here, newest first; none when there's no folder. */
export function ownReleases(): DesktopRelease[] {
  let versions: string[];
  try {
    versions = readdirSync(DIR()).filter((v) => VERSION.test(v));
  } catch {
    return [];
  }
  return versions
    .sort((a, b) => compareVersions(b, a))
    .flatMap((v) => {
      try {
        return [releaseOf(v)];
      } catch (e) {
        log.warn("[desktop-updater] our copy can't be read:", v, e);
        return [];
      }
    });
}
