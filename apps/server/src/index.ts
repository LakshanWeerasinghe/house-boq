import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { SAMPLE_BOUNDARY, adoptMasterWalls, barLength, boundaryModel, clone, createWorksheet, isBuildingModel, isMasterData, isPayment, isWorksheet, modelOf, newModel, sampleWorksheet, setWorksheetBarLength, totals, uid, type Worksheet } from '@house-boq/engine';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { streamSSE } from 'hono/streaming';
import fs from 'node:fs';
import path from 'node:path';
import { cancelAllRuns, cancelRun, getRun, latestRun, runBus, startRun } from './agent.ts';
import { addAttachments, attachmentPage, cancelAllChats, cancelChat, chatBus, chatFor, chatView, deleteChat, deleteChatsOf, getChat, loadSkills, markApplied, removeAttachment, sendMessage, type ChatMessage, type ChatTarget } from './chat.ts';
import { mcp } from './mcp.ts';
import { admin, mayEditProfileMaster, profileMaster, saveProfileMaster, standardMaster } from './admin.ts';
import { renderImage, renderPdf } from './pdf.ts';
import { localOnly } from './security.ts';
import { PORT } from './paths.ts';
import { DATA, ROOT, db, projectDir, store } from './store.ts';
import type { FileRec, Profile, Project, Run, RunLog, WorksheetDoc } from './types.ts';

const app = new Hono();
const now = () => Date.now();
const MB = 1024 * 1024;

/* ---------- request guards and errors ---------- */
app.use('*', localOnly());
app.use('/api/*', async (c, next) => {
  // drawings can be large; everything else is a JSON document
  const maxSize = c.req.method === 'POST' && /\/(files|attachments)$/.test(c.req.path) ? 500 * MB : 25 * MB;
  return bodyLimit({ maxSize, onError: c2 => c2.json({ error: 'The request is too large.' }, 413) })(c, next);
});
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  if (err instanceof SyntaxError) return c.json({ error: 'The request body is not valid JSON.' }, 400);
  console.error(`${c.req.method} ${c.req.path}:`, err);
  return c.json({ error: 'Something went wrong on the server.' }, 500);
});
const bad = (c: any, msg: string, code = 400) => c.json({ error: msg }, code);

/* ---------- helpers ---------- */
const master = profileMaster;
/** Totals are worked out when sent, so a worksheet saved by an older version still shows the right figure. */
const liveTotal = (d: WorksheetDoc) => { try { return totals(d.data).grand; } catch { return d.total; } };
function wsSummary(d: WorksheetDoc) { return { id: d.id, projectId: d.projectId, name: d.name, createdAt: d.createdAt, updatedAt: d.updatedAt, total: liveTotal(d) }; }
function projectSummary(p: Project) {
  const sheets = store.list<WorksheetDoc>('worksheets', p.id);
  return { id: p.id, profileId: p.profileId, name: p.name, note: p.note, createdAt: p.createdAt, updatedAt: p.updatedAt, floors: p.model.floors, kind: p.model.kind || 'house', length: p.model.boundary?.length || 0, files: p.files.length,
    worksheets: sheets.length, total: sheets.length ? liveTotal(sheets[sheets.length - 1]) : 0, hasProposal: !!p.proposal };
}
function saveProject(p: Project) { p.updatedAt = now(); return store.put('projects', p.id, p.profileId, p); }
function newWorksheetDoc(projectId: string, name: string, data: Worksheet): WorksheetDoc {
  const d: WorksheetDoc = { id: uid('w'), projectId, name, createdAt: now(), updatedAt: now(), total: totals(data).grand, data };
  return store.put('worksheets', d.id, projectId, d);
}
function addSample(profileId: string): Project {
  const ws = sampleWorksheet();
  // the original was priced in 12 m bars; convert it to the bar length this profile buys
  setWorksheetBarLength(ws, barLength(master(profileId).mixes));
  // and to the profile's wall units, with its default wall selected
  adoptMasterWalls(ws, master(profileId));
  const p: Project = { id: uid('p'), profileId, name: 'Sample: three-storey house', note: 'The estimate the calculator was first built for. Open it to see how the sheets connect.', createdAt: now(), updatedAt: now(), model: modelOf(ws), files: [], payments: [] };
  store.put('projects', p.id, profileId, p); newWorksheetDoc(p.id, 'Original estimate', ws);
  return p;
}
function addSampleWall(profileId: string): Project {
  const ws = createWorksheet(boundaryModel(SAMPLE_BOUNDARY), master(profileId));
  const p: Project = { id: uid('p'), profileId, name: 'Sample: boundary wall', note: 'A 52′-8″ boundary wall on a rubble base, with a gate and a bin space.', createdAt: now(), updatedAt: now(), model: modelOf(ws), files: [], payments: [] };
  store.put('projects', p.id, profileId, p); newWorksheetDoc(p.id, 'Wall estimate', ws);
  return p;
}
function deleteProject(id: string) {
  store.list<WorksheetDoc>('worksheets', id).forEach(w => deleteChatsOf(w.id)); deleteChatsOf(id);
  store.delByParent('worksheets', id); store.delByParent('runs', id); store.del('projects', id);
  fs.rmSync(projectDir(id), { recursive: true, force: true });
}
function slug(name: string) { return name.replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'file'; }

/* ---------- profiles ---------- */
app.get('/api/health', c => c.json({ ok: true, app: 'house-boq', data: DATA }));
app.get('/api/profiles', c => c.json(store.list<Profile>('profiles').map(p => ({ ...p, projects: store.list<Project>('projects', p.id).length }))));
app.post('/api/profiles', async c => {
  const b = await c.req.json().catch(() => ({})), name = String(b.name || '').trim(); if (!name) return bad(c, 'A profile needs a name.');
  const p: Profile = { id: uid('u'), name, createdAt: now() };
  store.put('profiles', p.id, null, p); store.put('master', p.id, null, standardMaster());
  if (b.sample) { addSample(p.id); addSampleWall(p.id); }
  return c.json(p);
});
app.patch('/api/profiles/:id', async c => {
  const p = store.get<Profile>('profiles', c.req.param('id')); if (!p) return bad(c, 'Profile not found.', 404);
  const b = await c.req.json(); if (String(b.name || '').trim()) p.name = String(b.name).trim();
  return c.json(store.put('profiles', p.id, null, p));
});
app.delete('/api/profiles/:id', c => {
  const id = c.req.param('id'); store.list<Project>('projects', id).forEach(p => deleteProject(p.id));
  store.del('master', id); store.del('masterPrev', id); store.del('profiles', id); return c.json({ ok: true });
});
app.get('/api/profiles/:id/master', c => c.json(master(c.req.param('id'))));
const LOCKED = 'An admin has locked master data. Ask them, or enter the admin PIN in Admin.';
app.put('/api/profiles/:id/master', async c => {
  if (!mayEditProfileMaster(c)) return bad(c, LOCKED, 403);
  const m = await c.req.json().catch(() => null); if (!isMasterData(m)) return bad(c, 'This is not master data.');
  return c.json(saveProfileMaster(c.req.param('id'), m));
});
/* "Reset to defaults" restores the standard master data the admin keeps */
app.post('/api/profiles/:id/master/reset', c => mayEditProfileMaster(c) ? c.json(saveProfileMaster(c.req.param('id'), clone(standardMaster()))) : bad(c, LOCKED, 403));

/* ---------- admin ---------- */
app.route('/api/admin', admin);

/* export / import: a profile with its master data, projects and worksheets (drawings are not included) */
app.get('/api/profiles/:id/export', c => {
  const p = store.get<Profile>('profiles', c.req.param('id')); if (!p) return bad(c, 'Profile not found.', 404);
  const projects = store.list<Project>('projects', p.id).map(pr => ({ ...pr, files: [], proposal: null, worksheets: store.list<WorksheetDoc>('worksheets', pr.id) }));
  return c.json({ kind: 'house-boq-profile', version: 1, exportedAt: now(), profile: p, master: master(p.id), projects });
});
app.post('/api/import', async c => {
  const b = await c.req.json().catch(() => null);
  if (!b || b.kind !== 'house-boq-profile' || !b.profile) return bad(c, 'This is not a House BOQ profile export.');
  const p: Profile = { id: uid('u'), name: String(b.profile.name || 'Imported profile') + ' (imported)', createdAt: now() };
  store.put('profiles', p.id, null, p); store.put('master', p.id, null, isMasterData(b.master) ? b.master : standardMaster());
  const projects: any[] = Array.isArray(b.projects) ? b.projects.filter((pr: any) => pr && isBuildingModel(pr.model)) : [];
  projects.forEach(pr => {
    const np: Project = { ...pr, id: uid('p'), profileId: p.id, files: [], proposal: null, payments: Array.isArray(pr.payments) ? pr.payments.filter(isPayment) : [] }; delete (np as any).worksheets;
    store.put('projects', np.id, p.id, np);
    (Array.isArray(pr.worksheets) ? pr.worksheets : []).filter((w: WorksheetDoc) => w && isWorksheet(w.data)).forEach((w: WorksheetDoc) => { const wid = uid('w'); store.put('worksheets', wid, np.id, { ...w, id: wid, projectId: np.id }); });
  });
  return c.json(p);
});

/* ---------- projects ---------- */
app.get('/api/profiles/:id/projects', c => c.json(store.list<Project>('projects', c.req.param('id')).map(projectSummary)));
app.post('/api/profiles/:id/projects', async c => {
  const profileId = c.req.param('id'), b = await c.req.json().catch(() => ({}));
  if (!store.get<Profile>('profiles', profileId)) return bad(c, 'Profile not found.', 404);
  if (b.sample === 'boundary') return c.json(addSampleWall(profileId));
  if (b.sample) return c.json(addSample(profileId));
  const name = String(b.name || '').trim(); if (!name) return bad(c, 'A project needs a name.');
  const p: Project = { id: uid('p'), profileId, name, note: String(b.note || ''), createdAt: now(), updatedAt: now(), model: b.kind === 'boundary' ? boundaryModel() : newModel(Number(b.floors) || 1, master(profileId)), files: [], payments: [] };
  return c.json(store.put('projects', p.id, profileId, p));
});
app.get('/api/projects/:id', c => { const p = store.get<Project>('projects', c.req.param('id')); return p ? c.json(p) : bad(c, 'Project not found.', 404); });
app.patch('/api/projects/:id', async c => {
  const p = store.get<Project>('projects', c.req.param('id')); if (!p) return bad(c, 'Project not found.', 404);
  const b = await c.req.json();
  if (typeof b.name === 'string' && b.name.trim()) p.name = b.name.trim();
  if (typeof b.note === 'string') p.note = b.note;
  if (b.model !== undefined) { if (!isBuildingModel(b.model)) return bad(c, 'This is not a building model.'); p.model = b.model; }
  if (b.payments !== undefined) { if (!Array.isArray(b.payments) || !b.payments.every(isPayment)) return bad(c, 'The payment log is not valid.'); p.payments = b.payments; }
  if ('proposal' in b && b.proposal === null) { p.proposal = null; p.proposalRun = null; }
  return c.json(saveProject(p));
});
app.delete('/api/projects/:id', c => { deleteProject(c.req.param('id')); return c.json({ ok: true }); });

/* ---------- drawings ---------- */
app.post('/api/projects/:id/files', async c => {
  const p = store.get<Project>('projects', c.req.param('id')); if (!p) return bad(c, 'Project not found.', 404);
  const body = await c.req.parseBody({ all: true }), raw = body['files'];
  const files = (Array.isArray(raw) ? raw : [raw]).filter((f): f is File => f instanceof File);
  if (!files.length) return bad(c, 'No file was sent.');
  const filesDir = projectDir(p.id, 'files'), pagesDir = projectDir(p.id, 'pages');
  fs.mkdirSync(filesDir, { recursive: true }); fs.mkdirSync(pagesDir, { recursive: true });
  const added: FileRec[] = [], failed: { name: string; error: string }[] = [];
  for (const f of files) {
    const ext = (path.extname(f.name) || '').toLowerCase(), isPdf = ext === '.pdf' || f.type === 'application/pdf', isImg = /^\.(png|jpe?g|webp)$/.test(ext);
    if (!isPdf && !isImg) { failed.push({ name: f.name, error: 'Only PDF, PNG, JPG and WebP files can be read.' }); continue; }
    const id = uid('f'), buf = Buffer.from(await f.arrayBuffer());
    let stem = slug(f.name), n = 2; const taken = (s: string) => p.files.concat(added).some(x => x.pages.some(pg => pg.name.startsWith(s + '.') || pg.name.startsWith(s + '-p')));
    while (taken(stem)) stem = slug(f.name) + '-' + n++;
    try {
      const pages = isPdf ? await renderPdf(buf, stem) : await renderImage(buf, stem);
      const stored = id + (isPdf ? '.pdf' : ext); fs.writeFileSync(path.join(filesDir, stored), buf);
      for (const pg of pages) { fs.writeFileSync(path.join(pagesDir, pg.name), pg.png); for (const t of pg.tiles) fs.writeFileSync(path.join(pagesDir, t.name), t.png); }
      added.push({ id, name: f.name, kind: isPdf ? 'pdf' : 'image', size: buf.length, stored, uploadedAt: now(), pages: pages.map(pg => ({ name: pg.name, w: pg.w, h: pg.h, tiles: pg.tiles.map(t => t.name) })) });
    } catch (e) { failed.push({ name: f.name, error: 'This file could not be opened: ' + String((e as Error).message || e).slice(0, 160) }); }
  }
  const fresh = store.get<Project>('projects', p.id)!; fresh.files.push(...added); saveProject(fresh);
  return c.json({ files: fresh.files, failed });
});
app.delete('/api/projects/:id/files/:fid', c => {
  const p = store.get<Project>('projects', c.req.param('id')); if (!p) return bad(c, 'Project not found.', 404);
  const f = p.files.find(x => x.id === c.req.param('fid'));
  if (f) {
    fs.rmSync(path.join(projectDir(p.id, 'files'), f.stored), { force: true });
    f.pages.forEach(pg => [pg.name, ...pg.tiles].forEach(n => fs.rmSync(path.join(projectDir(p.id, 'pages'), n), { force: true })));
    p.files = p.files.filter(x => x.id !== f.id); saveProject(p);
  }
  return c.json({ files: p.files });
});
app.get('/api/projects/:id/pages/:name', c => {
  const name = path.basename(c.req.param('name')), file = path.join(projectDir(c.req.param('id'), 'pages'), name);
  if (!/\.png$/.test(name) || !fs.existsSync(file)) return bad(c, 'Not found.', 404);
  return c.body(fs.readFileSync(file), 200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600' });
});

/* ---------- agent runs ---------- */
app.post('/api/projects/:id/runs', async c => {
  const p = store.get<Project>('projects', c.req.param('id')); if (!p) return bad(c, 'Project not found.', 404);
  if (p.model.kind === 'boundary') return bad(c, 'Reading drawings is for houses only.');
  if (!p.files.length) return bad(c, 'Upload at least one drawing first.');
  const b = await c.req.json().catch(() => ({}));
  return c.json(startRun(p, typeof b.hint === 'string' ? b.hint : undefined));
});
app.get('/api/projects/:id/runs/latest', c => c.json(latestRun(c.req.param('id'))));
app.get('/api/runs/:id', c => { const r = getRun(c.req.param('id')); return r ? c.json(r) : bad(c, 'Run not found.', 404); });
app.post('/api/runs/:id/cancel', c => c.json({ ok: cancelRun(c.req.param('id')) }));
app.get('/api/runs/:id/events', c => streamSSE(c, async stream => {
  const id = c.req.param('id'), run = getRun(id);
  if (!run) { await stream.writeSSE({ event: 'end', data: '{}' }); return; }
  for (const e of run.log) await stream.writeSSE({ event: 'log', data: JSON.stringify(e) });
  const bus = runBus(id);
  if (!bus || run.endedAt) { await stream.writeSSE({ event: 'end', data: JSON.stringify({ status: run.status }) }); return; }
  await new Promise<void>(resolve => {
    const onLog = (e: RunLog) => { stream.writeSSE({ event: 'log', data: JSON.stringify(e) }).catch(() => {}); };
    const onEnd = (r: Run) => { stream.writeSSE({ event: 'end', data: JSON.stringify({ status: r.status }) }).catch(() => {}).finally(done); };
    const done = () => { bus.off('log', onLog); bus.off('end', onEnd); resolve(); };
    bus.on('log', onLog); bus.on('end', onEnd); stream.onAbort(done);
  });
}));

/* ---------- worksheets ---------- */
app.get('/api/projects/:id/worksheets', c => c.json(store.list<WorksheetDoc>('worksheets', c.req.param('id')).map(wsSummary)));
app.post('/api/projects/:id/worksheets', async c => {
  const p = store.get<Project>('projects', c.req.param('id')); if (!p) return bad(c, 'Project not found.', 404);
  const b = await c.req.json().catch(() => ({})), name = String(b.name || '').trim() || 'Worksheet';
  let data: Worksheet;
  if (b.data) { if (!isWorksheet(b.data)) return bad(c, 'This is not a worksheet.'); data = b.data; } /* duplicate or import */
  else data = createWorksheet(p.model, master(p.profileId), b.rateCardId);
  return c.json(newWorksheetDoc(p.id, name, clone(data)));
});
app.get('/api/worksheets/:id', c => { const d = store.get<WorksheetDoc>('worksheets', c.req.param('id')); return d ? c.json(d) : bad(c, 'Worksheet not found.', 404); });
app.put('/api/worksheets/:id', async c => {
  const d = store.get<WorksheetDoc>('worksheets', c.req.param('id')); if (!d) return bad(c, 'Worksheet not found.', 404);
  const b = await c.req.json();
  if (typeof b.name === 'string' && b.name.trim()) d.name = b.name.trim();
  if (b.data !== undefined) { if (!isWorksheet(b.data)) return bad(c, 'This is not a worksheet.'); d.data = b.data; d.total = totals(d.data).grand; }
  d.updatedAt = now(); return c.json(store.put('worksheets', d.id, d.projectId, d));
});
app.delete('/api/worksheets/:id', c => { deleteChatsOf(c.req.param('id')); store.del('worksheets', c.req.param('id')); return c.json({ ok: true }); });

/* ---------- assistant: a chat per worksheet or project, answered by Claude Code headless ---------- */
app.get('/api/assistant/skills', c => c.json(loadSkills().map(({ body: _body, ...s }) => s)));
app.get('/api/chats', c => {
  const kind = c.req.query('kind'), id = c.req.query('id') || '';
  if (kind !== 'worksheet' && kind !== 'project') return bad(c, 'kind is worksheet or project.');
  const chat = chatFor({ kind, id }); return chat ? c.json(chatView(chat)) : bad(c, 'Not found.', 404);
});
/* "/new": forget this conversation and its attachments, and start a fresh one */
app.delete('/api/chats/:id', c => {
  const old = getChat(c.req.param('id')); if (!old) return bad(c, 'Chat not found.', 404);
  const target: ChatTarget = old.target; deleteChat(old.id);
  const chat = chatFor(target); return chat ? c.json(chatView(chat)) : bad(c, 'Not found.', 404);
});
app.post('/api/chats/:id/attachments', async c => {
  const chat = getChat(c.req.param('id')); if (!chat) return bad(c, 'Chat not found.', 404);
  const body = await c.req.parseBody({ all: true }), raw = body['files'];
  const files = (Array.isArray(raw) ? raw : [raw]).filter((f): f is File => f instanceof File);
  if (!files.length) return bad(c, 'No file was sent.');
  const failed = await addAttachments(chat, files);
  return c.json({ chat: chatView(getChat(chat.id)!), failed });
});
app.delete('/api/chats/:id/attachments/:aid', c => {
  const chat = getChat(c.req.param('id')); if (!chat) return bad(c, 'Chat not found.', 404);
  removeAttachment(chat, c.req.param('aid')); return c.json(chatView(chat));
});
app.get('/api/chats/:id/pages/:name', c => {
  const file = attachmentPage(c.req.param('id'), c.req.param('name')); if (!file) return bad(c, 'Not found.', 404);
  return c.body(fs.readFileSync(file), 200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600' });
});
app.post('/api/chats/:id/messages', async c => {
  const chat = getChat(c.req.param('id')); if (!chat) return bad(c, 'Chat not found.', 404);
  const b = await c.req.json();
  const r = sendMessage(chat, { text: typeof b.text === 'string' ? b.text : '', base: b.base, command: typeof b.command === 'string' ? b.command : undefined });
  if (!r.ok) return bad(c, r.error, 409);
  return c.json(chatView(getChat(chat.id)!));
});
app.post('/api/chats/:id/messages/:mid/applied', async c => {
  const chat = getChat(c.req.param('id')); if (!chat) return bad(c, 'Chat not found.', 404);
  const b = await c.req.json().catch(() => ({}));
  return markApplied(chat, c.req.param('mid'), b.applied !== false) ? c.json({ ok: true }) : bad(c, 'Message not found.', 404);
});
app.post('/api/chats/:id/cancel', c => c.json({ ok: cancelChat(c.req.param('id')) }));
app.get('/api/chats/:id/events', c => streamSSE(c, async stream => {
  const bus = chatBus(c.req.param('id'));
  if (!bus) { await stream.writeSSE({ event: 'end', data: '{}' }); return; }
  await new Promise<void>(resolve => {
    const onLog = (e: RunLog) => { stream.writeSSE({ event: 'log', data: JSON.stringify(e) }).catch(() => {}); };
    const onEnd = (m: ChatMessage) => { stream.writeSSE({ event: 'end', data: JSON.stringify({ id: m.id, status: m.status }) }).catch(() => {}).finally(done); };
    const done = () => { bus.off('log', onLog); bus.off('end', onEnd); resolve(); };
    bus.on('log', onLog); bus.on('end', onEnd); stream.onAbort(done);
  });
}));

/* the tools the chat agent calls; reachable only with a running chat's token */
app.use('/mcp/*', bodyLimit({ maxSize: 5 * MB, onError: c => c.json({ error: 'The request is too large.' }, 413) }));
app.route('/mcp', mcp);

app.all('/api/*', c => bad(c, 'Not found.', 404));

/* ---------- the built web app ---------- */
const dist = path.join(ROOT, 'apps', 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use('/*', serveStatic({ root: path.relative(process.cwd(), dist) }));
  app.get('*', c => c.html(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')));
}

const port = PORT;
const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => console.log(`House BOQ server on http://127.0.0.1:${port}  (data: ${DATA})`));

/* stop agent runs (they cost money) and close the database cleanly on Control-C or a closed window */
let stopping = false;
function shutdown(signal: string) {
  if (stopping) return; stopping = true;
  console.log(`\n${signal}: stopping House BOQ.`);
  cancelAllRuns(); cancelAllChats();
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => shutdown(sig));
