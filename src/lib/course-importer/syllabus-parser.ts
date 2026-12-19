import type { CoursePlatform } from "@/lib/constants";
import { parseClockDuration, parseHumanDuration } from "@/lib/course-importer/duration";
import { finalizeExtractedCourse } from "@/lib/course-importer/stats";
import {
  CourseImportError,
  type ExtractedCourse,
  type ExtractedLesson,
  type ExtractedModule,
} from "@/lib/course-importer/types";

const PURE_NOISE_RE =
  /^(?:preview|play|start|resume|complete|completed|expand all sections|collapse all sections|show more sections|course content|resources|\d+\s+more\s+sections?|hide|show less)$/i;

const SECTION_META_RE =
  /^\d+\s+(?:lectures?|videos?|lessons?|items?)\s*(?:[•·|,-]\s*.+)?$/i;

const QUIZ_META_RE = /^\d+\s+questions?$/i;

const SECTION_HEADER_RE =
  /^(?:#{1,3}\s+|(?:section|module|week|chapter|part|unit)\s+\d+\s*[:.\-—–]?\s*)(.+)$/i;

const INLINE_DURATION_RE =
  /^[-*•]?\s*(.+?)\s*(?:[—–|•·-]\s*|\s+\(?)\s*((?:\d{1,3}:)?\d{1,2}:\d{2}|\d+\s*(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs))\s*\)?$/i;

const TRAILING_CLOCK_RE =
  /^[-*•]?\s*(.+?)\s+((?:\d{1,3}:)?\d{1,2}:\d{2})$/;

function detectLectureType(title: string, nextLine?: string): string | undefined {
  if (/^quiz\b/i.test(title) || (nextLine && QUIZ_META_RE.test(nextLine))) {
    return "Quiz";
  }
  if (/^coding exercise\b/i.test(title)) return "Coding Exercise";
  if (/^assignment\b/i.test(title)) return "Assignment";
  if (/^practice test\b/i.test(title)) return "Practice Test";
  if (/\barticle\b/i.test(title) || (nextLine && /^article$/i.test(nextLine))) {
    return "Article";
  }
  return undefined;
}

/**
 * Deterministic, zero-hallucination syllabus parser for copy-pasted Udemy and
 * general course curricula.
 *
 * Handles:
 * - Section/module headings (explicit "Section 1: ...", "Module 2: ...", markdown "#",
 *   or a title line followed immediately by "12 lectures • 1hr 45min")
 * - Standalone durations ("05:25", "1:02:30") — never treated as lesson titles
 * - Inline durations ("Values and Variables — 16:05", "Data Types (12:30)", "Setup 04:10")
 * - Lectures without durations, Articles, Quizzes, Coding Exercises, Assignments
 * - Numbered and unnumbered curriculum items
 */
export function parseSyllabusText(params: {
  text: string;
  title?: string;
  platform?: CoursePlatform;
  sourceUrl?: string;
  instructor?: string;
}): ExtractedCourse {
  const rawLines = params.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !PURE_NOISE_RE.test(l));

  if (rawLines.length === 0) {
    throw new CourseImportError(
      "Paste the course syllabus or curriculum text first.",
      "EXTRACTION_EMPTY",
      400,
      true
    );
  }

  const modules: ExtractedModule[] = [];
  let currentModule: ExtractedModule | null = null;
  let skippedStandaloneDurations = 0;

  const ensureModule = (): ExtractedModule => {
    if (!currentModule) {
      currentModule = {
        title: "Course Curriculum",
        order: modules.length,
        lessons: [],
      };
      modules.push(currentModule);
    }
    return currentModule;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const nextLine = rawLines[i + 1];

    // 1. Standalone duration line (e.g. "05:25" or "1:02:30") — NEVER becomes a lesson title!
    const standaloneClock = parseClockDuration(line);
    if (standaloneClock !== undefined) {
      if (currentModule && currentModule.lessons.length > 0) {
        const prevLesson = currentModule.lessons[currentModule.lessons.length - 1];
        if (prevLesson.durationSeconds === undefined) {
          prevLesson.durationSeconds = standaloneClock;
          continue;
        }
      }
      skippedStandaloneDurations++;
      continue;
    }

    // 2. Skip pure metadata lines like "12 lectures • 1hr 45min", "5 questions", "Article"
    if (SECTION_META_RE.test(line) || QUIZ_META_RE.test(line) || /^article$/i.test(line)) {
      // Mark previous lesson type if line says "5 questions" or "Article"
      if (currentModule && currentModule.lessons.length > 0) {
        const prevLesson = currentModule.lessons[currentModule.lessons.length - 1];
        if (QUIZ_META_RE.test(line) && !prevLesson.description) {
          prevLesson.description = `Type: Quiz (${line})`;
        } else if (/^article$/i.test(line) && !prevLesson.description) {
          prevLesson.description = "Type: Article";
        }
      }
      continue;
    }

    // 3. Explicit section/module header
    const secMatch = line.match(SECTION_HEADER_RE);
    if (secMatch) {
      const cleanTitle = secMatch[1]
        .replace(/\s*\d+\s+(?:lectures?|videos?|lessons?).*$/i, "")
        .trim();
      if (cleanTitle) {
        currentModule = {
          title: cleanTitle,
          order: modules.length,
          lessons: [],
        };
        modules.push(currentModule);
        continue;
      }
    }

    // 4. Implicit Udemy section header: any title line immediately followed by "N lectures • ..."
    if (nextLine && SECTION_META_RE.test(nextLine) && !parseClockDuration(line)) {
      const cleanSec = line.replace(/^\d+[.)]\s+/, "").trim();
      if (cleanSec) {
        currentModule = {
          title: cleanSec,
          order: modules.length,
          lessons: [],
        };
        modules.push(currentModule);
        continue;
      }
    }

    // 5. Inline "Lesson Title — 05:25" or "- Values and Variables (16:05)"
    const inlineMatch = line.match(INLINE_DURATION_RE);
    if (inlineMatch) {
      const lTitle = inlineMatch[1]
        .replace(/^[-*•]\s+/, "")
        .replace(/^\d+[.)]\s+/, "")
        .trim();
      const dur = parseHumanDuration(inlineMatch[2]);
      if (lTitle && parseClockDuration(lTitle) === undefined) {
        const mod = ensureModule();
        const type = detectLectureType(lTitle, nextLine);
        mod.lessons.push({
          title: lTitle,
          description: type ? `Type: ${type}` : "",
          durationSeconds: dur,
          order: mod.lessons.length,
        });
        continue;
      }
    }

    // 6. Trailing whitespace-separated clock duration: "Introduction 05:25"
    const trailingMatch = line.match(TRAILING_CLOCK_RE);
    if (trailingMatch) {
      const lTitle = trailingMatch[1]
        .replace(/^[-*•]\s+/, "")
        .replace(/^\d+[.)]\s+/, "")
        .trim();
      const dur = parseClockDuration(trailingMatch[2]);
      if (lTitle && parseClockDuration(lTitle) === undefined) {
        const mod = ensureModule();
        const type = detectLectureType(lTitle, nextLine);
        mod.lessons.push({
          title: lTitle,
          description: type ? `Type: ${type}` : "",
          durationSeconds: dur,
          order: mod.lessons.length,
        });
        continue;
      }
    }

    // 7. Plain lesson line (numbered or unnumbered, lecture/article/quiz/coding exercise)
    const cleanLessonTitle = line
      .replace(/^[-*•]\s+/, "")
      .replace(/^\d+[.)]\s+/, "")
      .trim();
    if (cleanLessonTitle.length > 0 && parseClockDuration(cleanLessonTitle) === undefined) {
      const mod = ensureModule();
      const type = detectLectureType(cleanLessonTitle, nextLine);
      const lesson: ExtractedLesson = {
        title: cleanLessonTitle,
        description: type ? `Type: ${type}` : "",
        order: mod.lessons.length,
      };
      mod.lessons.push(lesson);
    }
  }

  const warnings: string[] = [];
  if (skippedStandaloneDurations > 0) {
    warnings.push(
      `Ignored ${skippedStandaloneDurations} unmatched standalone duration line(s) instead of creating blank lessons.`
    );
  }

  const course = finalizeExtractedCourse({
    platform: params.platform ?? "Other",
    sourceUrl: params.sourceUrl ?? "",
    title: params.title?.trim() || "Imported Course",
    instructor: params.instructor || "",
    modules,
    extractionMethod: "syllabus_paste",
    warnings,
  });

  if (course.totalLessons === 0) {
    throw new CourseImportError(
      "Could not detect any lessons from the pasted syllabus text. Include section headers (e.g. 'Section 1: Intro') and lesson titles one per line.",
      "EXTRACTION_EMPTY",
      422,
      true
    );
  }

  return course;
}
