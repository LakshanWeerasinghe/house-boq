import { describe, expect, it } from 'vitest';
import { bathroomCosts, rowAmount, clone, compareMasters, pushPrices, isMasterData, setMasterBarLength, removeRow, restoreRow, unremove, SAMPLE_BOUNDARY, boundaryFigures, boundaryModel, fillBoundary, upgradeMaster, adoptMasterWalls, applyMaster, applyProposal, barLength, perSqft, wallType, createWorksheet, defaultMaster, derive, diffMaster, elementRecipe, ensureRows, estimateStage, modelOf, newModel, rowQty, sampleWorksheet, setWorksheetBarLength, totals, workCosts, type Proposal } from '../src/index.ts';
import { legacyHouse } from '../src/sample/index.ts';

describe('sample house (the original estimate)', () => {
  const ws = sampleWorksheet();
  it('keeps the original totals', () => {
    const T = totals(ws);
    expect(Math.round(T.sub)).toBe(25541610);
    expect(Math.round(T.grand)).toBe(28095770);
    expect(T.area).toBe(3315);
  });
  it('calculates every linked row to the quantity that was typed in the original', () => {
    const bad: string[] = [];
    ws.stages.forEach((sg, i) => {
      const d = derive(ws, sg), old = (legacyHouse as any).stages[i];
      (['mat', 'lab'] as const).forEach(list => sg[list].forEach((r, j) => {
        if (r.auto && rowQty(r, d) !== old[list][j].qty) bad.push(`${sg.id} ${r.name.en}: ${rowQty(r, d)} != ${old[list][j].qty}`);
      }));
    });
    expect(bad).toEqual([]);
  });
  it('needs no extra rows', () => { expect(ensureRows(sampleWorksheet())).toBe(0); });
  it('element recipes follow from the section sizes', () => {
    const el = (id: string) => ws.elements.find(e => e.id === id)!;
    expect(elementRecipe(el('col')).conc).toBe(0.5625);
    expect(elementRecipe(el('beam_b')).conc).toBe(0.625);
    expect(elementRecipe(el('slab5')).steel[10]).toBe(1);
  });
  it('work costs: slab 5 inch', () => {
    const W = workCosts(ws, k => k, 'wall');
    const slab = W.groups[0].items.find(i => i.name === 'Slab 5″')!;
    expect(slab.matU + slab.labU).toBeCloseTo(1228.51, 1);
    const other = W.groups.filter(g => g.id !== 'electrical').reduce((a, g) => a + g.mat + g.lab, 0);
    expect(Math.round(other)).toBe(14622822);
  });
  it('a bigger slab moves cement, steel, shuttering and labour', () => {
    const w2 = sampleWorksheet(), before = totals(w2), g = w2.stages[1];
    const d0 = derive(w2, g); g.qty.slab5 = 1000; const d1 = derive(w2, g);
    expect(d0.q.cement).toBe(305); expect(d1.q.cement).toBe(313);
    expect(d0.q.t10).toBe(163); expect(d1.q.t10).toBe(173);
    expect(Math.round(totals(w2).grand - before.grand)).toBe(100898);
  });
});

describe('new projects', () => {
  const master = defaultMaster();
  it('builds 1 to 4 floors', () => {
    expect(newModel(1).stages.map(s => s.id)).toEqual(['foundation', 'f1', 'roof']);
    expect(newModel(4).stages.map(s => s.id)).toEqual(['foundation', 'f1', 'f2', 'f3', 'f4', 'roof']);
    expect(newModel(9).floors).toBe(4);
  });
  it('estimates a two-floor house from floor areas and prices it', () => {
    const m = newModel(2, master);
    estimateStage(m, 'foundation', { area: 1000 });
    estimateStage(m, 'f1', { area: 1000, toilets: 1, kitchens: 1 });
    estimateStage(m, 'f2', { area: 900, toilets: 2 });
    estimateStage(m, 'roof', { area: 900 });
    const ws = createWorksheet(m, master), T = totals(ws);
    expect(ws.stages[0].lab.some(r => r.auto === 'lab:footing')).toBe(true);
    expect(ws.stages[1].mat.some(r => r.key === 'cement')).toBe(true);
    expect(T.grand).toBeGreaterThan(8e6); expect(T.grand).toBeLessThan(25e6);
    expect(T.psf).toBeGreaterThan(4000); expect(T.psf).toBeLessThan(13000);
    expect(modelOf(ws).stages.length).toBe(4);
    // rubble masonry under the plinth beams: 240 ft of plinth beam × 2 cft, with stone, mortar and labour rows
    expect(m.stages[0].tk.rubble).toBe(480);
    expect(ws.stages[0].mat.some(r => r.auto === 'rubble_stone')).toBe(true);
    expect(ws.stages[0].lab.some(r => r.auto === 'rubble')).toBe(true);
  });
  it('master data changes reach a worksheet only on request', () => {
    const ws = createWorksheet(newModel(1, master), master), m2 = defaultMaster();
    m2.materials.find(x => x.key === 'cement')!.price = 2800;
    const diff = diffMaster(ws, m2);
    expect(diff).toEqual([{ kind: 'material', key: 'cement', name: m2.materials[0].name, from: 2500, to: 2800 }]);
    expect(applyMaster(ws, m2).materials[0].price).toBe(2800);
    expect(ws.materials[0].price).toBe(2500);
  });
  it('takes an agent proposal, leaving out what the reviewer rejected', () => {
    const p: Proposal = {
      summary: 'test', floors: 1, assumptions: [], missing: [],
      elements: [{ id: 'c1', kind: 'column', name: 'C1 12×12', b: 12, d: 12, main: [{ dia: 16, n: 4 }], links: { dia: 8, spacing: 6 } }, { id: 's1', kind: 'slab', name: 'Slab 6″', b: 0, d: 6, kgPerSqft: 1.2 }, { id: 'pb', kind: 'beam', name: 'Plinth beam', b: 9, d: 12 }, { id: 'b1', kind: 'beam', name: 'Beam', b: 9, d: 12 }],
      stages: [{ id: 'foundation', elements: [{ id: 'pb', qty: 100 }], values: [] }, { id: 'f1', area: 800, elements: [{ id: 'c1', qty: 120 }, { id: 's1', qty: 800 }, { id: 'b1', qty: 90 }], values: [{ key: 'wall', value: 1200 }, { key: 'doors', value: 5 }, { key: 'nonsense', value: 3 }] }],
    };
    const m = applyProposal(newModel(2, master), p, master, { 'f1:doors': true });
    expect(m.floors).toBe(1);
    expect(m.elements.map(e => e.id)).toEqual(['c1', 's1', 'pb', 'b1']);
    expect(m.elements.find(e => e.id === 'pb')!.deduct).toBe(0);
    expect(m.elements.find(e => e.id === 'b1')!.deduct).toBe(6);
    expect(m.elements[0].rateKey).toBe('col11');
    const f1 = m.stages.find(s => s.id === 'f1')!;
    expect(f1.qty).toEqual({ c1: 120, s1: 800, b1: 90 }); expect(f1.tk).toEqual({ wall: 1200 }); expect(f1.area).toBe(800);
    expect(totals(createWorksheet(m, master)).grand).toBeGreaterThan(1e6);
  });
});

describe('steel bar length', () => {
  it('new master data uses 6 m bars; older data without a length means 12 m', () => {
    expect(barLength(defaultMaster().mixes)).toBe(6);
    expect(defaultMaster().materials.find(m => m.key === 't10')).toMatchObject({ price: 1110, name: { en: 'Steel T10 (6m bar)' } });
    expect(barLength(sampleWorksheet().mix)).toBe(12);
    // bar sizes the original had no price for take the default, as a 12 m price
    expect(sampleWorksheet().materials.find(m => m.key === 't25')).toMatchObject({ price: 13870, name: { en: 'Steel T25 (12m bar)' } });
  });
  it('switching to 6 m doubles bar counts, halves bar prices and keeps the steel cost', () => {
    const ws = sampleWorksheet(); setWorksheetBarLength(ws, 6);
    const q = derive(ws, ws.stages[1]).q;
    expect(q.t10).toBe(325); expect(q.t8).toBe(30); expect(q.t16).toBe(55);
    expect(ws.materials.find(m => m.key === 't10')!.price).toBe(1110);
    expect(ws.stages.flatMap(s => s.mat).filter(r => r.key === 't10').every(r => r.name.en.includes('6m') && r.name.si!.includes('6m'))).toBe(true);
    // whole 6 m bars waste less than whole 12 m bars, so the total drops a little
    expect(Math.round(totals(ws).grand)).toBe(28065982);
    expect(Math.round(workCosts(ws, k => k, 'w').mat)).toBe(Math.round(workCosts(sampleWorksheet(), k => k, 'w').mat));
  });
  it('switching back restores the 12 m figures', () => {
    const ws = sampleWorksheet(); setWorksheetBarLength(ws, 6); setWorksheetBarLength(ws, 12);
    expect(Math.round(totals(ws).grand)).toBe(28095770);
    expect(ws.materials.find(m => m.key === 't10')).toMatchObject({ price: 2220, name: { en: 'Steel T10 (12m bar)' } });
  });
  it('converts typed bar counts', () => {
    const ws = sampleWorksheet(); const r = ws.stages.flatMap(s => s.mat).find(x => x.key === 't10')!;
    r.manual = true; r.qty = 163; setWorksheetBarLength(ws, 6); expect(r.qty).toBe(326);
    setWorksheetBarLength(ws, 12); expect(r.qty).toBe(163);
  });
  it('master data diff lists the bar length and applying it converts the worksheet', () => {
    const ws = sampleWorksheet(), master = defaultMaster();
    expect(diffMaster(ws, master).find(d => d.key === 'barLen')).toMatchObject({ from: '12 m', to: '6 m' });
    const out = applyMaster(ws, master);
    expect(barLength(out.mix)).toBe(6);
    expect(out.materials.find(m => m.key === 't10')).toMatchObject({ price: 1110, name: { en: 'Steel T10 (6m bar)' } });
  });
});

describe('default brick wall', () => {
  it('is one 7½″ × 4″ × 2″ brick thick at Rs. 26 a brick', () => {
    const m = defaultMaster(), b = m.wallUnits[0];
    expect(b).toMatchObject({ id: 'b4', l: 7.5, h: 2, f: 1, price: 26 });
    expect(perSqft(b)).toBeCloseTo(7.2, 6);
    expect(createWorksheet(newModel(2, m), m).wall.sel).toBe('b4');
  });
  it('the sample house takes it when added to a profile', () => {
    const ws = sampleWorksheet(), m = defaultMaster(); setWorksheetBarLength(ws, 6); adoptMasterWalls(ws, m);
    expect(wallType(ws).id).toBe('b4');
    // 1,719 sqft × 7.2 bricks × 5% wastage, to the next 100
    expect(derive(ws, ws.stages[1]).q.brick).toBe(13000);
    expect(ws.stages.flatMap(s => s.lab).filter(r => r.lkey === 'wall').every(r => r.name.en === 'Wall building')).toBe(true);
    expect(Math.round(totals(ws).grand)).toBe(27408402);
  });
});

describe('boundary wall', () => {
  const priced = () => { const m = defaultMaster(); const ws = createWorksheet(boundaryModel(SAMPLE_BOUNDARY), m); return ws; };
  it('measures the first wall as the BOQ did', () => {
    expect(boundaryFigures(SAMPLE_BOUNDARY)).toEqual({ rubble: 237, blockLen: 42.17, wall: 286.42, colFt: 72, lintelFt: 52.67 });
  });
  it('uses 1:2:4 concrete, 1:6 block mortar and the 4″ block', () => {
    const ws = priced();
    expect(ws.mix.struct).toEqual([1, 2, 4]); expect(ws.mix.mortar).toEqual([1, 6]); expect(ws.wall.sel).toBe('c4');
  });
  it('prices labour at the Ruff Constructions rates of the first BOQ', () => {
    const ws = priced(), lab: Record<string, [number, number]> = {};
    ws.stages.forEach(sg => { const d = derive(ws, sg); sg.lab.forEach(r => { lab[r.lkey!] = [rowQty(r, d), Math.round(rowQty(r, d) * (r.lkey === 'wall' ? 70 : ws.rates.find(x => x.key === r.lkey)!.rate))]; }); });
    expect(lab).toEqual({ rubble_l: [237, 28440], backfill: [53, 4505], col_small: [72, 19080], lintel_small: [52.67, 13958], wall: [322, 22540] });
    expect(Math.round(totals(ws).lab)).toBe(88523);
  });
  it('works out the materials', () => {
    const ws = priced(), q = (id: string) => derive(ws, ws.stages.find(s => s.id === id)!).q;
    expect(q('foundation')).toMatchObject({ cement: 14, sand: 90, rubble_stone: 3.25 });
    expect(q('wall')).toMatchObject({ cement: 6, sand: 25, metal: 20, brick: 340, t10: 15, r6: 25, wire: 1 });
    expect(Math.round(totals(ws).grand)).toBe(322875);
    expect(Math.round(totals(ws).pft)).toBe(6131);
  });
  it('refills its quantities when a size changes and keeps rows', () => {
    const ws = priced(), rows = ws.stages[1].mat.length;
    fillBoundary(ws, { ...SAMPLE_BOUNDARY, length: 60 });
    expect(ws.stages[1].qty.blin).toBe(60); expect(ws.stages[1].mat.length).toBe(rows);
  });
  it('older master data gets the new materials, rates and mix', () => {
    const m = defaultMaster(); m.materials = m.materials.filter(x => x.key !== 'rubble'); m.rateCards[0].rates = m.rateCards[0].rates.filter(x => x.key !== 'rubble_l'); delete m.mixes.rubble;
    expect(upgradeMaster(m)).toBe(true); expect(upgradeMaster(m)).toBe(false);
    expect(m.materials.some(x => x.key === 'rubble')).toBe(true); expect(m.mixes.rubble).toEqual([1, 5]);
  });
});

describe('deleting rows', () => {
  it('a deleted calculated row stays deleted, and can be put back', () => {
    const ws = sampleWorksheet(), sg = ws.stages[1], r6 = sg.mat.find(r => r.auto === 'r6')!, before = totals(ws).grand;
    const gone = removeRow(sg, 'mat', r6.id)!;
    expect(ensureRows(ws)).toBe(0);
    expect(sg.mat.some(r => r.auto === 'r6')).toBe(false);
    expect(totals(ws).grand).toBeLessThan(before);
    restoreRow(sg, 'mat', gone.row, gone.at);
    expect(sg.removed).toBeUndefined(); expect(Math.round(totals(ws).grand)).toBe(Math.round(before));
    removeRow(sg, 'mat', r6.id); unremove(sg, 'mat:r6|r6');
    expect(ensureRows(ws)).toBe(1); expect(sg.mat.some(r => r.auto === 'r6')).toBe(true);
  });
  it('a typed row is simply deleted', () => {
    const ws = sampleWorksheet(), sg = ws.stages[1]; sg.mat.push({ id: 'x1', name: { en: 'Nails' }, qty: 1, unit: 'kg', rate: 250, cat: 'core' });
    removeRow(sg, 'mat', 'x1'); expect(sg.mat.some(r => r.id === 'x1')).toBe(false); expect(sg.removed).toBeUndefined();
  });
});

describe('admin: standard master data', () => {
  it('a profile that matches the standard has no differences', () => {
    expect(compareMasters(defaultMaster(), defaultMaster())).toEqual([]);
  });
  it('a 12 m profile is compared in 12 m prices, so bar length alone changes no price', () => {
    const cur = defaultMaster(); setMasterBarLength(cur, 12);
    const d = compareMasters(cur, defaultMaster());
    expect(d.filter(x => !x.replaceOnly)).toEqual([]);
    expect(d.map(x => x.key)).toEqual(['barLen']);
  });
  it('update prices takes prices and new items, keeps the profile\'s own items, mixes and contingency', () => {
    const std = defaultMaster(), cur = defaultMaster();
    std.materials.find(x => x.key === 'cement')!.price = 2650;
    std.rateCards[0].rates[0].rate = 999;
    std.rateCards.push({ id: 'elec', name: 'Electrician', rates: [] });
    cur.materials.push({ key: 'mine', name: { en: 'Mine' }, unit: 'nos', price: 5, cat: 'core' });
    cur.materials = cur.materials.filter(x => x.key !== 'rubble');
    cur.contingency = 5; cur.mixes.mortar = [1, 4];
    const d = compareMasters(cur, std);
    expect(d.filter(x => !x.replaceOnly).map(x => x.kind + ':' + x.key).sort()).toEqual(['card:elec', 'material:cement', 'new:rubble', 'rate:' + std.rateCards[0].rates[0].key].sort());
    const out = pushPrices(cur, std);
    expect(out.materials.find(x => x.key === 'cement')!.price).toBe(2650);
    expect(out.materials.some(x => x.key === 'mine')).toBe(true);
    expect(out.materials.some(x => x.key === 'rubble')).toBe(true);
    expect(out.rateCards.length).toBe(2);
    expect(out.contingency).toBe(5); expect(out.mixes.mortar).toEqual([1, 4]);
    expect(compareMasters(out, std).filter(x => !x.replaceOnly)).toEqual([]);
    expect(cur.materials.find(x => x.key === 'cement')!.price).not.toBe(2650); // the input is not changed
  });
  it('update prices on a 12 m profile keeps 12 m prices', () => {
    const std = defaultMaster(), cur = defaultMaster(); setMasterBarLength(cur, 12);
    const out = pushPrices(cur, std);
    expect(barLength(out.mixes)).toBe(12);
    expect(out.materials.find(x => x.key === 't10')!.price).toBe(std.materials.find(x => x.key === 't10')!.price * 2);
  });
  it('recognises master data files', () => {
    expect(isMasterData(defaultMaster())).toBe(true);
    expect(isMasterData({ materials: [] })).toBe(false);
    expect(isMasterData(null)).toBe(false);
  });
});

describe('electrical', () => {
  const ground = { el_light: 36, el_twoway: 7, el_fan: 2, el_plug: 35, el_15a: 4, el_ext: 16, el_bell: 1, el_net: 1, el_cam: 7, el_sunk: 62, el_switch: 62, el_db: 1, el_subdb: 1, el_main: 20 };
  const priced = () => { const m = defaultMaster(), ws = createWorksheet(newModel(1, m), m); Object.assign(ws.stages[1].tk, ground); ensureRows(ws); return ws; };
  it('works out wire coils, sockets, switches and light points from the points', () => {
    const ws = priced(), q = derive(ws, ws.stages[1]).q;
    // 1.5 mm²: 45 points × 13 + 7 two-way × 16 + 5 circuits × 30 + 16 outdoor × 24 + 2 circuits × 30 = 1,291 m → 1,420 m → 15 coils
    expect(q.wire15).toBe(15);
    expect(q.wire25).toBe(10);   // 35 × 18 + 4 × 36 + 4 × 16 = 838 m → 922 m
    expect(q.wire4).toBe(2);     // 4 × 32 = 128 m → 141 m
    expect(q.el_switches).toBe(23); expect(q.el_lightpts).toBe(61); expect(q.el_lv).toBe(9); expect(q.el_conduits).toBe(109);
    const keys = ws.stages[1].mat.map(r => r.key);
    ['wire15', 'wire25', 'wire4', 'conduit_pt', 'socket13', 'socket15', 'switch_plate', 'light_point', 'elec_ext', 'elec_lv', 'elec_db', 'elec_subdb', 'cable_main'].forEach(k => expect(keys).toContain(k));
  });
  it('work costs lists wire, sockets, switches and light points separately, matching the stage rows', () => {
    const ws = priced(), W = workCosts(ws, k => k, 'Walls'), g = W.groups.find(x => x.id === 'electrical')!;
    expect(g.items.find(i => i.nameKey === 'w_wire15')!.qty).toBe(15);
    expect(g.items.find(i => i.name === 'el_plug')!.matU).toBe(1500);
    const sg = ws.stages[1], d = derive(ws, sg);
    const rows = (['mat', 'lab'] as const).reduce((a, l) => a + sg[l].filter(r => r.cat === 'elec' && r.key !== 'light_fit' && r.lkey !== 'el_fit' && r.auto !== 'conduit').reduce((b, r) => b + rowAmount(ws, sg, l, r, d), 0), 0);
    const items = g.items.filter(i => i.nameKey !== 'w_el_fit' && i.nameKey !== 'w_el_conduit').reduce((a, i) => a + i.mat + i.lab, 0);
    expect(Math.round(items)).toBe(Math.round(rows));
  });
  it('prices each bathroom', () => {
    const ws = priced(); ws.bathrooms = [{ id: 'b1', name: 'Toilet', stage: ws.stages[1].id, fittings: { commode: 1, basin: 1 }, wallTile: 100, floorTile: 25, heater: true, pipes: 50000, labour: 30000 }];
    const [c] = bathroomCosts(ws), P = (k: string) => ws.materials.find(x => x.key === k)!.price;
    expect(c.fittings).toBe(P('commode') + P('basin'));
    expect(c.plumbing).toBe(80000);
    expect(c.heater).toBeGreaterThan(P('socket15'));
    expect(Math.round(c.mat + c.lab)).toBe(Math.round(c.fittings + c.plumbing + c.wallTile + c.floorTile + c.heater));
  });
  it('leaves the sample estimate unchanged', () => { expect(Math.round(totals(sampleWorksheet()).grand)).toBe(28095770); });
});
