"use client";

import { runCProgram } from "@/lib/visualizer/c/interpreter";
import type {
  InputAdapterKind,
  TraceResult,
  VisualizerLimits,
} from "@/lib/visualizer/types";

/**
 * Executes C submissions client-side inside our sandboxed C AST & memory-heap VM.
 * Zero native execution ever happens on the Next.js server.
 */
export async function runCInSandbox(
  source: string,
  rawInput: string,
  options?: {
    preferredEntry?: string;
    problemSlug?: string;
    adapters?: InputAdapterKind[];
    limits?: Partial<VisualizerLimits>;
  }
): Promise<TraceResult> {
  // Yield one tick so React paints the running state cleanly
  await new Promise((r) => setTimeout(r, 0));
  return runCProgram(source, rawInput, options);
}
