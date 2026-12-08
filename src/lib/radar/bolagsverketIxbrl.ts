export type IxbrlFinancials = {
  periodStart: string | null;
  periodEnd: string | null;
  revenueSek: number | null;
  operatingProfitSek: number | null;
  profitSek: number | null;
  employeeCount: number | null;
};

type ContextPeriod = {
  start: string | null;
  end: string | null;
};

const CONCEPTS = {
  revenue: "Nettoomsattning",
  operatingProfit: "Rorelseresultat",
  profit: "AretsResultat",
  employees: "MedelantaletAnstallda",
} as const;

function localName(name: string): string {
  const i = name.indexOf(":");
  return i >= 0 ? name.slice(i + 1) : name;
}

function parseContexts(xhtml: string): Map<string, ContextPeriod> {
  const map = new Map<string, ContextPeriod>();
  const re =
    /<xbrli:context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:context>/gi;
  for (const match of xhtml.matchAll(re)) {
    const id = match[1]!;
    const body = match[2]!;
    const start = body.match(/<xbrli:startDate>([^<]+)<\/xbrli:startDate>/i)?.[1]?.trim() ?? null;
    const end =
      body.match(/<xbrli:endDate>([^<]+)<\/xbrli:endDate>/i)?.[1]?.trim() ??
      body.match(/<xbrli:instant>([^<]+)<\/xbrli:instant>/i)?.[1]?.trim() ??
      null;
    map.set(id, { start, end });
  }
  return map;
}

function parseNumericFact(attrs: string, text: string): number | null {
  const cleaned = text
    .replace(/[\s\u00a0]/g, "")
    .replace(",", ".")
    .trim();
  if (!cleaned) return null;
  const raw = Number(cleaned);
  if (!Number.isFinite(raw)) return null;
  const scaleMatch = attrs.match(/\bscale="(-?\d+)"/i);
  const scale = scaleMatch ? Number(scaleMatch[1]) : 0;
  const signed = /\bsign="-"/i.test(attrs) ? -1 : 1;
  return signed * raw * 10 ** scale;
}

type Fact = {
  concept: string;
  contextRef: string;
  value: number;
};

function parseFacts(xhtml: string): Fact[] {
  const facts: Fact[] = [];
  const re =
    /<ix:nonFraction\b([^>]*)>([\s\S]*?)<\/ix:nonFraction>/gi;
  for (const match of xhtml.matchAll(re)) {
    const attrs = match[1]!;
    const text = match[2]!;
    const name = attrs.match(/\bname="([^"]+)"/i)?.[1];
    const contextRef = attrs.match(/\bcontextRef="([^"]+)"/i)?.[1];
    if (!name || !contextRef) continue;
    const concept = localName(name);
    if (
      concept !== CONCEPTS.revenue &&
      concept !== CONCEPTS.operatingProfit &&
      concept !== CONCEPTS.profit &&
      concept !== CONCEPTS.employees
    ) {
      continue;
    }
    const value = parseNumericFact(attrs, text);
    if (value == null) continue;
    facts.push({ concept, contextRef, value });
  }
  return facts;
}

function pickDurationContext(
  contexts: Map<string, ContextPeriod>,
  facts: Fact[],
  preferredPeriodEnd: string | null
): string | null {
  const durationIds = [...contexts.entries()]
    .filter(([, p]) => p.start && p.end)
    .map(([id, p]) => ({ id, end: p.end! }));

  if (!durationIds.length) return null;

  const withRevenue = new Set(
    facts
      .filter((f) => f.concept === CONCEPTS.revenue)
      .map((f) => f.contextRef)
  );

  const candidates = durationIds.filter((c) => withRevenue.has(c.id));
  const pool = candidates.length ? candidates : durationIds;

  if (preferredPeriodEnd) {
    const match = pool.find((c) => c.end === preferredPeriodEnd);
    if (match) return match.id;
  }

  pool.sort((a, b) => b.end.localeCompare(a.end));
  return pool[0]?.id ?? null;
}

function factFor(
  facts: Fact[],
  concept: string,
  contextId: string | null
): number | null {
  if (!contextId) return null;
  const hit = facts.find(
    (f) => f.concept === concept && f.contextRef === contextId
  );
  return hit ? hit.value : null;
}

/**
 * Extract key figures from an Inline XBRL annual report (XHTML).
 * Does not persist personal data from the report.
 */
export function parseIxbrlFinancials(
  xhtml: string,
  preferredPeriodEnd: string | null = null
): IxbrlFinancials {
  const contexts = parseContexts(xhtml);
  const facts = parseFacts(xhtml);
  const contextId = pickDurationContext(contexts, facts, preferredPeriodEnd);
  const period = contextId ? contexts.get(contextId) : null;

  const revenue = factFor(facts, CONCEPTS.revenue, contextId);
  const operatingProfit = factFor(facts, CONCEPTS.operatingProfit, contextId);
  const profit = factFor(facts, CONCEPTS.profit, contextId);
  const employeesRaw = factFor(facts, CONCEPTS.employees, contextId);

  return {
    periodStart: period?.start ?? null,
    periodEnd: period?.end ?? preferredPeriodEnd,
    revenueSek: revenue == null ? null : Math.round(revenue),
    operatingProfitSek:
      operatingProfit == null ? null : Math.round(operatingProfit),
    profitSek: profit == null ? null : Math.round(profit),
    employeeCount:
      employeesRaw == null ? null : Math.round(employeesRaw),
  };
}

export async function extractFinancialsFromAnnualReportZip(
  zipBuffer: Buffer,
  preferredPeriodEnd: string | null = null
): Promise<IxbrlFinancials | null> {
  const unzipper = await import("unzipper");
  const directory = await unzipper.Open.buffer(zipBuffer);
  const entry =
    directory.files.find((f) => /\.xhtml$/i.test(f.path)) ??
    directory.files.find((f) => /\.(html|xml)$/i.test(f.path));
  if (!entry) return null;
  const content = await entry.buffer();
  return parseIxbrlFinancials(content.toString("utf8"), preferredPeriodEnd);
}
