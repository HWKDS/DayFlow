"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Flame, Clock, Code2, BookOpen, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { ContributionHeatmap } from "@/components/dsa/ContributionHeatmap";
import { formatDuration } from "@/lib/utils";
import type { getAnalyticsData } from "@/services/analytics.service";

type AnalyticsPayload = Awaited<ReturnType<typeof getAnalyticsData>>;

export function AnalyticsClient({ data }: { data: AnalyticsPayload }) {
  const [range, setRange] = useState<"weekly" | "monthly">("weekly");
  const chartData =
    range === "weekly"
      ? data.productivity.weeklyActivity
      : data.productivity.monthlyActivity;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Computed strictly from real MongoDB records ({data.timezone}).
          </p>
        </div>
        <Badge variant="info" className="gap-1.5 py-1 px-2.5">
          <Flame className="h-3.5 w-3.5" />
          Streak: {data.streak.current}d (Best: {data.streak.longest}d)
        </Badge>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>NeetCode 150</span>
              <Code2 className="h-4 w-4 text-primary" />
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {data.dsa.totalSolved}/{data.dsa.totalProblems}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {data.dsa.solvedLast7Days} this week · {data.dsa.solvedLast30Days} this month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Learning Progress</span>
              <BookOpen className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {data.learning.completedLessons}/{data.learning.totalLessons}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {data.learning.activeCourses} active · {data.learning.completedCourses} finished
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Weekly Completion</span>
              <CheckCircle2 className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {data.productivity.weeklyCompletion.rate}%
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Daily {data.productivity.dailyCompletion.rate}% · Monthly{" "}
              {data.productivity.monthlyCompletion.rate}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Time Recorded</span>
              <Clock className="h-4 w-4 text-amber-500" />
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {formatDuration(data.productivity.timeSpentMinutes.total) || "0m"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              DSA {formatDuration(data.productivity.timeSpentMinutes.dsa) || "0m"} · Courses{" "}
              {formatDuration(data.productivity.timeSpentMinutes.learning) || "0m"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Contribution Heatmap */}
      <Card>
        <CardHeader>
          <CardTitle>Overall Activity Heatmap</CardTitle>
          <CardDescription>{data.streak.rule}</CardDescription>
        </CardHeader>
        <CardContent>
          <ContributionHeatmap
            data={data.productivity.heatmap}
            label="Completed activities"
          />
        </CardContent>
      </Card>

      {/* Activity Bar Chart */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Completion Activity</CardTitle>
            <CardDescription>
              DSA problems, course lessons, and tasks completed per day.
            </CardDescription>
          </div>
          <div className="flex gap-1 rounded-lg border border-border p-0.5">
            <button
              type="button"
              onClick={() => setRange("weekly")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                range === "weekly"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground"
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => setRange("monthly")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                range === "monthly"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground"
              }`}
            >
              30 Days
            </button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: "1px solid var(--border)",
                    background: "var(--card)",
                    color: "var(--foreground)",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="dsa" stackId="a" name="DSA" fill="#4f46e5" radius={[0, 0, 0, 0]} />
                <Bar dataKey="lessons" stackId="a" name="Lessons" fill="#10b981" />
                <Bar dataKey="tasks" stackId="a" name="Tasks" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Difficulty & Categories */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>DSA Difficulty Distribution</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.dsa.difficulty.map((d) => {
              const pct = d.total > 0 ? Math.round((d.solved / d.total) * 100) : 0;
              const cls =
                d.difficulty === "Easy"
                  ? "bg-emerald-500"
                  : d.difficulty === "Medium"
                    ? "bg-amber-500"
                    : "bg-rose-500";
              return (
                <div key={d.difficulty} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{d.difficulty}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {d.solved}/{d.total} ({pct}%)
                    </span>
                  </div>
                  <Progress value={pct} indicatorClassName={cls} />
                </div>
              );
            })}
            <div className="pt-2 border-t border-border text-xs text-muted-foreground flex justify-between">
              <span>Flagged for revision</span>
              <span className="font-semibold text-foreground tabular-nums">
                {data.dsa.revisionCount}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Task Categories</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.productivity.categoryDistribution.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No tasks recorded yet.
              </p>
            ) : (
              data.productivity.categoryDistribution.map((cat) => {
                const pct =
                  cat.total > 0
                    ? Math.round((cat.completed / cat.total) * 100)
                    : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{cat.category}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {cat.completed}/{cat.total} ({pct}%)
                      </span>
                    </div>
                    <Progress value={pct} />
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Topic-wise Progress */}
      <Card>
        <CardHeader>
          <CardTitle>NeetCode 150 Topic Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.dsa.topics.map((t) => (
            <div key={t.topic} className="space-y-1.5 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium">{t.topic}</span>
                <span className="text-muted-foreground tabular-nums shrink-0">
                  {t.solved}/{t.total}
                </span>
              </div>
              <Progress
                value={t.percentage}
                indicatorClassName={
                  t.status === "completed" ? "bg-emerald-500" : undefined
                }
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Course Progress */}
      {data.learning.courses.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Course-wise Progress</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.learning.courses.map((c) => (
              <div key={c.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">
                    {c.title}{" "}
                    <span className="text-muted-foreground font-normal">
                      ({c.platform})
                    </span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {c.completedLessons}/{c.totalLessons} ({c.percentage}%)
                  </span>
                </div>
                <Progress
                  value={c.percentage}
                  indicatorClassName={
                    c.status === "completed" ? "bg-emerald-500" : undefined
                  }
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
