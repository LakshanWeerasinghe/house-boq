import { applyMaster, clone, diffMaster, ensureRows, totals, type MasterData, type Payment, type Worksheet } from '@house-boq/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, saveFile, type SheetDoc } from '../api';
import { nm, t } from '../i18n';
import { ArmButton, Loading, Modal, Shell, fmtq, go, href, money, slugify, toast, useLoad, type Tab } from '../lib';
import { buildCsv, loadFonts, pdfBlob, renderReport, type PdfOpts } from '../pdf';
import { Costs, Overview, Payments, Prices, Quantities, Settings, StageView, type WsProps } from '../ws/views';
import { Assistant } from '../chat/Assistant';

type Edit = { name: string; data: Worksheet; dirty: boolean };
const draftKey = (id: string) => 'boq.draft.' + id;
function readDraft(id: string): Edit | null { try { const d = JSON.parse(sessionStorage.getItem(draftKey(id)) || 'null'); return d && d.data?.stages ? d : null; } catch { return null; } }
function writeDraft(id: string, e: Edit | null) { try { if (e) sessionStorage.setItem(draftKey(id), JSON.stringify(e)); else sessionStorage.removeItem(draftKey(id)); } catch { /* storage full or blocked: the draft just is not kept */ } }

export function WorksheetPage({ uid, pid, wid, tab }: { uid: string; pid: string; wid: string; tab: string }) {
  const profiles = useLoad(() => api.profiles(), []), proj = useLoad(() => api.project(pid), [pid]), sheets = useLoad(() => api.sheets(pid), [pid]), loaded = useLoad(() => api.sheet(wid), [wid]);
  const [doc, setDoc] = useState<SheetDoc | null>(null), [edit, setEdit] = useState<Edit | null>(null), [pdf, setPdf] = useState(false), [upd, setUpd] = useState<MasterData | null>(null), [assist, setAssist] = useState(false);
  const editRef = useRef<Edit | null>(null); editRef.current = edit;
  useEffect(() => { if (!loaded.data) return; setDoc(loaded.data); const d = readDraft(wid); if (d) { setEdit(d); if (d.dirty) toast(t('draftBack')); } /* eslint-disable-next-line */ }, [loaded.data]);
  useEffect(() => { if (!edit?.dirty) return; const on = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on); }, [edit?.dirty]);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  const S = edit ? edit.data : doc?.data, T = useMemo(() => S ? totals(S) : null, [S]);
  if (!doc || !S || !T || !proj.data || !sheets.data || !profiles.data) return <Shell><Loading error={loaded.error || proj.error || sheets.error || profiles.error} /></Shell>;

  const project = proj.data, profile = profiles.data.find(p => p.id === uid), link = (id: string) => href('u', uid, 'p', pid, 'w', wid, id);
  /* always work from the latest edit, so an Undo pressed later does not replay an older copy */
  const mutate = (fn: (s: Worksheet) => void) => { const cur = editRef.current; if (!cur) return; const next = clone(cur.data); fn(next); ensureRows(next); const e = { ...cur, data: next, dirty: true }; editRef.current = e; setEdit(e); writeDraft(wid, e); };
  const enterEdit = (data = doc.data, dirty = false) => { const e = { name: doc.name, data: clone(data), dirty }; setEdit(e); writeDraft(wid, e); };
  const save = async () => { if (!edit) return; const d = await api.saveSheet(wid, { name: edit.name.trim() || doc.name, data: edit.data }); setDoc(d); setEdit(null); writeDraft(wid, null); sheets.reload(); toast(t('savedToast')); };
  const discard = () => { setEdit(null); writeDraft(wid, null); toast(t('discarded')); };
  /* the assistant's edited copy becomes unsaved edits, reviewed and saved like any other edit */
  const takeAssistant = (data: Worksheet) => {
    const cur = editRef.current, e = cur ? { ...cur, data: clone(data), dirty: true } : { name: doc.name, data: clone(data), dirty: true };
    editRef.current = e; setEdit(e); writeDraft(wid, e);
  };
  const setPayments = async (p: Payment[]) => { proj.setData({ ...project, payments: p }); await api.patchProject(pid, { payments: p }); };
  const name = edit ? edit.name : doc.name, fileBase = slugify(name);

  const si = S.stages.findIndex(s => s.id === tab);
  const tabs: Tab[] = [{ id: 'overview', label: t('ws_overview'), href: link('overview') }, ...S.stages.map(s => ({ id: s.id, label: nm(s.name), href: link(s.id) })), { id: 'sep', label: '', href: '', sep: true },
    ...['takeoff', 'costs', 'prices', 'settings', 'payments'].map(id => ({ id, label: t('ws_' + id), href: link(id) }))];
  const props: WsProps = { S, T, edit: !!edit, mutate, link, payments: project.payments || [], setPayments, sheets: sheets.data, curId: wid, sheetHref: id => href('u', uid, 'p', pid, 'w', id) };
  const status = edit ? (edit.dirty ? 'unsaved' : 'editing') : 'saved';
  const tail = <>
    <button type="button" className={'btn asst-btn' + (assist ? ' primary' : '')} aria-pressed={assist} onClick={() => setAssist(!assist)}>✦ {t('asst')}</button>
    <button type="button" className="btn" onClick={() => setPdf(true)}>{t('printPdf')}</button>
    <button type="button" className="btn" onClick={() => { saveFile(`boq-${fileBase}.csv`, buildCsv(S), 'text/csv;charset=utf-8'); toast(t('exported')); }}>{t('exportCsv')}</button>
    <span className="spacer" /><span className="ws-total num"><small>{t('grand')}</small><span id="ws-grand">{money(T.grand)}</span></span>
  </>;

  return <Shell crumbs={[{ label: t('profiles'), href: '#/' }, { label: profile?.name || '', href: href('u', uid) }, { label: project.name, href: href('u', uid, 'p', pid, 'sheets') }, { label: name }]}
    tabs={tabs} current={si >= 0 ? S.stages[si].id : tab} status={{ s: status, text: t('s_' + status) }}
    actions={edit ? <><button type="button" className="btn primary" onClick={save}>{t('save')}</button><button type="button" className="btn" onClick={discard}>{t('discard')}</button></> : null}>
    {edit ? <>
      <div className="sheetbar"><label htmlFor="ws-name">{t('editingLbl')}</label>
        <input className="ws-name" id="ws-name" type="text" maxLength={60} aria-label={t('wsName')} value={edit.name} onChange={e => { const x = { ...edit, name: e.target.value, dirty: true }; setEdit(x); writeDraft(wid, x); }} />
        <button type="button" className="btn primary" onClick={save}>{t('save')}</button>
        {edit.dirty ? <ArmButton className="btn" label={t('discard')} confirm={t('discardConfirm')} onConfirm={discard} /> : <button type="button" className="btn" onClick={discard}>{t('discard')}</button>}{tail}</div>
      <p className="banner edit">{t('editNote')}</p>
    </> : <>
      <div className="sheetbar"><label>{t('worksheet')}</label><span className="strong" style={{ fontSize: 15 }}>{doc.name}</span>
        <button type="button" className="btn primary" onClick={() => enterEdit()}>{t('edit')}</button>
        <button type="button" className="btn" onClick={async () => { const d = await api.createSheet(pid, { name: `${doc.name} ${t('copy')}`, data: doc.data }); go('u', uid, 'p', pid, 'w', d.id); }}>{t('dup')}</button>
        <button type="button" className="btn" onClick={async () => setUpd(await api.master(uid))}>{t('updateMaster')}</button>{tail}</div>
      <p className="banner">{t('viewNote')}</p>
    </>}
    {assist && <Assistant kind="worksheet" id={wid} base={S} onApply={d => takeAssistant(d as Worksheet)} onClose={() => setAssist(false)} />}
    <main>
      {tab === 'overview' ? <Overview {...props} /> : si >= 0 ? <StageView {...props} si={si} /> : tab === 'takeoff' ? <Quantities {...props} /> : tab === 'costs' ? <Costs {...props} />
        : tab === 'prices' ? <Prices {...props} /> : tab === 'settings' ? <Settings {...props} /> : tab === 'payments' ? <Payments {...props} /> : <Overview {...props} />}
    </main>
    {pdf && <PdfDialog S={S} name={name} payments={project.payments || []} fileBase={fileBase} onClose={() => setPdf(false)} />}
    {upd && <UpdateDialog S={doc.data} master={upd} onClose={() => setUpd(null)} onApply={card => { enterEdit(applyMaster(doc.data, upd, card), true); setUpd(null); toast(t('updDone')); }} />}
  </Shell>;
}

/* ---------- take today's master data into this worksheet ---------- */
function UpdateDialog({ S, master, onClose, onApply }: { S: Worksheet; master: MasterData; onClose: () => void; onApply: (cardId: string) => void }) {
  const [card, setCard] = useState(master.rateCards.some(c => c.id === S.rateCard?.id) ? S.rateCard.id : master.rateCards[0].id);
  const diff = useMemo(() => diffMaster(S, master, card), [S, master, card]);
  const show = (v: number | string) => typeof v === 'number' ? fmtq(v) : v === '' ? t('updNew') : v;
  return <Modal title={t('updTitle')} onClose={onClose} footer={<><span className="grow">{diff.length ? '' : t('updNone')}</span><button type="button" className="btn" onClick={onClose}>{t('cancel')}</button><button type="button" className="btn primary" disabled={!diff.length && card === S.rateCard?.id} onClick={() => onApply(card)}>{t('updApply', { n: diff.length })}</button></>}>
    <p className="note">{t('updIntro')}</p>
    <label className="uplift">{t('rateCard')} <select className="in" style={{ width: 'auto', minWidth: 220 }} value={card} onChange={e => setCard(e.target.value)}>{master.rateCards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {diff.length > 0 && <div className="scroller"><table className="cmp" id="tbl-upd">
      <thead><tr><th>{t('what')}</th><th>{t('item')}</th><th className="r">{t('updFrom')}</th><th className="r">{t('updTo')}</th></tr></thead>
      <tbody>{diff.map((d, i) => <tr key={i}><td className="pad"><span className="tagc">{t('d_' + d.kind)}</span></td><td className="pad">{nm(d.name)}</td><td className="pad r num">{show(d.from)}</td><td className="pad r num strong">{show(d.to)}</td></tr>)}</tbody>
    </table></div>}
  </Modal>;
}

/* ---------- PDF ---------- */
function PdfDialog({ S, name, payments, fileBase, onClose }: { S: Worksheet; name: string; payments: Payment[]; fileBase: string; onClose: () => void }) {
  const [o, setO] = useState<PdfOpts>({ parts: 'both', charges: true, summary: true, qty: false, costs: false, pay: false, stages: S.stages.map(() => true) });
  const [pages, setPages] = useState<HTMLCanvasElement[]>([]), [idx, setIdx] = useState(0), [ready, setReady] = useState(false), paper = useRef<HTMLDivElement>(null);
  useEffect(() => { let live = true; loadFonts().then(() => { if (live) setReady(true); }, () => { if (live) setReady(true); }); return () => { live = false; }; }, []);
  useEffect(() => { if (!ready) return; const p = renderReport(S, name, payments, o); setPages(p); setIdx(i => Math.max(0, Math.min(i, p.length - 1))); }, [ready, o, S, name, payments]);
  useEffect(() => { const el = paper.current; if (!el) return; el.innerHTML = ''; if (pages[idx]) el.appendChild(pages[idx]); }, [pages, idx]);
  const save = async () => {
    try { const tag = (o.parts === 'mat' ? '-materials' : o.parts === 'lab' ? '-labour' : '') + (o.charges ? '' : '-no-prices'); saveFile(`boq-${fileBase}${tag}.pdf`, await pdfBlob(pages), 'application/pdf'); toast(t('pdfSaved')); }
    catch { toast(t('exportFail')); }
  };
  const check = (key: 'charges' | 'summary' | 'qty' | 'costs' | 'pay', label: string, disabled = false) => <label><input type="checkbox" id={'pdf-' + key} checked={!!o[key] && !disabled} disabled={disabled} onChange={e => setO({ ...o, [key]: e.target.checked })} /> <span>{label}</span></label>;
  return <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal" style={{ width: 'min(880px,100%)' }} role="dialog" aria-modal="true" aria-label={t('pdfTitle')}>
    <div className="dlg-h"><h3>{t('pdfTitle')}</h3><button type="button" className="btn sm" onClick={onClose}>{t('close')}</button></div>
    <div className="dlg-b"><div className="opts">
      <fieldset><legend>{t('pagesLbl')}</legend>{(['both', 'mat', 'lab'] as const).map(v => <label key={v}><input type="radio" name="pdf-parts" id={'pdf-parts-' + v} checked={o.parts === v} onChange={() => setO({ ...o, parts: v })} /> <span>{t(v === 'both' ? 'pBoth' : v === 'mat' ? 'pMat' : 'pLab')}</span></label>)}</fieldset>
      <fieldset><legend>{t('optLbl')}</legend>{check('charges', t('showCharges'))}{check('summary', t('incSummary'), !o.charges)}{check('qty', t('ws_takeoff'))}{check('costs', t('incCosts'), !o.charges)}{check('pay', t('incPay'))}</fieldset>
      <fieldset><legend>{t('stagesLbl')}</legend>{S.stages.map((sg, i) => <label key={sg.id}><input type="checkbox" checked={o.stages[i] !== false} onChange={e => setO({ ...o, stages: o.stages.map((v, j) => j === i ? e.target.checked : v) })} /> <span>{nm(sg.name)}</span></label>)}</fieldset>
    </div><div className="prev"><div className="paper" ref={paper} /><div className="nav"><button type="button" className="btn" disabled={idx <= 0} onClick={() => setIdx(idx - 1)}>{t('prev')}</button><span id="pdf-count">{ready ? t('pageOf').replace('{a}', String(pages.length ? idx + 1 : 0)).replace('{b}', String(pages.length)) : t('building')}</span><button type="button" className="btn" disabled={idx >= pages.length - 1} onClick={() => setIdx(idx + 1)}>{t('next')}</button></div></div></div>
    <div className="dlg-f"><span className="grow" /><button type="button" className="btn primary" id="pdf-save" disabled={!pages.length} onClick={save}>{t('savePdf')}</button></div>
  </div></div>;
}
