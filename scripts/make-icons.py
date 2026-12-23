"""Draws the app icons into public/."""
import os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'public')
def icon(size, scale=1.0, bare=False):
    S = 1024
    bg = Image.new('RGB', (S, S), (9, 15, 46))
    glow = Image.new('L', (S, S), 0); ImageDraw.Draw(glow).ellipse((60, -420, 964, 480), fill=150)
    bg.paste(Image.new('RGB', (S, S), (45, 76, 190)), mask=glow.filter(ImageFilter.GaussianBlur(130)))
    p = lambda x, y: (S / 2 + (x - 512) * scale, S / 2 + (y - 512) * scale)
    w = lambda n: int(n * scale)
    far = lambda x0, y0, x1, y1, k=3: (p(x0, y0), p(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k))
    rays = [(far(512, 420, 512, 0), (255, 255, 255)), (far(440, 640, 170, 1024), (255, 68, 103)), (far(512, 640, 512, 1024), (54, 245, 154)), (far(584, 640, 854, 1024), (74, 139, 255))]
    for width, blur in ((90, 44), (46, 0)):
        lay = Image.new('RGB', (S, S)); d = ImageDraw.Draw(lay)
        for line, c in rays: d.line(line, fill=c, width=w(width))
        bg = ImageChops.screen(bg, lay.filter(ImageFilter.GaussianBlur(blur)) if blur else lay)
    tri = [p(512, 236), p(776, 694), p(248, 694)]
    body = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(body)
    d.polygon(tri, fill=(26, 40, 104, 255)); d.polygon([p(512, 236), p(512, 694), p(248, 694)], fill=(58, 82, 178, 255))
    d.line(tri + tri[:2], fill=(255, 255, 255, 255), width=w(44), joint='curve')
    for q in tri: d.ellipse((q[0] - w(22), q[1] - w(22), q[0] + w(22), q[1] + w(22)), fill=(255, 255, 255, 255))
    if bare:  # the prism alone, for Android's layered icon
        return body.resize((size, size), Image.LANCZOS)
    bg.paste(body, mask=body)
    return bg.resize((size, size), Image.LANCZOS)
for name, size, scale in (('icon-192', 192, 1), ('icon-512', 512, 1), ('icon-maskable', 512, .74), ('apple-touch-icon', 180, .92)):
    icon(size, scale).save(os.path.join(OUT, name + '.png'))

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ios = os.path.join(ROOT, 'ios/App/App/Assets.xcassets')
if os.path.isdir(ios):
    icon(1024).save(os.path.join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'))
    splash = Image.new('RGB', (2732, 2732), (6, 10, 29)); p = icon(700, 1, True); splash.paste(p, (1016, 1016), p)
    for n in ('', '-1', '-2'): splash.save(os.path.join(ios, f'Splash.imageset/splash-2732x2732{n}.png'))
res = os.path.join(ROOT, 'android/app/src/main/res')
if os.path.isdir(res):
    for d, k in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
        n = int(48 * k); sq = icon(n * 4, .92).resize((n, n), Image.LANCZOS)
        for name, r in (('ic_launcher', .22), ('ic_launcher_round', .5)):
            m = Image.new('L', (n * 4, n * 4), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, n * 4 - 1, n * 4 - 1), r * n * 4, fill=255)
            o = sq.convert('RGBA'); o.putalpha(m.resize((n, n), Image.LANCZOS)); o.save(f'{res}/mipmap-{d}/{name}.png')
        icon(int(108 * k), .88, True).save(f'{res}/mipmap-{d}/ic_launcher_foreground.png')
