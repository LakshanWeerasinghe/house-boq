import { BAR_LENGTHS, DEFAULT_MIXES, uid, DIAS, MIX_CASES, barLength, TK_DEFS, TK_GROUPS, elementRecipe, elementUnit, num, perSqft, type BuildingModel, type ElementKind, type ElementType, type Mixes, type Rate, type WallUnit } from '@house-boq/engine';
import { Fragment } from 'react';
import { nm, t } from './i18n';
import { Num, fmtq } from './lib';

export const tkName = (k: string) => { const d = TK_DEFS.find(x => x.k === k); return d ? nm(d.name) : k; };
const KINDS: ElementKind[] = ['footing', 'column', 'beam', 'slab', 'lintel'];
const UNIT_OF: Record<ElementKind, string> = { footing: 'nos', column: 'linft', beam: 'linft', slab: 'sqft', lintel: 'linft' };
const barLabel = (d: number) => (d === 6 ? 'R' : 'T') + d;
const DiaSelect = ({ value, onChange }: { value: number; onChange: (d: number) => void }) =>
  <select className="in" value={value} aria-label="Bar size" onChange={e => onChange(+e.target.value)}>{DIAS.map(d => <option key={d} value={d}>{barLabel(d)}</option>)}</select>;

/* ---------- element types ---------- */
type ElProps = { elements: ElementType[]; rates: Rate[]; onChange?: (next: ElementType[]) => void; used?: Record<string, boolean> };
export function ElementTable({ elements, rates, onChange, used = {} }: ElProps) {
  const edit = !!onChange;
  const set = (i: number, patch: Partial<ElementType>) => onChange?.(elements.map((e, j) => j === i ? { ...e, ...patch } : e));
  const steelKg = (el: ElementType) => { const s = elementRecipe(el).steel; let a = 0; for (const d in s) a += s[d]; return a; };
  const rateName = (k: string) => { const r = rates.find(x => x.key === k); return r ? nm(r.name) : k; };
  const sizeText = (el: ElementType) => el.kind === 'slab' ? `${fmtq(el.d)}″` : el.kind === 'footing' ? `${fmtq(num(el.l))}″ × ${fmtq(el.b)}″ × ${fmtq(el.d)}″` : `${fmtq(el.b)}″ × ${fmtq(el.d)}″`;
  const steelText = (el: ElementType) => el.kind === 'slab' ? Object.keys(el.kg || {}).map(d => `${barLabel(+d)} ${fmtq(num(el.kg![d]))} kg/sqft`).join(', ')
    : el.kind === 'footing' ? (el.mesh ? `${barLabel(el.mesh.dia)} @ ${fmtq(el.mesh.spacing)}″ ${t('bothWays')}` : '–')
    : [(el.main || []).map(m => `${fmtq(m.n)} ${barLabel(m.dia)}`).join(' + '), el.links ? `${barLabel(el.links.dia)} @ ${fmtq(el.links.spacing)}″` : ''].filter(Boolean).join(' · ') || '–';
  const add = () => { const id = uid('e'); onChange?.([...elements, { id, kind: 'beam', name: '', b: 9, d: 12, deduct: 5, main: [{ dia: 12, n: 4 }], links: { dia: 6, spacing: 6 }, rateKey: 'beam_a' }]); };
  const changeKind = (i: number, kind: ElementKind) => {
    const el = elements[i], base: ElementType = { id: el.id, kind, name: el.name, b: el.b || 9, d: el.d || 9, rateKey: kind === 'footing' ? 'footing' : kind === 'column' ? 'col9' : kind === 'beam' ? 'beam_a' : kind === 'slab' ? 'slab' : 'lintel' };
    if (kind === 'footing') { base.l = el.l || 48; base.b = el.kind === 'footing' ? el.b : 48; base.d = el.kind === 'footing' ? el.d : 14; base.mesh = { dia: 12, spacing: 6 }; }
    else if (kind === 'slab') { base.b = 0; base.d = el.kind === 'slab' ? el.d : 5; base.kg = { '10': 1 }; }
    else { base.main = el.main?.length ? el.main : [{ dia: 12, n: 4 }]; base.links = el.links || { dia: 6, spacing: 6 }; if (kind === 'beam') base.deduct = 5; }
    onChange?.(elements.map((e, j) => j === i ? base : e));
  };
  return <section>
    <div className="scroller"><table className="els">
      <thead><tr><th>{t('kind')}</th><th>{t('elName')}</th><th>{edit ? `${t('sizeL')} / ${t('sizeB')} / ${t('sizeD')}` : t('size')}</th><th>{t('mainBars')} / {t('links')}</th><th>{t('labRateCol')}</th><th>{t('unit')}</th><th className="r">{t('concCft')}</th><th className="r">{t('steelKg')}</th>{edit && <th />}</tr></thead>
      <tbody>{elements.map((el, i) => {
        const rc = elementRecipe(el);
        if (!edit) return <tr key={el.id}><td className="pad"><span className="tagc">{t('k_' + el.kind)}</span></td><td className="pad strong">{el.name}</td><td className="pad num">{sizeText(el)}{el.kind === 'beam' && num(el.deduct) ? <span className="subl">{t('deduct')}: {fmtq(num(el.deduct))}</span> : null}</td><td className="pad num">{steelText(el)}</td><td className="pad">{rateName(el.rateKey)}</td><td className="pad">{t('u_' + UNIT_OF[el.kind])}</td><td className="pad r num">{fmtq(rc.conc)}</td><td className="pad r num">{fmtq(steelKg(el))}</td></tr>;
        return <tr key={el.id}>
          <td className="c-kind"><select className="in" value={el.kind} aria-label={t('kind')} onChange={e => changeKind(i, e.target.value as ElementKind)}>{KINDS.map(k => <option key={k} value={k}>{t('k_' + k)}</option>)}</select></td>
          <td className="c-name"><input className="in" value={el.name} maxLength={60} aria-label={t('elName')} placeholder={t('elName')} onChange={e => set(i, { name: e.target.value })} /></td>
          <td style={{ minWidth: 230 }}><div className="bars">
            {el.kind === 'footing' && <><Num value={num(el.l)} label={t('sizeL')} onChange={v => set(i, { l: v })} /><span>×</span></>}
            {el.kind !== 'slab' && <><Num value={el.b} label={t('sizeB')} onChange={v => set(i, { b: v })} /><span>×</span></>}
            <Num value={el.d} label={el.kind === 'slab' ? t('sizeT') : t('sizeD')} onChange={v => set(i, { d: v })} /><span>″</span>
            {el.kind === 'beam' && <><span title={t('deduct')}>− slab</span><Num value={num(el.deduct)} label={t('deduct')} onChange={v => set(i, { deduct: v })} /></>}
          </div></td>
          <td className="c-bars"><div className="bars">
            {el.kind === 'slab' && Object.keys(el.kg || { '10': 0 }).slice(0, 1).map(d => <Fragment key={d}><DiaSelect value={+d} onChange={nd => set(i, { kg: { [String(nd)]: num(el.kg?.[d]) } })} /><Num value={num(el.kg?.[d])} label={t('kgSqft')} onChange={v => set(i, { kg: { [d]: v } })} /><span>kg/sqft</span></Fragment>)}
            {el.kind === 'footing' && <><DiaSelect value={el.mesh?.dia || 12} onChange={d => set(i, { mesh: { dia: d, spacing: el.mesh?.spacing || 6 } })} /><span>@</span><Num value={num(el.mesh?.spacing)} label={t('mesh')} onChange={v => set(i, { mesh: { dia: el.mesh?.dia || 12, spacing: v } })} /><span>″ {t('bothWays')}</span></>}
            {el.kind !== 'slab' && el.kind !== 'footing' && <>
              {(el.main || []).map((m, j) => <Fragment key={j}>{j > 0 && <span>+</span>}<Num value={m.n} label={t('mainBars')} onChange={v => set(i, { main: el.main!.map((x, k) => k === j ? { ...x, n: v } : x) })} /><DiaSelect value={m.dia} onChange={d => set(i, { main: el.main!.map((x, k) => k === j ? { ...x, dia: d } : x) })} /></Fragment>)}
              {(el.main || []).length < 3 ? <button type="button" className="icon" title="+" aria-label={t('mainBars') + ' +'} onClick={() => set(i, { main: [...(el.main || []), { dia: 16, n: 2 }] })}>+</button> : null}
              {(el.main || []).length > 1 ? <button type="button" className="icon" title="−" aria-label={t('mainBars') + ' −'} onClick={() => set(i, { main: el.main!.slice(0, -1) })}>−</button> : null}
              <span>· {t('links')}</span><DiaSelect value={el.links?.dia || 6} onChange={d => set(i, { links: { dia: d, spacing: el.links?.spacing || 6 } })} /><span>@</span><Num value={num(el.links?.spacing)} label={t('links')} onChange={v => set(i, { links: { dia: el.links?.dia || 6, spacing: v } })} /><span>″</span>
            </>}
          </div></td>
          <td style={{ minWidth: 170 }}><select className="in" value={el.rateKey} aria-label={t('labRateCol')} onChange={e => set(i, { rateKey: e.target.value })}>
            {!rates.some(r => r.key === el.rateKey) && <option value={el.rateKey}>{el.rateKey}</option>}
            {rates.filter(r => r.unit === UNIT_OF[el.kind] || r.key === el.rateKey).map(r => <option key={r.key} value={r.key}>{nm(r.name)}</option>)}
          </select></td>
          <td className="pad">{t('u_' + elementUnit(el))}</td><td className="pad r num">{fmtq(rc.conc)}</td><td className="pad r num">{fmtq(steelKg(el))}</td>
          <td className="c-del"><button type="button" className="icon" disabled={!!used[el.id]} aria-label={t('delRow')} title={t('delRow')} onClick={() => onChange?.(elements.filter((_, j) => j !== i))}>×</button></td>
        </tr>;
      })}</tbody>
    </table></div>
    {edit && <button type="button" className="btn addrow" onClick={add}>{t('addElement')}</button>}
  </section>;
}

/* ---------- quantities by stage ---------- */
type GridModel = Pick<BuildingModel, 'elements' | 'stages'>;
type GridProps = { model: GridModel; mutate?: (fn: (m: GridModel) => void) => void };
export function QuantityGrid({ model, mutate }: GridProps) {
  const edit = !!mutate, cols = model.stages.length + 3;
  const cell = (si: number, v: number, label: string, on: boolean, write: (m: GridModel, v: number) => void) =>
    !on ? <td key={si} className="pad r num" style={{ color: 'var(--muted)' }}>·</td>
      : edit ? <td key={si} className="c-qty"><Num value={v} blankZero label={`${label} – ${nm(model.stages[si].name)}`} onChange={x => mutate!(m => write(m, x))} /></td>
        : <td key={si} className="pad r num">{v ? fmtq(v) : '–'}</td>;
  const total = (vals: number[]) => { const s = vals.reduce((a, b) => a + b, 0); return s ? fmtq(s) : '–'; };
  const elRows = model.elements.map(el => {
    const vals = model.stages.map(sg => num(sg.qty?.[el.id]));
    if (!edit && !vals.some(Boolean)) return null;
    return <tr key={el.id}><td className="pad">{el.name || t('k_' + el.kind)}</td><td className="pad">{t('u_' + elementUnit(el))}</td>
      {model.stages.map((sg, si) => cell(si, vals[si], el.name, el.kind === 'footing' ? sg.kind === 'foundation' : true, (m, v) => { m.stages[si].qty = { ...m.stages[si].qty, [el.id]: v }; }))}
      <td className="amt r">{total(vals)}</td></tr>;
  });
  return <section><div className="scroller"><table className="tk grid">
    <thead><tr><th>{t('mixCase')}</th><th>{t('unit')}</th>{model.stages.map(sg => <th key={sg.id} className="r">{nm(sg.name)}</th>)}<th className="r">{t('total')}</th></tr></thead>
    <tbody>
      <tr className="grp"><td colSpan={cols}>{t('elTypes')}</td></tr>
      {elRows}
      {TK_GROUPS.map(g => {
        const rows = TK_DEFS.filter(d => d.g === g.id).map(d => {
          const vals = model.stages.map(sg => num(sg.tk?.[d.k]));
          if (!edit && !vals.some(Boolean)) return null;
          return <tr key={d.k}><td className="pad">{nm(d.name)}</td><td className="pad">{t('u_' + d.u)}</td>
            {model.stages.map((sg, si) => cell(si, vals[si], nm(d.name), d.on.indexOf(sg.kind) >= 0 || !!vals[si], (m, v) => { m.stages[si].tk = { ...m.stages[si].tk, [d.k]: v }; }))}
            <td className="amt r">{total(vals)}</td></tr>;
        }).filter(Boolean);
        return rows.length ? <Fragment key={g.id}><tr className="grp"><td colSpan={cols}>{nm(g.name)}</td></tr>{rows}</Fragment> : null;
      })}
    </tbody>
  </table></div></section>;
}

/* ---------- wall units ---------- */
type WallProps = { types: WallUnit[]; sel?: string; onSelect?: (id: string) => void; onChange?: (next: WallUnit[]) => void };
export function WallTable({ types, sel, onSelect, onChange }: WallProps) {
  const edit = !!onChange, pick = sel !== undefined;
  const set = (i: number, patch: Partial<WallUnit>) => onChange?.(types.map((w, j) => j === i ? { ...w, ...patch } : w));
  const dims: [keyof WallUnit, string][] = [['l', 'wtL'], ['h', 'wtH'], ['j', 'wtJ'], ['f', 'wtF']], costs: [keyof WallUnit, string][] = [['price', 'wtPrice'], ['mc', 'wtMc'], ['ms', 'wtMs'], ['lab', 'wtLab']];
  return <section>
    <div className="tablehead"><h3>{t('wallTitle')}</h3></div>
    <div className="scroller"><table className="wall">
      <thead><tr>{pick && <th>{t('wallUse')}</th>}<th>{t('wtName')}</th>{dims.map(d => <th key={d[1]} className="r">{t(d[1])}</th>)}<th className="r">{t('wtPer')}</th>{costs.map(d => <th key={d[1]} className="r">{t(d[1])}</th>)}<th>{t('wtLabPer')}</th>{edit && <th />}</tr></thead>
      <tbody>{types.map((w, i) => {
        const on = w.id === sel;
        if (!edit) return <tr key={w.id}>{pick && <td className="pad">{on && <span className="pill" style={{ margin: 0 }}>{t('wallUse')}</span>}</td>}<td className={'pad' + (on ? ' strong' : '')} style={{ minWidth: 220 }}>{nm(w.name)}</td>
          {dims.map(d => <td key={d[1]} className="pad r num">{fmtq(num(w[d[0]]))}</td>)}<td className="pad r num strong">{perSqft(w).toFixed(2)}</td>{costs.map(d => <td key={d[1]} className="pad r num">{fmtq(num(w[d[0]]))}</td>)}<td className="pad">{t('per_' + (w.per === 'unit' ? 'unit' : 'sqft'))}</td></tr>;
        return <tr key={w.id}>
          {pick && <td className="pad"><input type="radio" name="wt-sel" checked={on} aria-label={t('wallUse')} onChange={() => onSelect?.(w.id)} /></td>}
          <td className="c-name"><input className="in" value={nm(w.name)} maxLength={60} placeholder={t('wtNew')} aria-label={t('wtName')} onChange={e => set(i, { name: { ...w.name, en: e.target.value, si: e.target.value } })} /></td>
          {dims.map(d => <td key={d[1]} className="c-sm"><Num value={num(w[d[0]])} label={t(d[1])} onChange={v => set(i, { [d[0]]: v })} /></td>)}
          <td className="pad r num strong">{perSqft(w).toFixed(2)}</td>
          {costs.map(d => <td key={d[1]} className="c-qty"><Num value={num(w[d[0]])} label={t(d[1])} onChange={v => set(i, { [d[0]]: v })} /></td>)}
          <td className="c-cat"><select className="in" value={w.per} aria-label={t('wtLabPer')} onChange={e => set(i, { per: e.target.value === 'unit' ? 'unit' : 'sqft' })}><option value="sqft">{t('per_sqft')}</option><option value="unit">{t('per_unit')}</option></select></td>
          <td className="c-del"><button type="button" className="icon" disabled={on || types.length < 2} aria-label={t('delRow')} title={t('delRow')} onClick={() => onChange?.(types.filter((_, j) => j !== i))}>×</button></td>
        </tr>;
      })}</tbody>
    </table></div>
    {edit && <button type="button" className="btn addrow" onClick={() => onChange?.([...types, { id: uid('wt'), name: { en: '', si: '' }, l: 8.5, h: 2.5, j: 0.5, f: 1, price: 0, mc: 1.5, ms: 9.5, lab: 0, per: 'sqft' }])}>{t('addType')}</button>}
    <p className="note" style={{ marginTop: 8 }}>{t('wtNote')}</p>
  </section>;
}

/* ---------- mixes ---------- */
export function MixTable({ mix, onChange, onBarLen }: { mix: Mixes; onChange?: (next: Mixes) => void; onBarLen?: (len: number) => void }) {
  const edit = !!onChange, len = barLength(mix);
  return <section>
    <div className="tablehead"><h3>{t('mixTitle')}</h3></div>
    <div className="scroller"><table className="mix">
      <thead><tr><th>{t('mixCase')}</th><th>{t('mixRatio')}</th></tr></thead>
      <tbody>
        {MIX_CASES.map(c => { const r = (mix[c.k] || DEFAULT_MIXES[c.k] || []).slice(0, c.n); return <tr key={c.k}><td className="pad">{nm(c.name)}</td><td className="pad">
          {edit ? <span className="ratio">{r.map((v, j) => <Fragment key={j}>{j > 0 && <b>:</b>}<Num value={v} label={nm(c.name)} onChange={x => onChange!({ ...mix, [c.k]: r.map((y, k) => k === j ? x : y) })} /></Fragment>)}</span>
            : <span className="num strong">{r.map(v => fmtq(num(v))).join(' : ')}</span>}</td></tr>; })}
        <tr><td className="pad">{t('mixWaste')}</td><td className="pad">{edit ? <span className="ratio"><Num value={mix.waste} label={t('mixWaste')} onChange={v => onChange!({ ...mix, waste: v })} /></span> : <span className="num strong">{fmtq(num(mix.waste))}%</span>}</td></tr>
        <tr><td className="pad">{t('barLen')}<div className="hint">{t('barLenNote')}</div></td><td className="pad">{edit && onBarLen
          ? <select aria-label={t('barLen')} value={len} onChange={e => onBarLen(Number(e.target.value))}>{BAR_LENGTHS.map(v => <option key={v} value={v}>{v} m</option>)}</select>
          : <span className="num strong">{len} m</span>}</td></tr>
      </tbody>
    </table></div>
  </section>;
}
