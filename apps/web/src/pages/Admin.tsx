import { clone, isMasterData, type MasterData, type StandardDiff } from '@house-boq/engine';
import { useEffect, useRef, useState } from 'react';
import { api, saveFile, setAdminToken, type AdminProfile, type AdminStatus } from '../api';
import { nm, t } from '../i18n';
import { ArmButton, Loading, Modal, Shell, dateOf, fmtq, href, today, toast, useLoad, type Tab } from '../lib';
import { MasterEditor } from './MasterEditor';

const TABS = ['master', 'profiles', 'settings'] as const;
type AdminTab = typeof TABS[number];
const adminTabs = (): Tab[] => TABS.map(id => ({ id, label: t('adm_' + id), href: href('admin', id) }));
const shown = (v: number | string) => typeof v === 'number' ? fmtq(v) : v;

/** The admin area: the standard master data, pushing it to profiles, and the lock and PIN that guard master data. */
export function Admin({ tab }: { tab: string }) {
  const status = useLoad(() => api.adminStatus(), []);
  const cur: AdminTab = (TABS as readonly string[]).includes(tab) ? tab as AdminTab : 'master';
  if (!status.data) return <Shell crumbs={[{ label: t('admin') }]}><Loading error={status.error} /></Shell>;
  const st = status.data;
  if (!st.admin) return <Shell crumbs={[{ label: t('admin') }]}><SignIn onDone={status.reload} /></Shell>;
  const signOut = async () => { await api.adminLogout().catch(() => {}); setAdminToken(''); status.reload(); };
  return <Shell crumbs={[{ label: t('admin') }]} tabs={adminTabs()} current={cur}
    actions={st.pinSet ? <button type="button" className="btn sm" onClick={signOut}>{t('signOut')}</button> : null}>
    {cur === 'master' && <StandardMaster />}
    {cur === 'profiles' && <PushToProfiles />}
    {cur === 'settings' && <Settings st={st} onChange={status.reload} />}
  </Shell>;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr('');
    try { const r = await api.adminLogin(pin); setAdminToken(r.token); onDone(); }
    catch (e) { setErr(String((e as Error).message)); setPin(''); }
    setBusy(false);
  };
  return <main>
    <form className="card signin" onSubmit={e => { e.preventDefault(); submit(); }}>
      <h2>{t('admin')}</h2>
      <p className="note">{t('pinAsk')}</p>
      <div className="fld"><label htmlFor="pin">{t('adminPin')}</label>
        <input id="pin" className="in" type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} maxLength={12} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} /></div>
      {err && <p className="banner edit" role="alert">{err}</p>}
      <div className="foot"><a className="btn" href="#/">{t('cancel')}</a><button className="btn primary" disabled={busy || pin.length < 4}>{t('signIn')}</button></div>
    </form>
  </main>;
}

/* ---------- the standard master data ---------- */
function StandardMaster() {
  const loaded = useLoad(() => api.standard(), []), profiles = useLoad(() => api.profiles(), []);
  const [m, setM] = useState<MasterData | null>(null), [dirty, setDirty] = useState(false), [from, setFrom] = useState(''), [ver, setVer] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (loaded.data) { setM(clone(loaded.data)); setDirty(false); } }, [loaded.data]);
  useEffect(() => { if (!dirty) return; const on = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on); }, [dirty]);
  if (!m || !profiles.data) return <Loading error={loaded.error || profiles.error} />;

  // a whole new set (reset, copied, imported) remounts the editor so it starts on its first rate card
  const replace = (d: MasterData, isDirty: boolean) => { setM(clone(d)); setDirty(isDirty); setVer(v => v + 1); };
  const change = (fn: (x: MasterData) => void) => { const next = clone(m); fn(next); setM(next); setDirty(true); };
  const save = async () => { try { replace(await api.saveStandard(m), false); toast(t('saved')); } catch (e) { toast(String((e as Error).message)); } };
  const importIt = async (f?: File) => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()), mm = data?.kind === 'house-boq-profile' ? data.master : data?.kind === 'house-boq-master' ? data.master : data;
      if (!isMasterData(mm)) throw new Error();
      replace(mm, true); toast(t('mdImported'));
    } catch { toast(t('mdImportFail')); }
    if (fileRef.current) fileRef.current.value = '';
  };

  return <main>
    <div className="pagehead">
      <div className="t"><h2>{t('stdTitle')}</h2><p className="note">{t('stdIntro')}</p></div>
      <div className="actions">
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => importIt(e.target.files?.[0])} />
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{t('mdImport')}</button>
        <button type="button" className="btn" onClick={() => saveFile(`house-boq-master-data-${today()}.json`, JSON.stringify({ kind: 'house-boq-master', version: 1, exportedAt: Date.now(), master: m }, null, 1), 'application/json')}>{t('mdExport')}</button>
        <ArmButton className="btn" label={t('stdReset')} confirm={t('resetConfirm')} onConfirm={async () => { replace(await api.resetStandard(), false); toast(t('stdResetDone')); }} />
        <button type="button" className="btn primary" disabled={!dirty} onClick={save}>{t('saveChanges')}</button>
      </div>
    </div>
    {profiles.data.length > 0 && <div className="form card" style={{ marginBottom: 14 }}>
      <div className="fld wide"><label htmlFor="from">{t('stdFromLbl')}</label>
        <select id="from" className="in" value={from} onChange={e => setFrom(e.target.value)}><option value="">{t('stdFromPick')}</option>{profiles.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <ArmButton className="btn" label={t('stdFromBtn')} confirm={t('stdFromConfirm')} onConfirm={async () => { if (!from) return; replace(await api.standardFrom(from), false); toast(t('stdFromDone')); }} />
    </div>}
    {dirty && <p className="banner edit">{t('stdUnsaved')}</p>}
    <MasterEditor key={ver} m={m} change={change} />
  </main>;
}

/* ---------- pushing the standard to profiles ---------- */
function PushToProfiles() {
  const { data, error, reload } = useLoad(() => api.adminProfiles(), []);
  const [sel, setSel] = useState<Record<string, boolean>>({}), [cmp, setCmp] = useState<AdminProfile | null>(null);
  if (!data) return <Loading error={error} />;
  const ids = data.filter(p => sel[p.id]).map(p => p.id), all = data.length > 0 && ids.length === data.length;
  const push = async (mode: 'prices' | 'replace', only?: string[]) => {
    const r = await api.push(only || ids, mode);
    toast(t(mode === 'prices' ? 'pushedPrices' : 'pushedAll', { n: r.updated })); setSel({}); reload();
  };
  const undo = async (p: AdminProfile) => { await api.undoPush(p.id); toast(t('undone', { name: p.name })); reload(); };

  return <main>
    <div className="pagehead"><div className="t"><h2>{t('pushTitle')}</h2><p className="note">{t('pushIntro')}</p></div></div>
    {!data.length ? <p className="banner">{t('noProfiles')}</p> : <>
      <div className="pushbar">
        <span className="note">{t('nSelected', { n: ids.length })}</span>
        <ArmButton className="btn primary" label={t('pushPricesBtn')} confirm={t('pushPricesConfirm', { n: ids.length })} onConfirm={() => ids.length && push('prices')} />
        <ArmButton className="btn danger" label={t('pushAllBtn')} confirm={t('pushAllConfirm', { n: ids.length })} onConfirm={() => ids.length && push('replace')} />
      </div>
      <div className="scroller"><table className="master" id="tbl-push">
        <thead><tr>
          <th className="c-chk"><input type="checkbox" checked={all} aria-label={t('selectAll')} onChange={e => setSel(e.target.checked ? Object.fromEntries(data.map(p => [p.id, true])) : {})} /></th>
          <th>{t('profileName')}</th><th className="r">{t('projects')}</th><th className="r">{t('pricesDiff')}</th><th className="r">{t('otherDiff')}</th><th />
        </tr></thead>
        <tbody>{data.map(p => <tr key={p.id}>
          <td className="c-chk"><input type="checkbox" checked={!!sel[p.id]} aria-label={p.name} onChange={e => setSel(s => ({ ...s, [p.id]: e.target.checked }))} /></td>
          <td className="pad"><a href={href('u', p.id, 'master')}>{p.name}</a></td>
          <td className="pad r num">{p.projects}</td>
          <td className="pad r num">{p.prices ? <b>{p.prices}</b> : <span className="ok">{t('matches')}</span>}</td>
          <td className="pad r num">{p.other || '–'}</td>
          <td className="pad"><div className="acts">
            <button type="button" className="btn sm" disabled={!p.prices && !p.other} onClick={() => setCmp(p)}>{t('compare')}</button>
            {p.previousAt && <ArmButton className="btn sm" label={t('undoPush')} confirm={t('undoConfirm', { d: dateOf(p.previousAt) })} onConfirm={() => undo(p)} />}
          </div></td>
        </tr>)}</tbody>
      </table></div>
      <p className="note" style={{ marginTop: 10 }}>{t('pushNote')}</p>
    </>}
    {cmp && <Compare p={cmp} onClose={() => setCmp(null)} onPush={async mode => { setCmp(null); await push(mode, [cmp.id]); }} />}
  </main>;
}

function Compare({ p, onClose, onPush }: { p: AdminProfile; onClose: () => void; onPush: (mode: 'prices' | 'replace') => void }) {
  const { data, error } = useLoad(() => api.adminDiff(p.id), [p.id]);
  const row = (d: StandardDiff, i: number) => <tr key={i} className={d.replaceOnly ? 'muted' : ''}>
    <td className="pad">{t('d_' + d.kind)}{d.replaceOnly && <span className="tag">{t('replaceOnly')}</span>}</td>
    <td className="pad">{nm(d.name)}{d.card && <span className="src"> · {d.card}</span>}</td>
    <td className="pad r num">{d.from === '' ? <i className="src">{t('updNew')}</i> : shown(d.from)}</td>
    <td className="pad r num">{shown(d.to)}</td>
  </tr>;
  return <Modal title={t('compareTitle', { name: p.name })} onClose={onClose} wide
    footer={<>
      <button type="button" className="btn" onClick={onClose}>{t('close')}</button>
      <ArmButton className="btn danger" label={t('pushAllOne')} confirm={t('pushAllConfirm', { n: 1 })} onConfirm={() => onPush('replace')} />
      <button type="button" className="btn primary" disabled={!p.prices} onClick={() => onPush('prices')}>{t('pushPricesOne', { n: p.prices })}</button>
    </>}>
    {!data ? <Loading error={error} /> : <div className="scroller"><table className="master">
      <thead><tr><th>{t('what')}</th><th>{t('item')}</th><th className="r">{t('inProfile')}</th><th className="r">{t('inStandard')}</th></tr></thead>
      <tbody>{data.map(row)}</tbody>
    </table></div>}
  </Modal>;
}

/* ---------- lock and PIN ---------- */
function Settings({ st, onChange }: { st: AdminStatus; onChange: () => void }) {
  const [pin, setPin] = useState(''), [pin2, setPin2] = useState('');
  const apply = async (body: { locked?: boolean; pin?: string | null }, msg: string) => {
    try { const r = await api.adminSettings(body); if (r.token) setAdminToken(r.token); else if ('pin' in body && !body.pin) setAdminToken(''); toast(msg); setPin(''); setPin2(''); onChange(); }
    catch (e) { toast(String((e as Error).message)); }
  };
  const pinValid = /^\d{4,12}$/.test(pin) && pin === pin2;
  return <main>
    <div className="pagehead"><div className="t"><h2>{t('adm_settings')}</h2></div></div>
    <section className="card">
      <h3>{t('lockTitle')}</h3>
      <label className="check"><input type="checkbox" checked={st.locked} onChange={e => apply({ locked: e.target.checked }, t(e.target.checked ? 'lockedOn' : 'lockedOff'))} /> <span>{t('lockLbl')}</span></label>
      <p className="note">{t('lockNote')}</p>
      {st.locked && !st.pinSet && <p className="banner edit">{t('lockNoPin')}</p>}
    </section>
    <section className="card">
      <h3>{t('adminPin')}</h3>
      <p className="note">{t(st.pinSet ? 'pinIsSet' : 'pinNotSet')}</p>
      <form className="form" onSubmit={e => { e.preventDefault(); if (pinValid) apply({ pin }, t('pinSaved')); }}>
        <div className="fld"><label htmlFor="pin1">{t(st.pinSet ? 'pinNew' : 'pinChoose')}</label><input id="pin1" className="in" type="password" inputMode="numeric" autoComplete="new-password" value={pin} maxLength={12} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} /></div>
        <div className="fld"><label htmlFor="pin2">{t('pinAgain')}</label><input id="pin2" className="in" type="password" inputMode="numeric" autoComplete="new-password" value={pin2} maxLength={12} onChange={e => setPin2(e.target.value.replace(/\D/g, ''))} /></div>
        <button className="btn primary" style={{ height: 38 }} disabled={!pinValid}>{t(st.pinSet ? 'pinChange' : 'pinSet')}</button>
        {st.pinSet && <ArmButton className="btn danger" label={t('pinRemove')} confirm={t('pinRemoveConfirm')} onConfirm={() => apply({ pin: null }, t('pinRemoved'))} />}
      </form>
      {pin.length > 0 && pin2.length > 0 && pin !== pin2 && <p className="hint">{t('pinMismatch')}</p>}
      <p className="note" style={{ marginTop: 10 }}>{t('pinForgot')}</p>
    </section>
  </main>;
}
