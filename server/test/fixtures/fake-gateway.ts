// A stand-in for `omp auth-gateway stdio` (voicebrain tests): the same JSON lines, answers from rules instead of a
// model. FAKE_GATEWAY_RULES: [{match, delayMs?, tools?: [{name, args}], content?}] – the first rule whose `match`
// occurs in the request's last message answers. FAKE_GATEWAY_LOG: a file that gets each request body as a line.
// FAKE_GATEWAY_MODELS: the ids of GET /v1/models (comma-separated, default the Haiku model).
import { appendFileSync } from "node:fs";

interface Rule {
  match: string;
  delayMs?: number;
  tools?: { name: string; args?: unknown }[];
  content?: string;
}

const rules: Rule[] = JSON.parse(process.env.FAKE_GATEWAY_RULES ?? "[]");
const models = (process.env.FAKE_GATEWAY_MODELS ?? "anthropic/claude-haiku-4-5").split(",").filter(Boolean);
const out = (line: object) => process.stdout.write(`${JSON.stringify(line)}\n`);

out({ ready: true, version: "fake" });

let buffer = "";
let calls = 0;
for await (const chunk of Bun.stdin.stream()) {
  buffer += new TextDecoder().decode(chunk);
  for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
    const req = JSON.parse(buffer.slice(0, nl));
    buffer = buffer.slice(nl + 1);
    if (req.method === "GET" && req.path === "/v1/models") {
      out({ id: req.id, status: 200, body: { object: "list", data: models.map((id) => ({ id })) } });
      continue;
    }
    if (process.env.FAKE_GATEWAY_LOG) appendFileSync(process.env.FAKE_GATEWAY_LOG, `${JSON.stringify(req.body)}\n`);
    const last = req.body.messages.at(-1)?.content ?? "";
    const rule = rules.find((r) => last.includes(r.match));
    if (!rule) {
      out({ id: req.id, status: 400, body: { error: { message: "no rule" } } });
      continue;
    }
    const message = {
      role: "assistant",
      content: rule.content ?? null,
      tool_calls: rule.tools?.map((t) => ({
        id: `call_${++calls}`,
        type: "function",
        function: { name: t.name, arguments: JSON.stringify(t.args ?? {}) },
      })),
    };
    setTimeout(
      () => out({ id: req.id, status: 200, body: { object: "chat.completion", choices: [{ index: 0, message }] } }),
      rule.delayMs ?? 0,
    );
  }
}
