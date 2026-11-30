// The app icon, drawn from code (2026-11-30: added to the Mac's Dock the app was a blank square — no icon was declared).
//   node tools/make-icon.js                 → icon-180.png, icon-192.png, icon-512.png, favicon-32.png (repo root)
//   node tools/make-icon.js <dir>           → the same files in <dir>
//   PREVIEW=<file.png> node tools/make-icon.js   → also a sheet of it rounded at 128/80/56/32, to LOOK at (§7.1)
//
// The opening screen's glossy tile (white → pink → lavender → blue) with two drawn paws — drawn, not the 🐾 emoji, so
// it is the same picture on every device. Full bleed and opaque: iOS and macOS round the corners themselves, and iOS
// fills any transparency with black. Who reads which file: index.html's comment and tools/icon-test.js.
// A Dock or home-screen icon is copied when the app is ADDED: after changing it, remove the app and add it again.

const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path');
const OUT = process.argv[2] || path.join(__dirname, '..');

const paw = (x, y, rot, s) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
  <path d="M0 32C-40 32-50-2-27-19-15-28-6-21 0-21 6-21 15-28 27-19 50-2 40 32 0 32Z" fill="url(#pw)"/>
  <ellipse cx="-39" cy="-44" rx="13" ry="17" transform="rotate(-22 -39 -44)" fill="url(#pw)"/>
  <ellipse cx="-14" cy="-63" rx="13" ry="17.5" transform="rotate(-6 -14 -63)" fill="url(#pw)"/>
  <ellipse cx="14" cy="-63" rx="13" ry="17.5" transform="rotate(6 14 -63)" fill="url(#pw)"/>
  <ellipse cx="39" cy="-44" rx="13" ry="17" transform="rotate(22 39 -44)" fill="url(#pw)"/>
  <ellipse cx="-10" cy="8" rx="14" ry="7" fill="#fff" opacity=".18"/>
</g>`;
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="30%" cy="22%" r="95%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".36" stop-color="#FFD6EA"/><stop offset=".76" stop-color="#C9A8FF"/><stop offset="1" stop-color="#8FB8FF"/></radialGradient>
    <linearGradient id="pw" x1="0" y1="-80" x2="0" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#6B5384"/><stop offset="1" stop-color="#43325A"/></linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <ellipse cx="200" cy="96" rx="230" ry="110" fill="#fff" opacity=".22"/>
  ${paw(322, 214, 20, 1.3)}${paw(194, 352, -10, 1.3)}
</svg>`;
const FILES = [[180, 'icon-180.png'], [192, 'icon-192.png'], [512, 'icon-512.png'], [32, 'favicon-32.png']];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  for (const [n, name] of FILES) {
    const p = await b.newPage({ viewport: { width: n, height: n }, deviceScaleFactor: 1 });
    await p.setContent(`<html><body style="margin:0">${svg(n)}</body></html>`);
    await p.screenshot({ path: path.join(OUT, name), clip: { x: 0, y: 0, width: n, height: n } });
    await p.close();
  }
  if (process.env.PREVIEW) {
    const p = await b.newPage({ viewport: { width: 560, height: 220 }, deviceScaleFactor: 2 });
    const im = 'data:image/png;base64,' + fs.readFileSync(path.join(OUT, 'icon-512.png')).toString('base64');
    await p.setContent(`<html><body style="margin:0;background:#3a3a46;display:flex;gap:28px;align-items:center;justify-content:center;height:220px">${
      [128, 80, 56, 32].map((s) => `<img src="${im}" width="${s}" height="${s}" style="border-radius:${s * 0.225}px;box-shadow:0 4px 12px rgba(0,0,0,.4)">`).join('')}</body></html>`);
    await p.screenshot({ path: process.env.PREVIEW });
  }
  await b.close();
  console.log(FILES.map(([, f]) => f).join(' '), '→', OUT, process.env.PREVIEW ? `(preview ${process.env.PREVIEW})` : '');
})();
