import * as cheerio from "cheerio";
import type { CoursePlatform } from "@/lib/constants";
import { parseIso8601Duration } from "@/lib/course-importer/duration";
import { safeFetchText } from "@/lib/course-importer/safe-fetch";
import { finalizeExtractedCourse } from "@/lib/course-importer/stats";
import {
  CourseImportError,
  type ExtractedCourse,
  type ExtractedLesson,
  type ExtractedModule,
} from "@/lib/course-importer/types";

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

export async function extractGenericCourse(
  normalizedUrl: string,
  platform: CoursePlatform
): Promise<ExtractedCourse> {
  const { text, finalUrl } = await safeFetchText(normalizedUrl, {
    timeoutMs: 10000,
    maxBytes: 5 * 1024 * 1024,
  });

  const $ = cheerio.load(text);
  let title =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("h1").first().text().trim() ||
    $("title").text().trim();
  let description =
    $('meta[property="og:description"]').attr("content")?.trim() ||
    $('meta[name="description"]').attr("content")?.trim() ||
    "";
  let thumbnailUrl = $('meta[property="og:image"]').attr("content")?.trim() || "";
  let instructor = "";
  const modules: ExtractedModule[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown> | Array<Record<string, unknown>>;
      const nodes = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed["@graph"])
          ? (parsed["@graph"] as Array<Record<string, unknown>>)
          : [parsed];

      for (const node of nodes) {
        const typeVal = node["@type"];
        const isCourse =
          typeVal === "Course" ||
          (Array.isArray(typeVal) && typeVal.includes("Course"));
        if (!isCourse) continue;

        if (typeof node.name === "string") title = node.name;
        if (typeof node.description === "string") description = node.description;
        if (typeof node.image === "string") thumbnailUrl = node.image;

        const provider = node.provider as Record<string, unknown> | undefined;
        if (!instructor && typeof provider?.name === "string") {
          instructor = provider.name;
        }

        const sections = asArray(
          (node.syllabusSections ?? node.hasPart) as Record<string, unknown> | Array<Record<string, unknown>>
        );
        sections.forEach((sec, sIdx) => {
          const secTitle = typeof sec.name === "string" ? sec.name.trim() : "";
          const parts = asArray(
            sec.hasPart as Record<string, unknown> | Array<Record<string, unknown>>
          );
          if (!secTitle) return;

          const lessons: ExtractedLesson[] =
            parts.length > 0
              ? parts
                  .map((p, lIdx) => ({
                    title: typeof p.name === "string" ? p.name.trim() : "",
                    description:
                      typeof p.description === "string" ? p.description : "",
                    resourceUrl: typeof p.url === "string" ? p.url : "",
                    durationSeconds:
                      typeof p.timeRequired === "string"
                        ? parseIso8601Duration(p.timeRequired)
                        : undefined,
                    order: lIdx,
                  }))
                  .filter((l) => l.title.length > 0)
              : [];

          if (lessons.length > 0) {
            modules.push({ title: secTitle, order: sIdx, lessons });
          }
        });
      }
    } catch {
      // Ignore invalid JSON-LD
    }
  });

  if (modules.length === 0) {
    throw new CourseImportError(
      `No structured curriculum modules/lessons were publicly exposed on this ${platform} page. Copy the syllabus text from your browser and use the Paste Syllabus fallback below.`,
      "EXTRACTION_EMPTY",
      422,
      true
    );
  }

  return finalizeExtractedCourse({
    platform,
    sourceUrl: finalUrl,
    title: title || `${platform} Course`,
    description,
    instructor,
    thumbnailUrl,
    modules,
    extractionMethod: "public_json_ld",
  });
}
