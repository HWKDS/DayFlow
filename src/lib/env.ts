export const REQUIRED_ENV_VARS = [
  "MONGODB_URI",
  "MONGODB_DB",
  "AUTH_SECRET",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD",
] as const;

export const OPTIONAL_ENV_VARS = [
  "NVIDIA_API_KEY",
  "NVIDIA_NIM_MODEL",
  "NVIDIA_NIM_BASE_URL",
  "NVIDIA_NIM_TIMEOUT_MS",
  "YOUTUBE_API_KEY",
] as const;

export interface EnvValidationResult {
  ok: boolean;
  missing: string[];
  warnings: string[];
}

/**
 * Validates required server environment variables without ever returning or logging secret values.
 */
export function validateEnv(
  env: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const missing: string[] = [];
  const warnings: string[] = [];

  for (const key of REQUIRED_ENV_VARS) {
    const val = env[key];
    if (!val || val.trim().length === 0) {
      missing.push(key);
    }
  }

  const secret = env.AUTH_SECRET?.trim() ?? "";
  if (secret.length > 0 && secret.length < 32) {
    warnings.push("AUTH_SECRET should be at least 32 characters long for production security.");
  }

  const uri = env.MONGODB_URI?.trim() ?? "";
  if (
    uri.length > 0 &&
    !uri.startsWith("mongodb://") &&
    !uri.startsWith("mongodb+srv://")
  ) {
    warnings.push("MONGODB_URI must start with mongodb:// or mongodb+srv://.");
  }

  const email = env.ADMIN_EMAIL?.trim() ?? "";
  if (email.length > 0 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    warnings.push("ADMIN_EMAIL does not look like a valid email address.");
  }

  const password = env.ADMIN_PASSWORD ?? "";
  if (password.length > 0 && password.length < 8) {
    warnings.push("ADMIN_PASSWORD should be at least 8 characters long.");
  }

  const nimTimeout = env.NVIDIA_NIM_TIMEOUT_MS?.trim();
  if (nimTimeout) {
    const parsed = Number(nimTimeout);
    if (!Number.isFinite(parsed) || parsed < 3000 || parsed > 55000) {
      warnings.push("NVIDIA_NIM_TIMEOUT_MS should be between 3000 and 55000 ms.");
    }
  }

  return {
    ok: missing.length === 0 && warnings.length === 0,
    missing,
    warnings,
  };
}
