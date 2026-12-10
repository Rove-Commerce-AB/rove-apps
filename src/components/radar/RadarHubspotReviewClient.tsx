"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveHubSpotSuggestionAction,
  dismissHubSpotUnmatchedAction,
} from "@/app/(app)/radar/actions";
import {
  ListSearchInput,
  ListTableToolbar,
} from "@/components/ListTableToolbar";
import {
  RadarSubNav,
  radarCompaniesSubNav,
} from "@/components/radar/RadarSubNav";
import { RadarSettingsGear } from "@/components/radar/RadarSettingsGear";
import { Badge, Button, PageHeader } from "@/components/ui";
import {
  HUBSPOT_UNMATCHED_REASON_LABELS,
  type HubSpotDirectorySuggestion,
  type HubSpotUnmatchedCompany,
} from "@/lib/radar/hubspotCrmTypes";
import { formatOrganizationNumber } from "@/lib/radar/orgNumber";
import { ROUTES } from "@/lib/routes";

type Props = {
  rows: HubSpotUnmatchedCompany[];
  pendingCount: number;
  suggestionCount: number;
  inTargetCount: number;
};

export function RadarHubspotReviewClient({
  rows: initialRows,
  pendingCount,
  suggestionCount,
  inTargetCount,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState(initialRows);
  const [search, setSearch] = useState("");
  const [onlyWithSuggestions, setOnlyWithSuggestions] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (onlyWithSuggestions && row.suggestions.length === 0) return false;
      if (!needle) return true;
      const hay = [
        row.name,
        row.domain ?? "",
        ...row.platforms,
        ...row.partners,
        ...row.suggestions.map((s) => s.name),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, search, onlyWithSuggestions]);

  async function approve(
    row: HubSpotUnmatchedCompany,
    suggestion: HubSpotDirectorySuggestion
  ) {
    setBusyId(row.hubspot_company_id);
    setError(null);
    setFeedback(null);
    try {
      const result = await approveHubSpotSuggestionAction({
        hubspotCompanyId: row.hubspot_company_id,
        organizationNumber: suggestion.organization_number,
      });
      setRows((prev) =>
        prev.filter((r) => r.hubspot_company_id !== row.hubspot_company_id)
      );
      setFeedback(
        result.created
          ? `Imported ${suggestion.name} and linked HubSpot fields.`
          : `Linked ${suggestion.name} and saved HubSpot fields.`
      );
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not approve suggestion");
    } finally {
      setBusyId(null);
    }
  }

  async function dismiss(row: HubSpotUnmatchedCompany) {
    setBusyId(row.hubspot_company_id);
    setError(null);
    setFeedback(null);
    try {
      await dismissHubSpotUnmatchedAction(row.hubspot_company_id);
      setRows((prev) =>
        prev.filter((r) => r.hubspot_company_id !== row.hubspot_company_id)
      );
      setFeedback(`Dismissed ${row.name}.`);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not dismiss");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="HubSpot review"
        description="HubSpot companies with Platforms or Partner that need a manual Directory match. Approve a suggestion to import/link and copy CRM fields; dismiss to hide until the next sync resurfaces it."
      >
        <RadarSettingsGear />
      </PageHeader>
      <RadarSubNav
        items={radarCompaniesSubNav(inTargetCount, suggestionCount)}
      />

      <ListTableToolbar
        leading={
          <ListSearchInput
            placeholder="Search HubSpot or suggestion name…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search HubSpot review"
          />
        }
        trailing={
          <label className="flex items-center gap-2 text-[13px] text-text-secondary">
            <input
              type="checkbox"
              className="rounded border-border-subtle"
              checked={onlyWithSuggestions}
              onChange={(event) =>
                setOnlyWithSuggestions(event.target.checked)
              }
            />
            Only with suggestions
          </label>
        }
      />

      <p className="px-1 text-[12px] text-text-tertiary" aria-live="polite">
        {filtered.length.toLocaleString("en-US")} shown
        {onlyWithSuggestions
          ? ` · ${suggestionCount.toLocaleString("en-US")} with suggestions`
          : ` · ${pendingCount.toLocaleString("en-US")} pending`}
        {" · "}
        <a
          href={ROUTES.radarJobs}
          className="text-text-link hover:underline"
        >
          Run sync from Jobs
        </a>
        {feedback ? (
          <span className="ml-2 text-status-success">· {feedback}</span>
        ) : null}
        {error ? <span className="ml-2 text-danger">· {error}</span> : null}
      </p>

      {filtered.length === 0 ? (
        <p className="px-1 py-8 text-sm text-text-secondary">
          {rows.length === 0
            ? "Nothing to review. Run HubSpot CRM sync from Jobs when you want a fresh pull."
            : "No rows match this filter."}
        </p>
      ) : (
        <div className="max-h-[calc(100vh-16rem)] overflow-auto rounded-lg border border-border-subtle">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-table-header text-text-secondary">
              <tr>
                <th className="px-3 py-2 font-medium">HubSpot</th>
                <th className="px-3 py-2 font-medium">CRM fields</th>
                <th className="px-3 py-2 font-medium">Suggestions</th>
                <th className="px-3 py-2 font-medium">Reason</th>
                <th className="px-3 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const busy = busyId === row.hubspot_company_id || pending;
                return (
                  <tr
                    key={row.hubspot_company_id}
                    className="border-t border-border-subtle align-top"
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-text-primary">
                        {row.name}
                      </div>
                      <div className="text-[12px] text-text-tertiary">
                        {row.domain ?? "No domain"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-1">
                        {row.platforms.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {row.platforms.map((p) => (
                              <Badge key={p} variant="muted">
                                {p}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        {row.partners.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {row.partners.map((p) => (
                              <Badge key={`partner-${p}`} variant="muted">
                                {p}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        {row.platforms.length === 0 &&
                        row.partners.length === 0 ? (
                          <span className="text-text-tertiary">—</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      {row.suggestions.length === 0 ? (
                        <span className="text-text-tertiary">
                          No Directory suggestion
                        </span>
                      ) : (
                        <ul className="flex flex-col gap-2">
                          {row.suggestions.map((suggestion) => (
                            <li
                              key={suggestion.organization_number}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-text-primary">
                                  {suggestion.name}
                                </div>
                                <div className="text-[12px] text-text-tertiary">
                                  {formatOrganizationNumber(
                                    suggestion.organization_number
                                  )}
                                  {suggestion.company_id
                                    ? " · already in Radar"
                                    : " · import from Directory"}
                                  {suggestion.score > 0
                                    ? ` · score ${suggestion.score.toFixed(2)}`
                                    : ""}
                                </div>
                              </div>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => void approve(row, suggestion)}
                              >
                                Approve
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="warning">
                        {HUBSPOT_UNMATCHED_REASON_LABELS[row.reason]}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void dismiss(row)}
                      >
                        Dismiss
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
