import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiSuccess, handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { COURSE_PLATFORMS } from "@/lib/constants";
import { courseImportPreviewSchema } from "@/lib/validation";
import {
  detectCoursePlatform,
  extractCourseFromUrl,
  parseSyllabusText,
} from "@/lib/course-importer";
import { finalizeExtractedCourse } from "@/lib/course-importer/stats";
import { CourseImportError } from "@/lib/course-importer/types";
import { findDuplicateCourse } from "@/services/course-import.service";

export const maxDuration = 30;

const extensionPayloadSchema = z.object({
  platform: z.enum(COURSE_PLATFORMS).optional().default("Udemy"),
  sourceUrl: z.string().trim().max(2000).optional().default(""),
  title: z.string().trim().min(1, "Course title missing from extension JSON").max(200),
  description: z.string().trim().max(2000).optional().default(""),
  instructor: z.string().trim().max(150).optional().default(""),
  thumbnailUrl: z.string().trim().max(1000).optional().default(""),
  warnings: z.array(z.string().max(400)).optional().default([]),
  modules: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(1000).optional().default(""),
        order: z.number().int().min(0).optional(),
        lessons: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(250),
              description: z.string().trim().max(2000).optional().default(""),
              resourceUrl: z.string().trim().max(1000).optional().default(""),
              durationSeconds: z.number().int().min(0).max(86400).optional(),
              order: z.number().int().min(0).optional(),
            })
          )
          .min(1)
          .max(500),
      })
    )
    .min(1)
    .max(200),
});

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`course-import:${session.userId}`, 15, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Too many import attempts. Please wait a moment and try again.",
        },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const parsed = courseImportPreviewSchema.parse(body);

    let extracted;
    if (parsed.extensionJson && parsed.extensionJson.trim().length > 0) {
      let rawObj: unknown;
      try {
        rawObj = JSON.parse(parsed.extensionJson);
      } catch {
        throw new CourseImportError(
          "Invalid JSON pasted. Copy the output directly from the DAYFLOW Course Helper extension.",
          "EXTRACTION_EMPTY",
          400,
          true
        );
      }
      const validated = extensionPayloadSchema.parse(rawObj);
      extracted = finalizeExtractedCourse({
        platform: validated.platform,
        sourceUrl: validated.sourceUrl,
        title: validated.title,
        description: validated.description,
        instructor: validated.instructor,
        thumbnailUrl: validated.thumbnailUrl,
        modules: validated.modules.map((m, mIdx) => ({
          title: m.title,
          description: m.description,
          order: m.order ?? mIdx,
          lessons: m.lessons.map((l, lIdx) => ({
            title: l.title,
            description: l.description,
            resourceUrl: l.resourceUrl,
            durationSeconds: l.durationSeconds,
            order: l.order ?? lIdx,
          })),
        })),
        extractionMethod: "browser_extension",
        warnings: validated.warnings,
      });
    } else if (parsed.syllabusText && parsed.syllabusText.trim().length > 0) {
      let platform = parsed.platform ?? "Other";
      let sourceUrl = parsed.url?.trim() || "";
      if (sourceUrl) {
        try {
          const detected = detectCoursePlatform(sourceUrl);
          platform = detected.platform;
          sourceUrl = detected.normalizedUrl;
        } catch {
          // Allow syllabus paste even without a recognized course URL
        }
      }
      extracted = parseSyllabusText({
        text: parsed.syllabusText,
        title: parsed.title,
        instructor: parsed.instructor,
        platform,
        sourceUrl,
      });
    } else {
      extracted = await extractCourseFromUrl(parsed.url);
    }

    const duplicate = await findDuplicateCourse(
      session.userId,
      extracted.sourceUrl
    );

    return apiSuccess({ course: extracted, duplicate });
  } catch (error) {
    if (error instanceof CourseImportError) {
      return NextResponse.json(
        {
          ok: false,
          error: error.message,
          code: error.code,
          allowSyllabusFallback: error.allowSyllabusFallback,
        },
        { status: error.statusCode }
      );
    }
    return handleApiError(error);
  }
}
