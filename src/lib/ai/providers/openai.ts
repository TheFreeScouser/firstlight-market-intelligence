import type { z } from "zod";
import { AiError, type AiProvider, type StructuredRequest, type StructuredResponse } from "../types";
import { errorForStatus, parseAndValidate, toJsonSchema } from "./http-json";

/**
 * OpenAI via the Chat Completions REST API with JSON-schema response format.
 * The output is additionally validated with zod.
 */
export class OpenAiProvider implements AiProvider {
  readonly id = "openai" as const;

  isConfigured(): boolean {
    return Boolean(process.env.OPENAI_API_KEY);
  }

  async generateStructured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResponse<z.infer<S>>> {
    if (!this.isConfigured()) throw new AiError("config", "OPENAI_API_KEY is not set on the server.");
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: req.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: req.model,
          max_completion_tokens: req.maxTokens,
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
          response_format: {
            type: "json_schema",
            json_schema: { name: req.schemaName, schema: toJsonSchema(req.schema), strict: false },
          },
        }),
      });
    } catch (err) {
      throw new AiError("transient", `OpenAI connection error: ${err instanceof Error ? err.message : String(err)}`);
    }
    const body = await res.text();
    if (!res.ok) throw errorForStatus("OpenAI", res.status, body, res.headers.get("retry-after"));
    const json = JSON.parse(body) as {
      model: string;
      choices: { message: { content: string | null; refusal?: string | null }; finish_reason: string }[];
      usage?: { prompt_tokens: number; completion_tokens: number };
    };
    const usage = { inputTokens: json.usage?.prompt_tokens ?? 0, outputTokens: json.usage?.completion_tokens ?? 0 };
    const choice = json.choices[0];
    if (choice?.message.refusal) throw new AiError("refusal", "OpenAI declined the request.", usage);
    if (choice?.finish_reason === "length") throw new AiError("truncated", "OpenAI output truncated.", usage);
    const data = parseAndValidate(req.schema, choice?.message.content, usage);
    return { data, ...usage, model: json.model };
  }
}
