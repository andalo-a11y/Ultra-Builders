// Prompt-caching breakpoints for one model turn (plan-assistant-v2 phase A, speed; owner OK 2026-12-14).
// No provider or Deno imports, so the assistant's offline tests (agent.test.mjs) can check exactly where they go.
//
// The request renders tools → system → messages. We mark three places (the API allows at most 4 per request):
//   1. the last tool definition   → the tool list is cached on its own (it is the same for every person);
//   2. the system prompt          → set by the provider (ai.ts); it holds the person's name, role and date, so it is
//                                   cached per person and day;
//   3. the last block of the latest message → the conversation so far; the next round of the same question (and the
//                                   next question in the same chat) reads everything up to here from the cache.
// Earlier marks are never left behind: the arrays are copied and only the copies carry the marks, so the caller's
// conversation stays as it was (and the count can never pass the limit, however many rounds there are).
export const CACHE = { type: "ephemeral" } as const;
export const MAX_BREAKPOINTS = 4;

type Blk = { type?: string; text?: string; cache_control?: unknown; [k: string]: unknown };
type Msg = { role: string; content: unknown };

// Blocks that can carry a cache mark. Thinking blocks can't; an empty text block can't.
const markable = (b: Blk) => !!b && typeof b === "object" &&
  (b.type === "text" ? typeof b.text === "string" && b.text.length > 0
    : ["tool_use", "tool_result", "image", "document", "server_tool_use", "web_search_tool_result", "web_fetch_tool_result"].includes(String(b.type)));

export function withCacheBreakpoints<T>(tools: T[], messages: Msg[]): { tools: T[]; messages: Msg[] } {
  const outTools = tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: CACHE } : t));
  const outMsgs = messages.slice();
  const i = outMsgs.length - 1;
  if (i >= 0) {
    const m = outMsgs[i];
    if (typeof m.content === "string") {
      if (m.content) outMsgs[i] = { ...m, content: [{ type: "text", text: m.content, cache_control: CACHE }] };
    } else if (Array.isArray(m.content)) {
      const blocks = (m.content as Blk[]).slice();
      for (let j = blocks.length - 1; j >= 0; j--) {
        if (markable(blocks[j])) { blocks[j] = { ...blocks[j], cache_control: CACHE }; break; }
      }
      outMsgs[i] = { ...m, content: blocks };
    }
  }
  return { tools: outTools, messages: outMsgs };
}

/** How many cache marks a request body carries (system + tools + messages); used by the tests. */
export function countBreakpoints(req: { system?: unknown; tools?: unknown[]; messages?: Msg[] }) {
  const has = (b: unknown) => !!b && typeof b === "object" && "cache_control" in (b as object) ? 1 : 0;
  let n = 0;
  if (Array.isArray(req.system)) for (const b of req.system) n += has(b);
  for (const t of req.tools ?? []) n += has(t);
  for (const m of req.messages ?? []) if (Array.isArray(m.content)) for (const b of m.content) n += has(b);
  return n;
}
