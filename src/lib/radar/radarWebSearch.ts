import "server-only";

import { normalizeHostname } from "@/lib/radar/orgNumber";

export type WebSearchHit = {
  hostname: string;
  title: string;
  snippet: string;
  link: string;
};

function serperApiKey(): string | null {
  return (
    process.env.RADAR_SERPER_API_KEY?.trim() ||
    process.env.SERPER_API_KEY?.trim() ||
    null
  );
}

export function isRadarWebSearchConfigured(): boolean {
  return Boolean(serperApiKey());
}

/**
 * Fas 2: Google search via Serper for official domain candidates.
 * No-op (empty) when RADAR_SERPER_API_KEY / SERPER_API_KEY is unset.
 */
export async function searchCompanyDomainCandidates(input: {
  name: string;
  organizationNumber: string;
  limit?: number;
}): Promise<WebSearchHit[]> {
  const key = serperApiKey();
  if (!key) return [];

  const org = input.organizationNumber.replace(/\D/g, "");
  const dashed =
    org.length === 10 ? `${org.slice(0, 6)}-${org.slice(6)}` : org;
  const query = `${input.name} ${dashed}`.trim();

  try {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "X-API-KEY": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: query,
        gl: "se",
        hl: "sv",
        num: Math.min(10, Math.max(3, input.limit ?? 8)),
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      organic?: { link?: string; title?: string; snippet?: string }[];
    };

    const hits: WebSearchHit[] = [];
    const seen = new Set<string>();
    for (const row of data.organic ?? []) {
      const host = normalizeHostname(row.link ?? "");
      if (!host || seen.has(host)) continue;
      // Skip obvious non-company hosts
      if (
        /^(www\.)?(facebook|linkedin|instagram|youtube|twitter|x|allabolag|proff|hitta|eniro|ratsit|bloomberg|wikipedia)\./i.test(
          host
        ) ||
        host.endsWith(".linkedin.com")
      ) {
        continue;
      }
      seen.add(host);
      hits.push({
        hostname: host,
        title: row.title ?? "",
        snippet: row.snippet ?? "",
        link: row.link ?? `https://${host}`,
      });
      if (hits.length >= (input.limit ?? 6)) break;
    }
    return hits;
  } catch {
    return [];
  }
}
