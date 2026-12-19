import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearTestDB,
  connectTestDB,
  createTestUser,
  disconnectTestDB,
} from "./setup";
import {
  createTask,
  ensureRecurringOccurrencesForDate,
  getTaskHistory,
  updateTask,
  updateTaskOccurrence,
} from "@/services/task.service";
import { TaskOccurrence } from "@/lib/models/TaskOccurrence";

describe("Task & Recurring Occurrence Service", () => {
  let userId: string;

  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    userId = await createTestUser();
  });

  it("creates, edits, and completes a one-time task", async () => {
    const task = await createTask(userId, {
      title: "Submit DBMS Assignment",
      category: "College",
      priority: "high",
      dueDate: "2026-12-20",
      estimatedMinutes: 60,
    });
    expect(task.status).toBe("active");

    const updated = await updateTask(userId, task.id, {
      title: "Submit DBMS Lab Report",
      status: "completed",
    });
    expect(updated.title).toBe("Submit DBMS Lab Report");
    expect(updated.status).toBe("completed");
    expect(updated.completedDate).toBeDefined();
  });

  it("generates independent recurring occurrences without duplicates and preserves history", async () => {
    const task = await createTask(userId, {
      title: "Study JavaScript",
      category: "Practice",
      priority: "medium",
      startDate: "2026-12-14",
      recurrence: { type: "daily", interval: 1 },
    });

    // Monday
    const mon1 = await ensureRecurringOccurrencesForDate(userId, "2026-12-14");
    const mon2 = await ensureRecurringOccurrencesForDate(userId, "2026-12-14");
    expect(mon1).toHaveLength(1);
    expect(mon2).toHaveLength(1);

    const countMon = await TaskOccurrence.countDocuments({
      userId,
      taskId: task.id,
      date: "2026-12-14",
    });
    expect(countMon).toBe(1);

    // Complete Monday occurrence
    await updateTaskOccurrence(userId, mon1[0].id, { status: "completed" });

    // Tuesday generates a brand new pending occurrence without overwriting Monday
    const tue = await ensureRecurringOccurrencesForDate(userId, "2026-12-15");
    expect(tue).toHaveLength(1);
    expect(tue[0].status).toBe("pending");

    const history = await getTaskHistory(userId, 50);
    const monRecord = history.occurrences.find((o) => o.date === "2026-12-14");
    const tueRecord = history.occurrences.find((o) => o.date === "2026-12-15");
    expect(monRecord?.status).toBe("completed");
    expect(tueRecord?.status).toBe("pending");
  });

  it("stops generating new occurrences when a recurring task is paused", async () => {
    const task = await createTask(userId, {
      title: "Revise Python",
      category: "Revision",
      priority: "low",
      startDate: "2026-12-14",
      recurrence: { type: "daily", interval: 1 },
    });

    await updateTask(userId, task.id, { status: "paused" });
    const wed = await ensureRecurringOccurrencesForDate(userId, "2026-12-16");
    expect(wed).toHaveLength(0);
  });
});
