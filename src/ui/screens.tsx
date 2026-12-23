import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { online, privacyPage } from '../config.ts';
import { isNative } from '../native.ts';
import { dayNumber, msToNextDay, msToNextWeek, weekNumber, weekSeed } from '../core/calendar.ts';
import { ACHIEVEMENTS, ITEMS, LOGIN, SEASON_FREE, SEASON_PASS, SEASON_STEP, THEMES, TOTAL, WEEKLY_GOALS, item, type Item, type Slot } from '../data/catalog.ts';
import { drawGem, drawPiece, drawPlate, HEX } from '../game/art.ts';
import { currentLang, LANGS, num, span, useT } from '../i18n.ts';
import { dropQueue, track } from '../services/analytics.ts';
import { sfx } from '../services/audio.ts';
import * as cloud from '../services/cloud.ts';
import { checkout, paymentsOn, prices, type Product } from '../services/payments.ts';
import * as save from '../services/save.ts';
import { Bar, Btn, Coin, Icon, Prize, Sheet, Stars } from './bits.tsx';
import { RACE_UNLOCK } from '../core/race.ts';
import { Join } from './Join.tsx';
import type { Mode } from './Play.tsx';

type Go = (m: Mode | null, screen?: 'home' | 'levels') => void;

export function Home({ go, openWeek, openRace }: { go: Go; openWeek(): void; openRace(): void }) {
  const t = useT(), s = save.useSave(), next = save.nextLevel(s, TOTAL), solvedN = save.statOf(s, 'levels'), day = dayNumber(), solved = s.dailies[day], streak = save.streakNow(s), wb = save.weeklyBest(s);
  const wk = s.runs.weekly && s.runs.weekly.bank > 0 && s.runs.weekly.seed === weekSeed(weekNumber());
  return (
    <main className="home">
      <h1 className="logo">Glim<br />beam</h1>
      <svg className="hero" viewBox="0 0 390 250" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
        <defs>
          <filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" /></filter>
          <linearGradient id="pf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".6" /><stop offset="1" stopColor="#fff" stopOpacity=".08" /></linearGradient>
          <linearGradient id="wr" gradientUnits="userSpaceOnUse" x1="0" y1="-60" x2="0" y2="50"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" /></linearGradient>
        </defs>
        {[7, 0].map((w) => <g key={w} filter={w ? 'url(#gl)' : undefined} strokeLinecap="round" fill="none" strokeWidth={w ? 13 : 4}>
          <path className="ray r0" pathLength="1" d="M195 -60V78" stroke="url(#wr)" /><path className="ray r1" pathLength="1" d="M176 128L65 262" stroke={HEX[1]} /><path className="ray r1" pathLength="1" d="M195 134V262" stroke={HEX[2]} /><path className="ray r1" pathLength="1" d="M214 128L325 262" stroke={HEX[4]} />
        </g>)}
        <path d="M195 58l54 88H141z" fill="url(#pf)" stroke="#fff" strokeWidth="4" strokeLinejoin="round" /><path d="M195 74l-37 60" stroke="#fff" strokeWidth="2" opacity=".7" />
      </svg>
      <div className="modes">
        <button type="button" className="mode m1" onClick={() => { sfx.tap(); go({ k: 'daily' }); }}><Icon n="sun" s={28} /><b>{t('daily')}</b><span>{solved !== undefined ? t('daily_done', { n: solved }) : streak ? t('streak', { n: streak }) : t('daily_sub')}</span></button>
        <button type="button" className="mode m2" onClick={() => { sfx.tap(); go({ k: 'endless' }); }}><Icon n="loop" s={28} /><b>{t('endless')}</b><span>{s.runs.endless ? t('resume') : s.best.endless ? t('endless_sub', { n: num(s.best.endless) }) : t('endless_new')}</span></button>
        <button type="button" className="mode m4" onClick={() => { sfx.tap(); openWeek(); }}><Icon n="cup" s={28} /><b>{t('weekly')}</b><span>{wk ? t('resume') : wb ? t('weekly_sub', { n: num(wb) }) : t('weekly_new')}</span></button>
      </div>
      {solvedN >= TOTAL ? <Btn kind="main big" id="continue" onClick={() => go({ k: 'endless' })}><Icon n="play" s={20} />{t('endless')}</Btn>
        : <Btn kind="main big" id="continue" onClick={() => go({ k: 'level', i: next })}><Icon n="play" s={20} />{t('continue', { n: next + 1 })}</Btn>}
      {online && <button type="button" className="racecard" id="race" disabled={solvedN < RACE_UNLOCK} onClick={() => { sfx.tap(); openRace(); }}><Icon n={solvedN < RACE_UNLOCK ? 'lock' : 'flag'} s={22} /><span><b>{t('race')}</b><small>{solvedN < RACE_UNLOCK ? t('race_locked', { n: num(solvedN), m: num(RACE_UNLOCK) }) : t('race_open')}</small></span></button>}
      <Btn kind="ghost" onClick={() => go(null, 'levels')}>{t('all_levels')}<Stars n={3} s={14} />{num(save.statOf(s, 'totalStars'))}/{num(TOTAL * 3)}</Btn>
    </main>
  );
}

/** Levels a player may start: all solved ones and the next three. */
function openLevels(s: save.Save) { const o = new Set<number>(); let gaps = 0; for (let i = 0; i < TOTAL; i++) { if (gaps < 3 || s.levels[i]) o.add(i); if (!s.levels[i]) gaps++; } return o; }
export function Levels({ go, lims }: { go: Go; lims: Set<number> }) {
  const t = useT(), s = save.useSave(), next = save.nextLevel(s, TOTAL), here = useRef<HTMLButtonElement>(null), chip = useRef<HTMLButtonElement>(null);
  // A hundred levels at a time keeps the page light and easy to search.
  const [part, setPart] = useState(Math.floor(next / 100)), open = openLevels(s);
  useEffect(() => { chip.current?.scrollIntoView({ block: 'nearest', inline: 'center' }); if (part === Math.floor(next / 100)) here.current?.scrollIntoView({ block: 'center' }); }, [part]);
  return (
    <main className="page">
      <header className="top"><button type="button" className="icon" data-back aria-label={t('back')} onClick={() => { sfx.tap(); go(null, 'home'); }}><Icon n="back" /></button><h1>{t('levels')}</h1><span className="wallet"><Stars n={3} s={14} />{save.statOf(s, 'totalStars')}</span></header>
      <nav className="scroll chips" aria-label={t('levels')}>{Array.from({ length: TOTAL / 100 }, (_, i) => <button key={i} type="button" ref={i === part ? chip : undefined} aria-current={i === part ? 'true' : undefined} onClick={() => { sfx.tap(); setPart(i); }}>{i * 100 + 1}–{i * 100 + 100}</button>)}</nav>
      <p className="dim legend"><i />{t('legend_lim')}</p>
      {Array.from({ length: 5 }, (_, i) => part * 5 + i).map((w) => (
        <section key={w} className={`world c${w % 6}`}>
          <h2>{w < 6 ? t(`w${w}`) : t('world', { n: w + 1 })}<span>{Array.from({ length: 20 }, (_, i) => s.levels[w * 20 + i]?.[0] ?? 0).reduce((a, b) => a + b, 0)}/60</span></h2>
          <div className="grid">{Array.from({ length: 20 }, (_, k) => {
            const i = w * 20 + k, may = open.has(i), done = s.levels[i];
            return <button key={i} type="button" ref={i === next ? here : undefined} className={`lv ${done ? 'done' : ''} ${i === next ? 'now' : ''} ${lims.has(i) ? 'lim' : ''}`} disabled={!may}
              aria-label={`${t('level', { n: i + 1 })}${done ? `, ${done[0]}/3` : ''}${may ? '' : `, ${t('open_soon')}`}`} onClick={() => { sfx.tap(); go({ k: 'level', i }); }}>
              {may ? i + 1 : <Icon n="lock" s={18} />}{done && <Stars n={done[0]} s={12} />}</button>;
          })}</div>
        </section>
      ))}
    </main>
  );
}

export function Goals() {
  const t = useT(), s = save.useSave(), step = s.login.step % 7, ready = save.loginReady(s), tier = save.seasonTier(s), sr = save.seasonReady(s), pass = save.hasPass(s);
  const now = new Date(), end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - Date.now();
  const list = [...ACHIEVEMENTS].sort((a, b) => Number(save.achievementReady(s, b)) - Number(save.achievementReady(s, a)) || Number(s.achieved.includes(a.id)) - Number(s.achieved.includes(b.id)));
  const take = (f: () => void) => () => { f(); sfx.coin(); };
  return (
    <main className="page">
      <h1 className="big">{t('goals')}</h1>
      <section>
        <h2>{t('login')}</h2>
        <div className="week">{LOGIN.map((r, i) => <div key={i} className={i < step || (!ready && step === 0) ? 'got' : i === step && ready ? 'now' : ''}>{i < step ? <Icon n="check" s={20} /> : <Prize r={r} />}</div>)}</div>
        <div className="line"><p className="dim">{ready ? t('login_sub') : t('come_back', { t: span(msToNextDay()) })}</p>{ready && <Btn kind="main small" onClick={take(save.claimLogin)}>{t('claim')}</Btn>}</div>
      </section>
      <section>
        <h2>{t('missions')}</h2>
        {save.todaysMissions().map((m) => { const v = save.missionProgress(s, m.id, m.n), done = s.missions.claimed.includes(m.id) && s.missions.day === dayNumber(); return (
          <div className={`row ${done ? 'off' : ''}`} key={m.id}><div><b>{t(`m_${m.id}`, { n: m.n })}</b><Bar v={v} of={m.n} /></div>
            {done ? <Icon n="check" /> : v >= m.n ? <Btn kind="main small" onClick={take(() => save.claimMission(m.id))}><Coin />{m.coins}</Btn> : <span className="dim">{v}/{m.n}</span>}</div>); })}
      </section>
      <section>
        <h2>{t('season')}<span>{t('step', { n: tier })}</span></h2>
        <p className="dim">{t('season_sub', { t: span(end) })}</p>
        <div className="path scroll" tabIndex={0}>
          {SEASON_FREE.map((r, i) => <div key={i} className={i < tier ? 'got' : i === tier ? 'now' : ''}><i>{i + 1}</i><Prize r={r} />{(paymentsOn || pass) && <span className={pass ? 'p' : 'p shut'}><Prize r={SEASON_PASS[i]} /></span>}</div>)}
        </div>
        <div className="line"><Bar v={tier === 20 ? 1 : save.seasonXp(s) % SEASON_STEP} of={tier === 20 ? 1 : SEASON_STEP} />{sr > 0 && <Btn kind="main small" onClick={take(save.claimSeason)}>{t('claim_all', { n: sr })}</Btn>}</div>
        {paymentsOn && !pass && <Buy product="pass" title={t('pass')} sub={t('pass_sub')} />}
      </section>
      <section>
        <h2>{t('achievements')}<span>{s.achieved.length}/{ACHIEVEMENTS.length}</span></h2>
        {list.map((a) => { const v = Math.min(a.n, save.statOf(s, a.stat)), got = s.achieved.includes(a.id); return (
          <div className={`row ${got ? 'off' : ''}`} key={a.id}><div><b>{t(`a_${a.id}`)}</b><small>{t(`a_${a.id}_d`)}</small>{!got && <Bar v={v} of={a.n} />}</div>
            {got ? <Icon n="check" /> : save.achievementReady(s, a) ? <Btn kind="main small" onClick={take(() => save.claimAchievement(a.id))}><Coin />{a.coins}</Btn> : <span className="dim">{num(v)}/{num(a.n)}</span>}</div>); })}
      </section>
    </main>
  );
}

function Buy({ product, title, sub }: { product: Product; title: string; sub: string }) {
  const t = useT(), [price, setPrice] = useState(''), [msg, setMsg] = useState('');
  useEffect(() => { let on = true; void prices().then((p) => { if (on && p) setPrice(p[product]); }); return () => { on = false; }; }, [product]);
  if (!price) return null; // no price, no offer
  return <div className="offer"><div><b>{title}</b><p>{sub}</p>{msg && <p role="status">{msg}</p>}</div><Btn kind="main small" onClick={async () => { setMsg(t('opening')); if (!(await checkout(product))) setMsg(t('shop_fail')); }}>{t('buy_for', { p: price })}</Btn></div>;
}

function Preview({ it }: { it: Item }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d'), S = 160; if (!c) return; c.clearRect(0, 0, S * 2, S);
    const beam = (x0: number, x1: number, y: number, col: string, w = 7) => { c.save(); c.lineCap = 'round'; c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 22; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.shadowBlur = 0; c.strokeStyle = '#ffffffcc'; c.lineWidth = w * 0.4; c.stroke(); c.restore(); };
    const at = (x: number, f: () => void) => { c.save(); c.translate(x, 0); f(); c.restore(); };
    if (it.slot === 'gem') { at(10, () => drawGem(c, S, it.id, 6, false)); at(150, () => drawGem(c, S, it.id, 6, true)); }
    else if (it.slot === 'tile') { at(24, () => { c.scale(0.8, 0.8); c.translate(0, 20); drawPlate(c, S, it.id, false); drawPiece(c, S, it.id, 'm'); }); at(168, () => { c.scale(0.8, 0.8); c.translate(0, 20); drawPlate(c, S, it.id, false); drawPiece(c, S, it.id, 'w'); }); }
    else if (it.slot === 'beam') {
      const col = HEX[5];
      if (it.id === 'twin') { beam(24, 296, 70, col, 5); beam(24, 296, 90, col, 5); } else if (it.id === 'pulse') for (let i = 0; i < 9; i++) { c.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(i * 0.75)); beam(30 + i * 30, 52 + i * 30, 80, col, 9); c.globalAlpha = 1; } else beam(24, 296, 80, col);
      if (it.id === 'comet' || it.id === 'sparks') (it.id === 'comet' ? [[90, 80, 15], [225, 80, 15]] : [[60, 72, 6], [105, 90, 7], [150, 70, 5], [190, 88, 7], [245, 74, 6]]).forEach(([x, y, r]) => { c.save(); c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 24; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.restore(); });
    }
  }, [it]);
  if (it.slot === 'theme') { const h = THEMES[it.id]; return <div className="swatch" style={{ background: `radial-gradient(circle at 30% 0%, ${h.glow}, transparent 70%), linear-gradient(160deg, ${h.b}, ${h.a})` }}><i style={{ background: h.accent }} /><i style={{ background: h.line }} /></div>; }
  return <canvas ref={ref} width={320} height={160} aria-hidden="true" />;
}
export function Style() {
  const t = useT(), s = save.useSave();
  useEffect(() => track('store_open'), []);
  const groups: [Slot, string][] = [['theme', 'themes'], ['gem', 'gems'], ['tile', 'tiles'], ['beam', 'beams']];
  return (
    <main className="page">
      <h1 className="big">{t('style')}</h1><p className="dim">{t('looks_only')}</p>
      {paymentsOn && !s.premium && <Buy product="premium" title={t('premium')} sub={t('premium_sub')} />}
      {groups.map(([slot, name]) => (
        <section key={slot}><h2>{t(name)}</h2><div className="shop">
          {ITEMS.filter((i) => i.slot === slot && (s.owned.includes(i.id) || paymentsOn || !('premium' in i.get || 'season' in i.get))).map((i) => {
            const own = s.owned.includes(i.id), on = s.equip[slot] === i.id, price = 'coins' in i.get ? i.get.coins : 0, short = price - s.coins;
            return <article key={i.id} className={on ? 'on' : ''}><Preview it={i} /><b>{i.name}</b>
              {on ? <span className="tag">{t('using')}</span> : own ? <Btn kind="small" onClick={() => save.equip(i.id)} aria-label={`${t('use')} ${i.name}`}>{t('use')}</Btn>
                : price ? <Btn kind="small main" disabled={short > 0} aria-label={`${i.name}, ${price}`} onClick={() => { if (save.buy(i.id)) sfx.coin(); }}><Coin />{price}</Btn>
                  : <span className="tag">{t('weekly' in i.get ? 'from_weekly' : 'season' in i.get ? 'from_season' : 'from_premium')}</span>}</article>;
          })}</div></section>
      ))}
    </main>
  );
}

export function WeekSheet({ onClose, go }: { onClose(): void; go: Go }) {
  const t = useT(), s = save.useSave(), best = save.weeklyBest(s), claimed = s.weekly.week === weekNumber() ? s.weekly.claimed : 0, [rows, setRows] = useState<cloud.Row[] | null | undefined>(undefined), [won, setWon] = useState(''), [ask, setAsk] = useState(false), inside = s.settings.online;
  useEffect(() => { if (!online || !inside) return; let on = true; void cloud.leaderboard(weekNumber()).then((r) => { if (on) setRows(r); }); return () => { on = false; }; }, [inside]);
  return (
    <Sheet title={t('weekly')} onClose={onClose}>
      <p>{t('weekly_new')}. {t('week_ends', { t: span(msToNextWeek()) })}.</p>
      <div className="final"><b>{num(best)}</b><span>{t('best')}</span></div>
      {WEEKLY_GOALS.map((g, i) => <div className={`row ${i < claimed ? 'off' : ''}`} key={g.at}><div><b>{t('goal_at', { n: num(g.at) })}</b><Bar v={best} of={g.at} /></div>
        {i < claimed ? <Icon n="check" /> : i === claimed && best >= g.at ? <Btn kind="main small" onClick={() => { const l = save.claimWeekly(); sfx.coin(); if (l) setWon(item(l).name); }}>{t('claim')}</Btn> : <Prize r={{ coins: g.coins, item: g.item ? 'x' : undefined }} />}</div>)}
      {won && <p role="status"><strong>{t('new_look', { n: won })}</strong></p>}
      <Btn kind="main" id="startweek" onClick={() => go({ k: 'weekly' })}>{t(s.runs.weekly && s.runs.weekly.bank > 0 && s.runs.weekly.seed === weekSeed(weekNumber()) ? 'resume' : 'start_run')}</Btn>
      {online && <><h3>{t('board_title')}</h3>{!inside ? (ask ? <Join /> : <Btn onClick={() => setAsk(true)}>{t('join')}</Btn>) : rows === undefined ? <p className="dim">{t('acc_wait')}</p> : rows === null ? <p className="dim">{t('board_off')}</p> : !rows.length ? <p className="dim">{t('board_empty')}</p>
        : <ol className="ranks">{rows.map((r) => <li key={r.place} className={r.me ? 'me' : ''}><i>{r.place}</i><b>{r.name}</b><span>{num(r.score)}</span></li>)}</ol>}</>}
    </Sheet>
  );
}

export function You({ openSettings }: { openSettings(): void }) {
  const t = useT(), s = save.useSave(), pl = save.playerLevel(s.xp), a = save.xpForLevel(pl), b = save.xpForLevel(pl + 1), h = Math.floor(s.playMs / 36e5), m = Math.floor((s.playMs % 36e5) / 6e4);
  const rows: [string, string][] = [['st_levels', `${num(save.statOf(s, 'levels'))}/${num(TOTAL)}`], ['st_stars', `${num(save.statOf(s, 'totalStars'))}/${num(TOTAL * 3)}`], ['st_run', num(s.best.endless)], ['st_boards', num(s.best.boards)], ['st_streak', num(s.bestStreak)], ['st_time', h ? `${h} h ${m} min` : `${m} min`], ['st_gems', num(s.counters.gems ?? 0)], ['st_turns', num(s.counters.rotates ?? 0)]];
  return (
    <main className="page">
      <h1 className="big">{s.name || t('player', { n: pl })}</h1>
      {s.name && <p>{t('player', { n: pl })}</p>}
      <Bar v={s.xp - a} of={b - a} /><p className="dim">{t('to_next', { n: num(b - s.xp) })}</p>
      <section><h2>{t('stats')}</h2><dl className="stats">{rows.map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{t(k)}</dt></div>)}</dl></section>
      {online && (s.settings.online ? <Account /> : <section><h2>{t('join')}</h2><Join /></section>)}
      <Backup />
      <Btn onClick={openSettings}><Icon n="gear" s={20} />{t('settings')}</Btn>
    </main>
  );
}
function Account() {
  const t = useT(), s = save.useSave(), st = useSyncExternalStore(cloud.onCloud, cloud.cloudStatus), [name, setName] = useState(s.name), [mail, setMail] = useState(''), [msg, setMsg] = useState(''), [ask, setAsk] = useState(false);
  const run = async (p: Promise<boolean>, ok: string) => setMsg(t((await p) ? ok : 'failed'));
  return (
    <section><h2>{t('account')}<span>{t(st === 'ready' ? 'acc_on' : st === 'offline' ? 'acc_off' : 'acc_wait')}</span></h2>
      <label>{t('name')}<span className="line"><input id="player-name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /><Btn kind="small" disabled={name.trim().length < 2} onClick={() => void run(cloud.rename(name.trim()), 'saved')}>{t('save')}</Btn></span></label>
      {cloud.cloudEmail() ? <p>{cloud.cloudEmail()}</p> : <><label>{t('email')}<input id="player-email" type="email" autoComplete="email" value={mail} onChange={(e) => setMail(e.target.value)} /></label>
        <div className="line"><Btn kind="small main" disabled={!mail.includes('@')} onClick={() => void run(cloud.linkEmail(mail), 'mail_sent')}>{t('link')}</Btn><Btn kind="small" disabled={!mail.includes('@')} onClick={() => void run(cloud.signInEmail(mail), 'mail_sent')}>{t('signin')}</Btn></div></>}
      {msg && <p role="status">{msg}</p>}
      <Btn kind="ghost" onClick={() => setAsk(true)}>{t('del_acc')}</Btn>
      {ask && <Sheet title={t('del_acc')} onClose={() => setAsk(false)}><p>{t('del_q')}</p><div className="col"><Btn kind="danger" onClick={() => { setAsk(false); void run(cloud.deleteAccount(), 'done'); }}>{t('del_acc')}</Btn><Btn kind="ghost" onClick={() => setAsk(false)}>{t('cancel')}</Btn></div></Sheet>}
    </section>
  );
}
function Backup() {
  const t = useT(), [code, setCode] = useState(''), [msg, setMsg] = useState(''), box = useRef<HTMLTextAreaElement>(null);
  const copyCode = async () => {
    const c = save.exportCode();
    try { await navigator.clipboard.writeText(c); setMsg(t('copied')); } catch { setCode(c); setTimeout(() => box.current?.select(), 0); }
  };
  return (
    <section><h2>{t('backup')}</h2><p className="dim">{t('backup_sub')}</p>
      <textarea ref={box} id="save-code" rows={2} value={code} placeholder={t('paste')} aria-label={t('paste')} onChange={(e) => setCode(e.target.value)} />
      <div className="line"><Btn kind="small" onClick={() => void copyCode()}>{t('copy')}</Btn><Btn kind="small" disabled={!code.trim()} onClick={() => { const ok = save.importCode(code); setMsg(t(ok ? 'restored' : 'bad_code')); if (ok) setCode(''); }}>{t('restore')}</Btn></div>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}

export function Settings({ onClose }: { onClose(): void }) {
  const t = useT(), { settings: v } = save.useSave(), [ask, setAsk] = useState(false);
  const set = (p: Partial<save.Save['settings']>) => save.update((s) => { Object.assign(s.settings, p); });
  const Sw = ({ k, label }: { k: 'sound' | 'motion' | 'haptics'; label: string }) => <label className="switch"><span>{t(label)}</span><input type="checkbox" role="switch" checked={v[k]} onChange={(e) => { set({ [k]: e.target.checked }); sfx.tap(); }} /></label>;
  return (
    <Sheet title={t('settings')} onClose={onClose}>
      {Sw({ k: 'sound', label: 'sound' })}
      <label className="switch"><span>{t('volume')}</span><input type="range" min={0} max={1} step={0.05} value={v.volume} disabled={!v.sound} onChange={(e) => set({ volume: +e.target.value })} onPointerUp={() => sfx.gem(1)} /></label>
      {Sw({ k: 'motion', label: 'motion' })}
      {(isNative || 'vibrate' in navigator) && Sw({ k: 'haptics', label: 'haptics' })}
      <label className="switch"><span>{t('language')}</span><select value={currentLang()} onChange={(e) => set({ lang: e.target.value })}>{Object.entries(LANGS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {online && v.online && <label className="switch"><span>{t('analytics')}</span><input type="checkbox" role="switch" checked={v.analytics === true} onChange={(e) => { set({ analytics: e.target.checked }); if (!e.target.checked) dropQueue(); }} /></label>}
      {privacyPage && <a className="btn ghost" href={`./privacy.html#${currentLang()}`}>{t('privacy')}</a>}
      {import.meta.env.MODE !== 'preview' && <a className="btn ghost" href="./third-party-notices.txt">{t('notices')}</a>}
      {ask ? <div className="offer"><p>{t('reset_q')}</p><div className="line"><Btn kind="small danger" onClick={() => { save.reset(); onClose(); }}>{t('erase')}</Btn><Btn kind="small" onClick={() => setAsk(false)}>{t('cancel')}</Btn></div></div> : <Btn kind="ghost" onClick={() => setAsk(true)}>{t('reset')}</Btn>}
    </Sheet>
  );
}
