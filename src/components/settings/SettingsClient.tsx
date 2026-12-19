"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Loader2,
  Plus,
  Save,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { SelectNative } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { PRIORITIES, type Priority } from "@/lib/constants";

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Singapore",
  "Asia/Tokyo",
];

interface SettingsProps {
  initialSettings: {
    dailyDsaTarget: number;
    timezone: string;
    theme: "light" | "dark" | "system";
    autoScheduleDsa: boolean;
    topicOrder: string[];
    taskCategories: string[];
    defaultPriority: Priority;
    autoGenerateRecurring: boolean;
  };
}

export function SettingsClient({ initialSettings }: SettingsProps) {
  const { setTheme } = useTheme();
  const [dailyDsaTarget, setDailyDsaTarget] = useState(
    initialSettings.dailyDsaTarget
  );
  const [timezone, setTimezone] = useState(initialSettings.timezone);
  const [themePref, setThemePref] = useState(initialSettings.theme);
  const [autoScheduleDsa, setAutoScheduleDsa] = useState(
    initialSettings.autoScheduleDsa
  );
  const [autoGenerateRecurring, setAutoGenerateRecurring] = useState(
    initialSettings.autoGenerateRecurring
  );
  const [defaultPriority, setDefaultPriority] = useState<Priority>(
    initialSettings.defaultPriority
  );
  const [topicOrder, setTopicOrder] = useState(initialSettings.topicOrder);
  const [categories, setCategories] = useState(initialSettings.taskCategories);
  const [newCategory, setNewCategory] = useState("");
  const [saving, setSaving] = useState(false);

  // DSA Import
  const [importJson, setImportJson] = useState("");
  const [importing, setImporting] = useState(false);

  function moveTopic(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= topicOrder.length) return;
    const copy = [...topicOrder];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    setTopicOrder(copy);
  }

  function addCategory() {
    const trimmed = newCategory.trim();
    if (!trimmed || categories.includes(trimmed)) return;
    setCategories([...categories, trimmed]);
    setNewCategory("");
  }

  function removeCategory(cat: string) {
    if (categories.length <= 1) return;
    setCategories(categories.filter((c) => c !== cat));
  }

  async function saveSettings() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dailyDsaTarget: Number(dailyDsaTarget),
          timezone,
          theme: themePref,
          autoScheduleDsa,
          autoGenerateRecurring,
          defaultPriority,
          topicOrder,
          taskCategories: categories,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Save failed");
      setTheme(themePref);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleImport() {
    if (!importJson.trim()) {
      toast.error("Paste JSON problem records first");
      return;
    }
    setImporting(true);
    try {
      const parsed = JSON.parse(importJson);
      const res = await fetch("/api/dsa/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          Array.isArray(parsed) ? { problems: parsed } : parsed
        ),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Import failed");
      toast.success(
        `Imported ${json.data.imported} new, updated ${json.data.updated} (${json.data.total} total)`
      );
      setImportJson("");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Invalid JSON or import failed"
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Customize your DSA schedule, timezone, categories, and data exports.
          </p>
        </div>
        <Button onClick={saveSettings} disabled={saving}>
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Settings
        </Button>
      </div>

      {/* General & Scheduling */}
      <Card>
        <CardHeader>
          <CardTitle>Scheduling &amp; Preferences</CardTitle>
          <CardDescription>
            Raising your daily DSA target safely tops up today&apos;s plan without duplicating or removing existing problems.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="s-target">Daily DSA Target</Label>
              <Input
                id="s-target"
                type="number"
                min={1}
                max={15}
                value={dailyDsaTarget}
                onChange={(e) => setDailyDsaTarget(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="s-tz">Timezone</Label>
              <SelectNative
                id="s-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </SelectNative>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="s-theme">Theme</Label>
              <SelectNative
                id="s-theme"
                value={themePref}
                onChange={(e) =>
                  setThemePref(e.target.value as "light" | "dark" | "system")
                }
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </SelectNative>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="s-prio">Default Task Priority</Label>
              <SelectNative
                id="s-prio"
                value={defaultPriority}
                onChange={(e) =>
                  setDefaultPriority(e.target.value as Priority)
                }
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </SelectNative>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border p-3.5">
            <div>
              <p className="text-sm font-medium">Automatic DSA Scheduling</p>
              <p className="text-xs text-muted-foreground">
                Automatically assign the next unsolved questions from your active topic each day.
              </p>
            </div>
            <Switch
              checked={autoScheduleDsa}
              onCheckedChange={setAutoScheduleDsa}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border p-3.5">
            <div>
              <p className="text-sm font-medium">Auto-Generate Recurring Tasks</p>
              <p className="text-xs text-muted-foreground">
                Create independent daily occurrences automatically when viewing Today or Tasks.
              </p>
            </div>
            <Switch
              checked={autoGenerateRecurring}
              onCheckedChange={setAutoGenerateRecurring}
            />
          </div>
        </CardContent>
      </Card>

      {/* Task Categories */}
      <Card>
        <CardHeader>
          <CardTitle>Task Categories</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <span
                key={cat}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-medium"
              >
                {cat}
                <button
                  type="button"
                  onClick={() => removeCategory(cat)}
                  className="text-muted-foreground hover:text-destructive cursor-pointer"
                  aria-label={`Remove ${cat}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Add custom category..."
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCategory();
                }
              }}
            />
            <Button type="button" variant="outline" onClick={addCategory}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* NeetCode Topic Order */}
      <Card>
        <CardHeader>
          <CardTitle>NeetCode 150 Topic Order</CardTitle>
          <CardDescription>
            Reorder topics if you prefer a custom progression sequence. Click Save Settings when done.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-lg border border-border">
            {topicOrder.map((topic, idx) => (
              <div
                key={topic}
                className="flex items-center justify-between px-3 py-2 text-sm bg-card"
              >
                <span>
                  <span className="mr-2 text-xs text-muted-foreground tabular-nums">
                    {idx + 1}.
                  </span>
                  {topic}
                </span>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => moveTopic(idx, -1)}
                    disabled={idx === 0}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => moveTopic(idx, 1)}
                    disabled={idx === topicOrder.length - 1}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Data Export */}
      <Card>
        <CardHeader>
          <CardTitle>Data Export</CardTitle>
          <CardDescription>
            Download a complete snapshot of your DSA progress, courses, lessons, and tasks.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" asChild>
            <a href="/api/export?format=json" download>
              <Download className="h-4 w-4" /> Export JSON
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href="/api/export?format=csv" download>
              <Download className="h-4 w-4" /> Export CSV
            </a>
          </Button>
        </CardContent>
      </Card>

      {/* DSA Dataset Import */}
      <Card>
        <CardHeader>
          <CardTitle>Import DSA Problems (JSON)</CardTitle>
          <CardDescription>
            Add or update problems in your DSA library using a JSON array of objects with title, topic, difficulty, and leetcodeUrl.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder='[{"title":"Two Sum","topic":"Arrays & Hashing","difficulty":"Easy","leetcodeUrl":"https://leetcode.com/problems/two-sum/"}]'
            className="min-h-[100px] font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={handleImport}
            disabled={importing}
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            Import Dataset
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
