import { clone, type MasterData } from '@house-boq/engine';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { ArmButton, Loading, Shell, href, toast, useLoad } from '../lib';
import { MasterEditor } from './MasterEditor';
import { profileTabs } from './Projects';

export function Master({ profileId }: { profileId: string }) {
  const profiles = useLoad(() => api.profiles(), []), loaded = useLoad(() => api.master(profileId), [profileId]), status = useLoad(() => api.adminStatus(), []);
  const [m, setM] = useState<MasterData | null>(null), [dirty, setDirty] = useState(false);
  useEffect(() => { if (loaded.data) { setM(clone(loaded.data)); setDirty(false); } }, [loaded.data]);
  useEffect(() => { if (!dirty) return; const on = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on); }, [dirty]);
  const profile = profiles.data?.find(p => p.id === profileId);
  if (!m || !profiles.data || !status.data) return <Shell><Loading error={loaded.error || profiles.error || status.error} /></Shell>;

  // an admin can lock profiles' master data; signed in as admin, it stays editable
  const locked = status.data.locked && !status.data.admin;
  const change = (fn: (x: MasterData) => void) => { if (locked) return; const next = clone(m); fn(next); setM(next); setDirty(true); };
  const save = async () => {
    try { const s = await api.saveMaster(profileId, m); setM(clone(s)); setDirty(false); toast(t('saved')); }
    catch (e) { toast(String((e as Error).message)); status.reload(); }
  };

  return <Shell crumbs={[{ label: t('profiles'), href: '#/' }, { label: profile?.name || '' }]} tabs={profileTabs(profileId)} current="master"
    status={locked ? { s: 'saved', text: t('mdLocked') } : { s: dirty ? 'unsaved' : 'saved', text: t(dirty ? 'unsaved' : 'saved') }}
    actions={dirty ? <button type="button" className="btn primary" onClick={save}>{t('saveChanges')}</button> : null}>
    <main>
      <div className="pagehead">
        <div className="t"><h2>{t('masterData')}</h2><p className="note">{t('masterIntro')}</p></div>
        {!locked && <div className="actions">
          <ArmButton className="btn" label={t('resetDefaults')} confirm={t('resetStdConfirm')} onConfirm={async () => { try { const d = await api.resetMaster(profileId); setM(clone(d)); setDirty(false); } catch (e) { toast(String((e as Error).message)); } }} />
          <button type="button" className="btn primary" disabled={!dirty} onClick={save}>{t('saveChanges')}</button>
        </div>}
      </div>
      {locked && <p className="banner lock">{t('mdLockedNote')} <a href={href('admin')}>{t('admin')}</a></p>}
      {status.data.locked && status.data.admin && <p className="banner">{t('mdLockedAdmin')}</p>}
      <MasterEditor m={m} change={change} readOnly={locked} />
    </main>
  </Shell>;
}
