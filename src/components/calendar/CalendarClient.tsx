"use client";

import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  History,
  ListTodo,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatReadableDate, getMonthDateRange } from "@/lib/date";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/badges";
import type { CalendarDaySummary } from "@/services/calendar.service";
import type { OccurrenceDTO, TaskDTO } from "@/services/task.service";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarClient({
  initialYear,
  initialMonth,
  initialToday,
  initialDays,
  historyOccurrences,
  historyCompletedTasks,
}: {
  initialYear: number;
  initialMonth: number;
  initialToday: string;
  initialDays: Record<string, CalendarDaySummary>;
  historyOccurrences: OccurrenceDTO[];
  historyCompletedTasks: TaskDTO[];
}) {
  const [view, setView] = useState<"calendar" | "history">("calendar");
  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [days, setDays] = useState(initialDays);
  const [selectedDate, setSelectedDate] = useState(initialToday);
  const [loading, setLoading] = useState(false);

  async function loadMonth(nextYear: number, nextMonth: number) {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/calendar?year=${nextYear}&month=${nextMonth}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
      setYear(json.data.year);
      setMonth(json.data.month);
      setDays(json.data.days);
    } catch {
      toast.error("Failed to load calendar month");
    } finally {
      setLoading(false);
    }
  }

  const goPrev = () => {
    const m = month === 1 ? 12 : month - 1;
    const y = month === 1 ? year - 1 : year;
    loadMonth(y, m);
  };

  const goNext = () => {
    const m = month === 12 ? 1 : month + 1;
    const y = month === 12 ? year + 1 : year;
    loadMonth(y, m);
  };

  const { daysInMonth } = getMonthDateRange(year, month);
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const cells: Array<{ dateKey: string; dayNum: number } | null> = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      dateKey: `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      dayNum: d,
    });
  }

  const selectedDay = days[selectedDate];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Calendar &amp; History
          </h1>
          <p className="text-sm text-muted-foreground">
            Inspect daily schedules, overdue items, completed activities, and historical streaks.
          </p>
        </div>

        <div className="flex gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setView("calendar")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer",
              view === "calendar"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <CalendarDays className="h-3.5 w-3.5" /> Calendar
          </button>
          <button
            type="button"
            onClick={() => setView("history")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer",
              view === "history"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <History className="h-3.5 w-3.5" /> History
          </button>
        </div>
      </div>

      {view === "calendar" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Calendar Grid */}
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
              <CardTitle className="text-base">
                {MONTH_NAMES[month - 1]} {year}
              </CardTitle>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={goPrev}
                  disabled={loading}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    const [ty, tm] = initialToday.split("-").map(Number);
                    loadMonth(ty, tm);
                    setSelectedDate(initialToday);
                  }}
                >
                  Today
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={goNext}
                  disabled={loading}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 mb-1">
                {DAY_HEADERS.map((d) => (
                  <div
                    key={d}
                    className="py-1.5 text-center text-[11px] font-medium text-muted-foreground"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {cells.map((cell, idx) => {
                  if (!cell) return <div key={`pad-${idx}`} className="h-14 sm:h-16" />;
                  const info = days[cell.dateKey];
                  const isToday = cell.dateKey === initialToday;
                  const isSelected = cell.dateKey === selectedDate;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateKey)}
                      className={cn(
                        "flex h-14 sm:h-16 flex-col items-start justify-between rounded-lg border p-1.5 text-left transition-colors cursor-pointer",
                        isSelected
                          ? "border-primary bg-accent/60"
                          : "border-border hover:bg-muted/50",
                        isToday && !isSelected && "border-primary/60"
                      )}
                    >
                      <span
                        className={cn(
                          "text-xs font-medium tabular-nums",
                          isToday && "text-primary font-semibold"
                        )}
                      >
                        {cell.dayNum}
                      </span>
                      {info && info.total > 0 && (
                        <div className="flex w-full items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            {info.dsaCount > 0 && (
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                            )}
                            {info.lessonCount > 0 && (
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            )}
                            {info.taskCount > 0 && (
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            )}
                            {info.overdue > 0 && (
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                            )}
                          </div>
                          <span className="hidden sm:inline text-[10px] text-muted-foreground tabular-nums">
                            {info.completed}/{info.total}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" /> DSA
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Lesson
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Task
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> Overdue
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Day Drilldown Panel */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">
                {formatReadableDate(selectedDate)}
              </CardTitle>
              {selectedDay && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {selectedDay.completed}/{selectedDay.total} completed (
                  {selectedDay.completionPercentage}%)
                </p>
              )}
            </CardHeader>
            <CardContent className="space-y-2.5">
              {!selectedDay || selectedDay.events.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No records for this date"
                  description="Select another highlighted day or complete tasks to build your history."
                  className="py-8"
                />
              ) : (
                selectedDay.events.map((ev) => {
                  const Icon =
                    ev.type === "dsa"
                      ? Code2
                      : ev.type === "lesson"
                        ? BookOpen
                        : ListTodo;
                  return (
                    <div
                      key={ev.id}
                      className="flex items-start gap-2.5 rounded-lg border border-border p-3"
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p
                          className={cn(
                            "text-xs font-medium",
                            ev.status === "completed" &&
                              "line-through text-muted-foreground"
                          )}
                        >
                          {ev.title}
                        </p>
                        {ev.meta && (
                          <p className="text-[11px] text-muted-foreground">
                            {ev.meta}
                          </p>
                        )}
                      </div>
                      <Badge
                        variant={
                          ev.status === "completed"
                            ? "success"
                            : ev.status === "overdue"
                              ? "danger"
                              : ev.status === "revision"
                                ? "warning"
                                : "outline"
                        }
                      >
                        {ev.status}
                      </Badge>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Recurring Task Occurrence History</CardTitle>
            </CardHeader>
            <CardContent>
              {historyOccurrences.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No recurring occurrences recorded yet"
                  description="As you complete or miss recurring tasks, each day's record is preserved independently."
                />
              ) : (
                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {historyOccurrences.map((occ) => (
                    <div
                      key={occ.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {occ.status === "completed" ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium">{occ.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {occ.date} · {occ.category}
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant={
                          occ.status === "completed"
                            ? "success"
                            : occ.date < initialToday
                              ? "danger"
                              : "outline"
                        }
                      >
                        {occ.status === "pending" && occ.date < initialToday
                          ? "missed"
                          : occ.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Completed One-Time Tasks</CardTitle>
            </CardHeader>
            <CardContent>
              {historyCompletedTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No completed one-time tasks yet.
                </p>
              ) : (
                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {historyCompletedTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{t.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {t.category} · Completed {t.completedDate || "—"}
                        </p>
                      </div>
                      <Badge variant="success">Completed</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
