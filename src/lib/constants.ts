export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export const CANONICAL_TOPICS = [
  "Arrays & Hashing",
  "Two Pointers",
  "Sliding Window",
  "Stack",
  "Binary Search",
  "Linked List",
  "Trees",
  "Heap / Priority Queue",
  "Backtracking",
  "Tries",
  "Graphs",
  "Advanced Graphs",
  "1-D Dynamic Programming",
  "2-D Dynamic Programming",
  "Greedy",
  "Intervals",
  "Math & Geometry",
  "Bit Manipulation",
] as const;

export const DEFAULT_TASK_CATEGORIES = [
  "College",
  "Internship",
  "Project",
  "Practice",
  "Revision",
  "Personal",
  "Other",
] as const;

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const DSA_STATUSES = [
  "not_started",
  "assigned",
  "attempted",
  "solved",
  "needs_revision",
] as const;
export type DSAStatus = (typeof DSA_STATUSES)[number];

export const DIFFICULTIES = ["Easy", "Medium", "Hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const COURSE_PLATFORMS = [
  "Udemy",
  "YouTube",
  "Coursera",
  "Documentation",
  "Other",
] as const;
export type CoursePlatform = (typeof COURSE_PLATFORMS)[number];

export const COURSE_STATUSES = [
  "planned",
  "active",
  "paused",
  "completed",
] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const RECURRENCE_TYPES = ["none", "daily", "weekly", "custom"] as const;
export type RecurrenceType = (typeof RECURRENCE_TYPES)[number];

export const SESSION_COOKIE_NAME = "dayflow_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export const DSA_STATUS_LABELS: Record<DSAStatus, string> = {
  not_started: "Not Started",
  assigned: "Assigned",
  attempted: "Attempted",
  solved: "Solved",
  needs_revision: "Needs Revision",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};
