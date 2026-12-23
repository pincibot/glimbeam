import { useEffect, useRef } from 'react';
import { drawGem, drawPiece, drawPlate, HEX, pip } from '../game/art.ts';
import { useT } from '../i18n.ts';
import { get } from '../services/save.ts';
import { Sheet } from './bits.tsx';

const S = 120;
function Pic({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d'); if (!c) return;
    const { tile, gem } = get().equip; c.clearRect(0, 0, S, S);
    if (id === 'mix') { drawGem(c, S, gem, 3, false); [1, 2].forEach((b, i) => { pip(c, b, 51 + i * 18, 61, 7); c.lineWidth = 3; c.strokeStyle = HEX[b]; c.stroke(); }); return; }
    if (id === 'rail') { c.lineCap = 'round'; c.strokeStyle = HEX[6]; c.globalAlpha = 0.5; c.lineWidth = 30; c.beginPath(); c.moveTo(18, 60); c.lineTo(102, 60); c.stroke(); c.globalAlpha = 1; c.translate(22, 12); c.scale(0.8, 0.8); }
    drawPlate(c, S, tile, id === 'prism'); drawPiece(c, S, tile, { wedge: 'w', splitter: 's', prism: 'p' }[id] ?? 'm');
    c.setTransform(1, 0, 0, 1, 0, 0);
  }, [id]);
  return <canvas ref={ref} width={S} height={S} aria-hidden="true" />;
}
/** Every piece on one page, one tap away on any board. */
export function Guide({ onClose }: { onClose(): void }) {
  const t = useT(), rows: [string, string][] = [['mirror', 'tip0'], ['mix', 'tip1'], ['rail', 'tip3'], ['prism', 'tip5'], ['wedge', 'tip2'], ['splitter', 'tip4']];
  return <Sheet title={t('guide')} onClose={onClose}>{rows.map(([id, text]) => <div className="row guide" key={id}><Pic id={id} /><p>{t(text)}</p></div>)}</Sheet>;
}
