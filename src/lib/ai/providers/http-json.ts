import { z } from "zod";
import { AiError } from "../types";

/** Convert a zod schema into a plain JSON Schema object for REST providers. */
export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-7", unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/** Parse model text as JSON and validate against the schema. */
export function parseAndValidate<S extends z.ZodType>(
  schema: S,
  text: string | undefined | null,
  usage: { inputTokens: number; outputTokens: number },
): z.infer<S> {
  if (!text) throw new AiError("invalid_output", "Empty model response.", usage);
  let raw: unknown;
  try {
    raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new AiError("invalid_output", "Model response was not valid JSON.", usage);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AiError("invalid_output", `Schema validation failed: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, usage);
  }
  return parsed.data;
}

/** Parse a provider retry hint: Retry-After seconds, or Google's RetryInfo "retryDelay": "30s". */
export function parseRetryAfterMs(body: string, retryAfterHeader?: string | null): number | null {
  const header = Number(retryAfterHeader);
  if (retryAfterHeader && Number.isFinite(header) && header >= 0) return header * 1000;
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.round(Number(m[1]) * 1000) : null;
}

export function errorForStatus(provider: string, status: number, body: string, retryAfterHeader?: string | null): AiError {
  const snippet = body.slice(0, 300);
  if (status === 401 || status === 403) return new AiError("auth", `${provider} rejected the API key.`);
  if (status === 429) {
    const quota = /quota|per day|PerDay|RESOURCE_EXHAUSTED/i.test(body) ? ` ${snippet}` : "";
    return new AiError("rate_limit", `${provider} rate limit or free-tier quota reached.${quota}`, { retryAfterMs: parseRetryAfterMs(body, retryAfterHeader) });
  }
  if (status >= 500) return new AiError("transient", `${provider} server error ${status}.`);
  return new AiError("bad_request", `${provider} rejected the request (${status}): ${snippet}`);
}
