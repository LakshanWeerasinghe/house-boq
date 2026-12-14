import { MAX_FLOORS, clone, estimateStage, fillBoundary, num, rateCardOf, setFloors, type BuildingModel } from '@house-boq/engine';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { nm, t } from '../i18n';
import { Num, fmtq, go, toast } from '../lib';
import { ElementTable, QuantityGrid } from '../shared';
import { Assistant } from '../chat/Assistant';
import { BoundaryForm } from './BoundaryForm';
import type { ProjectCtx } from './Project';

const HOUSE_STEPS = ['floors', 'elements', 'qty', 'finish'] as const, WALL_STEPS = ['wall', 'elements', 'qty', 'finish'] as const;
type Step = typeof HOUSE_STEPS[number] | typeof WALL_STEPS[number];

/** The measured building of a project: a four-step editor that also works as the manual entry path. */
export function Building({ uid, sub, project, master, sheets, setProject }: ProjectCtx) {
  const [model, setModel] = useState<BuildingModel>(() => clone(project.model)), [dirty, setDirty] = useState(false);
  const isWall = model.kind === 'boundary', STEPS: readonly Step[] = isWall ? WALL_STEPS : HOUSE_STEPS;
  const step: Step = STEPS.indexOf(sub as Step) >= 0 ? sub as Step : STEPS[0];
  const [est, setEst] = useState<Record<string, { toilets: number; kitchens: number }>>({}), [overwrite, setOverwrite] = useState(false);
  const [name, setName] = useState(''), [card, setCard] = useState(master.rateCards[0]?.id || '');
  /* a new project's description, left by the Projects page, is sent to the assistant once */
  const [first] = useState(() => { try { const k = 'boq.assist.' + project.id, v = sessionStorage.getItem(k); sessionStorage.removeItem(k); return v ? JSON.parse(v) as { text: string; command?: string } : null; } catch { return null; } });
  const [assist, setAssist] = useState(!!first);
  useEffect(() => { setModel(clone(project.model)); setDirty(false); }, [project.updatedAt]);   // eslint-disable-line
  useEffect(() => { if (!dirty) return; const on = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on); }, [dirty]);
  const setStep = (s: Step) => go('u', uid, 'p', project.id, 'building', s);   /* the step lives in the address, so it can be linked and survives a reload */
  const mutate = (fn: (m: BuildingModel) => void) => { const next = clone(model); fn(next); setModel(next); setDirty(true); };
  const save = async (m = model) => { const p = await api.patchProject(project.id, { model: m }); setProject(p); setDirty(false); return p; };
  const rates = rateCardOf(master, card).rates;
  const used: Record<string, boolean> = {}; model.stages.forEach(s => { for (const k in s.qty) if (num(s.qty[k])) used[k] = true; });
  const floorsOf = model.stages.filter(s => s.kind === 'floor'), totalArea = floorsOf.reduce((a, s) => a + num(s.area), 0);
  const empty = !model.stages.some(s => Object.values(s.qty).some(Boolean) || Object.values(s.tk).some(Boolean));

  const fill = () => {
    const next = clone(model), fl = next.stages.filter(s => s.kind === 'floor');
    next.stages.forEach(sg => {
      const area = sg.kind === 'foundation' ? num(fl[0]?.area) : sg.kind === 'roof' ? num(fl[fl.length - 1]?.area) : num(sg.area);
      if (area > 0) estimateStage(next, sg.id, { area, toilets: est[sg.id]?.toilets || 0, kitchens: est[sg.id]?.kitchens || 0 }, overwrite);
    });
    setModel(next); setDirty(true); toast(t('estimated'));
  };
  const createSheet = async () => {
    if (dirty) await save();
    const d = await api.createSheet(project.id, { name: name.trim() || `${t('wsDefault')} ${sheets.length + 1}`, rateCardId: card });
    go('u', uid, 'p', project.id, 'w', d.id);
  };
  const i = STEPS.indexOf(step);

  return <main>
    {assist && <Assistant kind="project" id={project.id} base={model} first={first} onApply={m => { setModel(clone(m as BuildingModel)); setDirty(true); }} onClose={() => setAssist(false)} />}
    <div className="pagehead">
      <div className="t"><h2>{t(isWall ? 'bwTitle' : 'buildingTitle')}</h2><p className="note">{t(isWall ? 'bwIntro' : 'buildingIntro')}</p></div>
      <div className="actions">{dirty && <span className="hint">{t('modelUnsaved')}</span>}<button type="button" className={'btn asst-btn' + (assist ? ' primary' : '')} aria-pressed={assist} onClick={() => setAssist(!assist)}>✦ {t('asst')}</button><button type="button" className="btn primary" disabled={!dirty} onClick={async () => { await save(); toast(t('buildingSaved')); }}>{t('saveBuilding')}</button></div>
    </div>
    <div className="steps" role="tablist">{STEPS.map(s => <button key={s} type="button" role="tab" aria-current={s === step ? 'step' : undefined} onClick={() => setStep(s)}>{t('step_' + s)}</button>)}</div>

    {step === 'floors' && <>
      <p className="note">{t('floorsHelp')}</p>
      <section className="card"><label className="uplift" htmlFor="floors">{t('floors')} <select id="floors" className="in" style={{ width: 80 }} value={model.floors} onChange={e => { setModel(setFloors(model, +e.target.value, master)); setDirty(true); }}>{Array.from({ length: MAX_FLOORS }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}</select></label></section>
      <section><div className="scroller"><table className="grid" id="tbl-floors">
        <thead><tr><th>{t('stageCol')}</th><th className="r">{t('areaSqft')}</th><th className="r">{t('upliftPct')}</th><th className="r">{t('toilets')}</th><th className="r">{t('kitchens')}</th></tr></thead>
        <tbody>{model.stages.map((sg, si) => <tr key={sg.id}>
          <td className="pad strong">{nm(sg.name)}</td>
          <td className="c-rate">{sg.kind === 'floor' ? <Num value={sg.area} blankZero label={`${t('areaSqft')} – ${nm(sg.name)}`} onChange={v => mutate(m => { m.stages[si].area = v; })} /> : <span className="pad" style={{ display: 'block', textAlign: 'right', color: 'var(--muted)' }}>·</span>}</td>
          <td className="c-qty"><Num value={sg.uplift} label={`${t('upliftPct')} – ${nm(sg.name)}`} onChange={v => mutate(m => { m.stages[si].uplift = v; })} /></td>
          {(['toilets', 'kitchens'] as const).map(k => <td key={k} className="c-qty">{sg.kind === 'floor' ? <Num value={est[sg.id]?.[k] || 0} blankZero label={`${t(k)} – ${nm(sg.name)}`} onChange={v => setEst(e => ({ ...e, [sg.id]: { ...(e[sg.id] || { toilets: 0, kitchens: 0 }), [k]: v } }))} /> : null}</td>)}
        </tr>)}</tbody>
        <tfoot><tr><td>{t('floorAreaTotal')}</td><td className="r num">{fmtq(totalArea)}</td><td colSpan={3} /></tr></tfoot>
      </table></div></section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="actions"><button type="button" className="btn primary" disabled={!totalArea} onClick={fill}>{t('estimate')}</button>
          <label className="check" style={{ fontSize: 13 }}><input type="checkbox" checked={overwrite} onChange={e => setOverwrite(e.target.checked)} /> <span>{t('overwrite')}</span></label></div>
        <p className="note">{t('estimateNote')}</p>
      </section>
    </>}

    {step === 'wall' && <BoundaryForm value={model.boundary} onChange={b => mutate(m => { fillBoundary(m, b); })} />}

    {step === 'elements' && <><p className="note">{t('elHelp')}</p><ElementTable elements={model.elements} rates={rates} used={used} onChange={next => mutate(m => { m.elements = next; })} /></>}
    {step === 'qty' && <><p className="note">{t('qtyHelp')}</p><QuantityGrid model={model} mutate={fn => mutate(m => fn(m))} /></>}

    {step === 'finish' && <>
      <p className="note">{t('finishHelp')}</p>
      {empty && <p className="banner edit">{t('emptyBuilding')}</p>}
      <QuantityGrid model={model} />
      <section className="card"><form className="form" onSubmit={e => { e.preventDefault(); createSheet(); }}>
        <div className="fld wide"><label htmlFor="ws-new">{t('newSheetName')}</label><input id="ws-new" className="in" value={name} maxLength={60} placeholder={`${t('wsDefault')} ${sheets.length + 1}`} onChange={e => setName(e.target.value)} /></div>
        <div className="fld"><label htmlFor="ws-card">{t('rateCard')}</label><select id="ws-card" className="in" value={card} onChange={e => setCard(e.target.value)}>{master.rateCards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <button className="btn primary" style={{ height: 38 }}>{t('createSheet')}</button>
      </form></section>
    </>}

    <div className="actions">
      {i > 0 && <button type="button" className="btn" onClick={() => setStep(STEPS[i - 1])}>← {t('prev')}</button>}
      {i < STEPS.length - 1 && <button type="button" className="btn primary" onClick={() => setStep(STEPS[i + 1])}>{t('next')} →</button>}
    </div>
  </main>;
}
