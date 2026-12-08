import { barLength, clone, num } from './calc.ts';
import { setMasterBarLength } from './model.ts';
import type { L, MasterData } from './types.ts';

/**
 * Admin: the standard master data every profile starts from, compared with and pushed to a profile's own.
 *
 * "Update prices" keeps a profile's own items, bar length, mixes and contingency. It takes the standard's prices
 * and rates for the items both have, and adds the items the profile lacks. "Replace" makes the profile's master
 * data a copy of the standard.
 */

export type StandardDiff = {
  kind: 'material' | 'rate' | 'wall' | 'wallLab' | 'new' | 'card' | 'element' | 'mix' | 'cont';
  key: string; name: L;
  /** the rate card a labour rate belongs to */
  card?: string;
  from: number | string; to: number | string;
  /** true when only "Replace" changes it, not "Update prices" */
  replaceOnly?: boolean;
};

/** The standard, priced in the bar length this profile buys, so a 6 m and a 12 m price are not taken as a change. */
function inBarLength(std: MasterData, len: number): MasterData {
  const s = clone(std); setMasterBarLength(s, len); return s;
}

/** What "Update prices" (and, marked replaceOnly, "Replace") would change in a profile's master data. */
export function compareMasters(cur: MasterData, std: MasterData): StandardDiff[] {
  const out: StandardDiff[] = [], s = inBarLength(std, barLength(cur.mixes));
  s.materials.forEach(m => {
    const c = cur.materials.find(x => x.key === m.key);
    if (!c) out.push({ kind: 'new', key: m.key, name: m.name, from: '', to: m.price });
    else if (num(c.price) !== num(m.price)) out.push({ kind: 'material', key: m.key, name: m.name, from: c.price, to: m.price });
  });
  s.rateCards.forEach(card => {
    const cc = cur.rateCards.find(x => x.id === card.id);
    if (!cc) { out.push({ kind: 'card', key: card.id, name: { en: card.name }, from: '', to: card.rates.length }); return; }
    card.rates.forEach(r => {
      const c = cc.rates.find(x => x.key === r.key);
      if (!c) out.push({ kind: 'new', key: r.key, name: r.name, card: card.name, from: '', to: r.rate });
      else if (num(c.rate) !== num(r.rate)) out.push({ kind: 'rate', key: r.key, name: r.name, card: card.name, from: c.rate, to: r.rate });
    });
  });
  s.wallUnits.forEach(w => {
    const c = cur.wallUnits.find(x => x.id === w.id);
    if (!c) { out.push({ kind: 'new', key: w.id, name: w.name, from: '', to: w.price }); return; }
    if (num(c.price) !== num(w.price)) out.push({ kind: 'wall', key: w.id, name: w.name, from: c.price, to: w.price });
    if (num(c.lab) !== num(w.lab)) out.push({ kind: 'wallLab', key: w.id, name: w.name, from: c.lab, to: w.lab });
  });
  s.elementPresets.forEach(e => { if (!cur.elementPresets.some(x => x.id === e.id)) out.push({ kind: 'element', key: e.id, name: { en: e.name }, from: '', to: e.name }); });
  // only "Replace" changes these
  if (barLength(cur.mixes) !== barLength(std.mixes)) out.push({ kind: 'mix', key: 'barLen', name: { en: 'Steel bar length', si: 'යකඩ කූරක දිග' }, from: barLength(cur.mixes) + ' m', to: barLength(std.mixes) + ' m', replaceOnly: true });
  (Object.keys(std.mixes) as (keyof MasterData['mixes'])[]).forEach(k => {
    if (k === 'barLen') return;
    const a = [].concat((cur.mixes[k] ?? '') as never).join(':'), b = [].concat(std.mixes[k] as never).join(':');
    if (a !== b) out.push({ kind: 'mix', key: k, name: { en: k }, from: a, to: b, replaceOnly: true });
  });
  if (num(cur.contingency) !== num(std.contingency)) out.push({ kind: 'cont', key: 'contingency', name: { en: 'Contingency %', si: 'අනපේක්ෂිත වියදම් %' }, from: cur.contingency, to: std.contingency, replaceOnly: true });
  return out;
}

/** "Update prices": the standard's prices and rates into a profile's master data, adding what it lacks. Returns a new copy. */
export function pushPrices(cur: MasterData, std: MasterData): MasterData {
  const out = clone(cur), s = inBarLength(std, barLength(cur.mixes));
  s.materials.forEach(m => { const c = out.materials.find(x => x.key === m.key); if (c) c.price = m.price; else out.materials.push(clone(m)); });
  s.rateCards.forEach(card => {
    const cc = out.rateCards.find(x => x.id === card.id);
    if (!cc) { out.rateCards.push(clone(card)); return; }
    card.rates.forEach(r => { const c = cc.rates.find(x => x.key === r.key); if (c) c.rate = r.rate; else cc.rates.push(clone(r)); });
  });
  s.wallUnits.forEach(w => { const c = out.wallUnits.find(x => x.id === w.id); if (c) { c.price = w.price; c.lab = w.lab; } else out.wallUnits.push(clone(w)); });
  s.elementPresets.forEach(e => { if (!out.elementPresets.some(x => x.id === e.id)) out.elementPresets.push(clone(e)); });
  return out;
}

/** True when the object has the shape of master data, for files people import. */
export function isMasterData(x: unknown): x is MasterData {
  const m = x as MasterData;
  return !!m && Array.isArray(m.materials) && Array.isArray(m.rateCards) && m.rateCards.length > 0 && m.rateCards.every(c => Array.isArray(c?.rates))
    && Array.isArray(m.wallUnits) && !!m.mixes && typeof m.mixes === 'object' && Array.isArray(m.elementPresets);
}
