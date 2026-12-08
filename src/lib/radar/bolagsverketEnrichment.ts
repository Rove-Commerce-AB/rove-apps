import "server-only";

import { cloudSqlPool } from "@/lib/cloudSqlPool";
import {
  downloadBolagsverketDocument,
  fetchBolagsverketOrganisation,
  isBolagsverketApiConfigured,
  listBolagsverketDocuments,
} from "@/lib/radar/bolagsverketApi";
import { extractFinancialsFromAnnualReportZip } from "@/lib/radar/bolagsverketIxbrl";

export type BolagsverketEnrichmentProgress = {
  message: string;
  processed: number;
  updated: number;
  notFound: number;
  financialsOk: number;
  financialsNone: number;
  errors: number;
};

const REFRESH_AFTER_DAYS = 30;

async function sleep(ms: number) {
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}

export async function countRadarBolagsverketBacklog(): Promise<{
  neverFetched: number;
  stale: number;
  financialsPending: number;
  eligibleNow: number;
}> {
  const { rows } = await cloudSqlPool.query<{
    never_fetched: string;
    stale: string;
    financials_pending: string;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE bolagsverket_fetched_at IS NULL)::text AS never_fetched,
       COUNT(*) FILTER (
         WHERE bolagsverket_fetched_at IS NOT NULL
           AND bolagsverket_fetched_at < now() - ($1::text || ' days')::interval
       )::text AS stale,
       COUNT(*) FILTER (
         WHERE financials_fetched_at IS NULL
            OR financials_fetched_at < now() - ($1::text || ' days')::interval
       )::text AS financials_pending
     FROM radar_companies
     WHERE COALESCE(is_demo, false) = false
       AND organization_number ~ '^[0-9]{10}$'`,
    [String(REFRESH_AFTER_DAYS)]
  );
  const neverFetched = Number(rows[0]?.never_fetched ?? 0);
  const stale = Number(rows[0]?.stale ?? 0);
  const financialsPending = Number(rows[0]?.financials_pending ?? 0);
  const { rows: eligibleRows } = await cloudSqlPool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM radar_companies
     WHERE COALESCE(is_demo, false) = false
       AND organization_number ~ '^[0-9]{10}$'
       AND (
         bolagsverket_fetched_at IS NULL
         OR bolagsverket_fetched_at < now() - ($1::text || ' days')::interval
         OR financials_fetched_at IS NULL
         OR financials_fetched_at < now() - ($1::text || ' days')::interval
       )`,
    [String(REFRESH_AFTER_DAYS)]
  );
  return {
    neverFetched,
    stale,
    financialsPending,
    eligibleNow: Number(eligibleRows[0]?.n ?? 0),
  };
}

/**
 * Enrich Radar companies from Bolagsverket Värdefulla datamängder:
 * organisation identity + latest digital annual-report key figures.
 */
export async function runBolagsverketEnrichmentJob(options: {
  maxItems: number;
  delayMs: number;
  isPaused?: () => Promise<boolean>;
  onProgress?: (
    progress: BolagsverketEnrichmentProgress
  ) => void | Promise<void>;
}): Promise<{
  processed: number;
  updated: number;
  notFound: number;
  financialsOk: number;
  financialsNone: number;
  errors: number;
  message: string;
}> {
  if (!isBolagsverketApiConfigured()) {
    return {
      processed: 0,
      updated: 0,
      notFound: 0,
      financialsOk: 0,
      financialsNone: 0,
      errors: 0,
      message: "Bolagsverket API credentials are not configured",
    };
  }

  const { rows } = await cloudSqlPool.query<{
    id: string;
    organization_number: string;
    name: string;
    need_org: boolean;
    need_financials: boolean;
  }>(
    `SELECT
       id,
       organization_number,
       name,
       (
         bolagsverket_fetched_at IS NULL
         OR bolagsverket_fetched_at < now() - ($2::text || ' days')::interval
       ) AS need_org,
       (
         financials_fetched_at IS NULL
         OR financials_fetched_at < now() - ($2::text || ' days')::interval
       ) AS need_financials
     FROM radar_companies
     WHERE COALESCE(is_demo, false) = false
       AND organization_number ~ '^[0-9]{10}$'
       AND (
         bolagsverket_fetched_at IS NULL
         OR bolagsverket_fetched_at < now() - ($2::text || ' days')::interval
         OR financials_fetched_at IS NULL
         OR financials_fetched_at < now() - ($2::text || ' days')::interval
       )
     ORDER BY
       CASE WHEN bolagsverket_fetched_at IS NULL THEN 0 ELSE 1 END,
       CASE WHEN financials_fetched_at IS NULL THEN 0 ELSE 1 END,
       bolagsverket_fetched_at NULLS FIRST,
       financials_fetched_at NULLS FIRST,
       updated_at ASC
     LIMIT $1`,
    [options.maxItems, String(REFRESH_AFTER_DAYS)]
  );

  let processed = 0;
  let updated = 0;
  let notFound = 0;
  let financialsOk = 0;
  let financialsNone = 0;
  let errors = 0;

  const report = async () => {
    await options.onProgress?.({
      message: `Step 1/1 · Bolagsverket (${processed}/${rows.length}) · org ${updated} · AR ${financialsOk} · no AR ${financialsNone}`,
      processed,
      updated,
      notFound,
      financialsOk,
      financialsNone,
      errors,
    });
  };

  await report();

  for (const row of rows) {
    if (options.isPaused && (await options.isPaused())) break;

    try {
      if (row.need_org) {
        const org = await fetchBolagsverketOrganisation(
          row.organization_number
        );
        await sleep(options.delayMs);
        if (!org) {
          await cloudSqlPool.query(
            `UPDATE radar_companies
             SET bolagsverket_fetched_at = now(),
                 bolagsverket_status = 'not_found',
                 source_fetched_at = now(),
                 source_ref = COALESCE(source_ref, 'bolagsverket-vardefulla')
             WHERE id = $1`,
            [row.id]
          );
          notFound += 1;
        } else {
          await cloudSqlPool.query(
            `UPDATE radar_companies SET
               name = COALESCE(NULLIF($2, ''), name),
               legal_form = COALESCE($3, legal_form),
               sni_code = COALESCE($4, sni_code),
               sni_description = COALESCE($5, sni_description),
               municipality = COALESCE($6, municipality),
               activity_description = COALESCE($7, activity_description),
               is_operating = COALESCE($8, is_operating),
               registration_date = COALESCE($9::date, registration_date),
               bolagsverket_fetched_at = now(),
               bolagsverket_status = 'ok',
               source_fetched_at = now(),
               source_ref = 'bolagsverket-vardefulla',
               source = CASE
                 WHEN source IN ('demo') THEN source
                 ELSE 'bolagsverket'
               END
             WHERE id = $1`,
            [
              row.id,
              org.name,
              org.legalForm,
              org.sniCode,
              org.sniDescription,
              org.municipality,
              org.activityDescription,
              org.isOperating,
              org.registrationDate,
            ]
          );
          updated += 1;
        }
      }

      if (row.need_financials) {
        const docs = await listBolagsverketDocuments(row.organization_number);
        await sleep(options.delayMs);
        const latest = docs[0] ?? null;
        if (!latest) {
          await cloudSqlPool.query(
            `UPDATE radar_companies
             SET financials_fetched_at = now(),
                 financials_status = 'none'
             WHERE id = $1`,
            [row.id]
          );
          financialsNone += 1;
        } else {
          const zip = await downloadBolagsverketDocument(latest.documentId);
          await sleep(options.delayMs);
          const financials = await extractFinancialsFromAnnualReportZip(
            zip,
            latest.periodEnd
          );
          if (!financials || financials.revenueSek == null) {
            await cloudSqlPool.query(
              `UPDATE radar_companies
               SET financials_fetched_at = now(),
                   financials_status = 'none',
                   financials_period_end = COALESCE($2::date, financials_period_end)
               WHERE id = $1`,
              [row.id, latest.periodEnd]
            );
            financialsNone += 1;
          } else {
            await cloudSqlPool.query(
              `UPDATE radar_companies SET
                 revenue_sek = $2,
                 operating_profit_sek = $3,
                 profit_sek = $4,
                 employee_count = COALESCE($5, employee_count),
                 financials_period_end = COALESCE($6::date, financials_period_end),
                 financials_origin = 'bolagsverket',
                 financials_status = 'ok',
                 financials_fetched_at = now(),
                 source_fetched_at = now(),
                 source_ref = 'bolagsverket-arsredovisning'
               WHERE id = $1`,
              [
                row.id,
                financials.revenueSek,
                financials.operatingProfitSek,
                financials.profitSek,
                financials.employeeCount,
                financials.periodEnd ?? latest.periodEnd,
              ]
            );
            financialsOk += 1;
          }
        }
      }

      processed += 1;
    } catch {
      errors += 1;
      processed += 1;
      await cloudSqlPool.query(
        `UPDATE radar_companies
         SET bolagsverket_fetched_at = CASE
               WHEN bolagsverket_fetched_at IS NULL THEN now()
               ELSE bolagsverket_fetched_at
             END,
             bolagsverket_status = CASE
               WHEN bolagsverket_status IS NULL THEN 'error'
               ELSE bolagsverket_status
             END,
             financials_fetched_at = CASE
               WHEN financials_fetched_at IS NULL THEN now()
               ELSE financials_fetched_at
             END,
             financials_status = CASE
               WHEN financials_status IS NULL THEN 'error'
               ELSE financials_status
             END
         WHERE id = $1`,
        [row.id]
      );
    }

    await report();
  }

  return {
    processed,
    updated,
    notFound,
    financialsOk,
    financialsNone,
    errors,
    message: `Bolagsverket org ${updated} · AR ${financialsOk} · no AR ${financialsNone} · missing ${notFound} · errors ${errors}`,
  };
}

/** Force-refresh one company from Bolagsverket (org + latest digital annual report). */
export async function enrichRadarCompanyFromBolagsverket(
  companyId: string,
  options?: { delayMs?: number }
): Promise<{
  organization: "ok" | "not_found" | "skipped";
  financials: "ok" | "none" | "error";
  message: string;
  revenueSek: number | null;
  profitSek: number | null;
}> {
  if (!isBolagsverketApiConfigured()) {
    throw new Error("Bolagsverket API credentials are not configured");
  }

  const delayMs = options?.delayMs ?? 1100;
  const { rows } = await cloudSqlPool.query<{
    id: string;
    organization_number: string;
    name: string;
  }>(
    `SELECT id, organization_number, name
     FROM radar_companies
     WHERE id = $1`,
    [companyId]
  );
  const company = rows[0];
  if (!company) throw new Error("Company not found");
  if (!/^\d{10}$/.test(company.organization_number)) {
    throw new Error("Company is missing a valid organization number");
  }

  let organization: "ok" | "not_found" | "skipped" = "skipped";
  let financials: "ok" | "none" | "error" = "none";
  let revenueSek: number | null = null;
  let profitSek: number | null = null;

  const org = await fetchBolagsverketOrganisation(company.organization_number);
  await sleep(delayMs);
  if (!org) {
    await cloudSqlPool.query(
      `UPDATE radar_companies
       SET bolagsverket_fetched_at = now(),
           bolagsverket_status = 'not_found',
           source_fetched_at = now(),
           source_ref = COALESCE(source_ref, 'bolagsverket-vardefulla')
       WHERE id = $1`,
      [company.id]
    );
    organization = "not_found";
  } else {
    await cloudSqlPool.query(
      `UPDATE radar_companies SET
         name = COALESCE(NULLIF($2, ''), name),
         legal_form = COALESCE($3, legal_form),
         sni_code = COALESCE($4, sni_code),
         sni_description = COALESCE($5, sni_description),
         municipality = COALESCE($6, municipality),
         activity_description = COALESCE($7, activity_description),
         is_operating = COALESCE($8, is_operating),
         registration_date = COALESCE($9::date, registration_date),
         bolagsverket_fetched_at = now(),
         bolagsverket_status = 'ok',
         source_fetched_at = now(),
         source_ref = 'bolagsverket-vardefulla',
         source = CASE
           WHEN source IN ('demo') THEN source
           ELSE 'bolagsverket'
         END
       WHERE id = $1`,
      [
        company.id,
        org.name,
        org.legalForm,
        org.sniCode,
        org.sniDescription,
        org.municipality,
        org.activityDescription,
        org.isOperating,
        org.registrationDate,
      ]
    );
    organization = "ok";
  }

  try {
    const docs = await listBolagsverketDocuments(company.organization_number);
    await sleep(delayMs);
    const latest = docs[0] ?? null;
    if (!latest) {
      await cloudSqlPool.query(
        `UPDATE radar_companies
         SET financials_fetched_at = now(),
             financials_status = 'none'
         WHERE id = $1`,
        [company.id]
      );
      financials = "none";
    } else {
      const zip = await downloadBolagsverketDocument(latest.documentId);
      await sleep(delayMs);
      const parsed = await extractFinancialsFromAnnualReportZip(
        zip,
        latest.periodEnd
      );
      if (!parsed || parsed.revenueSek == null) {
        await cloudSqlPool.query(
          `UPDATE radar_companies
           SET financials_fetched_at = now(),
               financials_status = 'none',
               financials_period_end = COALESCE($2::date, financials_period_end)
           WHERE id = $1`,
          [company.id, latest.periodEnd]
        );
        financials = "none";
      } else {
        await cloudSqlPool.query(
          `UPDATE radar_companies SET
             revenue_sek = $2,
             operating_profit_sek = $3,
             profit_sek = $4,
             employee_count = COALESCE($5, employee_count),
             financials_period_end = COALESCE($6::date, financials_period_end),
             financials_origin = 'bolagsverket',
             financials_status = 'ok',
             financials_fetched_at = now(),
             source_fetched_at = now(),
             source_ref = 'bolagsverket-arsredovisning'
           WHERE id = $1`,
          [
            company.id,
            parsed.revenueSek,
            parsed.operatingProfitSek,
            parsed.profitSek,
            parsed.employeeCount,
            parsed.periodEnd ?? latest.periodEnd,
          ]
        );
        financials = "ok";
        revenueSek = parsed.revenueSek;
        profitSek = parsed.profitSek;
      }
    }
  } catch {
    financials = "error";
    await cloudSqlPool.query(
      `UPDATE radar_companies
       SET financials_fetched_at = now(),
           financials_status = 'error'
       WHERE id = $1`,
      [company.id]
    );
  }

  const parts = [
    organization === "ok"
      ? "Organisation updated"
      : organization === "not_found"
        ? "Organisation not found at Bolagsverket"
        : "Organisation unchanged",
    financials === "ok"
      ? "Annual report figures saved"
      : financials === "none"
        ? "No digital annual report"
        : "Annual report fetch failed",
  ];

  return {
    organization,
    financials,
    message: parts.join(" · "),
    revenueSek,
    profitSek,
  };
}
