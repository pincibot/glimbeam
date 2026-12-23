import Phaser from 'phaser';
import { cellOf, DX, DY, rotations, route, trace, type Light } from '../core/light.ts';
import type { Action, BoardState, Level } from '../core/types.ts';
import { THEMES } from '../data/catalog.ts';
import { BEAM, LIGHT, drawGem, drawPiece, drawPlate, HEX, NUM, pip, rounded } from './art.ts';

export interface Look { theme: string; gem: string; tile: string; beam: string; motion: boolean }
export interface Host {
  act(a: Action): BoardState | null;
  gemLit(color: number): void;
  tick(): void; deny(): void;
}
interface Seg { a: Phaser.GameObjects.Image; b: Phaser.GameObjects.Image; dot?: Phaser.GameObjects.Image; mask: number; depth: number; born: number; alpha: number; x0: number; y0: number; x1: number; y1: number }
interface Piece { plate: Phaser.GameObjects.Image; img: Phaser.GameObjects.Image; angle: number }

const copy = (s: BoardState): BoardState => ({ rot: [...s.rot], pos: [...s.pos] });

export class BoardScene extends Phaser.Scene {
  private lv: Level | null = null;
  private st: BoardState = { rot: [], pos: [] };
  private host!: Host;
  private look!: Look;
  private cell = 40; private ox = 0; private oy = 0;
  private all!: Phaser.GameObjects.Group;
  private segs = new Map<string, Seg>();
  private pieces: Piece[] = [];
  private gems: { off: Phaser.GameObjects.Image; on: Phaser.GameObjects.Image; pips: Phaser.GameObjects.Graphics; got: number }[] = [];
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private ring!: Phaser.GameObjects.Graphics;
  private hintFx!: Phaser.GameObjects.Graphics;
  private drag: { i: number; x: number; y: number; from: number; moved: boolean } | null = null;
  private cursor: [number, number] | null = null;
  private hinting: Action | null = null;
  private quiet = false;
  private rev = 0;
  locked = false;

  constructor() { super('board'); }
  init(d: { host: Host; look: Look }) { this.host = d.host; this.look = d.look; }

  create() {
    this.all = this.add.group();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.down(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.move(p));
    this.input.on('pointerup', () => this.up());
    this.input.on('pointerupoutside', () => this.up());
    this.scale.on('resize', () => this.lv && this.build(true));
    if (this.lv) this.build(false);
  }

  show(lv: Level, st: BoardState) {
    this.lv = lv; this.st = copy(st); this.locked = false; this.drag = null; this.hinting = null; this.cursor = null;
    if (this.all) this.build(false);
  }
  sync(st: BoardState) {
    this.hinting = null;
    const old = this.st; this.st = copy(st);
    st.rot.forEach((r, i) => { if (r !== old.rot[i]) this.spin(i, -90); if (st.pos[i] !== old.pos[i]) this.glide(i); });
    this.refresh();
  }
  hint(a: Action | null) { this.hinting = a; }
  get hinted() { return !!this.hinting; }

  /** Centre of a cell in CSS pixels, for tests and for the coach mark. */
  point(x: number, y: number) { const d = this.scale.displayScale; return [this.cx(x) / d.x, this.cy(y) / d.y]; }
  private cx(x: number) { return this.ox + (x + 0.5) * this.cell; }
  private cy(y: number) { return this.oy + (y + 0.5) * this.cell; }

  private tex(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const k = `${this.rev}:${key}`;
    if (!this.textures.exists(k)) { const t = this.textures.createCanvas(k, Math.ceil(w), Math.ceil(h))!; draw(t.context); t.refresh(); }
    return k;
  }

  private build(quiet: boolean) {
    const lv = this.lv!, W = this.scale.width, H = this.scale.height;
    if (W < 20 || H < 20) return;
    this.tweens.killAll();
    this.all.clear(true, true); this.segs.clear(); this.pieces = []; this.gems = [];
    const stale = `${this.rev}:`; this.rev++;
    this.textures.getTextureKeys().filter((k) => k.startsWith(stale)).forEach((k) => this.textures.remove(k));
    const dpr = 1 / this.scale.zoom;
    const s = this.cell = Math.floor(Math.min(W / (lv.w + 1.05), H / (lv.h + 1.05), 92 * dpr));
    this.ox = Math.round((W - s * lv.w) / 2); this.oy = Math.round((H - s * lv.h) / 2);
    const th = THEMES[this.look.theme] ?? THEMES.midnight, css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

    // Frame, cells, rails and walls never change, so they are one picture.
    const pad = Math.round(s * 0.5);
    const base = this.tex('base', s * lv.w + pad * 2, s * lv.h + pad * 2, (c) => {
      const railed = new Set<number>();
      lv.pieces.forEach((p) => { if (p.rail) for (let k = 0; k < p.rail.len; k++) { const [x, y] = cellOf(p, k); railed.add(y * lv.w + x); } });
      c.translate(pad, pad);
      rounded(c, -s * 0.12, -s * 0.12, s * lv.w + s * 0.24, s * lv.h + s * 0.24, s * 0.26);
      c.fillStyle = css(th.frame); c.fill(); c.lineWidth = s * 0.03; c.strokeStyle = th.line; c.stroke();
      for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
        rounded(c, x * s + s * 0.04, y * s + s * 0.04, s * 0.92, s * 0.92, s * 0.16);
        c.globalAlpha = railed.has(y * lv.w + x) ? 0.4 : 0.62; c.fillStyle = css(th.cell); c.fill(); c.globalAlpha = 1;
      }
      for (const p of lv.pieces) if (p.rail) {
        const r = p.rail, hz = r.axis === 'h', x0 = (r.x + 0.5) * s, y0 = (r.y + 0.5) * s, len = (r.len - 1) * s;
        const x1 = x0 + (hz ? len : 0), y1 = y0 + (hz ? 0 : len);
        c.lineCap = 'round';
        c.strokeStyle = th.accent; c.globalAlpha = 0.4; c.lineWidth = s * 0.3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        c.strokeStyle = css(th.frame); c.globalAlpha = 1; c.lineWidth = s * 0.24; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        c.fillStyle = th.accent;
        for (let k = 0; k < r.len; k++) { c.beginPath(); c.arc(x0 + (hz ? k * s : 0), y0 + (hz ? 0 : k * s), s * 0.055, 0, 7); c.fill(); }
      }
      for (const [x, y] of lv.walls) {
        const m = s * 0.13; rounded(c, x * s + m, y * s + m, s - 2 * m, s - 2 * m, s * 0.12);
        const g = c.createLinearGradient(0, y * s, 0, (y + 1) * s); g.addColorStop(0, '#4b5785'); g.addColorStop(1, '#262f57');
        c.fillStyle = g; c.fill(); c.strokeStyle = '#6a78ac'; c.lineWidth = s * 0.02; c.stroke();
        c.strokeStyle = 'rgba(6,10,29,.5)'; c.lineWidth = s * 0.05; c.beginPath();
        c.moveTo(x * s + s * 0.34, y * s + s * 0.34); c.lineTo(x * s + s * 0.66, y * s + s * 0.66); c.moveTo(x * s + s * 0.66, y * s + s * 0.34); c.lineTo(x * s + s * 0.34, y * s + s * 0.66); c.stroke();
      }
    });
    this.put(this.ox - pad, this.oy - pad, base, 0).setOrigin(0);

    // Coloured in the picture itself, so beams keep their colour on devices without WebGL too.
    const hue = (n: number) => css(n).slice(0, 7);
    for (let m = 1; m < 8; m++) {
      this.tex(`glow${m}`, 4, 64, (c) => { const h = hue(BEAM[m]), g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, `${h}00`); g.addColorStop(0.3, `${h}22`); g.addColorStop(0.5, `${h}cc`); g.addColorStop(0.7, `${h}22`); g.addColorStop(1, `${h}00`); c.fillStyle = g; c.fillRect(0, 0, 4, 64); });
      this.tex(`core${m}`, 4, 16, (c) => { const h = hue(LIGHT[m]), g = c.createLinearGradient(0, 0, 0, 16); g.addColorStop(0, `${h}00`); g.addColorStop(0.3, h); g.addColorStop(0.7, h); g.addColorStop(1, `${h}00`); c.fillStyle = g; c.fillRect(0, 0, 4, 16); });
    }
    this.tex('dot', 32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#ffffffbb'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); });

    for (const q of lv.src) {
      const x = q.side === 1 ? lv.w - 0.5 + 0.32 : q.side === 3 ? -0.82 : q.i, y = q.side === 2 ? lv.h - 0.5 + 0.32 : q.side === 0 ? -0.82 : q.i;
      const t = this.tex(`src${q.c}`, s, s, (c) => {
        c.translate(s / 2, s / 2);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, s * 0.48); g.addColorStop(0, HEX[q.c] + 'aa'); g.addColorStop(1, HEX[q.c] + '00'); c.fillStyle = g; c.fillRect(-s / 2, -s / 2, s, s);
        rounded(c, -s * 0.21, -s * 0.13, s * 0.42, s * 0.26, s * 0.1); c.fillStyle = '#0a1130'; c.fill(); c.strokeStyle = HEX[q.c]; c.lineWidth = s * 0.045; c.stroke();
        const b = [1, 2, 4].filter((v) => q.c & v); c.fillStyle = HEX[q.c];
        b.forEach((v, i) => { pip(c, v, (i - (b.length - 1) / 2) * s * 0.125, 0, s * 0.045); if (b.length > 1) c.fillStyle = HEX[v]; c.fill(); });
      });
      this.put(this.cx(x), this.cy(y), t, 5).setAngle(q.side % 2 ? 90 : 0);
    }

    lv.pieces.forEach((p, i) => {
      const [x, y] = cellOf(p, this.st.pos[i]), fixed = p.t === 'p' && !p.rail;
      const plate = this.put(this.cx(x), this.cy(y), this.tex(`plate${fixed}`, s, s, (c) => drawPlate(c, s, this.look.tile, fixed)), 2);
      const img = this.put(this.cx(x), this.cy(y), this.tex(`p${p.t}`, s, s, (c) => drawPiece(c, s, this.look.tile, p.t)), 4);
      const angle = this.st.rot[i] * 90; img.setAngle(angle);
      this.pieces.push({ plate, img, angle });
    });
    for (const g of lv.gems) {
      const S = s * 1.3, x = this.cx(g.x), y = this.cy(g.y);
      const off = this.put(x, y, this.tex(`g0${g.c}`, S, S, (c) => drawGem(c, S, this.look.gem, g.c, false)), 5);
      const on = this.put(x, y, this.tex(`g1${g.c}`, S, S, (c) => drawGem(c, S, this.look.gem, g.c, true)), 5).setAlpha(0);
      const pips = this.add.graphics({ x, y }).setDepth(6); this.all.add(pips);
      this.gems.push({ off, on, pips, got: -1 });
    }
    this.burst = this.add.particles(0, 0, `${this.rev}:dot`, { emitting: false, lifespan: { min: 350, max: 850 }, speed: { min: s * 0.6, max: s * 3.6 }, scale: { start: s / 130, end: 0 }, blendMode: 'ADD' }).setDepth(8);
    this.all.add(this.burst);
    this.ring = this.add.graphics().setDepth(7); this.all.add(this.ring);
    this.hintFx = this.add.graphics().setDepth(7); this.all.add(this.hintFx);
    this.quiet = quiet || !this.look.motion;
    if (!this.quiet) {
      const m = this.cameras.main; m.setAlpha(0); this.tweens.add({ targets: m, alpha: 1, duration: 260 });
      this.pieces.forEach((p, i) => { const z = [p.plate, p.img]; z.forEach((o) => o.setScale(0.3)); this.tweens.add({ targets: z, scale: 1, delay: 60 + i * 45, duration: 380, ease: 'Back.out' }); });
    } else this.cameras.main.setAlpha(1);
    this.refresh(true);
    this.quiet = false;
  }
  private put(x: number, y: number, key: string, depth: number) { const o = this.add.image(x, y, key).setDepth(depth); this.all.add(o); return o; }

  /** Steps from the lamp to each cell, so light visibly travels instead of popping in. */
  private depths(l: Light) {
    const lv = this.lv!, D = new Int16Array(l.into.length).fill(-1), q: number[] = [];
    const at = new Map<number, number>(); lv.pieces.forEach((p, i) => { const [x, y] = cellOf(p, this.st.pos[i]); at.set(y * lv.w + x, i); });
    const push = (x: number, y: number, d: number, n: number) => {
      if (x < 0 || y < 0 || x >= lv.w || y >= lv.h) return;
      const k = (y * lv.w + x) * 4 + d; if (D[k] < 0 && l.into[k]) { D[k] = n; q.push(k); }
    };
    for (const s of lv.src) push(s.side === 1 ? lv.w - 1 : s.side === 3 ? 0 : s.i, s.side === 2 ? lv.h - 1 : s.side === 0 ? 0 : s.i, (s.side + 2) & 3, 0);
    for (let h = 0; h < q.length; h++) {
      const k = q[h], d = k & 3, c = k >> 2, i = at.get(c), r = i === undefined ? 7 << (3 * d) : route(lv.pieces[i].t, this.st.rot[i], d, l.into[k]);
      for (let e = 0; e < 4; e++) if ((r >> (3 * e)) & 7 && l.out[c * 4 + e]) push((c % lv.w) + DX[e], ((c / lv.w) | 0) + DY[e], e, D[k] + 1);
    }
    return D;
  }

  private refresh(first = false) {
    this.wake();
    const lv = this.lv!, s = this.cell, l = trace(lv, this.st), D = this.depths(l), now = this.time.now;
    const walls = new Set(lv.walls.map(([x, y]) => y * lv.w + x)), want = new Map<string, [number, number, number, number, number, number, number]>();
    const add = (key: string, mask: number, depth: number, x0: number, y0: number, x1: number, y1: number, alpha = 1) => want.set(`${key}|${mask}`, [depth, x0, y0, x1, y1, alpha, mask]);
    for (let c = 0; c < lv.w * lv.h; c++) {
      if (walls.has(c)) continue;
      const x = this.cx(c % lv.w), y = this.cy((c / lv.w) | 0);
      let left = 0; for (let d = 0; d < 4; d++) left |= l.out[c * 4 + d];
      const gem = lv.gems.some((g) => g.y * lv.w + g.x === c);
      for (let side = 0; side < 4; side++) {
        const d = (side + 2) & 3, a = l.into[c * 4 + d], b = l.out[c * 4 + side];
        const ex = x + DX[side] * s / 2, ey = y + DY[side] * s / 2;
        const two = a && b && a !== b ? s * 0.07 : 0, nx = DY[side] * two, ny = DX[side] * two;
        const near = D[c * 4 + d] * 2;
        if (a) { // light that hits a solid back stops at its face
          const f = left || gem ? 0 : 0.3;
          add(`${c}:${side}:i`, a, near, ex + nx, ey + ny, x + DX[side] * s * f + nx, y + DY[side] * s * f + ny);
        }
        if (b) {
          let q = 99; for (let e = 0; e < 4; e++) if (l.into[c * 4 + e] && D[c * 4 + e] >= 0) q = Math.min(q, D[c * 4 + e]);
          if (!(a && a === b)) add(`${c}:${side}:o`, b, q * 2 + 1, x - nx, y - ny, ex - nx, ey - ny);
          const gx = (c % lv.w) + DX[side], gy = ((c / lv.w) | 0) + DY[side];
          if (gx < 0 || gy < 0 || gx >= lv.w || gy >= lv.h) add(`${c}:${side}:x`, b, q * 2 + 2, ex, ey, ex + DX[side] * s * 0.3, ey + DY[side] * s * 0.3, 0.28);
        }
      }
    }
    for (const q of lv.src) {
      const x = q.side === 1 ? lv.w - 1 : q.side === 3 ? 0 : q.i, y = q.side === 2 ? lv.h - 1 : q.side === 0 ? 0 : q.i;
      const ex = this.cx(x) + DX[q.side] * s / 2, ey = this.cy(y) + DY[q.side] * s / 2;
      add(`s${q.side}${q.i}`, q.c, 0, ex + DX[q.side] * s * 0.32, ey + DY[q.side] * s * 0.32, ex, ey);
    }
    let low = 999; for (const [k, v] of want) if (!this.segs.has(k)) low = Math.min(low, v[0]);
    for (const [k, g] of this.segs) if (!want.has(k)) { g.a.destroy(); g.b.destroy(); g.dot?.destroy(); this.segs.delete(k); }
    const step = this.quiet ? 0 : first ? 26 : 13, twin = this.look.beam === 'twin';
    for (const [k, [depth, x0, y0, x1, y1, alpha, mask]] of want) {
      const old = this.segs.get(k); if (old) { old.depth = depth; continue; }
      const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const mk = (t: string, h: number) => { const o = this.add.image(mx, my, `${this.rev}:${t}${mask}`).setDisplaySize(len, h).setRotation(ang).setBlendMode(t === 'glow' ? 'ADD' : 'NORMAL').setDepth(3).setAlpha(0); this.all.add(o); return o; };
      const light = LIGHT[mask];
      const g: Seg = { a: mk('glow', s * (twin ? 0.62 : 0.5)), b: mk('core', s * (twin ? 0.045 : 0.075)), mask, depth, born: now + (first && !this.quiet ? 220 : 0) + (depth - low) * step, alpha, x0, y0, x1, y1 };
      if (twin) { g.b.setDepth(3); const o = s * 0.055; g.b.setPosition(mx - Math.sin(ang) * o, my + Math.cos(ang) * o); g.dot = mk('core', s * 0.045); g.dot.setPosition(mx + Math.sin(ang) * o, my - Math.cos(ang) * o); }
      if (this.look.beam === 'comet' || this.look.beam === 'sparks') { g.dot = this.add.image(x0, y0, `${this.rev}:dot`).setBlendMode('ADD').setTint(light).setDepth(3).setDisplaySize(s * 0.26, s * 0.26).setAlpha(0); this.all.add(g.dot); }
      this.segs.set(k, g);
    }
    lv.gems.forEach((g, i) => {
      const v = this.gems[i], got = l.gems[i]; if (v.got === got) return;
      const was = v.got === g.c, on = got === g.c; v.got = got; this.pips(i, got);
      const wait = this.quiet ? 0 : Math.max(0, [0, 1, 2, 3].reduce((m, d) => Math.max(m, D[(g.y * lv.w + g.x) * 4 + d] * 2), 0) - (low === 999 ? 0 : low)) * step + (first ? 220 : 0);
      if (on && !was) this.time.delayedCall(wait, () => {
        if (this.lv !== lv || this.gems[i] !== v || v.got !== g.c) return;
        v.on.setAlpha(1); if (!this.quiet && !first) this.host.gemLit(g.c);
        if (this.look.motion) {
          this.burst.setParticleTint(NUM[g.c]); this.burst.explode(first ? 6 : 16, v.on.x, v.on.y);
          this.tweens.add({ targets: [v.on, v.pips], scale: { from: 1.35, to: 1 }, duration: 320, ease: 'Back.out' });
        }
      });
      else if (!on) v.on.setAlpha(0);
    });
  }
  /** The marks inside a crystal show which lights it needs, which have arrived and which do not belong. */
  private pips(i: number, got: number) {
    const need = this.lv!.gems[i].c, g = this.gems[i].pips.clear(), s = this.cell, r = s * 0.066;
    const list = [1, 2, 4].filter((b) => (need | got) & b);
    list.forEach((b, k) => {
      const x = (k - (list.length - 1) / 2) * s * 0.17, y = s * 0.01, ok = need & b, has = got & b, done = got === need;
      const col = done ? 0x0a1130 : NUM[b];
      const shape = (fill: boolean) => {
        if (b === 1) g[fill ? 'fillTriangle' : 'strokeTriangle'](x, y - r * 1.1, x + r * 1.05, y + r * 0.8, x - r * 1.05, y + r * 0.8);
        else if (b === 2) g[fill ? 'fillCircle' : 'strokeCircle'](x, y, r * 0.95);
        else g[fill ? 'fillRect' : 'strokeRect'](x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
      };
      g.lineStyle(s * 0.026, col, 1).fillStyle(col, 1); shape(!!has);
      if (!ok) { g.lineStyle(s * 0.03, 0xffffff, 1); g.lineBetween(x - r * 1.5, y + r * 1.5, x + r * 1.5, y - r * 1.5); }
    });
  }

  /** Full speed while something happens, slower when the board just glows: easier on the battery. */
  private busyUntil = 0;
  wake() { this.busyUntil = performance.now() + 2500; }
  private pace() {
    const loop = this.game.loop as unknown as { _limitRate: number }, busy = performance.now() < this.busyUntil || !!this.drag || !!this.hinting || this.look.beam === 'comet' || this.look.beam === 'sparks';
    loop._limitRate = 1000 / (busy ? 60 : 20);
  }

  update(now: number) {
    if (!this.lv) return;
    this.pace();
    const s = this.cell, fx = this.look.motion ? this.look.beam : 'pure';
    for (const g of this.segs.values()) {
      const t = Math.min(1, Math.max(0, (now - g.born) / 70)), wave = fx === 'pulse' ? 0.62 + 0.38 * Math.sin(now / 170 - g.depth * 0.7) : this.look.motion ? 0.93 + 0.07 * Math.sin(now / 420 - g.depth * 0.5) : 1;
      g.a.setAlpha(t * g.alpha * wave); g.b.setAlpha(t * g.alpha);
      if (!g.dot) continue;
      if (this.look.beam === 'twin') { g.dot.setAlpha(t * g.alpha); continue; }
      const cyc = fx === 'comet' ? 9 : 5, u = (now / (fx === 'comet' ? 75 : 130) - g.depth) % cyc, f = (u + cyc) % cyc;
      const j = fx === 'sparks' ? Math.sin(now / 60 + g.depth * 9) * s * 0.06 : 0, horiz = g.y0 === g.y1;
      g.dot.setPosition(g.x0 + (g.x1 - g.x0) * f + (horiz ? 0 : j), g.y0 + (g.y1 - g.y0) * f + (horiz ? j : 0)).setAlpha(f <= 1 && this.look.motion ? t * g.alpha : 0);
    }
    this.ring.clear();
    if (this.cursor) this.ring.lineStyle(s * 0.04, 0xffffff, 0.9).strokeRoundedRect(this.cx(this.cursor[0]) - s * 0.47, this.cy(this.cursor[1]) - s * 0.47, s * 0.94, s * 0.94, s * 0.2);
    this.hintFx.clear();
    if (this.hinting && !this.drag) {
      const [i, q] = this.hinting, p = this.lv.pieces[i], [x, y] = cellOf(p, this.st.pos[i]), k = this.look.motion ? 0.5 + 0.5 * Math.sin(now / 190) : 1;
      this.hintFx.lineStyle(s * 0.05, 0xffffff, 0.45 + 0.55 * k).strokeCircle(this.cx(x), this.cy(y), s * (0.5 + 0.07 * k));
      if (q >= 0) {
        const [tx, ty] = cellOf(p, q), f = this.look.motion ? (now / 900) % 1 : 0.5;
        this.hintFx.strokeCircle(this.cx(tx), this.cy(ty), s * 0.3).fillStyle(0xffffff, 1 - f).fillCircle(this.cx(x + (tx - x) * f), this.cy(y + (ty - y) * f), s * 0.12);
      }
    }
  }

  private spin(i: number, by: number) {
    const p = this.pieces[i], n = rotations(this.lv!.pieces[i]);
    p.angle += by;
    // Keep the drawn angle on the same face as the rules, whatever route it took.
    const goal = this.st.rot[i] * 90, period = n * 90;
    p.angle = goal + Math.round((p.angle - goal) / period) * period;
    this.tweens.add({ targets: p.img, angle: { from: p.angle - by, to: p.angle }, duration: this.look.motion ? 170 : 1, ease: 'Back.out' });
  }
  private glide(i: number) {
    const [x, y] = cellOf(this.lv!.pieces[i], this.st.pos[i]), p = this.pieces[i];
    this.tweens.add({ targets: [p.plate, p.img], x: this.cx(x), y: this.cy(y), duration: this.look.motion ? 130 : 1, ease: 'Cubic.out' });
  }
  private wobble(i: number) { const p = this.pieces[i]; this.host.deny(); this.tweens.add({ targets: p.img, angle: { from: p.angle - 7, to: p.angle }, duration: 260, ease: 'Elastic.out' }); }
  private commit(a: Action) {
    const st = this.host.act(a);
    if (!st) { this.glide(a[0]); return false; }
    this.st = copy(st); this.hinting = null;
    if (a[1] < 0) this.spin(a[0], 90); else this.glide(a[0]);
    this.refresh();
    return true;
  }
  private at(px: number, py: number) { return [Math.floor((px - this.ox) / this.cell), Math.floor((py - this.oy) / this.cell)]; }
  private find(x: number, y: number) {
    const lv = this.lv!;
    let i = lv.pieces.findIndex((p, k) => { const [a, b] = cellOf(p, this.st.pos[k]); return a === x && b === y; });
    if (i >= 0) return { i, spot: -1 };
    i = lv.pieces.findIndex((p) => p.rail && Array.from({ length: p.rail.len }, (_, k) => cellOf(p, k)).some(([a, b]) => a === x && b === y));
    if (i < 0) return null;
    const r = lv.pieces[i].rail!;
    return { i, spot: r.axis === 'h' ? x - r.x : y - r.y };
  }
  private down(p: Phaser.Input.Pointer) {
    this.wake();
    if (!this.lv || this.locked) return;
    this.cursor = null;
    const [x, y] = this.at(p.x, p.y), f = this.find(x, y);
    if (!f) return;
    if (f.spot >= 0) { this.commit([f.i, f.spot]); return; } // tapping a free stop slides there
    this.drag = { i: f.i, x: p.x, y: p.y, from: this.st.pos[f.i], moved: false };
    this.tweens.add({ targets: [this.pieces[f.i].plate], scale: 1.07, duration: 70 });
  }
  private move(p: Phaser.Input.Pointer) {
    const d = this.drag; if (!d || !this.lv) return;
    const r = this.lv.pieces[d.i].rail, dist = Math.hypot(p.x - d.x, p.y - d.y);
    if (!r) return;
    if (!d.moved && dist < this.cell * 0.16) return;
    d.moved = true;
    const along = (r.axis === 'h' ? p.x - d.x : p.y - d.y) / this.cell, f = Math.min(r.len - 1, Math.max(0, d.from + along)), v = this.pieces[d.i];
    for (const o of [v.plate, v.img]) { this.tweens.killTweensOf(o); o.setScale(1).setPosition(this.cx(r.x + (r.axis === 'h' ? f : 0)), this.cy(r.y + (r.axis === 'v' ? f : 0))); }
    v.img.setAngle(v.angle);
    const near = Math.round(f);
    if (near !== this.st.pos[d.i]) { this.st.pos[d.i] = near; this.host.tick(); this.refresh(); }
  }
  private up() {
    const d = this.drag; if (!d || !this.lv) return;
    this.drag = null;
    this.tweens.add({ targets: [this.pieces[d.i].plate], scale: 1, duration: 90 });
    if (d.moved) {
      const to = this.st.pos[d.i];
      if (to === d.from) { this.glide(d.i); return; }
      if (!this.commit([d.i, to])) { this.st.pos[d.i] = d.from; this.glide(d.i); this.refresh(); }
      return;
    }
    if (rotations(this.lv.pieces[d.i]) === 1) { this.wobble(d.i); return; }
    this.commit([d.i, -1]);
  }

  key(e: KeyboardEvent): boolean {
    if (!this.lv || this.locked) return false;
    const d = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key), lv = this.lv;
    if (d < 0 && e.key !== ' ' && e.key !== 'Enter') return false;
    if (!this.cursor) { this.cursor = lv.pieces.length ? cellOf(lv.pieces[0], this.st.pos[0]) : [0, 0]; return true; }
    const [x, y] = this.cursor, f = this.find(x, y);
    if (d < 0) { if (f) { if (f.spot >= 0) this.commit([f.i, f.spot]); else if (rotations(lv.pieces[f.i]) === 1) this.wobble(f.i); else this.commit([f.i, -1]); } return true; }
    const nx = x + DX[d], ny = y + DY[d];
    if (nx < 0 || ny < 0 || nx >= lv.w || ny >= lv.h) return true;
    if (e.shiftKey && f && f.spot < 0) { const t = this.find(nx, ny); if (t && t.i === f.i && this.commit([f.i, t.spot])) this.cursor = [nx, ny]; return true; }
    this.cursor = [nx, ny];
    return true;
  }

  celebrate() {
    this.wake();
    this.locked = true;
    if (!this.look.motion || !this.lv) return;
    this.gems.forEach((g, i) => this.time.delayedCall(i * 90, () => { this.burst.setParticleTint(NUM[this.lv!.gems[i].c]); this.burst.explode(26, g.on.x, g.on.y); }));
    this.pieces.forEach((p, i) => this.tweens.add({ targets: [p.plate, p.img], scale: { from: 1, to: 1.12 }, yoyo: true, duration: 150, delay: 120 + i * 40 }));
  }
}

export function mountBoard(el: HTMLElement, host: Host, look: Look) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5), size = () => [Math.max(2, Math.round(el.clientWidth * dpr)), Math.max(2, Math.round(el.clientHeight * dpr))];
  const [width, height] = size(), scene = new BoardScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent: el, width, height, transparent: true, banner: false, disableContextMenu: true,
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr }, audio: { noAudio: true }, input: { mouse: { preventDefaultWheel: false } },
    render: { antialias: true, powerPreference: 'high-performance' }, fps: { smoothStep: false, limit: 60 },
  });
  game.scene.add('board', scene, true, { host, look });
  const ro = new ResizeObserver(() => { const [w, h] = size(); if (w > 2 && h > 2 && (w !== game.scale.width || h !== game.scale.height)) game.scale.resize(w, h); });
  ro.observe(el);
  return { scene, rest(on: boolean) { if (on) game.loop.sleep(); else { scene.wake(); game.loop.wake(); } }, destroy() { ro.disconnect(); game.destroy(true); } };
}
