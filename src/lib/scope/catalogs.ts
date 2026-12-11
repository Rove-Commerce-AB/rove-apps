import "server-only";

import { cloudSqlPool } from "@/lib/cloudSqlPool";
import type {
  ScopeFeatureKind,
  ScopePrio,
  ScopeTshirtSize,
} from "@/lib/scopeTypes";
import {
  isTranslationLang,
  type TranslationLang,
} from "@/lib/translationLang";

export type ScopeCatalogListItem = {
  id: string;
  key: string;
  name: string;
  description: string;
  source_locale: TranslationLang;
  /** Source locale plus any persisted translations. */
  available_locales: TranslationLang[];
  is_active: boolean;
  component_count: number;
  feature_count: number;
};

export type ScopeCatalogFeature = {
  id: string;
  component_id: string;
  kind: ScopeFeatureKind;
  name: string;
  description: string;
  coach_prompt: string;
  default_prio: ScopePrio;
  default_hours_pm: number;
  default_hours_spec: number;
  default_hours_ux: number;
  default_hours_be: number;
  default_hours_fe: number;
  default_tshirt: ScopeTshirtSize | null;
  sort_order: number;
};

export type ScopeCatalogComponent = {
  id: string;
  name: string;
  sort_order: number;
  features: ScopeCatalogFeature[];
};

export type ScopePriceList = {
  id: string;
  key: string;
  name: string;
  currency: string;
  includes_note: string;
  excludes_note: string;
  sizes: Array<{
    size: ScopeTshirtSize;
    price: number;
    example: string;
  }>;
};

export async function listScopeCatalogs(): Promise<ScopeCatalogListItem[]> {
  const { rows } = await cloudSqlPool.query(
    `SELECT c.id, c.key, c.name, c.description, c.is_active, c.source_locale,
            COUNT(DISTINCT comp.id)::int AS component_count,
            COUNT(DISTINCT f.id)::int AS feature_count
     FROM scope_catalogs c
     LEFT JOIN scope_components comp
       ON comp.catalog_id = c.id AND comp.session_id IS NULL
     LEFT JOIN scope_features f
       ON f.component_id = comp.id AND f.session_id IS NULL
     GROUP BY c.id
     ORDER BY c.name ASC`
  );

  const { rows: localeRows } = await cloudSqlPool.query<{
    catalog_id: string;
    locale: string;
  }>(
    `SELECT c.catalog_id, ct.locale
     FROM scope_component_translations ct
     JOIN scope_components c ON c.id = ct.component_id
     WHERE c.session_id IS NULL
     UNION
     SELECT c.catalog_id, ft.locale
     FROM scope_feature_translations ft
     JOIN scope_features f ON f.id = ft.feature_id
     JOIN scope_components c ON c.id = f.component_id
     WHERE f.session_id IS NULL
       AND c.session_id IS NULL`
  );
  const translatedByCatalog = new Map<string, Set<TranslationLang>>();
  for (const row of localeRows) {
    if (!isTranslationLang(row.locale)) continue;
    const id = String(row.catalog_id);
    const set = translatedByCatalog.get(id) ?? new Set();
    set.add(row.locale);
    translatedByCatalog.set(id, set);
  }

  const order: TranslationLang[] = ["en", "sv", "pl"];
  return rows.map((row) => {
    const source = isTranslationLang(String(row.source_locale))
      ? (row.source_locale as TranslationLang)
      : "en";
    const set = new Set<TranslationLang>([
      source,
      ...(translatedByCatalog.get(String(row.id)) ?? []),
    ]);
    return {
      id: String(row.id),
      key: String(row.key),
      name: String(row.name),
      description: String(row.description ?? ""),
      source_locale: source,
      available_locales: order.filter((l) => set.has(l)),
      is_active: Boolean(row.is_active),
      component_count: Number(row.component_count ?? 0),
      feature_count: Number(row.feature_count ?? 0),
    };
  });
}

export async function getScopeCatalogTree(
  catalogId: string,
  /** When set (and ≠ source), component/issue text comes from translations. */
  editLocale?: TranslationLang
): Promise<{
  id: string;
  key: string;
  name: string;
  description: string;
  source_locale: TranslationLang;
  available_locales: TranslationLang[];
  edit_locale: TranslationLang;
  components: ScopeCatalogComponent[];
} | null> {
  const { rows: catalogs } = await cloudSqlPool.query(
    `SELECT id, key, name, description, source_locale
     FROM scope_catalogs
     WHERE id = $1`,
    [catalogId]
  );
  const catalog = catalogs[0];
  if (!catalog) return null;

  const sourceLocale = isTranslationLang(String(catalog.source_locale))
    ? (catalog.source_locale as TranslationLang)
    : "en";
  const { rows: translatedLocales } = await cloudSqlPool.query<{
    locale: string;
  }>(
    `SELECT DISTINCT locale FROM (
       SELECT ct.locale
       FROM scope_component_translations ct
       JOIN scope_components c ON c.id = ct.component_id
       WHERE c.catalog_id = $1 AND c.session_id IS NULL
       UNION
       SELECT ft.locale
       FROM scope_feature_translations ft
       JOIN scope_features f ON f.id = ft.feature_id
       JOIN scope_components c ON c.id = f.component_id
       WHERE c.catalog_id = $1
         AND f.session_id IS NULL
         AND c.session_id IS NULL
     ) x`,
    [catalogId]
  );
  const localeSet = new Set<TranslationLang>([sourceLocale]);
  for (const row of translatedLocales) {
    if (isTranslationLang(row.locale)) localeSet.add(row.locale);
  }
  const localeOrder: TranslationLang[] = ["en", "sv", "pl"];
  const availableLocales = localeOrder.filter((l) => localeSet.has(l));
  const locale =
    editLocale && localeSet.has(editLocale) ? editLocale : sourceLocale;
  const useTranslation = locale !== sourceLocale;

  const { rows: components } = await cloudSqlPool.query(
    useTranslation
      ? `SELECT c.id,
                COALESCE(NULLIF(BTRIM(ct.name), ''), c.name) AS name,
                c.sort_order
         FROM scope_components c
         LEFT JOIN scope_component_translations ct
           ON ct.component_id = c.id AND ct.locale = $2
         WHERE c.catalog_id = $1
           AND c.session_id IS NULL
         ORDER BY c.sort_order ASC, name ASC`
      : `SELECT id, name, sort_order
         FROM scope_components
         WHERE catalog_id = $1
           AND session_id IS NULL
         ORDER BY sort_order ASC, name ASC`,
    useTranslation ? [catalogId, locale] : [catalogId]
  );
  const { rows: features } = await cloudSqlPool.query(
    useTranslation
      ? `SELECT f.id, f.component_id, f.kind,
                COALESCE(NULLIF(BTRIM(ft.name), ''), f.name) AS name,
                COALESCE(NULLIF(BTRIM(ft.description), ''), f.description) AS description,
                COALESCE(NULLIF(BTRIM(ft.coach_prompt), ''), f.coach_prompt) AS coach_prompt,
                f.default_prio, f.default_hours_pm, f.default_hours_spec,
                f.default_hours_ux, f.default_hours_be, f.default_hours_fe,
                f.default_tshirt, f.sort_order
         FROM scope_features f
         JOIN scope_components c ON c.id = f.component_id
         LEFT JOIN scope_feature_translations ft
           ON ft.feature_id = f.id AND ft.locale = $2
         WHERE c.catalog_id = $1
           AND f.session_id IS NULL
         ORDER BY c.sort_order ASC, f.sort_order ASC, name ASC`
      : `SELECT f.id, f.component_id, f.kind, f.name, f.description, f.coach_prompt,
                f.default_prio, f.default_hours_pm, f.default_hours_spec,
                f.default_hours_ux, f.default_hours_be, f.default_hours_fe,
                f.default_tshirt, f.sort_order
         FROM scope_features f
         JOIN scope_components c ON c.id = f.component_id
         WHERE c.catalog_id = $1
           AND f.session_id IS NULL
         ORDER BY c.sort_order ASC, f.sort_order ASC, f.name ASC`,
    useTranslation ? [catalogId, locale] : [catalogId]
  );

  const byComponent = new Map<string, ScopeCatalogFeature[]>();
  for (const row of features) {
    const feature: ScopeCatalogFeature = {
      id: String(row.id),
      component_id: String(row.component_id),
      kind: row.kind as ScopeFeatureKind,
      name: String(row.name),
      description: String(row.description ?? ""),
      coach_prompt: String(row.coach_prompt ?? ""),
      default_prio: row.default_prio as ScopePrio,
      default_hours_pm: Number(row.default_hours_pm ?? 0),
      default_hours_spec: Number(row.default_hours_spec ?? 0),
      default_hours_ux: Number(row.default_hours_ux ?? 0),
      default_hours_be: Number(row.default_hours_be ?? 0),
      default_hours_fe: Number(row.default_hours_fe ?? 0),
      default_tshirt: (row.default_tshirt as ScopeTshirtSize | null) ?? null,
      sort_order: Number(row.sort_order ?? 0),
    };
    const list = byComponent.get(feature.component_id) ?? [];
    list.push(feature);
    byComponent.set(feature.component_id, list);
  }

  return {
    id: String(catalog.id),
    key: String(catalog.key),
    name: String(catalog.name),
    description: String(catalog.description ?? ""),
    source_locale: sourceLocale,
    available_locales: availableLocales,
    edit_locale: locale,
    components: components.map((row) => {
      const id = String(row.id);
      return {
        id,
        name: String(row.name),
        sort_order: Number(row.sort_order ?? 0),
        features: byComponent.get(id) ?? [],
      };
    }),
  };
}

function slugifyCatalogKey(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return base || "catalog";
}

export async function createScopeCatalog(input: {
  name: string;
  description?: string;
  key?: string;
  sourceLocale?: TranslationLang;
}): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error("Catalog name is required");
  const description = (input.description ?? "").trim();
  const sourceLocale =
    input.sourceLocale && isTranslationLang(input.sourceLocale)
      ? input.sourceLocale
      : "en";
  let key = (input.key ?? slugifyCatalogKey(name)).trim().toLowerCase();
  if (!key) key = "catalog";

  // Ensure unique key when colliding with existing catalogs.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? key : `${key}_${attempt + 1}`;
    try {
      const { rows } = await cloudSqlPool.query<{ id: string }>(
        `INSERT INTO scope_catalogs (key, name, description, is_active, source_locale)
         VALUES ($1, $2, $3, true, $4)
         RETURNING id`,
        [candidate, name, description, sourceLocale]
      );
      const id = rows[0]?.id;
      if (!id) throw new Error("Failed to create catalog");
      return id;
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "";
      if (code !== "23505") throw error;
    }
  }
  throw new Error("Could not allocate a unique catalog key");
}

export async function updateScopeCatalogMeta(input: {
  catalogId: string;
  name?: string;
  description?: string;
  isActive?: boolean;
}): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  function add(column: string, value: unknown) {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  }
  if (input.name !== undefined) add("name", input.name.trim());
  if (input.description !== undefined)
    add("description", input.description.trim());
  if (input.isActive !== undefined) add("is_active", input.isActive);
  if (sets.length === 0) return;
  params.push(input.catalogId);
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE scope_catalogs SET ${sets.join(", ")} WHERE id = $${params.length}`,
    params
  );
  if (!rowCount) throw new Error("Catalog not found");
}

export async function createScopeComponent(input: {
  catalogId: string;
  name: string;
}): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error("Component name is required");
  const { rows: sort } = await cloudSqlPool.query<{ next: number }>(
    `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next
     FROM scope_components
     WHERE catalog_id = $1 AND session_id IS NULL`,
    [input.catalogId]
  );
  const { rows } = await cloudSqlPool.query<{ id: string }>(
    `INSERT INTO scope_components (catalog_id, name, sort_order, session_id)
     VALUES ($1, $2, $3, NULL)
     RETURNING id`,
    [input.catalogId, name, sort[0]?.next ?? 0]
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("Failed to create component");
  return id;
}

export async function updateScopeComponent(input: {
  componentId: string;
  name?: string;
  sortOrder?: number;
  /** When set and ≠ catalog source, name is written to translations. */
  locale?: TranslationLang;
}): Promise<void> {
  const { rows: meta } = await cloudSqlPool.query<{
    source_locale: string;
  }>(
    `SELECT cat.source_locale
     FROM scope_components c
     JOIN scope_catalogs cat ON cat.id = c.catalog_id
     WHERE c.id = $1 AND c.session_id IS NULL`,
    [input.componentId]
  );
  if (!meta[0]) throw new Error("Component not found");
  const sourceLocale = isTranslationLang(String(meta[0].source_locale))
    ? (meta[0].source_locale as TranslationLang)
    : "en";
  const locale =
    input.locale && isTranslationLang(input.locale)
      ? input.locale
      : sourceLocale;

  if (locale !== sourceLocale && input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("Component name is required");
    await cloudSqlPool.query(
      `INSERT INTO scope_component_translations (component_id, locale, name, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (component_id, locale)
       DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
      [input.componentId, locale, name]
    );
    return;
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  function add(column: string, value: unknown) {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  }
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("Component name is required");
    add("name", name);
  }
  if (input.sortOrder !== undefined) add("sort_order", input.sortOrder);
  if (sets.length === 0) return;
  params.push(input.componentId);
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE scope_components
     SET ${sets.join(", ")}
     WHERE id = $${params.length}
       AND session_id IS NULL`,
    params
  );
  if (!rowCount) throw new Error("Component not found");
}

export async function deleteScopeComponent(componentId: string): Promise<void> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM scope_components WHERE id = $1 AND session_id IS NULL`,
    [componentId]
  );
  if (!rowCount) throw new Error("Component not found");
}

export async function createScopeFeature(input: {
  componentId: string;
  name: string;
  kind?: ScopeFeatureKind;
}): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error("Feature name is required");
  const { rows: sort } = await cloudSqlPool.query<{ next: number }>(
    `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next
     FROM scope_features
     WHERE component_id = $1 AND session_id IS NULL`,
    [input.componentId]
  );
  const { rows } = await cloudSqlPool.query<{ id: string }>(
    `INSERT INTO scope_features (
       component_id, kind, name, sort_order, session_id
     ) VALUES ($1, $2, $3, $4, NULL)
     RETURNING id`,
    [input.componentId, input.kind ?? "story", name, sort[0]?.next ?? 0]
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("Failed to create feature");
  return id;
}

export async function updateScopeFeature(input: {
  featureId: string;
  /** When set and ≠ catalog source, name/description/coach go to translations. */
  locale?: TranslationLang;
  kind?: ScopeFeatureKind;
  name?: string;
  description?: string;
  coachPrompt?: string;
  defaultPrio?: ScopePrio;
  defaultHoursPm?: number;
  defaultHoursSpec?: number;
  defaultHoursUx?: number;
  defaultHoursBe?: number;
  defaultHoursFe?: number;
  defaultTshirt?: ScopeTshirtSize | null;
  sortOrder?: number;
}): Promise<void> {
  const { rows: existingRows } = await cloudSqlPool.query(
    `SELECT f.id, f.name, f.description, f.coach_prompt, cat.source_locale
     FROM scope_features f
     JOIN scope_components c ON c.id = f.component_id
     JOIN scope_catalogs cat ON cat.id = c.catalog_id
     WHERE f.id = $1 AND f.session_id IS NULL AND c.session_id IS NULL
     LIMIT 1`,
    [input.featureId]
  );
  const existing = existingRows[0];
  if (!existing) throw new Error("Feature not found");

  const sourceLocale = isTranslationLang(String(existing.source_locale))
    ? (existing.source_locale as TranslationLang)
    : "en";
  const editLocale =
    input.locale && isTranslationLang(input.locale)
      ? input.locale
      : sourceLocale;
  const editingTranslation = editLocale !== sourceLocale;

  const sets: string[] = [];
  const params: unknown[] = [];
  function add(column: string, value: unknown) {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  }
  if (input.kind !== undefined) add("kind", input.kind);
  if (!editingTranslation) {
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new Error("Feature name is required");
      add("name", name);
    }
    if (input.description !== undefined) add("description", input.description);
    if (input.coachPrompt !== undefined) add("coach_prompt", input.coachPrompt);
  }
  if (input.defaultPrio !== undefined) add("default_prio", input.defaultPrio);
  if (input.defaultHoursPm !== undefined)
    add("default_hours_pm", input.defaultHoursPm);
  if (input.defaultHoursSpec !== undefined)
    add("default_hours_spec", input.defaultHoursSpec);
  if (input.defaultHoursUx !== undefined)
    add("default_hours_ux", input.defaultHoursUx);
  if (input.defaultHoursBe !== undefined)
    add("default_hours_be", input.defaultHoursBe);
  if (input.defaultHoursFe !== undefined)
    add("default_hours_fe", input.defaultHoursFe);
  if (input.defaultTshirt !== undefined)
    add("default_tshirt", input.defaultTshirt);
  if (input.sortOrder !== undefined) add("sort_order", input.sortOrder);
  if (sets.length > 0) {
    params.push(input.featureId);
    const { rowCount } = await cloudSqlPool.query(
      `UPDATE scope_features
       SET ${sets.join(", ")}
       WHERE id = $${params.length}
         AND session_id IS NULL`,
      params
    );
    if (!rowCount) throw new Error("Feature not found");
  }

  if (
    editingTranslation &&
    (input.name !== undefined ||
      input.description !== undefined ||
      input.coachPrompt !== undefined)
  ) {
    const { rows: translationRows } = await cloudSqlPool.query(
      `SELECT name, description, coach_prompt
       FROM scope_feature_translations
       WHERE feature_id = $1 AND locale = $2
       LIMIT 1`,
      [input.featureId, editLocale]
    );
    const translation = translationRows[0];
    const name =
      input.name !== undefined
        ? input.name.trim()
        : String(translation?.name ?? existing.name ?? "").trim();
    if (!name) throw new Error("Feature name is required");
    const description =
      input.description !== undefined
        ? input.description
        : String(translation?.description ?? existing.description ?? "");
    const coachPrompt =
      input.coachPrompt !== undefined
        ? input.coachPrompt
        : String(translation?.coach_prompt ?? existing.coach_prompt ?? "");
    await cloudSqlPool.query(
      `INSERT INTO scope_feature_translations (
         feature_id, locale, name, description, coach_prompt, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (feature_id, locale) DO UPDATE
       SET name = EXCLUDED.name,
           description = EXCLUDED.description,
           coach_prompt = EXCLUDED.coach_prompt,
           updated_at = NOW()`,
      [input.featureId, editLocale, name, description, coachPrompt]
    );
  }
}

export async function deleteScopeFeature(featureId: string): Promise<void> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM scope_features WHERE id = $1 AND session_id IS NULL`,
    [featureId]
  );
  if (!rowCount) throw new Error("Feature not found");
}

export async function getActiveFastprisPriceList(): Promise<ScopePriceList | null> {
  const { rows } = await cloudSqlPool.query(
    `SELECT id, key, name, currency, includes_note, excludes_note
     FROM scope_price_lists
     WHERE key = 'rove_fastpris' AND is_active = true
     LIMIT 1`
  );
  const list = rows[0];
  if (!list) return null;
  const { rows: sizes } = await cloudSqlPool.query(
    `SELECT size, price, example
     FROM scope_price_list_sizes
     WHERE price_list_id = $1
     ORDER BY CASE size
       WHEN 'XS' THEN 1 WHEN 'S' THEN 2 WHEN 'M' THEN 3
       WHEN 'L' THEN 4 WHEN 'XL' THEN 5 ELSE 9 END`,
    [list.id]
  );
  return {
    id: String(list.id),
    key: String(list.key),
    name: String(list.name),
    currency: String(list.currency),
    includes_note: String(list.includes_note ?? ""),
    excludes_note: String(list.excludes_note ?? ""),
    sizes: sizes.map((row) => ({
      size: row.size as ScopeTshirtSize,
      price: Number(row.price),
      example: String(row.example ?? ""),
    })),
  };
}
