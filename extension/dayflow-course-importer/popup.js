/**
 * DAYFLOW Course Helper — Manifest V3 Popup Script.
 * Injects a strictly read-only DOM extractor ONLY when the user clicks Extract,
 * reading content visibly rendered inside their active browser tab.
 */

let lastExtracted = null;

function formatTotal(seconds) {
  if (!seconds || seconds <= 0) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

function showStatus(msg, isError = false) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.className = isError ? "status error" : "status";
}

/**
 * Pure read-only function executed inside the active tab via chrome.scripting.
 * Never reads cookies, localStorage, auth tokens, or calls private APIs.
 */
function readVisibleUdemyCurriculum() {
  function parseDuration(raw) {
    if (!raw) return undefined;
    const s = String(raw).trim();
    const clock = s.match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})$/);
    if (clock) {
      const h = Number(clock[1] || 0);
      const m = Number(clock[2] || 0);
      const sec = Number(clock[3] || 0);
      const total = h * 3600 + m * 60 + sec;
      return total > 0 ? total : undefined;
    }
    return undefined;
  }

  const title =
    document.querySelector('meta[property="og:title"]')?.getAttribute("content")?.trim() ||
    document.querySelector("h1")?.textContent?.trim() ||
    document.title.replace(/\s*\|\s*Udemy\s*$/i, "").trim();

  const description =
    document.querySelector('meta[property="og:description"]')?.getAttribute("content")?.trim() ||
    document.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ||
    "";

  const thumbnailUrl =
    document.querySelector('meta[property="og:image"]')?.getAttribute("content")?.trim() || "";

  const instructor =
    document.querySelector('[data-purpose="instructor-name-top"] a')?.textContent?.trim() ||
    document.querySelector('[data-purpose="instructor-name-top"]')?.textContent?.trim() ||
    "";

  const sectionEls = Array.from(
    document.querySelectorAll('[data-purpose^="section-panel"], [data-purpose="curriculum-section"]')
  );

  const warnings = [];
  const modules = [];
  let totalDurationSeconds = 0;
  let totalLessons = 0;
  let lessonsWithDuration = 0;
  let collapsedCount = 0;

  sectionEls.forEach((secEl) => {
    const secTitle =
      secEl.querySelector('[data-purpose="section-title"]')?.textContent?.trim() ||
      secEl.querySelector("h3 button span")?.textContent?.trim() ||
      secEl.querySelector("h3")?.textContent?.trim() ||
      "";

    if (!secTitle) return;

    const btn = secEl.querySelector("button[aria-expanded]");
    if (btn && btn.getAttribute("aria-expanded") === "false") {
      collapsedCount++;
    }

    const lectureEls = Array.from(
      secEl.querySelectorAll('[data-purpose="lecture-item"], [data-purpose="curriculum-item"], li')
    );

    const lessons = [];
    lectureEls.forEach((lecEl) => {
      const lTitle =
        lecEl.querySelector('[data-purpose="item-title"]')?.textContent?.trim() ||
        lecEl.querySelector('[class*="title"]')?.textContent?.trim() ||
        lecEl.querySelector("a, button")?.textContent?.trim() ||
        "";

      if (!lTitle || /^\d{1,2}:\d{2}(?::\d{2})?$/.test(lTitle)) return;

      const durText =
        lecEl.querySelector('[data-purpose="content-summary"], [data-purpose="duration"]')?.textContent?.trim() ||
        Array.from(lecEl.querySelectorAll("span"))
          .map((sp) => sp.textContent?.trim() || "")
          .find((txt) => /^\d{1,2}:\d{2}(?::\d{2})?$/.test(txt)) ||
        "";

      const durationSeconds = parseDuration(durText);
      const href = lecEl.querySelector("a")?.getAttribute("href");
      let resourceUrl = "";
      if (href) {
        try {
          const abs = new URL(href, location.origin);
          if (abs.protocol === "https:") resourceUrl = abs.toString();
        } catch {
          resourceUrl = "";
        }
      }

      const rawText = (lecEl.textContent || "").toLowerCase();
      let lectureType = "";
      if (rawText.includes("coding exercise") || /^coding exercise/i.test(lTitle)) {
        lectureType = "Coding Exercise";
      } else if (rawText.includes("questions") || /^quiz\b/i.test(lTitle)) {
        lectureType = "Quiz";
      } else if (rawText.includes("article")) {
        lectureType = "Article";
      }

      if (durationSeconds) {
        totalDurationSeconds += durationSeconds;
        lessonsWithDuration++;
      }

      lessons.push({
        title: lTitle,
        description: lectureType ? `Type: ${lectureType}` : "",
        resourceUrl,
        durationSeconds,
        order: lessons.length,
      });
    });

    if (lessons.length > 0) {
      totalLessons += lessons.length;
      modules.push({
        title: secTitle,
        description: "",
        order: modules.length,
        lessons,
      });
    }
  });

  if (collapsedCount > 0) {
    warnings.push(
      `${collapsedCount} section(s) appear collapsed. Click "Expand all sections" on Udemy and extract again for the complete curriculum.`
    );
  }

  return {
    platform: location.hostname.includes("udemy.com")
      ? "Udemy"
      : location.hostname.includes("coursera.org")
        ? "Coursera"
        : "Other",
    sourceUrl: location.origin + location.pathname,
    title: title || "Imported Course",
    description,
    instructor,
    thumbnailUrl,
    modules,
    totalModules: modules.length,
    totalLessons,
    lessonsWithDuration,
    lessonsMissingDuration: Math.max(0, totalLessons - lessonsWithDuration),
    totalDurationSeconds,
    extractionMethod: "browser_extension",
    warnings,
  };
}

document.getElementById("extractBtn").addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      showStatus("No active tab found.", true);
      return;
    }

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readVisibleUdemyCurriculum,
    });

    if (!result || result.totalLessons === 0) {
      showStatus(
        "No visible curriculum lessons detected. Make sure you are on a course landing page and have expanded the course sections.",
        true
      );
      return;
    }

    lastExtracted = result;
    document.getElementById("sumTitle").textContent = result.title;
    document.getElementById("sumInstructor").textContent = result.instructor || "—";
    document.getElementById("sumModules").textContent = String(result.totalModules);
    document.getElementById("sumLessons").textContent = String(result.totalLessons);
    document.getElementById("sumDurations").textContent = `${result.lessonsWithDuration}/${result.totalLessons}`;
    document.getElementById("sumTotalDur").textContent = formatTotal(result.totalDurationSeconds);

    const warnEl = document.getElementById("warnings");
    if (result.warnings && result.warnings.length > 0) {
      warnEl.textContent = result.warnings.join(" ");
      warnEl.classList.remove("hidden");
    } else {
      warnEl.classList.add("hidden");
    }

    document.getElementById("summary").classList.remove("hidden");
    showStatus("Extracted visible curriculum! Click Copy JSON, then paste it into DAYFLOW → Courses → Import Course → Extension JSON.");
  } catch (err) {
    showStatus(err?.message || "Failed to read active tab.", true);
  }
});

document.getElementById("copyBtn").addEventListener("click", async () => {
  if (!lastExtracted) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(lastExtracted, null, 2));
    showStatus("Copied JSON! Paste it inside DAYFLOW → Import Course → Extension JSON.");
  } catch {
    showStatus("Could not write to clipboard. Check browser clipboard permissions.", true);
  }
});
