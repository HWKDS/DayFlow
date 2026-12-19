"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  DownloadCloud,
  ExternalLink,
  FolderPlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn, safeExternalUrl } from "@/lib/utils";
import {
  COURSE_PLATFORMS,
  PRIORITIES,
  type CoursePlatform,
  type Priority,
} from "@/lib/constants";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Progress, SelectNative } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, PriorityBadge } from "@/components/shared/badges";
import { ImportCourseDialog } from "@/components/courses/ImportCourseDialog";
import { formatDurationSeconds } from "@/lib/course-importer/duration";
import {
  collapseAllCourseModules,
  expandAllCourseModules,
  isCourseModuleExpanded,
  readCollapsedModules,
  sumKnownLessonDurations,
  toggleCourseModule,
  writeCollapsedModules,
  type CollapsedModulesByCourse,
} from "@/lib/course-module-state";
import type { CourseDTO, LessonDTO } from "@/services/course.service";

export function CoursesClient({
  initialCourses,
  todayDate,
}: {
  initialCourses: CourseDTO[];
  todayDate: string;
}) {
  const [courses, setCourses] = useState<CourseDTO[]>(initialCourses);
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(
    initialCourses[0]?.id ?? null
  );
  // Persisted collapsed module IDs per saved course (separate from import-preview state).
  // Storing collapsed IDs means newly opened/imported modules start expanded by default.
  const [collapsedModules, setCollapsedModules] =
    useState<CollapsedModulesByCourse>({});

  useEffect(() => {
    setCollapsedModules(readCollapsedModules());
  }, []);

  const updateCollapsedModules = useCallback(
    (updater: (prev: CollapsedModulesByCourse) => CollapsedModulesByCourse) => {
      setCollapsedModules((prev) => {
        const next = updater(prev);
        writeCollapsedModules(next);
        return next;
      });
    },
    []
  );

  // Create Course Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [cTitle, setCTitle] = useState("");
  const [cPlatform, setCPlatform] = useState<CoursePlatform>("Udemy");
  const [cUrl, setCUrl] = useState("");
  const [cInstructor, setCInstructor] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cPriority, setCPriority] = useState<Priority>("medium");
  const [cModulesText, setCModulesText] = useState("");
  const [savingCourse, setSavingCourse] = useState(false);

  // Add Module Modal
  const [moduleTargetCourse, setModuleTargetCourse] = useState<CourseDTO | null>(null);
  const [mTitle, setMTitle] = useState("");
  const [savingModule, setSavingModule] = useState(false);

  // Add Lesson Modal
  const [lessonTarget, setLessonTarget] = useState<{
    courseId: string;
    moduleId: string;
    moduleTitle: string;
  } | null>(null);
  const [lTitle, setLTitle] = useState("");
  const [lUrl, setLUrl] = useState("");
  const [lMinutes, setLMinutes] = useState("25");
  const [lScheduleToday, setLScheduleToday] = useState(false);
  const [savingLesson, setSavingLesson] = useState(false);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/courses", { cache: "no-store" });
      const json = await res.json();
      if (json.ok) setCourses(json.data.courses);
    } catch {
      toast.error("Could not refresh courses");
    }
  }, []);

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!cTitle.trim()) return;
    setSavingCourse(true);
    try {
      const initialModules = cModulesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cTitle.trim(),
          platform: cPlatform,
          url: cUrl.trim(),
          instructor: cInstructor.trim(),
          description: cDesc.trim(),
          priority: cPriority,
          status: "active",
          initialModules,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
      toast.success("Course created");
      setCTitle("");
      setCUrl("");
      setCInstructor("");
      setCDesc("");
      setCModulesText("");
      setCreateOpen(false);
      setExpandedCourseId(json.data.course.id);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create course");
    } finally {
      setSavingCourse(false);
    }
  }

  async function handleDeleteCourse(course: CourseDTO) {
    if (!window.confirm(`Delete "${course.title}" and all its lessons?`)) return;
    try {
      const res = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      toast.success("Course deleted");
      await reload();
    } catch {
      toast.error("Failed to delete course");
    }
  }

  async function handleAddModule(e: React.FormEvent) {
    e.preventDefault();
    if (!moduleTargetCourse || !mTitle.trim()) return;
    setSavingModule(true);
    try {
      const res = await fetch(`/api/courses/${moduleTargetCourse.id}/modules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: mTitle.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
      toast.success("Module added");
      setMTitle("");
      setModuleTargetCourse(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add module");
    } finally {
      setSavingModule(false);
    }
  }

  async function handleAddLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!lessonTarget || !lTitle.trim()) return;
    setSavingLesson(true);
    try {
      const res = await fetch(`/api/courses/${lessonTarget.courseId}/lessons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: lessonTarget.moduleId,
          title: lTitle.trim(),
          resourceUrl: lUrl.trim(),
          estimatedMinutes: Number(lMinutes) || 25,
          scheduledDate: lScheduleToday ? todayDate : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
      toast.success("Lesson added");
      setLTitle("");
      setLUrl("");
      setLMinutes("25");
      setLScheduleToday(false);
      setLessonTarget(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add lesson");
    } finally {
      setSavingLesson(false);
    }
  }

  async function toggleLesson(lesson: LessonDTO) {
    try {
      const res = await fetch(`/api/courses/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: !lesson.completed }),
      });
      if (!res.ok) throw new Error("Update failed");
      await reload();
    } catch {
      toast.error("Failed to update lesson");
    }
  }

  async function toggleScheduleToday(lesson: LessonDTO) {
    const isToday = lesson.scheduledDate === todayDate;
    try {
      const res = await fetch(`/api/courses/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledDate: isToday ? null : todayDate }),
      });
      if (!res.ok) throw new Error("Update failed");
      toast.success(
        isToday ? "Removed from today's checklist" : "Added to today's checklist!"
      );
      await reload();
    } catch {
      toast.error("Failed to schedule lesson");
    }
  }

  async function deleteLessonItem(lesson: LessonDTO) {
    try {
      const res = await fetch(`/api/courses/lessons/${lesson.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      await reload();
    } catch {
      toast.error("Failed to delete lesson");
    }
  }

  const totalLessons = courses.reduce((a, c) => a + c.totalLessons, 0);
  const completedLessons = courses.reduce((a, c) => a + c.completedLessons, 0);
  const overallPct =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Courses &amp; Learning
          </h1>
          <p className="text-sm text-muted-foreground">
            Track Udemy, YouTube, Coursera courses, modules, and individual lessons.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setImportOpen(true)}
            size="sm"
          >
            <DownloadCloud className="h-4 w-4" />
            Import Course
          </Button>
          <Button onClick={() => setCreateOpen(true)} size="sm">
            <Plus className="h-4 w-4" />
            New Course
          </Button>
        </div>
      </div>

      {/* Overall Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4 space-y-1">
            <span className="text-xs text-muted-foreground">Active Courses</span>
            <p className="text-2xl font-semibold tabular-nums">
              {courses.filter((c) => c.status === "active").length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-1">
            <span className="text-xs text-muted-foreground">Completed Courses</span>
            <p className="text-2xl font-semibold tabular-nums">
              {courses.filter((c) => c.status === "completed").length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Overall Progress</span>
              <span className="font-semibold text-primary tabular-nums">
                {overallPct}%
              </span>
            </div>
            <p className="text-lg font-semibold tabular-nums">
              {completedLessons}/{totalLessons} lessons
            </p>
            <Progress value={overallPct} />
          </CardContent>
        </Card>
      </div>

      {/* Course List */}
      {courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses added yet"
          description="Add your first Udemy, YouTube, or Coursera course to track modules and lessons."
          action={
            <Button onClick={() => setCreateOpen(true)} size="sm">
              <Plus className="h-4 w-4" /> Add Course
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {courses.map((course) => {
            const expanded = expandedCourseId === course.id;
            const courseUrl = safeExternalUrl(course.url);
            return (
              <Card key={course.id} className="overflow-hidden">
                <div className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCourseId(expanded ? null : course.id)
                      }
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                    >
                      {expanded ? (
                        <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-foreground">
                            {course.title}
                          </h3>
                          <Badge variant="outline">{course.platform}</Badge>
                          <PriorityBadge priority={course.priority} />
                          <Badge
                            variant={
                              course.status === "completed"
                                ? "success"
                                : "secondary"
                            }
                          >
                            {course.status}
                          </Badge>
                        </div>
                        {course.instructor && (
                          <p className="text-xs text-muted-foreground">
                            Instructor: {course.instructor}
                          </p>
                        )}
                        {(() => {
                          const allLessons = course.modules.flatMap((m) => m.lessons);
                          const dur = sumKnownLessonDurations(allLessons);
                          const knownSeconds = dur.totalSeconds ?? (course.totalDurationSeconds > 0 ? course.totalDurationSeconds : null);
                          return knownSeconds ? (
                            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                              <Clock className="h-3 w-3" />
                              {formatDurationSeconds(knownSeconds)} total
                              {dur.withoutDuration > 0 && (
                                <span className="text-[11px]">
                                  ({dur.withDuration}/{allLessons.length} timed)
                                </span>
                              )}
                            </p>
                          ) : null;
                        })()}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {courseUrl && (
                        <Button variant="ghost" size="icon" asChild>
                          <a
                            href={courseUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open course"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteCourse(course)}
                        className="text-muted-foreground hover:text-destructive"
                        title="Delete course"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3 pl-6.5 space-y-1.5">
                    <Progress
                      value={course.percentage}
                      indicatorClassName={
                        course.status === "completed" ? "bg-emerald-500" : undefined
                      }
                    />
                    <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                      <span>
                        {course.completedLessons}/{course.totalLessons} lessons completed
                      </span>
                      <span className="font-medium text-foreground">
                        {course.percentage}%
                      </span>
                    </div>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-border bg-muted/20 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Modules ({course.modules.length})
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {course.modules.length > 0 && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() =>
                                updateCollapsedModules((prev) =>
                                  expandAllCourseModules(prev, course.id)
                                )
                              }
                            >
                              <ChevronsUpDown className="h-3 w-3" />
                              Expand All
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() =>
                                updateCollapsedModules((prev) =>
                                  collapseAllCourseModules(
                                    prev,
                                    course.id,
                                    course.modules.map((m) => m.id)
                                  )
                                )
                              }
                            >
                              <ChevronsDownUp className="h-3 w-3" />
                              Collapse All
                            </Button>
                          </>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => setModuleTargetCourse(course)}
                        >
                          <FolderPlus className="h-3.5 w-3.5" />
                          Add Module
                        </Button>
                      </div>
                    </div>

                    {course.modules.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-2">
                        No modules yet. Add a module (e.g., &ldquo;React Hooks&rdquo;) to start tracking lessons.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {course.modules.map((mod) => {
                          const modExpanded = isCourseModuleExpanded(
                            collapsedModules,
                            course.id,
                            mod.id
                          );
                          const modDur = sumKnownLessonDurations(mod.lessons);
                          const panelId = `course-module-panel-${mod.id}`;

                          return (
                            <div
                              key={mod.id}
                              className="overflow-hidden rounded-lg border border-border bg-card"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 px-3 py-2">
                                <button
                                  type="button"
                                  aria-expanded={modExpanded}
                                  aria-controls={panelId}
                                  onClick={() =>
                                    updateCollapsedModules((prev) =>
                                      toggleCourseModule(prev, course.id, mod.id)
                                    )
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                                >
                                  <ChevronDown
                                    className={cn(
                                      "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                                      !modExpanded && "-rotate-90"
                                    )}
                                  />
                                  <span className="truncate text-sm font-medium text-foreground">
                                    {mod.title}
                                  </span>
                                  <Badge variant="outline" className="shrink-0 tabular-nums">
                                    {mod.completedLessons}/{mod.totalLessons} ({mod.percentage}%)
                                  </Badge>
                                  {modDur.totalSeconds !== null && (
                                    <span className="hidden sm:inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                                      <Clock className="h-3 w-3" />
                                      {formatDurationSeconds(modDur.totalSeconds)}
                                    </span>
                                  )}
                                </button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 shrink-0 text-xs"
                                  onClick={() =>
                                    setLessonTarget({
                                      courseId: course.id,
                                      moduleId: mod.id,
                                      moduleTitle: mod.title,
                                    })
                                  }
                                >
                                  <Plus className="h-3.5 w-3.5" /> Add Lesson
                                </Button>
                              </div>

                              <div
                                id={panelId}
                                aria-hidden={!modExpanded}
                                className={cn(
                                  "grid transition-[grid-template-rows] duration-200 ease-out",
                                  modExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                                )}
                              >
                                <div className="overflow-hidden">
                                  <div className="border-t border-border">
                                    {mod.lessons.length === 0 ? (
                                      <p className="px-4 py-3 text-xs text-muted-foreground">
                                        No lessons in this module yet.
                                      </p>
                                    ) : (
                                      <div className="divide-y divide-border">
                                        {mod.lessons.map((lesson) => {
                                          const isScheduledToday =
                                            lesson.scheduledDate === todayDate;
                                          const lUrl = safeExternalUrl(lesson.resourceUrl);
                                          return (
                                            <div
                                              key={lesson.id}
                                              className="flex items-start gap-3 px-4 py-3 hover:bg-muted/30"
                                            >
                                              <button
                                                type="button"
                                                onClick={() => toggleLesson(lesson)}
                                                aria-label={`Mark ${lesson.title} ${lesson.completed ? "incomplete" : "complete"}`}
                                                className={cn(
                                                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer",
                                                  lesson.completed
                                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                                    : "border-zinc-300 bg-card hover:border-primary dark:border-zinc-600"
                                                )}
                                              >
                                                {lesson.completed && (
                                                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                                                )}
                                              </button>
                                              <div className="min-w-0 flex-1 space-y-0.5">
                                                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                                  <p
                                                    className={cn(
                                                      "text-sm",
                                                      lesson.completed &&
                                                        "line-through text-muted-foreground"
                                                    )}
                                                  >
                                                    {lesson.title}
                                                  </p>
                                                  {lesson.durationSeconds && lesson.durationSeconds > 0 ? (
                                                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                                      {formatDurationSeconds(lesson.durationSeconds)}
                                                    </span>
                                                  ) : (
                                                    <span className="font-mono text-[11px] text-muted-foreground/70">
                                                      —
                                                    </span>
                                                  )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                                  {isScheduledToday && (
                                                    <Badge variant="info">Today</Badge>
                                                  )}
                                                  {lesson.completedDate && (
                                                    <span className="text-emerald-600 dark:text-emerald-400">
                                                      Done {lesson.completedDate}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>

                                              <div className="flex shrink-0 items-center gap-1">
                                                <Button
                                                  variant={
                                                    isScheduledToday ? "default" : "outline"
                                                  }
                                                  size="sm"
                                                  className="h-7 px-2 text-xs"
                                                  onClick={() => toggleScheduleToday(lesson)}
                                                  title="Add/remove from Today's Dashboard"
                                                >
                                                  <CalendarPlus className="h-3.5 w-3.5" />
                                                  <span className="hidden sm:inline">
                                                    {isScheduledToday ? "Scheduled" : "Today"}
                                                  </span>
                                                </Button>
                                                {lUrl && (
                                                  <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    asChild
                                                    className="h-7 w-7"
                                                  >
                                                    <a
                                                      href={lUrl}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                    >
                                                      <ExternalLink className="h-3.5 w-3.5" />
                                                    </a>
                                                  </Button>
                                                )}
                                                <Button
                                                  variant="ghost"
                                                  size="icon"
                                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                                  onClick={() => deleteLessonItem(lesson)}
                                                >
                                                  <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Import Course Modal */}
      <ImportCourseDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(importedCourse) => {
          setCourses((prev) => [importedCourse, ...prev]);
          setExpandedCourseId(importedCourse.id);
        }}
      />

      {/* Create Course Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Course</DialogTitle>
            <DialogDescription>
              Track any Udemy, YouTube, Coursera, or self-paced learning resource.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCourse} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="c-title">Course Title *</Label>
              <Input
                id="c-title"
                placeholder="Complete Web Development Bootcamp"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="c-platform">Platform</Label>
                <SelectNative
                  id="c-platform"
                  value={cPlatform}
                  onChange={(e) =>
                    setCPlatform(e.target.value as CoursePlatform)
                  }
                >
                  {COURSE_PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-prio">Priority</Label>
                <SelectNative
                  id="c-prio"
                  value={cPriority}
                  onChange={(e) => setCPriority(e.target.value as Priority)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="c-inst">Instructor</Label>
                <Input
                  id="c-inst"
                  placeholder="Optional"
                  value={cInstructor}
                  onChange={(e) => setCInstructor(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-url">Course URL</Label>
                <Input
                  id="c-url"
                  type="url"
                  placeholder="https://..."
                  value={cUrl}
                  onChange={(e) => setCUrl(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-mods">Initial Modules (one per line)</Label>
              <Textarea
                id="c-mods"
                placeholder={"HTML & CSS\nJavaScript\nReact\nNode.js\nDatabases"}
                value={cModulesText}
                onChange={(e) => setCModulesText(e.target.value)}
                className="min-h-[88px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingCourse}>
                {savingCourse && <Loader2 className="h-4 w-4 animate-spin" />}
                Create Course
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Module Modal */}
      <Dialog
        open={Boolean(moduleTargetCourse)}
        onOpenChange={(open) => !open && setModuleTargetCourse(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Module</DialogTitle>
            <DialogDescription>{moduleTargetCourse?.title}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddModule} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-title">Module Title *</Label>
              <Input
                id="m-title"
                placeholder="e.g., React State & Hooks"
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                required
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModuleTargetCourse(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingModule}>
                {savingModule && <Loader2 className="h-4 w-4 animate-spin" />}
                Add Module
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Lesson Modal */}
      <Dialog
        open={Boolean(lessonTarget)}
        onOpenChange={(open) => !open && setLessonTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Lesson</DialogTitle>
            <DialogDescription>Module: {lessonTarget?.moduleTitle}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddLesson} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="l-title">Lesson Title *</Label>
              <Input
                id="l-title"
                placeholder="e.g., Watch lecture 12: useEffect deep dive"
                value={lTitle}
                onChange={(e) => setLTitle(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="l-min">Est. Minutes</Label>
                <Input
                  id="l-min"
                  type="number"
                  min={1}
                  max={1440}
                  value={lMinutes}
                  onChange={(e) => setLMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="l-url">Resource URL</Label>
                <Input
                  id="l-url"
                  type="url"
                  placeholder="https://..."
                  value={lUrl}
                  onChange={(e) => setLUrl(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={lScheduleToday}
                onChange={(e) => setLScheduleToday(e.target.checked)}
                className="h-4 w-4 rounded accent-primary"
              />
              Add straight to Today&apos;s Dashboard checklist
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLessonTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingLesson}>
                {savingLesson && <Loader2 className="h-4 w-4 animate-spin" />}
                Add Lesson
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
