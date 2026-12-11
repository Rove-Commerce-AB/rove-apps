"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createScopeComponentAction,
  createScopeFeatureAction,
  deleteScopeComponentAction,
  deleteScopeFeatureAction,
  translateScopeCatalogAction,
  updateScopeCatalogMetaAction,
  updateScopeComponentAction,
  updateScopeFeatureAction,
} from "@/app/(app)/scope/actions";
import { Button, Panel } from "@/components/ui";
import type {
  ScopeCatalogComponent,
  ScopeCatalogFeature,
} from "@/lib/scope/catalogs";
import {
  SCOPE_PRIO_LABELS,
  SCOPE_PRIOS,
  SCOPE_TSHIRT_SIZES,
  type ScopePrio,
  type ScopeTshirtSize,
} from "@/lib/scopeTypes";
import {
  TRANSLATION_LANG_LABELS,
  TRANSLATION_LANGS,
  type TranslationLang,
} from "@/lib/translationLang";
import { ROUTES, scopeCatalogHref } from "@/lib/routes";

type CatalogMeta = {
  id: string;
  key: string;
  name: string;
  description: string;
  source_locale: TranslationLang;
  available_locales: TranslationLang[];
  edit_locale: TranslationLang;
};

type Props = {
  catalog: CatalogMeta;
  initialComponents: ScopeCatalogComponent[];
};

const ghostInput =
  "w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-text-primary outline-none transition-colors hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default";

const ghostSelect =
  "rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[12px] text-text-secondary outline-none transition-colors hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default focus:text-text-primary";

const HOUR_FIELDS = [
  ["PM", "defaultHoursPm", "default_hours_pm"],
  ["Spec", "defaultHoursSpec", "default_hours_spec"],
  ["UX", "defaultHoursUx", "default_hours_ux"],
  ["BE", "defaultHoursBe", "default_hours_be"],
  ["FE", "defaultHoursFe", "default_hours_fe"],
] as const;

export function ScopeCatalogEditorClient({
  catalog,
  initialComponents,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [translating, startTranslate] = useTransition();
  const [components, setComponents] = useState(initialComponents);
  const [name, setName] = useState(catalog.name);
  const [description, setDescription] = useState(catalog.description);
  const [savedName, setSavedName] = useState(catalog.name);
  const [savedDescription, setSavedDescription] = useState(
    catalog.description
  );
  const [availableLocales, setAvailableLocales] = useState(
    catalog.available_locales
  );
  const [editLocale, setEditLocale] = useState(catalog.edit_locale);
  const [componentId, setComponentId] = useState(
    initialComponents[0]?.id ?? ""
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [newComponentName, setNewComponentName] = useState("");
  const [newFeatureName, setNewFeatureName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [translateFlash, setTranslateFlash] = useState<string | null>(null);

  const translateTargets = TRANSLATION_LANGS.filter(
    (lang) => lang !== catalog.source_locale
  );
  const editingTranslation = editLocale !== catalog.source_locale;

  useEffect(() => {
    setComponents(initialComponents);
    setAvailableLocales(catalog.available_locales);
    setEditLocale(catalog.edit_locale);
    setComponentId((prev) =>
      initialComponents.some((c) => c.id === prev)
        ? prev
        : (initialComponents[0]?.id ?? "")
    );
  }, [initialComponents, catalog.available_locales, catalog.edit_locale]);

  const active = useMemo(
    () => components.find((c) => c.id === componentId) ?? null,
    [components, componentId]
  );

  function refresh() {
    startTransition(() => router.refresh());
  }

  function flashSaved() {
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1200);
  }

  function catalogHrefForLocale(lang: TranslationLang) {
    const base = scopeCatalogHref(catalog.id);
    return lang === catalog.source_locale ? base : `${base}?lang=${lang}`;
  }

  function onEditLocaleChange(lang: TranslationLang) {
    if (lang === editLocale) return;
    setEditLocale(lang);
    setExpandedId(null);
    startTransition(() => {
      router.push(catalogHrefForLocale(lang));
    });
  }

  function onTranslateCatalog(targetLang: TranslationLang) {
    setError(null);
    setTranslateFlash(null);
    startTranslate(() => {
      void translateScopeCatalogAction({
        catalogId: catalog.id,
        targetLang,
      })
        .then((result) => {
          setAvailableLocales((prev) =>
            prev.includes(targetLang) ? prev : [...prev, targetLang]
          );
          setTranslateFlash(
            `Translated ${result.features} issues → ${TRANSLATION_LANG_LABELS[targetLang]}`
          );
          window.setTimeout(() => setTranslateFlash(null), 4000);
          startTransition(() => {
            router.push(catalogHrefForLocale(targetLang));
          });
        })
        .catch((e) => {
          setError(
            e instanceof Error ? e.message : "Could not translate catalog"
          );
        });
    });
  }

  async function saveCatalogMeta(patch: {
    name?: string;
    description?: string;
  }) {
    const nextName = patch.name ?? name;
    const nextDescription = patch.description ?? description;
    setError(null);
    try {
      await updateScopeCatalogMetaAction({
        catalogId: catalog.id,
        name: nextName,
        description: nextDescription,
      });
      setSavedName(nextName);
      setSavedDescription(nextDescription);
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save catalog");
    }
  }

  async function addComponent() {
    if (editingTranslation) return;
    setError(null);
    const trimmed = newComponentName.trim();
    if (!trimmed) return;
    try {
      const { id } = await createScopeComponentAction({
        catalogId: catalog.id,
        name: trimmed,
      });
      setComponents((prev) => [
        ...prev,
        { id, name: trimmed, sort_order: prev.length, features: [] },
      ]);
      setComponentId(id);
      setNewComponentName("");
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add component");
    }
  }

  async function renameComponent(id: string, nextName: string) {
    setError(null);
    setComponents((prev) =>
      prev.map((c) => (c.id === id ? { ...c, name: nextName } : c))
    );
    try {
      await updateScopeComponentAction({
        catalogId: catalog.id,
        componentId: id,
        name: nextName,
        locale: editLocale,
      });
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename component");
    }
  }

  async function removeComponent(id: string) {
    if (editingTranslation) return;
    if (
      !window.confirm(
        "Delete this component and all its issues from the catalog?"
      )
    ) {
      return;
    }
    setError(null);
    try {
      await deleteScopeComponentAction({
        catalogId: catalog.id,
        componentId: id,
      });
      setComponents((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (componentId === id) setComponentId(next[0]?.id ?? "");
        return next;
      });
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete component");
    }
  }

  async function addFeature() {
    if (!active || editingTranslation) return;
    setError(null);
    const trimmed = newFeatureName.trim();
    if (!trimmed) return;
    try {
      const { id } = await createScopeFeatureAction({
        catalogId: catalog.id,
        componentId: active.id,
        name: trimmed,
      });
      const feature: ScopeCatalogFeature = {
        id,
        component_id: active.id,
        kind: "story" as const,
        name: trimmed,
        description: "",
        coach_prompt: "",
        default_prio: "must",
        default_hours_pm: 0,
        default_hours_spec: 0,
        default_hours_ux: 0,
        default_hours_be: 0,
        default_hours_fe: 0,
        default_tshirt: null,
        sort_order: active.features.length,
      };
      setComponents((prev) =>
        prev.map((c) =>
          c.id === active.id
            ? { ...c, features: [...c.features, feature] }
            : c
        )
      );
      setNewFeatureName("");
      setExpandedId(id);
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add issue");
    }
  }

  function patchLocal(
    featureId: string,
    patch: Partial<ScopeCatalogFeature>
  ) {
    setComponents((prev) =>
      prev.map((c) =>
        c.id !== componentId
          ? c
          : {
              ...c,
              features: c.features.map((f) =>
                f.id === featureId ? { ...f, ...patch } : f
              ),
            }
      )
    );
  }

  async function saveFeature(
    featureId: string,
    patch: Parameters<typeof updateScopeFeatureAction>[0]
  ) {
    setError(null);
    try {
      await updateScopeFeatureAction({
        ...patch,
        catalogId: catalog.id,
        featureId,
        locale: editLocale,
      });
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save issue");
    }
  }

  async function removeFeature(featureId: string) {
    if (editingTranslation) return;
    if (!window.confirm("Delete this issue from the catalog?")) return;
    setError(null);
    try {
      await deleteScopeFeatureAction({
        catalogId: catalog.id,
        featureId,
      });
      setComponents((prev) =>
        prev.map((c) =>
          c.id !== componentId
            ? c
            : {
                ...c,
                features: c.features.filter((f) => f.id !== featureId),
              }
        )
      );
      if (expandedId === featureId) setExpandedId(null);
      flashSaved();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete issue");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <input
            className={`${ghostInput} -ml-1.5 text-heading-l font-semibold`}
            value={name}
            disabled={pending || editingTranslation}
            aria-label="Catalog name"
            onChange={(e) => setName(e.target.value)}
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (!next) {
                setName(savedName);
                return;
              }
              if (next === savedName) return;
              void saveCatalogMeta({ name: next });
            }}
          />
          <input
            className={`${ghostInput} -ml-1.5 mt-0.5 text-[13px] text-text-secondary placeholder:text-text-tertiary`}
            value={description}
            disabled={pending || editingTranslation}
            placeholder="Catalog description…"
            aria-label="Catalog description"
            onChange={(e) => setDescription(e.target.value)}
            onBlur={(e) => {
              if (e.target.value === savedDescription) return;
              void saveCatalogMeta({ description: e.target.value });
            }}
          />
          <p className="mt-1 px-1.5 text-[11px] text-text-tertiary">
            key {catalog.key} · source{" "}
            {TRANSLATION_LANG_LABELS[catalog.source_locale]} · editing{" "}
            {TRANSLATION_LANG_LABELS[editLocale]}
            {editingTranslation
              ? " (component & issue text only)"
              : ""}{" "}
            · changes apply to new workshops
            {savedFlash ? (
              <span className="ml-2 text-status-success">Saved</span>
            ) : null}
            {translateFlash ? (
              <span className="ml-2 text-status-success">{translateFlash}</span>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 pt-1">
          {availableLocales.length > 1 ? (
            <label className="flex items-center gap-1.5 text-[12px] text-text-secondary">
              Language
              <select
                className={ghostSelect}
                value={editLocale}
                disabled={pending || translating}
                aria-label="Edit language"
                onChange={(e) =>
                  onEditLocaleChange(e.target.value as TranslationLang)
                }
              >
                {availableLocales.map((lang) => (
                  <option key={lang} value={lang}>
                    {TRANSLATION_LANG_LABELS[lang]}
                    {lang === catalog.source_locale ? " (source)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {translateTargets.map((lang) => (
            <Button
              key={lang}
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending || translating}
              onClick={() => onTranslateCatalog(lang)}
            >
              {translating
                ? "Translating…"
                : availableLocales.includes(lang)
                  ? `Re-translate ${TRANSLATION_LANG_LABELS[lang]}`
                  : `Translate to ${TRANSLATION_LANG_LABELS[lang]}`}
            </Button>
          ))}
          <a
            href={ROUTES.scope}
            className="text-[13px] text-text-secondary hover:text-text-link"
          >
            Sessions
          </a>
          <a
            href={ROUTES.scopeCatalogs}
            className="text-[13px] text-text-secondary hover:text-text-link"
          >
            All catalogs
          </a>
        </div>
      </div>

      {error ? (
        <p className="px-1.5 text-sm text-danger">{error}</p>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[260px_minmax(0,1fr)]">
        <Panel>
          <div className="flex max-h-[calc(100vh-12rem)] flex-col">
            <nav className="flex-1 overflow-auto p-1.5">
              {components.map((c) => {
                const selected = c.id === componentId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`mb-0.5 w-full rounded-md px-2 py-1.5 text-left text-[13px] ${
                      selected
                        ? "bg-accent-primary-subtle text-text-primary"
                        : "text-text-secondary hover:bg-surface-subtle"
                    }`}
                    onClick={() => {
                      setComponentId(c.id);
                      setExpandedId(null);
                    }}
                  >
                    <div className="truncate font-medium leading-snug">
                      {c.name}
                    </div>
                    <div className="text-[11px] leading-tight text-text-tertiary">
                      {c.features.length}
                    </div>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-border-subtle p-1.5">
              {editingTranslation ? (
                <p className="px-1.5 py-1 text-[11px] text-text-tertiary">
                  Switch to{" "}
                  {TRANSLATION_LANG_LABELS[catalog.source_locale]} to add
                  components.
                </p>
              ) : (
                <input
                  className={`${ghostInput} text-[13px] placeholder:text-text-tertiary`}
                  placeholder="New component…"
                  value={newComponentName}
                  disabled={pending}
                  onChange={(e) => setNewComponentName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void addComponent();
                  }}
                  onBlur={() => {
                    if (newComponentName.trim()) void addComponent();
                  }}
                />
              )}
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="flex flex-col">
            <div className="group/header flex items-center gap-2 border-b border-border-subtle px-3 py-2">
              {active ? (
                <>
                  <input
                    className={`${ghostInput} min-w-0 flex-1 text-[15px] font-semibold`}
                    defaultValue={active.name}
                    key={`comp-name-${active.id}-${editLocale}`}
                    disabled={pending}
                    aria-label="Component name"
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (!next || next === active.name) return;
                      void renameComponent(active.id, next);
                    }}
                  />
                  {!editingTranslation ? (
                    <button
                      type="button"
                      className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-text-tertiary opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover/header:opacity-100 focus-visible:opacity-100"
                      disabled={pending}
                      onClick={() => void removeComponent(active.id)}
                    >
                      Delete
                    </button>
                  ) : null}
                </>
              ) : (
                <h2 className="px-1.5 text-[15px] font-semibold text-text-primary">
                  Select a component
                </h2>
              )}
            </div>

            {!active ? (
              <p className="px-4 py-8 text-sm text-text-secondary">
                Add or select a component to edit issues.
              </p>
            ) : (
              <div className="max-h-[calc(100vh-14rem)] overflow-auto">
                <ul className="divide-y divide-border-subtle">
                  {active.features.map((row) => {
                    const expanded = expandedId === row.id;
                    const hoursTotal =
                      row.default_hours_pm +
                      row.default_hours_spec +
                      row.default_hours_ux +
                      row.default_hours_be +
                      row.default_hours_fe;
                    return (
                      <li
                        key={`${row.id}-${editLocale}`}
                        className="group/row px-2 py-1.5 hover:bg-surface-subtle/60"
                      >
                        <div className="flex items-start gap-1">
                          <div className="min-w-0 flex-1">
                            <input
                              className={`${ghostInput} text-[13px] font-medium`}
                              defaultValue={row.name}
                              key={`${row.id}-name-${editLocale}`}
                              disabled={pending}
                              onBlur={(e) => {
                                const next = e.target.value.trim();
                                if (!next || next === row.name) return;
                                patchLocal(row.id, { name: next });
                                void saveFeature(row.id, {
                                  catalogId: catalog.id,
                                  featureId: row.id,
                                  name: next,
                                });
                              }}
                            />
                            <textarea
                              className={`${ghostInput} mt-0.5 min-h-[1.5rem] resize-none text-[12px] leading-snug text-text-tertiary placeholder:text-text-tertiary/70`}
                              defaultValue={row.coach_prompt}
                              key={`${row.id}-coach-${editLocale}`}
                              rows={1}
                              disabled={pending}
                              placeholder="Coach question…"
                              onBlur={(e) => {
                                if (e.target.value === row.coach_prompt) return;
                                patchLocal(row.id, {
                                  coach_prompt: e.target.value,
                                });
                                void saveFeature(row.id, {
                                  catalogId: catalog.id,
                                  featureId: row.id,
                                  coachPrompt: e.target.value,
                                });
                              }}
                              onInput={(e) => {
                                const el = e.currentTarget;
                                el.style.height = "auto";
                                el.style.height = `${el.scrollHeight}px`;
                              }}
                              ref={(el) => {
                                if (!el) return;
                                el.style.height = "auto";
                                el.style.height = `${el.scrollHeight}px`;
                              }}
                            />
                            <div className="mt-0.5 flex items-center gap-2 px-1.5">
                              <button
                                type="button"
                                className="text-[11px] text-text-tertiary hover:text-text-link"
                                onClick={() =>
                                  setExpandedId(expanded ? null : row.id)
                                }
                              >
                                {expanded
                                  ? "Hide details"
                                  : hoursTotal > 0
                                    ? `Details · ${hoursTotal}h`
                                    : "Details"}
                              </button>
                            </div>
                            {expanded ? (
                              <div className="mt-1.5 space-y-2 rounded-md bg-surface-subtle/80 px-2 py-2">
                                <textarea
                                  className={`${ghostInput} min-h-[48px] resize-y text-[12px] text-text-secondary placeholder:text-text-tertiary`}
                                  defaultValue={row.description}
                                  key={`${row.id}-desc-${editLocale}`}
                                  disabled={pending}
                                  placeholder="Description…"
                                  onBlur={(e) => {
                                    if (e.target.value === row.description)
                                      return;
                                    patchLocal(row.id, {
                                      description: e.target.value,
                                    });
                                    void saveFeature(row.id, {
                                      catalogId: catalog.id,
                                      featureId: row.id,
                                      description: e.target.value,
                                    });
                                  }}
                                />
                                {!editingTranslation ? (
                                  <div className="flex flex-wrap gap-2">
                                    {HOUR_FIELDS.map(
                                      ([label, actionKey, localKey]) => {
                                        const value = row[localKey];
                                        return (
                                          <label
                                            key={actionKey}
                                            className="flex items-center gap-1 text-[11px] text-text-tertiary"
                                          >
                                            {label}
                                            <input
                                              type="number"
                                              min={0}
                                              step={0.5}
                                              className={`${ghostSelect} w-12 text-right tabular-nums`}
                                              defaultValue={value}
                                              disabled={pending}
                                              onBlur={(e) => {
                                                const n = Number(
                                                  e.target.value
                                                );
                                                if (
                                                  Number.isNaN(n) ||
                                                  n === value
                                                )
                                                  return;
                                                patchLocal(row.id, {
                                                  [localKey]: n,
                                                } as Partial<ScopeCatalogFeature>);
                                                void saveFeature(row.id, {
                                                  catalogId: catalog.id,
                                                  featureId: row.id,
                                                  [actionKey]: n,
                                                });
                                              }}
                                            />
                                          </label>
                                        );
                                      }
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                            {!editingTranslation ? (
                              <>
                                <select
                                  className={ghostSelect}
                                  value={row.default_prio}
                                  disabled={pending}
                                  aria-label="Default priority"
                                  onChange={(e) => {
                                    const defaultPrio = e.target
                                      .value as ScopePrio;
                                    patchLocal(row.id, {
                                      default_prio: defaultPrio,
                                    });
                                    void saveFeature(row.id, {
                                      catalogId: catalog.id,
                                      featureId: row.id,
                                      defaultPrio,
                                    });
                                  }}
                                >
                                  {SCOPE_PRIOS.map((prio) => (
                                    <option key={prio} value={prio}>
                                      {SCOPE_PRIO_LABELS[prio]}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className={ghostSelect}
                                  value={row.default_tshirt ?? ""}
                                  disabled={pending}
                                  aria-label="Default size"
                                  onChange={(e) => {
                                    const defaultTshirt = (e.target.value ||
                                      null) as ScopeTshirtSize | null;
                                    patchLocal(row.id, {
                                      default_tshirt: defaultTshirt,
                                    });
                                    void saveFeature(row.id, {
                                      catalogId: catalog.id,
                                      featureId: row.id,
                                      defaultTshirt,
                                    });
                                  }}
                                >
                                  <option value="">Size</option>
                                  {SCOPE_TSHIRT_SIZES.map((size) => (
                                    <option key={size} value={size}>
                                      {size}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="rounded px-1 py-0.5 text-[11px] text-text-tertiary opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover/row:opacity-100 focus-visible:opacity-100"
                                  disabled={pending}
                                  onClick={() => void removeFeature(row.id)}
                                >
                                  ×
                                </button>
                              </>
                            ) : (
                              <span className="px-1 text-[11px] text-text-tertiary">
                                {SCOPE_PRIO_LABELS[row.default_prio]}
                                {row.default_tshirt
                                  ? ` · ${row.default_tshirt}`
                                  : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-t border-border-subtle px-2 py-1.5">
                  {editingTranslation ? (
                    <p className="px-1.5 py-1 text-[11px] text-text-tertiary">
                      Switch to{" "}
                      {TRANSLATION_LANG_LABELS[catalog.source_locale]} to add
                      issues.
                    </p>
                  ) : (
                    <input
                      className={`${ghostInput} text-[13px] text-text-secondary placeholder:text-text-tertiary`}
                      placeholder="+ New issue"
                      value={newFeatureName}
                      disabled={pending}
                      onChange={(e) => setNewFeatureName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void addFeature();
                      }}
                      onBlur={() => {
                        if (newFeatureName.trim()) void addFeature();
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
