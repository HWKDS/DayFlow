/**
 * DAYFLOW Course Helper — Manifest V3 Popup Script.
 * Uses the shared pure extractor function from extractor.js via chrome.scripting.
 */

let lastExtracted = null;

function formatTotal(seconds) {
  if (!seconds || seconds <= 0) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m`;
  return `${seconds}s`;
}

function showStatus(msg, isError = false) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.className = isError ? "status error" : "status";
}

function formatSources(sourceCounts) {
  if (!sourceCounts) return "none";
  const parts = Object.entries(sourceCounts)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name.replace(/_/g, " ")} (${count})`);
  return parts.length > 0 ? parts.join(", ") : "none";
}

function formatExamples(examples) {
  if (!Array.isArray(examples) || examples.length === 0) return "none";
  return examples
    .map((ex) => `${ex.raw} → ${ex.seconds}s`)
    .join(", ");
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
      func: globalThis.DAYFLOW_READ_VISIBLE_CURRICULUM,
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

    if (result.diagnostics) {
      document.getElementById("diagSections").textContent = String(result.diagnostics.totalSections);
      document.getElementById("diagItems").textContent = String(result.diagnostics.totalItems);
      document.getElementById("diagWithDur").textContent = String(result.diagnostics.itemsWithDuration);
      document.getElementById("diagWithoutDur").textContent = String(result.diagnostics.itemsWithoutDuration);
      document.getElementById("diagAmbiguous").textContent = String(result.diagnostics.ambiguousItems);
      document.getElementById("diagSources").textContent = formatSources(result.diagnostics.sourceCounts);
      document.getElementById("diagExamples").textContent = formatExamples(result.diagnostics.durationExamples);
      document.getElementById("diagnostics").classList.remove("hidden");
    }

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
