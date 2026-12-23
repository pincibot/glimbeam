/** Everything on the board is drawn in code, sharp at any size, with no image files to license. */
export const HEX: Record<number, string> = { 1: '#ff4467', 2: '#36f59a', 3: '#ffd93b', 4: '#4a8bff', 5: '#e45cff', 6: '#3fe6ff', 7: '#ffffff' };
export const NUM: Record<number, number> = Object.fromEntries(Object.entries(HEX).map(([k, v]) => [k, parseInt(v.slice(1), 16)]));
/** Beams add onto a blue board, so their tints lean away from blue. */
export const BEAM: Record<number, number> = { ...NUM, 1: 0xff2136, 2: 0x1cff78, 3: 0xffc814 };
/** Beam centres are painted, not added, so green never drifts towards cyan. */
export const LIGHT: Record<number, number> = { 1: 0xff5a6e, 2: 0x4dff9a, 3: 0xffe36b, 4: 0x5b93ff, 5: 0xee8cff, 6: 0x86f3ff, 7: 0xffffff };
type C = CanvasRenderingContext2D;

export function rounded(c: C, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
/** Triangle, circle, square: colour is never the only clue. */
export function pip(c: C, bit: number, x: number, y: number, r: number) {
  c.beginPath();
  if (bit === 1) { c.moveTo(x, y - r * 1.1); c.lineTo(x + r * 1.05, y + r * 0.8); c.lineTo(x - r * 1.05, y + r * 0.8); c.closePath(); }
  else if (bit === 2) c.arc(x, y, r * 0.95, 0, Math.PI * 2);
  else c.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
}
function poly(c: C, n: number, R: number, off = 0, inner = 0) {
  c.beginPath();
  const k = inner ? n * 2 : n;
  for (let i = 0; i < k; i++) {
    const a = off + (i / k) * Math.PI * 2 - Math.PI / 2, q = inner && i % 2 ? inner : R;
    c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
  }
  c.closePath();
}
export function gemPath(c: C, skin: string, R: number) {
  switch (skin) {
    case 'brilliant': poly(c, 8, R, Math.PI / 8); break;
    case 'star': poly(c, 6, R * 1.12, 0, R * 0.74); break;
    case 'drop':
      c.beginPath(); c.moveTo(0, -R * 1.15); c.bezierCurveTo(R * 0.5, -R * 0.5, R, -R * 0.1, R * 0.95, R * 0.3);
      c.bezierCurveTo(R * 0.9, R * 1.2, -R * 0.9, R * 1.2, -R * 0.95, R * 0.3); c.bezierCurveTo(-R, -R * 0.1, -R * 0.5, -R * 0.5, 0, -R * 1.15); break;
    case 'lotus':
      c.beginPath();
      for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, q = R * (0.82 + 0.26 * Math.abs(Math.cos(a * 3))); c[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, -Math.cos(a) * q); }
      c.closePath(); break;
    case 'snow': poly(c, 12, R * 1.12, 0, R * 0.84); break;
    default: poly(c, 6, R);
  }
}
/** `s` is the full texture size. */
export function drawGem(c: C, s: number, skin: string, color: number, lit: boolean) {
  const R = s * 0.3, hex = HEX[color];
  c.save(); c.translate(s / 2, s / 2); c.lineJoin = 'round';
  if (lit) {
    const g = c.createRadialGradient(0, 0, R * 0.4, 0, 0, s / 2);
    g.addColorStop(0, hex + 'cc'); g.addColorStop(0.55, hex + '44'); g.addColorStop(1, hex + '00');
    c.fillStyle = g; c.fillRect(-s / 2, -s / 2, s, s);
  }
  gemPath(c, skin, R);
  const f = c.createLinearGradient(0, -R, 0, R);
  if (lit) { f.addColorStop(0, '#ffffff'); f.addColorStop(0.45, hex); f.addColorStop(1, hex); } else { f.addColorStop(0, '#1a2350'); f.addColorStop(1, '#070c22'); }
  c.fillStyle = f; c.fill();
  c.save(); c.clip();
  c.globalAlpha = lit ? 0.5 : 0.22; c.fillStyle = lit ? '#fff' : hex;
  c.beginPath(); c.moveTo(-R * 1.2, -R * 1.2); c.lineTo(R * 0.5, -R * 1.2); c.lineTo(-R * 0.35, -R * 0.35); c.lineTo(-R * 1.2, R * 0.6); c.fill();
  c.restore();
  gemPath(c, skin, R); c.lineWidth = s * 0.03; c.strokeStyle = lit ? '#ffffff' : hex; c.stroke();
  c.restore();
}

interface Skin { plate: [string, string]; edge: string; glass: [string, string]; shine: string; back: string }
const SKINS: Record<string, Skin> = {
  glass: { plate: ['#33458f', '#222f6b'], edge: '#5f78d8', glass: ['#f2f7ff', '#9db9ff'], shine: '#ffffff', back: '#51649f' },
  wire: { plate: ['#0b1230', '#0b1230'], edge: '#7aa2ff', glass: ['#7aa2ff', '#7aa2ff'], shine: '#cfe0ff', back: '#182350' },
  steel: { plate: ['#4a5266', '#2b3040'], edge: '#8d97b0', glass: ['#ffffff', '#aab4c8'], shine: '#ffffff', back: '#6b7489' },
  gold: { plate: ['#5b4413', '#33260b'], edge: '#e4b84c', glass: ['#fff3c9', '#e9b93f'], shine: '#fffbe6', back: '#96742a' },
  opal: { plate: ['#4d4a7e', '#2c4663'], edge: '#d9c8ff', glass: ['#ffe3f3', '#a8fff0'], shine: '#ffffff', back: '#8377ad' },
};
export function drawPlate(c: C, s: number, skin: string, fixed: boolean) {
  const k = SKINS[skin] ?? SKINS.glass, m = s * 0.07, g = c.createLinearGradient(0, m, 0, s - m);
  g.addColorStop(0, k.plate[0]); g.addColorStop(1, k.plate[1]);
  if (fixed) { c.beginPath(); c.arc(s / 2, s / 2, s * 0.42, 0, 7); c.globalAlpha = 0.55; } else rounded(c, m, m, s - 2 * m, s - 2 * m, s * 0.2);
  c.fillStyle = g; c.fill(); c.lineWidth = s * 0.022; c.strokeStyle = k.edge; c.globalAlpha = fixed ? 0.35 : 0.9; c.stroke();
}
export function drawPiece(c: C, s: number, skin: string, kind: string) {
  const k = SKINS[skin] ?? SKINS.glass, a = s * 0.24;
  c.save(); c.translate(s / 2, s / 2); c.lineCap = 'round'; c.lineJoin = 'round';
  const g = c.createLinearGradient(-a, -a, a, a); g.addColorStop(0, k.glass[0]); g.addColorStop(1, k.glass[1]);
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = s * 0.05; c.shadowOffsetY = s * 0.02;
  if (kind === 'm') {
    c.strokeStyle = g; c.lineWidth = s * 0.115; c.beginPath(); c.moveTo(-a, a); c.lineTo(a, -a); c.stroke();
    c.shadowColor = 'transparent'; c.strokeStyle = k.shine; c.globalAlpha = 0.9; c.lineWidth = s * 0.025;
    c.beginPath(); c.moveTo(-a * 0.8, a * 0.8 - s * 0.028); c.lineTo(a * 0.5, -a * 0.5 - s * 0.028); c.stroke();
  } else if (kind === 's') {
    // A cube cut along the diagonal: half mirror, half window.
    const q = s * 0.27; c.shadowColor = 'transparent';
    rounded(c, -q, -q, 2 * q, 2 * q, s * 0.06); c.globalAlpha = 0.2; c.fillStyle = g; c.fill();
    c.globalAlpha = 0.95; c.strokeStyle = g; c.lineWidth = s * 0.026; c.stroke();
    c.lineWidth = s * 0.06; c.setLineDash([s * 0.075, s * 0.095]); c.beginPath(); c.moveTo(-q * 0.8, q * 0.8); c.lineTo(q * 0.8, -q * 0.8); c.stroke();
  } else if (kind === 'w') {
    // Solid south-west half; the long face joins north and east.
    const q = s * 0.29;
    c.beginPath(); c.moveTo(-q, -q); c.lineTo(q, q); c.lineTo(-q, q); c.closePath(); c.fillStyle = k.back; c.fill();
    c.shadowColor = 'transparent'; c.strokeStyle = k.back; c.lineWidth = s * 0.05; c.stroke();
    c.strokeStyle = g; c.lineWidth = s * 0.085; c.beginPath(); c.moveTo(-q, -q); c.lineTo(q, q); c.stroke();
  } else {
    const q = s * 0.31;
    c.beginPath(); c.moveTo(0, -q); c.lineTo(q * 0.98, q * 0.72); c.lineTo(-q * 0.98, q * 0.72); c.closePath();
    c.fillStyle = 'rgba(235,243,255,.3)'; c.fill(); c.shadowColor = 'transparent';
    const r = c.createLinearGradient(-q, 0, q, 0);
    [[0, HEX[1]], [0.3, HEX[3]], [0.5, HEX[2]], [0.72, HEX[6]], [1, HEX[4]]].forEach(([o, h]) => r.addColorStop(o as number, h as string));
    c.strokeStyle = r; c.lineWidth = s * 0.055; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = s * 0.016; c.beginPath(); c.moveTo(0, -q * 0.72); c.lineTo(-q * 0.66, q * 0.48); c.stroke();
  }
  c.restore();
}
