import "server-only";

import {
  hostnameCandidatesFromName,
  htmlMatchesCompany,
  resolveDomainFromName,
} from "@/lib/radar/domainGuess";
import {
  geminiConfirmCompanyPage,
  geminiPickDomainCandidate,
} from "@/lib/radar/radarGemini";
import { fetchRadarUrl } from "@/lib/radar/radarHttp";
import {
  isRadarWebSearchConfigured,
  searchCompanyDomainCandidates,
} from "@/lib/radar/radarWebSearch";

export type DomainResolveResult = {
  hostname: string;
  tried: number;
  source: "lookup" | "search";
};

async function softProbeHostname(
  hostname: string,
  company: { name: string; organizationNumber: string },
  timeoutMs?: number
): Promise<{ ok: true; hostname: string } | { ok: false }> {
  const page = await fetchRadarUrl({
    hostname,
    path: "/",
    timeoutMs: timeoutMs ?? 10000,
  });
  if (!page.ok) return { ok: false };

  let finalHost = hostname.replace(/^www\./i, "");
  try {
    finalHost = new URL(page.finalUrl).hostname.replace(/^www\./i, "");
  } catch {
    /* keep */
  }

  if (htmlMatchesCompany(page.html, company)) {
    return { ok: true, hostname: finalHost };
  }

  const confirmed = await geminiConfirmCompanyPage({
    name: company.name,
    organizationNumber: company.organizationNumber,
    hostname: finalHost,
    html: page.html,
  });
  if (!confirmed) return { ok: false };
  return { ok: true, hostname: finalHost };
}

/**
 * Fas 0 heuristics → Fas 1 Gemini soft-confirm → Fas 2 web search + Gemini pick.
 */
export async function resolveCompanyDomain(input: {
  name: string;
  organizationNumber: string;
  timeoutMs?: number;
  delayMs?: number;
}): Promise<DomainResolveResult | null> {
  const company = {
    name: input.name,
    organizationNumber: input.organizationNumber,
  };

  const heuristic = await resolveDomainFromName(input);
  if (heuristic) {
    return {
      hostname: heuristic.hostname,
      tried: heuristic.tried,
      source: "lookup",
    };
  }

  // Soft-confirm: page fetched but strict name/org match failed
  const softCandidates = hostnameCandidatesFromName(input.name).slice(0, 4);
  let tried = softCandidates.length;
  for (const host of softCandidates) {
    const soft = await softProbeHostname(host, company, input.timeoutMs);
    if (soft.ok) {
      return { hostname: soft.hostname, tried, source: "lookup" };
    }
    if (input.delayMs && input.delayMs > 0) {
      await new Promise((r) => setTimeout(r, input.delayMs));
    }
  }

  if (!isRadarWebSearchConfigured()) return null;

  const searchHits = await searchCompanyDomainCandidates({
    name: input.name,
    organizationNumber: input.organizationNumber,
  });
  if (searchHits.length === 0) return null;

  const picked = await geminiPickDomainCandidate({
    name: input.name,
    organizationNumber: input.organizationNumber,
    candidates: searchHits.map((h) => ({
      hostname: h.hostname,
      title: h.title,
      snippet: h.snippet,
    })),
  });

  const ordered = picked
    ? [
        picked,
        ...searchHits.map((h) => h.hostname).filter((h) => h !== picked),
      ]
    : searchHits.map((h) => h.hostname);

  for (const host of ordered) {
    tried += 1;
    const result = await softProbeHostname(host, company, input.timeoutMs);
    if (result.ok) {
      return { hostname: result.hostname, tried, source: "search" };
    }
    if (input.delayMs && input.delayMs > 0) {
      await new Promise((r) => setTimeout(r, input.delayMs));
    }
  }

  return null;
}
