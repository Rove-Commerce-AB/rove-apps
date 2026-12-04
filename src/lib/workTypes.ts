import type { BillingCurrency } from "@/lib/currency";
import type { AppUserRole } from "@/lib/peopleTypes";
import type {
  WorkEstimateUnit,
  WorkSizePriceMap,
  WorkTshirtSize,
} from "@/lib/workEstimate";
import type { WorkProcess, WorkProcessStep } from "@/lib/workProcess";
import type { WorkBoardStatus, WorkIssueStatus } from "@/lib/workStatuses";
import type { WorkIssueRelations } from "@/lib/workIssueRelations";
import type { WorkCommentReaction } from "@/lib/workCommentReactions";

export type { WorkIssueRelations, WorkProcess, WorkProcessStep };
export type { WorkCommentReaction };

export type { WorkBoardStatus, WorkIssueStatus };

/** Max attachment size (Work files, feature-request media, etc.). */
export const WORK_FILE_MAX_BYTES = 50 * 1024 * 1024;

export const WORK_FILE_MAX_LABEL = "50 MB";

export type WorkSelectorBoard = {
  id: string;
  title: string;
  prefix: string;
};

export type WorkSelectorCustomer = {
  id: string;
  name: string;
  color: string | null;
  url: string | null;
  isInternal: boolean;
  boards: WorkSelectorBoard[];
};

export type WorkCustomerView = WorkSelectorCustomer & {
  archivedBoards: WorkSelectorBoard[];
};

export type WorkPerson = {
  id: string;
  name: string;
  initials: string;
};

export type WorkAccessPerson = WorkPerson & { onCustomer: boolean };

export type WorkLabel = {
  id: string;
  name: string;
};

export type WorkIssuePriority = "low" | "medium" | "high";

/** Fixed issue kinds. Default for new issues is chosen in the add-issue UI. */
export type WorkIssueType = "issue" | "bug";

export type WorkIssueDetailsInput = {
  title?: string;
  description?: string;
  currentState?: string;
  nextStep?: string;
  outOfScope?: string;
  issueType?: WorkIssueType;
  priority?: WorkIssuePriority | null;
  labels?: string[];
};

export type WorkIssueListItem = {
  id: string;
  key: string;
  title: string;
  projectId: string;
  projectTitle: string;
  customerId: string;
  customerName: string;
  columnId: string;
  columnName: string;
  isDone: boolean;
  sortOrder: number;
  issueType: WorkIssueType;
  priority: WorkIssuePriority | null;
  description: string;
  currentState: string;
  nextStep: string;
  outOfScope: string;
  owner: WorkPerson | null;
  assignees: WorkPerson[];
  labels: WorkLabel[];
};

export type WorkIssueListInput = {
  projectId?: string;
  customerId?: string;
  columnId?: string;
  assignedToMe?: boolean;
  labels?: string[];
  priority?: WorkIssuePriority | null;
  isDone?: boolean;
  query?: string;
  sortBy?: "number" | "boardOrder" | "priority";
  limit?: number;
  cursor?: string;
};

export type WorkIssueListPage = { issues: WorkIssueListItem[]; nextCursor: string | null };

export type WorkIssueLookup = { projectId: string; issueId?: string; issueKey?: string };

export type WorkIssueDetails = WorkIssueListItem & Pick<WorkIssue,
  "reporter" | "component" | "requirements" | "definitionOfDone" | "preDeployActions" |
  "references" | "relations" | "files" | "estimateHours" | "estimateSize" | "scopeApproved" |
  "scopeApprover" | "loggedHours" | "sprintId" | "releaseId" | "startDate" | "dueDate"
> & { showEstimates: boolean; showReportedTime: boolean };

export type WorkIssueCommentsInput = { projectId: string; issueId: string; limit?: number; cursor?: string };

export type WorkIssueCommentsPage = {
  projectId: string;
  issueId: string;
  comments: WorkComment[];
  nextCursor: string | null;
};

export type WorkComponent = {
  id: string;
  name: string;
};

export type WorkSprintStatus = "current" | "next" | "completed";

export type WorkSprint = {
  id: string;
  number: number;
  title: string;
  startsOn: string;
  endsOn: string;
  status: WorkSprintStatus;
  capacityHours: number | null;
};

export type WorkReleaseStatus = "planned" | "released";

export type WorkRelease = {
  id: string;
  name: string;
  targetDate: string | null;
  status: WorkReleaseStatus;
  releasedAt: string | null;
  notesMd: string;
};

export type WorkRequirement = {
  id: string;
  body: string;
  isDone: boolean;
  sortOrder: number;
};

export type WorkRequirementKind = "acceptance" | "dod";

/** Checklist item for DB / Litium BO setup before deploy. */
export type WorkPreDeployAction = {
  id: string;
  body: string;
  isDone: boolean;
  sortOrder: number;
};

export type WorkReference = {
  id: string;
  url: string;
  label: string;
  sortOrder: number;
};

export type WorkComment = {
  id: string;
  body: string;
  createdAt: string;
  author: WorkPerson;
  reactions: WorkCommentReaction[];
};

export type WorkEvent = {
  id: string;
  kind: string;
  summary: string;
  createdAt: string;
  actor: WorkPerson;
};

export type WorkFile = {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
};

export type WorkIssue = {
  id: string;
  number: number;
  key: string;
  title: string;
  status: WorkIssueStatus;
  sortOrder: number;
  issueType: WorkIssueType;
  component: WorkComponent | null;
  description: string;
  currentState: string;
  nextStep: string;
  priority: WorkIssuePriority | null;
  owner: WorkPerson | null;
  reporter: WorkPerson | null;
  assignees: WorkPerson[];
  labels: WorkLabel[];
  comments: WorkComment[];
  events: WorkEvent[];
  files: WorkFile[];
  requirements: WorkRequirement[];
  definitionOfDone: WorkRequirement[];
  preDeployActions: WorkPreDeployAction[];
  outOfScope: string;
  references: WorkReference[];
  relations: WorkIssueRelations;
  estimateHours: number | null;
  estimateSize: WorkTshirtSize | null;
  /** Fixed-price t-shirt: scope (size + description/requirements) is locked. */
  scopeApproved: boolean;
  /** Customer Work user selected as approver when the project requires one. */
  scopeApprover: WorkPerson | null;
  loggedHours: number;
  sprintId: string | null;
  releaseId: string | null;
  startDate: string | null;
  dueDate: string | null;
  /** Soft-hidden from the board (typically after Done review). */
  hiddenFromBoard: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WorkBoardView = {
  id: string;
  title: string;
  prefix: string;
  agentsMd: string;
  /** Human-facing board process (steps + notes). */
  process: WorkProcess;
  customerId: string;
  customerName: string;
  /** Customer master-data color — base for Work status palette. */
  customerColor: string;
  /** Linked Planner `projects.id`, when set. */
  plannerProjectId: string | null;
  plannerProjectName: string | null;
  /** How estimate values on this project are interpreted. */
  estimateUnit: WorkEstimateUnit;
  /** When estimateUnit is tshirt: show size × catalog price (display only). */
  fixedPriceEnabled: boolean;
  /**
   * When fixed-price t-shirt: approving scope requires picking a customer
   * Work user as approver.
   */
  requiresCustomerApprover: boolean;
  /**
   * When false, issues only expose Owner in the UI (assignees stay in DB).
   */
  allowAssignees: boolean;
  /**
   * When true, setting owner/assignee prompts for an optional message
   * (posted as a comment; assign notification skipped when a note is sent).
   */
  promptOnAssign: boolean;
  /** Customer Work users eligible as scope approvers. */
  customerWorkApprovers: WorkPerson[];
  /** Resolved size → amount (customer + project overrides). Empty when not fixed price. */
  sizePrices: WorkSizePriceMap;
  /** Customer billing currency — used when estimateUnit is currency. */
  billingCurrency: BillingCurrency;
  /**
   * Whether the current viewer may see estimates.
   * False for customer-role users when the customer setting is off.
   */
  showEstimates: boolean;
  /**
   * Whether the current viewer may see reported/logged time.
   * False for customer-role users when the customer setting is off.
   */
  showReportedTime: boolean;
  /**
   * Customer master setting: estimates visible to customer-role users.
   * Used as presenting-mode default (staff always see estimates unless presenting).
   */
  customerShowEstimates: boolean;
  /**
   * Customer master setting: reported time visible to customer-role users.
   * Used as presenting-mode default.
   */
  customerShowReportedTime: boolean;
  /** Role of the signed-in viewer (for UI gates such as Danger tabs). */
  viewerRole: AppUserRole;
  currentUser: WorkPerson;
  people: WorkPerson[];
  members: WorkPerson[];
  statuses: WorkBoardStatus[];
  boardLabels: WorkLabel[];
  components: WorkComponent[];
  issues: WorkIssue[];
  sprints: WorkSprint[];
  releases: WorkRelease[];
};

export type WorkProjectContext = {
  project: {
    id: string;
    title: string;
    prefix: string;
    customerId: string;
    customerName: string;
  };
  columns: WorkBoardStatus[];
  agentsMd: string;
};
