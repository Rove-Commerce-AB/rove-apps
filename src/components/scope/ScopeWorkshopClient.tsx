"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleHelp, Info, StickyNote } from "lucide-react";
import {
  createScopeSessionComponentAction,
  createScopeSessionFeatureAction,
  createWorkFromScopeAction,
  deleteScopeSessionComponentAction,
  deleteScopeSessionFeatureAction,
  renameScopeSessionComponentAction,
  updateScopeDecisionAction,
  updateScopeSessionMetaAction,
} from "@/app/(app)/scope/actions";
import { Button, Panel } from "@/components/ui";
import type { ScopePriceList } from "@/lib/scope/catalogs";
import type {
  ScopeDecisionRow,
  ScopeSessionComponent,
  ScopeSessionDetail,
} from "@/lib/scope/sessions";
import {
  buildScopeSummary,
  DEFAULT_SUMMARY_PRIOS,
} from "@/lib/scope/summary";
import {
  SCOPE_PRIO_LABELS,
  SCOPE_PRIOS,
  SCOPE_TSHIRT_SIZES,
  sumRoleHours,
  type ScopePrio,
  type ScopeTshirtSize,
} from "@/lib/scopeTypes";
import { TRANSLATION_LANG_LABELS } from "@/lib/translationLang";
import { ROUTES, workProjectHref } from "@/lib/routes";

type CustomerOption = { id: string; name: string };

type Props = {
  session: ScopeSessionDetail;
  decisions: ScopeDecisionRow[];
  components: ScopeSessionComponent[];
  priceList: ScopePriceList | null;
  customers: CustomerOption[];
};

const ghostInput =
  "w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-text-primary outline-none transition-colors placeholder:text-text-tertiary hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default";

const ghostSelect =
  "rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[12px] text-text-secondary outline-none transition-colors hover:bg-surface-subtle focus:border-border-subtle focus:bg-surface-default focus:text-text-primary";

function formatSek(n: number): string {
  return `${Math.round(n).toLocaleString("sv-SE")} SEK`;
}

export function ScopeWorkshopClient({
  session,
  decisions: initial,
  components: initialComponents,
  priceList,
  customers,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [decisions, setDecisions] = useState(initial);
  const [sessionComponents, setSessionComponents] =
    useState(initialComponents);
  const [componentId, setComponentId] = useState(
    initialComponents[0]?.id ?? initial[0]?.component_id ?? ""
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [coachOpenId, setCoachOpenId] = useState<string | null>(null);
  const [notesOpenId, setNotesOpenId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState(session.customer_id ?? "");
  const [pmPercent, setPmPercent] = useState(session.pm_percent ?? 0);
  const [riskPercent, setRiskPercent] = useState(session.risk_percent ?? 0);
  const [includedPrios, setIncludedPrios] = useState<ScopePrio[]>(
    () => [...DEFAULT_SUMMARY_PRIOS]
  );
  const [newFeatureName, setNewFeatureName] = useState("");
  const [newComponentName, setNewComponentName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPmPercent(session.pm_percent ?? 0);
    setRiskPercent(session.risk_percent ?? 0);
  }, [session.pm_percent, session.risk_percent]);

  const components = useMemo(() => {
    const counts = new Map<string, { count: number; mustCount: number }>();
    for (const d of decisions) {
      const cur = counts.get(d.component_id);
      if (cur) {
        cur.count += 1;
        if (d.prio === "must") cur.mustCount += 1;
      } else {
        counts.set(d.component_id, {
          count: 1,
          mustCount: d.prio === "must" ? 1 : 0,
        });
      }
    }
    return sessionComponents.map((c) => {
      const tallies = counts.get(c.id);
      return {
        id: c.id,
        name: c.name,
        catalog_name: c.catalog_name,
        is_session_component: c.is_session_component,
        count: tallies?.count ?? 0,
        mustCount: tallies?.mustCount ?? 0,
      };
    });
  }, [decisions, sessionComponents]);

  const activeComponent = components.find((c) => c.id === componentId);
  const componentFeatures = useMemo(
    () => decisions.filter((d) => d.component_id === componentId),
    [decisions, componentId]
  );

  const summary = useMemo(
    () =>
      buildScopeSummary({
        mode: session.estimate_mode,
        riskPercent,
        pmPercent,
        includedPrios,
        decisions,
        priceList,
      }),
    [
      session.estimate_mode,
      riskPercent,
      pmPercent,
      includedPrios,
      decisions,
      priceList,
    ]
  );

  function toggleSummaryPrio(prio: ScopePrio) {
    setIncludedPrios((prev) => {
      if (prev.includes(prio)) {
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== prio);
      }
      return SCOPE_PRIOS.filter((p) => prev.includes(p) || p === prio);
    });
  }

  async function saveSessionPercents(patch: {
    pmPercent?: number;
    riskPercent?: number;
  }) {
    setError(null);
    try {
      await updateScopeSessionMetaAction({
        sessionId: session.id,
        ...patch,
      });
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
  }

  const priceBySize = useMemo(() => {
    const m = new Map<ScopeTshirtSize, number>();
    for (const s of priceList?.sizes ?? []) m.set(s.size, s.price);
    return m;
  }, [priceList]);

  const componentSubtotal = useMemo(() => {
    let hours = 0;
    let price = 0;
    for (const d of componentFeatures) {
      if (d.prio === "wont") continue;
      hours += sumRoleHours({
        pm: d.hours_pm,
        spec: d.hours_spec,
        ux: d.hours_ux,
        be: d.hours_be,
        fe: d.hours_fe,
      });
      if (d.tshirt_size) {
        price += priceBySize.get(d.tshirt_size) ?? 0;
      }
    }
    return { hours, price };
  }, [componentFeatures, priceBySize]);

  async function patchDecision(
    featureId: string,
    patch: Parameters<typeof updateScopeDecisionAction>[0]
  ) {
    setError(null);
    setDecisions((prev) =>
      prev.map((d) =>
        d.feature_id === featureId
          ? {
              ...d,
              prio: patch.prio ?? d.prio,
              hours_pm: patch.hoursPm ?? d.hours_pm,
              hours_spec: patch.hoursSpec ?? d.hours_spec,
              hours_ux: patch.hoursUx ?? d.hours_ux,
              hours_be: patch.hoursBe ?? d.hours_be,
              hours_fe: patch.hoursFe ?? d.hours_fe,
              tshirt_size:
                patch.tshirtSize !== undefined
                  ? patch.tshirtSize
                  : d.tshirt_size,
              note: patch.note ?? d.note,
              open_question: patch.openQuestion ?? d.open_question,
              name:
                patch.displayName !== undefined
                  ? patch.displayName.trim() || d.catalog_name
                  : d.name,
            }
          : d
      )
    );
    try {
      await updateScopeDecisionAction(patch);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
  }

  async function addSessionComponent() {
    const trimmed = newComponentName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const { componentId: id, name } =
        await createScopeSessionComponentAction({
          sessionId: session.id,
          name: trimmed,
        });
      setSessionComponents((prev) => [
        ...prev,
        {
          id,
          name,
          catalog_name: name,
          sort_order: prev.length,
          is_session_component: true,
        },
      ]);
      setComponentId(id);
      setNewComponentName("");
      setExpandedId(null);
      setCoachOpenId(null);
      setNotesOpenId(null);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add component");
    }
  }

  async function renameSessionComponent(id: string, nextName: string) {
    const current = sessionComponents.find((c) => c.id === id);
    const catalogName = current?.catalog_name ?? nextName;
    const storedName =
      !current?.is_session_component && nextName === catalogName
        ? ""
        : nextName;
    const displayName = storedName || catalogName;
    setError(null);
    setSessionComponents((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              name: displayName,
              catalog_name: c.is_session_component
                ? displayName
                : c.catalog_name,
            }
          : c
      )
    );
    setDecisions((prev) =>
      prev.map((d) =>
        d.component_id === id ? { ...d, component_name: displayName } : d
      )
    );
    try {
      await renameScopeSessionComponentAction({
        sessionId: session.id,
        componentId: id,
        name: storedName,
      });
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename component");
    }
  }

  async function removeSessionComponent(id: string) {
    if (
      !window.confirm(
        "Delete this session component and all its issues?"
      )
    ) {
      return;
    }
    setError(null);
    try {
      await deleteScopeSessionComponentAction({
        sessionId: session.id,
        componentId: id,
      });
      setSessionComponents((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (componentId === id) setComponentId(next[0]?.id ?? "");
        return next;
      });
      setDecisions((prev) => prev.filter((d) => d.component_id !== id));
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete component");
    }
  }

  async function addSessionFeature() {
    if (!componentId) return;
    const trimmed = newFeatureName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const { featureId, decisionId } = await createScopeSessionFeatureAction({
        sessionId: session.id,
        componentId,
        name: trimmed,
      });
      const componentName =
        activeComponent?.name ??
        decisions.find((d) => d.component_id === componentId)?.component_name ??
        "";
      const row: ScopeDecisionRow = {
        decision_id: decisionId,
        feature_id: featureId,
        component_id: componentId,
        component_name: componentName,
        component_sort: 0,
        feature_sort: componentFeatures.length,
        kind: "story",
        name: trimmed,
        catalog_name: trimmed,
        description: "",
        coach_prompt: "",
        is_session_feature: true,
        prio: "must",
        hours_pm: 0,
        hours_spec: 0,
        hours_ux: 0,
        hours_be: 0,
        hours_fe: 0,
        tshirt_size: session.estimate_mode === "tshirt" ? "M" : null,
        note: "",
        open_question: "",
      };
      setDecisions((prev) => [...prev, row]);
      setNewFeatureName("");
      setExpandedId(featureId);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add issue");
    }
  }

  async function removeSessionFeature(featureId: string) {
    if (!window.confirm("Remove this session-only issue?")) return;
    setError(null);
    try {
      await deleteScopeSessionFeatureAction({
        sessionId: session.id,
        featureId,
      });
      setDecisions((prev) => prev.filter((d) => d.feature_id !== featureId));
      if (expandedId === featureId) setExpandedId(null);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete issue");
    }
  }

  async function onCreateWork() {
    setError(null);
    setFeedback(null);
    if (!customerId) {
      setError("Select a Rove customer to create the Work project.");
      return;
    }
    try {
      const result = await createWorkFromScopeAction({
        sessionId: session.id,
        customerId,
      });
      setFeedback(
        `Created Work project with ${result.issueCount} Must issues.`
      );
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create Work project");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-heading-l font-semibold text-text-primary">
            {session.title}
          </h1>
          <p className="mt-0.5 truncate text-[13px] text-text-tertiary">
            {[
              session.prospect_name || "Prospect",
              TRANSLATION_LANG_LABELS[session.locale],
              session.estimate_mode === "tshirt" ? "Fixed price" : "Hours",
              session.catalog_name,
            ].join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-1">
          {session.hubspot_deal_url ? (
            <a
              href={session.hubspot_deal_url}
              target="_blank"
              rel="noreferrer"
              className="text-[13px] text-text-link hover:underline"
            >
              HubSpot
            </a>
          ) : null}
          <a
            href={ROUTES.scope}
            className="text-[13px] text-text-secondary hover:text-text-link"
          >
            All sessions
          </a>
        </div>
      </div>

      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      {feedback ? (
        <p className="text-[13px] text-status-success">{feedback}</p>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        <Panel>
          <div className="flex max-h-[calc(100vh-11rem)] flex-col">
            <nav className="flex-1 overflow-auto p-1.5">
              {components.map((c) => {
                const active = c.id === componentId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`mb-0.5 w-full rounded-md px-2 py-1.5 text-left text-[13px] ${
                      active
                        ? "bg-accent-primary-subtle text-text-primary"
                        : "text-text-secondary hover:bg-surface-subtle"
                    }`}
                    onClick={() => {
                      setComponentId(c.id);
                      setExpandedId(null);
                      setCoachOpenId(null);
                      setNotesOpenId(null);
                    }}
                  >
                    <div className="truncate font-medium leading-snug">
                      {c.name}
                    </div>
                    <div className="text-[11px] leading-tight text-text-tertiary">
                      {c.mustCount}/{c.count}
                      {c.is_session_component ? " · session" : ""}
                    </div>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-border-subtle p-1.5">
              <input
                className={`${ghostInput} text-[13px] text-text-secondary`}
                placeholder="+ New component"
                value={newComponentName}
                disabled={pending}
                onChange={(e) => setNewComponentName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void addSessionComponent();
                }}
                onBlur={() => {
                  if (newComponentName.trim()) void addSessionComponent();
                }}
              />
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="flex flex-col">
            <div className="group/header flex items-start justify-between gap-2 border-b border-border-subtle px-3 py-2">
              <div className="min-w-0 flex-1">
                {activeComponent ? (
                  <input
                    className={`${ghostInput} text-[15px] font-semibold`}
                    defaultValue={activeComponent.name}
                    key={`comp-name-${activeComponent.id}-${activeComponent.name}`}
                    disabled={pending}
                    aria-label="Component name"
                    title={
                      activeComponent.is_session_component
                        ? "Session-only component"
                        : activeComponent.name !== activeComponent.catalog_name
                          ? `Catalog: ${activeComponent.catalog_name}`
                          : undefined
                    }
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (!next) {
                        e.target.value = activeComponent.name;
                        return;
                      }
                      if (next === activeComponent.name) return;
                      void renameSessionComponent(activeComponent.id, next);
                    }}
                  />
                ) : (
                  <h2 className="px-1.5 text-[15px] font-semibold text-text-primary">
                    Component
                  </h2>
                )}
                <p className="px-1.5 text-[11px] text-text-tertiary">
                  {componentFeatures.length}{" "}
                  {componentFeatures.length === 1 ? "issue" : "issues"}
                  {session.estimate_mode === "tshirt"
                    ? ` · ${formatSek(componentSubtotal.price)} excl. Won't`
                    : ` · ${componentSubtotal.hours.toFixed(1)} h excl. Won't`}
                </p>
              </div>
              {activeComponent?.is_session_component ? (
                <button
                  type="button"
                  className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-text-tertiary opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover/header:opacity-100 focus-visible:opacity-100"
                  disabled={pending}
                  onClick={() =>
                    void removeSessionComponent(activeComponent.id)
                  }
                >
                  Delete
                </button>
              ) : null}
            </div>

            {!activeComponent ? (
              <p className="px-3 py-8 text-[13px] text-text-secondary">
                Select a component to begin.
              </p>
            ) : (
              <div className="max-h-[calc(100vh-13rem)] overflow-auto">
                <ul className="divide-y divide-border-subtle">
                  {componentFeatures.map((row) => {
                    const hours = sumRoleHours({
                      pm: row.hours_pm,
                      spec: row.hours_spec,
                      ux: row.hours_ux,
                      be: row.hours_be,
                      fe: row.hours_fe,
                    });
                    const price = row.tshirt_size
                      ? (priceBySize.get(row.tshirt_size) ?? 0)
                      : 0;
                      const muted = row.prio === "wont";
                      const expanded = expandedId === row.feature_id;
                      const coachOpen = coachOpenId === row.feature_id;
                      const notesOpen = notesOpenId === row.feature_id;
                      const hasNotes = Boolean(row.open_question.trim());
                      const hasDetails =
                        Boolean(row.description.trim()) ||
                        session.estimate_mode === "hours";
                      const iconBtn = (active: boolean) =>
                        `relative mt-0.5 shrink-0 rounded p-0.5 transition-colors ${
                          active
                            ? "text-text-link"
                            : "text-text-tertiary opacity-70 hover:bg-surface-subtle hover:text-text-link hover:opacity-100 group-hover/row:opacity-100"
                        }`;
                      return (
                        <li
                          key={row.feature_id}
                          className={`group/row px-2 py-1.5 hover:bg-surface-subtle/60 ${
                            muted ? "opacity-50" : ""
                          }`}
                        >
                          <div className="flex items-start gap-1">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-0.5">
                                <input
                                  className={`${ghostInput} min-w-0 flex-1 text-[13px] font-medium`}
                                  defaultValue={row.name}
                                  key={`${row.feature_id}-name-${row.name}`}
                                  disabled={pending}
                                  aria-label="Issue name"
                                  title={
                                    row.is_session_feature
                                      ? "Session-only issue"
                                      : row.name !== row.catalog_name
                                        ? `Catalog: ${row.catalog_name}`
                                        : undefined
                                  }
                                  onBlur={(e) => {
                                    const next = e.target.value.trim();
                                    if (!next) {
                                      e.target.value = row.name;
                                      return;
                                    }
                                    if (next === row.name) return;
                                    const displayName =
                                      next === row.catalog_name ? "" : next;
                                    void patchDecision(row.feature_id, {
                                      sessionId: session.id,
                                      featureId: row.feature_id,
                                      displayName,
                                    });
                                  }}
                                />
                                {row.coach_prompt ? (
                                  <button
                                    type="button"
                                    className={iconBtn(coachOpen)}
                                    aria-label="Show coach question"
                                    aria-expanded={coachOpen}
                                    title="Coach question"
                                    onClick={() =>
                                      setCoachOpenId(
                                        coachOpen ? null : row.feature_id
                                      )
                                    }
                                  >
                                    <CircleHelp className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                                {hasDetails ? (
                                  <button
                                    type="button"
                                    className={iconBtn(expanded)}
                                    aria-label="Show details"
                                    aria-expanded={expanded}
                                    title="Details"
                                    onClick={() =>
                                      setExpandedId(
                                        expanded ? null : row.feature_id
                                      )
                                    }
                                  >
                                    <Info className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className={iconBtn(notesOpen || hasNotes)}
                                  aria-label="Notes"
                                  aria-expanded={notesOpen}
                                  title={hasNotes ? "Notes (has content)" : "Notes"}
                                  onClick={() =>
                                    setNotesOpenId(
                                      notesOpen ? null : row.feature_id
                                    )
                                  }
                                >
                                  <StickyNote className="h-3.5 w-3.5" />
                                  {hasNotes ? (
                                    <span
                                      className="absolute right-0 top-0 h-1.5 w-1.5 rounded-full bg-accent-primary"
                                      aria-hidden
                                    />
                                  ) : null}
                                </button>
                              </div>
                              {coachOpen && row.coach_prompt ? (
                                <p className="mt-1 rounded-md bg-surface-subtle/80 px-2 py-1.5 text-[12px] leading-snug text-text-secondary">
                                  {row.coach_prompt}
                                </p>
                              ) : null}
                              {expanded ? (
                                <div className="mt-1.5 space-y-1.5 rounded-md bg-surface-subtle/80 px-2 py-2 text-[12px] text-text-secondary">
                                  {row.description ? (
                                    <p>{row.description}</p>
                                  ) : null}
                                  {session.estimate_mode === "hours" ? (
                                    <div className="flex flex-wrap gap-2 pt-0.5">
                                      {(
                                        [
                                          ["PM", "hoursPm", row.hours_pm],
                                          ["Spec", "hoursSpec", row.hours_spec],
                                          ["UX", "hoursUx", row.hours_ux],
                                          ["BE", "hoursBe", row.hours_be],
                                          ["FE", "hoursFe", row.hours_fe],
                                        ] as const
                                      ).map(([label, key, value]) => (
                                        <label
                                          key={key}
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
                                              const n = Number(e.target.value);
                                              if (Number.isNaN(n)) return;
                                              void patchDecision(
                                                row.feature_id,
                                                {
                                                  sessionId: session.id,
                                                  featureId: row.feature_id,
                                                  [key]: n,
                                                }
                                              );
                                            }}
                                          />
                                        </label>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                              {notesOpen ? (
                                <textarea
                                  className={`${ghostInput} mt-1 min-h-[52px] resize-y text-[12px] text-text-secondary`}
                                  placeholder="Notes…"
                                  defaultValue={row.open_question}
                                  key={`${row.feature_id}-oq`}
                                  disabled={pending}
                                  autoFocus
                                  onBlur={(e) => {
                                    if (e.target.value === row.open_question)
                                      return;
                                    void patchDecision(row.feature_id, {
                                      sessionId: session.id,
                                      featureId: row.feature_id,
                                      openQuestion: e.target.value,
                                    });
                                  }}
                                />
                              ) : null}
                            </div>

                          <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                            <select
                              className={ghostSelect}
                              value={row.prio}
                              disabled={pending}
                              aria-label="Priority"
                              onChange={(e) =>
                                void patchDecision(row.feature_id, {
                                  sessionId: session.id,
                                  featureId: row.feature_id,
                                  prio: e.target.value as ScopePrio,
                                })
                              }
                            >
                              {SCOPE_PRIOS.map((prio) => (
                                <option key={prio} value={prio}>
                                  {SCOPE_PRIO_LABELS[prio]}
                                </option>
                              ))}
                            </select>
                            {session.estimate_mode === "tshirt" ? (
                              <select
                                className={ghostSelect}
                                value={row.tshirt_size ?? ""}
                                disabled={pending}
                                aria-label="Size"
                                onChange={(e) =>
                                  void patchDecision(row.feature_id, {
                                    sessionId: session.id,
                                    featureId: row.feature_id,
                                    tshirtSize: (e.target.value ||
                                      null) as ScopeTshirtSize | null,
                                  })
                                }
                              >
                                <option value="">Size</option>
                                {SCOPE_TSHIRT_SIZES.map((size) => (
                                  <option key={size} value={size}>
                                    {size}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <button
                                type="button"
                                className={`${ghostSelect} tabular-nums`}
                                onClick={() =>
                                  setExpandedId(
                                    expanded ? null : row.feature_id
                                  )
                                }
                              >
                                {hours}h
                              </button>
                            )}
                            <span className="min-w-[4.5rem] px-1 text-right text-[11px] tabular-nums text-text-tertiary">
                              {session.estimate_mode === "tshirt"
                                ? row.tshirt_size
                                  ? formatSek(price)
                                  : "—"
                                : null}
                            </span>
                            {row.is_session_feature ? (
                              <button
                                type="button"
                                className="rounded px-1 py-0.5 text-[11px] text-text-tertiary opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover/row:opacity-100 focus-visible:opacity-100"
                                disabled={pending}
                                title="Remove"
                                onClick={() =>
                                  void removeSessionFeature(row.feature_id)
                                }
                              >
                                ×
                              </button>
                            ) : (
                              <span className="w-4" />
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-t border-border-subtle px-2 py-1.5">
                  <input
                    className={`${ghostInput} text-[13px] text-text-secondary`}
                    placeholder="+ New issue"
                    value={newFeatureName}
                    disabled={pending}
                    onChange={(e) => setNewFeatureName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void addSessionFeature();
                    }}
                    onBlur={() => {
                      if (newFeatureName.trim()) void addSessionFeature();
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel>
            <div className="flex flex-col gap-2 p-3">
              <h3 className="text-[13px] font-semibold text-text-primary">
                Summary
              </h3>
              {session.estimate_mode === "tshirt" ? (
                <>
                  <p className="text-[15px] font-semibold tabular-nums text-text-primary">
                    {formatSek(summary.countedPrice)}
                  </p>
                  {summary.pmPercent > 0 ? (
                    <p className="text-[11px] text-text-tertiary">
                      +{summary.pmPercent}% PM →{" "}
                      {formatSek(summary.countedPriceWithPm)}
                    </p>
                  ) : null}
                  {summary.riskPercent > 0 ? (
                    <p className="text-[11px] text-text-tertiary">
                      +{summary.riskPercent}% risk →{" "}
                      {formatSek(summary.countedPriceWithRisk)}
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="text-[15px] font-semibold tabular-nums text-text-primary">
                    {summary.countedHours.toFixed(1)} h
                  </p>
                  {summary.pmPercent > 0 ? (
                    <p className="text-[11px] text-text-tertiary">
                      +{summary.pmPercent}% PM →{" "}
                      {summary.countedHoursWithPm.toFixed(1)} h
                    </p>
                  ) : null}
                  {summary.riskPercent > 0 ? (
                    <p className="text-[11px] text-text-tertiary">
                      +{summary.riskPercent}% risk →{" "}
                      {summary.countedHoursWithRisk.toFixed(1)} h
                    </p>
                  ) : null}
                </>
              )}
              <div className="flex flex-wrap gap-3 text-[11px] text-text-tertiary">
                <label className="flex items-center gap-1">
                  PM
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    className={`${ghostSelect} w-12 text-right tabular-nums`}
                    value={pmPercent}
                    disabled={pending}
                    aria-label="Project management percent"
                    onChange={(e) => setPmPercent(Number(e.target.value))}
                    onBlur={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isNaN(n) || n < 0 || n > 100) {
                        setPmPercent(session.pm_percent ?? 0);
                        return;
                      }
                      if (n === (session.pm_percent ?? 0)) return;
                      void saveSessionPercents({ pmPercent: n });
                    }}
                  />
                  %
                </label>
                <label className="flex items-center gap-1">
                  Risk
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    className={`${ghostSelect} w-12 text-right tabular-nums`}
                    value={riskPercent}
                    disabled={pending}
                    aria-label="Risk percent"
                    onChange={(e) => setRiskPercent(Number(e.target.value))}
                    onBlur={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isNaN(n) || n < 0 || n > 100) {
                        setRiskPercent(session.risk_percent ?? 0);
                        return;
                      }
                      if (n === (session.risk_percent ?? 0)) return;
                      void saveSessionPercents({ riskPercent: n });
                    }}
                  />
                  %
                </label>
              </div>
              <ul className="space-y-0.5 text-[12px] text-text-secondary">
                {SCOPE_PRIOS.map((prio: ScopePrio) => {
                  const selected = includedPrios.includes(prio);
                  return (
                    <li key={prio}>
                      <button
                        type="button"
                        className={`flex w-full justify-between gap-2 rounded px-1 py-0.5 text-left transition-colors hover:bg-surface-subtle ${
                          selected
                            ? "text-text-secondary"
                            : "text-text-tertiary opacity-55"
                        }`}
                        aria-pressed={selected}
                        onClick={() => toggleSummaryPrio(prio)}
                      >
                        <span>
                          {SCOPE_PRIO_LABELS[prio]}{" "}
                          <span className="text-text-tertiary">
                            ({summary.byPrio[prio].count})
                          </span>
                        </span>
                        <span className="tabular-nums text-text-tertiary">
                          {session.estimate_mode === "tshirt"
                            ? formatSek(summary.byPrio[prio].price)
                            : `${summary.byPrio[prio].hours.toFixed(0)} h`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {summary.byComponent.length > 0 ? (
                <div className="border-t border-border-subtle pt-2">
                  <p className="mb-1 text-[11px] font-medium text-text-tertiary">
                    Per component
                  </p>
                  <ul className="space-y-0.5 text-[12px] text-text-secondary">
                    {summary.byComponent.map((c) => (
                      <li key={c.id} className="flex justify-between gap-2">
                        <span className="flex min-w-0 items-baseline gap-1">
                          <span className="min-w-0 truncate" title={c.name}>
                            {c.name}
                          </span>
                          <span className="shrink-0 text-text-tertiary">
                            ({c.count})
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums text-text-tertiary">
                          {session.estimate_mode === "tshirt"
                            ? formatSek(c.price)
                            : `${c.hours.toFixed(0)} h`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {priceList ? (
                <details className="border-t border-border-subtle pt-2 text-[11px] text-text-tertiary">
                  <summary className="cursor-pointer text-text-secondary">
                    Price list notes
                  </summary>
                  <p className="mt-1.5">{priceList.includes_note}</p>
                  <p className="mt-1.5 font-medium text-text-secondary">
                    Billed ongoing
                  </p>
                  <p>{priceList.excludes_note}</p>
                </details>
              ) : null}
            </div>
          </Panel>

          <Panel>
            <div className="flex flex-col gap-2 p-3">
              <h3 className="text-[13px] font-semibold text-text-primary">
                Win → Work
              </h3>
              <p className="text-[11px] text-text-tertiary">
                Seeds Must issues into a Work project.
              </p>
              {session.work_project_id ? (
                <a
                  className="text-[13px] text-text-link hover:underline"
                  href={workProjectHref(
                    session.customer_id ?? "unknown",
                    session.work_project_id
                  )}
                >
                  Open Work project
                </a>
              ) : (
                <>
                  <select
                    className={`${ghostSelect} w-full border-border-subtle bg-surface-default px-2 py-1.5 text-[13px]`}
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    aria-label="Rove customer"
                  >
                    <option value="">Customer…</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={pending || !customerId}
                    onClick={() => void onCreateWork()}
                  >
                    Create Work project
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  void updateScopeSessionMetaAction({
                    sessionId: session.id,
                    status: "ready_for_quote",
                  }).then(() => startTransition(() => router.refresh()))
                }
              >
                Mark ready for quote
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
