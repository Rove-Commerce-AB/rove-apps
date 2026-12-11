"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createScopeSessionAction } from "@/app/(app)/scope/actions";
import { Button, Panel } from "@/components/ui";
import type { ScopeCatalogListItem } from "@/lib/scope/catalogs";
import type { ScopeSessionListItem } from "@/lib/scope/sessions";
import {
  SCOPE_STATUS_LABELS,
  type ScopeEstimateMode,
} from "@/lib/scopeTypes";
import {
  TRANSLATION_LANG_LABELS,
  type TranslationLang,
} from "@/lib/translationLang";
import { ROUTES, scopeSessionHref } from "@/lib/routes";

type Props = {
  sessions: ScopeSessionListItem[];
  catalogs: ScopeCatalogListItem[];
};

const ghostInput =
  "w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] text-text-primary outline-none transition-colors placeholder:text-text-tertiary hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default";

const ghostSelect =
  "rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] text-text-secondary outline-none transition-colors hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default focus:text-text-primary";

export function ScopeSessionsClient({ sessions, catalogs }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [prospectName, setProspectName] = useState("");
  const [catalogId, setCatalogId] = useState(catalogs[0]?.id ?? "");
  const [estimateMode, setEstimateMode] =
    useState<ScopeEstimateMode>("tshirt");
  const selectedCatalog = useMemo(
    () => catalogs.find((c) => c.id === catalogId) ?? catalogs[0] ?? null,
    [catalogs, catalogId]
  );
  const catalogLocales = selectedCatalog?.available_locales?.length
    ? selectedCatalog.available_locales
    : (["en"] as TranslationLang[]);
  const [locale, setLocale] = useState<TranslationLang>(
    catalogLocales[0] ?? "en"
  );
  const [hubspotDealUrl, setHubspotDealUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(sessions.length === 0);

  function onCatalogChange(nextId: string) {
    setCatalogId(nextId);
    const next = catalogs.find((c) => c.id === nextId);
    const locales = next?.available_locales?.length
      ? next.available_locales
      : (["en"] as TranslationLang[]);
    setLocale(locales.includes(locale) ? locale : locales[0] ?? "en");
  }

  async function onCreate() {
    setError(null);
    if (!catalogId) {
      setError("Import the Litium catalog first.");
      return;
    }
    try {
      const result = await createScopeSessionAction({
        catalogId,
        title: title.trim() || `${prospectName.trim() || "Prospect"} scope`,
        prospectName: prospectName.trim(),
        estimateMode,
        locale,
        hubspotDealUrl: hubspotDealUrl.trim() || undefined,
      });
      startTransition(() => router.push(scopeSessionHref(result.id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create session");
    }
  }

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading-l font-semibold text-text-primary">
            Rove Scope
          </h1>
          <p className="mt-1 text-[13px] text-text-tertiary">
            Sales workshops · fixed price or hours · new sales only
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={ROUTES.scopeCatalogs}
            className="rounded-md px-2 py-1 text-[13px] text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
          >
            Catalogs
          </a>
          <Button
            size="sm"
            variant={showNew ? "secondary" : "primary"}
            onClick={() => setShowNew((v) => !v)}
          >
            {showNew ? "Cancel" : "New workshop"}
          </Button>
        </div>
      </div>

      {showNew ? (
        <Panel>
          <div className="flex flex-col gap-2 p-3">
            <input
              className={`${ghostInput} text-[15px] font-semibold`}
              value={prospectName}
              onChange={(e) => setProspectName(e.target.value)}
              placeholder="Prospect / deal name"
              autoFocus
            />
            <input
              className={ghostInput}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Session title (optional)"
            />
            <div className="flex flex-wrap items-center gap-1 px-0.5">
              <select
                className={ghostSelect}
                value={catalogId}
                onChange={(e) => onCatalogChange(e.target.value)}
              >
                {catalogs.length === 0 ? (
                  <option value="">No catalogs</option>
                ) : (
                  catalogs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
              <span className="text-text-tertiary">·</span>
              <select
                className={ghostSelect}
                value={locale}
                onChange={(e) => setLocale(e.target.value as TranslationLang)}
              >
                {catalogLocales.map((lang) => (
                  <option key={lang} value={lang}>
                    {TRANSLATION_LANG_LABELS[lang]}
                  </option>
                ))}
              </select>
              <span className="text-text-tertiary">·</span>
              <select
                className={ghostSelect}
                value={estimateMode}
                onChange={(e) =>
                  setEstimateMode(e.target.value as ScopeEstimateMode)
                }
              >
                <option value="tshirt">Fixed price</option>
                <option value="hours">Hours</option>
              </select>
            </div>
            <input
              className={ghostInput}
              value={hubspotDealUrl}
              onChange={(e) => setHubspotDealUrl(e.target.value)}
              placeholder="HubSpot deal URL (optional)"
            />
            {error ? (
              <p className="px-1.5 text-[13px] text-danger">{error}</p>
            ) : null}
            <div className="flex items-center gap-2 px-0.5 pt-1">
              <Button
                size="sm"
                disabled={pending || !catalogId}
                onClick={() => void onCreate()}
              >
                Start workshop
              </Button>
              {catalogs.length === 0 ? (
                <a
                  href={ROUTES.scopeCatalogs}
                  className="text-[13px] text-text-link hover:underline"
                >
                  Seed Litium catalog
                </a>
              ) : null}
            </div>
          </div>
        </Panel>
      ) : null}

      <div className="flex flex-col">
        {sessions.length === 0 ? (
          <p className="px-1.5 py-6 text-[13px] text-text-tertiary">
            No sessions yet. Start a workshop above.
          </p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {sessions.map((s) => (
              <li key={s.id}>
                <a
                  href={scopeSessionHref(s.id)}
                  className="group flex items-baseline justify-between gap-3 rounded-md px-1.5 py-2.5 hover:bg-surface-subtle"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-text-primary group-hover:text-text-link">
                      {s.title}
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-text-tertiary">
                      {[
                        s.prospect_name || null,
                        TRANSLATION_LANG_LABELS[s.locale],
                        s.estimate_mode === "tshirt" ? "Fixed price" : "Hours",
                        SCOPE_STATUS_LABELS[s.status],
                        s.catalog_name,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <time className="shrink-0 text-[11px] tabular-nums text-text-tertiary">
                    {new Date(s.updated_at).toLocaleString("sv-SE", {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
