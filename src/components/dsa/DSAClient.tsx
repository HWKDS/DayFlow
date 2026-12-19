"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Flame,
  Lock,
  PlaySquare,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Loader2,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatDuration, safeExternalUrl } from "@/lib/utils";
import { DSA_STATUSES, type DSAStatus } from "@/lib/constants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  DifficultyBadge,
  DSAStatusBadge,
  EmptyState,
} from "@/components/shared/badges";
import { ContributionHeatmap } from "@/components/dsa/ContributionHeatmap";
import type {
  ProblemWithProgress,
  TopicSummary,
} from "@/services/dsa.service";
import type { HeatmapPoint } from "@/services/analytics.service";

interface DSAClientProps {
  initialTopics: TopicSummary[];
  initialProblems: ProblemWithProgress[];
  initialActiveTopic: string;
  initialTotalSolved: number;
  initialTotalProblems: number;
  initialHeatmap: HeatmapPoint[];
  initialDifficulty: Array<{ difficulty: string; solved: number; total: number }>;
  initialStreak: number;
  todayDate: string;
}

export function DSAClient(props: DSAClientProps) {
  const [topics, setTopics] = useState(props.initialTopics);
  const [problems, setProblems] = useState(props.initialProblems);
  const [activeTopic, setActiveTopic] = useState(props.initialActiveTopic);
  const [totalSolved, setTotalSolved] = useState(props.initialTotalSolved);
  const [totalProblems, setTotalProblems] = useState(props.initialTotalProblems);
  const [heatmap, setHeatmap] = useState(props.initialHeatmap);
  const [difficultyStats, setDifficultyStats] = useState(props.initialDifficulty);

  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>(
    props.initialActiveTopic || "all"
  );
  const [difficultyFilter, setDifficultyFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [revisionOnly, setRevisionOnly] = useState(false);
  const [search, setSearch] = useState("");

  // Problem detail modal state
  const [editing, setEditing] = useState<ProblemWithProgress | null>(null);
  const [editStatus, setEditStatus] = useState<DSAStatus>("not_started");
  const [editNotes, setEditNotes] = useState("");
  const [editRevision, setEditRevision] = useState(false);
  const [editMinutes, setEditMinutes] = useState("");
  const [saving, setSaving] = useState(false);

  const refreshAll = useCallback(async () => {
    try {
      const [tRes, pRes, aRes] = await Promise.all([
        fetch("/api/dsa/topics", { cache: "no-store" }),
        fetch("/api/dsa/problems", { cache: "no-store" }),
        fetch("/api/dsa/analytics", { cache: "no-store" }),
      ]);
      const [tJson, pJson, aJson] = await Promise.all([
        tRes.json(),
        pRes.json(),
        aRes.json(),
      ]);
      if (tJson.ok) {
        setTopics(tJson.data.topics);
        setActiveTopic(tJson.data.activeTopic);
        setTotalSolved(tJson.data.totalSolved);
        setTotalProblems(tJson.data.totalProblems);
      }
      if (pJson.ok) setProblems(pJson.data.problems);
      if (aJson.ok) {
        setHeatmap(aJson.data.dsa.heatmap);
        setDifficultyStats(aJson.data.dsa.difficulty);
      }
    } catch {
      toast.error("Failed to refresh DSA data");
    }
  }, []);

  const openProblemModal = (problem: ProblemWithProgress) => {
    setEditing(problem);
    setEditStatus(problem.progress.status);
    setEditNotes(problem.progress.notes || "");
    setEditRevision(problem.progress.needsRevision);
    setEditMinutes(
      problem.progress.timeSpentMinutes
        ? String(problem.progress.timeSpentMinutes)
        : ""
    );
  };

  async function saveProblemDetails(overrideStatus?: DSAStatus) {
    if (!editing) return;
    setSaving(true);
    try {
      const statusToSend = overrideStatus ?? editStatus;
      const res = await fetch(`/api/dsa/problems/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: statusToSend,
          notes: editNotes,
          needsRevision:
            statusToSend === "needs_revision" ? true : editRevision,
          timeSpentMinutes: editMinutes ? Number(editMinutes) : null,
          date: props.todayDate,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Update failed");
      toast.success(`Updated ${editing.title}`);
      setEditing(null);
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save problem");
    } finally {
      setSaving(false);
    }
  }

  async function assignToToday(problem: ProblemWithProgress) {
    try {
      const res = await fetch("/api/dsa/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemId: problem.id, date: props.todayDate }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
      toast.success(`Added "${problem.title}" to today's plan`);
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not assign");
    }
  }

  async function quickSolve(problem: ProblemWithProgress) {
    const nextStatus: DSAStatus =
      problem.progress.status === "solved" ? "assigned" : "solved";
    try {
      const res = await fetch(`/api/dsa/problems/${problem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, date: props.todayDate }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Update failed");
      toast.success(
        nextStatus === "solved" ? `Solved ${problem.title}!` : "Reopened problem"
      );
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update");
    }
  }

  const filteredProblems = useMemo(() => {
    return problems.filter((p) => {
      if (selectedTopicFilter !== "all" && p.topic !== selectedTopicFilter) {
        return false;
      }
      if (difficultyFilter !== "all" && p.difficulty !== difficultyFilter) {
        return false;
      }
      if (statusFilter !== "all" && p.progress.status !== statusFilter) {
        return false;
      }
      if (
        revisionOnly &&
        !p.progress.needsRevision &&
        p.progress.status !== "needs_revision"
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !p.title.toLowerCase().includes(q) &&
          !p.topic.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [problems, selectedTopicFilter, difficultyFilter, statusFilter, revisionOnly, search]);

  const overallPct =
    totalProblems > 0 ? Math.round((totalSolved / totalProblems) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            NeetCode 150 Roadmap
          </h1>
          <p className="text-sm text-muted-foreground">
            Deterministic progression — complete every problem in the active topic to unlock the next.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info" className="gap-1 py-1 px-2.5 text-xs">
            <Flame className="h-3.5 w-3.5" />
            {props.initialStreak} day streak
          </Badge>
        </div>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Overall Solved</span>
              <span className="font-semibold text-primary tabular-nums">
                {overallPct}%
              </span>
            </div>
            <p className="text-2xl font-semibold tabular-nums">
              {totalSolved} / {totalProblems}
            </p>
            <Progress value={overallPct} />
          </CardContent>
        </Card>

        {difficultyStats.map((d) => {
          const pct = d.total > 0 ? Math.round((d.solved / d.total) * 100) : 0;
          const color =
            d.difficulty === "Easy"
              ? "bg-emerald-500"
              : d.difficulty === "Medium"
                ? "bg-amber-500"
                : "bg-rose-500";
          return (
            <Card key={d.difficulty}>
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{d.difficulty}</span>
                  <span className="tabular-nums font-medium">{pct}%</span>
                </div>
                <p className="text-2xl font-semibold tabular-nums">
                  {d.solved} / {d.total}
                </p>
                <Progress value={pct} indicatorClassName={color} />
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* GitHub-style Contribution Heatmap */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>DSA Solving Heatmap</CardTitle>
        </CardHeader>
        <CardContent>
          <ContributionHeatmap
            data={heatmap}
            label="Problems solved"
            weeksToShow={52}
          />
        </CardContent>
      </Card>

      {/* Topic Progression Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            Topics ({topics.filter((t) => t.status === "completed").length}/
            {topics.length} completed)
          </h2>
          {selectedTopicFilter !== "all" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedTopicFilter("all")}
            >
              Show all problems
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) => {
            const isSelected = selectedTopicFilter === topic.topic;
            return (
              <button
                key={topic.topic}
                type="button"
                onClick={() => setSelectedTopicFilter(topic.topic)}
                className={cn(
                  "text-left rounded-xl border p-3.5 transition-all cursor-pointer bg-card hover:border-primary/50",
                  isSelected && "border-primary ring-1 ring-primary/30",
                  topic.status === "locked" && "opacity-75"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-muted-foreground tabular-nums">
                      Topic {topic.order}
                    </p>
                    <h3 className="truncate text-sm font-medium text-foreground">
                      {topic.topic}
                    </h3>
                  </div>
                  {topic.status === "completed" ? (
                    <Badge variant="success" className="gap-1 shrink-0">
                      <CheckCircle2 className="h-3 w-3" /> Done
                    </Badge>
                  ) : topic.status === "active" ? (
                    <Badge variant="info" className="gap-1 shrink-0">
                      <Sparkles className="h-3 w-3" /> Active
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1 shrink-0">
                      <Lock className="h-3 w-3" /> Locked
                    </Badge>
                  )}
                </div>
                <div className="mt-3 space-y-1.5">
                  <Progress
                    value={topic.percentage}
                    indicatorClassName={
                      topic.status === "completed"
                        ? "bg-emerald-500"
                        : undefined
                    }
                  />
                  <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {topic.solved}/{topic.total} solved
                    </span>
                    <span>{topic.remaining} left</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Bar + Problem Table */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search problem title or topic..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <SelectNative
            value={selectedTopicFilter}
            onChange={(e) => setSelectedTopicFilter(e.target.value)}
            className="sm:w-48"
          >
            <option value="all">All Topics ({totalProblems})</option>
            {topics.map((t) => (
              <option key={t.topic} value={t.topic}>
                {t.order}. {t.topic} ({t.solved}/{t.total})
              </option>
            ))}
          </SelectNative>
          <SelectNative
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value)}
            className="sm:w-36"
          >
            <option value="all">All Difficulty</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </SelectNative>
          <SelectNative
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="sm:w-40"
          >
            <option value="all">All Status</option>
            <option value="not_started">Not Started</option>
            <option value="assigned">Assigned</option>
            <option value="attempted">Attempted</option>
            <option value="solved">Solved</option>
            <option value="needs_revision">Needs Revision</option>
          </SelectNative>
          <Button
            variant={revisionOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setRevisionOnly((v) => !v)}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Revision
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          Showing <span className="font-medium text-foreground">{filteredProblems.length}</span>{" "}
          problems · Current active topic:{" "}
          <span className="font-medium text-foreground">
            {activeTopic || "All Completed"}
          </span>
        </p>

        {filteredProblems.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No matching problems"
            description="Try adjusting your search query or filters."
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {filteredProblems.map((problem) => {
              const lcUrl = safeExternalUrl(problem.leetcodeUrl);
              const ncUrl = safeExternalUrl(problem.neetcodeUrl);
              const isSolved = problem.progress.status === "solved";
              return (
                <div
                  key={problem.id}
                  className={cn(
                    "flex flex-col gap-3 p-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center",
                    isSolved && "bg-muted/20"
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground tabular-nums w-6">
                        #{problem.globalOrder}
                      </span>
                      <button
                        type="button"
                        onClick={() => openProblemModal(problem)}
                        className="text-left text-sm font-medium hover:text-primary cursor-pointer"
                      >
                        {problem.title}
                      </button>
                      <DifficultyBadge difficulty={problem.difficulty} />
                      <DSAStatusBadge status={problem.progress.status} />
                      {problem.progress.needsRevision &&
                        problem.progress.status !== "needs_revision" && (
                          <Badge variant="warning">Revision</Badge>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-8 text-xs text-muted-foreground">
                      <span>{problem.topic}</span>
                      {problem.progress.assignedDate && (
                        <span>Assigned {problem.progress.assignedDate}</span>
                      )}
                      {problem.progress.solvedDate && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Solved {problem.progress.solvedDate}
                        </span>
                      )}
                      {problem.progress.timeSpentMinutes ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDuration(problem.progress.timeSpentMinutes)}
                        </span>
                      ) : null}
                      {problem.progress.notes && <span>Has notes</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pl-8 sm:pl-0 shrink-0">
                    <Button
                      variant={isSolved ? "outline" : "default"}
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => quickSolve(problem)}
                    >
                      {isSolved ? (
                        <>
                          <RotateCcw className="h-3 w-3" /> Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> Solve
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => assignToToday(problem)}
                      title="Add to Today's Plan"
                    >
                      <Plus className="h-3 w-3" /> Today
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => openProblemModal(problem)}
                    >
                      Notes
                    </Button>
                    {lcUrl && (
                      <Button variant="ghost" size="sm" asChild className="h-7 px-2 text-xs">
                        <a href={lcUrl} target="_blank" rel="noopener noreferrer">
                          LC <ExternalLink className="h-3 w-3" />
                        </a>
                      </Button>
                    )}
                    {ncUrl && (
                      <Button variant="ghost" size="sm" asChild className="h-7 px-2 text-xs">
                        <a href={ncUrl} target="_blank" rel="noopener noreferrer">
                          NC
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

      {/* Problem Detail Modal */}
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        {editing && (
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                {editing.title}
                <DifficultyBadge difficulty={editing.difficulty} />
              </DialogTitle>
              <DialogDescription>
                {editing.topic} · Problem #{editing.problemOrder} in topic
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {safeExternalUrl(editing.leetcodeUrl) && (
                  <Button variant="outline" size="sm" asChild>
                    <a
                      href={safeExternalUrl(editing.leetcodeUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open LeetCode <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                )}
                {safeExternalUrl(editing.neetcodeUrl) && (
                  <Button variant="outline" size="sm" asChild>
                    <a
                      href={safeExternalUrl(editing.neetcodeUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      NeetCode Solution <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                )}
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/visualizer?slug=${editing.slug}`}>
                    <PlaySquare className="h-3.5 w-3.5" /> Visualize
                  </Link>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="dsa-status">Status</Label>
                  <SelectNative
                    id="dsa-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as DSAStatus)}
                  >
                    {DSA_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s
                          .split("_")
                          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                          .join(" ")}
                      </option>
                    ))}
                  </SelectNative>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dsa-time">Time Spent (minutes)</Label>
                  <Input
                    id="dsa-time"
                    type="number"
                    min={0}
                    max={1440}
                    placeholder="e.g., 35"
                    value={editMinutes}
                    onChange={(e) => setEditMinutes(e.target.value)}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={editRevision}
                  onChange={(e) => setEditRevision(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary"
                />
                Flag for revision later
              </label>

              <div className="space-y-1.5">
                <Label htmlFor="dsa-notes">Personal Notes / Approach</Label>
                <Textarea
                  id="dsa-notes"
                  placeholder="Time & space complexity, intuition, edge cases, mistakes to avoid..."
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="min-h-[140px]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => saveProblemDetails("attempted")}
                  disabled={saving}
                >
                  Mark Attempted
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => saveProblemDetails("needs_revision")}
                  disabled={saving}
                >
                  Needs Revision
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => saveProblemDetails("solved")}
                  disabled={saving}
                >
                  Mark Solved
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Close
              </Button>
              <Button onClick={() => saveProblemDetails()} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
