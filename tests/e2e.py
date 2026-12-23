"""Plays the built game in Chromium with real taps and drags. Run: npm run e2e"""
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from helpers import *
from playwright.sync_api import sync_playwright
os.chdir(ROOT)
subprocess.run(['npx', 'vite', 'build', '--mode', 'e2e', '--logLevel', 'error'], check=True, env={**os.environ, 'VITE_PWA': 'off'})
if not os.path.isdir('dist'): subprocess.run(['npm', 'run', 'build'], check=True)
srv, url = serve('dist-e2e'); live, prod = serve('dist')
SHOTS = os.environ.get('SHOTS'); bad = []; n = 0
def ok(name, cond):
    global n; n += 1; print(('ok   ' if cond else 'FAIL ') + name, flush=True)
    if not cond: bad.append(name)
def data(p): p.wait_for_timeout(250); return json.loads(p.evaluate("localStorage.getItem('prismshift.save.v1')"))
def shot(p, name):
    if SHOTS: p.screenshot(path=f'{SHOTS}/{name}.png')
def fits(p): return p.evaluate("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('button')].every(b=>{const r=b.getBoundingClientRect();return !r.width||b.closest('.scroll')||(r.left>=-1&&r.right<=innerWidth+1)})")
def ctx(b, w, h, save=None, **k):
    c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=k.pop('dpr', 1), locale=k.pop('locale', 'en-US'), **k)
    if save: c.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('prismshift.save.v1',%s)}" % json.dumps(json.dumps({'v': 1, 'updated': 1, 'coins': 100, 'levels': {}, **save})))
    p = c.new_page(); p.on('pageerror', lambda e: bad.append(f'page error: {e}')); p.on('console', lambda m: bad.append('console: ' + m.text[:200] + ' ' + m.location['url']) if m.type == 'error' and 'favicon.ico' not in m.location['url'] else None)
    return c, p
def level(p, i): p.click(f'.chips button:nth-child({i // 100 + 1})'); p.locator('.lv').nth(i % 100).click()
def over(p): p.wait_for_selector('dialog[open]', timeout=8000); p.wait_for_timeout(300)

with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    phone = dict(has_touch=True, is_mobile=True)

    # Level flow
    c, p = ctx(b, 390, 844, **phone); p.goto(url); p.click('#continue'); solve(p); over(p)
    ok('level 1 is won by tapping', p.locator('.bigstars .on').count() == 3)
    p.click('#next'); ready(p); ok('next level opens', 'Level 2' in p.inner_text('h1'))
    solve(p); over(p); p.click('#next'); solve(p); over(p); p.click('#next'); ready(p); p.wait_for_timeout(500)
    x, y = spot(p, *p.evaluate('__prism.ses.lv.pieces.map(p=>[p.x,p.y])[0]')); p.touchscreen.tap(x, y); p.wait_for_timeout(200)
    ok('touch turns a mirror', p.inner_text('.hud b') == '1'); p.click('text=Undo'); ok('undo takes the move back', p.inner_text('.hud b') == '0')
    p.touchscreen.tap(x, y); p.wait_for_timeout(100); p.click('text=Restart'); ok('restart resets', p.inner_text('.hud b') == '0')
    p.click('text=Hint'); p.wait_for_timeout(150); p.click('text=Hint'); p.click('text=Hint'); ok('a hint is charged once, however often it is tapped', data(p)['hints'] == 4 and p.evaluate('!!__prism.scene.hinting'))
    p.reload(); p.wait_for_selector('#continue'); ok('progress survives a reload', len(data(p)['levels']) == 3 and 'Level 4' in p.inner_text('#continue')); c.close()

    # Move limit and rescue
    c, p = ctx(b, 390, 844, {'levels': {str(i): [3, 1] for i in range(9)}}, **phone); p.goto(url); p.click('#continue'); ready(p); p.wait_for_timeout(500)
    ok('challenge shows moves left', 'Moves left' in p.inner_text('.hud')); lim = p.evaluate('__prism.ses.lv.lim')
    def waste(k):
        for _ in range(k):
            if p.evaluate('__prism.ses.phase') != 'play': return
            i = p.evaluate("(()=>{const {lv,st}=__prism.ses;const h=__prism.next();const j=lv.pieces.findIndex((q,i)=>q.t!=='p'&&(!h||i!==h[0]));return j<0?0:j})()")
            q = p.evaluate(f'[__prism.ses.lv.pieces[{i}].x,__prism.ses.lv.pieces[{i}].y]'); X, Y = spot(p, *q); p.mouse.click(X, Y); p.wait_for_timeout(120)
    waste(lim); over(p); ok('running out of moves ends the level', 'Out of moves' in p.inner_text('dialog')); shot(p, 'lost')
    p.click('text=3 more moves'); p.wait_for_timeout(200); ok('3 more moves cost 30 coins', p.inner_text('.hud b') == '3' and data(p)['coins'] == 70)
    waste(3); over(p); p.click('text=Try again'); ready(p); ok('retry gives a clean board', int(p.inner_text('.hud b')) == lim); solve(p); over(p); ok('challenge can be won', data(p)['counters']['challenges'] == 1); c.close()

    # Slides and every kind of piece
    full = {'levels': {str(i): [3, 1] for i in range(1000)}, 'coins': 900}
    c, p = ctx(b, 390, 844, full, **phone); p.goto(url)
    for i in (12, 18, 47, 63, 79, 92, 108, 450, 780):
        p.click('text=All levels'); level(p, i); k = solve(p); over(p); ok(f'level {i+1} solved by hand in {k} moves (par)', p.locator('.bigstars .on').count() == 3); p.click('dialog >> button:text-is("Levels")'); p.click('[aria-label=Back]')
    p.click('.home > .btn.ghost'); level(p, 999); solve(p); over(p); ok('level 1000 has an ending', 'all 1,000 levels' in p.inner_text('dialog')); shot(p, 'end'); p.keyboard.press('Escape'); p.wait_for_timeout(300); ok('Escape leaves the result instead of a dead board', p.locator('.grid').count() == 5); p.click('[aria-label=Back]')
    ok('drags were counted as slides', data(p)['counters'].get('slides', 0) > 0); c.close()

    # Daily, endless, weekly
    c, p = ctx(b, 390, 844, **phone); p.goto(url); p.click('.m1'); ready(p); shot(p, 'daily-new'); p.click('.help'); p.wait_for_timeout(400); ok('the guide explains all six ideas', p.locator('.guide').count() == 6); shot(p, 'guide'); p.click('[aria-label=Close]'); solve(p); over(p); d = data(p); ok('daily counts and starts a streak', d['streak'] == 1 and len(d['dailies']) == 1); shot(p, 'daily'); c.grant_permissions(['clipboard-read', 'clipboard-write']); p.evaluate('Object.defineProperty(navigator, "share", {value: undefined, configurable: true})'); p.click('#share'); p.wait_for_timeout(300); txt = p.evaluate('navigator.clipboard.readText()'); ok('daily result is copied with stars and link', '★' in txt and 'pincibot.github.io/glimbeam' in txt and 'Copied' in p.inner_text('dialog')); print(txt); shot(p, 'share')
    p.evaluate('window.__s=null;Object.defineProperty(navigator, "share", {value: d=>{window.__s=d.text;return Promise.resolve()}, configurable: true})'); p.click('#share'); p.wait_for_timeout(150); ok('the share menu gets the same text', p.evaluate('window.__s') == txt); p.click('dialog >> text=Home')
    ok('home shows the daily as done', 'Solved in' in p.inner_text('.m1')); p.click('.m2')
    for _ in range(4): solve(p); p.wait_for_timeout(1700)
    ready(p); step(p); s0 = p.inner_text('.hud'); p.click('[aria-label=Back]'); ok('leaving keeps the run', 'Resume' in p.inner_text('.m2')); p.click('.m2'); ready(p); ok('the run resumes where it was', p.inner_text('.hud') == s0 and 'Board 5' in p.inner_text('h1')); shot(p, 'endless')
    while p.evaluate('__prism.ses.phase') == 'play':
        q = p.evaluate("(()=>{const {lv}=__prism.ses;const h=__prism.next();let j=lv.pieces.findIndex((q,i)=>q.t!=='p'&&(!h||i!==h[0]));if(j<0)j=0;const s=__prism.ses.st,P=lv.pieces[j];return P.rail?(P.rail.axis==='h'?[P.rail.x+s.pos[j],P.rail.y]:[P.rail.x,P.rail.y+s.pos[j]]):[P.x,P.y]})()"); p.mouse.click(*spot(p, *q)); p.wait_for_timeout(110)
        if p.evaluate('__prism.ses.phase') == 'won': p.wait_for_timeout(1700)
    p.reload(); p.wait_for_selector('.m2'); p.click('.m2'); over(p); ok('a reload does not win the last move back', 'Out of moves' in p.inner_text('dialog')); p.click('dialog >> text=Done'); p.wait_for_timeout(300); e = data(p); ok('run ends and the record is kept', e['best']['endless'] > 0 and 'endless' not in e['runs']); shot(p, 'over')
    p.click('dialog >> text=Home'); p.click('.m4'); p.wait_for_timeout(300); shot(p, 'week'); p.click('#startweek'); solve(p); p.wait_for_timeout(1700); ready(p); ok('weekly run has no hints', p.locator('text=Hint').count() == 0); ok('weekly run is saved', data(p)['runs']['weekly']['index'] == 1)
    c.close()

    # Menus: press everything
    c, p = ctx(b, 390, 844, {**full, 'xp': 900, 'season': {'id': '', 'xp': 0, 'free': 0, 'pass': 0}}, **phone); p.goto(url); p.click('.tabs button:nth-child(2)'); before = data(p)['coins'] if p.evaluate("!!localStorage.getItem('prismshift.save.v1')") else 900
    while p.locator('.view .btn.main').count(): p.locator('.view .btn.main').first.click(); p.wait_for_timeout(60)
    ok('all ready rewards can be claimed', data(p)['coins'] > before and len(data(p)['achieved']) > 3); shot(p, 'goals')
    p.click('.tabs button:nth-child(3)'); p.click('[aria-label="Aurora, 250"]'); ok('buying a theme applies it', data(p)['equip']['theme'] == 'aurora' and p.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--a')").strip() == '#04131c')
    for nm in ('Star, 200', 'Gold leaf, 600', 'Twin, 350'): p.click(f'[aria-label="{nm}"]')
    shot(p, 'style'); ok('nothing asks for money while payments are off', 'Premium' not in p.inner_text('.view') and 'Season pass' not in p.inner_text('.view'))
    p.click('.tabs button:nth-child(4)'); c.grant_permissions(['clipboard-read', 'clipboard-write']); p.click('text=Copy code'); p.wait_for_timeout(200); code = p.evaluate('navigator.clipboard.readText()'); ok('save code is copied', len(code) > 200)
    p.fill('#save-code', 'junk'); p.click('text=Restore'); ok('a bad code is explained', 'does not work' in p.inner_text('.view')); p.click('text=Settings')
    p.select_option('select', 'it'); p.wait_for_timeout(200); ok('Italian switches on at once', 'Impostazioni' in p.inner_text('dialog')); shot(p, 'settings')
    p.click('text=Cancella i progressi'); p.click('dialog >> button:text-is("Cancella")'); p.wait_for_timeout(300); ok('erase works', data(p)['levels'] == {})
    p.fill('#save-code', code); p.click('text=Ripristina'); ok('restore brings it back', len(data(p)['levels']) == 1000)
    p.click('.tabs button:nth-child(1)'); shot(p, 'home-it'); p.click('text=Tutti i livelli'); level(p, 118); ready(p); p.wait_for_timeout(900); step(p); p.wait_for_timeout(600); shot(p, 'skins'); c.close()

    # Screen sizes
    for w, h, nm, k in ((320, 568, 'small', phone), (375, 667, 'se', phone), (430, 932, 'max', phone), (844, 390, 'landscape', phone), (820, 1180, 'ipad', phone), (1440, 900, 'desktop', {})):
        for lang in ('en-US', 'it-IT'):
            c, p = ctx(b, w, h, full, locale=lang, **k); p.goto(url); p.wait_for_timeout(1200); good = fits(p); shot(p, f'{nm}-{lang[:2]}-home')
            for i in (2, 3, 4): p.click(f'.tabs button:nth-child({i})'); p.wait_for_timeout(120); good &= fits(p)
            p.click('.tabs button:nth-child(1)'); p.click('.home > .btn.ghost'); level(p, 117); ready(p); p.wait_for_timeout(700); good &= fits(p)
            bb = p.evaluate("(()=>{const l=__prism.ses.lv,s=__prism.scene,a=s.point(0,0),z=s.point(l.w-1,l.h-1),q=document.querySelector('.board').getBoundingClientRect();return [a[0]>8,a[1]>8,z[0]<q.width-8,z[1]<q.height-8,(z[0]-a[0])/(l.w-1)]})()"); good &= all(bb[:4]); q = p.locator('[data-back]').bounding_box(); good &= p.evaluate(f"!!document.elementFromPoint({q['x']+q['width']/2},{q['y']+q['height']/2}).closest('[data-back]')")
            shot(p, f'{nm}-{lang[:2]}-play'); ok(f'{nm} {w}x{h} {lang[:2]}: fits, cell {bb[4]:.0f}px', good); c.close()

    # Two tabs
    c, p = ctx(b, 390, 844, **phone); p.goto(url); p2 = c.new_page(); p2.goto(url); p2.wait_for_selector('#continue'); p.bring_to_front(); p.click('#continue'); solve(p); over(p); p.wait_for_timeout(400); p.close(); p2.reload(); p2.wait_for_selector('#continue'); ok('a second tab does not erase progress', 'Level 2' in p2.inner_text('#continue')); c.close()

    # Keyboard
    c, p = ctx(b, 1200, 800); p.goto(url); p.click('#continue'); ready(p); p.evaluate('document.activeElement.blur()'); p.wait_for_timeout(400); p.keyboard.press('Enter'); p.keyboard.press('Enter'); over(p); ok('level 1 can be won with the keyboard', True); c.close()

    # The real production build, offline
    c, p = ctx(b, 390, 844, **phone); p.goto(prod); p.evaluate('navigator.serviceWorker.ready'); p.wait_for_timeout(1200); p.goto(prod + 'third-party-notices.txt'); live.shutdown(); live.server_close(); p.goto(prod); p.wait_for_selector('#continue', timeout=8000)
    p.click('#continue'); p.wait_for_selector('.board canvas'); ok('installed game starts with the server gone', True); p.click('[aria-label=Back]'); p.click('text=Goals'); ok('and its screens work offline', p.locator('.row').count() > 10); c.close(); b.close()
bad = [x for x in bad if 'ERR_CONNECTION' not in x]
print(f'\n{n - sum(1 for x in bad if not x.startswith(("page", "console")))} of {n} passed'); [print(' -', x) for x in bad]; sys.exit(bool(bad))
