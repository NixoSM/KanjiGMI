export function scene(step, pct) {
  // returns { back: [{x,y,w,h,c}], front: [...], sx, sy } in logical pixels (240 x 150)
  const W = 240, H = 150;
  step = Math.max(0, Math.min(19, step | 0));
  const form = step < 4 ? 'kind' : step < 8 ? 'smug' : step < 12 ? 'angry' : step < 16 ? 'scary' : step < 19 ? 'ascended' : 'void';
  const k = step < 16 ? step % 4 : step < 19 ? step - 16 : 0;
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const toHex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
  const B = Array.from({ length: H }, () => Array(W).fill('#000000'));
  const F = Array.from({ length: H }, () => Array(W).fill(null));
  let L = B;
  const px = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) L[y][x] = c; };
  const rect = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px(i, j, c); };
  const dith = (x, y, w, h, c1, c2, mode) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const on = mode === 2 ? ((i + j) % 2 === 0) : mode === 4 ? (i % 2 === 0 && j % 2 === 0) : ((i + 2 * j) % 4 === 0); px(i, j, on ? c2 : c1); } };
  const get = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? L[y][x] : null);
  const tint = (x, y, c, t) => { const o = get(x, y); if (o) px(x, y, mix(o, c, t)); };

  // ---- mood per form ----
  const MOOD = {
    kind: { sky: ['#8fd3ff', '#c7dcd0', '#fbff86', '#fbb954'], light: '#fbff86', la: 0.22, amb: null, aa: 0 },
    smug: { sky: ['#484a77', '#a884f3', '#f68181', '#f79617'], light: '#f79617', la: 0.22, amb: '#45293f', aa: 0.1 },
    angry: { sky: ['#6e2727', '#b33831', '#ea4f36', '#fb6b1d'], light: '#ea4f36', la: 0.26, amb: '#6e2727', aa: 0.2 },
    scary: { sky: ['#2e222f', '#323353', '#323353', '#484a77'], light: '#8fd3ff', la: 0.12, amb: '#2e222f', aa: 0.62 },
    ascended: { sky: ['#ffffff', '#8ff8e2', '#8fd3ff', '#4d9be6'], light: '#ffffff', la: 0.3, amb: null, aa: 0 },
    void: { sky: ['#09060a', '#09060a', '#2e222f', '#45293f'], light: '#e83b3b', la: 0.0, amb: '#09060a', aa: 0.86 },
  };
  const m = MOOD[form];

  // ---- wall ----
  const WALL = '#c7dcd0', WALL2 = '#b2ba90', WALLD = '#92a984';
  rect(0, 0, W, 100, WALL);
  rect(0, 0, W, 3, '#9babb2'); rect(0, 3, W, 1, '#7f708a');
  for (let x = 47; x < W; x += 48) rect(x, 4, 1, 84, WALL2);
  // wainscot
  rect(0, 87, W, 1, '#ab947a'); rect(0, 88, W, 11, '#966c6c');
  for (let x = 29; x < W; x += 40) rect(x, 88, 1, 11, '#7a3045');
  rect(0, 98, W, 1, '#7a3045');
  rect(0, 88, W, 1, '#ab947a');
  rect(0, 99, W, 3, '#45293f');

  // ---- speaker + clock ----
  rect(14, 5, 9, 7, '#ab947a'); rect(14, 11, 9, 1, '#966c6c');
  for (let j = 6; j < 11; j += 2) for (let i = 15; i < 22; i += 2) px(i, j, '#694f62');
  const cx = 87, cy = 8;
  const CLOCK = ['....KKKKK....', '..KKwwwwwKK..', '.KwwwwwwwwwK.', '.Kwwwwwwwwwd.', 'KwwwwwwwwwwwK', 'KwwwwwwwwwwwK', 'KwwwwwwwwwwwK', 'KwwwwwwwwwwwK', 'KwwwwwwwwwwwK', '.Kwwwwwwwwwd.', '.KwwwwwwwwdK.', '..KKwwwwddKK..', '....KKKKK....'];
  CLOCK.forEach((r, j) => r.split('').forEach((c, i) => { if (c !== '.') px(cx - 6 + i, cy - 6 + j, c === 'K' ? '#3e3546' : c === 'd' ? '#c7dcd0' : '#ffffff'); }));
  [[0, -4], [4, 0], [0, 4], [-4, 0]].forEach(([i, j]) => px(cx + i, cy + j, '#7f708a'));
  for (let j = 0; j > -4; j--) px(cx, cy + j, '#2e222f');
  px(cx + 1, cy, '#2e222f'); px(cx + 2, cy + 1, '#2e222f'); px(cx + 1, cy + 3, '#b33831'); px(cx, cy + 2, '#b33831');
  rect(cx - 1, cy + 7, 3, 1, '#9babb2');

  // ---- blackboard ----
  rect(8, 14, 158, 73, '#9e4539'); rect(8, 14, 158, 1, '#cd683d'); rect(8, 14, 1, 73, '#cd683d');
  rect(165, 14, 1, 73, '#6e2727'); rect(8, 86, 158, 1, '#6e2727');
  rect(10, 16, 154, 67, '#6e2727');
  const BOARD = '#165a4c';
  rect(11, 17, 152, 65, BOARD);
  // chalk-dust haze from old erasing: lighter, sparse, kept clear of where text is written
  const haze = (x0, y0, w, h, th) => { for (let i = 0; i < w; i++) { const t = i / (w - 1); const yc = y0 - Math.sin(t * Math.PI) * h; for (let j = -th; j <= th; j++) { const X = x0 + i, Y = Math.round(yc + j); const core = Math.abs(j) < th - 1 && i > 3 && i < w - 4; const on = core ? ((X + 2 * Y) % 4 === 0) : ((X * 3 + Y * 5) % 8 === 0); if (on && X > 11 && X < 145 && Y > 17 && Y < 82) px(X, Y, '#547e64'); } } };
  haze(14, 79, 40, 5, 3); haze(102, 80, 40, 4, 2); haze(120, 36, 22, 3, 2);
  // dust settled along the bottom edge, above the tray
  for (let i = 12; i < 162; i++) { if ((i * 7) % 5 === 0) px(i, 81, '#547e64'); else if ((i * 11) % 13 === 0) px(i, 80, '#374e4a'); }
  // date / duty column divider (right edge of board, chalk line)
  for (let j = 20; j < 79; j++) if (j % 5 !== 0) px(146, j, '#547e64');
  // tray + chalk + eraser
  rect(6, 86, 162, 3, '#cd683d'); rect(6, 88, 162, 1, '#7a3045'); rect(6, 89, 162, 1, '#694f62');
  rect(30, 85, 5, 1, '#ffffff'); rect(37, 85, 3, 1, '#f9c22b'); rect(120, 85, 4, 1, '#e83b3b'); rect(126, 85, 4, 1, '#ffffff');
  rect(138, 83, 11, 3, '#4d65b4'); rect(138, 85, 11, 1, '#c7dcd0'); rect(139, 83, 9, 1, '#4d9be6');
  for (let i = 8; i < 166; i += 3) px(i, 89, '#966c6c');

  // ---- window (behind Sensei) ----
  const wx = 176, wy = 6, ww = 56, wh = 80;
  rect(wx - 2, wy - 2, ww + 4, wh + 4, '#7f708a');
  rect(wx - 1, wy - 1, ww + 2, wh + 2, '#c7dcd0');
  const sky = m.sky;
  const bandH = Math.ceil(wh / 4);
  for (let b = 0; b < 4; b++) rect(wx, wy + b * bandH, ww, bandH, sky[b]);
  for (let b = 0; b < 3; b++) dith(wx, wy + (b + 1) * bandH - 3, ww, 3, sky[b], sky[b + 1], 2);
  // sky details
  if (form === 'kind' || form === 'smug') {
    const cl = form === 'kind' ? '#ffffff' : '#f68181';
    rect(wx + 6, wy + 12, 14, 3, cl); rect(wx + 9, wy + 10, 7, 2, cl); rect(wx + 34, wy + 26, 16, 2, cl); rect(wx + 38, wy + 24, 8, 2, cl);
  }
  const streak = (x, y, w, top, under) => { rect(x, y, w, 1, top); rect(x + 2, y + 1, w - 5, 1, under); rect(x + 5, y + 2, w - 12 > 0 ? w - 12 : 1, 1, under); };
  if (form === 'smug') { streak(wx + 2, wy + 50, 24, '#f68181', '#a884f3'); streak(wx + 30, wy + 58, 22, '#fca790', '#cf657f'); }
  if (form === 'angry') { streak(wx + 6, wy + 9, 26, '#b33831', '#7a3045'); streak(wx + 30, wy + 15, 22, '#ae2334', '#7a3045'); streak(wx - 2, wy + 44, 30, '#f57d4a', '#ae2334'); streak(wx + 26, wy + 52, 30, '#fb6b1d', '#ae2334'); streak(wx + 4, wy + 63, 22, '#f79617', '#b33831'); }
  // city silhouette on the horizon
  const city = form === 'void' ? '#09060a' : form === 'scary' ? '#2e222f' : form === 'ascended' ? '#fbb954' : mix(sky[3], '#2e222f', 0.55);
  [[0, 8, 6], [6, 5, 4], [10, 11, 5], [15, 7, 6], [21, 4, 7], [28, 9, 5], [33, 13, 6], [39, 6, 5], [44, 10, 6], [50, 5, 6]].forEach(([x, h, w]) => rect(wx + x, wy + wh - h, w, h, city));
  if (form === 'scary') {
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const d = i * i + j * j; if (d <= 25) px(wx + 42 + i, wy + 14 + j, d > 16 ? '#9babb2' : '#c7dcd0'); }
    px(wx + 40, wy + 13, '#9babb2'); px(wx + 44, wy + 16, '#9babb2');
    [[6, 6], [20, 18], [30, 8], [12, 30], [50, 34], [26, 40]].forEach(([i, j]) => px(wx + i, wy + j, '#c7dcd0'));
  }
  if (form === 'void') {
    for (let j = -7; j <= 7; j++) for (let i = -10; i <= 10; i++) { const e = (i * i) / 100 + (j * j) / 49; if (e <= 1) px(wx + 28 + i, wy + 30 + j, e > 0.55 ? '#6e2727' : '#e83b3b'); }
    for (let j = -6; j <= 6; j++) px(wx + 28, wy + 30 + j, '#09060a');
    for (let j = -3; j <= 3; j++) { px(wx + 27, wy + 30 + j, '#09060a'); px(wx + 29, wy + 30 + j, '#09060a'); }
  }
  if (form === 'ascended') {
    // god rays: dithered white beams slanting the same way as the light in the room
    [[wx + 30, 6], [wx + 46, 4], [wx + 60, 7]].forEach(([x0, bw]) => { for (let j = 0; j < wh; j++) { const xs = Math.round(x0 - j * 0.62); for (let i = 0; i < bw; i++) { const X = xs + i; if (X < wx || X >= wx + ww) continue; const edge = i === 0 || i === bw - 1; if (edge ? (X + 2 * j) % 4 === 0 : (X + j) % 2 === 0) px(X, wy + j, '#ffffff'); } } });
  }
  // transom bar + sill + glass glint
  rect(wx, wy + 22, ww, 2, '#c7dcd0'); rect(wx, wy + 24, ww, 1, '#9babb2');
  for (let i = 0; i < 9; i++) { px(wx + 4 + i, wy + 40 - i, mix(get(wx + 4 + i, wy + 40 - i), '#ffffff', 0.5)); px(wx + 6 + i, wy + 41 - i, mix(get(wx + 6 + i, wy + 41 - i), '#ffffff', 0.35)); }
  rect(wx - 4, wy + wh + 1, ww + 8, 3, '#ffffff'); rect(wx - 4, wy + wh + 3, ww + 8, 1, '#9babb2');
  // curtains (tied back)
  const cur = (x0, dir) => {
    for (let j = 3; j < 92; j++) {
      const tie = j > 48 && j < 54;
      const wd = tie ? 4 : j < 48 ? 7 - Math.floor((j - 3) / 16) : 5 + Math.floor((j - 54) / 12);
      for (let i = 0; i < wd; i++) {
        const X = dir > 0 ? x0 + i : x0 - i;
        const fold = (i + (j < 48 ? 0 : 1)) % 3 === 0;
        px(X, j, tie ? '#ae2334' : fold ? '#966c6c' : '#ab947a');
      }
      px(dir > 0 ? x0 + wd : x0 - wd, j, '#694f62');
    }
  };
  rect(166, 2, 74, 2, '#7f708a');
  cur(168, 1); cur(239, -1);

  // ---- platform + floor ----
  rect(0, 102, W, 6, '#cd683d'); rect(0, 102, W, 1, '#e6904e');
  for (let x = 18; x < W; x += 36) rect(x, 102, 1, 6, '#9e4539');
  rect(0, 108, W, 5, '#9e4539'); rect(0, 108, W, 1, '#7a3045'); rect(0, 113, W, 1, '#45293f');
  const seams = [114, 118, 123, 129, 136, 144];
  rect(0, 114, W, 36, '#9e4539');
  seams.forEach((y, i) => { rect(0, y, W, 1, '#7a3045'); const step2 = 30 + i * 8; for (let x = (i * 17) % step2; x < W; x += step2) rect(x, y + 1, 1, (seams[i + 1] || 150) - y - 1, '#7a3045'); });
  dith(0, 114, W, 3, '#7a3045', '#9e4539', 2);

  // ---- sunlight: floor patch + shafts (from the window toward the viewer) ----
  if (m.la > 0) {
    const L0 = m.light;
    for (let y = 102; y < H; y++) {
      const t = (y - 102) / 48;
      const x0 = Math.round(wx + 2 - t * 60), x1 = Math.round(wx + ww - 2 - t * 34);
      for (let x = x0; x <= x1; x++) {
        const edge = x === x0 || x === x1;
        if (edge && (x + y) % 2) continue;
        tint(x, y, L0, m.la * (edge ? 0.6 : 1));
      }
    }
    // shafts in the air
    [[wx + 6, 7], [wx + 22, 5], [wx + 38, 9]].forEach(([sx, sw]) => {
      for (let y = wy + 30; y < 102; y++) {
        const off = Math.round((y - wy - 30) * 0.62);
        for (let i = 0; i < sw; i++) { const X = sx - off + i; if (X >= wx && X < wx + ww && y < wy + wh) continue; if (get(X, y)) tint(X, y, L0, m.la * 0.45 * (i === 0 || i === sw - 1 ? 0.5 : 1)); }
      }
    });
  }
  // dust motes in the light
  if (form === 'kind' || form === 'smug' || form === 'ascended') [[150, 70], [160, 50], [141, 90], [130, 78], [166, 96], [120, 100], [158, 30]].forEach(([x, y]) => px(x, y, '#ffffff'));

  // ---- Sensei's long shadow toward the viewer ----
  const sx = 186, sy = 42; // sprite top-left in logical px
  if (form !== 'void') {
    for (let y = 106; y < 132; y++) {
      const t = (y - 106) / 26;
      const cxs = sx + 20 - t * 26, hw = 6 + t * 3;
      for (let x = Math.round(cxs - hw); x <= Math.round(cxs + hw); x++) tint(x, y, '#2e222f', form === 'scary' ? 0.55 : 0.32);
    }
  }
  for (let x = sx + 12; x < sx + 29; x++) tint(x, 105, '#2e222f', 0.4);

  // ---- ambient mood ----
  if (m.amb) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inWin = x >= wx && x < wx + ww && y >= wy && y < wy + wh;
    tint(x, y, m.amb, inWin ? m.aa * 0.25 : m.aa);
  }
  if (form === 'scary') {
    // moonlight patch stays cool on the floor
    for (let y = 102; y < H; y++) { const t = (y - 102) / 48; const x0 = Math.round(wx + 6 - t * 60), x1 = Math.round(wx + ww - 6 - t * 34); for (let x = x0; x <= x1; x++) tint(x, y, '#484a77', 0.22); }
  }
  if (form === 'void') {
    [[12, 30, 60], [140, 44, 50], [40, 96, 90], [170, 120, 40], [0, 70, 30], [100, 20, 46]].forEach(([x, y, w], i) => rect(x, y, w, 1, i % 2 ? '#6e2727' : '#2e222f'));
    for (let i = 0; i < 90; i++) { const x = (i * 73) % W, y = (i * 41) % H; px(x, y, i % 3 ? '#2e222f' : '#6e2727'); }
  }

  // ---- FRONT layer: classmates (backs, in shadow) + your desk ----
  L = F;
  const raise = Math.round((pct == null ? 41 : pct) / 100 * 4);
  const BOY = [
    '..........KKKKKK..........',
    '........KKHHHHHHKK........',
    '.......KHHHHHHHHHHK.......',
    '......KHHHHHHHHHHHHK......',
    '......KHHHHHHHHHHHHK......',
    '.....KHHHHHHHHHHHHHHK.....',
    '.....KHHHHHHHHHHHHHHK.....',
    '.....KGHHHHHHHHHHHHGK.....',
    '.....KGHHHHHHHHHHHHGK.....',
    '.....KGGHHHHHHHHHHGGK.....',
    '......KGGHHHHHHHHGGK......',
    '.....KsKGGGHHHHGGGKsK.....',
    '......KKKGGGGGGGGKKK......',
    '........KccccccccK........',
    '.....KKKKUUUUUUUUKKKK.....',
    '...KKUUUUUUUUUUUUUUUUKK...',
    '..KUUUUUUUUUUUUUUUUUUUUK..',
    '.KUUUUUUUUUUUUUUUUUUUUUUK.',
    'KUUUUUUUUUUUUUUUUUUUUUUUUK',
  ];
  const GIRL = [
    '..........KKKKKK..........',
    '........KKHHHHHHKK........',
    '.......KHHHHHHHHHHK.......',
    '......KHHHHHHHHHHHHK......',
    '.....KHHHHHHHHHHHHHHK.....',
    '.....KHHHHHHHHHHHHHHK.....',
    '....KHHHHHHHHHHHHHHHHK....',
    '....KHHHHHHHHHHHHHHHHK....',
    '....KGHHHHHHHHHHHHHHGK....',
    '....KGHHHHHHHHHHHHHHGK....',
    '....KGGHHHHHHHHHHHHGGK....',
    '.....KGGHHHHHHHHHHGGK.....',
    '......KKGGHHHHHHGGKK......',
    '........KKKRRRRKKK........',
    '...KKKKNNNKHHHHKNNNKKKK...',
    '..KUNNNNNNKHHHHKNNNNNNUK..',
    '.KUUNWWWWWKHHHHKWWWWWNUUK.',
    'KUUUNWNNNNKHHHHKNNNNWNUUUK',
    'KUUUNWNNNNKGHHGKNNNNWNUUUK',
    'KUUUNWNNNNNKGGKNNNNNWNUUUK',
    'KUUUNWNNNNNNKKNNNNNNWNUUUK',
    'KUUUNWWWWWWWWWWWWWWWWNUUUK',
    'KUUUNNNNNNNNNNNNNNNNNNUUUK',
    'KUUUUUUUUUUUUUUUUUUUUUUUUK',
  ];
  // a raised hand: back of the hand toward us, thumb inward, lit on the window side
  const ARM = [
    '..K.K.K...',
    '.KhKhKhK..',
    '.KhKhKhKK.',
    '.KhhhhhlK.',
    'KhKhhhhlK.',
    'KhhKhhhlK.',
    '.KhhhhlK..',
    '..KhhhlK..',
    '..KccCCK..',
    '..KccCCK..',
  ];
  const kid = (x0, y0, girl, up, flip, hairC, uniC) => {
    const rim = form === 'void' ? '#6e2727' : form === 'scary' ? '#484a77' : mix(m.light, '#2e222f', 0.2);
    const PAL = { K: '#09060a', H: hairC, G: mix(hairC, '#09060a', 0.5), s: '#694f62', S: '#45293f', U: uniC, N: '#323353', W: '#9babb2', R: '#b33831', c: mix(uniC, rim, 0.25) };
    const spr = girl ? GIRL : BOY;
    if (up) {
      const skin = '#966c6c';
      const AP = { K: '#09060a', h: skin, d: '#694f62', l: mix(skin, rim, 0.55), c: girl ? '#323353' : uniC, C: girl ? '#9babb2' : mix(uniC, rim, 0.4), u: uniC, L: mix(uniC, rim, 0.45) };
      const top = y0 - 12, bot = y0 + 16, len = bot - top;
      for (let r = 0; r < len; r++) {
        const row = r < ARM.length ? ARM[r] : '..KuuuuLK.';
        const lean = Math.floor((len - 1 - r) / 11);
        row.split('').forEach((ch, c) => { if (ch === '.') return; const X = flip ? x0 + 10 - lean - c : x0 + 15 + lean + c; px(X, top + r, AP[ch]); });
      }
    }
    spr.forEach((r, j) => r.split('').forEach((c, i) => { if (c === '.') return; px(x0 + i, y0 + j, PAL[c]); }));
    for (let y = y0 + spr.length; y < H; y++) { px(x0, y, '#09060a'); px(x0 + 25, y, '#09060a'); for (let i = 1; i < 25; i++) px(x0 + i, y, uniC); }
    // rim light along the top of the hair (inside the outline)
    for (let i = 12; i < 26; i++) { for (let j = 0; j < 12; j++) { const c = spr[j][i]; if (c === 'H' || c === 'G') { px(x0 + i, y0 + j, i > 15 ? rim : mix(hairC, rim, 0.5)); break; } } }
    for (let j = 2; j < 11; j++) { for (let i = 25; i > 12; i--) { const c = spr[j][i]; if (c === 'H' || c === 'G') { px(x0 + i, y0 + j, rim); break; } } }
    [[15, 3], [17, 4], [16, 5]].forEach(([i, j]) => px(x0 + i, y0 + j, mix(hairC, rim, 0.3)));
  };
  // girls wear the summer sailor uniform (pale body, navy collar), boys the black gakuran
  const KIDS = [[36, 127, 0, 0, '#3e3546', '#2e222f'], [178, 127, 0, 1, '#45293f', '#2e222f'], [2, 122, 1, 0, '#2e222f', '#7f708a'], [212, 122, 1, 1, '#694f62', '#7f708a']];
  KIDS.forEach(([x, y, girl, flip, hc, uc], i) => kid(x, y, girl, i < raise, flip, hc, uc));
  // your desk
  rect(63, 120, 115, 30, '#cd683d'); rect(63, 120, 115, 1, '#fbb954'); rect(63, 121, 115, 1, '#e6904e');
  [[126, 66, 3], [133, 172, 4], [140, 64, 4], [146, 171, 5]].forEach(([y, x, w]) => rect(x, y, w, 1, '#e6904e'));
  rect(62, 120, 1, 30, '#7a3045'); rect(178, 120, 1, 30, '#7a3045');
  for (let y = 144; y < 150; y++) rect(63, y, 115, 1, y < 147 ? '#b33831' : '#9e4539');
  [[129, 95, 22], [137, 110, 30], [131, 150, 14], [142, 70, 18]].forEach(([y, x, w]) => { rect(x, y, w, 1, '#e6904e'); });
  // open notebook, the far edge narrower than the near one
  for (let j = 0; j < 14; j++) {
    const y = 124 + j, inset = Math.round((13 - j) * 0.25), x0 = 92 + inset, x1 = 130 - inset, mid = 111;
    for (let x = x0; x <= x1; x++) px(x, y, x === mid ? '#9babb2' : (j % 3 === 2 && x > x0 + 1 && x < x1 - 1 && x !== mid - 1 && x !== mid + 1) ? '#8fd3ff' : (x > mid ? '#ffffff' : '#c7dcd0'));
    px(x0 - 1, y, '#7a3045'); px(x1 + 1, y, '#9e4539');
  }
  rect(92, 138, 39, 1, '#7a3045');
  [[95, 127, 8], [97, 130, 6], [114, 127, 10], [114, 133, 5]].forEach(([x, y, w]) => rect(x, y, w, 1, '#7f708a'));
  // pencil + eraser on the desk
  rect(142, 121, 12, 1, '#f9c22b'); rect(142, 122, 12, 1, '#f79617'); px(154, 121, '#fdcbb0'); px(154, 122, '#fdcbb0'); px(155, 121, '#3e3546'); rect(140, 121, 2, 2, '#ed8099');
  rect(80, 121, 7, 2, '#ffffff'); rect(80, 121, 7, 1, '#4d9be6'); rect(80, 123, 7, 1, '#9babb2');
  if (m.amb) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (F[y][x]) F[y][x] = mix(F[y][x], m.amb, m.aa * 0.85);

  // ---- run-length + vertical merge ----
  const pack = (G, skipNull) => {
    const out = []; let active = {};
    for (let y = 0; y < H; y++) {
      const next = {};
      let x = 0;
      while (x < W) {
        const c = G[y][x];
        let e = x + 1;
        while (e < W && G[y][e] === c) e++;
        if (!(skipNull && !c)) {
          const key = x + ',' + (e - x) + ',' + c;
          if (active[key]) { active[key].h++; next[key] = active[key]; }
          else { const r = { x, y, w: e - x, h: 1, c }; out.push(r); next[key] = r; }
        }
        x = e;
      }
      active = next;
    }
    return out;
  };
  return { back: pack(B, false), front: pack(F, true), sx, sy, form, k };
}
