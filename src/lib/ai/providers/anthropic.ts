import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { AiError, type AiProvider, type StructuredRequest, type StructuredResponse } from "../types";

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
function supportsServerFallback(model: string): boolean {
  return /^claude-(opus-5-5|sonnet-5-5|opus-5|fable-5)/.test(model);
}

export class AnthropicProvider implements AiProvider {
  readonly id = "anthropic" as const;
  private client: Anthropic | null = null;

  isConfigured(): boolean {
    return Boolean(process.env.ANTHROPIC_API_KEY);
  }

  private getClient(): Anthropic {
    if (!this.isConfigured()) throw new AiError("config", "ANTHROPIC_API_KEY is not set on the server.");
    // Retries are handled by the research runner so they can be logged and budgeted.
    this.client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 10 * 60 * 1000 });
    return this.client;
  }

  async generateStructured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResponse<z.infer<S>>> {
    const client = this.getClient();
    const fallback = supportsServerFallback(req.model);
    // create() (not parse()) so the stop reason is inspected before parsing:
    // a refusal or truncation must not be misreported (and retried) as invalid output.
    const format = betaZodOutputFormat(req.schema);
    try {
      const response = await client.beta.messages.create(
        {
          model: req.model,
          max_tokens: req.maxTokens,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
          output_config: { format: { type: format.type, schema: format.schema }, effort: req.effort ?? "medium" },
          ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        },
        { signal: req.signal },
      );
      const inputTokens = response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0);
      const outputTokens = response.usage.output_tokens;
      if (response.stop_reason === "refusal") {
        throw new AiError("refusal", `Model declined the request (${response.stop_details?.category ?? "unspecified"}).`, { inputTokens, outputTokens });
      }
      if (response.stop_reason === "max_tokens") {
        throw new AiError("truncated", "Model output was truncated at max_tokens.", { inputTokens, outputTokens });
      }
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      let data: z.infer<S>;
      try {
        data = format.parse(text) as z.infer<S>;
      } catch (err) {
        throw new AiError("invalid_output", `Model output did not match the required schema: ${err instanceof Error ? err.message.slice(0, 300) : ""}`, { inputTokens, outputTokens });
      }
      return { data, inputTokens, outputTokens, model: response.model };
    } catch (err) {
      throw mapAnthropicError(err);
    }
  }
}

function mapAnthropicError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiError("auth", "Anthropic rejected the API key.");
  }
  if (err instanceof Anthropic.RateLimitError) return new AiError("rate_limit", "Anthropic rate limit reached.");
  if (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.NotFoundError) {
    return new AiError("bad_request", `Anthropic rejected the request: ${err.message}`);
  }
  if (err instanceof Anthropic.APIConnectionError || err instanceof Anthropic.InternalServerError) {
    return new AiError("transient", `Anthropic connection/server error: ${err.message}`);
  }
  if (err instanceof Anthropic.APIError) {
    return new AiError((err.status ?? 500) >= 500 ? "transient" : "bad_request", `Anthropic API error ${err.status}: ${err.message}`);
  }
  if (err instanceof Error && /parse|schema|JSON/i.test(err.message)) return new AiError("invalid_output", err.message);
  return new AiError("transient", err instanceof Error ? err.message : String(err));
}
