import { parseIso8601Duration } from "@/lib/course-importer/duration";
import { finalizeExtractedCourse } from "@/lib/course-importer/stats";
import {
  CourseImportError,
  type ExtractedCourse,
  type ExtractedLesson,
} from "@/lib/course-importer/types";

interface YouTubePlaylistResponse {
  items?: Array<{
    snippet?: {
      title?: string;
      description?: string;
      channelTitle?: string;
      thumbnails?: {
        maxres?: { url?: string };
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
}

interface YouTubePlaylistItemsResponse {
  nextPageToken?: string;
  items?: Array<{
    snippet?: {
      title?: string;
      description?: string;
      position?: number;
      resourceId?: { videoId?: string };
    };
    status?: {
      privacyStatus?: string;
    };
  }>;
}

interface YouTubeVideosResponse {
  items?: Array<{
    id?: string;
    contentDetails?: {
      duration?: string;
    };
  }>;
}

const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const MAX_PLAYLIST_PAGES = 20; // up to 1,000 videos safely bounded

export async function extractYouTubePlaylist(
  playlistId: string,
  normalizedUrl: string,
  options?: { apiKey?: string; timeoutMs?: number }
): Promise<ExtractedCourse> {
  const apiKey = (options?.apiKey ?? process.env.YOUTUBE_API_KEY)?.trim();
  if (!apiKey) {
    throw new CourseImportError(
      "YouTube playlist import requires YOUTUBE_API_KEY in your server environment variables. You can also use the Paste Syllabus fallback below.",
      "MISSING_API_KEY",
      422,
      true
    );
  }

  const timeoutMs = options?.timeoutMs ?? 10000;

  async function ytGet<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = new URL(`${YT_API_BASE}/${path}`);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
    url.searchParams.set("key", apiKey!);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url.toString(), {
        method: "GET",
        signal: controller.signal,
      });

      if (res.status === 404) {
        throw new CourseImportError(
          "YouTube playlist not found or is set to private.",
          "NOT_FOUND",
          404
        );
      }
      if (res.status === 403) {
        throw new CourseImportError(
          "YouTube API rejected the request (check YOUTUBE_API_KEY quota or playlist privacy).",
          "PRIVATE_OR_RESTRICTED",
          422,
          true
        );
      }
      if (!res.ok) {
        throw new CourseImportError(
          `YouTube Data API returned HTTP ${res.status}.`,
          "NETWORK_ERROR",
          502
        );
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof CourseImportError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new CourseImportError(
          "YouTube API request timed out.",
          "TIMEOUT",
          504,
          true
        );
      }
      throw new CourseImportError(
        `Failed to fetch YouTube playlist: ${err instanceof Error ? err.message : "unknown error"}.`,
        "NETWORK_ERROR",
        502
      );
    } finally {
      clearTimeout(timer);
    }
  }

  // 1. Playlist metadata
  const playlistMeta = await ytGet<YouTubePlaylistResponse>("playlists", {
    part: "snippet",
    id: playlistId,
  });

  const info = playlistMeta.items?.[0]?.snippet;
  if (!info?.title) {
    throw new CourseImportError(
      "YouTube playlist not found or unavailable.",
      "NOT_FOUND",
      404
    );
  }

  const thumbnailUrl =
    info.thumbnails?.maxres?.url ||
    info.thumbnails?.high?.url ||
    info.thumbnails?.medium?.url ||
    info.thumbnails?.default?.url ||
    "";

  // 2. Paginate through ALL playlist items
  const rawVideos: Array<{
    videoId: string;
    title: string;
    description: string;
    position: number;
  }> = [];
  const skippedPrivate: number[] = [];

  let pageToken: string | undefined;
  let pages = 0;

  do {
    const params: Record<string, string> = {
      part: "snippet,status",
      playlistId,
      maxResults: "50",
    };
    if (pageToken) params.pageToken = pageToken;

    const page = await ytGet<YouTubePlaylistItemsResponse>("playlistItems", params);
    for (const item of page.items ?? []) {
      const videoId = item.snippet?.resourceId?.videoId;
      const title = item.snippet?.title?.trim() || "";
      const privacy = item.status?.privacyStatus;
      if (
        !videoId ||
        title === "Deleted video" ||
        title === "Private video" ||
        privacy === "private"
      ) {
        skippedPrivate.push(item.snippet?.position ?? 0);
        continue;
      }
      rawVideos.push({
        videoId,
        title,
        description: (item.snippet?.description || "").slice(0, 500),
        position: item.snippet?.position ?? rawVideos.length,
      });
    }

    pageToken = page.nextPageToken;
    pages++;
  } while (pageToken && pages < MAX_PLAYLIST_PAGES);

  if (rawVideos.length === 0) {
    throw new CourseImportError(
      "This YouTube playlist has no publicly accessible videos.",
      "EXTRACTION_EMPTY",
      422
    );
  }

  // Sort strictly by original playlist position
  rawVideos.sort((a, b) => a.position - b.position);

  // 3. Batch-fetch video durations in chunks of 50
  const durationByVideoId = new Map<string, number>();
  for (let i = 0; i < rawVideos.length; i += 50) {
    const chunk = rawVideos.slice(i, i + 50);
    const ids = chunk.map((v) => v.videoId).join(",");
    const details = await ytGet<YouTubeVideosResponse>("videos", {
      part: "contentDetails",
      id: ids,
    });
    for (const item of details.items ?? []) {
      if (item.id && item.contentDetails?.duration) {
        const secs = parseIso8601Duration(item.contentDetails.duration);
        if (secs !== undefined) {
          durationByVideoId.set(item.id, secs);
        }
      }
    }
  }

  const lessons: ExtractedLesson[] = rawVideos.map((v, idx) => ({
    title: v.title,
    description: v.description,
    resourceUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}&list=${encodeURIComponent(playlistId)}`,
    durationSeconds: durationByVideoId.get(v.videoId),
    order: idx,
  }));

  const warnings: string[] = [];
  if (skippedPrivate.length > 0) {
    warnings.push(
      `Skipped ${skippedPrivate.length} private or deleted video(s) from the playlist.`
    );
  }
  if (pageToken) {
    warnings.push(
      `Playlist exceeded ${MAX_PLAYLIST_PAGES * 50} videos; only the first ${MAX_PLAYLIST_PAGES * 50} were imported.`
    );
  }

  return finalizeExtractedCourse({
    platform: "YouTube",
    sourceUrl: normalizedUrl,
    title: info.title,
    description: info.description || "",
    instructor: info.channelTitle || "",
    thumbnailUrl,
    modules: [
      {
        title: "Playlist Videos",
        description: "Imported automatically from YouTube playlist order.",
        order: 0,
        lessons,
      },
    ],
    extractionMethod: "youtube_api_v3",
    warnings,
  });
}
