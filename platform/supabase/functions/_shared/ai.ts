// The one place the app talks to an AI provider (plan-assistant-phase1 §1, §3).
// Everything else (tools, rules, chats, approvals) is ours and doesn't change if the provider does.
// To add a backup provider: implement `AiProvider` for it and pick it in `providerFor`. The nightly test set must pass on
// it before switching (plan §8).
//
// Runs in Supabase Edge Functions (Deno). The API key comes from the function's secrets (ANTHROPIC_API_KEY), never code.
import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type TurnResult = { content: unknown[]; stop: string; usage: Usage };
export interface AiProvider {
  name: string;
  // One model turn, streaming text to onText. `messages`/`tools` are in the Anthropic Messages format, which the
  // adapter translates for other providers.
  // effort: how hard the model thinks (default "high", the assistant's setting; the translator asks for "low").
  turn(opts: { model: string; system: string; messages: unknown[]; tools: unknown[]; maxTokens: number;
               onText: (t: string) => void; signal?: AbortSignal; effort?: "low" | "medium" | "high" }): Promise<TurnResult>;
}

// List prices in USD per million tokens (Anthropic, 2026-12). Unknown models are charged at the highest listed price.
const PRICES: Record<string, { in: number; out: number }> = {
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
};
export function costUsd(model: string, u: Usage) {
  const p = PRICES[model] ?? { in: 4, out: 20 };
  return (u.input * p.in + u.cacheWrite * p.in * 1.25 + u.cacheRead * p.in * 0.1 + u.output * p.out) / 1_000_000;
}

export function anthropicProvider(apiKey: string): AiProvider {
  const client = new Anthropic({ apiKey });
  return {
    name: "anthropic",
    async turn({ model, system, messages, tools, maxTokens, onText, signal, effort }) {
      const stream = client.messages.stream({
        model,
        max_tokens: maxTokens,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        output_config: { effort: effort ?? "high" },
        tools: tools.length ? (tools as Anthropic.ToolUnion[]) : undefined,
        messages: messages as Anthropic.MessageParam[],
      }, { signal });
      stream.on("text", (d: string) => onText(d));
      const m = await stream.finalMessage();
      const u = m.usage;
      return {
        content: m.content as unknown[],
        stop: m.stop_reason ?? "end_turn",
        usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
                 cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
      };
    },
  };
}

export function providerFor(env: (k: string) => string): AiProvider | null {
  const key = env("ANTHROPIC_API_KEY");
  return key ? anthropicProvider(key) : null;
}
