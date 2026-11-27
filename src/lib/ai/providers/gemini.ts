import type { z } from "zod";
import { AiError, type AiProvider, type StructuredRequest, type StructuredResponse } from "../types";
import { errorForStatus, parseAndValidate, toJsonSchema } from "./http-json";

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
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        signal: req.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: "user", parts: [{ text: req.user }] }],
          generationConfig: {
            maxOutputTokens: req.maxTokens,
            responseMimeType: "application/json",
            responseJsonSchema: toJsonSchema(req.schema),
          },
        }),
      });
    } catch (err) {
      throw new AiError("transient", `Gemini connection error: ${err instanceof Error ? err.message : String(err)}`);
    }
    const body = await res.text();
    if (!res.ok) throw errorForStatus("Gemini", res.status, body);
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
