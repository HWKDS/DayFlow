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
import { detectCoursePlatform } from "@/lib/course-importer/detect";
import {
  formatDurationSeconds,
  parseClockDuration,
  parseHumanDuration,
  parseIso8601Duration,
} from "@/lib/course-importer/duration";
import { isPrivateOrReservedIp, safeFetchText } from "@/lib/course-importer/safe-fetch";
import { parseUdemyHtml } from "@/lib/course-importer/adapters/udemy";
import { extractYouTubePlaylist } from "@/lib/course-importer/adapters/youtube";
import {
  createAllCollapsedMap,
  createAllExpandedMap,
  EXTENSION_DOCS_URL,
  getModuleDurationSeconds,
  toggleModuleExpanded,
} from "@/lib/course-importer/preview-state";
import { parseSyllabusText } from "@/lib/course-importer/syllabus-parser";
import {
  findDuplicateCourse,
  importCourseIntoDatabase,
} from "@/services/course-import.service";
import { getCourseById, updateLesson } from "@/services/course.service";
import { POST as previewRoute } from "@/app/api/courses/import/preview/route";
import { POST as confirmRoute } from "@/app/api/courses/import/confirm/route";

describe("Phase 11 — Course Importer Core, Adapters & Security", () => {
  it("detects supported platforms and enforces HTTPS URLs", () => {
    const udemy = detectCoursePlatform(
      "https://www.udemy.com/course/the-complete-javascript-course/?couponCode=ABC"
    );
    expect(udemy.platform).toBe("Udemy");
    expect(udemy.normalizedUrl).toBe(
      "https://www.udemy.com/course/the-complete-javascript-course/"
    );

    const yt = detectCoursePlatform(
      "https://www.youtube.com/playlist?list=PL123456&si=track"
    );
    expect(yt.platform).toBe("YouTube");
    expect(yt.youtubePlaylistId).toBe("PL123456");

    expect(() => detectCoursePlatform("http://www.udemy.com/course/foo/")).toThrow(
      /HTTPS/i
    );
    expect(() =>
      detectCoursePlatform("https://user:pass@www.udemy.com/course/foo/")
    ).toThrow(/credentials/i);
    expect(() =>
      detectCoursePlatform("https://www.youtube.com/watch?v=abc")
    ).toThrow(/playlist/i);
  });

  it("blocks private, loopback, link-local, and metadata IPs (SSRF protection)", () => {
    const blocked = [
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.1",
      "192.168.1.10",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "::ffff:127.0.0.1",
      "fe80::1",
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip), `${ip} must be blocked`).toBe(true);
    }
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("142.250.190.78")).toBe(false);
  });

  it("parses ISO 8601, clock, and human durations accurately without guessing", () => {
    expect(parseIso8601Duration("PT1H23M45S")).toBe(5025);
    expect(parseIso8601Duration("PT16M5S")).toBe(965);
    expect(parseClockDuration("05:25")).toBe(325);
    expect(parseClockDuration("1:02:30")).toBe(3750);
    expect(parseHumanDuration("1h 25m")).toBe(5100);
    expect(parseHumanDuration("unknown")).toBeUndefined();
    expect(parseIso8601Duration("")).toBeUndefined();
    expect(formatDurationSeconds(5025)).toBe("1h 23m");
  });

  it("extracts Udemy curriculum from JSON-LD preserving order and durations", () => {
    const html = `<!doctype html><html><head>
      <script type="application/ld+json">${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Course",
        name: "The Complete JavaScript Course",
        description: "Modern JS course",
        image: "https://img-c.udemycdn.com/course/480x270/851712_fc61_6.jpg",
        hasCourseInstance: [{ instructor: [{ name: "Jonas Schmedtmann" }] }],
        syllabusSections: [
          {
            name: "JavaScript Fundamentals",
            hasPart: [
              { name: "Introduction", timeRequired: "PT5M25S", url: "/course/js/learn/1" },
              { name: "Hello World", timeRequired: "PT42S" },
            ],
          },
          {
            name: "Variables and Data Types",
            hasPart: [
              { name: "Values and Variables", timeRequired: "PT16M5S" },
              { name: "Data Types" },
            ],
          },
        ],
      })}</script>
    </head><body></body></html>`;

    const extracted = parseUdemyHtml(
      html,
      "https://www.udemy.com/course/the-complete-javascript-course/"
    );
    expect(extracted.extractionMethod).toBe("udemy_json_ld");
    expect(extracted.title).toBe("The Complete JavaScript Course");
    expect(extracted.instructor).toBe("Jonas Schmedtmann");
    expect(extracted.totalModules).toBe(2);
    expect(extracted.totalLessons).toBe(4);
    expect(extracted.lessonsMissingDuration).toBe(1);
    expect(extracted.totalDurationSeconds).toBe(325 + 42 + 965);
    expect(extracted.modules[0].lessons[0].title).toBe("Introduction");
    expect(extracted.modules[0].lessons[0].resourceUrl).toBe(
      "https://www.udemy.com/course/js/learn/1"
    );
  });

  it("extracts Udemy curriculum from embedded JSON and rendered HTML DOM fallback", () => {
    const embeddedHtml = `<html><head><meta property="og:title" content="JS Masterclass" /></head><body>
      <div data-module-args='${JSON.stringify({
        sections: [
          {
            title: "Section 1: Basics",
            items: [
              { title: "Welcome", content_length: 120, url: "/course/js/1" },
              { title: "Setup", content_length_text: "04:10" },
            ],
          },
        ],
      })}'></div></body></html>`;
    const fromEmbedded = parseUdemyHtml(
      embeddedHtml,
      "https://www.udemy.com/course/js-masterclass/"
    );
    expect(fromEmbedded.extractionMethod).toBe("udemy_embedded_json");
    expect(fromEmbedded.totalLessons).toBe(2);
    expect(fromEmbedded.totalDurationSeconds).toBe(120 + 250);

    const domHtml = `<html><head><title>DOM Course | Udemy</title></head><body>
      <div data-purpose="curriculum-section">
        <span data-purpose="section-title">Intro Module</span>
        <div data-purpose="lecture-item">
          <a href="/course/dom/1"><span data-purpose="item-title">First Lecture</span></a>
          <span data-purpose="duration">06:09</span>
        </div>
      </div>
    </body></html>`;
    const fromDom = parseUdemyHtml(domHtml, "https://www.udemy.com/course/dom/");
    expect(fromDom.extractionMethod).toBe("udemy_html_dom");
    expect(fromDom.modules[0].title).toBe("Intro Module");
    expect(fromDom.modules[0].lessons[0].durationSeconds).toBe(369);
  });

  it("detects Cloudflare/anti-bot blocking and surfaces syllabus fallback flag", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<html><title>Just a moment...</title></html>", {
        status: 403,
        headers: { "cf-mitigated": "challenge" },
      })
    );
    try {
      await expect(
        safeFetchText("https://93.184.216.34/course/test/")
      ).rejects.toMatchObject({
        code: "BLOCKED_BY_PLATFORM",
        allowSyllabusFallback: true,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("imports paginated YouTube playlist videos via official API v3 with one default module", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const u = new URL(String(input));
      if (u.pathname.endsWith("/playlists")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                snippet: {
                  title: "TypeScript Full Course",
                  description: "TS Playlist",
                  channelTitle: "Code Channel",
                  thumbnails: { high: { url: "https://i.ytimg.com/vi/abc/hq.jpg" } },
                },
              },
            ],
          })
        );
      }
      if (u.pathname.endsWith("/playlistItems")) {
        if (!u.searchParams.get("pageToken")) {
          return new Response(
            JSON.stringify({
              nextPageToken: "PAGE_2",
              items: [
                {
                  snippet: {
                    title: "Lesson 1: Intro",
                    position: 0,
                    resourceId: { videoId: "vid1" },
                  },
                  status: { privacyStatus: "public" },
                },
                {
                  snippet: {
                    title: "Private video",
                    position: 1,
                    resourceId: { videoId: "priv1" },
                  },
                  status: { privacyStatus: "private" },
                },
              ],
            })
          );
        }
        return new Response(
          JSON.stringify({
            items: [
              {
                snippet: {
                  title: "Lesson 2: Generics",
                  position: 2,
                  resourceId: { videoId: "vid2" },
                },
                status: { privacyStatus: "public" },
              },
            ],
          })
        );
      }
      if (u.pathname.endsWith("/videos")) {
        return new Response(
          JSON.stringify({
            items: [
              { id: "vid1", contentDetails: { duration: "PT10M0S" } },
              { id: "vid2", contentDetails: { duration: "PT15M30S" } },
            ],
          })
        );
      }
      return new Response("not found", { status: 404 });
    });

    try {
      const result = await extractYouTubePlaylist(
        "PL_TEST",
        "https://www.youtube.com/playlist?list=PL_TEST",
        { apiKey: "fake-test-key" }
      );
      expect(result.platform).toBe("YouTube");
      expect(result.totalModules).toBe(1);
      expect(result.modules[0].title).toBe("Playlist Videos");
      expect(result.totalLessons).toBe(2);
      expect(result.totalDurationSeconds).toBe(600 + 930);
      expect(result.modules[0].lessons[0].title).toBe("Lesson 1: Intro");
      expect(result.modules[0].lessons[1].title).toBe("Lesson 2: Generics");
      expect(result.warnings.some((w) => w.includes("Skipped 1 private"))).toBe(
        true
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("fails clearly when YOUTUBE_API_KEY is missing", async () => {
    await expect(
      extractYouTubePlaylist(
        "PL_TEST",
        "https://www.youtube.com/playlist?list=PL_TEST",
        { apiKey: "" }
      )
    ).rejects.toMatchObject({
      code: "MISSING_API_KEY",
      allowSyllabusFallback: true,
    });
  });

  it("parses copy-pasted Udemy syllabus text deterministically", () => {
    const sample = `
      01:15
      Section 1: JavaScript Fundamentals
      Introduction
      05:25
      Hello World
      00:42
      JavaScript Overview — 06:09
      Variables and Data Types
      4 lectures • 45min
      1. Values and Variables — 16:05
      2. Data Types (12:30)
      Quiz 1: Check Your Understanding
      5 questions
      Coding Exercise 1: BMI Challenge
      Reading Notes
      Article
      Long Deep Dive 1:02:30
    `;
    const parsed = parseSyllabusText({
      text: sample,
      title: "The Complete JavaScript Course",
      platform: "Udemy",
      sourceUrl: "https://www.udemy.com/course/the-complete-javascript-course/",
    });
    expect(parsed.totalModules).toBe(2);
    expect(parsed.totalLessons).toBe(9);
    // Standalone orphan "01:15" at the very top MUST NEVER become a lesson title!
    expect(parsed.modules[0].lessons[0]).toMatchObject({
      title: "Introduction",
      durationSeconds: 325,
    });
    expect(parsed.modules[1].lessons[1]).toMatchObject({
      title: "Data Types",
      durationSeconds: 750,
    });
    expect(parsed.modules[1].lessons[2].description).toContain("Quiz");
    expect(parsed.modules[1].lessons[3].description).toContain("Coding Exercise");
    expect(parsed.modules[1].lessons[4].description).toContain("Article");
    expect(parsed.modules[1].lessons[5].durationSeconds).toBe(3750);
    expect(parsed.lessonsMissingDuration).toBe(3);
    expect(parsed.warnings.some((w) => w.includes("Ignored 1 unmatched"))).toBe(true);
  });

  it("ships a minimal-permission Manifest V3 Chrome extension with no cookies or host bypasses", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const manifestPath = path.resolve(
      process.cwd(),
      "extension/dayflow-course-importer/manifest.json"
    );
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(["activeTab", "scripting"]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.permissions).not.toContain("cookies");
  });

  it("links See Documentation to the verified GitHub extension README and supports independent module collapse/expand", async () => {
    expect(EXTENSION_DOCS_URL).toBe(
      "https://github.com/HWKDS/DayFlow/blob/main/extension/dayflow-course-importer/README.md"
    );

    const fs = await import("node:fs");
    const path = await import("node:path");
    const dialogSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/courses/ImportCourseDialog.tsx"),
      "utf-8"
    );
    expect(dialogSrc).toContain("See Documentation");
    expect(dialogSrc).toContain("EXTENSION_DOCS_URL");
    expect(dialogSrc).toContain('target="_blank"');
    expect(dialogSrc).toContain('rel="noopener noreferrer"');
    expect(dialogSrc).toContain("Expand All");
    expect(dialogSrc).toContain("Collapse All");
    expect(dialogSrc).toContain("aria-expanded={expanded}");

    // Pure state behavior: initially all expanded, independent toggles, Expand All / Collapse All
    const ids = ["0:Intro", "1:Variables", "2:Functions"];
    const initial = createAllExpandedMap(ids);
    expect(initial).toEqual({
      "0:Intro": true,
      "1:Variables": true,
      "2:Functions": true,
    });

    const afterOneToggle = toggleModuleExpanded(initial, "1:Variables");
    expect(afterOneToggle["0:Intro"]).toBe(true);
    expect(afterOneToggle["1:Variables"]).toBe(false);
    expect(afterOneToggle["2:Functions"]).toBe(true);

    // Reordering keys preserves each module's independent state
    const reordered = ["2:Functions", "1:Variables", "0:Intro"];
    expect(reordered.map((id) => afterOneToggle[id])).toEqual([true, false, true]);

    const allCollapsed = createAllCollapsedMap(ids);
    expect(Object.values(allCollapsed).every((v) => v === false)).toBe(true);

    const allExpandedAgain = createAllExpandedMap(ids);
    expect(Object.values(allExpandedAgain).every((v) => v === true)).toBe(true);

    // Module duration calculation
    expect(
      getModuleDurationSeconds({
        lessons: [
          { title: "A", durationSeconds: 325, order: 0 },
          { title: "B", order: 1 },
          { title: "C", durationSeconds: 95, order: 2 },
        ],
      })
    ).toBe(420);
  });

  it("rejects unauthenticated requests to import API endpoints with 401", async () => {
    const previewRes = await previewRoute(
      new NextRequest("http://localhost:3000/api/courses/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://www.udemy.com/course/test/" }),
      })
    );
    expect(previewRes.status).toBe(401);

    const confirmRes = await confirmRoute(
      new NextRequest("http://localhost:3000/api/courses/import/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(confirmRes.status).toBe(401);
  });
});

describe("Phase 11 — Course Import MongoDB Persistence", () => {
  let userId: string;

  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    userId = await createTestUser("importer@dayflow.local");
  });

  it("imports full course, modules, lessons, durations, prevents duplicates, and updates progress", async () => {
    const payload = {
      platform: "Udemy" as const,
      sourceUrl: "https://www.udemy.com/course/the-complete-javascript-course/",
      title: "The Complete JavaScript Course",
      instructor: "Jonas Schmedtmann",
      thumbnailUrl: "https://img-c.udemycdn.com/course/480x270/851712_fc61_6.jpg",
      modules: [
        {
          title: "JavaScript Fundamentals",
          order: 0,
          lessons: [
            { title: "Introduction", durationSeconds: 325, order: 0 },
            { title: "Hello World", durationSeconds: 42, order: 1 },
          ],
        },
        {
          title: "Variables and Data Types",
          order: 1,
          lessons: [
            { title: "Values and Variables", durationSeconds: 965, order: 0 },
          ],
        },
      ],
    };

    const imported = await importCourseIntoDatabase(userId, payload);
    expect(imported.title).toBe("The Complete JavaScript Course");
    expect(imported.modules).toHaveLength(2);
    expect(imported.totalLessons).toBe(3);
    expect(imported.completedLessons).toBe(0);
    expect(imported.totalDurationSeconds).toBe(325 + 42 + 965);
    expect(imported.modules[0].lessons[0].durationSeconds).toBe(325);
    expect(imported.modules[0].lessons[0].completed).toBe(false);

    // Duplicate detection rejects re-import with 409
    const dup = await findDuplicateCourse(userId, payload.sourceUrl);
    expect(dup).not.toBeNull();
    await expect(importCourseIntoDatabase(userId, payload)).rejects.toMatchObject({
      statusCode: 409,
    });

    // Completing an imported lesson recalculates module & course progress
    const firstLessonId = imported.modules[0].lessons[0].id;
    await updateLesson(userId, firstLessonId, { completed: true });
    const updated = await getCourseById(userId, imported.id);
    expect(updated.completedLessons).toBe(1);
    expect(updated.modules[0].completedLessons).toBe(1);
    expect(updated.modules[0].percentage).toBe(50);
    expect(updated.percentage).toBe(33);
  });
});
