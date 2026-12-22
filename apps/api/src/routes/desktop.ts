import { log, swallow } from "../lib/logger";
import type { FastifyInstance } from "fastify";
import { BoundedMap } from "../lib/boundedMap";
import { fetchWithTimeout } from "../lib/fetchWithTimeout";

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

/** The release that carries the new signing key (2026-12-22). It is the last one
 *  signed with the old key, so an app older than it installs this one first:
 *  anything later is signed with a key it doesn't know, and it would refuse. */
export const KEY_CHANGE = "0.1.12";

/** The release an app of this version is offered, given the newest there is. */
export function offeredTo(current: string, newest: string): string {
  return compareVersions(current, KEY_CHANGE) < 0 && compareVersions(newest, KEY_CHANGE) > 0
    ? KEY_CHANGE
    : newest;
}

// Tauri desktop auto-updater endpoints (extracted from index.ts). Polls the
// GitHub releases of the desktop repo for the latest desktop-v* build and serves
// the Tauri update manifest. Self-contained: GitHub fetch + an in-process cache.
export default async function desktopRoutes(app: FastifyInstance) {
  type DesktopReleaseManifest = {
    version: string;
    notes: string;
    pub_date: string;
    platforms: Record<string, { signature: string; url: string; downloadUrl: string }>;
  };

  // Installer users download manually (served by /desktop/latest).
  const DOWNLOAD_MATCHERS: Record<string, RegExp> = {
    "windows-x86_64": /Weered.*x64-setup\.exe$/i,
    "darwin-x86_64": /Weered.*x64\.app\.tar\.gz$/i,
    "darwin-aarch64": /Weered.*aarch64\.app\.tar\.gz$/i,
    "linux-x86_64": /weered.*amd64\.AppImage$/i,
  };
  // Signed artifact the Tauri auto-updater downloads + verifies. With
  // bundle.createUpdaterArtifacts=true, Tauri 2 signs the INSTALLER directly
  // (NSIS .exe -> .exe.sig), not a separate .nsis.zip. We ship + install via
  // NSIS, so windows updates from the setup .exe. AppImage / .app.tar.gz are
  // their own updater formats. The sig sibling is <asset>.sig; without it
  // /desktop/updates has no signature and returns 204.
  const UPDATER_MATCHERS: Record<string, RegExp> = {
    "windows-x86_64": /Weered.*x64-setup\.exe$/i,
    "darwin-x86_64": /Weered.*x64\.app\.tar\.gz$/i,
    "darwin-aarch64": /Weered.*aarch64\.app\.tar\.gz$/i,
    "linux-x86_64": /weered.*amd64\.AppImage$/i,
  };

  type GhAsset = { name: string; browser_download_url: string };
  type GhRelease = {
    tag_name: string;
    name: string;
    body: string;
    published_at: string;
    assets: GhAsset[];
    prerelease: boolean;
    draft: boolean;
  };

  const DESKTOP_RELEASE_TTL = 5 * 60 * 1000;
  const DESKTOP_RELEASES_REPO = process.env.DESKTOP_RELEASES_REPO || "Weeredjs/Weered";
  /** What was last read, by version asked for ("" is the newest). */
  const kept = new BoundedMap<
    string,
    { manifest: DesktopReleaseManifest | null; expiresAt: number }
  >(4);

  async function releases(path: string): Promise<any> {
    const headers: Record<string, string> = {
      "User-Agent": "Weered-API/1.0",
      Accept: "application/vnd.github+json",
    };
    if (process.env.GITHUB_TOKEN) headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
    const url = `https://api.github.com/repos/${DESKTOP_RELEASES_REPO}/releases${path}`;
    const res = await fetchWithTimeout(url, { headers });
    if (!res.ok) throw new Error(`GitHub releases ${res.status}`);
    return res.json();
  }

  async function manifestOf(release: GhRelease): Promise<DesktopReleaseManifest | null> {
    const version = release.tag_name.replace(/^desktop-v/, "");
    const platforms: DesktopReleaseManifest["platforms"] = {};
    for (const target of Object.keys(DOWNLOAD_MATCHERS)) {
      const dl = release.assets.find((a) => DOWNLOAD_MATCHERS[target].test(a.name));
      if (!dl) continue;
      const upd = release.assets.find((a) => UPDATER_MATCHERS[target].test(a.name));
      let signature = "";
      if (upd) {
        const sigAsset = release.assets.find((a) => a.name === `${upd.name}.sig`);
        if (sigAsset) {
          try {
            const sigRes = await fetchWithTimeout(sigAsset.browser_download_url, {
              headers: { "User-Agent": "Weered-API/1.0" },
            });
            if (sigRes.ok) signature = (await sigRes.text()).trim();
          } catch (e) {
            swallow(e);
          }
        }
      }
      platforms[target] = {
        signature,
        url: upd ? upd.browser_download_url : dl.browser_download_url,
        downloadUrl: dl.browser_download_url,
      };
    }
    if (Object.keys(platforms).length === 0) return null;
    return {
      version,
      notes: release.body || `Weered Desktop ${version}`,
      pub_date: release.published_at,
      platforms,
    };
  }

  /** One version's release, or the newest when none is named. */
  async function fetchDesktopRelease(version = ""): Promise<DesktopReleaseManifest | null> {
    const had = kept.get(version);
    if (had && had.expiresAt > Date.now()) return had.manifest;
    let manifest: DesktopReleaseManifest | null = null;
    try {
      // The highest version, by its numbers. GitHub's list put desktop-v0.1.9
      // ahead of desktop-v0.1.10, and taking the first one meant no install
      // would ever be offered 0.1.10 (2026-11-14).
      const release: GhRelease | undefined = version
        ? await releases(`/tags/desktop-v${version}`)
        : ((await releases("?per_page=10")) as GhRelease[])
            .filter((r) => !r.draft && !r.prerelease && /^desktop-v\d+\.\d+\.\d+$/.test(r.tag_name))
            .sort((a, b) => compareVersions(b.tag_name.slice(9), a.tag_name.slice(9)))[0];
      if (release) manifest = await manifestOf(release);
    } catch (e) {
      log.warn("[desktop-updater] release not read:", version || "newest", e);
      if (had?.manifest) return had.manifest;
    }
    kept.set(version, { manifest, expiresAt: Date.now() + DESKTOP_RELEASE_TTL });
    return manifest;
  }

  app.get<{ Params: { target: string; version: string } }>(
    "/desktop/updates/:target/:version",
    async (req, reply) => {
      const newest = await fetchDesktopRelease();
      if (!newest) return reply.code(204).send();
      const { version, target } = req.params;
      const offer = offeredTo(version, newest.version);
      const manifest = offer === newest.version ? newest : await fetchDesktopRelease(offer);
      if (!manifest) return reply.code(204).send();
      if (manifest.version === version) return reply.code(204).send();
      const plat = manifest.platforms[target];
      if (!plat || !plat.signature) return reply.code(204).send();
      return reply.send(manifest);
    },
  );

  app.get("/desktop/latest", async (_req, reply) => {
    const manifest = await fetchDesktopRelease();
    if (!manifest) return reply.send({ ok: true, release: null });
    return reply.send({
      ok: true,
      release: {
        version: manifest.version,
        pub_date: manifest.pub_date,
        notes: manifest.notes,
        downloads: Object.fromEntries(
          Object.entries(manifest.platforms).map(([k, v]) => [k, v.downloadUrl]),
        ),
      },
    });
  });
}
