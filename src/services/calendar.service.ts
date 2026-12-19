import { connectDB } from "@/lib/db";
import { getLocalDateKey, getMonthDateRange } from "@/lib/date";
import { DailyPlan } from "@/lib/models/DailyPlan";
import { DSAProblem, type IDSAProblem } from "@/lib/models/DSAProblem";
import { DSAProgress, type IDSAProgress } from "@/lib/models/DSAProgress";
import { Course, type ICourse } from "@/lib/models/Course";
import { CourseLesson, type ICourseLesson } from "@/lib/models/CourseLesson";
import { Task, type ITask } from "@/lib/models/Task";
import { TaskOccurrence, type ITaskOccurrence } from "@/lib/models/TaskOccurrence";
import { ensureUserSettings } from "@/services/bootstrap";

export interface CalendarEvent {
  id: string;
  date: string;
  type: "dsa" | "lesson" | "task";
  title: string;
  status: "pending" | "completed" | "overdue" | "attempted" | "revision";
  meta?: string;
}

export interface CalendarDaySummary {
  date: string;
  total: number;
  completed: number;
  overdue: number;
  dsaCount: number;
  lessonCount: number;
  taskCount: number;
  completionPercentage: number;
  events: CalendarEvent[];
}

export async function getCalendarMonth(
  userId: string,
  year: number,
  month1To12: number
): Promise<{
  year: number;
  month: number;
  today: string;
  days: Record<string, CalendarDaySummary>;
}> {
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);
  const { startDate, endDate } = getMonthDateRange(year, month1To12);

  const [plans, solvedProgress, problems, lessons, courses, tasks, occurrences] =
    await Promise.all([
      DailyPlan.find({
        userId,
        date: { $gte: startDate, $lte: endDate },
      }).lean(),
      DSAProgress.find({
        userId,
        $or: [
          { solvedDate: { $gte: startDate, $lte: endDate } },
          { assignedDate: { $gte: startDate, $lte: endDate } },
        ],
      }).lean<IDSAProgress[]>(),
      DSAProblem.find().lean<IDSAProblem[]>(),
      CourseLesson.find({
        userId,
        $or: [
          { scheduledDate: { $gte: startDate, $lte: endDate } },
          { completedDate: { $gte: startDate, $lte: endDate } },
        ],
      }).lean<ICourseLesson[]>(),
      Course.find({ userId }).select("title").lean<ICourse[]>(),
      Task.find({
        userId,
        "recurrence.type": "none",
        status: { $ne: "archived" },
        $or: [
          { dueDate: { $gte: startDate, $lte: endDate } },
          { completedDate: { $gte: startDate, $lte: endDate } },
        ],
      }).lean<ITask[]>(),
      TaskOccurrence.find({
        userId,
        date: { $gte: startDate, $lte: endDate },
      }).lean<ITaskOccurrence[]>(),
    ]);

  const problemMap = new Map(problems.map((p) => [p._id.toString(), p]));
  const progressMap = new Map(
    solvedProgress.map((pr) => [pr.problemId.toString(), pr])
  );
  const courseMap = new Map(courses.map((c) => [c._id.toString(), c.title]));

  const days: Record<string, CalendarDaySummary> = {};

  const ensureDay = (date: string): CalendarDaySummary => {
    if (!days[date]) {
      days[date] = {
        date,
        total: 0,
        completed: 0,
        overdue: 0,
        dsaCount: 0,
        lessonCount: 0,
        taskCount: 0,
        completionPercentage: 0,
        events: [],
      };
    }
    return days[date];
  };

  // DSA assignments from daily plans
  const seenDsaDay = new Set<string>();
  for (const plan of plans) {
    const day = ensureDay(plan.date);
    for (const a of plan.dsaAssignments) {
      const pid = a.problemId.toString();
      const key = `${plan.date}:${pid}`;
      if (seenDsaDay.has(key)) continue;
      seenDsaDay.add(key);

      const prob = problemMap.get(pid);
      if (!prob) continue;
      const pr = progressMap.get(pid);
      const isSolved = pr?.status === "solved";
      const eventStatus: CalendarEvent["status"] = isSolved
        ? "completed"
        : pr?.status === "needs_revision"
          ? "revision"
          : pr?.status === "attempted"
            ? "attempted"
            : plan.date < today
              ? "overdue"
              : "pending";

      day.events.push({
        id: `dsa-${pid}`,
        date: plan.date,
        type: "dsa",
        title: prob.title,
        status: eventStatus,
        meta: `${prob.topic} · ${prob.difficulty}`,
      });
      day.dsaCount++;
    }
  }

  // Also include solved DSA problems even if solved outside a daily plan
  for (const pr of solvedProgress) {
    if (pr.status !== "solved" || !pr.solvedDate) continue;
    if (pr.solvedDate < startDate || pr.solvedDate > endDate) continue;
    const pid = pr.problemId.toString();
    const key = `${pr.solvedDate}:${pid}`;
    if (seenDsaDay.has(key)) continue;
    seenDsaDay.add(key);

    const prob = problemMap.get(pid);
    if (!prob) continue;
    const day = ensureDay(pr.solvedDate);
    day.events.push({
      id: `dsa-solved-${pid}`,
      date: pr.solvedDate,
      type: "dsa",
      title: prob.title,
      status: "completed",
      meta: `${prob.topic} · ${prob.difficulty}`,
    });
    day.dsaCount++;
  }

  // Lessons
  for (const l of lessons) {
    const dateKey =
      l.completed && l.completedDate ? l.completedDate : l.scheduledDate;
    if (!dateKey || dateKey < startDate || dateKey > endDate) continue;
    const day = ensureDay(dateKey);
    const status: CalendarEvent["status"] = l.completed
      ? "completed"
      : dateKey < today
        ? "overdue"
        : "pending";
    day.events.push({
      id: `lesson-${l._id.toString()}`,
      date: dateKey,
      type: "lesson",
      title: l.title,
      status,
      meta: courseMap.get(l.courseId.toString()) || "Course",
    });
    day.lessonCount++;
  }

  // One-time tasks
  for (const t of tasks) {
    const dateKey =
      t.status === "completed" && t.completedDate ? t.completedDate : t.dueDate;
    if (!dateKey || dateKey < startDate || dateKey > endDate) continue;
    const day = ensureDay(dateKey);
    const status: CalendarEvent["status"] =
      t.status === "completed"
        ? "completed"
        : dateKey < today
          ? "overdue"
          : "pending";
    day.events.push({
      id: `task-${t._id.toString()}`,
      date: dateKey,
      type: "task",
      title: t.title,
      status,
      meta: t.category,
    });
    day.taskCount++;
  }

  // Recurring task occurrences
  for (const occ of occurrences) {
    const day = ensureDay(occ.date);
    const status: CalendarEvent["status"] =
      occ.status === "completed"
        ? "completed"
        : occ.date < today && occ.status === "pending"
          ? "overdue"
          : "pending";
    day.events.push({
      id: `occ-${occ._id.toString()}`,
      date: occ.date,
      type: "task",
      title: occ.titleSnapshot,
      status,
      meta: `${occ.categorySnapshot} · Recurring`,
    });
    day.taskCount++;
  }

  // Compute day totals
  for (const day of Object.values(days)) {
    day.total = day.events.length;
    day.completed = day.events.filter((e) => e.status === "completed").length;
    day.overdue = day.events.filter((e) => e.status === "overdue").length;
    day.completionPercentage =
      day.total > 0 ? Math.round((day.completed / day.total) * 100) : 0;
  }

  return { year, month: month1To12, today, days };
}
