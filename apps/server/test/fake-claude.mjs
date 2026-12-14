#!/usr/bin/env node
// A stand-in for `claude -p` in tests: talks to the server's MCP endpoint like Claude Code does and prints
// stream-json events. It reads the prompt for instructions: "price cement N" sets the cement price,
// "parapet" adds a parapet to the last stage, anything else only reads the overview.
const argv = process.argv.slice(2), arg = k => argv[argv.indexOf(k) + 1];
const full = arg('-p'), prompt = full.slice(full.lastIndexOf("## The person's message")), cfg = JSON.parse(arg('--mcp-config')), url = cfg.mcpServers.boq.url;
const out = ev => process.stdout.write(JSON.stringify(ev) + '\n');
let id = 0;
async function rpc(method, params, notify = false) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++id, method, params }) });
  if (notify) return null;
  const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
}
async function call(name, args = {}) {
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__boq__' + name, input: args }] } });
  const r = await rpc('tools/call', { name, arguments: args });
  return { text: r.content[0].text, isError: r.isError };
}
if (/take forever/.test(prompt)) { await new Promise(r => setTimeout(r, 60_000)); }
if (/check guardrails/.test(prompt)) {
  const sys = arg('--system-prompt');
  const flags = { maxTurns: arg('--max-turns'), disallowed: arg('--disallowedTools'), tools: arg('--tools'), scope: sys.includes('## Scope and rules'), unfilled: /\{\{[A-Z]+\}\}/.test(sys) };
  out({ type: 'result', subtype: 'success', is_error: false, result: 'flags ' + JSON.stringify(flags) });
  process.exit(0);
}
if (/sign-in expired/.test(prompt)) {
  out({ type: 'assistant', message: { content: [{ type: 'text', text: 'Failed to authenticate.' }] }, error: 'authentication_failed' });
  out({ type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate: run claude auth login.' });
  process.exit(1);
}
try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fake', version: '0' } });
  await rpc('notifications/initialized', {}, true);
  const { tools } = await rpc('tools/list', {});
  const ov = JSON.parse((await call('get_overview')).text);
  let reply = `Read the ${ov.document}: total Rs. ${ov.totals.grand}. Tools: ${tools.length}. Protocol ${init.protocolVersion}.`;
  const m = /price cement (\d+)/.exec(prompt);
  if (m) { const r = await call('set_prices', { values: { cement: +m[1] } }); reply += r.isError ? ` Could not: ${r.text}` : ` ${r.text}`; }
  if (/parapet/.test(prompt)) { const st = ov.stages[ov.stages.length - 1].id; const r = await call('set_quantities', { stage: st, values: { wall: 210, pl_ext: 450 } }); reply += r.isError ? ` Could not: ${r.text}` : ` Parapet on ${st}.`; }
  if (/skill/.test(prompt)) { const r = await call('read_skill', { name: 'parapet-wall' }); reply += ` Skill: ${r.text.slice(0, 20)}`; }
  out({ type: 'assistant', message: { content: [{ type: 'text', text: 'Working on it.' }] } });
  out({ type: 'result', subtype: 'success', is_error: false, result: reply, total_cost_usd: 0, num_turns: 3 });
} catch (e) {
  process.stderr.write('fake-claude: ' + e.message + '\n'); process.exit(1);
}
