import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { createAppError, isValidObjectId } from "@/lib/api";
import { getLocalDateKey } from "@/lib/date";
import { Course, type ICourse } from "@/lib/models/Course";
import { CourseLesson, type ICourseLesson } from "@/lib/models/CourseLesson";
import { ActivityLog } from "@/lib/models/ActivityLog";
import { ensureUserSettings } from "@/services/bootstrap";
import type { CoursePlatform, CourseStatus, Priority } from "@/lib/constants";

export interface LessonDTO {
  id: string;
  courseId: string;
  moduleId: string;
  title: string;
  description: string;
  resourceUrl: string;
  estimatedMinutes: number;
  durationSeconds?: number;
  order: number;
  completed: boolean;
  completedDate?: string;
  completedAt?: string;
  scheduledDate?: string;
}

export interface ModuleDTO {
  id: string;
  title: string;
  description: string;
  order: number;
  totalLessons: number;
  completedLessons: number;
  percentage: number;
  lessons: LessonDTO[];
}

export interface CourseDTO {
  id: string;
  title: string;
  platform: CoursePlatform;
  url: string;
  instructor: string;
  description: string;
  thumbnailUrl: string;
  totalDurationSeconds: number;
  priority: Priority;
  status: CourseStatus;
  totalLessons: number;
  completedLessons: number;
  percentage: number;
  modules: ModuleDTO[];
  createdAt: string;
  updatedAt: string;
}

export function serializeLesson(l: ICourseLesson): LessonDTO {
  return {
    id: l._id.toString(),
    courseId: l.courseId.toString(),
    moduleId: l.moduleId.toString(),
    title: l.title,
    description: l.description || "",
    resourceUrl: l.resourceUrl || "",
    estimatedMinutes: l.estimatedMinutes || 20,
    durationSeconds: l.durationSeconds,
    order: l.order,
    completed: Boolean(l.completed),
    completedDate: l.completedDate,
    completedAt: l.completedAt?.toISOString(),
    scheduledDate: l.scheduledDate,
  };
}

export async function recalculateCourseProgress(courseId: string): Promise<{
  totalLessons: number;
  completedLessons: number;
  totalDurationSeconds: number;
}> {
  const lessons = await CourseLesson.find({ courseId })
    .select("completed durationSeconds")
    .lean<Array<{ completed?: boolean; durationSeconds?: number }>>();

  const totalLessons = lessons.length;
  const completedLessons = lessons.filter((l) => l.completed).length;
  const totalDurationSeconds = lessons.reduce(
    (sum, l) =>
      sum +
      (typeof l.durationSeconds === "number" && l.durationSeconds > 0
        ? l.durationSeconds
        : 0),
    0
  );

  const course = await Course.findById(courseId);
  if (course) {
    course.totalLessons = totalLessons;
    course.completedLessons = completedLessons;
    course.totalDurationSeconds = totalDurationSeconds;
    if (totalLessons > 0 && completedLessons === totalLessons) {
      course.status = "completed";
    } else if (
      course.status === "completed" &&
      completedLessons < totalLessons
    ) {
      course.status = "active";
    }
    await course.save();
  }

  return { totalLessons, completedLessons, totalDurationSeconds };
}

function buildCourseDTO(course: ICourse, lessons: ICourseLesson[]): CourseDTO {
  const lessonsByModule = new Map<string, ICourseLesson[]>();
  for (const lesson of lessons) {
    const mid = lesson.moduleId.toString();
    const list = lessonsByModule.get(mid) ?? [];
    list.push(lesson);
    lessonsByModule.set(mid, list);
  }

  const modules: ModuleDTO[] = [...course.modules]
    .sort((a, b) => a.order - b.order)
    .map((mod) => {
      const mLessons = (lessonsByModule.get(mod._id.toString()) ?? []).sort(
        (a, b) => a.order - b.order
      );
      const completedCount = mLessons.filter((l) => l.completed).length;
      const total = mLessons.length;
      return {
        id: mod._id.toString(),
        title: mod.title,
        description: mod.description || "",
        order: mod.order,
        totalLessons: total,
        completedLessons: completedCount,
        percentage: total > 0 ? Math.round((completedCount / total) * 100) : 0,
        lessons: mLessons.map(serializeLesson),
      };
    });

  const totalLessons = lessons.length;
  const completedLessons = lessons.filter((l) => l.completed).length;

  return {
    id: course._id.toString(),
    title: course.title,
    platform: course.platform,
    url: course.url || "",
    instructor: course.instructor || "",
    description: course.description || "",
    thumbnailUrl: course.thumbnailUrl || "",
    totalDurationSeconds: course.totalDurationSeconds || 0,
    priority: course.priority,
    status: course.status,
    totalLessons,
    completedLessons,
    percentage:
      totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
    modules,
    createdAt: course.createdAt.toISOString(),
    updatedAt: course.updatedAt.toISOString(),
  };
}

export async function listCourses(userId: string): Promise<CourseDTO[]> {
  await connectDB();
  const [courses, lessons] = await Promise.all([
    Course.find({ userId }).sort({ createdAt: -1 }).lean<ICourse[]>(),
    CourseLesson.find({ userId }).sort({ order: 1 }).lean<ICourseLesson[]>(),
  ]);

  const byCourse = new Map<string, ICourseLesson[]>();
  for (const l of lessons) {
    const cid = l.courseId.toString();
    const list = byCourse.get(cid) ?? [];
    list.push(l);
    byCourse.set(cid, list);
  }

  return courses.map((c) => buildCourseDTO(c, byCourse.get(c._id.toString()) ?? []));
}

export async function getCourseById(
  userId: string,
  courseId: string
): Promise<CourseDTO> {
  if (!isValidObjectId(courseId)) throw createAppError("Invalid course ID", 400);
  await connectDB();
  const course = await Course.findOne({ _id: courseId, userId }).lean<ICourse | null>();
  if (!course) throw createAppError("Course not found", 404);
  const lessons = await CourseLesson.find({ userId, courseId })
    .sort({ order: 1 })
    .lean<ICourseLesson[]>();
  return buildCourseDTO(course, lessons);
}

export async function createCourse(
  userId: string,
  input: {
    title: string;
    platform: CoursePlatform;
    url?: string;
    instructor?: string;
    description?: string;
    priority: Priority;
    status: CourseStatus;
    initialModules?: string[];
  }
): Promise<CourseDTO> {
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);

  const modules = (input.initialModules ?? [])
    .filter((m) => m.trim().length > 0)
    .map((title, idx) => ({
      _id: new mongoose.Types.ObjectId(),
      title: title.trim(),
      description: "",
      order: idx,
    }));

  const course = await Course.create({
    userId: new mongoose.Types.ObjectId(userId),
    title: input.title,
    platform: input.platform,
    url: input.url || "",
    instructor: input.instructor || "",
    description: input.description || "",
    priority: input.priority,
    status: input.status,
    modules,
    totalLessons: 0,
    completedLessons: 0,
  });

  await ActivityLog.create({
    userId: new mongoose.Types.ObjectId(userId),
    type: "course_created",
    date: today,
    entityType: "course",
    entityId: course._id,
    title: course.title,
  });

  return buildCourseDTO(course.toObject() as ICourse, []);
}

export async function updateCourse(
  userId: string,
  courseId: string,
  input: Partial<{
    title: string;
    platform: CoursePlatform;
    url: string;
    instructor: string;
    description: string;
    priority: Priority;
    status: CourseStatus;
  }>
): Promise<CourseDTO> {
  if (!isValidObjectId(courseId)) throw createAppError("Invalid course ID", 400);
  await connectDB();
  const course = await Course.findOneAndUpdate(
    { _id: courseId, userId },
    { $set: input },
    { new: true, runValidators: true }
  );
  if (!course) throw createAppError("Course not found", 404);
  const lessons = await CourseLesson.find({ userId, courseId })
    .sort({ order: 1 })
    .lean<ICourseLesson[]>();
  return buildCourseDTO(course.toObject() as ICourse, lessons);
}

export async function deleteCourse(userId: string, courseId: string): Promise<void> {
  if (!isValidObjectId(courseId)) throw createAppError("Invalid course ID", 400);
  await connectDB();
  const deleted = await Course.findOneAndDelete({ _id: courseId, userId });
  if (!deleted) throw createAppError("Course not found", 404);
  await CourseLesson.deleteMany({ userId, courseId });
}

export async function addModuleToCourse(
  userId: string,
  courseId: string,
  input: { title: string; description?: string }
): Promise<CourseDTO> {
  if (!isValidObjectId(courseId)) throw createAppError("Invalid course ID", 400);
  await connectDB();
  const course = await Course.findOne({ _id: courseId, userId });
  if (!course) throw createAppError("Course not found", 404);

  const nextOrder = course.modules.length;
  course.modules.push({
    _id: new mongoose.Types.ObjectId(),
    title: input.title,
    description: input.description || "",
    order: nextOrder,
  });
  await course.save();

  const lessons = await CourseLesson.find({ userId, courseId })
    .sort({ order: 1 })
    .lean<ICourseLesson[]>();
  return buildCourseDTO(course.toObject() as ICourse, lessons);
}

export async function deleteModuleFromCourse(
  userId: string,
  courseId: string,
  moduleId: string
): Promise<CourseDTO> {
  if (!isValidObjectId(courseId) || !isValidObjectId(moduleId)) {
    throw createAppError("Invalid ID", 400);
  }
  await connectDB();
  const course = await Course.findOne({ _id: courseId, userId });
  if (!course) throw createAppError("Course not found", 404);

  course.modules = course.modules.filter((m) => m._id.toString() !== moduleId);
  await course.save();
  await CourseLesson.deleteMany({ userId, courseId, moduleId });
  await recalculateCourseProgress(courseId);

  return getCourseById(userId, courseId);
}

export async function addLessonToCourse(
  userId: string,
  courseId: string,
  input: {
    moduleId: string;
    title: string;
    description?: string;
    resourceUrl?: string;
    estimatedMinutes?: number;
    scheduledDate?: string | null;
  }
): Promise<LessonDTO> {
  if (!isValidObjectId(courseId) || !isValidObjectId(input.moduleId)) {
    throw createAppError("Invalid course or module ID", 400);
  }
  await connectDB();
  const course = await Course.findOne({ _id: courseId, userId });
  if (!course) throw createAppError("Course not found", 404);

  const moduleExists = course.modules.some(
    (m) => m._id.toString() === input.moduleId
  );
  if (!moduleExists) throw createAppError("Module not found in course", 404);

  const count = await CourseLesson.countDocuments({
    userId,
    courseId,
    moduleId: input.moduleId,
  });

  const lesson = await CourseLesson.create({
    userId: new mongoose.Types.ObjectId(userId),
    courseId: new mongoose.Types.ObjectId(courseId),
    moduleId: new mongoose.Types.ObjectId(input.moduleId),
    title: input.title,
    description: input.description || "",
    resourceUrl: input.resourceUrl || "",
    estimatedMinutes: input.estimatedMinutes || 20,
    order: count,
    completed: false,
    scheduledDate: input.scheduledDate || undefined,
  });

  await recalculateCourseProgress(courseId);
  return serializeLesson(lesson);
}

export async function updateLesson(
  userId: string,
  lessonId: string,
  input: Partial<{
    title: string;
    description: string;
    resourceUrl: string;
    estimatedMinutes: number;
    completed: boolean;
    scheduledDate: string | null;
    order: number;
  }>
): Promise<LessonDTO> {
  if (!isValidObjectId(lessonId)) throw createAppError("Invalid lesson ID", 400);
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);

  const lesson = await CourseLesson.findOne({ _id: lessonId, userId });
  if (!lesson) throw createAppError("Lesson not found", 404);

  const wasCompleted = lesson.completed;

  if (input.title !== undefined) lesson.title = input.title;
  if (input.description !== undefined) lesson.description = input.description;
  if (input.resourceUrl !== undefined) lesson.resourceUrl = input.resourceUrl;
  if (input.estimatedMinutes !== undefined)
    lesson.estimatedMinutes = input.estimatedMinutes;
  if (input.order !== undefined) lesson.order = input.order;
  if (input.scheduledDate !== undefined) {
    lesson.scheduledDate = input.scheduledDate === null ? undefined : input.scheduledDate;
  }

  if (input.completed !== undefined) {
    lesson.completed = input.completed;
    if (input.completed && !wasCompleted) {
      lesson.completedDate = today;
      lesson.completedAt = new Date();
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "lesson_completed",
        date: today,
        entityType: "lesson",
        entityId: lesson._id,
        title: lesson.title,
        durationMinutes: lesson.estimatedMinutes,
        metadata: { courseId: lesson.courseId.toString() },
      });
    } else if (!input.completed && wasCompleted) {
      lesson.completedDate = undefined;
      lesson.completedAt = undefined;
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "lesson_reopened",
        date: today,
        entityType: "lesson",
        entityId: lesson._id,
        title: lesson.title,
        metadata: { courseId: lesson.courseId.toString() },
      });
    }
  }

  await lesson.save();
  await recalculateCourseProgress(lesson.courseId.toString());
  return serializeLesson(lesson);
}

export async function deleteLesson(userId: string, lessonId: string): Promise<void> {
  if (!isValidObjectId(lessonId)) throw createAppError("Invalid lesson ID", 400);
  await connectDB();
  const lesson = await CourseLesson.findOneAndDelete({ _id: lessonId, userId });
  if (!lesson) throw createAppError("Lesson not found", 404);
  await recalculateCourseProgress(lesson.courseId.toString());
}
