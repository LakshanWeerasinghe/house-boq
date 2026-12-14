import { MAX_FLOORS } from '@house-boq/engine';
import { useState } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { ftIn } from './BoundaryForm';
import { ArmButton, Loading, Shell, dateOf, go, href, money, useLoad, type Tab } from '../lib';

export function profileTabs(uid: string): Tab[] {
  return [{ id: 'projects', label: t('projects'), href: href('u', uid) }, { id: 'master', label: t('masterData'), href: href('u', uid, 'master') }];
}

export function Projects({ profileId }: { profileId: string }) {
  const profiles = useLoad(() => api.profiles(), []), { data, error, reload } = useLoad(() => api.projects(profileId), [profileId]);
  const [name, setName] = useState(''), [floors, setFloors] = useState(2), [kind, setKind] = useState<'house' | 'boundary'>('house'), [describe, setDescribe] = useState('');
  const profile = profiles.data?.find(p => p.id === profileId);
  if (!data || !profiles.data) return <Shell><Loading error={error || profiles.error} /></Shell>;
  if (!profile) return <Shell><main><p className="banner">{t('notFound')}</p></main></Shell>;
  const create = async () => {
    if (!name.trim()) return;
    const p = await api.createProject(profileId, { name: name.trim(), floors, kind });
    if (describe.trim()) {
      // the building page opens the assistant with this as its first message
      try { sessionStorage.setItem('boq.assist.' + p.id, JSON.stringify({ text: describe.trim(), command: kind === 'boundary' ? 'wall' : 'draft' })); } catch { /* storage blocked: no first message */ }
      go('u', profileId, 'p', p.id, 'building'); return;
    }
    go('u', profileId, 'p', p.id, kind === 'boundary' ? 'building' : 'plans');
  };
  return <Shell crumbs={[{ label: t('profiles'), href: '#/' }, { label: profile.name }]} tabs={profileTabs(profileId)} current="projects">
    <main>
      <div className="pagehead">
        <div className="t"><h2>{t('projects')}</h2><p className="note">{t('projectsIntro')}</p></div>
        <div className="actions"><button type="button" className="btn" onClick={async () => { await api.createProject(profileId, { sample: true }); reload(); }}>{t('addSample')}</button><button type="button" className="btn" onClick={async () => { await api.createProject(profileId, { sample: 'boundary' }); reload(); }}>{t('addSampleWall')}</button></div>
      </div>
      {!data.length && <p className="banner">{t('noProjects')}</p>}
      <div className="cards">
        {data.map(p => <div key={p.id} className="pcard click" onClick={() => go('u', profileId, 'p', p.id)}>
          <h3><a href={href('u', profileId, 'p', p.id)} style={{ color: 'inherit', textDecoration: 'none' }}>{p.name}</a>{p.hasProposal && <span className="pill">{t('proposalWaiting')}</span>}</h3>
          <div className="meta">{p.kind === 'boundary' ? `${t('kindBoundary')} · ${ftIn(p.length)}` : `${t('floorsN', { n: p.floors })} · ${t('nFiles', { n: p.files })}`} · {t('nSheets', { n: p.worksheets })}</div>
          {p.worksheets > 0 && <div><div className="meta">{t('latestTotal')}</div><div className="big num">{money(p.total)}</div></div>}
          {p.note && <div className="meta">{p.note}</div>}
          <div className="foot" onClick={e => e.stopPropagation()}>
            <span className="meta" style={{ marginRight: 'auto', alignSelf: 'center' }}>{t('updated')} {dateOf(p.updatedAt)}</span>
            <ArmButton className="btn sm danger" label={t('del')} confirm={t('delConfirm')} onConfirm={async () => { await api.deleteProject(p.id); reload(); }} />
          </div>
        </div>)}
        <form className="pcard new" onSubmit={e => { e.preventDefault(); create(); }}>
          <h3>{t('newProject')}</h3>
          <input className="in" value={name} maxLength={80} placeholder={t('projectName')} aria-label={t('projectName')} onChange={e => setName(e.target.value)} />
          <div className="seg" role="radiogroup" aria-label={t('projectKind')}>{(['house', 'boundary'] as const).map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} className={'btn sm' + (kind === k ? ' primary' : '')} onClick={() => setKind(k)}>{t(k === 'house' ? 'kindHouse' : 'kindBoundary')}</button>)}</div>
          {kind === 'house' && <label className="uplift">{t('floors')} <select className="in" style={{ width: 72 }} value={floors} onChange={e => setFloors(+e.target.value)}>{Array.from({ length: MAX_FLOORS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>}
          <label className="lbl" htmlFor="np-describe">{t('asstDescribe')}</label>
          <textarea id="np-describe" className="in describe" value={describe} maxLength={2000} placeholder={t(kind === 'boundary' ? 'asstDescribeWall' : 'asstDescribeHint')} onChange={e => setDescribe(e.target.value)} />
          <div className="foot"><button className="btn primary" disabled={!name.trim()}>{describe.trim() ? `✦ ${t('create')}` : t('create')}</button></div>
        </form>
      </div>
    </main>
  </Shell>;
}
