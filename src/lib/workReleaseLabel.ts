import type { WorkRelease } from "@/lib/workTypes";

export function workReleaseLabel(release: WorkRelease): string {
  return release.name.trim() || "Untitled release";
}

export function clampWorkReleaseName(name: string): string {
  return name.trim().slice(0, 120);
}
