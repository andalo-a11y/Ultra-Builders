// The one place the app talks to an AI provider (plan-assistant-phase1 §1, §3).
// Everything else (tools, rules, chats, approvals) is ours and doesn't change if the provider does.
// To add a backup provider: implement `AiProvider` for it and pick it in `providerFor`. The nightly test set must pass on
// it before switching (plan §8).
//
// Runs in Supabase Edge Functions (Deno). The API key comes from the function's secrets (ANTHROPIC_API_KEY), never code.
import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";
import { withCacheBreakpoints } from "./cache.ts";

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type TurnResult = { content: unknown[]; stop: string; usage: Usage };
export interface AiProvider {
  name: string;
  // One model turn, streaming text to onText. `messages`/`tools` are in the Anthropic Messages format, which the
  // adapter translates for other providers.
  // effort: how hard the model thinks. Default "high" (what callers that don't say get, unchanged); the assistant chat
  // asks for "medium", or "high" when the person turns on Think harder (owner OK 2026-12-14); the translator and the
  // Daily Logs draft ask for "low", the walkthrough for "medium".
  turn(opts: { model: string; system: string; messages: unknown[]; tools: unknown[]; maxTokens: number;
               onText: (t: string) => void; signal?: AbortSignal; effort?: "low" | "medium" | "high";
               // cacheConversation: also cache the tool list and the conversation (the assistant chat's rounds). One-shot
               // callers (translator, Daily Logs draft, walkthrough) leave it off: a cache write they never read costs more.
               cacheConversation?: boolean }): Promise<TurnResult>;
}

// List prices in USD per million tokens (Anthropic, 2026-12). Unknown models are charged at the highest listed price.
// read: the price of a cache read when it isn't the usual 10% of input (Claude Opus 5.5: $0.20, Anthropic's model
// table 2026-11). Cache writes (5-minute) are 1.25 × input.
const PRICES: Record<string, { in: number; out: number; read?: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, read: 0.2 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
};
export function costUsd(model: string, u: Usage) {
  const p = PRICES[model] ?? { in: 4, out: 20 };
  return (u.input * p.in + u.cacheWrite * p.in * 1.25 + u.cacheRead * (p.read ?? p.in * 0.1) + u.output * p.out) / 1_000_000;
}

export function anthropicProvider(apiKey: string): AiProvider {
  const client = new Anthropic({ apiKey });
  return {
    name: "anthropic",
    async turn({ model, system, messages, tools, maxTokens, onText, signal, effort, cacheConversation }) {
      // prompt caching (_shared/cache.ts): the tool list, the system prompt and the conversation so far (3 of the 4 marks)
      const c = cacheConversation ? withCacheBreakpoints(tools as Record<string, unknown>[], messages as { role: string; content: unknown }[])
        : { tools, messages };
      const stream = client.messages.stream({
        model,
        max_tokens: maxTokens,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        output_config: { effort: effort ?? "high" },
        tools: c.tools.length ? (c.tools as unknown as Anthropic.ToolUnion[]) : undefined,
        messages: c.messages as unknown as Anthropic.MessageParam[],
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
