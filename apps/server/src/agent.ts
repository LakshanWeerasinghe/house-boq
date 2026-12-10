import { TK_DEFS, uid, type Proposal } from '@house-boq/engine';
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, projectDir, store } from './store.ts';
import type { Project, Run, RunLog } from './types.ts';

/* ---------- the result the agent must return ---------- */
const conf = { type: 'string', enum: ['high', 'medium', 'low'] };
const bars = { type: 'object', properties: { dia: { type: 'integer' }, n: { type: 'number' } }, required: ['dia', 'n'] };
const spaced = { type: 'object', properties: { dia: { type: 'integer' }, spacing: { type: 'number' } }, required: ['dia', 'spacing'] };
export function proposalSchema() {
  return {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      floors: { type: 'integer', minimum: 1, maximum: 4 },
      elements: { type: 'array', items: { type: 'object', properties: {
        id: { type: 'string' }, kind: { type: 'string', enum: ['footing', 'column', 'beam', 'slab', 'lintel'] }, name: { type: 'string' },
        l: { type: 'number' }, b: { type: 'number' }, d: { type: 'number' }, main: { type: 'array', items: bars }, links: spaced, mesh: spaced,
        kgPerSqft: { type: 'number' }, steelDia: { type: 'integer' }, source: { type: 'string' }, confidence: conf, note: { type: 'string' },
      }, required: ['id', 'kind', 'name', 'b', 'd'] } },
      stages: { type: 'array', items: { type: 'object', properties: {
        id: { type: 'string', enum: ['foundation', 'f1', 'f2', 'f3', 'f4', 'roof'] }, name: { type: 'string' }, area: { type: 'number' },
        elements: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, qty: { type: 'number' }, source: { type: 'string' }, confidence: conf, note: { type: 'string' } }, required: ['id', 'qty'] } },
        values: { type: 'array', items: { type: 'object', properties: { key: { type: 'string', enum: TK_DEFS.map(d => d.k) }, value: { type: 'number' }, source: { type: 'string' }, confidence: conf, note: { type: 'string' } }, required: ['key', 'value'] } },
      }, required: ['id', 'elements', 'values'] } },
      assumptions: { type: 'array', items: { type: 'string' } },
      missing: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'floors', 'elements', 'stages', 'assumptions', 'missing'],
  };
}

const UNIT: Record<string, string> = { nos: 'number', cft: 'cubic feet', sqft: 'square feet', linft: 'feet of length', m: 'metres', kg: 'kg' };
export function buildPrompt(project: Project, hint?: string) {
  const tpl = fs.readFileSync(path.join(ROOT, 'agent', 'plan-reader.md'), 'utf8');
  const stages = project.model.stages.map(s => `- \`${s.id}\`: ${s.name.en}`).join('\n');
  const keys = TK_DEFS.map(d => `- \`${d.k}\` (${UNIT[d.u] || d.u}; ${d.on.join(', ')} stage): ${d.name.en}`).join('\n');
  return tpl.replace('{{STAGES}}', stages).replace('{{FLOORS}}', String(project.model.floors)).replace('{{KEYS}}', keys)
    .replace('{{HINT}}', hint && hint.trim() ? `\n## A note from the person who uploaded the drawings\n\n${hint.trim()}\n` : '');
}

/** The index the agent reads first: files, pages and their images. */
export function writeIndex(project: Project) {
  const dir = projectDir(project.id, 'pages'); fs.mkdirSync(dir, { recursive: true });
  const lines = ['# Uploaded drawings', ''];
  project.files.forEach(f => {
    lines.push(`## ${f.name}`, '');
    f.pages.forEach((p, i) => {
      lines.push(`- ${f.name} p${i + 1}: overview \`${p.name}\`${p.tiles.length ? `; zoom images ${p.tiles.map(t => '`' + t + '`').join(', ')}` : ''}`);
    });
    lines.push('');
  });
  fs.writeFileSync(path.join(dir, 'index.md'), lines.join('\n'));
  return dir;
}

/* ---------- runs ---------- */
type Live = { run: Run; bus: EventEmitter; child?: ChildProcess; lastSave: number };
const live = new Map<string, Live>();
export function getRun(id: string): Run | null { return live.get(id)?.run || store.get<Run>('runs', id); }
export function runBus(id: string) { return live.get(id)?.bus || null; }
export function latestRun(projectId: string): Run | null {
  for (const l of live.values()) if (l.run.projectId === projectId) return l.run;
  const runs = store.list<Run>('runs', projectId); return runs.length ? runs[runs.length - 1] : null;
}
export function cancelRun(id: string) { const l = live.get(id); if (!l) return false; l.run.status = 'cancelled'; l.child?.kill('SIGTERM'); return true; }
/** Stops every run in progress, for server shutdown. */
export function cancelAllRuns() { for (const id of [...live.keys()]) cancelRun(id); }

function short(p: string) { return path.basename(String(p || '')); }

export function startRun(project: Project, hint?: string): Run {
  for (const l of live.values()) if (l.run.projectId === project.id) return l.run;
  const run: Run = { id: uid('run'), projectId: project.id, status: 'preparing', startedAt: Date.now(), log: [], hint };
  const l: Live = { run, bus: new EventEmitter(), lastSave: 0 };
  l.bus.setMaxListeners(50); live.set(run.id, l);
  const log = (kind: RunLog['kind'], text: string) => {
    const e: RunLog = { t: Date.now() - run.startedAt, kind, text }; run.log.push(e); l.bus.emit('log', e);
    if (Date.now() - l.lastSave > 5000) { l.lastSave = Date.now(); store.put('runs', run.id, project.id, run); }
  };
  const finish = (status: Run['status'], error?: string) => {
    if (run.endedAt) return;
    run.status = run.status === 'cancelled' ? 'cancelled' : status; run.endedAt = Date.now(); if (error) run.error = error;
    log(run.status === 'done' ? 'done' : 'error', run.status === 'done' ? 'Finished. The proposal is ready to review.' : run.status === 'cancelled' ? 'Stopped.' : (error || 'The run failed.'));
    store.put('runs', run.id, project.id, run);
    if (run.status === 'done' && run.proposal) {
      const p = store.get<Project>('projects', project.id);
      if (p) { p.proposal = run.proposal; p.proposalRun = run.id; p.proposalAt = Date.now(); p.updatedAt = Date.now(); store.put('projects', p.id, p.profileId, p); }
    }
    l.bus.emit('end', run); setTimeout(() => live.delete(run.id), 1000);
  };

  const cwd = writeIndex(project);
  const pages = project.files.reduce((a, f) => a + f.pages.length, 0);
  log('info', `${project.files.length} file(s), ${pages} page(s) prepared for reading.`);
  store.put('runs', run.id, project.id, run);

  const mock = process.env.BOQ_AGENT_MOCK;
  if (mock) {   /* development: replay a saved proposal instead of calling the agent */
    run.status = 'running'; log('info', 'Mock mode: replaying a saved proposal.');
    setTimeout(() => { try { run.proposal = JSON.parse(fs.readFileSync(mock, 'utf8')); finish('done'); } catch (e) { finish('failed', String(e)); } }, 1500);
    return run;
  }

  const bin = process.env.BOQ_CLAUDE_BIN || 'claude';
  const args = ['-p', buildPrompt(project, hint), '--output-format', 'stream-json', '--verbose', '--tools', 'Read,Glob', '--permission-prompts', 'none',
    '--no-session-persistence', '--strict-mcp-config', '--json-schema', JSON.stringify(proposalSchema())];
  if (process.env.BOQ_AGENT_MODEL) args.push('--model', process.env.BOQ_AGENT_MODEL);
  if (process.env.BOQ_AGENT_BUDGET_USD) args.push('--max-budget-usd', process.env.BOQ_AGENT_BUDGET_USD);
  log('info', `Starting Claude Code in headless mode (${bin} -p, tools: Read and Glob only).`);
  let child: ChildProcess;
  try { child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env }); }
  catch (e) { finish('failed', `Could not start Claude Code: ${String(e)}`); return run; }
  l.child = child; run.status = 'running';

  let buf = '', errText = '';
  const onLine = (line: string) => {
    let ev: any; try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'assistant' && ev.message?.content) {
      for (const c of ev.message.content) {
        if (c.type === 'text' && c.text?.trim()) log('say', c.text.trim());
        else if (c.type === 'tool_use' && c.name === 'Read') log('read', `Reading ${short(c.input?.file_path)}`);
        else if (c.type === 'tool_use' && c.name === 'Glob') log('read', `Listing ${c.input?.pattern || 'files'}`);
        else if (c.type === 'tool_use' && c.name === 'StructuredOutput') { run.proposal = c.input as Proposal; log('info', 'Proposal received.'); }
      }
    } else if (ev.type === 'result') {
      if (ev.structured_output && !run.proposal) run.proposal = ev.structured_output as Proposal;
      if (typeof ev.total_cost_usd === 'number') run.costUsd = ev.total_cost_usd;
      if (typeof ev.num_turns === 'number') run.turns = ev.num_turns;
      if (ev.is_error && !run.proposal) errText = String(ev.result || ev.subtype || 'The agent reported an error.');
    }
  };
  child.stdout!.on('data', (d: Buffer) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onLine(line); } });
  child.stderr!.on('data', (d: Buffer) => { errText += d.toString('utf8').slice(0, 2000); });
  child.on('error', (e: NodeJS.ErrnoException) => finish('failed', e.code === 'ENOENT' ? `Claude Code was not found ("${bin}"). Install it and sign in, or set BOQ_CLAUDE_BIN to its path.` : `Could not start Claude Code: ${e.message}`));
  child.on('close', code => {
    if (buf.trim()) onLine(buf.trim());
    if (run.proposal) finish('done');
    else finish('failed', (errText.trim().split('\n').pop() || `Claude Code exited with code ${code} and returned no proposal.`).slice(0, 500));
  });
  return run;
}
