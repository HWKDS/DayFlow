import mongoose from "mongoose";
import { CANONICAL_TOPICS, type Difficulty, type DSAStatus } from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { getLocalDateKey } from "@/lib/date";
import { createAppError, isValidObjectId } from "@/lib/api";
import { isMongoDuplicateKeyError } from "@/lib/utils";
import { DSAProblem, type IDSAProblem } from "@/lib/models/DSAProblem";
import { DSAProgress, type IDSAProgress } from "@/lib/models/DSAProgress";
import { DailyPlan } from "@/lib/models/DailyPlan";
import { ActivityLog } from "@/lib/models/ActivityLog";
import { ensureNeetCode150Seeded, ensureUserSettings } from "@/services/bootstrap";

export type TopicStatus = "locked" | "active" | "completed";

export interface TopicSummary {
  topic: string;
  order: number;
  total: number;
  solved: number;
  attempted: number;
  assigned: number;
  needsRevision: number;
  remaining: number;
  percentage: number;
  status: TopicStatus;
}

export interface ProblemWithProgress {
  id: string;
  slug: string;
  title: string;
  topic: string;
  topicOrder: number;
  problemOrder: number;
  globalOrder: number;
  difficulty: Difficulty;
  leetcodeUrl: string;
  neetcodeUrl: string;
  progress: {
    status: DSAStatus;
    assignedDate?: string;
    solvedDate?: string;
    completedAt?: string;
    lastAttemptedAt?: string;
    notes: string;
    needsRevision: boolean;
    timeSpentMinutes?: number;
    attemptsCount: number;
  };
}

export interface DailyAssignmentDTO {
  problem: ProblemWithProgress;
  source: "auto" | "carryover" | "manual";
  assignedDate: string;
}

function getOrderedTopics(
  problems: Pick<IDSAProblem, "topic" | "topicOrder">[],
  configuredOrder?: string[]
): string[] {
  const existingTopics = new Set(problems.map((p) => p.topic));
  const result: string[] = [];

  const preferred =
    configuredOrder && configuredOrder.length > 0
      ? configuredOrder
      : [...CANONICAL_TOPICS];

  for (const t of preferred) {
    if (existingTopics.has(t) && !result.includes(t)) {
      result.push(t);
    }
  }

  // Append any remaining topics ordered by their dataset topicOrder
  const remaining = problems
    .filter((p) => !result.includes(p.topic))
    .sort((a, b) => a.topicOrder - b.topicOrder);

  for (const p of remaining) {
    if (!result.includes(p.topic)) {
      result.push(p.topic);
    }
  }

  return result;
}

export function serializeProblem(
  problem: IDSAProblem,
  progress?: IDSAProgress | null
): ProblemWithProgress {
  return {
    id: problem._id.toString(),
    slug: problem.slug,
    title: problem.title,
    topic: problem.topic,
    topicOrder: problem.topicOrder,
    problemOrder: problem.problemOrder,
    globalOrder: problem.globalOrder,
    difficulty: problem.difficulty,
    leetcodeUrl: problem.leetcodeUrl,
    neetcodeUrl: problem.neetcodeUrl || "",
    progress: progress
      ? {
          status: progress.status,
          assignedDate: progress.assignedDate,
          solvedDate: progress.solvedDate,
          completedAt: progress.completedAt?.toISOString(),
          lastAttemptedAt: progress.lastAttemptedAt?.toISOString(),
          notes: progress.notes || "",
          needsRevision: Boolean(progress.needsRevision),
          timeSpentMinutes: progress.timeSpentMinutes,
          attemptsCount: progress.attemptsCount || 0,
        }
      : {
          status: "not_started",
          notes: "",
          needsRevision: false,
          attemptsCount: 0,
        },
  };
}

/**
 * Computes topic statuses dynamically from real progress records.
 * - Completed: every problem in the topic has status === "solved"
 * - Active: the FIRST topic (in user topicOrder) that has >= 1 unsolved problem
 * - Locked: subsequent topics after the active topic
 */
export async function getTopicsSummary(userId: string): Promise<{
  topics: TopicSummary[];
  activeTopic: string;
  totalProblems: number;
  totalSolved: number;
  overallPercentage: number;
}> {
  await connectDB();
  await ensureNeetCode150Seeded();
  const settings = await ensureUserSettings(userId);

  const [problems, progressList] = await Promise.all([
    DSAProblem.find().sort({ topicOrder: 1, problemOrder: 1 }).lean<IDSAProblem[]>(),
    DSAProgress.find({ userId }).lean<IDSAProgress[]>(),
  ]);

  const progressMap = new Map<string, IDSAProgress>();
  for (const pr of progressList) {
    progressMap.set(pr.problemId.toString(), pr);
  }

  const orderedTopics = getOrderedTopics(problems, settings.topicOrder);
  const byTopic = new Map<string, IDSAProblem[]>();
  for (const p of problems) {
    const arr = byTopic.get(p.topic) ?? [];
    arr.push(p);
    byTopic.set(p.topic, arr);
  }

  let activeFound = false;
  let activeTopic = "";
  let totalSolved = 0;

  const topics: TopicSummary[] = orderedTopics.map((topic, idx) => {
    const list = byTopic.get(topic) ?? [];
    let solved = 0;
    let attempted = 0;
    let assigned = 0;
    let needsRevision = 0;

    for (const p of list) {
      const pr = progressMap.get(p._id.toString());
      if (!pr) continue;
      if (pr.status === "solved") solved++;
      else if (pr.status === "attempted") attempted++;
      else if (pr.status === "assigned") assigned++;
      if (pr.needsRevision || pr.status === "needs_revision") needsRevision++;
    }

    totalSolved += solved;
    const total = list.length;
    const remaining = Math.max(0, total - solved);
    const percentage = total > 0 ? Math.round((solved / total) * 100) : 0;

    let status: TopicStatus;
    if (total > 0 && remaining === 0) {
      status = "completed";
    } else if (!activeFound) {
      status = "active";
      activeFound = true;
      activeTopic = topic;
    } else {
      status = "locked";
    }

    return {
      topic,
      order: idx + 1,
      total,
      solved,
      attempted,
      assigned,
      needsRevision,
      remaining,
      percentage,
      status,
    };
  });

  const totalProblems = problems.length;
  const overallPercentage =
    totalProblems > 0 ? Math.round((totalSolved / totalProblems) * 100) : 0;

  return {
    topics,
    activeTopic,
    totalProblems,
    totalSolved,
    overallPercentage,
  };
}

export async function getProblemsWithProgress(
  userId: string,
  filters?: {
    topic?: string;
    difficulty?: string;
    status?: string;
    search?: string;
    needsRevision?: boolean;
  }
): Promise<ProblemWithProgress[]> {
  await connectDB();
  await ensureNeetCode150Seeded();
  const settings = await ensureUserSettings(userId);

  const query: Record<string, unknown> = {};
  if (filters?.topic && filters.topic !== "all") {
    query.topic = filters.topic;
  }
  if (filters?.difficulty && filters.difficulty !== "all") {
    query.difficulty = filters.difficulty;
  }

  const [problems, progressList] = await Promise.all([
    DSAProblem.find(query).sort({ topicOrder: 1, problemOrder: 1 }).lean<IDSAProblem[]>(),
    DSAProgress.find({ userId }).lean<IDSAProgress[]>(),
  ]);

  const progressMap = new Map<string, IDSAProgress>();
  for (const pr of progressList) {
    progressMap.set(pr.problemId.toString(), pr);
  }

  const orderedTopics = getOrderedTopics(problems, settings.topicOrder);
  const topicRank = new Map(orderedTopics.map((t, i) => [t, i]));

  let results = problems
    .sort((a, b) => {
      const ra = topicRank.get(a.topic) ?? 999;
      const rb = topicRank.get(b.topic) ?? 999;
      if (ra !== rb) return ra - rb;
      return a.problemOrder - b.problemOrder;
    })
    .map((p) => serializeProblem(p, progressMap.get(p._id.toString())));

  if (filters?.status && filters.status !== "all") {
    results = results.filter((p) => p.progress.status === filters.status);
  }
  if (filters?.needsRevision) {
    results = results.filter(
      (p) => p.progress.needsRevision || p.progress.status === "needs_revision"
    );
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    results = results.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
    );
  }

  return results;
}

/**
 * Deterministic, idempotent daily DSA plan generator.
 *
 * Rules enforced:
 * 1. Never randomly select questions.
 * 2. Never duplicate assignments within a day.
 * 3. Never skip unsolved questions in the current active topic.
 * 4. Never assign already-solved questions.
 * 5. Preserve incomplete carryover assignments from earlier days.
 * 6. Only advance to the next topic once ALL questions in the active topic are solved.
 * 7. Refreshing returns the exact same plan without creating duplicates.
 * 8. An assigned question stays "assigned" — never auto-marked solved.
 */
export async function getOrCreateDailyPlan(
  userId: string,
  requestedDate?: string,
  options?: { fillToTarget?: boolean }
): Promise<{
  date: string;
  activeTopic: string;
  targetCount: number;
  assignments: DailyAssignmentDTO[];
  solvedTodayCount: number;
  totalAssignedCount: number;
  allCompleted: boolean;
}> {
  await connectDB();
  await ensureNeetCode150Seeded();
  const settings = await ensureUserSettings(userId);

  const date = requestedDate || getLocalDateKey(new Date(), settings.timezone);
  const targetCount = settings.dailyDsaTarget;

  const { topics, activeTopic } = await getTopicsSummary(userId);
  const activeTopicInfo = topics.find((t) => t.topic === activeTopic);

  let plan = await DailyPlan.findOne({ userId, date });

  const allProblems = await DSAProblem.find()
    .sort({ topicOrder: 1, problemOrder: 1 })
    .lean<IDSAProblem[]>();
  const problemById = new Map<string, IDSAProblem>(
    allProblems.map((p) => [p._id.toString(), p])
  );

  const progressList = await DSAProgress.find({ userId }).lean<IDSAProgress[]>();
  const progressByProblemId = new Map<string, IDSAProgress>(
    progressList.map((pr) => [pr.problemId.toString(), pr])
  );

  const isSolved = (problemId: string) =>
    progressByProblemId.get(problemId)?.status === "solved";

  if (!plan) {
    // 1. Preserve unfinished carryover assignments from prior dates (< date)
    const assignedEntries: Array<{
      problemId: mongoose.Types.ObjectId;
      source: "auto" | "carryover" | "manual";
      assignedDate: string;
    }> = [];
    const seenIds = new Set<string>();

    const priorUnsolved = progressList
      .filter(
        (pr) =>
          pr.assignedDate &&
          pr.assignedDate < date &&
          pr.status !== "solved" &&
          (pr.status === "assigned" ||
            pr.status === "attempted" ||
            pr.status === "needs_revision")
      )
      .sort((a, b) => {
        const pa = problemById.get(a.problemId.toString());
        const pb = problemById.get(b.problemId.toString());
        if (!pa || !pb) return 0;
        if (pa.topicOrder !== pb.topicOrder) return pa.topicOrder - pb.topicOrder;
        return pa.problemOrder - pb.problemOrder;
      });

    for (const pr of priorUnsolved) {
      const pid = pr.problemId.toString();
      if (!seenIds.has(pid) && problemById.has(pid)) {
        seenIds.add(pid);
        assignedEntries.push({
          problemId: new mongoose.Types.ObjectId(pid),
          source: "carryover",
          assignedDate: pr.assignedDate!,
        });
      }
    }

    // 2. Auto-select next unsolved questions strictly from the CURRENT active topic
    if (settings.autoScheduleDsa && activeTopicInfo) {
      const activeProblems = allProblems
        .filter((p) => p.topic === activeTopicInfo.topic)
        .sort((a, b) => a.problemOrder - b.problemOrder);

      for (const p of activeProblems) {
        if (assignedEntries.length >= targetCount) break;
        const pid = p._id.toString();
        if (seenIds.has(pid) || isSolved(pid)) continue;

        seenIds.add(pid);
        assignedEntries.push({
          problemId: new mongoose.Types.ObjectId(pid),
          source: "auto",
          assignedDate: date,
        });
      }
    }

    try {
      plan = await DailyPlan.create({
        userId: new mongoose.Types.ObjectId(userId),
        date,
        activeTopic: activeTopicInfo?.topic || "",
        targetCount,
        dsaAssignments: assignedEntries,
        lessonIds: [],
      });

      // Persist "assigned" status for newly auto-assigned problems (never overwrite solved/attempted)
      for (const entry of assignedEntries) {
        if (entry.source !== "auto") continue;
        await markProblemAssignedIfNotStarted(
          userId,
          entry.problemId.toString(),
          date,
          problemById.get(entry.problemId.toString())?.title || "DSA Problem"
        );
      }
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        // Concurrent request won the race; fetch the persisted plan
        plan = await DailyPlan.findOne({ userId, date });
      } else {
        throw err;
      }
    }
  } else if (options?.fillToTarget && settings.autoScheduleDsa && activeTopicInfo) {
    // User raised their daily target — top up unsolved unassigned problems from active topic
    const seenIds = new Set(plan.dsaAssignments.map((a) => a.problemId.toString()));
    const activeCount = plan.dsaAssignments.length;
    const needed = Math.max(0, targetCount - activeCount);
    const newlyAdded: IDSAProblem[] = [];

    if (needed > 0) {
      const activeProblems = allProblems
        .filter((p) => p.topic === activeTopicInfo.topic)
        .sort((a, b) => a.problemOrder - b.problemOrder);

      for (const p of activeProblems) {
        if (newlyAdded.length >= needed) break;
        const pid = p._id.toString();
        if (seenIds.has(pid) || isSolved(pid)) continue;
        seenIds.add(pid);
        plan.dsaAssignments.push({
          problemId: new mongoose.Types.ObjectId(pid),
          source: "auto",
          assignedDate: date,
        });
        newlyAdded.push(p);
      }
    }

    plan.targetCount = targetCount;
    plan.activeTopic = activeTopicInfo.topic;
    await plan.save();

    for (const p of newlyAdded) {
      await markProblemAssignedIfNotStarted(userId, p._id.toString(), date, p.title);
    }
  }

  // Refresh progress records after potential inserts
  const freshProgress = await DSAProgress.find({ userId }).lean<IDSAProgress[]>();
  const freshMap = new Map<string, IDSAProgress>(
    freshProgress.map((pr) => [pr.problemId.toString(), pr])
  );

  const uniqueAssignments: DailyAssignmentDTO[] = [];
  const emitted = new Set<string>();
  let solvedTodayCount = 0;

  for (const entry of plan?.dsaAssignments ?? []) {
    const pid = entry.problemId.toString();
    if (emitted.has(pid)) continue;
    const prob = problemById.get(pid);
    if (!prob) continue;
    emitted.add(pid);

    const pr = freshMap.get(pid);
    if (pr?.status === "solved") {
      solvedTodayCount++;
    }

    uniqueAssignments.push({
      problem: serializeProblem(prob, pr),
      source: entry.source,
      assignedDate: entry.assignedDate,
    });
  }

  // Also keep plan's activeTopic aligned with current real state for display
  const currentActive = activeTopicInfo?.topic || plan?.activeTopic || "";

  return {
    date,
    activeTopic: currentActive,
    targetCount: plan?.targetCount ?? targetCount,
    assignments: uniqueAssignments,
    solvedTodayCount,
    totalAssignedCount: uniqueAssignments.length,
    allCompleted: totalProblemsAreSolved(allProblems.length, freshProgress),
  };
}

function totalProblemsAreSolved(total: number, progress: IDSAProgress[]): boolean {
  if (total === 0) return false;
  const solved = progress.filter((p) => p.status === "solved").length;
  return solved >= total;
}

async function markProblemAssignedIfNotStarted(
  userId: string,
  problemId: string,
  date: string,
  title: string
) {
  const existing = await DSAProgress.findOne({ userId, problemId });
  if (!existing) {
    try {
      await DSAProgress.create({
        userId: new mongoose.Types.ObjectId(userId),
        problemId: new mongoose.Types.ObjectId(problemId),
        status: "assigned",
        assignedDate: date,
        notes: "",
        needsRevision: false,
        attemptsCount: 0,
      });
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "dsa_assigned",
        date,
        entityType: "dsa",
        entityId: new mongoose.Types.ObjectId(problemId),
        title,
      });
    } catch (err) {
      if (!isMongoDuplicateKeyError(err)) throw err;
    }
    return;
  }

  if (existing.status === "not_started") {
    existing.status = "assigned";
    if (!existing.assignedDate) existing.assignedDate = date;
    await existing.save();
  } else if (!existing.assignedDate) {
    existing.assignedDate = date;
    await existing.save();
  }
}

export async function assignManualProblemToDay(
  userId: string,
  problemId: string,
  requestedDate?: string
) {
  if (!isValidObjectId(problemId)) {
    throw createAppError("Invalid problem ID", 400);
  }
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const date = requestedDate || getLocalDateKey(new Date(), settings.timezone);

  const problem = await DSAProblem.findById(problemId).lean<IDSAProblem | null>();
  if (!problem) {
    throw createAppError("Problem not found", 404);
  }

  await getOrCreateDailyPlan(userId, date);
  const plan = await DailyPlan.findOne({ userId, date });
  if (!plan) {
    throw createAppError("Could not load daily plan", 500);
  }

  const alreadyExists = plan.dsaAssignments.some(
    (a) => a.problemId.toString() === problemId
  );
  if (alreadyExists) {
    return getOrCreateDailyPlan(userId, date);
  }

  plan.dsaAssignments.push({
    problemId: new mongoose.Types.ObjectId(problemId),
    source: "manual",
    assignedDate: date,
  });
  await plan.save();

  await markProblemAssignedIfNotStarted(userId, problemId, date, problem.title);
  return getOrCreateDailyPlan(userId, date);
}

export async function updateDSAProgress(
  userId: string,
  problemId: string,
  input: {
    status?: DSAStatus;
    notes?: string;
    needsRevision?: boolean;
    timeSpentMinutes?: number | null;
    date?: string;
  }
): Promise<ProblemWithProgress> {
  if (!isValidObjectId(problemId)) {
    throw createAppError("Invalid problem ID", 400);
  }
  await connectDB();
  const settings = await ensureUserSettings(userId);
  const today = input.date || getLocalDateKey(new Date(), settings.timezone);

  const problem = await DSAProblem.findById(problemId).lean<IDSAProblem | null>();
  if (!problem) {
    throw createAppError("Problem not found", 404);
  }

  let progress = await DSAProgress.findOne({ userId, problemId });
  const prevStatus: DSAStatus = progress?.status ?? "not_started";

  if (!progress) {
    progress = new DSAProgress({
      userId: new mongoose.Types.ObjectId(userId),
      problemId: new mongoose.Types.ObjectId(problemId),
      status: input.status ?? "not_started",
      notes: input.notes ?? "",
      needsRevision: input.needsRevision ?? input.status === "needs_revision",
      attemptsCount: 0,
    });
  }

  if (input.notes !== undefined) {
    progress.notes = input.notes;
  }

  if (input.timeSpentMinutes !== undefined) {
    progress.timeSpentMinutes =
      input.timeSpentMinutes === null ? undefined : input.timeSpentMinutes;
  }

  if (input.needsRevision !== undefined) {
    progress.needsRevision = input.needsRevision;
  }

  if (input.status !== undefined) {
    progress.status = input.status;

    if (input.status === "solved") {
      if (prevStatus !== "solved") {
        progress.solvedDate = today;
        progress.completedAt = new Date();
        progress.attemptsCount = (progress.attemptsCount || 0) + 1;
        await ActivityLog.create({
          userId: new mongoose.Types.ObjectId(userId),
          type: "dsa_solved",
          date: today,
          entityType: "dsa",
          entityId: problem._id,
          title: problem.title,
          durationMinutes: progress.timeSpentMinutes,
          metadata: { topic: problem.topic, difficulty: problem.difficulty },
        });
      }
      if (!progress.assignedDate) {
        progress.assignedDate = today;
      }
    } else if (input.status === "attempted") {
      progress.lastAttemptedAt = new Date();
      progress.attemptsCount = (progress.attemptsCount || 0) + 1;
      if (prevStatus === "solved") {
        progress.solvedDate = undefined;
        progress.completedAt = undefined;
        await ActivityLog.create({
          userId: new mongoose.Types.ObjectId(userId),
          type: "dsa_reopened",
          date: today,
          entityType: "dsa",
          entityId: problem._id,
          title: problem.title,
        });
      } else {
        await ActivityLog.create({
          userId: new mongoose.Types.ObjectId(userId),
          type: "dsa_attempted",
          date: today,
          entityType: "dsa",
          entityId: problem._id,
          title: problem.title,
        });
      }
    } else if (input.status === "needs_revision") {
      progress.needsRevision = true;
      if (prevStatus === "solved") {
        progress.solvedDate = undefined;
        progress.completedAt = undefined;
      }
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "dsa_revision",
        date: today,
        entityType: "dsa",
        entityId: problem._id,
        title: problem.title,
      });
    } else if (prevStatus === "solved") {
      // Reopening from solved -> assigned or not_started
      progress.solvedDate = undefined;
      progress.completedAt = undefined;
      await ActivityLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        type: "dsa_reopened",
        date: today,
        entityType: "dsa",
        entityId: problem._id,
        title: problem.title,
      });
    }
  }

  await progress.save();
  return serializeProblem(problem, progress);
}

export async function importDSAProblems(
  items: Array<{
    slug?: string;
    title: string;
    topic: string;
    topicOrder?: number;
    problemOrder?: number;
    globalOrder?: number;
    difficulty: Difficulty;
    leetcodeUrl: string;
    neetcodeUrl?: string;
  }>
): Promise<{ imported: number; updated: number; total: number }> {
  await connectDB();

  let imported = 0;
  let updated = 0;

  const topicOrderFallback = new Map<string, number>();
  CANONICAL_TOPICS.forEach((t, i) => topicOrderFallback.set(t, i + 1));

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const match = item.leetcodeUrl.match(/leetcode\.com\/problems\/([^/?#]+)/);
    const slug = (
      item.slug ||
      match?.[1] ||
      item.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
    ).toLowerCase();

    const topicOrder =
      item.topicOrder ?? topicOrderFallback.get(item.topic) ?? 19 + i;
    const problemOrder = item.problemOrder ?? i + 1;
    const globalOrder = item.globalOrder ?? i + 1;

    const existing = await DSAProblem.findOne({ slug });
    if (existing) {
      existing.title = item.title;
      existing.topic = item.topic;
      existing.topicOrder = topicOrder;
      existing.problemOrder = problemOrder;
      existing.globalOrder = globalOrder;
      existing.difficulty = item.difficulty;
      existing.leetcodeUrl = item.leetcodeUrl;
      existing.neetcodeUrl = item.neetcodeUrl || "";
      await existing.save();
      updated++;
    } else {
      await DSAProblem.create({
        slug,
        title: item.title,
        topic: item.topic,
        topicOrder,
        problemOrder,
        globalOrder,
        difficulty: item.difficulty,
        leetcodeUrl: item.leetcodeUrl,
        neetcodeUrl: item.neetcodeUrl || "",
        source: "import",
      });
      imported++;
    }
  }

  const total = await DSAProblem.countDocuments();
  return { imported, updated, total };
}
