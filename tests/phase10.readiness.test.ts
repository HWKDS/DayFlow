import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  readSidebarHiddenPreference,
  SIDEBAR_STORAGE_KEY,
  writeSidebarHiddenPreference,
} from "@/lib/sidebar-preference";
import { validateEnv } from "@/lib/env";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function listRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listRouteFiles(full));
    else if (entry.name === "route.ts") out.push(full);
  }
  return out;
}

describe("Phase 10 — Sidebar, Env Validation & Production Security", () => {
  it("persists and restores desktop sidebar visibility preference safely", () => {
    const storage = createMemoryStorage();

    // Default is visible (false)
    expect(readSidebarHiddenPreference(storage)).toBe(false);

    // Hide and persist
    writeSidebarHiddenPreference(true, storage);
    expect(storage.getItem(SIDEBAR_STORAGE_KEY)).toBe("true");
    expect(readSidebarHiddenPreference(storage)).toBe(true);

    // Reopen and persist
    writeSidebarHiddenPreference(false, storage);
    expect(storage.getItem(SIDEBAR_STORAGE_KEY)).toBe("false");
    expect(readSidebarHiddenPreference(storage)).toBe(false);

    // Gracefully handles failing/unavailable storage
    const brokenStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readSidebarHiddenPreference(brokenStorage)).toBe(false);
    expect(() => writeSidebarHiddenPreference(true, brokenStorage)).not.toThrow();
  });

  it("verifies AppShell implements fully hideable desktop sidebar, full-width expansion, and independent mobile nav", () => {
    const appShellPath = path.resolve(process.cwd(), "src/components/layout/AppShell.tsx");
    const src = fs.readFileSync(appShellPath, "utf-8");

    expect(src).toContain('aria-label="Hide sidebar"');
    expect(src).toContain('aria-label="Show sidebar"');
    expect(src).toContain("aria-expanded=");
    expect(src).toContain("aria-controls=\"dayflow-desktop-sidebar\"");
    expect(src).toContain("-translate-x-full pointer-events-none invisible");
    expect(src).toContain('sidebarHidden ? "lg:pl-0" : "lg:pl-60"');
    expect(src).toContain('sidebarHidden ? "max-w-[1440px]" : "max-w-6xl"');
    expect(src).toContain('key === "b"');
    expect(src).toContain("isEditableElement");
    expect(src).toContain("MOBILE_BOTTOM_NAV");
    expect(src).toContain("mobileMenuOpen");
  });

  it("verifies Code Visualizer inspector panel is independently collapsible", () => {
    const vizPath = path.resolve(process.cwd(), "src/components/visualizer/VisualizerClient.tsx");
    const src = fs.readFileSync(vizPath, "utf-8");
    expect(src).toContain("showInspector");
    expect(src).toContain("Hide Inspector");
    expect(src).toContain("Show Inspector");
  });

  it("validates required and optional environment variables without exposing secrets", () => {
    const empty = validateEnv({});
    expect(empty.ok).toBe(false);
    expect(empty.missing).toEqual([
      "MONGODB_URI",
      "MONGODB_DB",
      "AUTH_SECRET",
      "ADMIN_EMAIL",
      "ADMIN_PASSWORD",
    ]);

    const weak = validateEnv({
      MONGODB_URI: "http://invalid-scheme",
      MONGODB_DB: "dayflow",
      AUTH_SECRET: "too-short",
      ADMIN_EMAIL: "not-an-email",
      ADMIN_PASSWORD: "123",
      NVIDIA_NIM_TIMEOUT_MS: "500",
    });
    expect(weak.ok).toBe(false);
    expect(weak.warnings.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(weak)).not.toContain("too-short");

    const valid = validateEnv({
      MONGODB_URI: "mongodb://user:pass@host1:27017,host2:27017/?replicaSet=atlas&tls=true",
      MONGODB_DB: "dayflow",
      AUTH_SECRET: "a".repeat(48),
      ADMIN_EMAIL: "owner@example.com",
      ADMIN_PASSWORD: "StrongPassword123!",
      NVIDIA_NIM_TIMEOUT_MS: "30000",
    });
    expect(valid.ok).toBe(true);
    expect(valid.missing).toEqual([]);
    expect(valid.warnings).toEqual([]);
  });

  it("protects every non-auth API route handler with requireAuth()", () => {
    const apiDir = path.resolve(process.cwd(), "src/app/api");
    const routes = listRouteFiles(apiDir);
    expect(routes.length).toBeGreaterThan(15);

    for (const file of routes) {
      const rel = path.relative(apiDir, file).replace(/\\/g, "/");
      if (rel === "auth/login/route.ts" || rel === "auth/logout/route.ts") {
        continue;
      }
      const content = fs.readFileSync(file, "utf-8");
      expect(content, `API route ${rel} must enforce requireAuth()`).toContain(
        "requireAuth("
      );
    }
  });

  it("ensures db.ts has no diagnostic DNS console logging or global dns.setServers override", () => {
    const dbPath = path.resolve(process.cwd(), "src/lib/db.ts");
    const src = fs.readFileSync(dbPath, "utf-8");
    expect(src).not.toContain("console.log(");
    expect(src).not.toContain("dns.setServers(");
    expect(src).toContain("MONGODB_DB");
    expect(src).toContain("global._mongooseCache");
  });
});
