import type { CoursePlatform } from "@/lib/constants";

export type ImportErrorCode =
  | "INVALID_URL"
  | "UNSUPPORTED_DOMAIN"
  | "SSRF_BLOCKED"
  | "TIMEOUT"
  | "RESPONSE_TOO_LARGE"
  | "NOT_FOUND"
  | "PRIVATE_OR_RESTRICTED"
  | "BLOCKED_BY_PLATFORM"
  | "MISSING_API_KEY"
  | "EXTRACTION_EMPTY"
  | "NETWORK_ERROR";

export class CourseImportError extends Error {
  code: ImportErrorCode;
  statusCode: number;
  allowSyllabusFallback: boolean;

  constructor(
    message: string,
    code: ImportErrorCode,
    statusCode: number = 400,
    allowSyllabusFallback: boolean = false
  ) {
    super(message);
    this.name = "CourseImportError";
    this.code = code;
    this.statusCode = statusCode;
    this.allowSyllabusFallback = allowSyllabusFallback;
  }
}

export interface ExtractedLesson {
  title: string;
  description?: string;
  resourceUrl?: string;
  durationSeconds?: number;
  order: number;
}

export interface ExtractedModule {
  title: string;
  description?: string;
  order: number;
  lessons: ExtractedLesson[];
}

export interface ExtractedCourse {
  platform: CoursePlatform;
  sourceUrl: string;
  title: string;
  description: string;
  instructor: string;
  thumbnailUrl: string;
  modules: ExtractedModule[];
  totalModules: number;
  totalLessons: number;
  totalDurationSeconds: number;
  lessonsMissingDuration: number;
  extractionMethod:
    | "udemy_json_ld"
    | "udemy_embedded_json"
    | "udemy_html_dom"
    | "youtube_api_v3"
    | "public_json_ld"
    | "browser_extension"
    | "syllabus_paste";
  warnings: string[];
  partialMetadata?: {
    title?: string;
    description?: string;
    instructor?: string;
    thumbnailUrl?: string;
  };
}
