import { num } from '@house-boq/engine';
import type { Lang } from '@house-boq/engine';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { getLang, t } from './i18n';

/* ---------- numbers ---------- */
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtq = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-US');
export const fmtShort = (n: number) => { const a = Math.abs(n); return a >= 1e6 ? (Math.round(n / 1e5) / 10) + 'M' : a >= 1e3 ? Math.round(n / 1e3) + 'K' : String(Math.round(n)); };
export const money = (n: number) => t('rs') + ' ' + fmt(n);
export const today = () => { const d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
export const dateOf = (ms: number) => { const d = new Date(ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
export const slugify = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'file';

/* ---------- hash routing: #/u/<profile>/p/<project>/w/<worksheet>/<tab> ---------- */
const parse = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
export function useRoute(): string[] {
  const [parts, setParts] = useState(parse);
  useEffect(() => { const on = () => setParts(parse()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  return parts;
}
export const href = (...parts: string[]) => '#/' + parts.map(encodeURIComponent).join('/');
export const go = (...parts: string[]) => { window.location.hash = href(...parts); };

/* ---------- language ---------- */
export const AppCtx = createContext<{ lang: Lang; setLang: (l: Lang) => void; theme: string; toggleTheme: () => void }>({ lang: getLang(), setLang: () => {}, theme: '', toggleTheme: () => {} });
export const useApp = () => useContext(AppCtx);

/* ---------- toast ---------- */
type Toast = { msg: string; label?: string; action?: () => void; n: number };
let pushToast: (x: Toast | null) => void = () => {};
let toastN = 0;
export function toast(msg: string, label?: string, action?: () => void) { pushToast({ msg, label, action, n: ++toastN }); }
export function ToastHost() {
  const [cur, setCur] = useState<Toast | null>(null);
  useEffect(() => { pushToast = setCur; return () => { pushToast = () => {}; }; }, []);
  useEffect(() => { if (!cur) return; const id = setTimeout(() => setCur(null), 6000); return () => clearTimeout(id); }, [cur]);
  return <div aria-live="polite">{cur && <div className="toast"><span>{cur.msg}</span>{cur.label && <button type="button" onClick={() => { setCur(null); cur.action?.(); }}>{cur.label}</button>}</div>}</div>;
}

/* ---------- data loading ---------- */
/**
 * Loads data and reloads it when `deps` change or `reload()` is called. When `deps` change (another profile or
 * project), the previous data is dropped at once, so a screen never shows or saves another record's data.
 * A failed reload keeps the data on screen and says so in a toast.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState<string | null>(null), [tick, setTick] = useState(0);
  const prevDeps = useRef(deps), loaded = useRef(false);
  useEffect(() => {
    const changed = deps.length !== prevDeps.current.length || deps.some((d, i) => !Object.is(d, prevDeps.current[i]));
    prevDeps.current = deps;
    if (changed) { setData(null); loaded.current = false; }
    let live = true; setError(null);
    fn().then(d => { if (live) { setData(d); loaded.current = true; } }).catch(e => {
      if (!live) return; const msg = String(e?.message || e); setError(msg);
      if (loaded.current) toast(`${t('loadFail')} (${msg})`);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick(x => x + 1), []);
  return { data, setData, error, reload };
}
export function Loading({ error }: { error?: string | null }) {
  return <main><p className={error ? 'banner edit' : 'note'}>{error ? `${t('loadFail')} (${error})` : <><span className="spin" />{t('loading')}</>}</p></main>;
}

/* ---------- inputs ---------- */
type NumProps = { value: number; onChange: (v: number) => void; label: string; blankZero?: boolean; className?: string; id?: string; disabled?: boolean; style?: React.CSSProperties };
/** A number field that keeps what is being typed (so "1." or an empty box do not jump). */
export function Num({ value, onChange, label, blankZero, className, id, disabled, style }: NumProps) {
  const show = (v: number) => (blankZero && !v) ? '' : String(v ?? '');
  const [txt, setTxt] = useState(show(value)), focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(show(value)); /* eslint-disable-next-line */ }, [value]);
  return <input className={'in numi' + (className ? ' ' + className : '')} id={id} style={style} type="number" min="0" step="any" inputMode="decimal" value={txt} aria-label={label} disabled={disabled}
    onFocus={() => { focused.current = true; }} onBlur={() => { focused.current = false; setTxt(show(value)); }}
    onChange={e => { setTxt(e.target.value); onChange(num(e.target.value)); }} />;
}
/** A one-line text box that grows to fit long item names. */
export function AutoText({ value, onChange, label, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.max(34, el.scrollHeight) + 'px'; }, [value]);
  return <textarea ref={ref} className="in ta" rows={1} value={value} aria-label={label} placeholder={placeholder} autoFocus={autoFocus} onChange={e => onChange(e.target.value.replace(/[\r\n]+/g, ' '))} />;
}
/** A button that asks for a second click before doing something destructive. */
export function ArmButton({ label, confirm, onConfirm, className }: { label: string; confirm: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const id = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(id); }, [armed]);
  return <button type="button" className={(className || 'btn danger') + (armed ? ' armed' : '')} onClick={e => { e.preventDefault(); e.stopPropagation(); if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>{armed ? confirm : label}</button>;
}
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, [onClose]);
  return <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
      <div className="dlg-h"><h3>{title}</h3><button type="button" className="btn sm" onClick={onClose}>{t('close')}</button></div>
      <div className="dlg-b one">{children}</div>
      {footer && <div className="dlg-f">{footer}</div>}
    </div>
  </div>;
}

/* ---------- page frame ---------- */
export type Crumb = { label: string; href?: string };
export type Tab = { id: string; label: string; href: string; sep?: boolean };
type ShellProps = { crumbs?: Crumb[]; tabs?: Tab[]; current?: string; status?: { s: string; text: string } | null; actions?: ReactNode; children: ReactNode };
export function Shell({ crumbs = [], tabs = [], current, status, actions, children }: ShellProps) {
  const { lang, setLang, toggleTheme } = useApp(), adminPage = window.location.hash.startsWith('#/admin');
  return <>
    <header className="topbar">
      <div className="wrap">
        <div className="row1">
          <div className="brand">
            <h1><a href="#/">{t('app')}</a></h1>
            <div className="crumbs">{crumbs.length ? crumbs.map((c, i) => <span key={i}>{i > 0 && <i> › </i>}{c.href ? <a href={c.href}>{c.label}</a> : <b>{c.label}</b>}</span>) : <span>{t('tagline')}</span>}</div>
          </div>
          {status && <span className="status" data-s={status.s} role="status"><i /><span>{status.text}</span></span>}
          {actions && <span className="tb-actions">{actions}</span>}
          <a className="adminlink" href="#/admin" aria-current={adminPage ? 'page' : undefined} title={t('adminHint')}>⚙ {t('admin')}</a>
          <button type="button" className="themebtn" onClick={toggleTheme} aria-label={t('theme')} title={t('theme')}>◐</button>
          <div className="lang" role="group" aria-label="Language">
            <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
            <button type="button" aria-pressed={lang === 'si'} onClick={() => setLang('si')}>සිංහල</button>
          </div>
        </div>
        {tabs.length > 0 && <nav className="tabs" aria-label="Sections">{tabs.map(tb => tb.sep ? <span key={tb.id} className="sep" /> : <a key={tb.id} href={tb.href} aria-current={tb.id === current ? 'page' : undefined}>{tb.label}</a>)}</nav>}
      </div>
    </header>
    <div className="wrap">{children}</div>
  </>;
}
