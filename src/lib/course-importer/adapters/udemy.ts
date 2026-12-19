import * as cheerio from "cheerio";
import {
  parseHumanDuration,
  parseIso8601Duration,
} from "@/lib/course-importer/duration";
import { safeFetchText } from "@/lib/course-importer/safe-fetch";
import { finalizeExtractedCourse } from "@/lib/course-importer/stats";
import {
  CourseImportError,
  type ExtractedCourse,
  type ExtractedLesson,
  type ExtractedModule,
} from "@/lib/course-importer/types";

function absoluteUdemyUrl(maybeRelative?: string | null): string {
  if (!maybeRelative || !maybeRelative.trim()) return "";
  try {
    const u = new URL(maybeRelative.trim(), "https://www.udemy.com");
    return u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractUdemyMetadata($: cheerio.CheerioAPI) {
  const title =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("h1").first().text().trim() ||
    $("title").text().replace(/\s*\|\s*Udemy\s*$/i, "").trim();

  const description =
    $('meta[property="og:description"]').attr("content")?.trim() ||
    $('meta[name="description"]').attr("content")?.trim() ||
    "";

  const thumbnailUrl = $('meta[property="og:image"]').attr("content")?.trim() || "";
  const instructor =
    $('[data-purpose="instructor-name-top"] a').first().text().trim() ||
    $('[data-purpose="instructor-name-top"]').first().text().trim() ||
    "";

  return { title, description, thumbnailUrl, instructor };
}

/**
 * Priority 1: Parse publicly available JSON-LD structured data (`@type: Course`).
 */
function parseFromJsonLd(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): ExtractedCourse | null {
  const scripts = $('script[type="application/ld+json"]');
  let metaTitle = "";
  let metaDesc = "";
  let metaInstructor = "";
  let metaThumb = "";
  const modules: ExtractedModule[] = [];

  scripts.each((_, el) => {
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

        if (typeof node.name === "string" && !metaTitle) metaTitle = node.name;
        if (typeof node.description === "string" && !metaDesc) metaDesc = node.description;
        if (typeof node.image === "string" && !metaThumb) metaThumb = node.image;
        else if (Array.isArray(node.image) && typeof node.image[0] === "string" && !metaThumb) {
          metaThumb = node.image[0];
        }

        const instances = asArray(node.hasCourseInstance as Record<string, unknown> | Array<Record<string, unknown>>);
        for (const inst of instances) {
          const instructors = asArray(inst.instructor as Record<string, unknown> | Array<Record<string, unknown>>);
          if (!metaInstructor && instructors.length > 0) {
            const names = instructors
              .map((i) => (typeof i.name === "string" ? i.name : ""))
              .filter(Boolean);
            if (names.length > 0) metaInstructor = names.join(", ");
          }
        }

        // Check `syllabusSections` or `hasPart` for real structured sections
        const sections = asArray(
          (node.syllabusSections ?? node.hasPart) as Record<string, unknown> | Array<Record<string, unknown>>
        );
        sections.forEach((sec, sIdx) => {
          const secTitle = typeof sec.name === "string" ? sec.name.trim() : "";
          const parts = asArray(
            sec.hasPart as Record<string, unknown> | Array<Record<string, unknown>>
          );
          if (!secTitle || parts.length === 0) return;

          const lessons: ExtractedLesson[] = parts
            .map((p, lIdx) => {
              const lTitle = typeof p.name === "string" ? p.name.trim() : "";
              const lDur =
                typeof p.timeRequired === "string"
                  ? parseIso8601Duration(p.timeRequired)
                  : undefined;
              const lUrl =
                typeof p.url === "string" ? absoluteUdemyUrl(p.url) : "";
              return {
                title: lTitle,
                description: typeof p.description === "string" ? p.description : "",
                resourceUrl: lUrl,
                durationSeconds: lDur,
                order: lIdx,
              };
            })
            .filter((l) => l.title.length > 0);

          if (lessons.length > 0) {
            modules.push({
              title: secTitle,
              description: typeof sec.description === "string" ? sec.description : "",
              order: sIdx,
              lessons,
            });
          }
        });
      }
    } catch {
      // Ignore malformed ld+json block
    }
  });

  if (modules.length === 0) return null;

  const fallbackMeta = extractUdemyMetadata($);
  return finalizeExtractedCourse({
    platform: "Udemy",
    sourceUrl,
    title: metaTitle || fallbackMeta.title || "Udemy Course",
    description: metaDesc || fallbackMeta.description,
    instructor: metaInstructor || fallbackMeta.instructor,
    thumbnailUrl: metaThumb || fallbackMeta.thumbnailUrl,
    modules,
    extractionMethod: "udemy_json_ld",
  });
}

/**
 * Priority 2: Parse publicly embedded curriculum JSON state inside HTML attributes or script tags.
 */
function parseFromEmbeddedJson(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): ExtractedCourse | null {
  const candidates: Array<Record<string, unknown>> = [];

  $("[data-module-args]").each((_, el) => {
    const raw = $(el).attr("data-module-args");
    if (!raw || (!raw.includes("sections") && !raw.includes("curriculum"))) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      candidates.push(parsed);
    } catch {
      // skip
    }
  });

  $("script#__NEXT_DATA__").each((_, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      candidates.push(parsed);
    } catch {
      // skip
    }
  });

  const findCurriculumSections = (obj: unknown, depth = 0): Array<Record<string, unknown>> | null => {
    if (!obj || typeof obj !== "object" || depth > 8) return null;
    const rec = obj as Record<string, unknown>;
    if (Array.isArray(rec.sections) && rec.sections.length > 0) {
      const first = rec.sections[0] as Record<string, unknown> | undefined;
      if (first && typeof first === "object" && typeof first.title === "string" && Array.isArray(first.items)) {
        return rec.sections as Array<Record<string, unknown>>;
      }
    }
    for (const val of Object.values(rec)) {
      const hit = findCurriculumSections(val, depth + 1);
      if (hit) return hit;
    }
    return null;
  };

  for (const candidate of candidates) {
    const sections = findCurriculumSections(candidate);
    if (!sections || sections.length === 0) continue;

    const modules: ExtractedModule[] = [];
    sections.forEach((sec, sIdx) => {
      const secTitle = typeof sec.title === "string" ? sec.title.trim() : "";
      const items = Array.isArray(sec.items) ? (sec.items as Array<Record<string, unknown>>) : [];
      if (!secTitle || items.length === 0) return;

      const lessons: ExtractedLesson[] = items
        .map((item, lIdx) => {
          const lTitle = typeof item.title === "string" ? item.title.trim() : "";
          const rawSeconds =
            typeof item.content_length === "number" && item.content_length > 0
              ? item.content_length
              : typeof item.content_length_text === "string"
                ? parseHumanDuration(item.content_length_text)
                : undefined;
          const lUrl =
            typeof item.url === "string" ? absoluteUdemyUrl(item.url) : "";
          return {
            title: lTitle,
            description:
              typeof item.description === "string"
                ? item.description.replace(/<[^>]+>/g, " ").trim()
                : "",
            resourceUrl: lUrl,
            durationSeconds: rawSeconds,
            order: lIdx,
          };
        })
        .filter((l) => l.title.length > 0);

      if (lessons.length > 0) {
        modules.push({ title: secTitle, order: sIdx, lessons });
      }
    });

    if (modules.length > 0) {
      const meta = extractUdemyMetadata($);
      return finalizeExtractedCourse({
        platform: "Udemy",
        sourceUrl,
        title: meta.title || "Udemy Course",
        description: meta.description,
        instructor: meta.instructor,
        thumbnailUrl: meta.thumbnailUrl,
        modules,
        extractionMethod: "udemy_embedded_json",
      });
    }
  }

  return null;
}

/**
 * Priority 3: Parse rendered public HTML curriculum DOM using cheerio.
 */
function parseFromHtmlDom(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): ExtractedCourse | null {
  const sectionEls = $('[data-purpose="curriculum-section"], [data-purpose^="section-panel"]');
  const modules: ExtractedModule[] = [];

  sectionEls.each((sIdx, secEl) => {
    const $sec = $(secEl);
    const secTitle =
      $sec.find('[data-purpose="section-title"]').first().text().trim() ||
      $sec.find("h3 button span").first().text().trim() ||
      $sec.find("h3").first().text().trim();

    if (!secTitle) return;

    const lessons: ExtractedLesson[] = [];
    const lectureEls = $sec.find(
      '[data-purpose="lecture-item"], [data-purpose="curriculum-item"]'
    );

    lectureEls.each((lIdx, lecEl) => {
      const $lec = $(lecEl);
      const lTitle =
        $lec.find('[data-purpose="item-title"]').first().text().trim() ||
        $lec.find("a").first().text().trim();
      const rawDur = $lec
        .find('[data-purpose="content-summary"], [data-purpose="duration"]')
        .first()
        .text()
        .trim();
      const href = $lec.find("a").first().attr("href");

      if (lTitle) {
        lessons.push({
          title: lTitle,
          resourceUrl: absoluteUdemyUrl(href),
          durationSeconds: parseHumanDuration(rawDur),
          order: lIdx,
        });
      }
    });

    if (lessons.length > 0) {
      modules.push({ title: secTitle, order: sIdx, lessons });
    }
  });

  if (modules.length === 0) return null;

  const meta = extractUdemyMetadata($);
  return finalizeExtractedCourse({
    platform: "Udemy",
    sourceUrl,
    title: meta.title || "Udemy Course",
    description: meta.description,
    instructor: meta.instructor,
    thumbnailUrl: meta.thumbnailUrl,
    modules,
    extractionMethod: "udemy_html_dom",
  });
}

export function parseUdemyHtml(html: string, sourceUrl: string): ExtractedCourse {
  const $ = cheerio.load(html);

  const fromJsonLd = parseFromJsonLd($, sourceUrl);
  if (fromJsonLd && fromJsonLd.totalLessons > 0) return fromJsonLd;

  const fromEmbedded = parseFromEmbeddedJson($, sourceUrl);
  if (fromEmbedded && fromEmbedded.totalLessons > 0) return fromEmbedded;

  const fromDom = parseFromHtmlDom($, sourceUrl);
  if (fromDom && fromDom.totalLessons > 0) return fromDom;

  throw new CourseImportError(
    "Udemy's public page did not include readable curriculum sections or lectures in the initial HTML. Copy the course content text from your browser and use the Paste Syllabus fallback below to import all modules, lessons, and durations.",
    "EXTRACTION_EMPTY",
    422,
    true
  );
}

export async function extractUdemyCourse(normalizedUrl: string): Promise<ExtractedCourse> {
  const { text, finalUrl } = await safeFetchText(normalizedUrl, {
    allowedDomains: ["udemy.com"],
    timeoutMs: 12000,
    maxBytes: 6 * 1024 * 1024,
  });

  return parseUdemyHtml(text, finalUrl);
}
