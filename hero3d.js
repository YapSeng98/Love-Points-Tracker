/* hero3d.js — CS, YY and the pets in 3D, shared by 烟花炸弹 / 卡丁车 (kartbomb.html) and 一起回家 (coop.js), so the
   two of you look the same in every game and there is one copy of the drawing (2026-11-29). Loaded before either; each
   keeps its old flat drawing as the fallback when this file is missing. Every function takes the screen's sharpness
   from its caller (o.dpr / dpr): nothing here reads a page's globals. */
(() => {
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sizeStep = (v) => Math.pow(1.12, Math.round(Math.log(Math.max(4, v)) / Math.log(1.12)));
/* ══════════════ the two of you in the maze, in 3D (2026-11-29) ══════════════
   「make it more 3D and real, not the character like 2D when move around」: in the maze CS and YY were one flat,
   front-facing picture, mirrored left and right. Now each is a handful of rounded solids — body, feet, arms, ears — in
   its own space (x to its right, y up from the ground, z out of its front), turned to face the way it walks (yaw: the
   face coming down the screen, the back going up, a profile going across, and every angle in between while it turns),
   seen from a little above (HERO_PITCH), and lit by the maze's sun, up on the right: a soft highlight there, a glint, the
   far side in shade, light bounced up from the ground along the bottom. The eyes, the mouth, the blush and YY's heart are
   painted ON the body: they slide round it as it turns and go behind it. Walking, the feet step and lift, the arms swing
   against them, the body bobs and leans in, and the ears follow a beat late.
   A pose is drawn into a small canvas of its own (heroDraw) and put down like any picture. */
const HERO_PITCH = 0.34, HPC = Math.cos(HERO_PITCH), HPS = Math.sin(HERO_PITCH);
const HERO = {   // [lit, base, shade]
  cs: { body: ['#FFFFFF', '#F8F1E6', '#BFAE95'], foot: ['#FFFFFF', '#EFE6D8', '#B5A386'], ear: ['#F2F7FF', '#CCDBF2', '#7F98C2'], arm: ['#FFFFFF', '#F4ECDF', '#BFAE95'],
    edge: 'rgba(150,128,104,.5)', earEdge: 'rgba(96,124,168,.55)', scarf: ['#CBE3FD', '#80B3EC', '#3C6CAE'], scarfEdge: 'rgba(48,88,150,.6)', bounce: 'rgba(190,225,180,.35)' },
  yy: { body: ['#FFF4F8', '#FFCDDC', '#D47E9F'], foot: ['#FFF0F5', '#FFC2D5', '#CF7896'], ear: ['#FFEEF4', '#FFB8CD', '#D27399'], arm: ['#FFF3F7', '#FFC6D8', '#D47E9F'],
    edge: 'rgba(190,96,132,.5)', earEdge: 'rgba(190,96,132,.55)', bow: ['#FFD8E6', '#FF8DB2', '#C64A7E'], bowEdge: 'rgba(170,50,100,.6)', bounce: 'rgba(255,225,235,.35)' },
};
const HERO_U = { w: 150, h: 140, ox: 75, oy: 128 };   // a pose's canvas in model units, and where the ground point sits in it
const HERO_CV = {};
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const turnTo = (a, b, k) => a + wrapA(b - a) * Math.min(1, k);
// one rounded solid, already projected: an ellipse lit from the upper right
function heroSolid(g, cx, cy, rx, ry, rot, col, edge, lw, glint) {
  const R = Math.max(rx, ry), hx = cx + rx * 0.34, hy = cy - ry * 0.4;
  const gr = g.createRadialGradient(hx, hy, R * 0.04, cx + rx * 0.1, cy - ry * 0.1, R * 1.16);
  gr.addColorStop(0, col[0]); gr.addColorStop(0.34, col[1]); gr.addColorStop(0.72, col[1]); gr.addColorStop(1, col[2]);
  g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, rx, ry, rot, 0, TAU); g.fill();
  if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.stroke(); }
  if (glint) { g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(cx + rx * 0.36, cy - ry * 0.52, Math.max(0.6, rx * 0.17), Math.max(0.4, ry * 0.1), -0.55, 0, TAU); g.fill(); }
}
// a pose drawn once and kept — for a driver, who only turns (16 steps) and grows (12% steps) as the kart comes nearer
const HCACHE = new Map();
function heroSprite(k, o) {
  const key = `${k}|${o.face}|${o.yaw.toFixed(3)}|${o.s.toFixed(4)}|${o.seated ? 1 : 0}|${(o.a || 0).toFixed(2)}|${(o.wa || 0).toFixed(2)}|${(o.air || 0).toFixed(2)}|${o.blink ? 1 : 0}|${o.dpr || 1}`;
  let c = HCACHE.get(key);
  if (!c) {
    const src = heroDraw(k, o); c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
    HCACHE.set(key, c); if (HCACHE.size > 160) HCACHE.delete(HCACHE.keys().next().value);
  }
  return c;
}
// o: { s (px per model unit), yaw, a (stride angle), wa (0 standing … 1 walking), t, face, blink, seated }
function heroDraw(k, o) {
  const C = HERO[k], s = o.s, sc = s * (o.dpr || 1), U = HERO_U, air = o.air || 0;
  let cv = HERO_CV[k];
  if (!cv) cv = HERO_CV[k] = document.createElement('canvas');
  const pw = Math.ceil(U.w * sc), ph = Math.ceil(U.h * sc);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph);
  g.setTransform(sc, 0, 0, sc, U.ox * sc, U.oy * sc);   // model units, the ground point at 0,0, screen y down
  g.lineJoin = 'round'; g.lineCap = 'round';
  const lw = 1.1 / s, cY = Math.cos(o.yaw), sY = Math.sin(o.yaw), wa = o.wa, a = o.a;
  const st = Math.sin(a) * wa, bob = Math.abs(Math.cos(a)) * 2.4 * wa, lean = 0.09 * wa;
  const breathe = 1 + (wa < 0.2 ? 0.014 * Math.sin(o.t * 2.6 + (k === 'yy' ? 1.3 : 0)) : 0);
  const BY = 52 + bob, BRX = 43, BRY = 46 * breathe, BRZ = 40;
  const zl = (y) => lean * (y - 6);   // leaning into the walk: the higher, the further forward
  const P = (x, y, z) => { z += zl(y); const X = x * cY + z * sY, Z = -x * sY + z * cY; return [X, -y * HPC + Z * HPS, Z]; };
  const EL = (rx, ry, rz) => { const rxs = Math.hypot(rx * cY, rz * sY), rdp = Math.hypot(rx * sY, rz * cY); return [rxs, Math.hypot(ry * HPC, rdp * HPS)]; };
  const solid = (x, y, z, rx, ry, rz, roll, col, edge, glint, tilt = 0) => {   // roll: leaning sideways (seen from the front); tilt: swung back (seen from the side)
    const [X, Y, Z] = P(x, y, z), [r1, r2] = EL(rx, ry, rz), rot = roll * cY + tilt * sY;
    return { Z, draw: (shade) => {
      if (shade) { g.fillStyle = 'rgba(70,40,70,.2)'; g.beginPath(); g.ellipse(X - 2.2, Y + 2.6, r1 * 1.08, r2 * 1.04, rot, 0, TAU); g.fill(); }   // its shadow on the body
      heroSolid(g, X, Y, r1, r2, rot, col, edge, lw, glint);
    } };
  };
  // the parts
  const lop = k === 'cs', earSw = Math.sin(a * 2 - 0.9) * 0.14 * wa, earBack = 5 * wa;
  const ears = lop
    ? [solid(-41, 63 + bob * 0.6, -4 - earBack, 11, 24, 9, 0.21 + earSw, C.ear, C.earEdge, false, 0.28 + 0.3 * wa + earSw), solid(41, 63 + bob * 0.6, -4 - earBack, 11, 24, 9, -0.21 - earSw, C.ear, C.earEdge, false, 0.28 + 0.3 * wa + earSw)]
    : [solid(-33, 74 + bob * 0.8, -5 - earBack * 0.6, 11, 14.5, 8, -0.46 - earSw * 0.5, C.ear, C.earEdge, true), solid(33, 74 + bob * 0.8, -5 - earBack * 0.6, 11, 14.5, 8, 0.46 + earSw * 0.5, C.ear, C.earEdge, true)];
  const arms = o.seated   // in a kart the hands go forward to the wheel
    ? [solid(-34, 34, 16, 7.5, 9.5, 8, 0.2, C.arm, C.edge, false, -0.5), solid(34, 34, 16, 7.5, 9.5, 8, -0.2, C.arm, C.edge, false, -0.5)]
    : [solid(-41, 34 + bob + Math.max(0, -st) * 2 + 10 * air, -9 * st, 7.5, 10.5, 7.5, 0.42 + 0.7 * air, C.arm, C.edge, false, 0.55 * st), solid(41, 34 + bob + Math.max(0, st) * 2 + 10 * air, 9 * st, 7.5, 10.5, 7.5, -0.42 - 0.7 * air, C.arm, C.edge, false, -0.55 * st)];   // (in the air the arms go up)
  const feet = o.seated ? [] : [solid(-14, 6 + Math.max(0, Math.cos(a)) * 5 * wa + 6 * air, 3 + 12 * st - 3 * air, 11.5, 6.5, 13, 0, C.foot, C.edge, false), solid(14, 6 + Math.max(0, -Math.cos(a)) * 5 * wa + 6 * air, 3 - 12 * st - 3 * air, 11.5, 6.5, 13, 0, C.foot, C.edge, false)];
  const back = [...ears.filter((e) => e.Z <= 10), ...arms.filter((e) => e.Z <= -8)].sort((p, q) => p.Z - q.Z);
  const front = [...ears.filter((e) => e.Z > 10), ...arms.filter((e) => e.Z > -8)].sort((p, q) => p.Z - q.Z);
  for (const e of back) e.draw();
  for (const e of feet.sort((p, q) => p.Z - q.Z)) e.draw();
  // the body, then light bounced up from the ground along its lower edge
  const [bx, by] = P(0, BY, 0), [brx, bry] = EL(BRX, BRY, BRZ);
  heroSolid(g, bx, by, brx, bry, 0, C.body, C.edge, lw, true);
  g.strokeStyle = C.bounce; g.lineWidth = 3.2 / s; g.beginPath(); g.ellipse(bx, by, brx - 2.2 / s, bry - 2.2 / s, 0, 0.35, Math.PI - 0.35); g.stroke();
  // painted on the body: where on it (azimuth round from its front, elevation up from its middle) and how it faces you
  const onBody = (az, el, fn) => {
    const ce = Math.cos(el), lx = BRX * ce * Math.sin(az), ly = BY + BRY * Math.sin(el), lz = BRZ * ce * Math.cos(az);
    const nx = ce * Math.sin(az) / BRX, ny = Math.sin(el) / BRY, nz = ce * Math.cos(az) / BRZ, nl = Math.hypot(nx, ny, nz);
    const nZ = (-nx * sY + nz * cY) / nl, f = ny / nl * HPS + nZ * HPC;
    if (f < 0.06) return;
    const [X, Y] = P(lx, ly, lz), hx = Math.cos(o.yaw + az);
    g.save(); g.globalAlpha = clamp((f - 0.06) / 0.22, 0, 1); g.translate(X, Y); g.scale(Math.max(0.16, Math.abs(hx)), 0.96); fn(); g.restore();
  };
  const ink = '#2E2433', face = o.face;
  for (const sd of [-1, 1]) onBody(sd * 0.62, -0.14, () => { g.fillStyle = 'rgba(255,135,165,.42)'; g.beginPath(); g.ellipse(0, 0, 7.5, 4.4, 0, 0, TAU); g.fill(); });
  for (const sd of [-1, 1]) onBody(sd * 0.39, 0.09, () => {
    g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 2.5;
    if (face === 'down') { g.beginPath(); g.moveTo(-3.6, -3.6); g.lineTo(3.6, 3.6); g.moveTo(3.6, -3.6); g.lineTo(-3.6, 3.6); g.stroke(); }
    else if (face === 'strain') { g.lineWidth = 2.8; g.beginPath(); g.moveTo(-3.8, -1.2 * sd); g.lineTo(3.8, 1.2 * sd); g.stroke(); }   // determined, pushing
    else if (face === 'hurt') { g.beginPath(); g.moveTo(3.4 * sd, -3.6); g.lineTo(-3.2 * sd, 0); g.lineTo(3.4 * sd, 3.6); g.stroke(); }   // > <
    else if (face === 'happy') { g.beginPath(); g.moveTo(-4, 1.6); g.quadraticCurveTo(0, -4.6, 4, 1.6); g.stroke(); }
    else if (o.blink) { g.beginPath(); g.moveTo(-4, 0); g.quadraticCurveTo(0, 1.8, 4, 0); g.stroke(); }
    else {
      const eg = g.createRadialGradient(-0.8, 1.2, 0.3, 0, 0, 5); eg.addColorStop(0, '#5A4660'); eg.addColorStop(1, ink);
      g.fillStyle = eg; g.beginPath(); g.ellipse(0, 0, 3.9, 4.7, 0, 0, TAU); g.fill();
      g.fillStyle = '#FFF'; g.beginPath(); g.arc(1.3, -1.7, 1.45, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.arc(-1.2, 1.9, 0.7, 0, TAU); g.fill();
    }
  });
  onBody(0, -0.1, () => {
    g.strokeStyle = ink; g.lineWidth = 2.1;
    if (face === 'happy') { g.fillStyle = '#E8638A'; g.beginPath(); g.moveTo(-5.5, -1.5); g.quadraticCurveTo(0, 7.5, 5.5, -1.5); g.closePath(); g.fill(); g.stroke(); }
    else if (face === 'hurt' || face === 'down' || face === 'strain') { g.fillStyle = ink; g.beginPath(); g.ellipse(0, 1, face === 'strain' ? 2.2 : 2.8, face === 'strain' ? 2.4 : 3.2, 0, 0, TAU); g.fill(); }
    else { g.beginPath(); g.moveTo(-5, -1); g.quadraticCurveTo(-2.5, 2.2, 0, -1); g.quadraticCurveTo(2.5, 2.2, 5, -1); g.stroke(); }
  });
  if (k === 'yy') onBody(0, -0.74, () => {   // the heart on her front
    const hg = g.createLinearGradient(0, -7, 0, 8); hg.addColorStop(0, '#FFB3CB'); hg.addColorStop(1, '#F2648F');
    g.fillStyle = hg; g.beginPath(); g.moveTo(0, -2.6); g.bezierCurveTo(-4, -8, -11.5, -4.5, -8, 1.4); g.bezierCurveTo(-6, 5, 0, 8, 0, 8); g.bezierCurveTo(0, 8, 6, 5, 8, 1.4); g.bezierCurveTo(11.5, -4.5, 4, -8, 0, -2.6); g.fill();
    g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(4.3, -2.6, 1.8, 1.1, -0.6, 0, TAU); g.fill();
  });
  if (k === 'cs') {   // his scarf: a band round the body, drooping at the front, its knot and end on his front right
    const y0 = 25 + bob, droop = 5, th = 4.4;
    const ring = (b, dy) => { const y = y0 - droop * (1 + Math.cos(b)) / 2 + dy, f = Math.sqrt(Math.max(0.05, 1 - ((y - BY) / BRY) ** 2)); return [(BRX * f + 3.2) * Math.sin(b), y, (BRZ * f + 3.2) * Math.cos(b)]; };
    const top = [], bot = [];
    for (let i = 0; i <= 20; i++) { const b = -o.yaw - Math.PI / 2 + i / 20 * Math.PI; top.push(P(...ring(b, th))); bot.push(P(...ring(b, -th))); }
    const [sx0] = top[0], [sx1] = top[20], [, syc] = top[10];
    const sg = g.createLinearGradient(sx0, syc - 6, sx1, syc + 6); sg.addColorStop(0, C.scarf[2]); sg.addColorStop(0.62, C.scarf[1]); sg.addColorStop(0.9, C.scarf[0]); sg.addColorStop(1, C.scarf[1]);
    g.fillStyle = sg; g.beginPath(); top.forEach(([X, Y], i) => (i ? g.lineTo(X, Y) : g.moveTo(X, Y))); for (let i = bot.length - 1; i >= 0; i--) g.lineTo(bot[i][0], bot[i][1]); g.closePath(); g.fill();
    g.strokeStyle = C.scarfEdge; g.lineWidth = lw; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.4 / s; g.beginPath(); top.forEach(([X, Y], i) => { if (i > 9) g.lineTo(X, Y + 1.6); else if (i === 9) g.moveTo(X, Y + 1.6); }); g.stroke();
    const bk = 0.5, [kx, ky, kz] = ring(bk, 0), kZ = -kx * sY + kz * cY;
    if (kZ > -4) {   // the knot and its end hang on the near side
      const sw = 3 * st, t1 = P(...ring(bk - 0.13, -1)), t2 = P(...ring(bk + 0.13, -1)), b2 = P(kx * 1.05 + 4, ky - 15, kz + 6 + sw), b1 = P(kx * 1.05 - 3, ky - 17, kz + 5 + sw);
      g.fillStyle = C.scarf[1]; g.beginPath(); g.moveTo(t1[0], t1[1]); g.lineTo(t2[0], t2[1]); g.lineTo(b2[0], b2[1]); g.lineTo(b1[0], b1[1]); g.closePath(); g.fill(); g.strokeStyle = C.scarfEdge; g.lineWidth = lw; g.stroke();
      const [qx, qy] = P(kx * 1.06, ky, kz * 1.06), [qrx, qry] = EL(5.5, 5, 5);
      heroSolid(g, qx, qy, qrx, qry, 0, C.scarf, C.scarfEdge, lw, true);
    }
  }
  if (k === 'yy') {   // the bow on top of her head: two rounded lobes and a knot (flat loops went edge-on from the side)
    const kx = 12, ky = 95 + bob, kz = 7;
    const lobes = [-1, 1].map((sd) => solid(kx + 9.5 * sd, ky + 1.5, kz, 9, 6.6, 4.6, sd * -0.42, C.bow, C.bowEdge, true)).sort((p, q) => p.Z - q.Z);
    for (const l of lobes) l.draw(false);
    const [qx, qy] = P(kx, ky, kz + 2); heroSolid(g, qx, qy, 4.6, 4.6, 0, C.bow, C.bowEdge, lw, true);
  }
  for (const e of front) e.draw(true);
  return cv;
}
// The pets in 3D (2026-11-29, with the heroes): a big round head on a small body, each with its own ears and nose and a
// tail, lit by the same sun; they turn to face their way. A pose is drawn once per angle and size (a pet only turns and
// hops), so it costs nothing a frame.
const PET3D = {   // body [lit, base, shade], ear colours, inner ear
  dog: { body: ['#FFF4E2', '#F4DDB8', '#C9A06E'], edge: 'rgba(150,110,60,.5)', ear: ['#D9A576', '#B9824E', '#7E5428'], earEdge: 'rgba(110,70,30,.55)' },
  cat: { body: ['#F2F2F8', '#C9C9D6', '#8E8EA6'], edge: 'rgba(100,100,130,.5)', ear: ['#F2F2F8', '#C9C9D6', '#8E8EA6'], earEdge: 'rgba(100,100,130,.55)', inner: '#FFB3C6' },
  bunny: { body: ['#FFFFFF', '#FBF7FC', '#CFC3D6'], edge: 'rgba(160,140,170,.5)', ear: ['#FFFFFF', '#FBF7FC', '#CFC3D6'], earEdge: 'rgba(160,140,170,.55)', inner: '#FFC2D3' },
  bear: { body: ['#E8BE92', '#C89466', '#8E6038'], edge: 'rgba(120,80,40,.5)', ear: ['#E8BE92', '#C89466', '#8E6038'], earEdge: 'rgba(120,80,40,.55)', inner: '#E8B98E' },
};
const PET_U = { w: 120, h: 118, ox: 60, oy: 108 };
const PCACHE = new Map();
function petSprite(kind, yaw, size, dpr = 1) {   // size: the pet's height in px; yaw in 16 steps
  const step = Math.PI / 8, yq = Math.round(wrapA(yaw) / step) * step, hs = sizeStep(size), key = `${kind}|${yq.toFixed(3)}|${hs.toFixed(2)}|${dpr}`;
  let c = PCACHE.get(key);
  if (!c) { c = petDraw(kind, yq, hs / 100, dpr); PCACHE.set(key, c); if (PCACHE.size > 96) PCACHE.delete(PCACHE.keys().next().value); }
  return c;
}
function petDraw(kind, yaw, s, dpr = 1) {
  const C = PET3D[kind] || PET3D.dog, sc = s * dpr, U = PET_U, c = document.createElement('canvas');
  c.width = Math.ceil(U.w * sc); c.height = Math.ceil(U.h * sc);
  const g = c.getContext('2d'); g.setTransform(sc, 0, 0, sc, U.ox * sc, U.oy * sc); g.lineJoin = 'round'; g.lineCap = 'round';
  const lw = 1 / s, cY = Math.cos(yaw), sY = Math.sin(yaw);
  const P = (x, y, z) => { const X = x * cY + z * sY, Z = -x * sY + z * cY; return [X, -y * HPC + Z * HPS, Z]; };
  const EL = (rx, ry, rz) => { const rxs = Math.hypot(rx * cY, rz * sY), rdp = Math.hypot(rx * sY, rz * cY); return [rxs, Math.hypot(ry * HPC, rdp * HPS)]; };
  const solid = (x, y, z, rx, ry, rz, roll, col, edge, glint, tilt = 0) => { const [X, Y, Z] = P(x, y, z), [r1, r2] = EL(rx, ry, rz); return { Z, X, Y, r1, r2, draw: () => heroSolid(g, X, Y, r1, r2, roll * cY + tilt * sY, col, edge, lw, glint) }; };
  const hull = (q) => {   // the outline round some projected points (gift wrapping): a solid shape seen from any side
    const pts = q.map(([X, Y]) => [X, Y]); let i0 = 0; for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[i0][0]) i0 = i;
    const out = []; let p = i0;
    do { out.push(pts[p]); let qn = (p + 1) % pts.length; for (let r = 0; r < pts.length; r++) { const cr = (pts[qn][0] - pts[p][0]) * (pts[r][1] - pts[p][1]) - (pts[qn][1] - pts[p][1]) * (pts[r][0] - pts[p][0]); if (cr < 0) qn = r; } p = qn; } while (p !== i0 && out.length <= pts.length);
    return out;
  };
  const HX = 0, HY = 46, HZ = 3, HA = 31, HB = 30, HC = 28;
  // ears, by kind
  let ears = [];
  if (kind === 'dog') ears = [-1, 1].map((sd) => solid(sd * 29, 52, -3, 10, 18, 7, sd * -0.32, C.ear, C.earEdge, false, 0.3));   // floppy, hanging back (an upright oval read as a patch from the side)
  else if (kind === 'bunny') ears = [-1, 1].map((sd) => { const e = solid(sd * 13, 88, -2, 8.5, 23, 6, sd * 0.17, C.ear, C.earEdge, true); const inner = solid(sd * 13, 88, 2, 4, 15, 3, sd * 0.17, [C.inner, C.inner, C.inner], null, false); return { Z: e.Z, draw: () => { e.draw(); if (Math.cos(yaw + sd * 0.2) > 0.15) inner.draw(); } }; });
  else if (kind === 'bear') ears = [-1, 1].map((sd) => { const e = solid(sd * 25, 72, -2, 12, 12, 9, 0, C.ear, C.earEdge, false); const inner = solid(sd * 25, 72, 3, 6, 6, 3, 0, [C.inner, C.inner, C.inner], null, false); return { Z: e.Z, draw: () => { e.draw(); if (cY > 0.1) inner.draw(); } }; });
  else if (kind === 'cat') ears = [-1, 1].map((sd) => {   // pointed ears: solid (a tip over a base with depth, its outline from any side), pink inside
    const pts = [[sd * 27, 60, -6], [sd * 8, 70, -6], [sd * 20, 64, 6], [sd * 25, 92, -1]], [ax, ay, az] = P(sd * 20, 74, -1);
    return { Z: az, draw: () => {
      const q = hull(pts.map((p) => P(...p))), qi = [[sd * 24, 64, 4], [sd * 12, 70, 2], [sd * 23, 86, 1]].map((p) => P(...p));
      const gr = g.createLinearGradient(ax + 6, ay - 10, ax - 6, ay + 10); gr.addColorStop(0, C.ear[0]); gr.addColorStop(1, C.ear[2]);
      g.fillStyle = gr; g.beginPath(); q.forEach(([X, Y], i) => (i ? g.lineTo(X, Y) : g.moveTo(X, Y))); g.closePath(); g.fill(); g.strokeStyle = C.earEdge; g.lineWidth = lw; g.stroke();
      if (cY > 0.1) { g.fillStyle = C.inner; g.beginPath(); qi.forEach(([X, Y], i) => (i ? g.lineTo(X, Y) : g.moveTo(X, Y))); g.closePath(); g.fill(); }
    } };
  });
  const tail = kind === 'cat' ? solid(0, 22, -20, 4.5, 14, 4.5, 0.5, C.body, C.edge, false) : kind === 'bunny' ? solid(0, 14, -19, 7, 7, 7, 0, C.body, C.edge, true) : solid(0, 14, -18, 5, 5, 5, 0, C.body, C.edge, false);
  const feet = [-1, 1].map((sd) => solid(sd * 10, 3, 9, 6, 3.5, 7, 0, C.body, C.edge, false));
  const body = solid(0, 11, 0, 21, 10, 17, 0, C.body, C.edge, false);
  const back = [...ears.filter((e) => e.Z <= 6), tail].filter((e) => e.Z <= 0).sort((p, q) => p.Z - q.Z);
  const front = [...ears.filter((e) => e.Z > 6), ...(tail.Z > 0 ? [tail] : [])].sort((p, q) => p.Z - q.Z);
  for (const e of back) e.draw();
  body.draw(); for (const f of feet) f.draw();
  const [hx, hy] = P(HX, HY, HZ), [hrx, hry] = EL(HA, HB, HC);
  heroSolid(g, hx, hy, hrx, hry, 0, C.body, C.edge, lw, true);
  const onHead = (az, el, fn) => {
    const ce = Math.cos(el), lx = HX + HA * ce * Math.sin(az), ly = HY + HB * Math.sin(el), lz = HZ + HC * ce * Math.cos(az);
    const nx = ce * Math.sin(az) / HA, ny = Math.sin(el) / HB, nz = ce * Math.cos(az) / HC, nl = Math.hypot(nx, ny, nz), f = ny / nl * HPS + (-nx * sY + nz * cY) / nl * HPC;
    if (f < 0.06) return;
    const [X, Y] = P(lx, ly, lz); g.save(); g.globalAlpha = clamp((f - 0.06) / 0.22, 0, 1); g.translate(X, Y); g.scale(Math.max(0.16, Math.abs(Math.cos(yaw + az))), 0.96); fn(); g.restore();
  };
  const ink = '#2E2433';
  for (const sd of [-1, 1]) onHead(sd * 0.66, -0.24, () => { g.fillStyle = 'rgba(255,135,165,.4)'; g.beginPath(); g.ellipse(0, 0, 6, 3.6, 0, 0, TAU); g.fill(); });
  for (const sd of [-1, 1]) onHead(sd * 0.38, 0.1, () => { g.fillStyle = ink; g.beginPath(); g.ellipse(0, 0, 3.6, 4.2, 0, 0, TAU); g.fill(); g.fillStyle = '#FFF'; g.beginPath(); g.arc(1.2, -1.5, 1.3, 0, TAU); g.fill(); });
  if (kind === 'bear') onHead(0, -0.3, () => { g.fillStyle = '#E8C49E'; g.beginPath(); g.ellipse(0, 1, 12, 9, 0, 0, TAU); g.fill(); g.fillStyle = ink; g.beginPath(); g.ellipse(0, -2, 5, 3.6, 0, 0, TAU); g.fill(); });
  else if (kind === 'dog') onHead(0, -0.18, () => { g.fillStyle = ink; g.beginPath(); g.ellipse(0, 0, 8, 6, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.ellipse(2, -2, 2.4, 1.4, 0, 0, TAU); g.fill(); g.fillStyle = '#FF8FA8'; g.beginPath(); g.moveTo(-4, 8); g.quadraticCurveTo(0, 16, 4, 8); g.closePath(); g.fill(); });
  else onHead(0, -0.12, () => { g.fillStyle = '#FF8FA8'; g.beginPath(); g.moveTo(-3, -1.5); g.lineTo(3, -1.5); g.lineTo(0, 2.5); g.closePath(); g.fill();
    if (kind === 'cat') { g.strokeStyle = 'rgba(110,110,134,.9)'; g.lineWidth = 1.4; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(sd * 8, 2); g.lineTo(sd * 22, 0); g.moveTo(sd * 8, 5); g.lineTo(sd * 21, 8); g.stroke(); } } });
  for (const e of front) e.draw();
  return c;
}

window.Hero3D = { draw: heroDraw, sprite: heroSprite, solid: heroSolid, U: HERO_U, PU: PET_U, petDraw, petSprite, turnTo, wrapA, sizeStep, PITCH: HERO_PITCH };
})();
