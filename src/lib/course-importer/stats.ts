import type { CoursePlatform } from "@/lib/constants";
import type { ExtractedCourse, ExtractedModule } from "@/lib/course-importer/types";

export function finalizeExtractedCourse(params: {
  platform: CoursePlatform;
  sourceUrl: string;
  title: string;
  description?: string;
  instructor?: string;
  thumbnailUrl?: string;
  modules: ExtractedModule[];
  extractionMethod: ExtractedCourse["extractionMethod"];
  warnings?: string[];
}): ExtractedCourse {
  const cleanedModules: ExtractedModule[] = params.modules
    .map((m, mIdx) => ({
      title: m.title.trim().slice(0, 200),
      description: (m.description || "").trim().slice(0, 1000),
      order: mIdx,
      lessons: m.lessons
        .filter((l) => l.title && l.title.trim().length > 0)
        .map((l, lIdx) => ({
          title: l.title.trim().slice(0, 250),
          description: (l.description || "").trim().slice(0, 2000),
          resourceUrl: (l.resourceUrl || "").trim(),
          durationSeconds:
            typeof l.durationSeconds === "number" && l.durationSeconds > 0
              ? Math.round(l.durationSeconds)
              : undefined,
          order: lIdx,
        })),
    }))
    .filter((m) => m.title.length > 0 && m.lessons.length > 0);

  let totalLessons = 0;
  let totalDurationSeconds = 0;
  let lessonsMissingDuration = 0;

  for (const mod of cleanedModules) {
    for (const lesson of mod.lessons) {
      totalLessons++;
      if (lesson.durationSeconds && lesson.durationSeconds > 0) {
        totalDurationSeconds += lesson.durationSeconds;
      } else {
        lessonsMissingDuration++;
      }
    }
  }

  const warnings = [...(params.warnings ?? [])];
  if (lessonsMissingDuration > 0) {
    warnings.push(
      `${lessonsMissingDuration} of ${totalLessons} lesson(s) did not expose a duration on the source page.`
    );
  }

  return {
    platform: params.platform,
    sourceUrl: params.sourceUrl,
    title: params.title.trim().slice(0, 200),
    description: (params.description || "").trim().slice(0, 2000),
    instructor: (params.instructor || "").trim().slice(0, 150),
    thumbnailUrl: (params.thumbnailUrl || "").trim(),
    modules: cleanedModules,
    totalModules: cleanedModules.length,
    totalLessons,
    totalDurationSeconds,
    lessonsMissingDuration,
    extractionMethod: params.extractionMethod,
    warnings,
  };
}
