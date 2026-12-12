import { CATS, DEFAULT_MATERIALS, uid, DEFAULT_RATES, UNITS, clone, setMasterBarLength, type Cat, type MasterData, type Material, type Rate, type Unit } from '@house-boq/engine';
import { useState } from 'react';
import { nm, setName, t } from '../i18n';
import { ArmButton, Num, toast } from '../lib';
import { ElementTable, MixTable, WallTable } from '../shared';

const SECTIONS = ['materials', 'rates', 'walls', 'mixes', 'elements'] as const;
const SYS_MAT: Record<string, boolean> = {}, SYS_RATE: Record<string, boolean> = {};
DEFAULT_MATERIALS.forEach(m => { SYS_MAT[m.key] = true; }); DEFAULT_RATES.forEach(r => { SYS_RATE[r.key] = true; });

const UnitSelect = ({ value, onChange }: { value: Unit; onChange: (u: Unit) => void }) => <select className="in" value={value} aria-label={t('unit')} onChange={e => onChange(e.target.value as Unit)}>{UNITS.map(u => <option key={u} value={u}>{t('u_' + u)}</option>)}</select>;
const CatSelect = ({ value, onChange }: { value: Cat; onChange: (c: Cat) => void }) => <select className="in" value={value} aria-label={t('category')} onChange={e => onChange(e.target.value as Cat)}>{CATS.map(c => <option key={c} value={c}>{t('cat_' + c)}</option>)}</select>;

/**
 * The tables of a master data set: material prices, labour rate cards, wall units, mixes and element types.
 * Used for a profile's own master data and for the admin's standard master data. Read-only disables every field.
 */
export function MasterEditor({ m, change, readOnly }: { m: MasterData; change: (fn: (x: MasterData) => void) => void; readOnly?: boolean }) {
  const [sec, setSec] = useState<typeof SECTIONS[number]>('materials'), [cardId, setCardId] = useState('');
  const card = m.rateCards.find(c => c.id === cardId) || m.rateCards[0], ci = m.rateCards.indexOf(card);
  const matRow = (x: Material, i: number) => <tr key={x.key}>
    <td className="c-name"><input className="in" value={nm(x.name)} maxLength={80} aria-label={t('item')} onChange={e => change(d => setName(d.materials[i], e.target.value))} /></td>
    <td className="c-unit"><UnitSelect value={x.unit} onChange={u => change(d => { d.materials[i].unit = u; })} /></td>
    <td className="c-rate"><Num value={x.price} label={t('price')} onChange={v => change(d => { d.materials[i].price = v; })} /></td>
    <td className="c-cat"><CatSelect value={x.cat} onChange={c => change(d => { d.materials[i].cat = c; })} /></td>
    <td className="pad src">{x.key}</td>
    <td className="c-del"><button type="button" className="icon" disabled={SYS_MAT[x.key]} aria-label={t('delRow')} title={t('delRow')} onClick={() => change(d => { d.materials.splice(i, 1); })}>×</button></td>
  </tr>;
  const rateRow = (x: Rate, i: number) => <tr key={x.key}>
    <td className="c-name"><input className="in" value={nm(x.name)} maxLength={80} aria-label={t('item')} onChange={e => change(d => setName(d.rateCards[ci].rates[i], e.target.value))} /></td>
    <td className="c-unit"><UnitSelect value={x.unit} onChange={u => change(d => { d.rateCards[ci].rates[i].unit = u; })} /></td>
    <td className="c-rate"><Num value={x.rate} label={t('rateCol')} onChange={v => change(d => { d.rateCards[ci].rates[i].rate = v; })} /></td>
    <td className="c-cat"><CatSelect value={x.cat} onChange={c => change(d => { d.rateCards[ci].rates[i].cat = c; })} /></td>
    <td className="pad" style={{ textAlign: 'center' }}><input type="checkbox" checked={!!x.flat} aria-label={t('noUpliftCol')} onChange={e => change(d => { const r = d.rateCards[ci].rates[i]; if (e.target.checked) r.flat = true; else delete r.flat; })} /></td>
    <td className="pad src">{x.key}</td>
    <td className="c-del"><button type="button" className="icon" disabled={SYS_RATE[x.key]} aria-label={t('delRow')} title={t('delRow')} onClick={() => change(d => { d.rateCards[ci].rates.splice(i, 1); })}>×</button></td>
  </tr>;

  return <>
    <div className="subnav">{SECTIONS.map(s => <button key={s} type="button" aria-pressed={sec === s} onClick={() => setSec(s)}>{t('md_' + s)}</button>)}</div>
    <fieldset className="plain" disabled={readOnly}>
      {sec === 'materials' && <section>
        <div className="scroller"><table className="master" id="tbl-materials">
          <thead><tr><th>{t('item')}</th><th>{t('unit')}</th><th className="r">{t('price')}</th><th>{t('category')}</th><th title={t('keyHint')}>{t('key')}</th><th /></tr></thead>
          <tbody>{m.materials.map(matRow)}</tbody>
        </table></div>
        {!readOnly && <button type="button" className="btn addrow" onClick={() => change(d => { d.materials.push({ key: uid('m'), name: { en: '', si: '' }, unit: 'nos', price: 0, cat: 'core' }); })}>{t('addMaterial')}</button>}
      </section>}
    </fieldset>

    {sec === 'rates' && <section>
      <div className="form" style={{ marginBottom: 12 }}>
        {/* choosing which card to look at stays possible when the rest is read-only */}
        <div className="fld"><label htmlFor="card">{t('rateCard')}</label><select id="card" className="in" value={card.id} onChange={e => setCardId(e.target.value)}>{m.rateCards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <fieldset className="plain contents" disabled={readOnly}>
          <div className="fld"><label htmlFor="card-name">{t('cardName')}</label><input id="card-name" className="in" value={card.name} maxLength={60} onChange={e => change(d => { d.rateCards[ci].name = e.target.value; })} /></div>
          <div className="fld wide"><label htmlFor="card-note">{t('cardNote')}</label><input id="card-note" className="in" value={card.note || ''} maxLength={160} onChange={e => change(d => { d.rateCards[ci].note = e.target.value; })} /></div>
          {!readOnly && <button type="button" className="btn" style={{ height: 38 }} onClick={() => { const id = uid('rc'); change(d => { d.rateCards.push({ ...clone(card), id, name: `${t('copyOf')} ${card.name}` }); }); setCardId(id); }}>{t('addCard')}</button>}
          {!readOnly && m.rateCards.length > 1 && <ArmButton className="btn danger" label={t('deleteCard')} confirm={t('delConfirm')} onConfirm={() => { change(d => { d.rateCards.splice(ci, 1); }); setCardId(''); }} />}
        </fieldset>
      </div>
      <fieldset className="plain" disabled={readOnly}>
        <p className="note" style={{ marginBottom: 8 }}>{t('labRatesNote')}</p>
        <div className="scroller"><table className="master" id="tbl-rates">
          <thead><tr><th>{t('item')}</th><th>{t('unit')}</th><th className="r">{t('rateCol')}</th><th>{t('category')}</th><th>{t('noUpliftCol')}</th><th title={t('keyHint')}>{t('key')}</th><th /></tr></thead>
          <tbody>{card.rates.map(rateRow)}</tbody>
        </table></div>
        {!readOnly && <button type="button" className="btn addrow" onClick={() => change(d => { d.rateCards[ci].rates.push({ key: uid('l'), name: { en: '', si: '' }, unit: 'linft', rate: 0, cat: 'core' }); })}>{t('addRate')}</button>}
      </fieldset>
    </section>}

    <fieldset className="plain" disabled={readOnly}>
      {sec === 'walls' && <WallTable types={m.wallUnits} onChange={next => change(d => { d.wallUnits = next; })} />}
      {sec === 'mixes' && <>
        <MixTable mix={m.mixes} onChange={next => change(d => { d.mixes = next; })} onBarLen={len => { change(d => setMasterBarLength(d, len)); toast(t('barLenDone').replace('{n}', String(len))); }} />
        <section className="card"><label className="uplift" htmlFor="cont">{t('defaultCont')} <Num id="cont" value={m.contingency} label={t('defaultCont')} style={{ width: 90 }} onChange={v => change(d => { d.contingency = v; })} /></label></section>
      </>}
      {sec === 'elements' && <><p className="note">{t('elementsIntro')}</p><ElementTable elements={m.elementPresets} rates={card.rates} onChange={next => change(d => { d.elementPresets = next; })} /></>}
    </fieldset>
  </>;
}
