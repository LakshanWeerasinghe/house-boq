import { useRef, useState } from 'react';
import { api, saveFile, type Profile } from '../api';
import { t } from '../i18n';
import { ArmButton, Loading, Shell, go, href, slugify, toast, useLoad } from '../lib';

export function Home() {
  const { data, error, reload } = useLoad(() => api.profiles(), []);
  const [name, setName] = useState(''), [sample, setSample] = useState(true), [renaming, setRenaming] = useState<Profile | null>(null), [newName, setNewName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  if (!data) return <Shell><Loading error={error} /></Shell>;

  const create = async () => { if (!name.trim()) return; const p = await api.createProfile(name.trim(), sample); setName(''); go('u', p.id); };
  const exportIt = async (p: Profile) => saveFile(`house-boq-${slugify(p.name)}.json`, JSON.stringify(await api.exportProfile(p.id), null, 1), 'application/json');
  const importIt = async (f?: File) => {
    if (!f) return;
    try { await api.importProfile(JSON.parse(await f.text())); toast(t('imported')); reload(); } catch { toast(t('importFail')); }
    if (fileRef.current) fileRef.current.value = '';
  };
  return <Shell>
    <main>
      <div className="pagehead">
        <div className="t"><h2>{t('profiles')}</h2><p className="note">{t('profilesIntro')}</p></div>
        <div className="actions">
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => importIt(e.target.files?.[0])} />
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{t('importProfile')}</button>
        </div>
      </div>
      {!data.length && <p className="banner">{t('noProfiles')}</p>}
      <div className="cards">
        {data.map(p => <div key={p.id} className="pcard click" onClick={() => go('u', p.id)}>
          {renaming?.id === p.id
            ? <form className="form" onClick={e => e.stopPropagation()} onSubmit={async e => { e.preventDefault(); if (newName.trim()) await api.renameProfile(p.id, newName.trim()); setRenaming(null); reload(); }}>
                <input className="in" autoFocus value={newName} maxLength={60} aria-label={t('profileName')} onChange={e => setNewName(e.target.value)} />
                <button className="btn primary sm">{t('save')}</button>
              </form>
            : <h3><a href={href('u', p.id)} style={{ color: 'inherit', textDecoration: 'none' }}>{p.name}</a></h3>}
          <div className="meta">{t('nProjects', { n: p.projects || 0 })}</div>
          <div className="foot" onClick={e => e.stopPropagation()}>
            <button type="button" className="btn primary sm" onClick={() => go('u', p.id)}>{t('openProfile')}</button>
            <button type="button" className="btn sm" onClick={() => { setRenaming(p); setNewName(p.name); }}>{t('rename')}</button>
            <button type="button" className="btn sm" onClick={() => exportIt(p)}>{t('exportProfile')}</button>
            <ArmButton className="btn sm danger" label={t('del')} confirm={t('deleteProfileConfirm')} onConfirm={async () => { await api.deleteProfile(p.id); reload(); }} />
          </div>
        </div>)}
        <form className="pcard new" onSubmit={e => { e.preventDefault(); create(); }}>
          <h3>{t('newProfile')}</h3>
          <input className="in" value={name} maxLength={60} placeholder={t('profileName')} aria-label={t('profileName')} onChange={e => setName(e.target.value)} />
          <label className="check" style={{ fontSize: 13 }}><input type="checkbox" checked={sample} onChange={e => setSample(e.target.checked)} /> <span>{t('withSample')}</span></label>
          <div className="foot"><button className="btn primary" disabled={!name.trim()}>{t('create')}</button></div>
        </form>
      </div>
    </main>
  </Shell>;
}
