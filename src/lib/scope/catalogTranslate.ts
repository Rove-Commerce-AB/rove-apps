import "server-only";

import { cloudSqlPool, withCloudSqlTransaction } from "@/lib/cloudSqlPool";
import { googleTranslateTexts } from "@/lib/googleTranslate";
import {
  isTranslationLang,
  type TranslationLang,
} from "@/lib/translationLang";

export type TranslateCatalogResult = {
  targetLang: TranslationLang;
  components: number;
  features: number;
};

/**
 * Translate catalog source strings into `targetLang` and upsert translation rows.
 * Source columns on components/features are left unchanged.
 */
export async function translateScopeCatalog(input: {
  catalogId: string;
  targetLang: TranslationLang;
}): Promise<TranslateCatalogResult> {
  if (!isTranslationLang(input.targetLang)) {
    throw new Error("Invalid target language");
  }

  const { rows: catalogs } = await cloudSqlPool.query<{
    source_locale: string;
  }>(`SELECT source_locale FROM scope_catalogs WHERE id = $1`, [
    input.catalogId,
  ]);
  const sourceLocale = catalogs[0]?.source_locale;
  if (!sourceLocale) throw new Error("Catalog not found");
  if (sourceLocale === input.targetLang) {
    throw new Error("Catalog is already in that language");
  }

  const { rows: components } = await cloudSqlPool.query<{
    id: string;
    name: string;
  }>(
    `SELECT id, name
     FROM scope_components
     WHERE catalog_id = $1
       AND session_id IS NULL
     ORDER BY sort_order ASC, name ASC`,
    [input.catalogId]
  );

  const { rows: features } = await cloudSqlPool.query<{
    id: string;
    name: string;
    description: string;
    coach_prompt: string;
  }>(
    `SELECT f.id, f.name, f.description, f.coach_prompt
     FROM scope_features f
     JOIN scope_components c ON c.id = f.component_id
     WHERE c.catalog_id = $1
       AND f.session_id IS NULL
       AND c.session_id IS NULL
     ORDER BY c.sort_order ASC, f.sort_order ASC, f.name ASC`,
    [input.catalogId]
  );

  const componentNames = await googleTranslateTexts({
    texts: components.map((c) => c.name),
    targetLang: input.targetLang,
  });
  const featureNames = await googleTranslateTexts({
    texts: features.map((f) => f.name),
    targetLang: input.targetLang,
  });
  const featureDescriptions = await googleTranslateTexts({
    texts: features.map((f) => f.description ?? ""),
    targetLang: input.targetLang,
  });
  const featureCoaches = await googleTranslateTexts({
    texts: features.map((f) => f.coach_prompt ?? ""),
    targetLang: input.targetLang,
  });

  await withCloudSqlTransaction(
    "scope-translate-catalog",
    async (client) => {
      for (let i = 0; i < components.length; i++) {
        await client.query(
          `INSERT INTO scope_component_translations (component_id, locale, name, updated_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (component_id, locale)
           DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
          [components[i].id, input.targetLang, componentNames[i]]
        );
      }
      for (let i = 0; i < features.length; i++) {
        await client.query(
          `INSERT INTO scope_feature_translations (
             feature_id, locale, name, description, coach_prompt, updated_at
           ) VALUES ($1, $2, $3, $4, $5, now())
           ON CONFLICT (feature_id, locale)
           DO UPDATE SET
             name = EXCLUDED.name,
             description = EXCLUDED.description,
             coach_prompt = EXCLUDED.coach_prompt,
             updated_at = now()`,
          [
            features[i].id,
            input.targetLang,
            featureNames[i],
            featureDescriptions[i],
            featureCoaches[i],
          ]
        );
      }
    }
  );

  return {
    targetLang: input.targetLang,
    components: components.length,
    features: features.length,
  };
}

export async function listScopeCatalogLocales(
  catalogId: string
): Promise<{
  sourceLocale: TranslationLang;
  availableLocales: TranslationLang[];
}> {
  const { rows } = await cloudSqlPool.query<{ source_locale: string }>(
    `SELECT source_locale FROM scope_catalogs WHERE id = $1`,
    [catalogId]
  );
  const source = rows[0]?.source_locale;
  if (!source || !isTranslationLang(source)) {
    throw new Error("Catalog not found");
  }

  const { rows: featureLocales } = await cloudSqlPool.query<{ locale: string }>(
    `SELECT DISTINCT ft.locale
     FROM scope_feature_translations ft
     JOIN scope_features f ON f.id = ft.feature_id
     JOIN scope_components c ON c.id = f.component_id
     WHERE c.catalog_id = $1
       AND f.session_id IS NULL
       AND c.session_id IS NULL`,
    [catalogId]
  );
  const { rows: componentLocales } = await cloudSqlPool.query<{
    locale: string;
  }>(
    `SELECT DISTINCT ct.locale
     FROM scope_component_translations ct
     JOIN scope_components c ON c.id = ct.component_id
     WHERE c.catalog_id = $1
       AND c.session_id IS NULL`,
    [catalogId]
  );

  const set = new Set<TranslationLang>([source]);
  for (const row of [...featureLocales, ...componentLocales]) {
    if (isTranslationLang(row.locale)) set.add(row.locale);
  }
  const order: TranslationLang[] = ["en", "sv", "pl"];
  return {
    sourceLocale: source,
    availableLocales: order.filter((l) => set.has(l)),
  };
}
