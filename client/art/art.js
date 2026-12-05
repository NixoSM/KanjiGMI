import base from './base.txt?raw';
import poseA from './poseA.txt?raw';
import poseB from './poseB.txt?raw';
import poseC from './poseC.txt?raw';
import poseD from './poseD.txt?raw';
import poseE from './poseE.txt?raw';
import poseF from './poseF.txt?raw';
import poseBf from './poseB_front.txt?raw';
import poseEf from './poseE_front.txt?raw';

const rows = (t) => t.split('\n').filter((l) => l);
export const DATA = {
  base: rows(base),
  poses: {
    A: { back: rows(poseA), front: null },
    B: { back: rows(poseB), front: rows(poseBf) },
    C: { back: rows(poseC), front: null },
    D: { back: rows(poseD), front: null },
    E: { back: rows(poseE), front: rows(poseEf) },
    F: { back: rows(poseF), front: null },
  },
};

export function compose(step, frame) {
  // DATA: {base:[64 strings], poses:{A:{back,front}, ...}}
  const W = 40, H = 64;
  const D = DATA;
  step = Math.max(0, Math.min(19, step | 0));
  const form = step < 4 ? 'kind' : step < 8 ? 'smug' : step < 12 ? 'angry' : step < 16 ? 'scary' : step < 19 ? 'ascended' : 'void';
  const k = step < 16 ? step % 4 : step < 19 ? step - 16 : 0;
  const g = D.base.map((r) => r.split('').map((c) => (c === '.' ? null : c)));
  const FRONT = { H: 1, G: 1, J: 1, j: 1, y: 1, n: 1 };
  const stamp = (rows, behindFront, x0, y0) => rows && rows.forEach((r, y) => r.split('').forEach((c, x) => {
    if (c === '.' || c === ' ') return;
    const X = x + (x0 || 0), Y = y + (y0 || 0);
    if (X < 0 || Y < 0 || X >= W || Y >= H) return;
    if (behindFront && g[Y][X] && FRONT[g[Y][X]]) return;
    g[Y][X] = c === '_' ? null : c;
  }));

  // ---- step table: pose, face parts, effects ----
  const T = [
    { pose: 'A', brow: 'soft', eye: 'open', mouth: 'smile', glass: 'under' },
    { pose: 'A', brow: 'soft', eye: 'open', mouth: 'smile', glass: 'under', blush: 1 },
    { pose: 'A', brow: 'soft', eye: 'open', mouth: 'grin', glass: 'under', blush: 1, fx: ['heart'] },
    { pose: 'A', brow: 'soft', eye: 'happy', mouth: 'open', glass: 'under', blush: 1, fx: ['sparkle'] },
    { pose: 'B', brow: 'flat', eye: 'lidded', mouth: 'smirk', glass: 'glint' },
    { pose: 'B', brow: 'quirk', eye: 'lidded', mouth: 'smirkwide', glass: 'glint' },
    { pose: 'B', brow: 'worry', eye: 'lidded', mouth: 'strain', glass: 'under', fx: ['sweat'] },
    { pose: 'B', brow: 'worry', eye: 'twitch', mouth: 'strain', glass: 'under', fx: ['sweat', 'twitch'] },
    { pose: 'C', brow: 'v', eye: 'angry', mouth: 'frown', glass: 'under', fx: ['vein'] },
    { pose: 'C', brow: 'v', eye: 'shut', mouth: 'shout', glass: 'under', blush: 2, fx: ['vein'] },
    { pose: 'C', brow: 'v', eye: 'angry', mouth: 'shout', glass: 'under', blush: 2, fx: ['vein', 'steam'] },
    { pose: 'C', brow: 'v', eye: 'angry', mouth: 'grit', glass: 'under', blush: 2, fx: ['vein', 'steam', 'shards'] },
    { pose: 'D', brow: 'none', eye: 'glare', mouth: 'thin', glass: 'under', shade: 1 },
    { pose: 'D', brow: 'none', eye: 'void', mouth: 'creep', glass: 'under', shade: 1 },
    { pose: 'D', brow: 'none', eye: 'void', mouth: 'teeth', glass: 'under', shade: 1 },
    { pose: 'D', brow: 'none', eye: 'void', mouth: 'teeth', glass: 'cracked', shade: 1, fx: ['tendrils'] },
    { pose: 'E', brow: 'soft', eye: 'closed', mouth: 'serene', glass: 'none', fx: ['halo'] },
    { pose: 'E', brow: 'soft', eye: 'closed', mouth: 'serene', glass: 'none', fx: ['halo', 'glow', 'rays'] },
    { pose: 'E', brow: 'soft', eye: 'closed', mouth: 'serene', glass: 'none', fx: ['halo', 'glow', 'rays', 'float'] },
    { pose: 'F', brow: 'none', eye: 'red', mouth: 'slit', glass: 'none', fx: ['glitch'] },
  ];
  const t = T[step];
  const pose = D.poses[t.pose];
  stamp(pose.back, true);

  // ---- face (round 2): narrower jaw, closer-set smaller eyes with an upswept outer lash, half-rim glasses ----
  const face = (y, s) => s.split('').forEach((c, i) => { if (c !== '.') g[y][12 + i] = c; });
  face(12, 'HHsssssssssssssH');
  for (let y = 13; y <= 19; y++) face(y, 'Ssssssssssssssss');
  face(19, 'SssssssSssssssss');
  face(20, 'KSsssssssssssssK');
  face(21, 'GKsssssssssssssK');
  g[21][27] = 'H';
  // bangs cast a soft shadow on the forehead
  for (let x = 14; x <= 26; x++) if (g[11][x] === 'H' || g[11][x] === 'G') g[12][x] = 'S';
  // eyes: 5x5 cells, left eye at x13..17 (outer corner = x13), right eye mirrored at x22..26; rows 14..18
  const cell = (x0, rows, mirror) => rows.forEach((s, i) => s.split('').forEach((c, j) => { if (c !== '.') g[14 + i][mirror ? x0 + 4 - j : x0 + j] = c; }));
  const EYES = {
    open: ['L....', '.LLLL', '.iieW', '.IvvI', '.....'],
    happy: ['.....', '.....', '..LL.', '.L..L', '.....'],
    lidded: ['.....', '.....', 'LLLLL', '.iieI', '.....'],
    angry: ['.....', 'LL...', '.WLLL', '.WiIL', '.....'],
    shut: ['.....', '.....', 'LLL..', '...LL', '.....'],
    glare: ['.....', '.1111', '.1112', '.1121', '.....'],
    void: ['L....', '.LLLL', '.LL4L', '.LLLL', '.....'],
    closed: ['.....', '.....', '.....', '.L..L', '..LL.'],
    red: ['.....', '.....', '.4444', '..44.', '.....'],
  };
  const eyeL = t.eye === 'twitch' ? EYES.lidded : EYES[t.eye];
  const eyeR = t.eye === 'twitch' ? ['.....', '.....', '.....', 'LLLLL', '.....'] : EYES[t.eye];
  cell(13, eyeL, false); cell(22, eyeR, true);
  // brows: 5-wide cells over each eye, rows 12..13 (left inner end = x17)
  const BROWS = {
    soft: [['.....', '.EEE.'], ['.....', '.EEE.']],
    flat: [['.....', 'EEEE.'], ['.....', 'EEEE.']],
    quirk: [['.....', 'EEEE.'], ['.EEE.', 'E....']],
    worry: [['...EE', '.EE..'], ['...EE', '.EE..']],
    v: [['EE...', '..EEE'], ['EE...', '..EEE']],
    none: [['.....', '.....'], ['.....', '.....']],
  };
  const br = BROWS[t.brow];
  br[0].forEach((s, i) => s.split('').forEach((c, j) => { if (c !== '.') g[12 + i][13 + j] = c; }));
  br[1].forEach((s, i) => s.split('').forEach((c, j) => { if (c !== '.') g[12 + i][26 - j] = c; }));
  if (t.glass !== 'none') {
    // half-rim frames: lower rims, short sides, a thin bridge (the open top keeps the lash line clean)
    for (let x = 13; x <= 17; x++) g[18][x] = 'F';
    for (let x = 22; x <= 26; x++) g[18][x] = 'F';
    [12, 27].forEach((x) => { g[16][x] = 'F'; g[17][x] = 'F'; });
    [18, 21].forEach((x) => { g[16][x] = 'F'; g[17][x] = 'F'; });
    g[15][19] = 'F'; g[15][20] = 'F';
    if (t.glass === 'glint') { g[17][26] = '1'; g[16][25] = '1'; g[17][16] = '1'; }
    if (t.glass === 'cracked') { g[15][24] = '2'; g[16][25] = '2'; g[17][24] = '2'; g[16][15] = '2'; }
  }
  const MOUTH = {
    smile: ['......', '.M..M.', '..MM..'],
    grin: ['......', '.MMMM.', '..mm..'],
    open: ['..MM..', '.MmmM.', '..MM..'],
    smirk: ['......', '....M.', '.MMM..'],
    smirkwide: ['.....M', '....M.', '.MMM..'],
    strain: ['......', 'M.MM.M', '.M..M.'],
    frown: ['......', '..MM..', '.M..M.'],
    shout: ['..MM..', '.MmmM.', 'MmmmmM'], // yelling: narrow top, wide bottom (a U shape reads as laughing)
    grit: ['MMMMMM', 'MTTTTM', '.MMMM.'],
    thin: ['......', '......', '.MMMM.'],
    creep: ['......', 'M....M', '.MMMM.'],
    serene: ['......', '.M..M.', '..MM..'],
    slit: ['......', '.4444.', '......'],
  };
  if (t.mouth === 'teeth') {
    ['MMMMMMMMMM', 'MTTMTTMTTM', '.MMMMMMMM.'].forEach((s, i) => s.split('').forEach((c, j) => { if (c !== '.') g[19 + i][15 + j] = c; }));
  } else {
    MOUTH[t.mouth].forEach((s, i) => s.split('').forEach((c, j) => { if (c !== '.') g[19 + i][17 + j] = c; }));
  }
  if (t.blush === 1) { g[19][14] = 'b'; g[19][15] = 'b'; g[19][24] = 'b'; g[19][25] = 'b'; }
  if (t.blush === 2) { [[14, 19], [16, 19], [15, 18], [23, 19], [25, 19], [24, 18]].forEach(([x, y]) => (g[y][x] = 'b')); }
  if (t.shade) { for (let y = 11; y <= 21; y++) for (let x = 12; x <= 27; x++) if (g[y][x] === 's' || g[y][x] === 'S') g[y][x] = 'd'; }
  stamp(pose.front, false);

  // ---- palettes (Resurrect 64) ----
  const P = {
    H: '#323353', G: '#2e222f', J: '#4d65b4', j: '#484a77',
    g: '#2e222f', h: '#323353', l: '#484a77',
    s: '#fdcbb0', S: '#fca790', d: '#f68181', b: '#f68181', t: '#ffffff',
    L: '#2e222f', W: '#ffffff', i: '#323353', I: '#4d65b4', v: '#8fd3ff', e: '#ffffff',
    F: '#6b3e75', M: '#9e4539', m: '#cf657f', T: '#ffffff', E: '#45293f',
    C: '#ed8099', c: '#cf657f', X: '#fca790',
    B: '#ffffff', w: '#c7dcd0', u: '#9babb2',
    R: '#e83b3b', r: '#ae2334',
    Q: '#694f62', q: '#45293f', U: '#7f708a',
    P: '#3e3546', p: '#2e222f',
    Z: '#ffffff', z: '#9babb2',
    y: '#f9c22b', n: '#f79617', N: '#0b8a8f', O: '#0b5e65', A: '#c7dcd0', Y: '#ffffff',
    1: '#ffffff', 2: '#8fd3ff', 4: '#ffffff',
  };
  const OUT = {
    hair: ['#2e222f', '#2e222f', '#2e222f'], back: ['#2e222f', '#2e222f', '#2e222f'],
    skin: ['#753c54', '#9e4539', '#cf657f'], cardi: ['#753c54', '#a24b6f', '#a24b6f'],
    blouse: ['#625565', '#9babb2', '#9babb2'], ribbon: ['#6e2727', '#6e2727', '#6e2727'],
    skirt: ['#2e222f', '#45293f', '#2e222f'], legs: ['#2e222f', '#2e222f', '#2e222f'],
    shoes: ['#625565', '#9babb2', '#625565'], book: ['#313638', '#165a4c', '#165a4c'],
    pin: ['#9e4539', '#cd683d', '#cd683d'],
  };
  const gold = ['#cd683d', '#e6904e', '#e6904e'];
  const FORM = {
    kind: {},
    smug: { C: '#905ea9', c: '#6b3e75', X: '#a884f3', i: '#45293f', I: '#905ea9', v: '#eaaded', R: '#f9c22b', r: '#f79617', _cardi: ['#45293f', '#6b3e75', '#6b3e75'] },
    angry: { C: '#b33831', c: '#6e2727', X: '#ea4f36', i: '#6e2727', I: '#e83b3b', v: '#f68181', E: '#2e222f', R: '#2e222f', r: '#2e222f', F: '#2e222f', _cardi: ['#2e222f', '#6e2727', '#6e2727'] },
    scary: { H: '#2e222f', G: '#2e222f', J: '#3e3546', j: '#3e3546', s: '#c7dcd0', S: '#9babb2', d: '#7f708a', C: '#3e3546', c: '#2e222f', X: '#625565', B: '#9babb2', w: '#7f708a', R: '#6e2727', r: '#45293f', M: '#2e222f', m: '#6e2727', T: '#c7dcd0', F: '#625565', 1: '#ffffff', 2: '#c7dcd0', 4: '#e83b3b', Q: '#3e3546', q: '#2e222f', U: '#625565', P: '#2e222f', p: '#2e222f', Z: '#7f708a', z: '#625565', y: '#694f62', n: '#45293f', _skin: ['#2e222f', '#625565', '#625565'], _cardi: ['#2e222f', '#2e222f', '#2e222f'] },
    ascended: { H: '#fbff86', G: '#f9c22b', J: '#ffffff', j: '#ffffff', g: '#f9c22b', h: '#fbb954', s: '#ffffff', S: '#fdcbb0', L: '#cd683d', E: '#e6904e', M: '#cd683d', C: '#ffffff', c: '#fbb954', X: '#ffffff', B: '#ffffff', w: '#fbff86', R: '#f9c22b', r: '#e6904e', Q: '#ffffff', q: '#fbb954', U: '#ffffff', P: '#fdcbb0', p: '#fca790', Z: '#ffffff', z: '#fbb954', y: '#ffffff', n: '#fbff86', _hair: gold, _back: gold, _skin: gold, _cardi: gold, _blouse: gold, _skirt: gold, _legs: gold, _shoes: gold, _ribbon: gold },
    void: {},
  };
  const f = FORM[form];
  Object.keys(f).forEach((key) => { if (key[0] === '_') OUT[key.slice(1)] = f[key]; else P[key] = f[key]; });

  const MAT = {};
  const grp = (s, m) => s.split('').forEach((c) => (MAT[c] = m));
  grp('HGJj', 'hair'); grp('ghl', 'back'); grp('sSdbt', 'skin'); grp('CcX', 'cardi'); grp('Bwu', 'blouse');
  grp('Rr', 'ribbon'); grp('QqU', 'skirt'); grp('Pp', 'legs'); grp('Zz', 'shoes'); grp('NOA', 'book'); grp('yn', 'pin');
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? g[y][x] : null);
  let out = Array.from({ length: H }, () => Array(W).fill(null));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = g[y][x];
    if (!c) continue;
    if (c !== 'K') { out[y][x] = P[c] || '#ff00ff'; continue; }
    const votes = {};
    for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const n = at(x + dx, y + dy);
      if (n && n !== 'K' && MAT[n]) votes[MAT[n]] = (votes[MAT[n]] || 0) + (dx === 0 || dy === 0 ? 2 : 1);
    }
    const mat = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || 'hair';
    const emptyR = !at(x + 1, y) || !at(x, y - 1);
    const emptyL = !at(x - 1, y) || !at(x, y + 1);
    const o = OUT[mat];
    out[y][x] = emptyR && !emptyL ? o[1] : emptyL ? o[0] : o[2];
  }

  // ---- rim light: the window is behind her, so the sky's colour catches her right-hand edge and crown ----
  const RIM = {
    kind: { hair: '#e6904e', cloth: '#fbb954', skin: '#fbff86' },
    smug: { hair: '#cf657f', cloth: '#f68181', skin: '#fca790' },
    angry: { hair: '#b33831', cloth: '#ea4f36', skin: '#f57d4a' },
    scary: { hair: '#4d65b4', cloth: '#4d9be6', skin: '#8fd3ff' },
  }[form];
  if (RIM) {
    const isOut = (x, y) => { const c = at(x, y); return !c || (c === 'K' && !at(x + 1, y)) || (c === 'K' && !at(x, y - 1)); };
    const kind = (c) => { const m = MAT[c]; return m === 'hair' || m === 'back' ? 'hair' : m === 'skin' ? 'skin' : m ? 'cloth' : null; };
    for (let y = 3; y < 30; y++) for (let x = 0; x < W; x++) {
      const c = g[y][x];
      if (!c || c === 'K') continue;
      const k2 = kind(c); if (!k2) continue;
      const right = at(x + 1, y) === 'K' && isOut(x + 2, y) && !at(x + 2, y) && (k2 !== 'hair' || y < 12);
      const crown = y < 9 && x >= 18 && at(x, y - 1) === 'K' && !at(x, y - 2);
      if (right || crown) out[y][x] = RIM[k2];
    }
  }

  if (form === 'void') {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!out[y][x]) continue;
      out[y][x] = g[y][x] === '4' ? '#e83b3b' : '#09060a';
    }
    // no feet: below the hem she runs down into a pool (a few drips, each thinning to a bead)
    for (let y = 54; y < H; y++) for (let x = 0; x < W; x++) out[y][x] = null;
    const K0 = '#09060a';
    [[12, 5], [16, 8], [21, 3], [25, 6]].forEach(([x, len]) => {
      for (let i = 0; i < len; i++) { out[54 + i][x] = K0; if (i < len - 3) out[54 + i][x + 1] = K0; }
      out[54 + len][x] = K0; out[54 + len][x + 1] = K0;
    });
    for (let x = 11; x <= 29; x++) out[54][x] = K0;
    [[9, 30, 63], [12, 27, 62]].forEach(([a0, b0, y]) => { for (let x = a0; x <= b0; x++) out[y][x] = K0; });
    // her hair loosens into ink that drifts outward and down, two pixels thick, tapering to a point
    const ink = (pts) => pts.forEach(([x, y, w]) => { for (let i = 0; i < w; i++) if (x + i >= 0 && x + i < W && y < H) out[y][x + i] = K0; });
    const strand = (x0, y0, dir, n, sway) => { const p = []; for (let i = 0; i < n; i++) { const t = i / n; const x = x0 + dir * Math.round(Math.sin(t * Math.PI * 0.9) * sway + t * 3); p.push([dir > 0 ? x : x - (t < 0.7 ? 1 : 0), y0 + i, t < 0.7 ? 2 : 1]); } ink(p); };
    strand(5, 22, -1, 20, 4); strand(6, 36, -1, 14, 3); strand(33, 22, 1, 22, 4); strand(33, 37, 1, 15, 3);
    // a red ember edge on the window side, and a faint glow around the eyes
    for (let y = 3; y < 22; y++) for (let x = W - 1; x >= 0; x--) if (out[y][x]) { out[y][x] = '#6e2727'; break; }
    for (let y = 13; y < 20; y++) for (let x = 12; x < 28; x++) if (g[y][x] !== '4' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy] && g[y + dy][x + dx] === '4')) out[y][x] = '#45293f';
  }

  // ---- effects (final colours) ----
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) out[y][x] = c; };
  const sprite = (x0, y0, rows, legend) => rows.forEach((r, y) => r.split('').forEach((c, x) => { if (legend[c]) put(x0 + x, y0 + y, legend[c]); }));
  const fx = t.fx || [];
  if (fx.includes('glow')) {
    const src = out.map((r) => r.slice());
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (src[y][x]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => src[y + dy] && src[y + dy][x + dx])) out[y][x] = '#fbff86';
    }
  }
  if (fx.includes('heart')) sprite(31, 2, ['.X.X.', 'XoXXX', 'XXXXX', '.XXX.', '..X..'], { X: '#e83b3b', o: '#f68181' });
  if (fx.includes('sparkle')) [[5, 9], [33, 6], [35, 18], [3, 20]].forEach(([x, y], i) => sprite(x - 1, y - 1, i % 2 ? ['.o.', 'oXo', '.o.'] : ['..', '.X'], { X: '#ffffff', o: '#fbff86' }));
  if (fx.includes('sweat')) sprite(30, 8, ['.o', 'oO', 'OO', 'Oo'], { o: '#ffffff', O: '#8fd3ff' });
  if (fx.includes('twitch')) sprite(29, 12, ['X.X', '.X.', '...', 'X.X'], { X: '#2e222f' });
  if (fx.includes('vein')) sprite(28, 3, ['.X.X.', 'XX.XX', '.....', 'XX.XX', '.X.X.'], { X: '#e83b3b' });
  if (fx.includes('steam')) {
    sprite(2, 5, ['.oo..', 'oOOo.', 'oOOOo', '.oOo.', '..o..'], { o: '#c7dcd0', O: '#ffffff' });
    sprite(33, 9, ['..oo.', '.oOOo', 'oOOo.', '.oo..'], { o: '#c7dcd0', O: '#ffffff' });
  }
  if (fx.includes('shards')) [[35, 33], [37, 36], [34, 43], [36, 41], [38, 39]].forEach(([x, y], i) => { put(x, y, '#ffffff'); if (i % 2) put(x + 1, y, '#c7dcd0'); });
  if (fx.includes('tendrils')) {
    const tc = '#2e222f';
    [[5, 30, -1], [4, 26, -1], [34, 30, 1], [35, 25, 1]].forEach(([x, y, d]) => { for (let i = 0; i < 7; i++) put(x + d * Math.round(Math.sin(i * 0.9) * 1.5), y + i, tc); });
    [[11, 2], [16, 1], [24, 1], [29, 2]].forEach(([x, y]) => { put(x, y, tc); put(x + 1, y + 1, tc); put(x, y + 2, tc); });
  }
  if (fx.includes('rays')) [[3, 6], [36, 4], [2, 30], [37, 28], [6, 50], [34, 52]].forEach(([x, y], i) => sprite(x - 1, y - 1, ['.o.', 'oXo', '.o.'], { X: '#ffffff', o: i % 2 ? '#fbff86' : '#fbb954' }));
  if (fx.includes('float')) {
    out = out.slice(3).concat([Array(W).fill(null), Array(W).fill(null), Array(W).fill(null)]);
    for (let x = 15; x <= 24; x++) put(x, 63, 'rgba(46,34,47,0.35)');
    [[12, 60], [27, 61], [20, 62], [16, 62], [24, 62]].forEach(([x, y]) => put(x, y, '#fbff86'));
  }
  if (fx.includes('halo')) sprite(13, 0, ['..XXXXXXXXXX..', 'XX..........XX', '..oooooooooo..'], { X: '#fbff86', o: '#f9c22b' });
  if (fx.includes('glitch')) {
    const rowsG = frame ? [[10, 3], [27, -2], [41, 2], [55, -3]] : [[16, -2], [33, 3], [46, -1], [58, 2]];
    rowsG.forEach(([y, dx]) => { const r = out[y].slice(); for (let x = 0; x < W; x++) out[y][x] = r[x - dx] || null; });
    [[3, 12], [36, 40], [5, 48], [33, 8], [30, 58]].forEach(([x, y], i) => put(x + (frame ? 1 : 0), y, i % 2 ? '#e83b3b' : '#6e2727'));
  }

  // ---- idle frame ----
  if (frame === 1) {
    const blank = () => Array(W).fill(null);
    if (form === 'angry') out = out.map((r) => [null].concat(r.slice(0, W - 1)));
    else if (form === 'ascended') out = out.slice(1).concat([blank()]);
    else if (form !== 'void') {
      const top = out.slice(0, 43);
      const keep = out.slice(43);
      const merged = top[42].map((c, x) => c || keep[0][x]);
      out = [blank()].concat(top.slice(0, 42)).concat([merged]).concat(keep.slice(1));
    }
  }
  return { grid: out, form, k };
}
