"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, ListFilter } from "lucide-react";
import { RemovableFilterChip } from "@/components/ui";
import type {
  AllocSortWeeks,
  ConsultantSort,
  ProbabilityDisplay,
  ProjectVisibility,
} from "@/lib/allocationPageView";
import { ALLOC_SORT_WINDOWS } from "@/lib/allocationPageView";
import { toggleIdInList } from "@/lib/idListFilter";

type Menu = {
  kind: "filter" | "view";
  top: number;
  left: number;
};

const MENU_WIDTH = 224;

function menuLeft(rect: DOMRect) {
  return Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8);
}

function triggerClass(active: boolean) {
  return `inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] transition-colors ${
    active
      ? "bg-accent-primary-subtle text-accent-primary-text"
      : "text-text-secondary hover:bg-bg-muted hover:text-text-primary"
  }`;
}

type NamedOption = { id: string; name: string };

type Props = {
  teams: NamedOption[];
  roles: NamedOption[];
  /** Empty = all teams. */
  teamFilterIds: string[];
  onTeamFilterChange: (ids: string[]) => void;
  /** Empty = all roles. */
  roleFilterIds: string[];
  onRoleFilterChange: (ids: string[]) => void;
  /** Show Projects → Only with booking (Customer + Project plan grids). */
  showBookedOnlyToggle?: boolean;
  bookedOnly?: boolean;
  onBookedOnlyChange?: (value: boolean) => void;
  /** When false, only the Filter control is shown (e.g. embed planning). */
  showView?: boolean;
  probabilityDisplay?: ProbabilityDisplay;
  onProbabilityDisplayChange?: (value: ProbabilityDisplay) => void;
  projectVisibility?: ProjectVisibility;
  onProjectVisibilityChange?: (value: ProjectVisibility) => void;
  /** Consultant-tab sort. Omit to hide the Sort section. */
  showConsultantSort?: boolean;
  consultantSort?: ConsultantSort;
  allocSortWeeks?: AllocSortWeeks;
  onConsultantSortChange?: (
    sort: ConsultantSort,
    allocWeeks: AllocSortWeeks
  ) => void;
};

export function AllocationViewControls({
  teams,
  roles,
  teamFilterIds,
  onTeamFilterChange,
  roleFilterIds,
  onRoleFilterChange,
  showBookedOnlyToggle = false,
  bookedOnly = false,
  onBookedOnlyChange,
  showView = true,
  probabilityDisplay = "weighted",
  onProbabilityDisplayChange,
  projectVisibility = "all",
  onProjectVisibilityChange,
  showConsultantSort = false,
  consultantSort = "name",
  allocSortWeeks = 12,
  onConsultantSortChange,
}: Props) {
  const [menu, setMenu] = useState<Menu | null>(null);

  const filterActive =
    teamFilterIds.length > 0 ||
    roleFilterIds.length > 0 ||
    (showBookedOnlyToggle && bookedOnly);

  const viewActive =
    showView &&
    (probabilityDisplay !== "weighted" ||
      projectVisibility !== "all" ||
      (showConsultantSort && consultantSort !== "name"));

  const viewLabel = viewSummary(
    probabilityDisplay,
    projectVisibility,
    showConsultantSort ? consultantSort : "name",
    allocSortWeeks
  );

  function openMenu(kind: Menu["kind"], event: React.MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setMenu({
      kind,
      top: rect.bottom + 4,
      left: menuLeft(rect),
    });
  }

  useEffect(() => {
    if (!menu) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-allocation-view-menu]")) return;
      setMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenu(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menu]);

  const hasFilterOptions =
    teams.length > 0 || roles.length > 0 || showBookedOnlyToggle;
  if (!hasFilterOptions && !showView) return null;

  const teamChips = teamFilterIds
    .map((id) => {
      const team = teams.find((t) => t.id === id);
      if (!team) return null;
      return (
        <RemovableFilterChip
          key={`team-${id}`}
          prefix="Team"
          label={team.name}
          onRemove={() =>
            onTeamFilterChange(teamFilterIds.filter((x) => x !== id))
          }
        />
      );
    })
    .filter(Boolean);

  const roleChips = roleFilterIds
    .map((id) => {
      const role = roles.find((r) => r.id === id);
      if (!role) return null;
      return (
        <RemovableFilterChip
          key={`role-${id}`}
          prefix="Role"
          label={role.name}
          onRemove={() =>
            onRoleFilterChange(roleFilterIds.filter((x) => x !== id))
          }
        />
      );
    })
    .filter(Boolean);

  const bookedChip =
    showBookedOnlyToggle && bookedOnly && onBookedOnlyChange ? (
      <RemovableFilterChip
        key="booked-only"
        label="Only with booking"
        onRemove={() => onBookedOnlyChange(false)}
      />
    ) : null;

  const chips = [...teamChips, ...roleChips, bookedChip].filter(Boolean);

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
        {chips}
        {hasFilterOptions ? (
          <button
            type="button"
            data-allocation-view-menu
            aria-label="Filter allocations"
            aria-expanded={menu?.kind === "filter"}
            aria-haspopup="menu"
            className={triggerClass(filterActive)}
            onClick={(event) => openMenu("filter", event)}
          >
            <ListFilter className="h-3.5 w-3.5" aria-hidden />
            <span>Filter</span>
          </button>
        ) : null}
        {showView ? (
          <button
            type="button"
            data-allocation-view-menu
            aria-label="View options"
            aria-expanded={menu?.kind === "view"}
            aria-haspopup="menu"
            className={triggerClass(viewActive)}
            onClick={(event) => openMenu("view", event)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden />
            <span className="max-w-36 truncate">{viewLabel}</span>
          </button>
        ) : null}
      </div>
      {menu
        ? createPortal(
            <div
              data-allocation-view-menu
              role="menu"
              className="fixed z-50 max-h-[min(70vh,28rem)] min-w-56 overflow-y-auto rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
              style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
            >
              {menu.kind === "filter" ? (
                <>
                  {showBookedOnlyToggle && onBookedOnlyChange ? (
                    <>
                      <p className="px-3 py-1.5 text-label-s text-text-tertiary">
                        Projects
                      </p>
                      <MenuRow
                        selected={bookedOnly}
                        onSelect={() => onBookedOnlyChange(!bookedOnly)}
                      >
                        <span className="min-w-0 truncate">
                          Only with booking
                        </span>
                      </MenuRow>
                    </>
                  ) : null}
                  {teams.length > 0 ? (
                    <>
                      <p
                        className={`px-3 py-1.5 text-label-s text-text-tertiary ${
                          showBookedOnlyToggle
                            ? "mt-1 border-t border-border-subtle"
                            : ""
                        }`}
                      >
                        Team
                      </p>
                      <MenuRow
                        selected={teamFilterIds.length === 0}
                        onSelect={() => onTeamFilterChange([])}
                      >
                        <span className="min-w-0 truncate">All teams</span>
                      </MenuRow>
                      {teams.map((team) => (
                        <MenuRow
                          key={team.id}
                          selected={teamFilterIds.includes(team.id)}
                          onSelect={() =>
                            onTeamFilterChange(
                              toggleIdInList(teamFilterIds, team.id)
                            )
                          }
                        >
                          <span className="min-w-0 truncate">{team.name}</span>
                        </MenuRow>
                      ))}
                    </>
                  ) : null}
                  {roles.length > 0 ? (
                    <>
                      <p
                        className={`px-3 py-1.5 text-label-s text-text-tertiary ${
                          showBookedOnlyToggle || teams.length > 0
                            ? "mt-1 border-t border-border-subtle"
                            : ""
                        }`}
                      >
                        Role
                      </p>
                      <MenuRow
                        selected={roleFilterIds.length === 0}
                        onSelect={() => onRoleFilterChange([])}
                      >
                        <span className="min-w-0 truncate">All roles</span>
                      </MenuRow>
                      {roles.map((role) => (
                        <MenuRow
                          key={role.id}
                          selected={roleFilterIds.includes(role.id)}
                          onSelect={() =>
                            onRoleFilterChange(
                              toggleIdInList(roleFilterIds, role.id)
                            )
                          }
                        >
                          <span className="min-w-0 truncate">{role.name}</span>
                        </MenuRow>
                      ))}
                    </>
                  ) : null}
                  {filterActive ? (
                    <button
                      type="button"
                      className="mt-1 flex w-full border-t border-border-subtle px-3 py-1.5 text-left text-body-m text-text-secondary hover:bg-bg-muted hover:text-text-primary"
                      onClick={() => {
                        onTeamFilterChange([]);
                        onRoleFilterChange([]);
                        onBookedOnlyChange?.(false);
                        setMenu(null);
                      }}
                    >
                      Clear filter
                    </button>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="px-3 py-1.5 text-label-s text-text-tertiary">
                    Probability
                  </p>
                  <MenuRow
                    selected={probabilityDisplay === "weighted"}
                    onSelect={() => {
                      onProbabilityDisplayChange?.("weighted");
                      setMenu(null);
                    }}
                  >
                    With probability
                  </MenuRow>
                  <MenuRow
                    selected={probabilityDisplay === "none"}
                    onSelect={() => {
                      onProbabilityDisplayChange?.("none");
                      setMenu(null);
                    }}
                  >
                    Without probability
                  </MenuRow>
                  <p className="mt-1 border-t border-border-subtle px-3 py-1.5 text-label-s text-text-tertiary">
                    Projects
                  </p>
                  <MenuRow
                    selected={projectVisibility === "all"}
                    onSelect={() => {
                      onProjectVisibilityChange?.("all");
                      setMenu(null);
                    }}
                  >
                    All projects
                  </MenuRow>
                  <MenuRow
                    selected={projectVisibility === "hideNon100"}
                    onSelect={() => {
                      onProjectVisibilityChange?.("hideNon100");
                      setMenu(null);
                    }}
                  >
                    Only show 100%
                  </MenuRow>
                  <MenuRow
                    selected={projectVisibility === "hide100"}
                    onSelect={() => {
                      onProjectVisibilityChange?.("hide100");
                      setMenu(null);
                    }}
                  >
                    Only show planned
                  </MenuRow>
                  <MenuRow
                    selected={projectVisibility === "availability"}
                    onSelect={() => {
                      onProjectVisibilityChange?.("availability");
                      setMenu(null);
                    }}
                  >
                    Availability
                  </MenuRow>
                  {projectVisibility === "availability" ? (
                    <p className="px-3 pb-1.5 text-[11px] leading-snug text-text-tertiary">
                      Absence bookings only. Short weeks show holiday capacity.
                    </p>
                  ) : null}
                  {showConsultantSort && onConsultantSortChange ? (
                    <>
                      <p className="mt-1 border-t border-border-subtle px-3 py-1.5 text-label-s text-text-tertiary">
                        Sort
                      </p>
                      <MenuRow
                        selected={consultantSort === "name"}
                        onSelect={() => {
                          onConsultantSortChange("name", allocSortWeeks);
                          setMenu(null);
                        }}
                      >
                        Name
                      </MenuRow>
                      {ALLOC_SORT_WINDOWS.map((weeks) => (
                        <MenuRow
                          key={weeks}
                          selected={
                            consultantSort === "alloc" &&
                            allocSortWeeks === weeks
                          }
                          onSelect={() => {
                            onConsultantSortChange("alloc", weeks);
                            setMenu(null);
                          }}
                        >
                          Allocation · {weeks} weeks
                        </MenuRow>
                      ))}
                    </>
                  ) : null}
                </>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

function viewSummary(
  probabilityDisplay: ProbabilityDisplay,
  projectVisibility: ProjectVisibility,
  consultantSort: ConsultantSort,
  allocSortWeeks: AllocSortWeeks
) {
  const parts: string[] = [];
  if (projectVisibility === "availability") {
    parts.push(
      probabilityDisplay === "none" ? "Availability · No prob" : "Availability"
    );
  } else {
    if (probabilityDisplay === "none") parts.push("No probability");
    if (projectVisibility === "hideNon100") parts.push("100%");
    if (projectVisibility === "hide100") parts.push("Planned");
  }
  if (consultantSort === "alloc") parts.push(`Alloc ${allocSortWeeks}w`);
  if (parts.length === 0) return "View";
  if (parts.length === 1) return parts[0]!;
  return `View · ${parts.length}`;
}

function MenuRow({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={selected}
      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
      onClick={onSelect}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <Check
        className={`h-3.5 w-3.5 shrink-0 ${
          selected ? "text-text-primary" : "text-transparent"
        }`}
        aria-hidden
      />
    </button>
  );
}
