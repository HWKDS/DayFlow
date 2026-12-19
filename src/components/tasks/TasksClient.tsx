"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Check,
  Clock,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  CheckSquare,
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatDuration } from "@/lib/utils";
import { PRIORITIES, type Priority, type RecurrenceType } from "@/lib/constants";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { SelectNative } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, PriorityBadge } from "@/components/shared/badges";
import type { OccurrenceDTO, TaskDTO } from "@/services/task.service";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function TasksClient({
  initialTasks,
  initialOccurrences,
  categories,
  todayDate,
}: {
  initialTasks: TaskDTO[];
  initialOccurrences: OccurrenceDTO[];
  categories: string[];
  todayDate: string;
}) {
  const [tasks, setTasks] = useState<TaskDTO[]>(initialTasks);
  const [occurrences, setOccurrences] =
    useState<OccurrenceDTO[]>(initialOccurrences);
  const [tab, setTab] = useState<"active" | "recurring" | "completed" | "archived">("active");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Modal state for Create/Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(categories[0] || "Personal");
  const [priority, setPriority] = useState<Priority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState("30");
  const [recurType, setRecurType] = useState<RecurrenceType>("none");
  const [recurInterval, setRecurInterval] = useState("1");
  const [recurDays, setRecurDays] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks?status=all", { cache: "no-store" });
      const json = await res.json();
      if (json.ok) {
        setTasks(json.data.tasks);
        setOccurrences(json.data.todayOccurrences);
      }
    } catch {
      toast.error("Failed to refresh tasks");
    }
  }, []);

  useEffect(() => {
    const onChanged = () => reload();
    window.addEventListener("dayflow:data-changed", onChanged);
    return () => window.removeEventListener("dayflow:data-changed", onChanged);
  }, [reload]);

  const openCreate = () => {
    setEditingTask(null);
    setTitle("");
    setDescription("");
    setCategory(categories[0] || "Personal");
    setPriority("medium");
    setDueDate("");
    setEstimatedMinutes("30");
    setRecurType("none");
    setRecurInterval("1");
    setRecurDays([]);
    setModalOpen(true);
  };

  const openEdit = (task: TaskDTO) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description || "");
    setCategory(task.category);
    setPriority(task.priority);
    setDueDate(task.dueDate || "");
    setEstimatedMinutes(String(task.estimatedMinutes || 30));
    setRecurType(task.recurrence?.type || "none");
    setRecurInterval(String(task.recurrence?.interval || 1));
    setRecurDays(task.recurrence?.daysOfWeek || []);
    setModalOpen(true);
  };

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
        dueDate: recurType === "none" ? dueDate || null : null,
        estimatedMinutes: Number(estimatedMinutes) || 30,
        recurrence: {
          type: recurType,
          interval: Math.max(1, Number(recurInterval) || 1),
          daysOfWeek:
            recurType === "weekly" || recurType === "custom"
              ? recurDays.length > 0
                ? recurDays
                : undefined
              : undefined,
        },
      };

      const res = await fetch(
        editingTask ? `/api/tasks/${editingTask.id}` : "/api/tasks",
        {
          method: editingTask ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Save failed");
      toast.success(editingTask ? "Task updated" : "Task created");
      setModalOpen(false);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save task");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(
    task: TaskDTO,
    status: "active" | "completed" | "paused" | "archived"
  ) {
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Update failed");
      await reload();
    } catch {
      toast.error("Failed to update task status");
    }
  }

  async function deleteTaskItem(task: TaskDTO) {
    if (!window.confirm(`Delete "${task.title}"? Historical completions are preserved.`))
      return;
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      toast.success("Task deleted");
      await reload();
    } catch {
      toast.error("Failed to delete task");
    }
  }

  async function toggleOccurrence(occ: OccurrenceDTO) {
    const next = occ.status === "completed" ? "pending" : "completed";
    try {
      const res = await fetch(`/api/tasks/occurrences/${occ.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error("Update failed");
      await reload();
    } catch {
      toast.error("Failed to update recurring occurrence");
    }
  }

  const toggleWeekday = (day: number) => {
    setRecurDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (tab === "active" && t.status !== "active" && t.status !== "paused") {
        return false;
      }
      if (tab === "recurring" && t.recurrence?.type === "none") return false;
      if (tab === "completed" && t.status !== "completed") return false;
      if (tab === "archived" && t.status !== "archived") return false;

      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !t.title.toLowerCase().includes(q) &&
          !(t.description || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, tab, categoryFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Task Manager</h1>
          <p className="text-sm text-muted-foreground">
            One-time responsibilities, deadlines, and recurring daily/weekly habits.
          </p>
        </div>
        <Button onClick={openCreate} size="sm">
          <Plus className="h-4 w-4" />
          New Task
        </Button>
      </div>

      {/* Today's Recurring Occurrences */}
      {occurrences.length > 0 && tab !== "archived" && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Repeat className="h-3.5 w-3.5 text-primary" />
                Today&apos;s Recurring Occurrences ({todayDate})
              </h2>
              <Badge variant="outline" className="tabular-nums">
                {occurrences.filter((o) => o.status === "completed").length}/
                {occurrences.length}
              </Badge>
            </div>
            <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
              {occurrences.map((occ) => {
                const done = occ.status === "completed";
                return (
                  <div
                    key={occ.id}
                    className="flex items-center gap-3 px-3.5 py-2.5 bg-card hover:bg-muted/30"
                  >
                    <button
                      type="button"
                      onClick={() => toggleOccurrence(occ)}
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer",
                        done
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-zinc-300 bg-card hover:border-primary dark:border-zinc-600"
                      )}
                    >
                      {done && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </button>
                    <span
                      className={cn(
                        "flex-1 text-sm font-medium",
                        done && "line-through text-muted-foreground"
                      )}
                    >
                      {occ.title}
                    </span>
                    <Badge variant="outline">{occ.category}</Badge>
                    <PriorityBadge priority={occ.priority} />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tabs + Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {(["active", "recurring", "completed", "archived"] as const).map(
            (key) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer",
                  tab === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {key}
              </button>
            )
          )}
        </div>

        <div className="flex flex-1 gap-2 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <SelectNative
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-36"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectNative>
        </div>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={`No ${tab} tasks`}
          description="Create tasks for assignments, applications, projects, or recurring study habits."
          action={
            <Button onClick={openCreate} size="sm">
              <Plus className="h-4 w-4" /> New Task
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {filteredTasks.map((task) => {
            const isRecurring = task.recurrence?.type !== "none";
            const isDone = task.status === "completed";
            const isOverdue =
              !isRecurring &&
              task.status === "active" &&
              task.dueDate &&
              task.dueDate < todayDate;
            return (
              <div
                key={task.id}
                className={cn(
                  "flex flex-col gap-3 p-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center",
                  isDone && "bg-muted/20"
                )}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {!isRecurring ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateStatus(task, isDone ? "active" : "completed")
                      }
                      aria-label={`Mark ${task.title} ${isDone ? "active" : "completed"}`}
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer",
                        isDone
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-zinc-300 bg-card hover:border-primary dark:border-zinc-600"
                      )}
                    >
                      {isDone && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </button>
                  ) : (
                    <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
                      <Repeat className="h-3.5 w-3.5" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-medium",
                          isDone && "line-through text-muted-foreground"
                        )}
                      >
                        {task.title}
                      </span>
                      <PriorityBadge priority={task.priority} />
                      <Badge variant="outline">{task.category}</Badge>
                      {isRecurring && (
                        <Badge variant="secondary">
                          {task.recurrence.type}
                          {task.recurrence.interval > 1
                            ? ` (every ${task.recurrence.interval})`
                            : ""}
                        </Badge>
                      )}
                      {task.status === "paused" && (
                        <Badge variant="warning">Paused</Badge>
                      )}
                      {isOverdue && <Badge variant="danger">Overdue</Badge>}
                    </div>
                    {task.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {task.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(task.estimatedMinutes)}
                      </span>
                      {task.dueDate && <span>Due {task.dueDate}</span>}
                      {task.completedDate && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Completed {task.completedDate}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1 pl-8 sm:pl-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => openEdit(task)}
                    title="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  {task.status === "active" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => updateStatus(task, "paused")}
                      title="Pause"
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {(task.status === "paused" || task.status === "archived") && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => updateStatus(task, "active")}
                      title="Restore / Resume"
                    >
                      {task.status === "paused" ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  )}
                  {task.status !== "archived" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => updateStatus(task, "archived")}
                      title="Archive"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => deleteTaskItem(task)}
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Task Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTask ? "Edit Task" : "New Task"}</DialogTitle>
            <DialogDescription>
              Configure priority, due date, or recurring cadence.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="t-title">Title *</Label>
              <Input
                id="t-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="e.g., Revise JavaScript closures"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-desc">Description</Label>
              <Textarea
                id="t-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional details..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="t-cat">Category</Label>
                <SelectNative
                  id="t-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-prio">Priority</Label>
                <SelectNative
                  id="t-prio"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="t-recur">Recurrence</Label>
                <SelectNative
                  id="t-recur"
                  value={recurType}
                  onChange={(e) =>
                    setRecurType(e.target.value as RecurrenceType)
                  }
                >
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="custom">Custom</option>
                </SelectNative>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-min">Est. Minutes</Label>
                <Input
                  id="t-min"
                  type="number"
                  min={1}
                  max={1440}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(e.target.value)}
                />
              </div>
            </div>

            {recurType === "none" ? (
              <div className="space-y-1.5">
                <Label htmlFor="t-due">Due Date (optional)</Label>
                <Input
                  id="t-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
                <div className="space-y-1.5">
                  <Label htmlFor="t-int">
                    Repeat every N{" "}
                    {recurType === "weekly" ? "week(s)" : "day(s)"}
                  </Label>
                  <Input
                    id="t-int"
                    type="number"
                    min={1}
                    max={365}
                    value={recurInterval}
                    onChange={(e) => setRecurInterval(e.target.value)}
                  />
                </div>
                {(recurType === "weekly" || recurType === "custom") && (
                  <div className="space-y-1.5">
                    <Label>Days of week</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((day, idx) => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleWeekday(idx)}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                            recurDays.includes(idx)
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {day}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingTask ? "Save Changes" : "Create Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
