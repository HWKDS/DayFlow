"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Code2,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlaySquare,
  Plus,
  Settings,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DayflowLogo } from "@/components/layout/DayflowLogo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { QuickAddDialog } from "@/components/layout/QuickAddDialog";
import {
  readSidebarHiddenPreference,
  writeSidebarHiddenPreference,
} from "@/lib/sidebar-preference";
import type { Priority } from "@/lib/constants";

const NAV_ITEMS = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/dsa", label: "NeetCode 150", icon: Code2 },
  { href: "/visualizer", label: "Code Visualizer", icon: PlaySquare },
  { href: "/courses", label: "Courses", icon: BookOpen },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

const MOBILE_BOTTOM_NAV = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/dsa", label: "DSA", icon: Code2 },
  { href: "/courses", label: "Courses", icon: BookOpen },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

export function AppShell({
  children,
  userEmail,
  userName,
  taskCategories,
  defaultPriority,
}: {
  children: React.ReactNode;
  userEmail: string;
  userName: string;
  taskCategories?: string[];
  defaultPriority?: Priority;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Restore persisted desktop sidebar preference after mount to prevent hydration mismatches.
  useEffect(() => {
    setSidebarHidden(readSidebarHiddenPreference());
    setHydrated(true);
  }, []);

  const setDesktopSidebarHidden = useCallback((hidden: boolean) => {
    setSidebarHidden(hidden);
    writeSidebarHiddenPreference(hidden);
  }, []);

  const toggleDesktopSidebar = useCallback(() => {
    setSidebarHidden((prev) => {
      const next = !prev;
      writeSidebarHiddenPreference(next);
      return next;
    });
  }, []);

  // Global keyboard shortcuts:
  // - Ctrl/Cmd+K -> Quick Add
  // - Ctrl/Cmd+B -> Toggle desktop sidebar (when not typing in an input/editor)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();

      if (key === "k") {
        e.preventDefault();
        setQuickAddOpen(true);
      } else if (key === "b" && !isEditableElement(e.target)) {
        // Only toggle desktop sidebar on lg+ viewports
        if (window.innerWidth >= 1024) {
          e.preventDefault();
          toggleDesktopSidebar();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleDesktopSidebar]);

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Failed to sign out");
    }
  }

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Desktop Collapsible Sidebar (completely hidden when collapsed — not icon-only) */}
      <aside
        id="dayflow-desktop-sidebar"
        aria-label="Primary navigation"
        aria-hidden={sidebarHidden}
        className={cn(
          "hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 border-r border-border bg-card",
          hydrated && "transition-transform duration-200 ease-out",
          sidebarHidden
            ? "-translate-x-full pointer-events-none invisible"
            : "translate-x-0 visible"
        )}
      >
        <div className="flex h-14 items-center justify-between px-4 border-b border-border">
          <Link href="/" className="focus:outline-none">
            <DayflowLogo />
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDesktopSidebarHidden(true)}
            aria-label="Hide sidebar"
            aria-controls="dayflow-desktop-sidebar"
            aria-expanded={!sidebarHidden}
            title="Hide sidebar (Ctrl+B)"
            data-testid="sidebar-hide-button"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-3">
          <Button
            onClick={() => setQuickAddOpen(true)}
            className="w-full justify-between"
            size="sm"
          >
            <span className="flex items-center gap-2">
              <Plus className="h-4 w-4" />
              Quick Add
            </span>
            <kbd className="rounded bg-primary-foreground/20 px-1.5 py-0.5 text-[10px] font-medium">
              ⌘K
            </kbd>
          </Button>
        </div>

        <nav className="flex-1 space-y-0.5 px-3 py-1 overflow-y-auto">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                tabIndex={sidebarHidden ? -1 : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          <div className="flex items-center justify-between px-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">
                {userName}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {userEmail}
              </p>
            </div>
            <ThemeToggle />
          </div>
          <Button
            variant="ghost"
            size="sm"
            tabIndex={sidebarHidden ? -1 : undefined}
            className="w-full justify-start text-muted-foreground hover:text-destructive"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Desktop Reopen Header Bar (visible only when desktop sidebar is hidden) */}
      {sidebarHidden && (
        <header
          data-testid="desktop-collapsed-header"
          className="hidden lg:flex sticky top-0 z-30 h-12 items-center justify-between border-b border-border bg-card/95 backdrop-blur px-4"
        >
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDesktopSidebarHidden(false)}
              aria-label="Show sidebar"
              aria-controls="dayflow-desktop-sidebar"
              aria-expanded={!sidebarHidden}
              title="Show sidebar (Ctrl+B)"
              data-testid="sidebar-show-button"
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <PanelLeftOpen className="h-4 w-4" />
              <span>Show Sidebar</span>
            </Button>
            <Link href="/" className="focus:outline-none">
              <DayflowLogo compact />
            </Link>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              onClick={() => setQuickAddOpen(true)}
              className="h-8 px-2.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Quick Add
            </Button>
            <ThemeToggle />
          </div>
        </header>
      )}

      {/* Mobile Top Bar (unaffected by desktop sidebar state) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/95 backdrop-blur px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <Link href="/">
            <DayflowLogo compact />
          </Link>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button
            size="sm"
            onClick={() => setQuickAddOpen(true)}
            className="h-8 px-2.5"
          >
            <Plus className="h-4 w-4" />
            <span className="sr-only sm:not-sr-only">Add</span>
          </Button>
        </div>
      </header>

      {/* Mobile Slide-over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 flex w-64 flex-col bg-card border-r border-border shadow-xl">
            <div className="flex h-14 items-center justify-between px-4 border-b border-border">
              <DayflowLogo />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 space-y-0.5 p-3">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-border p-3">
              <div className="px-2 pb-2">
                <p className="truncate text-xs font-medium">{userName}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {userEmail}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-muted-foreground hover:text-destructive"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area — expands cleanly to occupy full width when sidebar is hidden */}
      <main
        data-testid="app-main-content"
        data-sidebar-hidden={sidebarHidden ? "true" : "false"}
        className={cn(
          "flex-1 pb-20 lg:pb-10",
          hydrated && "transition-[padding-left] duration-200 ease-out",
          sidebarHidden ? "lg:pl-0" : "lg:pl-60"
        )}
      >
        <div
          className={cn(
            "mx-auto w-full px-4 py-6 sm:px-6 lg:px-8",
            sidebarHidden ? "max-w-[1440px]" : "max-w-6xl"
          )}
        >
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 flex h-16 items-center justify-around border-t border-border bg-card/95 backdrop-blur lg:hidden">
        {MOBILE_BOTTOM_NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 px-3 py-1 text-[10px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <QuickAddDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        categories={taskCategories}
        defaultPriority={defaultPriority}
      />
    </div>
  );
}
