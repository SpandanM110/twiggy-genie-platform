import type { OpenAiToolDefinition } from "./tools";

export type ChatRole = "system" | "user" | "assistant" | "tool";

export interface ProviderMessage {
  role: ChatRole;
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

export interface ProviderCompletionResult {
  provider: "groq" | "freeai";
  model: string;
  fallbackUsed: boolean;
  message: {
    role: "assistant";
    content: string | null;
    tool_calls?: Array<{
      id: string;
      type: "function";
      function: { name: string; arguments: string };
    }>;
  };
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

interface ProviderConfig {
  name: "groq" | "freeai";
  baseUrl: string;
  apiKey: string;
  model: string;
}

export class ProviderUnavailableError extends Error {
  public readonly statusCode?: number;
  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "ProviderUnavailableError";
    this.statusCode = statusCode;
  }
}

export function getConfiguredProviders(): ProviderConfig[] {
  const providers: ProviderConfig[] = [];
  if (process.env.GROQ_API_KEY?.trim()) {
    providers.push({
      name: "groq",
      baseUrl: (process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1").replace(/\/+$/, ""),
      apiKey: process.env.GROQ_API_KEY.trim(),
      model: process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",
    });
  }
  if (process.env.FREEAI_API_KEY?.trim()) {
    providers.push({
      name: "freeai",
      baseUrl: (process.env.FREEAI_BASE_URL ?? "https://www.freeai.com/api/v1").replace(/\/+$/, ""),
      apiKey: process.env.FREEAI_API_KEY.trim(),
      model: process.env.FREEAI_MODEL?.trim() || "auto/coding:free",
    });
  }
  return providers;
}

function isRetryableProviderStatus(status: number): boolean {
  return status === 429 || status === 413 || status === 408 || status >= 500;
}

async function callOpenAiCompatibleProvider(
  cfg: ProviderConfig,
  messages: ProviderMessage[],
  tools: OpenAiToolDefinition[],
  timeoutMs = 30_000,
): Promise<ProviderCompletionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        tools,
        tool_choice: "auto",
        temperature: 0.2,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      if (isRetryableProviderStatus(response.status)) {
        throw new ProviderUnavailableError(
          `Provider ${cfg.name} temporarily unavailable (HTTP ${response.status}): ${errorText.slice(0, 200)}`,
          response.status,
        );
      }
      throw new Error(
        `Provider ${cfg.name} request error (HTTP ${response.status}): ${errorText.slice(0, 200)}`,
      );
    }

    const json = (await response.json()) as {
      choices?: Array<{
        message?: {
          role: "assistant";
          content: string | null;
          tool_calls?: Array<{
            id: string;
            type: "function";
            function: { name: string; arguments: string };
          }>;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    const msg = json.choices?.[0]?.message;
    if (!msg) {
      throw new ProviderUnavailableError(`Provider ${cfg.name} returned an empty response.`);
    }

    return {
      provider: cfg.name,
      model: cfg.model,
      fallbackUsed: false,
      message: {
        role: "assistant",
        content: msg.content ?? null,
        tool_calls: msg.tool_calls,
      },
      usage: json.usage
        ? {
            promptTokens: json.usage.prompt_tokens,
            completionTokens: json.usage.completion_tokens,
            totalTokens: json.usage.total_tokens,
          }
        : undefined,
    };
  } catch (err) {
    if (err instanceof ProviderUnavailableError) throw err;
    if (err instanceof Error && (err.name === "AbortError" || err.name === "TypeError")) {
      throw new ProviderUnavailableError(`Provider ${cfg.name} network/timeout error: ${err.message}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls primary LLM provider (Groq) and falls back to FreeAI ONLY on provider-level
 * failures (rate limits, 5xx, timeouts, network errors).
 */
export async function completeWithFallback(
  messages: ProviderMessage[],
  tools: OpenAiToolDefinition[],
): Promise<ProviderCompletionResult> {
  const providers = getConfiguredProviders();
  if (providers.length === 0) {
    throw new ProviderUnavailableError(
      "No AI provider API keys configured. Set GROQ_API_KEY and/or FREEAI_API_KEY.",
    );
  }

  let lastError: unknown;
  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    try {
      const result = await callOpenAiCompatibleProvider(provider, messages, tools);
      return { ...result, fallbackUsed: i > 0 };
    } catch (err) {
      lastError = err;
      const shouldFallback = err instanceof ProviderUnavailableError && i < providers.length - 1;
      if (shouldFallback) {
        console.warn(`[Genie] Falling back from ${provider.name} to ${providers[i + 1].name}: ${err.message}`);
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new ProviderUnavailableError("All AI providers failed.");
}

interface StreamToolCallAccumulator {
  id: string;
  name: string;
  arguments: string;
}

/**
 * Streams chat completion responses token-by-token via OpenAI-compatible SSE (`stream: true`).
 * Accumulates incremental tool call deltas and falls back from Groq to FreeAI only if a
 * provider-level error occurs before any visible text token is emitted.
 */
export async function streamWithFallback(
  messages: ProviderMessage[],
  tools: OpenAiToolDefinition[],
  onTextDelta: (delta: string) => void,
): Promise<ProviderCompletionResult> {
  const providers = getConfiguredProviders();
  if (providers.length === 0) {
    throw new ProviderUnavailableError(
      "No AI provider API keys configured. Set GROQ_API_KEY and/or FREEAI_API_KEY.",
    );
  }

  let lastError: unknown;
  for (let i = 0; i < providers.length; i++) {
    const cfg = providers[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35_000);
    let emittedText = false;

    try {
      const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          tools,
          tool_choice: "auto",
          temperature: 0.2,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errorText = await response.text().catch(() => "");
        if (isRetryableProviderStatus(response.status)) {
          throw new ProviderUnavailableError(
            `Provider ${cfg.name} temporarily unavailable (HTTP ${response.status}): ${errorText.slice(0, 200)}`,
            response.status,
          );
        }
        throw new Error(
          `Provider ${cfg.name} request error (HTTP ${response.status}): ${errorText.slice(0, 200)}`,
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let content = "";
      const toolAccum = new Map<number, StreamToolCallAccumulator>();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          let chunk: {
            choices?: Array<{
              delta?: {
                content?: string | null;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
          };
          try {
            chunk = JSON.parse(payload);
          } catch {
            continue;
          }

          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;

          if (delta.content) {
            emittedText = true;
            content += delta.content;
            onTextDelta(delta.content);
          }

          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? 0;
              const existing = toolAccum.get(idx) ?? { id: "", name: "", arguments: "" };
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.name += tc.function.name;
              if (tc.function?.arguments) existing.arguments += tc.function.arguments;
              toolAccum.set(idx, existing);
            }
          }
        }
      }

      const toolCalls = Array.from(toolAccum.entries())
        .sort(([a], [b]) => a - b)
        .map(([, tc], idx) => ({
          id: tc.id || `call_${idx}`,
          type: "function" as const,
          function: {
            name: tc.name,
            arguments: tc.arguments || "{}",
          },
        }))
        .filter((tc) => tc.function.name.length > 0);

      return {
        provider: cfg.name,
        model: cfg.model,
        fallbackUsed: i > 0,
        message: {
          role: "assistant",
          content: content || null,
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        },
      };
    } catch (err) {
      lastError = err;
      const shouldFallback =
        !emittedText &&
        i < providers.length - 1 &&
        (err instanceof ProviderUnavailableError ||
          (err instanceof Error && (err.name === "AbortError" || err.name === "TypeError")));
      if (shouldFallback) {
        console.warn(`[Genie] Streaming fallback from ${cfg.name} to ${providers[i + 1].name}: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new ProviderUnavailableError("All AI providers failed.");
}
