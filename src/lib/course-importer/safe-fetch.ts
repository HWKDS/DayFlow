import dns from "node:dns/promises";
import net from "node:net";
import { CourseImportError } from "@/lib/course-importer/types";

const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Checks whether an IPv4 or IPv6 address belongs to private, loopback,
 * link-local, multicast, or reserved ranges to prevent SSRF attacks.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::" || lower === "0:0:0:0:0:0:0:1") return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
    // IPv4-mapped IPv6 ::ffff:127.0.0.1
    const v4Mapped = lower.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) return isPrivateOrReservedIp(v4Mapped[1]);
    return false;
  }

  return true;
}

export async function assertPublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new CourseImportError("Invalid URL format.", "INVALID_URL", 400);
  }

  if (parsed.protocol !== "https:") {
    throw new CourseImportError("Only HTTPS URLs are permitted.", "INVALID_URL", 400);
  }

  if (parsed.username || parsed.password) {
    throw new CourseImportError("Embedded credentials in URLs are not allowed.", "INVALID_URL", 400);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new CourseImportError("Local or internal hostnames are blocked.", "SSRF_BLOCKED", 403);
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new CourseImportError("Private or reserved IP addresses are blocked.", "SSRF_BLOCKED", 403);
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new CourseImportError("Could not resolve host domain.", "NETWORK_ERROR", 502);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new CourseImportError(
          "Domain resolved to a private or reserved IP address and was blocked.",
          "SSRF_BLOCKED",
          403
        );
      }
    }
  } catch (err) {
    if (err instanceof CourseImportError) throw err;
    throw new CourseImportError(
      `Failed to resolve domain "${host}".`,
      "NETWORK_ERROR",
      502
    );
  }

  return parsed;
}

function isAntiBotChallenge(status: number, headers: Headers, bodyText: string): boolean {
  const cfMitigated = headers.get("cf-mitigated")?.toLowerCase();
  if (cfMitigated === "challenge") return true;
  if (
    (status === 403 || status === 503) &&
    /just a moment\.\.\.|cf-browser-verification|attention required! \| cloudflare|captcha/i.test(
      bodyText.slice(0, 4000)
    )
  ) {
    return true;
  }
  return false;
}

export async function safeFetchText(
  initialUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    headers?: Record<string, string>;
    allowedDomains?: string[];
  }
): Promise<{ text: string; finalUrl: string; status: number; headers: Headers }> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = await assertPublicHttpsUrl(currentUrl);

    if (options?.allowedDomains && options.allowedDomains.length > 0) {
      const allowed = options.allowedDomains.some(
        (d) => parsed.hostname === d || parsed.hostname.endsWith(`.${d}`)
      );
      if (!allowed) {
        throw new CourseImportError(
          `Domain "${parsed.hostname}" is not allowed for this adapter.`,
          "UNSUPPORTED_DOMAIN",
          403
        );
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(parsed.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; DAYFLOW-CourseImporter/1.0)",
          Accept: "text/html,application/xhtml+xml,application/json",
          ...options?.headers,
        },
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new CourseImportError(
          `Request timed out after ${Math.round(timeoutMs / 1000)}s.`,
          "TIMEOUT",
          504,
          true
        );
      }
      throw new CourseImportError(
        `Network request failed: ${err instanceof Error ? err.message : "unknown error"}.`,
        "NETWORK_ERROR",
        502,
        true
      );
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new CourseImportError("Redirect response missing Location header.", "NETWORK_ERROR", 502);
      }
      currentUrl = new URL(location, parsed.toString()).toString();
      continue;
    }

    const contentLength = Number(res.headers.get("content-length") || "0");
    if (contentLength > maxBytes) {
      throw new CourseImportError(
        `Response exceeded maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
        "RESPONSE_TOO_LARGE",
        413
      );
    }

    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel();
            throw new CourseImportError(
              `Response exceeded maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
              "RESPONSE_TOO_LARGE",
              413
            );
          }
          chunks.push(value);
        }
      }
    }

    const text = new TextDecoder("utf-8").decode(Buffer.concat(chunks));

    if (isAntiBotChallenge(res.status, res.headers, text)) {
      throw new CourseImportError(
        `The platform blocked automated server-side access with an anti-bot challenge (HTTP ${res.status}). Copy the publicly visible course curriculum from your browser and use the Paste Syllabus fallback below to import every module, lesson, and duration cleanly.`,
        "BLOCKED_BY_PLATFORM",
        422,
        true
      );
    }

    if (res.status === 404) {
      throw new CourseImportError(
        "The course or playlist could not be found (HTTP 404).",
        "NOT_FOUND",
        404
      );
    }

    if (res.status === 401 || res.status === 403) {
      throw new CourseImportError(
        `Access to this page is restricted or requires authentication (HTTP ${res.status}). Private courses cannot be fetched automatically — use the Paste Syllabus fallback below if you have access in your browser.`,
        "PRIVATE_OR_RESTRICTED",
        422,
        true
      );
    }

    if (!res.ok) {
      throw new CourseImportError(
        `Remote server returned HTTP ${res.status}.`,
        "NETWORK_ERROR",
        502,
        true
      );
    }

    return { text, finalUrl: parsed.toString(), status: res.status, headers: res.headers };
  }

  throw new CourseImportError("Too many redirects.", "NETWORK_ERROR", 502);
}
