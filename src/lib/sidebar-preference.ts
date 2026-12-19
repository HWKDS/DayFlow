export const SIDEBAR_STORAGE_KEY = "dayflow:sidebar-hidden";

/**
 * Safely reads the persisted desktop sidebar visibility preference from storage.
 * Defaults to `false` (visible) on SSR or if storage is unavailable.
 */
export function readSidebarHiddenPreference(
  storage?: Pick<Storage, "getItem"> | null
): boolean {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return false;
    return target.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Safely persists the desktop sidebar visibility preference to storage.
 */
export function writeSidebarHiddenPreference(
  hidden: boolean,
  storage?: Pick<Storage, "setItem"> | null
): void {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return;
    target.setItem(SIDEBAR_STORAGE_KEY, hidden ? "true" : "false");
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}
