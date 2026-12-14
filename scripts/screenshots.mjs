// Takes the screenshots used in the docs. Start the app first (pnpm build && pnpm start), then:
//   pnpm screenshots
// Options (environment): BASE (default http://127.0.0.1:4870), CHROME (path to Chrome or Chromium),
// PLANS_PROJECT (id of a project that has drawings and a proposal, for the drawings and review shots),
// ASSISTANT_SHOTS=1 (also the assistant shots; start the app with BOQ_CLAUDE_BIN=scripts/demo-claude.mjs so the
// replies are the scripted, repeatable ones and nothing is spent).
// Those three shots show the project's drawings and what the agent read from them: use drawings you are
// free to publish, not a client's or your own house.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://127.0.0.1:4870';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const api = async (method, url, body) => {
  const r = await fetch(BASE + '/api' + url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status}`);
  return r.json();
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* demo data: a profile with the sample house and a two-floor house entered by hand */
const profile = await api('POST', '/profiles', { name: 'Demo builder', sample: true });
const demoProjects = await api('GET', `/profiles/${profile.id}/projects`);
const sample = demoProjects.find(p => p.kind !== 'boundary'), wall = demoProjects.find(p => p.kind === 'boundary');
const wallSheet = (await api('GET', `/projects/${wall.id}/worksheets`))[0];
const sheet = (await api('GET', `/projects/${sample.id}/worksheets`))[0];
await api('PATCH', `/projects/${sample.id}`, { payments: [
  { id: 'p1', date: '2026-08-04', stage: 'foundation', type: 'mat', amount: 650000, note: 'Cement, sand, metal' },
  { id: 'p2', date: '2026-08-20', stage: 'foundation', type: 'lab', amount: 400000, note: 'Contractor, first payment' },
  { id: 'p3', date: '2026-09-15', stage: 'foundation', type: 'mat', amount: 520000, note: 'Steel' },
  { id: 'p4', date: '2026-10-02', stage: 'foundation', type: 'lab', amount: 450000, note: 'Contractor, foundation complete' },
  { id: 'p5', date: '2026-10-28', stage: 'f1', type: 'mat', amount: 900000, note: 'Bricks, cement, steel' },
  { id: 'p6', date: '2026-11-12', stage: 'f1', type: 'lab', amount: 350000, note: 'Columns and walls' },
] });
const manual = await api('POST', `/profiles/${profile.id}/projects`, { name: 'Two-floor house (typed in)', floors: 2 });
const plans = process.env.PLANS_PROJECT || '';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
const W = 1440;
async function open(hash, h = 900) {
  await page.setViewport({ width: W, height: h, deviceScaleFactor: 1.5 });
  await page.goto(`${BASE}/#${hash}`, { waitUntil: 'networkidle0' });
  await page.evaluate(h2 => { if (location.hash !== '#' + h2) location.hash = h2; }, hash);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready); await sleep(350);
}
async function shot(name, opts = {}) { await sleep(250); await page.screenshot({ path: path.join(OUT, name + '.png'), ...opts }); console.log('  ' + name + '.png'); }
const clickText = (text, sel = 'button') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(b => b.innerText.trim() === t); if (!el) throw new Error('no ' + s + ' with text ' + t); el.click(); }, text, sel);
const setInput = (label, value) => page.evaluate((l, v) => {
  const el = document.querySelector(`input[aria-label="${l}"]`); if (!el) throw new Error('no input ' + l);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
}, label, String(value));
const top = sel => page.evaluate(s => { const el = document.querySelector(s); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 150); }, sel);

const u = `/u/${profile.id}`, ws = `${u}/p/${sample.id}/w/${sheet.id}`;
console.log('Screenshots into ' + OUT);

await open('/'); await shot('01-profiles');
await open(u); await shot('02-projects');

/* manual entry: floors, rough figures, quantities */
await open(`${u}/p/${manual.id}/building/floors`);
await setInput('Floor area (sqft) – Ground floor', 1000); await setInput('Floor area (sqft) – First floor', 900);
await setInput('Toilets – Ground floor', 1); await setInput('Kitchens – Ground floor', 1); await setInput('Toilets – First floor', 2);
await shot('06-building-floors');
await clickText('Fill rough figures from the floor areas'); await sleep(300);
await clickText('Save building'); await sleep(500);
await open(`${u}/p/${manual.id}/building/elements`); await shot('07-building-elements');
await open(`${u}/p/${manual.id}/building/qty`, 1250); await shot('08-building-quantities');
await api('POST', `/projects/${manual.id}/worksheets`, { name: 'First estimate' });
await open(`${u}/p/${manual.id}/sheets`, 620); await shot('09-worksheets');

/* worksheet */
await open(`${ws}/overview`, 1180); await shot('10-overview');
await open(`${ws}/f1`, 1000); await shot('11-stage');
await clickText('Edit'); await sleep(300); await shot('12-stage-edit');
await clickText('Discard'); await sleep(200);
await open(`${ws}/takeoff`, 1250); await shot('13-quantities');
await open(`${ws}/costs`, 1100); await shot('14-work-costs');
await open(`${ws}/prices`, 900); await shot('15-prices');
await open(`${ws}/settings`, 1000); await shot('16-wall-and-mixes');
await open(`${ws}/payments`, 1500); await shot('17-payments');
await open(`${ws}/overview`, 900); await clickText('Print / PDF'); await sleep(1800); await shot('18-pdf');
await page.keyboard.press('Escape'); await clickText('Close'); await sleep(200);

/* the assistant: a price update from an attached quotation, the command menu, and a first draft from a description */
if (process.env.ASSISTANT_SHOTS) {
  const finished = async (kind, id) => {
    for (let i = 0; i < 150; i++) { const c = await api('GET', `/chats?kind=${kind}&id=${id}`); if (!c.running) return c; await sleep(200); }
    throw new Error('the assistant did not finish');
  };
  const chat = await api('GET', `/chats?kind=worksheet&id=${sheet.id}`), fd = new FormData();
  fd.append('files', new Blob([quotationPdf()], { type: 'application/pdf' }), 'quotation.pdf');
  if (!(await fetch(`${BASE}/api/chats/${chat.id}/attachments`, { method: 'POST', body: fd })).ok) throw new Error('could not attach the quotation');
  await api('POST', `/chats/${chat.id}/messages`, { command: 'prices', text: 'use the attached quotation', base: (await api('GET', `/worksheets/${sheet.id}`)).data });
  const done = await finished('worksheet', sheet.id);
  if (done.messages.at(-1).status !== 'done') throw new Error('Start the app with BOQ_CLAUDE_BIN=scripts/demo-claude.mjs for the assistant shots.');
  await open(`${ws}/overview`, 900); await clickText('✦ Assistant'); await sleep(800);
  const showLastQuestion = () => page.evaluate(() => { const l = document.querySelector('.asst-list'), q = [...l.querySelectorAll('.msg.me')].pop(); l.scrollTop = q.offsetTop - 12; });
  await showLastQuestion(); await shot('29-assistant');
  await page.focus('.asst textarea'); await page.keyboard.type('/'); await sleep(400); await shot('30-assistant-commands');
  await page.keyboard.press('Backspace');

  const described = await api('POST', `/profiles/${profile.id}/projects`, { name: 'Two-storey house (described)', floors: 1 });
  const dchat = await api('GET', `/chats?kind=project&id=${described.id}`);
  await api('POST', `/chats/${dchat.id}/messages`, { command: 'draft', base: described.model,
    text: '2 floors: ground floor 1200 sqft, first floor 950 sqft. 3 bedrooms (1 downstairs), 3 bathrooms (1 down, 2 up), one kitchen. 6 inch cement block walls. Flat roof with a terrace and a 3 ft parapet.' });
  await finished('project', described.id);
  await open(`${u}/p/${described.id}/building/floors`, 1000); await clickText('✦ Assistant'); await sleep(800);
  await clickText('Use these changes'); await sleep(600);   // the draft on the page, unsaved
  await showLastQuestion(); await shot('31-assistant-draft');
}

/* update from master data: change two prices in master data, then open the dialog */
const master = await api('GET', `/profiles/${profile.id}/master`);
master.materials.find(m => m.key === 'cement').price = 2650; master.rateCards[0].rates.find(r => r.key === 'slab').rate = 380;
await api('PUT', `/profiles/${profile.id}/master`, master);
await open(`${ws}/overview`, 760); await clickText('Update from master data'); await sleep(700); await shot('19-update-from-master');
await open(`${u}/master`, 1000); await shot('20-master-data');
await clickText('Labour rate cards'); await sleep(300); await shot('21-rate-cards');

/* Sinhala and a phone-width view */
await open(`${u}/p/${wall.id}/building/wall`, 1150); await shot('24-wall-sizes');
await open(`${u}/p/${wall.id}/w/${wallSheet.id}/wall`, 1000); await shot('25-wall-worksheet');

/* admin (skipped when the server has an admin PIN); the demo profile differs from the standard by the two prices changed above */
if ((await api('GET', '/admin/status')).admin) {
  await open('/admin/master', 900); await shot('26-admin-standard');
  await open('/admin/profiles', 760);
  await page.evaluate(name => { const tr = [...document.querySelectorAll('#tbl-push tbody tr')].find(r => r.innerText.includes(name)); tr?.querySelector('button')?.click(); }, profile.name);
  await sleep(600); await shot('27-admin-push');
  await open('/admin/settings', 640); await shot('28-admin-lock');
}

await open(`${ws}/f1`, 900); await clickText('සිංහල'); await sleep(500); await shot('22-sinhala');
await clickText('English'); await sleep(200);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true }); await page.goto(`${BASE}/#${ws}/overview`, { waitUntil: 'networkidle0' }); await page.reload({ waitUntil: 'networkidle0' }); await sleep(500); await shot('23-phone');

/* drawings, agent log and review need a project with uploaded drawings and a proposal */
if (plans) {
  const pp = await api('GET', `/projects/${plans}`), pu = `/u/${pp.profileId}/p/${plans}`;
  await open(`${pu}/plans`, 1000); await shot('03-drawings');
  await top('.term'); await shot('04-agent-log');
  if (pp.proposal) { await page.setViewport({ width: W, height: 1500, deviceScaleFactor: 1.5 }); await sleep(300); await top('#tbl-review-els'); await page.evaluate(() => window.scrollBy(0, -330)); await shot('05-review'); }
} else console.log('  (set PLANS_PROJECT to also take the drawings, agent log and review shots)');

await browser.close();
if (!process.env.KEEP_DEMO) await api('DELETE', `/profiles/${profile.id}`);
console.log('Done.');

/** A one-page supplier quotation, for the assistant shots. */
function quotationPdf() {
  const lines = ['Lanka Hardware Stores - Quotation', 'Date: 14/12/2026', '', 'Cement 50 kg bag                         Rs. 2,800',
    'River sand, per cube                     Rs. 18,500', 'Tor steel T12, 12 m bar                  Rs. 3,350', 'PVC pipes and fittings (lump sum)    Rs. 65,000', '', 'Prices valid for 7 days.'];
  const st = lines.map((l, i) => `BT /F1 ${i ? 13 : 18} Tf 60 ${720 - i * 26} Td (${l}) Tj ET`).join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${st.length} >>\nstream\n${st}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  return out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
}

