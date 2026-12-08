import { clone, num } from './calc.ts';
import { DEFAULT_MATERIALS, DEFAULT_MIXES, DEFAULT_RATES } from './defaults.ts';
import type { BoundaryInput, BuildingModel, ElementType, MasterData, Stage } from './types.ts';

/**
 * A new boundary wall starts from the one this app was first used for: a rubble base 18″ × 12″ with a 12″ × 3′
 * upper part, a 4″ block wall 5′-6″ high on it, 6″ × 4″ columns 9′ high and a 6″ × 4″ coping lintel, each with
 * two 10 mm bars. Length, openings and earthwork are left for the user.
 */
export const DEFAULT_BOUNDARY: BoundaryInput = {
  length: 50, baseW: 18, baseD: 12, upperW: 12, upperH: 36, blockH: 66, openings: 0, extraWall: 0,
  cols: 7, colB: 6, colD: 4, colH: 9, linB: 6, linD: 4, bar: 10, bars: 2, linkCol: 6, linkLin: 9,
  excav: 0, backfill: 50, plaster: 0,
};

/**
 * The wall measured for the first BOQ: 48′ straight plus a 4′-8″ angled end, a 3′ gate and a 3′-6″ bin space
 * with no blockwork, three 4″ returns about 3′ × 5′-6″ and a panel over the bin door, eight columns, foundation
 * already dug.
 */
export const SAMPLE_BOUNDARY: BoundaryInput = {
  ...DEFAULT_BOUNDARY, length: 52 + 8 / 12, openings: 6.5, extraWall: 54.5, cols: 8, excav: 0, backfill: 53,
};

/** Measured quantities that follow from a boundary wall's sizes. */
export function boundaryFigures(b: BoundaryInput) {
  const L = num(b.length);
  const rubble = L * (num(b.baseW) * num(b.baseD) + num(b.upperW) * num(b.upperH)) / 144;
  const blockLen = Math.max(0, L - num(b.openings) - num(b.cols) * num(b.colB) / 12);
  const wall = blockLen * num(b.blockH) / 12 + num(b.extraWall);
  return { rubble: round2(rubble), blockLen: round2(blockLen), wall: round2(wall), colFt: round2(num(b.cols) * num(b.colH)), lintelFt: round2(L) };
}
const round2 = (x: number) => Math.round(x * 100) / 100;

function boundaryElements(b: BoundaryInput): ElementType[] {
  const main = [{ dia: num(b.bar) || 10, n: num(b.bars) || 2 }];
  return [
    { id: 'bcol', kind: 'column', name: `Boundary wall columns ${num(b.colB)}″×${num(b.colD)}″`, b: num(b.colB), d: num(b.colD), main: clone(main), links: { dia: 6, spacing: num(b.linkCol) || 6 }, rateKey: 'col_small' },
    { id: 'blin', kind: 'lintel', name: `Coping lintel ${num(b.linB)}″×${num(b.linD)}″`, b: num(b.linB), d: num(b.linD), main: clone(main), links: { dia: 6, spacing: num(b.linkLin) || 9 }, rateKey: 'lintel_small' },
  ];
}

const stage = (id: string, kind: Stage['kind'], en: string, si: string): Stage => ({ id, kind, name: { en, si }, uplift: 0, area: 0, qty: {}, tk: {}, mat: [], lab: [] });

/** Puts a boundary wall's measurements into its stages. Rows already priced in a worksheet are kept; their quantities follow. */
export function fillBoundary(model: BuildingModel, b: BoundaryInput): BuildingModel {
  const f = boundaryFigures(b), set = (o: Record<string, number>, k: string, v: number) => { if (v > 0) o[k] = v; else delete o[k]; };
  model.boundary = clone(b);
  const els = boundaryElements(b);
  els.forEach(e => { const i = model.elements.findIndex(x => x.id === e.id); if (i >= 0) model.elements[i] = e; else model.elements.push(e); });
  const fd = model.stages.find(s => s.id === 'foundation'), wl = model.stages.find(s => s.id === 'wall');
  if (fd) { set(fd.tk, 'rubble', f.rubble); set(fd.tk, 'excav', num(b.excav)); set(fd.tk, 'backfill', num(b.backfill)); }
  if (wl) { set(wl.qty, 'bcol', f.colFt); set(wl.qty, 'blin', f.lintelFt); set(wl.tk, 'wall', f.wall); set(wl.tk, 'pl_ext', num(b.plaster)); }
  return model;
}

/** A new boundary wall model: a foundation stage (rubble base, earthwork) and a wall stage (columns, blocks, lintel). */
export function boundaryModel(b: BoundaryInput = DEFAULT_BOUNDARY): BuildingModel {
  const model: BuildingModel = {
    kind: 'boundary', floors: 0, elements: [], seq: 0,
    stages: [
      stage('foundation', 'foundation', 'Foundation and rubble base', 'අත්තිවාරම සහ ගල් බැම්ම'),
      stage('wall', 'wall', 'Columns, block wall and lintel', 'කණු, block බැම්ම සහ lintel'),
    ],
    mixes: { struct: [1, 2, 4], mortar: [1, 6], rubble: [1, 5] },
    wallUnit: 'c4',
  };
  return fillBoundary(model, b);
}

/** Adds what newer versions of the app expect and older saved master data lacks: materials, labour rates and mixes. */
export function upgradeMaster(master: MasterData): boolean {
  let changed = false;
  DEFAULT_MATERIALS.forEach(d => { if (!master.materials.some(x => x.key === d.key)) { master.materials.push(clone(d)); changed = true; } });
  master.rateCards.forEach(card => DEFAULT_RATES.forEach(d => { if (!card.rates.some(x => x.key === d.key)) { card.rates.push(clone(d)); changed = true; } }));
  if (!master.mixes.rubble) { master.mixes.rubble = clone(DEFAULT_MIXES.rubble!); changed = true; }
  return changed;
}
