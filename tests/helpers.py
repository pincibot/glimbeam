"""Shared browser helpers: plays the real game with real taps and drags."""
import http.server, socketserver, threading, functools, os
ROOT = os.path.join(os.path.dirname(__file__), '..')
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(folder):
    h = functools.partial(Quiet, directory=os.path.join(ROOT, folder))
    s = socketserver.ThreadingTCPServer(('127.0.0.1', 0), h); s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f'http://localhost:{s.server_address[1]}/'
def ready(page):
    page.wait_for_function("window.__prism && __prism.ses.phase==='play' && __prism.scene.pieces.length===__prism.ses.lv.pieces.length", timeout=15000)
def spot(page, x, y):
    b = page.locator('.board').bounding_box(); q = page.evaluate(f'__prism.scene.point({x},{y})')
    return b['x'] + q[0], b['y'] + q[1]
def step(page):
    """One hint-perfect move with the pointer. Returns False when nothing is left to do."""
    a = page.evaluate('__prism.ses.phase==="play" ? __prism.next() : null')
    if not a: return False
    p = page.evaluate(f'(()=>{{const p=__prism.ses.lv.pieces[{a[0]}],q=__prism.ses.st.pos[{a[0]}];const at=k=>p.rail?(p.rail.axis==="h"?[p.rail.x+k,p.rail.y]:[p.rail.x,p.rail.y+k]):[p.x,p.y];return [at(q),at({max(a[1],0)})]}})()')
    x, y = spot(page, *p[0]); page.mouse.move(x, y); page.mouse.down()
    if a[1] >= 0: page.mouse.move(*spot(page, *p[1]), steps=6)
    page.wait_for_timeout(30); page.mouse.up(); page.wait_for_timeout(60)
    return True
def solve(page, cap=30):
    ready(page); page.wait_for_timeout(500); n = 0
    while n < cap and step(page): n += 1
    return n
