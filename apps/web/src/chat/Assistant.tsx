import { clone, type BuildingModel, type Worksheet } from '@house-boq/engine';
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { api, type Chat, type ChatMessage, type RunLog, type Skill } from '../api';
import { t } from '../i18n';
import { money, toast } from '../lib';

/*
 * The assistant panel: a chat about the worksheet or building on screen, answered by Claude Code in the
 * background. Every message sends what is on screen; the reply comes back with a list of changes and an edited
 * copy, which the person can use (it becomes unsaved edits on the page) or ignore.
 *
 * Commands: /help /new /stop /undo run here; /ask and the skills' commands (/draft, /prices …) go to the agent.
 */

type Doc = Worksheet | BuildingModel;
type Props = {
  kind: 'worksheet' | 'project';
  id: string;
  /** what is on screen now: the base every message works from */
  base: Doc;
  /** put an edited copy on the page as unsaved edits */
  onApply: (doc: Doc) => void;
  onClose: () => void;
  /** a first message to send as soon as the panel opens (a new project's description) */
  first?: { text: string; command?: string } | null;
};
type Cmd = { cmd: string; desc: string; hint?: string; local?: boolean };
const LOCAL = ['help', 'new', 'stop', 'undo'];
/** What the page looked like before each use of the assistant's changes, per document; kept while the panel is closed. */
const undoStacks = new Map<string, Doc[]>();

/** "/parapet 3 ft high" → { command: 'parapet', text: '3 ft high' } */
function parse(input: string): { command?: string; text: string } {
  const m = /^\/([a-z][\w-]*)\s*([\s\S]*)$/i.exec(input.trim());
  return m ? { command: m[1].toLowerCase(), text: m[2].trim() } : { text: input.trim() };
}

export function Assistant({ kind, id, base, onApply, onClose, first }: Props) {
  const [chat, setChat] = useState<Chat | null>(null), [skills, setSkills] = useState<Skill[]>([]), [error, setError] = useState('');
  const [text, setText] = useState(''), [live, setLive] = useState<RunLog[]>([]), [uploading, setUploading] = useState(''), [help, setHelp] = useState(false), [over, setOver] = useState(false);
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({}), [pick, setPick] = useState(0);
  const undoKey = kind + ':' + id;
  if (!undoStacks.has(undoKey)) undoStacks.set(undoKey, []);
  const undo = useRef<Doc[]>(undoStacks.get(undoKey)!); undo.current = undoStacks.get(undoKey)!;
  const stream = useRef<EventSource | null>(null), listRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLTextAreaElement>(null), fileRef = useRef<HTMLInputElement>(null);
  const baseRef = useRef(base); baseRef.current = base;
  const target = kind === 'worksheet' ? 'worksheet' : 'building';
  const firstSent = useRef(false);

  const commands: Cmd[] = useMemo(() => [
    { cmd: 'ask', desc: t('c_ask'), hint: t('c_askHint') },
    ...skills.filter(s => s.targets.includes(target)).map(s => ({ cmd: s.command, desc: s.description, hint: s.hint })),
    ...LOCAL.map(c => ({ cmd: c, desc: t('c_' + c), local: true })),
  ], [skills, target]);

  /* ---------- loading and the live stream ---------- */
  const stopStream = () => { stream.current?.close(); stream.current = null; };
  const refresh = useCallback(async (chatId: string) => {
    const c = await api.chat(kind, id); setChat(c); if (c.id !== chatId) return;
    if (c.running) follow(c.id); else { stopStream(); setLive([]); }
  }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const follow = (chatId: string) => {
    if (stream.current) return;
    const es = new EventSource(`/api/chats/${encodeURIComponent(chatId)}/events`); stream.current = es;
    es.addEventListener('log', ev => { try { const e = JSON.parse((ev as MessageEvent).data) as RunLog; setLive(l => [...l, e].slice(-40)); } catch { /* ignore a bad line */ } });
    es.addEventListener('end', () => { es.close(); if (stream.current === es) stream.current = null; refresh(chatId).catch(e => setError(String(e.message || e))); });
  };
  useEffect(() => {
    let alive = true;
    Promise.all([api.chat(kind, id), api.skills()]).then(([c, s]) => {
      if (!alive) return; setChat(c); setSkills(s); if (c.running) follow(c.id);
    }).catch(e => alive && setError(String(e.message || e)));
    return () => { alive = false; stopStream(); };
  }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [chat?.messages.length, live.length]);
  useEffect(() => { inputRef.current?.focus(); }, [chat?.id]);
  /* Escape closes the help, then clears a half-typed command, then closes the panel */
  const escState = useRef({ help, text }); escState.current = { help, text };
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const st = escState.current;
      if (st.help) setHelp(false); else if (/^\/\S*$/.test(st.text)) setText(''); else onClose();
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  /* on a wide screen the page makes room for the panel instead of hiding under it */
  useEffect(() => { document.body.classList.add('asst-open'); return () => document.body.classList.remove('asst-open'); }, []);

  /* ---------- sending ---------- */
  const send = async (raw: string) => {
    if (!chat) return;
    const { command, text: body } = parse(raw);
    if (command === 'help') { setHelp(true); setText(''); return; }
    if (command === 'new') { stopStream(); const c = await api.newChat(chat.id); setChat(c); setLive([]); setText(''); undo.current.length = 0; toast(t('asstNewToast')); return; }
    if (command === 'stop') { await api.stopChat(chat.id); setText(''); return; }
    if (command === 'undo') {
      const prev = undo.current.pop(); setText('');
      if (!prev) { toast(t('asstNothingUndo')); return; }
      onApply(clone(prev)); toast(t('asstUndone')); return;
    }
    if (command && !commands.some(c => c.cmd === command)) { setError(t('asstNoCmd', { cmd: command })); return; }
    if (!body && !command) return;
    setError(''); setText('');
    try {
      const c = await api.sendChat(chat.id, { text: body, command, base: baseRef.current });
      setChat(c); setLive([]); follow(c.id);
    } catch (e) { setText(raw); setError(String((e as Error).message || e)); }
  };
  useEffect(() => {
    if (!first || !chat || firstSent.current || chat.running) return;
    firstSent.current = true;
    send(first.command ? `/${first.command} ${first.text}` : first.text);
  }, [chat?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const use = async (m: ChatMessage) => {
    if (!chat || !m.result) return;
    undo.current.push(clone(baseRef.current));
    onApply(clone(m.result));
    setChat({ ...chat, messages: chat.messages.map(x => x.id === m.id ? { ...x, applied: true } : x) });
    toast(t('asstUsedToast'), t('undo'), () => { const prev = undo.current.pop(); if (prev) onApply(prev); });
    api.chatApplied(chat.id, m.id, true).catch(() => { /* only affects what the next message says */ });
  };

  /* ---------- attachments ---------- */
  const attach = async (files: File[]) => {
    if (!chat || !files.length) return;
    setUploading(files.map(f => f.name || 'screenshot').join(', '));
    try { const r = await api.attach(chat.id, files); setChat(r.chat); r.failed.forEach(f => toast(`${f.name}: ${f.error}`)); }
    catch (e) { toast(String((e as Error).message || e)); }
    finally { setUploading(''); if (fileRef.current) fileRef.current.value = ''; }
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files).filter(f => /^image\/|pdf$/.test(f.type));
    if (!files.length) return;
    e.preventDefault();
    attach(files.map((f, i) => f.name && f.name !== 'image.png' ? f : new File([f], `screenshot-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}${i ? '-' + i : ''}.png`, { type: f.type })));
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); attach(Array.from(e.dataTransfer.files)); };

  /* ---------- the command menu ---------- */
  const typing = /^\/[\w-]*$/.test(text) ? text.slice(1).toLowerCase() : null;
  const menu = typing == null ? [] : commands.filter(c => c.cmd.startsWith(typing));
  const complete = (c: Cmd) => { setText('/' + c.cmd + ' '); setPick(0); inputRef.current?.focus(); };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setPick(p => (p + 1) % menu.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPick(p => (p - 1 + menu.length) % menu.length); return; }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && menu[pick] && text !== '/' + menu[pick].cmd)) { e.preventDefault(); complete(menu[Math.min(pick, menu.length - 1)]); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); }
  };

  const running = !!chat?.running;
  const empty = !!chat && !chat.messages.length;
  return <aside className={'asst' + (over ? ' over' : '')} aria-label={t('asst')} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={e => { if (e.currentTarget === e.target) setOver(false); }} onDrop={onDrop}>
    <div className="asst-h">
      <h3>{t('asst')}</h3>
      <span className="spacer" />
      <button type="button" className="btn sm" onClick={() => setHelp(true)}>{t('asstHelp')}</button>
      <button type="button" className="btn sm" disabled={!chat || running || empty} onClick={() => send('/new')}>{t('asstNew')}</button>
      <button type="button" className="btn sm" onClick={onClose} aria-label={t('close')}>✕</button>
    </div>

    <div className="asst-list" ref={listRef} aria-live="polite">
      {!chat && !error && <p className="note"><span className="spin" />{t('loading')}</p>}
      {empty && <div className="asst-empty">
        <p>{t(kind === 'worksheet' ? 'asstIntroWs' : 'asstIntroB')}</p>
        <p className="note">{t('asstIntroNote')}</p>
        <div className="asst-chips">{commands.filter(c => !c.local).slice(0, 6).map(c => <button key={c.cmd} type="button" className="chip" title={c.desc} onClick={() => complete(c)}>/{c.cmd}</button>)}</div>
      </div>}
      {chat?.messages.map(m => m.role === 'user'
        ? <div key={m.id} className="msg me">
            {m.command && <span className="cmd">/{m.command}</span>} {m.text}
            {!!m.attachments?.length && <div className="att-names">📎 {m.attachments.join(', ')}</div>}
          </div>
        : <Reply key={m.id} m={m} live={m.status === 'running' ? live : null} dismissed={!!dismissed[m.id]}
            onUse={() => use(m)} onIgnore={() => { setDismissed(d => ({ ...d, [m.id]: true })); api.chatApplied(chat.id, m.id, false).catch(() => {}); }} />)}
    </div>

    {error && <p className="banner edit asst-err" role="alert">{error} <button type="button" className="linkbtn" onClick={() => setError('')}>{t('close')}</button></p>}

    <div className="asst-in">
      {!!chat?.attachments.length && <div className="att-list">{chat.attachments.map(a =>
        <span key={a.id} className="att" title={a.name}>
          {a.pages[0] && <img src={`/api/chats/${encodeURIComponent(chat.id)}/pages/${encodeURIComponent(a.pages[0].name)}`} alt="" />}
          <span className="nm">{a.name}</span>{a.kind === 'pdf' && <small>{a.pages.length}p</small>}
          <button type="button" aria-label={t('asstRemove', { name: a.name })} disabled={running} onClick={async () => setChat(await api.unattach(chat.id, a.id))}>×</button>
        </span>)}</div>}
      {uploading && <p className="note"><span className="spin" />{t('asstUploading', { name: uploading })}</p>}
      {menu.length > 0 && <ul className="cmd-menu" role="listbox" aria-label={t('asstHelp')}>{menu.map((c, i) =>
        <li key={c.cmd} role="option" aria-selected={i === pick} className={i === pick ? 'on' : ''} onMouseDown={e => { e.preventDefault(); complete(c); }}>
          <b>/{c.cmd}</b> <span>{c.desc}</span></li>)}</ul>}
      <textarea ref={inputRef} className="in" rows={3} maxLength={4000} value={text} disabled={!chat} placeholder={t('asstPlaceholder')} aria-label={t('asstPlaceholder')}
        onChange={e => { setText(e.target.value); setPick(0); }} onKeyDown={onKey} onPaste={onPaste} />
      <div className="asst-act">
        <input ref={fileRef} type="file" multiple hidden accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" onChange={e => attach(Array.from(e.target.files || []))} />
        <button type="button" className="btn sm" disabled={!chat || running} onClick={() => fileRef.current?.click()}>📎 {t('asstAttach')}</button>
        <span className="note">{t('asstKeys')}</span>
        <span className="spacer" />
        {running ? <button type="button" className="btn sm danger" onClick={() => send('/stop')}>{t('asstStop')}</button>
          : <button type="button" className="btn primary sm" disabled={!chat || !text.trim()} onClick={() => send(text)}>{t('asstSend')}</button>}
      </div>
    </div>

    {help && <div className="asst-help" role="dialog" aria-label={t('asstHelp')}>
      <div className="asst-h"><h3>{t('asstHelp')}</h3><span className="spacer" /><button type="button" className="btn sm" onClick={() => setHelp(false)}>{t('close')}</button></div>
      <div className="asst-help-b">
        <p className="note">{t('asstHelpIntro')}</p>
        <dl>{commands.filter(c => !c.local).map(c => <div key={c.cmd}><dt>/{c.cmd}</dt><dd>{c.desc}{c.hint && <><br /><small>{t('asstEg')} /{c.cmd} {c.hint}</small></>}</dd></div>)}</dl>
        <h4>{t('asstLocal')}</h4>
        <dl>{commands.filter(c => c.local).map(c => <div key={c.cmd}><dt>/{c.cmd}</dt><dd>{c.desc}</dd></div>)}</dl>
        <p className="note">{t('asstHelpFiles')}</p>
      </div>
    </div>}
  </aside>;
}

function Reply({ m, live, dismissed, onUse, onIgnore }: { m: ChatMessage; live: RunLog[] | null; dismissed: boolean; onUse: () => void; onIgnore: () => void }) {
  const [open, setOpen] = useState(false);
  if (m.status === 'running') {
    const steps = (live?.length ? live : m.log || []).slice(-8);
    return <div className="msg bot">
      <p className="note"><span className="spin" />{t('asstWorking')}</p>
      {!!steps.length && <div className="term asst-log">{steps.map((l, i) => <div key={i} className={'ln ' + l.kind}>{l.text}</div>)}</div>}
    </div>;
  }
  const n = m.changes?.length || 0, diff = (m.totalAfter || 0) - (m.totalBefore || 0);
  return <div className="msg bot">
    {m.status === 'failed' && <p className="banner edit">{t('asstFailed')}: {m.error}</p>}
    {m.status === 'cancelled' && <p className="note">{t('asstStopped')}</p>}
    {m.text && <Rich text={m.text} />}
    {n > 0 && <div className="changes">
      <button type="button" className="linkbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} {t('asstChanges', { n })} · {money(m.totalBefore || 0)} → <b>{money(m.totalAfter || 0)}</b> <span className={diff >= 0 ? 'up' : 'down'}>({diff >= 0 ? '+' : '−'}{money(Math.abs(diff)).replace(/^\D+/, '')})</span>
      </button>
      {open && <ul>{m.changes!.map((c, i) => <li key={i}>{c}</li>)}</ul>}
      {m.applied ? <span className="pill">{t('asstUsed')}</span>
        : dismissed ? <span className="pill muted">{t('asstIgnored')}</span>
        : m.result ? <div className="foot"><button type="button" className="btn primary sm" onClick={onUse}>{t('asstUse')}</button><button type="button" className="btn sm" onClick={onIgnore}>{t('asstIgnore')}</button></div>
        : <span className="note">{t('asstOld')}</span>}
    </div>}
  </div>;
}

/* ---------- reply text: paragraphs, "- " lists, **bold** and `code`, built as elements (never as HTML) ---------- */
function inline(line: string) {
  return line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    /^\*\*[^*]+\*\*$/.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong>
      : /^`[^`]+`$/.test(part) ? <code key={i}>{part.slice(1, -1)}</code> : part);
}
function Rich({ text }: { text: string }) {
  const blocks: ({ list: string[] } | { p: string[] })[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd(), item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line), last = blocks[blocks.length - 1];
    if (!line.trim()) { blocks.push({ p: [] }); continue; }
    if (item) { if (last && 'list' in last) last.list.push(item[1]); else blocks.push({ list: [item[1]] }); continue; }
    if (last && 'p' in last && last.p.length) last.p.push(line); else blocks.push({ p: [line] });
  }
  return <div className="txt">{blocks.map((b, i) => 'list' in b
    ? <ul key={i}>{b.list.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul>
    : b.p.length ? <p key={i}>{b.p.map((x, j) => <span key={j}>{j > 0 && <br />}{inline(x)}</span>)}</p> : null)}</div>;
}
