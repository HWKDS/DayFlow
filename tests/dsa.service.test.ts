import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearTestDB,
  connectTestDB,
  createTestUser,
  disconnectTestDB,
} from "./setup";
import {
  ensureNeetCode150Seeded,
  ensureUserSettings,
} from "@/services/bootstrap";
import {
  getOrCreateDailyPlan,
  getProblemsWithProgress,
  getTopicsSummary,
  updateDSAProgress,
} from "@/services/dsa.service";
import { DailyPlan } from "@/lib/models/DailyPlan";

describe("NeetCode 150 DSA Engine", () => {
  let userId: string;

  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    await ensureNeetCode150Seeded();
    userId = await createTestUser();
  });

  it("seeds exact 150 unique problems across 18 canonical topics", async () => {
    const summary = await getTopicsSummary(userId);
    expect(summary.totalProblems).toBe(150);
    expect(summary.topics.length).toBe(18);
    expect(summary.topics[0].topic).toBe("Arrays & Hashing");
    expect(summary.topics[0].status).toBe("active");
    expect(summary.topics[1].topic).toBe("Two Pointers");
    expect(summary.topics[1].status).toBe("locked");
  });

  it("assigns first 2 unsolved problems deterministically and keeps them assigned (not solved)", async () => {
    const plan = await getOrCreateDailyPlan(userId, "2026-12-19");
    expect(plan.activeTopic).toBe("Arrays & Hashing");
    expect(plan.assignments).toHaveLength(2);
    expect(plan.solvedTodayCount).toBe(0);
    expect(plan.assignments[0].problem.progress.status).toBe("assigned");
    expect(plan.assignments[1].problem.progress.status).toBe("assigned");
    expect(plan.assignments[0].problem.problemOrder).toBe(1);
    expect(plan.assignments[1].problem.problemOrder).toBe(2);
  });

  it("is idempotent — refreshing never duplicates daily plans or assignments", async () => {
    const first = await getOrCreateDailyPlan(userId, "2026-12-19");
    const second = await getOrCreateDailyPlan(userId, "2026-12-19");
    const planDocs = await DailyPlan.countDocuments({
      userId,
      date: "2026-12-19",
    });

    expect(planDocs).toBe(1);
    expect(second.assignments.map((a) => a.problem.id)).toEqual(
      first.assignments.map((a) => a.problem.id)
    );
  });

  it("preserves unfinished carryover assignments on the next day", async () => {
    const day1 = await getOrCreateDailyPlan(userId, "2026-12-19");
    const firstId = day1.assignments[0].problem.id;
    const secondId = day1.assignments[1].problem.id;

    // Solve only the first problem on Day 1
    await updateDSAProgress(userId, firstId, {
      status: "solved",
      date: "2026-12-19",
    });

    // Generate Day 2: should carry over secondId + pick problem #3
    const day2 = await getOrCreateDailyPlan(userId, "2026-12-20");
    expect(day2.assignments).toHaveLength(2);
    expect(day2.assignments[0].problem.id).toBe(secondId);
    expect(day2.assignments[0].source).toBe("carryover");
    expect(day2.assignments[1].problem.problemOrder).toBe(3);
    expect(day2.assignments[1].source).toBe("auto");
  });

  it("advances to the next topic only after ALL problems in the current topic are solved", async () => {
    const topic1Problems = await getProblemsWithProgress(userId, {
      topic: "Arrays & Hashing",
    });
    expect(topic1Problems.length).toBe(9);

    // Solve first 8 — topic 1 must stay active, topic 2 must stay locked
    for (let i = 0; i < 8; i++) {
      await updateDSAProgress(userId, topic1Problems[i].id, {
        status: "solved",
        date: "2026-12-19",
      });
    }
    let summary = await getTopicsSummary(userId);
    expect(summary.topics[0].status).toBe("active");
    expect(summary.topics[1].status).toBe("locked");

    // Solve the 9th and final problem in Arrays & Hashing
    await updateDSAProgress(userId, topic1Problems[8].id, {
      status: "solved",
      date: "2026-12-19",
    });

    summary = await getTopicsSummary(userId);
    expect(summary.topics[0].status).toBe("completed");
    expect(summary.topics[1].status).toBe("active");
    expect(summary.activeTopic).toBe("Two Pointers");

    // Next day's plan pulls from Two Pointers
    const nextPlan = await getOrCreateDailyPlan(userId, "2026-12-20");
    expect(nextPlan.activeTopic).toBe("Two Pointers");
    expect(nextPlan.assignments[0].problem.topic).toBe("Two Pointers");

    // Reopening a solved problem in Arrays & Hashing reactivates it
    await updateDSAProgress(userId, topic1Problems[0].id, {
      status: "attempted",
      date: "2026-12-20",
    });
    summary = await getTopicsSummary(userId);
    expect(summary.topics[0].status).toBe("active");
    expect(summary.topics[1].status).toBe("locked");
  });

  it("handles raising daily target by topping up without duplicates", async () => {
    const initial = await getOrCreateDailyPlan(userId, "2026-12-19");
    expect(initial.assignments).toHaveLength(2);

    const settings = await ensureUserSettings(userId);
    settings.dailyDsaTarget = 4;
    await settings.save();

    const expanded = await getOrCreateDailyPlan(userId, "2026-12-19", {
      fillToTarget: true,
    });
    expect(expanded.assignments).toHaveLength(4);
    const uniqueIds = new Set(expanded.assignments.map((a) => a.problem.id));
    expect(uniqueIds.size).toBe(4);
  });
});
