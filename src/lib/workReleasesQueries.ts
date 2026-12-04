import { cloudSqlPool } from "@/lib/cloudSqlPool";
import { pgDateToDateOnly } from "@/lib/pgDateOnly";

export type WorkReleaseStatus = "planned" | "released";

export type WorkReleaseRow = {
  id: string;
  project_id: string;
  name: string;
  target_date: Date | string | null;
  status: WorkReleaseStatus;
  released_at: Date | string | null;
  notes_md: string;
};

function toDateOnly(value: Date | string | null): string | null {
  if (value == null) return null;
  return pgDateToDateOnly(value);
}

export function mapWorkReleaseRow(row: WorkReleaseRow) {
  return {
    id: row.id,
    name: row.name,
    targetDate: toDateOnly(row.target_date),
    status: row.status,
    releasedAt:
      row.released_at == null
        ? null
        : new Date(row.released_at).toISOString(),
    notesMd: row.notes_md ?? "",
  };
}

export async function fetchWorkReleasesForBoard(
  boardId: string
): Promise<WorkReleaseRow[]> {
  const { rows } = await cloudSqlPool.query<WorkReleaseRow>(
    `SELECT id, project_id, name, target_date, status, released_at, notes_md
     FROM work_releases
     WHERE project_id = $1
     ORDER BY
       CASE status
         WHEN 'planned' THEN 0
         ELSE 1
       END,
       target_date ASC NULLS LAST,
       name ASC`,
    [boardId]
  );
  return rows;
}

export async function fetchWorkReleaseById(
  releaseId: string
): Promise<WorkReleaseRow | null> {
  const { rows } = await cloudSqlPool.query<WorkReleaseRow>(
    `SELECT id, project_id, name, target_date, status, released_at, notes_md
     FROM work_releases
     WHERE id = $1`,
    [releaseId]
  );
  return rows[0] ?? null;
}

export async function insertWorkRelease(input: {
  boardId: string;
  name: string;
  targetDate: string | null;
  notesMd?: string;
}): Promise<WorkReleaseRow> {
  const { rows } = await cloudSqlPool.query<WorkReleaseRow>(
    `INSERT INTO work_releases (
       project_id, name, target_date, status, notes_md
     ) VALUES ($1, $2, $3::date, 'planned', $4)
     RETURNING id, project_id, name, target_date, status, released_at, notes_md`,
    [input.boardId, input.name, input.targetDate, input.notesMd ?? ""]
  );
  const row = rows[0];
  if (!row) throw new Error("Failed to create release");
  return row;
}

export async function updateWorkRelease(
  boardId: string,
  releaseId: string,
  patch: {
    name?: string;
    targetDate?: string | null;
    notesMd?: string;
  }
): Promise<WorkReleaseRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (patch.name !== undefined) {
    sets.push(`name = $${i++}`);
    values.push(patch.name);
  }
  if (patch.targetDate !== undefined) {
    sets.push(`target_date = $${i++}::date`);
    values.push(patch.targetDate);
  }
  if (patch.notesMd !== undefined) {
    sets.push(`notes_md = $${i++}`);
    values.push(patch.notesMd);
  }
  if (sets.length === 0) {
    return fetchWorkReleaseById(releaseId);
  }
  sets.push(`updated_at = now()`);
  values.push(boardId, releaseId);
  const { rows } = await cloudSqlPool.query<WorkReleaseRow>(
    `UPDATE work_releases
     SET ${sets.join(", ")}
     WHERE project_id = $${i++} AND id = $${i}
     RETURNING id, project_id, name, target_date, status, released_at, notes_md`,
    values
  );
  return rows[0] ?? null;
}

export async function updateWorkIssueRelease(
  boardId: string,
  issueId: string,
  releaseId: string | null
): Promise<boolean> {
  if (releaseId) {
    const release = await fetchWorkReleaseById(releaseId);
    if (!release || release.project_id !== boardId) {
      throw new Error("Release not found");
    }
  }
  const { rowCount } = await cloudSqlPool.query(
    `UPDATE work_issues
     SET release_id = $3, updated_at = now()
     WHERE project_id = $1 AND id = $2`,
    [boardId, issueId, releaseId]
  );
  return (rowCount ?? 0) > 0;
}

export async function deleteWorkRelease(
  boardId: string,
  releaseId: string
): Promise<boolean> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM work_releases
     WHERE project_id = $1 AND id = $2 AND status <> 'released'`,
    [boardId, releaseId]
  );
  return (rowCount ?? 0) > 0;
}

/**
 * Mark release as shipped. Issues keep release_id (history).
 * Soft readiness gates are UX-only — this always allows the transition.
 */
export async function markWorkReleaseReleased(
  boardId: string,
  releaseId: string
): Promise<WorkReleaseRow | null> {
  const { rows } = await cloudSqlPool.query<WorkReleaseRow>(
    `UPDATE work_releases
     SET status = 'released',
         released_at = now(),
         updated_at = now()
     WHERE project_id = $1 AND id = $2 AND status <> 'released'
     RETURNING id, project_id, name, target_date, status, released_at, notes_md`,
    [boardId, releaseId]
  );
  return rows[0] ?? null;
}
