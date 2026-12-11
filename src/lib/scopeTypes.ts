export const SCOPE_ESTIMATE_MODES = ["hours", "tshirt"] as const;
export type ScopeEstimateMode = (typeof SCOPE_ESTIMATE_MODES)[number];

export const SCOPE_PRIOS = ["must", "should", "could", "wont"] as const;
export type ScopePrio = (typeof SCOPE_PRIOS)[number];

export const SCOPE_TSHIRT_SIZES = ["XS", "S", "M", "L", "XL"] as const;
export type ScopeTshirtSize = (typeof SCOPE_TSHIRT_SIZES)[number];

export const SCOPE_FEATURE_KINDS = ["story", "task"] as const;
export type ScopeFeatureKind = (typeof SCOPE_FEATURE_KINDS)[number];

export const SCOPE_SESSION_STATUSES = [
  "draft",
  "in_workshop",
  "ready_for_quote",
  "won",
  "archived",
] as const;
export type ScopeSessionStatus = (typeof SCOPE_SESSION_STATUSES)[number];

export const SCOPE_PRIO_LABELS: Record<ScopePrio, string> = {
  must: "Must",
  should: "Should",
  could: "Could",
  wont: "Won't",
};

export const SCOPE_STATUS_LABELS: Record<ScopeSessionStatus, string> = {
  draft: "Draft",
  in_workshop: "In workshop",
  ready_for_quote: "Ready for quote",
  won: "Won",
  archived: "Archived",
};

export const SCOPE_MODE_LABELS: Record<ScopeEstimateMode, string> = {
  hours: "Hours (ballpark)",
  tshirt: "Fixed price (t-shirt)",
};

export type ScopeRoleHours = {
  pm: number;
  spec: number;
  ux: number;
  be: number;
  fe: number;
};

export function sumRoleHours(h: ScopeRoleHours): number {
  return h.pm + h.spec + h.ux + h.be + h.fe;
}

export function hoursToDefaultTshirt(total: number): ScopeTshirtSize | null {
  if (total <= 0) return null;
  if (total <= 4) return "XS";
  if (total <= 10) return "S";
  if (total <= 20) return "M";
  if (total <= 40) return "L";
  return "XL";
}
