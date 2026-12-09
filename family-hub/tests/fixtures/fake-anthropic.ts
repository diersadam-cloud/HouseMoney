/**
 * TEST DOUBLE ONLY: a scripted stand-in for POST /v1/messages so the assistant's tool loop,
 * confirmations and storage can be tested end to end without an API key. It is not Claude and
 * says nothing about real model behaviour. The app reaches it through ANTHROPIC_BASE_URL.
 */
import { createServer, type Server } from "node:http";

export interface FakeAnthropic { requests: { headers: Record<string, string | string[] | undefined>; body: Record<string, unknown> }[]; close: () => Promise<void> }
type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: string; is_error?: boolean };
type M = { role: string; content: string | Block[] };

let seq = 0;
const reply = (content: Block[], stop: string) => ({ id: `msg_test_${++seq}`, type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 } });
const toolCall = (name: string, input: unknown) => ({ type: "tool_use", id: `toolu_test_${++seq}`, name, input });

function script(messages: M[]) {
  const last = messages[messages.length - 1]!;
  if (typeof last.content === "string") {
    const t = last.content.toLowerCase();
    if (t.includes("what's on the grocery list")) return reply([toolCall("get_lists", {})], "tool_use");
    if (t.includes("add bread")) return reply([{ type: "text", text: "I'll add bread to the grocery list." }, toolCall("add_list_items", { list: null, items: ["bread"] })], "tool_use");
    return reply([{ type: "text", text: "[test double] I can only answer the scripted test questions." }], "end_turn");
  }
  const results = last.content.filter((b) => b.type === "tool_result");
  const prev = messages[messages.length - 2]!;
  const names = new Map((prev.content as Block[]).filter((b) => b.type === "tool_use").map((b) => [b.id, b.name]));
  const r = results[0]!;
  if (r.is_error) return reply([{ type: "text", text: "Okay, I didn't add anything." }], "end_turn");
  if (names.get(r.tool_use_id) === "get_lists") {
    const lists = JSON.parse(r.content!) as { name: string; open_items: string[] }[];
    return reply([{ type: "text", text: lists.map((l) => `${l.name}: ${l.open_items.join(", ") || "empty"}`).join("; ") }], "end_turn");
  }
  const out = JSON.parse(r.content!) as { added: string[]; list: string };
  return reply([{ type: "text", text: `Added ${out.added.join(", ")} to ${out.list}.` }], "end_turn");
}

export async function startFakeAnthropic(port = 55990): Promise<FakeAnthropic> {
  const requests: FakeAnthropic["requests"] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url?.startsWith("/v1/messages")) { res.writeHead(404).end(); return; }
      const body = JSON.parse(raw) as { messages: M[] };
      requests.push({ headers: req.headers, body });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(script(body.messages)));
    });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return { requests, close: () => new Promise((r) => server.close(() => r())) };
}
