import { describe, expect, it } from 'vitest';
import { ASSISTANT_TOOLS, boundaryModel, clone, createWorksheet, defaultMaster, newModel, runTool, sampleWorksheet, toolsFor, totals, type ToolCtx, type Worksheet } from '../src/index.ts';

const master = defaultMaster();
const wsCtx = (ws: Worksheet = sampleWorksheet()): ToolCtx => ({ target: 'worksheet', model: ws, ws, master, changes: [] });
const json = (r: { text: string }) => JSON.parse(r.text);

describe('assistant tools: catalogue', () => {
  it('has unique names and valid object schemas', () => {
    const names = ASSISTANT_TOOLS.map(t => t.name);
    expect(new Set(names).size).toBe(names.length);
    ASSISTANT_TOOLS.forEach(t => { expect(t.input.type).toBe('object'); expect(t.description.length).toBeGreaterThan(10); });
  });
  it('offers worksheet-only tools on worksheets and read-only sets without writers', () => {
    expect(toolsFor('building').some(t => t.name === 'set_prices')).toBe(false);
    expect(toolsFor('worksheet').some(t => t.name === 'set_prices')).toBe(true);
    expect(toolsFor('worksheet', true).every(t => !t.write)).toBe(true);
    expect(runTool(wsCtx(), 'set_contingency', { percent: 5 }, true).isError).toBe(true);
  });
});

describe('assistant tools: worksheet', () => {
  it('reports an overview that matches totals()', () => {
    const ctx = wsCtx(), o = json(runTool(ctx, 'get_overview'));
    expect(o.totals.grand).toBe(Math.round(totals(ctx.ws!).grand));
    expect(o.stages.map((s: { id: string }) => s.id)).toEqual(ctx.ws!.stages.map(s => s.id));
  });

  it('changes a price, logs it and moves the total', () => {
    const ctx = wsCtx(), before = totals(ctx.ws!).grand;
    const r = runTool(ctx, 'set_prices', { values: { cement: 3000 } });
    expect(r.isError).toBeUndefined();
    expect(ctx.ws!.materials.find(m => m.key === 'cement')!.price).toBe(3000);
    expect(ctx.changes[0]).toMatch(/Cement.*→ Rs\. 3,000 per bag$/);
    expect(totals(ctx.ws!).grand).toBeGreaterThan(before);
  });

  it('does not log values that are already as given', () => {
    const ctx = wsCtx(), cur = ctx.ws!.materials.find(m => m.key === 'cement')!.price;
    expect(runTool(ctx, 'set_prices', { values: { cement: cur } }).text).toMatch(/Nothing changed/);
    expect(ctx.changes).toEqual([]);
  });

  it('rejects unknown keys with a message the agent can act on', () => {
    const r = runTool(wsCtx(), 'set_prices', { values: { marble: 10 } });
    expect(r.isError).toBe(true); expect(r.text).toMatch(/find_prices/);
    expect(runTool(wsCtx(), 'set_quantities', { stage: 'f1', values: { excav: 10 } }).text).toMatch(/does not belong on a floor stage/);
    expect(runTool(wsCtx(), 'get_stage', { stage: 'f9' }).text).toMatch(/Stages: foundation/);
  });

  it('adds the standard rows a new quantity needs', () => {
    const ctx = wsCtx(createWorksheet(newModel(1, master), master));
    runTool(ctx, 'set_quantities', { stage: 'f1', values: { tile_f: 800 } });
    const f1 = ctx.ws!.stages.find(s => s.id === 'f1')!;
    expect(f1.mat.some(r => r.auto === 'tk:tile_f' || r.key === 'tile_floor')).toBe(true);
    expect(totals(ctx.ws!).grand).toBeGreaterThan(0);
  });

  it('types a row quantity, then returns it to the calculation', () => {
    const ctx = wsCtx(), st = json(runTool(ctx, 'get_stage', { stage: 'f1' }));
    const calc = st.materials.find((r: { qty_from: string }) => r.qty_from === 'calculated');
    runTool(ctx, 'set_row', { stage: 'f1', list: 'mat', row: calc.row, qty: 1 });
    const row = ctx.ws!.stages.find(s => s.id === 'f1')!.mat.find(r => r.id === calc.row)!;
    expect(row.manual).toBe(true);
    runTool(ctx, 'set_row', { stage: 'f1', list: 'mat', row: calc.row, calculated: true });
    expect(row.manual).toBe(false);
  });

  it('protects shared prices unless own_rate is asked for', () => {
    const ctx = wsCtx(), f1 = ctx.ws!.stages.find(s => s.id === 'f1')!, linked = f1.mat.find(r => r.key && r.key !== 'brick')!;
    expect(runTool(ctx, 'set_row', { stage: 'f1', list: 'mat', row: linked.id, rate: 1 }).text).toMatch(/set_prices/);
    runTool(ctx, 'set_row', { stage: 'f1', list: 'mat', row: linked.id, rate: 1, own_rate: true, confirm: true });
    const row = ctx.ws!.stages.find(s => s.id === 'f1')!.mat.find(r => r.id === linked.id)!;
    expect(row.key).toBeUndefined(); expect(row.rate).toBe(1);
  });

  it('adds and removes typed rows', () => {
    const ctx = wsCtx(), before = totals(ctx.ws!).grand;
    const r = runTool(ctx, 'add_row', { stage: 'f3', list: 'mat', name: 'Gate', unit: 'nos', qty: 1, rate: 150000, cat: 'metal' });
    const id = /row (r\d+)/.exec(r.text)![1];
    expect(totals(ctx.ws!).grand).toBeCloseTo(before + 150000 * (1 + ctx.ws!.contingency / 100), 0);
    runTool(ctx, 'remove_rows', { stage: 'f3', list: 'mat', rows: [id] });
    expect(totals(ctx.ws!).grand).toBeCloseTo(before, 0);
  });

  it('changes mixes, wall unit and bar length', () => {
    const ctx = wsCtx(), other = ctx.ws!.wall.types.find(w => w.id !== ctx.ws!.wall.sel)!;
    runTool(ctx, 'set_mix', { wall_unit: other.id, struct: [1, 2, 4], bar_length: 12 });
    expect(ctx.ws!.wall.sel).toBe(other.id); expect(ctx.ws!.mix.struct).toEqual([1, 2, 4]); expect(ctx.ws!.mix.barLen).toBe(12);
    expect(runTool(ctx, 'set_mix', { struct: [1, 'x'] }).isError).toBe(true);
  });
});

describe('assistant tools: building (first draft)', () => {
  it('drafts a two-storey house from floor areas and prices it roughly', () => {
    const model = newModel(1, master), ctx: ToolCtx = { target: 'building', model, master, changes: [] };
    runTool(ctx, 'set_floors', { floors: 2 });
    runTool(ctx, 'set_stage', { stage: 'f1', area: 1200 });
    runTool(ctx, 'set_stage', { stage: 'f2', area: 1000 });
    ['foundation', 'f1', 'f2', 'roof'].forEach(stage => {
      const r = runTool(ctx, 'rough_estimate', { stage, toilets: stage === 'f1' ? 2 : stage === 'f2' ? 1 : 0, kitchens: stage === 'f1' ? 1 : 0 });
      expect(r.isError).toBeUndefined();
    });
    expect(model.stages.find(s => s.id === 'f1')!.tk.wall).toBeGreaterThan(1000);
    const o = json(runTool(ctx, 'get_overview'));
    expect(o.totals.grand).toBeGreaterThan(10_000_000);
    expect(o.priced).toMatch(/rough/);
    // building tools must not touch prices
    expect(runTool(ctx, 'set_prices', { values: { cement: 1 } }).isError).toBe(true);
    expect(ctx.changes.some(c => /uplift .* → /.test(c) && /20% → 20%/.test(c))).toBe(false);
  });

  it('sets the wall unit and mixes new worksheets start with, and skips no-op stage changes', () => {
    const model = newModel(1, master), ctx: ToolCtx = { target: 'building', model, master, changes: [] };
    const block = master.wallUnits.find(w => /block 6/i.test(w.name.en))!;
    runTool(ctx, 'set_mix', { wall_unit: block.id, mortar: [1, 6] });
    expect(model.wallUnit).toBe(block.id); expect(model.mixes?.mortar).toEqual([1, 6]);
    const ws = createWorksheet(model, master);
    expect(ws.wall.sel).toBe(block.id); expect(ws.mix.mortar).toEqual([1, 6]);
    expect(runTool(ctx, 'set_mix', { bar_length: 12 }).isError).toBe(true);
    expect(runTool(ctx, 'set_mix', { wall_unit: 'nope' }).text).toMatch(/Options: /);
    const n = ctx.changes.length, up = model.stages.find(s => s.id === 'f1')!.uplift;
    expect(runTool(ctx, 'set_stage', { stage: 'f1', uplift: up }).text).toMatch(/Nothing changed/);
    expect(ctx.changes.length).toBe(n);
  });

  it('adds element types and their quantities, and records notes', () => {
    const model = newModel(1, master), ctx: ToolCtx = { target: 'building', model, master, changes: [] };
    runTool(ctx, 'upsert_element', { id: 'b2', kind: 'beam', name: 'Beam B2 9″×18″', b: 9, d: 18, main: [{ dia: 16, n: 4 }], links: { dia: 6, spacing: 6 } });
    expect(model.elements.find(e => e.id === 'b2')!.rateKey).toBe('beam_c');
    runTool(ctx, 'set_element_quantities', { stage: 'f1', values: { b2: 120 } });
    expect(model.stages.find(s => s.id === 'f1')!.qty.b2).toBe(120);
    runTool(ctx, 'add_note', { text: 'B2 lengths from the first floor beam layout' });
    expect(model.notes).toMatch(/B2 lengths/);
    runTool(ctx, 'remove_element', { id: 'b2' });
    expect(model.stages.find(s => s.id === 'f1')!.qty.b2).toBeUndefined();
  });

  it('resizes a boundary wall', () => {
    const model = boundaryModel(), ctx: ToolCtx = { target: 'building', model, master, changes: [] };
    const before = clone(model.stages.find(s => s.id === 'wall')!.tk.wall);
    runTool(ctx, 'set_boundary', { values: { length: 120, openings: 12 } });
    expect(model.boundary!.length).toBe(120);
    expect(model.stages.find(s => s.id === 'wall')!.tk.wall).toBeGreaterThan(before);
    expect(runTool(ctx, 'set_boundary', { values: { height: 5 } }).text).toMatch(/Unknown boundary field/);
    expect(runTool(ctx, 'rough_estimate', { stage: 'wall' }).isError).toBe(true);
  });
});

describe('assistant tools: guardrails', () => {
  it('leaves the document untouched when a batch call fails part way', () => {
    const ctx = wsCtx(), before = JSON.stringify(ctx.ws);
    const r = runTool(ctx, 'set_prices', { values: { cement: 2600, marble: 10 } });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(ctx.ws)).toBe(before);
    expect(ctx.changes).toEqual([]);
  });

  it('asks for confirmation before a price moves more than 5 times, and flags it when confirmed', () => {
    const ctx = wsCtx(), sand = () => ctx.ws!.materials.find(m => m.key === 'sand')!, was = sand().price;
    const r = runTool(ctx, 'set_prices', { values: { sand: was * 100 } });   // a per-cube price typed as per cft
    expect(r.isError).toBe(true); expect(r.text).toMatch(/per cube or per cft/); expect(sand().price).toBe(was);
    runTool(ctx, 'set_prices', { values: { sand: was * 100 }, confirm: true });
    expect(sand().price).toBe(was * 100); expect(ctx.changes[0]).toMatch(/⚠ large change, confirmed/);
    expect(runTool(wsCtx(), 'set_rates', { values: { pl_int: 1 } }).text).toMatch(/% of the current figure/);
  });

  it('refuses values beyond what a house can need', () => {
    expect(runTool(wsCtx(), 'set_stage', { stage: 'f1', area: 900_000 }).text).toMatch(/above the most this app accepts/);
    expect(runTool(wsCtx(), 'set_quantities', { stage: 'f1', values: { wall: 5e6 } }).isError).toBe(true);
    expect(runTool(wsCtx(), 'upsert_element', { id: 'b9', kind: 'beam', name: 'x', b: 9, d: 9000 }).isError).toBe(true);
    expect(runTool(wsCtx(), 'set_stage', { stage: 'f2', uplift: 400 }).isError).toBe(true);
    expect(runTool(wsCtx(), 'set_quantities', { stage: 'f1', values: { wall: -5 } }).isError).toBe(true);
  });

  it('stops writing after the most changes one answer may make', () => {
    const ctx = { ...wsCtx(), maxChanges: 2 };
    runTool(ctx, 'set_quantities', { stage: 'f1', values: { wall: 1000, pl_int: 2000 } });
    const r = runTool(ctx, 'set_contingency', { percent: 7 });
    expect(r.isError).toBe(true); expect(r.text).toMatch(/most one answer may make/);
    expect(runTool(ctx, 'get_overview').isError).toBeUndefined();   // reading still works
  });
});
