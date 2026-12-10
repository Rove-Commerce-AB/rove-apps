import "server-only";

import { cloudSqlPool } from "@/lib/cloudSqlPool";
import {
  addRadarDomain,
  upsertRadarCompany,
} from "@/lib/radar/companies";
import { companyNameMatchKey } from "@/lib/radar/domainGuess";
import { isHubSpotConfigured } from "@/lib/radar/hubspot";
import type {
  HubSpotCrmSyncResult,
  HubSpotDirectorySuggestion,
  HubSpotUnmatchedCompany,
  HubSpotUnmatchedReason,
  HubSpotUnmatchedStatus,
} from "@/lib/radar/hubspotCrmTypes";
import { resolveSniDescription } from "@/lib/radar/sniSections";

export type {
  HubSpotCrmSyncResult,
  HubSpotDirectorySuggestion,
  HubSpotUnmatchedCompany,
  HubSpotUnmatchedReason,
  HubSpotUnmatchedStatus,
} from "@/lib/radar/hubspotCrmTypes";

const HUBSPOT_API = "https://api.hubapi.com";

type HubSpotCrmRow = {
  id: string;
  name: string;
  domain: string | null;
  platforms: string[];
  partners: string[];
};

type RadarMatchRow = {
  id: string;
  name: string;
  hubspot_company_id: string | null;
  primary_hostname: string | null;
};

type DirectoryCandidate = {
  organization_number: string;
  name: string;
  legal_form: string | null;
  county: string | null;
  municipality: string | null;
  sni_code: string | null;
  company_id: string | null;
  score: number;
};

type UnmatchedDraft = {
  hubspot_company_id: string;
  name: string;
  domain: string | null;
  platforms: string[];
  partners: string[];
  reason: HubSpotUnmatchedReason;
  suggestions: HubSpotDirectorySuggestion[];
};

function hubspotToken(): string {
  const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "HubSpot is not configured. Set HUBSPOT_PRIVATE_APP_TOKEN."
    );
  }
  return token;
}

function parseMultiCheckbox(value: string | null | undefined): string[] {
  if (!value?.trim()) return [];
  return [
    ...new Set(
      value
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean)
    ),
  ];
}

function normalizeDomain(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]!
    .trim() || null;
}

async function fetchHubSpotCompaniesWithCrmFields(): Promise<HubSpotCrmRow[]> {
  const token = hubspotToken();
  const out: HubSpotCrmRow[] = [];
  let after: string | undefined;

  for (;;) {
    const body: Record<string, unknown> = {
      filterGroups: [
        {
          filters: [
            { propertyName: "platforms", operator: "HAS_PROPERTY" },
          ],
        },
        {
          filters: [
            { propertyName: "partner", operator: "HAS_PROPERTY" },
          ],
        },
      ],
      properties: ["name", "domain", "platforms", "partner"],
      limit: 100,
    };
    if (after) body.after = after;

    const res = await fetch(`${HUBSPOT_API}/crm/v3/objects/companies/search`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as {
      results?: Array<{
        id: string;
        properties?: {
          name?: string;
          domain?: string;
          platforms?: string;
          partner?: string;
        };
      }>;
      paging?: { next?: { after?: string } };
      message?: string;
    };
    if (!res.ok) {
      throw new Error(
        json.message || `HubSpot CRM search failed (${res.status})`
      );
    }

    for (const result of json.results ?? []) {
      const platforms = parseMultiCheckbox(result.properties?.platforms);
      const partners = parseMultiCheckbox(result.properties?.partner);
      if (platforms.length === 0 && partners.length === 0) continue;
      out.push({
        id: String(result.id),
        name: result.properties?.name?.trim() || `(HubSpot ${result.id})`,
        domain: normalizeDomain(result.properties?.domain ?? null),
        platforms,
        partners,
      });
    }

    after = json.paging?.next?.after;
    if (!after) break;
  }

  return out;
}

async function loadRadarMatchIndex(): Promise<{
  byHubspotId: Map<string, RadarMatchRow>;
  byDomain: Map<string, RadarMatchRow[]>;
  byName: Map<string, RadarMatchRow[]>;
  byNameKey: Map<string, RadarMatchRow[]>;
}> {
  const { rows } = await cloudSqlPool.query(
    `SELECT
       c.id,
       c.name,
       c.hubspot_company_id,
       (
         SELECT d.hostname FROM radar_domains d
         WHERE d.company_id = c.id
         ORDER BY d.is_primary DESC, d.hostname
         LIMIT 1
       ) AS primary_hostname
     FROM radar_companies c`
  );

  const byHubspotId = new Map<string, RadarMatchRow>();
  const byDomain = new Map<string, RadarMatchRow[]>();
  const byName = new Map<string, RadarMatchRow[]>();
  const byNameKey = new Map<string, RadarMatchRow[]>();

  for (const row of rows) {
    const match: RadarMatchRow = {
      id: String(row.id),
      name: String(row.name),
      hubspot_company_id: (row.hubspot_company_id as string | null) ?? null,
      primary_hostname: normalizeDomain(
        (row.primary_hostname as string | null) ?? null
      ),
    };
    if (match.hubspot_company_id) {
      byHubspotId.set(match.hubspot_company_id, match);
    }
    if (match.primary_hostname) {
      const list = byDomain.get(match.primary_hostname) ?? [];
      list.push(match);
      byDomain.set(match.primary_hostname, list);
    }
    const nameKey = match.name.trim().toLowerCase();
    if (nameKey) {
      const list = byName.get(nameKey) ?? [];
      list.push(match);
      byName.set(nameKey, list);
    }
    const normKey = companyNameMatchKey(match.name);
    if (normKey) {
      const list = byNameKey.get(normKey) ?? [];
      list.push(match);
      byNameKey.set(normKey, list);
    }
  }

  return { byHubspotId, byDomain, byName, byNameKey };
}

type MatchOutcome =
  | {
      kind: "matched";
      companyId: string;
      matchedBy: "hubspot_id" | "domain" | "name" | "name_normalized";
    }
  | { kind: "unmatched"; reason: HubSpotUnmatchedReason };

function resolveMatch(
  hs: HubSpotCrmRow,
  index: Awaited<ReturnType<typeof loadRadarMatchIndex>>
): MatchOutcome {
  const byId = index.byHubspotId.get(hs.id);
  if (byId) {
    return { kind: "matched", companyId: byId.id, matchedBy: "hubspot_id" };
  }

  if (hs.domain) {
    const domainHits = index.byDomain.get(hs.domain) ?? [];
    if (domainHits.length === 1) {
      return {
        kind: "matched",
        companyId: domainHits[0]!.id,
        matchedBy: "domain",
      };
    }
    if (domainHits.length > 1) {
      return { kind: "unmatched", reason: "ambiguous_domain" };
    }
  }

  const nameKey = hs.name.trim().toLowerCase();
  const nameHits = index.byName.get(nameKey) ?? [];
  if (nameHits.length === 1) {
    return {
      kind: "matched",
      companyId: nameHits[0]!.id,
      matchedBy: "name",
    };
  }
  if (nameHits.length > 1) {
    return { kind: "unmatched", reason: "ambiguous_name" };
  }

  const normKey = companyNameMatchKey(hs.name);
  if (normKey) {
    const normHits = index.byNameKey.get(normKey) ?? [];
    if (normHits.length === 1) {
      return {
        kind: "matched",
        companyId: normHits[0]!.id,
        matchedBy: "name_normalized",
      };
    }
    if (normHits.length > 1) {
      return { kind: "unmatched", reason: "ambiguous_name" };
    }
  }

  return { kind: "unmatched", reason: "missing_in_radar" };
}

async function searchDirectoryRows(
  hsName: string
): Promise<
  Array<DirectoryCandidate & { sim: number }>
> {
  const trimmed = hsName.trim();
  if (trimmed.length < 2) return [];

  const { rows } = await cloudSqlPool.query(
    `SELECT
       d.organization_number,
       d.name,
       d.legal_form,
       d.county,
       d.municipality,
       d.sni_code,
       c.id AS company_id,
       similarity(d.name, $2) AS sim
     FROM radar_scb_directory d
     LEFT JOIN radar_companies c
       ON c.organization_number = d.organization_number
     WHERE d.name ILIKE $1
        OR d.name % $2
     ORDER BY sim DESC NULLS LAST, d.name
     LIMIT 40`,
    [`%${trimmed}%`, trimmed]
  );

  return rows.map((row) => ({
    organization_number: String(row.organization_number),
    name: String(row.name),
    legal_form: (row.legal_form as string | null) ?? null,
    county: (row.county as string | null) ?? null,
    municipality: (row.municipality as string | null) ?? null,
    sni_code: (row.sni_code as string | null) ?? null,
    company_id: row.company_id ? String(row.company_id) : null,
    score: Number(row.sim ?? 0),
    sim: Number(row.sim ?? 0),
  }));
}

/** Unique exact normalized-name hits — safe for auto-import. */
async function findExactDirectoryCandidates(
  hsName: string
): Promise<DirectoryCandidate[]> {
  const key = companyNameMatchKey(hsName);
  if (!key || key.length < 3) return [];

  const rows = await searchDirectoryRows(hsName);
  const byOrg = new Map<string, DirectoryCandidate>();
  for (const row of rows) {
    if (companyNameMatchKey(row.name) !== key) continue;
    if (byOrg.has(row.organization_number)) continue;
    byOrg.set(row.organization_number, {
      organization_number: row.organization_number,
      name: row.name,
      legal_form: row.legal_form,
      county: row.county,
      municipality: row.municipality,
      sni_code: row.sni_code,
      company_id: row.company_id,
      score: 1,
    });
  }
  return [...byOrg.values()];
}

/**
 * Fuzzy Directory suggestions for manual review
 * (e.g. AmpSociety → AmpSociety International AB).
 */
async function findFuzzyDirectorySuggestions(
  hsName: string,
  limit = 3
): Promise<HubSpotDirectorySuggestion[]> {
  const key = companyNameMatchKey(hsName);
  if (!key || key.length < 3) return [];

  const rows = await searchDirectoryRows(hsName);
  const byOrg = new Map<string, HubSpotDirectorySuggestion>();
  const hsLower = hsName.trim().toLowerCase();

  for (const row of rows) {
    const dirKey = companyNameMatchKey(row.name);
    if (!dirKey) continue;
    const prefix =
      dirKey.startsWith(key) ||
      key.startsWith(dirKey) ||
      row.name.toLowerCase().startsWith(hsLower);
    const score = Math.max(
      row.sim,
      prefix ? 0.55 : 0,
      dirKey === key ? 1 : 0
    );
    if (!prefix && row.sim < 0.25 && dirKey !== key) continue;
    if (byOrg.has(row.organization_number)) continue;
    byOrg.set(row.organization_number, {
      organization_number: row.organization_number,
      name: row.name,
      legal_form: row.legal_form,
      county: row.county,
      municipality: row.municipality,
      sni_code: row.sni_code,
      company_id: row.company_id,
      score,
    });
  }

  return [...byOrg.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "sv"))
    .slice(0, limit);
}

async function importDirectoryCompany(
  candidate: DirectoryCandidate,
  hs: HubSpotCrmRow
): Promise<string> {
  const companyId = await upsertRadarCompany({
    organization_number: candidate.organization_number,
    name: candidate.name,
    legal_form: candidate.legal_form,
    county: candidate.county,
    municipality: candidate.municipality,
    sni_code: candidate.sni_code,
    sni_description: resolveSniDescription(candidate.sni_code),
    financials_origin: "scb",
    source: "hubspot_import",
    source_ref: `hubspot:${hs.id}`,
    is_demo: false,
  });

  if (hs.domain) {
    try {
      await addRadarDomain({
        companyId,
        hostname: hs.domain,
        isPrimary: true,
        source: "import",
      });
    } catch {
      // Domain optional — company import still counts.
    }
  }

  return companyId;
}

async function applyMatchUpdates(
  updates: Array<{
    companyId: string;
    hubspotId: string;
    platforms: string[];
    partners: string[];
  }>
): Promise<number> {
  let updated = 0;
  for (const row of updates) {
    await cloudSqlPool.query(
      `UPDATE radar_companies
       SET hubspot_company_id = COALESCE(hubspot_company_id, $2),
           hubspot_platforms = $3::text[],
           hubspot_partners = $4::text[],
           hubspot_crm_synced_at = now()
       WHERE id = $1`,
      [row.companyId, row.hubspotId, row.platforms, row.partners]
    );
    updated += 1;
  }
  return updated;
}

async function clearStaleCrmFields(seenHubspotIds: string[]): Promise<number> {
  if (seenHubspotIds.length === 0) {
    const { rowCount } = await cloudSqlPool.query(
      `UPDATE radar_companies
       SET hubspot_platforms = '{}',
           hubspot_partners = '{}',
           hubspot_crm_synced_at = now()
       WHERE hubspot_company_id IS NOT NULL
         AND (
           cardinality(COALESCE(hubspot_platforms, '{}')) > 0
           OR cardinality(COALESCE(hubspot_partners, '{}')) > 0
         )`
    );
    return rowCount ?? 0;
  }

  const { rowCount } = await cloudSqlPool.query(
    `UPDATE radar_companies
     SET hubspot_platforms = '{}',
         hubspot_partners = '{}',
         hubspot_crm_synced_at = now()
     WHERE hubspot_company_id IS NOT NULL
       AND NOT (hubspot_company_id = ANY($1::text[]))
       AND (
         cardinality(COALESCE(hubspot_platforms, '{}')) > 0
         OR cardinality(COALESCE(hubspot_partners, '{}')) > 0
       )`,
    [seenHubspotIds]
  );
  return rowCount ?? 0;
}

function mapSuggestionRows(raw: unknown): HubSpotDirectorySuggestion[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const row = item as Record<string, unknown>;
    return {
      organization_number: String(row.organization_number ?? ""),
      name: String(row.name ?? ""),
      legal_form: (row.legal_form as string | null) ?? null,
      county: (row.county as string | null) ?? null,
      municipality: (row.municipality as string | null) ?? null,
      sni_code: (row.sni_code as string | null) ?? null,
      company_id: row.company_id ? String(row.company_id) : null,
      score: Number(row.score ?? 0),
    };
  });
}

async function replaceUnmatched(rows: UnmatchedDraft[]): Promise<void> {
  const { rows: dismissed } = await cloudSqlPool.query<{
    hubspot_company_id: string;
  }>(
    `SELECT hubspot_company_id
     FROM radar_hubspot_unmatched
     WHERE status = 'dismissed'`
  );
  const dismissedIds = new Set(
    dismissed.map((row) => String(row.hubspot_company_id))
  );

  await cloudSqlPool.query(`DELETE FROM radar_hubspot_unmatched`);
  for (const row of rows) {
    const status: HubSpotUnmatchedStatus = dismissedIds.has(
      row.hubspot_company_id
    )
      ? "dismissed"
      : "pending";
    await cloudSqlPool.query(
      `INSERT INTO radar_hubspot_unmatched (
         hubspot_company_id, name, domain, platforms, partners, reason,
         suggestions, status, synced_at
       ) VALUES ($1, $2, $3, $4::text[], $5::text[], $6, $7::jsonb, $8, now())`,
      [
        row.hubspot_company_id,
        row.name,
        row.domain,
        row.platforms,
        row.partners,
        row.reason,
        JSON.stringify(row.suggestions),
        status,
      ]
    );
  }
}

function mapUnmatchedRow(row: Record<string, unknown>): HubSpotUnmatchedCompany {
  return {
    hubspot_company_id: String(row.hubspot_company_id),
    name: String(row.name),
    domain: (row.domain as string | null) ?? null,
    platforms: (row.platforms as string[]) ?? [],
    partners: (row.partners as string[]) ?? [],
    reason: row.reason as HubSpotUnmatchedReason,
    status: (row.status as HubSpotUnmatchedStatus) ?? "pending",
    suggestions: mapSuggestionRows(row.suggestions),
    synced_at: new Date(String(row.synced_at)).toISOString(),
  };
}

export async function listHubSpotUnmatchedCompanies(
  options: {
    limit?: number;
    status?: HubSpotUnmatchedStatus | "all";
    /** Prefer rows that have Directory suggestions. */
    withSuggestionsFirst?: boolean;
  } = {}
): Promise<HubSpotUnmatchedCompany[]> {
  const limit = options.limit ?? 200;
  const status = options.status ?? "pending";
  const params: unknown[] = [];
  const where: string[] = ["1=1"];
  if (status !== "all") {
    params.push(status);
    where.push(`status = $${params.length}`);
  }
  params.push(limit);
  const order = options.withSuggestionsFirst
    ? `ORDER BY
         CASE WHEN jsonb_array_length(COALESCE(suggestions, '[]'::jsonb)) > 0 THEN 0 ELSE 1 END,
         name ASC`
    : `ORDER BY name ASC`;

  const { rows } = await cloudSqlPool.query(
    `SELECT hubspot_company_id, name, domain, platforms, partners, reason,
            suggestions, status, synced_at
     FROM radar_hubspot_unmatched
     WHERE ${where.join(" AND ")}
     ${order}
     LIMIT $${params.length}`,
    params
  );
  return rows.map(mapUnmatchedRow);
}

export async function countHubSpotUnmatchedCompanies(
  status: HubSpotUnmatchedStatus | "all" = "pending"
): Promise<number> {
  if (status === "all") {
    const { rows } = await cloudSqlPool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM radar_hubspot_unmatched`
    );
    return Number(rows[0]?.count ?? 0);
  }
  const { rows } = await cloudSqlPool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM radar_hubspot_unmatched WHERE status = $1`,
    [status]
  );
  return Number(rows[0]?.count ?? 0);
}

export async function countHubSpotReviewSuggestions(): Promise<number> {
  const { rows } = await cloudSqlPool.query<{ count: number }>(
    `SELECT count(*)::int AS count
     FROM radar_hubspot_unmatched
     WHERE status = 'pending'
       AND jsonb_array_length(COALESCE(suggestions, '[]'::jsonb)) > 0`
  );
  return Number(rows[0]?.count ?? 0);
}

export async function dismissHubSpotUnmatched(
  hubspotCompanyId: string
): Promise<void> {
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE radar_hubspot_unmatched
     SET status = 'dismissed'
     WHERE hubspot_company_id = $1`,
    [hubspotCompanyId]
  );
  if (!rowCount) throw new Error("HubSpot review row not found");
}

export async function approveHubSpotSuggestion(input: {
  hubspotCompanyId: string;
  organizationNumber: string;
}): Promise<{ companyId: string; created: boolean }> {
  const { rows } = await cloudSqlPool.query(
    `SELECT hubspot_company_id, name, domain, platforms, partners, suggestions
     FROM radar_hubspot_unmatched
     WHERE hubspot_company_id = $1`,
    [input.hubspotCompanyId]
  );
  const row = rows[0];
  if (!row) throw new Error("HubSpot review row not found");

  const suggestions = mapSuggestionRows(row.suggestions);
  const suggestion = suggestions.find(
    (s) => s.organization_number === input.organizationNumber
  );
  if (!suggestion) {
    throw new Error("Suggestion not found for this HubSpot company");
  }

  const hs: HubSpotCrmRow = {
    id: String(row.hubspot_company_id),
    name: String(row.name),
    domain: (row.domain as string | null) ?? null,
    platforms: (row.platforms as string[]) ?? [],
    partners: (row.partners as string[]) ?? [],
  };

  let companyId = suggestion.company_id;
  let created = false;
  if (!companyId) {
    companyId = await importDirectoryCompany(
      {
        organization_number: suggestion.organization_number,
        name: suggestion.name,
        legal_form: suggestion.legal_form,
        county: suggestion.county,
        municipality: suggestion.municipality,
        sni_code: suggestion.sni_code,
        company_id: null,
        score: suggestion.score,
      },
      hs
    );
    created = true;
  }

  await applyMatchUpdates([
    {
      companyId,
      hubspotId: hs.id,
      platforms: hs.platforms,
      partners: hs.partners,
    },
  ]);

  await cloudSqlPool.query(
    `DELETE FROM radar_hubspot_unmatched WHERE hubspot_company_id = $1`,
    [input.hubspotCompanyId]
  );

  return { companyId, created };
}

/**
 * Pull HubSpot company platforms + partner into Radar.
 * HubSpot is master for these fields. Does not write back to HubSpot.
 * Unique Directory hits without a Radar row are imported (source hubspot_import).
 */
export async function syncHubSpotCrmFields(options?: {
  onProgress?: (message: string) => Promise<void> | void;
}): Promise<HubSpotCrmSyncResult> {
  if (!isHubSpotConfigured()) {
    throw new Error(
      "HubSpot is not configured. Set HUBSPOT_PRIVATE_APP_TOKEN."
    );
  }

  await options?.onProgress?.("Step 1/4 · Fetching HubSpot companies");
  const hubspotRows = await fetchHubSpotCompaniesWithCrmFields();

  await options?.onProgress?.(
    `Step 2/4 · Matching ${hubspotRows.length} HubSpot companies`
  );
  const index = await loadRadarMatchIndex();

  const updates: Array<{
    companyId: string;
    hubspotId: string;
    platforms: string[];
    partners: string[];
  }> = [];
  const needsDirectory: HubSpotCrmRow[] = [];
  const unmatched: UnmatchedDraft[] = [];
  const unmatchedByReason: Record<HubSpotUnmatchedReason, number> = {
    missing_in_radar: 0,
    ambiguous_name: 0,
    ambiguous_domain: 0,
  };
  const matchedCompanyIds = new Set<string>();
  const errors: string[] = [];
  let created = 0;

  async function pushUnmatched(
    hs: HubSpotCrmRow,
    reason: HubSpotUnmatchedReason,
    suggestions?: HubSpotDirectorySuggestion[]
  ) {
    const resolvedSuggestions =
      suggestions ??
      (reason === "ambiguous_domain"
        ? []
        : await findFuzzyDirectorySuggestions(hs.name, 3));
    unmatched.push({
      hubspot_company_id: hs.id,
      name: hs.name,
      domain: hs.domain,
      platforms: hs.platforms,
      partners: hs.partners,
      reason,
      suggestions: resolvedSuggestions,
    });
    unmatchedByReason[reason] += 1;
  }

  function acceptMatch(companyId: string, hs: HubSpotCrmRow): boolean {
    if (matchedCompanyIds.has(companyId)) {
      unmatched.push({
        hubspot_company_id: hs.id,
        name: hs.name,
        domain: hs.domain,
        platforms: hs.platforms,
        partners: hs.partners,
        reason: "ambiguous_domain",
        suggestions: [],
      });
      unmatchedByReason.ambiguous_domain += 1;
      return false;
    }
    matchedCompanyIds.add(companyId);
    updates.push({
      companyId,
      hubspotId: hs.id,
      platforms: hs.platforms,
      partners: hs.partners,
    });
    return true;
  }

  for (const hs of hubspotRows) {
    const outcome = resolveMatch(hs, index);
    if (outcome.kind === "unmatched") {
      if (outcome.reason === "missing_in_radar") {
        needsDirectory.push(hs);
      } else {
        await pushUnmatched(hs, outcome.reason);
      }
      continue;
    }
    acceptMatch(outcome.companyId, hs);
  }

  await options?.onProgress?.(
    `Step 3/4 · Directory lookup for ${needsDirectory.length} unmatched`
  );

  for (const hs of needsDirectory) {
    try {
      const exact = await findExactDirectoryCandidates(hs.name);
      if (exact.length === 1) {
        const candidate = exact[0]!;
        let companyId = candidate.company_id;
        if (!companyId) {
          companyId = await importDirectoryCompany(candidate, hs);
          created += 1;
          const normKey = companyNameMatchKey(candidate.name);
          const row: RadarMatchRow = {
            id: companyId,
            name: candidate.name,
            hubspot_company_id: hs.id,
            primary_hostname: hs.domain,
          };
          index.byHubspotId.set(hs.id, row);
          if (normKey) {
            const list = index.byNameKey.get(normKey) ?? [];
            list.push(row);
            index.byNameKey.set(normKey, list);
          }
          if (hs.domain) {
            const list = index.byDomain.get(hs.domain) ?? [];
            list.push(row);
            index.byDomain.set(hs.domain, list);
          }
        }
        acceptMatch(companyId, hs);
        continue;
      }

      if (exact.length > 1) {
        await pushUnmatched(
          hs,
          "ambiguous_name",
          exact.map((c) => ({
            organization_number: c.organization_number,
            name: c.name,
            legal_form: c.legal_form,
            county: c.county,
            municipality: c.municipality,
            sni_code: c.sni_code,
            company_id: c.company_id,
            score: c.score,
          }))
        );
        continue;
      }

      // No exact key — keep for manual review with fuzzy suggestions.
      await pushUnmatched(hs, "missing_in_radar");
    } catch (error) {
      errors.push(
        error instanceof Error
          ? `${hs.name}: ${error.message}`
          : `${hs.name}: import failed`
      );
      await pushUnmatched(hs, "missing_in_radar", []);
    }
  }

  await options?.onProgress?.(
    `Step 4/4 · Updating ${updates.length} · created ${created} · unmatched ${unmatched.length}`
  );

  let updated = 0;
  let cleared = 0;
  try {
    updated = await applyMatchUpdates(updates);
    cleared = await clearStaleCrmFields(hubspotRows.map((r) => r.id));
    await replaceUnmatched(unmatched);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }

  return {
    fetched: hubspotRows.length,
    matched: updates.length,
    updated,
    created,
    cleared,
    unmatched: unmatched.length,
    unmatchedByReason,
    errors,
  };
}

export async function runHubSpotCrmSyncJob(options?: {
  onProgress?: (progress: {
    message: string;
    processed: number;
    errors: number;
  }) => Promise<void> | void;
}): Promise<{
  processed: number;
  errors: number;
  message: string;
  result: HubSpotCrmSyncResult;
}> {
  const result = await syncHubSpotCrmFields({
    onProgress: async (message) => {
      await options?.onProgress?.({
        message,
        processed: 0,
        errors: 0,
      });
    },
  });

  const message = [
    `Fetched ${result.fetched}`,
    `updated ${result.updated}`,
    result.created > 0 ? `created ${result.created}` : null,
    result.cleared > 0 ? `cleared ${result.cleared}` : null,
    `unmatched ${result.unmatched}`,
  ]
    .filter(Boolean)
    .join(" · ");

  await options?.onProgress?.({
    message: `Step 4/4 · ${message}`,
    processed: result.updated + result.created,
    errors: result.errors.length,
  });

  return {
    processed: result.updated + result.created,
    errors: result.errors.length,
    message,
    result,
  };
}
