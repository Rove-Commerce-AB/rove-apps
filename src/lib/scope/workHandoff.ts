import "server-only";

import {
  getScopeSession,
  listScopeSessionDecisions,
} from "@/lib/scope/sessions";
import { sumRoleHours } from "@/lib/scopeTypes";
import {
  createWorkBoard,
  setWorkProjectEstimateUnit,
  setWorkProjectFixedPriceEnabled,
} from "@/lib/workBoards";
import {
  createBoardComponent,
  createWorkIssue,
  setWorkIssueEstimate,
  setWorkIssueEstimateSize,
} from "@/lib/workIssues";
import { cloudSqlPool } from "@/lib/cloudSqlPool";

function prefixFromTitle(title: string): string {
  const letters = title
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
  return letters.length >= 2 ? letters : "SCOPE";
}

export async function createWorkProjectFromScopeSession(input: {
  sessionId: string;
  customerId: string;
  createdByAppUserId: string;
  projectTitle?: string;
}): Promise<{ workProjectId: string; issueCount: number }> {
  const session = await getScopeSession(input.sessionId);
  if (!session) throw new Error("Scope session not found");
  if (session.work_project_id) {
    throw new Error("This scope session already has a Work project");
  }

  const decisions = await listScopeSessionDecisions(input.sessionId);
  const must = decisions.filter((d) => d.prio === "must");
  if (must.length === 0) {
    throw new Error("No Must features to seed into Work");
  }

  const title =
    input.projectTitle?.trim() ||
    session.title ||
    `${session.prospect_name || "Customer"} delivery`;

  const workProjectId = await createWorkBoard(
    input.customerId,
    title,
    prefixFromTitle(session.prospect_name || title),
    [input.createdByAppUserId]
  );

  if (session.estimate_mode === "tshirt") {
    await setWorkProjectEstimateUnit(workProjectId, "tshirt", {
      clearEstimates: false,
    });
    await setWorkProjectFixedPriceEnabled(workProjectId, true);
  }

  const componentNameToId = new Map<string, string>();
  let issueCount = 0;

  for (const row of must) {
    let componentId = componentNameToId.get(row.component_name);
    if (!componentId) {
      const component = await createBoardComponent(
        workProjectId,
        row.component_name
      );
      componentId = component.id;
      componentNameToId.set(row.component_name, componentId);
    }

    const hours = sumRoleHours({
      pm: row.hours_pm,
      spec: row.hours_spec,
      ux: row.hours_ux,
      be: row.hours_be,
      fe: row.hours_fe,
    });

    const descParts: string[] = [];
    if (row.description.trim()) descParts.push(row.description.trim());
    if (row.note.trim()) descParts.push(`Note: ${row.note.trim()}`);
    if (row.open_question.trim()) {
      descParts.push(`Open question: ${row.open_question.trim()}`);
    }
    descParts.push("Seeded from Rove Scope");

    const issueId = await createWorkIssue({
      boardId: workProjectId,
      title: row.name,
      description: descParts.join("\n\n"),
      componentId,
      issueType: "issue",
      assignToMe: false,
    });

    if (session.estimate_mode === "tshirt" && row.tshirt_size) {
      await setWorkIssueEstimateSize(
        workProjectId,
        issueId,
        row.tshirt_size
      );
    } else if (session.estimate_mode === "hours" && hours > 0) {
      await setWorkIssueEstimate(workProjectId, issueId, String(hours));
    }

    issueCount += 1;
  }

  await cloudSqlPool.query(
    `UPDATE scope_sessions
     SET customer_id = $2,
         work_project_id = $3,
         status = 'won'
     WHERE id = $1`,
    [input.sessionId, input.customerId, workProjectId]
  );

  return { workProjectId, issueCount };
}
