import { TK_DEFS, elementUnit, labRate, matRate, num, paidSummary, rowAmount, rowQty, rowUnit, totals, upliftOf, wallType, workCosts, type Payment, type Row, type Worksheet } from '@house-boq/engine';
import { nm, t } from './i18n';
import { fmt, fmtq, money, today } from './lib';
import { tkName } from './shared';

/* The report is drawn on canvas, page by page, so that Sinhala text shapes correctly; the PDF is those pages as images. */
const PW = 1240, PH = 1754, PM = 84;
const FB = '"Inter","Noto Sans Sinhala",sans-serif', FD = '"Barlow Semi Condensed","Noto Sans Sinhala",sans-serif';
export type PdfOpts = { parts: 'both' | 'mat' | 'lab'; charges: boolean; summary: boolean; qty: boolean; costs: boolean; pay: boolean; stages: boolean[] };
type Col = { label: string; w: number; r?: boolean; wrap?: boolean; px?: number };
type Cell = string | number;

export function rowName(S: Worksheet, list: 'mat' | 'lab', r: Row) {
  if (list === 'mat' && r.key === 'brick') return nm(wallType(S).name);
  if (list === 'lab' && r.lkey === 'wall') return t('wallBuild') + nm(wallType(S).name);
  return nm(r.name);
}
export function progRows(S: Worksheet, payments: Payment[]) {
  const T = totals(S), P = paidSummary(S.stages.map(s => s.id), payments), rows: { stage: string; type: string; k: 'mat' | 'lab'; budget: number; paid: number; pct: number; first: string; last: string }[] = [];
  T.stages.forEach((x, i) => (['mat', 'lab'] as const).forEach(k => {
    const b = x[k], by = P.by[x.id], paid = by[k], pct = b > 0 ? paid / b * 100 : (paid > 0 ? 100 : 0);
    rows.push({ stage: nm(S.stages[i].name), type: t(k === 'mat' ? 'materials' : 'labour'), k, budget: b, paid, pct, first: k === 'mat' ? by.fmat : by.flab, last: k === 'mat' ? by.lmat : by.llab });
  }));
  return { T, P, rows };
}

export function renderReport(S: Worksheet, sheetName: string, payments: Payment[], o: PdfOpts): HTMLCanvasElement[] {
  const pages: HTMLCanvasElement[] = [], W = PW - 2 * PM, dateStr = today(), T = totals(S), wantM = o.parts !== 'lab', wantL = o.parts !== 'mat';
  let ctx!: CanvasRenderingContext2D, y = 0;
  function newPage() {
    const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; ctx = cv.getContext('2d')!; pages.push(cv);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, PW, PH);
    ctx.fillStyle = '#173F86'; ctx.fillRect(0, 0, PW, 14);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = '#15233D'; ctx.font = '600 26px ' + FD;
    ctx.fillText(t('boq') + ' · ' + sheetName, PM, 72);
    ctx.textAlign = 'right'; ctx.fillStyle = '#5A6A86'; ctx.font = '400 18px ' + FB; ctx.fillText(dateStr, PW - PM, 72);
    ctx.fillStyle = '#D3DBE8'; ctx.fillRect(PM, 90, W, 2); y = 132;
  }
  function ensure(h: number) { if (y + h > PH - PM - 34) { newPage(); return true; } return false; }
  function heading(text: string, right?: string) {
    ensure(170); ctx.textAlign = 'left'; ctx.fillStyle = '#15233D'; ctx.font = '700 34px ' + FD; ctx.fillText(text, PM, y + 30);
    if (right) { ctx.textAlign = 'right'; ctx.font = '600 28px ' + FD; ctx.fillStyle = '#173F86'; ctx.fillText(right, PW - PM, y + 30); }
    y += 58;
  }
  function sub(text: string, color: string, right?: string) {
    ensure(150); ctx.fillStyle = color; ctx.fillRect(PM, y + 6, 16, 16);
    ctx.textAlign = 'left'; ctx.fillStyle = '#15233D'; ctx.font = '600 24px ' + FD; ctx.fillText(text, PM + 26, y + 22);
    if (right) { ctx.textAlign = 'right'; ctx.font = '600 22px ' + FD; ctx.fillText(right, PW - PM, y + 22); }
    y += 40;
  }
  function wrap(text: Cell, w: number) {
    const words = String(text).split(/\s+/), lines: string[] = []; let line = '';
    for (const word of words) { const test = line ? line + ' ' + word : word; if (ctx.measureText(test).width > w && line) { lines.push(line); line = word; } else line = test; }
    if (line || !lines.length) lines.push(line); return lines;
  }
  function table(cols: Col[], rows: Cell[][], foot?: Cell[] | null) {
    const xs: number[] = []; let x = PM; cols.forEach(c => { xs.push(x); c.px = W * c.w; x += c.px; });
    const head = () => {
      ctx.fillStyle = '#E8EDF5'; ctx.fillRect(PM, y, W, 42); ctx.fillStyle = '#5A6A86'; ctx.font = '600 16px ' + FB;
      cols.forEach((c, i) => { ctx.textAlign = c.r ? 'right' : 'left'; ctx.fillText(c.label, c.r ? xs[i] + c.px! - 12 : xs[i] + 12, y + 27); });
      y += 42;
    };
    const drawRow = (cells: Cell[], bold: boolean) => {
      ctx.font = (bold ? '600 ' : '400 ') + '19px ' + FB;
      const lines = cells.map((v, i) => cols[i].wrap ? wrap(v, cols[i].px! - 24) : [String(v == null ? '' : v)]);
      const n = Math.max(...lines.map(l => l.length)), h = n * 27 + 17;
      if (ensure(h)) { head(); ctx.font = (bold ? '600 ' : '400 ') + '19px ' + FB; }
      if (bold) { ctx.fillStyle = '#E8EDF5'; ctx.fillRect(PM, y, W, h); }
      ctx.fillStyle = '#15233D';
      lines.forEach((ls, i) => { ctx.textAlign = cols[i].r ? 'right' : 'left'; ls.forEach((s, j) => ctx.fillText(s, cols[i].r ? xs[i] + cols[i].px! - 12 : xs[i] + 12, y + 27 + j * 27)); });
      ctx.fillStyle = '#D3DBE8'; ctx.fillRect(PM, y + h - 1, W, 1); y += h;
    };
    ensure(120); head(); rows.forEach(r => drawRow(r, false)); if (foot) drawRow(foot, true); y += 30;
  }
  const partRows = (si: number, list: 'mat' | 'lab'): Cell[][] => {
    const sg = S.stages[si], d = T.stages[si].d;
    return sg[list].map((r, i) => {
      const q = rowQty(r, d), rate = list === 'mat' ? matRate(S, r) : labRate(S, r) * upliftOf(sg, r), unit = t('u_' + rowUnit(S, list, r));
      return o.charges ? [i + 1, rowName(S, list, r), fmtq(q), unit, fmtq(rate), fmt(rowAmount(S, sg, list, r, d))] : [i + 1, rowName(S, list, r), fmtq(q), unit, ''];
    });
  };
  const colsP: Col[] = [{ label: '#', w: .06, r: true }, { label: t('item'), w: .44, wrap: true }, { label: t('qty'), w: .12, r: true }, { label: t('unit'), w: .10 }, { label: t('rate'), w: .13, r: true }, { label: t('amount'), w: .15, r: true }];
  const colsN: Col[] = [{ label: '#', w: .06, r: true }, { label: t('item'), w: .50, wrap: true }, { label: t('qty'), w: .13, r: true }, { label: t('unit'), w: .11 }, { label: t('notesCol'), w: .20 }];
  const sel: number[] = []; S.stages.forEach((_, si) => { if (o.stages[si] !== false) sel.push(si); });
  newPage();
  let any = false;
  if (o.summary && o.charges && sel.length) {
    any = true; heading(t('ws_overview'));
    const cols: Col[] = [{ label: t('stage'), w: wantM && wantL ? .40 : .60, wrap: true }]; let sm = 0, sl = 0;
    if (wantM) cols.push({ label: `${t('materials')} (${t('rs')})`, w: .20, r: true }); if (wantL) cols.push({ label: `${t('labour')} (${t('rs')})`, w: .20, r: true });
    if (wantM && wantL) cols.push({ label: `${t('total')} (${t('rs')})`, w: .20, r: true });
    const rows = sel.map(si => { const x = T.stages[si]; sm += x.mat; sl += x.lab; const r: Cell[] = [nm(S.stages[si].name)]; if (wantM) r.push(fmt(x.mat)); if (wantL) r.push(fmt(x.lab)); if (wantM && wantL) r.push(fmt(x.tot)); return r; });
    const foot: Cell[] = [t('subtotal')]; if (wantM) foot.push(fmt(sm)); if (wantL) foot.push(fmt(sl)); if (wantM && wantL) foot.push(fmt(sm + sl));
    table(cols, rows, foot);
    if (wantM && wantL && sel.length === S.stages.length)
      table([{ label: '', w: .60, wrap: true }, { label: t('amount'), w: .40, r: true }], [[t('subtotal'), fmt(T.sub)], [`${t('contingency')} ${fmtq(num(S.contingency))}%`, fmt(T.cont)], T.length > 0 ? [`${fmtq(T.length)} ft · ${t('perFt')}`, fmt(T.pft)] : [`${fmtq(T.area)} sqft · ${t('perSqft')}`, fmt(T.psf)]], [t('grand'), fmt(T.grand)]);
  }
  sel.forEach(si => {
    const sg = S.stages[si], x = T.stages[si];
    if (!sg.mat.length && !sg.lab.length) return;
    if (any) newPage(); any = true;
    heading(`${t('stageN', { n: si + 1 })} · ${nm(sg.name)}`, o.charges ? money((wantM ? x.mat : 0) + (wantL ? x.lab : 0)) : '');
    if (wantM && sg.mat.length) { sub(t('materials'), '#1C4FA1', o.charges ? money(x.mat) : ''); table(o.charges ? colsP : colsN, partRows(si, 'mat'), o.charges ? ['', t('total'), '', '', '', fmt(x.mat)] : null); }
    if (wantL && sg.lab.length) { sub(t('labour'), '#D98E04', o.charges ? money(x.lab) : ''); table(o.charges ? colsP : colsN, partRows(si, 'lab'), o.charges ? ['', t('total'), '', '', '', fmt(x.lab)] : null); }
  });
  if (o.qty) {
    if (any) newPage(); any = true; heading(t('ws_takeoff'));
    const n = S.stages.length, sw = .50 / n;
    const cols: Col[] = [{ label: t('item'), w: .30, wrap: true }, { label: t('unit'), w: .08 }, ...S.stages.map(sg => ({ label: nm(sg.name).split(/[\s&]/)[0], w: sw, r: true })), { label: t('total'), w: .12, r: true }];
    const rows: Cell[][] = [];
    const push = (name: string, unit: string, vals: number[]) => { const s = vals.reduce((a, b) => a + b, 0); if (s) rows.push([name, t('u_' + unit), ...vals.map(v => v ? fmtq(v) : '–'), fmtq(s)]); };
    S.elements.forEach(el => push(el.name, elementUnit(el), S.stages.map(sg => num(sg.qty?.[el.id]))));
    TK_DEFS.forEach(d => push(nm(d.name), d.u, S.stages.map(sg => num(sg.tk?.[d.k]))));
    table(cols, rows);
  }
  if (o.costs && o.charges) {
    if (any) newPage(); any = true; const Wc = workCosts(S, tkName, nm(wallType(S).name)); heading(t('ws_costs'), money(Wc.mat + Wc.lab));
    Wc.groups.forEach(g => {
      sub(t('cg_' + g.id), '#173F86', money(g.mat + g.lab));
      table([{ label: t('mixCase'), w: .32, wrap: true }, { label: t('qty'), w: .11, r: true }, { label: t('unit'), w: .08 }, { label: t('matPerU'), w: .12, r: true }, { label: t('labPerU'), w: .12, r: true }, { label: t('costPerU'), w: .11, r: true }, { label: t('total'), w: .14, r: true }],
        g.items.map(it => [it.nameKey ? t(it.nameKey) : it.name, fmtq(it.qty), t('u_' + it.unit), fmtq(it.matU), fmtq(it.labU), fmtq(it.matU + it.labU), fmt(it.mat + it.lab)]), [t('total'), '', '', '', '', '', fmt(g.mat + g.lab)]);
    });
  }
  if (o.pay) {
    if (any) newPage(); any = true; const { P, rows } = progRows(S, payments); heading(t('ws_payments'), money(P.all));
    sub(t('payProgress'), '#1C7F54', '');
    table([{ label: t('stage'), w: .34, wrap: true }, { label: t('type'), w: .14 }, { label: t('budget'), w: .16, r: true }, { label: t('paid'), w: .16, r: true }, { label: t('balance'), w: .14, r: true }, { label: '%', w: .06, r: true }],
      rows.map(r => [r.stage, r.type, fmt(r.budget), fmt(r.paid), fmt(r.budget - r.paid), r.pct.toFixed(0)]), [t('total'), '', fmt(T.sub), fmt(P.all), fmt(T.sub - P.all), (T.sub > 0 ? P.all / T.sub * 100 : 0).toFixed(0)]);
    sub(t('payLog'), '#173F86', '');
    const stageName = (id: string) => { const s = S.stages.find(x => x.id === id); return s ? nm(s.name) : id; };
    table([{ label: t('date'), w: .15 }, { label: t('stage'), w: .22, wrap: true }, { label: t('type'), w: .13 }, { label: t('payNote'), w: .32, wrap: true }, { label: t('amount'), w: .18, r: true }],
      payments.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).map(p => [p.date, stageName(p.stage), t(p.type === 'lab' ? 'labour' : 'materials'), p.note || '', fmt(num(p.amount))]), ['', t('total'), '', '', fmt(P.all)]);
  }
  if (!any) { ctx.textAlign = 'left'; ctx.fillStyle = '#5A6A86'; ctx.font = '400 22px ' + FB; ctx.fillText(t('nothing'), PM, y + 20); }
  pages.forEach((cv, i) => { const c = cv.getContext('2d')!; c.textAlign = 'center'; c.fillStyle = '#5A6A86'; c.font = '400 16px ' + FB; c.fillText(t('pageOf').replace('{a}', String(i + 1)).replace('{b}', String(pages.length)), PW / 2, PH - 46); });
  return pages;
}

export async function pdfBlob(pages: HTMLCanvasElement[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
  pages.forEach((cv, i) => { if (i) doc.addPage(); doc.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 595.28, 841.89, undefined, 'FAST'); });
  return doc.output('blob');
}
export function loadFonts(): Promise<unknown> {
  if (!document.fonts?.load) return Promise.resolve();
  const sample = 'Aa අදියර ද්‍රව්‍ය';
  return Promise.all(['400 19px "Inter"', '600 19px "Inter"', '400 19px "Noto Sans Sinhala"', '600 19px "Noto Sans Sinhala"', '700 34px "Barlow Semi Condensed"', '600 26px "Barlow Semi Condensed"'].map(f => document.fonts.load(f, sample).catch(() => {})));
}

/* ---------- CSV ---------- */
/* A text cell starting with = + - @ (or a tab or CR) would run as a formula in Excel or Sheets: prefix it with '. */
const csvCell = (v: unknown) => {
  let s = String(v == null ? '' : v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function buildCsv(S: Worksheet): string {
  const T = totals(S), L: unknown[][] = [[t('stage'), t('type'), t('item'), t('category'), t('qty'), t('unit'), t('rate'), t('amount')]];
  S.stages.forEach((sg, si) => {
    const d = T.stages[si].d;
    (['mat', 'lab'] as const).forEach(list => sg[list].forEach(r => {
      const rate = list === 'mat' ? matRate(S, r) : Math.round(labRate(S, r) * upliftOf(sg, r) * 100) / 100;
      L.push([nm(sg.name), t(list === 'mat' ? 'materials' : 'labour'), rowName(S, list, r), t('cat_' + r.cat), rowQty(r, d), t('u_' + rowUnit(S, list, r)), rate, Math.round(rowAmount(S, sg, list, r, d))]);
    }));
  });
  L.push([]); L.push([t('materials'), '', '', '', '', '', '', Math.round(T.mat)]); L.push([t('labour'), '', '', '', '', '', '', Math.round(T.lab)]);
  L.push([`${t('contingency')} ${num(S.contingency)}%`, '', '', '', '', '', '', Math.round(T.cont)]); L.push([t('grand'), '', '', '', '', '', '', Math.round(T.grand)]);
  return '﻿' + L.map(r => r.map(csvCell).join(',')).join('\r\n');
}
