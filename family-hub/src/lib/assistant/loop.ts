import type Anthropic from "@anthropic-ai/sdk";

type Msg = Anthropic.Beta.BetaMessageParam;
type Create = (body: Anthropic.Beta.MessageCreateParamsNonStreaming) => Promise<Anthropic.Beta.BetaMessage>;

export interface ToolOutcome { content: string; isError?: boolean }
export interface PendingAction { toolUseId: string; name: string; input: unknown; summary: string }
export interface Pending {
  /** Results of read tools from the same model turn, sent together with the decisions on the write tools. */
  ready: { toolUseId: string; content: string; isError: boolean }[];
  actions: PendingAction[];
}
export interface TurnDeps {
  create: Create;
  model: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  system: string;
  tools: Anthropic.Beta.BetaToolUnion[];
  /** Runs a read tool, or a write tool the person already confirmed. Never throws (errors come back as isError). */
  run: (name: string, input: unknown) => Promise<ToolOutcome>;
  /** Write tools need a human yes; returns a one-line description of what would happen, or null for read tools. */
  describeWrite: (name: string, input: unknown) => string | null;
  /** Counts one model request against the household's daily cap; false when the cap is reached. */
  takeRequest: () => Promise<boolean>;
  onUsage?: (u: { input: number; output: number }) => Promise<void> | void;
  maxSteps?: number;
}
export interface TurnResult {
  /** Messages to append to the conversation, in order (never edits earlier ones). */
  append: Msg[];
  reply: string;
  pending: Pending | null;
  stop: "done" | "needs_confirmation" | "limit" | "refusal" | "error" | "max_steps";
}

const textOf = (content: Anthropic.Beta.BetaContentBlock[]) => content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();

/**
 * Drives the model ↔ tool loop for one user turn (manual loop: write tools pause for confirmation).
 * `history` must already end with a user message (new text, or tool results after a confirmation).
 */
export async function runTurn(history: Msg[], d: TurnDeps): Promise<TurnResult> {
  const append: Msg[] = [];
  let last = "";
  for (let step = 0; step < (d.maxSteps ?? 8); step++) {
    if (!(await d.takeRequest())) return { append, reply: "The assistant has reached today's limit for this household. It will be available again tomorrow.", pending: null, stop: "limit" };
    let res: Anthropic.Beta.BetaMessage;
    try {
      res = await d.create({
        model: d.model,
        max_tokens: 16000,
        system: d.system,
        tools: d.tools,
        messages: [...history, ...append],
        output_config: { effort: d.effort },
        cache_control: { type: "ephemeral" },
        // If the model declines on safety grounds, let the API retry on the recommended fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
    } catch (e) {
      return { append, reply: `The assistant couldn't be reached (${(e as Error).message}). Try again in a moment.`, pending: null, stop: "error" };
    }
    await d.onUsage?.({ input: res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0), output: res.usage.output_tokens });
    append.push({ role: "assistant", content: res.content });
    last = textOf(res.content) || last;
    if (res.stop_reason === "refusal") return { append, reply: last || "Sorry, I can't help with that.", pending: null, stop: "refusal" };
    if (res.stop_reason === "pause_turn") continue;
    if (res.stop_reason !== "tool_use") {
      return { append, reply: last || (res.stop_reason === "max_tokens" ? "That answer was too long. Try asking for less at once." : "Done."), pending: null, stop: "done" };
    }
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const ready: Pending["ready"] = [];
    const actions: PendingAction[] = [];
    for (const u of uses) {
      const summary = d.describeWrite(u.name, u.input);
      if (summary) { actions.push({ toolUseId: u.id, name: u.name, input: u.input, summary }); continue; }
      const out = await d.run(u.name, u.input);
      ready.push({ toolUseId: u.id, content: out.content, isError: !!out.isError });
    }
    if (actions.length) return { append, reply: last, pending: { ready, actions }, stop: "needs_confirmation" };
    append.push({ role: "user", content: ready.map((r) => ({ type: "tool_result" as const, tool_use_id: r.toolUseId, content: r.content, ...(r.isError ? { is_error: true } : {}) })) });
  }
  return { append, reply: last || "That took too many steps. Try a simpler request.", pending: null, stop: "max_steps" };
}

/** Builds the single tool-results message for a paused turn once the person has said yes or no. */
export async function resolvePending(p: Pending, approve: boolean, run: TurnDeps["run"]): Promise<{ message: Msg; done: string[] }> {
  const done: string[] = [];
  const results: Anthropic.Beta.BetaToolResultBlockParam[] = p.ready.map((r) => ({ type: "tool_result", tool_use_id: r.toolUseId, content: r.content, ...(r.isError ? { is_error: true } : {}) }));
  for (const a of p.actions) {
    if (!approve) { results.push({ type: "tool_result", tool_use_id: a.toolUseId, content: "The person declined this action. Do not retry it unless they ask again.", is_error: true }); continue; }
    const out = await run(a.name, a.input);
    if (!out.isError) done.push(a.summary);
    results.push({ type: "tool_result", tool_use_id: a.toolUseId, content: out.content, ...(out.isError ? { is_error: true } : {}) });
  }
  return { message: { role: "user", content: results }, done };
}
