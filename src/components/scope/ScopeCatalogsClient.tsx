"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createScopeCatalogAction } from "@/app/(app)/scope/actions";
import { Button, Panel } from "@/components/ui";
import type { ScopeCatalogListItem } from "@/lib/scope/catalogs";
import {
  TRANSLATION_LANG_LABELS,
  TRANSLATION_LANGS,
  type TranslationLang,
} from "@/lib/translationLang";
import { ROUTES, scopeCatalogHref } from "@/lib/routes";

type Props = { catalogs: ScopeCatalogListItem[] };

const ghostInput =
  "w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] text-text-primary outline-none transition-colors placeholder:text-text-tertiary hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default";

const ghostSelect =
  "rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] text-text-secondary outline-none transition-colors hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default focus:text-text-primary";

export function ScopeCatalogsClient({ catalogs }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [showNew, setShowNew] = useState(catalogs.length === 0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceLocale, setSourceLocale] = useState<TranslationLang>("en");
  const [error, setError] = useState<string | null>(null);

  async function onCreate() {
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name is required.");
      return;
    }
    try {
      const { id } = await createScopeCatalogAction({
        name: trimmed,
        description: description.trim() || undefined,
        sourceLocale,
      });
      startTransition(() => router.push(scopeCatalogHref(id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create catalog");
    }
  }

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading-l font-semibold text-text-primary">
            Catalogs
          </h1>
          <p className="mt-1 text-[13px] text-text-tertiary">
            Templates for workshops · components, issues, coach questions
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={ROUTES.scope}
            className="rounded-md px-2 py-1 text-[13px] text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
          >
            Sessions
          </a>
          <Button
            size="sm"
            variant={showNew ? "secondary" : "primary"}
            onClick={() => setShowNew((v) => !v)}
          >
            {showNew ? "Cancel" : "New catalog"}
          </Button>
        </div>
      </div>

      {showNew ? (
        <Panel>
          <div className="flex flex-col gap-2 p-3">
            <input
              className={`${ghostInput} text-[15px] font-semibold`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Catalog name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") void onCreate();
              }}
            />
            <input
              className={ghostInput}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description (optional)"
            />
            <div className="flex flex-wrap items-center gap-1 px-0.5">
              <span className="text-[12px] text-text-tertiary">Language</span>
              <select
                className={ghostSelect}
                value={sourceLocale}
                onChange={(e) =>
                  setSourceLocale(e.target.value as TranslationLang)
                }
              >
                {TRANSLATION_LANGS.map((lang) => (
                  <option key={lang} value={lang}>
                    {TRANSLATION_LANG_LABELS[lang]}
                  </option>
                ))}
              </select>
            </div>
            {error ? (
              <p className="px-1.5 text-[13px] text-danger">{error}</p>
            ) : null}
            <div className="px-0.5 pt-1">
              <Button
                size="sm"
                disabled={pending || !name.trim()}
                onClick={() => void onCreate()}
              >
                Create catalog
              </Button>
            </div>
          </div>
        </Panel>
      ) : null}

      <div className="flex flex-col">
        {catalogs.length === 0 ? (
          <p className="px-1.5 py-6 text-[13px] text-text-tertiary">
            No catalogs yet. Create one above.
          </p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {catalogs.map((c) => (
              <li key={c.id}>
                <a
                  href={scopeCatalogHref(c.id)}
                  className="group flex items-baseline justify-between gap-3 rounded-md px-1.5 py-2.5 hover:bg-surface-subtle"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-text-primary group-hover:text-text-link">
                      {c.name}
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-text-tertiary">
                      {[
                        c.key,
                        `${c.component_count} components`,
                        `${c.feature_count} ${c.feature_count === 1 ? "issue" : "issues"}`,
                        c.available_locales
                          .map((l) => TRANSLATION_LANG_LABELS[l])
                          .join("/"),
                        c.is_active ? "Active" : "Inactive",
                        c.description || null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
