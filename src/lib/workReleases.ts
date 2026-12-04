import "server-only";

import { requireVisibleWorkBoard } from "@/lib/workBoards";
import type { WorkActor } from "@/lib/workAccess";
import { insertWorkIssueEvent } from "@/lib/workIssuesQueries";
import type { WorkRelease } from "@/lib/workTypes";
import {
  deleteWorkRelease as deleteWorkReleaseQuery,
  fetchWorkReleaseById,
  insertWorkRelease,
  mapWorkReleaseRow,
  markWorkReleaseReleased,
  updateWorkIssueRelease,
  updateWorkRelease,
} from "@/lib/workReleasesQueries";
async function requireBoardAccess(
  boardId: string,
  authenticatedActor?: WorkActor
) {
  const visible = await requireVisibleWorkBoard(boardId, authenticatedActor);
  if (!visible) throw new Error("Unauthorized");
  return visible;
}

function parseOptionalDate(raw: string | null | undefined): string | null {
  if (raw == null || raw.trim() === "") return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error("Target date must be YYYY-MM-DD");
  }
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== trimmed) {
    throw new Error("Target date is not a valid date");
  }
  return trimmed;
}

export async function createWorkRelease(
  boardId: string,
  input: {
    name: string;
    targetDate?: string | null;
    notesMd?: string;
  }
): Promise<WorkRelease> {
  await requireBoardAccess(boardId);
  const name = input.name.trim();
  if (!name) throw new Error("Release name is required");
  if (name.length > 120) throw new Error("Release name is too long");
  const row = await insertWorkRelease({
    boardId,
    name,
    targetDate: parseOptionalDate(input.targetDate),
    notesMd: input.notesMd?.trim() ?? "",
  });
  return mapWorkReleaseRow(row);
}

export async function editWorkRelease(
  boardId: string,
  releaseId: string,
  patch: {
    name?: string;
    targetDate?: string | null;
    notesMd?: string;
  }
): Promise<WorkRelease> {
  await requireBoardAccess(boardId);
  const next = {
    name: patch.name !== undefined ? patch.name.trim() : undefined,
    targetDate:
      patch.targetDate !== undefined
        ? parseOptionalDate(patch.targetDate)
        : undefined,
    notesMd: patch.notesMd !== undefined ? patch.notesMd.trim() : undefined,
  };
  if (next.name !== undefined && !next.name) {
    throw new Error("Release name is required");
  }
  if (next.name !== undefined && next.name.length > 120) {
    throw new Error("Release name is too long");
  }
  const row = await updateWorkRelease(boardId, releaseId, next);
  if (!row) throw new Error("Release not found");
  return mapWorkReleaseRow(row);
}

export async function removeWorkRelease(
  boardId: string,
  releaseId: string
): Promise<void> {
  await requireBoardAccess(boardId);
  const ok = await deleteWorkReleaseQuery(boardId, releaseId);
  if (!ok) throw new Error("Release not found or already released");
}

export async function shipWorkRelease(
  boardId: string,
  releaseId: string
): Promise<WorkRelease> {
  await requireBoardAccess(boardId);
  const row = await markWorkReleaseReleased(boardId, releaseId);
  if (!row) throw new Error("Release not found or already released");
  return mapWorkReleaseRow(row);
}

export async function setWorkIssueRelease(
  boardId: string,
  issueId: string,
  releaseId: string | null,
  authenticatedActor?: WorkActor
): Promise<void> {
  const { actor } = await requireBoardAccess(boardId, authenticatedActor);
  if (releaseId) {
    const release = await fetchWorkReleaseById(releaseId);
    if (!release || release.project_id !== boardId) {
      throw new Error("Release not found");
    }
  }
  const ok = await updateWorkIssueRelease(boardId, issueId, releaseId);
  if (!ok) throw new Error("Issue not found");
  await insertWorkIssueEvent({
    issueId,
    actorAppUserId: actor.id,
    kind: "release",
    summary: releaseId ? "moved to a release" : "removed from release",
  });
}
