"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { MoreHorizontal, Plus } from "lucide-react";
import {
  createRadarAudienceAction,
  deleteRadarAudienceAction,
  setRadarAudienceStatusAction,
  updateRadarAudienceAction,
} from "@/app/(app)/radar/actions";
import {
  Badge,
  Button,
  CheckboxList,
  ConfirmModal,
  Dialog,
  EmptyState,
  ModalTextInput,
  PageHeader,
} from "@/components/ui";
import {
  formatOmsattningsklassOption,
  SCB_OMSATTNINGSKLASSER,
} from "@/lib/radar/scb/omsattningsklasser";
import {
  formatSniSectionLabel,
  SNI_SECTIONS,
  SWEDEN_COUNTIES,
} from "@/lib/radar/sniSections";
import type { RadarAudience } from "@/lib/radar/types";

type Props = {
  audiences: RadarAudience[];
  /** When true, skip page header (used under Radar Settings). */
  hideHeader?: boolean;
  /** Called after create/update/delete so a parent drawer can reload. */
  onChanged?: () => void;
};

type FormState = {
  name: string;
  sniPrefixes: string[];
  counties: string[];
  omsKlCodes: string[];
};

const emptyForm: FormState = {
  name: "",
  sniPrefixes: [],
  counties: [],
  omsKlCodes: [],
};

const ALL_COUNTY_VALUES = SWEDEN_COUNTIES as readonly string[];
const ALL_OMS_KL_VALUES = SCB_OMSATTNINGSKLASSER.map((row) => String(row.kod));

/** Empty or every option selected → Any (stored/shown as empty). */
function normalizeAnySelection(
  selected: string[],
  allValues: readonly string[]
): string[] {
  if (selected.length === 0) return [];
  if (
    selected.length === allValues.length &&
    allValues.every((value) => selected.includes(value))
  ) {
    return [];
  }
  return selected;
}

function formFromAudience(audience: RadarAudience): FormState {
  return {
    name: audience.name,
    sniPrefixes: [...audience.sni_prefixes],
    counties: normalizeAnySelection([...audience.counties], ALL_COUNTY_VALUES),
    omsKlCodes: normalizeAnySelection(
      audience.oms_kl_codes.map((c) => String(c)),
      ALL_OMS_KL_VALUES
    ),
  };
}

function formatOmsKlSummary(codes: number[]): string {
  const normalized = normalizeAnySelection(
    codes.map((kod) => String(kod)),
    ALL_OMS_KL_VALUES
  );
  if (normalized.length === 0) return "Any";
  return normalized.join(", ");
}

function formatCountiesSummary(counties: string[]): string {
  const normalized = normalizeAnySelection(counties, ALL_COUNTY_VALUES);
  return normalized.length === 0 ? "Any" : normalized.join(", ");
}

export function RadarAudiencesClient({
  audiences,
  hideHeader = false,
  onChanged,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<RadarAudience | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RadarAudience | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [menuForId, setMenuForId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(
    null
  );

  const sniOptions = useMemo(
    () =>
      SNI_SECTIONS.map((section) => ({
        value: section.code,
        label: formatSniSectionLabel(section),
      })),
    []
  );

  const countyOptions = useMemo(
    () => SWEDEN_COUNTIES.map((county) => ({ value: county, label: county })),
    []
  );

  const omsOptions = useMemo(
    () =>
      SCB_OMSATTNINGSKLASSER.map((row) => ({
        value: String(row.kod),
        label: formatOmsattningsklassOption(row.kod),
      })),
    []
  );

  useEffect(() => {
    if (editing == null) return;
    setError(null);
    if (editing === "new") {
      setForm(emptyForm);
      return;
    }
    setForm(formFromAudience(editing));
  }, [editing]);

  useEffect(() => {
    if (!menuForId) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Element | null;
      if (t?.closest?.("[data-audience-menu]")) return;
      setMenuForId(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuForId(null);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuForId]);

  function refresh() {
    onChanged?.();
    startTransition(() => router.refresh());
  }

  function audienceMeta(a: RadarAudience): string {
    const parts = [
      a.sni_prefixes.length ? `SNI ${a.sni_prefixes.join(", ")}` : null,
      `Turnover ${formatOmsKlSummary(a.oms_kl_codes)}`,
      formatCountiesSummary(a.counties),
      `${a.company_count.toLocaleString("en-US")} companies`,
    ].filter(Boolean);
    return parts.join(" · ");
  }

  function openForm(target: RadarAudience | "new") {
    setEditing(target);
    setError(null);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (form.sniPrefixes.length === 0) {
      setError("Select at least one SNI prefix");
      return;
    }
    if (editing == null) return;

    const counties = normalizeAnySelection(form.counties, ALL_COUNTY_VALUES);
    const omsKlCodes = normalizeAnySelection(
      form.omsKlCodes,
      ALL_OMS_KL_VALUES
    );

    const payload = {
      name: form.name,
      sni_prefixes: form.sniPrefixes,
      counties,
      oms_kl_codes: omsKlCodes.map((c) => Number(c)),
    };

    startSaving(async () => {
      try {
        if (editing === "new") {
          await createRadarAudienceAction({
            ...payload,
            status: "active",
            priority: 50,
          });
        } else {
          await updateRadarAudienceAction(editing.id, payload);
        }
        setEditing(null);
        refresh();
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Failed to save target group"
        );
      }
    });
  }

  function remove() {
    if (!deleteTarget) return;
    startTransition(async () => {
      try {
        await deleteRadarAudienceAction(deleteTarget.id);
        setDeleteTarget(null);
        refresh();
      } catch (cause) {
        setDeleteTarget(null);
        setError(
          cause instanceof Error
            ? cause.message
            : "Failed to delete target group"
        );
      }
    });
  }

  const title = editing === "new" ? "Add target group" : "Edit target group";

  return (
    <div className="flex flex-col gap-6">
      {hideHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-secondary">
            Only active groups are imported. Empty turnover/counties = Any.
          </p>
          <Button size="sm" onClick={() => openForm("new")}>
            <Plus className="h-4 w-4" aria-hidden /> Add target group
          </Button>
        </div>
      ) : (
        <PageHeader
          title="Target groups"
          description="Define who Radar should collect. Only active target groups are processed by import jobs. Leave turnover class or counties empty for Any."
        >
          <Button size="sm" onClick={() => openForm("new")}>
            <Plus className="h-4 w-4" aria-hidden /> Add target group
          </Button>
        </PageHeader>
      )}

      {error && editing == null ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      {audiences.length === 0 ? (
        <EmptyState
          title="No target groups yet"
          description="Create a target group with SNI. Turnover class and counties are optional (empty = Any)."
          actionLabel="Add target group"
          onAction={() => openForm("new")}
        />
      ) : (
        <ul className="divide-y divide-border-subtle border-y border-border-subtle">
          {audiences.map((a) => (
            <li
              key={a.id}
              className="group flex items-start gap-2 py-2.5 first:pt-1 last:pb-1"
            >
              <button
                type="button"
                className="min-w-0 flex-1 cursor-pointer rounded-md px-1.5 py-1 text-left transition-colors hover:bg-text-primary/[0.04]"
                onClick={() => openForm(a)}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium text-text-primary">
                    {a.name}
                  </span>
                  <Badge
                    variant={a.status === "active" ? "success" : "muted"}
                  >
                    {a.status}
                  </Badge>
                </div>
                <div className="mt-0.5 truncate text-[12px] text-text-tertiary">
                  {audienceMeta(a)}
                  {a.estimated_company_count != null
                    ? ` · est. ${a.estimated_company_count.toLocaleString("en-US")}`
                    : ""}
                </div>
              </button>
              <div className="relative shrink-0 pt-0.5" data-audience-menu>
                <button
                  type="button"
                  aria-label={`Actions for ${a.name}`}
                  aria-haspopup="menu"
                  aria-expanded={menuForId === a.id}
                  className="cursor-pointer rounded-md p-1.5 text-text-tertiary opacity-0 transition-opacity hover:bg-bg-muted hover:text-text-primary group-hover:opacity-100 focus-visible:opacity-100 data-[open=true]:opacity-100"
                  data-open={menuForId === a.id ? "true" : "false"}
                  disabled={pending || saving}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setMenuPos({
                      top: rect.bottom + 4,
                      left: rect.right - 176,
                    });
                    setMenuForId((id) => (id === a.id ? null : a.id));
                  }}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {menuForId && menuPos && typeof document !== "undefined"
        ? createPortal(
            <div
              data-audience-menu
              role="menu"
              className="fixed z-[60] min-w-44 rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
              style={{ top: menuPos.top, left: Math.max(8, menuPos.left) }}
            >
              {(() => {
                const a = audiences.find((row) => row.id === menuForId);
                if (!a) return null;
                return (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full px-3 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
                      onClick={() => {
                        setMenuForId(null);
                        openForm(a);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full px-3 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
                      onClick={() => {
                        setMenuForId(null);
                        startTransition(async () => {
                          await setRadarAudienceStatusAction(
                            a.id,
                            a.status === "active" ? "paused" : "active"
                          );
                          refresh();
                        });
                      }}
                    >
                      {a.status === "active" ? "Pause" : "Activate"}
                    </button>
                    <div className="my-1 border-t border-border-subtle" />
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full px-3 py-1.5 text-left text-body-m text-danger hover:bg-danger/10"
                      onClick={() => {
                        setMenuForId(null);
                        setDeleteTarget(a);
                      }}
                    >
                      Delete
                    </button>
                  </>
                );
              })()}
            </div>,
            document.body
          )
        : null}

      <Dialog
        open={editing !== null}
        onOpenChange={(next) => {
          if (!next && saving) return;
          if (!next) setEditing(null);
        }}
        title={title}
        subtitle="None selected for turnover class or counties means Any. Selecting every option is stored as Any."
        contentClassName="max-h-[90vh] max-w-lg overflow-y-auto"
      >
        <form onSubmit={save} className="modal-form-discreet mt-4 space-y-3">
          <ModalTextInput
            id="radar-audience-name"
            label="Name"
            value={form.name}
            maxLength={200}
            required
            onChange={(event) =>
              setForm((prev) => ({ ...prev, name: event.target.value }))
            }
          />
          <CheckboxList
            label="SNI prefixes"
            options={sniOptions}
            value={form.sniPrefixes}
            onChange={(next) =>
              setForm((prev) => ({ ...prev, sniPrefixes: next }))
            }
            maxHeightClassName="max-h-48"
            idPrefix="radar-audience-sni"
          />
          <CheckboxList
            label="Turnover class (none = Any)"
            options={omsOptions}
            value={form.omsKlCodes}
            onChange={(next) =>
              setForm((prev) => ({ ...prev, omsKlCodes: next }))
            }
            selectAll
            maxHeightClassName="max-h-48"
            idPrefix="radar-audience-oms"
          />
          <CheckboxList
            label="Counties (none = Any)"
            options={countyOptions}
            value={form.counties}
            onChange={(next) =>
              setForm((prev) => ({ ...prev, counties: next }))
            }
            selectAll
            maxHeightClassName="max-h-40"
            idPrefix="radar-audience-county"
          />
          {error && editing != null ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEditing(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmModal
        isOpen={deleteTarget !== null}
        title="Delete target group?"
        message="The target group will be removed. Linked companies stay in Radar but lose this audience link."
        confirmLabel="Delete"
        onClose={() => setDeleteTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
