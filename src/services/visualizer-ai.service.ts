import { createAppError } from "@/lib/api";

export interface VisualizerExplainRequest {
  problemTitle: string;
  language: string;
  code: string;
  stepIndex: number;
  totalSteps: number;
  line: number;
  event: string;
  lineCode: string;
  description: string;
  loopIteration?: number | null;
  operationSummary?: string | null;
  nextStepSummary?: string | null;
  variables: Record<string, unknown>;
  previousVariables?: Record<string, unknown>;
  branchTaken?: boolean | null;
  returnValue?: unknown;
  callStack: string[];
  question?: string;
}

export interface VisualizerExplainResponse {
  configured: boolean;
  provider: "nvidia-nim" | "none";
  model: string | null;
  latencyMs: number;
  explanation: string;
  sections: {
    whatHappened: string;
    why: string;
    changed: string;
    next: string;
  };
  traceGroundedSummary: {
    currentLine: number;
    event: string;
    changedVariables: string[];
    branchResult: string | null;
  };
}

function findChangedVariableNames(
  curr: Record<string, unknown>,
  prev?: Record<string, unknown>
): string[] {
  if (!prev) return Object.keys(curr);
  const changed: string[] = [];
  for (const key of Object.keys(curr)) {
    if (JSON.stringify(curr[key]) !== JSON.stringify(prev[key])) {
      changed.push(key);
    }
  }
  return changed;
}

function extractRelevantCodeWindow(code: string, targetLine: number, radius = 6): string {
  const lines = code.split(/\r?\n/);
  const start = Math.max(0, targetLine - 1 - radius);
  const end = Math.min(lines.length, targetLine + radius);
  return lines
    .slice(start, end)
    .map((text, idx) => {
      const ln = start + idx + 1;
      const marker = ln === targetLine ? ">>" : "  ";
      return `${marker} ${ln}: ${text}`;
    })
    .join("\n");
}

function buildDeterministicSummary(input: VisualizerExplainRequest) {
  const changedVariables = findChangedVariableNames(
    input.variables,
    input.previousVariables
  );
  const branchResult =
    typeof input.branchTaken === "boolean"
      ? input.branchTaken
        ? "Condition evaluated to true"
        : "Condition evaluated to false"
      : null;

  return {
    currentLine: input.line,
    event: input.event,
    changedVariables,
    branchResult,
  };
}

function buildOfflineSections(
  input: VisualizerExplainRequest,
  summary: ReturnType<typeof buildDeterministicSummary>
) {
  const whatHappened = input.operationSummary
    ? `${input.operationSummary} (line ${input.line}).`
    : input.event === "return" && input.returnValue !== undefined
      ? `Returned ${JSON.stringify(input.returnValue)} from ${input.callStack[input.callStack.length - 1] || "function"}() on line ${input.line}.`
      : `Step ${input.stepIndex + 1}/${input.totalSteps} executed line ${input.line}: ${input.description || input.lineCode.trim()}`;

  const why = summary.branchResult
    ? `${summary.branchResult} using the current runtime variable values.`
    : input.loopIteration !== null && input.loopIteration !== undefined
      ? `Loop iteration #${input.loopIteration} is executing with the current variable snapshot.`
      : `This line advances the algorithm based on the live state on line ${input.line}.`;

  const changed =
    summary.changedVariables.length > 0
      ? summary.changedVariables.join(", ")
      : "No local variables changed on this step.";

  const next = input.nextStepSummary
    ? input.nextStepSummary
    : input.stepIndex >= input.totalSteps - 1
      ? "Execution complete."
      : "Advances to the next recorded execution step.";

  return { whatHappened, why, changed, next };
}

function parseAiSections(
  rawText: string,
  fallback: ReturnType<typeof buildOfflineSections>
) {
  // Attempt strict JSON parse if model returned structured JSON
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Partial<
      VisualizerExplainResponse["sections"]
    >;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.whatHappened === "string" &&
      typeof parsed.why === "string"
    ) {
      const sections = {
        whatHappened: parsed.whatHappened.trim(),
        why: parsed.why.trim(),
        changed:
          typeof parsed.changed === "string" && parsed.changed.trim()
            ? parsed.changed.trim()
            : fallback.changed,
        next:
          typeof parsed.next === "string" && parsed.next.trim()
            ? parsed.next.trim()
            : fallback.next,
      };
      return {
        sections,
        explanation: [
          `What happened: ${sections.whatHappened}`,
          `Why: ${sections.why}`,
          `Changed: ${sections.changed}`,
          `Next: ${sections.next}`,
        ].join("\n"),
      };
    }
  } catch {
    // Plain concise text response — preserve cleanly
  }

  return {
    sections: fallback,
    explanation: rawText.trim(),
  };
}

function getTimeoutMs(): number {
  const raw = Number(process.env.NVIDIA_NIM_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 3000 && raw <= 55000) {
    return Math.round(raw);
  }
  return 30000;
}

async function callNimChatCompletion(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs: number;
  disableThinking: boolean;
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  const body: Record<string, unknown> = {
    model: params.model,
    temperature: 0.15,
    max_tokens: 450,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
  };

  if (params.disableThinking) {
    body.chat_template_kwargs = { enable_thinking: false };
  }

  try {
    return await fetch(`${params.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw createAppError(
        `AI explanation timed out after ${Math.round(params.timeoutMs / 1000)}s. You can retry without interrupting playback.`,
        504
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optional NVIDIA NIM explanation service.
 * Strictly grounded in the real execution trace snapshot — never fabricates execution state.
 * Disables verbose reasoning tokens by default (`chat_template_kwargs.enable_thinking = false`)
 * for sub-second responses on Nemotron models, with graceful fallback for other NIM models.
 */
export async function explainExecutionStep(
  input: VisualizerExplainRequest
): Promise<VisualizerExplainResponse> {
  const start = Date.now();
  const summary = buildDeterministicSummary(input);
  const offlineSections = buildOfflineSections(input, summary);
  const apiKey = process.env.NVIDIA_API_KEY?.trim();

  if (!apiKey) {
    return {
      configured: false,
      provider: "none",
      model: null,
      latencyMs: Date.now() - start,
      explanation: [
        `What happened: ${offlineSections.whatHappened}`,
        `Why: ${offlineSections.why}`,
        `Changed: ${offlineSections.changed}`,
        `Next: ${offlineSections.next}`,
        "AI explanation via NVIDIA NIM is optional and currently not configured (set NVIDIA_API_KEY on the server to enable).",
      ].join("\n"),
      sections: offlineSections,
      traceGroundedSummary: summary,
    };
  }

  const baseUrl = (
    process.env.NVIDIA_NIM_BASE_URL?.trim() ||
    "https://integrate.api.nvidia.com/v1"
  ).replace(/\/+$/, "");
  const model =
    process.env.NVIDIA_NIM_MODEL?.trim() ||
    "meta/llama-3.1-70b-instruct";
  const timeoutMs = getTimeoutMs();

  const systemPrompt = [
    "You are a concise algorithm tutor inside DAYFLOW Code Visualizer.",
    "STRICT RULE: Use ONLY the exact execution trace values supplied. Never invent values, iterations, or branch outcomes.",
    'Respond with valid JSON ONLY matching: {"whatHappened":"...","why":"...","changed":"...","next":"..."}',
    "Each field must be 1 concise sentence.",
  ].join(" ");

  // Send only the focused code window, current frame, changed variable names, and next-step summary
  const userPrompt = JSON.stringify({
    problem: input.problemTitle,
    step: `${input.stepIndex + 1}/${input.totalSteps}`,
    event: input.event,
    line: input.line,
    operation: input.operationSummary ?? null,
    description: input.description,
    loopIteration: input.loopIteration ?? null,
    branchTaken: input.branchTaken ?? null,
    changedVariables: summary.changedVariables,
    variables: input.variables,
    returnValue: input.returnValue ?? null,
    nextStep: input.nextStepSummary ?? null,
    codeWindow: extractRelevantCodeWindow(input.code, input.line, 6),
  });

  // First try fast non-thinking mode (drops Nemotron-120B latency from >15s to <1s)
  let res = await callNimChatCompletion({
    baseUrl,
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    timeoutMs,
    disableThinking: true,
  });

  // If a different model rejects chat_template_kwargs, retry once without it
  if (res.status === 400) {
    res = await callNimChatCompletion({
      baseUrl,
      apiKey,
      model,
      systemPrompt,
      userPrompt,
      timeoutMs,
      disableThinking: false,
    });
  }

  if (!res.ok) {
    throw createAppError(
      `NVIDIA NIM provider returned HTTP ${res.status}. Check NVIDIA_NIM_MODEL and API quota.`,
      502
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{
      message?: { content?: string | null; reasoning_content?: string | null };
    }>;
  };
  const msg = json.choices?.[0]?.message;
  const rawContent =
    msg?.content?.trim() || msg?.reasoning_content?.trim() || "";

  if (!rawContent) {
    throw createAppError(
      "NVIDIA NIM returned an empty explanation response.",
      502
    );
  }

  const parsed = parseAiSections(rawContent, offlineSections);

  return {
    configured: true,
    provider: "nvidia-nim",
    model,
    latencyMs: Date.now() - start,
    explanation: parsed.explanation,
    sections: parsed.sections,
    traceGroundedSummary: summary,
  };
}
