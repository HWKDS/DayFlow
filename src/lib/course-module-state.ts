const COLLAPSED_MODULES_STORAGE_KEY = "dayflow:collapsed-modules";

export type CollapsedModulesByCourse = Record<string, string[]>;

/**
 * Safely reads persisted collapsed module IDs (grouped by courseId) from storage.
 * Using collapsed IDs (rather than expanded IDs) guarantees newly imported or
 * newly added modules are expanded by default.
 */
export function readCollapsedModules(
  storage?: Pick<Storage, "getItem"> | null
): CollapsedModulesByCourse {
  try {
    const target =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return {};
    const raw = target.getItem(COLLAPSED_MODULES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as CollapsedModulesByCourse;
  } catch {
    return {};
  }
}

export function writeCollapsedModules(
  state: CollapsedModulesByCourse,
  storage?: Pick<Storage, "setItem"> | null
): void {
  try {
    const target =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return;
    target.setItem(COLLAPSED_MODULES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function isCourseModuleExpanded(
  state: CollapsedModulesByCourse,
  courseId: string,
  moduleId: string
): boolean {
  const collapsed = state[courseId];
  return !collapsed || !collapsed.includes(moduleId);
}

export function toggleCourseModule(
  state: CollapsedModulesByCourse,
  courseId: string,
  moduleId: string
): CollapsedModulesByCourse {
  const current = new Set(state[courseId] ?? []);
  if (current.has(moduleId)) {
    current.delete(moduleId);
  } else {
    current.add(moduleId);
  }
  return {
    ...state,
    [courseId]: Array.from(current),
  };
}

export function expandAllCourseModules(
  state: CollapsedModulesByCourse,
  courseId: string
): CollapsedModulesByCourse {
  const next = { ...state };
  delete next[courseId];
  return next;
}

export function collapseAllCourseModules(
  state: CollapsedModulesByCourse,
  courseId: string,
  moduleIds: string[]
): CollapsedModulesByCourse {
  return {
    ...state,
    [courseId]: [...moduleIds],
  };
}

/**
 * Computes real duration strictly from lessons with known `durationSeconds`.
 * Returns `null` when no lesson has a recorded duration (never fabricates 0).
 */
export function sumKnownLessonDurations(
  lessons: Array<{ durationSeconds?: number | null }>
): { totalSeconds: number | null; withDuration: number; withoutDuration: number } {
  let total = 0;
  let withDuration = 0;
  let withoutDuration = 0;
  for (const l of lessons) {
    if (typeof l.durationSeconds === "number" && l.durationSeconds > 0) {
      total += l.durationSeconds;
      withDuration++;
    } else {
      withoutDuration++;
    }
  }
  return {
    totalSeconds: withDuration > 0 ? total : null,
    withDuration,
    withoutDuration,
  };
}
