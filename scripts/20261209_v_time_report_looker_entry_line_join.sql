-- Fix v_time_report_looker hour inflation after Work join (20261207).
--
-- time_report_entry_lines.id is reused across weeks (PK is
-- consultant_id, iso_year, iso_week, id). Joining only on id fans out
-- each entry by the number of carried-forward weeks (e.g. 6× → Looker
-- shows 6h per day when 1h was reported).
--
-- Also tighten Work join to a single COALESCE equality (avoid OR fan-out
-- when line FK and work: key disagree).
--
-- Safe to rerun. Does not modify underlying tables.

CREATE OR REPLACE VIEW v_time_report_looker AS
SELECT
  tre.id,
  tre.entry_date AS "EntryDate",
  to_char(tre.entry_date::timestamptz, 'YYYY-MM') AS "EntryDateYYYYMM",
  date_trunc('week', tre.entry_date::timestamptz) AS "EntryWeek",
  tre.hours AS "Hours",
  COALESCE(tre.pm_edited_hours, tre.hours) AS "SumOfHours",
  CASE
    WHEN p.billing_type = 'fixed' THEN NULL::numeric(10, 2)
    ELSE tre.rate_snapshot
  END AS "Rate",
  CASE
    WHEN p.billing_type = 'fixed' THEN 0::numeric
    ELSE COALESCE(tre.pm_edited_hours, tre.hours)
      * COALESCE(tre.rate_snapshot, 0::numeric)
  END AS "Income",
  tre.internal_comment AS "EntryNote",
  c.id::text AS "ConsultantId",
  c.name AS "ConsultantName",
  c.is_external AS "ExternalConsultant",
  cu.id::text AS "CustomerId",
  cu.name AS "CustomerName",
  cu.account_manager_id::text AS "AccountManagerId",
  am.name AS "AccountManagerName",
  p.id::text AS "ProjectId",
  p.name AS "ProjectName",
  p.billing_type AS "BillingType",
  p.project_manager_id::text AS "ProjectManagerId",
  pm.name AS "ProjectManagerName",
  r.id::text AS "RoleId",
  COALESCE(tre.role_name_snapshot, r.name) AS "RoleName",
  t.id::text AS "TeamId",
  t.name AS "TeamName",
  COALESCE(ji.jira_key, ck.clickup_id::text, wk.work_key) AS "JiraKey",
  COALESCE(ji.summary, ck.summary, wi.title) AS "JiraSummary",
  CASE
    WHEN ji.jira_key IS NOT NULL THEN
      (ji.jira_key || ' – ') || COALESCE(ji.summary, '')
    WHEN ck.clickup_id IS NOT NULL THEN
      (ck.clickup_id::text || ' – ') || COALESCE(ck.summary, '')
    WHEN wk.work_key IS NOT NULL THEN
      (wk.work_key || ' – ') || COALESCE(wi.title, '')
    ELSE NULL
  END AS "JiraKeyAndSummary",
  COALESCE(ji.parent_key, ck.parent_key) AS "JiraParentKey",
  COALESCE(ji.parent_summary, ck.parent_summary) AS "JiraParentSummary",
  CASE
    WHEN ji.parent_key IS NOT NULL THEN
      (ji.parent_key || ' – ') || COALESCE(ji.parent_summary, '')
    WHEN ck.parent_key IS NOT NULL THEN
      (ck.parent_key || ' – ') || COALESCE(ck.parent_summary, '')
    ELSE NULL
  END AS "JiraParentKeyAndSummary",
  COALESCE(ji.status, ck.status, ws.name) AS "JiraStatus",
  COALESCE(ji.issue_type, ck.issue_type, wi.issue_type) AS "JiraType",
  COALESCE(
    ji.original_estimate_hours,
    ck.original_estimate_hours,
    wi.estimate_hours
  ) AS "JiraEstimate",
  dw.work_item_id AS "DevOpsId",
  dw.title AS "DevOpsTitle",
  CASE
    WHEN dw.work_item_id IS NOT NULL THEN
      (dw.work_item_id::text || ' – ') || COALESCE(dw.title, '')
    ELSE NULL
  END AS "DevOpsIdAndTitle",
  dw.project AS "DevOpsProjectCode",
  tre.description AS "Description",
  tre.display_order AS "TaskId",
  CASE
    WHEN p.type = 'customer'::project_type THEN true
    ELSE false
  END AS "Billable",
  tre.pm_edited_hours AS "PMEditedHours",
  tre.pm_edited_comment AS "PMEditedComment",
  tre.created_at AS "EntryCreatedAt",
  date_trunc('month', tre.created_at)
    > date_trunc('month', tre.entry_date::timestamptz) AS "LateEntry",
  ck.clickup_id AS "ClickUpId",
  ck.summary AS "ClickUpSummary",
  CASE
    WHEN ck.clickup_id IS NOT NULL THEN
      (ck.clickup_id || ' – ') || COALESCE(ck.summary, '')
    ELSE NULL
  END AS "ClickUpIdAndSummary",
  ck.status AS "ClickUpStatus",
  ck.issue_type AS "ClickUpType",
  ck.original_estimate_hours AS "ClickUpEstimate",
  ck.url AS "ClickUpUrl",
  COALESCE(tre.currency_snapshot, cu.billing_currency, 'SEK') AS "Currency",
  wk.work_key AS "WorkId",
  wi.title AS "WorkSummary",
  CASE
    WHEN wk.work_key IS NOT NULL THEN
      (wk.work_key || ' – ') || COALESCE(wi.title, '')
    ELSE NULL
  END AS "WorkIdAndSummary",
  ws.name AS "WorkStatus",
  wi.issue_type AS "WorkType",
  wi.estimate_hours AS "WorkEstimate"
FROM time_report_entries tre
LEFT JOIN consultants c ON c.id = tre.consultant_id
LEFT JOIN customers cu ON cu.id = tre.customer_id
LEFT JOIN projects p ON p.id = tre.project_id
LEFT JOIN roles r ON r.id = tre.role_id
LEFT JOIN teams t ON t.id = c.team_id
LEFT JOIN consultants am ON am.id = cu.account_manager_id
LEFT JOIN consultants pm ON pm.id = p.project_manager_id
LEFT JOIN jira_issues ji
  ON ji.jira_key = regexp_replace(tre.jira_devops_key, '^jira:', '')
 AND tre.jira_devops_key LIKE 'jira:%'
LEFT JOIN clickup ck
  ON ck.clickup_id = regexp_replace(tre.jira_devops_key, '^clickup:', '')
 AND tre.jira_devops_key LIKE 'clickup:%'
LEFT JOIN devops_work_items dw
  ON dw.work_item_id::text = regexp_replace(tre.jira_devops_key, '^devops:', '')
 AND tre.jira_devops_key LIKE 'devops:%'
-- Line ids are reused across weeks; match consultant + ISO week of the entry.
LEFT JOIN time_report_entry_lines trel
  ON trel.id = tre.entry_line_id
 AND trel.consultant_id = tre.consultant_id
 AND trel.iso_year = EXTRACT(ISOYEAR FROM tre.entry_date)::int
 AND trel.iso_week = EXTRACT(WEEK FROM tre.entry_date)::int
LEFT JOIN work_issues wi ON wi.id = COALESCE(
  trel.work_issue_id,
  CASE
    WHEN tre.jira_devops_key LIKE 'work:%'
      THEN NULLIF(regexp_replace(tre.jira_devops_key, '^work:', ''), '')::uuid
    ELSE NULL
  END
)
LEFT JOIN work_projects wproj ON wproj.id = wi.project_id
LEFT JOIN work_project_statuses ws ON ws.id = wi.status
LEFT JOIN LATERAL (
  SELECT
    CASE
      WHEN wi.id IS NULL THEN NULL
      WHEN NULLIF(TRIM(wproj.prefix), '') IS NOT NULL THEN
        TRIM(wproj.prefix) || '-' || wi.number::text
      ELSE wi.number::text
    END AS work_key
) wk ON true;

COMMENT ON VIEW v_time_report_looker IS
  'Time report export for Looker. Jira*/ClickUp*/DevOps*/Work* task links from jira_devops_key; Work also via entry_line.work_issue_id (joined on consultant+ISO week). Work coalesced into Jira* when jira/clickup absent.';
