"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { SelectNative } from "@/components/ui/progress";
import { DifficultyBadge } from "@/components/shared/badges";
import { CodeEditorPanel } from "@/components/visualizer/CodeEditorPanel";
import { ExecutionCanvas } from "@/components/visualizer/ExecutionCanvas";
import { StateInspectorPanel } from "@/components/visualizer/StateInspectorPanel";
import {
  executeInVisualizerSandbox,
  isRunnableLanguage,
} from "@/lib/visualizer/shared/execution-manager";
import { getTemplateForProblemLanguage } from "@/lib/visualizer/shared/language-presets";
import type { TraceResult } from "@/lib/visualizer/types";
import type { ProblemWithProgress } from "@/services/dsa.service";
import type { VisualizerSolutionDTO } from "@/services/visualizer.service";
import type { VisualizerLanguage } from "@/lib/models/VisualizerSolution";

const SPEEDS = [0.5, 1, 2, 4] as const;
const LANGUAGES: Array<{ value: VisualizerLanguage; label: string }> = [
  { value: "javascript", label: "JavaScript (Sandboxed Worker)" },
  { value: "python", label: "Python (Pyodide WASM Worker)" },
  { value: "c", label: "C (Sandboxed Pointer VM)" },
  { value: "typescript", label: "TypeScript (Saved only)" },
  { value: "cpp", label: "C++ (Saved only)" },
  { value: "java", label: "Java (Saved only)" },
];

const ERROR_TYPE_LABELS: Record<string, string> = {
  compile: "Compilation Error",
  syntax: "Syntax Error",
  runtime: "Runtime Error",
  timeout: "Timeout Error",
  step_limit: "Step Limit Reached",
  unsupported: "Unsupported Language Construct",
  security: "Security Block",
  input: "Input Error",
};

export function VisualizerClient({
  problems,
  initialSolutions,
  initialSlug,
}: {
  problems: ProblemWithProgress[];
  initialSolutions: VisualizerSolutionDTO[];
  initialSlug?: string;
}) {
  const defaultProblem = useMemo(() => {
    if (initialSlug) {
      const match = problems.find((p) => p.slug === initialSlug.toLowerCase());
      if (match) return match;
    }
    return (
      problems.find((p) => p.slug === "contains-duplicate") ?? problems[0]
    );
  }, [problems, initialSlug]);

  const [solutions, setSolutions] =
    useState<VisualizerSolutionDTO[]>(initialSolutions);
  const [selectedProblemId, setSelectedProblemId] = useState(
    defaultProblem?.id ?? ""
  );
  const [selectedSolutionId, setSelectedSolutionId] = useState<string>("preset");

  const selectedProblem = useMemo(
    () => problems.find((p) => p.id === selectedProblemId) ?? defaultProblem,
    [problems, selectedProblemId, defaultProblem]
  );

  const [language, setLanguage] = useState<VisualizerLanguage>("javascript");

  const preset = useMemo(
    () =>
      selectedProblem
        ? getTemplateForProblemLanguage(
            selectedProblem.slug,
            language,
            selectedProblem.title
          )
        : null,
    [selectedProblem, language]
  );

  const problemSolutions = useMemo(
    () => solutions.filter((s) => s.problemId === selectedProblemId),
    [solutions, selectedProblemId]
  );

  // Editor state
  const [solutionTitle, setSolutionTitle] = useState(preset?.title ?? "Solution 1");
  const [code, setCode] = useState(preset?.code ?? "");
  const [inputText, setInputText] = useState(preset?.examples[0]?.input ?? "[1, 2, 3, 1]");
  const [editorMode, setEditorMode] = useState<"edit" | "trace">("edit");
  const [showInspector, setShowInspector] = useState(true);
  const [saving, setSaving] = useState(false);

  // Trace & playback state
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [trace, setTrace] = useState<TraceResult | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  const loadProblemContext = useCallback(
    (
      problem: ProblemWithProgress,
      nextSolutions: VisualizerSolutionDTO[],
      preferredLang: VisualizerLanguage = "javascript"
    ) => {
      setPlaying(false);
      setTrace(null);
      setStepIndex(0);
      setEditorMode("edit");
      setRunStatus(null);

      const saved = nextSolutions.filter((s) => s.problemId === problem.id);
      const savedForLang = saved.filter((s) => s.language === preferredLang);
      const p = getTemplateForProblemLanguage(problem.slug, preferredLang, problem.title);

      if (savedForLang.length > 0) {
        const chosen = savedForLang.find((s) => s.isDefault) ?? savedForLang[0];
        setSelectedSolutionId(chosen.id);
        setSolutionTitle(chosen.title);
        setLanguage(chosen.language);
        setCode(chosen.code);
        setInputText(chosen.customInput || p.examples[0]?.input || "[1, 2, 3]");
      } else {
        setSelectedSolutionId("preset");
        setSolutionTitle(p.title);
        setLanguage(preferredLang);
        setCode(p.code);
        setInputText(p.examples[0]?.input || "[1, 2, 3]");
      }
    },
    []
  );

  function handleLanguageSwitch(nextLang: VisualizerLanguage) {
    if (nextLang === language) return;
    setPlaying(false);
    setTrace(null);
    setStepIndex(0);
    setEditorMode("edit");
    setRunStatus(null);
    setLanguage(nextLang);

    if (!selectedProblem) return;
    const savedForLang = problemSolutions.filter((s) => s.language === nextLang);
    const tmpl = getTemplateForProblemLanguage(
      selectedProblem.slug,
      nextLang,
      selectedProblem.title
    );

    if (savedForLang.length > 0) {
      const chosen = savedForLang.find((s) => s.isDefault) ?? savedForLang[0];
      setSelectedSolutionId(chosen.id);
      setSolutionTitle(chosen.title);
      setCode(chosen.code);
      if (chosen.customInput) setInputText(chosen.customInput);
    } else {
      setSelectedSolutionId("preset");
      setSolutionTitle(tmpl.title);
      setCode(tmpl.code);
      if (!inputText.trim() && tmpl.examples[0]?.input) {
        setInputText(tmpl.examples[0].input);
      }
    }
  }

  function handleProblemChange(nextId: string) {
    setSelectedProblemId(nextId);
    const problem = problems.find((p) => p.id === nextId);
    if (problem) loadProblemContext(problem, solutions, language);
  }

  function handleSolutionChange(nextSolId: string) {
    setSelectedSolutionId(nextSolId);
    setPlaying(false);
    setTrace(null);
    setStepIndex(0);
    setEditorMode("edit");

    if (nextSolId === "preset" && preset) {
      setSolutionTitle(preset.title);
      setCode(preset.code);
      setInputText(preset.examples[0]?.input || "[1, 2, 3]");
      return;
    }

    const found = problemSolutions.find((s) => s.id === nextSolId);
    if (found) {
      setSolutionTitle(found.title);
      setLanguage(found.language);
      setCode(found.code);
      setInputText(found.customInput || preset?.examples[0]?.input || "");
    }
  }

  function handleNewSolution() {
    setSelectedSolutionId("new");
    setSolutionTitle(`${language.toUpperCase()} Solution ${problemSolutions.length + 1}`);
    setCode(preset?.code || "function solve(nums) {\n  return nums;\n}");
    setPlaying(false);
    setTrace(null);
    setEditorMode("edit");
  }

  async function handleSaveSolution(saveAsNew = false) {
    if (!selectedProblem) return;
    if (!solutionTitle.trim()) {
      toast.error("Enter a solution title first");
      return;
    }
    setSaving(true);
    try {
      const isUpdate =
        !saveAsNew &&
        selectedSolutionId !== "preset" &&
        selectedSolutionId !== "new";

      const res = await fetch(
        isUpdate
          ? `/api/visualizer/solutions/${selectedSolutionId}`
          : "/api/visualizer/solutions",
        {
          method: isUpdate ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            problemId: selectedProblem.id,
            title: solutionTitle.trim(),
            language,
            code,
            customInput: inputText,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Save failed");

      const saved: VisualizerSolutionDTO = json.data.solution;
      setSolutions((prev) =>
        isUpdate
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev]
      );
      setSelectedSolutionId(saved.id);
      toast.success(isUpdate ? "Solution updated" : "Solution saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save solution");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSolution() {
    if (selectedSolutionId === "preset" || selectedSolutionId === "new") return;
    if (!window.confirm(`Delete saved solution "${solutionTitle}"?`)) return;

    try {
      const res = await fetch(`/api/visualizer/solutions/${selectedSolutionId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Delete failed");

      const remaining = solutions.filter((s) => s.id !== selectedSolutionId);
      setSolutions(remaining);
      if (selectedProblem) loadProblemContext(selectedProblem, remaining);
      toast.success("Solution deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete solution");
    }
  }

  async function handleRun() {
    if (!isRunnableLanguage(language)) {
      toast.error(
        `Execution for "${language}" is not supported yet. Switch to JavaScript, Python, or C to run & trace.`
      );
      return;
    }

    setPlaying(false);
    setRunning(true);
    setRunStatus(null);
    try {
      const result = await executeInVisualizerSandbox({
        language,
        code,
        rawInput: inputText,
        problemSlug: selectedProblem?.slug,
        preferredEntry: preset?.entryFunction,
        onStatus: setRunStatus,
      });
      setTrace(result);
      setStepIndex(0);
      if (result.steps.length > 0) {
        setEditorMode("trace");
      }
      if (!result.ok && result.error) {
        toast.error(result.error);
      } else {
        toast.success(
          `Traced ${result.steps.length} ${language.toUpperCase()} steps in ${result.durationMs}ms`
        );
      }
    } finally {
      setRunning(false);
      setRunStatus(null);
    }
  }

  // Playback timer
  useEffect(() => {
    if (!playing || !trace || trace.steps.length === 0) return;
    const delayMs = Math.round(700 / speed);
    const id = window.setInterval(() => {
      setStepIndex((curr) => {
        if (curr >= trace.steps.length - 1) {
          setPlaying(false);
          return curr;
        }
        return curr + 1;
      });
    }, delayMs);
    return () => window.clearInterval(id);
  }, [playing, speed, trace]);

  const activeStep = trace?.steps[stepIndex] ?? null;
  const previousStep = stepIndex > 0 ? trace?.steps[stepIndex - 1] ?? null : null;
  const nextStep =
    trace && stepIndex < trace.steps.length - 1
      ? trace.steps[stepIndex + 1] ?? null
      : null;
  const totalSteps = trace?.steps.length ?? 0;
  const explainCacheKeyPrefix = `${selectedProblemId}|${selectedSolutionId}|${code.length}|${inputText}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Code Visualizer
          </h1>
          <p className="text-sm text-muted-foreground">
            Paste standard LeetCode solutions in JavaScript, Python, or C, pick a test case, and step through real isolated execution traces.
          </p>
        </div>
        <Badge variant="success" className="gap-1.5 py-1 px-2.5 self-start sm:self-auto">
          <ShieldCheck className="h-3.5 w-3.5" />
          Sandboxed Worker · Zero Server Execution
        </Badge>
      </div>

      {/* Problem & Solution Controls */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="viz-problem">NeetCode 150 Problem</Label>
              <SelectNative
                id="viz-problem"
                value={selectedProblemId}
                onChange={(e) => handleProblemChange(e.target.value)}
              >
                {problems.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.globalOrder} {p.title} ({p.difficulty})
                  </option>
                ))}
              </SelectNative>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="viz-solution">Saved Solution</Label>
              <div className="flex gap-1.5">
                <SelectNative
                  id="viz-solution"
                  value={selectedSolutionId}
                  onChange={(e) => handleSolutionChange(e.target.value)}
                >
                  <option value="preset">Starter Preset</option>
                  {selectedSolutionId === "new" && (
                    <option value="new">New Unsaved Solution</option>
                  )}
                  {problemSolutions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.language})
                    </option>
                  ))}
                </SelectNative>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleNewSolution}
                  title="New solution for this problem"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="viz-lang">Language</Label>
                <SelectNative
                  id="viz-lang"
                  value={language}
                  onChange={(e) =>
                    handleLanguageSwitch(e.target.value as VisualizerLanguage)
                  }
                >
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </SelectNative>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between pt-1">
            <div className="flex-1 max-w-md space-y-1.5">
              <Label htmlFor="viz-sol-title">Solution Title</Label>
              <Input
                id="viz-sol-title"
                value={solutionTitle}
                onChange={(e) => setSolutionTitle(e.target.value)}
                placeholder="e.g., HashSet O(n)"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedProblem && (
                <DifficultyBadge difficulty={selectedProblem.difficulty} />
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleSaveSolution(false)}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save
              </Button>
              {selectedSolutionId !== "preset" &&
                selectedSolutionId !== "new" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleDeleteSolution}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                )}
              <Button onClick={handleRun} disabled={running} size="sm">
                {running ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Run &amp; Trace
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Example Test Cases + Custom Input */}
      <Card>
        <CardContent className="p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="viz-input">Input Arguments (JSON)</Label>
            {preset && preset.examples.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {preset.examples.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => setInputText(ex.input)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                      inputText === ex.input
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                    title={
                      ex.expected ? `Expected: ${ex.expected}` : ex.input
                    }
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Input
            id="viz-input"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            className="font-mono text-xs"
            placeholder="e.g., [1, 2, 3, 1] or [[2, 7, 11, 15], 9]"
          />
        </CardContent>
      </Card>

      {/* Execution Status */}
      {running && runStatus && (
        <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/8 px-4 py-2.5 text-xs text-primary">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>{runStatus}</span>
        </div>
      )}

      {/* Error Banner */}
      {trace && !trace.ok && trace.error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              {ERROR_TYPE_LABELS[trace.errorType || ""] || "Execution Error"}
            </p>
            <p className="font-mono">{trace.error}</p>
          </div>
        </div>
      )}

      {/* Playback Controls Bar — stays pinned cleanly on desktop when scrolling lower panels */}
      {trace && totalSteps > 0 && (
        <Card className="lg:sticky lg:top-2 lg:z-20 bg-card/95 backdrop-blur-sm shadow-sm">
          <CardContent className="p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => {
                    setPlaying(false);
                    setStepIndex(0);
                  }}
                  title="Reset to step 1"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => {
                    setPlaying(false);
                    setStepIndex((s) => Math.max(0, s - 1));
                  }}
                  disabled={stepIndex <= 0}
                  title="Previous step"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  className="h-8 px-3"
                  onClick={() => {
                    if (stepIndex >= totalSteps - 1) setStepIndex(0);
                    setPlaying((p) => !p);
                  }}
                >
                  {playing ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" /> Play
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => {
                    setPlaying(false);
                    setStepIndex((s) => Math.min(totalSteps - 1, s + 1));
                  }}
                  disabled={stepIndex >= totalSteps - 1}
                  title="Next step"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium tabular-nums">
                  Step{" "}
                  <span className="text-primary font-semibold">
                    {stepIndex + 1}
                  </span>{" "}
                  / {totalSteps}
                </span>
                <div className="flex items-center gap-0.5 rounded-md border border-border p-0.5">
                  {SPEEDS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={cn(
                        "rounded px-2 py-0.5 text-[11px] font-medium tabular-nums cursor-pointer",
                        speed === sp
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(0, totalSteps - 1)}
              value={stepIndex}
              onChange={(e) => {
                setPlaying(false);
                setStepIndex(Number(e.target.value));
              }}
              aria-label="Execution timeline"
              className="w-full accent-primary cursor-pointer"
            />
          </CardContent>
        </Card>
      )}

      {/* Dedicated Interactive Execution Canvas */}
      <ExecutionCanvas
        trace={trace}
        activeStep={activeStep}
        previousStep={previousStep}
      />

      {/* Split Workspace: Synchronized Code Editor + Collapsible State Inspector & AI Explain */}
      <div className="space-y-2">
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setShowInspector((v) => !v)}
            aria-expanded={showInspector}
            data-testid="visualizer-inspector-toggle"
          >
            {showInspector ? "Hide Inspector" : "Show Inspector"}
          </Button>
        </div>

        <div
          className={cn(
            "grid grid-cols-1 gap-4",
            showInspector && "lg:grid-cols-2"
          )}
        >
          <CodeEditorPanel
            code={code}
            onChange={(next) => {
              setCode(next);
              if (editorMode === "trace") setEditorMode("edit");
            }}
            mode={editorMode}
            onModeChange={setEditorMode}
            activeStep={activeStep}
            executable={isRunnableLanguage(language)}
          />

          {showInspector && (
            <StateInspectorPanel
              problemTitle={selectedProblem?.title || "Algorithm"}
              language={language}
              code={code}
              trace={trace}
              activeStep={activeStep}
              previousStep={previousStep}
              nextStep={nextStep}
              cacheKeyPrefix={explainCacheKeyPrefix}
            />
          )}
        </div>
      </div>
    </div>
  );
}
