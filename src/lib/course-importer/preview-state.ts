import type { ExtractedModule } from "@/lib/course-importer/types";

export const EXTENSION_DOCS_URL =
  "https://github.com/HWKDS/DayFlow/blob/main/extension/dayflow-course-importer/README.md";

/**
 * Returns total duration in seconds for a single module from lessons that expose durations.
 * Returns 0 when no lesson durations are present.
 */
export function getModuleDurationSeconds(
  mod: Pick<ExtractedModule, "lessons">
): number {
  let total = 0;
  for (const l of mod.lessons) {
    if (typeof l.durationSeconds === "number" && l.durationSeconds > 0) {
      total += l.durationSeconds;
    }
  }
  return total;
}

/**
 * Builds the initial expansion state map with every module expanded by default.
 */
export function createAllExpandedMap(moduleIds: string[]): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const id of moduleIds) {
    next[id] = true;
  }
  return next;
}

/**
 * Builds a collapsed expansion state map for all modules.
 */
export function createAllCollapsedMap(moduleIds: string[]): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const id of moduleIds) {
    next[id] = false;
  }
  return next;
}

/**
 * Toggles a single module independently without affecting any other module's state.
 */
export function toggleModuleExpanded(
  current: Record<string, boolean>,
  moduleId: string
): Record<string, boolean> {
  const isCurrentlyExpanded = current[moduleId] ?? true;
  return {
    ...current,
    [moduleId]: !isCurrentlyExpanded,
  };
}
