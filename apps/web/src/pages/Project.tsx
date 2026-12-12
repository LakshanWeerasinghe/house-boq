import type { MasterData } from '@house-boq/engine';
import { useRef, useState } from 'react';
import { api, saveFile, type Project, type SheetSummary } from '../api';
import { t } from '../i18n';
import { ArmButton, Loading, Shell, dateOf, go, href, money, slugify, toast, useLoad, type Tab } from '../lib';
import { Building } from './Building';
import { Plans } from './Plans';

export function projectTabs(uid: string, pid: string, wall = false): Tab[] {
  return (wall ? ['building', 'sheets'] : ['plans', 'building', 'sheets']).map(id => ({ id, label: t(wall && id === 'building' ? 'tab_wall' : 'tab_' + id), href: href('u', uid, 'p', pid, id) }));
}
export type ProjectCtx = { uid: string; sub: string; project: Project; master: MasterData; sheets: SheetSummary[]; setProject: (p: Project) => void; reload: () => void };

export function ProjectPage({ uid, pid, tab, sub }: { uid: string; pid: string; tab: string; sub: string }) {
  const profiles = useLoad(() => api.profiles(), []), proj = useLoad(() => api.project(pid), [pid]), master = useLoad(() => api.master(uid), [uid]), sheets = useLoad(() => api.sheets(pid), [pid]);
  if (!proj.data || !master.data || !sheets.data || !profiles.data) return <Shell><Loading error={proj.error || master.error || sheets.error || profiles.error} /></Shell>;
  const profile = profiles.data.find(p => p.id === uid), project = proj.data;
  const wall = project.model.kind === 'boundary';
  const cur = tab && !(wall && tab === 'plans') ? tab : sheets.data.length ? 'sheets' : wall ? 'building' : 'plans';
  const ctx: ProjectCtx = { uid, sub, project, master: master.data, sheets: sheets.data, setProject: p => proj.setData(p), reload: () => { proj.reload(); sheets.reload(); } };
  return <Shell crumbs={[{ label: t('profiles'), href: '#/' }, { label: profile?.name || '', href: href('u', uid) }, { label: project.name }]} tabs={projectTabs(uid, pid, wall)} current={cur}>
    {cur === 'plans' ? <Plans {...ctx} /> : cur === 'building' ? <Building {...ctx} /> : <Sheets {...ctx} />}
  </Shell>;
}

function Sheets({ uid, project, master, sheets, reload }: ProjectCtx) {
  const [name, setName] = useState(''), [card, setCard] = useState(master.rateCards[0]?.id || ''), fileRef = useRef<HTMLInputElement>(null);
  const open = (id: string) => go('u', uid, 'p', project.id, 'w', id);
  const create = async () => { const d = await api.createSheet(project.id, { name: name.trim() || `${t('wsDefault')} ${sheets.length + 1}`, rateCardId: card }); open(d.id); };
  const dup = async (s: SheetSummary) => { const d = await api.sheet(s.id); await api.createSheet(project.id, { name: `${s.name} ${t('copy')}`, data: d.data }); reload(); };
  const exportIt = async (s: SheetSummary) => { const d = await api.sheet(s.id); saveFile(`boq-${slugify(s.name)}.json`, JSON.stringify({ kind: 'house-boq-worksheet', version: 1, name: d.name, data: d.data }, null, 1), 'application/json'); };
  const importIt = async (f?: File) => {
    if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.kind !== 'house-boq-worksheet' || !j.data?.stages) throw new Error('kind'); await api.createSheet(project.id, { name: String(j.name || f.name), data: j.data }); toast(t('imported')); reload(); }
    catch { toast(t('importFail')); }
    if (fileRef.current) fileRef.current.value = '';
  };
  const max = Math.max(1, ...sheets.map(s => s.total));
  return <main>
    <div className="pagehead">
      <div className="t"><h2>{t('tab_sheets')}</h2><p className="note">{t('sheetsIntro')}</p></div>
      <div className="actions"><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => importIt(e.target.files?.[0])} /><button type="button" className="btn" onClick={() => fileRef.current?.click()}>{t('importSheet')}</button></div>
    </div>
    {!sheets.length && <p className="banner">{t('noSheets')}</p>}
    <div className="cards">
      {sheets.map(s => <div key={s.id} className="pcard click" onClick={() => open(s.id)}>
        <h3><a href={href('u', uid, 'p', project.id, 'w', s.id)} style={{ color: 'inherit', textDecoration: 'none' }}>{s.name}</a></h3>
        <div className="big num">{money(s.total)}</div>
        <div className="bar" style={{ gridColumn: 'auto' }}><i className="m" style={{ width: (s.total / max * 100).toFixed(1) + '%' }} /></div>
        <div className="meta">{t('updated')} {dateOf(s.updatedAt)}</div>
        <div className="foot" onClick={e => e.stopPropagation()}>
          <button type="button" className="btn primary sm" onClick={() => open(s.id)}>{t('open')}</button>
          <button type="button" className="btn sm" onClick={() => dup(s)}>{t('dup')}</button>
          <button type="button" className="btn sm" onClick={() => exportIt(s)}>{t('exportSheet')}</button>
          <ArmButton className="btn sm danger" label={t('del')} confirm={t('delConfirm')} onConfirm={async () => { await api.deleteSheet(s.id); toast(t('sheetDeleted')); reload(); }} />
        </div>
      </div>)}
      <form className="pcard new" onSubmit={e => { e.preventDefault(); create(); }}>
        <h3>{t('fromBuilding')}</h3>
        <input className="in" value={name} maxLength={60} placeholder={t('newSheetName')} aria-label={t('newSheetName')} onChange={e => setName(e.target.value)} />
        <label className="uplift" style={{ flexWrap: 'wrap' }}>{t('rateCard')} <select className="in" style={{ flex: '1 1 140px', width: 'auto' }} value={card} onChange={e => setCard(e.target.value)}>{master.rateCards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="foot"><button className="btn primary">{t('createSheet')}</button></div>
      </form>
    </div>
  </main>;
}
