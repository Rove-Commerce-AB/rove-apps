"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Loader2, MoreHorizontal } from "lucide-react";
import {
  addCompanyToProspectListAction,
  addRadarDomainAction,
  clearRadarProspectAction,
  deleteRadarCompanyAction,
  enrichRadarCompanyBolagsverketAction,
  scanRadarCompanyAction,
  setRadarProspectStatusAction,
  updateRadarCompanyBusinessModelAction,
} from "@/app/(app)/radar/actions";
import { SetRadarCompanyTrail } from "@/components/WorkTrailContext";
import {
  Badge,
  Button,
  ConfirmModal,
  DrawerFieldRow,
  DrawerSection,
  DrawerSelectField,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { AllabolagLink } from "@/components/radar/AllabolagLink";
import { hubspotScanPlatformMismatch } from "@/lib/radar/hubspotCrmTypes";
import { formatOrganizationNumber } from "@/lib/radar/orgNumber";
import {
  formatAnstallningsklassRange,
  formatOmsattningsklassRange,
  stripOmsattningsklassKodPrefix,
} from "@/lib/radar/scb/omsattningsklasser";
import { ROUTES } from "@/lib/routes";
import type {
  RadarBusinessModel,
  RadarCompanyDetail,
  RadarProspectList,
  RadarProspectStatus,
} from "@/lib/radar/types";

type Props = {
  company: RadarCompanyDetail;
  lists: RadarProspectList[];
  /** Drawer omits page chrome; page keeps trail + full-width layout. */
  variant?: "page" | "drawer";
  onDeleted?: () => void;
  onUpdated?: () => void;
};

type CompanyTab = "overview" | "web" | "outreach";

function QuietValue({
  value,
  hint,
  empty = "—",
  clampLines,
}: {
  value: string | null | undefined;
  hint?: string | null;
  empty?: string;
  clampLines?: number;
}) {
  const text = value?.trim();
  const [expanded, setExpanded] = useState(false);
  const needsClamp =
    Boolean(clampLines && text) &&
    text!.length > 120 &&
    !expanded;

  return (
    <div className="min-w-0">
      <div
        className={`text-sm ${
          text ? "text-text-primary" : "text-text-tertiary"
        } ${
          needsClamp
            ? "line-clamp-2"
            : clampLines
              ? "whitespace-pre-wrap"
              : "truncate"
        }`}
      >
        {text || empty}
      </div>
      {clampLines && text && text.length > 120 ? (
        <button
          type="button"
          className="mt-0.5 cursor-pointer text-[11px] text-text-link"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
      {hint ? (
        <div className="text-[11px] text-text-tertiary">{hint}</div>
      ) : null}
    </div>
  );
}

function revenueDisplay(company: RadarCompanyDetail): {
  value: string | null;
  hint: string | null;
} {
  if (company.revenue_sek != null) {
    const year = company.financials_period_end?.slice(0, 4);
    return {
      value: `${company.revenue_sek.toLocaleString("sv-SE")} SEK`,
      hint:
        company.financials_origin === "bolagsverket"
          ? `Digital annual report${year ? ` · ${year}` : ""}`
          : company.financials_origin,
    };
  }
  if (company.oms_kl != null) {
    return {
      value: formatOmsattningsklassRange(company.oms_kl),
      hint: "SCB class",
    };
  }
  if (company.oms_kl_label) {
    return {
      value: stripOmsattningsklassKodPrefix(company.oms_kl_label),
      hint: "SCB class",
    };
  }
  return { value: null, hint: null };
}

function employeesDisplay(company: RadarCompanyDetail): {
  value: string | null;
  hint: string | null;
} {
  if (
    company.employee_count != null &&
    company.financials_origin === "bolagsverket"
  ) {
    return {
      value: company.employee_count.toLocaleString("en-US"),
      hint: "From annual report",
    };
  }
  if (company.anst_kl != null) {
    return {
      value: formatAnstallningsklassRange(company.anst_kl),
      hint: "SCB class",
    };
  }
  if (company.anst_kl_label?.trim()) {
    return { value: company.anst_kl_label.trim(), hint: "SCB class" };
  }
  if (company.employee_count != null) {
    return {
      value: company.employee_count.toLocaleString("en-US"),
      hint: null,
    };
  }
  return { value: null, hint: null };
}

function profitSectionHint(company: RadarCompanyDetail): string | null {
  if (company.profit_sek != null || company.operating_profit_sek != null) {
    return null;
  }
  if (company.financials_status === "none") {
    return "No digital annual report at Bolagsverket";
  }
  if (company.financials_status === "error") {
    return "Could not fetch annual report";
  }
  if (company.financials_status == null) {
    return "Not fetched yet — use Refresh";
  }
  return null;
}

function sourceBadge(source: string): string {
  if (source === "bolagsverket") return "Src · BV";
  if (source === "scb_api" || source.startsWith("scb")) return "Src · SCB";
  return `Src · ${source}`;
}

function financialsBadge(origin: string): string {
  if (origin === "bolagsverket") return "Fin · BV";
  if (origin === "scb") return "Fin · SCB";
  if (origin === "demo") return "Fin · demo";
  if (origin === "licensed") return "Fin · licensed";
  return `Fin · ${origin}`;
}

export function RadarCompanyDetailClient({
  company,
  lists,
  variant = "page",
  onDeleted,
  onUpdated,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<CompanyTab>("overview");
  const [hostname, setHostname] = useState("");
  const [listId, setListId] = useState(lists[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [prospectStatus, setProspectStatus] = useState<
    RadarProspectStatus | null
  >(company.prospect_status);
  const [prospectPending, setProspectPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [enrichingBv, setEnrichingBv] = useState(false);
  const [bvFeedback, setBvFeedback] = useState<string | null>(null);
  const [bvFeedbackError, setBvFeedbackError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(
    null
  );

  useEffect(() => {
    setProspectStatus(company.prospect_status);
  }, [company.prospect_status]);

  useEffect(() => {
    setListId((prev) => prev || lists[0]?.id || "");
  }, [lists]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Element | null;
      if (t?.closest?.("[data-company-menu]")) return;
      setMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const deleteMessage = useMemo(() => {
    const bits: string[] = [];
    if (company.audience_names.length > 0) {
      bits.push(
        `${company.audience_names.length} target group link${
          company.audience_names.length === 1 ? "" : "s"
        }`
      );
    }
    if (company.domains.length > 0) {
      bits.push(
        `${company.domains.length} domain${
          company.domains.length === 1 ? "" : "s"
        }`
      );
    }
    if (company.technologies_detail.length > 0) {
      bits.push("technology scan results");
    }
    if (prospectStatus) {
      bits.push(`prospect status (${prospectStatus})`);
    }
    const related =
      bits.length > 0 ? ` This also removes ${bits.join(", ")}.` : "";
    return `Permanently delete ${company.name}?${related} This cannot be undone.`;
  }, [company, prospectStatus]);

  function refresh() {
    onUpdated?.();
    startTransition(() => router.refresh());
  }

  async function markProspect(status: RadarProspectStatus) {
    setError(null);
    setFeedback(null);
    setProspectPending(true);
    const previous = prospectStatus;
    setProspectStatus(status);
    try {
      await setRadarProspectStatusAction({
        companyId: company.id,
        status,
      });
      setFeedback(
        status === "interesting"
          ? "Marked as interesting."
          : "Marked as irrelevant."
      );
      refresh();
    } catch (cause) {
      setProspectStatus(previous);
      setError(
        cause instanceof Error ? cause.message : "Could not update prospect"
      );
    } finally {
      setProspectPending(false);
    }
  }

  async function clearProspect() {
    setError(null);
    setFeedback(null);
    setProspectPending(true);
    const previous = prospectStatus;
    setProspectStatus(null);
    try {
      await clearRadarProspectAction(company.id);
      setFeedback("Prospect status cleared.");
      refresh();
    } catch (cause) {
      setProspectStatus(previous);
      setError(
        cause instanceof Error ? cause.message : "Could not clear prospect"
      );
    } finally {
      setProspectPending(false);
    }
  }

  async function removeCompany() {
    setError(null);
    setDeleting(true);
    try {
      await deleteRadarCompanyAction(company.id);
      if (onDeleted) {
        onDeleted();
      } else {
        router.push(ROUTES.radarCompanies);
      }
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete company"
      );
    } finally {
      setDeleting(false);
    }
  }

  const revenue = revenueDisplay(company);
  const employees = employeesDisplay(company);
  const emptyProfitHint = profitSectionHint(company);
  const isDrawer = variant === "drawer";

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      {prospectStatus === "interesting" ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending || deleting || prospectPending}
          onClick={() => void clearProspect()}
        >
          {prospectPending ? "Saving…" : "Interesting ✓"}
        </Button>
      ) : (
        <Button
          size="sm"
          disabled={pending || deleting || prospectPending}
          onClick={() => void markProspect("interesting")}
        >
          {prospectPending ? "Saving…" : "Mark interesting"}
        </Button>
      )}
      <div className="relative" data-company-menu>
        <button
          type="button"
          aria-label="More company actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="cursor-pointer rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-bg-muted hover:text-text-primary"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setMenuPos({ top: rect.bottom + 4, left: rect.right - 176 });
            setMenuOpen((open) => !open);
          }}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
        {menuOpen && menuPos && typeof document !== "undefined"
          ? createPortal(
              <div
                data-company-menu
                role="menu"
                className="fixed z-[60] min-w-44 rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
                style={{ top: menuPos.top, left: Math.max(8, menuPos.left) }}
              >
                {prospectStatus === "irrelevant" ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full px-3 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
                    disabled={prospectPending}
                    onClick={() => {
                      setMenuOpen(false);
                      void clearProspect();
                    }}
                  >
                    Clear irrelevant
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full px-3 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
                    disabled={prospectPending}
                    onClick={() => {
                      setMenuOpen(false);
                      void markProspect("irrelevant");
                    }}
                  >
                    Mark irrelevant
                  </button>
                )}
                <div className="my-1 border-t border-border-subtle" />
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full px-3 py-1.5 text-left text-body-m text-danger hover:bg-danger/10"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDelete(true);
                  }}
                >
                  Remove company
                </button>
              </div>,
              document.body
            )
          : null}
      </div>
    </div>
  );

  const metaBadges = (
    <div className="flex flex-wrap gap-1.5">
      {company.is_demo ? <Badge variant="warning">Demo</Badge> : null}
      <Badge variant="muted">{sourceBadge(company.source)}</Badge>
      <Badge variant="muted">
        {financialsBadge(company.financials_origin)}
      </Badge>
      {company.bolagsverket_status ? (
        <Badge
          variant={
            company.bolagsverket_status === "ok"
              ? "success"
              : company.bolagsverket_status === "error"
                ? "warning"
                : "muted"
          }
        >
          BV · {company.bolagsverket_status}
        </Badge>
      ) : null}
      {company.matched_customer_name ? (
        <Badge variant="success">Customer</Badge>
      ) : (
        <Badge variant="active">New</Badge>
      )}
      {prospectStatus ? (
        <Badge
          variant={prospectStatus === "interesting" ? "success" : "muted"}
        >
          {prospectStatus === "interesting" ? "Interesting" : "Irrelevant"}
        </Badge>
      ) : null}
    </div>
  );

  const overviewTab = (
    <>
      <DrawerSection title="Properties" first>
        <DrawerFieldRow label="SNI">
          <QuietValue
            value={`${company.sni_code ?? ""} ${company.sni_description ?? ""}`}
          />
        </DrawerFieldRow>
        <DrawerFieldRow label="Legal form">
          <QuietValue value={company.legal_form} />
        </DrawerFieldRow>
        <DrawerFieldRow label="Municipality">
          <QuietValue value={company.municipality} />
        </DrawerFieldRow>
        <DrawerFieldRow label="Registered">
          <QuietValue value={company.registration_date} />
        </DrawerFieldRow>
        <DrawerFieldRow label="Operating">
          <QuietValue
            value={
              company.is_operating == null
                ? null
                : company.is_operating
                  ? "Yes"
                  : "No"
            }
          />
        </DrawerFieldRow>
        <DrawerFieldRow label="Activity">
          <QuietValue
            clampLines={2}
            value={company.activity_description?.replace(/\s+/g, " ")}
          />
        </DrawerFieldRow>
        <DrawerFieldRow label="Employees">
          <QuietValue value={employees.value} hint={employees.hint} />
        </DrawerFieldRow>
        <DrawerFieldRow label="Target groups">
          <QuietValue value={company.audience_names.join(", ") || null} />
        </DrawerFieldRow>
        <DrawerFieldRow label="Business model">
          <DrawerSelectField
            value={company.business_model ?? "__unset"}
            onValueChange={async (v) => {
              await updateRadarCompanyBusinessModelAction(
                company.id,
                v === "__unset" ? null : (v as RadarBusinessModel)
              );
              refresh();
            }}
            options={[
              { value: "__unset", label: "Not set" },
              { value: "d2c", label: "D2C" },
              { value: "b2b", label: "B2B" },
              { value: "wholesale", label: "Wholesale" },
              { value: "other", label: "Other" },
            ]}
          />
        </DrawerFieldRow>
      </DrawerSection>

      <DrawerSection
        title="Financials"
        hint="Exact figures need a digital annual report"
        action={
          <Button
            size="sm"
            variant="secondary"
            disabled={enrichingBv || pending}
            onClick={async () => {
              setBvFeedback(null);
              setBvFeedbackError(false);
              setEnrichingBv(true);
              try {
                const result = await enrichRadarCompanyBolagsverketAction(
                  company.id
                );
                if (!result.ok) {
                  setBvFeedback(result.message);
                  setBvFeedbackError(true);
                } else {
                  setBvFeedback(result.message);
                  setBvFeedbackError(false);
                  refresh();
                }
              } catch (e) {
                setBvFeedback(
                  e instanceof Error
                    ? e.message
                    : "Could not refresh from Bolagsverket"
                );
                setBvFeedbackError(true);
              } finally {
                setEnrichingBv(false);
              }
            }}
          >
            {enrichingBv ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                Fetching…
              </span>
            ) : (
              "Refresh"
            )}
          </Button>
        }
      >
        <DrawerFieldRow label="Revenue">
          <QuietValue value={revenue.value} hint={revenue.hint} />
        </DrawerFieldRow>
        <DrawerFieldRow label="Operating profit">
          <QuietValue
            value={
              company.operating_profit_sek == null
                ? null
                : `${company.operating_profit_sek.toLocaleString("sv-SE")} SEK`
            }
          />
        </DrawerFieldRow>
        <DrawerFieldRow label="Net profit">
          <QuietValue
            value={
              company.profit_sek == null
                ? null
                : `${company.profit_sek.toLocaleString("sv-SE")} SEK`
            }
          />
        </DrawerFieldRow>
        {emptyProfitHint && !bvFeedback ? (
          <p className="mt-1 inline-flex flex-wrap items-center gap-1.5 text-[11px] text-text-tertiary">
            <span>{emptyProfitHint}</span>
            <AllabolagLink
              organizationNumber={company.organization_number}
              variant="text"
              className="text-[11px]"
            />
          </p>
        ) : null}
        {bvFeedback ? (
          <p
            className={`mt-3 rounded-md border px-2.5 py-1.5 text-sm ${
              bvFeedbackError
                ? "border-danger/30 bg-danger/5 text-danger"
                : "border-border-subtle bg-bg-muted/40 text-text-secondary"
            }`}
            role={bvFeedbackError ? "alert" : "status"}
          >
            {bvFeedback}
          </p>
        ) : null}
      </DrawerSection>
    </>
  );

  const webTab = (
    <>
      <DrawerSection title="Domains" first>
        <ul className="mb-2 flex flex-col gap-1.5 text-sm">
          {company.domains.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center gap-2 text-text-secondary"
            >
              <span className="text-text-primary">{d.hostname}</span>
              {d.is_primary ? <Badge variant="muted">Primary</Badge> : null}
              <Badge variant="muted">{d.source}</Badge>
              <Badge variant="muted">{d.scan_status}</Badge>
              {d.scan_error ? (
                <span
                  className="max-w-[14rem] truncate text-[12px] text-danger"
                  title={d.scan_error}
                >
                  {d.scan_error}
                </span>
              ) : null}
            </li>
          ))}
          {company.domains.length === 0 ? (
            <li className="text-text-tertiary">No domains yet.</li>
          ) : null}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            placeholder="example.com"
            value={hostname}
            onChange={(e) => setHostname(e.target.value)}
          />
          <Button
            size="sm"
            disabled={!hostname.trim() || pending}
            onClick={async () => {
              setError(null);
              try {
                await addRadarDomainAction({
                  companyId: company.id,
                  hostname,
                  isPrimary: company.domains.length === 0,
                });
                setHostname("");
                refresh();
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not add domain"
                );
              }
            }}
          >
            Add domain
          </Button>
        </div>
      </DrawerSection>

      <DrawerSection title="HubSpot CRM">
        {company.hubspot_platforms.length === 0 &&
        company.hubspot_partners.length === 0 ? (
          <p className="text-sm text-text-tertiary">
            No Platforms or Partner synced from HubSpot yet. Run HubSpot CRM
            sync from Jobs.
          </p>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <DrawerFieldRow label="Platforms">
              {company.hubspot_platforms.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {company.hubspot_platforms.map((platform) => (
                    <Badge key={platform} variant="muted">
                      {platform}
                    </Badge>
                  ))}
                </div>
              ) : (
                <QuietValue value={null} />
              )}
            </DrawerFieldRow>
            <DrawerFieldRow label="Partner">
              {company.hubspot_partners.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {company.hubspot_partners.map((partner) => (
                    <Badge key={partner} variant="muted">
                      {partner}
                    </Badge>
                  ))}
                </div>
              ) : (
                <QuietValue value={null} />
              )}
            </DrawerFieldRow>
            {company.hubspot_crm_synced_at ? (
              <p className="text-[12px] text-text-tertiary">
                Synced{" "}
                {new Date(company.hubspot_crm_synced_at).toLocaleString(
                  "sv-SE"
                )}
              </p>
            ) : null}
          </div>
        )}
      </DrawerSection>

      <DrawerSection
        title="Technologies"
        action={
          <Button
            size="sm"
            variant="secondary"
            disabled={company.domains.length === 0 || scanning}
            title={
              company.domains.length === 0
                ? "Add a domain before scanning"
                : "Scan company domains for technology"
            }
            onClick={async () => {
              setScanFeedback(null);
              setError(null);
              setScanning(true);
              try {
                const result = await scanRadarCompanyAction(company.id);
                if (result.scan_status === "failed") {
                  setScanFeedback(
                    result.scan_error
                      ? `Scan failed: ${result.scan_error}`
                      : "Scan failed — try again."
                  );
                } else if (result.technologies.length === 0) {
                  setScanFeedback("No matching technology found.");
                } else {
                  setScanFeedback(`Found ${result.technologies.join(", ")}.`);
                }
                refresh();
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not scan technology"
                );
              } finally {
                setScanning(false);
              }
            }}
          >
            {scanning ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                Scanning…
              </span>
            ) : company.technologies_detail.some(
                (t) => t.outcome === "identified"
              ) ? (
              "Scan again"
            ) : (
              "Scan"
            )}
          </Button>
        }
      >
        {hubspotScanPlatformMismatch(
          company.hubspot_platforms,
          company.technologies_detail
            .filter((t) => t.outcome === "identified")
            .map((t) => t.technology_name)
        ) ? (
          <p
            className="mb-2 rounded-md border border-status-warning/30 bg-status-warning-subtle px-2.5 py-1.5 text-sm text-status-warning"
            role="status"
          >
            HubSpot platforms and scanned technologies look different — review
            both sources.
          </p>
        ) : null}
        <ul className="flex flex-col gap-1.5 text-sm">
          {company.technologies_detail.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <span className="text-text-primary">{t.technology_name}</span>
              <Badge
                variant={t.outcome === "identified" ? "success" : "warning"}
              >
                {t.outcome}
              </Badge>
              <span className="text-text-tertiary">
                {t.source} · {(t.confidence * 100).toFixed(0)}% ·{" "}
                {t.hostname ?? "—"}
              </span>
            </li>
          ))}
          {company.technologies_detail.length === 0 ? (
            <li className="text-text-tertiary">
              {company.domains.length === 0
                ? "Add a domain, then scan for technology."
                : "No scan results yet."}
            </li>
          ) : null}
        </ul>
        {scanFeedback ? (
          <p className="mt-2 text-sm text-text-secondary" role="status">
            {scanFeedback}
          </p>
        ) : null}
      </DrawerSection>

      <DrawerSection title="Contacts">
        <ul className="flex flex-col gap-1.5 text-sm">
          {(company.contacts ?? []).map((c) => (
            <li key={c.id} className="text-text-secondary">
              <span className="text-text-primary">
                {c.name ?? c.email ?? "Contact"}
              </span>
              {c.title ? (
                <span className="text-text-tertiary"> · {c.title}</span>
              ) : null}
              {c.email ? (
                <span className="block text-[12px] text-text-link">
                  {c.email}
                </span>
              ) : null}
              {c.phone ? (
                <span className="block text-[12px] text-text-tertiary">
                  {c.phone}
                </span>
              ) : null}
            </li>
          ))}
          {(company.contacts ?? []).length === 0 ? (
            <li className="text-text-tertiary">
              No contacts yet — appear after a tech scan when Gemini can read
              the page.
            </li>
          ) : null}
        </ul>
      </DrawerSection>
    </>
  );

  const outreachTab = (
    <DrawerSection title="Outreach" first>
      <ul className="mb-3 flex flex-col gap-1 text-sm text-text-secondary">
        {company.offer_signals.map((s) => (
          <li key={s}>· {s}</li>
        ))}
      </ul>
      {lists.length > 0 ? (
        <DrawerFieldRow label="Prospect list">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <DrawerSelectField
                value={listId}
                onValueChange={setListId}
                options={lists.map((l) => ({
                  value: l.id,
                  label: l.name,
                }))}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={!listId || pending}
              onClick={async () => {
                await addCompanyToProspectListAction({
                  listId,
                  companyId: company.id,
                });
                setFeedback("Added to list.");
                refresh();
              }}
            >
              Add
            </Button>
          </div>
        </DrawerFieldRow>
      ) : (
        <p className="text-sm text-text-tertiary">No prospect lists yet.</p>
      )}
    </DrawerSection>
  );

  const body = (
    <div
      className={
        isDrawer
          ? "flex min-h-0 flex-1 flex-col"
          : "flex flex-col"
      }
    >
      {!isDrawer ? (
        <div className="flex flex-wrap items-start justify-between gap-3 px-1 pb-3">
          <div className="min-w-0">
            <h1 className="truncate text-heading-l text-text-primary">
              {company.name}
            </h1>
            <p className="mt-0.5 inline-flex flex-wrap items-center gap-1.5 text-sm text-text-secondary">
              <span className="inline-flex items-center gap-1">
                {formatOrganizationNumber(company.organization_number)}
                <AllabolagLink
                  organizationNumber={company.organization_number}
                />
              </span>
              {company.county ? (
                <span className="text-text-tertiary">· {company.county}</span>
              ) : null}
            </p>
          </div>
          {headerActions}
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-6 py-2.5">
          {headerActions}
        </div>
      )}

      <div
        className={`flex shrink-0 flex-wrap gap-1.5 ${
          isDrawer ? "px-6 pt-3" : "px-1"
        }`}
      >
        {metaBadges}
      </div>

      {error ? (
        <p
          role="alert"
          className={`pt-2 text-sm text-danger ${isDrawer ? "px-6" : "px-1"}`}
        >
          {error}
        </p>
      ) : null}
      {feedback ? (
        <p
          className={`pt-2 text-sm text-text-secondary ${
            isDrawer ? "px-6" : "px-1"
          }`}
          role="status"
        >
          {feedback}
        </p>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as CompanyTab)}
        className={
          isDrawer
            ? "mt-2 flex min-h-0 flex-1 flex-col"
            : "mt-3 flex flex-col"
        }
      >
        <TabsList
          className={`!gap-0 shrink-0 ${isDrawer ? "px-6" : "px-1"}`}
        >
          <TabsTrigger value="overview" className="px-3 !px-3">
            Overview
          </TabsTrigger>
          <TabsTrigger value="web" className="px-3 !px-3">
            Web
          </TabsTrigger>
          <TabsTrigger value="outreach" className="px-3 !px-3">
            Outreach
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="overview"
          className={
            isDrawer
              ? "mt-0 min-h-0 flex-1 overflow-y-auto pb-6"
              : "mt-0 pb-4"
          }
        >
          {overviewTab}
        </TabsContent>
        <TabsContent
          value="web"
          className={
            isDrawer
              ? "mt-0 min-h-0 flex-1 overflow-y-auto pb-6"
              : "mt-0 pb-4"
          }
        >
          {webTab}
        </TabsContent>
        <TabsContent
          value="outreach"
          className={
            isDrawer
              ? "mt-0 min-h-0 flex-1 overflow-y-auto pb-6"
              : "mt-0 pb-4"
          }
        >
          {outreachTab}
        </TabsContent>
      </Tabs>

      <ConfirmModal
        isOpen={confirmDelete}
        title="Remove company?"
        message={deleteMessage}
        confirmLabel={deleting ? "Removing…" : "Remove"}
        onClose={() => {
          if (deleting) return;
          setConfirmDelete(false);
        }}
        onConfirm={removeCompany}
      />
    </div>
  );

  if (isDrawer) {
    return body;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col pb-10">
      <SetRadarCompanyTrail companyName={company.name} />
      {body}
    </div>
  );
}
