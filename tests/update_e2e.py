"""A player with an old stored copy gets the new version without doing anything. Run after npm run build."""
import os, re, shutil, sys, tempfile
sys.path.insert(0, os.path.dirname(__file__))
import helpers
from playwright.sync_api import sync_playwright
d = tempfile.mkdtemp(); shutil.copytree(os.path.join(helpers.ROOT, 'dist'), d + '/g'); helpers.ROOT = d; srv, url = helpers.serve('g'); bad = []
def ok(n, c): print(('ok   ' if c else 'FAIL ') + n); c or bad.append(n)
def release(n):
    for f, a, b in (('index.html', r'<title>[^<]*</title>', f'<title>v{n}</title>'), ('sw.js', r"glimbeam-[^']*'", f"glimbeam-v{n}'")):
        s = open(f'{d}/g/{f}').read(); t = re.sub(a, b, s, count=1); assert t != s, f; open(f'{d}/g/{f}', 'w').write(t)
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader']); c = b.new_context(viewport={'width': 390, 'height': 844}); p = c.new_page(); loads = []
    p.on('load', lambda: loads.append(p.title())); release(1); p.goto(url); p.evaluate('navigator.serviceWorker.ready'); p.wait_for_timeout(1500); ok('first visit does not reload', loads == ['v1'])
    release(2); p.reload(); p.wait_for_function("document.title==='v2'", timeout=10000); ok('opening once brings the new version', True); p.wait_for_timeout(1200); ok('and then it stays put', loads.count('v2') == 1)
    release(3); p.goto(url); p.click('#continue'); p.wait_for_selector('.board canvas'); p.wait_for_timeout(2500); ok('a level in progress is not interrupted', p.title() == 'v2' and p.locator('.board').count() == 1)
    p.click('[data-back]'); p.wait_for_function("document.title==='v3'", timeout=8000); ok('it updates when the player leaves the level', True); b.close()
print('all passed' if not bad else bad); os._exit(bool(bad))
