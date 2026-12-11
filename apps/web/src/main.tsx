import { createRoot } from 'react-dom/client';
import { App } from './App';
import { toast } from './lib';
import './styles.css';

/* A safety net: an action whose failure is not handled where it happens still tells the user what went wrong. */
window.addEventListener('unhandledrejection', ev => {
  const r = ev.reason as { message?: unknown } | undefined;
  toast(String(r?.message ?? r ?? 'Something went wrong.'));
});

createRoot(document.getElementById('root')!).render(<App />);
