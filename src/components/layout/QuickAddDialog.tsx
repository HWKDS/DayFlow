"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { SelectNative } from "@/components/ui/progress";
import {
  DEFAULT_TASK_CATEGORIES,
  PRIORITIES,
  type Priority,
  type RecurrenceType,
} from "@/lib/constants";

export function QuickAddDialog({
  open,
  onOpenChange,
  categories = [...DEFAULT_TASK_CATEGORIES],
  defaultPriority = "medium",
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories?: string[];
  defaultPriority?: Priority;
  onCreated?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(categories[0] || "Personal");
  const [priority, setPriority] = useState<Priority>(defaultPriority);
  const [dueDate, setDueDate] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState("30");
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("none");
  const [interval, setInterval] = useState("1");
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setTitle("");
    setDescription("");
    setCategory(categories[0] || "Personal");
    setPriority(defaultPriority);
    setDueDate("");
    setEstimatedMinutes("30");
    setRecurrenceType("none");
    setInterval("1");
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter a task title");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          dueDate: dueDate || null,
          estimatedMinutes: Number(estimatedMinutes) || 30,
          recurrence: {
            type: recurrenceType,
            interval: Math.max(1, Number(interval) || 1),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Could not create task");
      }
      toast.success("Task added to DAYFLOW");
      reset();
      onOpenChange(false);
      onCreated?.();
      window.dispatchEvent(new CustomEvent("dayflow:data-changed"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add task");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-primary" />
            Quick Add Task
          </DialogTitle>
          <DialogDescription>
            Add a task, assignment, internship application, or recurring habit from anywhere.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="qa-title">Title *</Label>
            <Input
              id="qa-title"
              placeholder="e.g., Apply to SWE Internship at Stripe"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qa-desc">Description</Label>
            <Textarea
              id="qa-desc"
              placeholder="Optional notes, links, or checklist details"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-[64px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="qa-cat">Category</Label>
              <SelectNative
                id="qa-cat"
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
              <Label htmlFor="qa-priority">Priority</Label>
              <SelectNative
                id="qa-priority"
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
              <Label htmlFor="qa-due">Due Date</Label>
              <Input
                id="qa-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qa-duration">Est. Minutes</Label>
              <Input
                id="qa-duration"
                type="number"
                min={1}
                max={1440}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="qa-recur">Recurrence</Label>
              <SelectNative
                id="qa-recur"
                value={recurrenceType}
                onChange={(e) =>
                  setRecurrenceType(e.target.value as RecurrenceType)
                }
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="custom">Custom interval</option>
              </SelectNative>
            </div>
            {recurrenceType !== "none" && (
              <div className="space-y-1.5">
                <Label htmlFor="qa-interval">
                  Every N {recurrenceType === "weekly" ? "week(s)" : "day(s)"}
                </Label>
                <Input
                  id="qa-interval"
                  type="number"
                  min={1}
                  max={365}
                  value={interval}
                  onChange={(e) => setInterval(e.target.value)}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Add Task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
