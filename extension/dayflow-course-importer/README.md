# DAYFLOW Course Helper (Chrome Extension)

A lightweight **Manifest V3** Chrome extension that reads publicly visible course curriculum information already rendered in your active browser tab and copies structured JSON for one-click import into **DAYFLOW**.

---

## Installation

1. Open **Google Chrome**.
2. Navigate to `chrome://extensions` in the address bar.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked**.
5. Select the `extension/dayflow-course-importer` folder inside your DAYFLOW project (`D:\Coding\DayFlow\extension\dayflow-course-importer`).
6. Confirm that **DAYFLOW Course Helper** appears in your extensions list. *(Tip: pin it from the puzzle-piece toolbar icon for quick access.)*

---

## Importing a Udemy Course

1. Open the desired Udemy course landing page normally in Chrome.
2. Scroll to **Course content** and expand all curriculum sections using Udemy's **Expand all sections** button.
3. Click the **DAYFLOW Course Helper** extension icon in Chrome's toolbar.
4. Click **Extract Visible Curriculum**.
5. Review the detected **modules**, **lessons**, **durations**, and any **warnings** in the popup.
6. Click **Copy JSON for DAYFLOW**.
7. Open **DAYFLOW → Courses → Import Course**.
8. Select the **Extension JSON** tab.
9. Paste the copied JSON into the text box and click **Import Course**.
10. Review the extracted curriculum preview (use **Expand All**, **Collapse All**, or individual module headers to inspect sections) and click **Import Entire Course**.

---

## Important Explanations

- **Visible content only:** The extension reads only curriculum information visibly rendered in your current browser tab.
- **Privacy & safety:** It requests only `activeTab` and `scripting` permissions. It does **not** read cookies, login credentials, or local storage.
- **No video downloads or private APIs:** It does **not** download course videos, access private video-player APIs, or bypass anti-bot/CAPTCHA protections.
- **Expand all sections first:** Udemy hides collapsed lecture lists from the DOM. Always click **Expand all sections** before extracting; otherwise the extracted curriculum may be incomplete.

---

## Reloading the Extension After Updates

1. Pull or download the latest changes to `extension/dayflow-course-importer`.
2. Open `chrome://extensions`.
3. Locate **DAYFLOW Course Helper** and click the circular **Reload** icon on its card.
4. Refresh your open Udemy tab before extracting again.

---

## Troubleshooting

- **Missing lessons or fewer modules than expected:**
  - Make sure you clicked **Expand all sections** on Udemy and scrolled down so all lazy-rendered sections are visible before clicking **Extract Visible Curriculum**.
  - Check the popup warnings — collapsed sections are flagged automatically.
- **Missing durations:**
  - Quizzes, articles, coding exercises, and some preview items do not always expose a video duration in the DOM. DAYFLOW preserves those items without inventing fake durations and requires confirmation before importing.
- **"No visible curriculum lessons detected":**
  - Confirm you are on a Udemy course landing page (not the checkout page or video player) and that at least one curriculum section is expanded.
  - Reload the extension and refresh the Udemy tab if you just installed it.
- **"Invalid JSON pasted":**
  - Make sure you pasted the **entire** output copied by **Copy JSON for DAYFLOW** without truncating or modifying braces `{ ... }`.
  - Use **Paste Syllabus** as an alternative if you prefer pasting plain copied curriculum text.
