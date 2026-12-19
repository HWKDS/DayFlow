# DAYFLOW Course Curriculum Helper (Chrome Extension — Manifest V3)

A tiny, privacy-first browser helper that reads **only publicly visible, already-rendered curriculum DOM** from your active course tab (e.g., Udemy) and copies structured JSON for one-click import into DAYFLOW.

## Security Guarantees
- Minimal permissions: `activeTab` and `scripting` only.
- Zero cookies, zero credentials, zero Udemy login tokens accessed.
- Zero background scripts, zero outbound network requests, zero anti-bot bypass.
- Only executes when you explicitly click **Extract Visible Curriculum**.

## How to Install (Load Unpacked)
1. Open Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** ON (top right).
3. Click **Load unpacked** and select `D:\Coding\DayFlow\extension\dayflow-course-importer`.

## How to Use
1. Open the Udemy course landing page normally in Chrome.
2. Scroll to **Course content** and click **Expand all sections**.
3. Click the **DAYFLOW Course Helper** extension icon → **Extract Visible Curriculum**.
4. Verify module count, lesson count, and total duration in the popup, then click **Copy JSON for DAYFLOW**.
5. In DAYFLOW, open **Courses → Import Course → Extension JSON**, paste, review completeness stats, and click **Import Entire Course**.
