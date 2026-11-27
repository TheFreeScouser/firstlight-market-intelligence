import type { z } from "zod";
import { AiError, type AiProvider, type StructuredRequest, type StructuredResponse } from "../types";
import { errorForStatus, parseAndValidate, toJsonSchema } from "./http-json";

/** A 400 that points at the response schema rather than the request as a whole. */
function isSchemaRejection(status: number, body: string): boolean {
  return status === 400 && /responseJsonSchema|response_json_schema|schema|Unknown name/i.test(body);
}

/**
 * Google Gemini via the Generative Language REST API with a JSON response
 * schema. Output is additionally validated with zod.
 */
export class GeminiProvider implements AiProvider {
  readonly id = "gemini" as const;

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY);
  }

  async generateStructured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResponse<z.infer<S>>> {
    if (!this.isConfigured()) throw new AiError("config", "GEMINI_API_KEY is not set on the server.");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent`;
    const schema = toJsonSchema(req.schema);
    const call = async (useSchemaField: boolean) => {
      // Fallback mode: JSON output with the schema stated in the prompt (still zod-validated below).
      const userText = useSchemaField ? req.user : `${req.user}\n\nReturn ONLY a JSON object matching this JSON Schema:\n${JSON.stringify(schema)}`;
      try {
        return await fetch(url, {
          method: "POST",
          signal: req.signal,
          headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: req.system }] },
            contents: [{ role: "user", parts: [{ text: userText }] }],
            generationConfig: {
              maxOutputTokens: req.maxTokens,
              responseMimeType: "application/json",
              ...(useSchemaField ? { responseJsonSchema: schema } : {}),
            },
          }),
        });
      } catch (err) {
        throw new AiError("transient", `Gemini connection error: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    let res = await call(true);
    let body = await res.text();
    if (isSchemaRejection(res.status, body)) {
      res = await call(false);
      body = await res.text();
    }
    if (!res.ok) throw errorForStatus("Gemini", res.status, body, res.headers.get("retry-after"));
    const json = JSON.parse(body) as {
      modelVersion?: string;
      promptFeedback?: { blockReason?: string };
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    const usage = {
      inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: (json.usageMetadata?.candidatesTokenCount ?? 0) + (json.usageMetadata?.thoughtsTokenCount ?? 0),
    };
    if (json.promptFeedback?.blockReason) throw new AiError("refusal", `Gemini blocked the prompt (${json.promptFeedback.blockReason}).`, usage);
    const cand = json.candidates?.[0];
    if (cand?.finishReason === "MAX_TOKENS") throw new AiError("truncated", "Gemini output truncated.", usage);
    if (cand?.finishReason === "SAFETY") throw new AiError("refusal", "Gemini declined the request.", usage);
    const text = cand?.content?.parts?.map((p) => p.text ?? "").join("");
    const data = parseAndValidate(req.schema, text, usage);
    return { data, ...usage, model: json.modelVersion ?? req.model };
  }
}
