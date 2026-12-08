import { barLength, clone, ensureRows, isAuto, num, wallType } from './calc.ts';
import { DEFAULT_ELEMENTS, DIAS, MAX_FLOORS, TK_DEFS, defaultMaster } from './defaults.ts';
import type { BuildingModel, ElementType, L, MasterData, Material, Mixes, Proposal, ProposalElement, Rate, Row, Stage, Worksheet } from './types.ts';

export function uid(prefix = '') { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

const FLOOR_NAMES: L[] = [
  { en: 'Ground floor', si: 'බිම් මහල' }, { en: 'First floor', si: 'පළමු මහල' },
  { en: 'Second floor', si: 'දෙවන මහල' }, { en: 'Third floor', si: 'තෙවන මහල' },
];
export function stageIds(floors: number) { return ['foundation', ...Array.from({ length: floors }, (_, i) => 'f' + (i + 1)), 'roof']; }
function blankStage(id: string, kind: Stage['kind'], name: L, uplift: number): Stage { return { id, kind, name, uplift, area: 0, qty: {}, tk: {}, mat: [], lab: [] }; }

/** An empty building of 1 to 4 floors: foundation, one stage per floor, and the roof. */
export function newModel(floors: number, master: MasterData = defaultMaster()): BuildingModel {
  const n = Math.min(MAX_FLOORS, Math.max(1, Math.round(num(floors)) || 1));
  const stages = [blankStage('foundation', 'foundation', { en: 'Foundation', si: 'අත්තිවාරම' }, 0)];
  for (let i = 0; i < n; i++) stages.push(blankStage('f' + (i + 1), 'floor', clone(FLOOR_NAMES[i]), i === 0 ? 0 : 20));
  stages.push(blankStage('roof', 'roof', { en: 'Roof', si: 'වහල' }, n > 1 ? 20 : 0));
  return { floors: n, elements: clone(master.elementPresets?.length ? master.elementPresets : DEFAULT_ELEMENTS), stages, seq: 0 };
}

/** Changes the number of floors, keeping what was measured for the floors that remain. */
export function setFloors(model: BuildingModel, floors: number, master?: MasterData): BuildingModel {
  const fresh = newModel(floors, master), old: Record<string, Stage> = {};
  model.stages.forEach(s => { old[s.id] = s; });
  fresh.stages = fresh.stages.map(s => old[s.id] ? old[s.id] : s);
  return { ...model, floors: fresh.floors, stages: fresh.stages };
}

/* ---------- rules of thumb, for a first estimate without drawings ---------- */
export type EstimateInput = { area: number; toilets?: number; kitchens?: number };
const put = (o: Record<string, number>, k: string, v: number, overwrite: boolean) => { if (overwrite || !num(o[k])) o[k] = Math.round(v * 100) / 100; };
const columnsFor = (area: number) => Math.max(4, Math.ceil(area / 62.5));
/**
 * Fills a stage from its floor area with ratios taken from a typical three-storey brick house.
 * Only blanks are filled unless `overwrite` is set. These are rough figures to be corrected.
 */
export function estimateStage(model: BuildingModel, stageId: string, input: EstimateInput, overwrite = false): void {
  const sg = model.stages.find(s => s.id === stageId); if (!sg) return;
  const floorStages = model.stages.filter(s => s.kind === 'floor'), idx = floorStages.indexOf(sg), top = idx === floorStages.length - 1;
  const A = num(input.area), toilets = num(input.toilets), kitchens = num(input.kitchens), nc = columnsFor(A);
  const has = (id: string) => model.elements.some(e => e.id === id);
  const q = (id: string, v: number) => { if (has(id)) put(sg.qty, id, v, overwrite); };
  const t = (k: string, v: number) => put(sg.tk, k, v, overwrite);
  if (A > 0) sg.area = sg.kind === 'floor' ? A : sg.area;
  if (sg.kind === 'foundation') {
    const plinth = Math.round(A * 0.24);
    q('f1', nc); q('stub', nc * 4.5); q('plinth', plinth);
    // rubble masonry under the ground floor walls: 18″ × 2′ below the plinth beams, between the footings (about two thirds of their length)
    t('rubble', plinth * 2);
    t('col_count', nc); t('excav', nc * 148); t('lean', Math.round(nc * 16.7)); t('backfill', nc * 115); t('fill', A); t('dpc', Math.round(A * 0.18)); t('floor_conc_area', A); t('fw_other', nc * 33);
  } else if (sg.kind === 'floor') {
    q('col', nc * 10.5); q('beam_a', Math.round(A * 0.23)); q('slab5', A); q('lintel', Math.round(A * 0.07));
    t('col_count', nc);
    if (!top) { t('stairs', 1); t('conc_other', 65); t('so_12', 67); t('so_10', 56); }
    t('wall', Math.round(A * 1.55)); t('pl_int', Math.round(A * 2.3)); t('pl_ext', Math.round(A * 0.9)); t('pl_ceil', Math.round(A * 0.9));
    t('tile_f', Math.round(A * 0.85)); t('tile_w', toilets * 140); t('skirt', Math.round(A * 0.28));
    if (idx === 0) { t('main_door', 1); t('septic', 1); t('el_db', 1); t('el_main', 20); t('el_earth', 1); t('el_bell', 1); t('el_cam', 2); }
    t('doors', Math.max(1, Math.round(A / 200))); t('win_area', Math.round(A * 0.25)); t('win_big', Math.round(A / 280)); t('win_small', Math.round(A / 190));
    t('toilets', toilets); t('commode', toilets); t('basin', toilets); t('shower', toilets); t('sink', kitchens);
    const light = Math.round(A / 60), plug = Math.round(A / 58), fan = Math.round(A / 350);
    t('el_light', light); t('el_plug', plug); t('el_twoway', idx === 0 && top ? 0 : 1); t('el_fan', fan); t('el_net', 1);
    const boxes = num(sg.tk.el_plug) + Math.round((num(sg.tk.el_light) + num(sg.tk.el_fan) + num(sg.tk.el_twoway)) / 2);
    t('el_sunk', boxes); t('el_switch', boxes);
    if (idx > 0) t('railing', 30);
  } else {
    t('waterproof', A); t('tank', 1);
  }
}

/* ---------- worksheets ---------- */
export function rateCardOf(master: MasterData, id?: string) { return master.rateCards.find(c => c.id === id) || master.rateCards[0]; }
/** A worksheet is the building model priced with a snapshot of master data. */
export function createWorksheet(model: BuildingModel, master: MasterData, rateCardId?: string): Worksheet {
  const card = rateCardOf(master, rateCardId), m = clone(model);
  const sel = master.wallUnits.some(w => w.id === m.wallUnit) ? m.wallUnit! : master.wallUnits[0]?.id || '';
  const ws: Worksheet = {
    ...m, v: 1, contingency: num(master.contingency),
    materials: clone(master.materials), rates: clone(card.rates), rateCard: { id: card.id, name: card.name },
    wall: { sel, types: clone(master.wallUnits) }, mix: { ...clone(master.mixes), ...clone(m.mixes || {}) },
  };
  ensureRows(ws);
  return ws;
}
export function modelOf(ws: Worksheet): BuildingModel {
  return clone({ kind: ws.kind, boundary: ws.boundary, mixes: ws.mixes, wallUnit: ws.wallUnit, floors: ws.floors, elements: ws.elements, stages: ws.stages, seq: ws.seq, notes: ws.notes });
}

/* ---------- steel bar length ---------- */
const BAR_KEYS = DIAS.filter(d => d !== 6).map(d => 't' + d);
const relabelBar = (n: L, len: number): L => {
  const f = (s: string) => s.replace(/\b(?:6|12) ?m\b/g, len + 'm');
  return n.si != null ? { ...n, en: f(n.en), si: f(n.si) } : { ...n, en: f(n.en) };
};
const money = (x: number) => Math.round(x * 100) / 100;
/**
 * Changes the length steel bars are bought in. Bar prices are scaled so the steel cost stays the same until
 * a new price is typed, typed bar counts are converted, and names that say 6m or 12m follow.
 */
export function setBarLength(mix: Mixes, materials: Material[], len: number, rows: Row[] = []): void {
  const old = barLength(mix), next = len === 6 ? 6 : 12; mix.barLen = next;
  if (old === next) return;
  const f = next / old;
  materials.forEach(m => { if (!BAR_KEYS.includes(m.key)) return; m.price = money(num(m.price) * f); m.name = relabelBar(m.name, next); });
  rows.forEach(r => {
    if (!r.key || !BAR_KEYS.includes(r.key)) return;
    r.name = relabelBar(r.name, next); r.rate = money(num(r.rate) * f);
    if (!isAuto(r)) r.qty = Math.ceil(num(r.qty) / f - 1e-9);
  });
}
export function setWorksheetBarLength(ws: Worksheet, len: number): void { setBarLength(ws.mix, ws.materials, len, ws.stages.flatMap(s => s.mat)); }
export function setMasterBarLength(master: MasterData, len: number): void { setBarLength(master.mixes, master.materials, len); }

/** Gives a worksheet the profile's wall units, selecting the first (the default), and names the wall labour rows generically. */
export function adoptMasterWalls(ws: Worksheet, master: MasterData): void {
  if (!master.wallUnits.length) return;
  ws.wall = { sel: master.wallUnits[0].id, types: clone(master.wallUnits) };
  ws.stages.forEach(s => s.lab.forEach(r => { if (r.lkey === 'wall') r.name = { en: 'Wall building', si: 'බැම්ම බැඳීම' }; }));
}

export type MasterDiff = { kind: 'material' | 'rate' | 'wall' | 'wallLab' | 'mix' | 'new'; key: string; name: L; from: number | string; to: number | string };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What would change in a worksheet if it took today's master data. */
export function diffMaster(ws: Worksheet, master: MasterData, rateCardId?: string): MasterDiff[] {
  const out: MasterDiff[] = [], card = rateCardOf(master, rateCardId || ws.rateCard?.id);
  master.materials.forEach(mm => { const cur = ws.materials.find(x => x.key === mm.key); if (!cur) out.push({ kind: 'new', key: mm.key, name: mm.name, from: '', to: mm.price }); else if (num(cur.price) !== num(mm.price)) out.push({ kind: 'material', key: mm.key, name: mm.name, from: cur.price, to: mm.price }); });
  card.rates.forEach(rr => { const cur = ws.rates.find(x => x.key === rr.key); if (!cur) out.push({ kind: 'new', key: rr.key, name: rr.name, from: '', to: rr.rate }); else if (num(cur.rate) !== num(rr.rate)) out.push({ kind: 'rate', key: rr.key, name: rr.name, from: cur.rate, to: rr.rate }); });
  master.wallUnits.forEach(wu => {
    const cur = ws.wall.types.find(x => x.id === wu.id);
    if (!cur) { out.push({ kind: 'new', key: wu.id, name: wu.name, from: '', to: wu.price }); return; }
    if (num(cur.price) !== num(wu.price)) out.push({ kind: 'wall', key: wu.id, name: wu.name, from: cur.price, to: wu.price });
    if (num(cur.lab) !== num(wu.lab)) out.push({ kind: 'wallLab', key: wu.id, name: wu.name, from: cur.lab, to: wu.lab });
  });
  if (barLength(ws.mix) !== barLength(master.mixes)) out.push({ kind: 'mix', key: 'barLen', name: { en: 'Steel bar length', si: 'යකඩ කූරක දිග' }, from: barLength(ws.mix) + ' m', to: barLength(master.mixes) + ' m' });
  (Object.keys(master.mixes) as (keyof typeof master.mixes)[]).forEach(k => {
    if (k === 'barLen') return;
    if (!same(ws.mix[k], master.mixes[k])) out.push({ kind: 'mix', key: k, name: { en: k }, from: [].concat(ws.mix[k] as never).join(':'), to: [].concat(master.mixes[k] as never).join(':') });
  });
  return out;
}
/** Takes today's master data into a worksheet: prices, rates, wall units and mixes. Quantities are untouched. */
export function applyMaster(ws: Worksheet, master: MasterData, rateCardId?: string): Worksheet {
  const card = rateCardOf(master, rateCardId || ws.rateCard?.id), out = clone(ws);
  // switch bar length first, so typed bar counts and names follow; master prices then replace the scaled ones
  setWorksheetBarLength(out, barLength(master.mixes));
  master.materials.forEach(mm => { const cur = out.materials.find(x => x.key === mm.key); if (cur) cur.price = mm.price; else out.materials.push(clone(mm)); });
  card.rates.forEach(rr => { const cur = out.rates.find(x => x.key === rr.key); if (cur) cur.rate = rr.rate; else out.rates.push(clone(rr)); });
  out.rateCard = { id: card.id, name: card.name };
  master.wallUnits.forEach(wu => { const cur = out.wall.types.find(x => x.id === wu.id); if (cur) { cur.price = wu.price; cur.lab = wu.lab; } else out.wall.types.push(clone(wu)); });
  out.mix = clone(master.mixes);
  ensureRows(out);
  return out;
}

/* ---------- agent proposal -> building model ---------- */
export function guessRateKey(el: { kind: ElementType['kind']; b: number; d: number }, rates: Rate[] = []): string {
  const has = (k: string) => !rates.length || rates.some(r => r.key === k);
  const pick = (...ks: string[]) => ks.find(has) || ks[0];
  switch (el.kind) {
    case 'footing': return pick('footing');
    case 'column': return Math.max(num(el.b), num(el.d)) <= 9 ? pick('col9') : pick('col11', 'col9');
    case 'beam': return num(el.d) <= 12 ? pick('beam_a') : num(el.d) <= 15 ? pick('beam_b', 'beam_a') : pick('beam_c', 'beam_b');
    case 'slab': return pick('slab');
    default: return pick('lintel');
  }
}
export function elementFromProposal(p: ProposalElement, rates: Rate[] = [], slabDeduct = 5): ElementType {
  const el: ElementType = { id: p.id, kind: p.kind, name: p.name, b: num(p.b), d: num(p.d), rateKey: guessRateKey(p, rates) };
  if (p.kind === 'footing') { el.l = num(p.l) || num(p.b); el.mesh = p.mesh || null; }
  else if (p.kind === 'slab') { el.kg = { [String(p.steelDia || 10)]: num(p.kgPerSqft) || (num(p.d) >= 5 ? 1 : 0.7) }; }
  else { el.main = (p.main || []).map(x => ({ dia: num(x.dia), n: num(x.n) })); el.links = p.links || null; if (p.kind === 'beam') el.deduct = slabDeduct; }
  return el;
}
/**
 * Writes the accepted parts of a proposal into the model. `skip` holds the ids the reviewer rejected:
 * `el:<id>` for an element type, `<stage>:<key>` for a value, `<stage>:el:<id>` for an element quantity.
 */
export function applyProposal(model: BuildingModel, p: Proposal, master: MasterData, skip: Record<string, boolean> = {}): BuildingModel {
  let out = clone(model);
  const floors = Math.min(MAX_FLOORS, Math.max(1, Math.round(num(p.floors)) || out.floors));
  if (floors !== out.floors) out = setFloors(out, floors, master);
  const rates = rateCardOf(master).rates;
  const slab = p.elements.find(e => e.kind === 'slab' && num(e.d) >= 4.5) || p.elements.find(e => e.kind === 'slab');
  p.elements.forEach(pe => {
    if (skip['el:' + pe.id]) return;
    const el = elementFromProposal(pe, rates, slab ? num(slab.d) : 5), at = out.elements.findIndex(e => e.id === el.id);
    if (at >= 0) out.elements[at] = { ...el, rateKey: out.elements[at].rateKey || el.rateKey }; else out.elements.push(el);
  });
  const known: Record<string, boolean> = {}; TK_DEFS.forEach(d => { known[d.k] = true; });
  p.stages.forEach(ps => {
    const sg = out.stages.find(s => s.id === ps.id); if (!sg) return;
    if (num(ps.area) > 0 && !skip[ps.id + ':area']) sg.area = num(ps.area);
    (ps.elements || []).forEach(e => { if (!skip[ps.id + ':el:' + e.id] && out.elements.some(x => x.id === e.id)) sg.qty[e.id] = num(e.qty); });
    (ps.values || []).forEach(v => { if (known[v.key] && !skip[ps.id + ':' + v.key]) sg.tk[v.key] = num(v.value); });
  });
  /* a beam built only in the foundation (a plinth beam) has no slab over it to deduct */
  p.elements.forEach(pe => {
    if (pe.kind !== 'beam' || skip['el:' + pe.id]) return;
    const where = out.stages.filter(s => num(s.qty[pe.id]) > 0), el = out.elements.find(e => e.id === pe.id);
    if (el && where.length && where.every(s => s.kind === 'foundation')) el.deduct = 0;
  });
  /* element types nobody uses are noise in the sheets */
  const used: Record<string, boolean> = {}; out.stages.forEach(s => { for (const k in s.qty) if (num(s.qty[k])) used[k] = true; });
  if (p.elements.length) out.elements = out.elements.filter(e => used[e.id] || p.elements.some(pe => pe.id === e.id && !skip['el:' + pe.id]));
  return out;
}

/* ---------- import of the original single-page calculator's data ---------- */
type LegacyRow = { id: string; cat: Row['cat']; name: L; unit: Row['unit']; qty: number; rate: number; key?: string; lkey?: string; flat?: boolean };
type Legacy = {
  contingency: number; prices: Record<string, number>; lrates: Record<string, number>; mix: Record<string, unknown>; seq: number;
  wall: Worksheet['wall']; stages: { id: string; uplift: number; tk: Record<string, number>; mat: LegacyRow[]; lab: LegacyRow[] }[];
  areas: { name: L; v: number[] }[];
};
const LEGACY_MAT_AUTO = ['cement', 'sand', 'metal', 'brick', 'formwork', 't8', 't10', 't12', 't16', 't20', 'r6', 'wire', 'tile_floor', 'tile_wall', 'paint_int', 'paint_ext'];
const LEGACY_LAB_AUTO: Record<string, string> = {
  col9: 'lab:col9', beam_a: 'lab:beam_a', beam_b: 'lab:beam_b', beam_c: 'lab:beam_c', slab: 'lab:slab', lintel: 'lab:lintel', wall: 'wall_l',
  pl_int: 'pl_int', pl_ext: 'pl_ext', pl_ceil: 'pl_ceil', putty: 'putty', paint: 'paint', tile_floor_l: 'tile_f', tile_wall_l: 'tile_w', skirting: 'skirt', el_conduit: 'conduit',
};
const LEGACY_STAGES: Record<string, { id: string; kind: Stage['kind']; name: L }> = {
  foundation: { id: 'foundation', kind: 'foundation', name: { en: 'Foundation', si: 'අත්තිවාරම' } },
  ground: { id: 'f1', kind: 'floor', name: { en: 'Ground floor', si: 'බිම් මහල' } },
  first: { id: 'f2', kind: 'floor', name: { en: 'First floor', si: 'පළමු මහල' } },
  second: { id: 'f3', kind: 'floor', name: { en: 'Second floor & roof', si: 'දෙවන මහල සහ වහල' } },
};
const LEGACY_ELEMENTS = ['col', 'beam_a', 'beam_b', 'beam_c', 'slab5', 'slab4', 'lintel'];
/** Converts the data of the original calculator page (its base template or a saved worksheet) into a worksheet. */
export function legacyToWorksheet(base: unknown, master: MasterData = defaultMaster()): Worksheet {
  const b = base as Legacy, m = clone(master);
  // the original page priced steel in 12 m bars: bring master's bar prices to 12 m before taking its prices
  setMasterBarLength(m, 12);
  m.materials.forEach(mm => { if (b.prices[mm.key] != null) mm.price = num(b.prices[mm.key]); });
  const rates = m.rateCards[0].rates; rates.forEach(rr => { if (b.lrates[rr.key] != null) rr.rate = num(b.lrates[rr.key]); });
  const areas = (b.areas?.[0]?.v || []).map(num);
  const stages: Stage[] = b.stages.map((ls, i) => {
    const meta = LEGACY_STAGES[ls.id] || { id: ls.id, kind: 'floor' as const, name: { en: ls.id } };
    const qty: Record<string, number> = {}, tk: Record<string, number> = {};
    for (const k in ls.tk) { if (LEGACY_ELEMENTS.indexOf(k) >= 0) qty[k] = num(ls.tk[k]); else tk[k] = num(ls.tk[k]); }
    const row = (list: 'mat' | 'lab') => (r: LegacyRow): Row => {
      const out: Row = { id: r.id, cat: r.cat, name: r.name, unit: r.unit, qty: num(r.qty), rate: num(r.rate) };
      if (r.key) out.key = r.key; if (r.lkey) out.lkey = r.lkey; if (r.flat) out.flat = true;
      if (list === 'mat' && r.key && LEGACY_MAT_AUTO.indexOf(r.key) >= 0) out.auto = r.key;
      if (list === 'lab' && r.lkey && LEGACY_LAB_AUTO[r.lkey]) out.auto = LEGACY_LAB_AUTO[r.lkey];
      return out;
    };
    return { id: meta.id, kind: meta.kind, name: clone(meta.name), uplift: num(ls.uplift), area: i > 0 ? num(areas[i - 1]) : 0, qty, tk, mat: ls.mat.map(row('mat')), lab: ls.lab.map(row('lab')) };
  });
  const mix = b.mix as unknown as Worksheet['mix'];
  const ws: Worksheet = {
    v: 1, floors: stages.filter(s => s.kind === 'floor').length, seq: num(b.seq) + 1000, contingency: num(b.contingency),
    elements: clone(DEFAULT_ELEMENTS.filter(e => LEGACY_ELEMENTS.indexOf(e.id) >= 0)), stages,
    materials: m.materials, rates, rateCard: { id: m.rateCards[0].id, name: m.rateCards[0].name },
    wall: clone(b.wall), mix: { waste: num(mix.waste), struct: mix.struct, floor: mix.floor, screed: mix.screed, mortar: mix.mortar, plaster: mix.plaster, tilebed: mix.tilebed },
  };
  if (!wallType(ws)) ws.wall.sel = ws.wall.types[0]?.id;
  return ws;
}
