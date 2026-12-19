"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  ListTodo,
  RefreshCw,
  Repeat,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatDuration, safeExternalUrl } from "@/lib/utils";
import { formatReadableDate } from "@/lib/date";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress, Skeleton } from "@/components/ui/progress";
import {
  DifficultyBadge,
  EmptyState,
  PriorityBadge,
} from "@/components/shared/badges";
import type { DashboardData } from "@/services/dashboard.service";

function CheckButton({
  checked,
  onClick,
  label,
}: {
  checked: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={checked}
      className={cn(
        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer touch-manipulation",
        checked
          ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
          : "border-zinc-300 bg-card hover:border-primary dark:border-zinc-600"
      )}
    >
      {checked && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
    </button>
  );
}

export function DashboardClient({ initialData }: { initialData: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load");
      setData(json.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not refresh dashboard");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const onChanged = () => {
      loadDashboard(true);
    };
    window.addEventListener("dayflow:data-changed", onChanged);
    return () => window.removeEventListener("dayflow:data-changed", onChanged);
  }, [loadDashboard]);

  // Optimistic DSA solved/reopened toggle with rollback
  async function toggleDSA(problemId: string, currentlySolved: boolean) {
    const prev = data;
    const nextStatus = currentlySolved ? "assigned" : "solved";
    const delta = currentlySolved ? -1 : 1;

    setData((curr) => ({
      ...curr,
      summary: {
        ...curr.summary,
        completedCount: curr.summary.completedCount + delta,
        remainingCount: Math.max(0, curr.summary.remainingCount - delta),
        completionPercentage:
          curr.summary.totalScheduled > 0
            ? Math.round(
                ((curr.summary.completedCount + delta) /
                  curr.summary.totalScheduled) *
                  100
              )
            : 0,
        dsa: {
          ...curr.summary.dsa,
          solvedToday: curr.summary.dsa.solvedToday + delta,
          totalSolved: curr.summary.dsa.totalSolved + delta,
        },
      },
      sections: {
        ...curr.sections,
        dsa: curr.sections.dsa.map((entry) =>
          entry.problem.id === problemId
            ? {
                ...entry,
                problem: {
                  ...entry.problem,
                  progress: {
                    ...entry.problem.progress,
                    status: nextStatus,
                  },
                },
              }
            : entry
        ),
      },
    }));

    try {
      const res = await fetch(`/api/dsa/problems/${problemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, date: data.date }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Update failed");
      toast.success(
        currentlySolved ? "Question reopened" : "Problem marked as solved!"
      );
      loadDashboard(true);
    } catch (err) {
      setData(prev);
      toast.error(err instanceof Error ? err.message : "Failed to update problem");
    }
  }

  // Optimistic Lesson toggle with rollback
  async function toggleLesson(lessonId: string, currentlyCompleted: boolean) {
    const prev = data;
    const nextVal = !currentlyCompleted;
    const delta = nextVal ? 1 : -1;

    setData((curr) => ({
      ...curr,
      summary: {
        ...curr.summary,
        completedCount: curr.summary.completedCount + delta,
        remainingCount: Math.max(0, curr.summary.remainingCount - delta),
        completionPercentage:
          curr.summary.totalScheduled > 0
            ? Math.round(
                ((curr.summary.completedCount + delta) /
                  curr.summary.totalScheduled) *
                  100
              )
            : 0,
        learning: {
          ...curr.summary.learning,
          completedToday: curr.summary.learning.completedToday + delta,
          completedLessons: curr.summary.learning.completedLessons + delta,
        },
      },
      sections: {
        ...curr.sections,
        learning: curr.sections.learning.map((l) =>
          l.id === lessonId ? { ...l, completed: nextVal } : l
        ),
      },
    }));

    try {
      const res = await fetch(`/api/courses/lessons/${lessonId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: nextVal }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Update failed");
      toast.success(nextVal ? "Lesson completed" : "Lesson reopened");
      loadDashboard(true);
    } catch (err) {
      setData(prev);
      toast.error(err instanceof Error ? err.message : "Failed to update lesson");
    }
  }

  // Optimistic Task / Occurrence toggle with rollback
  async function toggleTaskItem(
    bucket: "personalTasks" | "otherActivities",
    entry: DashboardData["sections"]["personalTasks"][number]
  ) {
    const prev = data;
    const isCompleted = entry.item.status === "completed";
    const delta = isCompleted ? -1 : 1;

    setData((curr) => ({
      ...curr,
      summary: {
        ...curr.summary,
        completedCount: curr.summary.completedCount + delta,
        remainingCount: Math.max(0, curr.summary.remainingCount - delta),
        completionPercentage:
          curr.summary.totalScheduled > 0
            ? Math.round(
                ((curr.summary.completedCount + delta) /
                  curr.summary.totalScheduled) *
                  100
              )
            : 0,
        tasks: {
          ...curr.summary.tasks,
          completedToday: curr.summary.tasks.completedToday + delta,
        },
      },
      sections: {
        ...curr.sections,
        [bucket]: curr.sections[bucket].map((x) => {
          if (x.kind !== entry.kind || x.item.id !== entry.item.id) return x;
          if (x.kind === "task") {
            return {
              kind: "task",
              item: {
                ...x.item,
                status: isCompleted ? "active" : "completed",
              },
            };
          }
          return {
            kind: "occurrence",
            item: {
              ...x.item,
              status: isCompleted ? "pending" : "completed",
            },
          };
        }),
      },
    }));

    try {
      const url =
        entry.kind === "task"
          ? `/api/tasks/${entry.item.id}`
          : `/api/tasks/occurrences/${entry.item.id}`;
      const body =
        entry.kind === "task"
          ? { status: isCompleted ? "active" : "completed" }
          : { status: isCompleted ? "pending" : "completed" };

      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Update failed");
      loadDashboard(true);
    } catch (err) {
      setData(prev);
      toast.error(err instanceof Error ? err.message : "Failed to update task");
    }
  }

  const { summary, sections } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>{formatReadableDate(data.date)}</span>
            <span aria-hidden="true">·</span>
            <span>{data.timezone}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            What do I need to complete today?
          </h1>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => loadDashboard(false)}
          disabled={refreshing}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Today&apos;s Progress
              </span>
              <span className="text-xs font-semibold text-primary tabular-nums">
                {summary.completionPercentage}%
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tabular-nums">
                {summary.completedCount}/{summary.totalScheduled}
              </span>
              <span className="text-xs text-muted-foreground">
                {summary.remainingCount} remaining
              </span>
            </div>
            <Progress value={summary.completionPercentage} />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                DSA Practice
              </span>
              <Badge variant="info">
                {summary.dsa.totalSolved}/{summary.dsa.totalProblems}
              </Badge>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tabular-nums">
                {summary.dsa.solvedToday}/{summary.dsa.assignedToday}
              </span>
              <span className="text-xs text-muted-foreground truncate">
                today
              </span>
            </div>
            <p className="truncate text-[11px] text-muted-foreground">
              Topic:{" "}
              <span className="font-medium text-foreground">
                {summary.dsa.activeTopic || "All Completed!"}
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Courses &amp; Learning
              </span>
              <Badge variant="secondary">
                {summary.learning.activeCourses} active
              </Badge>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tabular-nums">
                {summary.learning.completedToday}/{summary.learning.scheduledToday}
              </span>
              <span className="text-xs text-muted-foreground">today</span>
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Overall: {summary.learning.completedLessons}/
              {summary.learning.totalLessons} lessons ({summary.learning.overallPercentage}%)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Personal Tasks
              </span>
              {summary.tasks.overdueCount > 0 ? (
                <Badge variant="danger">
                  {summary.tasks.overdueCount} overdue
                </Badge>
              ) : (
                <Badge variant="success">On track</Badge>
              )}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tabular-nums">
                {summary.tasks.completedToday}/{summary.tasks.totalToday}
              </span>
              <span className="text-xs text-muted-foreground">completed</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {summary.tasks.overdueCount > 0
                ? "Clear overdue items first"
                : "No overdue tasks"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Section 1: DSA Practice */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">DSA Practice</h2>
            <Badge variant="outline" className="tabular-nums">
              {summary.dsa.solvedToday}/{summary.dsa.assignedToday}
            </Badge>
            {summary.dsa.activeTopic && (
              <span className="hidden sm:inline text-xs text-muted-foreground">
                · {summary.dsa.activeTopic}
              </span>
            )}
          </div>
          <Link
            href="/dsa"
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Roadmap <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {sections.dsa.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={
              summary.dsa.totalSolved >= summary.dsa.totalProblems &&
              summary.dsa.totalProblems > 0
                ? "NeetCode 150 Completed!"
                : "No DSA problems scheduled today"
            }
            description={
              summary.dsa.totalSolved >= summary.dsa.totalProblems &&
              summary.dsa.totalProblems > 0
                ? "Incredible work — all 150 problems are solved."
                : "Auto-scheduling may be paused in Settings."
            }
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {sections.dsa.map(({ problem, source, assignedDate }) => {
              const solved = problem.progress.status === "solved";
              const lcUrl = safeExternalUrl(problem.leetcodeUrl);
              const ncUrl = safeExternalUrl(problem.neetcodeUrl);
              return (
                <div
                  key={problem.id}
                  className={cn(
                    "flex items-start gap-3 p-4 transition-colors hover:bg-muted/40",
                    solved && "bg-muted/20"
                  )}
                >
                  <CheckButton
                    checked={solved}
                    onClick={() => toggleDSA(problem.id, solved)}
                    label={`Mark ${problem.title} as ${solved ? "unsolved" : "solved"}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-medium",
                          solved && "line-through text-muted-foreground"
                        )}
                      >
                        {problem.title}
                      </span>
                      <DifficultyBadge difficulty={problem.difficulty} />
                      {source === "carryover" && !solved && (
                        <Badge variant="warning">
                          Carryover · {assignedDate}
                        </Badge>
                      )}
                      {source === "manual" && (
                        <Badge variant="outline">Added</Badge>
                      )}
                      {problem.progress.status === "attempted" && (
                        <Badge variant="info">Attempted</Badge>
                      )}
                      {problem.progress.needsRevision && (
                        <Badge variant="warning">Revision</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{problem.topic}</span>
                      <span>·</span>
                      <span>DSA · NeetCode 150</span>
                      {problem.progress.timeSpentMinutes ? (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDuration(problem.progress.timeSpentMinutes)}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {lcUrl && (
                      <Button variant="outline" size="sm" asChild className="h-7 px-2.5 text-xs">
                        <a href={lcUrl} target="_blank" rel="noopener noreferrer">
                          LeetCode <ExternalLink className="h-3 w-3" />
                        </a>
                      </Button>
                    )}
                    {ncUrl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        asChild
                        className="hidden sm:inline-flex h-7 px-2 text-xs"
                      >
                        <a href={ncUrl} target="_blank" rel="noopener noreferrer">
                          Solution
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Courses & Learning */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Courses &amp; Learning</h2>
            <Badge variant="outline" className="tabular-nums">
              {summary.learning.completedToday}/{summary.learning.scheduledToday}
            </Badge>
          </div>
          <Link
            href="/courses"
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            All Courses <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {sections.learning.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No lessons scheduled for today"
            description="Open any course and click 'Add to Today' on lessons you plan to finish."
            action={
              <Button variant="outline" size="sm" asChild>
                <Link href="/courses">Browse Courses</Link>
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {sections.learning.map((lesson) => {
              const url = safeExternalUrl(lesson.resourceUrl);
              return (
                <div
                  key={lesson.id}
                  className={cn(
                    "flex items-start gap-3 p-4 transition-colors hover:bg-muted/40",
                    lesson.completed && "bg-muted/20"
                  )}
                >
                  <CheckButton
                    checked={lesson.completed}
                    onClick={() => toggleLesson(lesson.id, lesson.completed)}
                    label={`Mark ${lesson.title} as ${lesson.completed ? "incomplete" : "completed"}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p
                      className={cn(
                        "text-sm font-medium",
                        lesson.completed && "line-through text-muted-foreground"
                      )}
                    >
                      {lesson.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/80">
                        {lesson.courseTitle}
                      </span>
                      <span>·</span>
                      <span>{lesson.moduleTitle}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(lesson.estimatedMinutes)}
                      </span>
                    </div>
                  </div>
                  {url && (
                    <Button variant="outline" size="sm" asChild className="h-7 px-2.5 text-xs shrink-0">
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Personal Tasks */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ListTodo className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Personal Tasks</h2>
            <Badge variant="outline" className="tabular-nums">
              {
                sections.personalTasks.filter(
                  (t) => t.item.status === "completed"
                ).length
              }
              /{sections.personalTasks.length}
            </Badge>
          </div>
          <Link
            href="/tasks"
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Manage Tasks <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {sections.personalTasks.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No pending tasks right now"
            description="Use Quick Add (⌘K) to capture college assignments, internship applications, or project milestones."
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {sections.personalTasks.map((entry) => {
              const completed = entry.item.status === "completed";
              const isOverdue =
                entry.kind === "task" &&
                !completed &&
                entry.item.dueDate &&
                entry.item.dueDate < data.date;
              return (
                <div
                  key={`${entry.kind}-${entry.item.id}`}
                  className={cn(
                    "flex items-start gap-3 p-4 transition-colors hover:bg-muted/40",
                    completed && "bg-muted/20"
                  )}
                >
                  <CheckButton
                    checked={completed}
                    onClick={() => toggleTaskItem("personalTasks", entry)}
                    label={`Mark ${entry.item.title} as ${completed ? "pending" : "completed"}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-medium",
                          completed && "line-through text-muted-foreground"
                        )}
                      >
                        {entry.item.title}
                      </span>
                      <PriorityBadge priority={entry.item.priority} />
                      <Badge variant="outline">{entry.item.category}</Badge>
                      {entry.kind === "occurrence" && (
                        <Badge variant="secondary" className="gap-1">
                          <Repeat className="h-2.5 w-2.5" />
                          Recurring
                        </Badge>
                      )}
                      {isOverdue && (
                        <Badge variant="danger" className="gap-1">
                          <AlertCircle className="h-2.5 w-2.5" />
                          Overdue
                        </Badge>
                      )}
                    </div>
                    {entry.item.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1">
                        {entry.item.description}
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(entry.item.estimatedMinutes)}
                      </span>
                      {entry.kind === "task" && entry.item.dueDate && (
                        <span>Due {entry.item.dueDate}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 4: Other Activities */}
      {sections.otherActivities.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Other Activities</h2>
            <Badge variant="outline" className="tabular-nums">
              {
                sections.otherActivities.filter(
                  (t) => t.item.status === "completed"
                ).length
              }
              /{sections.otherActivities.length}
            </Badge>
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {sections.otherActivities.map((entry) => {
              const completed = entry.item.status === "completed";
              return (
                <div
                  key={`${entry.kind}-${entry.item.id}`}
                  className={cn(
                    "flex items-start gap-3 p-4 transition-colors hover:bg-muted/40",
                    completed && "bg-muted/20"
                  )}
                >
                  <CheckButton
                    checked={completed}
                    onClick={() => toggleTaskItem("otherActivities", entry)}
                    label={`Mark ${entry.item.title} as ${completed ? "pending" : "completed"}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-medium",
                          completed && "line-through text-muted-foreground"
                        )}
                      >
                        {entry.item.title}
                      </span>
                      <PriorityBadge priority={entry.item.priority} />
                      <Badge variant="outline">{entry.item.category}</Badge>
                      {entry.kind === "occurrence" && (
                        <Badge variant="secondary" className="gap-1">
                          <Repeat className="h-2.5 w-2.5" />
                          Recurring
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(entry.item.estimatedMinutes)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-72" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="h-44 w-full" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}
