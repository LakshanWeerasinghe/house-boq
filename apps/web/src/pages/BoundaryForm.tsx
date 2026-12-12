import { DEFAULT_BOUNDARY, boundaryFigures, num, type BoundaryInput } from '@house-boq/engine';
import { t } from '../i18n';
import { Num, fmtq } from '../lib';

/** 52.67 → 52′-8″ */
export function ftIn(ft: number) {
  const tot = Math.round(num(ft) * 12), f = Math.floor(tot / 12), i = tot - f * 12;
  return i ? `${f}′-${i}″` : `${f}′`;
}

type K = keyof BoundaryInput;
const GROUPS: { title: string; fields: [K, string][] }[] = [
  { title: 'bwWall', fields: [['length', 'bwLength'], ['openings', 'bwOpenings'], ['extraWall', 'bwExtra'], ['blockH', 'bwBlockH']] },
  { title: 'bwBase', fields: [['baseW', 'bwBaseW'], ['baseD', 'bwBaseD'], ['upperW', 'bwUpperW'], ['upperH', 'bwUpperH']] },
  { title: 'bwCols', fields: [['cols', 'bwColsN'], ['colB', 'bwColB'], ['colD', 'bwColD'], ['colH', 'bwColH'], ['linB', 'bwLinB'], ['linD', 'bwLinD'], ['bar', 'bwBar'], ['bars', 'bwBars'], ['linkCol', 'bwLinkCol'], ['linkLin', 'bwLinkLin']] },
  { title: 'bwEarth', fields: [['excav', 'bwExcav'], ['backfill', 'bwBackfill'], ['plaster', 'bwPlaster']] },
];

/** The measurements of a boundary wall. Every change refills the building's quantities. */
export function BoundaryForm({ value, onChange }: { value?: BoundaryInput; onChange: (b: BoundaryInput) => void }) {
  const b = { ...DEFAULT_BOUNDARY, ...(value || {}) }, f = boundaryFigures(b);
  return <>
    <p className="note">{t('bwHelp')}</p>
    <div className="bw-layout">
      <div className="bw-fields">
        {GROUPS.map(g => <section key={g.title} className="card">
          <h3>{t(g.title)}</h3>
          <div className="form">{g.fields.map(([k, label]) => <div key={k} className="fld">
            <label htmlFor={'bw-' + k}>{t(label)}</label>
            <Num id={'bw-' + k} value={Math.round(num(b[k]) * 100) / 100} label={t(label)} onChange={v => onChange({ ...b, [k]: v })} />
            {k === 'length' && <span className="hint">{ftIn(b.length)}</span>}
          </div>)}</div>
        </section>)}
      </div>
      <aside className="bw-side">
        <section className="card"><h3>{t('bwSection')}</h3><Section b={b} /></section>
        <section className="card"><h3>{t('bwResult')}</h3>
          <table className="kv"><tbody>
            <tr><td>{t('bwRubble')}</td><td className="r num">{fmtq(f.rubble)} cft</td></tr>
            <tr><td>{t('bwBlockLen')}</td><td className="r num">{ftIn(f.blockLen)}</td></tr>
            <tr><td>{t('bwBlockArea')}</td><td className="r num">{fmtq(f.wall)} sqft</td></tr>
            <tr><td>{t('bwColFt')}</td><td className="r num">{fmtq(f.colFt)} ft</td></tr>
            <tr><td>{t('bwLinFt')}</td><td className="r num">{ftIn(f.lintelFt)}</td></tr>
          </tbody></table>
          <p className="hint" style={{ marginTop: 8 }}>{t('bwNote')}</p>
        </section>
      </aside>
    </div>
  </>;
}

/** Cross-section to scale: rubble base (L-shaped when the upper part is narrower), block wall, coping lintel, ground line. */
function Section({ b }: { b: BoundaryInput }) {
  const s = 3.2, baseW = num(b.baseW), baseD = num(b.baseD), upW = num(b.upperW), upH = num(b.upperH), blkH = num(b.blockH), linD = num(b.linD), blkW = 4, linB = num(b.linB) || 4;
  const totH = baseD + upH + blkH + linD, W = Math.max(baseW, upW, linB) + 40, H = totH + 22;
  const x0 = 26, yb = H - 6, ground = yb - baseD - Math.min(upH, 24);
  const r = (x: number, y: number, w: number, h: number, cls: string, label?: string) => <g><rect x={x * s} y={y * s} width={w * s} height={h * s} className={cls} />{label && <text x={(x + w + 2) * s} y={(y + h / 2) * s + 4} className="bw-lbl">{label}</text>}</g>;
  return <svg viewBox={`0 0 ${W * s + 120} ${H * s}`} className="bw-svg" role="img" aria-label={t('bwSection')}>
    <line x1={0} x2={W * s + 120} y1={ground * s} y2={ground * s} className="bw-ground" />
    <text x={4} y={ground * s - 5} className="bw-lbl">{t('bwGround')}</text>
    {r(x0, yb - baseD, baseW, baseD, 'bw-rubble', `${fmtq(baseW)}″ × ${fmtq(baseD)}″`)}
    {r(x0, yb - baseD - upH, upW, upH, 'bw-rubble', `${fmtq(upW)}″ × ${ftIn(upH / 12)}`)}
    {r(x0 + (upW - blkW) / 2, yb - baseD - upH - blkH, blkW, blkH, 'bw-block', `${t('bwBlockWord')} ${ftIn(blkH / 12)}`)}
    {r(x0 + (upW - linB) / 2, yb - baseD - upH - blkH - linD, linB, linD, 'bw-lintel', `${fmtq(linB)}″ × ${fmtq(linD)}″`)}
  </svg>;
}
