import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { resolvePending, runTurn, type TurnDeps } from "@/lib/assistant/loop";

type Body = Anthropic.Beta.MessageCreateParamsNonStreaming;
const msg = (content: unknown[], stop: string): Anthropic.Beta.BetaMessage => ({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } } as unknown as Anthropic.Beta.BetaMessage);

function deps(script: ((b: Body) => Anthropic.Beta.BetaMessage)[], over: Partial<TurnDeps> = {}) {
  const bodies: Body[] = [];
  const ran: string[] = [];
  let n = 0;
  const d: TurnDeps = {
    create: async (b) => { bodies.push(structuredClone(b)); return script[n++]!(b); },
    model: "claude-opus-5-5", effort: "medium", system: "sys", tools: [],
    run: async (name, input) => { ran.push(`${name}:${JSON.stringify(input)}`); return { content: `${name} ok` }; },
    describeWrite: (name) => (name.startsWith("add_") ? `would ${name}` : null),
    takeRequest: async () => true,
    ...over,
  };
  return { d, bodies, ran };
}

describe("assistant loop", () => {
  it("runs read tools, returns all results in one message, and finishes", async () => {
    const { d, bodies, ran } = deps([
      () => msg([{ type: "thinking", thinking: "", signature: "sig" }, { type: "tool_use", id: "t1", name: "get_lists", input: {} }, { type: "tool_use", id: "t2", name: "get_chores", input: {} }], "tool_use"),
      () => msg([{ type: "text", text: "You need milk." }], "end_turn"),
    ]);
    const r = await runTurn([{ role: "user", content: "hi" }], d);
    expect(r).toMatchObject({ stop: "done", reply: "You need milk.", pending: null });
    expect(ran).toEqual(["get_lists:{}", "get_chores:{}"]);
    // Second request replays the assistant turn unchanged (thinking block included) and one results message.
    expect(bodies[1]!.messages).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "tool_use", id: "t1", name: "get_lists", input: {} }, { type: "tool_use", id: "t2", name: "get_chores", input: {} }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "get_lists ok" }, { type: "tool_result", tool_use_id: "t2", content: "get_chores ok" }] },
    ]);
    expect(bodies[0]).toMatchObject({ model: "claude-opus-5-5", output_config: { effort: "medium" }, fallbacks: "default", betas: ["server-side-fallback-2026-07-01"], cache_control: { type: "ephemeral" } });
    expect(r.append).toHaveLength(3);
  });

  it("pauses on a write tool, then runs it only after a yes", async () => {
    const { d, ran } = deps([() => msg([{ type: "text", text: "I'll add it." }, { type: "tool_use", id: "w", name: "add_list_items", input: { items: ["milk"] } }, { type: "tool_use", id: "r", name: "get_lists", input: {} }], "tool_use")]);
    const r = await runTurn([{ role: "user", content: "add milk" }], d);
    expect(r.stop).toBe("needs_confirmation");
    expect(r.pending).toEqual({ ready: [{ toolUseId: "r", content: "get_lists ok", isError: false }], actions: [{ toolUseId: "w", name: "add_list_items", input: { items: ["milk"] }, summary: "would add_list_items" }] });
    expect(ran).toEqual(["get_lists:{}"]);

    const yes = await resolvePending(r.pending!, true, d.run);
    expect(ran).toEqual(["get_lists:{}", 'add_list_items:{"items":["milk"]}']);
    expect(yes.message.content).toEqual([{ type: "tool_result", tool_use_id: "r", content: "get_lists ok" }, { type: "tool_result", tool_use_id: "w", content: "add_list_items ok" }]);
    expect(yes.done).toEqual(["would add_list_items"]);

    const no = await resolvePending(r.pending!, false, d.run);
    expect((no.message.content as { is_error?: boolean; content: string }[])[1]).toMatchObject({ is_error: true, content: expect.stringMatching(/declined/) });
    expect(ran).toHaveLength(2);
  });

  it("stops at the daily cap, on refusal, on API errors and after too many steps", async () => {
    expect((await runTurn([{ role: "user", content: "x" }], deps([], { takeRequest: async () => false }).d)).stop).toBe("limit");
    expect((await runTurn([{ role: "user", content: "x" }], deps([() => msg([], "refusal")]).d))).toMatchObject({ stop: "refusal", reply: "Sorry, I can't help with that." });
    expect((await runTurn([{ role: "user", content: "x" }], deps([() => { throw new Error("overloaded"); }]).d))).toMatchObject({ stop: "error", reply: expect.stringMatching(/overloaded/) });
    const loop = () => msg([{ type: "tool_use", id: "t", name: "get_lists", input: {} }], "tool_use");
    expect((await runTurn([{ role: "user", content: "x" }], { ...deps(Array(3).fill(loop)).d, maxSteps: 3 })).stop).toBe("max_steps");
  });
});
