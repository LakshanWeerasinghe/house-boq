import { CATS, DIAS, KGM, STD_LAB, STD_LAB_HEAD, STD_MAT, type StdRow } from './defaults.ts';
import type { Bathroom, ElementType, Material, Mixes, Payment, Rate, Row, Stage, WallUnit, Worksheet } from './types.ts';

export function num(v: unknown): number { const n = parseFloat(v as string); return isFinite(n) ? n : 0; }
export function clone<T>(o: T): T { return JSON.parse(JSON.stringify(o)); }
const kgft = (d: number) => (KGM[d] || 0) * 0.3048;
/** length steel bars are bought in (m); older data without it was priced in 12 m bars */
export const barLength = (m: Pick<Mixes, 'barLen'>) => num(m.barLen) === 6 ? 6 : 12;
const barKg = (m: Pick<Mixes, 'barLen'>, d: number) => KGM[d] * barLength(m);
const round2 = (x: number) => Math.round(x * 100) / 100;
function upTo(x: number, step: number) { return Math.max(0, Math.ceil(x / step - 1e-9)) * step; }

/* ---------- lookups ---------- */
export function wallType(ws: Pick<Worksheet, 'wall'>): WallUnit {
  const w = ws.wall; return w.types.find(t => t.id === w.sel) || w.types[0];
}
export function perSqft(wt: WallUnit) { const a = (num(wt.l) + num(wt.j)) * (num(wt.h) + num(wt.j)); return a > 0 ? 144 / a * num(wt.f) : 0; }
export function material(ws: Pick<Worksheet, 'materials'>, key: string): Material | undefined { return ws.materials.find(x => x.key === key); }
export function rateDef(ws: Pick<Worksheet, 'rates'>, key: string): Rate | undefined { return ws.rates.find(x => x.key === key); }
export function price(ws: Worksheet, key: string): number { return key === 'brick' ? num(wallType(ws).price) : num(material(ws, key)?.price); }
export function rate(ws: Worksheet, key: string): number { return key === 'wall' ? num(wallType(ws).lab) : num(rateDef(ws, key)?.rate); }

/* ---------- mixes ---------- */
/** cement (bags), sand (cft) and metal (cft) in one cft of concrete at a mix, before wastage */
export function concParts(r: number[]) {
  const a = num(r[0]), b = num(r[1]), c = num(r[2]), tt = a + b + c;
  return (a > 0 && tt > 0) ? { cem: 1.54 * a / tt / 1.25, snd: 1.54 * b / tt, mtl: 1.54 * c / tt } : { cem: 0, snd: 0, mtl: 0 };
}
/** cement (bags) and sand (cft) per sqft of a mortar job: fc and fs are the figures at 1:n0 */
export function mortParts(r: number[], fc: number, fs: number, n0: number) {
  const a = num(r[0]), b = num(r[1]); if (a <= 0) return { cem: 0, snd: 0 };
  const n = b / a;
  return n === n0 ? { cem: fc, snd: fs } : { cem: fc * (1 + n0) / (1 + n), snd: fs * (n / (1 + n)) / (n0 / (1 + n0)) };
}
export function wallMort(ws: Worksheet) {
  const wt = wallType(ws);
  return mortParts(ws.mix.mortar, Math.round(num(wt.mc) * 1e4) / 1e6, Math.round(num(wt.ms) * 1e4) / 1e6, 5);
}
const plasterParts = (ws: Worksheet) => mortParts(ws.mix.plaster, 0.013, 0.075, 5);
const tilebedParts = (ws: Worksheet) => mortParts(ws.mix.tilebed, 0.022, 0.083, 3);

/* ---------- element types ---------- */
export function elementUnit(el: ElementType): 'nos' | 'sqft' | 'linft' { return el.kind === 'footing' ? 'nos' : el.kind === 'slab' ? 'sqft' : 'linft'; }
/** stirrup length in feet for a b × d section: 1″ cover each side and 4″ of hooks */
export function linkLength(b: number, d: number) { return round2((2 * ((b - 2) + (d - 2)) + 4) / 12); }
/** concrete (cft) and steel (kg by bar size) in one unit of an element type, before wastage */
export function elementRecipe(el: ElementType): { conc: number; steel: Record<number, number> } {
  const b = num(el.b), d = num(el.d), steel: Record<number, number> = {};
  const add = (dia: number, kg: number) => { if (kg > 0) steel[dia] = (steel[dia] || 0) + kg; };
  if (el.kind === 'slab') {
    for (const k in (el.kg || {})) add(+k, num(el.kg![k]));
    return { conc: d / 12, steel };
  }
  if (el.kind === 'footing') {
    const l = num(el.l), mesh = el.mesh;
    if (mesh && num(mesh.spacing) > 0) {
      const along = (Math.floor(b / mesh.spacing) + 1) * Math.max(0, l - 4) / 12, across = (Math.floor(l / mesh.spacing) + 1) * Math.max(0, b - 4) / 12;
      add(mesh.dia, (along + across) * kgft(mesh.dia));
    }
    return { conc: l * b * d / 1728, steel };
  }
  (el.main || []).forEach(m => add(m.dia, num(m.n) * 1.1 * kgft(m.dia)));
  if (el.links && num(el.links.spacing) > 0) add(el.links.dia, (12 / el.links.spacing) * linkLength(b, d) * kgft(el.links.dia));
  const depth = el.kind === 'beam' ? Math.max(0, d - num(el.deduct)) : d;
  return { conc: b * depth / 144, steel };
}

/* ---------- linked calculation: a stage's measured quantities -> everything its rows need ---------- */
/** light, two-way and fan points: what the lighting circuits feed */
const elLp = (t: (k: string) => number) => t('el_light') + t('el_twoway') + t('el_fan');
/**
 * Metres of wire to 100 m coils, with 10% for drops and connections. Per point: lighting 13 m (6 m switch wire,
 * 3.5 m neutral, 3.5 m earth), two-way 16 m more for the strappers, outdoor lights 24 m; sockets 18 m (6 m each of
 * phase, neutral, earth); 15 A points 32 m of 4 mm² and 16 m of 2.5 mm² earth. Each circuit adds a home run to the
 * D/B: 30 m on lighting (10 points a circuit, 8 outdoors) and 36 m on sockets (9 a circuit).
 */
const coils = (m: number) => m > 0 ? Math.ceil(m * 1.1 / 100 - 1e-9) : 0;
export type Derived = { q: Record<string, number>; struct: number; kg: Record<number, number>; slabArea: number };
export function derive(ws: Worksheet, sg: Stage): Derived {
  const tk = sg.tk || {}, t = (k: string) => num(tk[k]), m = ws.mix, wt = wallType(ws), w = 1 + num(m.waste) / 100;
  let struct = t('conc_other'), slabArea = 0;
  const kg: Record<number, number> = {}, lab: Record<string, number> = {}, slabRates: Record<string, boolean> = {};
  DIAS.forEach(d => { kg[d] = t('so_' + d); });
  ws.elements.forEach(el => {
    const n = num(sg.qty?.[el.id]); if (!n) return;
    const rc = elementRecipe(el);
    struct += n * rc.conc;
    for (const d in rc.steel) kg[+d] = (kg[+d] || 0) + n * rc.steel[d];
    if (el.kind === 'slab') { slabArea += n; slabRates[el.rateKey] = true; }
    lab[el.rateKey] = (lab[el.rateKey] || 0) + n;
  });
  let total = 0; DIAS.forEach(d => { total += kg[d]; });
  const plaster = t('pl_int') + t('pl_ext') + t('pl_ceil');
  const floorConc = t('conc_floor') + t('floor_conc_area') * 2.5 / 12, lean = t('conc_screed') + t('lean') * 3 / 12;
  const cS = concParts(m.struct), cF = concParts(m.floor), cL = concParts(m.screed), mW = wallMort(ws), mP = plasterParts(ws), mT = tilebedParts(ws);
  // rubble masonry: about 1.25 cft of stone and 0.35 cft of dry 1:5 mortar sand a cft of masonry
  const rb = t('rubble'), mR = mortParts(m.rubble || [1, 5], 0.056, 0.35, 5);
  const cem = rb * mR.cem + struct * cS.cem + floorConc * cF.cem + lean * cL.cem + t('wall') * mW.cem + plaster * mP.cem + t('tile_f') * mT.cem + (t('tile_f') + t('tile_w')) * 0.003;
  const snd = rb * mR.snd + struct * cS.snd + floorConc * cF.snd + lean * cL.snd + t('wall') * mW.snd + plaster * mP.snd + t('tile_f') * mT.snd;
  const mtl = struct * cS.mtl + floorConc * cF.mtl + lean * cL.mtl;
  const q: Record<string, number> = {
    cement: upTo(cem * w, 1), sand: upTo(snd * w, 5), metal: upTo(mtl * w, 5), brick: upTo(t('wall') * perSqft(wt) * w, perSqft(wt) < 3 ? 10 : 100),
    rubble_stone: upTo(rb * 1.25 * w / 100, 0.25), rubble: Math.round(rb),
    formwork: Math.round(slabArea + t('fw_other')), r6: upTo(kg[6] * w, 5), wire: Math.max(0, Math.ceil(total * 0.012 - 1e-9)),
    tile_floor: Math.round(t('tile_f') * 1.05 + t('skirt') * 0.4), tile_wall: Math.round(t('tile_w') * 1.05),
    paint_int: Math.round(t('pl_int') + t('pl_ceil')), paint_ext: Math.round(t('pl_ext')),
    wall_l: wt.per === 'unit' ? Math.round(t('wall') * perSqft(wt)) : Math.round(t('wall')),
    pl_int: Math.round(t('pl_int')), pl_ext: Math.round(t('pl_ext')), pl_ceil: Math.round(t('pl_ceil')),
    putty: Math.round(t('pl_int') + t('pl_ceil')), paint: Math.round(plaster),
    tile_f: t('tile_f'), tile_w: t('tile_w'), skirt: t('skirt'), conduit: Math.round(slabArea),
    lean_area: t('lean'), doors_all: t('doors') + t('main_door'), wet: t('toilets') + t('sink'),
    el_points: t('el_light') + t('el_plug') + t('el_twoway') + t('el_fan') + t('el_bell') + t('el_net') + t('el_cam'),
    el_fit: t('el_light') + t('el_twoway') + t('el_ext'),
    // electrical materials bought separately; wire from the points, by the method in docs/ARCHITECTURE.md
    wire15: coils(elLp(t) * 13 + t('el_twoway') * 16 + Math.ceil(elLp(t) / 10) * 30 + t('el_ext') * 24 + Math.ceil(t('el_ext') / 8) * 30),
    wire25: coils(t('el_plug') * 18 + Math.ceil(t('el_plug') / 9) * 36 + t('el_15a') * 16),
    wire4: coils(t('el_15a') * 32),
    el_conduits: elLp(t) + t('el_plug') + t('el_15a') + t('el_ext') + t('el_bell') + t('el_net') + t('el_cam'),
    el_switches: Math.max(0, t('el_switch') - t('el_plug') - t('el_15a')),
    el_lightpts: elLp(t) + t('el_ext'),
    el_lv: t('el_bell') + t('el_net') + t('el_cam'),
  };
  DIAS.forEach(d => { if (d !== 6) q['t' + d] = Math.max(0, Math.ceil(upTo(kg[d] * w, 5) / barKg(m, d) - 1e-9)); });
  for (const k in lab) q['lab:' + k] = slabRates[k] ? Math.round(lab[k]) : lab[k];
  for (const k in tk) q['tk:' + k] = t(k);
  return { q, struct, kg, slabArea };
}

/* ---------- rows ---------- */
export function isAuto(r: Row) { return !!r.auto && !r.manual; }
export function rowQty(r: Row, d: Derived) { return isAuto(r) && d.q[r.auto!] != null ? d.q[r.auto!] : isAuto(r) ? 0 : num(r.qty); }
export function matRate(ws: Worksheet, r: Row) {
  if (r.key === 'brick') return num(wallType(ws).price);
  const mt = r.key ? material(ws, r.key) : undefined; return mt ? num(mt.price) : num(r.rate);
}
export function labRate(ws: Worksheet, r: Row) {
  if (r.lkey === 'wall') return num(wallType(ws).lab);
  const rt = r.lkey ? rateDef(ws, r.lkey) : undefined; return rt ? num(rt.rate) : num(r.rate);
}
export function rowRate(ws: Worksheet, list: 'mat' | 'lab', r: Row) { return list === 'mat' ? matRate(ws, r) : labRate(ws, r); }
export function rowUnit(ws: Worksheet, list: 'mat' | 'lab', r: Row) { return (list === 'lab' && r.lkey === 'wall') ? (wallType(ws).per === 'unit' ? 'nos' : 'sqft') : r.unit; }
/** rows marked flat (the electrician's price list) are not raised by the upper-floor uplift */
export function upliftOf(sg: Stage, r: Row) { return 1 + (r.flat ? 0 : num(sg.uplift)) / 100; }
export function rowAmount(ws: Worksheet, sg: Stage, list: 'mat' | 'lab', r: Row, d: Derived) {
  return list === 'mat' ? rowQty(r, d) * matRate(ws, r) : rowQty(r, d) * labRate(ws, r) * upliftOf(sg, r);
}
/** true when the row's price is shared (comes from the price list, rate card or wall unit) */
export function isLinked(ws: Worksheet, list: 'mat' | 'lab', r: Row) {
  return list === 'mat' ? (r.key === 'brick' || !!(r.key && material(ws, r.key))) : (r.lkey === 'wall' || !!(r.lkey && rateDef(ws, r.lkey)));
}

/* ---------- totals ---------- */
export type StageTotal = { id: string; mat: number; lab: number; tot: number; d: Derived };
export type Totals = { stages: StageTotal[]; mat: number; lab: number; cats: Record<string, number>; sub: number; cont: number; grand: number; area: number; psf: number; /** boundary wall: length in ft and cost per ft */ length: number; pft: number };
export function totals(ws: Worksheet): Totals {
  const out: Totals = { stages: [], mat: 0, lab: 0, cats: {}, sub: 0, cont: 0, grand: 0, area: 0, psf: 0, length: 0, pft: 0 };
  CATS.forEach(c => { out.cats[c] = 0; });
  ws.stages.forEach(sg => {
    let m = 0, l = 0; const d = derive(ws, sg);
    sg.mat.forEach(r => { const a = rowAmount(ws, sg, 'mat', r, d); m += a; out.cats[r.cat] = (out.cats[r.cat] || 0) + a; });
    sg.lab.forEach(r => { const a = rowAmount(ws, sg, 'lab', r, d); l += a; out.cats[r.cat] = (out.cats[r.cat] || 0) + a; });
    out.stages.push({ id: sg.id, mat: m, lab: l, tot: m + l, d }); out.mat += m; out.lab += l; out.area += num(sg.area);
  });
  out.sub = out.mat + out.lab;
  out.cont = out.sub * num(ws.contingency) / 100;
  out.grand = out.sub + out.cont;
  out.psf = out.area > 0 ? out.grand / out.area : 0;
  out.length = ws.kind === 'boundary' ? num(ws.boundary?.length) : 0;
  out.pft = out.length > 0 ? out.grand / out.length : 0;
  return out;
}

export type PaidStage = { mat: number; lab: number; fmat: string; lmat: string; flab: string; llab: string };
export function paidSummary(stageIds: string[], payments: Payment[]) {
  const by: Record<string, PaidStage> = {}, tot = { mat: 0, lab: 0 };
  stageIds.forEach(id => { by[id] = { mat: 0, lab: 0, fmat: '', lmat: '', flab: '', llab: '' }; });
  payments.forEach(p => {
    const b = by[p.stage]; if (!b) return;
    const k = p.type === 'lab' ? 'lab' : 'mat', a = num(p.amount);
    b[k] += a; tot[k] += a;
    const f = ('f' + k) as 'fmat' | 'flab', l = ('l' + k) as 'lmat' | 'llab';
    if (!b[f] || p.date < b[f]) b[f] = p.date;
    if (!b[l] || p.date > b[l]) b[l] = p.date;
  });
  return { by, mat: tot.mat, lab: tot.lab, all: tot.mat + tot.lab };
}

/* ---------- standard rows ---------- */
function sig(r: Row, list: 'mat' | 'lab') { return (r.auto || '') + '|' + ((list === 'mat' ? r.key : r.lkey) || ''); }
/** Deletes a row. A calculated row is remembered as removed, so it is not added back; returns what `restoreRow` needs. */
export function removeRow(sg: Stage, list: 'mat' | 'lab', id: string): { row: Row; at: number } | null {
  const at = sg[list].findIndex(r => r.id === id); if (at < 0) return null;
  const [row] = sg[list].splice(at, 1);
  if (row.auto) { const k = list + ':' + sig(row, list); sg.removed = [...(sg.removed || []).filter(x => x !== k), k]; }
  return { row, at };
}
/** Puts a deleted row back where it was. */
export function restoreRow(sg: Stage, list: 'mat' | 'lab', row: Row, at: number): void {
  if (row.auto) unremove(sg, list + ':' + sig(row, list));
  if (!sg[list].some(r => r.id === row.id)) sg[list].splice(Math.min(at, sg[list].length), 0, row);
}
/** Lets a removed calculated row come back; ensureRows adds it again in its usual place. */
export function unremove(sg: Stage, key: string): void { sg.removed = (sg.removed || []).filter(x => x !== key); if (!sg.removed.length) delete sg.removed; }
function makeRow(ws: Worksheet, spec: StdRow): Row | null {
  const id = 'r' + (++ws.seq);
  if (spec.list === 'mat') {
    if (spec.link === 'brick') return { id, cat: 'walls', name: { en: 'Bricks or blocks', si: 'ගඩොල් / block' }, unit: 'nos', qty: 0, rate: 0, key: 'brick', auto: spec.auto };
    const mt = material(ws, spec.link); if (!mt) return null;
    return { id, cat: mt.cat, name: clone(mt.name), unit: mt.unit, qty: 0, rate: mt.price, key: mt.key, auto: spec.auto };
  }
  if (spec.link === 'wall') return { id, cat: 'walls', name: { en: 'Wall building', si: 'බැම්ම බැඳීම' }, unit: 'sqft', qty: 0, rate: 0, lkey: 'wall', auto: spec.auto };
  const rt = rateDef(ws, spec.link);
  if (!rt) return { id, cat: 'core', name: { en: spec.link }, unit: 'linft', qty: 0, rate: 0, lkey: spec.link, auto: spec.auto };
  const row: Row = { id, cat: rt.cat, name: clone(rt.name), unit: rt.unit, qty: 0, rate: rt.rate, lkey: rt.key, auto: spec.auto };
  if (rt.flat) row.flat = true;
  return row;
}
/**
 * Adds the standard row for every calculated quantity that is above zero and has no row yet.
 * Never removes or reorders rows, so typed rows and names are kept.
 */
export function ensureRows(ws: Worksheet): number {
  let added = 0;
  ws.stages.forEach(sg => {
    const d = derive(ws, sg);
    const elemSpecs: StdRow[] = [], seen: Record<string, boolean> = {};
    ws.elements.forEach(el => { if (num(sg.qty?.[el.id]) && !seen[el.rateKey]) { seen[el.rateKey] = true; elemSpecs.push({ list: 'lab', auto: 'lab:' + el.rateKey, link: el.rateKey, on: [sg.kind] }); } });
    const plan: [Row[], 'mat' | 'lab', StdRow[]][] = [[sg.mat, 'mat', STD_MAT], [sg.lab, 'lab', [...STD_LAB_HEAD, ...elemSpecs, ...STD_LAB]]];
    plan.forEach(([rows, list, specs]) => {
      let pos = 0;
      specs.forEach(spec => {
        if (spec.on.indexOf(sg.kind) < 0) return;
        const want = spec.auto + '|' + spec.link, at = rows.findIndex(r => sig(r, list) === want);
        if (at < 0 && sg.removed?.includes(list + ':' + want)) return;
        if (at >= 0) { pos = Math.max(pos, at + 1); return; }
        if (!(num(d.q[spec.auto]) > 0)) return;
        const row = makeRow(ws, spec); if (!row) return;
        rows.splice(pos, 0, row); pos++; added++;
      });
    });
  });
  return added;
}

/* ---------- work costs: what each kind of work costs per unit ---------- */
export type WorkItem = { name: string; nameKey?: string; unit: string; qs: number[]; qty: number; comps: [string, number][]; matU: number; labBase: number; labU: number; mat: number; lab: number };
export type WorkGroup = { id: string; items: WorkItem[]; mat: number; lab: number };
export function workCosts(ws: Worksheet, tkName: (k: string) => string, wallName: string): { groups: WorkGroup[]; mat: number; lab: number } {
  const m = ws.mix, w = 1 + num(m.waste) / 100, wt = wallType(ws), per = perSqft(wt), P = (k: string) => price(ws, k);
  const cS = concParts(m.struct), concU = (cS.cem * P('cement') + cS.snd * P('sand') + cS.mtl * P('metal')) * w;
  const kgPrice = (d: number) => d === 6 ? P('r6') : P('t' + d) / barKg(m, d);
  const mortU = (x: { cem: number; snd: number }) => (x.cem * P('cement') + x.snd * P('sand')) * w;
  const mP = plasterParts(ws), mT = tilebedParts(ws), grout = 0.003 * w * P('cement');
  type Def = { g: string; name: string; nameKey?: string; unit: string; q: (sg: Stage) => number; comps: [string, number][]; labU: number; /** the rate takes no upper-floor uplift */ flat?: boolean };
  const tkq = (...keys: string[]) => (sg: Stage) => keys.reduce((a, k) => a + num(sg.tk?.[k]), 0);
  const defs: Def[] = [];
  ws.elements.forEach(el => {
    const rc = elementRecipe(el); let steel = 0;
    for (const d in rc.steel) steel += rc.steel[d] * w * kgPrice(+d);
    const comps: [string, number][] = [['c_conc', rc.conc * concU], ['c_steel', steel]];
    if (el.kind === 'slab') comps.push(['c_form', P('formwork')]);
    defs.push({ g: 'structure', name: el.name, unit: elementUnit(el), q: sg => num(sg.qty?.[el.id]), comps, labU: rate(ws, el.rateKey) });
  });
  defs.push(
    { g: 'walls', name: wallName, unit: 'sqft', q: tkq('wall'), comps: [['c_units', per * w * num(wt.price)], ['c_mortar', mortU(wallMort(ws))]], labU: num(wt.lab) * (wt.per === 'unit' ? per : 1) },
    { g: 'plaster', name: tkName('pl_int'), unit: 'sqft', q: tkq('pl_int'), comps: [['c_plaster', mortU(mP)]], labU: rate(ws, 'pl_int') },
    { g: 'plaster', name: tkName('pl_ext'), unit: 'sqft', q: tkq('pl_ext'), comps: [['c_plaster', mortU(mP)]], labU: rate(ws, 'pl_ext') },
    { g: 'plaster', name: tkName('pl_ceil'), unit: 'sqft', q: tkq('pl_ceil'), comps: [['c_plaster', mortU(mP)]], labU: rate(ws, 'pl_ceil') },
    { g: 'painting', name: '', nameKey: 'w_paint_i', unit: 'sqft', q: tkq('pl_int', 'pl_ceil'), comps: [['c_paint', P('paint_int')]], labU: rate(ws, 'putty') + rate(ws, 'paint') },
    { g: 'painting', name: '', nameKey: 'w_paint_e', unit: 'sqft', q: tkq('pl_ext'), comps: [['c_paint', P('paint_ext')]], labU: rate(ws, 'paint') },
    { g: 'tiling', name: tkName('tile_f'), unit: 'sqft', q: tkq('tile_f'), comps: [['c_tiles', 1.05 * P('tile_floor')], ['c_screed', mortU(mT)], ['c_grout', grout]], labU: rate(ws, 'tile_floor_l') },
    { g: 'tiling', name: tkName('tile_w'), unit: 'sqft', q: tkq('tile_w'), comps: [['c_tiles', 1.05 * P('tile_wall')], ['c_grout', grout]], labU: rate(ws, 'tile_wall_l') },
    { g: 'tiling', name: tkName('skirt'), unit: 'linft', q: tkq('skirt'), comps: [['c_tiles', 0.4 * P('tile_floor')]], labU: rate(ws, 'skirting') },
  );
  // electrical: wire by the coil, conduit and boxes, then each kind of point with its own parts (light point parts,
  // sockets, switches) and the electrician's rate. Light and fan fittings are left to the stage tables.
  const dq = ws.stages.map(sg => derive(ws, sg).q), qd = (k: string) => (sg: Stage) => num(dq[ws.stages.indexOf(sg)][k]);
  const flat = (k: string) => !!rateDef(ws, k)?.flat;
  const el = (name: string, nameKey: string | undefined, unit: string, q: (sg: Stage) => number, comps: [string, number][], lab = ''): Def =>
    ({ g: 'electrical', name, nameKey, unit, q, comps, labU: lab ? rate(ws, lab) : 0, flat: lab ? flat(lab) : true });
  const slabArea = (sg: Stage) => ws.elements.reduce((a, e) => a + (e.kind === 'slab' ? num(sg.qty?.[e.id]) : 0), 0);
  defs.push(
    el('', 'w_wire15', 'coil', qd('wire15'), [['c_wire', P('wire15')]]),
    el('', 'w_wire25', 'coil', qd('wire25'), [['c_wire', P('wire25')]]),
    el('', 'w_wire4', 'coil', qd('wire4'), [['c_wire', P('wire4')]]),
    el('', 'w_conduit', 'nos', qd('el_conduits'), [['c_conduit', P('conduit_pt')]]),
    el(tkName('el_light'), undefined, 'nos', tkq('el_light'), [['c_lightpt', P('light_point')]], 'el_light'),
    el(tkName('el_twoway'), undefined, 'nos', tkq('el_twoway'), [['c_lightpt', P('light_point')]], 'el_twoway'),
    el(tkName('el_fan'), undefined, 'nos', tkq('el_fan'), [['c_lightpt', P('light_point')]], 'el_fan'),
    el(tkName('el_ext'), undefined, 'nos', tkq('el_ext'), [['c_lightpt', P('light_point')], ['c_run', P('elec_ext')]], 'el_ext'),
    el(tkName('el_plug'), undefined, 'nos', tkq('el_plug'), [['c_socket', P('socket13')]], 'el_plug'),
    el(tkName('el_15a'), undefined, 'nos', tkq('el_15a'), [['c_socket', P('socket15')]], 'el_15a'),
    el('', 'w_switches', 'nos', qd('el_switches'), [['c_switch', P('switch_plate')]]),
    el(tkName('el_bell'), undefined, 'nos', tkq('el_bell'), [['c_lv', P('elec_lv')]], 'el_bell'),
    el(tkName('el_net'), undefined, 'nos', tkq('el_net'), [['c_lv', P('elec_lv')]], 'el_net'),
    el(tkName('el_cam'), undefined, 'nos', tkq('el_cam'), [['c_lv', P('elec_lv')]], 'el_cam'),
    el(tkName('el_db'), undefined, 'nos', tkq('el_db'), [['c_db', P('elec_db')]], 'el_db'),
    el(tkName('el_subdb'), undefined, 'nos', tkq('el_subdb'), [['c_db', P('elec_subdb')]], 'el_subdb'),
    el(tkName('el_main'), undefined, 'm', tkq('el_main'), [['c_cable', P('cable_main')]], 'el_main'),
    el(tkName('el_earth'), undefined, 'nos', tkq('el_earth'), [], 'el_earth'),
    el(tkName('el_sunk'), undefined, 'nos', tkq('el_sunk'), [], 'el_sunk'),
    el(tkName('el_switch'), undefined, 'nos', tkq('el_switch'), [], 'el_switch'),
    el('', 'w_el_fit', 'nos', tkq('el_light', 'el_twoway', 'el_ext'), [], 'el_fit'),
    el('', 'w_el_conduit', 'sqft', slabArea, [], 'el_conduit'),
  );
  const out = { groups: [] as WorkGroup[], mat: 0, lab: 0 }, byG: Record<string, WorkGroup> = {};
  defs.forEach(df => {
    const qs = ws.stages.map(df.q), qty = qs.reduce((a, b) => a + b, 0);
    if (!(qty > 0)) return;
    const matU = df.comps.reduce((a, c) => a + c[1], 0);
    let lab = 0; ws.stages.forEach((sg, i) => { lab += qs[i] * df.labU * (df.flat ? 1 : 1 + num(sg.uplift) / 100); });
    const it: WorkItem = { name: df.name, nameKey: df.nameKey, unit: df.unit, qs, qty, comps: df.comps, matU, labBase: df.labU, labU: lab / qty, mat: matU * qty, lab };
    let g = byG[df.g]; if (!g) { g = byG[df.g] = { id: df.g, items: [], mat: 0, lab: 0 }; out.groups.push(g); }
    g.items.push(it); g.mat += it.mat; g.lab += it.lab; out.mat += it.mat; out.lab += it.lab;
  });
  return out;
}

/* ---------- bathrooms: what each one costs ---------- */
export type BathroomCost = { b: Bathroom; stageName: string; fittings: number; plumbing: number; wallTile: number; floorTile: number; heater: number; mat: number; lab: number };
/**
 * Prices each bathroom from the worksheet's prices and rates: its fittings, its share of pipes and plumbing labour,
 * wall and floor tiles with bedding, grout and laying, and the water heater point (15 A socket, 32 m of 4 mm² wire,
 * 16 m of 2.5 mm² earth, conduit and box, fixing). These costs are also in the stage tables; this splits them by bathroom.
 */
export function bathroomCosts(ws: Worksheet, stageName: (sg: Stage) => string = sg => sg.id): BathroomCost[] {
  const w = 1 + num(ws.mix.waste) / 100, P = (k: string) => price(ws, k), grout = 0.003 * w * P('cement'), mT = tilebedParts(ws);
  const bed = (mT.cem * P('cement') + mT.snd * P('sand')) * w;
  return (ws.bathrooms || []).map(b => {
    const sg = ws.stages.find(x => x.id === b.stage), up = 1 + num(sg?.uplift) / 100;
    const fittings = Object.entries(b.fittings || {}).reduce((a, [k, n]) => a + num(n) * P(k), 0);
    const wallMat = num(b.wallTile) * (1.05 * P('tile_wall') + grout), wallLab = num(b.wallTile) * rate(ws, 'tile_wall_l') * up;
    const floorMat = num(b.floorTile) * (1.05 * P('tile_floor') + bed + grout), floorLab = num(b.floorTile) * rate(ws, 'tile_floor_l') * up;
    const heatMat = b.heater ? P('socket15') + 0.352 * P('wire4') + 0.176 * P('wire25') + P('conduit_pt') : 0, heatLab = b.heater ? rate(ws, 'el_15a') : 0;
    const plumbLab = num(b.labour) * up;
    const mat = fittings + num(b.pipes) + wallMat + floorMat + heatMat, lab = plumbLab + wallLab + floorLab + heatLab;
    return { b, stageName: sg ? stageName(sg) : b.stage, fittings, plumbing: num(b.pipes) + plumbLab, wallTile: wallMat + wallLab, floorTile: floorMat + floorLab, heater: heatMat + heatLab, mat, lab };
  });
}
