import { useEffect, useRef, type ReactNode } from 'react';
import { sfx } from '../services/audio.ts';
import { translate as t } from '../i18n.ts';

const P: Record<string, ReactNode> = {
  back: <path d="M15 5l-7 7 7 7" />, close: <path d="M6 6l12 12M18 6L6 18" />,
  undo: <path d="M8 5L4 9l4 4M4 9h9a6 6 0 010 12h-3" />, restart: <path d="M19 12a7 7 0 11-2.2-5.1M19 3v5h-5" />,
  bulb: <path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.8 10.7c.6.5.8 1.2.8 2.3h6c0-1.1.2-1.8.8-2.3A6 6 0 0012 3z" />,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>,
  play: <path d="M12 3l9 16H3z" />, goals: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.5" /></>,
  style: <path d="M12 3l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" />, user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.5 3.8-6.5 8-6.5s7.2 2 8 6.5" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>, check: <path d="M5 13l4 4L19 7" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" /></>,
  loop: <path d="M7 8.5a3.5 3.5 0 100 7c3.5 0 6.5-7 10-7a3.5 3.5 0 110 7c-3.5 0-6.5-7-10-7z" />, help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 113.7 2.2c-.8.4-1.2 1-1.2 1.8M12 16.8v.1" /></>, cup: <path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4c0 3 1 4.5 3.5 4.5M17 6h3c0 3-1 4.5-3.5 4.5M12 14v4M8 21h8M9.5 18h5" />,
  flag: <path d="M6 21V4h11l-2 4 2 4H6" />,
  gift: <><rect x="4" y="10" width="16" height="10" rx="1.5" /><path d="M3 7h18v3H3zM12 7v13M12 7C9 7 7.5 5.5 8 4s3-1 4 3c1-4 3.5-4.5 4-3s-1 3-4 3" /></>,
};
export const Icon = ({ n, s = 24 }: { n: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
);
export const Coin = ({ s = 18 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1l7.8 4.5v9L10 19l-7.8-4.5v-9z" fill="#ffd93b" /><path d="M10 1l7.8 4.5L10 10 2.2 5.5z" fill="#fff2ad" /><path d="M10 10v9l7.8-4.5v-9z" fill="#e8a81f" /></svg>
);
export const Star = ({ on, s = 24 }: { on: boolean; s?: number }) => (
  <svg className={on ? 'star on' : 'star'} width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.7 7.2.7-5.4 4.9 1.6 7.2L12 17.7l-6.4 3.8 1.6-7.2L1.8 9.4 9 8.7z" /></svg>
);
export const Stars = ({ n, s }: { n: number; s?: number }) => <span className="stars" role="img" aria-label={`${n}/3`}>{[1, 2, 3].map((i) => <Star key={i} on={n >= i} s={s} />)}</span>;

export function Btn({ kind = '', onClick, children, ...rest }: { kind?: string; onClick(): void; children: ReactNode; disabled?: boolean; 'aria-label'?: string; 'aria-pressed'?: boolean; id?: string }) {
  return <button type="button" className={`btn ${kind}`} onClick={() => { sfx.tap(); onClick(); }} {...rest}>{children}</button>;
}
export function Bar({ v, of }: { v: number; of: number }) {
  return <span className="bar" role="progressbar" aria-label={`${v}/${of}`} aria-valuenow={v} aria-valuemax={of}><i style={{ width: `${Math.min(100, (v / of) * 100)}%` }} /></span>;
}
/** `onBack` is where Escape and Android's back button lead when a sheet has no close button. */
export function Sheet({ title, onClose, onBack, children, solid }: { title: string; onClose?: () => void; onBack?: () => void; children: ReactNode; solid?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), leave = useRef<(() => void) | undefined>(undefined);
  leave.current = onClose ?? onBack;
  useEffect(() => {
    const d = ref.current!; if (!d.open) d.showModal();
    // A browser may close a dialog by force after repeated Escapes: never leave the player behind a dead board.
    const closed = () => { if (leave.current) leave.current(); else d.showModal(); };
    d.addEventListener('close', closed);
    return () => { d.removeEventListener('close', closed); d.close(); };
  }, []);
  return (
    <dialog ref={ref} className={solid ? 'sheet solid' : 'sheet'} aria-label={title} onCancel={(e) => { e.preventDefault(); leave.current?.(); }} onClick={(e) => { if (e.target === ref.current) onClose?.(); }}>
      <div className="sheet-in">
        <header><h2>{title}</h2>{onClose && <button type="button" className="icon" aria-label={t('close')} onClick={onClose}><Icon n="close" /></button>}</header>
        {children}
      </div>
    </dialog>
  );
}
export function Prize({ r }: { r: { coins?: number; hints?: number; item?: string } }) {
  return <span className="prize">{r.coins ? <><Coin />{r.coins}</> : null}{r.hints ? <><Icon n="bulb" s={18} />{r.hints}</> : null}{r.item ? <Icon n="style" s={18} /> : null}</span>;
}
