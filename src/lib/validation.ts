import { z } from "zod";
import {
  COURSE_PLATFORMS,
  COURSE_STATUSES,
  DIFFICULTIES,
  DSA_STATUSES,
  PRIORITIES,
  RECURRENCE_TYPES,
} from "@/lib/constants";
import { isValidDateKey, isValidTimeZone } from "@/lib/date";
import { isValidHttpUrl } from "@/lib/utils";

const dateKeySchema = z
  .string()
  .refine(isValidDateKey, "Date must be in YYYY-MM-DD format");

const optionalUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(isValidHttpUrl, "Must be a valid http(s) URL")
  .optional()
  .or(z.literal(""));

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required").max(200),
});

export const dsaProgressUpdateSchema = z.object({
  status: z.enum(DSA_STATUSES).optional(),
  notes: z.string().max(10000).optional(),
  needsRevision: z.boolean().optional(),
  timeSpentMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  date: dateKeySchema.optional(),
});

export const dsaAssignManualSchema = z.object({
  problemId: z.string().min(1),
  date: dateKeySchema.optional(),
});

export const dsaImportItemSchema = z.object({
  slug: z.string().trim().min(1).max(200).optional(),
  title: z.string().trim().min(1).max(250),
  topic: z.string().trim().min(1).max(120),
  topicOrder: z.number().int().min(1).max(100).optional(),
  problemOrder: z.number().int().min(1).max(500).optional(),
  globalOrder: z.number().int().min(1).max(1000).optional(),
  difficulty: z.enum(DIFFICULTIES),
  leetcodeUrl: z
    .string()
    .trim()
    .url("Valid LeetCode URL required")
    .refine(isValidHttpUrl, "URL must use http or https"),
  neetcodeUrl: optionalUrlSchema,
});

export const createCourseSchema = z.object({
  title: z.string().trim().min(1, "Course title is required").max(200),
  platform: z.enum(COURSE_PLATFORMS).default("Udemy"),
  url: optionalUrlSchema,
  instructor: z.string().trim().max(150).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  priority: z.enum(PRIORITIES).default("medium"),
  status: z.enum(COURSE_STATUSES).default("active"),
  initialModules: z.array(z.string().trim().min(1).max(200)).optional(),
});

export const updateCourseSchema = createCourseSchema.partial().omit({
  initialModules: true,
});

export const createModuleSchema = z.object({
  title: z.string().trim().min(1, "Module title is required").max(200),
  description: z.string().trim().max(1000).optional().default(""),
});

export const createLessonSchema = z.object({
  moduleId: z.string().min(1),
  title: z.string().trim().min(1, "Lesson title is required").max(250),
  description: z.string().trim().max(2000).optional().default(""),
  resourceUrl: optionalUrlSchema,
  estimatedMinutes: z.number().int().min(1).max(1440).optional().default(20),
  scheduledDate: dateKeySchema.nullable().optional(),
});

export const updateLessonSchema = z.object({
  title: z.string().trim().min(1).max(250).optional(),
  description: z.string().trim().max(2000).optional(),
  resourceUrl: optionalUrlSchema,
  estimatedMinutes: z.number().int().min(1).max(1440).optional(),
  completed: z.boolean().optional(),
  scheduledDate: dateKeySchema.nullable().optional(),
  moduleId: z.string().min(1).optional(),
  order: z.number().int().min(0).optional(),
});

export const recurrenceSchema = z.object({
  type: z.enum(RECURRENCE_TYPES).default("none"),
  interval: z.number().int().min(1).max(365).default(1),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  endDate: dateKeySchema.nullable().optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(250),
  description: z.string().trim().max(3000).optional().default(""),
  category: z.string().trim().min(1).max(60).default("Personal"),
  priority: z.enum(PRIORITIES).default("medium"),
  dueDate: dateKeySchema.nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(1440).optional().default(30),
  recurrence: recurrenceSchema.optional(),
  startDate: dateKeySchema.optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(250).optional(),
  description: z.string().trim().max(3000).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: dateKeySchema.nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(1440).optional(),
  recurrence: recurrenceSchema.optional(),
  status: z.enum(["active", "completed", "paused", "archived"]).optional(),
});

export const updateOccurrenceSchema = z.object({
  status: z.enum(["pending", "completed", "skipped"]),
  timeSpentMinutes: z.number().int().min(0).max(1440).optional(),
});

export const updateSettingsSchema = z.object({
  dailyDsaTarget: z.number().int().min(1).max(15).optional(),
  timezone: z
    .string()
    .trim()
    .refine(isValidTimeZone, "Invalid IANA timezone")
    .optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  autoScheduleDsa: z.boolean().optional(),
  topicOrder: z.array(z.string().trim().min(1).max(120)).min(1).optional(),
  taskCategories: z.array(z.string().trim().min(1).max(60)).min(1).max(30).optional(),
  defaultPriority: z.enum(PRIORITIES).optional(),
  autoGenerateRecurring: z.boolean().optional(),
});

export const createVisualizerSolutionSchema = z.object({
  problemId: z.string().min(1, "Problem ID is required"),
  title: z.string().trim().min(1, "Solution title is required").max(160),
  language: z
    .enum(["javascript", "python", "c", "typescript", "cpp", "java"])
    .default("javascript"),
  code: z.string().min(1, "Code is required").max(30000),
  customInput: z.string().max(10000).optional().default(""),
  notes: z.string().max(5000).optional().default(""),
  isDefault: z.boolean().optional().default(false),
});

export const updateVisualizerSolutionSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  language: z
    .enum(["javascript", "python", "c", "typescript", "cpp", "java"])
    .optional(),
  code: z.string().min(1).max(30000).optional(),
  customInput: z.string().max(10000).optional(),
  notes: z.string().max(5000).optional(),
  isDefault: z.boolean().optional(),
});

export const visualizerExplainSchema = z.object({
  problemTitle: z.string().trim().min(1).max(200),
  language: z.string().trim().max(40).default("javascript"),
  code: z.string().min(1).max(30000),
  stepIndex: z.number().int().min(0),
  totalSteps: z.number().int().min(1),
  line: z.number().int().min(1),
  event: z.string().trim().max(40),
  lineCode: z.string().max(1000).optional().default(""),
  description: z.string().max(1000).optional().default(""),
  loopIteration: z.number().int().nullable().optional(),
  operationSummary: z.string().max(400).nullable().optional(),
  nextStepSummary: z.string().max(400).nullable().optional(),
  variables: z.record(z.unknown()).optional().default({}),
  previousVariables: z.record(z.unknown()).optional(),
  branchTaken: z.boolean().nullable().optional(),
  returnValue: z.unknown().optional(),
  callStack: z.array(z.string()).max(64).optional().default([]),
  question: z.string().max(600).optional(),
});

export const courseImportPreviewSchema = z
  .object({
    url: z.string().trim().max(2000).optional().default(""),
    syllabusText: z.string().max(200000).optional().default(""),
    extensionJson: z.string().max(500000).optional().default(""),
    title: z.string().trim().max(200).optional().default(""),
    instructor: z.string().trim().max(150).optional().default(""),
    platform: z.enum(COURSE_PLATFORMS).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.url.trim()) ||
      Boolean(data.syllabusText.trim()) ||
      Boolean(data.extensionJson.trim()),
    "Provide a course URL, pasted syllabus text, or extension JSON."
  );

export const courseImportConfirmSchema = z.object({
  platform: z.enum(COURSE_PLATFORMS),
  sourceUrl: optionalUrlSchema,
  title: z.string().trim().min(1, "Course title is required").max(200),
  description: z.string().trim().max(2000).optional().default(""),
  instructor: z.string().trim().max(150).optional().default(""),
  thumbnailUrl: optionalUrlSchema,
  priority: z.enum(PRIORITIES).optional().default("medium"),
  allowDuplicate: z.boolean().optional().default(false),
  modules: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(1000).optional().default(""),
        order: z.number().int().min(0),
        lessons: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(250),
              description: z.string().trim().max(2000).optional().default(""),
              resourceUrl: optionalUrlSchema,
              durationSeconds: z.number().int().min(0).max(86400).optional(),
              order: z.number().int().min(0),
            })
          )
          .min(1)
          .max(500),
      })
    )
    .min(1, "At least one module with lessons is required")
    .max(200),
});
