import "server-only";

import { requireVisibleWorkBoard } from "@/lib/workBoards";
import { cloudSqlPool } from "@/lib/cloudSqlPool";
import { fetchWorkReleaseById, mapWorkReleaseRow } from "@/lib/workReleasesQueries";
import { generateVertexGeminiText } from "@/lib/vertexGemini";
import { extractReleaseNotesInstructions } from "@/lib/workReleaseNotesParse";
import type { WorkRelease } from "@/lib/workTypes";

export type WorkReleaseNoteIssue = {
  key: string;
  title: string;
  description: string;
  issueType: string;
  statusName: string;
  isDone: boolean;
  priority: string | null;
};

const DEFAULT_SYSTEM = `You write customer-facing software release notes in Swedish.
Be concise, clear and professional. No internal jargon, no repo paths, no raw UUIDs.
Structure with short markdown headings when useful (e.g. Nyheter, Förbättringar, Buggfix, Öppna punkter).
Group related items. Mention open/incomplete items briefly under a separate heading if any.
Only describe work that is clearly supported by the listed issues — never invent features, improvements, or bugfixes.
If an issue is vague, keep the note equally vague; do not fill gaps with speculation.
Output markdown only — no preamble.`;

function emptyReleaseNotesStub(releaseName: string): string {
  return `# ${releaseName}\n\nInga issues är kopplade till den här releasen ännu.\n`;
}

export { extractReleaseNotesInstructions };

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

export async function fetchIssuesForReleaseNotes(
  boardId: string,
  releaseId: string
): Promise<WorkReleaseNoteIssue[]> {
  const { rows } = await cloudSqlPool.query<{
    number: number;
    prefix: string;
    title: string;
    description: string;
    issue_type: string;
    status_name: string;
    is_done: boolean;
    priority: string | null;
  }>(
    `SELECT i.number,
            p.prefix,
            i.title,
            i.description,
            i.issue_type,
            s.name AS status_name,
            COALESCE(s.is_done, false) AS is_done,
            i.priority
     FROM work_issues i
     JOIN work_projects p ON p.id = i.project_id
     JOIN work_project_statuses s ON s.id = i.status AND s.project_id = i.project_id
     WHERE i.project_id = $1 AND i.release_id = $2
     ORDER BY COALESCE(s.is_done, false) DESC, i.number ASC`,
    [boardId, releaseId]
  );
  return rows.map((row) => ({
    key: `${row.prefix}-${row.number}`,
    title: row.title ?? "",
    description: row.description ?? "",
    issueType: row.issue_type,
    statusName: row.status_name,
    isDone: row.is_done === true,
    priority: row.priority,
  }));
}

function buildUserPrompt(input: {
  releaseName: string;
  targetDate: string | null;
  projectInstructions: string;
  issues: WorkReleaseNoteIssue[];
}): string {
  const lines: string[] = [
    `Release: ${input.releaseName}`,
    input.targetDate ? `Target date: ${input.targetDate}` : "Target date: (none)",
    "",
  ];
  if (input.projectInstructions) {
    lines.push("Project-specific release notes instructions:");
    lines.push(input.projectInstructions);
    lines.push("");
  }
  lines.push("Issues in this release:");
  if (input.issues.length === 0) {
    lines.push("(none linked)");
  } else {
    for (const issue of input.issues) {
      lines.push(
        `- ${issue.key} [${issue.isDone ? "Done" : `Open · ${issue.statusName}`}] (${issue.issueType}${issue.priority ? `, ${issue.priority}` : ""}): ${issue.title}`
      );
      const desc = truncate(issue.description.replace(/\s+/g, " "), 280);
      if (desc) lines.push(`  ${desc}`);
    }
  }
  lines.push("");
  lines.push(
    "Write the release notes now. Use only the issues above — invent nothing."
  );
  return lines.join("\n");
}

export async function generateWorkReleaseNotes(
  boardId: string,
  releaseId: string
): Promise<{ release: WorkRelease; notesMd: string; issueCount: number }> {
  const visible = await requireVisibleWorkBoard(boardId);
  if (!visible) throw new Error("Unauthorized");

  const row = await fetchWorkReleaseById(releaseId);
  if (!row || row.project_id !== boardId) {
    throw new Error("Release not found");
  }
  if (row.status === "released") {
    throw new Error("Cannot generate notes for an already released release");
  }

  const issues = await fetchIssuesForReleaseNotes(boardId, releaseId);
  const release = mapWorkReleaseRow(row);

  if (issues.length === 0) {
    return {
      release,
      notesMd: emptyReleaseNotesStub(row.name),
      issueCount: 0,
    };
  }

  const projectInstructions = extractReleaseNotesInstructions(
    visible.board.agents_md
  );

  const notesMd = await generateVertexGeminiText({
    systemInstruction: DEFAULT_SYSTEM,
    userPrompt: buildUserPrompt({
      releaseName: row.name,
      targetDate:
        row.target_date == null
          ? null
          : typeof row.target_date === "string"
            ? row.target_date.slice(0, 10)
            : row.target_date.toISOString().slice(0, 10),
      projectInstructions,
      issues,
    }),
  });

  return {
    release,
    notesMd,
    issueCount: issues.length,
  };
}
