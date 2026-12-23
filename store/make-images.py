"""Takes the store screenshots from the real game. Run: npm run store:images"""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'tests'))
from helpers import *
from playwright.sync_api import sync_playwright
os.chdir(ROOT)
subprocess.run(['npx', 'vite', 'build', '--mode', 'e2e', '--logLevel', 'error'], check=True, env={**os.environ, 'VITE_PWA': 'off'})
srv, url = serve('dist-e2e')
SIZES = {'iphone': (440, 956, 3, 1), 'ipad': (1032, 1376, 2, 1), 'android': (360, 640, 3, 1), 'windows': (1280, 720, 1.5, 0)}
save = {'v': 1, 'updated': 1, 'coins': 640, 'hints': 5, 'xp': 900, 'levels': {str(i): [3 if i % 3 else 2, 9] for i in range(46)}, 'login': {'day': 99999, 'step': 3},
        'owned': ['aurora', 'star'], 'best': {'endless': 5240, 'boards': 12}, 'achieved': ['first', 'lv20', 'st50'], 'counters': {'gems': 140, 'rotates': 420}}
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    for lang, loc in (('en', 'en-US'), ('it', 'it-IT')):
        for name, (w, h, d, touch) in SIZES.items():
            out = os.path.join(HERE, 'images', lang, name); os.makedirs(out, exist_ok=True)
            c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=d, locale=loc, has_touch=bool(touch), is_mobile=bool(touch))
            full = {**save, 'levels': {str(i): [3 if i % 4 else 2, 9] for i in range(118)}}
            c.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('prismshift.save.v1',%s)}" % json.dumps(json.dumps(full)))
            p = c.new_page(); p.goto(url); p.wait_for_timeout(1900); p.screenshot(path=f'{out}/4-home.png')
            for n, i, stop in ((1, 113, 20), (2, 38, 20), (3, 72, 20)):
                p.click('.home > .btn.ghost'); p.click(f'.chips button:nth-child({i // 100 + 1})'); p.locator('.lv').nth(i % 100).click(); ready(p); p.wait_for_timeout(700)
                for _ in range(stop):
                    if not step(p): break
                p.wait_for_timeout(750); p.screenshot(path=f'{out}/{n}-level-{i+1}.png'); p.goto(url); p.wait_for_selector('#continue')
            p.click('.tabs button:nth-child(3)'); p.wait_for_timeout(600); p.screenshot(path=f'{out}/5-style.png'); c.close()
    # Google Play banner
    pg = b.new_page(viewport={'width': 1024, 'height': 500}); pg.goto(url); pg.wait_for_timeout(1200)
    pg.evaluate("""()=>{const s=document.querySelector('.hero').outerHTML;document.body.innerHTML=`<div style="position:fixed;inset:0;overflow:hidden"><div style="position:absolute;right:30px;top:20px;width:560px;height:480px">${s}</div><h1 style="position:absolute;left:64px;top:150px;font-size:86px;line-height:.98;text-transform:uppercase;letter-spacing:-.02em">Glim<br>beam</h1></div>`;document.querySelector('.hero').style.cssText='width:560px;height:480px;margin:0;z-index:0'}""")
    pg.wait_for_timeout(1500); pg.screenshot(path=os.path.join(HERE, 'images', 'google-play-banner.png')); b.close()
from PIL import Image
Image.open('store/images/google-play-banner.png').save('public/link-preview.png')
Image.open('public/icon-512.png').save('store/images/google-play-icon-512.png')
