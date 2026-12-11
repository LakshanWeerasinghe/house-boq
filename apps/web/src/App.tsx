import type { Lang } from '@house-boq/engine';
import { useEffect, useMemo, useState } from 'react';
import { getLang, setLang as storeLang } from './i18n';
import { AppCtx, ToastHost, useRoute } from './lib';
import { Admin } from './pages/Admin';
import { Home } from './pages/Home';
import { Master } from './pages/Master';
import { ProjectPage } from './pages/Project';
import { Projects } from './pages/Projects';
import { WorksheetPage } from './pages/Worksheet';

function storedTheme() { try { return localStorage.getItem('boq.theme') || ''; } catch { return ''; } }

export function App() {
  const route = useRoute();
  const [lang, setL] = useState<Lang>(getLang()), [theme, setTheme] = useState(storedTheme);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme; }, [theme]);
  const ctx = useMemo(() => ({
    lang, theme,
    setLang: (l: Lang) => { storeLang(l); setL(l); },
    toggleTheme: () => {
      const dark = theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches, next = dark ? 'light' : 'dark';
      try { localStorage.setItem('boq.theme', next); } catch { /* ignore */ } setTheme(next);
    },
  }), [lang, theme]);

  const [a, uid, b, pid, c, wid, tab] = route;
  let page;
  if (a === 'admin') page = <Admin tab={uid || 'master'} />;
  else if (a !== 'u' || !uid) page = <Home />;
  else if (b === 'master') page = <Master profileId={uid} />;
  else if (b === 'p' && pid) page = c === 'w' && wid ? <WorksheetPage key={wid} uid={uid} pid={pid} wid={wid} tab={tab || 'overview'} /> : <ProjectPage key={pid} uid={uid} pid={pid} tab={c || ''} sub={wid || ''} />;
  else page = <Projects profileId={uid} />;
  return <AppCtx.Provider value={ctx}>{page}<ToastHost /></AppCtx.Provider>;
}
