import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import {
  clearTestDB,
  connectTestDB,
  createTestUser,
  disconnectTestDB,
} from "./setup";
import {
  collapseAllCourseModules,
  expandAllCourseModules,
  isCourseModuleExpanded,
  readCollapsedModules,
  sumKnownLessonDurations,
  toggleCourseModule,
  writeCollapsedModules,
} from "@/lib/course-module-state";
import { importCourseIntoDatabase } from "@/services/course-import.service";
import { getCourseById, updateLesson } from "@/services/course.service";

/**
 * Lightweight browser DOM adapter over Cheerio so we execute the EXACT
 * `extension/dayflow-course-importer/extractor.js` script against realistic HTML fixtures.
 */
function runExtensionExtractorOnHtml(html: string, url: string) {
  const $ = cheerio.load(html);
  const parsedUrl = new URL(url);
  interface WrappedNode {
    textContent: string;
    children: WrappedNode[];
    getAttribute(name: string): string | null;
    querySelector(sel: string): WrappedNode | null;
    querySelectorAll(sel: string): WrappedNode[];
    contains(other: { __raw?: AnyNode }): boolean;
    __raw: AnyNode;
  }

  const wrapperCache = new WeakMap<AnyNode, WrappedNode>();

  function wrap(rawNode: AnyNode): WrappedNode {
    const existing = wrapperCache.get(rawNode);
    if (existing) return existing;

    const obj: WrappedNode = {
      get textContent() {
        return $(rawNode).text();
      },
      get children() {
        return $(rawNode).children().toArray().map(wrap);
      },
      getAttribute(name: string) {
        const val = $(rawNode).attr(name);
        return val === undefined ? null : val;
      },
      querySelector(sel: string) {
        const found = $(rawNode).find(sel).get(0);
        return found ? wrap(found) : null;
      },
      querySelectorAll(sel: string) {
        return $(rawNode).find(sel).toArray().map(wrap);
      },
      contains(other: { __raw?: AnyNode }) {
        if (!other?.__raw) return false;
        return $(rawNode)
          .find("*")
          .toArray()
          .some((el) => el === other.__raw);
      },
      __raw: rawNode,
    };
    wrapperCache.set(rawNode, obj);
    return obj;
  }

  const fakeDoc = {
    title: $("title").text(),
    querySelector(sel: string) {
      const found = $(sel).get(0);
      return found ? wrap(found) : null;
    },
    querySelectorAll(sel: string) {
      return $(sel).toArray().map(wrap);
    },
  };

  const extPath = path.resolve(
    process.cwd(),
    "extension/dayflow-course-importer/extractor.js"
  );
  const code = fs.readFileSync(extPath, "utf-8");

  const context: Record<string, unknown> = {
    document: fakeDoc,
    location: {
      hostname: parsedUrl.hostname,
      origin: parsedUrl.origin,
      pathname: parsedUrl.pathname,
    },
    URL,
    Object,
    Array,
    Number,
    String,
    Math,
    JSON,
    RegExp,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(code, context);

  const fn = context.DAYFLOW_READ_VISIBLE_CURRICULUM as () => {
    title: string;
    instructor: string;
    totalModules: number;
    totalLessons: number;
    lessonsWithDuration: number;
    lessonsMissingDuration: number;
    totalDurationSeconds: number;
    warnings: string[];
    modules: Array<{
      title: string;
      lessons: Array<{ title: string; durationSeconds?: number; description: string }>;
    }>;
    diagnostics: {
      totalSections: number;
      totalItems: number;
      itemsWithDuration: number;
      itemsWithoutDuration: number;
      ambiguousItems: number;
      sourceCounts: Record<string, number>;
      durationExamples: Array<{ raw: string; seconds: number; title: string }>;
    };
  };
  return fn();
}

describe("Udemy Chrome Extension Duration Extraction (DOM Fixtures)", () => {
  it("extracts 05:25, 1:05, 1:02:30, aria-label, JSON-LD, leaves missing blank, ignores section totals, and flags ambiguous", () => {
    const html = `<!doctype html><html><head>
      <title>Modern JS Course | Udemy</title>
      <meta property="og:title" content="The Complete JavaScript Course" />
      <script type="application/ld+json">${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Course",
        name: "The Complete JavaScript Course",
        syllabusSections: [
          {
            name: "Extras",
            hasPart: [{ name: "JSON-LD Timed Lesson", timeRequired: "PT8M15S" }],
          },
        ],
      })}</script>
    </head><body>
      <span data-purpose="instructor-name-top"><a href="#">Jonas Schmedtmann</a></span>

      <div data-purpose="section-panel-0">
        <h3>
          <button aria-expanded="true">
            <span data-purpose="section-title">JavaScript Fundamentals</span>
            <span data-purpose="content-summary">12 lectures • 1:45:00</span>
          </button>
        </h3>
        <ul>
          <li data-purpose="curriculum-item">
            <span data-purpose="item-title">Introduction</span>
            <span data-purpose="content-summary">&nbsp; 05:25 &nbsp;</span>
          </li>
          <li data-purpose="curriculum-item">
            <span data-purpose="item-title">Hello World</span>
            <span class="section--item-length--abc12">1:05</span>
          </li>
          <li data-purpose="curriculum-item">
            <span data-purpose="item-title">Deep Dive Project</span>
            <div class="meta-col"><div>1:02:30</div></div>
          </li>
          <li data-purpose="curriculum-item" aria-label="Setup Environment, 4 minutes 10 seconds">
            <span data-purpose="item-title">Setup Environment</span>
          </li>
          <li data-purpose="curriculum-item">
            <span data-purpose="item-title">JSON-LD Timed Lesson</span>
          </li>
          <li data-purpose="curriculum-item">
            <span data-purpose="item-title">Quiz 1: Check Understanding</span>
            <span data-purpose="content-summary">5 questions</span>
          </li>
          <li data-purpose="curriculum-item">
            <span data-purpose="item-title">Ambiguous Lecture</span>
            <span data-purpose="content-summary">02:00 / 09:30</span>
          </li>
        </ul>
      </div>
    </body></html>`;

    const res = runExtensionExtractorOnHtml(
      html,
      "https://www.udemy.com/course/the-complete-javascript-course/"
    );

    expect(res.title).toBe("The Complete JavaScript Course");
    expect(res.instructor).toBe("Jonas Schmedtmann");
    expect(res.totalModules).toBe(1);
    expect(res.totalLessons).toBe(7);

    const lessons = res.modules[0].lessons;
    expect(lessons[0].durationSeconds).toBe(325); // 05:25 (NOT section 1:45:00!)
    expect(lessons[1].durationSeconds).toBe(65); // 1:05
    expect(lessons[2].durationSeconds).toBe(3750); // 1:02:30
    expect(lessons[3].durationSeconds).toBe(250); // 4 minutes 10 seconds
    expect(lessons[4].durationSeconds).toBe(495); // PT8M15S via JSON-LD
    expect(lessons[5].durationSeconds).toBeUndefined(); // Quiz without duration
    expect(lessons[5].description).toContain("Quiz");
    expect(lessons[6].durationSeconds).toBeUndefined(); // Ambiguous left blank

    expect(res.totalDurationSeconds).toBe(325 + 65 + 3750 + 250 + 495);
    expect(res.diagnostics.totalSections).toBe(1);
    expect(res.diagnostics.totalItems).toBe(7);
    expect(res.diagnostics.itemsWithDuration).toBe(5);
    expect(res.diagnostics.itemsWithoutDuration).toBe(2);
    expect(res.diagnostics.ambiguousItems).toBe(1);
    expect(res.diagnostics.sourceCounts).toEqual({
      curriculum_metadata: 0,
      duration_element: 2,
      time_datetime: 0,
      leaf_clock_text: 1,
      accessible_label: 1,
      json_ld: 1,
    });
    expect(res.warnings.some((w) => w.includes("ambiguous"))).toBe(true);
  });

  it("extracts Udemy curriculum-item-link--metadata durations including 11min -> 660s without relying on CSS hash suffixes", () => {
    const html = `<!doctype html><html><head>
      <title>Actual Udemy DOM Regression | Udemy</title>
    </head><body>
      <h1>Actual Udemy DOM Course</h1>
      <div data-purpose="section-panel-0">
        <h3>
          <button aria-expanded="true">
            <span data-purpose="section-title">Section 1: Core Concepts</span>
            <span class="ud-text-xs curriculum-item-link--metadata--HDR00"><span>10 lectures • 2hr 45min</span></span>
          </button>
        </h3>
        <ul>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <div class="curriculum-item-link--row">
              <span class="curriculum-item-link--curriculum-item-title--ABC12">How JavaScript Works</span>
              <div class="ud-text-xs curriculum-item-link--metadata--XK804">
                <span>11min</span>
              </div>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--ZZZ99">
            <span data-purpose="item-title">Quick Setup</span>
            <div class="ud-text-xs curriculum-item-link--metadata--AAA11">
              <span>5min</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Short Clip</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>45sec</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Project Build</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>Preview</span>
              <span>1hr 20min</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Async Deep Dive</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>1hr 2min</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">State Patterns</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>1h 20m</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Clock Short</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>01:25</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Clock Long</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>01:02:30</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Section Quiz</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>5 questions</span>
            </div>
          </li>
          <li class="curriculum-item-link--curriculum-item--OVP5S">
            <span data-purpose="item-title">Article Without Duration</span>
            <div class="ud-text-xs curriculum-item-link--metadata--XK804">
              <span>Article</span>
            </div>
          </li>
        </ul>
      </div>
    </body></html>`;

    const res = runExtensionExtractorOnHtml(
      html,
      "https://www.udemy.com/course/the-complete-javascript-course/"
    );

    expect(res.totalModules).toBe(1);
    expect(res.totalLessons).toBe(10);

    const lessons = res.modules[0].lessons;
    expect(lessons[0].durationSeconds).toBe(660); // 11min
    expect(lessons[1].durationSeconds).toBe(300); // 5min (different hash suffix)
    expect(lessons[2].durationSeconds).toBe(45); // 45sec
    expect(lessons[3].durationSeconds).toBe(4800); // 1hr 20min (skips "Preview")
    expect(lessons[4].durationSeconds).toBe(3720); // 1hr 2min
    expect(lessons[5].durationSeconds).toBe(4800); // 1h 20m
    expect(lessons[6].durationSeconds).toBe(85); // 01:25
    expect(lessons[7].durationSeconds).toBe(3750); // 01:02:30
    expect(lessons[8].durationSeconds).toBeUndefined(); // Quiz, NOT section 2hr 45min
    expect(lessons[9].durationSeconds).toBeUndefined(); // Article, NOT section 2hr 45min

    const expectedTotal = 660 + 300 + 45 + 4800 + 3720 + 4800 + 85 + 3750;
    expect(res.totalDurationSeconds).toBe(expectedTotal);
    expect(res.diagnostics.totalItems).toBe(10);
    expect(res.diagnostics.itemsWithDuration).toBe(8);
    expect(res.diagnostics.itemsWithoutDuration).toBe(2);
    expect(res.diagnostics.ambiguousItems).toBe(0);
    expect(res.diagnostics.sourceCounts.curriculum_metadata).toBe(8);
    expect(res.diagnostics.durationExamples[0]).toEqual({
      raw: "11min",
      seconds: 660,
      title: "How JavaScript Works",
    });
    expect(res.diagnostics.durationExamples).toHaveLength(6);
  });
});

describe("Persistent Saved-Course Module Collapse & Duration Totals", () => {
  let userId: string;

  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    userId = await createTestUser("modules@dayflow.local");
  });

  it("persists independent collapsed state per course while defaulting new modules expanded", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };

    let state = readCollapsedModules(storage);
    expect(isCourseModuleExpanded(state, "c1", "m1")).toBe(true);
    expect(isCourseModuleExpanded(state, "c1", "m2")).toBe(true);

    // Collapse only m1
    state = toggleCourseModule(state, "c1", "m1");
    writeCollapsedModules(state, storage);

    // Reload from storage (simulates page refresh)
    const reloaded = readCollapsedModules(storage);
    expect(isCourseModuleExpanded(reloaded, "c1", "m1")).toBe(false);
    expect(isCourseModuleExpanded(reloaded, "c1", "m2")).toBe(true);
    expect(isCourseModuleExpanded(reloaded, "c2", "m1")).toBe(true);

    // Collapse All / Expand All
    const collapsedAll = collapseAllCourseModules(reloaded, "c1", ["m1", "m2"]);
    expect(isCourseModuleExpanded(collapsedAll, "c1", "m1")).toBe(false);
    expect(isCourseModuleExpanded(collapsedAll, "c1", "m2")).toBe(false);

    const expandedAll = expandAllCourseModules(collapsedAll, "c1");
    expect(isCourseModuleExpanded(expandedAll, "c1", "m1")).toBe(true);
    expect(isCourseModuleExpanded(expandedAll, "c1", "m2")).toBe(true);

    // Missing durations return null, never 0
    expect(sumKnownLessonDurations([{ durationSeconds: undefined }]).totalSeconds).toBeNull();
    expect(
      sumKnownLessonDurations([{ durationSeconds: 325 }, { durationSeconds: 65 }]).totalSeconds
    ).toBe(390);
  });

  it("persists exact integer lesson durations and keeps totals accurate after lesson completion", async () => {
    const course = await importCourseIntoDatabase(userId, {
      platform: "Udemy",
      sourceUrl: "https://www.udemy.com/course/duration-check/",
      title: "Duration Check Course",
      modules: [
        {
          title: "Module 1",
          order: 0,
          lessons: [
            { title: "Intro", durationSeconds: 325, order: 0 },
            { title: "Quick Tip", durationSeconds: 65, order: 1 },
            { title: "Deep Dive", durationSeconds: 3750, order: 2 },
            { title: "Reading", order: 3 },
          ],
        },
      ],
    });

    expect(course.totalDurationSeconds).toBe(4140);
    expect(course.modules[0].lessons[0].durationSeconds).toBe(325);
    expect(course.modules[0].lessons[1].durationSeconds).toBe(65);
    expect(course.modules[0].lessons[2].durationSeconds).toBe(3750);
    expect(course.modules[0].lessons[3].durationSeconds).toBeUndefined();

    // Completing a lesson updates progress while preserving exact duration total
    await updateLesson(userId, course.modules[0].lessons[0].id, { completed: true });
    const afterComplete = await getCourseById(userId, course.id);
    expect(afterComplete.completedLessons).toBe(1);
    expect(afterComplete.modules[0].percentage).toBe(25);
    expect(afterComplete.totalDurationSeconds).toBe(4140);
  });
});
