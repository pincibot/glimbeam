import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import levels from '../data/levels.json';
import { startState, trace } from '../core/light.ts';
import { hint as findHint } from '../core/solver.ts';
import { applyAction, boardPoints, refund, START_BANK, WEEKLY_BOARDS } from '../core/run.ts';
import { dayNumber, weekNumber, weekSeed } from '../core/calendar.ts';
import { bits } from '../core/generator.ts';
import type { Action, BoardState, Level } from '../core/types.ts';
import { mountBoard, type BoardScene } from '../game/board.ts';
import { buzz, sfx } from '../services/audio.ts';
import { getDaily, getRunBoard } from '../services/boards.ts';
import { offerReady, takeOffer } from '../services/ads.ts';
import { submitWeekly } from '../services/cloud.ts';
import { track } from '../services/analytics.ts';
import * as save from '../services/save.ts';
import { share } from '../services/share.ts';
import { num, shortDate, useT } from '../i18n.ts';
import { Guide } from './Guide.tsx';
import { Btn, Coin, Icon, Sheet, Star } from './bits.tsx';

export type Mode = { k: 'level'; i: number } | { k: 'daily' } | { k: 'endless' } | { k: 'weekly' };
const LEVELS = levels as unknown as Level[];
const HINT_PRICE = 25, MORE_PRICE = 30, MORE = 3;

/** What a board can teach, in teaching order, with the tip that explains it. */
const IDEAS: [string, string, (l: Level) => boolean][] = [
  ['mirror', 'tip0', () => true], ['mix', 'tip1', (l) => l.gems.some((g) => bits(g.c) > 1)], ['rail', 'tip3', (l) => l.pieces.some((p) => p.rail)],
  ['prism', 'tip5', (l) => l.pieces.some((p) => p.t === 'p')], ['wedge', 'tip2', (l) => l.pieces.some((p) => p.t === 'w')], ['splitter', 'tip4', (l) => l.pieces.some((p) => p.t === 's')],
];
interface Session {
  lv: Level | null; st: BoardState; moves: number; extra: number; hist: BoardState[]; usedHint: boolean;
  phase: 'load' | 'play' | 'won' | 'lost' | 'over'; win: save.Win | null;
  day: number; run: save.RunSave | null; gain: number; ideas: string[];
}
const copy = (s: BoardState) => ({ rot: [...s.rot], pos: [...s.pos] });

export function Play({ mode, go }: { mode: Mode; go(m: Mode | null, screen?: 'home' | 'levels'): void }) {
  const t = useT(), data = save.useSave(), [, draw] = useReducer((n: number) => n + 1, 0);
  const box = useRef<HTMLDivElement>(null), view = useRef<BoardScene | null>(null), alive = useRef(true), timers = useRef<number[]>([]);
  const ses = useRef<Session>({ lv: null, st: { rot: [], pos: [] }, moves: 0, extra: 0, hist: [], usedHint: false, phase: 'load', win: null, day: dayNumber(), run: null, gain: 0, ideas: [] });
  const [note, setNote] = useState(''), [askHint, setAskHint] = useState(false), [guide, setGuide] = useState(false), [shared, setShared] = useState(''), rest = useRef<(on: boolean) => void>(() => {});
  const S = ses.current, isRun = mode.k === 'endless' || mode.k === 'weekly', runKey = mode.k === 'weekly' ? 'weekly' : 'endless';
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(() => { if (alive.current) fn(); }, ms)); };
  const limit = S.lv?.lim ? S.lv.lim + S.extra : 0;
  const left = isRun ? S.run?.bank ?? START_BANK : limit - S.moves;

  const begin = (lv: Level, st?: BoardState | null) => {
    Object.assign(S, { lv, st: st ? copy(st) : startState(lv), moves: S.run?.n ?? 0, extra: 0, hist: [], usedHint: false, phase: 'play', win: null, ideas: IDEAS.filter(([id, , has]) => !save.get().seen.includes(id) && has(lv)).map(([id]) => id) });
    view.current?.show(lv, S.st); setNote(''); setShared(''); draw();
  };
  const storeRun = () => { const r = S.run!; r.st = copy(S.st); save.update((s) => { s.runs[runKey] = structuredClone(r); }); };
  const loadBoard = async () => {
    const r = S.run!, lv = await getRunBoard(r.seed, r.index);
    if (!alive.current || S.run !== r) return;
    begin(lv, r.st);
    if (r.bank <= 0) { S.phase = 'lost'; draw(); }
    void getRunBoard(r.seed, r.index + 1);
  };
  const newRun = () => {
    const seed = mode.k === 'weekly' ? weekSeed(weekNumber()) : (Math.random() * 4294967296) >>> 0;
    S.run = { seed, index: 0, bank: START_BANK, score: 0, n: 0, st: null, log: [[]] };
    S.phase = 'load'; draw(); void loadBoard();
  };
  const start = async () => {
    timers.current.forEach(clearTimeout); timers.current = [];
    if (mode.k === 'level') { S.run = null; begin(LEVELS[mode.i]); track('level_start', { level: mode.i + 1 }); if (mode.i === 0 && !data.levels[0]) view.current?.hint(findHint(S.lv!, S.st)); }
    else if (mode.k === 'daily') { S.run = null; S.day = dayNumber(); const lv = await getDaily(S.day); if (alive.current) begin(lv); }
    else {
      const old = save.get().runs[runKey];
      if (old && (old.bank > 0 || (mode.k === 'endless' && !old.continued)) && (mode.k === 'endless' || old.seed === weekSeed(weekNumber()))) { S.run = structuredClone(old); void loadBoard(); } else newRun();
    }
  };

  const endRun = () => {
    const r = S.run!, boards = r.log.length - 1, live = mode.k !== 'weekly' || r.seed === weekSeed(weekNumber());
    S.win = save.finishRun(runKey, live ? r.score : 0, boards);
    if (mode.k === 'weekly' && live) void submitWeekly(weekNumber(), r.log);
    track('run_end', { mode: mode.k, boards, score: r.score });
  };
  const solved = () => {
    const lv = S.lv!; S.phase = 'won';
    later(() => { view.current?.celebrate(); sfx.win(); buzz([20, 40, 30]); }, 380);
    save.update((s) => {
      save.count(s, 'gems', lv.gems.length); save.count(s, 'mixed', lv.gems.filter((g) => bits(g.c) > 1).length); save.count(s, 'white', lv.gems.filter((g) => g.c === 7).length);
      if (isRun) save.count(s, 'boards');
      s.seen = [...new Set([...s.seen, ...S.ideas])];
    });
    if (isRun) {
      const r = S.run!; S.gain = refund(r.index, lv.par);
      r.score += boardPoints(r.index, lv.par, r.n); r.bank += S.gain; r.index++; r.n = 0; r.st = null; r.log.push([]);
      if (mode.k === 'weekly' && r.index >= WEEKLY_BOARDS) { endRun(); later(() => { S.phase = 'over'; draw(); }, 1350); return; }
      save.update((s) => { s.runs[runKey] = structuredClone(r); });
      later(() => void loadBoard(), 1350);
    } else {
      S.win = mode.k === 'daily' ? save.finishDaily(S.day, lv.par, S.moves) : save.finishLevel((mode as { i: number }).i, lv.par, S.moves, !!lv.lim, S.usedHint);
      if (mode.k === 'level') track('level_win', { level: mode.i + 1, moves: S.moves, stars: S.win.stars, hint: S.usedHint }); else track('daily_win', { moves: S.moves });
      later(() => { S.phase = 'over'; draw(); [0, 1, 2].forEach((i) => { if (i < S.win!.stars) later(() => sfx.star(i), 250 + i * 190); }); }, 1250);
    }
  };
  const act = (a: Action): BoardState | null => {
    if (S.phase !== 'play' || !S.lv) return null;
    const st = copy(S.st);
    if (!applyAction(S.lv, st, a)) return null;
    S.hist.push(S.st); S.st = st; S.moves++; setNote('');
    if (a[1] < 0) sfx.rotate(); else sfx.slide();
    buzz(8);
    save.update((s) => save.count(s, a[1] < 0 ? 'rotates' : 'slides'));
    if (S.run) { S.run.bank--; S.run.n = S.moves; S.run.log[S.run.log.length - 1].push(a); }
    if (trace(S.lv, st).solved) solved();
    else if (S.run && S.run.bank <= 0) {
      S.phase = 'lost';
      // Settled at once, so leaving or reloading now cannot win the last move back.
      const final = mode.k === 'weekly' || !!S.run.continued;
      if (final) endRun(); else storeRun();
      later(() => { sfx.lose(); if (final) S.phase = 'over'; draw(); }, 550);
    } else if (S.lv.lim && S.moves >= S.lv.lim + S.extra) {
      S.phase = 'lost'; later(() => { sfx.lose(); draw(); }, 550); track('level_fail', { level: mode.k === 'level' ? mode.i + 1 : 0 });
    } else if (S.run) storeRun();
    draw();
    return st;
  };
  const actRef = useRef(act); actRef.current = act;
  const startRef = useRef(start); startRef.current = start;

  useEffect(() => {
    alive.current = true;
    const { equip, settings } = save.get();
    const m = mountBoard(box.current!, { act: (a) => actRef.current(a), gemLit: (c) => sfx.gem(c), tick: () => sfx.tap(), deny: () => sfx.deny() }, { ...equip, motion: settings.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches });
    view.current = m.scene; rest.current = m.rest;
    if (import.meta.env.MODE === 'e2e') Object.assign(window, { __prism: { scene: m.scene, ses: ses.current, next: () => findHint(ses.current.lv!, ses.current.st) } });
    if (ses.current.lv) m.scene.show(ses.current.lv, ses.current.st);
    const key = (e: KeyboardEvent) => { if (!document.querySelector('dialog[open]') && !(e.target as HTMLElement).closest(e.key === ' ' || e.key === 'Enter' ? 'button,input' : 'input') && m.scene.key(e)) e.preventDefault(); };
    addEventListener('keydown', key);
    const clock = window.setInterval(() => { if (!document.hidden) save.update((s) => { s.playMs += 20000; }); }, 20000);
    return () => { alive.current = false; timers.current.forEach(clearTimeout); clearInterval(clock); removeEventListener('keydown', key); m.destroy(); };
  }, []);
  useEffect(() => { rest.current(S.phase === 'over'); }, [S.phase]);
  const id = mode.k === 'level' ? `l${mode.i}` : mode.k;
  useEffect(() => { void startRef.current(); }, [id]);

  const undo = () => { const p = S.hist.pop(); if (!p || S.phase !== 'play') return; S.st = p; S.moves--; view.current?.sync(p); draw(); };
  const restart = () => { sfx.slide(); S.run = null; begin(S.lv!); };
  const showHint = useCallback(() => {
    const s = ses.current; if (s.phase !== 'play' || !s.lv || view.current?.hinted) return; // the same hint is never charged twice
    const a = findHint(s.lv, s.st);
    if (!a) { setNote(t('no_route')); return; }
    save.update((d) => { d.hints--; }); s.usedHint = true; view.current?.hint(a);
  }, [t]);
  const more = (paid: boolean) => {
    if (paid) { if (save.get().coins < MORE_PRICE) return; save.update((s) => { s.coins -= MORE_PRICE; }); }
    if (S.run) { S.run.bank += MORE; S.run.continued = true; storeRun(); } else S.extra += MORE;
    S.phase = 'play'; draw();
  };

  // Says how it went and never how to solve it.
  const shareResult = async () => {
    const stars = S.win!.stars, text = S.run ? t('share_run', { m: t(mode.k).toLowerCase(), n: num(S.run.score), b: S.run.log.length - 1 })
      : t('share_daily', { d: shortDate(S.day), s: '★'.repeat(stars) + '☆'.repeat(3 - stars), n: S.moves, p: S.lv!.par });
    const r = await share(text);
    if (r === 'copied' || r === 'failed') setShared(t(`share_${r}`));
  };
  const lvl = mode.k === 'level' ? mode.i : -1, endLost = () => { if (S.run) { endRun(); S.phase = 'over'; draw(); } else go(null, 'levels'); };
  const title = mode.k === 'level' ? t('level', { n: lvl + 1 }) : isRun ? t('board', { n: (S.run?.index ?? 0) + (S.phase === 'won' ? 0 : 1) }) : t('daily');
  const fresh = S.ideas.filter((i) => i !== 'mirror' || S.ideas.length === 1), idea = IDEAS.find(([i]) => i === fresh[0]);
  const tip = note || (S.phase !== 'play' ? '' : fresh.length > 1 ? t('tipmany') : idea ? t(idea[1]) : isRun ? (S.run?.index === 0 ? t('tiprun') : '') : S.lv?.lim && S.moves === 0 && lvl < 20 ? t('tiplim') : '');
  const litNow = S.lv ? trace(S.lv, S.st).gems.filter((m, i) => m === S.lv!.gems[i].c).length : 0, finished = lvl === LEVELS.length - 1 && save.statOf(data, 'levels') === LEVELS.length;
  const canNext = lvl >= 0 && lvl + 1 < LEVELS.length, best = lvl >= 0 ? data.levels[lvl]?.[1] : undefined;

  return (
    <main className="play">
      <header className="top">
        <button type="button" className="icon" data-back aria-label={t('back')} onClick={() => { sfx.tap(); go(null, mode.k === 'level' ? 'levels' : 'home'); }}><Icon n="back" /></button>
        <h1>{title}</h1>
        <button type="button" className="icon help" aria-label={t('guide')} onClick={() => { sfx.tap(); setGuide(true); }}><Icon n="help" /></button>
      </header>
      <div className="hud">
        {isRun || limit ? <div className={left <= 2 ? 'low' : ''}><b key={left} className="bump">{left}</b><span>{t('moves_left')}</span></div> : <div><b>{S.moves}</b><span>{t('moves')}</span></div>}
        {isRun ? <><div><b>{num(S.run?.score ?? 0)}</b><span>{t('score')}</span></div><div><b>{num(mode.k === 'weekly' ? save.weeklyBest(data) : data.best.endless)}</b><span>{t('best')}</span></div></>
          : <><div><b>{S.lv?.par ?? '–'}</b><span>{t('par')}</span></div>{best !== undefined && <div><b>{best}</b><span>{t('best')}</span></div>}</>}
      </div>
      <div className="board" ref={box} role="group" tabIndex={0} aria-label={t('board_a11y', { n: litNow, m: S.lv?.gems.length ?? 0 })}>
        {S.phase === 'load' && <p className="wait">{t('loading')}</p>}
        {isRun && S.phase === 'won' && <p className="gain" key={S.run!.index}>+{S.gain}</p>}
      </div>
      <p className="tip" aria-live="polite">{tip}</p>
      <nav className="tools">
        {!isRun && <Btn kind="tool" onClick={undo} disabled={!S.hist.length || S.phase !== 'play'}><Icon n="undo" />{t('undo')}</Btn>}
        {!isRun && <Btn kind="tool" onClick={restart} disabled={!S.moves || S.phase !== 'play'}><Icon n="restart" />{t('restart')}</Btn>}
        {mode.k !== 'weekly' && <Btn kind="tool" onClick={() => (data.hints > 0 ? showHint() : setAskHint(true))} disabled={S.phase !== 'play'}><Icon n="bulb" />{t('hint')}<em>{data.hints}</em></Btn>}
      </nav>

      {guide && <Guide onClose={() => setGuide(false)} />}

      {askHint && <Sheet title={t('no_hint')} onClose={() => setAskHint(false)}>
        <div className="col">
          <Btn kind="main" disabled={data.coins < HINT_PRICE} onClick={() => { save.update((s) => { s.coins -= HINT_PRICE; s.hints++; }); setAskHint(false); showHint(); }}><Coin />{t('buy_hint', { n: HINT_PRICE })}</Btn>
          {data.coins < HINT_PRICE && <p className="dim">{t('need', { n: HINT_PRICE - data.coins })}</p>}
          {offerReady() && <Btn onClick={async () => { if (await takeOffer('hint')) { save.update((s) => { s.hints++; }); setAskHint(false); showHint(); } }}>{t(data.premium ? 'claim' : 'ad')}</Btn>}
        </div>
      </Sheet>}

      {S.phase === 'lost' && !(mode.k === 'weekly' || S.run?.continued) && <Late ms={600}><Sheet title={t('out')} onBack={endLost}>
        <p>{S.run ? t('boards_n', { n: S.run.index }) : t('out_sub')}</p>
        <div className="col">
          {!S.run && <Btn kind="main" onClick={restart}>{t('retry')}</Btn>}
          <Btn disabled={data.coins < MORE_PRICE} onClick={() => more(true)}>{t('plus3')} <span className="prize"><Coin />{MORE_PRICE}</span></Btn>
          {offerReady() && <Btn onClick={async () => { if (await takeOffer('moves')) more(false); }}>{t('plus3')}, {t(data.premium ? 'claim' : 'ad')}</Btn>}
          <Btn kind="ghost" onClick={endLost}>{S.run ? t('done') : t('menu')}</Btn>
        </div>
      </Sheet></Late>}

      {S.phase === 'over' && S.win && <Sheet title={isRun ? t('over') : S.win.stars === 3 ? t('perfect') : S.win.stars === 2 ? t('great') : t('solved')} onBack={() => go(null, lvl >= 0 ? 'levels' : 'home')}>
        {isRun ? <div className="final"><b>{num(S.run!.score)}</b><span>{t('boards_n', { n: S.run!.log.length - 1 })}</span></div>
          : <><div className="bigstars">{[1, 2, 3].map((i) => <Star key={i} on={S.win!.stars >= i} s={i === 2 ? 72 : 56} />)}</div><p>{t('in_moves', { n: S.moves, p: S.lv!.par })}</p></>}
        <p className="earned">{S.win.record && <strong>{t('new_best')}</strong>}{S.win.coins > 0 && <span className="prize"><Coin />+{S.win.coins}</span>}{S.win.xp > 0 && <span>+{S.win.xp} XP</span>}{mode.k === 'daily' && <span>{t('streak', { n: save.streakNow(data) })}</span>}</p>
        {finished && <p className="earned">{t('all_done')}</p>}
        <div className="col">
          {finished && <><Btn kind="main" onClick={() => go({ k: 'daily' })}>{t('daily')}</Btn><Btn onClick={() => go({ k: 'endless' })}>{t('endless')}</Btn></>}
          {canNext && !finished && <Btn kind="main" id="next" onClick={() => go({ k: 'level', i: lvl + 1 })}>{t('next')}</Btn>}
          {lvl < 0 && <Btn kind={isRun ? '' : 'main'} id="share" onClick={() => void shareResult()}>{t('share')}</Btn>}
          {shared && <p className="earned" role="status">{shared}</p>}
          {isRun && <Btn kind="main" onClick={newRun}>{t('retry')}</Btn>}
          {!isRun && <Btn onClick={restart}><Icon n="restart" s={20} />{t('retry')}</Btn>}
          <Btn kind="ghost" onClick={() => go(null, lvl >= 0 ? 'levels' : 'home')}>{t(lvl >= 0 ? 'menu' : 'home')}</Btn>
        </div>
      </Sheet>}
    </main>
  );
}
/** Lets the last move finish on screen before the sheet covers it. */
function Late({ ms, children }: { ms: number; children: React.ReactNode }) {
  const [on, set] = useState(false);
  useEffect(() => { const h = setTimeout(() => set(true), ms); return () => clearTimeout(h); }, [ms]);
  return on ? <>{children}</> : null;
}
