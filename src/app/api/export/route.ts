import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { escapeCsvCell } from "@/lib/utils";
import { DSAProblem, type IDSAProblem } from "@/lib/models/DSAProblem";
import { DSAProgress, type IDSAProgress } from "@/lib/models/DSAProgress";
import { Course } from "@/lib/models/Course";
import { CourseLesson } from "@/lib/models/CourseLesson";
import { Task } from "@/lib/models/Task";
import { TaskOccurrence } from "@/lib/models/TaskOccurrence";
import { UserSettings } from "@/lib/models/UserSettings";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    await connectDB();
    const format = request.nextUrl.searchParams.get("format") || "json";
    const userId = session.userId;

    const [settings, problems, progress, courses, lessons, tasks, occurrences] =
      await Promise.all([
        UserSettings.findOne({ userId }).lean(),
        DSAProblem.find().sort({ topicOrder: 1, problemOrder: 1 }).lean<IDSAProblem[]>(),
        DSAProgress.find({ userId }).lean<IDSAProgress[]>(),
        Course.find({ userId }).lean(),
        CourseLesson.find({ userId }).lean(),
        Task.find({ userId }).lean(),
        TaskOccurrence.find({ userId }).lean(),
      ]);

    const progressMap = new Map(
      progress.map((pr) => [pr.problemId.toString(), pr])
    );

    if (format === "csv") {
      const headers = [
        "Section",
        "Title",
        "Topic/Category",
        "Difficulty/Priority",
        "Status",
        "Date",
        "URL",
        "Notes",
      ];
      const rows: string[][] = [];

      for (const p of problems) {
        const pr = progressMap.get(p._id.toString());
        rows.push([
          "DSA",
          p.title,
          p.topic,
          p.difficulty,
          pr?.status || "not_started",
          pr?.solvedDate || pr?.assignedDate || "",
          p.leetcodeUrl,
          pr?.notes || "",
        ]);
      }

      for (const t of tasks) {
        rows.push([
          "Task",
          t.title,
          t.category,
          t.priority,
          t.status,
          t.completedDate || t.dueDate || "",
          "",
          t.description || "",
        ]);
      }

      const courseMap = new Map(courses.map((c) => [c._id.toString(), c.title]));
      for (const l of lessons) {
        rows.push([
          "Course Lesson",
          l.title,
          courseMap.get(l.courseId.toString()) || "",
          "",
          l.completed ? "completed" : "pending",
          l.completedDate || l.scheduledDate || "",
          l.resourceUrl || "",
          l.description || "",
        ]);
      }

      const csv = [headers, ...rows]
        .map((row) => row.map(escapeCsvCell).join(","))
        .join("\n");

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="dayflow-export.csv"`,
        },
      });
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      dsa: problems.map((p) => ({
        slug: p.slug,
        title: p.title,
        topic: p.topic,
        difficulty: p.difficulty,
        leetcodeUrl: p.leetcodeUrl,
        neetcodeUrl: p.neetcodeUrl,
        progress: progressMap.get(p._id.toString()) || null,
      })),
      courses,
      lessons,
      tasks,
      occurrences,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="dayflow-export.json"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
