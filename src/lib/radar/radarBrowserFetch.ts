import "server-only";

import type { RadarFetchResult } from "@/lib/radar/radarHttp";

function browserlessToken(): string | null {
  return (
    process.env.RADAR_BROWSERLESS_TOKEN?.trim() ||
    process.env.BROWSERLESS_API_KEY?.trim() ||
    process.env.BROWSERLESS_TOKEN?.trim() ||
    null
  );
}

function browserlessBaseUrl(): string {
  return (
    process.env.RADAR_BROWSERLESS_URL?.trim() ||
    "https://chrome.browserless.io"
  );
}

export function isRadarBrowserFetchConfigured(): boolean {
  return Boolean(browserlessToken());
}

/**
 * Fas 2: render page via Browserless when plain fetch is blocked (429/checkpoint).
 */
export async function fetchRadarUrlViaBrowser(options: {
  hostname: string;
  path?: string;
  timeoutMs?: number;
}): Promise<RadarFetchResult> {
  const token = browserlessToken();
  const bare = options.hostname.replace(/^www\./i, "");
  const path = options.path ?? "/";
  const pathPart = path.startsWith("/") ? path : `/${path}`;
  const targetUrl = `https://${bare}${pathPart === "/" ? "" : pathPart}`;

  if (!token) {
    return {
      ok: false,
      html: null,
      status: null,
      finalUrl: null,
      hostnameUsed: bare,
      reason: "network",
      detail: "Browserless not configured",
    };
  }

  const endpoint = new URL("/content", browserlessBaseUrl());
  endpoint.searchParams.set("token", token);

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 45000
  );
  try {
    const res = await fetch(endpoint.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        url: targetUrl,
        gotoOptions: { waitUntil: "networkidle2", timeout: 30000 },
      }),
    });
    const html = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        html: null,
        status: res.status,
        finalUrl: null,
        hostnameUsed: bare,
        reason: res.status === 429 || res.status === 403 ? "blocked" : "http_error",
        detail: `Browserless HTTP ${res.status}`,
      };
    }
    if (!html.trim() || html.length < 40) {
      return {
        ok: false,
        html: null,
        status: res.status,
        finalUrl: null,
        hostnameUsed: bare,
        reason: "empty",
        detail: "Browserless empty body",
      };
    }
    return {
      ok: true,
      html,
      status: 200,
      finalUrl: targetUrl,
      hostnameUsed: bare,
    };
  } catch (err) {
    return {
      ok: false,
      html: null,
      status: null,
      finalUrl: null,
      hostnameUsed: bare,
      reason: "network",
      detail:
        err instanceof Error ? err.message : "Browserless fetch failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
