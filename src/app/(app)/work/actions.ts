"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAppUser } from "@/lib/appUsers";
import {
  addWorkBoardMember,
  archiveWorkBoard,
  createWorkBoard,
  createWorkBoardStatus,
  deleteWorkBoardStatus,
  getWorkProjectByPlannerProjectId,
  linkWorkProjectToPlannerProject,
  listLinkablePlannerProjects,
  listWorkAccessPeople,
  listWorkCustomerPeople,
  listSiblingWorkProjectsForMove,
  removeWorkBoardMember,
  renameWorkBoard,
  renameWorkBoardStatus,
  reorderWorkBoardStatuses,
  restoreWorkBoard,
  saveWorkProjectInstructions,
  saveWorkProjectProcess,
  setWorkProjectEstimateUnit,
  setWorkProjectFixedPriceEnabled,
  setWorkProjectRequiresCustomerApprover,
  setWorkProjectAllowAssignees,
  setWorkProjectPromptOnAssign,
  setWorkProjectPreferredView,
  countWorkProjectEstimates,
} from "@/lib/workBoards";
import type { WorkEstimateUnit } from "@/lib/workEstimate";
import type { WorkProcessStep } from "@/lib/workProcess";
import type { WorkBoardStatus } from "@/lib/workStatuses";
import type {
  WorkAccessPerson,
  WorkComponent,
  WorkIssuePriority,
  WorkIssueType,
  WorkPerson,
  WorkRequirementKind,
  WorkProcess,
  WorkSelectorBoard,
} from "@/lib/workTypes";
import {
  addIssueAssignee,
  addIssueComment,
  toggleIssueCommentReaction,
  addIssueLabel,
  addIssueRelation,
  addIssuePreDeployAction,
  addIssueRequirement,
  addIssueReference,
  assignOrCreateIssueComponent,
  createBoardComponent,
  deleteIssueComment,
  createWorkIssue,
  deleteWorkIssue,
  moveWorkIssueToCustomerProject,
  removeBoardComponent,
  renameBoardComponentName,
  removeIssueAssignee,
  removeIssueFile,
  removeIssueLabel,
  removeIssueRelation,
  removeIssuePreDeployAction,
  removeIssueRequirement,
  removeIssueReference,
  reorderWorkIssues,
  setIssuePreDeployActionBody,
  setIssuePreDeployActionDone,
  setIssueRequirementBody,
  setIssueRequirementDone,
  setWorkIssueComponent,
  setWorkIssueEstimate,
  setWorkIssueEstimateSize,
  setWorkIssueScopeApproved,
  setWorkIssueOwner,
  setWorkIssuePriority,
  setWorkIssueType,
  updateIssueComment,
  hideDoneIssuesFromBoard,
  setWorkIssueStatus,
  setWorkIssueTextField,
  setWorkIssueTitle,
  unhideHiddenIssuesFromBoard,
  beginIssueFileUpload,
  confirmIssueFileUpload,
  uploadIssueFile,
} from "@/lib/workIssues";
import {
  completeWorkSprint,
  createWorkSprint,
  deleteWorkSprint,
  editWorkSprint,
  startWorkSprint,
  setWorkIssueSchedule,
  setWorkIssueSprint,
} from "@/lib/workSprints";
import {
  createWorkRelease,
  editWorkRelease,
  removeWorkRelease,
  setWorkIssueRelease,
  shipWorkRelease,
} from "@/lib/workReleases";
import { generateWorkReleaseNotes } from "@/lib/workReleaseNotes";
import type { WorkRelease, WorkSprint } from "@/lib/workTypes";
import { ROUTES, workCustomerHref } from "@/lib/routes";
import type { WorkIssueStatus } from "@/lib/workStatuses";
import type { WorkRelationRole } from "@/lib/workIssueRelations";
import {
  deleteTimeOnWorkIssue,
  getWorkIssueTimeLogState,
  logTimeOnWorkIssue,
  updateTimeOnWorkIssue,
} from "@/lib/workIssueTimeLog";
import type {
  WorkIssueTimeLogEntry,
  WorkIssueTimeLogState,
} from "@/lib/workIssueTimeLogTypes";
import {
  importJiraIssueBatch,
  importJiraRelations,
  prepareJiraImport,
  type JiraImportBatchResult,
  type JiraImportIssuePayload,
  type JiraImportMappings,
  type JiraImportRelationsResult,
} from "@/lib/workJiraImport";
import type { JiraRelationEdge } from "@/lib/jiraXmlParse";

type Ok = { ok: true };
type OkBoard = { ok: true; boardId: string };
type OkIssue = { ok: true; issueId: string };
type Err = { ok: false; error: string };

function fail(error: unknown): Err {
  return {
    ok: false,
    error: error instanceof Error ? error.message : "Something went wrong",
  };
}

function revalidateBoard(_boardId?: string, _issueId?: string) {
  revalidatePath(ROUTES.work, "layout");
}

export async function listWorkCustomerPeopleAction(
  customerId: string
): Promise<WorkPerson[]> {
  try {
    return await listWorkCustomerPeople(customerId);
  } catch {
    return [];
  }
}

export async function listWorkAccessPeopleAction(
  customerId: string
): Promise<{ people: WorkAccessPerson[]; currentUserId: string | null }> {
  try {
    const [people, actor] = await Promise.all([
      listWorkAccessPeople(customerId),
      getCurrentAppUser(),
    ]);
    return { people, currentUserId: actor?.id ?? null };
  } catch {
    return { people: [], currentUserId: null };
  }
}

export async function createWorkBoardAction(
  customerId: string,
  title: string,
  prefix: string,
  memberAppUserIds?: string[],
  plannerProjectId?: string | null
): Promise<OkBoard | Err> {
  try {
    const boardId = await createWorkBoard(
      customerId,
      title,
      prefix,
      memberAppUserIds,
      plannerProjectId
    );
    revalidatePath(ROUTES.work, "layout");
    revalidatePath(workCustomerHref(customerId));
    return { ok: true, boardId };
  } catch (error) {
    return fail(error);
  }
}

export async function listLinkablePlannerProjectsAction(
  customerId: string
): Promise<{ id: string; name: string }[]> {
  try {
    return await listLinkablePlannerProjects(customerId);
  } catch {
    return [];
  }
}

export async function getWorkProjectByPlannerProjectIdAction(
  plannerProjectId: string
): Promise<{ id: string; customerId: string } | null> {
  try {
    return await getWorkProjectByPlannerProjectId(plannerProjectId);
  } catch {
    return null;
  }
}

export async function linkWorkProjectToPlannerProjectAction(
  boardId: string,
  plannerProjectId: string
): Promise<
  | (Ok & { plannerProjectId: string; plannerProjectName: string })
  | Err
> {
  try {
    const linked = await linkWorkProjectToPlannerProject(
      boardId,
      plannerProjectId
    );
    revalidateBoard(boardId);
    return { ok: true, ...linked };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkProjectPreferredViewAction(
  projectId: string,
  view: "board" | "sprint" | "timeline"
): Promise<Ok | Err> {
  try {
    await setWorkProjectPreferredView(projectId, view);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function hideDoneIssuesFromBoardAction(
  boardId: string
): Promise<{ ok: true; hiddenCount: number } | Err> {
  try {
    const hiddenCount = await hideDoneIssuesFromBoard(boardId);
    revalidateBoard(boardId);
    return { ok: true, hiddenCount };
  } catch (error) {
    return fail(error);
  }
}

export async function unhideHiddenIssuesFromBoardAction(
  boardId: string
): Promise<{ ok: true; restoredCount: number } | Err> {
  try {
    const restoredCount = await unhideHiddenIssuesFromBoard(boardId);
    revalidateBoard(boardId);
    return { ok: true, restoredCount };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkBoardMemberAction(
  boardId: string,
  appUserId: string
): Promise<Ok | Err> {
  try {
    await addWorkBoardMember(boardId, appUserId);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeWorkBoardMemberAction(
  boardId: string,
  appUserId: string
): Promise<Ok | Err> {
  try {
    await removeWorkBoardMember(boardId, appUserId);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function renameWorkBoardAction(
  boardId: string,
  title: string
): Promise<{ ok: true; title: string } | Err> {
  try {
    const renamed = await renameWorkBoard(boardId, title);
    revalidatePath(ROUTES.work, "layout");
    revalidatePath(workCustomerHref(renamed.customerId));
    return { ok: true, title: renamed.title };
  } catch (error) {
    return fail(error);
  }
}

export async function countWorkProjectEstimatesAction(
  boardId: string
): Promise<{ ok: true; count: number } | Err> {
  try {
    const count = await countWorkProjectEstimates(boardId);
    return { ok: true, count };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkProjectEstimateUnitAction(
  boardId: string,
  unit: WorkEstimateUnit
): Promise<
  | {
      ok: true;
      estimateUnit: WorkEstimateUnit;
      clearedEstimates: number;
      fixedPriceEnabled: boolean;
    }
  | Err
> {
  try {
    const result = await setWorkProjectEstimateUnit(boardId, unit, {
      clearEstimates: true,
    });
    revalidateBoard(boardId);
    return {
      ok: true,
      estimateUnit: result.estimateUnit,
      clearedEstimates: result.clearedEstimates,
      fixedPriceEnabled: result.fixedPriceEnabled,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkProjectFixedPriceEnabledAction(
  boardId: string,
  enabled: boolean
): Promise<
  | {
      ok: true;
      fixedPriceEnabled: boolean;
      requiresCustomerApprover: boolean;
    }
  | Err
> {
  try {
    const result = await setWorkProjectFixedPriceEnabled(boardId, enabled);
    revalidateBoard(boardId);
    return {
      ok: true,
      fixedPriceEnabled: result.fixedPriceEnabled,
      requiresCustomerApprover: result.requiresCustomerApprover,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkProjectRequiresCustomerApproverAction(
  boardId: string,
  enabled: boolean
): Promise<{ ok: true; requiresCustomerApprover: boolean } | Err> {
  try {
    const result = await setWorkProjectRequiresCustomerApprover(
      boardId,
      enabled
    );
    revalidateBoard(boardId);
    return { ok: true, requiresCustomerApprover: result.requiresCustomerApprover };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkProjectAllowAssigneesAction(
  boardId: string,
  enabled: boolean
): Promise<{ ok: true; allowAssignees: boolean } | Err> {
  try {
    const result = await setWorkProjectAllowAssignees(boardId, enabled);
    revalidateBoard(boardId);
    return { ok: true, allowAssignees: result.allowAssignees };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkProjectPromptOnAssignAction(
  boardId: string,
  enabled: boolean
): Promise<{ ok: true; promptOnAssign: boolean } | Err> {
  try {
    const result = await setWorkProjectPromptOnAssign(boardId, enabled);
    revalidateBoard(boardId);
    return { ok: true, promptOnAssign: result.promptOnAssign };
  } catch (error) {
    return fail(error);
  }
}

export async function saveWorkProjectInstructionsAction(
  projectId: string,
  agentsMd: string
): Promise<{ ok: true; agentsMd: string } | Err> {
  try {
    const saved = await saveWorkProjectInstructions(projectId, agentsMd);
    revalidateBoard(projectId);
    return { ok: true, agentsMd: saved };
  } catch (error) {
    return fail(error);
  }
}

export async function saveWorkProjectProcessAction(
  projectId: string,
  input: { notesMd: string; steps: WorkProcessStep[] }
): Promise<{ ok: true; process: WorkProcess } | Err> {
  try {
    const process = await saveWorkProjectProcess(projectId, input);
    revalidateBoard(projectId);
    return { ok: true, process };
  } catch (error) {
    return fail(error);
  }
}

export async function archiveWorkBoardAction(
  boardId: string
): Promise<{ ok: true; customerId: string } | Err> {
  try {
    const customerId = await archiveWorkBoard(boardId);
    revalidatePath(ROUTES.work, "layout");
    revalidatePath(workCustomerHref(customerId));
    return { ok: true, customerId };
  } catch (error) {
    return fail(error);
  }
}

export async function restoreWorkBoardAction(
  boardId: string
): Promise<{ ok: true; customerId: string } | Err> {
  try {
    const customerId = await restoreWorkBoard(boardId);
    revalidatePath(ROUTES.work, "layout");
    revalidatePath(workCustomerHref(customerId));
    return { ok: true, customerId };
  } catch (error) {
    return fail(error);
  }
}

export async function createWorkBoardStatusAction(
  boardId: string,
  name: string
): Promise<{ ok: true; status: WorkBoardStatus } | Err> {
  try {
    const status = await createWorkBoardStatus(boardId, name);
    revalidateBoard(boardId);
    return { ok: true, status };
  } catch (error) {
    return fail(error);
  }
}

export async function renameWorkBoardStatusAction(
  boardId: string,
  statusId: string,
  name: string
): Promise<{ ok: true; status: WorkBoardStatus } | Err> {
  try {
    const status = await renameWorkBoardStatus(boardId, statusId, name);
    revalidateBoard(boardId);
    return { ok: true, status };
  } catch (error) {
    return fail(error);
  }
}

export async function reorderWorkBoardStatusesAction(
  boardId: string,
  statusIds: string[]
): Promise<Ok | Err> {
  try {
    await reorderWorkBoardStatuses(boardId, statusIds);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkBoardStatusAction(
  boardId: string,
  statusId: string,
  moveToStatusId: string | null
): Promise<Ok | Err> {
  try {
    await deleteWorkBoardStatus(boardId, statusId, moveToStatusId);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createWorkIssueAction(input: {
  boardId: string;
  title: string;
  status?: WorkIssueStatus;
  issueType?: WorkIssueType;
  componentId?: string | null;
  sprintId?: string | null;
}): Promise<OkIssue | Err> {
  try {
    const issueId = await createWorkIssue(input);
    revalidateBoard(input.boardId, issueId);
    return { ok: true, issueId };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssueAction(
  boardId: string,
  issueId: string
): Promise<Ok | Err> {
  try {
    await deleteWorkIssue(boardId, issueId);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function listSiblingWorkProjectsForMoveAction(
  boardId: string
): Promise<WorkSelectorBoard[]> {
  try {
    return await listSiblingWorkProjectsForMove(boardId);
  } catch {
    return [];
  }
}

export async function moveWorkIssueToProjectAction(
  boardId: string,
  issueId: string,
  toBoardId: string
): Promise<
  | {
      ok: true;
      customerId: string;
      toBoardId: string;
      issueId: string;
      number: number;
      key: string;
    }
  | Err
> {
  try {
    const moved = await moveWorkIssueToCustomerProject(
      boardId,
      issueId,
      toBoardId
    );
    revalidateBoard(boardId);
    revalidateBoard(toBoardId);
    return { ok: true, ...moved };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueTitleAction(
  boardId: string,
  issueId: string,
  title: string
): Promise<Ok | Err> {
  try {
    await setWorkIssueTitle(boardId, issueId, title);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueOwnerAction(
  boardId: string,
  issueId: string,
  ownerAppUserId: string | null,
  ownerName: string,
  options?: { note?: string | null }
): Promise<Ok | Err> {
  try {
    await setWorkIssueOwner(
      boardId,
      issueId,
      ownerAppUserId,
      ownerName,
      options
    );
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueFieldAction(
  boardId: string,
  issueId: string,
  field: "description" | "current_state" | "next_step" | "out_of_scope",
  value: string
): Promise<Ok | Err> {
  try {
    await setWorkIssueTextField(boardId, issueId, field, value);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueEstimateAction(
  boardId: string,
  issueId: string,
  hours: string
): Promise<Ok | Err> {
  try {
    await setWorkIssueEstimate(boardId, issueId, hours);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueEstimateSizeAction(
  boardId: string,
  issueId: string,
  size: string
): Promise<Ok | Err> {
  try {
    await setWorkIssueEstimateSize(boardId, issueId, size);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkIssueScopeApprovedAction(
  boardId: string,
  issueId: string,
  approved: boolean,
  options?: { approverAppUserId?: string | null }
): Promise<
  | (Ok & {
      scopeApproved: boolean;
      scopeApproverAppUserId: string | null;
    })
  | Err
> {
  try {
    const result = await setWorkIssueScopeApproved(
      boardId,
      issueId,
      approved,
      options
    );
    revalidateBoard(boardId, issueId);
    return {
      ok: true,
      scopeApproved: result.scopeApproved,
      scopeApproverAppUserId: result.scopeApproverAppUserId,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssuePriorityAction(
  boardId: string,
  issueId: string,
  priority: WorkIssuePriority | null
): Promise<Ok | Err> {
  try {
    await setWorkIssuePriority(boardId, issueId, priority);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueTypeAction(
  boardId: string,
  issueId: string,
  issueType: WorkIssueType
): Promise<Ok | Err> {
  try {
    await setWorkIssueType(boardId, issueId, issueType);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueComponentAction(
  boardId: string,
  issueId: string,
  componentId: string | null,
  componentName: string
): Promise<Ok | Err> {
  try {
    await setWorkIssueComponent(boardId, issueId, componentId, componentName);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function assignWorkIssueComponentAction(
  boardId: string,
  issueId: string,
  name: string
): Promise<(Ok & { component: WorkComponent }) | Err> {
  try {
    const component = await assignOrCreateIssueComponent(
      boardId,
      issueId,
      name
    );
    revalidateBoard(boardId, issueId);
    return { ok: true, component };
  } catch (error) {
    return fail(error);
  }
}

export async function createWorkComponentAction(
  boardId: string,
  name: string
): Promise<(Ok & { component: WorkComponent }) | Err> {
  try {
    const component = await createBoardComponent(boardId, name);
    revalidateBoard(boardId);
    return { ok: true, component };
  } catch (error) {
    return fail(error);
  }
}

export async function renameWorkComponentAction(
  boardId: string,
  componentId: string,
  name: string
): Promise<(Ok & { component: WorkComponent }) | Err> {
  try {
    const component = await renameBoardComponentName(
      boardId,
      componentId,
      name
    );
    revalidateBoard(boardId);
    return { ok: true, component };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkComponentAction(
  boardId: string,
  componentId: string
): Promise<(Ok & { clearedIssueCount: number }) | Err> {
  try {
    const result = await removeBoardComponent(boardId, componentId);
    revalidateBoard(boardId);
    return { ok: true, clearedIssueCount: result.clearedIssueCount };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssueRequirementAction(
  boardId: string,
  issueId: string,
  body: string,
  kind: WorkRequirementKind = "acceptance"
): Promise<(Ok & { id: string; sortOrder: number }) | Err> {
  try {
    const created = await addIssueRequirement(boardId, issueId, body, kind);
    revalidateBoard(boardId, issueId);
    return { ok: true, ...created };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueRequirementBodyAction(
  boardId: string,
  issueId: string,
  requirementId: string,
  body: string
): Promise<Ok | Err> {
  try {
    await setIssueRequirementBody(boardId, issueId, requirementId, body);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueRequirementDoneAction(
  boardId: string,
  issueId: string,
  requirementId: string,
  isDone: boolean
): Promise<Ok | Err> {
  try {
    await setIssueRequirementDone(boardId, issueId, requirementId, isDone);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssueRequirementAction(
  boardId: string,
  issueId: string,
  requirementId: string
): Promise<Ok | Err> {
  try {
    await removeIssueRequirement(boardId, issueId, requirementId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssuePreDeployActionAction(
  boardId: string,
  issueId: string,
  body: string
): Promise<(Ok & { id: string; sortOrder: number }) | Err> {
  try {
    const created = await addIssuePreDeployAction(boardId, issueId, body);
    revalidateBoard(boardId, issueId);
    return { ok: true, ...created };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssuePreDeployActionBodyAction(
  boardId: string,
  issueId: string,
  actionId: string,
  body: string
): Promise<Ok | Err> {
  try {
    await setIssuePreDeployActionBody(boardId, issueId, actionId, body);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssuePreDeployActionDoneAction(
  boardId: string,
  issueId: string,
  actionId: string,
  isDone: boolean
): Promise<Ok | Err> {
  try {
    await setIssuePreDeployActionDone(boardId, issueId, actionId, isDone);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssuePreDeployActionAction(
  boardId: string,
  issueId: string,
  actionId: string
): Promise<Ok | Err> {
  try {
    await removeIssuePreDeployAction(boardId, issueId, actionId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssueReferenceAction(
  boardId: string,
  issueId: string,
  url: string,
  label: string
): Promise<(Ok & { id: string; sortOrder: number }) | Err> {
  try {
    const created = await addIssueReference(boardId, issueId, url, label);
    revalidateBoard(boardId, issueId);
    return { ok: true, ...created };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssueReferenceAction(
  boardId: string,
  issueId: string,
  referenceId: string
): Promise<Ok | Err> {
  try {
    await removeIssueReference(boardId, issueId, referenceId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssueAssigneeAction(
  boardId: string,
  issueId: string,
  appUserId: string,
  personName: string,
  options?: { note?: string | null }
): Promise<Ok | Err> {
  try {
    await addIssueAssignee(boardId, issueId, appUserId, personName, options);
    if (options?.note?.trim()) {
      revalidateBoard(boardId, issueId);
    }
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeWorkIssueAssigneeAction(
  boardId: string,
  issueId: string,
  appUserId: string,
  personName: string
): Promise<Ok | Err> {
  try {
    await removeIssueAssignee(boardId, issueId, appUserId, personName);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssueLabelAction(
  boardId: string,
  issueId: string,
  name: string
): Promise<Ok | Err> {
  try {
    await addIssueLabel(boardId, issueId, name);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeWorkIssueLabelAction(
  boardId: string,
  issueId: string,
  labelId: string,
  labelName: string
): Promise<Ok | Err> {
  try {
    await removeIssueLabel(boardId, issueId, labelId, labelName);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssueCommentAction(
  boardId: string,
  issueId: string,
  body: string
): Promise<Ok | Err> {
  try {
    await addIssueComment(boardId, issueId, body);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueCommentAction(
  boardId: string,
  issueId: string,
  commentId: string,
  body: string
): Promise<Ok | Err> {
  try {
    await updateIssueComment(boardId, issueId, commentId, body);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssueCommentAction(
  boardId: string,
  issueId: string,
  commentId: string
): Promise<Ok | Err> {
  try {
    await deleteIssueComment(boardId, issueId, commentId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function toggleWorkIssueCommentReactionAction(
  boardId: string,
  issueId: string,
  commentId: string,
  reaction: string
): Promise<Ok | Err> {
  try {
    await toggleIssueCommentReaction(boardId, issueId, commentId, reaction);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function addWorkIssueRelationAction(
  boardId: string,
  issueId: string,
  otherIssueId: string,
  role: WorkRelationRole
): Promise<Ok | Err> {
  try {
    await addIssueRelation(boardId, issueId, otherIssueId, role);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function removeWorkIssueRelationAction(
  boardId: string,
  issueId: string,
  relationId: string
): Promise<Ok | Err> {
  try {
    await removeIssueRelation(boardId, issueId, relationId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function uploadWorkIssueFileAction(
  boardId: string,
  issueId: string,
  formData: FormData
): Promise<(Ok & { id: string }) | Err> {
  try {
    const file = formData.get("file");
    if (!(file instanceof File)) throw new Error("Choose a file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const id = await uploadIssueFile(boardId, issueId, {
      name: file.name,
      type: file.type,
      size: file.size,
      bytes,
    });
    revalidateBoard(boardId, issueId);
    return { ok: true, id };
  } catch (error) {
    return fail(error);
  }
}

export async function beginWorkFileUploadAction(
  boardId: string,
  issueId: string,
  meta: { name: string; type: string; size: number }
): Promise<
  | (Ok & { mode: "legacy" })
  | (Ok & {
      mode: "signed";
      fileId: string;
      uploadUrl: string;
      contentType: string;
    })
  | Err
> {
  try {
    const started = await beginIssueFileUpload(boardId, issueId, meta);
    if (started.mode === "legacy") {
      return { ok: true, mode: "legacy" };
    }
    // DB row is inserted only on confirm (after GCS PUT), so no revalidate here.
    return { ok: true, ...started };
  } catch (error) {
    return fail(error);
  }
}

export async function confirmWorkFileUploadAction(
  boardId: string,
  issueId: string,
  file: { id: string; name: string; type: string; size: number }
): Promise<Ok | Err> {
  try {
    await confirmIssueFileUpload(boardId, issueId, file);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssueFileAction(
  boardId: string,
  issueId: string,
  fileId: string
): Promise<Ok | Err> {
  try {
    await removeIssueFile(boardId, issueId, fileId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function moveWorkIssueAction(input: {
  boardId: string;
  issueId: string;
  status: WorkIssueStatus;
  issueIds: string[];
}): Promise<Ok | Err> {
  try {
    const index = input.issueIds.indexOf(input.issueId);
    await setWorkIssueStatus(
      input.boardId,
      input.issueId,
      input.status,
      index < 0 ? input.issueIds.length : index
    );
    await reorderWorkIssues(input.boardId, input.status, input.issueIds);
    revalidateBoard(input.boardId, input.issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function reorderWorkIssuesInStatusAction(input: {
  boardId: string;
  status: WorkIssueStatus;
  issueIds: string[];
}): Promise<Ok | Err> {
  try {
    await reorderWorkIssues(input.boardId, input.status, input.issueIds);
    revalidateBoard(input.boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createWorkSprintAction(
  boardId: string,
  input: {
    title?: string;
    startsOn?: string;
    lengthDays?: number;
    as: "current" | "next";
    capacityHours?: number | null;
  }
): Promise<(Ok & { sprint: WorkSprint }) | Err> {
  try {
    const sprint = await createWorkSprint(boardId, input);
    revalidateBoard(boardId);
    return { ok: true, sprint };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkSprintAction(
  boardId: string,
  sprintId: string,
  patch: {
    title?: string;
    startsOn?: string;
    endsOn?: string;
    capacityHours?: number | null;
  }
): Promise<(Ok & { sprint: WorkSprint }) | Err> {
  try {
    const sprint = await editWorkSprint(boardId, sprintId, patch);
    revalidateBoard(boardId);
    return { ok: true, sprint };
  } catch (error) {
    return fail(error);
  }
}

export async function closeWorkSprintAction(
  boardId: string,
  sprintId: string,
  unfinishedAction: "next" | "backlog" | "leave"
): Promise<Ok | Err> {
  try {
    await completeWorkSprint(boardId, sprintId, unfinishedAction);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function startWorkSprintAction(
  boardId: string,
  sprintId: string
): Promise<(Ok & { sprint: WorkSprint }) | Err> {
  try {
    const sprint = await startWorkSprint(boardId, sprintId);
    revalidateBoard(boardId);
    return { ok: true, sprint };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkSprintAction(
  boardId: string,
  sprintId: string
): Promise<Ok | Err> {
  try {
    await deleteWorkSprint(boardId, sprintId);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkIssueSprintAction(
  boardId: string,
  issueId: string,
  sprintId: string | null
): Promise<Ok | Err> {
  try {
    await setWorkIssueSprint(boardId, issueId, sprintId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createWorkReleaseAction(
  boardId: string,
  input: {
    name: string;
    targetDate?: string | null;
  }
): Promise<(Ok & { release: WorkRelease }) | Err> {
  try {
    const release = await createWorkRelease(boardId, input);
    revalidateBoard(boardId);
    return { ok: true, release };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkReleaseAction(
  boardId: string,
  releaseId: string,
  patch: {
    name?: string;
    targetDate?: string | null;
    notesMd?: string;
  }
): Promise<(Ok & { release: WorkRelease }) | Err> {
  try {
    const release = await editWorkRelease(boardId, releaseId, patch);
    revalidateBoard(boardId);
    return { ok: true, release };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkReleaseAction(
  boardId: string,
  releaseId: string
): Promise<Ok | Err> {
  try {
    await removeWorkRelease(boardId, releaseId);
    revalidateBoard(boardId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function shipWorkReleaseAction(
  boardId: string,
  releaseId: string
): Promise<(Ok & { release: WorkRelease }) | Err> {
  try {
    const release = await shipWorkRelease(boardId, releaseId);
    revalidateBoard(boardId);
    return { ok: true, release };
  } catch (error) {
    return fail(error);
  }
}

export async function generateWorkReleaseNotesAction(
  boardId: string,
  releaseId: string
): Promise<(Ok & { notesMd: string }) | Err> {
  try {
    // Draft only — persist via updateWorkRelease / ship confirm.
    const { notesMd } = await generateWorkReleaseNotes(boardId, releaseId);
    return { ok: true, notesMd };
  } catch (error) {
    return fail(error);
  }
}

export async function setWorkIssueReleaseAction(
  boardId: string,
  issueId: string,
  releaseId: string | null
): Promise<Ok | Err> {
  try {
    await setWorkIssueRelease(boardId, issueId, releaseId);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueScheduleAction(
  boardId: string,
  issueId: string,
  startDate: string | null,
  dueDate: string | null
): Promise<Ok | Err> {
  try {
    await setWorkIssueSchedule(boardId, issueId, startDate, dueDate);
    revalidateBoard(boardId, issueId);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function getWorkIssueTimeLogAction(
  boardId: string,
  issueId: string
): Promise<WorkIssueTimeLogState> {
  try {
    return await getWorkIssueTimeLogState(boardId, issueId);
  } catch {
    return {
      canLog: false,
      cannotLogReason: "Failed to load time entries",
      currentConsultantId: null,
      roleOptions: [],
      defaultRoleId: null,
      entries: [],
      loggedHours: 0,
    };
  }
}

export async function logWorkIssueTimeAction(
  boardId: string,
  issueId: string,
  input: { hours: string; date: string; note?: string; roleId: string }
): Promise<
  | (Ok & { loggedHours: number; entries: WorkIssueTimeLogEntry[] })
  | Err
> {
  try {
    const hours = Number(String(input.hours).trim().replace(",", "."));
    if (!Number.isFinite(hours) || hours <= 0) {
      return { ok: false, error: "Enter hours greater than 0." };
    }
    if (!input.roleId.trim()) {
      return { ok: false, error: "Role is required." };
    }
    const result = await logTimeOnWorkIssue(boardId, issueId, {
      hours,
      date: input.date,
      note: input.note,
      roleId: input.roleId.trim(),
    });
    if (!result.ok) return result;
    revalidateBoard(boardId, issueId);
    return {
      ok: true,
      loggedHours: result.loggedHours,
      entries: result.entries,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function updateWorkIssueTimeEntryAction(
  boardId: string,
  issueId: string,
  entryId: string,
  input: { hours: string; date: string; note?: string }
): Promise<
  | (Ok & { loggedHours: number; entries: WorkIssueTimeLogEntry[] })
  | Err
> {
  try {
    const hours = Number(String(input.hours).trim().replace(",", "."));
    if (!Number.isFinite(hours) || hours <= 0) {
      return { ok: false, error: "Enter hours greater than 0." };
    }
    if (!input.date.trim()) {
      return { ok: false, error: "Pick a date." };
    }
    const result = await updateTimeOnWorkIssue(boardId, issueId, entryId, {
      hours,
      date: input.date.trim(),
      note: input.note,
    });
    if (!result.ok) return result;
    revalidateBoard(boardId, issueId);
    return {
      ok: true,
      loggedHours: result.loggedHours,
      entries: result.entries,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function deleteWorkIssueTimeEntryAction(
  boardId: string,
  issueId: string,
  entryId: string
): Promise<
  | (Ok & { loggedHours: number; entries: WorkIssueTimeLogEntry[] })
  | Err
> {
  try {
    const result = await deleteTimeOnWorkIssue(boardId, issueId, entryId);
    if (!result.ok) return result;
    revalidateBoard(boardId, issueId);
    return {
      ok: true,
      loggedHours: result.loggedHours,
      entries: result.entries,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function prepareJiraImportAction(
  boardId: string,
  statusMap: Record<string, string>,
  allKeys: string[]
): Promise<
  | (Ok & {
      existingKeys: string[];
      createdStatuses: { id: string; name: string }[];
      statusMap: Record<string, string>;
    })
  | Err
> {
  try {
    // Do not revalidate here: refreshing the board mid-wizard remounts the
    // page under the dialog and can surface as a client-side app crash.
    const result = await prepareJiraImport(boardId, statusMap, allKeys);
    return { ok: true, ...result };
  } catch (error) {
    return fail(error);
  }
}

export async function importJiraIssuesBatchAction(
  boardId: string,
  issues: JiraImportIssuePayload[],
  mappings: JiraImportMappings
): Promise<(Ok & JiraImportBatchResult) | Err> {
  try {
    // Skip revalidate per batch — remounting mid-import closes the wizard and
    // can surface as a full-page client exception. Relations action refreshes once.
    const result = await importJiraIssueBatch(boardId, issues, mappings);
    return { ok: true, ...result };
  } catch (error) {
    return fail(error);
  }
}

export async function importJiraRelationsAction(
  boardId: string,
  edges: JiraRelationEdge[]
): Promise<(Ok & JiraImportRelationsResult) | Err> {
  try {
    const result = await importJiraRelations(boardId, edges);
    revalidateBoard(boardId);
    return { ok: true, ...result };
  } catch (error) {
    return fail(error);
  }
}
