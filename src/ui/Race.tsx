import { useEffect, useReducer, useRef, useState } from 'react';
import { startState, trace } from '../core/light.ts';
import { RACE_UNLOCK, raceBoard } from '../core/race.ts';
import { applyAction } from '../core/run.ts';
import { hint as findHint } from '../core/solver.ts';
import type { Action, BoardState, Level } from '../core/types.ts';
import { mountBoard } from '../game/board.ts';
import { num, useT } from '../i18n.ts';
import { buzz, sfx } from '../services/audio.ts';
import * as cloud from '../services/cloud.ts';
import * as save from '../services/save.ts';
import { share } from '../services/share.ts';
import { Btn, Icon, Sheet } from './bits.tsx';
import { Join } from './Join.tsx';

const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const took = (ms: number) => { const s = Math.floor(ms / 100) / 10; return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };

export function Race({ onExit }: { onExit(): void }) {
  const t = useT(), s = save.useSave(), [race, setRace] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [code, setCode] = useState(''), [ladder, setLadder] = useState<cloud.Rung[] | null | undefined>(), [laps, setLaps] = useState<cloud.Lap[] | null | undefined>(), [tab, setTab] = useState<'points' | 'times'>('points');
  const online = s.settings.online;
  useEffect(() => { if (!online || race) return; let on = true; void cloud.raceLadder().then((l) => { if (on) setLadder(l); }); void cloud.raceTimes().then((l) => { if (on) setLaps(l); }); return () => { on = false; }; }, [online, race]);
  const enter = async (c: string | null, friends: boolean) => {
    setBusy(true); setError('');
    const r = await cloud.raceJoin(c, friends);
    setBusy(false);
    if (r.id) setRace(r.id); else setError(t(['not_found', 'locked', 'slow_down'].includes(r.error ?? '') ? `e_${r.error}` : 'e_offline', { m: num(RACE_UNLOCK) }));
  };
  if (race) return <Live key={race} id={race} onExit={() => setRace('')} again={(friends) => { setRace(''); void enter(null, friends); }} />;
  return (
    <main className="play lobby">
      <header className="top"><button type="button" className="icon" data-back aria-label={t('back')} onClick={() => { sfx.tap(); onExit(); }}><Icon n="back" /></button><h1>{t('race')}</h1><span className="icon" /></header>
      <div className="page">
        <p>{t('race_how')}</p>
        {!online ? <Join /> : <>
          <div className="col">
            <Btn kind="main big" id="find" disabled={busy} onClick={() => void enter(null, false)}>{t('race_find')}</Btn>
            <Btn id="friends" disabled={busy} onClick={() => void enter(null, true)}>{t('race_friends')}</Btn>
          </div>
          <label>{t('race_code')}<span className="line"><input id="race-code" value={code} maxLength={5} autoCapitalize="characters" autoComplete="off" onChange={(e) => setCode(e.target.value.toUpperCase())} /><Btn kind="small" disabled={busy || code.trim().length !== 5} onClick={() => void enter(code.trim(), false)}>{t('race_enter')}</Btn></span></label>
          {error && <p role="alert" className="warn">{error}</p>}
          <section><h2>{t('race_ladder')}</h2>
            <div className="chips tabs2">{(['points', 'times'] as const).map((k) => <button key={k} type="button" id={`tab-${k}`} aria-pressed={tab === k} onClick={() => { sfx.tap(); setTab(k); }}>{t(`tab_${k}`)}</button>)}</div>
            {tab === 'times' && <p className="dim">{t('times_sub')}</p>}
            <Ranks rows={(tab === 'points' ? ladder?.map((r) => ({ ...r, value: num(r.points) })) : laps?.map((r) => ({ ...r, value: took(r.ms) }))) ?? (tab === 'points' ? ladder : laps) as null | undefined} empty={t(tab === 'points' ? 'race_no_ladder' : 'race_no_times')} /></section>
        </>}
      </div>
    </main>
  );
}

function Ranks({ rows, empty }: { rows: { place: number; name: string; value: string; me: boolean }[] | null | undefined; empty: string }) {
  const t = useT();
  if (!rows) return <p className="dim">{t(rows === null ? 'board_off' : 'acc_wait')}</p>;
  if (!rows.length) return <p className="dim">{empty}</p>;
  return <ol className="ranks">{rows.map((r) => <li key={r.place} className={r.me ? 'me' : ''}><i>{r.place}</i><b>{r.name}</b><span>{r.value}</span></li>)}</ol>;
}

function Live({ id, onExit, again }: { id: string; onExit(): void; again(friends: boolean): void }) {
  const t = useT(), [st, setSt] = useState<cloud.RaceState | null>(null), [level, setLevel] = useState<Level | null>(null), [lost, setLost] = useState(false), [done, setDone] = useState<'' | 'sending' | 'sent'>(''), [ask, setAsk] = useState(false), [note, setNote] = useState('');
  const [, tick] = useReducer((n: number) => n + 1, 0), at = useRef(0), lit = useRef(0), over = useRef(false), beeped = useRef(-1);
  // One question a second keeps everyone's screen current, and tells the server that this player is still here.
  useEffect(() => {
    let on = true, misses = 0, h = 0;
    const poll = async () => {
      const r = await cloud.raceState(id, lit.current);
      if (!on) return;
      if (r) { misses = 0; setLost(false); at.current = performance.now(); setSt(r); over.current = r.closed; } else if (++misses > 4) setLost(true);
      if (!r?.closed) h = window.setTimeout(poll, r && r.starts_in !== null && r.starts_in > 0 && r.starts_in < 1200 ? Math.max(60, r.starts_in + 40) : 1000);
    };
    void poll();
    const c = window.setInterval(tick, 200), bye = () => { if (!over.current) void cloud.raceLeave(id); };
    addEventListener('pagehide', bye);
    return () => { on = false; clearTimeout(h); clearInterval(c); removeEventListener('pagehide', bye); bye(); };
  }, [id]);
  useEffect(() => { if (st?.seed != null && !level) setLevel(raceBoard(st.seed)); }, [st?.seed, level]);
  const since = performance.now() - at.current, startsIn = st?.starts_in == null ? null : st.starts_in - since, endsIn = st?.ends_in == null ? 0 : st.ends_in - since;
  const count = startsIn !== null && startsIn > 0 ? Math.ceil(startsIn / 1000) : 0;
  useEffect(() => { if (count && count <= 3 && beeped.current !== count) { beeped.current = count; sfx.tap(); } }, [count]);
  const me = st?.players.find((p) => p.me), closed = !!st?.closed, gems = level?.gems.length ?? 0;
  useEffect(() => { if (closed && me?.place === 1) { sfx.win(); buzz([20, 40, 30]); } else if (closed && me && !me.place) sfx.lose(); }, [closed]); // eslint-disable-line
  const solved = async (log: Action[]) => { setDone('sending'); await cloud.raceFinish(id, log); setDone('sent'); };
  const send = async () => { const r = await share(t('race_invite', { c: st!.code! })); setNote(r === 'copied' || r === 'failed' ? t(`share_${r}`) : ''); };
  const players = <ol className="racers">{st?.players.map((p, i) => <li key={i} className={`${p.me ? 'me' : ''} ${p.gone ? 'gone' : ''}`}><b>{p.name}</b>
    <span>{p.place ? took(p.time ?? 0) : p.gone ? t('race_gone') : level ? `${p.me ? lit.current : p.lit}/${gems}` : ''}</span>{level && <i style={{ width: `${p.place ? 100 : ((p.me ? lit.current : p.lit) / Math.max(1, gems)) * 100}%` }} />}</li>)}</ol>;
  return (
    <main className="play race">
      <header className="top">
        <button type="button" className="icon" data-back aria-label={t('race_leave')} onClick={() => { sfx.tap(); if (level && !closed && !me?.place) setAsk(true); else onExit(); }}><Icon n="back" /></button>
        <h1>{t('race')}</h1><span className="wallet" aria-label={t('race_time')}>{level && !closed ? clock(endsIn) : '–'}</span>
      </header>
      {players}
      {lost && <p className="warn" role="alert">{t('e_offline')}</p>}
      {level ? <Arena level={level} frozen={closed || !!done} onLit={(n) => { lit.current = n; tick(); }} onSolved={(log) => void solved(log)} />
        : <div className="lounge">{count ? <><p>{t('race_starts')}</p><b className="count" key={count}>{count}</b></>
          : <><h2>{t(st?.code ? 'race_share' : 'race_wait')}</h2>{st?.code ? <><b className="code">{st.code}</b><Btn kind="main" onClick={() => void send()}>{t('race_share_btn')}</Btn>{note && <p role="status">{note}</p>}</> : <p className="dim">{t('race_wait_sub')}</p>}</>}</div>}
      <p className="tip" aria-live="polite">{closed ? '' : done === 'sending' ? t('race_sending') : done || me?.place ? t('race_waiting_rest') : ''}</p>
      {ask && !closed && <Sheet title={t('race_leave')} onClose={() => setAsk(false)}><p>{t('race_leave_q')}</p><div className="col"><Btn kind="danger" onClick={onExit}>{t('race_leave')}</Btn><Btn kind="ghost" onClick={() => setAsk(false)}>{t('cancel')}</Btn></div></Sheet>}
      {closed && <Sheet title={me?.place === 1 ? t('race_win') : me?.place ? t('race_place', { n: me.place }) : t('race_out')} onBack={onExit}>
        {players}
        <p className="earned">{st!.code ? t('race_friendly') : me?.points != null && <strong>{t('race_points', { n: `${me.points > 0 ? '+' : ''}${me.points}` })}</strong>}</p>
        <div className="col"><Btn kind="main" onClick={() => again(!!st!.code)}>{t('race_again')}</Btn><Btn kind="ghost" onClick={onExit}>{t('done')}</Btn></div>
      </Sheet>}
    </main>
  );
}

/** The race board. No undo, no hints: every move is part of what the server replays. */
function Arena({ level, frozen, onLit, onSolved }: { level: Level; frozen: boolean; onLit(n: number): void; onSolved(log: Action[]): void }) {
  const t = useT(), box = useRef<HTMLDivElement>(null), cb = useRef({ onLit, onSolved, frozen }), [n, setN] = useState(0);
  cb.current = { onLit, onSolved, frozen };
  useEffect(() => {
    let st: BoardState = startState(level); const log: Action[] = []; let over = false;
    const look = save.get(), motion = look.settings.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const report = () => { const g = trace(level, st).gems.filter((m, i) => m === level.gems[i].c).length; setN(g); cb.current.onLit(g); };
    const m = mountBoard(box.current!, {
      act: (a) => {
        if (over || cb.current.frozen) return null;
        const next = { rot: [...st.rot], pos: [...st.pos] };
        if (!applyAction(level, next, a)) return null;
        st = next; log.push(a); if (a[1] < 0) sfx.rotate(); else sfx.slide(); buzz(8); report();
        if (trace(level, st).solved) { over = true; m.scene.celebrate(); cb.current.onSolved(log); }
        return st;
      }, gemLit: (c) => sfx.gem(c), tick: () => sfx.tap(), deny: () => sfx.deny(),
    }, { ...look.equip, motion });
    m.scene.show(level, st); report();
    if (import.meta.env.MODE === 'e2e') Object.assign(window, { __race: { scene: m.scene, level, state: () => st, next: () => (over ? null : findHint(level, st)) } });
    const key = (e: KeyboardEvent) => { if (!document.querySelector('dialog[open]') && !(e.target as HTMLElement).closest(e.key === ' ' || e.key === 'Enter' ? 'button,input' : 'input') && m.scene.key(e)) e.preventDefault(); };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); m.destroy(); };
  }, [level]);
  return <div className="board" ref={box} role="group" tabIndex={0} aria-label={t('board_a11y', { n, m: level.gems.length })} />;
}
