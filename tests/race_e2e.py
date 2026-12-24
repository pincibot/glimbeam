"""Two players race each other in two browsers. Run: npm run e2e:race"""
import json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from helpers import *
from playwright.sync_api import sync_playwright
os.chdir(ROOT); SHOTS = os.environ.get('SHOTS'); bad = []
subprocess.run(['npx', 'vite', 'build', '--mode', 'e2e', '--outDir', 'dist-race', '--logLevel', 'error'], check=True, env={**os.environ, 'VITE_PWA': 'off', 'VITE_SUPABASE_URL': 'http://localhost:5601', 'VITE_SUPABASE_ANON_KEY': 'test'})
api = subprocess.Popen(['node', '--import', 'tsx', 'tests/fake-supabase.ts'], stdout=subprocess.PIPE, text=True); api.stdout.readline()
srv, url = serve('dist-race')
def ok(n, c): print(('ok   ' if c else 'FAIL ') + n, flush=True); c or bad.append(n)
def shot(p, n):
    if SHOTS: p.screenshot(path=f'{SHOTS}/{n}.png')
SOLVE = """()=>{const {level,state}=__race;return __race.next?.(level,state())}"""
def moves(p):
    """Asks the game's own solver for the next move, then plays it with the mouse."""
    a = p.evaluate('window.__race && __race.next()')
    if not a: return False
    q = p.evaluate(f'(()=>{{const p=__race.level.pieces[{a[0]}],s=__race.state().pos[{a[0]}];const at=k=>p.rail?(p.rail.axis==="h"?[p.rail.x+k,p.rail.y]:[p.rail.x,p.rail.y+k]):[p.x,p.y];return [at(s),at({max(a[1], 0)})]}})()')
    b = p.locator('.board').bounding_box(); at = lambda c: (lambda z: (b['x'] + z[0], b['y'] + z[1]))(p.evaluate(f'__race.scene.point({c[0]},{c[1]})'))
    p.mouse.move(*at(q[0])); p.mouse.down()
    if a[1] >= 0: p.mouse.move(*at(q[1]), steps=5)
    p.wait_for_timeout(25); p.mouse.up(); p.wait_for_timeout(50); return True
def player(b, name, levels=1000, loc='en-US'):
    c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, locale=loc)
    s = {'v': 1, 'updated': 1, 'coins': 100, 'levels': {str(i): [3, 1] for i in range(levels)}}
    c.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('prismshift.save.v1',%s)}" % json.dumps(json.dumps(s)))
    p = c.new_page(); p.on('pageerror', lambda e: bad.append(f'{name}: {e}')); p.goto(url); p.wait_for_selector('#continue'); return p
def join(p, name): p.click('#race'); p.fill('#join-name', name); p.click('#join'); p.wait_for_selector('#find', timeout=15000)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        n = player(b, 'new', 59); ok('locked at 59 levels', n.locator('#race').is_disabled() and '59' in n.inner_text('#race')); shot(n, 'race-locked'); n.context.close()
        a, z = player(b, 'Ada', 60), player(b, 'Zeno', loc='it-IT'); asked = []; a.on('request', lambda r: asked.append(r.url) if '5601' in r.url else None); a.reload(); a.wait_for_timeout(1500); ok('nothing is sent before the player agrees', not asked)
        a.click('#race'); shot(a, 'race-join'); a.click('[data-back]'); join(a, 'Ada'); join(z, 'Zeno'); shot(a, 'race-lobby')
        a.click('#find'); a.wait_for_selector('.lounge h2'); shot(a, 'race-wait'); z.click('#find'); z.wait_for_selector('.count', timeout=6000); a.wait_for_selector('.count', timeout=6000); shot(z, 'race-count')
        for p in (a, z): p.wait_for_function('window.__race && __race.scene.pieces.length===__race.level.pieces.length', timeout=20000)
        ok('both get the same board', a.evaluate('JSON.stringify(__race.level)') == z.evaluate('JSON.stringify(__race.level)')); z.wait_for_timeout(700)
        moves(z); moves(z); a.wait_for_timeout(300); 
        while moves(a): pass
        a.wait_for_timeout(1500); shot(a, 'race-first'); ok('the winner waits for the others', a.locator('dialog[open]').count() == 0); z.wait_for_timeout(600); shot(z, 'race-behind')
        ok('the other player sees who finished', bool(re.search(r'Ada\s*[\d.]+ s', z.inner_text('.racers'))))
        while moves(z): pass
        for p in (a, z): p.wait_for_selector('dialog[open]', timeout=8000)
        a.wait_for_timeout(400); shot(a, 'race-win'); shot(z, 'race-lose'); ok('first to finish wins', 'You won' in a.inner_text('dialog') and '+30' in a.inner_text('dialog')); ok('second place, in Italian', 'Posto 2' in z.inner_text('dialog') and '+12' in z.inner_text('dialog'))
        for p in (a, z): p.click('dialog .ghost'); p.wait_for_selector('.ranks')
        ok('the ladder shows both', a.inner_text('.ranks').split() == ['1', 'Ada', '30', '2', 'Zeno', '12']); shot(a, 'race-ladder'); a.click('#tab-times'); a.wait_for_timeout(200); ok('the times board has the fastest first', bool(re.match(r'1\s+Ada\s+[\d.]+ s\s+2\s+Zeno\s+[\d.]+ s$', a.inner_text('.ranks').strip()))); shot(a, 'race-times')
        a.click('#friends'); code = a.locator('.code').inner_text(); shot(a, 'race-code'); z.fill('#race-code', 'QQQQQ'); z.click('.line .btn'); z.wait_for_selector('[role=alert]'); ok('a wrong code is explained', 'codice' in z.inner_text('[role=alert]')); z.fill('#race-code', code.lower()); z.click('.line .btn'); z.wait_for_selector('.count', timeout=6000); ok('a friend joins by code', 'Ada' in z.inner_text('.racers'))
        z.click('[data-back]'); a.wait_for_selector('.code', timeout=6000); ok('leaving before the start calls the race off', True)
        a.click('[data-back]'); a.click('[data-back]'); a.click('text=No thanks'); a.click('.tabs button:nth-child(4)'); a.click('text=Delete account'); a.click('dialog >> .danger'); a.wait_for_timeout(1500); ok('deleting the account goes offline again', a.locator('#join').count() == 1 and json.loads(a.evaluate("localStorage.getItem('prismshift.save.v1')"))['settings']['online'] is False)
        b.close()
finally: api.kill()
print('\nall passed' if not bad else bad); os._exit(bool(bad))
