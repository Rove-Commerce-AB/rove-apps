/** Shared HubSpot CRM field types (safe for client components). */

export type HubSpotUnmatchedReason =
  | "missing_in_radar"
  | "ambiguous_name"
  | "ambiguous_domain";

export type HubSpotUnmatchedStatus = "pending" | "dismissed";

export type HubSpotDirectorySuggestion = {
  organization_number: string;
  name: string;
  legal_form: string | null;
  county: string | null;
  municipality: string | null;
  sni_code: string | null;
  company_id: string | null;
  /** 0–1 heuristic score for ranking. */
  score: number;
};

export type HubSpotUnmatchedCompany = {
  hubspot_company_id: string;
  name: string;
  domain: string | null;
  platforms: string[];
  partners: string[];
  reason: HubSpotUnmatchedReason;
  status: HubSpotUnmatchedStatus;
  suggestions: HubSpotDirectorySuggestion[];
  synced_at: string;
};

export type HubSpotCrmSyncResult = {
  fetched: number;
  matched: number;
  updated: number;
  created: number;
  cleared: number;
  unmatched: number;
  unmatchedByReason: Record<HubSpotUnmatchedReason, number>;
  errors: string[];
};

export const HUBSPOT_UNMATCHED_REASON_LABELS: Record<
  HubSpotUnmatchedReason,
  string
> = {
  missing_in_radar: "Not in Radar",
  ambiguous_name: "Ambiguous name match",
  ambiguous_domain: "Ambiguous domain match",
};

/**
 * True when HubSpot platforms and scanned technologies both have signals
 * but share no platform family token (e.g. HubSpot Litium vs scanned Shopify).
 */
export function hubspotScanPlatformMismatch(
  platforms: string[],
  technologies: string[]
): boolean {
  if (platforms.length === 0 || technologies.length === 0) return false;
  const techJoined = technologies.map((t) => t.toLowerCase()).join(" | ");
  const anyOverlap = platforms.some((platform) => {
    const token = platformFamilyToken(platform);
    return token.length >= 3 && techJoined.includes(token);
  });
  return !anyOverlap;
}

function platformFamilyToken(platform: string): string {
  const raw = platform.trim().toLowerCase();
  if (!raw) return "";
  // "Litium - old version" → litium; "Shopify Plus" → shopify; "WooCommerce" → woocommerce
  const first = raw.split(/[\s/|–—_-]+/)[0] ?? raw;
  return first.replace(/[^a-z0-9]/g, "");
}
