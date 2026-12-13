import { CATS, UNITS, uid, bathroomCosts, clone, removeRow, restoreRow, unremove, isAuto, isLinked, labRate, material, matRate, num, paidSummary, price, rateDef, rowAmount, rowQty, rowUnit, setWorksheetBarLength, wallType, workCosts, type Cat, type Payment, type Row, type Totals, type Unit, type Worksheet } from '@house-boq/engine';
import { useState } from 'react';
import type { SheetSummary } from '../api';
import { nm, setName, t } from '../i18n';
import { AutoText, Num, fmt, fmtShort, fmtq, money, toast, today } from '../lib';
import { progRows, rowName } from '../pdf';
import { ElementTable, MixTable, QuantityGrid, WallTable, tkName } from '../shared';

export type WsProps = {
  S: Worksheet; T: Totals; edit: boolean; mutate: (fn: (s: Worksheet) => void) => void; link: (tab: string) => string;
  payments: Payment[]; setPayments: (p: Payment[]) => void; sheets: SheetSummary[]; curId: string; sheetHref: (id: string) => string;
};
const Dot = ({ k }: { k: 'mat' | 'lab' }) => <span className="dot" style={{ background: `var(--${k})` }} />;

/* ---------- overview ---------- */
export function Overview({ S, T, edit, mutate, link, payments, sheets, curId, sheetHref }: WsProps) {
  const max = Math.max(1, ...T.stages.map(x => x.tot)), P = paidSummary(S.stages.map(s => s.id), payments);
  const cats = CATS.map(c => ({ c, v: T.cats[c] || 0 })).filter(x => x.v > 0).sort((a, b) => b.v - a.v), cmax = cats.length ? cats[0].v : 1;
  return <>
    <section className="hero">
      <div><div className="lbl">{t('grand')}</div><div className="big num" id="grand-total">{money(T.grand)}</div></div>
      <div className="dim">{T.length > 0 ? <span><b className="num">{fmtq(T.length)}</b> ft · <b className="num">{money(T.pft)}</b> {t('perFt')}</span> : <span><b className="num">{fmtq(T.area)}</b> sqft · <b className="num">{money(T.psf)}</b> {t('perSqft')}</span>}</div>
      <div className="stats">
        <div className="stat"><div className="lbl"><span className="sw" style={{ background: 'var(--mat)' }} />{t('materials')}</div><div className="v num">{money(T.mat)}</div></div>
        <div className="stat"><div className="lbl"><span className="sw" style={{ background: 'var(--lab)' }} />{t('labour')}</div><div className="v num">{money(T.lab)}</div></div>
        <div className="stat"><div className="lbl">{t('subtotal')}</div><div className="v num">{money(T.sub)}</div></div>
        <div className="stat"><div className="lbl">{t('contingency')}</div><div className="v num">{money(T.cont)}</div></div>
        <a className="stat" href={link('payments')}><div className="lbl">{t('paidSoFar')}</div><div className="v num">{money(P.all)}</div></a>
      </div>
      <div className="knobs">
        <div className="knob">{edit ? <><label htmlFor="k-cont">{t('contPct')}</label><Num id="k-cont" value={S.contingency} label={t('contPct')} onChange={v => mutate(s => { s.contingency = v; })} /></>
          : <><span className="kl">{t('contPct')}</span><span className="kv num">{fmtq(num(S.contingency))}%</span></>}</div>
        <div className="knob"><span className="kl">{t('rateCard')}</span><span className="kv">{S.rateCard?.name}</span></div>
        <div className="knob"><span className="kl">{t('wallUse')}</span><span className="kv">{nm(wallType(S).name)}</span></div>
      </div>
    </section>
    <div className="grid2">
      <section className="card"><h3>{t('byStage')}</h3><div className="legend"><span><i style={{ background: 'var(--mat)' }} />{t('materials')}</span><span><i style={{ background: 'var(--lab)' }} />{t('labour')}</span></div>
        <div className="rows">{T.stages.map((x, i) => <a key={x.id} className="srow" href={link(x.id)}><span className="nm">{t('stageN', { n: i + 1 })} · {nm(S.stages[i].name)}</span><span className="am num">{money(x.tot)}</span>
          <span className="bar"><i className="m" style={{ width: (x.mat / max * 100).toFixed(2) + '%' }} /><i className="l" style={{ width: (x.lab / max * 100).toFixed(2) + '%' }} /></span>
          <span className="sub num">{t('materials')} {fmt(x.mat)} · {t('labour')} {fmt(x.lab)}</span></a>)}</div></section>
      <section className="card"><h3>{t('byCat')}</h3><div className="rows">{cats.map(x => <div key={x.c} className="srow"><span className="nm">{t('cat_' + x.c)}</span><span className="am num">{money(x.v)}</span>
        <span className="bar"><i className="m" style={{ width: (x.v / cmax * 100).toFixed(2) + '%' }} /></span><span className="sub num">{T.sub > 0 ? (x.v / T.sub * 100).toFixed(1) : '0'}%</span></div>)}</div></section>
    </div>
    {sheets.length > 1 && <section><div className="tablehead"><h3>{t('sheetsCmp')}</h3></div><div className="scroller"><table className="cmp">
      <thead><tr><th>{t('worksheet')}</th><th className="r">{t('grand')} ({t('rs')})</th><th className="r">±</th><th /></tr></thead>
      <tbody>{sheets.map(s => { const isCur = s.id === curId, tot = isCur ? T.grand : s.total, d = tot - T.grand; return <tr key={s.id}>
        <td className="pad">{s.name}{isCur && <span className="pill">{t('current')}</span>}</td><td className="pad r num">{fmt(tot)}</td>
        <td className={'pad r num ' + (isCur ? '' : d > 0.5 ? 'pos' : d < -0.5 ? 'neg' : '')}>{isCur ? '–' : Math.abs(d) < 0.5 ? '0' : (d > 0 ? '+' : '−') + fmt(Math.abs(d))}</td>
        <td className="pad r">{!isCur && !edit && <a className="linkbtn" href={sheetHref(s.id)}>{t('open')}</a>}</td></tr>; })}</tbody>
    </table></div></section>}
    <p className="note">{t('estNote')}</p>
  </>;
}

/* ---------- one stage: materials and labour ---------- */
function StageTable({ S, T, edit, mutate, link, si, list }: WsProps & { si: number; list: 'mat' | 'lab' }) {
  const sg = S.stages[si], d = T.stages[si].d, rows = sg[list], x = T.stages[si];
  const patch = (id: string, fn: (r: Row, s: Worksheet) => void) => mutate(s => { const r = s.stages[si][list].find(q => q.id === id); if (r) fn(r, s); });
  const setRate = (id: string, v: number) => patch(id, (r, s) => {
    if (list === 'mat') { if (r.key === 'brick') wallType(s).price = v; else { const m = r.key ? material(s, r.key) : undefined; if (m) m.price = v; else r.rate = v; } }
    else if (r.lkey === 'wall') wallType(s).lab = v; else { const rt = r.lkey ? rateDef(s, r.lkey) : undefined; if (rt) rt.rate = v; else r.rate = v; }
  });
  const add = () => mutate(s => { s.seq = (s.seq || 0) + 1; s.stages[si][list].push({ id: 'n' + s.seq, name: { en: '', si: '' }, qty: 1, unit: 'nos', rate: 0, cat: 'core' }); });
  // calculated rows deleted from this table, with the name of the material or rate they follow
  const gone = (sg.removed || []).filter(k => k.startsWith(list + ':')).map(k => {
    const link = k.slice(k.indexOf('|') + 1), def = list === 'mat' ? (link === 'brick' ? wallType(S).name : material(S, link)?.name) : link === 'wall' ? { en: t('wallBuilding') } : rateDef(S, link)?.name;
    return { k, name: def ? nm(def) : link };
  });
  const del = (id: string) => {
    const at = rows.findIndex(r => r.id === id), saved = rows[at]; if (at < 0) return;
    mutate(s => { removeRow(s.stages[si], list, id); });
    toast(t('rowDeleted'), t('undo'), () => mutate(s => { restoreRow(s.stages[si], list, clone(saved), at); }));
  };
  return <section>
    <div className="tablehead"><h3><Dot k={list} />{t(list === 'mat' ? 'materials' : 'labour')}</h3>
      {list === 'lab' && S.kind !== 'boundary' && (edit ? <label className="uplift" htmlFor={'uplift-' + si}>{t('uplift')} <Num id={'uplift-' + si} value={sg.uplift} label={t('uplift')} style={{ width: 72, height: 32 }} onChange={v => mutate(s => { s.stages[si].uplift = v; })} /></label>
        : <span className="uplift">{t('uplift')} <b className="num">{fmtq(num(sg.uplift))}</b></span>)}
      <span className="sum num">{money(x[list])}</span></div>
    <div className="scroller"><table className="boq" id={`tbl-${sg.id}-${list}`}>
      <thead><tr><th className="r">#</th><th>{t('item')}</th><th>{t('category')}</th><th className="r">{t('qty')}</th><th>{t('unit')}</th><th className="r">{t('rate')}</th><th className="r">{t('amount')}</th>{edit && <th />}</tr></thead>
      <tbody>{rows.map((r, i) => {
        const auto = isAuto(r), linked = isLinked(S, list, r), wall = (list === 'mat' && r.key === 'brick') || (list === 'lab' && r.lkey === 'wall');
        const q = rowQty(r, d), rate = list === 'mat' ? matRate(S, r) : labRate(S, r), name = rowName(S, list, r), unit = rowUnit(S, list, r);
        const mark = wall ? <a className="shared" href={link('settings')} title={t('setInMaster')} aria-label={t('setInMaster')}>ƒ</a> : linked ? <a className="shared" href={link('prices')} title={t('sharedTip')} aria-label={t('sharedTip')}>∞</a> : null;
        const autoMark = auto ? <a className="shared" href={link('takeoff')} title={t('autoQty')} aria-label={t('autoQty')}>ƒ</a> : null;
        if (!edit) return <tr key={r.id}><td className="n">{i + 1}</td><td className="pad">{name}{list === 'lab' && r.flat && num(sg.uplift) ? <span className="pill">{t('noUplift')}</span> : null}{r.auto && r.manual ? <span className="pill">{t('manualQty')}</span> : null}</td>
          <td className="pad"><span className="tagc">{t('cat_' + r.cat)}</span></td><td className="pad r num"><span className="ratewrap">{autoMark}<span>{fmtq(q)}</span></span></td><td className="pad">{t('u_' + unit)}</td>
          <td className="pad r num"><span className="ratewrap">{mark}<span>{fmtq(rate)}</span></span></td><td className="amt r">{fmt(rowAmount(S, sg, list, r, d))}</td></tr>;
        return <tr key={r.id}><td className="n">{i + 1}</td>
          <td className="c-name">{wall ? <span style={{ padding: '0 8px' }}>{name}</span> : <AutoText value={nm(r.name)} label={t('item')} placeholder={t('newItem')} onChange={v => patch(r.id, row => setName(row, v))} />}</td>
          <td className="c-cat"><select className="in" value={r.cat} aria-label={t('category')} onChange={e => patch(r.id, row => { row.cat = e.target.value as Cat; })}>{CATS.map(c => <option key={c} value={c}>{t('cat_' + c)}</option>)}</select></td>
          <td className="c-qty" style={r.auto ? { width: 150 } : undefined}><div className="ratewrap">
            {auto ? <><span className="num" style={{ paddingRight: 4 }}>{fmtq(q)}</span><button type="button" className="shared" style={{ border: 0, cursor: 'pointer' }} title={t('unlink')} aria-label={`${t('unlink')}: ${name}`} onClick={() => patch(r.id, row => { row.manual = true; row.qty = q; })}>✎</button></>
              : <>{r.auto && <button type="button" className="shared" style={{ border: 0, cursor: 'pointer' }} title={t('relink')} aria-label={`${t('relink')}: ${name}`} onClick={() => patch(r.id, row => { delete row.manual; })}>ƒ</button>}<Num value={r.qty} label={`${t('qty')}: ${name}`} onChange={v => patch(r.id, row => { row.qty = v; })} /></>}
          </div></td>
          <td className="c-unit">{wall && list === 'lab' ? <span style={{ padding: '0 8px' }}>{t('u_' + unit)}</span> : <select className="in" value={r.unit} aria-label={t('unit')} onChange={e => patch(r.id, row => { row.unit = e.target.value as Unit; })}>{UNITS.map(u => <option key={u} value={u}>{t('u_' + u)}</option>)}</select>}</td>
          <td className="c-rate"><div className="ratewrap">{mark}<Num value={rate} label={`${t('rate')}: ${name}`} onChange={v => setRate(r.id, v)} /></div></td>
          <td className="amt r">{fmt(rowAmount(S, sg, list, r, d))}</td>
          <td className="c-del"><button type="button" className="icon" aria-label={`${t('delRow')}: ${name}`} title={t('delRow')} onClick={() => del(r.id)}>×</button></td></tr>;
      })}</tbody>
      <tfoot><tr><td colSpan={6} className="r">{t('total')}</td><td className="r num">{fmt(x[list])}</td>{edit && <td />}</tr></tfoot>
    </table></div>
    {edit && <button type="button" className="btn addrow" onClick={add}>{t('addRow')}</button>}
    {edit && gone.length > 0 && <p className="removed">{t('removedRows')} {gone.map(g => <button key={g.k} type="button" className="btn sm" title={t('putBack')} onClick={() => mutate(s => { unremove(s.stages[si], g.k); })}>↺ {g.name}</button>)}</p>}
  </section>;
}
export function StageView(p: WsProps & { si: number }) {
  const { S, T, si } = p, sg = S.stages[si], x = T.stages[si];
  return <>
    <div className="stagehead"><div className="t"><h2>{t('stageN', { n: si + 1 })} · {nm(sg.name)}</h2>{num(sg.area) > 0 && <p className="note">{t('floorAreaTotal')}: <span className="num">{fmtq(sg.area)}</span> sqft</p>}</div>
      <div className="kpis"><div className="kpi"><div className="k">{t('materials')}</div><div className="v num">{money(x.mat)}</div></div><div className="kpi"><div className="k">{t('labour')}</div><div className="v num">{money(x.lab)}</div></div>
        <div className="kpi tot"><div className="k">{t('stageTotal')}</div><div className="v num">{money(x.tot)}</div></div></div></div>
    <StageTable {...p} list="mat" /><StageTable {...p} list="lab" />
  </>;
}

/* ---------- quantities ---------- */
export function Quantities({ S, edit, mutate }: WsProps) {
  const used: Record<string, boolean> = {}; S.stages.forEach(s => { for (const k in s.qty) if (num(s.qty[k])) used[k] = true; });
  return <>
    <div><h2>{t('ws_takeoff')}</h2><p className="note">{t('tkIntro2')}</p></div>
    <QuantityGrid model={S} mutate={edit ? fn => mutate(s => fn(s)) : undefined} />
    <div className="tablehead" style={{ marginBottom: -8 }}><h3>{t('elTypes')}</h3></div>
    <ElementTable elements={S.elements} rates={S.rates} used={used} onChange={edit ? next => mutate(s => { s.elements = next; }) : undefined} />
    <section><div className="tablehead"><h3>{t('floors')}</h3></div><div className="scroller"><table className="grid" style={{ minWidth: 420 }}>
      <thead><tr><th>{t('stageCol')}</th><th className="r">{t('areaSqft')}</th><th className="r">{t('upliftPct')}</th></tr></thead>
      <tbody>{S.stages.map((sg, si) => <tr key={sg.id}><td className="pad strong">{nm(sg.name)}</td>
        {edit ? <><td className="c-rate"><Num value={sg.area} blankZero label={`${t('areaSqft')} – ${nm(sg.name)}`} onChange={v => mutate(s => { s.stages[si].area = v; })} /></td><td className="c-qty"><Num value={sg.uplift} label={`${t('upliftPct')} – ${nm(sg.name)}`} onChange={v => mutate(s => { s.stages[si].uplift = v; })} /></td></>
          : <><td className="pad r num">{num(sg.area) ? fmtq(sg.area) : '–'}</td><td className="pad r num">{fmtq(num(sg.uplift))}</td></>}</tr>)}</tbody>
    </table></div></section>
  </>;
}

/* ---------- work costs ---------- */
export function Costs(props: WsProps) {
  const { S, T } = props;
  const W = workCosts(S, tkName, nm(wallType(S).name));
  return <>
    <div><h2>{t('ws_costs')}</h2><p className="note">{t('costsIntro')}</p></div>
    <div className="kpis"><div className="kpi"><div className="k">{t('materials')}</div><div className="v num">{money(W.mat)}</div></div><div className="kpi"><div className="k">{t('labour')}</div><div className="v num">{money(W.lab)}</div></div>
      <div className="kpi tot"><div className="k">{t('costsCovered')}</div><div className="v num">{money(W.mat + W.lab)}</div></div><div className="kpi"><div className="k">{t('subtotal')}</div><div className="v num">{money(T.sub)}</div></div></div>
    {W.groups.map(g => <section key={g.id}><div className="tablehead"><h3>{t('cg_' + g.id)}</h3><span className="sum num">{money(g.mat + g.lab)}</span></div>
      <div className="scroller"><table className="costs" id={'tbl-cost-' + g.id}>
        <thead><tr><th>{t('mixCase')}</th><th className="r">{t('qty')}</th><th>{t('unit')}</th><th className="r">{t('matPerU')}</th><th className="r">{t('labPerU')}</th><th className="r">{t('costPerU')}</th><th className="r">{t('materials')}</th><th className="r">{t('labour')}</th><th className="r">{t('total')}</th></tr></thead>
        <tbody>{g.items.map((it, i) => <tr key={i}>
          <td className="pad"><span className="strong">{it.nameKey ? t(it.nameKey) : it.name}</span>
            <span className="subl">{it.comps.map(c => `${t(c[0])} ${fmtq(c[1])}`).join(' · ')} {t('perUnit')} {t('u_' + it.unit)}</span>
            <span className="subl">{S.stages.map((sg, k) => it.qs[k] ? `${nm(sg.name)} ${fmtq(it.qs[k])}` : '').filter(Boolean).join(' · ')}</span></td>
          <td className="pad r num">{fmtq(it.qty)}</td><td className="pad">{t('u_' + it.unit)}</td><td className="pad r num">{fmtq(it.matU)}</td><td className="pad r num">{fmtq(it.labU)}</td><td className="pad r num strong">{fmtq(it.matU + it.labU)}</td>
          <td className="pad r num">{fmt(it.mat)}</td><td className="pad r num">{fmt(it.lab)}</td><td className="amt r">{fmt(it.mat + it.lab)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={6} className="r">{t('total')}</td><td className="r num">{fmt(g.mat)}</td><td className="r num">{fmt(g.lab)}</td><td className="r num">{fmt(g.mat + g.lab)}</td></tr></tfoot>
      </table></div></section>)}
    <p className="note">{t('costsNote2')}</p>
    <Bathrooms {...props} />
  </>;
}

/* ---------- each bathroom: a breakdown of costs that are also in the stage tables ---------- */
const FIT_KEYS = ['commode', 'basin', 'shower', 'toilet_acc', 'bathtub'];
function Bathrooms({ S, edit, mutate }: WsProps) {
  const rows = bathroomCosts(S, sg => nm(sg.name)), list = S.bathrooms || [];
  if (!list.length && !edit) return null;
  const tot = rows.reduce((a, r) => ({ mat: a.mat + r.mat, lab: a.lab + r.lab }), { mat: 0, lab: 0 });
  const set = (i: number, fn: (b: NonNullable<Worksheet['bathrooms']>[number]) => void) => mutate(s => { fn(s.bathrooms![i]); });
  const floors = S.stages.filter(sg => sg.kind === 'floor');
  return <section>
    <div className="tablehead"><h3>{t('cg_bathrooms')}</h3><span className="sum num">{money(tot.mat + tot.lab)}</span></div>
    <p className="note">{t('bathNote')}</p>
    {rows.length > 0 && <div className="scroller"><table className="costs" id="tbl-cost-bathrooms">
      <thead><tr><th>{t('bathName')}</th><th className="r">{t('bathFit')}</th><th className="r">{t('bathPlumb')}</th><th className="r">{t('bathWall')}</th><th className="r">{t('bathFloor')}</th><th className="r">{t('bathHeater')}</th><th className="r">{t('materials')}</th><th className="r">{t('labour')}</th><th className="r">{t('total')}</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.b.id}>
        <td className="pad"><span className="strong">{r.b.name}</span><span className="subl">{r.stageName} · {FIT_KEYS.filter(k => num(r.b.fittings?.[k])).map(k => `${nm(material(S, k)?.name) || k}${num(r.b.fittings[k]) > 1 ? ' × ' + r.b.fittings[k] : ''}`).join(', ')}</span>
          <span className="subl">{t('bathTiles', { w: fmtq(r.b.wallTile), f: fmtq(r.b.floorTile) })}</span></td>
        <td className="pad r num">{fmt(r.fittings)}</td><td className="pad r num">{fmt(r.plumbing)}</td><td className="pad r num">{fmt(r.wallTile)}</td><td className="pad r num">{fmt(r.floorTile)}</td><td className="pad r num">{r.heater ? fmt(r.heater) : '–'}</td>
        <td className="pad r num">{fmt(r.mat)}</td><td className="pad r num">{fmt(r.lab)}</td><td className="amt r">{fmt(r.mat + r.lab)}</td></tr>)}</tbody>
      <tfoot><tr><td colSpan={6} className="r">{t('total')}</td><td className="r num">{fmt(tot.mat)}</td><td className="r num">{fmt(tot.lab)}</td><td className="r num">{fmt(tot.mat + tot.lab)}</td></tr></tfoot>
    </table></div>}
    {edit && <>
      <div className="scroller" style={{ marginTop: 10 }}><table className="tk grid" id="tbl-bath-edit">
        <thead><tr><th>{t('bathName')}</th><th>{t('stageCol')}</th>{FIT_KEYS.map(k => <th key={k} className="r">{nm(material(S, k)?.name)?.split(/[ (+]/)[0] || k}</th>)}<th className="r">{t('bathWallSq')}</th><th className="r">{t('bathFloorSq')}</th><th>{t('bathHeater')}</th><th className="r">{t('bathPipes')}</th><th className="r">{t('bathLab')}</th><th /></tr></thead>
        <tbody>{list.map((b, i) => <tr key={b.id}>
          <td className="c-name"><input className="in" value={b.name} maxLength={60} aria-label={t('bathName')} onChange={e => set(i, x => { x.name = e.target.value; })} /></td>
          <td><select className="in" value={b.stage} aria-label={t('stageCol')} onChange={e => set(i, x => { x.stage = e.target.value; })}>{floors.map(sg => <option key={sg.id} value={sg.id}>{nm(sg.name)}</option>)}</select></td>
          {FIT_KEYS.map(k => <td key={k} className="c-qty"><Num value={num(b.fittings?.[k])} blankZero label={k} onChange={v => set(i, x => { x.fittings = { ...x.fittings, [k]: v }; if (!v) delete x.fittings[k]; })} /></td>)}
          <td className="c-qty"><Num value={b.wallTile} label={t('bathWallSq')} onChange={v => set(i, x => { x.wallTile = v; })} /></td>
          <td className="c-qty"><Num value={b.floorTile} label={t('bathFloorSq')} onChange={v => set(i, x => { x.floorTile = v; })} /></td>
          <td style={{ textAlign: 'center' }}><input type="checkbox" checked={!!b.heater} aria-label={t('bathHeater')} onChange={e => set(i, x => { x.heater = e.target.checked; })} /></td>
          <td className="c-rate"><Num value={b.pipes} label={t('bathPipes')} onChange={v => set(i, x => { x.pipes = v; })} /></td>
          <td className="c-rate"><Num value={b.labour} label={t('bathLab')} onChange={v => set(i, x => { x.labour = v; })} /></td>
          <td className="c-del"><button type="button" className="icon" aria-label={t('delRow')} title={t('delRow')} onClick={() => mutate(s => { s.bathrooms!.splice(i, 1); })}>×</button></td>
        </tr>)}</tbody>
      </table></div>
      <button type="button" className="btn addrow" onClick={() => mutate(s => { (s.bathrooms ||= []).push({ id: uid('b'), name: `${t('bathDefault')} ${(s.bathrooms.length || 0) + 1}`, stage: floors[0]?.id || s.stages[0].id, fittings: { commode: 1, basin: 1, shower: 1, toilet_acc: 1 }, wallTile: 140, floorTile: 30, heater: true, pipes: 0, labour: 0 }); })}>{t('bathAdd')}</button>
    </>}
  </section>;
}

/* ---------- this worksheet's prices and rates ---------- */
export function Prices({ S, edit, mutate, link }: WsProps) {
  const use: Record<string, number> = {}, luse: Record<string, number> = {}, wt = wallType(S);
  S.stages.forEach(sg => { sg.mat.forEach(r => { if (r.key) use[r.key] = (use[r.key] || 0) + 1; }); sg.lab.forEach(r => { if (r.lkey) luse[r.lkey] = (luse[r.lkey] || 0) + 1; }); });
  const wallMark = <a className="shared" href={link('settings')} title={t('setInMaster')} aria-label={t('setInMaster')}>ƒ</a>;
  const row = (key: string, label: string, unit: string, val: number, count: number, mark: JSX.Element | null, write: (s: Worksheet, v: number) => void, extra?: JSX.Element | null) => <tr key={key}>
    <td className="pad">{label}{extra}</td><td className="pad">{t('u_' + unit)}</td>
    {edit ? <td className="c-rate"><div className="ratewrap">{mark}<Num value={val} label={label} onChange={v => mutate(s => write(s, v))} /></div></td> : <td className="pad r num"><span className="ratewrap">{mark}<span>{fmtq(num(val))}</span></span></td>}
    <td className="pad r num">{count || 0}</td></tr>;
  const head = (c: string) => <thead><tr><th>{t('item')}</th><th>{t('unit')}</th><th className="r">{t(c)}</th><th className="r">{t('usedIn')}</th></tr></thead>;
  return <>
    <div><h2>{t('ws_prices')}</h2><p className="note">{t('pricesIntro2')}</p></div>
    <section><div className="tablehead"><h3><Dot k="mat" />{t('matPrices')}</h3></div><div className="scroller"><table className="prices" id="tbl-prices">{head('price')}<tbody>
      {row('brick', nm(wt.name), 'nos', wt.price, use.brick, wallMark, (s, v) => { wallType(s).price = v; })}
      {S.materials.map(m => row(m.key, nm(m.name), m.unit, m.price, use[m.key], null, (s, v) => { const x = material(s, m.key); if (x) x.price = v; }))}
    </tbody></table></div></section>
    <section><div className="tablehead"><h3><Dot k="lab" />{t('labRates')}</h3><span className="uplift">{S.rateCard?.name} · {t('labRatesNote')}</span></div><div className="scroller"><table className="prices" id="tbl-lrates">{head('rateCol')}<tbody>
      {row('wall', t('wallBuild') + nm(wt.name), wt.per === 'unit' ? 'nos' : 'sqft', wt.lab, luse.wall, wallMark, (s, v) => { wallType(s).lab = v; })}
      {S.rates.map(r => row(r.key, nm(r.name), r.unit, r.rate, luse[r.key], null, (s, v) => { const x = rateDef(s, r.key); if (x) x.rate = v; }, r.flat ? <span className="pill">{t('noUplift')}</span> : null))}
    </tbody></table></div></section>
  </>;
}

/* ---------- wall unit and mixes of this worksheet ---------- */
export function Settings({ S, T, edit, mutate }: WsProps) {
  const wt = wallType(S), keys = ['brick', 'cement', 'sand', 'metal'] as const, tot = { brick: 0, cement: 0, sand: 0, metal: 0, cost: 0 };
  const costOf = (q: Record<string, number>) => num(q.brick) * num(wt.price) + num(q.cement) * price(S, 'cement') + num(q.sand) * price(S, 'sand') + num(q.metal) * price(S, 'metal');
  return <>
    <div><h2>{t('ws_settings')}</h2><p className="note">{t('settingsIntro')}</p></div>
    <WallTable types={S.wall.types} sel={S.wall.sel} onSelect={edit ? id => mutate(s => { s.wall.sel = id; }) : undefined} onChange={edit ? next => mutate(s => { s.wall.types = next; }) : undefined} />
    <MixTable mix={S.mix} onChange={edit ? next => mutate(s => { s.mix = next; }) : undefined} onBarLen={edit ? len => { mutate(s => setWorksheetBarLength(s, len)); toast(t('barLenDone').replace('{n}', String(len))); } : undefined} />
    <section><div className="tablehead"><h3>{t('mixResult')}</h3></div><div className="scroller"><table className="mix" id="tbl-mixresult">
      <thead><tr><th>{t('stage')}</th><th className="r">{t('bricksN')}</th><th className="r">{t('cementB')}</th><th className="r">{t('sandC')}</th><th className="r">{t('metalC')}</th><th className="r">{t('mixCost')}</th></tr></thead>
      <tbody>{S.stages.map((sg, si) => { const q = T.stages[si].d.q, c = costOf(q); keys.forEach(k => { tot[k] += num(q[k]); }); tot.cost += c;
        return <tr key={sg.id}><td className="pad">{nm(sg.name)}</td>{keys.map(k => <td key={k} className="pad r num">{fmt(num(q[k]))}</td>)}<td className="pad r num strong">{fmt(c)}</td></tr>; })}</tbody>
      <tfoot><tr><td>{t('total')}</td>{keys.map(k => <td key={k} className="r num">{fmt(tot[k])}</td>)}<td className="r num">{fmt(tot.cost)}</td></tr></tfoot>
    </table></div></section>
  </>;
}

/* ---------- payments ---------- */
function PayChart({ payments, sub }: { payments: Payment[]; sub: number }) {
  if (!payments.length) return <div className="empty">{t('chartEmpty')}</div>;
  const W = 720, H = 250, L = 58, R = 14, TP = 16, B = 30, byDate: Record<string, { m: number; l: number }> = {};
  payments.forEach(p => { const o = byDate[p.date] || (byDate[p.date] = { m: 0, l: 0 }); if (p.type === 'lab') o.l += num(p.amount); else o.m += num(p.amount); });
  const dates = Object.keys(byDate).sort(), ms = (d: string) => Date.parse(d + 'T00:00:00Z');
  let t0 = ms(dates[0]), t1 = ms(dates[dates.length - 1]); if (t1 - t0 < 864e5 * 20) { t0 -= 864e5 * 10; t1 += 864e5 * 10; }
  let cm = 0, cl = 0; const pts = dates.map(d => { cm += byDate[d].m; cl += byDate[d].l; return { t: ms(d), m: cm, a: cm + cl }; });
  const top = Math.max(sub, cm + cl, 1), ymax = top * 1.08, X = (v: number) => L + (v - t0) / (t1 - t0) * (W - L - R), Y = (v: number) => H - B - v / ymax * (H - TP - B);
  const area = (key: 'm' | 'a', baseKey?: 'm') => {
    let up = `M${X(t0).toFixed(1)} ${Y(0).toFixed(1)}`; const back: string[] = [];
    pts.forEach(p => { up += `H${X(p.t).toFixed(1)}V${Y(p[key]).toFixed(1)}`; }); up += `H${X(t1).toFixed(1)}`;
    if (!baseKey) return up + `V${Y(0).toFixed(1)}Z`;
    back.push(`V${Y(pts[pts.length - 1][baseKey]).toFixed(1)}`);
    for (let i = pts.length - 1; i >= 0; i--) { back.push(`H${X(pts[i].t).toFixed(1)}`); back.push(`V${Y(i ? pts[i - 1][baseKey] : 0).toFixed(1)}`); }
    return up + back.join('') + `H${X(t0).toFixed(1)}Z`;
  };
  const by = Y(sub).toFixed(1);
  return <><div className="chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('payTimeline')}>
    {[0, top / 2, top].map((v, i) => <g key={i}><line x1={L} x2={W - R} y1={Y(v).toFixed(1)} y2={Y(v).toFixed(1)} stroke="var(--line)" strokeWidth="1" /><text x={L - 8} y={(Y(v) + 4).toFixed(1)} textAnchor="end" fontSize="11" fill="var(--muted)">{fmtShort(v)}</text></g>)}
    <path d={area('a', 'm')} fill="var(--lab)" fillOpacity=".85" /><path d={area('m')} fill="var(--mat)" fillOpacity=".85" />
    <line x1={L} x2={W - R} y1={by} y2={by} stroke="var(--danger)" strokeWidth="1.5" strokeDasharray="6 4" />
    <text x={L} y={H - 8} fontSize="11" fill="var(--muted)">{dates[0]}</text><text x={W - R} y={H - 8} textAnchor="end" fontSize="11" fill="var(--muted)">{dates[dates.length - 1]}</text>
  </svg></div><div className="legend"><span><i style={{ background: 'var(--mat)' }} />{t('materials')}</span><span><i style={{ background: 'var(--lab)' }} />{t('labour')}</span><span><i style={{ background: 'var(--danger)' }} />{t('budgetLine')} ({fmtShort(sub)})</span></div></>;
}
export function Payments({ S, payments, setPayments }: WsProps) {
  const { T, P, rows } = progRows(S, payments), pctAll = T.sub > 0 ? P.all / T.sub * 100 : 0;
  const [f, setF] = useState({ date: today(), stage: S.stages[0]?.id || '', type: 'mat' as 'mat' | 'lab', amount: 0, note: '' }), [err, setErr] = useState(false);
  const stageName = (id: string) => { const s = S.stages.find(x => x.id === id); return s ? nm(s.name) : id; };
  const add = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !(f.amount > 0)) { setErr(true); return; }
    setPayments([...payments, { id: uid('p'), date: f.date, stage: f.stage, type: f.type, amount: f.amount, note: f.note.trim() }]);
    setF({ ...f, amount: 0, note: '' }); setErr(false); toast(t('payAdded'));
  };
  // editing a payment in the log: one row at a time, saved straight away like adding, with undo
  const [ed, setEd] = useState<Payment | null>(null), [edErr, setEdErr] = useState(false);
  const saveEd = () => {
    if (!ed) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ed.date) || !(num(ed.amount) > 0)) { setEdErr(true); return; }
    const before = payments;
    setPayments(payments.map(p => p.id === ed.id ? { ...ed, amount: num(ed.amount), note: (ed.note || '').trim() } : p));
    setEd(null); setEdErr(false); toast(t('payUpdated'), t('undo'), () => setPayments(before));
  };
  const edKeys = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); saveEd(); } else if (e.key === 'Escape') { setEd(null); setEdErr(false); } };
  const del = (id: string) => { const at = payments.findIndex(p => p.id === id), gone = payments[at]; if (at < 0) return; const next = payments.filter(p => p.id !== id); setPayments(next); toast(t('payDeleted'), t('undo'), () => { const back = next.slice(); back.splice(Math.min(at, back.length), 0, gone); setPayments(back); }); };
  const months: Record<string, { m: number; l: number }> = {}; payments.forEach(p => { const k = String(p.date).slice(0, 7), o = months[k] || (months[k] = { m: 0, l: 0 }); if (p.type === 'lab') o.l += num(p.amount); else o.m += num(p.amount); });
  let run = 0; const log = payments.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  return <>
    <div><h2>{t('ws_payments')}</h2><p className="note">{t('payIntro2')}</p></div>
    <div className="kpis"><div className="kpi"><div className="k">{t('budget')}</div><div className="v num">{money(T.sub)}</div></div><div className="kpi tot"><div className="k">{t('paidSoFar')}</div><div className="v num">{money(P.all)}</div></div>
      <div className="kpi"><div className="k">{t('balance')}</div><div className="v num">{money(T.sub - P.all)}</div></div><div className="kpi"><div className="k">{t('progress')}</div><div className="v num">{pctAll.toFixed(1)}%</div></div></div>
    <section className="card"><h3>{t('payAdd')}</h3><form className="form" style={{ marginTop: 10 }} onSubmit={e => { e.preventDefault(); add(); }}>
      <div className="fld"><label htmlFor="pay-date">{t('date')}</label><input className="in" type="date" id="pay-date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div>
      <div className="fld"><label htmlFor="pay-stage">{t('stage')}</label><select className="in" id="pay-stage" value={f.stage} onChange={e => setF({ ...f, stage: e.target.value })}>{S.stages.map(s => <option key={s.id} value={s.id}>{nm(s.name)}</option>)}</select></div>
      <div className="fld"><label htmlFor="pay-type">{t('type')}</label><select className="in" id="pay-type" value={f.type} onChange={e => setF({ ...f, type: e.target.value as 'mat' | 'lab' })}><option value="mat">{t('materials')}</option><option value="lab">{t('labour')}</option></select></div>
      <div className="fld"><label htmlFor="pay-amount">{t('payAmount')}</label><Num id="pay-amount" value={f.amount} blankZero label={t('payAmount')} onChange={v => { setF(x => ({ ...x, amount: v })); setErr(false); }} /></div>
      <div className="fld wide"><label htmlFor="pay-note">{t('payNote')}</label><input className="in" type="text" maxLength={120} id="pay-note" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
      <button className="btn primary" style={{ height: 38 }}>{t('addPayment')}</button>{err && <div className="err">{t('payErr')}</div>}
    </form></section>
    <section><div className="tablehead"><h3>{t('payProgress')}</h3></div><div className="scroller"><table className="prog">
      <thead><tr><th>{t('stage')}</th><th>{t('type')}</th><th className="r">{t('budget')}</th><th className="r">{t('paid')}</th><th className="r">{t('balance')}</th><th colSpan={2}>{t('progress')}</th><th>{t('firstPay')}</th><th>{t('lastPay')}</th></tr></thead>
      <tbody>{rows.filter(r => r.budget > 0 || r.paid > 0).map((r, i) => { const bal = r.budget - r.paid; return <tr key={i}><td className="pad">{r.stage}</td><td className="pad"><Dot k={r.k} />{r.type}</td><td className="pad r num">{fmt(r.budget)}</td><td className="pad r num strong">{fmt(r.paid)}</td>
        <td className={'pad r num ' + (bal < -0.5 ? 'pos' : '')}>{bal < -0.5 ? '−' : ''}{fmt(Math.abs(bal))}</td><td className="pad"><div className="pbar"><i className={r.pct > 100 ? 'over' : ''} style={{ width: Math.min(100, r.pct).toFixed(1) + '%' }} /></div></td><td className="pad r num">{r.pct.toFixed(0)}%</td>
        <td className="pad num">{r.first || '–'}</td><td className="pad num">{r.last || '–'}</td></tr>; })}</tbody>
      <tfoot><tr><td colSpan={2}>{t('total')}</td><td className="r num">{fmt(T.sub)}</td><td className="r num">{fmt(P.all)}</td><td className="r num">{fmt(T.sub - P.all)}</td><td colSpan={2} className="num">{pctAll.toFixed(1)}%</td><td colSpan={2} /></tr></tfoot>
    </table></div></section>
    <div className="grid2">
      <section className="card"><h3>{t('payTimeline')}</h3><div style={{ marginTop: 10 }}><PayChart payments={payments} sub={T.sub} /></div></section>
      <section><div className="tablehead"><h3>{t('payByMonth')}</h3></div><div className="scroller">{Object.keys(months).length ? <table className="cmp">
        <thead><tr><th>{t('month')}</th><th className="r">{t('materials')}</th><th className="r">{t('labour')}</th><th className="r">{t('total')}</th><th className="r">{t('cumulative')}</th></tr></thead>
        <tbody>{Object.keys(months).sort().map(k => { const o = months[k]; run += o.m + o.l; return <tr key={k}><td className="pad num">{k}</td><td className="pad r num">{fmt(o.m)}</td><td className="pad r num">{fmt(o.l)}</td><td className="pad r num strong">{fmt(o.m + o.l)}</td><td className="pad r num">{fmt(run)}</td></tr>; })}</tbody>
      </table> : <div className="empty">{t('chartEmpty')}</div>}</div></section>
    </div>
    <section><div className="tablehead"><h3>{t('payLog')}</h3><span className="sum num">{money(P.all)}</span></div><div className="scroller">{log.length ? <table className="pay" id="tbl-pay">
      <thead><tr><th>{t('date')}</th><th>{t('stage')}</th><th>{t('type')}</th><th>{t('payNote')}</th><th className="r">{t('amount')}</th><th /></tr></thead>
      <tbody>{log.map(p => ed?.id === p.id
        ? <tr key={p.id} className="editing" onKeyDown={edKeys}>
            <td><input className="in" type="date" value={ed.date} aria-label={t('date')} autoFocus onChange={e => { setEd({ ...ed, date: e.target.value }); setEdErr(false); }} /></td>
            <td><select className="in" value={ed.stage} aria-label={t('stage')} onChange={e => setEd({ ...ed, stage: e.target.value })}>{S.stages.map(s => <option key={s.id} value={s.id}>{nm(s.name)}</option>)}</select></td>
            <td><select className="in" value={ed.type} aria-label={t('type')} onChange={e => setEd({ ...ed, type: e.target.value as 'mat' | 'lab' })}><option value="mat">{t('materials')}</option><option value="lab">{t('labour')}</option></select></td>
            <td><input className="in" type="text" maxLength={120} value={ed.note || ''} aria-label={t('payNote')} onChange={e => setEd({ ...ed, note: e.target.value })} /></td>
            <td className="c-rate"><Num value={num(ed.amount)} label={t('payAmount')} onChange={v => { setEd({ ...ed, amount: v }); setEdErr(false); }} /></td>
            <td className="c-acts"><button type="button" className="btn primary sm" onClick={saveEd}>{t('save')}</button> <button type="button" className="btn sm" onClick={() => { setEd(null); setEdErr(false); }}>{t('cancel')}</button>
              {edErr && <div className="err">{t('payErr')}</div>}</td></tr>
        : <tr key={p.id}><td className="pad num">{p.date}</td><td className="pad">{stageName(p.stage)}</td><td className="pad"><Dot k={p.type === 'lab' ? 'lab' : 'mat'} />{t(p.type === 'lab' ? 'labour' : 'materials')}</td><td className="pad">{p.note || ''}</td><td className="amt r">{fmt(num(p.amount))}</td>
            <td className="c-acts"><button type="button" className="icon" aria-label={t('payEdit')} title={t('payEdit')} onClick={() => { setEd({ ...p }); setEdErr(false); }}>✎</button><button type="button" className="icon" aria-label={t('delRow')} title={t('delRow')} onClick={() => del(p.id)}>×</button></td></tr>)}</tbody>
    </table> : <div className="empty">{t('payEmpty')}</div>}</div></section>
  </>;
}
