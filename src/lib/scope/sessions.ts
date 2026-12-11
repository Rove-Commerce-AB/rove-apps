import "server-only";

import { cloudSqlPool, withCloudSqlTransaction } from "@/lib/cloudSqlPool";
import {
  hoursToDefaultTshirt,
  sumRoleHours,
  type ScopeEstimateMode,
  type ScopeFeatureKind,
  type ScopePrio,
  type ScopeSessionStatus,
  type ScopeTshirtSize,
} from "@/lib/scopeTypes";
import {
  isTranslationLang,
  type TranslationLang,
} from "@/lib/translationLang";

export type ScopeSessionListItem = {
  id: string;
  title: string;
  prospect_name: string;
  estimate_mode: ScopeEstimateMode;
  status: ScopeSessionStatus;
  locale: TranslationLang;
  hubspot_deal_url: string;
  catalog_name: string;
  updated_at: string;
  work_project_id: string | null;
};

export type ScopeSessionDetail = {
  id: string;
  title: string;
  prospect_name: string;
  estimate_mode: ScopeEstimateMode;
  risk_percent: number;
  pm_percent: number;
  hubspot_deal_url: string;
  hubspot_deal_id: string;
  status: ScopeSessionStatus;
  locale: TranslationLang;
  catalog_id: string;
  catalog_name: string;
  price_list_id: string | null;
  customer_id: string | null;
  work_project_id: string | null;
  created_by_app_user_id: string | null;
};

export type ScopeDecisionRow = {
  decision_id: string;
  feature_id: string;
  component_id: string;
  component_name: string;
  component_sort: number;
  feature_sort: number;
  kind: string;
  /** Effective title in this session (override or catalog/template name). */
  name: string;
  /** Original catalog/template feature name. */
  catalog_name: string;
  description: string;
  coach_prompt: string;
  /** True when the feature was added in this workshop (not from catalog). */
  is_session_feature: boolean;
  prio: ScopePrio;
  hours_pm: number;
  hours_spec: number;
  hours_ux: number;
  hours_be: number;
  hours_fe: number;
  tshirt_size: ScopeTshirtSize | null;
  note: string;
  open_question: string;
};

export async function listScopeSessions(): Promise<ScopeSessionListItem[]> {
  const { rows } = await cloudSqlPool.query(
    `SELECT s.id, s.title, s.prospect_name, s.estimate_mode, s.status,
            s.locale, s.hubspot_deal_url, s.updated_at, s.work_project_id,
            c.name AS catalog_name
     FROM scope_sessions s
     JOIN scope_catalogs c ON c.id = s.catalog_id
     WHERE s.status <> 'archived'
     ORDER BY s.updated_at DESC
     LIMIT 200`
  );
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    prospect_name: String(row.prospect_name ?? ""),
    estimate_mode: row.estimate_mode as ScopeEstimateMode,
    status: row.status as ScopeSessionStatus,
    locale: isTranslationLang(String(row.locale))
      ? (row.locale as TranslationLang)
      : "en",
    hubspot_deal_url: String(row.hubspot_deal_url ?? ""),
    catalog_name: String(row.catalog_name),
    updated_at: new Date(String(row.updated_at)).toISOString(),
    work_project_id: row.work_project_id ? String(row.work_project_id) : null,
  }));
}

export async function getScopeSession(
  sessionId: string
): Promise<ScopeSessionDetail | null> {
  const { rows } = await cloudSqlPool.query(
    `SELECT s.*, c.name AS catalog_name
     FROM scope_sessions s
     JOIN scope_catalogs c ON c.id = s.catalog_id
     WHERE s.id = $1`,
    [sessionId]
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    title: String(row.title),
    prospect_name: String(row.prospect_name ?? ""),
    estimate_mode: row.estimate_mode as ScopeEstimateMode,
    risk_percent: Number(row.risk_percent ?? 0),
    pm_percent: Number(row.pm_percent ?? 0),
    hubspot_deal_url: String(row.hubspot_deal_url ?? ""),
    hubspot_deal_id: String(row.hubspot_deal_id ?? ""),
    status: row.status as ScopeSessionStatus,
    locale: isTranslationLang(String(row.locale))
      ? (row.locale as TranslationLang)
      : "en",
    catalog_id: String(row.catalog_id),
    catalog_name: String(row.catalog_name),
    price_list_id: row.price_list_id ? String(row.price_list_id) : null,
    customer_id: row.customer_id ? String(row.customer_id) : null,
    work_project_id: row.work_project_id ? String(row.work_project_id) : null,
    created_by_app_user_id: row.created_by_app_user_id
      ? String(row.created_by_app_user_id)
      : null,
  };
}

export async function listScopeSessionDecisions(
  sessionId: string
): Promise<ScopeDecisionRow[]> {
  const { rows } = await cloudSqlPool.query(
    `SELECT d.id AS decision_id, d.feature_id, d.prio,
            d.hours_pm, d.hours_spec, d.hours_ux, d.hours_be, d.hours_fe,
            d.tshirt_size, d.note, d.open_question, d.display_name,
            f.component_id, f.kind, f.name AS catalog_name,
            COALESCE(NULLIF(BTRIM(ft.description), ''), f.description) AS description,
            COALESCE(NULLIF(BTRIM(ft.coach_prompt), ''), f.coach_prompt) AS coach_prompt,
            f.sort_order AS feature_sort,
            (f.session_id IS NOT NULL) AS is_session_feature,
            COALESCE(
              NULLIF(BTRIM(sco.display_name), ''),
              NULLIF(BTRIM(ct.name), ''),
              c.name
            ) AS component_name,
            c.sort_order AS component_sort,
            COALESCE(NULLIF(BTRIM(ft.name), ''), f.name) AS localized_name
     FROM scope_session_decisions d
     JOIN scope_sessions s ON s.id = d.session_id
     JOIN scope_features f ON f.id = d.feature_id
     JOIN scope_components c ON c.id = f.component_id
     LEFT JOIN scope_feature_translations ft
       ON ft.feature_id = f.id AND ft.locale = s.locale
     LEFT JOIN scope_component_translations ct
       ON ct.component_id = c.id AND ct.locale = s.locale
     LEFT JOIN scope_session_component_overrides sco
       ON sco.component_id = c.id AND sco.session_id = s.id
     WHERE d.session_id = $1
     ORDER BY c.sort_order ASC, f.sort_order ASC,
              COALESCE(
                NULLIF(BTRIM(d.display_name), ''),
                NULLIF(BTRIM(ft.name), ''),
                f.name
              ) ASC`,
    [sessionId]
  );
  return rows.map((row) => {
    const localizedName = String(row.localized_name ?? row.catalog_name);
    const catalogName = String(row.catalog_name);
    const displayName = String(row.display_name ?? "").trim();
    return {
      decision_id: String(row.decision_id),
      feature_id: String(row.feature_id),
      component_id: String(row.component_id),
      component_name: String(row.component_name),
      component_sort: Number(row.component_sort ?? 0),
      feature_sort: Number(row.feature_sort ?? 0),
      kind: String(row.kind),
      name: displayName || localizedName,
      catalog_name: catalogName,
      description: String(row.description ?? ""),
      coach_prompt: String(row.coach_prompt ?? ""),
      is_session_feature: Boolean(row.is_session_feature),
      prio: row.prio as ScopePrio,
      hours_pm: Number(row.hours_pm ?? 0),
      hours_spec: Number(row.hours_spec ?? 0),
      hours_ux: Number(row.hours_ux ?? 0),
      hours_be: Number(row.hours_be ?? 0),
      hours_fe: Number(row.hours_fe ?? 0),
      tshirt_size: (row.tshirt_size as ScopeTshirtSize | null) ?? null,
      note: String(row.note ?? ""),
      open_question: String(row.open_question ?? ""),
    };
  });
}

export async function createScopeSession(input: {
  catalogId: string;
  title: string;
  prospectName: string;
  estimateMode: ScopeEstimateMode;
  locale?: TranslationLang;
  hubspotDealUrl?: string;
  createdByAppUserId: string;
  riskPercent?: number;
}): Promise<string> {
  return withCloudSqlTransaction("scope-create-session", async (client) => {
    const { rows: price } = await client.query<{ id: string }>(
      `SELECT id FROM scope_price_lists
       WHERE key = 'rove_fastpris' AND is_active = true
       LIMIT 1`
    );
    const priceListId = price[0]?.id ?? null;
    const locale =
      input.locale && isTranslationLang(input.locale) ? input.locale : "en";

    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO scope_sessions (
         catalog_id, price_list_id, title, prospect_name, estimate_mode,
         risk_percent, hubspot_deal_url, status, created_by_app_user_id, locale
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'in_workshop', $8, $9)
       RETURNING id`,
      [
        input.catalogId,
        priceListId,
        input.title.trim(),
        input.prospectName.trim(),
        input.estimateMode,
        input.riskPercent ?? 20,
        (input.hubspotDealUrl ?? "").trim(),
        input.createdByAppUserId,
        locale,
      ]
    );
    const sessionId = rows[0]?.id;
    if (!sessionId) throw new Error("Failed to create scope session");

    const { rows: features } = await client.query(
      `SELECT f.id, f.default_prio,
              f.default_hours_pm, f.default_hours_spec, f.default_hours_ux,
              f.default_hours_be, f.default_hours_fe, f.default_tshirt
       FROM scope_features f
       JOIN scope_components c ON c.id = f.component_id
       WHERE c.catalog_id = $1
         AND f.session_id IS NULL`,
      [input.catalogId]
    );
    if (features.length === 0) {
      throw new Error("Catalog has no features to scope");
    }

    for (const feature of features) {
      const hours = {
        pm: Number(feature.default_hours_pm ?? 0),
        spec: Number(feature.default_hours_spec ?? 0),
        ux: Number(feature.default_hours_ux ?? 0),
        be: Number(feature.default_hours_be ?? 0),
        fe: Number(feature.default_hours_fe ?? 0),
      };
      const tshirt =
        (feature.default_tshirt as ScopeTshirtSize | null) ??
        hoursToDefaultTshirt(sumRoleHours(hours));
      await client.query(
        `INSERT INTO scope_session_decisions (
           session_id, feature_id, prio,
           hours_pm, hours_spec, hours_ux, hours_be, hours_fe, tshirt_size
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          sessionId,
          feature.id,
          feature.default_prio,
          hours.pm,
          hours.spec,
          hours.ux,
          hours.be,
          hours.fe,
          tshirt,
        ]
      );
    }

    return sessionId;
  });
}

export async function updateScopeDecision(input: {
  sessionId: string;
  featureId: string;
  prio?: ScopePrio;
  hoursPm?: number;
  hoursSpec?: number;
  hoursUx?: number;
  hoursBe?: number;
  hoursFe?: number;
  tshirtSize?: ScopeTshirtSize | null;
  note?: string;
  openQuestion?: string;
  displayName?: string;
}): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  function add(column: string, value: unknown) {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  }
  if (input.prio !== undefined) add("prio", input.prio);
  if (input.hoursPm !== undefined) add("hours_pm", input.hoursPm);
  if (input.hoursSpec !== undefined) add("hours_spec", input.hoursSpec);
  if (input.hoursUx !== undefined) add("hours_ux", input.hoursUx);
  if (input.hoursBe !== undefined) add("hours_be", input.hoursBe);
  if (input.hoursFe !== undefined) add("hours_fe", input.hoursFe);
  if (input.tshirtSize !== undefined) add("tshirt_size", input.tshirtSize);
  if (input.note !== undefined) add("note", input.note);
  if (input.openQuestion !== undefined) add("open_question", input.openQuestion);
  if (input.displayName !== undefined) {
    add("display_name", input.displayName.trim());
  }
  if (sets.length === 0) return;

  params.push(input.sessionId, input.featureId);
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE scope_session_decisions
     SET ${sets.join(", ")}
     WHERE session_id = $${params.length - 1}
       AND feature_id = $${params.length}`,
    params
  );
  if (!rowCount) throw new Error("Decision not found");
}

export type ScopeSessionComponent = {
  id: string;
  name: string;
  /** Localized catalog/base name without session override. */
  catalog_name: string;
  sort_order: number;
  is_session_component: boolean;
};

/** Catalog + session-only components visible in a workshop. */
export async function listScopeSessionComponents(
  sessionId: string
): Promise<ScopeSessionComponent[]> {
  const { rows } = await cloudSqlPool.query(
    `SELECT c.id,
            COALESCE(NULLIF(BTRIM(ct.name), ''), c.name) AS catalog_name,
            COALESCE(
              NULLIF(BTRIM(sco.display_name), ''),
              NULLIF(BTRIM(ct.name), ''),
              c.name
            ) AS name,
            c.sort_order,
            (c.session_id IS NOT NULL) AS is_session_component
     FROM scope_components c
     JOIN scope_sessions s ON s.catalog_id = c.catalog_id
     LEFT JOIN scope_component_translations ct
       ON ct.component_id = c.id AND ct.locale = s.locale
     LEFT JOIN scope_session_component_overrides sco
       ON sco.component_id = c.id AND sco.session_id = s.id
     WHERE s.id = $1
       AND (c.session_id IS NULL OR c.session_id = $1)
       AND (
         c.session_id IS NOT NULL
         OR EXISTS (
           SELECT 1
           FROM scope_session_decisions d
           JOIN scope_features f ON f.id = d.feature_id
           WHERE d.session_id = $1
             AND f.component_id = c.id
         )
       )
     ORDER BY c.sort_order ASC,
              COALESCE(
                NULLIF(BTRIM(sco.display_name), ''),
                NULLIF(BTRIM(ct.name), ''),
                c.name
              ) ASC`,
    [sessionId]
  );
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    catalog_name: String(row.catalog_name),
    sort_order: Number(row.sort_order ?? 0),
    is_session_component: Boolean(row.is_session_component),
  }));
}

export async function createScopeSessionComponent(input: {
  sessionId: string;
  name: string;
}): Promise<{ componentId: string; name: string }> {
  const name = input.name.trim();
  if (!name) throw new Error("Component name is required");

  return withCloudSqlTransaction(
    "scope-add-session-component",
    async (client) => {
      const { rows: sessionRows } = await client.query<{
        catalog_id: string;
      }>(`SELECT catalog_id FROM scope_sessions WHERE id = $1`, [
        input.sessionId,
      ]);
      const catalogId = sessionRows[0]?.catalog_id;
      if (!catalogId) throw new Error("Session not found");

      const { rows: sort } = await client.query<{ next: number }>(
        `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next
         FROM scope_components
         WHERE catalog_id = $1
           AND (session_id IS NULL OR session_id = $2)`,
        [catalogId, input.sessionId]
      );

      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO scope_components (
           catalog_id, session_id, name, sort_order
         ) VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [catalogId, input.sessionId, name, sort[0]?.next ?? 0]
      );
      const componentId = rows[0]?.id;
      if (!componentId) throw new Error("Failed to create session component");
      return { componentId, name };
    }
  );
}

export async function renameScopeSessionComponent(input: {
  sessionId: string;
  componentId: string;
  /**
   * New display name. For catalog components, empty clears the session
   * override (same pattern as issue display_name).
   */
  name: string;
}): Promise<void> {
  const name = input.name.trim();
  const { rows } = await cloudSqlPool.query<{
    session_id: string | null;
    catalog_id: string;
  }>(
    `SELECT c.session_id, c.catalog_id
     FROM scope_components c
     JOIN scope_sessions s ON s.catalog_id = c.catalog_id
     WHERE c.id = $1
       AND s.id = $2
       AND (c.session_id IS NULL OR c.session_id = $2)
     LIMIT 1`,
    [input.componentId, input.sessionId]
  );
  const row = rows[0];
  if (!row) throw new Error("Component not found in session");

  if (row.session_id) {
    if (!name) throw new Error("Component name is required");
    const { rowCount } = await cloudSqlPool.query(
      `UPDATE scope_components
       SET name = $3
       WHERE id = $1
         AND session_id = $2`,
      [input.componentId, input.sessionId, name]
    );
    if (!rowCount) throw new Error("Session component not found");
    return;
  }

  await cloudSqlPool.query(
    `INSERT INTO scope_session_component_overrides (
       session_id, component_id, display_name, updated_at
     ) VALUES ($1, $2, $3, now())
     ON CONFLICT (session_id, component_id) DO UPDATE
     SET display_name = EXCLUDED.display_name,
         updated_at = now()`,
    [input.sessionId, input.componentId, name]
  );
}

export async function deleteScopeSessionComponent(input: {
  sessionId: string;
  componentId: string;
}): Promise<void> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM scope_components
     WHERE id = $1
       AND session_id = $2`,
    [input.componentId, input.sessionId]
  );
  if (!rowCount) throw new Error("Session component not found");
}

export async function createScopeSessionFeature(input: {
  sessionId: string;
  componentId: string;
  name: string;
  kind?: ScopeFeatureKind;
}): Promise<{ featureId: string; decisionId: string }> {
  const name = input.name.trim();
  if (!name) throw new Error("Feature name is required");
  const kind = input.kind ?? "story";

  return withCloudSqlTransaction("scope-add-session-feature", async (client) => {
    const { rows: sessionRows } = await client.query<{
      catalog_id: string;
      estimate_mode: ScopeEstimateMode;
    }>(
      `SELECT catalog_id, estimate_mode FROM scope_sessions WHERE id = $1`,
      [input.sessionId]
    );
    const session = sessionRows[0];
    if (!session) throw new Error("Session not found");

    const { rows: componentRows } = await client.query<{ id: string }>(
      `SELECT id FROM scope_components
       WHERE id = $1
         AND catalog_id = $2
         AND (session_id IS NULL OR session_id = $3)`,
      [input.componentId, session.catalog_id, input.sessionId]
    );
    if (!componentRows[0]) {
      throw new Error("Component does not belong to this session");
    }

    const { rows: sort } = await client.query<{ next: number }>(
      `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next
       FROM scope_features
       WHERE component_id = $1
         AND (session_id IS NULL OR session_id = $2)`,
      [input.componentId, input.sessionId]
    );

    const { rows: featureRows } = await client.query<{ id: string }>(
      `INSERT INTO scope_features (
         component_id, session_id, kind, name, sort_order, default_prio
       ) VALUES ($1, $2, $3, $4, $5, 'must')
       RETURNING id`,
      [
        input.componentId,
        input.sessionId,
        kind,
        name,
        sort[0]?.next ?? 0,
      ]
    );
    const featureId = featureRows[0]?.id;
    if (!featureId) throw new Error("Failed to create session feature");

    const { rows: decisionRows } = await client.query<{ id: string }>(
      `INSERT INTO scope_session_decisions (
         session_id, feature_id, prio,
         hours_pm, hours_spec, hours_ux, hours_be, hours_fe, tshirt_size
       ) VALUES ($1, $2, 'must', 0, 0, 0, 0, 0, $3)
       RETURNING id`,
      [
        input.sessionId,
        featureId,
        session.estimate_mode === "tshirt" ? "M" : null,
      ]
    );
    const decisionId = decisionRows[0]?.id;
    if (!decisionId) throw new Error("Failed to create decision");
    return { featureId, decisionId };
  });
}

export async function renameScopeSessionFeature(input: {
  sessionId: string;
  featureId: string;
  name: string;
}): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error("Feature name is required");
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE scope_features
     SET name = $3
     WHERE id = $1
       AND session_id = $2`,
    [input.featureId, input.sessionId, name]
  );
  if (!rowCount) throw new Error("Session feature not found");
}

export async function deleteScopeSessionFeature(input: {
  sessionId: string;
  featureId: string;
}): Promise<void> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM scope_features
     WHERE id = $1
       AND session_id = $2`,
    [input.featureId, input.sessionId]
  );
  if (!rowCount) throw new Error("Session feature not found");
}

export async function updateScopeSessionMeta(input: {
  sessionId: string;
  title?: string;
  prospectName?: string;
  estimateMode?: ScopeEstimateMode;
  riskPercent?: number;
  pmPercent?: number;
  hubspotDealUrl?: string;
  status?: ScopeSessionStatus;
  customerId?: string | null;
}): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  function add(column: string, value: unknown) {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  }
  if (input.title !== undefined) add("title", input.title.trim());
  if (input.prospectName !== undefined)
    add("prospect_name", input.prospectName.trim());
  if (input.estimateMode !== undefined) add("estimate_mode", input.estimateMode);
  if (input.riskPercent !== undefined) add("risk_percent", input.riskPercent);
  if (input.pmPercent !== undefined) add("pm_percent", input.pmPercent);
  if (input.hubspotDealUrl !== undefined)
    add("hubspot_deal_url", input.hubspotDealUrl.trim());
  if (input.status !== undefined) add("status", input.status);
  if (input.customerId !== undefined) add("customer_id", input.customerId);
  if (sets.length === 0) return;
  params.push(input.sessionId);
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE scope_sessions SET ${sets.join(", ")} WHERE id = $${params.length}`,
    params
  );
  if (!rowCount) throw new Error("Session not found");
}
