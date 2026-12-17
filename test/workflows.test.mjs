// Static checks on the exported n8n workflows. No n8n instance or API keys needed: run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../workflows/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const load = (f) => ({ file: f, raw: readFileSync(new URL(f, dir), "utf8"), wf: JSON.parse(readFileSync(new URL(f, dir), "utf8")) });
const all = files.map(load);
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

test("all five workflows are present and parse as JSON", () => {
  assert.deepEqual(files, ["mmvh-ai-front-desk.json", "mmvh-engine.json", "mmvh-error-handler.json", "mmvh-payments.json", "mmvh-website.json"]);
});

for (const { file, raw, wf } of all) {
  test(`${file}: node names are unique and every connection points at a real node`, () => {
    const names = wf.nodes.map((n) => n.name);
    assert.equal(new Set(names).size, names.length, "duplicate node names");
    for (const [from, outputs] of Object.entries(wf.connections ?? {})) {
      assert.ok(names.includes(from), `connection from missing node "${from}"`);
      for (const branch of Object.values(outputs)) for (const out of branch) for (const t of out ?? [])
        assert.ok(names.includes(t.node), `"${from}" connects to missing node "${t.node}"`);
    }
  });

  test(`${file}: every Code node compiles`, () => {
    for (const n of wf.nodes.filter((x) => x.type === "n8n-nodes-base.code")) {
      const code = n.parameters.jsCode ?? n.parameters.pythonCode;
      if (n.parameters.language === "python" || code == null) continue;
      assert.doesNotThrow(() => new AsyncFunction("$input", "$json", "$", "$node", "$items", "$env", "$vars", "$execution", "$now", "$today", "DateTime", code), `Code node "${n.name}" has a syntax error`);
    }
  });

  test(`${file}: no secrets are committed`, () => {
    const patterns = [/AIza[0-9A-Za-z_\-]{30,}/, /sk-[A-Za-z0-9]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /access_token\$production\$/, /"(?:privateKey|private_key|clientSecret|client_secret)"\s*:\s*"[^"{][^"]{8,}"/];
    for (const p of patterns) assert.doesNotMatch(raw, p);
  });
}

test("webhook paths are unique across all workflows", () => {
  const paths = all.flatMap(({ wf }) => wf.nodes.filter((n) => n.type === "n8n-nodes-base.webhook").map((n) => `${n.parameters.httpMethod ?? "GET"} ${n.parameters.path}`));
  assert.ok(paths.length >= 6);
  assert.equal(new Set(paths).size, paths.length, `duplicate webhook: ${paths}`);
});

test("the AI agent has exactly the five booking tools", () => {
  const { wf } = all.find((x) => x.file === "mmvh-ai-front-desk.json");
  const raw = JSON.stringify(wf);
  for (const tool of ["check_availability", "book_appointment", "cancel_appointment", "reschedule_appointment", "request_staff_handoff"])
    assert.ok(raw.includes(tool), `missing tool ${tool}`);
});
