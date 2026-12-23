import { Component, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/unbounded/latin-600.css';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-600.css';
import './style.css';
import { online } from './config.ts';
import { THEMES } from './data/catalog.ts';
import levels from './data/levels.json';
import { currentLang, num, translate, useT } from './i18n.ts';
import { startNative } from './native.ts';
import { startAnalytics } from './services/analytics.ts';
import { sfx } from './services/audio.ts';
import { startCloud } from './services/cloud.ts';
import * as save from './services/save.ts';
import { Btn, Coin, Icon, Sheet } from './ui/bits.tsx';
import { Play, type Mode } from './ui/Play.tsx';
import { Race } from './ui/Race.tsx';
import { Goals, Home, Levels, Settings, Style, WeekSheet, You } from './ui/screens.tsx';

const LIMS = new Set((levels as { lim?: number }[]).flatMap((l, i) => (l.lim ? [i] : [])));
type Screen = 'home' | 'levels' | 'goals' | 'style' | 'you';

function App() {
  const t = useT(), s = save.useSave(), [mode, setMode] = useState<Mode | null>(null), [screen, setScreen] = useState<Screen>('home'), [racing, setRacing] = useState(false), [sheet, setSheet] = useState<'' | 'settings' | 'week'>('');
  const th = THEMES[s.equip.theme], lang = currentLang(), ready = save.readyCount(s);
  useEffect(() => {
    const r = document.documentElement; r.lang = lang;
    for (const [k, v] of Object.entries({ a: th.a, b: th.b, glow: th.glow, panel: th.panel, line: th.line, accent: th.accent })) r.style.setProperty(`--${k}`, v);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', th.a);
  }, [th, lang]);
  useEffect(() => { document.documentElement.classList.toggle('still', !s.settings.motion); }, [s.settings.motion]);
  const go = (m: Mode | null, to: 'home' | 'levels' = 'home') => { setSheet(''); setMode(m); if (!m) setScreen(to); };
  if (racing) return <Race onExit={() => setRacing(false)} />;
  if (mode) return <Play key={mode.k} mode={mode} go={go} />;
  const tab = (id: Screen, icon: string, label: string) => (
    <button type="button" aria-current={screen === id || (id === 'home' && screen === 'levels') ? 'page' : undefined} onClick={() => { sfx.tap(); setScreen(id); }}><Icon n={icon} />{t(label)}{id === 'goals' && ready > 0 && <em>{ready}</em>}</button>);
  return (
    <div className="shell">
      <div className="view" key={screen}>
        {screen !== 'levels' && <header className="top"><span className="wallet" role="img" aria-label={t('a_coins', { n: s.coins })}><Coin />{num(s.coins)}</span><span className="wallet" role="img" aria-label={t('a_hints', { n: s.hints })}><Icon n="bulb" s={18} />{s.hints}</span><button type="button" className="icon" aria-label={t('settings')} onClick={() => { sfx.tap(); setSheet('settings'); }}><Icon n="gear" /></button></header>}
        {!save.storageOk && <p className="warn">{t('no_store')}</p>}
        {screen === 'home' && <Home go={go} openWeek={() => setSheet('week')} openRace={() => setRacing(true)} />}
        {screen === 'levels' && <Levels go={go} lims={LIMS} />}
        {screen === 'goals' && <Goals />}
        {screen === 'style' && <Style />}
        {screen === 'you' && <You openSettings={() => setSheet('settings')} />}
      </div>
      <nav className="tabs">{tab('home', 'play', 'play')}{tab('goals', 'goals', 'goals')}{tab('style', 'style', 'style')}{tab('you', 'user', 'profile')}</nav>
      {sheet === 'settings' && <Settings onClose={() => setSheet('')} />}
      {sheet === 'week' && <WeekSheet onClose={() => setSheet('')} go={go} />}
      {online && s.settings.online && s.settings.analytics === null && Object.keys(s.levels).length > 2 && !sheet && <Sheet title={t('consent')}><p>{t('consent_sub')}</p><div className="col">
        <Btn onClick={() => save.update((d) => { d.settings.analytics = true; })}>{t('yes')}</Btn><Btn onClick={() => save.update((d) => { d.settings.analytics = false; })}>{t('no')}</Btn></div></Sheet>}
    </div>
  );
}
class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.error(e); save.flush(); }
  render() { return this.state.bad ? <main className="page crash"><p>{translate('crash')}</p><Btn kind="main" onClick={() => location.reload()}>{translate('reload')}</Btn></main> : this.props.children; }
}
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);
startCloud();
void startNative();
startAnalytics();
if (import.meta.env.VITE_PWA !== 'off' && import.meta.env.MODE === 'production' && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* the game works without it */ }); });
