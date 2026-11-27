import type { z } from "zod";

export type AiProviderId = "anthropic" | "openai" | "gemini" | "test";

export type Effort = "low" | "medium" | "high";

export interface StructuredRequest<S extends z.ZodType> {
  system: string;
  user: string;
  schema: S;
  /** Stable name used for JSON schema naming and logging. */
  schemaName: string;
  model: string;
  maxTokens: number;
  effort?: Effort;
  signal?: AbortSignal;
}

export interface StructuredResponse<T> {
  data: T;
  inputTokens: number;
  outputTokens: number;
  /** Model that actually served the request (may differ after a server-side fallback). */
  model: string;
}

export type AiErrorKind =
  | "config"
  | "auth"
  | "rate_limit"
  | "transient"
  | "refusal"
  | "invalid_output"
  | "truncated"
  | "bad_request";

export class AiError extends Error {
  readonly kind: AiErrorKind;
  readonly retryable: boolean;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Provider-requested wait before retrying (rate limits), if given. */
  readonly retryAfterMs: number | null;
  constructor(kind: AiErrorKind, message: string, opts: { inputTokens?: number; outputTokens?: number; retryAfterMs?: number | null } = {}) {
    super(message);
    this.name = "AiError";
    this.kind = kind;
    this.retryable = kind === "rate_limit" || kind === "transient" || kind === "invalid_output" || kind === "truncated";
    this.inputTokens = opts.inputTokens ?? 0;
    this.outputTokens = opts.outputTokens ?? 0;
    this.retryAfterMs = opts.retryAfterMs ?? null;
  }
}

export interface AiProvider {
  readonly id: AiProviderId;
  isConfigured(): boolean;
  generateStructured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResponse<z.infer<S>>>;
}
