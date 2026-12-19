import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));
import {
  clearTestDB,
  connectTestDB,
  createTestUser,
  disconnectTestDB,
} from "./setup";
import { ensureNeetCode150Seeded } from "@/services/bootstrap";
import { DSAProblem } from "@/lib/models/DSAProblem";
import {
  createVisualizerSolution,
  deleteVisualizerSolution,
  getVisualizerSolutionById,
  listVisualizerSolutions,
  updateVisualizerSolution,
} from "@/services/visualizer.service";
import { explainExecutionStep } from "@/services/visualizer-ai.service";
import { GET as getSolutionsRoute, POST as postSolutionsRoute } from "@/app/api/visualizer/solutions/route";
import { POST as explainRoute } from "@/app/api/visualizer/explain/route";

describe("Code Visualizer Solution Persistence & Auth Protection", () => {
  let userA: string;
  let userB: string;
  let problemId: string;

  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    await ensureNeetCode150Seeded();
    userA = await createTestUser("alice@dayflow.local");
    userB = await createTestUser("bob@dayflow.local");
    const problem = await DSAProblem.findOne({ slug: "contains-duplicate" }).lean();
    problemId = problem!._id.toString();
  });

  it("creates, lists, updates, sets default, isolates per-user, and deletes saved solutions", async () => {
    const sol1 = await createVisualizerSolution(userA, {
      problemId,
      title: "HashSet Approach",
      language: "javascript",
      code: "function containsDuplicate(nums) { return new Set(nums).size !== nums.length; }",
      customInput: "[1, 2, 3, 1]",
      isDefault: true,
    });
    const sol2 = await createVisualizerSolution(userA, {
      problemId,
      title: "Python Set Approach",
      language: "python",
      code: "def containsDuplicate(nums): return len(set(nums)) != len(nums)",
      isDefault: false,
    });

    const listA = await listVisualizerSolutions(userA, { problemId });
    expect(listA).toHaveLength(2);
    expect(listA[0].id).toBe(sol1.id);

    // User B cannot see or edit User A's saved solutions
    const listB = await listVisualizerSolutions(userB, { problemId });
    expect(listB).toHaveLength(0);
    await expect(getVisualizerSolutionById(userB, sol1.id)).rejects.toThrow(/not found/i);

    // Updating sol2 to default clears default on sol1
    await updateVisualizerSolution(userA, sol2.id, {
      title: "Python Set v2",
      isDefault: true,
    });
    const refreshed = await listVisualizerSolutions(userA, { problemId });
    expect(refreshed.find((s) => s.id === sol2.id)?.isDefault).toBe(true);
    expect(refreshed.find((s) => s.id === sol1.id)?.isDefault).toBe(false);
    expect(refreshed.find((s) => s.id === sol2.id)?.title).toBe("Python Set v2");

    // Delete works
    await deleteVisualizerSolution(userA, sol1.id);
    const afterDelete = await listVisualizerSolutions(userA, { problemId });
    expect(afterDelete).toHaveLength(1);
  });

  it("provides trace-grounded offline explanation when NVIDIA_API_KEY is unset", async () => {
    const prevKey = process.env.NVIDIA_API_KEY;
    delete process.env.NVIDIA_API_KEY;
    try {
      const result = await explainExecutionStep({
        problemTitle: "Contains Duplicate",
        language: "javascript",
        code: "function containsDuplicate(nums) { return false; }",
        stepIndex: 2,
        totalSteps: 5,
        line: 6,
        event: "branch",
        lineCode: "if (seen.has(num)) {",
        description: "Condition evaluated to true",
        variables: { num: { kind: "primitive", type: "number", value: "1" } },
        previousVariables: { num: { kind: "primitive", type: "number", value: "3" } },
        branchTaken: true,
        callStack: ["containsDuplicate"],
      });

      expect(result.configured).toBe(false);
      expect(result.provider).toBe("none");
      expect(result.traceGroundedSummary.currentLine).toBe(6);
      expect(result.traceGroundedSummary.changedVariables).toEqual(["num"]);
      expect(result.sections.whatHappened).toBeTruthy();
      expect(result.sections.why).toBeTruthy();
      expect(result.sections.changed).toContain("num");
      expect(result.sections.next).toBeTruthy();
      expect(result.explanation).toContain("NVIDIA NIM");
    } finally {
      if (prevKey) process.env.NVIDIA_API_KEY = prevKey;
    }
  });

  it("handles AbortError timeout distinctly from provider errors (HTTP 504)", async () => {
    const prevKey = process.env.NVIDIA_API_KEY;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementationOnce(async () => {
      const abortErr = new Error("This operation was aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    });
    process.env.NVIDIA_API_KEY = "test-key-never-sent";

    try {
      await expect(
        explainExecutionStep({
          problemTitle: "Contains Duplicate",
          language: "javascript",
          code: "function containsDuplicate(nums) { return false; }",
          stepIndex: 0,
          totalSteps: 4,
          line: 2,
          event: "line",
          lineCode: "const seen = new Set();",
          description: "Initialize set",
          variables: {},
          callStack: ["containsDuplicate"],
        })
      ).rejects.toMatchObject({ statusCode: 504 });
    } finally {
      fetchSpy.mockRestore();
      if (prevKey) process.env.NVIDIA_API_KEY = prevKey;
      else delete process.env.NVIDIA_API_KEY;
    }
  });

  it("rejects unauthenticated requests to visualizer API endpoints with 401", async () => {
    const getRes = await getSolutionsRoute(
      new NextRequest("http://localhost:3000/api/visualizer/solutions")
    );
    expect(getRes.status).toBe(401);

    const postRes = await postSolutionsRoute(
      new NextRequest("http://localhost:3000/api/visualizer/solutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(postRes.status).toBe(401);

    const explainRes = await explainRoute(
      new NextRequest("http://localhost:3000/api/visualizer/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(explainRes.status).toBe(401);
  });
});
