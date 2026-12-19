/**
 * Accurate, non-fabricating duration parsers.
 * Returns `undefined` when duration is absent or unparseable instead of guessing.
 */

export function parseIso8601Duration(iso?: string | null): number | undefined {
  if (!iso || typeof iso !== "string") return undefined;
  const match = iso.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!match) return undefined;

  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0);
  const minutes = Number(match[3] || 0);
  const seconds = Math.round(Number(match[4] || 0));

  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : undefined;
}

export function parseClockDuration(raw?: string | null): number | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})$/);
  if (!match) return undefined;

  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  if (seconds >= 60 || (match[1] && minutes >= 60)) return undefined;

  const total = hours * 3600 + minutes * 60 + seconds;
  return total >= 0 ? total : undefined;
}

export function parseHumanDuration(raw?: string | null): number | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();

  // Try clock format first (e.g. "05:25" or "1:12:04")
  const clock = parseClockDuration(s);
  if (clock !== undefined) return clock;

  // Try ISO 8601 (e.g. "PT16M5S")
  const iso = parseIso8601Duration(s);
  if (iso !== undefined) return iso;

  // Try human text (e.g. "1h 25m", "16 min", "45s")
  let total = 0;
  let matched = false;
  const hrMatch = s.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/);
  const minMatch = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
  const secMatch = s.match(/(\d+)\s*(?:s|sec|secs|second|seconds)\b/);

  if (hrMatch) {
    total += Number(hrMatch[1]) * 3600;
    matched = true;
  }
  if (minMatch) {
    total += Number(minMatch[1]) * 60;
    matched = true;
  }
  if (secMatch) {
    total += Number(secMatch[1]);
    matched = true;
  }

  return matched && total > 0 ? total : undefined;
}

export function formatDurationSeconds(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  }
  if (mins > 0) {
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `00:${String(secs).padStart(2, "0")}`;
}

export function secondsToEstimatedMinutes(seconds?: number | null): number {
  if (!seconds || seconds <= 0) return 15; // neutral fallback required by CourseLesson min:1
  return Math.max(1, Math.min(1440, Math.round(seconds / 60)));
}
