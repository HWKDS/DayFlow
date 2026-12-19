import type { CoursePlatform } from "@/lib/constants";
import { CourseImportError } from "@/lib/course-importer/types";

export interface DetectedCourseUrl {
  platform: CoursePlatform;
  normalizedUrl: string;
  hostname: string;
  youtubePlaylistId?: string;
}

function matchesDomain(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  return h === domain || h.endsWith(`.${domain}`);
}

export function normalizeCourseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.hash = "";

  // Preserve YouTube playlist query param `list` while stripping tracking params
  if (matchesDomain(parsed.hostname, "youtube.com") || matchesDomain(parsed.hostname, "youtu.be")) {
    const listId = parsed.searchParams.get("list");
    parsed.search = "";
    if (listId) {
      parsed.searchParams.set("list", listId);
    }
    return parsed.toString();
  }

  // Strip common tracking query params on course landing pages
  parsed.search = "";
  if (parsed.pathname.length > 1 && !parsed.pathname.endsWith("/")) {
    parsed.pathname += "/";
  }
  return parsed.toString();
}

export function detectCoursePlatform(rawUrl: string): DetectedCourseUrl {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new CourseImportError(
      "Please enter a valid HTTPS course URL.",
      "INVALID_URL",
      400
    );
  }

  if (parsed.protocol !== "https:") {
    throw new CourseImportError(
      "Only HTTPS course URLs are allowed for security.",
      "INVALID_URL",
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw new CourseImportError(
      "URLs containing embedded credentials are not allowed.",
      "INVALID_URL",
      400
    );
  }

  const hostname = parsed.hostname.toLowerCase();

  if (matchesDomain(hostname, "udemy.com")) {
    if (!parsed.pathname.includes("/course/")) {
      throw new CourseImportError(
        "Please provide a Udemy course landing page URL (e.g. https://www.udemy.com/course/course-slug/).",
        "INVALID_URL",
        400
      );
    }
    return {
      platform: "Udemy",
      normalizedUrl: normalizeCourseUrl(parsed.toString()),
      hostname,
    };
  }

  if (matchesDomain(hostname, "youtube.com") || matchesDomain(hostname, "youtu.be")) {
    const playlistId = parsed.searchParams.get("list")?.trim();
    if (!playlistId) {
      throw new CourseImportError(
        "Please provide a YouTube playlist URL containing ?list=... to import all videos automatically.",
        "INVALID_URL",
        400
      );
    }
    return {
      platform: "YouTube",
      normalizedUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`,
      hostname,
      youtubePlaylistId: playlistId,
    };
  }

  if (matchesDomain(hostname, "coursera.org")) {
    return {
      platform: "Coursera",
      normalizedUrl: normalizeCourseUrl(parsed.toString()),
      hostname,
    };
  }

  if (matchesDomain(hostname, "teachable.com")) {
    return {
      platform: "Other",
      normalizedUrl: normalizeCourseUrl(parsed.toString()),
      hostname,
    };
  }

  return {
    platform: "Other",
    normalizedUrl: normalizeCourseUrl(parsed.toString()),
    hostname,
  };
}
