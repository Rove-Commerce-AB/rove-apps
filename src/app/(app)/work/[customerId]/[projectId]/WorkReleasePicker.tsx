"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, FileText, MoreHorizontal, Package, Plus } from "lucide-react";
import { Button, ConfirmModal, Dialog } from "@/components/ui";
import { MarkdownCopyControl } from "@/components/MarkdownCopyControl";
import { WorkMarkdown } from "@/components/WorkMarkdown";
import type { WorkRelease } from "@/lib/workTypes";
import { workReleaseLabel } from "@/lib/workReleaseLabel";

/** Set on board card drag so release chips can accept drops. */
export const WORK_BOARD_ISSUE_DRAG_MIME = "application/x-work-board-issue";

/** Root of the release chip row — drag ghost dodges this so chips stay visible. */
export const WORK_RELEASE_DROP_STRIP = "[data-release-drop-strip]";

function isBoardIssueDrag(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(WORK_BOARD_ISSUE_DRAG_MIME);
}

function formatShortDate(iso: string) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** Notion-like inline field: quiet until hover/focus. */
const createFieldClass =
  "h-7 min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-[13px] text-text-primary placeholder:text-text-tertiary hover:bg-text-primary/[0.04] focus:border-border-subtle focus:bg-bg-default focus:outline-none focus:ring-0 disabled:opacity-50";

export type WorkReleaseShipStats = {
  issueCount: number;
  openIssueCount: number;
  openPreDeployCount: number;
};

type MenuState = {
  releaseId: string;
  top: number;
  left: number;
};

type HistoryMenuState = {
  top: number;
  left: number;
};

type Props = {
  releases: WorkRelease[];
  selectedIds?: string[];
  onChange: (ids: string[]) => void;
  multi?: boolean;
  onCreate?: (input: {
    name: string;
    targetDate: string | null;
  }) => Promise<void> | void;
  onUpdate?: (
    releaseId: string,
    patch: {
      name?: string;
      targetDate?: string | null;
      notesMd?: string;
    }
  ) => Promise<void> | void;
  onGenerateNotes?: (
    releaseId: string
  ) => Promise<{ notesMd: string } | void>;
  onShip?: (releaseId: string) => Promise<void> | void;
  onDelete?: (releaseId: string) => Promise<void> | void;
  /** Assign a board card (issue id) to this release via drag-and-drop. */
  onAssignIssue?: (
    releaseId: string,
    issueId: string
  ) => Promise<void> | void;
  getShipStats?: (releaseId: string) => WorkReleaseShipStats;
  createDisabled?: boolean;
  actionsDisabled?: boolean;
  /** Lift chips above the board card drag ghost while assigning. */
  elevateForDrop?: boolean;
};

function MenuItem({
  children,
  onClick,
  disabled,
  danger,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full px-3 py-1.5 text-left text-body-m hover:bg-bg-muted disabled:opacity-40 ${
        danger
          ? "text-danger hover:bg-danger/10"
          : "text-text-primary"
      }`}
    >
      {children}
    </button>
  );
}

export function WorkReleasePicker({
  releases,
  selectedIds = [],
  onChange,
  multi = false,
  onCreate,
  onUpdate,
  onGenerateNotes,
  onShip,
  onDelete,
  onAssignIssue,
  getShipStats,
  createDisabled = false,
  actionsDisabled = false,
  elevateForDrop = false,
}: Props) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [dropOverId, setDropOverId] = useState<string | null>(null);

  useEffect(() => {
    if (!dropOverId) return;
    const clear = () => setDropOverId(null);
    window.addEventListener("dragend", clear);
    return () => window.removeEventListener("dragend", clear);
  }, [dropOverId]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editClosing, setEditClosing] = useState(false);
  const editCloseGenRef = useRef(0);
  const editFormRef = useRef<HTMLFormElement | null>(null);
  const [editName, setEditName] = useState("");
  const [editDate, setEditDate] = useState("");

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [notesTarget, setNotesTarget] = useState<WorkRelease | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [viewNotesTarget, setViewNotesTarget] = useState<WorkRelease | null>(
    null
  );
  const [shipTarget, setShipTarget] = useState<WorkRelease | null>(null);
  const [shipNotesDraft, setShipNotesDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<WorkRelease | null>(null);
  const [historyMenu, setHistoryMenu] = useState<HistoryMenuState | null>(null);

  const open = releases.filter((r) => r.status !== "released");
  const released = releases.filter((r) => r.status === "released");
  const selectedReleasedCount = released.filter((r) =>
    selectedIds.includes(r.id)
  ).length;
  const canManage = Boolean(
    onUpdate || onGenerateNotes || onShip || onDelete
  );

  useEffect(() => {
    if (!menu && !historyMenu) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-release-chip-menu]")) return;
      if (target.closest("[data-release-history-menu]")) return;
      if (target.closest("[data-release-history-trigger]")) return;
      setMenu(null);
      setHistoryMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenu(null);
        setHistoryMenu(null);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menu, historyMenu]);

  function toggle(id: string) {
    if (multi) {
      onChange(
        selectedIds.includes(id)
          ? selectedIds.filter((row) => row !== id)
          : [...selectedIds, id]
      );
      return;
    }
    onChange(selectedIds[0] === id ? [] : [id]);
  }

  function openMenu(releaseId: string, anchor: DOMRect) {
    const width = 180;
    setMenu({
      releaseId,
      top: anchor.bottom + 4,
      left: Math.min(anchor.left, window.innerWidth - width - 8),
    });
  }

  async function submitCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!onCreate || saving) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await onCreate({
        name: trimmed,
        targetDate: targetDate.trim() || null,
      });
      setName("");
      setTargetDate("");
      setCreating(false);
    } finally {
      setSaving(false);
    }
  }

  function finishCloseEdit() {
    editCloseGenRef.current += 1;
    setEditingId(null);
    setEditClosing(false);
  }

  function closeEdit() {
    if (!editingId || editClosing) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const form = editFormRef.current;
    if (reduceMotion || !form) {
      finishCloseEdit();
      return;
    }

    const gen = ++editCloseGenRef.current;
    setEditClosing(true);
    // Drop the open CSS animation so it can't cancel the close motion.
    form.classList.remove("work-release-edit-unfold");
    form.style.animation = "none";
    form.style.transformOrigin = "left center";
    form.style.pointerEvents = "none";
    void form.offsetWidth;

    // WAAPI — more reliable than swapping CSS animation classes on cancel.
    const anim = form.animate(
      [
        { opacity: 1, transform: "translateX(0) scaleX(1)" },
        { opacity: 0, transform: "translateX(-8px) scaleX(0.92)" },
      ],
      {
        duration: 180,
        easing: "cubic-bezier(0.4, 0, 1, 1)",
        fill: "forwards",
      }
    );

    const done = () => {
      if (editCloseGenRef.current !== gen) return;
      finishCloseEdit();
    };
    void anim.finished.then(done).catch(done);
    window.setTimeout(done, 260);
  }

  async function submitEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!onUpdate || !editingId || saving || editClosing) return;
    const trimmed = editName.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await onUpdate(editingId, {
        name: trimmed,
        targetDate: editDate.trim() || null,
      });
      closeEdit();
    } finally {
      setSaving(false);
    }
  }

  function startEdit(release: WorkRelease) {
    setMenu(null);
    setCreating(false);
    editCloseGenRef.current += 1;
    setEditClosing(false);
    setEditingId(release.id);
    setEditName(release.name);
    setEditDate(release.targetDate ?? "");
  }

  function openNotes(release: WorkRelease) {
    setMenu(null);
    setNotesError(null);
    setNotesTarget(release);
    setNotesDraft(release.notesMd ?? "");
  }

  function openViewNotes(release: WorkRelease) {
    setHistoryMenu(null);
    setMenu(null);
    setViewNotesTarget(release);
  }

  async function openShip(release: WorkRelease) {
    setMenu(null);
    setNotesError(null);
    setShipTarget(release);
    setShipNotesDraft(release.notesMd ?? "");
    if ((release.notesMd ?? "").trim() || !onGenerateNotes) return;
    setGenerating(true);
    try {
      const generated = await onGenerateNotes(release.id);
      if (generated?.notesMd != null) {
        // Draft only until ship confirms (keeps original notesMd for dirty check).
        setShipNotesDraft(generated.notesMd);
      }
    } catch (error) {
      setNotesError(
        error instanceof Error ? error.message : "Could not generate notes"
      );
    } finally {
      setGenerating(false);
    }
  }

  async function runGenerate(releaseId: string, apply: (notes: string) => void) {
    if (!onGenerateNotes) return;
    setGenerating(true);
    setNotesError(null);
    try {
      const generated = await onGenerateNotes(releaseId);
      if (generated?.notesMd != null) {
        apply(generated.notesMd);
      }
    } catch (error) {
      setNotesError(
        error instanceof Error ? error.message : "Could not generate notes"
      );
    } finally {
      setGenerating(false);
    }
  }

  const menuRelease = menu
    ? releases.find((row) => row.id === menu.releaseId) ?? null
    : null;
  const shipStats = shipTarget
    ? (getShipStats?.(shipTarget.id) ?? {
        issueCount: 0,
        openIssueCount: 0,
        openPreDeployCount: 0,
      })
    : null;

  function chip(release: WorkRelease) {
    if (editingId === release.id) {
      return (
        <form
          key={release.id}
          ref={editFormRef}
          className={`${
            editClosing ? "" : "work-release-edit-unfold"
          } inline-flex max-w-full flex-wrap items-center gap-1 rounded-md bg-bg-muted/50 px-1 py-0.5`}
          onSubmit={(event) => void submitEdit(event)}
        >
          <input
            type="text"
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            className={`${createFieldClass} w-[9.5rem]`}
            autoFocus
            disabled={saving}
            aria-label="Release name"
          />
          <input
            type="date"
            value={editDate}
            onChange={(event) => setEditDate(event.target.value)}
            className={`${createFieldClass} w-[8.25rem]`}
            disabled={saving}
            aria-label="Target date"
          />
          <button
            type="submit"
            disabled={saving || editClosing || !editName.trim()}
            className="rounded-md px-2 py-1 text-[12px] font-medium text-accent-primary-text hover:bg-accent-primary-subtle disabled:opacity-40"
          >
            Save
          </button>
          <button
            type="button"
            className="rounded-md px-1.5 py-1 text-[12px] text-text-tertiary hover:bg-text-primary/[0.04] hover:text-text-primary"
            onClick={() => closeEdit()}
            disabled={saving || editClosing}
          >
            Cancel
          </button>
        </form>
      );
    }

    const selected = selectedIds.includes(release.id);
    const Icon = release.status === "released" ? Check : Package;
    const showMenu = canManage && release.status !== "released";
    const acceptsDrop =
      Boolean(onAssignIssue) && release.status !== "released" && !actionsDisabled;
    const isDropOver = dropOverId === release.id;

    return (
      <div
        key={release.id}
        data-release-drop={acceptsDrop ? release.id : undefined}
        onDragEnter={
          acceptsDrop
            ? (event) => {
                if (!isBoardIssueDrag(event.dataTransfer)) return;
                event.preventDefault();
                event.stopPropagation();
                setDropOverId(release.id);
              }
            : undefined
        }
        onDragOver={
          acceptsDrop
            ? (event) => {
                if (!isBoardIssueDrag(event.dataTransfer)) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = "copy";
                if (dropOverId !== release.id) setDropOverId(release.id);
              }
            : undefined
        }
        onDragLeave={
          acceptsDrop
            ? (event) => {
                const next = event.relatedTarget;
                if (
                  next instanceof Node &&
                  event.currentTarget.contains(next)
                ) {
                  return;
                }
                setDropOverId((current) =>
                  current === release.id ? null : current
                );
              }
            : undefined
        }
        onDrop={
          acceptsDrop
            ? (event) => {
                if (!isBoardIssueDrag(event.dataTransfer)) return;
                event.preventDefault();
                event.stopPropagation();
                setDropOverId(null);
                const issueId =
                  event.dataTransfer.getData(WORK_BOARD_ISSUE_DRAG_MIME) ||
                  event.dataTransfer.getData("text/plain");
                if (!issueId || !onAssignIssue) return;
                void onAssignIssue(release.id, issueId);
              }
            : undefined
        }
        className={`group/release-chip inline-flex max-w-[13rem] items-stretch overflow-hidden rounded-lg border text-[13px] transition-colors ${
          isDropOver
            ? "border-brand-signal bg-brand-signal/10 text-text-primary shadow-[0_0_0_2px_var(--color-brand-signal)]"
            : selected
              ? "border-brand-signal/40 bg-accent-primary-subtle text-accent-primary-text"
              : "border-border-subtle bg-bg-default text-text-secondary hover:border-border-default hover:text-text-primary"
        }`}
      >
        <button
          type="button"
          title={
            acceptsDrop
              ? `${workReleaseLabel(release)} — drop a card to assign`
              : workReleaseLabel(release)
          }
          aria-pressed={selected}
          onClick={() => toggle(release.id)}
          onContextMenu={
            showMenu
              ? (event) => {
                  event.preventDefault();
                  openMenu(release.id, event.currentTarget.getBoundingClientRect());
                }
              : undefined
          }
          className="inline-flex min-w-0 flex-1 items-center gap-1.5 px-2.5 py-1.5 text-left"
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate font-medium">
            {workReleaseLabel(release)}
          </span>
          {release.targetDate ? (
            <span className="shrink-0 text-[11px] text-text-tertiary">
              {formatShortDate(release.targetDate)}
            </span>
          ) : null}
        </button>
        {showMenu ? (
          <button
            type="button"
            aria-label={`Actions for ${workReleaseLabel(release)}`}
            disabled={actionsDisabled || saving}
            onClick={(event) => {
              event.stopPropagation();
              openMenu(release.id, event.currentTarget.getBoundingClientRect());
            }}
            className="inline-flex items-center border-l border-inherit px-1.5 text-text-tertiary opacity-70 hover:bg-text-primary/[0.04] hover:text-text-primary hover:opacity-100 disabled:opacity-40"
          >
            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-release-drop-strip
      className={`flex flex-wrap items-center gap-2 ${
        elevateForDrop ? "relative z-[10050]" : ""
      }`}
    >
      {open.map(chip)}
      {onCreate ? (
        creating ? (
          <form
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-md bg-bg-muted/50 px-1 py-0.5"
            onSubmit={(event) => void submitCreate(event)}
          >
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Release name"
              className={`${createFieldClass} w-[9.5rem]`}
              autoFocus
              disabled={saving}
            />
            <input
              type="date"
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
              className={`${createFieldClass} w-[8.25rem]`}
              disabled={saving}
              aria-label="Target date"
            />
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="rounded-md px-2 py-1 text-[12px] font-medium text-accent-primary-text hover:bg-accent-primary-subtle disabled:opacity-40"
            >
              {saving ? "…" : "Add"}
            </button>
            <button
              type="button"
              className="rounded-md px-1.5 py-1 text-[12px] text-text-tertiary hover:bg-text-primary/[0.04] hover:text-text-primary disabled:opacity-50"
              onClick={() => {
                setCreating(false);
                setName("");
                setTargetDate("");
              }}
              disabled={saving}
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            aria-label="Create release"
            title="Create release"
            className="inline-flex size-[1.875rem] shrink-0 items-center justify-center rounded-lg border border-dashed border-border-default bg-bg-muted/30 text-text-secondary transition-colors hover:border-text-secondary hover:bg-bg-muted hover:text-text-primary disabled:opacity-50"
            onClick={() => {
              setEditingId(null);
              setCreating(true);
            }}
            disabled={createDisabled || actionsDisabled}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
          </button>
        )
      ) : null}
      {released.length > 0 ? (
        <button
          type="button"
          data-release-history-trigger
          aria-expanded={historyMenu != null}
          aria-haspopup="menu"
          aria-label={`Released history (${released.length})`}
          title="Released history"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setMenu(null);
            setHistoryMenu((current) =>
              current
                ? null
                : { top: rect.bottom + 4, left: Math.max(8, rect.right - 192) }
            );
          }}
          className={`inline-flex size-[1.875rem] shrink-0 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-text-primary/[0.04] hover:text-text-primary ${
            selectedReleasedCount > 0 || historyMenu
              ? "bg-accent-primary-subtle text-accent-primary-text"
              : ""
          }`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}

      {historyMenu
        ? createPortal(
            <div
              data-release-history-menu
              role="menu"
              aria-label="Released history"
              className="fixed z-50 max-h-64 min-w-52 overflow-y-auto rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
              style={{ top: historyMenu.top, left: historyMenu.left }}
            >
              <p className="px-3 py-1 text-caption text-text-tertiary">
                Released
              </p>
              {released.map((release) => {
                const selected = selectedIds.includes(release.id);
                const label = workReleaseLabel(release);
                return (
                  <div
                    key={release.id}
                    className="flex items-stretch gap-0.5 px-1"
                  >
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={selected}
                      title={`Filter board to ${label}`}
                      onClick={() => toggle(release.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
                    >
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      {release.targetDate ? (
                        <span className="shrink-0 text-caption text-text-tertiary">
                          {formatShortDate(release.targetDate)}
                        </span>
                      ) : null}
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          selected ? "text-text-primary" : "text-transparent"
                        }`}
                        aria-hidden
                      />
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      aria-label={`View notes for ${label}`}
                      title="View notes"
                      onClick={() => openViewNotes(release)}
                      className="inline-flex shrink-0 items-center justify-center rounded-md px-2 text-text-tertiary hover:bg-bg-muted hover:text-text-primary"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                );
              })}
            </div>,
            document.body
          )
        : null}

      {menu && menuRelease
        ? createPortal(
            <div
              data-release-chip-menu
              role="menu"
              aria-label={`${workReleaseLabel(menuRelease)} actions`}
              className="fixed z-50 min-w-44 rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
              style={{ top: menu.top, left: menu.left }}
            >
              {onUpdate ? (
                <MenuItem
                  disabled={actionsDisabled || saving}
                  onClick={() => startEdit(menuRelease)}
                >
                  Edit
                </MenuItem>
              ) : null}
              {onUpdate || onGenerateNotes ? (
                <MenuItem
                  disabled={actionsDisabled || saving || generating}
                  onClick={() => openNotes(menuRelease)}
                >
                  Edit notes
                </MenuItem>
              ) : null}
              {onShip ? (
                <MenuItem
                  disabled={actionsDisabled || saving || generating}
                  onClick={() => {
                    void openShip(menuRelease);
                  }}
                >
                  Mark as released
                </MenuItem>
              ) : null}
              {onDelete ? (
                <>
                  <div
                    className="my-1 border-t border-border-subtle"
                    role="separator"
                  />
                  <MenuItem
                    danger
                    disabled={actionsDisabled || saving}
                    onClick={() => {
                      setMenu(null);
                      setDeleteTarget(menuRelease);
                    }}
                  >
                    Delete
                  </MenuItem>
                </>
              ) : null}
            </div>,
            document.body
          )
        : null}

      <Dialog
        open={viewNotesTarget != null}
        onOpenChange={(open) => {
          if (!open) setViewNotesTarget(null);
        }}
        title={
          viewNotesTarget
            ? `Notes · ${workReleaseLabel(viewNotesTarget)}`
            : "Release notes"
        }
        subtitle={
          viewNotesTarget?.releasedAt
            ? `Released ${formatShortDate(viewNotesTarget.releasedAt.slice(0, 10))}`
            : viewNotesTarget?.targetDate
              ? `Target ${formatShortDate(viewNotesTarget.targetDate)}`
              : "Released"
        }
        contentClassName="max-w-lg"
      >
        <div className="mt-3 space-y-3">
          <div className="relative max-h-[min(60vh,28rem)] overflow-y-auto rounded-lg border border-border-subtle bg-bg-default px-3 py-2 pr-14">
            <div className="pointer-events-none absolute right-5 top-1.5 z-10">
              <div className="pointer-events-auto">
                <MarkdownCopyControl
                  markdown={viewNotesTarget?.notesMd ?? ""}
                />
              </div>
            </div>
            {(viewNotesTarget?.notesMd ?? "").trim() ? (
              <WorkMarkdown className="text-body-m text-text-primary">
                {viewNotesTarget?.notesMd ?? ""}
              </WorkMarkdown>
            ) : (
              <p className="py-6 text-center text-body-m text-text-tertiary">
                No notes for this release.
              </p>
            )}
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setViewNotesTarget(null)}
            >
              Close
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={notesTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setNotesTarget(null);
            setNotesError(null);
          }
        }}
        title={
          notesTarget
            ? `Notes · ${workReleaseLabel(notesTarget)}`
            : "Release notes"
        }
        subtitle="Markdown. Optional ## Release notes section in agents.md steers tone."
        contentClassName="max-w-lg"
      >
        <div className="mt-3 space-y-3">
          <div className="relative rounded-lg border border-form bg-bg-default focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--color-border-form)]">
            <div className="pointer-events-none absolute right-5 top-1.5 z-10">
              <div className="pointer-events-auto">
                <MarkdownCopyControl
                  markdown={notesDraft}
                  disabled={saving || generating}
                />
              </div>
            </div>
            <textarea
              value={notesDraft}
              onChange={(event) => setNotesDraft(event.target.value)}
              rows={12}
              disabled={saving || generating}
              spellCheck
              className="box-border w-full resize-y rounded-lg border-0 bg-transparent px-3 py-2 pr-14 font-mono text-[13px] text-text-primary focus:outline-none disabled:opacity-50"
            />
          </div>
          {notesError ? (
            <p className="text-[12px] text-danger" role="alert">
              {notesError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onGenerateNotes ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={saving || generating || !notesTarget}
                onClick={() => {
                  if (!notesTarget) return;
                  void runGenerate(notesTarget.id, setNotesDraft);
                }}
              >
                {generating ? "Generating…" : "Generate"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving || generating}
              onClick={() => {
                setNotesTarget(null);
                setNotesError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || generating || !notesTarget || !onUpdate}
              onClick={() => {
                if (!notesTarget || !onUpdate) return;
                setSaving(true);
                void Promise.resolve(
                  onUpdate(notesTarget.id, { notesMd: notesDraft })
                )
                  .then(() => {
                    setNotesTarget(null);
                    setNotesError(null);
                  })
                  .finally(() => setSaving(false));
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={shipTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setShipTarget(null);
            setNotesError(null);
          }
        }}
        title={
          shipTarget
            ? `Mark ${workReleaseLabel(shipTarget)} as released?`
            : "Mark as released?"
        }
        subtitle={
          shipStats
            ? [
                shipStats.issueCount === 0
                  ? "No issues linked."
                  : `${shipStats.issueCount} issue${shipStats.issueCount === 1 ? "" : "s"} stay linked for history.`,
                shipStats.openIssueCount > 0
                  ? `${shipStats.openIssueCount} still open.`
                  : null,
                shipStats.openPreDeployCount > 0
                  ? `${shipStats.openPreDeployCount} pre-deploy unchecked.`
                  : null,
                "You can ship anyway.",
              ]
                .filter(Boolean)
                .join(" ")
            : "Issues keep their release link for history."
        }
        contentClassName="max-w-lg"
      >
        <div className="mt-3 space-y-3">
          <div className="space-y-1">
            <div className="text-[12px] font-medium text-text-secondary">
              Release notes
              {generating ? " · generating…" : ""}
            </div>
            <div className="relative rounded-lg border border-form bg-bg-default focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--color-border-form)]">
              <div className="pointer-events-none absolute right-5 top-1.5 z-10">
                <div className="pointer-events-auto">
                  <MarkdownCopyControl
                    markdown={shipNotesDraft}
                    disabled={saving || generating}
                  />
                </div>
              </div>
              <textarea
                value={shipNotesDraft}
                onChange={(event) => setShipNotesDraft(event.target.value)}
                rows={10}
                disabled={saving || generating}
                className="box-border w-full resize-y rounded-lg border-0 bg-transparent px-3 py-2 pr-14 font-mono text-[13px] text-text-primary focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>
          {notesError ? (
            <p className="text-[12px] text-danger" role="alert">
              {notesError} — you can still ship.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onGenerateNotes ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={saving || generating || !shipTarget}
                onClick={() => {
                  if (!shipTarget) return;
                  void runGenerate(shipTarget.id, setShipNotesDraft);
                }}
              >
                {generating ? "Generating…" : "Generate"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving || generating}
              onClick={() => {
                setShipTarget(null);
                setNotesError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || generating || !shipTarget || !onShip}
              onClick={() => {
                if (!shipTarget || !onShip) return;
                setSaving(true);
                void (async () => {
                  try {
                    if (onUpdate && shipNotesDraft !== (shipTarget.notesMd ?? "")) {
                      await onUpdate(shipTarget.id, {
                        notesMd: shipNotesDraft,
                      });
                    }
                    await onShip(shipTarget.id);
                    setShipTarget(null);
                    setNotesError(null);
                  } finally {
                    setSaving(false);
                  }
                })();
              }}
            >
              Mark released
            </Button>
          </div>
        </div>
      </Dialog>

      <ConfirmModal
        isOpen={deleteTarget != null}
        title={
          deleteTarget
            ? `Delete ${workReleaseLabel(deleteTarget)}?`
            : "Delete release?"
        }
        message="Issues linked to this release will be unassigned from it. This cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget || !onDelete) return;
          setSaving(true);
          try {
            await onDelete(deleteTarget.id);
            setDeleteTarget(null);
            if (selectedIds.includes(deleteTarget.id)) {
              onChange(selectedIds.filter((id) => id !== deleteTarget.id));
            }
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
}
