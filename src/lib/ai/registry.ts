import { AnthropicProvider } from "./providers/anthropic";
import { GeminiProvider } from "./providers/gemini";
import { OpenAiProvider } from "./providers/openai";
import { TestProvider, testProvidersEnabled } from "./providers/test";
import { AiError, type AiProvider, type AiProviderId } from "./types";

const providers: Record<AiProviderId, AiProvider> = {
  anthropic: new AnthropicProvider(),
  openai: new OpenAiProvider(),
  gemini: new GeminiProvider(),
  test: new TestProvider(),
};

export function getAiProvider(id: AiProviderId): AiProvider {
  if (id === "test" && !testProvidersEnabled()) {
    throw new AiError("config", "The offline test provider is disabled outside automated tests.");
  }
  const p = providers[id];
  if (!p.isConfigured()) {
    throw new AiError("config", `AI provider "${id}" is not configured. Add its API key to the server environment.`);
  }
  return p;
}

export interface ProviderStatus {
  id: AiProviderId;
  label: string;
  configured: boolean;
  envVar: string;
}

export function providerStatuses(): ProviderStatus[] {
  const list: ProviderStatus[] = [
    { id: "anthropic", label: "Anthropic (Claude)", configured: providers.anthropic.isConfigured(), envVar: "ANTHROPIC_API_KEY" },
    { id: "openai", label: "OpenAI", configured: providers.openai.isConfigured(), envVar: "OPENAI_API_KEY" },
    { id: "gemini", label: "Google Gemini", configured: providers.gemini.isConfigured(), envVar: "GEMINI_API_KEY" },
  ];
  if (testProvidersEnabled()) list.push({ id: "test", label: "Offline test provider (tests only)", configured: true, envVar: "MI_ENABLE_TEST_PROVIDERS" });
  return list;
}
