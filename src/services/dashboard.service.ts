import { connectDB } from "@/lib/db";
import { getLocalDateKey } from "@/lib/date";
import { Course, type ICourse } from "@/lib/models/Course";
import { CourseLesson, type ICourseLesson } from "@/lib/models/CourseLesson";
import { Task, type ITask } from "@/lib/models/Task";
import { ensureUserSettings } from "@/services/bootstrap";
import {
  getOrCreateDailyPlan,
  getTopicsSummary,
  type DailyAssignmentDTO,
} from "@/services/dsa.service";
import {
  ensureRecurringOccurrencesForDate,
  serializeTask,
  type OccurrenceDTO,
  type TaskDTO,
} from "@/services/task.service";

export interface DashboardChecklistLesson {
  id: string;
  courseId: string;
  courseTitle: string;
  moduleTitle: string;
  title: string;
  resourceUrl: string;
  estimatedMinutes: number;
  completed: boolean;
  scheduledDate?: string;
}

export interface DashboardData {
  date: string;
  timezone: string;
  summary: {
    totalScheduled: number;
    completedCount: number;
    remainingCount: number;
    completionPercentage: number;
    dsa: {
      activeTopic: string;
      assignedToday: number;
      solvedToday: number;
      totalSolved: number;
      totalProblems: number;
      overallPercentage: number;
      targetCount: number;
    };
    learning: {
      activeCourses: number;
      totalLessons: number;
      completedLessons: number;
      overallPercentage: number;
      scheduledToday: number;
      completedToday: number;
    };
    tasks: {
      totalToday: number;
      completedToday: number;
      overdueCount: number;
    };
  };
  sections: {
    dsa: DailyAssignmentDTO[];
    learning: DashboardChecklistLesson[];
    personalTasks: Array<{ kind: "task"; item: TaskDTO } | { kind: "occurrence"; item: OccurrenceDTO }>;
    otherActivities: Array<{ kind: "task"; item: TaskDTO } | { kind: "occurrence"; item: OccurrenceDTO }>;
  };
}

const OTHER_CATEGORIES = new Set(["Other", "Personal", "Habit"]);

export async function getDashboardData(
  userId: string,
  requestedDate?: string
): Promise<DashboardData> {
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const date = requestedDate || getLocalDateKey(new Date(), settings.timezone);

  const [dailyPlan, topicsSummary, occurrences, allCourses, scheduledLessons, allTasks] =
    await Promise.all([
      getOrCreateDailyPlan(userId, date),
      getTopicsSummary(userId),
      settings.autoGenerateRecurring
        ? ensureRecurringOccurrencesForDate(userId, date)
        : Promise.resolve([] as OccurrenceDTO[]),
      Course.find({ userId }).lean<ICourse[]>(),
      CourseLesson.find({
        userId,
        $or: [{ scheduledDate: date }, { completedDate: date }],
      })
        .sort({ order: 1 })
        .lean<ICourseLesson[]>(),
      Task.find({
        userId,
        "recurrence.type": "none",
        status: { $in: ["active", "completed"] },
      })
        .sort({ dueDate: 1, priority: -1, createdAt: -1 })
        .lean<ITask[]>(),
    ]);

  // Build learning checklist items for today
  const courseMap = new Map(allCourses.map((c) => [c._id.toString(), c]));
  const learningItems: DashboardChecklistLesson[] = scheduledLessons.map((l) => {
    const course = courseMap.get(l.courseId.toString());
    const mod = course?.modules.find(
      (m) => m._id.toString() === l.moduleId.toString()
    );
    return {
      id: l._id.toString(),
      courseId: l.courseId.toString(),
      courseTitle: course?.title || "Course",
      moduleTitle: mod?.title || "Module",
      title: l.title,
      resourceUrl: l.resourceUrl || "",
      estimatedMinutes: l.estimatedMinutes || 20,
      completed: l.completed,
      scheduledDate: l.scheduledDate,
    };
  });

  // One-time tasks relevant to today:
  // - due on or before today (if active)
  // - completed today
  // - active tasks without a due date (general backlog shown in checklist)
  let overdueCount = 0;
  const personalTasks: DashboardData["sections"]["personalTasks"] = [];
  const otherActivities: DashboardData["sections"]["otherActivities"] = [];

  for (const t of allTasks) {
    const isDueTodayOrPast = Boolean(t.dueDate && t.dueDate <= date);
    const isCompletedToday = t.status === "completed" && t.completedDate === date;
    const isNoDueDateActive = t.status === "active" && !t.dueDate;

    if (t.status === "active" && t.dueDate && t.dueDate < date) {
      overdueCount++;
    }

    if (
      (t.status === "active" && (isDueTodayOrPast || isNoDueDateActive)) ||
      isCompletedToday
    ) {
      const dto = serializeTask(t);
      const bucket = OTHER_CATEGORIES.has(t.category)
        ? otherActivities
        : personalTasks;
      bucket.push({ kind: "task", item: dto });
    }
  }

  for (const occ of occurrences) {
    const bucket = OTHER_CATEGORIES.has(occ.category)
      ? otherActivities
      : personalTasks;
    bucket.push({ kind: "occurrence", item: occ });
  }

  const dsaTotalToday = dailyPlan.totalAssignedCount;
  const dsaSolvedToday = dailyPlan.solvedTodayCount;

  const learningTotalToday = learningItems.length;
  const learningCompletedToday = learningItems.filter((l) => l.completed).length;

  const allTaskItems = [...personalTasks, ...otherActivities];
  const tasksTotalToday = allTaskItems.length;
  const tasksCompletedToday = allTaskItems.filter((entry) =>
    entry.kind === "task"
      ? entry.item.status === "completed"
      : entry.item.status === "completed"
  ).length;

  const totalScheduled = dsaTotalToday + learningTotalToday + tasksTotalToday;
  const completedCount =
    dsaSolvedToday + learningCompletedToday + tasksCompletedToday;
  const remainingCount = Math.max(0, totalScheduled - completedCount);
  const completionPercentage =
    totalScheduled > 0 ? Math.round((completedCount / totalScheduled) * 100) : 0;

  // Overall learning progress across all courses
  const activeCourses = allCourses.filter((c) => c.status === "active").length;
  const totalLessons = allCourses.reduce((acc, c) => acc + (c.totalLessons || 0), 0);
  const completedLessons = allCourses.reduce(
    (acc, c) => acc + (c.completedLessons || 0),
    0
  );
  const learningOverallPercentage =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  return {
    date,
    timezone: settings.timezone,
    summary: {
      totalScheduled,
      completedCount,
      remainingCount,
      completionPercentage,
      dsa: {
        activeTopic: dailyPlan.activeTopic,
        assignedToday: dsaTotalToday,
        solvedToday: dsaSolvedToday,
        totalSolved: topicsSummary.totalSolved,
        totalProblems: topicsSummary.totalProblems,
        overallPercentage: topicsSummary.overallPercentage,
        targetCount: dailyPlan.targetCount,
      },
      learning: {
        activeCourses,
        totalLessons,
        completedLessons,
        overallPercentage: learningOverallPercentage,
        scheduledToday: learningTotalToday,
        completedToday: learningCompletedToday,
      },
      tasks: {
        totalToday: tasksTotalToday,
        completedToday: tasksCompletedToday,
        overdueCount,
      },
    },
    sections: {
      dsa: dailyPlan.assignments,
      learning: learningItems,
      personalTasks,
      otherActivities,
    },
  };
}
