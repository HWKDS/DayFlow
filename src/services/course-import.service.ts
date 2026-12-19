import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { createAppError } from "@/lib/api";
import { getLocalDateKey } from "@/lib/date";
import { Course } from "@/lib/models/Course";
import { CourseLesson } from "@/lib/models/CourseLesson";
import { ActivityLog } from "@/lib/models/ActivityLog";
import { ensureUserSettings } from "@/services/bootstrap";
import {
  getCourseById,
  recalculateCourseProgress,
  type CourseDTO,
} from "@/services/course.service";
import { secondsToEstimatedMinutes } from "@/lib/course-importer/duration";
import type { CoursePlatform, Priority } from "@/lib/constants";

export async function findDuplicateCourse(
  userId: string,
  sourceUrl?: string | null
): Promise<{ id: string; title: string; totalLessons: number } | null> {
  if (!sourceUrl || !sourceUrl.trim()) return null;
  await connectDB();

  const normalized = sourceUrl.trim().replace(/\/+$/, "");
  const variants = [normalized, `${normalized}/`];

  const existing = await Course.findOne({
    userId,
    url: { $in: variants },
  })
    .select("_id title totalLessons")
    .lean();

  if (!existing) return null;
  return {
    id: existing._id.toString(),
    title: existing.title,
    totalLessons: existing.totalLessons || 0,
  };
}

export interface ConfirmImportInput {
  platform: CoursePlatform;
  sourceUrl?: string;
  title: string;
  description?: string;
  instructor?: string;
  thumbnailUrl?: string;
  priority?: Priority;
  allowDuplicate?: boolean;
  modules: Array<{
    title: string;
    description?: string;
    order: number;
    lessons: Array<{
      title: string;
      description?: string;
      resourceUrl?: string;
      durationSeconds?: number;
      order: number;
    }>;
  }>;
}

/**
 * Automatically persists an extracted course, all modules (in original order),
 * and all lessons (in original order with durations & resource URLs) into MongoDB.
 * Every imported lesson starts incomplete; prevents accidental duplicate imports.
 */
export async function importCourseIntoDatabase(
  userId: string,
  input: ConfirmImportInput
): Promise<CourseDTO> {
  await connectDB();

  if (!input.allowDuplicate && input.sourceUrl?.trim()) {
    const duplicate = await findDuplicateCourse(userId, input.sourceUrl);
    if (duplicate) {
      throw createAppError(
        `This course is already imported as "${duplicate.title}" (${duplicate.totalLessons} lessons).`,
        409
      );
    }
  }

  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);

  const sortedModules = [...input.modules].sort((a, b) => a.order - b.order);

  const moduleDocs = sortedModules.map((mod, mIdx) => ({
    _id: new mongoose.Types.ObjectId(),
    title: mod.title.trim().slice(0, 200),
    description: (mod.description || "").trim().slice(0, 1000),
    order: mIdx,
  }));

  let totalDurationSeconds = 0;
  const lessonDocs: Array<{
    userId: mongoose.Types.ObjectId;
    courseId: mongoose.Types.ObjectId;
    moduleId: mongoose.Types.ObjectId;
    title: string;
    description: string;
    resourceUrl: string;
    estimatedMinutes: number;
    durationSeconds?: number;
    order: number;
    completed: boolean;
  }> = [];

  const courseId = new mongoose.Types.ObjectId();

  sortedModules.forEach((mod, mIdx) => {
    const moduleId = moduleDocs[mIdx]._id;
    const sortedLessons = [...mod.lessons].sort((a, b) => a.order - b.order);
    sortedLessons.forEach((lesson, lIdx) => {
      const secs =
        typeof lesson.durationSeconds === "number" && lesson.durationSeconds > 0
          ? Math.round(lesson.durationSeconds)
          : undefined;
      if (secs) totalDurationSeconds += secs;

      lessonDocs.push({
        userId: new mongoose.Types.ObjectId(userId),
        courseId,
        moduleId,
        title: lesson.title.trim().slice(0, 250),
        description: (lesson.description || "").trim().slice(0, 2000),
        resourceUrl: (lesson.resourceUrl || "").trim(),
        estimatedMinutes: secondsToEstimatedMinutes(secs),
        durationSeconds: secs,
        order: lIdx,
        completed: false,
      });
    });
  });

  if (lessonDocs.length === 0) {
    throw createAppError("No lessons found to import.", 400);
  }

  await Course.create({
    _id: courseId,
    userId: new mongoose.Types.ObjectId(userId),
    title: input.title.trim().slice(0, 200),
    platform: input.platform,
    url: (input.sourceUrl || "").trim(),
    instructor: (input.instructor || "").trim().slice(0, 150),
    description: (input.description || "").trim().slice(0, 2000),
    thumbnailUrl: (input.thumbnailUrl || "").trim(),
    totalDurationSeconds,
    priority: input.priority ?? "medium",
    status: "active",
    modules: moduleDocs,
    totalLessons: lessonDocs.length,
    completedLessons: 0,
  });

  await CourseLesson.insertMany(lessonDocs, { ordered: true });
  await recalculateCourseProgress(courseId.toString());

  await ActivityLog.create({
    userId: new mongoose.Types.ObjectId(userId),
    type: "course_created",
    date: today,
    entityType: "course",
    entityId: courseId,
    title: input.title.trim(),
    metadata: {
      imported: true,
      platform: input.platform,
      modules: moduleDocs.length,
      lessons: lessonDocs.length,
    },
  });

  return getCourseById(userId, courseId.toString());
}
