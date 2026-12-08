/**
 * Shared HTTPS fetch for Radar domain probe + tech scan.
 * Browser-like UA, short retries on 429/503, www fallback, fail classification.
 */

export const RADAR_BOT_UA =
  "Mozilla/5.0 (compatible; RoveRadar/0.2; +https://rove.se; market-research) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export type RadarFetchFailReason =
  | "blocked"
  | "http_error"
  | "network"
  | "empty";

export type RadarFetchResult =
  | {
      ok: true;
      html: string;
      status: number;
      finalUrl: string;
      hostnameUsed: string;
    }
  | {
      ok: false;
      html: null;
      status: number | null;
      finalUrl: null;
      hostnameUsed: string;
      reason: RadarFetchFailReason;
      detail: string;
    };

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function looksBlocked(status: number, bodySnippet: string): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  const lower = bodySnippet.toLowerCase();
  return (
    lower.includes("security checkpoint") ||
    lower.includes("cf-browser-verification") ||
    lower.includes("attention required") ||
    lower.includes("just a moment") ||
    lower.includes("enable javascript") ||
    lower.includes("access denied")
  );
}

function hostVariants(hostname: string): string[] {
  const bare = hostname.replace(/^www\./i, "").toLowerCase();
  if (!bare) return [];
  return bare.startsWith("www.") ? [bare] : [bare, `www.${bare}`];
}

async function fetchOnce(
  hostname: string,
  path: string,
  options: { timeoutMs: number; userAgent: string }
): Promise<RadarFetchResult> {
  const pathPart = path.startsWith("/") ? path : `/${path}`;
  const url = `https://${hostname}${pathPart === "/" ? "" : pathPart}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": options.userAgent,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "sv-SE,sv;q=0.9,en;q=0.8",
      },
    });
    const html = await res.text();
    if (!res.ok) {
      const blocked = looksBlocked(res.status, html.slice(0, 2000));
      return {
        ok: false,
        html: null,
        status: res.status,
        finalUrl: null,
        hostnameUsed: hostname,
        reason: blocked ? "blocked" : "http_error",
        detail: blocked
          ? `HTTP ${res.status} (blocked)`
          : `HTTP ${res.status}`,
      };
    }
    if (!html.trim()) {
      return {
        ok: false,
        html: null,
        status: res.status,
        finalUrl: null,
        hostnameUsed: hostname,
        reason: "empty",
        detail: "Empty response body",
      };
    }
    if (looksBlocked(res.status, html.slice(0, 2000))) {
      return {
        ok: false,
        html: null,
        status: res.status,
        finalUrl: null,
        hostnameUsed: hostname,
        reason: "blocked",
        detail: "Bot protection page",
      };
    }
    return {
      ok: true,
      html,
      status: res.status,
      finalUrl: res.url,
      hostnameUsed: hostname,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    return {
      ok: false,
      html: null,
      status: null,
      finalUrl: null,
      hostnameUsed: hostname,
      reason: "network",
      detail: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch a path on hostname; tries apex then www (or reverse if www given).
 * Retries once on blocked/http 429/503.
 */
export async function fetchRadarUrl(options: {
  hostname: string;
  path?: string;
  timeoutMs?: number;
  userAgent?: string;
  retryOnBlocked?: boolean;
}): Promise<RadarFetchResult> {
  const path = options.path ?? "/";
  const timeoutMs = options.timeoutMs ?? 12000;
  const userAgent = options.userAgent ?? RADAR_BOT_UA;
  const retryOnBlocked = options.retryOnBlocked !== false;
  const variants = hostVariants(options.hostname);
  if (variants.length === 0) {
    return {
      ok: false,
      html: null,
      status: null,
      finalUrl: null,
      hostnameUsed: options.hostname,
      reason: "network",
      detail: "Invalid hostname",
    };
  }

  let lastFail: RadarFetchResult | null = null;

  for (const host of variants) {
    let result = await fetchOnce(host, path, { timeoutMs, userAgent });
    if (
      !result.ok &&
      retryOnBlocked &&
      (result.reason === "blocked" ||
        result.status === 429 ||
        result.status === 503)
    ) {
      await sleep(600);
      result = await fetchOnce(host, path, { timeoutMs, userAgent });
    }
    if (result.ok) return result;
    lastFail = result;
    // Try www variant when apex is network/http — always continue loop
  }

  return (
    lastFail ?? {
      ok: false,
      html: null,
      status: null,
      finalUrl: null,
      hostnameUsed: options.hostname,
      reason: "network",
      detail: "Fetch failed",
    }
  );
}
