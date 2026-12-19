/**
 * Pure, strictly read-only Udemy visible DOM curriculum extractor.
 * Shared between the Chrome extension (`popup.js` injects it via `chrome.scripting`)
 * and automated Node DOM fixture tests — zero cookies, zero private APIs, zero bypass.
 */
(function (root) {
  function readVisibleUdemyCurriculum() {
    function normalizeText(raw) {
      return String(raw || "")
        .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function parseClockDuration(raw) {
      var s = normalizeText(raw);
      if (!s) return undefined;
      var exact = s.match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})$/);
      if (!exact) return undefined;
      var h = Number(exact[1] || 0);
      var m = Number(exact[2] || 0);
      var sec = Number(exact[3] || 0);
      if (sec >= 60 || (exact[1] && m >= 60)) return undefined;
      var total = h * 3600 + m * 60 + sec;
      return total > 0 ? total : undefined;
    }

    function extractClockFromText(raw) {
      var s = normalizeText(raw);
      if (!s) return [];
      var matches = s.match(/\b(?:\d{1,3}:)?\d{1,2}:\d{2}\b/g) || [];
      var parsed = [];
      for (var i = 0; i < matches.length; i++) {
        var secs = parseClockDuration(matches[i]);
        if (secs !== undefined && parsed.indexOf(secs) === -1) {
          parsed.push(secs);
        }
      }
      return parsed;
    }

    function parseIsoDuration(iso) {
      var s = normalizeText(iso);
      var m = s.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
      if (!m) return undefined;
      var total =
        Number(m[1] || 0) * 86400 +
        Number(m[2] || 0) * 3600 +
        Number(m[3] || 0) * 60 +
        Math.round(Number(m[4] || 0));
      return total > 0 ? total : undefined;
    }

    function getElementText(el) {
      if (!el) return "";
      var txt = el.textContent;
      if ((txt === undefined || txt === null || txt === "") && typeof el.innerText === "string") {
        txt = el.innerText;
      }
      return normalizeText(txt);
    }

    function parseCompactHumanDuration(raw) {
      var s = normalizeText(raw).toLowerCase();
      if (!s) return undefined;
      if (/\b(?:questions?|pages?|lectures?|videos?|lessons?)\b/i.test(s)) return undefined;
      // Strict whole-string match for tokens like: 11min, 5min, 45sec, 1hr 20min, 1hr 2min, 1h 20m, 1h 20m 30s
      var strict = s.match(
        /^(?:(\d+)\s*(?:h|hr|hrs|hour|hours)\s*)?(?:(\d+)\s*(?:m|min|mins|minute|minutes)\s*)?(?:(\d+)\s*(?:s|sec|secs|second|seconds))?$/
      );
      if (!strict) return undefined;
      if (!strict[1] && !strict[2] && !strict[3]) return undefined;
      var h = Number(strict[1] || 0);
      var m = Number(strict[2] || 0);
      var sec = Number(strict[3] || 0);
      var total = h * 3600 + m * 60 + sec;
      return total > 0 ? total : undefined;
    }

    function parseDurationText(raw) {
      var s = normalizeText(raw);
      if (!s) return undefined;
      if (/\b(?:questions?|pages?|lectures?|videos?|lessons?)\b/i.test(s)) return undefined;
      var exactClock = parseClockDuration(s);
      if (exactClock !== undefined) return exactClock;
      var compactHuman = parseCompactHumanDuration(s);
      if (compactHuman !== undefined) return compactHuman;
      var clocks = extractClockFromText(s);
      if (clocks.length === 1) return clocks[0];
      return undefined;
    }

    function parseAccessibleDuration(raw) {
      var s = normalizeText(raw).toLowerCase();
      if (!s) return undefined;
      var clocks = extractClockFromText(s);
      if (clocks.length === 1) return clocks[0];
      var iso = parseIsoDuration(s);
      if (iso !== undefined) return iso;
      var total = 0;
      var matched = false;
      var hr = s.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/);
      var mn = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
      var sc = s.match(/(\d+)\s*(?:s|sec|secs|second|seconds)\b/);
      if (hr) { total += Number(hr[1]) * 3600; matched = true; }
      if (mn) { total += Number(mn[1]) * 60; matched = true; }
      if (sc) { total += Number(sc[1]); matched = true; }
      return matched && total > 0 ? total : undefined;
    }

    // Collect optional publicly embedded JSON-LD durations keyed by normalized title
    var jsonLdDurations = Object.create(null);
    var ldScripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var ls = 0; ls < ldScripts.length; ls++) {
      try {
        var ld = JSON.parse(ldScripts[ls].textContent || "");
        var nodes = Array.isArray(ld) ? ld : (ld && Array.isArray(ld["@graph"]) ? ld["@graph"] : [ld]);
        nodes.forEach(function (node) {
          var secs = node && node.syllabusSections ? node.syllabusSections : (node && node.hasPart ? node.hasPart : []);
          if (!Array.isArray(secs)) return;
          secs.forEach(function (sec) {
            var parts = sec && Array.isArray(sec.hasPart) ? sec.hasPart : [];
            parts.forEach(function (part) {
              if (part && part.name && part.timeRequired) {
                var d = parseIsoDuration(part.timeRequired);
                if (d !== undefined) {
                  var key = normalizeText(part.name).toLowerCase();
                  if (jsonLdDurations[key] === undefined) jsonLdDurations[key] = d;
                  else if (jsonLdDurations[key] !== d) jsonLdDurations[key] = -1; // ambiguous
                }
              }
            });
          });
        });
      } catch (_e) {
        // Ignore invalid JSON-LD blocks
      }
    }

    /**
     * Extracts individual duration ONLY from within a single lecture row element,
     * never from its parent section header.
     */
    function extractLectureDuration(lecEl, lTitle, headerEl) {
      // Source 0 (Primary for current Udemy DOM): Own metadata container inside curriculum item
      // e.g. <li class="curriculum-item-link--curriculum-item--OVP5S">
      //        <div class="ud-text-xs curriculum-item-link--metadata--XK804"><span>11min</span></div>
      //      </li>
      var metadataContainers = Array.from(
        lecEl.querySelectorAll('[class*="curriculum-item-link--metadata"]')
      ).filter(function (metaEl) {
        return !headerEl || !headerEl.contains(metaEl);
      });
      if (metadataContainers.length > 0) {
        var metaHits = [];
        for (var mc = 0; mc < metadataContainers.length; mc++) {
          var metaEl = metadataContainers[mc];
          var spanEls = Array.from(metaEl.querySelectorAll("span"));
          var targetEls = spanEls.length > 0 ? spanEls : [metaEl];
          for (var sp = 0; sp < targetEls.length; sp++) {
            var spTxt = getElementText(targetEls[sp]);
            if (!spTxt) continue;
            if (/\b(?:questions?|pages?|lectures?|videos?|lessons?)\b/i.test(spTxt)) continue;
            var metaClocks = extractClockFromText(spTxt);
            if (metaClocks.length > 1) {
              return { seconds: undefined, raw: "", source: "ambiguous", ambiguous: true };
            }
            var parsedMeta = parseDurationText(spTxt);
            if (parsedMeta !== undefined) {
              var alreadySeen = metaHits.some(function (hit) { return hit.seconds === parsedMeta; });
              if (!alreadySeen) {
                metaHits.push({ seconds: parsedMeta, raw: spTxt });
              }
            }
          }
        }
        if (metaHits.length === 1) {
          return {
            seconds: metaHits[0].seconds,
            raw: metaHits[0].raw,
            source: "curriculum_metadata",
            ambiguous: false,
          };
        }
        if (metaHits.length > 1) {
          return { seconds: undefined, raw: "", source: "ambiguous", ambiguous: true };
        }
      }

      // Source 1: Explicit duration / content-summary selectors (including CSS-module partial names)
      var directSelectors = [
        '[data-purpose="content-summary"]',
        '[data-purpose="duration"]',
        '[data-purpose*="item-content-summary"]',
        '[data-purpose*="lecture-duration"]',
        '[class*="content-summary"]',
        '[class*="item-length"]',
        '[class*="duration"]',
        "time",
      ];
      for (var i = 0; i < directSelectors.length; i++) {
        var el = lecEl.querySelector(directSelectors[i]);
        if (!el) continue;
        if (headerEl && headerEl.contains(el)) continue;
        var dtAttr = el.getAttribute("datetime");
        if (dtAttr) {
          var isoDur = parseIsoDuration(dtAttr) || parseClockDuration(dtAttr);
          if (isoDur !== undefined) {
            return { seconds: isoDur, raw: normalizeText(dtAttr), source: "time_datetime", ambiguous: false };
          }
        }
        var txt = getElementText(el);
        // Ignore quiz question counts ("5 questions") or page counts ("2 pages")
        if (/\b(?:questions?|pages?|lectures?|videos?|lessons?)\b/i.test(txt)) continue;
        var directClocks = extractClockFromText(txt);
        if (directClocks.length === 1) {
          return { seconds: directClocks[0], raw: txt, source: "duration_element", ambiguous: false };
        }
        if (directClocks.length > 1) {
          return { seconds: undefined, raw: "", source: "ambiguous", ambiguous: true };
        }
        var human = parseDurationText(txt) || parseAccessibleDuration(txt);
        if (human !== undefined) {
          return { seconds: human, raw: txt, source: "duration_element", ambiguous: false };
        }
      }

      // Source 2: Any leaf span/div inside the lecture row whose text is strictly a clock or compact duration
      var candidates = lecEl.querySelectorAll("span, div, small");
      var leafHits = [];
      for (var c = 0; c < candidates.length; c++) {
        var node = candidates[c];
        if (node.children && node.children.length > 0) continue;
        var cTxt = getElementText(node);
        var exact = parseClockDuration(cTxt) || parseCompactHumanDuration(cTxt);
        if (exact !== undefined && !leafHits.some(function (h) { return h.seconds === exact; })) {
          leafHits.push({ seconds: exact, raw: cTxt });
        }
      }
      if (leafHits.length === 1) {
        return { seconds: leafHits[0].seconds, raw: leafHits[0].raw, source: "leaf_clock_text", ambiguous: false };
      }
      if (leafHits.length > 1) {
        return { seconds: undefined, raw: "", source: "ambiguous", ambiguous: true };
      }

      // Source 3: Accessible aria-label / title attributes on row or children
      var attrNodes = [lecEl].concat(Array.from(lecEl.querySelectorAll("[aria-label], [title]")));
      var attrHits = [];
      for (var a = 0; a < attrNodes.length; a++) {
        var attrs = [attrNodes[a].getAttribute("aria-label"), attrNodes[a].getAttribute("title")];
        for (var k = 0; k < attrs.length; k++) {
          if (!attrs[k]) continue;
          var parsedAttr = parseAccessibleDuration(attrs[k]);
          if (parsedAttr !== undefined && !attrHits.some(function (h) { return h.seconds === parsedAttr; })) {
            attrHits.push({ seconds: parsedAttr, raw: normalizeText(attrs[k]) });
          }
        }
      }
      if (attrHits.length === 1) {
        return { seconds: attrHits[0].seconds, raw: attrHits[0].raw, source: "accessible_label", ambiguous: false };
      }
      if (attrHits.length > 1) {
        return { seconds: undefined, raw: "", source: "ambiguous", ambiguous: true };
      }

      // Source 4: Structured JSON-LD already embedded in rendered page (unambiguous title match)
      var normTitle = normalizeText(lTitle).toLowerCase();
      if (jsonLdDurations[normTitle] !== undefined) {
        if (jsonLdDurations[normTitle] === -1) {
          return { seconds: undefined, raw: "", source: "ambiguous", ambiguous: true };
        }
        return {
          seconds: jsonLdDurations[normTitle],
          raw: jsonLdDurations[normTitle] + "s",
          source: "json_ld",
          ambiguous: false,
        };
      }

      return { seconds: undefined, raw: "", source: "none", ambiguous: false };
    }

    var title =
      normalizeText(document.querySelector('meta[property="og:title"]')?.getAttribute("content")) ||
      normalizeText(document.querySelector("h1")?.textContent) ||
      normalizeText(document.title.replace(/\s*\|\s*Udemy\s*$/i, ""));

    var description =
      normalizeText(document.querySelector('meta[property="og:description"]')?.getAttribute("content")) ||
      normalizeText(document.querySelector('meta[name="description"]')?.getAttribute("content")) ||
      "";

    var thumbnailUrl =
      normalizeText(document.querySelector('meta[property="og:image"]')?.getAttribute("content")) || "";

    var instructor =
      normalizeText(document.querySelector('[data-purpose="instructor-name-top"] a')?.textContent) ||
      normalizeText(document.querySelector('[data-purpose="instructor-name-top"]')?.textContent) ||
      "";

    // Filter out nested duplicate section matches
    var rawSectionEls = Array.from(
      document.querySelectorAll('[data-purpose^="section-panel"], [data-purpose="curriculum-section"]')
    );
    var sectionEls = rawSectionEls.filter(function (el) {
      return !rawSectionEls.some(function (other) {
        return other !== el && other.contains(el);
      });
    });

    var warnings = [];
    var modules = [];
    var totalDurationSeconds = 0;
    var totalLessons = 0;
    var lessonsWithDuration = 0;
    var ambiguousCount = 0;
    var collapsedCount = 0;
    var sourceCounts = {
      curriculum_metadata: 0,
      duration_element: 0,
      time_datetime: 0,
      leaf_clock_text: 0,
      accessible_label: 0,
      json_ld: 0,
    };
    var durationExamples = [];

    sectionEls.forEach(function (secEl) {
      var headerEl = secEl.querySelector('h3, [data-purpose="section-title"]');
      var secTitle =
        normalizeText(secEl.querySelector('[data-purpose="section-title"]')?.textContent) ||
        normalizeText(secEl.querySelector("h3 button span")?.textContent) ||
        normalizeText(secEl.querySelector("h3")?.textContent);

      if (!secTitle) return;

      var btn = secEl.querySelector("button[aria-expanded]");
      if (btn && btn.getAttribute("aria-expanded") === "false") {
        collapsedCount++;
      }

      // Collect lecture rows strictly inside the section, skipping section header & nested duplicates
      var rawLectureEls = Array.from(
        secEl.querySelectorAll(
          'li[class*="curriculum-item-link--curriculum-item"], [data-purpose="lecture-item"], [data-purpose="curriculum-item"], li'
        )
      ).filter(function (el) {
        return !headerEl || !headerEl.contains(el);
      });

      var lectureEls = rawLectureEls.filter(function (el) {
        return !rawLectureEls.some(function (other) {
          return other !== el && other.contains(el);
        });
      });

      var lessons = [];
      lectureEls.forEach(function (lecEl) {
        var lTitle =
          normalizeText(lecEl.querySelector('[data-purpose="item-title"]')?.textContent) ||
          normalizeText(lecEl.querySelector('[class*="curriculum-item-link--curriculum-item-title"]')?.textContent) ||
          normalizeText(lecEl.querySelector('[class*="curriculum-item-title"]')?.textContent) ||
          normalizeText(lecEl.querySelector('[class*="title"]')?.textContent) ||
          normalizeText(lecEl.querySelector("a, button")?.textContent);

        if (!lTitle || parseDurationText(lTitle) !== undefined) return;
        // Skip pure section metadata items like "12 lectures • 1hr 45min"
        if (/^\d+\s+(?:lectures?|videos?|lessons?)\b/i.test(lTitle)) return;

        var durInfo = extractLectureDuration(lecEl, lTitle, headerEl);
        if (durInfo.ambiguous) ambiguousCount++;

        var href = lecEl.querySelector("a")?.getAttribute("href");
        var resourceUrl = "";
        if (href) {
          try {
            var abs = new URL(href, location.origin);
            if (abs.protocol === "https:") resourceUrl = abs.toString();
          } catch (_e) {
            resourceUrl = "";
          }
        }

        var rawText = normalizeText(lecEl.textContent).toLowerCase();
        var lectureType = "";
        if (rawText.indexOf("coding exercise") !== -1 || /^coding exercise/i.test(lTitle)) {
          lectureType = "Coding Exercise";
        } else if (/\b\d+\s+questions?\b/.test(rawText) || /^quiz\b/i.test(lTitle)) {
          lectureType = "Quiz";
        } else if (/\barticle\b/.test(rawText)) {
          lectureType = "Article";
        }

        if (durInfo.seconds !== undefined) {
          totalDurationSeconds += durInfo.seconds;
          lessonsWithDuration++;
          if (sourceCounts[durInfo.source] !== undefined) {
            sourceCounts[durInfo.source]++;
          }
          if (durationExamples.length < 6 && durInfo.raw) {
            durationExamples.push({
              raw: durInfo.raw,
              seconds: durInfo.seconds,
              title: lTitle,
            });
          }
        }

        lessons.push({
          title: lTitle,
          description: lectureType ? "Type: " + lectureType : "",
          resourceUrl: resourceUrl,
          durationSeconds: durInfo.seconds,
          order: lessons.length,
        });
      });

      if (lessons.length > 0) {
        totalLessons += lessons.length;
        modules.push({
          title: secTitle,
          description: "",
          order: modules.length,
          lessons: lessons,
        });
      }
    });

    if (collapsedCount > 0) {
      warnings.push(
        collapsedCount +
          ' section(s) appear collapsed. Click "Expand all sections" on Udemy and extract again for the complete curriculum.'
      );
    }
    if (totalLessons > 0 && lessonsWithDuration === 0) {
      warnings.push(
        "No individual lecture durations were detected in the visible DOM. Check that sections are expanded before importing."
      );
    }
    if (ambiguousCount > 0) {
      warnings.push(
        ambiguousCount +
          " item(s) had ambiguous duration metadata and were left blank rather than guessed."
      );
    }

    var hostname = location.hostname || "";
    return {
      platform: hostname.indexOf("udemy.com") !== -1
        ? "Udemy"
        : hostname.indexOf("coursera.org") !== -1
          ? "Coursera"
          : "Other",
      sourceUrl: location.origin + location.pathname,
      title: title || "Imported Course",
      description: description,
      instructor: instructor,
      thumbnailUrl: thumbnailUrl,
      modules: modules,
      totalModules: modules.length,
      totalLessons: totalLessons,
      lessonsWithDuration: lessonsWithDuration,
      lessonsMissingDuration: Math.max(0, totalLessons - lessonsWithDuration),
      totalDurationSeconds: totalDurationSeconds,
      extractionMethod: "browser_extension",
      warnings: warnings,
      diagnostics: {
        totalSections: sectionEls.length,
        totalItems: totalLessons,
        itemsWithDuration: lessonsWithDuration,
        itemsWithoutDuration: Math.max(0, totalLessons - lessonsWithDuration),
        ambiguousItems: ambiguousCount,
        sourceCounts: sourceCounts,
        durationExamples: durationExamples,
      },
    };
  }

  root.DAYFLOW_READ_VISIBLE_CURRICULUM = readVisibleUdemyCurriculum;
})(typeof globalThis !== "undefined" ? globalThis : this);
