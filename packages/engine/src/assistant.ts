/*
 * The assistant's tools: small, checked edits to a building model or a worksheet.
 *
 * The chat agent never writes documents directly. It calls these tools (through the server's MCP endpoint) on a
 * working copy; every change is logged in plain words, and the person decides whether to use the result.
 * The tools are plain functions here so they can be tested without a server or an agent.
 */
import { clone, ensureRows, num, removeRow, rowAmount, rowQty, rowRate, rowUnit, totals, wallType, derive } from './calc.ts';
import { CATS, MAX_FLOORS, TK_DEFS, UNITS } from './defaults.ts';
import { fillBoundary } from './boundary.ts';
import { createWorksheet, elementFromProposal, estimateStage, guessRateKey, rateCardOf, setFloors, setWorksheetBarLength } from './model.ts';
import type { BoundaryInput, BuildingModel, Cat, ElementKind, MasterData, Mixes, Row, Stage, Unit, Worksheet } from './types.ts';

export type AssistantTarget = 'worksheet' | 'building';

/** What a tool works on. For a worksheet, `model` is the worksheet itself (a worksheet is a building model). */
export type ToolCtx = {
  target: AssistantTarget;
  model: BuildingModel;
  ws?: Worksheet;
  /** the profile's master data: prices for a building's rough cost, presets for new element types */
  master: MasterData;
  /** plain-language log of every change made, in order */
  changes: string[];
  /** most changes one answer may make (default ASSISTANT_LIMITS.changesPerAnswer) */
  maxChanges?: number;
};

/** Guardrails on what one answer may do and on the values it may write. */
export const ASSISTANT_LIMITS = {
  changesPerAnswer: 150,
  /** sqft of one floor */
  area: 20_000,
  /** any measured or element quantity, in its own unit */
  quantity: 200_000,
  /** inches, for element sizes */
  size: 240,
  /** ft, boundary wall length; other boundary fields are capped at `size` */
  wallLength: 5_000,
  /** rupees per unit for a price, rate or typed row */
  money: 100_000_000,
  percent: 100,
  waste: 30,
  /** a price or rate moving by more than this factor needs confirm: true */
  bigChange: 5,
} as const;
const L = ASSISTANT_LIMITS;

type Schema = Record<string, unknown>;
export type ToolDef = {
  name: string;
  description: string;
  input: Schema;
  /** true when the tool changes the document */
  write?: boolean;
  targets: AssistantTarget[];
  run: (ctx: ToolCtx, args: Record<string, unknown>) => unknown;
};

/** A mistake in a tool call; the message goes back to the agent so it can correct the call. */
export class ToolError extends Error {}

/* ---------- helpers ---------- */
const r2 = (x: number) => Math.round(x * 100) / 100;
const rs = (x: number) => 'Rs. ' + Math.round(x).toLocaleString('en-US');
const fmt = (x: number) => r2(x).toLocaleString('en-US');
const per = (unit: string) => ({ bags: 'bag', bars: 'bar', nos: 'each' } as Record<string, string>)[unit] || unit;
const obj = (properties: Schema, required: string[] = []): Schema => ({ type: 'object', properties, required, additionalProperties: false });
const numMap = (what: string): Schema => ({ type: 'object', description: what, additionalProperties: { type: 'number' } });
const STAGE = { type: 'string', description: 'stage id, e.g. foundation, f1, f2, roof, wall' };
const LIST = { type: 'string', enum: ['mat', 'lab'], description: 'mat = materials table, lab = labour table' };

function stageOf(ctx: ToolCtx, id: unknown): Stage {
  const sg = ctx.model.stages.find(s => s.id === id);
  if (!sg) throw new ToolError(`No stage "${String(id)}". Stages: ${ctx.model.stages.map(s => s.id).join(', ')}.`);
  return sg;
}
function wsOf(ctx: ToolCtx): Worksheet {
  if (!ctx.ws) throw new ToolError('This works on a worksheet only.');
  return ctx.ws;
}
function finite(v: unknown, what: string, min = 0, max: number = L.quantity): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  if (!Number.isFinite(n) || n < min) throw new ToolError(`${what} must be a number of at least ${min}.`);
  if (n > max) throw new ToolError(`${what} = ${fmt(n)} is above the most this app accepts (${fmt(max)}). Check the units and the figure.`);
  return n;
}
function entries(v: unknown, what: string, max: number = L.quantity): [string, number][] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ToolError(`${what} must be an object of key: number.`);
  const out = Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, finite(x, `${what}.${k}`, 0, max)] as [string, number]);
  if (!out.length) throw new ToolError(`${what} is empty.`);
  return out;
}
const stageName = (sg: Stage) => sg.name.en;
/** After a worksheet edit: add the standard rows that new quantities need. */
function settle(ctx: ToolCtx) { if (ctx.ws) ensureRows(ctx.ws); }
/** The document's total now: the worksheet's own, or a building priced with the profile's master data. */
function currentTotal(ctx: ToolCtx) {
  const ws = ctx.ws || createWorksheet(ctx.model, ctx.master);
  return totals(ws).grand;
}
function done(ctx: ToolCtx, lines: string[]) {
  if (!lines.length) return 'Nothing changed: the values were already as given.';
  ctx.changes.push(...lines);
  settle(ctx);
  return `${lines.join('\n')}\nTotal now ${rs(currentTotal(ctx))}${ctx.ws ? '' : ' (rough, priced with the profile\'s master data)'}.`;
}
/** A price or rate that jumps or falls by more than L.bigChange times is usually a unit slip; it needs confirm: true. */
function plausible(what: string, before: number, v: number, a: Record<string, unknown>): string {
  if (!(before > 0) || (v <= before * L.bigChange && v >= before / L.bigChange)) return '';
  if (a.confirm !== true) {
    const how = v > before ? `${r2(v / before)} times the current figure` : `${Math.round(v / before * 100)}% of the current figure`;
    throw new ToolError(`${what}: ${rs(before)} → ${rs(v)} is ${how}. Check the units (per cube or per cft, per bag, per bar of 6 or 12 m, per sqft or per square). If the person's figure really is this, call again with confirm: true. Nothing was changed.`);
  }
  return ' ⚠ large change, confirmed';
}
function rowRef(sg: Stage, list: 'mat' | 'lab', id: unknown): Row {
  const r = sg[list].find(x => x.id === id);
  if (!r) throw new ToolError(`No row "${String(id)}" in ${sg.id} ${list}. Call get_stage to see row ids.`);
  return r;
}

/* ---------- reading ---------- */
function overview(ctx: ToolCtx) {
  const m = ctx.model, ws = ctx.ws || createWorksheet(m, ctx.master), T = totals(ws);
  return {
    document: ctx.target, kind: m.kind || 'house', floors: m.floors,
    priced: ctx.ws ? 'worksheet prices' : 'rough: the building priced with the profile\'s master data',
    stages: m.stages.map((s, i) => ({ id: s.id, kind: s.kind, name: s.name.en, area_sqft: num(s.area), uplift_pct: num(s.uplift), materials: Math.round(T.stages[i].mat), labour: Math.round(T.stages[i].lab), total: Math.round(T.stages[i].tot) })),
    totals: { materials: Math.round(T.mat), labour: Math.round(T.lab), subtotal: Math.round(T.sub), contingency_pct: num(ws.contingency), contingency: Math.round(T.cont), grand: Math.round(T.grand), area_sqft: T.area, per_sqft: Math.round(T.psf), length_ft: T.length || undefined, per_ft: T.pft ? Math.round(T.pft) : undefined },
    rate_card: ws.rateCard.name,
    wall_unit: { selected: wallType(ws).id, options: ws.wall.types.map(w => ({ id: w.id, name: w.name.en, price: w.price, labour: w.lab, per: w.per })) },
    mixes: ws.mix,
    boundary: m.kind === 'boundary' ? m.boundary : undefined,
    notes: m.notes || '',
  };
}

function stageDetail(ctx: ToolCtx, a: Record<string, unknown>) {
  const sg = stageOf(ctx, a.stage), m = ctx.model;
  const out: Record<string, unknown> = {
    id: sg.id, kind: sg.kind, name: sg.name.en, area_sqft: num(sg.area), uplift_pct: num(sg.uplift),
    elements: m.elements.filter(e => num(sg.qty[e.id])).map(e => ({ id: e.id, name: e.name, qty: num(sg.qty[e.id]), unit: e.kind === 'footing' ? 'nos' : e.kind === 'slab' ? 'sqft' : 'linft' })),
    quantities: Object.entries(sg.tk).filter(([, v]) => num(v)).map(([k, v]) => { const d = TK_DEFS.find(x => x.k === k); return { key: k, name: d?.name.en || k, unit: d?.u || '', value: num(v) }; }),
  };
  if (ctx.ws) {
    const ws = ctx.ws, d = derive(ws, sg);
    const rows = (list: 'mat' | 'lab') => sg[list].map(r => ({
      row: r.id, name: r.name.en, unit: rowUnit(ws, list, r), qty: r2(rowQty(r, d)), rate: r2(rowRate(ws, list, r)), amount: Math.round(rowAmount(ws, sg, list, r, d)),
      qty_from: r.auto ? (r.manual ? 'typed (calculation switched off)' : 'calculated') : 'typed',
      price_from: list === 'mat' ? (r.key ? `price list: ${r.key}` : 'this row') : (r.lkey ? `rate card: ${r.lkey}` : 'this row'),
    }));
    out.materials = rows('mat'); out.labour = rows('lab');
    if (sg.removed?.length) out.removed_calculated_rows = sg.removed;
  }
  return out;
}

function findPrices(ctx: ToolCtx, a: Record<string, unknown>) {
  const q = String(a.search || '').toLowerCase().trim();
  const src = ctx.ws ? { materials: ctx.ws.materials, rates: ctx.ws.rates } : { materials: ctx.master.materials, rates: rateCardOf(ctx.master).rates };
  const hit = (key: string, name: string) => !q || key.toLowerCase().includes(q) || name.toLowerCase().includes(q);
  const mats = src.materials.filter(x => hit(x.key, x.name.en)).map(x => ({ key: x.key, name: x.name.en, unit: x.unit, price: x.price, cat: x.cat }));
  const labs = src.rates.filter(x => hit(x.key, x.name.en)).map(x => ({ key: x.key, name: x.name.en, unit: x.unit, rate: x.rate, cat: x.cat }));
  const ws = ctx.ws;
  return {
    source: ctx.ws ? 'this worksheet' : 'profile master data (read only here)',
    materials: mats, labour_rates: labs,
    wall_unit: ws ? { key_for_price: 'brick', key_for_labour: 'wall', unit: wallType(ws).name.en, price: wallType(ws).price, labour: wallType(ws).lab } : undefined,
  };
}

/* ---------- writing: building ---------- */
function setQuantities(ctx: ToolCtx, a: Record<string, unknown>) {
  const sg = stageOf(ctx, a.stage), lines: string[] = [];
  for (const [k, v] of entries(a.values, 'values')) {
    const d = TK_DEFS.find(x => x.k === k);
    if (!d) throw new ToolError(`Unknown quantity "${k}". Call list_quantity_keys.`);
    if (!d.on.includes(sg.kind)) throw new ToolError(`"${k}" does not belong on a ${sg.kind} stage (it goes on: ${d.on.join(', ')}).`);
    const before = num(sg.tk[k]);
    if (before === r2(v)) continue;
    if (v) sg.tk[k] = r2(v); else delete sg.tk[k];
    lines.push(`${stageName(sg)}: ${d.name.en} ${fmt(before)} → ${fmt(v)} ${d.u}`);
  }
  return done(ctx, lines);
}

function setElementQuantities(ctx: ToolCtx, a: Record<string, unknown>) {
  const sg = stageOf(ctx, a.stage), lines: string[] = [];
  for (const [id, v] of entries(a.values, 'values')) {
    const el = ctx.model.elements.find(e => e.id === id);
    if (!el) throw new ToolError(`No element type "${id}". Call list_elements, or add it with upsert_element.`);
    const before = num(sg.qty[id]);
    if (before === r2(v)) continue;
    if (v) sg.qty[id] = r2(v); else delete sg.qty[id];
    lines.push(`${stageName(sg)}: ${el.name} ${fmt(before)} → ${fmt(v)} ${el.kind === 'footing' ? 'nos' : el.kind === 'slab' ? 'sqft' : 'linft'}`);
  }
  return done(ctx, lines);
}

function upsertElement(ctx: ToolCtx, a: Record<string, unknown>) {
  const kind = String(a.kind) as ElementKind;
  if (!['footing', 'column', 'beam', 'slab', 'lintel'].includes(kind)) throw new ToolError('kind must be footing, column, beam, slab or lintel.');
  const id = String(a.id || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!id) throw new ToolError('id is required (short, lowercase, e.g. b2).');
  const rates = ctx.ws ? ctx.ws.rates : rateCardOf(ctx.master).rates;
  const el = elementFromProposal({
    id, kind, name: String(a.name || id), l: a.l === undefined ? 0 : finite(a.l, 'l', 0, L.size), b: finite(a.b, 'b', 1, L.size), d: finite(a.d, 'd', 1, L.size),
    main: Array.isArray(a.main) ? a.main as { dia: number; n: number }[] : undefined,
    links: (a.links as { dia: number; spacing: number }) || null, mesh: (a.mesh as { dia: number; spacing: number }) || null,
    kgPerSqft: num(a.kgPerSqft) || undefined, steelDia: num(a.steelDia) || undefined,
  }, rates);
  if (typeof a.rateKey === 'string' && a.rateKey) el.rateKey = a.rateKey; else el.rateKey = guessRateKey(el, rates);
  const at = ctx.model.elements.findIndex(e => e.id === id);
  if (at >= 0) ctx.model.elements[at] = { ...el, deduct: ctx.model.elements[at].deduct ?? el.deduct };
  else ctx.model.elements.push(el);
  return done(ctx, [`${at >= 0 ? 'Changed' : 'Added'} element type ${el.name} (${kind}, ${el.l ? el.l + '″×' : ''}${el.b}″×${el.d}″)`]);
}

function removeElement(ctx: ToolCtx, a: Record<string, unknown>) {
  const id = String(a.id), el = ctx.model.elements.find(e => e.id === id);
  if (!el) throw new ToolError(`No element type "${id}".`);
  ctx.model.elements = ctx.model.elements.filter(e => e.id !== id);
  ctx.model.stages.forEach(s => { delete s.qty[id]; });
  return done(ctx, [`Removed element type ${el.name} and its quantities`]);
}

function setStage(ctx: ToolCtx, a: Record<string, unknown>) {
  const sg = stageOf(ctx, a.stage), lines: string[] = [];
  if (a.area === undefined && a.uplift === undefined) throw new ToolError('Give area and/or uplift.');
  if (a.area !== undefined) { const v = finite(a.area, 'area', 0, L.area); if (num(sg.area) !== v) lines.push(`${stageName(sg)}: area ${fmt(num(sg.area))} → ${fmt(v)} sqft`); sg.area = v; }
  if (a.uplift !== undefined) { const v = finite(a.uplift, 'uplift', 0, L.percent); if (num(sg.uplift) !== v) lines.push(`${stageName(sg)}: labour uplift ${num(sg.uplift)}% → ${v}%`); sg.uplift = v; }
  return done(ctx, lines);
}

function setFloorCount(ctx: ToolCtx, a: Record<string, unknown>) {
  if (ctx.model.kind === 'boundary') throw new ToolError('A boundary wall has no floors.');
  const n = Math.round(finite(a.floors, 'floors', 1));
  if (n > MAX_FLOORS) throw new ToolError(`At most ${MAX_FLOORS} floors.`);
  const before = ctx.model.floors, next = setFloors(ctx.model, n, ctx.master);
  ctx.model.floors = next.floors; ctx.model.stages = next.stages;
  return done(ctx, [`Floors ${before} → ${n}`]);
}

function roughEstimate(ctx: ToolCtx, a: Record<string, unknown>) {
  if (ctx.model.kind === 'boundary') throw new ToolError('Rough figures are for houses. Use set_boundary for a wall.');
  const sg = stageOf(ctx, a.stage), floors = ctx.model.stages.filter(s => s.kind === 'floor');
  const area = a.area !== undefined ? finite(a.area, 'area', 1, L.area)
    : sg.kind === 'foundation' ? num(floors[0]?.area) : sg.kind === 'roof' ? num(floors[floors.length - 1]?.area) : num(sg.area);
  if (!(area > 0)) throw new ToolError('Give area (sqft), or set the floor areas first.');
  estimateStage(ctx.model, sg.id, { area, toilets: num(a.toilets), kitchens: num(a.kitchens) }, a.overwrite === true);
  return done(ctx, [`${stageName(sg)}: rough figures from ${fmt(area)} sqft${num(a.toilets) ? `, ${num(a.toilets)} toilet(s)` : ''}${num(a.kitchens) ? `, ${num(a.kitchens)} kitchen(s)` : ''}${a.overwrite === true ? ', replacing figures already there' : ', filling blanks only'}`]);
}

const BOUNDARY_KEYS = ['length', 'baseW', 'baseD', 'upperW', 'upperH', 'blockH', 'openings', 'extraWall', 'cols', 'colB', 'colD', 'colH', 'linB', 'linD', 'bar', 'bars', 'linkCol', 'linkLin', 'excav', 'backfill', 'plaster'] as const;
function setBoundary(ctx: ToolCtx, a: Record<string, unknown>) {
  if (ctx.model.kind !== 'boundary' || !ctx.model.boundary) throw new ToolError('This project is not a boundary wall.');
  const cur = ctx.model.boundary, next: BoundaryInput = { ...cur }, lines: string[] = [];
  for (const [k, v] of entries(a.values, 'values')) {
    finite(v, `values.${k}`, 0, k === 'length' ? L.wallLength : ['excav', 'backfill', 'plaster', 'extraWall'].includes(k) ? L.quantity : L.size);
    if (!(BOUNDARY_KEYS as readonly string[]).includes(k)) throw new ToolError(`Unknown boundary field "${k}". Fields: ${BOUNDARY_KEYS.join(', ')}.`);
    lines.push(`Boundary wall: ${k} ${fmt(num(cur[k as keyof BoundaryInput]))} → ${fmt(v)}`);
    (next as Record<string, number>)[k] = v;
  }
  fillBoundary(ctx.model, next);
  return done(ctx, lines);
}

function addNote(ctx: ToolCtx, a: Record<string, unknown>) {
  const text = String(a.text || '').trim();
  if (!text) throw new ToolError('text is required.');
  ctx.model.notes = (ctx.model.notes ? ctx.model.notes.trimEnd() + '\n' : '') + '• ' + text;
  return done(ctx, [`Note: ${text}`]);
}

/* ---------- writing: worksheet ---------- */
function setPrices(ctx: ToolCtx, a: Record<string, unknown>) {
  const ws = wsOf(ctx), lines: string[] = [];
  for (const [k, v] of entries(a.values, 'values', L.money)) {
    if (k === 'brick') { const w = wallType(ws), f = plausible(`Price of ${w.name.en}`, num(w.price), v, a); if (num(w.price) !== v) lines.push(`Price of ${w.name.en} unit ${rs(w.price)} → ${rs(v)} each${f}`); w.price = v; continue; }
    const m = ws.materials.find(x => x.key === k);
    if (!m) throw new ToolError(`No material "${k}". Call find_prices, or add a row with add_row for something new.`);
    const f = plausible(`Price of ${m.name.en}`, num(m.price), v, a);
    if (num(m.price) !== v) lines.push(`Price of ${m.name.en} ${rs(m.price)} → ${rs(v)} per ${per(m.unit)}${f}`); m.price = v;
  }
  return done(ctx, lines);
}

function setRates(ctx: ToolCtx, a: Record<string, unknown>) {
  const ws = wsOf(ctx), lines: string[] = [];
  for (const [k, v] of entries(a.values, 'values', L.money)) {
    if (k === 'wall') { const w = wallType(ws), f = plausible(`Labour for ${w.name.en}`, num(w.lab), v, a); if (num(w.lab) !== v) lines.push(`Labour for ${w.name.en} ${rs(w.lab)} → ${rs(v)} per ${w.per === 'unit' ? 'unit laid' : 'sqft'}${f}`); w.lab = v; continue; }
    const r = ws.rates.find(x => x.key === k);
    if (!r) throw new ToolError(`No labour rate "${k}". Call find_prices.`);
    const f = plausible(`Labour rate ${r.name.en}`, num(r.rate), v, a);
    if (num(r.rate) !== v) lines.push(`Labour rate ${r.name.en} ${rs(r.rate)} → ${rs(v)} per ${per(r.unit)}${f}`); r.rate = v;
  }
  return done(ctx, lines);
}

function setRow(ctx: ToolCtx, a: Record<string, unknown>) {
  const ws = wsOf(ctx), sg = stageOf(ctx, a.stage), list = a.list === 'lab' ? 'lab' : 'mat', r = rowRef(sg, list, a.row), lines: string[] = [];
  const label = `${stageName(sg)}: ${r.name.en}`;
  if (a.calculated === true) {
    if (!r.auto) throw new ToolError('This row has no calculation to return to.');
    r.manual = false; lines.push(`${label}: quantity follows the calculation again`);
  }
  if (a.qty !== undefined) {
    const v = finite(a.qty, 'qty'), d = derive(ws, sg);  // capped at L.quantity
    lines.push(`${label}: quantity ${fmt(rowQty(r, d))} → ${fmt(v)} ${rowUnit(ws, list, r)} (typed)`);
    r.qty = v; if (r.auto) r.manual = true;
  }
  if (a.rate !== undefined) {
    const v = finite(a.rate, 'rate', 0, L.money), before = rowRate(ws, list, r), linked = (list === 'mat' && r.key) || (list === 'lab' && r.lkey);
    if (linked && a.own_rate !== true) throw new ToolError(`This row takes its ${list === 'mat' ? 'price from the price list' : 'rate from the rate card'}. Change it there (set_${list === 'mat' ? 'prices' : 'rates'}) so every row follows, or pass own_rate: true to give this row its own rate.`);
    const flag = plausible(label + ' rate', before, v, a);
    if (linked) { if (list === 'mat') delete r.key; else delete r.lkey; }
    lines.push(`${label}: rate ${rs(before)} → ${rs(v)}${a.own_rate === true ? ' (this row only)' : ''}${flag}`); r.rate = v;
  }
  if (typeof a.name === 'string' && a.name.trim()) { lines.push(`${label}: renamed to ${a.name.trim()}`); r.name = { ...r.name, en: a.name.trim() }; }
  if (!lines.length) throw new ToolError('Give qty, rate, name or calculated: true.');
  return done(ctx, lines);
}

function addRow(ctx: ToolCtx, a: Record<string, unknown>) {
  const ws = wsOf(ctx), sg = stageOf(ctx, a.stage), list = a.list === 'lab' ? 'lab' : 'mat';
  const name = String(a.name || '').trim(); if (!name) throw new ToolError('name is required.');
  const unit = String(a.unit || 'nos') as Unit; if (!UNITS.includes(unit)) throw new ToolError(`unit must be one of ${UNITS.join(', ')}.`);
  const cat = String(a.cat || 'core') as Cat; if (!CATS.includes(cat)) throw new ToolError(`cat must be one of ${CATS.join(', ')}.`);
  const row: Row = { id: 'r' + (++ws.seq), cat, name: { en: name }, unit, qty: finite(a.qty ?? 0, 'qty'), rate: finite(a.rate ?? 0, 'rate', 0, L.money) };
  if (typeof a.price_key === 'string' && a.price_key) {
    const ok = list === 'mat' ? ws.materials.some(m => m.key === a.price_key) : ws.rates.some(x => x.key === a.price_key);
    if (!ok) throw new ToolError(`No ${list === 'mat' ? 'material' : 'labour rate'} "${a.price_key}".`);
    if (list === 'mat') row.key = a.price_key; else row.lkey = a.price_key;
  }
  sg[list].push(row);
  return done(ctx, [`${stageName(sg)}: added ${list === 'mat' ? 'material' : 'labour'} row ${name}, ${fmt(row.qty)} ${unit} at ${rs(rowRate(ws, list, row))} (row ${row.id})`]);
}

function removeRows(ctx: ToolCtx, a: Record<string, unknown>) {
  wsOf(ctx);
  const sg = stageOf(ctx, a.stage), list = a.list === 'lab' ? 'lab' : 'mat';
  if (!Array.isArray(a.rows) || !a.rows.length) throw new ToolError('rows must list row ids.');
  const lines = (a.rows as unknown[]).map(id => { const r = rowRef(sg, list, id); removeRow(sg, list, r.id); return `${stageName(sg)}: removed ${r.name.en}`; });
  return done(ctx, lines);
}

function setContingency(ctx: ToolCtx, a: Record<string, unknown>) {
  const ws = wsOf(ctx), v = finite(a.percent, 'percent');
  if (v > 50) throw new ToolError('Contingency above 50% is almost certainly a mistake.');
  const before = num(ws.contingency); ws.contingency = v;
  return done(ctx, [`Contingency ${before}% → ${v}%`]);
}

const MIX_KEYS = ['struct', 'floor', 'screed', 'mortar', 'plaster', 'tilebed', 'rubble'] as const;
const ratioOf = (k: string, v: unknown): number[] => {
  if (!Array.isArray(v) || v.length < 2 || v.length > 3 || !v.every(x => typeof x === 'number' && x > 0)) throw new ToolError(`${k} must be a ratio like [1, 2, 4] or [1, 5].`);
  return v as number[];
};
/** On a building: the wall unit and mixes that worksheets made from it start with. */
function setBuildingMix(ctx: ToolCtx, a: Record<string, unknown>) {
  const m = ctx.model, cur = createWorksheet(m, ctx.master), lines: string[] = [];
  if (a.bar_length !== undefined) throw new ToolError('Bar length is set on the worksheet (it also rescales bar prices), or in master data.');
  if (a.wall_unit === undefined && a.waste === undefined && !MIX_KEYS.some(k => a[k] !== undefined)) throw new ToolError('Nothing to change.');
  if (typeof a.wall_unit === 'string') {
    const w = ctx.master.wallUnits.find(x => x.id === a.wall_unit);
    if (!w) throw new ToolError(`No wall unit "${a.wall_unit}". Options: ${ctx.master.wallUnits.map(x => `${x.id} (${x.name.en})`).join(', ')}.`);
    if (wallType(cur).id !== w.id) lines.push(`Wall unit for new worksheets ${wallType(cur).name.en} → ${w.name.en}`);
    m.wallUnit = w.id;
  }
  for (const k of MIX_KEYS) {
    if (a[k] === undefined) continue;
    const v = ratioOf(k, a[k]);
    if ((cur.mix[k] || []).join(':') !== v.join(':')) lines.push(`Mix ${k} for new worksheets ${(cur.mix[k] || []).join(':') || '–'} → ${v.join(':')}`);
    m.mixes = { ...(m.mixes || {}), [k]: v };
  }
  if (a.waste !== undefined) {
    const v = finite(a.waste, 'waste', 0, L.waste);
    if (num(cur.mix.waste) !== v) lines.push(`Waste for new worksheets ${num(cur.mix.waste)}% → ${v}%`);
    m.mixes = { ...(m.mixes || {}), waste: v };
  }
  return done(ctx, lines);
}

function setMix(ctx: ToolCtx, a: Record<string, unknown>) {
  if (!ctx.ws) return setBuildingMix(ctx, a);
  const ws = ctx.ws, lines: string[] = [];
  if (typeof a.wall_unit === 'string') {
    const w = ws.wall.types.find(x => x.id === a.wall_unit);
    if (!w) throw new ToolError(`No wall unit "${a.wall_unit}". Options: ${ws.wall.types.map(x => x.id).join(', ')}.`);
    lines.push(`Wall unit ${wallType(ws).name.en} → ${w.name.en}`); ws.wall.sel = w.id;
  }
  for (const k of MIX_KEYS) {
    const v = a[k]; if (v === undefined) continue;
    lines.push(`Mix ${k} ${(ws.mix[k] || []).join(':') || '–'} → ${ratioOf(k, v).join(':')}`); (ws.mix as Mixes)[k] = v as number[];
  }
  if (a.waste !== undefined) { const v = finite(a.waste, 'waste', 0, L.waste); lines.push(`Waste ${num(ws.mix.waste)}% → ${v}%`); ws.mix.waste = v; }
  if (a.bar_length !== undefined) {
    const v = num(a.bar_length); if (v !== 6 && v !== 12) throw new ToolError('bar_length is 6 or 12 (metres).');
    lines.push(`Steel bars bought in ${v} m lengths`); setWorksheetBarLength(ws, v);
  }
  if (!lines.length) throw new ToolError('Nothing to change.');
  return done(ctx, lines);
}

/* ---------- the catalogue ---------- */
const BOTH: AssistantTarget[] = ['worksheet', 'building'], WS: AssistantTarget[] = ['worksheet'];

export const ASSISTANT_TOOLS: ToolDef[] = [
  { name: 'get_overview', targets: BOTH, input: obj({}),
    description: 'Totals by stage, floors and areas, rate card, wall unit, mixes, boundary sizes and notes. Call this first.',
    run: overview },
  { name: 'get_stage', targets: BOTH, input: obj({ stage: STAGE }, ['stage']),
    description: 'One stage in detail: element quantities, measured quantities and, on a worksheet, every material and labour row with its row id, quantity, rate and amount.',
    run: stageDetail },
  { name: 'find_prices', targets: BOTH, input: obj({ search: { type: 'string', description: 'part of a key or name, e.g. cement, tile, el_' } }),
    description: 'Material prices and labour rates with their keys. On a building these are the profile\'s master data and cannot be changed here.',
    run: findPrices },
  { name: 'list_quantity_keys', targets: BOTH, input: obj({ stage_kind: { type: 'string', enum: ['foundation', 'floor', 'roof', 'wall'] } }),
    description: 'The measured quantities the calculation understands (key, unit, which stages take it).',
    run: (_c, a) => TK_DEFS.filter(d => !a.stage_kind || d.on.includes(a.stage_kind as Stage['kind'])).map(d => ({ key: d.k, unit: d.u, name: d.name.en, stages: d.on })) },
  { name: 'list_elements', targets: BOTH, input: obj({}),
    description: 'Structural element types (footings, columns, beams, slabs, lintels) with sizes, bars and where they are used.',
    run: ctx => ctx.model.elements.map(e => ({ ...e, used_in: ctx.model.stages.filter(s => num(s.qty[e.id])).map(s => `${s.id}: ${num(s.qty[e.id])}`) })) },

  { name: 'set_quantities', targets: BOTH, write: true,
    input: obj({ stage: STAGE, values: numMap('quantity key → value, e.g. {"wall": 1450, "pl_int": 2900}. 0 removes it.') }, ['stage', 'values']),
    description: 'Set measured quantities of a stage (walls, plaster, tiles, doors, plumbing, electrical points, earthwork…). Keys from list_quantity_keys.',
    run: setQuantities },
  { name: 'set_element_quantities', targets: BOTH, write: true,
    input: obj({ stage: STAGE, values: numMap('element id → quantity: footings in nos, columns/beams/lintels in linft, slabs in sqft. 0 removes it.') }, ['stage', 'values']),
    description: 'Set how much of each structural element type is built in a stage.',
    run: setElementQuantities },
  { name: 'upsert_element', targets: BOTH, write: true,
    input: obj({
      id: { type: 'string' }, kind: { type: 'string', enum: ['footing', 'column', 'beam', 'slab', 'lintel'] }, name: { type: 'string', description: 'with mark and size, e.g. Beam B2 9″×15″' },
      l: { type: 'number', description: 'footing length, inches' }, b: { type: 'number', description: 'width, inches' }, d: { type: 'number', description: 'depth or slab thickness, inches' },
      main: { type: 'array', items: obj({ dia: { type: 'number' }, n: { type: 'number' } }, ['dia', 'n']) },
      links: obj({ dia: { type: 'number' }, spacing: { type: 'number' } }, ['dia', 'spacing']), mesh: obj({ dia: { type: 'number' }, spacing: { type: 'number' } }, ['dia', 'spacing']),
      kgPerSqft: { type: 'number', description: 'slabs: steel kg per sqft' }, rateKey: { type: 'string', description: 'labour rate key; guessed when left out' },
    }, ['id', 'kind', 'name', 'b', 'd']),
    description: 'Add an element type, or replace one with the same id. Sizes in inches, bars in mm, spacing in inches.',
    run: upsertElement },
  { name: 'remove_element', targets: BOTH, write: true, input: obj({ id: { type: 'string' } }, ['id']),
    description: 'Remove an element type and its quantities in every stage.', run: removeElement },
  { name: 'set_stage', targets: BOTH, write: true, input: obj({ stage: STAGE, area: { type: 'number', description: 'floor area, sqft' }, uplift: { type: 'number', description: 'labour uplift %, usually 20 above ground' } }, ['stage']),
    description: 'Set a stage\'s floor area and/or labour uplift.', run: setStage },
  { name: 'set_floors', targets: BOTH, write: true, input: obj({ floors: { type: 'integer', minimum: 1, maximum: MAX_FLOORS } }, ['floors']),
    description: 'Change the number of floors (1 to 4). Floors that remain keep their figures.', run: setFloorCount },
  { name: 'rough_estimate', targets: BOTH, write: true,
    input: obj({ stage: STAGE, area: { type: 'number', description: 'sqft; for foundation and roof defaults to the ground and top floor area' }, toilets: { type: 'number' }, kitchens: { type: 'number' }, overwrite: { type: 'boolean', description: 'true replaces figures already there' } }, ['stage']),
    description: 'Fill a house stage with rough figures from its floor area (ratios from a typical brick house). Fills blanks only unless overwrite is true. Correct the figures afterwards where you know better.',
    run: roughEstimate },
  { name: 'set_boundary', targets: BOTH, write: true,
    input: obj({ values: numMap('boundary wall fields: length (ft), baseW, baseD, upperW, upperH, blockH (in), openings (ft), extraWall (sqft), cols, colB, colD (in), colH (ft), linB, linD (in), bar (mm), bars, linkCol, linkLin (in), excav, backfill (cft), plaster (sqft)') }, ['values']),
    description: 'Boundary wall projects: change the wall\'s sizes; its stages are filled from them.', run: setBoundary },
  { name: 'add_note', targets: BOTH, write: true, input: obj({ text: { type: 'string' } }, ['text']),
    description: 'Record an assumption or source in the document\'s notes, so the person can see why a figure is what it is.', run: addNote },

  { name: 'set_prices', targets: WS, write: true, input: obj({ values: numMap('material key → price per unit, e.g. {"cement": 2650}. "brick" is the selected wall unit.'), confirm: { type: 'boolean', description: 'true only when the person\'s figure really is a change of more than 5 times' } }, ['values']),
    description: 'Change material prices in the worksheet\'s price list; every row using them follows.', run: setPrices },
  { name: 'set_rates', targets: WS, write: true, input: obj({ values: numMap('labour rate key → rate, e.g. {"pl_int": 140}. "wall" is the selected wall unit\'s labour.'), confirm: { type: 'boolean', description: 'true only when the person\'s figure really is a change of more than 5 times' } }, ['values']),
    description: 'Change labour rates in the worksheet\'s rate card; every row using them follows.', run: setRates },
  { name: 'set_row', targets: WS, write: true,
    input: obj({ stage: STAGE, list: LIST, row: { type: 'string', description: 'row id from get_stage' }, qty: { type: 'number', description: 'typed quantity; switches off the calculation for this row' }, rate: { type: 'number' }, own_rate: { type: 'boolean', description: 'true: give a linked row its own rate instead of the shared one' }, name: { type: 'string' }, calculated: { type: 'boolean', description: 'true: quantity follows the calculation again' }, confirm: { type: 'boolean', description: 'true only when the person\'s figure really is a change of more than 5 times' } }, ['stage', 'list', 'row']),
    description: 'Change one row of a stage table.', run: setRow },
  { name: 'add_row', targets: WS, write: true,
    input: obj({ stage: STAGE, list: LIST, name: { type: 'string' }, unit: { type: 'string', enum: [...UNITS] }, qty: { type: 'number' }, rate: { type: 'number' }, cat: { type: 'string', enum: [...CATS] }, price_key: { type: 'string', description: 'optional: take the price from this material or labour key' } }, ['stage', 'list', 'name', 'unit', 'qty']),
    description: 'Add a typed row (something the calculation does not cover: a gate, a pantry cupboard, a transport charge…).', run: addRow },
  { name: 'remove_rows', targets: WS, write: true, input: obj({ stage: STAGE, list: LIST, rows: { type: 'array', items: { type: 'string' } } }, ['stage', 'list', 'rows']),
    description: 'Remove rows from a stage table. Calculated rows stay removed.', run: removeRows },
  { name: 'set_contingency', targets: WS, write: true, input: obj({ percent: { type: 'number' } }, ['percent']),
    description: 'Set the contingency percentage.', run: setContingency },
  { name: 'set_mix', targets: BOTH, write: true,
    input: obj({ wall_unit: { type: 'string', description: 'wall unit id' }, ...Object.fromEntries(MIX_KEYS.map(k => [k, { type: 'array', items: { type: 'number' } }])), waste: { type: 'number', description: '% waste on concrete and mortar' }, bar_length: { type: 'number', enum: [6, 12] } }),
    description: 'Change the wall unit (ids in get_overview → wall_unit.options), concrete and mortar mixes (struct, floor, screed, mortar, plaster, tilebed, rubble), waste %, or steel bar length (worksheets only). On a building this sets what its new worksheets start with.', run: setMix },
];

/** The tools for a document; `readOnly` leaves out every tool that changes it. */
export function toolsFor(target: AssistantTarget, readOnly = false): ToolDef[] {
  return ASSISTANT_TOOLS.filter(t => t.targets.includes(target) && (!readOnly || !t.write));
}

/** Runs a tool. Returns its text for the agent; a ToolError becomes an error result the agent can correct. */
export function runTool(ctx: ToolCtx, name: string, args: Record<string, unknown> = {}, readOnly = false): { text: string; isError?: boolean } {
  const tool = toolsFor(ctx.target, readOnly).find(t => t.name === name);
  if (!tool) return { text: `Unknown tool "${name}".`, isError: true };
  const max = ctx.maxChanges ?? L.changesPerAnswer;
  if (tool.write && ctx.changes.length >= max) {
    return { text: `This answer has already made ${ctx.changes.length} changes, the most one answer may make. Change nothing more: report what you did, and suggest the person asks for the rest in another message.`, isError: true };
  }
  // a write that fails part way leaves the document as it was
  const snap = tool.write ? clone(ctx.model) : null, logged = ctx.changes.length;
  try {
    const out = tool.run(ctx, args || {});
    return { text: typeof out === 'string' ? out : JSON.stringify(out) };
  } catch (e) {
    if (snap) {
      for (const k of Object.keys(ctx.model)) delete (ctx.model as Record<string, unknown>)[k];
      Object.assign(ctx.model, snap);
      ctx.changes.length = logged;
    }
    if (e instanceof ToolError) return { text: e.message, isError: true };
    throw e;
  }
}
