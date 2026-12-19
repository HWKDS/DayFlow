import { connectDB } from "@/lib/db";
import { addDaysToDateKey, getLocalDateKey } from "@/lib/date";
import { DSAProblem, type IDSAProblem } from "@/lib/models/DSAProblem";
import { DSAProgress, type IDSAProgress } from "@/lib/models/DSAProgress";
import { Course, type ICourse } from "@/lib/models/Course";
import { CourseLesson, type ICourseLesson } from "@/lib/models/CourseLesson";
import { Task, type ITask } from "@/lib/models/Task";
import { TaskOccurrence, type ITaskOccurrence } from "@/lib/models/TaskOccurrence";
import { ActivityLog } from "@/lib/models/ActivityLog";
import { ensureUserSettings } from "@/services/bootstrap";
import { getTopicsSummary } from "@/services/dsa.service";

export interface HeatmapPoint {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export async function getAnalyticsData(userId: string) {
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);
  const weekStart = addDaysToDateKey(today, -6);
  const monthStart = addDaysToDateKey(today, -29);
  const yearStart = addDaysToDateKey(today, -364);

  const [
    topicsSummary,
    allProblems,
    allProgress,
    courses,
    lessons,
    tasks,
    occurrences,
    logs,
  ] = await Promise.all([
    getTopicsSummary(userId),
    DSAProblem.find().lean<IDSAProblem[]>(),
    DSAProgress.find({ userId }).lean<IDSAProgress[]>(),
    Course.find({ userId }).lean<ICourse[]>(),
    CourseLesson.find({ userId }).lean<ICourseLesson[]>(),
    Task.find({ userId, status: { $ne: "archived" } }).lean<ITask[]>(),
    TaskOccurrence.find({
      userId,
      date: { $gte: yearStart, $lte: today },
    }).lean<ITaskOccurrence[]>(),
    ActivityLog.find({
      userId,
      date: { $gte: yearStart, $lte: today },
      type: {
        $in: ["dsa_solved", "lesson_completed", "task_completed"],
      },
    }).lean(),
  ]);

  // DSA Difficulty breakdown
  const difficultyTotals = { Easy: 0, Medium: 0, Hard: 0 };
  const difficultySolved = { Easy: 0, Medium: 0, Hard: 0 };
  const problemMap = new Map(allProblems.map((p) => [p._id.toString(), p]));
  for (const p of allProblems) {
    difficultyTotals[p.difficulty]++;
  }

  let revisionCount = 0;
  let dsaTimeMinutes = 0;
  for (const pr of allProgress) {
    const prob = problemMap.get(pr.problemId.toString());
    if (pr.status === "solved" && prob) {
      difficultySolved[prob.difficulty]++;
    }
    if (pr.needsRevision || pr.status === "needs_revision") {
      revisionCount++;
    }
    if (pr.timeSpentMinutes) {
      dsaTimeMinutes += pr.timeSpentMinutes;
    }
  }

  // Build daily activity counts from actual completions
  const activityByDate = new Map<string, number>();
  const dsaByDate = new Map<string, number>();
  const lessonsByDate = new Map<string, number>();
  const tasksByDate = new Map<string, number>();

  for (const log of logs) {
    activityByDate.set(log.date, (activityByDate.get(log.date) || 0) + 1);
    if (log.type === "dsa_solved") {
      dsaByDate.set(log.date, (dsaByDate.get(log.date) || 0) + 1);
    } else if (log.type === "lesson_completed") {
      lessonsByDate.set(log.date, (lessonsByDate.get(log.date) || 0) + 1);
    } else if (log.type === "task_completed") {
      tasksByDate.set(log.date, (tasksByDate.get(log.date) || 0) + 1);
    }
  }

  // 365-day GitHub-style heatmap (overall + DSA-only)
  const heatmap: HeatmapPoint[] = [];
  const dsaHeatmap: HeatmapPoint[] = [];

  for (let i = 364; i >= 0; i--) {
    const d = addDaysToDateKey(today, -i);
    const count = activityByDate.get(d) || 0;
    const dCount = dsaByDate.get(d) || 0;
    heatmap.push({ date: d, count, level: toLevel(count) });
    dsaHeatmap.push({ date: d, count: dCount, level: toLevel(dCount) });
  }

  // Streak rule: consecutive local calendar days ending today (or yesterday if today has 0 yet)
  // with at least 1 completed activity (DSA solved, lesson completed, or task completed).
  let currentStreak = 0;
  let cursor = (activityByDate.get(today) || 0) > 0 ? today : addDaysToDateKey(today, -1);
  while ((activityByDate.get(cursor) || 0) > 0) {
    currentStreak++;
    cursor = addDaysToDateKey(cursor, -1);
    if (currentStreak > 365) break;
  }

  let longestStreak = 0;
  let running = 0;
  for (const pt of heatmap) {
    if (pt.count > 0) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  // Weekly chart (last 7 days)
  const weeklyActivity = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDaysToDateKey(today, -i);
    weeklyActivity.push({
      date: d,
      label: d.slice(5),
      dsa: dsaByDate.get(d) || 0,
      lessons: lessonsByDate.get(d) || 0,
      tasks: tasksByDate.get(d) || 0,
      total: activityByDate.get(d) || 0,
    });
  }

  // Monthly chart (last 30 days)
  const monthlyActivity = [];
  for (let i = 29; i >= 0; i--) {
    const d = addDaysToDateKey(today, -i);
    monthlyActivity.push({
      date: d,
      label: d.slice(5),
      dsa: dsaByDate.get(d) || 0,
      lessons: lessonsByDate.get(d) || 0,
      tasks: tasksByDate.get(d) || 0,
      total: activityByDate.get(d) || 0,
    });
  }

  // Course stats
  const courseStats = courses.map((c) => {
    const total = c.totalLessons || 0;
    const completed = c.completedLessons || 0;
    return {
      id: c._id.toString(),
      title: c.title,
      platform: c.platform,
      status: c.status,
      totalLessons: total,
      completedLessons: completed,
      percentage: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  });

  const learningTimeMinutes = lessons
    .filter((l) => l.completed)
    .reduce((acc, l) => acc + (l.estimatedMinutes || 0), 0);

  // Task category breakdown
  const categoryMap = new Map<string, { total: number; completed: number }>();
  for (const t of tasks) {
    const entry = categoryMap.get(t.category) ?? { total: 0, completed: 0 };
    entry.total++;
    if (t.status === "completed") entry.completed++;
    categoryMap.set(t.category, entry);
  }
  const categoryDistribution = Array.from(categoryMap.entries()).map(
    ([category, val]) => ({
      category,
      total: val.total,
      completed: val.completed,
    })
  );

  // Completion rates from real TaskOccurrences + one-time tasks
  const computeRate = (fromDate: string, toDate: string) => {
    const occs = occurrences.filter((o) => o.date >= fromDate && o.date <= toDate);
    const completedOcc = occs.filter((o) => o.status === "completed").length;
    const oneTime = tasks.filter(
      (t) =>
        t.recurrence?.type === "none" &&
        ((t.dueDate && t.dueDate >= fromDate && t.dueDate <= toDate) ||
          (t.completedDate &&
            t.completedDate >= fromDate &&
            t.completedDate <= toDate))
    );
    const completedOne = oneTime.filter((t) => t.status === "completed").length;
    const total = occs.length + oneTime.length;
    const completed = completedOcc + completedOne;
    return {
      total,
      completed,
      rate: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  };

  const taskTimeMinutes =
    tasks
      .filter((t) => t.status === "completed")
      .reduce((acc, t) => acc + (t.estimatedMinutes || 0), 0) +
    occurrences
      .filter((o) => o.status === "completed")
      .reduce(
        (acc, o) =>
          acc + (o.timeSpentMinutes ?? o.estimatedMinutesSnapshot ?? 0),
        0
      );

  return {
    today,
    timezone: settings.timezone,
    streak: {
      current: currentStreak,
      longest: longestStreak,
      rule: "Consecutive local calendar days with at least one completed DSA problem, lesson, or task.",
    },
    dsa: {
      totalProblems: topicsSummary.totalProblems,
      totalSolved: topicsSummary.totalSolved,
      overallPercentage: topicsSummary.overallPercentage,
      activeTopic: topicsSummary.activeTopic,
      revisionCount,
      solvedLast7Days: weeklyActivity.reduce((a, b) => a + b.dsa, 0),
      solvedLast30Days: monthlyActivity.reduce((a, b) => a + b.dsa, 0),
      difficulty: (["Easy", "Medium", "Hard"] as const).map((level) => ({
        difficulty: level,
        solved: difficultySolved[level],
        total: difficultyTotals[level],
      })),
      topics: topicsSummary.topics,
      heatmap: dsaHeatmap,
    },
    learning: {
      activeCourses: courses.filter((c) => c.status === "active").length,
      completedCourses: courses.filter((c) => c.status === "completed").length,
      totalCourses: courses.length,
      totalLessons: courses.reduce((a, c) => a + (c.totalLessons || 0), 0),
      completedLessons: courses.reduce((a, c) => a + (c.completedLessons || 0), 0),
      courses: courseStats,
    },
    productivity: {
      dailyCompletion: computeRate(today, today),
      weeklyCompletion: computeRate(weekStart, today),
      monthlyCompletion: computeRate(monthStart, today),
      categoryDistribution,
      weeklyActivity,
      monthlyActivity,
      heatmap,
      timeSpentMinutes: {
        dsa: dsaTimeMinutes,
        learning: learningTimeMinutes,
        tasks: taskTimeMinutes,
        total: dsaTimeMinutes + learningTimeMinutes + taskTimeMinutes,
      },
    },
  };
}

function toLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}
