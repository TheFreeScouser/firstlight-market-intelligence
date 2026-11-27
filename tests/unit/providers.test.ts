import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AnthropicProvider } from "@/lib/ai/providers/anthropic";
import { OpenAiProvider } from "@/lib/ai/providers/openai";
import { GeminiProvider } from "@/lib/ai/providers/gemini";
import { AiError } from "@/lib/ai/types";

const Schema = z.object({ answer: z.string(), score: z.number().nullable() });
const req = (model: string) => ({ system: "sys", user: "usr", schema: Schema, schemaName: "test_schema", model, maxTokens: 1000, effort: "low" as const });

function capture(responder: (url: string, body: Record<string, unknown>) => Response) {
  const calls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body ?? (input instanceof Request ? await input.text() : "{}");
      const body = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw as ArrayBuffer));
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      calls.push({ url, body, headers });
      return responder(url, body);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
});

const anthropicMessage = (text: string, stop = "end_turn", extra: Record<string, unknown> = {}) =>
  Response.json({
    id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: stop, stop_sequence: null,
    content: [{ type: "text", text }], usage: { input_tokens: 120, output_tokens: 30 }, ...extra,
  });

describe("Anthropic provider (request contract)", () => {
  it("sends structured-output format, effort and refusal fallbacks, and parses the result", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    const calls = capture(() => anthropicMessage('{"answer":"ok","score":null}'));
    const res = await new AnthropicProvider().generateStructured(req("claude-opus-5-5"));
    expect(res.data).toEqual({ answer: "ok", score: null });
    expect(res.inputTokens).toBe(120);
    const { url, body, headers } = calls[0];
    expect(url).toContain("/v1/messages");
    expect(headers.get("authorization") ?? `Bearer ${headers.get("x-api-key")}`).toBe("Bearer sk-ant-test");
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.system).toBe("sys");
    expect((body.output_config as { effort: string; format: { type: string } }).effort).toBe("low");
    expect((body.output_config as { format: { type: string } }).format.type).toBe("json_schema");
    expect(body.fallbacks).toBe("default");
    expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(body.tool_choice).toBeUndefined();
    expect(body.thinking).toBeUndefined();
  });

  it("omits fallbacks for Haiku", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    const calls = capture(() => anthropicMessage('{"answer":"ok","score":1}'));
    await new AnthropicProvider().generateStructured(req("claude-haiku-5-5"));
    expect(calls[0].body.fallbacks).toBeUndefined();
  });

  it("maps refusals, truncation and auth errors to typed errors", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    capture(() => anthropicMessage("", "refusal", { stop_details: { type: "refusal", category: "cyber", explanation: null } }));
    await expect(new AnthropicProvider().generateStructured(req("claude-opus-5-5"))).rejects.toMatchObject({ kind: "refusal", retryable: false });
    capture(() => anthropicMessage('{"answer":', "max_tokens"));
    await expect(new AnthropicProvider().generateStructured(req("claude-opus-5-5"))).rejects.toMatchObject({ kind: "truncated" });
    capture(() => Response.json({ type: "error", error: { type: "authentication_error", message: "bad key" } }, { status: 401 }));
    await expect(new AnthropicProvider().generateStructured(req("claude-opus-5-5"))).rejects.toMatchObject({ kind: "auth" });
  });

  it("refuses to run without a server key", async () => {
    await expect(new AnthropicProvider().generateStructured(req("claude-opus-5-5"))).rejects.toBeInstanceOf(AiError);
  });
});

describe("OpenAI provider (request contract)", () => {
  it("uses json_schema response format and validates output", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const calls = capture(() => Response.json({ model: "gpt-5", choices: [{ message: { content: '{"answer":"x","score":3}' }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    const res = await new OpenAiProvider().generateStructured(req("gpt-5"));
    expect(res.data.score).toBe(3);
    expect(calls[0].headers.get("authorization")).toBe("Bearer sk-test");
    expect((calls[0].body.response_format as { type: string }).type).toBe("json_schema");
    capture(() => Response.json({ model: "gpt-5", choices: [{ message: { content: '{"answer":1}' }, finish_reason: "stop" }] }));
    await expect(new OpenAiProvider().generateStructured(req("gpt-5"))).rejects.toMatchObject({ kind: "invalid_output", retryable: true });
  });
});

describe("Gemini provider (request contract)", () => {
  it("sends a JSON response schema and counts thinking tokens", async () => {
    process.env.GEMINI_API_KEY = "g-test";
    const calls = capture(() => Response.json({ candidates: [{ content: { parts: [{ text: '{"answer":"y","score":null}' }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3, thoughtsTokenCount: 4 } }));
    const res = await new GeminiProvider().generateStructured(req("gemini-2.5-pro"));
    expect(res.outputTokens).toBe(7);
    expect(calls[0].url).toContain("gemini-2.5-pro:generateContent");
    expect(calls[0].headers.get("x-goog-api-key")).toBe("g-test");
    expect((calls[0].body.generationConfig as { responseMimeType: string }).responseMimeType).toBe("application/json");
  });
});

describe("Gemini free-tier resilience", () => {
  it("falls back to prompt-described JSON when the response schema field is rejected", async () => {
    process.env.GEMINI_API_KEY = "g-test";
    let n = 0;
    const calls = capture(() => {
      n++;
      return n === 1
        ? Response.json({ error: { code: 400, message: 'Invalid JSON payload received. Unknown name "responseJsonSchema"' } }, { status: 400 })
        : Response.json({ candidates: [{ content: { parts: [{ text: '{"answer":"z","score":2}' }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } });
    });
    const res = await new GeminiProvider().generateStructured(req("gemini-2.5-flash"));
    expect(res.data).toEqual({ answer: "z", score: 2 });
    expect(calls).toHaveLength(2);
    const second = calls[1].body as { generationConfig: Record<string, unknown>; contents: { parts: { text: string }[] }[] };
    expect(second.generationConfig.responseJsonSchema).toBeUndefined();
    expect(second.contents[0].parts[0].text).toContain("JSON Schema");
  });

  it("does not fall back for unrelated bad requests", async () => {
    process.env.GEMINI_API_KEY = "g-test";
    const calls = capture(() => Response.json({ error: { code: 400, message: "API key not valid for model" } }, { status: 400 }));
    await expect(new GeminiProvider().generateStructured(req("gemini-2.5-flash"))).rejects.toMatchObject({ kind: "bad_request" });
    expect(calls).toHaveLength(1);
  });

  it("reports quota exhaustion with Google's requested retry delay", async () => {
    process.env.GEMINI_API_KEY = "g-test";
    capture(() =>
      Response.json(
        { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded", details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "31s" }] } },
        { status: 429 },
      ),
    );
    const err = await new GeminiProvider().generateStructured(req("gemini-2.5-flash")).catch((e) => e);
    expect(err).toMatchObject({ kind: "rate_limit", retryable: true, retryAfterMs: 31_000 });
    expect(err.message).toMatch(/free-tier quota/);
  });
});
