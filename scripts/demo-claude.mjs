#!/usr/bin/env node
/*
 * A scripted stand-in for `claude -p`, for the documentation screenshots (`pnpm screenshots`).
 * It makes real tool calls through the app's MCP endpoint, so the changes and totals shown are the app's own,
 * and prints a fixed reply modelled on real assistant answers. It spends nothing and gives the same result every time.
 *
 *   BOQ_CLAUDE_BIN=scripts/demo-claude.mjs pnpm start
 *
 * Scenarios, chosen by the command used: a price update from a quotation (/prices), a first draft of a
 * two-storey house (/draft), and otherwise a short answer.
 */
const argv = process.argv.slice(2), arg = k => argv[argv.indexOf(k) + 1];
const full = arg('-p') || '', message = full.slice(full.lastIndexOf("## The person's message"));
const url = JSON.parse(arg('--mcp-config')).mcpServers.boq.url;
const out = ev => process.stdout.write(JSON.stringify(ev) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let id = 0;
async function rpc(method, params, notify = false) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++id, method, params }) });
  if (notify) return null;
  const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
}
async function call(name, args = {}) {
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__boq__' + name, input: args }] } });
  await sleep(120);
  const r = await rpc('tools/call', { name, arguments: args });
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
}
const say = text => out({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const money = n => 'Rs. ' + Math.round(n).toLocaleString('en-US');

async function prices() {
  const before = JSON.parse(await call('get_overview')).totals.grand;
  await call('find_prices', { search: '' });
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'att-quotation.txt' } }] } });
  say('The quotation gives cement per bag, sand per cube and T12 per 12 m bar; this worksheet prices sand per cft and steel per 6 m bar.');
  await call('set_prices', { values: { cement: 2800, sand: 185, t12: 1675 } });
  await call('add_note', { text: 'Prices from the hardware quotation of 14/12/2026: cement Rs. 2,800 a bag; sand Rs. 18,500 a cube = Rs. 185 a cft; T12 Rs. 3,350 a 12 m bar = Rs. 1,675 a 6 m bar.' });
  const after = JSON.parse(await call('get_overview')).totals.grand;
  return `I've updated three prices from the quotation dated 14/12/2026:

- **Cement 50 kg:** Rs. 2,500 → **Rs. 2,800** a bag
- **River sand:** Rs. 370 → **Rs. 185** a cft. The quotation says Rs. 18,500 a cube (100 cft).
- **Steel T12:** Rs. 1,600 → **Rs. 1,675** a bar. That's Rs. 3,350 for a 12 m bar, halved because this worksheet uses 6 m bars.

The total went from **${money(before)} → ${money(after)}**. The cheaper sand saves more than the dearer cement and steel add. I've noted the source on the worksheet.

The quotation also lists PVC pipes as a lump sum, and no item here matches that. Shall I add it as a typed row on the ground floor?`;
}

async function draft() {
  await call('get_overview');
  await call('set_floors', { floors: 2 });
  await call('set_stage', { stage: 'f1', area: 1200 });
  await call('set_stage', { stage: 'f2', area: 950 });
  await call('rough_estimate', { stage: 'foundation' });
  await call('rough_estimate', { stage: 'f1', toilets: 1, kitchens: 1 });
  await call('rough_estimate', { stage: 'f2', toilets: 2 });
  await call('rough_estimate', { stage: 'roof' });
  await call('set_mix', { wall_unit: 'c6' });
  await call('read_skill', { name: 'parapet-wall' });
  await call('set_quantities', { stage: 'roof', values: { wall: 369, pl_ext: 800, conc_other: 39, so_10: 197, waterproof: 1073 } });
  await call('add_note', { text: 'First draft from ratios of a typical brick house: ground floor 1,200 sqft (1 bedroom, 1 bathroom, kitchen), first floor 950 sqft (2 bedrooms, 2 bathrooms). Parapet 3′ high, 123 ft long assumed from a square 950 sqft roof.' });
  const o = JSON.parse(await call('get_overview'));
  return `I've drafted the two-storey house. The rough total is **${money(o.totals.grand)}**, about **${money(o.totals.per_sqft)} a sqft** over 2,150 sqft. It's worked out from the ratios of a typical house, so treat it as a first draft.

- **Floors:** ground floor 1,200 sqft with 1 bedroom, 1 bathroom and the kitchen. First floor 950 sqft with 2 bedrooms and 2 bathrooms, and labour 20% dearer upstairs.
- **Walls:** 6″ cement block. Worksheets made from this house will start with it.
- **Roof:** a flat waterproofed terrace with a 3 ft parapet: 369 sqft of block wall plastered on both faces, a concrete strip along the top, and small columns.

Assumptions, which I've written in the notes:
- The parapet is 123 ft long. I treated the roof as a square because there's no plan.
- Doors, windows and electrical points are the standard figures for these floor areas.

What are the roof's real length and width? And is there a balcony or a car porch?`;
}

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'demo', version: '0' } });
  await rpc('notifications/initialized', {}, true);
  await rpc('tools/list', {});
  const reply = message.includes('`update-prices`') ? await prices() : message.includes('`first-draft`') ? await draft()
    : (await call('get_overview'), 'I can help with this estimate: prices, quantities, extra work or a review. What would you like to change?');
  say(reply);
  out({ type: 'result', subtype: 'success', is_error: false, result: reply, total_cost_usd: 0, num_turns: 6 });
} catch (e) {
  out({ type: 'result', subtype: 'error', is_error: true, result: 'demo-claude: ' + e.message });
  process.exit(1);
}
