import { getAllSiteConfig } from "./siteConfig";
import { log, swallow } from "./logger";
import { aiSpent, meteredFetch, outOfCredit, tellSpent, type AiUse } from "./aiSpend";

// AI availability + lazy Anthropic SDK loader + cached SiteConfig flags,
// extracted from index.ts. The SDK is import()'d on first use so the API
// boots without it. getSiteFlags refreshes lazily (<=15s) so per-request
// hooks never hammer the DB.

let _anthropicModule: any = null;
let _anthropicLoaded = false;

// Cached SiteConfig flags (aiEnabled, maintenanceMode), refreshed lazily (<=15s)
// so per-request hooks never hammer the DB. registrationOpen is read directly.
let _siteFlags: Record<string, string> = {};
let _siteFlagsAt = 0;
/** Read the flags afresh next time: a switch in Ops takes effect at once. */
export function forgetSiteFlags() {
  _siteFlagsAt = 0;
}

export async function getSiteFlags(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now - _siteFlagsAt > 15000) {
    try {
      _siteFlags = await getAllSiteConfig();
      _siteFlagsAt = now;
    } catch (e) {
      swallow(e);
    }
  }
  return _siteFlags;
}

/** The model, or null when it may not be used: no key, switched off in Ops,
 *  flood mode, the day's money for `use` is gone, or the account has no credit
 *  (lib/aiSpend.ts). */
export type GetAI = (use?: AiUse) => Promise<any | null>;

/** What someone is told when it is null. */
export const restingLine = (who: string, use: AiUse) =>
  aiSpent(use)
    ? `${who} is done for today. Try again tomorrow.`
    : `${who} is resting right now. Try again later.`;

/** What someone is told when it was asked and no answer came. */
export const noAnswerLine = (who: string) =>
  `${who} couldn't answer just now. Try again in a moment.`;

export async function getAI(use: AiUse = "weered"): Promise<any | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const flags = await getSiteFlags();
  // Flood mode rests the builder and the Operator too (lib/flood.ts).
  if (flags.aiEnabled === "false" || flags.floodMode === "on" || flags.floodMode === "auto")
    return null;
  if (aiSpent(use)) {
    tellSpent(use);
    return null;
  }
  if (outOfCredit()) return null;
  if (!_anthropicLoaded) {
    _anthropicLoaded = true;
    try {
      _anthropicModule = await import("@anthropic-ai/sdk");
    } catch (e) {
      log.error("[ai] Failed to load @anthropic-ai/sdk:", e);
      _anthropicModule = null;
    }
  }
  if (!_anthropicModule) return null;
  const Cls = _anthropicModule.default || _anthropicModule.Anthropic || _anthropicModule;
  return new Cls({ apiKey: key, fetch: meteredFetch(use) });
}

export function isAIAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY) && _siteFlags.aiEnabled !== "false";
}
