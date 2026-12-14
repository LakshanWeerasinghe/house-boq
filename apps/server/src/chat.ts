import {
  ASSISTANT_LIMITS, clone, createWorksheet, isBuildingModel, isWorksheet, runTool, toolsFor, totals, uid,
  type AssistantTarget, type BuildingModel, type MasterData, type ToolCtx, type Worksheet,
} from '@house-boq/engine';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { profileMaster } from './admin.ts';
import { closeMcpSession, openMcpSession } from './mcp.ts';
import { DATA, PORT, ROOT } from './paths.ts';
import { pdfText, renderImage, renderPdf } from './pdf.ts';
import { projectDir, store } from './store.ts';
import type { FilePage, Project, RunLog, WorksheetDoc } from './types.ts';

/*
 * The assistant: a chat about one worksheet or one project's building, answered by Claude Code in headless mode.
 *
 * Each message starts one `claude -p` run. The run gets a working copy of what is on screen and edits it only
 * through the tools in the engine (served over MCP at /mcp/<token>). When the run ends, the edited copy and a
 * plain-language list of changes go back to the page, where the person uses them or ignores them.
 */

export type ChatTarget = { kind: 'worksheet' | 'project'; id: string };
export type ChatAttachment = { id: string; name: string; kind: 'pdf' | 'image'; size: number; stored: string; pages: FilePage[]; text?: string; uploadedAt: number };
export type ChatMessage = {
  id: string; role: 'user' | 'assistant'; text: string; at: number;
  /** user messages: the command typed (/ask, /draft …) and the attachments sent with it */
  command?: string; attachments?: string[];
  /** assistant messages */
  status?: 'running' | 'done' | 'failed' | 'cancelled'; log?: RunLog[]; changes?: string[];
  totalBefore?: number; totalAfter?: number; result?: Worksheet | BuildingModel | null; applied?: boolean;
  costUsd?: number; error?: string;
};
export type Chat = { id: string; target: ChatTarget; profileId: string; title: string; createdAt: number; updatedAt: number; messages: ChatMessage[]; attachments: ChatAttachment[] };

/* ---------- skills: playbooks in agent/skills/*.md ---------- */
export type Skill = { name: string; command: string; description: string; targets: AssistantTarget[]; hint: string; readonly: boolean; body: string };
const SKILLS_DIR = path.join(ROOT, 'agent', 'skills');
export function loadSkills(): Skill[] {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  return fs.readdirSync(SKILLS_DIR).filter(f => f.endsWith('.md')).sort().flatMap(f => {
    const raw = fs.readFileSync(path.join(SKILLS_DIR, f), 'utf8'), m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
    if (!m) return [];
    const meta: Record<string, string> = {};
    m[1].split('\n').forEach(line => { const i = line.indexOf(':'); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); });
    if (!meta.name || !meta.command) return [];
    const targets = (meta.targets || 'worksheet, building').split(',').map(s => s.trim()).filter((t): t is AssistantTarget => t === 'worksheet' || t === 'building');
    return [{ name: meta.name, command: meta.command, description: meta.description || '', targets, hint: meta.hint || '', readonly: meta.readonly === 'true', body: m[2].trim() }];
  });
}

/* ---------- guardrails on input and on each run (the tools have their own, in the engine) ---------- */
export const CHAT_LIMITS = {
  /** characters in one message */
  text: 4000,
  /** files attached to one chat */
  attachments: 12,
  /** bytes in one attached file */
  fileBytes: 30 * 1024 * 1024,
  /** pages in one attached PDF */
  pdfPages: 40,
  /** agent turns in one answer */
  turns: Number(process.env.BOQ_CHAT_MAX_TURNS) || 40,
  /** seconds one answer may take before it is stopped */
  seconds: Number(process.env.BOQ_CHAT_TIMEOUT_S) || 600,
};
/** Claude Code tools the assistant must never have, whatever its tool list says. */
const NEVER_TOOLS = ['Bash', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Task', 'Agent'];
/** A file name as the agent sees it: no line breaks, backticks or markup, and not too long. */
const cleanName = (s: string) => s.replace(/[\u0000-\u001f`*_<>[\]{}|\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'file';

/* ---------- storage ---------- */
const now = () => Date.now();
const chatDir = (id: string, ...parts: string[]) => path.join(DATA, 'chats', id.replace(/[^a-z0-9_-]/gi, ''), ...parts);
const save = (c: Chat) => { c.updatedAt = now(); return store.put('chats', c.id, c.target.id, c); };
/** Assistant replies keep their edited copy only while they are among the last few; older ones keep the list of changes. */
const KEEP_RESULTS = 3;

function targetInfo(t: ChatTarget): { profileId: string; title: string } | null {
  if (t.kind === 'project') { const p = store.get<Project>('projects', t.id); return p ? { profileId: p.profileId, title: p.name } : null; }
  const w = store.get<WorksheetDoc>('worksheets', t.id), p = w && store.get<Project>('projects', w.projectId);
  return w && p ? { profileId: p.profileId, title: `${p.name} · ${w.name}` } : null;
}

/** The chat about a worksheet or project, made when first asked for. */
export function chatFor(t: ChatTarget): Chat | null {
  const info = targetInfo(t); if (!info) return null;
  const existing = store.list<Chat>('chats', t.id).pop();
  if (existing) return existing;
  return save({ id: uid('c'), target: t, profileId: info.profileId, title: info.title, createdAt: now(), updatedAt: now(), messages: [], attachments: [] });
}
export const getChat = (id: string) => store.get<Chat>('chats', id);
export function deleteChat(id: string) {
  const c = getChat(id); if (!c) return;
  if (live.has(id)) cancelChat(id);
  store.del('chats', id); fs.rmSync(chatDir(id), { recursive: true, force: true });
}
export function deleteChatsOf(targetId: string) { store.list<Chat>('chats', targetId).forEach(c => deleteChat(c.id)); }
/** The chat as the page sees it, with whether a reply is being written. */
export function chatView(c: Chat) { return { ...c, running: live.has(c.id) }; }

/* ---------- attachments ---------- */
const slug = (name: string) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'file';
export async function addAttachments(c: Chat, files: File[]) {
  const filesDir = chatDir(c.id, 'files'), pagesDir = chatDir(c.id, 'pages');
  fs.mkdirSync(filesDir, { recursive: true }); fs.mkdirSync(pagesDir, { recursive: true });
  const failed: { name: string; error: string }[] = [];
  for (const f of files) {
    if (c.attachments.length >= CHAT_LIMITS.attachments) { failed.push({ name: f.name, error: `A chat can hold ${CHAT_LIMITS.attachments} files. Remove some, or start a new chat.` }); continue; }
    if (f.size > CHAT_LIMITS.fileBytes) { failed.push({ name: f.name, error: `The file is larger than ${CHAT_LIMITS.fileBytes / 1024 / 1024} MB.` }); continue; }
    const ext = (path.extname(f.name) || '').toLowerCase(), isPdf = ext === '.pdf' || f.type === 'application/pdf';
    const imgExt = ext || (f.type === 'image/png' ? '.png' : f.type === 'image/jpeg' ? '.jpg' : f.type === 'image/webp' ? '.webp' : '');
    if (!isPdf && !/^\.(png|jpe?g|webp)$/.test(imgExt)) { failed.push({ name: f.name, error: 'Only PDF, PNG, JPG and WebP files can be attached.' }); continue; }
    const id = uid('a'), buf = Buffer.from(await f.arrayBuffer());
    let stem = 'att-' + slug(f.name), n = 2;
    while (c.attachments.some(a => a.pages.some(p => p.name.startsWith(stem + '.') || p.name.startsWith(stem + '-p')))) stem = 'att-' + slug(f.name) + '-' + n++;
    try {
      const pages = isPdf ? await renderPdf(buf, stem, undefined, CHAT_LIMITS.pdfPages) : await renderImage(buf, stem);
      const stored = id + (isPdf ? '.pdf' : imgExt); fs.writeFileSync(path.join(filesDir, stored), buf);
      for (const pg of pages) { fs.writeFileSync(path.join(pagesDir, pg.name), pg.png); for (const t of pg.tiles) fs.writeFileSync(path.join(pagesDir, t.name), t.png); }
      let text: string | undefined;
      if (isPdf) { const s = await pdfText(buf).catch(() => ''); if (s) { text = stem + '.txt'; fs.writeFileSync(path.join(pagesDir, text), s); } }
      c.attachments.push({ id, name: cleanName(f.name || stem + imgExt), kind: isPdf ? 'pdf' : 'image', size: buf.length, stored, text, uploadedAt: now(), pages: pages.map(pg => ({ name: pg.name, w: pg.w, h: pg.h, tiles: pg.tiles.map(t => t.name) })) });
    } catch (e) { failed.push({ name: f.name, error: 'This file could not be opened: ' + String((e as Error).message || e).slice(0, 160) }); }
  }
  save(c);
  return failed;
}
export function removeAttachment(c: Chat, aid: string) {
  const a = c.attachments.find(x => x.id === aid); if (!a) return;
  fs.rmSync(chatDir(c.id, 'files', a.stored), { force: true });
  [...a.pages.flatMap(p => [p.name, ...p.tiles]), ...(a.text ? [a.text] : [])].forEach(n => fs.rmSync(chatDir(c.id, 'pages', n), { force: true }));
  c.attachments = c.attachments.filter(x => x.id !== aid); save(c);
}
export function attachmentPage(chatId: string, name: string) {
  const file = chatDir(chatId, 'pages', path.basename(name));
  return /\.png$/.test(file) && fs.existsSync(file) ? file : null;
}

/* ---------- the prompt ---------- */
function attachmentsIndex(c: Chat): string {
  if (!c.attachments.length) return 'No files are attached.';
  return c.attachments.map(a => {
    const pages = a.pages.map((p, i) => `  - ${a.kind === 'pdf' ? `p${i + 1}: ` : ''}\`${p.name}\`${p.tiles.length ? ` (zoom: ${p.tiles.map(t => '`' + t + '`').join(', ')})` : ''}`).join('\n');
    return `- **${a.name}**${a.text ? ` — its text is in \`${a.text}\`` : ''}\n${pages}`;
  }).join('\n');
}
function describe(c: Chat, target: AssistantTarget, base: BuildingModel) {
  const stages = base.stages.map(s => `\`${s.id}\` (${s.kind}${s.area ? `, ${s.area} sqft` : ''})`).join(', ');
  const kind = base.kind === 'boundary' ? 'a boundary wall' : `a house of ${base.floors} floor(s)`;
  return target === 'worksheet'
    ? `a **worksheet** (a priced copy of the building) of the project "${c.title}": ${kind}. Stages: ${stages}.`
    : `the **building model** of the project "${c.title}": ${kind}. Stages: ${stages}. It holds measurements only; it is priced when a worksheet is made from it, so totals you see are rough, priced with the profile's master data.`;
}
export function systemPrompt(c: Chat, target: AssistantTarget, base: BuildingModel, readOnly: boolean, drawings: string | null) {
  const tpl = fs.readFileSync(path.join(ROOT, 'agent', 'assistant.md'), 'utf8');
  const skills = loadSkills().filter(s => s.targets.includes(target)).map(s => `- \`${s.name}\` (/${s.command}): ${s.description}`).join('\n') || '- none';
  return tpl
    .replace('{{DOCUMENT}}', describe(c, target, base))
    .replace('{{MODE}}', readOnly ? 'This message only asks for information or a review: your tools are read-only. Answer it; change nothing.' : 'You may change the working copy with the tools.')
    .replace('{{SKILLS}}', skills)
    .replace('{{ATTACHMENTS}}', attachmentsIndex(c))
    .replace('{{DRAWINGS}}', drawings ? `The project's uploaded drawings are also readable, in \`${drawings}\` (start with its \`index.md\`).` : 'The project has no uploaded drawings.');
}
function transcript(c: Chat, upto: number) {
  const past = c.messages.slice(0, upto).slice(-12);
  if (!past.length) return '';
  const lines = past.map(m => m.role === 'user'
    ? `Person: ${m.command ? `/${m.command} ` : ''}${m.text}`
    : `You: ${m.text || '(no reply)'}${m.changes?.length ? `\n  [${m.changes.length} change(s); the person ${m.applied ? 'used them' : 'did not use them'}]` : ''}`);
  return `## Conversation so far\n\n${lines.join('\n\n')}\n\n`;
}

/* ---------- runs ---------- */
type Live = { bus: EventEmitter; child?: ChildProcess; token: string; msg: ChatMessage };
const live = new Map<string, Live>();
export const chatBus = (id: string) => live.get(id)?.bus || null;
export function cancelChat(id: string) { const l = live.get(id); if (!l) return false; l.msg.status = 'cancelled'; l.child?.kill('SIGTERM'); return true; }
export function cancelAllChats() { for (const id of [...live.keys()]) cancelChat(id); }

export type SendInput = { text: string; base: unknown; command?: string };
const TOOL_LABEL = (name: string, input: Record<string, unknown> = {}) => {
  const vals = input.values && typeof input.values === 'object' ? Object.entries(input.values as Record<string, unknown>).map(([k, v]) => `${k}=${v}`).join(', ') : '';
  const stage = input.stage ? `${input.stage} ` : '';
  return `${name.replace(/^mcp__boq__/, '')} ${stage}${vals || (name.endsWith('read_skill') ? String(input.name || '') : '')}`.trim();
};

export type SendResult = { ok: true; msg: ChatMessage } | { ok: false; error: string };
export function sendMessage(c: Chat, input: SendInput): SendResult {
  if (live.has(c.id)) return { ok: false, error: 'The assistant is still answering. Wait, or press Stop.' };
  const target: AssistantTarget = c.target.kind === 'worksheet' ? 'worksheet' : 'building';
  if (target === 'worksheet' ? !isWorksheet(input.base) : !isBuildingModel(input.base)) return { ok: false, error: 'What is on screen could not be read. Reload the page and try again.' };
  const text = String(input.text || '').trim(), skills = loadSkills();
  const command = input.command ? String(input.command).replace(/^\//, '') : undefined;
  const skill = command ? skills.find(s => s.command === command || s.name === command) : undefined;
  const readOnly = command === 'ask' || !!skill?.readonly;
  if (command && !skill && !readOnly) return { ok: false, error: `There is no /${command} command.` };
  if (skill && !skill.targets.includes(target)) return { ok: false, error: `/${skill.command} is for ${skill.targets.join(' and ')}s.` };
  if (!text && !skill) return { ok: false, error: 'Type a message.' };
  if (text.length > CHAT_LIMITS.text) return { ok: false, error: `A message can be at most ${CHAT_LIMITS.text} characters. Attach long text as a file.` };

  const master: MasterData = profileMaster(c.profileId);
  const work = clone(input.base) as BuildingModel;
  const ctx: ToolCtx = { target, model: work, ws: target === 'worksheet' ? work as Worksheet : undefined, master, changes: [], maxChanges: ASSISTANT_LIMITS.changesPerAnswer };
  const totalOf = () => totals(ctx.ws || createWorksheet(ctx.model, master)).grand;

  const userMsg: ChatMessage = { id: uid('m'), role: 'user', text, at: now(), command, attachments: c.attachments.map(a => a.name) };
  const msg: ChatMessage = { id: uid('m'), role: 'assistant', text: '', at: now(), status: 'running', log: [], totalBefore: totalOf() };
  c.messages.forEach((m, i) => { if (i < c.messages.length - KEEP_RESULTS && m.result) m.result = null; });
  c.messages.push(userMsg, msg); save(c);

  const token = randomBytes(24).toString('hex'), bus = new EventEmitter(); bus.setMaxListeners(50);
  const l: Live = { bus, token, msg }; live.set(c.id, l);
  const started = now();
  const log = (kind: RunLog['kind'], line: string) => { const e: RunLog = { t: now() - started, kind, text: line }; msg.log!.push(e); bus.emit('log', e); };

  openMcpSession(token, {
    name: 'house-boq',
    tools: () => [
      ...toolsFor(target, readOnly).map(t => ({ name: t.name, description: t.description, inputSchema: t.input })),
      { name: 'read_skill', description: 'Read a skill: the playbook for a kind of job (listed in your instructions).', inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
    ],
    call: (name, args) => {
      if (name === 'read_skill') { const s = loadSkills().find(x => x.name === args.name || x.command === args.name); return s ? { text: s.body } : { text: `No skill "${String(args.name)}". Skills: ${skills.map(x => x.name).join(', ')}.`, isError: true }; }
      const before = ctx.changes.length, r = runTool(ctx, name, args, readOnly);
      for (const ch of ctx.changes.slice(before)) log('info', ch);
      return r;
    },
  });

  const finish = (status: NonNullable<ChatMessage['status']>, reply: string, error?: string) => {
    if (!live.has(c.id)) return;
    closeMcpSession(token);
    msg.status = msg.status === 'cancelled' ? 'cancelled' : status;
    msg.text = reply.trim() || (msg.status === 'cancelled' ? 'Stopped.' : error ? '' : 'Done.');
    if (error) msg.error = error;
    msg.changes = [...ctx.changes];
    msg.result = ctx.changes.length && msg.status !== 'failed' ? ctx.model : null;
    msg.totalAfter = totalOf();
    const fresh = getChat(c.id);
    if (fresh) { const i = fresh.messages.findIndex(m => m.id === msg.id); if (i >= 0) fresh.messages[i] = msg; save(fresh); }
    live.delete(c.id);
    bus.emit('end', msg);
  };

  /* the run's working folder holds the attachments' page images and text; the agent reads them from here */
  const cwd = chatDir(c.id, 'pages'); fs.mkdirSync(cwd, { recursive: true });
  fs.writeFileSync(path.join(cwd, 'index.md'), `# Attached files\n\n${attachmentsIndex(c)}\n`);
  let drawings: string | null = null;
  if (c.target.kind === 'project') {
    const p = store.get<Project>('projects', c.target.id), dir = projectDir(c.target.id, 'pages');
    if (p?.files.length && fs.existsSync(path.join(dir, 'index.md'))) drawings = dir;
  }

  const prompt = `${transcript(c, c.messages.length - 2)}## The person's message\n\n${skill ? `Use the skill \`${skill.name}\`:\n\n${skill.body}\n\n---\n\n` : ''}${text || '(no further details)'}\n`;
  const mcpConfig = JSON.stringify({ mcpServers: { boq: { type: 'http', url: `http://127.0.0.1:${PORT}/mcp/${token}` } } });
  const args = ['-p', prompt, '--system-prompt', systemPrompt(c, target, input.base as BuildingModel, readOnly, drawings),
    '--output-format', 'stream-json', '--verbose', '--tools', 'Read,Glob', '--allowedTools', 'mcp__boq',
    '--disallowedTools', NEVER_TOOLS.join(','), '--max-turns', String(CHAT_LIMITS.turns),
    '--permission-prompts', 'none', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands', '--mcp-config', mcpConfig];
  if (drawings) args.push('--add-dir', drawings);
  const model = process.env.BOQ_CHAT_MODEL || process.env.BOQ_AGENT_MODEL;
  if (model) args.push('--model', model);
  if (process.env.BOQ_AGENT_BUDGET_USD) args.push('--max-budget-usd', process.env.BOQ_AGENT_BUDGET_USD);

  const bin = process.env.BOQ_CLAUDE_BIN || 'claude';
  let child: ChildProcess;
  try { child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env }); }
  catch (e) { finish('failed', '', `Could not start Claude Code: ${String(e)}`); return { ok: true, msg }; }
  l.child = child;
  /* an answer that runs too long is stopped and offers no changes: half a job is worse than none */
  const timer = setTimeout(() => {
    if (!live.has(c.id)) return;
    timedOut = true; log('error', `Stopped: the answer took longer than ${Math.round(CHAT_LIMITS.seconds / 60)} minutes.`); child.kill('SIGTERM');
  }, CHAT_LIMITS.seconds * 1000);
  timer.unref();
  log('info', readOnly ? 'Reading (no changes).' : skill ? `Working with the ${skill.name} skill.` : 'Working.');

  let buf = '', errText = '', reply = '', lastSay = '', failedResult = false, timedOut = false;
  const onLine = (line: string) => {
    let ev: any; try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'assistant' && ev.message?.content) {
      for (const p of ev.message.content) {
        if (p.type === 'text' && p.text?.trim()) { lastSay = p.text.trim(); log('say', lastSay); }
        else if (p.type === 'tool_use' && typeof p.name === 'string') {
          if (p.name === 'Read') log('read', `Reading ${path.basename(String(p.input?.file_path || ''))}`);
          else if (p.name.startsWith('mcp__boq__') && !/__(set_|add_|remove_|upsert_|rough_)/.test(p.name)) log('read', TOOL_LABEL(p.name, p.input));
        }
      }
    } else if (ev.type === 'result') {
      if (typeof ev.total_cost_usd === 'number') msg.costUsd = ev.total_cost_usd;
      // an error result (sign-in expired, budget reached, API error) is a failure, not a reply
      if (ev.is_error) { failedResult = true; errText = String(ev.result || ev.subtype || 'The assistant reported an error.'); }
      else if (typeof ev.result === 'string') reply = ev.result;
    }
  };
  child.stdout!.on('data', (d: Buffer) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onLine(line); } });
  child.stderr!.on('data', (d: Buffer) => { errText += d.toString('utf8').slice(0, 2000); });
  child.on('error', (e: NodeJS.ErrnoException) => finish('failed', '', e.code === 'ENOENT' ? `Claude Code was not found ("${bin}"). Install it and sign in, or set BOQ_CLAUDE_BIN to its path.` : `Could not start Claude Code: ${e.message}`));
  child.on('close', code => {
    clearTimeout(timer);
    if (buf.trim()) onLine(buf.trim());
    if (timedOut) { finish('failed', '', `The answer took longer than ${Math.round(CHAT_LIMITS.seconds / 60)} minutes and was stopped. Ask for less at a time.`); return; }
    const out = reply || (failedResult ? '' : lastSay);
    if (out) finish('done', out);
    else finish('failed', '', (errText.trim().split('\n').pop() || `Claude Code exited with code ${code} and gave no answer.`).slice(0, 500));
  });
  return { ok: true, msg };
}

/** Marks a reply's changes as used, so the next message's context says so. */
export function markApplied(c: Chat, mid: string, applied: boolean) {
  const m = c.messages.find(x => x.id === mid && x.role === 'assistant'); if (!m) return false;
  m.applied = applied; save(c); return true;
}
