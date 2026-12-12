import { TK_DEFS, applyProposal, clone, num, type Confidence, type Proposal } from '@house-boq/engine';
import { useEffect, useRef, useState } from 'react';
import { api, type FileRec, type Project, type Run, type RunLog } from '../api';
import { nm, t } from '../i18n';
import { ArmButton, Modal, Num, fmtq, go, href, toast } from '../lib';
import type { ProjectCtx } from './Project';

const mmss = (ms: number) => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); };
const Conf = ({ c }: { c?: Confidence }) => c ? <span className={'conf ' + c}>{t('c_' + c)}</span> : null;

export function Plans({ uid, project, master, setProject }: ProjectCtx) {
  const [busy, setBusy] = useState(''), [errors, setErrors] = useState<string[]>([]), [over, setOver] = useState(false), [hint, setHint] = useState('');
  const [run, setRun] = useState<Run | null>(null), [log, setLog] = useState<RunLog[]>([]), [view, setView] = useState<{ file: FileRec; page: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null), termRef = useRef<HTMLDivElement>(null), streamRef = useRef<EventSource | null>(null);
  const active = !!run && (run.status === 'running' || run.status === 'preparing');

  /* follow a run: replay its log, then stream new lines until it ends. One stream at a time, closed on unmount.
     On a dropped connection the browser reconnects by itself; the server replays the log and `seen` drops repeats. */
  const stopStream = () => { streamRef.current?.close(); streamRef.current = null; };
  const follow = (r: Run) => {
    stopStream(); setRun(r); setLog(r.log || []);
    if (r.endedAt) return;
    const es = new EventSource(`/api/runs/${encodeURIComponent(r.id)}/events`), seen = new Set((r.log || []).map(e => e.t + e.text));
    streamRef.current = es;
    es.addEventListener('log', ev => {
      let e: RunLog; try { e = JSON.parse((ev as MessageEvent).data) as RunLog; } catch { return; }
      if (seen.has(e.t + e.text)) return; seen.add(e.t + e.text); setLog(l => [...l, e]);
    });
    es.addEventListener('end', () => {
      es.close(); if (streamRef.current === es) streamRef.current = null;
      Promise.all([api.latestRun(project.id), api.project(project.id)])
        .then(([latest, p]) => { if (latest) setRun(latest); setProject(p); })
        .catch(e => toast(String((e as Error).message || e)));
    });
  };
  useEffect(() => {
    let live = true;
    api.latestRun(project.id).then(r => { if (live && r) follow(r); }).catch(() => {});
    return () => { live = false; stopStream(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);
  useEffect(() => { const el = termRef.current; if (el) el.scrollTop = el.scrollHeight; }, [log.length]);

  const upload = async (list: FileList | File[] | null) => {
    const files = Array.from(list || []); if (!files.length) return;
    const errs: string[] = []; let latest = project;
    for (const f of files) {
      setBusy(t('uploading', { name: f.name }));
      try { const r = await api.upload(project.id, f); latest = { ...latest, files: r.files }; setProject(latest); r.failed.forEach(x => errs.push(t('uploadFail', x))); }
      catch (e) { errs.push(t('uploadFail', { name: f.name, error: String((e as Error).message) })); }
    }
    setBusy(''); setErrors(errs); if (inputRef.current) inputRef.current.value = '';
  };
  const start = async () => { try { follow(await api.startRun(project.id, hint)); } catch (e) { toast(String((e as Error).message)); } };
  const openSource = (source?: string) => {
    if (!source) return; const s = source.toLowerCase();
    const file = project.files.slice().sort((a, b) => b.name.length - a.name.length).find(f => s.includes(f.name.toLowerCase()) || s.includes(f.name.toLowerCase().replace(/\.[a-z0-9]+$/, '')));
    if (!file) return; const m = /\bp(?:age)?\.?\s*(\d+)/i.exec(source.slice(s.indexOf(file.name.toLowerCase().replace(/\.[a-z0-9]+$/, ''))));
    setView({ file, page: Math.min(file.pages.length, Math.max(1, m ? +m[1] : 1)) - 1 });
  };

  return <main>
    <div className="pagehead"><div className="t"><h2>{t('plansTitle')}</h2><p className="note">{t('plansIntro')}</p></div>
      <div className="actions"><span className="hint">{t('noPlans')}</span><a className="btn" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }} href={href('u', uid, 'p', project.id, 'building')}>{t('enterManually')}</a></div></div>

    <input ref={inputRef} type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp,.pdf" hidden onChange={e => upload(e.target.files)} />
    <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0} onClick={() => inputRef.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
      <b>{busy ? <><span className="spin" />{busy}</> : t('dropTitle')}</b><span className="note">{t('dropSub')}</span>
    </div>
    {errors.map((e, i) => <p key={i} className="banner edit">{e}</p>)}

    {project.files.length > 0 && <div className="files">{project.files.map(f => <div key={f.id} className="file">
      <button type="button" className="th" aria-label={`${t('viewPage')}: ${f.name}`} onClick={() => setView({ file: f, page: 0 })}>{f.pages[0] && <img loading="lazy" alt="" src={api.pageUrl(project.id, f.pages[0].name)} />}</button>
      <div className="cap"><span title={f.name}>{f.name}</span><span style={{ flex: '0 0 auto', color: 'var(--muted)' }}>{t('pagesN', { n: f.pages.length })}</span>
        <button type="button" className="icon" disabled={active} aria-label={`${t('removeFile')}: ${f.name}`} title={t('removeFile')} onClick={async () => { const r = await api.deleteFile(project.id, f.id); setProject({ ...project, files: r.files }); }}>×</button></div>
    </div>)}</div>}

    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="tablehead" style={{ marginBottom: 0 }}><h3>{t('agentTitle')}</h3>
        {run && <span className="uplift"><span className={'conf ' + (run.status === 'done' ? 'high' : run.status === 'failed' ? 'low' : 'medium')}>{active && <span className="spin" style={{ width: 10, height: 10 }} />}{t('st_' + run.status)}</span>{run.endedAt ? ` ${mmss(run.endedAt - run.startedAt)}` : ''}</span>}</div>
      <p className="note">{t('agentNote')}</p>
      {!active && <div className="form">
        <div className="fld wide"><label htmlFor="hint">{t('hintLbl')}</label><input id="hint" className="in" value={hint} maxLength={400} placeholder={t('hintPh')} onChange={e => setHint(e.target.value)} /></div>
        <button type="button" className="btn primary" style={{ height: 38 }} disabled={!project.files.length || !!busy} onClick={start}>{run ? t('readAgain') : t('readPlans')}</button>
      </div>}
      {active && <div className="actions"><button type="button" className="btn danger" onClick={() => api.cancelRun(run!.id)}>{t('stop')}</button></div>}
      {run && <div className="term" ref={termRef} role="log" aria-label={t('agentLog')}>
        {log.map((e, i) => <div key={i} className="ln"><span className="ts">{mmss(e.t)}</span><span className={e.kind + (active && i === log.length - 1 ? ' cur' : '')}>{e.kind === 'read' ? '› ' : e.kind === 'info' ? '• ' : ''}{e.text}</span></div>)}
        {!log.length && <div className="ln"><span className="ts">0:00</span><span className="info cur">…</span></div>}
      </div>}
    </section>

    {project.proposal && !active && <Review key={project.proposalAt || 0} project={project} onSource={openSource}
      onAccept={async (p, skip) => { const model = applyProposal(project.model, p, master, skip); setProject(await api.patchProject(project.id, { model, proposal: null })); toast(t('accepted')); go('u', uid, 'p', project.id, 'building', 'qty'); }}
      onDiscard={async () => { setProject(await api.patchProject(project.id, { proposal: null })); toast(t('proposalGone')); }} />}

    {view && <PageViewer projectId={project.id} file={view.file} page={view.page} onClose={() => setView(null)} />}
  </main>;
}

/* ---------- the proposal, value by value ---------- */
type ReviewProps = { project: Project; onSource: (s?: string) => void; onAccept: (p: Proposal, skip: Record<string, boolean>) => void; onDiscard: () => void };
function Review({ project, onSource, onAccept, onDiscard }: ReviewProps) {
  const [p, setP] = useState<Proposal>(() => clone(project.proposal!)), [skip, setSkip] = useState<Record<string, boolean>>({});
  const toggle = (k: string) => setSkip(s => ({ ...s, [k]: !s[k] }));
  /* plain render helpers, not components: a component defined here would remount (and lose focus) on every render */
  const use = (k: string, label: string) => <td className="pad" style={{ width: 44 }}><input type="checkbox" checked={!skip[k]} aria-label={`${t('use')}: ${label}`} onChange={() => toggle(k)} /></td>;
  const src = (s?: string) => <td className="pad">{s ? <button type="button" className="srcbtn" title={t('viewPage')} onClick={() => onSource(s)}>{s}</button> : <span className="src">–</span>}</td>;
  const def = (k: string) => TK_DEFS.find(d => d.k === k);
  const elName = (id: string) => p.elements.find(e => e.id === id)?.name || project.model.elements.find(e => e.id === id)?.name || id;
  const elUnit = (id: string) => { const e = p.elements.find(x => x.id === id) || project.model.elements.find(x => x.id === id); return e ? (e.kind === 'footing' ? 'nos' : e.kind === 'slab' ? 'sqft' : 'linft') : 'nos'; };
  const stageName = (id: string) => { const s = project.model.stages.find(x => x.id === id); return s ? nm(s.name) : id; };
  const bars = (e: Proposal['elements'][number]) => e.kind === 'slab' ? (e.kgPerSqft ? `${fmtq(e.kgPerSqft)} kg/sqft` : '–') : e.kind === 'footing' ? (e.mesh ? `T${e.mesh.dia} @ ${e.mesh.spacing}″` : '–')
    : [(e.main || []).map(m => `${m.n} T${m.dia}`).join(' + '), e.links ? `${e.links.dia === 6 ? 'R' : 'T'}${e.links.dia} @ ${e.links.spacing}″` : ''].filter(Boolean).join(' · ') || '–';
  const size = (e: Proposal['elements'][number]) => e.kind === 'slab' ? `${e.d}″` : e.kind === 'footing' ? `${e.l || e.b}″ × ${e.b}″ × ${e.d}″` : `${e.b}″ × ${e.d}″`;
  const count = p.elements.filter(e => !skip['el:' + e.id]).length + p.stages.reduce((a, s) => a + s.elements.filter(e => !skip[`${s.id}:el:${e.id}`]).length + s.values.filter(v => !skip[`${s.id}:${v.key}`]).length, 0);

  return <>
    <div className="pagehead"><div className="t"><h2>{t('reviewTitle')}</h2><p className="note">{t('reviewIntro')}</p></div>
      <div className="actions"><ArmButton className="btn" label={t('discardProposal')} confirm={t('delConfirm')} onConfirm={onDiscard} /><button type="button" className="btn primary" onClick={() => onAccept(p, skip)}>{t('accept')} ({count})</button></div></div>
    <div className="twocol">
      <section className="card"><h3>{t('summary')}</h3><p style={{ marginTop: 6 }}>{p.summary}</p><p className="note" style={{ marginTop: 6 }}>{t('floorsN', { n: p.floors })}</p></section>
      <section className="card"><h3>{t('assumptions')}</h3><ul className="list">{p.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
        {p.missing.length > 0 && <><h3 style={{ marginTop: 12 }}>{t('missing')}</h3><ul className="list">{p.missing.map((a, i) => <li key={i}>{a}</li>)}</ul></>}</section>
    </div>

    {p.elements.length > 0 && <section><div className="tablehead"><h3>{t('elTypes')}</h3></div><div className="scroller"><table className="review" id="tbl-review-els">
      <thead><tr><th>{t('use')}</th><th>{t('kind')}</th><th>{t('elName')}</th><th>{t('size')}</th><th>{t('mainBars')} / {t('links')}</th><th>{t('source')}</th><th>{t('confidence')}</th><th>{t('note')}</th></tr></thead>
      <tbody>{p.elements.map(e => <tr key={e.id} className={skip['el:' + e.id] ? 'off' : ''}>{use('el:' + e.id, e.name)}<td className="pad"><span className="tagc">{t('k_' + e.kind)}</span></td><td className="pad strong">{e.name}</td><td className="pad num">{size(e)}</td><td className="pad num">{bars(e)}</td>{src(e.source)}<td className="pad"><Conf c={e.confidence} /></td><td className="pad src">{e.note}</td></tr>)}</tbody>
    </table></div></section>}

    {p.stages.map((s, si) => (s.elements.length + s.values.length > 0) && <section key={s.id}>
      <div className="tablehead"><h3>{stageName(s.id)}</h3>{num(s.area) > 0 && <span className="uplift">{t('floorAreaTotal')} <b className="num">{fmtq(num(s.area))}</b> sqft</span>}</div>
      <div className="scroller"><table className="review">
        <thead><tr><th>{t('use')}</th><th>{t('item')}</th><th className="r">{t('value')}</th><th>{t('unit')}</th><th>{t('source')}</th><th>{t('confidence')}</th><th>{t('note')}</th></tr></thead>
        <tbody>
          {s.elements.map((e, ei) => { const k = `${s.id}:el:${e.id}`; return <tr key={k} className={skip[k] || skip['el:' + e.id] ? 'off' : ''}>{use(k, elName(e.id))}<td className="pad strong">{elName(e.id)}</td>
            <td className="c-qty"><Num value={e.qty} label={elName(e.id)} onChange={v => setP(x => { const n = clone(x); n.stages[si].elements[ei].qty = v; return n; })} /></td><td className="pad">{t('u_' + elUnit(e.id))}</td>{src(e.source)}<td className="pad"><Conf c={e.confidence} /></td><td className="pad src">{e.note}</td></tr>; })}
          {s.values.map((v, vi) => { const k = `${s.id}:${v.key}`, d = def(v.key); return <tr key={k} className={skip[k] ? 'off' : ''}>{use(k, d ? nm(d.name) : v.key)}<td className="pad">{d ? nm(d.name) : v.key}</td>
            <td className="c-qty"><Num value={v.value} label={d ? nm(d.name) : v.key} onChange={x => setP(pp => { const n = clone(pp); n.stages[si].values[vi].value = x; return n; })} /></td><td className="pad">{d ? t('u_' + d.u) : ''}</td>{src(v.source)}<td className="pad"><Conf c={v.confidence} /></td><td className="pad src">{v.note}</td></tr>; })}
        </tbody>
      </table></div>
    </section>)}
    <div className="actions"><button type="button" className="btn primary" onClick={() => onAccept(p, skip)}>{t('accept')} ({count})</button></div>
  </>;
}

/* ---------- look at an uploaded page ---------- */
function PageViewer({ projectId, file, page, onClose }: { projectId: string; file: FileRec; page: number; onClose: () => void }) {
  const [pg, setPg] = useState(page), [img, setImg] = useState('');
  const p = file.pages[pg], name = img || p.name;
  return <Modal wide title={`${file.name}${file.pages.length > 1 ? ` · p${pg + 1}` : ''}`} onClose={onClose}>
    <div className="subnav">
      {file.pages.length > 1 && file.pages.map((_, i) => <button key={i} type="button" aria-pressed={i === pg} onClick={() => { setPg(i); setImg(''); }}>p{i + 1}</button>)}
      <button type="button" aria-pressed={!img} onClick={() => setImg('')}>{t('fit')}</button>
      {p.tiles.map(tl => <button key={tl} type="button" aria-pressed={img === tl} onClick={() => setImg(tl)}>{t('zoom')} {/r(\d)c(\d)/.exec(tl)?.slice(1).join('·')}</button>)}
    </div>
    <div className="viewer"><img className={img ? '' : 'fit'} alt={file.name} src={api.pageUrl(projectId, name)} /></div>
  </Modal>;
}
