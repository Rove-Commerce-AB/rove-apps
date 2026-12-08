/**
 * Litium version detection ported from the detect-litium-version ChatGPT skill.
 * Automatable signals: /storefront.graphql, /Litium login page, HTML corroboration.
 */

import "server-only";

import {
  fetchRadarUrlViaBrowser,
  isRadarBrowserFetchConfigured,
} from "@/lib/radar/radarBrowserFetch";
import { fetchRadarUrl, type RadarFetchResult } from "@/lib/radar/radarHttp";
import {
  LITIUM_CLASSIFICATION_NAMES,
  type LitiumClassification,
  inferLitiumLoginButtonVariant,
  looksLikeGraphqlEndpoint,
  looksLikeLitiumLoginPage,
} from "@/lib/radar/litiumDetectSignals";

export type { LitiumClassification } from "@/lib/radar/litiumDetectSignals";
export {
  inferLitiumLoginButtonVariant,
  looksLikeGraphqlEndpoint,
  looksLikeLitiumLoginPage,
} from "@/lib/radar/litiumDetectSignals";

type LitiumTechDetection = {
  technology_key: string;
  technology_name: string;
  category: string;
  outcome: "identified";
  confidence: number;
  source: string;
  raw?: Record<string, unknown>;
};

async function fetchPath(
  hostname: string,
  path: string
): Promise<RadarFetchResult> {
  let result = await fetchRadarUrl({
    hostname,
    path,
    timeoutMs: 12000,
    retryOnBlocked: true,
  });
  if (
    !result.ok &&
    result.reason === "blocked" &&
    isRadarBrowserFetchConfigured()
  ) {
    result = await fetchRadarUrlViaBrowser({
      hostname,
      path,
      timeoutMs: 35000,
    });
  }
  return result;
}

async function probeGraphqlRaw(
  hostname: string
): Promise<{ exists: boolean; meta: Record<string, unknown> }> {
  const bare = hostname.replace(/^www\./i, "");
  const urls = [
    `https://${bare}/storefront.graphql`,
    `https://www.${bare}/storefront.graphql`,
  ];
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          Accept: "application/json, application/graphql, text/plain, */*",
        },
      });
      clearTimeout(timer);
      const body = await res.text();
      const ct = res.headers.get("content-type");
      if (looksLikeGraphqlEndpoint(res.status, body, ct)) {
        return {
          exists: true,
          meta: { status: res.status, contentType: ct, rawProbe: true },
        };
      }
      if (res.status === 405 || res.status === 415) {
        return {
          exists: true,
          meta: { status: res.status, contentType: ct, rawProbe: true },
        };
      }
    } catch {
      /* try next */
    }
  }
  return { exists: false, meta: { rawProbe: true, exists: false } };
}

/**
 * Probe /storefront.graphql and /Litium per skill rules.
 * Also accepts homepage HTML for corroborating signals.
 */
export async function detectLitiumClassification(input: {
  hostname: string;
  homepageHtml?: string;
}): Promise<{
  classification: LitiumClassification;
  evidence: Record<string, unknown>;
}> {
  const evidence: Record<string, unknown> = {};

  const gql = await fetchPath(input.hostname, "/storefront.graphql");
  evidence.storefront_graphql = {
    ok: gql.ok,
    status: gql.status,
    detail: gql.ok ? "fetched" : gql.detail,
  };

  if (gql.ok && looksLikeGraphqlEndpoint(gql.status, gql.html, null)) {
    return { classification: "litium_8_react", evidence };
  }
  if (gql.status === 405 || gql.status === 415) {
    return { classification: "litium_8_react", evidence };
  }
  if (!gql.ok && gql.status != null && gql.status >= 400 && gql.status < 500) {
    const raw = await probeGraphqlRaw(input.hostname);
    const previous =
      evidence.storefront_graphql &&
      typeof evidence.storefront_graphql === "object"
        ? (evidence.storefront_graphql as Record<string, unknown>)
        : {};
    evidence.storefront_graphql = {
      ...previous,
      ...raw.meta,
    };
    if (raw.exists) {
      return { classification: "litium_8_react", evidence };
    }
  }

  const litium = await fetchPath(input.hostname, "/Litium");
  evidence.litium_path = {
    ok: litium.ok,
    status: litium.status,
    detail: litium.ok ? "fetched" : litium.detail,
  };

  if (litium.ok && looksLikeLitiumLoginPage(litium.html)) {
    evidence.litium_login = true;
    const variant = inferLitiumLoginButtonVariant(litium.html);
    evidence.login_button_variant = variant;
    if (variant === "mvc_blue") {
      return { classification: "litium_8_mvc", evidence };
    }
    if (variant === "v7_green") {
      return { classification: "litium_7", evidence };
    }
    if (/litium\s*8|version["\s:]*8\b/i.test(litium.html)) {
      return { classification: "litium_8", evidence };
    }
    if (/litium\s*7|version["\s:]*7\b/i.test(litium.html)) {
      return { classification: "litium_7", evidence };
    }
    return { classification: "litium", evidence };
  }

  const home = input.homepageHtml ?? "";
  if (
    /litium/i.test(home) ||
    /_litium/i.test(home) ||
    /litium\.accelerator/i.test(home)
  ) {
    evidence.homepage_litium_signal = true;
    return { classification: "litium", evidence };
  }

  return { classification: null, evidence };
}

export function litiumDetectionsFromClassification(
  classification: LitiumClassification,
  evidence: Record<string, unknown>
): LitiumTechDetection[] {
  if (!classification) return [];
  const specific: LitiumTechDetection = {
    technology_key: classification,
    technology_name: LITIUM_CLASSIFICATION_NAMES[classification],
    category: "ecommerce",
    outcome: "identified",
    confidence:
      classification === "litium_8_react"
        ? 0.95
        : classification === "litium"
          ? 0.8
          : 0.88,
    source: "litium_probe",
    raw: evidence,
  };
  if (classification === "litium") return [specific];
  return [
    specific,
    {
      technology_key: "litium",
      technology_name: "Litium",
      category: "ecommerce",
      outcome: "identified",
      confidence: specific.confidence,
      source: "litium_probe",
      raw: { via: classification },
    },
  ];
}

export async function detectLitiumTechnologies(input: {
  hostname: string;
  homepageHtml?: string;
}): Promise<LitiumTechDetection[]> {
  const { classification, evidence } = await detectLitiumClassification(input);
  return litiumDetectionsFromClassification(classification, evidence);
}
