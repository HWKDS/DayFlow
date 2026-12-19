import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { createAppError, isValidObjectId } from "@/lib/api";
import {
  diffDateKeys,
  getDayOfWeek,
  getLocalDateKey,
} from "@/lib/date";
import { isMongoDuplicateKeyError } from "@/lib/utils";
import { Task, type ITask, type IRecurrenceRule } from "@/lib/models/Task";
import {
  TaskOccurrence,
  type ITaskOccurrence,
} from "@/lib/models/TaskOccurrence";
import { ActivityLog } from "@/lib/models/ActivityLog";
import { ensureUserSettings } from "@/services/bootstrap";
import type { Priority } from "@/lib/constants";

export interface TaskDTO {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: Priority;
  dueDate?: string;
  estimatedMinutes: number;
  recurrence: IRecurrenceRule;
  status: "active" | "completed" | "paused" | "archived";
  completedAt?: string;
  completedDate?: string;
  startDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface OccurrenceDTO {
  id: string;
  taskId: string;
  date: string;
  status: "pending" | "completed" | "skipped";
  completedAt?: string;
  timeSpentMinutes?: number;
  title: string;
  category: string;
  priority: Priority;
  estimatedMinutes: number;
  description?: string;
  recurrenceType?: string;
}

export function serializeTask(t: ITask): TaskDTO {
  return {
    id: t._id.toString(),
    title: t.title,
    description: t.description || "",
    category: t.category,
    priority: t.priority,
    dueDate: t.dueDate,
    estimatedMinutes: t.estimatedMinutes || 30,
    recurrence: t.recurrence || { type: "none", interval: 1 },
    status: t.status,
    completedAt: t.completedAt?.toISOString(),
    completedDate: t.completedDate,
    startDate: t.startDate,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export function serializeOccurrence(
  occ: ITaskOccurrence,
  task?: ITask | null
): OccurrenceDTO {
  return {
    id: occ._id.toString(),
    taskId: occ.taskId.toString(),
    date: occ.date,
    status: occ.status,
    completedAt: occ.completedAt?.toISOString(),
    timeSpentMinutes: occ.timeSpentMinutes,
    title: task?.title || occ.titleSnapshot,
    category: task?.category || occ.categorySnapshot,
    priority: (task?.priority || occ.prioritySnapshot || "medium") as Priority,
    estimatedMinutes: task?.estimatedMinutes || occ.estimatedMinutesSnapshot || 30,
    description: task?.description || "",
    recurrenceType: task?.recurrence?.type || "none",
  };
}

/**
 * Determines whether a recurring task should generate an occurrence on `dateKey`.
 */
export function doesTaskOccurOnDate(task: ITask, dateKey: string): boolean {
  if (task.recurrence?.type === "none") return false;
  if (task.status !== "active") return false;
  if (dateKey < task.startDate) return false;
  if (task.recurrence.endDate && dateKey > task.recurrence.endDate) return false;

  const daysDiff = diffDateKeys(dateKey, task.startDate);
  if (daysDiff < 0) return false;

  const interval = Math.max(1, task.recurrence.interval || 1);
  const dow = getDayOfWeek(dateKey);

  if (task.recurrence.type === "daily") {
    return daysDiff % interval === 0;
  }

  if (task.recurrence.type === "weekly") {
    const allowedDays =
      task.recurrence.daysOfWeek && task.recurrence.daysOfWeek.length > 0
        ? task.recurrence.daysOfWeek
        : [getDayOfWeek(task.startDate)];
    if (!allowedDays.includes(dow)) return false;
    const weeksDiff = Math.floor(daysDiff / 7);
    return weeksDiff % interval === 0;
  }

  if (task.recurrence.type === "custom") {
    if (task.recurrence.daysOfWeek && task.recurrence.daysOfWeek.length > 0) {
      return task.recurrence.daysOfWeek.includes(dow);
    }
    return daysDiff % interval === 0;
  }

  return false;
}

/**
 * Idempotently generates TaskOccurrence documents for all active recurring tasks
 * scheduled on `dateKey`. Uses the unique index { userId, taskId, date } to guarantee
 * zero duplicates and never overwrites historical completions.
 */
export async function ensureRecurringOccurrencesForDate(
  userId: string,
  dateKey: string
): Promise<OccurrenceDTO[]> {
  await connectDB();

  const recurringTasks = await Task.find({
    userId,
    status: "active",
    "recurrence.type": { $ne: "none" },
    startDate: { $lte: dateKey },
  }).lean<ITask[]>();

  for (const task of recurringTasks) {
    if (!doesTaskOccurOnDate(task, dateKey)) continue;

    const existing = await TaskOccurrence.findOne({
      userId,
      taskId: task._id,
      date: dateKey,
    })
      .select("_id")
      .lean();

    if (existing) continue;

    try {
      await TaskOccurrence.create({
        userId: new mongoose.Types.ObjectId(userId),
        taskId: task._id,
        date: dateKey,
        status: "pending",
        titleSnapshot: task.title,
        categorySnapshot: task.category,
        prioritySnapshot: task.priority,
        estimatedMinutesSnapshot: task.estimatedMinutes || 30,
      });
    } catch (err) {
      if (!isMongoDuplicateKeyError(err)) throw err;
    }
  }

  const occurrences = await TaskOccurrence.find({
    userId,
    date: dateKey,
  }).lean<ITaskOccurrence[]>();

  const taskIds = occurrences.map((o) => o.taskId);
  const tasks = await Task.find({ _id: { $in: taskIds } }).lean<ITask[]>();
  const taskMap = new Map(tasks.map((t) => [t._id.toString(), t]));

  return occurrences.map((occ) =>
    serializeOccurrence(occ, taskMap.get(occ.taskId.toString()))
  );
}

export async function listTasks(
  userId: string,
  filters?: {
    status?: string;
    category?: string;
    priority?: string;
    search?: string;
    recurringOnly?: boolean;
  }
): Promise<TaskDTO[]> {
  await connectDB();
  const query: Record<string, unknown> = { userId };

  if (filters?.status && filters.status !== "all") {
    query.status = filters.status;
  } else if (!filters?.status) {
    query.status = { $ne: "archived" };
  }

  if (filters?.category && filters.category !== "all") {
    query.category = filters.category;
  }
  if (filters?.priority && filters.priority !== "all") {
    query.priority = filters.priority;
  }
  if (filters?.recurringOnly) {
    query["recurrence.type"] = { $ne: "none" };
  }

  let tasks = await Task.find(query)
    .sort({ status: 1, dueDate: 1, createdAt: -1 })
    .lean<ITask[]>();

  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    tasks = tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
    );
  }

  return tasks.map(serializeTask);
}

export async function createTask(
  userId: string,
  input: {
    title: string;
    description?: string;
    category: string;
    priority: Priority;
    dueDate?: string | null;
    estimatedMinutes?: number;
    recurrence?: {
      type: "none" | "daily" | "weekly" | "custom";
      interval: number;
      daysOfWeek?: number[];
      endDate?: string | null;
    };
    startDate?: string;
  }
): Promise<TaskDTO> {
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);

  const recurrenceType = input.recurrence?.type ?? "none";
  const startDate = input.startDate || input.dueDate || today;

  const task = await Task.create({
    userId: new mongoose.Types.ObjectId(userId),
    title: input.title,
    description: input.description || "",
    category: input.category,
    priority: input.priority,
    dueDate:
      recurrenceType === "none" ? input.dueDate || undefined : undefined,
    estimatedMinutes: input.estimatedMinutes || 30,
    recurrence: {
      type: recurrenceType,
      interval: input.recurrence?.interval ?? 1,
      daysOfWeek: input.recurrence?.daysOfWeek,
      endDate: input.recurrence?.endDate || undefined,
    },
    status: "active",
    startDate,
  });

  await ActivityLog.create({
    userId: new mongoose.Types.ObjectId(userId),
    type: "task_created",
    date: today,
    entityType: "task",
    entityId: task._id,
    title: task.title,
    metadata: { category: task.category, recurrence: recurrenceType },
  });

  if (recurrenceType !== "none") {
    await ensureRecurringOccurrencesForDate(userId, today);
  }

  return serializeTask(task);
}

export async function updateTask(
  userId: string,
  taskId: string,
  input: Partial<{
    title: string;
    description: string;
    category: string;
    priority: Priority;
    dueDate: string | null;
    estimatedMinutes: number;
    recurrence: {
      type: "none" | "daily" | "weekly" | "custom";
      interval: number;
      daysOfWeek?: number[];
      endDate?: string | null;
    };
    status: "active" | "completed" | "paused" | "archived";
  }>
): Promise<TaskDTO> {
  if (!isValidObjectId(taskId)) throw createAppError("Invalid task ID", 400);
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = getLocalDateKey(new Date(), settings.timezone);

  const task = await Task.findOne({ _id: taskId, userId });
  if (!task) throw createAppError("Task not found", 404);

  const prevStatus = task.status;

  if (input.title !== undefined) task.title = input.title;
  if (input.description !== undefined) task.description = input.description;
  if (input.category !== undefined) task.category = input.category;
  if (input.priority !== undefined) task.priority = input.priority;
  if (input.dueDate !== undefined) {
    task.dueDate = input.dueDate === null ? undefined : input.dueDate;
  }
  if (input.estimatedMinutes !== undefined) {
    task.estimatedMinutes = input.estimatedMinutes;
  }
  if (input.recurrence !== undefined) {
    task.recurrence = {
      type: input.recurrence.type,
      interval: input.recurrence.interval,
      daysOfWeek: input.recurrence.daysOfWeek,
      endDate:
        input.recurrence.endDate === null
          ? undefined
          : input.recurrence.endDate,
    };
  }

  if (input.status !== undefined) {
    task.status = input.status;
    if (input.status === "completed" && prevStatus !== "completed") {
      task.completedAt = new Date();
      task.completedDate = today;
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "task_completed",
        date: today,
        entityType: "task",
        entityId: task._id,
        title: task.title,
        durationMinutes: task.estimatedMinutes,
        metadata: { category: task.category },
      });
    } else if (input.status === "active" && prevStatus === "completed") {
      task.completedAt = undefined;
      task.completedDate = undefined;
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "task_reopened",
        date: today,
        entityType: "task",
        entityId: task._id,
        title: task.title,
      });
    }
  }

  await task.save();
  return serializeTask(task);
}

export async function deleteTask(userId: string, taskId: string): Promise<void> {
  if (!isValidObjectId(taskId)) throw createAppError("Invalid task ID", 400);
  await connectDB();
  const deleted = await Task.findOneAndDelete({ _id: taskId, userId });
  if (!deleted) throw createAppError("Task not found", 404);
  // Keep historical completed occurrences for integrity; remove only future pending ones
  await TaskOccurrence.deleteMany({ userId, taskId, status: "pending" });
}

export async function updateTaskOccurrence(
  userId: string,
  occurrenceId: string,
  input: {
    status: "pending" | "completed" | "skipped";
    timeSpentMinutes?: number;
  }
): Promise<OccurrenceDTO> {
  if (!isValidObjectId(occurrenceId)) {
    throw createAppError("Invalid occurrence ID", 400);
  }
  await connectDB();
  const occ = await TaskOccurrence.findOne({ _id: occurrenceId, userId });
  if (!occ) throw createAppError("Task occurrence not found", 404);

  const prevStatus = occ.status;
  occ.status = input.status;
  if (input.timeSpentMinutes !== undefined) {
    occ.timeSpentMinutes = input.timeSpentMinutes;
  }

  if (input.status === "completed" && prevStatus !== "completed") {
    occ.completedAt = new Date();
    await ActivityLog.create({
      userId: new mongoose.Types.ObjectId(userId),
      type: "task_completed",
      date: occ.date,
      entityType: "task",
      entityId: occ.taskId,
      title: occ.titleSnapshot,
      durationMinutes: input.timeSpentMinutes ?? occ.estimatedMinutesSnapshot,
      metadata: { category: occ.categorySnapshot, recurring: true },
    });
  } else if (input.status !== "completed" && prevStatus === "completed") {
    occ.completedAt = undefined;
    await ActivityLog.create({
      userId: new mongoose.Types.ObjectId(userId),
      type: "task_reopened",
      date: occ.date,
      entityType: "task",
      entityId: occ.taskId,
      title: occ.titleSnapshot,
    });
  }

  await occ.save();
  const task = await Task.findById(occ.taskId).lean<ITask | null>();
  return serializeOccurrence(occ, task);
}

export async function getTaskHistory(
  userId: string,
  limit: number = 60
): Promise<{
  occurrences: OccurrenceDTO[];
  completedOneTimeTasks: TaskDTO[];
}> {
  await connectDB();
  const [occurrences, completedOneTimeTasks] = await Promise.all([
    TaskOccurrence.find({ userId })
      .sort({ date: -1, updatedAt: -1 })
      .limit(limit)
      .lean<ITaskOccurrence[]>(),
    Task.find({
      userId,
      "recurrence.type": "none",
      status: "completed",
    })
      .sort({ completedDate: -1, updatedAt: -1 })
      .limit(limit)
      .lean<ITask[]>(),
  ]);

  const taskIds = occurrences.map((o) => o.taskId);
  const tasks = await Task.find({ _id: { $in: taskIds } }).lean<ITask[]>();
  const taskMap = new Map(tasks.map((t) => [t._id.toString(), t]));

  return {
    occurrences: occurrences.map((o) =>
      serializeOccurrence(o, taskMap.get(o.taskId.toString()))
    ),
    completedOneTimeTasks: completedOneTimeTasks.map(serializeTask),
  };
}
