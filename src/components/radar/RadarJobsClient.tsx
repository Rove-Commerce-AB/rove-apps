"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  deleteRadarOrphansAction,
  queueRadarJobAction,
  setRadarJobScheduleAction,
  stopRadarJobAction,
} from "@/app/(app)/radar/actions";
import { Info } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmModal,
  Panel,
  Switch,
} from "@/components/ui";
import { formatOrganizationNumber } from "@/lib/radar/orgNumber";
import {
  RADAR_JOB_LABELS,
  type RadarJobConfig,
  type RadarJobRun,
  type RadarJobType,
  type RadarOrphanCompany,
} from "@/lib/radar/types";
import { ROUTES } from "@/lib/routes";

const PAGE_HELP =
  "Start runs one batch now. With Schedule on, the nightly worker (03:00 Europe/Stockholm) runs import → Bolagsverket → domain enrichment → technology scan → HubSpot CRM sync, chunking each stage until the backlog is clear or the time budget is used. SCB directory sync stays on its weekend job.";

const ORPHAN_HELP =
  "Companies with no target group, prospect, list membership, domain, or Rove customer match. Manually added and HubSpot-imported companies are kept. Preview first — nothing is deleted automatically.";

const HUBSPOT_REVIEW_HELP =
  "Unmatched HubSpot companies are reviewed on a dedicated page — approve Directory suggestions or dismiss noise.";

function jobHelp(config: RadarJobConfig): string {
  switch (config.job_type) {
    case "scb_directory_sync":
      return "Refreshes the full company directory every Saturday at 02:00 when Schedule is on. This takes many hours, so it runs as its own weekend job—not in the nightly batch.";
    case "hubspot_crm_sync":
      return "Pulls Platforms and Partner from HubSpot onto matching Radar companies. HubSpot is master for these fields; Radar never writes them back. Matches on HubSpot id, domain, exact/normalized name, then unique Directory hit (imports when missing). Remaining rows with fuzzy suggestions go to HubSpot review.";
    case "tech_scan":
      return `Scans up to ${config.max_items_per_run} domains per batch. With Schedule on, the nightly worker loops batches until the backlog is clear or time runs out${
        config.skip_unchanged ? " (skips sites that have not changed)" : ""
      }.`;
    case "company_import":
      return `Imports companies that match active target groups (up to ${config.max_items_per_run} per batch). With Schedule on, the nightly worker loops while a batch fills completely.`;
    case "bolagsverket_enrichment":
      return `Fetches legal entity data and digital annual-report figures (revenue, profit) from Bolagsverket (up to ${config.max_items_per_run} companies per batch, ~60/min). With Schedule on, runs in the nightly pipeline after company import; loops until the backlog is clear or time runs out.`;
    default:
      return `Processes up to ${config.max_items_per_run} items per batch. With Schedule on, the nightly worker loops until the backlog is clear or time runs out.`;
  }
}

const iconBtn = (active: boolean) =>
  `shrink-0 rounded p-0.5 transition-colors ${
    active
      ? "text-text-link"
      : "text-text-tertiary opacity-70 hover:bg-surface-subtle hover:text-text-link hover:opacity-100"
  }`;

type Props = {
  configs: RadarJobConfig[];
  runs: RadarJobRun[];
  orphanCount: number;
  orphanSample: RadarOrphanCompany[];
  techScanBacklog: {
    withDomainCompanies: number;
    withDomainDomains: number;
    waitingCompanies: number;
    waitingDomains: number;
  };
  domainEnrichmentBacklog: { withoutDomain: number; eligibleNow: number };
  bolagsverketBacklog: {
    neverFetched: number;
    stale: number;
    financialsPending: number;
    eligibleNow: number;
  };
  hubspotUnmatchedCount: number;
  hubspotReviewCount: number;
};

type FeedbackTone = "info" | "success" | "error" | "warning";

function statusBadgeVariant(
  status: RadarJobRun["status"]
): "success" | "error" | "warning" | "muted" | "active" {
  switch (status) {
    case "completed":
      return "success";
    case "failed":
      return "error";
    case "paused":
      return "warning";
    case "running":
      return "active";
    default:
      return "muted";
  }
}

function findActiveRun(
  runs: RadarJobRun[],
  jobType: RadarJobType
): RadarJobRun | undefined {
  return runs.find(
    (run) =>
      run.job_type === jobType &&
      (run.status === "queued" || run.status === "running")
  );
}

const RUN_TIME_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Stockholm",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** Built from formatToParts so Node/browser never disagree on separators. */
function formatRunCreatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const parts = Object.fromEntries(
    RUN_TIME_PARTS.formatToParts(d)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

/** Human duration from started_at → finished_at (or now if still running). */
function formatRunDuration(run: RadarJobRun): string {
  if (!run.started_at) return "—";
  const start = new Date(run.started_at).getTime();
  if (Number.isNaN(start)) return "—";
  const end = run.finished_at
    ? new Date(run.finished_at).getTime()
    : run.status === "running"
      ? Date.now()
      : NaN;
  if (Number.isNaN(end) || end < start) return "—";
  const totalSec = Math.round((end - start) / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
}

function parseStepLabel(message: string | null): {
  step: string | null;
  detail: string;
} {
  if (!message) return { step: null, detail: "Waiting…" };
  const match = message.match(/^(Step\s+\d+\/\d+)\s*·\s*(.*)$/i);
  if (match) return { step: match[1]!, detail: match[2]! };
  return { step: null, detail: message };
}

function JobProgress({ run }: { run: RadarJobRun }) {
  const { step, detail } = parseStepLabel(run.message);
  const isRunning = run.status === "running";
  const isQueued = run.status === "queued";

  let barPercent: number | null = null;
  let batchTotal: number | null = null;
  const saveMatch = detail.match(/\((\d+)\/(\d+)\)/);
  if (saveMatch) {
    const current = Number(saveMatch[1]);
    const total = Number(saveMatch[2]);
    if (total > 0) {
      batchTotal = total;
      barPercent = Math.min(100, Math.round((current / total) * 100));
    }
  } else if (isQueued) {
    barPercent = 0;
  }

  return (
    <div className="mt-1.5 rounded-md bg-surface-subtle/80 px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
        <Badge variant={statusBadgeVariant(run.status)}>{run.status}</Badge>
        {step ? (
          <span className="font-medium text-text-primary">{step}</span>
        ) : null}
        <span className="text-text-secondary">{detail}</span>
        {run.processed_count > 0 || run.error_count > 0 ? (
          <span className="text-text-tertiary">
            · {run.processed_count}
            {batchTotal != null ? `/${batchTotal}` : ""}
            {run.error_count > 0 ? ` · ${run.error_count} err` : ""}
          </span>
        ) : null}
      </div>
      {barPercent != null ? (
        <div
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-border-subtle"
          aria-hidden
        >
          <div
            className={`h-full rounded-full bg-brand-signal transition-[width] duration-500 ${
              isRunning && barPercent < 100 ? "opacity-90" : ""
            }`}
            style={{ width: `${isQueued ? 8 : Math.max(barPercent, 4)}%` }}
          />
        </div>
      ) : isRunning ? (
        <div
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-border-subtle"
          aria-hidden
        >
          <div className="h-full w-1/3 rounded-full bg-brand-signal/80 motion-safe:animate-pulse" />
        </div>
      ) : null}
    </div>
  );
}

export function RadarJobsClient({
  configs: initialConfigs,
  runs: initialRuns,
  orphanCount,
  orphanSample,
  techScanBacklog,
  domainEnrichmentBacklog,
  bolagsverketBacklog,
  hubspotUnmatchedCount,
  hubspotReviewCount,
}: Props) {
  const router = useRouter();
  const [configs, setConfigs] = useState(initialConfigs);
  const [runs, setRuns] = useState(initialRuns);
  const [message, setMessage] = useState<string | null>(null);
  const [tone, setTone] = useState<FeedbackTone>("info");
  const [startingJob, setStartingJob] = useState<RadarJobType | null>(null);
  const [stoppingJob, setStoppingJob] = useState<RadarJobType | null>(null);
  const [processingQueue, setProcessingQueue] = useState(false);
  const [confirmOrphans, setConfirmOrphans] = useState(false);
  const [deletingOrphans, setDeletingOrphans] = useState(false);
  const [infoOpenId, setInfoOpenId] = useState<string | null>(null);
  const [showOrphanSample, setShowOrphanSample] = useState(false);
  const [workerBusy, setWorkerBusy] = useState(false);
  const workerInFlight = useRef(false);
  const pollInFlight = useRef(false);

  // Keep local state in sync when server props change (e.g. after orphan delete refresh).
  useEffect(() => {
    setConfigs(initialConfigs);
    setRuns(initialRuns);
  }, [initialConfigs, initialRuns]);

  const activeByType = useMemo(() => {
    const map = new Map<RadarJobType, RadarJobRun>();
    for (const config of configs) {
      const active = findActiveRun(runs, config.job_type);
      if (active) map.set(config.job_type, active);
    }
    return map;
  }, [configs, runs]);

  const activeRuns = useMemo(
    () =>
      configs
        .map((c) => activeByType.get(c.job_type))
        .filter(Boolean) as RadarJobRun[],
    [configs, activeByType]
  );

  const shouldPoll =
    activeRuns.length > 0 ||
    startingJob !== null ||
    processingQueue ||
    workerBusy;

  function setFeedback(text: string, nextTone: FeedbackTone = "info") {
    setMessage(text);
    setTone(nextTone);
  }

  const pollStatus = useCallback(async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    try {
      const res = await fetch("/api/radar/jobs/status", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        configs: RadarJobConfig[];
        runs: RadarJobRun[];
      };
      setConfigs(data.configs);
      setRuns(data.runs);
      // Progress lives in each job card — don't echo it in the page header.
    } catch {
      // ignore transient poll errors
    } finally {
      pollInFlight.current = false;
    }
  }, []);

  async function kickWorker() {
    if (workerInFlight.current) return;
    workerInFlight.current = true;
    setWorkerBusy(true);
    try {
      const res = await fetch("/api/radar/jobs/tick", {
        method: "POST",
        credentials: "same-origin",
      });
      const result = (await res.json().catch(() => null)) as {
        runs?: number;
        details?: string[];
        error?: string;
      } | null;
      if (!res.ok) {
        setFeedback(
          result?.error ?? `Worker failed (${res.status})`,
          "error"
        );
        return;
      }
      const details = result?.details ?? [];
      if (details.length > 0) {
        const failed = details.some((d) => d.includes("failed"));
        setFeedback(details.join(" · "), failed ? "error" : "success");
      } else if ((result?.runs ?? 0) === 0) {
        setFeedback("No queued runs to process.", "info");
      }
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Worker failed",
        "error"
      );
    } finally {
      workerInFlight.current = false;
      setWorkerBusy(false);
      await pollStatus();
      router.refresh();
    }
  }

  useEffect(() => {
    if (!shouldPoll) return;
    void pollStatus();
    const id = window.setInterval(() => {
      void pollStatus();
    }, 1500);
    return () => window.clearInterval(id);
  }, [shouldPoll, pollStatus]);

  async function startJob(jobType: RadarJobType) {
    if (activeByType.has(jobType) || startingJob === jobType) return;
    setStartingJob(jobType);
    setMessage(null);
    try {
      const { run, created } = await queueRadarJobAction(jobType);
      if (!created) {
        setFeedback(
          `${RADAR_JOB_LABELS[jobType]} is already ${run.status}.`,
          "warning"
        );
        await pollStatus();
        return;
      }
      // Optimistic: show the queued run immediately so JobProgress mounts.
      setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)]);
      void kickWorker();
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Could not start job",
        "error"
      );
    } finally {
      setStartingJob(null);
    }
  }

  async function stopJob(jobType: RadarJobType) {
    setStoppingJob(jobType);
    try {
      await stopRadarJobAction(jobType);
      setFeedback(`${RADAR_JOB_LABELS[jobType]} stopped.`, "warning");
      await pollStatus();
      router.refresh();
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Could not stop job",
        "error"
      );
    } finally {
      setStoppingJob(null);
    }
  }

  const toneClass =
    tone === "success"
      ? "text-status-success"
      : tone === "error"
        ? "text-danger"
        : tone === "warning"
          ? "text-status-warning"
          : "text-text-secondary";

  function backlogLine(config: RadarJobConfig): string | null {
    switch (config.job_type) {
      case "hubspot_crm_sync":
        return hubspotUnmatchedCount === 0
          ? "No pending review rows"
          : `${hubspotUnmatchedCount.toLocaleString("en-US")} pending · ${hubspotReviewCount.toLocaleString("en-US")} with suggestions`;
      case "bolagsverket_enrichment":
        return bolagsverketBacklog.eligibleNow === 0
          ? "No backlog"
          : `${bolagsverketBacklog.eligibleNow.toLocaleString("en-US")} ready · ${bolagsverketBacklog.neverFetched.toLocaleString("en-US")} never · ${bolagsverketBacklog.stale.toLocaleString("en-US")} stale · ${bolagsverketBacklog.financialsPending.toLocaleString("en-US")} financials`;
      case "domain_enrichment":
        if (domainEnrichmentBacklog.withoutDomain === 0) {
          return "All companies have a domain";
        }
        return domainEnrichmentBacklog.eligibleNow ===
          domainEnrichmentBacklog.withoutDomain
          ? `${domainEnrichmentBacklog.withoutDomain.toLocaleString("en-US")} without domain`
          : `${domainEnrichmentBacklog.withoutDomain.toLocaleString("en-US")} without domain · ${domainEnrichmentBacklog.eligibleNow.toLocaleString("en-US")} ready`;
      case "tech_scan":
        if (techScanBacklog.withDomainCompanies === 0) {
          return "No domains yet";
        }
        return techScanBacklog.waitingDomains === 0
          ? `${techScanBacklog.withDomainCompanies.toLocaleString("en-US")} with domain · all scanned`
          : `${techScanBacklog.withDomainCompanies.toLocaleString("en-US")} with domain · ${techScanBacklog.waitingDomains.toLocaleString("en-US")} waiting`;
      default:
        return null;
    }
  }

  function statusLabel(config: RadarJobConfig, active?: RadarJobRun): string {
    if (active) {
      if (active.status === "running") return "Running";
      if (active.status === "queued") return "Queued";
      return active.status;
    }
    if (config.paused) return "Paused";
    return "Ready";
  }

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <h1 className="text-heading-l font-semibold text-text-primary">
              Jobs
            </h1>
            <button
              type="button"
              className={iconBtn(infoOpenId === "page")}
              aria-label="About jobs"
              aria-expanded={infoOpenId === "page"}
              title="About jobs"
              onClick={() =>
                setInfoOpenId(infoOpenId === "page" ? null : "page")
              }
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-[13px] text-text-tertiary">
            Nightly pipeline · start a batch anytime
          </p>
          {infoOpenId === "page" ? (
            <p className="mt-2 rounded-md bg-surface-subtle/80 px-2 py-1.5 text-[12px] leading-snug text-text-secondary">
              {PAGE_HELP}
            </p>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={processingQueue || workerBusy}
          onClick={async () => {
            setProcessingQueue(true);
            setFeedback("Processing queue…", "info");
            try {
              await kickWorker();
            } finally {
              setProcessingQueue(false);
            }
          }}
        >
          {processingQueue || workerBusy ? "Processing…" : "Process queue"}
        </Button>
      </div>

      <div className="min-h-4 text-[13px]" role="status" aria-live="polite">
        {message ? <p className={toneClass}>{message}</p> : null}
      </div>

      <Panel>
        <ul className="divide-y divide-border-subtle">
          <li className="px-2 py-2">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-0.5">
                  <span className="px-1.5 text-[13px] font-medium text-text-primary">
                    Orphan cleanup
                  </span>
                  <button
                    type="button"
                    className={iconBtn(infoOpenId === "orphans")}
                    aria-label="About orphan cleanup"
                    onClick={() =>
                      setInfoOpenId(
                        infoOpenId === "orphans" ? null : "orphans"
                      )
                    }
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </div>
                {infoOpenId === "orphans" ? (
                  <p className="mt-1 rounded-md bg-surface-subtle/80 px-2 py-1.5 text-[12px] text-text-secondary">
                    {ORPHAN_HELP}
                  </p>
                ) : null}
                <p className="mt-0.5 px-1.5 text-[12px] text-text-tertiary">
                  {orphanCount === 0
                    ? "No orphans"
                    : `${orphanCount} orphan${orphanCount === 1 ? "" : "s"}`}
                  {orphanSample.length > 0 ? (
                    <>
                      {" · "}
                      <button
                        type="button"
                        className="text-text-link hover:underline"
                        onClick={() => setShowOrphanSample((v) => !v)}
                      >
                        {showOrphanSample ? "Hide sample" : "Show sample"}
                      </button>
                    </>
                  ) : null}
                </p>
                {showOrphanSample && orphanSample.length > 0 ? (
                  <ul className="mt-1.5 max-h-36 overflow-y-auto rounded-md bg-surface-subtle/80 text-[12px]">
                    {orphanSample.map((company) => (
                      <li
                        key={company.id}
                        className="flex flex-wrap gap-x-2 border-t border-border-subtle px-2 py-1 first:border-t-0"
                      >
                        <span className="text-text-primary">{company.name}</span>
                        <span className="text-text-tertiary">
                          {formatOrganizationNumber(
                            company.organization_number
                          )}
                        </span>
                        {company.county ? (
                          <span className="text-text-tertiary">
                            {company.county}
                          </span>
                        ) : null}
                      </li>
                    ))}
                    {orphanCount > orphanSample.length ? (
                      <li className="border-t border-border-subtle px-2 py-1 text-text-tertiary">
                        …and {orphanCount - orphanSample.length} more
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </div>
              <Button
                size="sm"
                variant="dangerSecondary"
                disabled={orphanCount === 0 || deletingOrphans}
                onClick={() => setConfirmOrphans(true)}
              >
                Delete
              </Button>
            </div>
          </li>

          <li className="px-2 py-2">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-0.5">
                  <span className="px-1.5 text-[13px] font-medium text-text-primary">
                    HubSpot review
                  </span>
                  <button
                    type="button"
                    className={iconBtn(infoOpenId === "hubspot-review")}
                    aria-label="About HubSpot review"
                    onClick={() =>
                      setInfoOpenId(
                        infoOpenId === "hubspot-review"
                          ? null
                          : "hubspot-review"
                      )
                    }
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </div>
                {infoOpenId === "hubspot-review" ? (
                  <p className="mt-1 rounded-md bg-surface-subtle/80 px-2 py-1.5 text-[12px] text-text-secondary">
                    {HUBSPOT_REVIEW_HELP}
                  </p>
                ) : null}
                <p className="mt-0.5 px-1.5 text-[12px] text-text-tertiary">
                  {hubspotUnmatchedCount === 0
                    ? "No pending rows"
                    : `${hubspotUnmatchedCount.toLocaleString("en-US")} pending · ${hubspotReviewCount.toLocaleString("en-US")} with suggestions`}
                </p>
              </div>
              <Button size="sm" variant="secondary" asChild>
                <Link href={ROUTES.radarHubspotReview}>Open</Link>
              </Button>
            </div>
          </li>
        </ul>
      </Panel>

      <Panel>
        <ul className="divide-y divide-border-subtle">
          {configs.map((config) => {
            const active = activeByType.get(config.job_type);
            const isStarting = startingJob === config.job_type;
            const isStopping = stoppingJob === config.job_type;
            const thisBusy = Boolean(active) || isStarting;
            const infoId = `job-${config.job_type}`;
            const infoOpen = infoOpenId === infoId;
            const backlog = backlogLine(config);

            return (
              <li key={config.job_type} className="px-2 py-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
                      <span className="px-1.5 text-[13px] font-medium text-text-primary">
                        {RADAR_JOB_LABELS[config.job_type]}
                      </span>
                      <button
                        type="button"
                        className={iconBtn(infoOpen)}
                        aria-label={`About ${RADAR_JOB_LABELS[config.job_type]}`}
                        aria-expanded={infoOpen}
                        onClick={() =>
                          setInfoOpenId(infoOpen ? null : infoId)
                        }
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                      <span className="text-[11px] text-text-tertiary">
                        {statusLabel(config, active)}
                        {config.schedule_enabled ? " · scheduled" : ""}
                      </span>
                    </div>
                    {infoOpen ? (
                      <p className="mt-1 rounded-md bg-surface-subtle/80 px-2 py-1.5 text-[12px] leading-snug text-text-secondary">
                        {jobHelp(config)}
                      </p>
                    ) : null}
                    {backlog ? (
                      <p className="mt-0.5 px-1.5 text-[12px] text-text-tertiary">
                        {backlog}
                      </p>
                    ) : null}
                    {active ? <JobProgress run={active} /> : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-0.5 pt-0.5">
                    <label
                      className="mr-1 flex items-center gap-1.5 text-[11px] text-text-tertiary"
                      title="Nightly schedule"
                    >
                      <Switch
                        className="scale-90"
                        checked={config.schedule_enabled}
                        disabled={thisBusy}
                        onCheckedChange={async (checked) => {
                          await setRadarJobScheduleAction(
                            config.job_type,
                            checked
                          );
                          await pollStatus();
                          router.refresh();
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="rounded-md px-1.5 py-0.5 text-[12px] text-text-link hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={thisBusy}
                      onClick={() => startJob(config.job_type)}
                    >
                      {isStarting
                        ? "…"
                        : active
                          ? active.status === "running"
                            ? "Running"
                            : "Queued"
                          : "Start"}
                    </button>
                    <button
                      type="button"
                      className="rounded-md px-1.5 py-0.5 text-[12px] text-text-tertiary hover:bg-surface-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isStopping}
                      onClick={() => stopJob(config.job_type)}
                    >
                      {isStopping ? "…" : "Stop"}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>

      <div className="flex flex-col gap-1">
        <h2 className="px-1.5 text-[13px] font-semibold text-text-primary">
          Run history
        </h2>
        {runs.length === 0 ? (
          <p className="px-1.5 py-4 text-[13px] text-text-tertiary">
            No runs yet.
          </p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {runs.map((run) => (
              <li
                key={run.id}
                className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-1.5 py-2 ${
                  run.status === "running" || run.status === "queued"
                    ? "bg-status-success-subtle/40"
                    : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
                    <span className="font-medium text-text-primary">
                      {RADAR_JOB_LABELS[run.job_type]}
                    </span>
                    <Badge variant={statusBadgeVariant(run.status)}>
                      {run.status}
                    </Badge>
                    <span className="text-[11px] text-text-tertiary">
                      {run.trigger} · {run.processed_count}
                      {run.error_count > 0
                        ? ` / ${run.error_count} err`
                        : ""}{" "}
                      · {formatRunDuration(run)}
                    </span>
                  </div>
                  {run.message || run.error_detail ? (
                    <p className="mt-0.5 truncate text-[12px] text-text-tertiary">
                      {run.error_detail ? (
                        <span className="text-danger">{run.error_detail}</span>
                      ) : (
                        run.message
                      )}
                    </p>
                  ) : null}
                </div>
                <time className="shrink-0 text-[11px] tabular-nums text-text-tertiary">
                  {formatRunCreatedAt(run.created_at)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmOrphans}
        title="Delete orphan companies?"
        message={`Permanently delete ${orphanCount} ${
          orphanCount === 1 ? "company" : "companies"
        } with no target group, prospect, list, domain, or customer match (manual and HubSpot imports are kept)? This cannot be undone.`}
        confirmLabel={deletingOrphans ? "Deleting…" : "Delete orphans"}
        onClose={() => {
          if (deletingOrphans) return;
          setConfirmOrphans(false);
        }}
        onConfirm={async () => {
          setDeletingOrphans(true);
          try {
            const { deleted } = await deleteRadarOrphansAction();
            setFeedback(
              deleted === 0
                ? "No orphans left to delete."
                : `Deleted ${deleted} orphan${deleted === 1 ? "" : "s"}.`,
              "success"
            );
            router.refresh();
          } catch (error) {
            setFeedback(
              error instanceof Error
                ? error.message
                : "Could not delete orphans",
              "error"
            );
          } finally {
            setDeletingOrphans(false);
          }
        }}
      />
    </div>
  );
}
