import { detectCoursePlatform } from "@/lib/course-importer/detect";
import { extractUdemyCourse } from "@/lib/course-importer/adapters/udemy";
import { extractYouTubePlaylist } from "@/lib/course-importer/adapters/youtube";
import { extractGenericCourse } from "@/lib/course-importer/adapters/generic";
import { parseSyllabusText } from "@/lib/course-importer/syllabus-parser";
import type { ExtractedCourse } from "@/lib/course-importer/types";

export async function extractCourseFromUrl(rawUrl: string): Promise<ExtractedCourse> {
  const detected = detectCoursePlatform(rawUrl);

  switch (detected.platform) {
    case "Udemy":
      return extractUdemyCourse(detected.normalizedUrl);
    case "YouTube":
      return extractYouTubePlaylist(
        detected.youtubePlaylistId!,
        detected.normalizedUrl
      );
    case "Coursera":
    case "Other":
    default:
      return extractGenericCourse(detected.normalizedUrl, detected.platform);
  }
}

export { parseSyllabusText, detectCoursePlatform };
