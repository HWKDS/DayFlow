"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  DownloadCloud,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { cn, safeExternalUrl } from "@/lib/utils";
import { COURSE_PLATFORMS, type CoursePlatform } from "@/lib/constants";
import { formatDurationSeconds } from "@/lib/course-importer/duration";
import {
  createAllCollapsedMap,
  createAllExpandedMap,
  EXTENSION_DOCS_URL,
  getModuleDurationSeconds,
  toggleModuleExpanded,
} from "@/lib/course-importer/preview-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { SelectNative } from "@/components/ui/progress";
import type { ExtractedCourse } from "@/lib/course-importer/types";
import type { CourseDTO } from "@/services/course.service";

interface DuplicateInfo {
  id: string;
  title: string;
  totalLessons: number;
}

export function ImportCourseDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (course: CourseDTO) => void;
}) {
  const [mode, setMode] = useState<"url" | "extension" | "syllabus">("url");
  const [url, setUrl] = useState("");
  const [extensionJson, setExtensionJson] = useState("");
  const [syllabusText, setSyllabusText] = useState("");
  const [syllabusTitle, setSyllabusTitle] = useState("");
  const [syllabusInstructor, setSyllabusInstructor] = useState("");
  const [syllabusPlatform, setSyllabusPlatform] = useState<CoursePlatform>("Udemy");

  const [extracting, setExtracting] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ExtractedCourse | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editInstructor, setEditInstructor] = useState("");
  const [duplicate, setDuplicate] = useState<DuplicateInfo | null>(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [confirming, setConfirming] = useState(false);

  const resetAll = () => {
    setMode("url");
    setUrl("");
    setExtensionJson("");
    setSyllabusText("");
    setSyllabusTitle("");
    setSyllabusInstructor("");
    setSyllabusPlatform("Udemy");
    setError(null);
    setPreview(null);
    setDuplicate(null);
    setAllowDuplicate(false);
    setConfirmIncomplete(false);
    setProgressMsg("");
    setExpandedModules({});
  };

  const getModuleKey = (mod: ExtractedCourse["modules"][number], idx: number) =>
    `${mod.order ?? idx}:${mod.title}`;

  async function handleExtract(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPreview(null);
    setDuplicate(null);
    setAllowDuplicate(false);
    setConfirmIncomplete(false);

    if (mode === "url" && !url.trim()) {
      setError("Please paste a course URL.");
      return;
    }
    if (mode === "extension" && !extensionJson.trim()) {
      setError("Please paste the JSON copied from the DAYFLOW Course Helper Chrome extension.");
      return;
    }
    if (mode === "syllabus" && !syllabusText.trim()) {
      setError("Please paste the course syllabus text.");
      return;
    }

    setExtracting(true);
    setProgressMsg(
      mode === "url"
        ? "Validating URL & fetching publicly accessible curriculum..."
        : mode === "extension"
          ? "Validating Chrome extension curriculum snapshot..."
          : "Parsing modules, lessons, and durations..."
    );

    try {
      const res = await fetch("/api/courses/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "url"
            ? { url: url.trim() }
            : mode === "extension"
              ? { extensionJson }
              : {
                  url: url.trim(),
                  syllabusText,
                  title: syllabusTitle.trim(),
                  instructor: syllabusInstructor.trim(),
                  platform: syllabusPlatform,
                }
        ),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not extract course curriculum.");
        if (json.allowSyllabusFallback) {
          setMode("syllabus");
          if (!syllabusTitle && url.includes("/course/")) {
            const slug = url.match(/\/course\/([^/?#]+)/)?.[1] || "";
            if (slug) {
              setSyllabusTitle(
                slug
                  .split("-")
                  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                  .join(" ")
              );
            }
          }
        }
        return;
      }

      const extracted = json.data.course as ExtractedCourse;
      setPreview(extracted);
      setEditTitle(extracted.title);
      setEditInstructor(extracted.instructor);
      setDuplicate(json.data.duplicate ?? null);
      // Expand all modules initially so users can inspect every section right away.
      setExpandedModules(
        createAllExpandedMap(extracted.modules.map((m, i) => getModuleKey(m, i)))
      );
    } catch {
      setError("Network error while extracting course information.");
    } finally {
      setExtracting(false);
      setProgressMsg("");
    }
  }

  async function handleConfirmImport() {
    if (!preview) return;
    if (!editTitle.trim()) {
      toast.error("Course title cannot be empty.");
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch("/api/courses/import/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: preview.platform,
          sourceUrl: preview.sourceUrl,
          title: editTitle.trim(),
          description: preview.description,
          instructor: editInstructor.trim(),
          thumbnailUrl: preview.thumbnailUrl,
          priority: "medium",
          allowDuplicate,
          modules: preview.modules,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to save imported course.");
      }

      toast.success(
        `Imported "${json.data.course.title}" (${json.data.course.modules.length} modules, ${json.data.course.totalLessons} lessons)`
      );
      onImported(json.data.course as CourseDTO);
      resetAll();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import course");
    } finally {
      setConfirming(false);
    }
  }

  const thumbUrl = safeExternalUrl(preview?.thumbnailUrl);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) resetAll();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DownloadCloud className="h-5 w-5 text-primary" />
            Import Course
          </DialogTitle>
          <DialogDescription>
            Paste a public Udemy course URL, YouTube playlist URL, or structured course page to automatically extract modules, lessons, and durations.
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          <form onSubmit={handleExtract} className="space-y-4">
            <div className="flex gap-1 rounded-lg border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("url");
                  setError(null);
                }}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer",
                  mode === "url"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Link2 className="h-3.5 w-3.5" /> From URL
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("extension");
                  setError(null);
                }}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer",
                  mode === "extension"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Code2 className="h-3.5 w-3.5" /> Extension JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("syllabus");
                  setError(null);
                }}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer",
                  mode === "syllabus"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <FileText className="h-3.5 w-3.5" /> Paste Syllabus
              </button>
            </div>

            {mode === "url" ? (
              <div className="space-y-2">
                <Label htmlFor="imp-url">Course or Playlist URL</Label>
                <Input
                  id="imp-url"
                  type="url"
                  placeholder="https://www.udemy.com/course/the-complete-javascript-course/"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  required
                  autoFocus
                />
                <p className="text-[11px] text-muted-foreground">
                  Supports Udemy public course pages, YouTube playlists (via server-side{" "}
                  <code className="font-mono">YOUTUBE_API_KEY</code>), and public sites exposing Course JSON-LD. If Udemy blocks server fetch (HTTP 403), use <strong>Extension JSON</strong> or <strong>Paste Syllabus</strong>.
                </p>
              </div>
            ) : mode === "extension" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="imp-ext-json">DAYFLOW Chrome Extension JSON</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    asChild
                    className="h-7 gap-1.5 px-2.5 text-xs"
                  >
                    <a
                      href={EXTENSION_DOCS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="extension-docs-link"
                    >
                      See Documentation
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </Button>
                </div>
                <Textarea
                  id="imp-ext-json"
                  value={extensionJson}
                  onChange={(e) => setExtensionJson(e.target.value)}
                  className="min-h-[160px] font-mono text-xs"
                  placeholder='{"platform":"Udemy","title":"...","modules":[...]}'
                  autoFocus
                />
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Install <code className="font-mono">extension/dayflow-course-importer</code> in Chrome (<code className="font-mono">chrome://extensions</code> → Developer mode → Load unpacked), expand all sections on Udemy, click <strong>Extract Visible Curriculum → Copy JSON</strong>, and paste it here. Need help? Click <strong>See Documentation</strong> above.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="imp-s-title">Course Title</Label>
                    <Input
                      id="imp-s-title"
                      placeholder="e.g., The Complete JavaScript Course"
                      value={syllabusTitle}
                      onChange={(e) => setSyllabusTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="imp-s-plat">Platform</Label>
                    <SelectNative
                      id="imp-s-plat"
                      value={syllabusPlatform}
                      onChange={(e) =>
                        setSyllabusPlatform(e.target.value as CoursePlatform)
                      }
                    >
                      {COURSE_PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </SelectNative>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="imp-s-inst">Instructor (optional)</Label>
                    <Input
                      id="imp-s-inst"
                      placeholder="Optional"
                      value={syllabusInstructor}
                      onChange={(e) => setSyllabusInstructor(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="imp-s-url">Source URL (optional)</Label>
                    <Input
                      id="imp-s-url"
                      type="url"
                      placeholder="https://..."
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="imp-s-text">Paste Course Curriculum / Syllabus</Label>
                  <Textarea
                    id="imp-s-text"
                    value={syllabusText}
                    onChange={(e) => setSyllabusText(e.target.value)}
                    className="min-h-[160px] font-mono text-xs"
                    placeholder={`Section 1: JavaScript Fundamentals\nIntroduction\n05:25\nHello World\n00:42\nSection 2: Variables and Data Types\nValues and Variables — 16:05`}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Tip: On a blocked Udemy page, expand all sections, copy the visible curriculum text, and paste it here. All sections, lessons, and durations are parsed deterministically.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {extracting && progressMsg && (
              <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-accent/50 px-3.5 py-2.5 text-xs text-accent-foreground">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>{progressMsg}</span>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={extracting}>
                {extracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Extracting...
                  </>
                ) : (
                  <>
                    <DownloadCloud className="h-4 w-4" />
                    Import Course
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Extracted Summary */}
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/25 p-4 sm:flex-row">
              {thumbUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbUrl}
                  alt={preview.title}
                  className="h-24 w-40 shrink-0 rounded-lg object-cover border border-border"
                />
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="info">{preview.platform}</Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {preview.extractionMethod.replace(/_/g, " ")}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    aria-label="Course title"
                    className="h-8 text-sm font-semibold"
                  />
                  <Input
                    value={editInstructor}
                    onChange={(e) => setEditInstructor(e.target.value)}
                    placeholder="Instructor"
                    aria-label="Instructor"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1">
                  <div className="rounded-md border border-border bg-card px-2.5 py-1.5">
                    <p className="text-sm font-semibold tabular-nums">{preview.totalModules}</p>
                    <p className="text-[10px] text-muted-foreground">Modules</p>
                  </div>
                  <div className="rounded-md border border-border bg-card px-2.5 py-1.5">
                    <p className="text-sm font-semibold tabular-nums">{preview.totalLessons}</p>
                    <p className="text-[10px] text-muted-foreground">Lessons</p>
                  </div>
                  <div className="rounded-md border border-border bg-card px-2.5 py-1.5">
                    <p className="text-sm font-semibold tabular-nums">
                      {preview.totalLessons - preview.lessonsMissingDuration}/{preview.totalLessons}
                    </p>
                    <p className="text-[10px] text-muted-foreground">With duration</p>
                  </div>
                  <div className="rounded-md border border-border bg-card px-2.5 py-1.5">
                    <p className="text-sm font-semibold tabular-nums">
                      {preview.totalDurationSeconds > 0
                        ? formatDurationSeconds(preview.totalDurationSeconds)
                        : "—"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Total time</p>
                  </div>
                </div>
              </div>
            </div>

            {duplicate && (
              <div className="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    This course URL is already imported as{" "}
                    <strong>&ldquo;{duplicate.title}&rdquo;</strong> ({duplicate.totalLessons}{" "}
                    lessons).
                  </span>
                </div>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDuplicate}
                    onChange={(e) => setAllowDuplicate(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  Import a separate copy anyway
                </label>
              </div>
            )}

            {(preview.warnings.length > 0 || preview.lessonsMissingDuration > 0) && (
              <div className="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200 space-y-2">
                <div className="space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Incomplete details detected
                  </p>
                  {preview.warnings.map((w, i) => (
                    <p key={i} className="text-[11px]">• {w}</p>
                  ))}
                </div>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmIncomplete}
                    onChange={(e) => setConfirmIncomplete(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  I reviewed the missing details above and want to import this curriculum
                </label>
              </div>
            )}

            {/* Module List Header with Global Expand All / Collapse All Controls */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Modules &amp; Lessons ({preview.totalModules} modules, {preview.totalLessons} lessons)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2 text-[11px]"
                    data-testid="modules-expand-all"
                    onClick={() =>
                      setExpandedModules(
                        createAllExpandedMap(
                          preview.modules.map((m, i) => getModuleKey(m, i))
                        )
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
                    data-testid="modules-collapse-all"
                    onClick={() =>
                      setExpandedModules(
                        createAllCollapsedMap(
                          preview.modules.map((m, i) => getModuleKey(m, i))
                        )
                      )
                    }
                  >
                    <ChevronsDownUp className="h-3 w-3" />
                    Collapse All
                  </Button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-lg border border-border">
                {preview.modules.map((mod, mIdx) => {
                  const modKey = getModuleKey(mod, mIdx);
                  const expanded = expandedModules[modKey] ?? true;
                  const modDurationSeconds = getModuleDurationSeconds(mod);
                  const panelId = `import-module-panel-${mIdx}`;

                  return (
                    <div key={modKey}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={panelId}
                        onClick={() =>
                          setExpandedModules((prev) =>
                            toggleModuleExpanded(prev, modKey)
                          )
                        }
                        className="flex w-full items-center justify-between gap-2 bg-card px-3 py-2.5 text-left text-xs font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200",
                              !expanded && "-rotate-90"
                            )}
                          />
                          <span className="truncate">
                            {mIdx + 1}. {mod.title}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {modDurationSeconds > 0 && (
                            <span className="hidden sm:inline font-mono text-[10px] text-muted-foreground tabular-nums">
                              {formatDurationSeconds(modDurationSeconds)}
                            </span>
                          )}
                          <Badge variant="outline" className="tabular-nums text-[10px]">
                            {mod.lessons.length}{" "}
                            {mod.lessons.length === 1 ? "lesson" : "lessons"}
                          </Badge>
                        </span>
                      </button>

                      <div
                        id={panelId}
                        aria-hidden={!expanded}
                        className={cn(
                          "grid transition-[grid-template-rows] duration-200 ease-out",
                          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                        )}
                      >
                        <div className="overflow-hidden">
                          <div className="divide-y divide-border/60 bg-muted/20 px-4 sm:px-6 py-1">
                            {mod.lessons.map((l, lIdx) => (
                              <div
                                key={`${lIdx}-${l.title}`}
                                className="flex items-center justify-between gap-2 py-1.5 text-[11px]"
                              >
                                <span className="truncate text-foreground/90">
                                  {lIdx + 1}. {l.title}
                                </span>
                                <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                                  {l.durationSeconds
                                    ? formatDurationSeconds(l.durationSeconds)
                                    : "—"}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreview(null)}
                disabled={confirming}
              >
                Back
              </Button>
              <Button
                type="button"
                onClick={handleConfirmImport}
                disabled={
                  confirming ||
                  (Boolean(duplicate) && !allowDuplicate) ||
                  ((preview.warnings.length > 0 || preview.lessonsMissingDuration > 0) &&
                    !confirmIncomplete)
                }
              >
                {confirming ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving {preview.totalLessons} lessons...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Import Entire Course
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
