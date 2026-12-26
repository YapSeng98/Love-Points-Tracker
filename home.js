/* 我们的家 — the couple's house and garden, loaded by app.js the first time it opens (CLAUDE.md §7.34).

   Two people walk around one house, each on their own phone; the pet follows whoever moved last.
   The garden is real and slow on purpose: each of you can water each pot once a day, a flower takes
   five waterings (three days if you both water), a pot nobody waters for three days droops until
   somebody does, and a flower picked is pet EXP (and so 小窝币) for both of you.

   What is shared lives in one save on the server (game-save, compare-and-set); where each of you is
   standing travels over the couple's live channel and is never stored, except where you were when you
   left. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const REDUCE = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
// Calendar dates are the phone's own (CLAUDE.md §2), as YYYY-MM-DD; differences are whole days.
const dnum = (d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) / 86400000; };
const dayDiff = (a, b) => Math.round(dnum(b) - dnum(a));
const addDays = (d, n) => { const t = new Date((dnum(d) + n) * 86400000); return t.toISOString().slice(0, 10); };

const HOME_V = 8;            // the live messages' version: a phone on another one is asked to reopen the app (2: depth too; 3: 🎨 布置; 4: 🔊 the music, 📺, 🎹; 5: the house's own furniture moves, 跳舞 until you stop; 6: a video taken off — 'gone'; 7: the bed — its two spots are seats, so seat numbers moved; who sits where rides the heartbeat; 8: seats on the swing, rocker, beanbag, chairs and the picnic mat, 'use', 'sw', 'tvs')
// 2026-11-26 (「make it can move up and down also and make it more 3D」): each floor is a strip with depth, drawn in
// perspective — `back` is where the back wall meets it, `front` its front edge (in % of the scene's height) — and you
// walk anywhere on it, a little smaller the further back. G0 / G1 are the middle of the ground floor and of upstairs:
// where the pots stand, and where a walk to that floor arrives.
const G0 = 86, G1 = 51.5;
const WILT = 3;              // days without water before a growing plant droops
const PICK_EXP = 20;         // pet EXP per flower picked (half of it is 小窝币)
const BEAT_MS = 12000, GONE_MS = 32000, POLL_MS = 45000;
const CHAR = { cs: 'char1', yy: 'char2' }, KEY = { char1: 'cs', char2: 'yy' }, OTHER = { cs: 'yy', yy: 'cs' };
const BIT = { char1: 1, char2: 2 };

/* ── CS and YY, the approved chubby drawings (the same two as 一起回家) ── */
const CH = {
  cs: { body: '#FFFCF6', shade: '#EFE7DB', edge: '#CFC3B4', ear: '#DCE6F5', earEdge: '#A9BBD8' },
  yy: { body: '#FFD9E4', shade: '#F9BACD', edge: '#E995B2', ear: '#FFC4D6', earEdge: '#E995B2' },
};
let uid = 0;
function charSvg(k) {
  const cs = k === 'cs', c = CH[k], id = 'hmg' + k + (++uid);
  return `<svg viewBox="0 0 100 112" aria-hidden="true"><defs><radialGradient id="${id}" cx="38%" cy="26%" r="85%"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="${c.body}"/><stop offset="1" stop-color="${c.shade}"/></radialGradient></defs>
    <ellipse class="hm-shadow" cx="50" cy="105" rx="34" ry="5.5" fill="rgba(60,30,20,.22)"/><g class="hm-face">
    <ellipse class="hm-f1" cx="36" cy="100" rx="11" ry="6" fill="url(#${id})" stroke="${c.edge}" stroke-width="2.6"/><ellipse class="hm-f2" cx="64" cy="100" rx="11" ry="6" fill="url(#${id})" stroke="${c.edge}" stroke-width="2.6"/>
    <g class="hm-bd">
    <ellipse cx="${cs ? 9 : 15}" cy="${cs ? 46 : 38}" rx="11" ry="${cs ? 23 : 15}" fill="${c.ear}" stroke="${c.earEdge}" stroke-width="2.6" transform="rotate(${cs ? 12 : -24} ${cs ? 9 : 15} ${cs ? 46 : 38})"/>
    <ellipse cx="${cs ? 91 : 85}" cy="${cs ? 46 : 38}" rx="11" ry="${cs ? 23 : 15}" fill="${c.ear}" stroke="${c.earEdge}" stroke-width="2.6" transform="rotate(${cs ? -12 : 24} ${cs ? 91 : 85} ${cs ? 46 : 38})"/>
    <path d="M50 8C79 8 93 31 93 59C93 86 76 100 50 100C24 100 7 86 7 59C7 31 21 8 50 8Z" fill="url(#${id})" stroke="${c.edge}" stroke-width="2.8"/>
    <g class="hm-hl"><ellipse cx="11" cy="72" rx="7" ry="10" fill="url(#${id})" stroke="${c.edge}" stroke-width="2.6" transform="rotate(24 11 72)"/></g><g class="hm-hr"><ellipse cx="89" cy="72" rx="7" ry="10" fill="url(#${id})" stroke="${c.edge}" stroke-width="2.6" transform="rotate(-24 89 72)"/></g>
    ${cs ? '<path d="M17 74Q50 88 83 74L84 82Q50 97 16 82Z" fill="#7FB2EC" stroke="#4F86C6" stroke-width="2.2" stroke-linejoin="round"/><path d="M62 86L70 100L60 97Z" fill="#7FB2EC" stroke="#4F86C6" stroke-width="2.2" stroke-linejoin="round"/>'
         : '<path d="M50 84C46 79 39 82 42 88C44 92 50 95 50 95C50 95 56 92 58 88C61 82 54 79 50 84Z" fill="#FF8FB3"/>'}
    <g class="hm-cheek"><ellipse cx="24" cy="60" rx="8" ry="5" fill="#FF9CB8"/><ellipse cx="76" cy="60" rx="8" ry="5" fill="#FF9CB8"/></g>
    <g class="hm-eyes"><circle cx="34" cy="50" r="3.6" fill="#3A2F3C"/><circle cx="66" cy="50" r="3.6" fill="#3A2F3C"/><circle cx="35.2" cy="48.8" r="1.2" fill="#fff"/><circle cx="67.2" cy="48.8" r="1.2" fill="#fff"/></g>
    <path class="hm-joyeyes" d="M29 51.5Q34 45.5 39 51.5M61 51.5Q66 45.5 71 51.5" fill="none" stroke="#3A2F3C" stroke-width="2.6" stroke-linecap="round"/>
    <path class="hm-zeyes" d="M29 49.5Q34 54 39 49.5M61 49.5Q66 54 71 49.5" fill="none" stroke="#3A2F3C" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M45 57Q47.5 60 50 57Q52.5 60 55 57" fill="none" stroke="#3A2F3C" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    ${cs ? '' : '<path d="M62 14L47 6L49 23Z M62 14L77 7L74 24Z" fill="#FF8FB3" stroke="#D9558C" stroke-width="2" stroke-linejoin="round"/><circle cx="62" cy="14.5" r="5" fill="#FFB3CB" stroke="#D9558C" stroke-width="2"/>'}
    </g></g></svg>`;
}

/* ── the house's own furniture. The 客厅 has its own since 2026-11-30 (before, it copied 呆呆的小窝 piece for piece) ── */
// The house's own furniture, drawn to look real (2026-12-05: 「for the 我们的家 really need design more real」).
// One light, from the upper RIGHT (where the sun is, as in 一起回家): tops lightest, right faces lit, left faces and
// undersides in shade; thin outlines in the piece's own hue instead of the 3px sticker line; a tight contact shadow
// where it meets the floor and a soft cast shadow falling to the LEFT. Each piece has its own proportions (VB): a
// floor lamp is tall and thin, a tree taller than the house's eaves.
const SHG = '<radialGradient id="hmRsh"><stop offset="0" stop-color="#2A1A10" stop-opacity=".34"/><stop offset=".6" stop-color="#2A1A10" stop-opacity=".14"/><stop offset="1" stop-color="#2A1A10" stop-opacity="0"/></radialGradient>';
// cast shadow to the left + contact shadow under the feet (cx, the floor line y, half-width)
const SHD = (cx, y, rx, cast = 1) => `<defs>${SHG}</defs>${cast ? `<ellipse cx="${(cx - rx * .16).toFixed(1)}" cy="${y}" rx="${(rx * 1.12).toFixed(1)}" ry="${(rx * .16 + 2).toFixed(1)}" fill="url(#hmRsh)"/>` : ''}<ellipse cx="${cx}" cy="${y - .4}" rx="${(rx * .92).toFixed(1)}" ry="1.8" fill="#2A1A10" opacity=".3"/>`;
const SH = SHD(50, 94, 42);
const LG = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const VB = { lamp: '0 0 40 100', shelf: '0 0 100 130', plant: '0 0 100 140', tree: '0 0 100 170', fridge: '0 0 100 140' };
const ART = {
  sofa2: `${SHD(50, 94, 46)}<defs>${LG('hmRsb', [[0, '#9DBF9F'], [1, '#7E9F82']])}${LG('hmRsc', [[0, '#C6DEC4'], [1, '#A2C5A6']])}${LG('hmRsd', [[0, '#D3E7D0'], [1, '#BCD8BD']])}${LG('hmRsf', [[0, '#8FB394'], [1, '#6E9274']])}${LG('hmRsa', [[0, '#7F9F84'], [.55, '#97B99B'], [1, '#B4D3B5']], 1, 0)}</defs>
<path d="M16 87l1.4 7h3.2l1-7zM79 87l1 7h3.2l1.4-7z" fill="#6B4A31"/>
<path d="M10 60V37q0-9 10-9h60q10 0 10 9v23z" fill="url(#hmRsb)" stroke="#5E8064" stroke-width="1.2"/>
<rect x="15" y="31" width="34.5" height="30" rx="7" fill="url(#hmRsc)" stroke="#6F9374" stroke-width="1"/><rect x="50.5" y="31" width="34.5" height="30" rx="7" fill="url(#hmRsc)" stroke="#6F9374" stroke-width="1"/>
<path d="M22 34q12-2.4 22 0M58 34q12-2.4 22 0" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".45" fill="none"/>
<path d="M14 70l2-8.4h33.5V70zM50.5 61.6H84l2 8.4H50.5z" fill="url(#hmRsd)" stroke="#6F9374" stroke-width="1"/>
<rect x="9" y="70" width="82" height="17.5" rx="4" fill="url(#hmRsf)" stroke="#5E8064" stroke-width="1.2"/><path d="M50 70v17.5" stroke="#5E8064" stroke-width="1" opacity=".6"/>
<path d="M14 70.6h72" stroke="#E6F2E4" stroke-width="1.2" opacity=".6"/>
<path d="M3.5 49q0-6 7-6t7 6v38.5h-14z" fill="url(#hmRsf)" stroke="#5E8064" stroke-width="1.2"/><ellipse cx="10.5" cy="48" rx="6.6" ry="4.2" fill="#A4C6A7"/>
<path d="M82.5 49q0-6 7-6t7 6v38.5h-14z" fill="url(#hmRsa)" stroke="#5E8064" stroke-width="1.2"/><ellipse cx="89.5" cy="48" rx="6.6" ry="4.2" fill="#C2DCC1"/>
<g transform="rotate(-9 26 54)"><rect x="18" y="45" width="17" height="16" rx="4" fill="#E9C46E" stroke="#B8923F" stroke-width="1"/><path d="M20 47.5q6.5-1.6 13 0" stroke="#FFF3CF" stroke-width="1.4" fill="none" opacity=".7"/><circle cx="26.5" cy="53" r="1.2" fill="#B8923F"/></g>
<path d="M84 44q6-3 12 1l.5 23q-1 3-4 3l-1.5 9q-4 1-7-1z" fill="#F3E9DA" stroke="#C9B89E" stroke-width="1"/><path d="M85 49q5-2 10.5 0M85 55q5-2 10.5 0M85 61q5-2 10.5 0M85.5 67q4-1.6 8 0M86 73q3-1 5.5 0" stroke="#D8C8AE" stroke-width="1" fill="none"/>`,
  ctable: `${SHD(50, 94, 44)}<defs>${LG('hmRct', [[0, '#C79A6B'], [.5, '#D8B288'], [1, '#E6C59E']], 1, 0)}</defs>
<path d="M12 75l2.6 18h3l1.8-18zM80.6 75l1.8 18h3l2.6-18z" fill="#8A6040"/><path d="M20 75l1.4 10h2.4l1-10zM75.2 75l1 10h2.4l1.4-10z" fill="#6E4B30"/>
<rect x="15" y="84" width="70" height="3" rx="1" fill="#A47A50"/>
<path d="M13 60h74l8 10H5z" fill="url(#hmRct)" stroke="#9A6E45" stroke-width="1.1" stroke-linejoin="round"/>
<path d="M20 63h30M44 66.5h34M14 67.5h18" stroke="#B48659" stroke-width=".8" opacity=".55"/>
<rect x="5" y="70" width="90" height="5.2" rx="1.4" fill="#A97B4F" stroke="#8A6040" stroke-width="1"/><path d="M6 70.8h88" stroke="#E2BE93" stroke-width=".9" opacity=".7"/>
<path d="M22 52.5h9.5v8q0 2-2 2h-5.5q-2 0-2-2z" fill="#FBF8F2" stroke="#BEB5A6" stroke-width="1"/><path d="M31.5 55q4 0 4 3t-4 3" fill="none" stroke="#BEB5A6" stroke-width="1.4"/><ellipse cx="26.7" cy="52.6" rx="4.7" ry="1.2" fill="#8A5A3A"/>
<path d="M53 58.5h22l1.2 2.6H51.8z" fill="#5C7FA8"/><path d="M54.4 56h20l1 2.5H53.4z" fill="#D9A15A"/><path d="M55 53.6h18.4l.8 2.4H54.2z" fill="#E7E1D6" stroke="#BEB5A6" stroke-width=".6"/>
<path d="M82 61.5l-1-5h6l-1 5z" fill="#C9D6DE" stroke="#93A8B5" stroke-width=".8"/><path d="M84 56.5v-5" stroke="#5E9F5A" stroke-width="1.1"/><circle cx="84" cy="50.6" r="2" fill="#F08FA8"/>`,
  tv: `${SHD(50, 94, 46)}<defs>${LG('hmRtv', [[0, '#2E3644'], [1, '#141820']])}${LG('hmRtc', [[0, '#9C6E48'], [.6, '#B7865B'], [1, '#C99A6D']], 1, 0)}</defs>
<path d="M12 88l-2 6M88 88l2 6M18 88l1 6M82 88l-1 6" stroke="#3A3A3A" stroke-width="1.3" stroke-linecap="round"/>
<path d="M7 62h86l3 4H4z" fill="#D2A57A" stroke="#9A6E45" stroke-width="1" stroke-linejoin="round"/>
<rect x="4" y="66" width="92" height="22.5" rx="1.6" fill="url(#hmRtc)" stroke="#8A6040" stroke-width="1.1"/>
<rect x="7" y="68.5" width="26" height="17.5" rx="1" fill="#A67650" stroke="#8A6040" stroke-width=".8"/><rect x="67" y="68.5" width="26" height="17.5" rx="1" fill="#C1906A" stroke="#8A6040" stroke-width=".8"/>
<rect x="36" y="68.5" width="28" height="17.5" fill="#5E4330"/><rect x="38" y="78" width="13" height="7" rx="1" fill="#2E3036"/><rect x="39.2" y="79.4" width="3" height="1" fill="#6BD48A"/><path d="M54 85.5v-12h2.4v12zM57 85.5v-10h2.6v10zM60.2 85.5v-11h2.2v11z" fill="#B85C4E"/><path d="M57 75.5h2.6v10H57z" fill="#5C7FA8"/>
<path d="M29.6 77.3h2M68.4 77.3h2" stroke="#E9CFA6" stroke-width="1.8" stroke-linecap="round"/>
<path d="M44 62l3-4h6l3 4z" fill="#22262E"/><rect x="48.4" y="54" width="3.2" height="5" fill="#2B2F38"/>
<rect x="11" y="13" width="78" height="42" rx="2.2" fill="#15181E" stroke="#0B0D11" stroke-width="1"/><rect x="13" y="15" width="74" height="38" rx="1" fill="url(#hmRtv)"/>
<path d="M58 15h16L50 53H34z" fill="#fff" opacity=".07"/><path d="M78 15h5L59 53h-5z" fill="#fff" opacity=".05"/><circle cx="84.5" cy="53.7" r=".7" fill="#E05D5D"/>`,
  bed: `${SHD(50, 95, 48)}<defs>${LG('hmRbh', [[0, '#E3D6C9'], [1, '#CBBBAA']])}${LG('hmRbd', [[0, '#F6CBD5'], [.6, '#EDB0C0'], [1, '#E39DB0']])}${LG('hmRbf', [[0, '#D68FA3'], [1, '#C27A8F']])}${LG('hmRbp', [[0, '#FFFFFF'], [1, '#E9E4DE']])}</defs>
<path d="M12 91l-1 4h3l1-4zM88 91l1 4h-3l-1-4z" fill="#6E4B30"/>
<path d="M11 52V20q0-12 13-12h52q13 0 13 12v32z" fill="#A87C56" stroke="#7E5A3C" stroke-width="1.1"/>
<path d="M15 52V22q0-9.5 10-9.5h50q10 0 10 9.5v30z" fill="url(#hmRbh)" stroke="#AE9C88" stroke-width=".9"/>
<g fill="#A8957F">${[[30, 22], [50, 21], [70, 22], [24, 33], [40, 32], [60, 32], [76, 33]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1"/>`).join('')}</g>
<path d="M30 22l10 10 10-11 10 11 10-10M24 33l6-11M76 33l-6-11" stroke="#BBA995" stroke-width=".7" fill="none"/>
<path d="M17 50q-1-11 4-13t23 0q5 2 4 13z" fill="url(#hmRbp)" stroke="#C9C0B4" stroke-width="1"/><path d="M52 50q-1-11 4-13t23 0q5 2 4 13z" fill="url(#hmRbp)" stroke="#C9C0B4" stroke-width="1"/>
<path d="M22 41q10-2.6 20 0M57 41q10-2.6 20 0" stroke="#fff" stroke-width="1.6" fill="none" opacity=".8"/>
<path d="M9 52.5h82l1.4 5H7.6z" fill="#FBF7F1" stroke="#D7CEC2" stroke-width=".9"/>
<path d="M7.6 57.5h84.8L98 79H2z" fill="url(#hmRbd)" stroke="#C98497" stroke-width="1" stroke-linejoin="round"/>
<path d="M20 61q12 5 26 1.5M55 63q14 4 30-1M14 72q18-4 34 0" stroke="#D88DA1" stroke-width="1" fill="none" opacity=".6"/><path d="M60 60q12 1.4 24-1" stroke="#fff" stroke-width="1.4" fill="none" opacity=".5"/>
<path d="M4.6 69h90.8l1.8 7.4H2.8z" fill="#E8C77A" stroke="#BC9A4E" stroke-width=".8"/><path d="M8 72.6h84" stroke="#CDAA5C" stroke-width=".8" stroke-dasharray="2.4 1.6"/>
<path d="M2 79h96l-1 9.5q-48 2.6-94 0z" fill="url(#hmRbf)" stroke="#B26E83" stroke-width="1"/>
<rect x="6" y="87" width="88" height="4.6" rx="1.4" fill="#A87C56" stroke="#7E5A3C" stroke-width="1"/><path d="M7 87.8h86" stroke="#D2A983" stroke-width=".8"/>`,
  bear: `${SHD(50, 94, 26)}<defs><radialGradient id="hmRbr" cx=".62" cy=".3" r=".8"><stop offset="0" stop-color="#E2B98E"/><stop offset=".6" stop-color="#C99466"/><stop offset="1" stop-color="#A87449"/></radialGradient></defs>
<circle cx="31" cy="27" r="9.5" fill="url(#hmRbr)" stroke="#94643C" stroke-width="1.2"/><circle cx="69" cy="27" r="9.5" fill="url(#hmRbr)" stroke="#94643C" stroke-width="1.2"/><circle cx="31" cy="27" r="4.6" fill="#E9C9A6"/><circle cx="69" cy="27" r="4.6" fill="#E9C9A6"/>
<ellipse cx="50" cy="73" rx="24" ry="21" fill="url(#hmRbr)" stroke="#94643C" stroke-width="1.2"/><ellipse cx="50" cy="76" rx="13" ry="12" fill="#E9C9A6" opacity=".8"/>
<ellipse cx="29" cy="88" rx="10" ry="6.4" fill="url(#hmRbr)" stroke="#94643C" stroke-width="1.2"/><ellipse cx="71" cy="88" rx="10" ry="6.4" fill="url(#hmRbr)" stroke="#94643C" stroke-width="1.2"/>
<circle cx="50" cy="41" r="22" fill="url(#hmRbr)" stroke="#94643C" stroke-width="1.2"/><ellipse cx="50" cy="48" rx="9" ry="7" fill="#F1DCC2"/><ellipse cx="50" cy="45.6" rx="3" ry="2.2" fill="#3A2A20"/>
<circle cx="41" cy="37" r="2.6" fill="#2A1E16"/><circle cx="59" cy="37" r="2.6" fill="#2A1E16"/><circle cx="41.8" cy="36.2" r=".8" fill="#fff"/><circle cx="59.8" cy="36.2" r=".8" fill="#fff"/>
<path d="M40 62q10 6 20 0l-2 5q-8 3-16 0z" fill="#D9637A"/>`,
  lamp: `${SHD(20, 97, 13)}<defs>${LG('hmRls', [[0, '#E6D8BE'], [.6, '#F2E8D6'], [1, '#FBF5EA']], 1, 0)}${LG('hmRlp', [[0, '#8C6A3E'], [1, '#C9A46A']], 1, 0)}</defs>
<ellipse cx="20" cy="95.4" rx="9" ry="2.2" fill="#6E5432"/><rect x="18.9" y="30" width="2.2" height="65" fill="url(#hmRlp)"/>
<path d="M8 9h24l4.4 22H3.6z" fill="url(#hmRls)" stroke="#C9B48F" stroke-width=".9" stroke-linejoin="round"/><ellipse cx="20" cy="9" rx="12" ry="1.6" fill="#FBF6EC" stroke="#C9B48F" stroke-width=".7"/>
<path d="M4.4 27h31.2" stroke="#D9C7A4" stroke-width=".8"/>`,
  tree: `<defs>${SHG}${LG('hmRtk', [[0, '#6E4A2E'], [.55, '#8E6440'], [1, '#A77B53']], 1, 0)}<radialGradient id="hmRtl" cx=".66" cy=".28" r=".85"><stop offset="0" stop-color="#9FD08C"/><stop offset=".55" stop-color="#68AE5F"/><stop offset="1" stop-color="#3F7E45"/></radialGradient><radialGradient id="hmRtlSp" cx=".66" cy=".28" r=".85"><stop offset="0" stop-color="#D2F0BE"/><stop offset=".55" stop-color="#9FD39A"/><stop offset="1" stop-color="#5E9F5A"/></radialGradient><radialGradient id="hmRtlAu" cx=".66" cy=".28" r=".85"><stop offset="0" stop-color="#FFD887"/><stop offset=".55" stop-color="#EE9A45"/><stop offset="1" stop-color="#B0602A"/></radialGradient><radialGradient id="hmRtlWi" cx=".6" cy=".08" r=".95"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".32" stop-color="#EEF4F3"/><stop offset=".6" stop-color="#A8C1AE"/><stop offset="1" stop-color="#6A8A72"/></radialGradient></defs>
<ellipse cx="38" cy="166" rx="46" ry="7" fill="url(#hmRsh)"/><ellipse cx="50" cy="165.6" rx="13" ry="2.2" fill="#2A1A10" opacity=".3"/>
<path d="M44 166q2-30 0-58q-4-8-14-14l3-3q8 4 12 9q1-12-4-22l4-1q5 9 5 20q4-10 14-15l2 3q-11 7-12 18q-1 33 2 63z" fill="url(#hmRtk)" stroke="#5A3C24" stroke-width="1.1" stroke-linejoin="round"/>
<path d="M50 160q-1-20 1-44" stroke="#C49A70" stroke-width="1.2" opacity=".5" fill="none"/>
<g class="hm-leaf" fill="url(#hmRtl)" stroke="#3B7341" stroke-width="2.4"><circle cx="27" cy="84" r="20"/><circle cx="73" cy="82" r="21"/><circle cx="50" cy="90" r="19"/><circle cx="20" cy="60" r="18"/><circle cx="80" cy="58" r="19"/><circle cx="36" cy="40" r="22"/><circle cx="66" cy="38" r="23"/><circle cx="50" cy="20" r="18"/><circle cx="50" cy="62" r="24"/></g><g class="hm-leaf hm-leaf-in" fill="url(#hmRtl)"><circle cx="27" cy="84" r="20"/><circle cx="73" cy="82" r="21"/><circle cx="50" cy="90" r="19"/><circle cx="20" cy="60" r="18"/><circle cx="80" cy="58" r="19"/><circle cx="36" cy="40" r="22"/><circle cx="66" cy="38" r="23"/><circle cx="50" cy="20" r="18"/><circle cx="50" cy="62" r="24"/></g>
<path d="M4 66Q10 98 50 106Q86 100 96 70Q84 94 50 96Q16 94 4 66Z" fill="#12361C" opacity=".2"/><path d="M8 58Q14 76 30 80Q16 70 14 52Z" fill="#12361C" opacity=".12"/>
<g fill="#FFFFFF" opacity=".17"><circle cx="70" cy="30" r="11"/><circle cx="84" cy="52" r="8"/><circle cx="55" cy="13" r="7"/><circle cx="62" cy="52" r="6"/></g>`,
  stove: `${SH}<defs>${LG('hmRsv', [[0, '#D9DFE6'], [.6, '#EEF2F6'], [1, '#FAFBFC']], 1, 0)}</defs>
<path d="M14 36h72l4 6H10z" fill="#F7F9FB" stroke="#9AA6B8" stroke-width="1"/><rect x="10" y="42" width="80" height="50" rx="2" fill="url(#hmRsv)" stroke="#8E9AAC" stroke-width="1.1"/>
<rect x="18" y="56" width="64" height="30" rx="2" fill="#2E343E" stroke="#59616E" stroke-width="1"/><path d="M58 58h18L60 84H42z" fill="#fff" opacity=".07"/><rect x="30" y="52" width="40" height="2.2" rx="1" fill="#B9C2CE"/>
<g fill="#59616E">${[22, 34, 66, 78].map(x => `<circle cx="${x}" cy="47" r="2"/>`).join('')}</g>
<ellipse cx="34" cy="34" rx="13" ry="3.4" fill="#2E343E"/><path d="M22 34v-7h24v7z" fill="#E07A5F" stroke="#B5523A" stroke-width="1"/><ellipse cx="34" cy="27" rx="12" ry="3" fill="#EE9277" stroke="#B5523A" stroke-width="1"/><path d="M46 29h6" stroke="#5A4234" stroke-width="2" stroke-linecap="round"/>`,
  table: `${SH}<defs>${LG('hmRtb', [[0, '#C69A6C'], [.6, '#D9B287'], [1, '#E7C59D']], 1, 0)}</defs>
<path d="M17 60l2 34h3l1-34zM77 60l1 34h3l2-34z" fill="#8A6040"/><path d="M24 60l1 26h2.4l.6-26zM72 60l.6 26H75l1-26z" fill="#6E4B30"/>
<path d="M12 52h76l5 6H7z" fill="url(#hmRtb)" stroke="#9A6E45" stroke-width="1"/><rect x="7" y="58" width="86" height="4" rx="1" fill="#A97B4F" stroke="#8A6040" stroke-width="1"/>
<path d="M38 52l-2-12h12l-2 12z" fill="#D6EEF7" stroke="#8FB9D0" stroke-width="1"/><path d="M42 40c-3-8 4-10 2-16M44 40c3-7 9-6 8-12" stroke="#5E9F5A" stroke-width="1.2" fill="none"/><circle cx="44" cy="24" r="2.6" fill="#F6C453"/><circle cx="52" cy="28" r="2.4" fill="#F08FA8"/>
<ellipse cx="66" cy="51" rx="9" ry="2" fill="#FBF8F2" stroke="#BEB5A6" stroke-width=".9"/><circle cx="64" cy="49" r="2.2" fill="#E96A5B"/><circle cx="68" cy="49.4" r="2" fill="#F2B33D"/>`,
  pethouse: `${SH}<rect x="16" y="44" width="68" height="46" rx="4" fill="#F2C08E" stroke="#B98A5E" stroke-width="2"/><path d="M8 48L50 14L92 48Z" fill="#7FB2EC" stroke="#5F8CC8" stroke-width="2" stroke-linejoin="round"/><path d="M50 14L92 48H80L50 24Z" fill="#9DC4F2"/><path d="M38 90V70a12 12 0 0124 0V90Z" fill="#6B4A3A"/><path d="M17 50h66" stroke="#D9A574" stroke-width="1.2"/>`,
  fridge: `${SHD(50, 135, 30)}<defs>${LG('hmRfr', [[0, '#D3DCE3'], [.55, '#EEF3F6'], [1, '#FBFCFD']], 1, 0)}</defs>
<rect x="20" y="8" width="60" height="126" rx="5" fill="url(#hmRfr)" stroke="#8FA3B3" stroke-width="1.1"/><path d="M21 9h58" stroke="#fff" stroke-width="1.4"/>
<path d="M20 50h60" stroke="#8FA3B3" stroke-width="1.1"/><rect x="70" y="20" width="3" height="22" rx="1.5" fill="#A9B8C4"/><rect x="70" y="58" width="3" height="34" rx="1.5" fill="#A9B8C4"/>
<rect x="30" y="24" width="10" height="8" rx="1" fill="#F6C453"/><circle cx="50" cy="30" r="3.2" fill="#E96A5B"/><rect x="34" y="62" width="14" height="10" rx="1" fill="#fff" stroke="#C9D3DC" stroke-width=".8"/><path d="M36 65h10M36 68h7" stroke="#9BB0C0" stroke-width=".8"/>
<rect x="24" y="130" width="6" height="5" fill="#59616E"/><rect x="70" y="130" width="6" height="5" fill="#59616E"/>`,
  shelf: `${SHD(50, 125, 44)}<defs>${LG('hmRsh2', [[0, '#9A7350'], [.6, '#B58C64'], [1, '#C9A27A']], 1, 0)}${LG('hmRsi', [[0, '#5E4330'], [1, '#7A5A40']])}</defs>
<rect x="10" y="8" width="80" height="116" rx="1.6" fill="url(#hmRsh2)" stroke="#7E5A3C" stroke-width="1.1"/><path d="M11 9h78" stroke="#E3C29C" stroke-width="1.2"/>
${[[14, 36], [43, 66], [73, 96]].map(([a, b]) => `<rect x="15" y="${a}" width="70" height="${b - a}" fill="url(#hmRsi)"/><rect x="15" y="${a}" width="70" height="3" fill="#2E2016" opacity=".35"/>`).join('')}
<rect x="15" y="103" width="70" height="15" fill="url(#hmRsi)"/>
${[36, 66, 96].map(y => `<rect x="12" y="${y}" width="76" height="3.6" fill="#B58C64" stroke="#7E5A3C" stroke-width=".7"/>`).join('')}
<g stroke="#2E2016" stroke-width=".5">
<rect x="18" y="19" width="5" height="17" fill="#8E5A4A"/><rect x="23" y="16" width="4.4" height="20" fill="#4E6E8E"/><rect x="27.4" y="21" width="5.6" height="15" fill="#D9C38A"/><rect x="33" y="18" width="4" height="18" fill="#6E8E6A"/><rect x="37" y="22" width="5" height="14" fill="#C9A65A"/><path d="M44 36l7.6-14 3.4 1.6-7.4 14.4z" fill="#B46A6A"/>
<rect x="62" y="22" width="14" height="14" rx=".8" fill="#E9DFCD"/><rect x="64" y="24" width="10" height="10" fill="#9FC6DE"/><path d="M64 34l4-5 3 3 3-4v6z" fill="#6EA36A"/>
<rect x="18" y="52" width="16" height="14" rx="1" fill="#D2B48C"/><rect x="36" y="48" width="5" height="18" fill="#5C7FA8"/><rect x="41" y="50" width="4.4" height="16" fill="#E9DFCD"/><rect x="45.4" y="46" width="5" height="20" fill="#8E5A4A"/><rect x="50.4" y="51" width="4" height="15" fill="#C9A65A"/>
<path d="M68 66l-1-8h12l-1 8z" fill="#E9E4DC"/><path d="M73 58q-6-10-11-8q4 4 9 8M73 58q2-12 8-12q-2 6-6 12M73 58q8-6 12-3q-5 2-10 3" fill="#5E9F5A" stroke="none"/>
<rect x="18" y="80" width="4.6" height="16" fill="#6E8E6A"/><rect x="22.6" y="78" width="5" height="18" fill="#D9C38A"/><rect x="27.6" y="82" width="4" height="14" fill="#B46A6A"/><rect x="31.6" y="79" width="5" height="17" fill="#4E6E8E"/><rect x="36.6" y="83" width="4.4" height="13" fill="#E9DFCD"/>
<rect x="58" y="84" width="24" height="12" rx="1" fill="#B9A586"/><rect x="58" y="106" width="22" height="12" rx="1" fill="#9C8B70"/><rect x="20" y="108" width="28" height="10" rx="1" fill="#C9B497"/></g>
<rect x="10" y="118" width="80" height="6" fill="#8A6444" stroke="#7E5A3C" stroke-width="1"/>`,
  plant: `${SHD(50, 135, 22)}<defs>${LG('hmRpp', [[0, '#C9C2B6'], [.55, '#EEEAE3'], [1, '#FBF9F5']], 1, 0)}<radialGradient id="hmRpl" cx=".7" cy=".3" r=".9"><stop offset="0" stop-color="#8CCB7E"/><stop offset=".6" stop-color="#559A55"/><stop offset="1" stop-color="#36703C"/></radialGradient></defs>
<path d="M50 104q-2-30-14-56M50 104q2-34 18-62M50 104q-6-22-26-34M50 104q8-24 30-30M50 104q0-40 0-80" stroke="#4A7A44" stroke-width="2" fill="none"/>
<g fill="url(#hmRpl)" stroke="#2F6235" stroke-width="1">
<path d="M36 48q-14-6-18 6q8 10 18-6z"/><path d="M68 42q14-8 20 4q-8 12-20-4z"/><path d="M24 70q-14-2-16 10q10 6 16-10z"/><path d="M80 74q14 0 16 12q-10 4-16-12z"/><path d="M50 24q-10-16 0-22q10 6 0 22z"/><path d="M42 66q-14-6-16 4q8 8 16-4z"/><path d="M60 60q12-8 18 2q-8 8-18-2z"/></g>
<path d="M28 52q4-1 8-4M74 46q5-2 10-1M50 20v-14" stroke="#B9E4A8" stroke-width="1" fill="none" opacity=".7"/>
<ellipse cx="50" cy="104" rx="21" ry="3.6" fill="#5A4234"/><path d="M28 104h44l-4.6 30q-.4 2-2.4 2H35q-2 0-2.4-2z" fill="url(#hmRpp)" stroke="#AFA696" stroke-width="1"/><path d="M27 103.4h46v3.6H27z" fill="#F7F4EF" stroke="#AFA696" stroke-width=".8"/>`,
  bench: `${SH}<rect x="8" y="46" width="84" height="10" rx="3" fill="#D9A56E" stroke="#9A6F4A" stroke-width="1.2"/><rect x="6" y="64" width="88" height="10" rx="3" fill="#E8B985" stroke="#9A6F4A" stroke-width="1.2"/><path d="M8 66h84" stroke="#F7D8B0" stroke-width="1.2"/><rect x="14" y="74" width="5" height="18" fill="#9A6F4A"/><rect x="81" y="74" width="5" height="18" fill="#9A6F4A"/><rect x="14" y="40" width="5" height="26" fill="#9A6F4A"/><rect x="81" y="40" width="5" height="26" fill="#9A6F4A"/>`,
  nstand: `${SHD(50, 94, 34)}<defs>${LG('hmRns', [[0, '#9C6E48'], [.6, '#B7865B'], [1, '#C99A6D']], 1, 0)}<radialGradient id="hmRng"><stop offset="0" stop-color="#FFE3A6" stop-opacity=".9"/><stop offset="1" stop-color="#FFE3A6" stop-opacity="0"/></radialGradient></defs>
<path d="M22 86l-1.6 8M78 86l1.6 8" stroke="#6E4B30" stroke-width="2.4" stroke-linecap="round"/>
<path d="M18 56h64l4 5H14z" fill="#D2A57A" stroke="#9A6E45" stroke-width="1"/><rect x="14" y="61" width="72" height="26" rx="1.4" fill="url(#hmRns)" stroke="#8A6040" stroke-width="1"/><path d="M14 74h72" stroke="#8A6040" stroke-width=".9"/><path d="M46 67.5h8M46 80.5h8" stroke="#E9CFA6" stroke-width="1.8" stroke-linecap="round"/>
<path d="M44 57l2-8h8l2 8z" fill="#DCCFB8"/><rect x="49" y="40" width="2" height="9" fill="#8C6A3E"/><path d="M38 40l3-14h18l3 14z" fill="#F4EAD6" stroke="#C9B48F" stroke-width=".8"/>`,
};
// What changes after dark: lamps on (their glow is the brightest thing in a room at night)
const ART_N = {
  lamp: ART.lamp.replace('url(#hmRls)', '#FFE7AE').replace('#FBF6EC', '#FFF4D2') + '<circle cx="20" cy="22" r="19" fill="url(#hmRnl)"/><defs><radialGradient id="hmRnl"><stop offset="0" stop-color="#FFE3A6" stop-opacity=".75"/><stop offset="1" stop-color="#FFE3A6" stop-opacity="0"/></radialGradient></defs><path d="M3.6 31h32.8l9 66H-5.4z" fill="#FFE3A6" opacity=".12"/>',
  nstand: ART.nstand.replace('#F4EAD6', '#FFE7AE') + '<circle cx="50" cy="34" r="24" fill="url(#hmRng)"/>',
};
const art = (k) => `<svg viewBox="${VB[k] || '0 0 100 100'}" aria-hidden="true">${(G && G.night && !G.lightsOff && ART_N[k]) || ART[k]}</svg>`;

/* ── what the festivals bring ── */
const LANTERN = '<svg viewBox="0 0 40 70" aria-hidden="true"><path d="M20 0V10" stroke="#9C6A16" stroke-width="2"/><rect x="13" y="9" width="14" height="5" rx="2" fill="#E8B04B"/><ellipse cx="20" cy="30" rx="15" ry="17" fill="#E5402E" stroke="#B5281C" stroke-width="2"/><path d="M14 16Q10 30 14 44M26 16Q30 30 26 44M20 13V47" stroke="#B5281C" stroke-width="1.5" fill="none"/><rect x="13" y="46" width="14" height="4" rx="2" fill="#E8B04B"/><path d="M17 50L15 64M20 50V66M23 50L25 64" stroke="#E8B04B" stroke-width="2" stroke-linecap="round"/></svg>';
const RABBIT = '<svg viewBox="0 0 60 52" aria-hidden="true"><ellipse cx="30" cy="30" rx="20" ry="13" fill="#FFF7F2" stroke="#E9B9A8" stroke-width="2"/><ellipse cx="20" cy="12" rx="4" ry="11" fill="#FFF7F2" stroke="#E9B9A8" stroke-width="2" transform="rotate(-12 20 12)"/><ellipse cx="28" cy="10" rx="4" ry="11" fill="#FFF7F2" stroke="#E9B9A8" stroke-width="2" transform="rotate(8 28 10)"/><circle cx="16" cy="27" r="2.2" fill="#E5402E"/><circle cx="18" cy="46" r="4" fill="#C99B74"/><circle cx="42" cy="46" r="4" fill="#C99B74"/></svg>';
const PUMPKIN = '<svg viewBox="0 0 50 46" aria-hidden="true"><path d="M25 8q2-6 6-6" stroke="#4F8E46" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="25" cy="27" rx="22" ry="17" fill="#FF9E3D" stroke="#C96A1C" stroke-width="2"/><path d="M25 10V44M13 13Q8 27 13 41M37 13Q42 27 37 41" stroke="#C96A1C" stroke-width="1.6" fill="none"/><path class="hm-jack" d="M15 22l4 4h-6zM35 22l-4 4h6zM16 33q9 6 18 0q-4 4-9 4t-9-4z" fill="#5A2E12"/></svg>';
const XTREE = '<svg viewBox="0 0 60 100" aria-hidden="true"><ellipse cx="30" cy="97" rx="22" ry="3.5" fill="rgba(60,30,20,.2)"/><rect x="25" y="80" width="10" height="16" fill="#9A6F4A"/><path d="M30 10L52 46H8Z" fill="#3E8E4A" stroke="#2E6E38" stroke-width="2"/><path d="M30 28L56 66H4Z" fill="#4FA35B" stroke="#2E6E38" stroke-width="2"/><path d="M30 46L58 84H2Z" fill="#5DB565" stroke="#2E6E38" stroke-width="2"/><path d="M30 2l3 7h7l-6 4 2 7-6-4-6 4 2-7-6-4h7z" fill="#FFD75E" stroke="#E8A32E" stroke-width="1.2"/><circle class="hm-bx" cx="22" cy="40" r="2.6" fill="#E5402E"/><circle class="hm-bx" cx="38" cy="56" r="2.6" fill="#7FB2EC"/><circle class="hm-bx" cx="20" cy="70" r="2.6" fill="#FFD75E"/><circle class="hm-bx" cx="42" cy="76" r="2.6" fill="#FF8FB3"/><circle class="hm-bx" cx="30" cy="62" r="2.6" fill="#B48CFF"/></svg>';
const SNOWMAN = '<svg viewBox="0 0 50 70" aria-hidden="true"><ellipse cx="25" cy="67" rx="16" ry="3" fill="rgba(60,30,20,.18)"/><circle cx="25" cy="50" r="16" fill="#FFFFFF" stroke="#C9D6E6" stroke-width="2"/><circle cx="25" cy="24" r="11" fill="#FFFFFF" stroke="#C9D6E6" stroke-width="2"/><rect x="16" y="6" width="18" height="10" rx="2" fill="#3A2F4F"/><rect x="12" y="15" width="26" height="3" rx="1.5" fill="#3A2F4F"/><circle cx="21" cy="22" r="1.6" fill="#3A2F4F"/><circle cx="29" cy="22" r="1.6" fill="#3A2F4F"/><path d="M25 26l8 2-8 1.5z" fill="#FF8A3C"/><path d="M14 34q11 5 22 0" stroke="#E5402E" stroke-width="4" fill="none" stroke-linecap="round"/></svg>';
const LION = '<svg viewBox="0 0 50 50" aria-hidden="true"><ellipse cx="25" cy="48" rx="19" ry="2.5" fill="rgba(60,30,20,.2)"/><rect x="8" y="36" width="34" height="11" rx="3" fill="#C9874A" stroke="#9A6F4A" stroke-width="2"/><circle cx="25" cy="21" r="17" fill="#E5402E" stroke="#B5281C" stroke-width="2"/><circle cx="25" cy="23" r="11" fill="#FFD75E" stroke="#E8A32E" stroke-width="2"/><circle cx="21" cy="20" r="2" fill="#3A2F4F"/><circle cx="29" cy="20" r="2" fill="#3A2F4F"/><path d="M20 27q5 4 10 0" stroke="#B5281C" stroke-width="2" fill="none"/><path d="M25 4v-3" stroke="#FFD75E" stroke-width="3" stroke-linecap="round"/></svg>';
const MAIL = '<svg viewBox="0 0 40 60" aria-hidden="true"><ellipse cx="20" cy="58" rx="9" ry="2" fill="rgba(60,30,20,.2)"/><rect x="18" y="26" width="4" height="32" fill="#9A6F4A"/><rect x="5" y="10" width="30" height="20" rx="8" fill="#E5402E" stroke="#B5281C" stroke-width="2"/><path d="M20 15c-2-3-6-1-5 2 1 2 5 4 5 4s4-2 5-4c1-3-3-5-5-2z" fill="#FFFFFF"/></svg>';
const PUMPKINLAMP = '<svg viewBox="0 0 40 90" aria-hidden="true"><ellipse cx="20" cy="88" rx="11" ry="2.4" fill="rgba(60,30,20,.2)"/><rect x="17.5" y="34" width="5" height="54" rx="1.5" fill="#5A4A3E"/><rect x="11" y="84" width="18" height="4" rx="1.5" fill="#4A3C32"/><path d="M20 12q1-5 5-6" stroke="#4F8E46" stroke-width="2.6" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="24" rx="15" ry="12" fill="#FF9E3D" stroke="#C96A1C" stroke-width="2"/><path d="M20 12v24M11 14q-4 10 0 20M29 14q4 10 0 20" stroke="#C96A1C" stroke-width="1.4" fill="none"/><path class="hm-jack" d="M12 21l3.5 3.5h-5zM28 21l-3.5 3.5h5zM12.5 29q7.5 5 15 0q-3.5 3.5-7.5 3.5t-7.5-3.5z" fill="#5A2E12"/><path d="M12.5 17q3-3 6-3" stroke="#FFF" stroke-width="1.6" stroke-linecap="round" opacity=".6" fill="none"/></svg>';
const MOONLAMP = '<svg viewBox="0 0 40 90" aria-hidden="true"><ellipse cx="20" cy="88" rx="11" ry="2.4" fill="rgba(60,30,20,.2)"/><rect x="17.5" y="40" width="5" height="48" rx="1.5" fill="#5A4A3E"/><rect x="11" y="84" width="18" height="4" rx="1.5" fill="#4A3C32"/><path d="M5 15L20 4 35 15Z" fill="#E5402E" stroke="#B5281C" stroke-width="1.8" stroke-linejoin="round"/><rect class="hm-bulbglass" x="8" y="15" width="24" height="24" rx="4" fill="#FFE9A8" stroke="#C9A24A" stroke-width="2"/><path d="M24 20a7.5 7.5 0 1 0 0 14 6 6 0 1 1 0-14z" fill="#F2B83A"/><path d="M11 19v6" stroke="#FFF" stroke-width="1.6" stroke-linecap="round" opacity=".7"/><path d="M20 39v2" stroke="#B5281C" stroke-width="2"/></svg>';
const LANTERNS = '<svg viewBox="0 0 100 60" aria-hidden="true"><ellipse cx="50" cy="58" rx="46" ry="2.2" fill="rgba(60,30,20,.18)"/><rect x="5" y="9" width="4" height="49" rx="1.5" fill="#6B4A3A"/><rect x="91" y="9" width="4" height="49" rx="1.5" fill="#6B4A3A"/><path d="M7 12q43 20 86 0" stroke="#6B4A3A" stroke-width="1.6" fill="none"/>' + [[28, 18], [50, 21], [72, 18]].map(([x, y]) => `<path d="M${x} ${y - 2}v4" stroke="#6B4A3A" stroke-width="1.2"/><rect x="${x - 5}" y="${y + 1}" width="10" height="2.4" rx="1" fill="#F2B83A"/><ellipse class="hm-bulbglass" cx="${x}" cy="${y + 10}" rx="8.5" ry="7" fill="#E5402E" stroke="#A82222" stroke-width="1.6"/><path d="M${x} ${y + 3.5}v13M${x - 4.5} ${y + 5}q-2 5 0 10M${x + 4.5} ${y + 5}q2 5 0 10" stroke="#B5281C" stroke-width="1" opacity=".55" fill="none"/><rect x="${x - 5}" y="${y + 16.6}" width="10" height="2.4" rx="1" fill="#F2B83A"/><path d="M${x} ${y + 19}v6" stroke="#F2B83A" stroke-width="1.6"/>`).join('') + '</svg>';
const POSTLAMP = '<svg viewBox="0 0 30 90" aria-hidden="true"><ellipse cx="15" cy="88" rx="10" ry="2.5" fill="rgba(60,30,20,.2)"/><rect x="13" y="22" width="4" height="66" fill="#5A5568"/><path class="hm-bulbglass" d="M6 10h18l-3 14H9z" fill="#FFE9A8" stroke="#B98A5E" stroke-width="2"/><rect x="5" y="6" width="20" height="5" rx="2" fill="#5A5568"/></svg>';
const BAT = '<svg viewBox="0 0 60 30" aria-hidden="true"><path d="M30 12c-4-6-10-8-16-6 3 2 4 5 3 8-4-2-9-1-12 2 5 0 9 3 10 7 3-4 8-5 15-4 7-1 12 0 15 4 1-4 5-7 10-7-3-3-8-4-12-2-1-3 0-6 3-8-6-2-12 0-16 6z" fill="#5B4A7A"/><circle cx="27" cy="13" r="1" fill="#FFD75E"/><circle cx="33" cy="13" r="1" fill="#FFD75E"/></svg>';
const BALLOON = (c, e) => `<svg viewBox="0 0 30 70" aria-hidden="true"><path d="M15 34Q10 50 16 68" stroke="#B98A5E" stroke-width="1.5" fill="none"/><path d="M15 32C5 24 2 16 6 9c3-5 9-5 9 0 0-5 6-5 9 0 4 7 1 15-9 23z" fill="${c}" stroke="${e}" stroke-width="2"/></svg>`;

/* ── seeds: what grows in the pots ──
   `unlock` = flowers picked before it can be planted; `fest` = only while that festival is on.
   Once planted a seed keeps growing whatever the date. */
const SEEDS = {
  daisy:     { n: '小雏菊', e: '🌼', col: '#FF8FB3', shape: 'daisy', unlock: 0 },
  sunflower: { n: '向日葵', e: '🌻', col: '#FFC24D', shape: 'sun', unlock: 0 },
  tulip:     { n: '郁金香', e: '🌷', col: '#FF6B7A', shape: 'cup', unlock: 3 },
  hydrangea: { n: '绣球花', e: '💠', col: '#8FB8FF', shape: 'cluster', unlock: 6 },
  lavender:  { n: '薰衣草', e: '🪻', col: '#A98BEA', shape: 'spike', unlock: 10 },
  moon:      { n: '月光花', e: '🌙', col: '#BFE6FF', shape: 'star5', unlock: 15, glow: 'moon', tip: '长出叶子以后，晚上会发蓝光' },
  peach:     { n: '桃花', e: '🌸', col: '#FFB3CB', shape: 'star5', fest: 'cny' },
  rose:      { n: '玫瑰', e: '🌹', col: '#FF4F70', shape: 'rose', fest: 'vday' },
  osman:     { n: '桂花', e: '🌼', col: '#FFC24D', shape: 'cluster', fest: 'midautumn' },
  pumpkin:   { n: '南瓜', e: '🎃', col: '#FF9E3D', shape: 'pumpkin', fest: 'halloween', tip: '最后会结出一个南瓜' },
  poin:      { n: '圣诞红', e: '🌺', col: '#E8483F', shape: 'poin', fest: 'xmas' },
  eternal:   { n: '永生花', e: '💐', col: '#FFD75E', shape: 'star5', fest: 'anniv', glow: 'gold', tip: '开金色的花，晚上发光' },
};
const SEED_ORDER = Object.keys(SEEDS);

/* ── festivals: the date dresses the house for free; the shop sells things that come out every year ── */
const FESTS = {
  cny:       { n: '春节', e: '🧧', say: '家门贴上了福字' },
  vday:      { n: '情人节', e: '💝', say: '天上飘着小爱心' },
  midautumn: { n: '中秋', e: '🥮', say: '晚上的月亮又大又圆' },
  halloween: { n: '万圣节', e: '🎃', say: '天黑以后有小蝙蝠飞过' },
  xmas:      { n: '圣诞', e: '🎄', say: '屋顶和花园下雪了' },
  anniv:     { n: '周年', e: '💞', say: '门口挂上了周年横幅' },
};
// Bought with 小窝币 through the 小窝's own purchase (decor-buy), so the wallet is one ledger.
// A festival piece is on sale from a week before its festival until a few days after, and once
// bought it comes out by itself every year at that festival.
const HOUSE = {
  hm_lv2:     { n: '升级成小平房', e: '🏠', price: 600, lv: 2, tip: '多一间卧室，花园 3 个花盆，宠物小屋' },
  hm_lv3:     { n: '升级成两层小楼', e: '🏡', price: 1500, lv: 3, needs: 'hm_lv2', tip: '厨房、楼梯、二楼卧室，阳台多 2 个花盆，池塘' },
  hm_lamp:    { n: '花园小路灯', e: '💡', price: 50, tip: '一直都在，晚上会亮' },
  hm_lantern: { n: '红灯笼一对', e: '🏮', price: 60, fest: 'cny', tip: '挂在屋檐，晚上会亮' },
  hm_couplet: { n: '春联', e: '🧧', price: 40, fest: 'cny', tip: '贴在门两边' },
  hm_lion:    { n: '舞狮摆件', e: '🦁', price: 90, fest: 'cny' },
  hm_arch:    { n: '爱心门框', e: '💗', price: 70, fest: 'vday', tip: '一圈爱心绕在门上' },
  hm_mailbox: { n: '情侣信箱', e: '💌', price: 80, fest: 'vday' },
  hm_rabbit:  { n: '兔子灯一对', e: '🐰', price: 60, fest: 'midautumn', tip: '晚上会亮' },
  hm_pumpkin: { n: '南瓜灯一对', e: '🎃', price: 50, fest: 'halloween', tip: '晚上会亮' },
  hm_xtree:   { n: '圣诞树', e: '🎄', price: 120, fest: 'xmas', tip: '换掉花园的小树，晚上会闪' },
  hm_lights:  { n: '屋檐彩灯', e: '✨', price: 60, fest: 'xmas', tip: '晚上会亮' },
  hm_snowman: { n: '雪人', e: '⛄', price: 80, fest: 'xmas' },
};

/* ── 🎨 布置 (2026-11-29: 「can help add more decoration for the garden and house so can design itself」, then 「can add all」) ──
   35 pieces in the house's own drawing language (a 100×100 box, soft fill, a darker outline of the same hue, one white
   highlight, a soft shadow under the feet), bought in 🎁 小店 (outside) or 🏠 房子 (inside) with 小窝币 through the 小窝's own purchase (one wallet;
   decor-buy charges an id once, so a small piece you may have several of has an id per copy: hm_d_bush, hm_d_bush_2…).
   🎨 布置 puts them anywhere: the garden and the lawn in front of the house (garden), any room's floor (room), a room's
   back wall (wall). Where each one stands is the house save's `deco`, { id: [x, y, flipped] }; a piece you own that is
   not in it is 收起. `w` is the width in % of the scene at the front of a floor, like the house's furniture (bench 8,
   table 11, bed 15); `foot` is the footprint you walk round ([half-width as a share of the drawing, depth]). */
const dzSH = (rx = 30) => `<ellipse cx="50" cy="94" rx="${rx}" ry="${(rx * .13).toFixed(1)}" fill="rgba(60,30,20,.2)"/>`;
// the real look's small parts: thin outlines in the part's own hue, one highlight (2026-12-06)
const dzLf = (x, y, rx, ry, rot, c = '#74B86C', e = '#3F7F45') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" stroke="${e}" stroke-width=".8" transform="rotate(${rot} ${x} ${y})"/><path d="M${x - rx * .7} ${y}h${rx * 1.3}" stroke="${e}" stroke-width=".5" opacity=".6" transform="rotate(${rot} ${x} ${y})"/>`;
const dzFl = (x, y, r, c, cc = '#FFD86E') => [0, 72, 144, 216, 288].map((a) => `<circle cx="${(x + Math.cos((a - 90) * Math.PI / 180) * r * .72).toFixed(1)}" cy="${(y + Math.sin((a - 90) * Math.PI / 180) * r * .72).toFixed(1)}" r="${(r * .52).toFixed(2)}" fill="${c}" stroke="rgba(0,0,0,.14)" stroke-width=".5"/>`).join('') + `<circle cx="${x}" cy="${y}" r="${(r * .36).toFixed(2)}" fill="${cc}"/><circle cx="${(x + r * .36).toFixed(1)}" cy="${(y - r * .5).toFixed(1)}" r="${(r * .16).toFixed(2)}" fill="#fff" opacity=".8"/>`;
const dzRs = (x, y, r, c = '#E8484F') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="rgba(0,0,0,.2)" stroke-width=".6"/><path d="M${x - r * .5} ${y}a${r * .5} ${r * .5} 0 1 1 ${r * .6} ${r * .4}M${x - r * .1} ${y - r * .3}a${r * .3} ${r * .3} 0 1 0 ${r * .3} ${r * .3}" stroke="rgba(0,0,0,.25)" stroke-width=".6" fill="none"/><circle cx="${x + r * .4}" cy="${y - r * .45}" r="${r * .2}" fill="#fff" opacity=".55"/>`;
const dzStar = (x, y, r, c) => { const p = []; for (let i = 0; i < 10; i++) { const a = (i * 36 - 90) * Math.PI / 180, q = i % 2 ? r * .45 : r; p.push(`${(x + Math.cos(a) * q).toFixed(1)},${(y + Math.sin(a) * q).toFixed(1)}`); } return `<path d="M${x} ${y - r - 3}v3" stroke="#7A6A55" stroke-width=".6"/><polygon points="${p.join(' ')}" fill="${c}" stroke="#C99A2E" stroke-width=".5"/>`; };
const dzHL = (d) => `<path d="${d}" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>`;
const dzFlower = (x, y, r, c, cc = '#FFE27A') => [0, 72, 144, 216, 288].map((a) => `<circle cx="${(x + Math.cos(a * Math.PI / 180) * r).toFixed(1)}" cy="${(y + Math.sin(a * Math.PI / 180) * r).toFixed(1)}" r="${(r * .75).toFixed(1)}" fill="${c}"/>`).join('') + `<circle cx="${x}" cy="${y}" r="${(r * .55).toFixed(1)}" fill="${cc}"/>`;
const dzRose = (x, y, r, c = '#FF5C7A', e = '#D63C5C') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${e}" stroke-width="1.6"/><path d="M${x - r * .5} ${y}q${r * .5} ${-r * .7} ${r} 0q${-r * .5} ${r * .5} ${-r} 0" fill="none" stroke="${e}" stroke-width="1.3"/>`;
// a 龟背竹 leaf: a heart-shaped outline with two splits a side, base at its stem, the tip pointing away (rotated by rot)
const dzMon = (x, y, k, rot, c) => { const P = [[0, -18], [9, -15], [14, -9], [6, -6], [15, -3], [16, 3], [7, 4], [14, 8], [10, 13], [3, 15], [0, 12]];
  const all = P.concat(P.slice(0, -1).reverse().map(([a, b]) => [-a, b])), d = 'M' + all.map(([a, b]) => `${(a * k).toFixed(1)} ${(b * k).toFixed(1)}`).join('L') + 'Z';
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="${d}" fill="${c}" stroke="#3F8F4F" stroke-width="2.2" stroke-linejoin="round"/><path d="M0 ${(12 * k).toFixed(1)}V${(-15 * k).toFixed(1)}" stroke="#3F8F4F" stroke-width="1.4"/><path d="M${(-8 * k).toFixed(1)} ${(-10 * k).toFixed(1)}l3 3" stroke="#fff" stroke-width="1.8" opacity=".6" stroke-linecap="round"/></g>`; };
const dzLeaf = (x, y, rx, ry, rot, c = '#6FBF73', e = '#3F8F4F') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" stroke="${e}" stroke-width="2" transform="rotate(${rot} ${x} ${y})"/>`;

const DECO = {
  // ── 花园 ─────────────────────────────────────────────────────────────────────────────────────────────
  swing: { n: '双人秋千', e: '🌸', foot: [.42, 1.4], max: 1, cat: 'garden', price: 120, w: 18, tip: '两个人可以一起坐上去荡', art:
    `${SHD(50, 94, 46)}<defs>${LG('hmDsw1', [[0, '#A87650'], [1, '#C99C70']], 1, 0)}${LG('hmDsw2', [[0, '#F2D6B3'], [.55, '#DDB283'], [1, '#B98A5C']])}${LG('hmDsw3', [[0, '#FFD6E2'], [1, '#F0A0BB']])}</defs>
<path d="M10 93L27 8M40 93L27 8" stroke="#7E5434" stroke-width="4.4" stroke-linecap="round"/><path d="M60 93L73 8M90 93L73 8" stroke="url(#hmDsw1)" stroke-width="4.4" stroke-linecap="round"/>
<path d="M41 91.6L27.8 11M91 91.6L74.2 11" stroke="#E7C49C" stroke-width=".9" stroke-linecap="round" opacity=".8"/>
<path d="M15.6 66h22.8M65.6 66h22.8" stroke="#8A5F3B" stroke-width="2.4" stroke-linecap="round"/>
<rect x="16" y="2" width="68" height="8" rx="3" fill="url(#hmDsw2)" stroke="#8C6440" stroke-width="1"/><path d="M19 3.7h58" stroke="#FFF4E2" stroke-width="1.1" stroke-linecap="round" opacity=".85"/>
${dzLf(31, 3.5, 4.4, 1.7, -16)}${dzLf(69, 3.5, 4.4, 1.7, 16)}${dzLf(43, 2.5, 3.4, 1.4, 12)}${dzFl(23.5, 3, 3, '#FF9DBC')}${dzFl(77, 3, 3, '#FFD36E', '#fff')}${dzFl(52, 2.4, 2.3, '#fff', '#FFC94D')}
<g class="hm-dz-u-swg"><path d="M32 10V71M68 10V71" stroke="#8C6A48" stroke-width="1.5"/><path d="M32.7 10V71M68.7 10V71" stroke="#E2C8A4" stroke-width=".5"/>
<rect x="23" y="69.5" width="54" height="6" rx="2.6" fill="url(#hmDsw3)" stroke="#D27C9C" stroke-width="1"/><path d="M24.4 75.4h51.2l-1.6 3H26z" fill="#D9809F"/><path d="M27 71.1h38" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".8"/></g>` },
  picnic: { n: '野餐垫', e: '🧺', foot: null, max: 1, cat: 'garden', price: 80, w: 18, flat: true, tip: '格子野餐垫和一篮水果', art:
    `${SHD(50, 92, 48, 0)}<defs>${LG('hmDpc1', [[0, '#FFF9F0'], [1, '#F2E6D3']])}${LG('hmDpc2', [[0, '#D9A066'], [1, '#B07A45']], 1, 0)}</defs>
<path d="M12 70h76l9 21H3z" fill="url(#hmDpc1)" stroke="#D8C6AA" stroke-width=".9" stroke-linejoin="round"/>
<path d="M21 70l-7 21M33 70l-4 21M45 70l-1.4 21M57 70l1.4 21M69 70l4 21M81 70l7 21" stroke="#E5737A" stroke-width="3.2" opacity=".55"/>
<path d="M10.2 74.5h79.6M7.8 80h84.4M5.2 86h89.6" stroke="#E5737A" stroke-width="2.6" opacity=".5"/>
<path d="M3 91h94l-.8 2.2H3.8z" fill="#D9C4A4"/>
<path d="M57 68q-1-10 10-10t10 10" fill="none" stroke="#8E6036" stroke-width="1.6"/><path d="M55 68h24l-2.6 12H57.6z" fill="url(#hmDpc2)" stroke="#8E6036" stroke-width=".9"/><path d="M56.4 72h21.4M57 76h20" stroke="#8E6036" stroke-width=".7" opacity=".6"/>
<circle cx="61" cy="66.2" r="3.2" fill="#E8484F"/><circle cx="66.5" cy="65" r="3.2" fill="#F05A5F"/><circle cx="72" cy="66.4" r="2.9" fill="#F7C548"/><path d="M61.4 63.4l.8-2M66.8 62.2l.6-2" stroke="#6B4A2A" stroke-width=".8"/><circle cx="62" cy="65" r=".9" fill="#fff" opacity=".7"/><circle cx="67.6" cy="63.8" r=".9" fill="#fff" opacity=".7"/>
<path d="M27 76h7l-1 6h-5zM37 77h7l-1 6h-5z" fill="#fff" stroke="#BFB3A3" stroke-width=".7"/><path d="M28 77.4h5M38 78.4h5" stroke="#F4A23A" stroke-width="1.6"/>` },
  parasol: { n: '遮阳伞小桌', e: '⛱️', foot: [.4, 1.4], max: 1, cat: 'garden', price: 100, w: 17, tip: '一张小圆桌，两把椅子，一把条纹伞', art:
    `${SHD(50, 94, 44)}<defs>${LG('hmDps1', [[0, '#FFFFFF'], [1, '#E8E1D6']])}${LG('hmDps2', [[0, '#FF9A8E'], [1, '#E2625A']])}${LG('hmDps3', [[0, '#F6F1E8'], [1, '#D8CFC1']], 1, 0)}</defs>
<path d="M10 30Q50 0 90 30Q84 34 78 30Q72 34 66 30Q60 34 54 30Q48 34 42 30Q36 34 30 30Q24 34 18 30Q14 33 10 30z" fill="url(#hmDps1)" stroke="#C9BFB1" stroke-width=".9" stroke-linejoin="round"/>
<path d="M50 6L18 30Q24 34 30 30zM50 6L42 30Q48 34 54 30zM50 6L66 30Q72 34 78 30z" fill="url(#hmDps2)" stroke="#C4524B" stroke-width=".6" stroke-linejoin="round"/>
<path d="M50 6Q72 12 84 26" stroke="#fff" stroke-width="1.6" fill="none" opacity=".55" stroke-linecap="round"/><circle cx="50" cy="5.4" r="1.8" fill="#D9D2C6" stroke="#A39888" stroke-width=".6"/>
<rect x="49.1" y="30" width="1.8" height="58" fill="#9AA1A9"/><path d="M50.4 30v58" stroke="#E6EAEE" stroke-width=".5"/>
<path d="M14 54v36M12 54h4" stroke="#B9875B" stroke-width="2.2" stroke-linecap="round"/><path d="M14 74h14l1.6 3H14z" fill="#D9A56E" stroke="#8C6440" stroke-width=".8"/><path d="M15 77v13M28 77v13" stroke="#8C6440" stroke-width="1.8" stroke-linecap="round"/><rect x="13" y="56" width="3" height="16" rx="1" fill="#E8B985" stroke="#8C6440" stroke-width=".6"/>
<path d="M86 54v36M84 54h4" stroke="#C99467" stroke-width="2.2" stroke-linecap="round"/><path d="M86 74H72l-1.6 3H86z" fill="#E8B985" stroke="#8C6440" stroke-width=".8"/><path d="M85 77v13M72 77v13" stroke="#8C6440" stroke-width="1.8" stroke-linecap="round"/><rect x="84" y="56" width="3" height="16" rx="1" fill="#F2C896" stroke="#8C6440" stroke-width=".6"/>
<path d="M36 66h28l-2 4H38z" fill="url(#hmDps3)" stroke="#AFA494" stroke-width=".8"/><ellipse cx="50" cy="66" rx="14" ry="2.6" fill="#FBF8F2" stroke="#AFA494" stroke-width=".8"/><path d="M50 70v20M43 92h14" stroke="#7E858D" stroke-width="2" stroke-linecap="round"/>
<path d="M41 56h5l-.8 9.2h-3.4zM55 56h5l-.8 9.2h-3.4z" fill="#FFF3B0" stroke="#C9B26A" stroke-width=".6" opacity=".95"/><path d="M41.4 59h4.2M55.4 59h4.2" stroke="#F6D24A" stroke-width="2.4"/><path d="M45 56l2.6-5M57 56l2.4-5" stroke="#FF7FA8" stroke-width=".9"/>` },
  fountain: { n: '小喷泉', e: '⛲', foot: [.42, 1.6], max: 1, cat: 'garden', price: 150, w: 8.5, tip: '水一直在流', art:
    `${SHD(50, 94, 42)}<defs>${LG('hmDft1', [[0, '#C7BFB2'], [.6, '#E3DDD2'], [1, '#F1ECE4']], 1, 0)}${LG('hmDft2', [[0, '#CDEFFC'], [1, '#7FC6E6']])}</defs>
<path d="M9 72Q50 63 91 72L87 90Q50 96 13 90z" fill="url(#hmDft1)" stroke="#9C9384" stroke-width="1"/><path d="M14 80Q50 74 86 80" stroke="#B3AA9C" stroke-width=".8" fill="none"/>
<ellipse cx="50" cy="72" rx="41" ry="6" fill="#F4F0E9" stroke="#A79E90" stroke-width=".9"/><ellipse cx="50" cy="72.8" rx="36" ry="4" fill="url(#hmDft2)"/>
<g class="hm-dz-u-rip"><ellipse cx="50" cy="73" rx="10" ry="1.4" fill="none" stroke="#fff" stroke-width=".7" opacity=".7"/><ellipse cx="30" cy="73.4" rx="5" ry=".8" fill="none" stroke="#fff" stroke-width=".6" opacity=".6"/><ellipse cx="70" cy="73.4" rx="5" ry=".8" fill="none" stroke="#fff" stroke-width=".6" opacity=".6"/></g>
<path d="M44 46h12l2 26H42z" fill="url(#hmDft1)" stroke="#9C9384" stroke-width=".9"/>
<path d="M25 44Q50 38 75 44L71 52Q50 57 29 52z" fill="url(#hmDft1)" stroke="#9C9384" stroke-width=".9"/><ellipse cx="50" cy="44" rx="25" ry="3.8" fill="#F4F0E9" stroke="#A79E90" stroke-width=".8"/><ellipse cx="50" cy="44.5" rx="21" ry="2.4" fill="url(#hmDft2)"/>
<path d="M47 30h6l1 13h-8z" fill="#E7E1D7" stroke="#9C9384" stroke-width=".8"/><circle cx="50" cy="28.6" r="3" fill="#EFEAE2" stroke="#9C9384" stroke-width=".8"/><circle cx="51" cy="27.6" r=".9" fill="#fff"/>
<g class="hm-dz-u-water" fill="none" stroke="#A8DDF3" stroke-width="1.5" stroke-linecap="round"><path d="M50 26Q40 22 33 43"/><path d="M50 26Q60 22 67 43"/><path d="M27 48Q19 54 17 71"/><path d="M73 48Q81 54 83 71"/></g>
<path d="M60 47q8 1 10 4" stroke="#fff" stroke-width="1.2" fill="none" opacity=".6"/>` },
  birdhouse: { n: '小鸟屋', e: '🐦', foot: [.12, .5], max: 2, cat: 'garden', price: 40, w: 5, tip: '有时候会有小鸟停在上面', art:
    `${SHD(50, 94, 24)}<defs>${LG('hmDbh1', [[0, '#C9925E'], [1, '#E9BC8A']], 1, 0)}${LG('hmDbh2', [[0, '#E86F63'], [1, '#C24F45']])}</defs>
<path d="M47 94V50h6v44z" fill="url(#hmDbh1)" stroke="#8A5E3A" stroke-width=".9"/><path d="M51.6 52v40" stroke="#F4D3AA" stroke-width=".7"/>
<path d="M30 48V30l20-14 20 14v18z" fill="url(#hmDbh1)" stroke="#8A5E3A" stroke-width="1"/><path d="M30 48h40v3H30z" fill="#9C6B43"/>
<path d="M24 32L50 12l26 20-3 3-23-17-23 17z" fill="url(#hmDbh2)" stroke="#9E3D35" stroke-width=".9" stroke-linejoin="round"/><path d="M52 15l20 15" stroke="#FFB0A6" stroke-width="1" opacity=".8"/>
<circle cx="50" cy="33" r="5" fill="#3D2A1C"/><path d="M46.6 30.4a5 5 0 0 1 6.6-1" stroke="#8A5E3A" stroke-width="1" fill="none"/><path d="M50 42v5" stroke="#8A5E3A" stroke-width="1.6" stroke-linecap="round"/>
<g class="hm-dz-u-bird"><ellipse cx="60" cy="18" rx="6" ry="4.4" fill="#6FA8DC" stroke="#3F6F9E" stroke-width=".8"/><circle cx="64.6" cy="14.6" r="3.2" fill="#7DB5E6" stroke="#3F6F9E" stroke-width=".8"/><path d="M67.4 14.4l3 1-3 1z" fill="#F4A23A"/><circle cx="65.4" cy="13.8" r=".8" fill="#1E2430"/><path d="M55 19l-5 2 5 0z" fill="#3F6F9E"/><ellipse cx="62" cy="19.6" rx="3" ry="2" fill="#F7E3C6"/></g>` },
  flowerbed: { n: '小花坛', e: '🌷', foot: [.44, 1.2], max: 3, cat: 'garden', price: 60, w: 9, tip: '木头花坛，开满五颜六色的花', art:
    `${SHD(50, 94, 44)}<defs>${LG('hmDfb1', [[0, '#B8875A'], [1, '#D9A774']], 1, 0)}</defs>
<path d="M10 66h80v26H10z" fill="url(#hmDfb1)" stroke="#8A5E3A" stroke-width="1"/><path d="M10 74.6h80M10 83.3h80" stroke="#8A5E3A" stroke-width=".8" opacity=".7"/><path d="M12 68h76" stroke="#F2D1A6" stroke-width="1"/>
<path d="M8 63h84v4H8z" fill="#C99467" stroke="#8A5E3A" stroke-width=".9"/><path d="M12 64.2h76" stroke="#F6DDB8" stroke-width=".8"/>
<path d="M12 63q38-6 76 0" fill="#6B4A32"/>
${dzLf(18, 56, 5, 2, -40)}${dzLf(30, 52, 5.4, 2.1, 30)}${dzLf(44, 55, 5, 2, -20)}${dzLf(58, 52, 5.4, 2.1, 35)}${dzLf(72, 55, 5, 2, -30)}${dzLf(84, 54, 5, 2, 40)}
<path d="M20 62V48M32 62V42M46 62V46M60 62V40M74 62V46M84 62V50" stroke="#4E9150" stroke-width="1.2"/>
${dzFl(20, 46, 4, '#FF8FB3')}${dzFl(32, 40, 4.4, '#FFD36E', '#fff')}${dzFl(46, 44, 4, '#B8A6F5')}${dzFl(60, 38, 4.6, '#FF7A7A')}${dzFl(74, 44, 4, '#fff', '#FFC94D')}${dzFl(85, 48, 3.6, '#FF9DBC')}` },
  sakura: { n: '樱花树', e: '🌸', foot: [.12, 1], max: 2, cat: 'garden', price: 150, w: 12, tip: '春天花开得最满，花瓣会飘', art:
    `${SHD(50, 94, 30)}<defs>${LG('hmDsk1', [[0, '#6E4A33'], [1, '#9A6C4C']], 1, 0)}</defs>
<path d="M45 94q2-20 0-34q-6-10-16-14M51 60q8-8 18-10M47 70q-10-4-14-12M53 94q-1-18 1-32" fill="none" stroke="url(#hmDsk1)" stroke-width="6" stroke-linecap="round"/><path d="M52 92q-1-16 1-30" stroke="#B88C69" stroke-width="1.2" fill="none"/>
<path d="M36 94h22" stroke="#5E3F2B" stroke-width="2" stroke-linecap="round"/>
<g class="hm-dz-u-bloom"><circle class="hm-dz-u-b3" fill="#F497B6" cx="28" cy="40" r="15"/><circle class="hm-dz-u-b3" fill="#F497B6" cx="72" cy="40" r="14"/><circle class="hm-dz-u-b2" fill="#FFB5CC" cx="40" cy="28" r="17"/><circle class="hm-dz-u-b2" fill="#FFB5CC" cx="62" cy="26" r="16"/><circle class="hm-dz-u-b2" fill="#FFB5CC" cx="22" cy="50" r="10"/><circle class="hm-dz-u-b2" fill="#FFB5CC" cx="80" cy="50" r="10"/><circle class="hm-dz-u-b1" fill="#FFD3E1" cx="54" cy="16" r="12"/><circle class="hm-dz-u-b1" fill="#FFD3E1" cx="70" cy="32" r="10"/><circle class="hm-dz-u-b1" fill="#FFD3E1" cx="42" cy="20" r="9"/><circle class="hm-dz-u-b2" fill="#FFB5CC" cx="50" cy="44" r="13"/>
<g class="hm-dz-u-b0" fill="#fff" opacity=".85"><circle cx="34" cy="26" r="1.6"/><circle cx="58" cy="14" r="1.6"/><circle cx="74" cy="38" r="1.6"/><circle cx="26" cy="46" r="1.6"/><circle cx="64" cy="44" r="1.6"/><circle cx="46" cy="36" r="1.4"/></g></g>
<g class="hm-dz-u-snow"><path d="M30 46q-2-6 4-4M62 52q4-4 8-2M44 60q-4-2-2 2" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>
<g class="hm-dz-u-pet"><ellipse cx="30" cy="60" rx="1.6" ry="1" fill="#FFB7CF"/><ellipse cx="66" cy="62" rx="1.6" ry="1" fill="#FFC7DA"/><ellipse cx="78" cy="68" rx="1.4" ry=".9" fill="#FFB7CF"/></g>` },
  bush: { n: '圆圆灌木', e: '🌳', foot: [.3, .8], max: 3, cat: 'garden', price: 50, w: 5, tip: '修成圆球的小灌木，开着小白花', art:
    `${SHD(50, 94, 38)}<defs><radialGradient id="hmDbu" cx=".66" cy=".28" r=".9"><stop offset="0" stop-color="#9FD38E"/><stop offset=".55" stop-color="#6DAF66"/><stop offset="1" stop-color="#3F7F45"/></radialGradient></defs>
<path d="M12 90q-6-18 8-28q-2-16 16-18q8-14 24-6q18-4 22 12q14 8 6 26q4 10-6 14z" fill="url(#hmDbu)" stroke="#3B7442" stroke-width="1"/>
<path d="M28 66q8-6 16 0M52 54q8-6 16 0M40 80q8-5 16 0M64 74q6-5 14 0" stroke="#4E9150" stroke-width="1" fill="none" opacity=".7"/>
<path d="M58 44q12 2 16 12" stroke="#D4F0C4" stroke-width="2" fill="none" stroke-linecap="round" opacity=".6"/>
<g class="hm-dz-u-flw">${dzFl(30, 60, 2.2, '#fff', '#FFD36E')}${dzFl(56, 50, 2.2, '#fff', '#FFD36E')}${dzFl(70, 70, 2.2, '#fff', '#FFD36E')}${dzFl(42, 78, 2, '#fff', '#FFD36E')}${dzFl(80, 56, 2, '#fff', '#FFD36E')}</g>` },
  mushlamp: { n: '蘑菇小灯', e: '🍄', foot: [.3, .6], max: 3, cat: 'garden', price: 40, w: 4, glow: true, tip: '两只小蘑菇，晚上会亮', art:
    `${SHD(50, 94, 34)}<defs>${LG('hmDml1', [[0, '#FF8A7E'], [1, '#D9473F']])}<radialGradient id="hmDmlg"><stop offset="0" stop-color="#FFE7A8" stop-opacity=".85"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient></defs>
<ellipse class="hm-dz-u-glow" cx="50" cy="66" rx="48" ry="30" fill="url(#hmDmlg)"/>
<path d="M30 94V64q0-4 4-4h4q4 0 4 4v30z" fill="#F7EFE2" stroke="#BFAF98" stroke-width=".9"/><path d="M40 64v28" stroke="#fff" stroke-width="1" opacity=".8"/>
<path d="M12 64Q14 36 36 34Q58 36 60 64z" fill="url(#hmDml1)" stroke="#A8352E" stroke-width="1"/><path d="M14 64q22 6 46 0" fill="#F2D7C0" stroke="#BFAF98" stroke-width=".8"/>
<circle cx="26" cy="50" r="3.6" fill="#FFF6EC"/><circle cx="40" cy="42" r="3" fill="#FFF6EC"/><circle cx="50" cy="54" r="3.2" fill="#FFF6EC"/><path d="M42 38q10 2 14 12" stroke="#fff" stroke-width="1.8" fill="none" opacity=".55" stroke-linecap="round"/>
<path d="M64 94V76q0-3 3-3h3q3 0 3 3v18z" fill="#F7EFE2" stroke="#BFAF98" stroke-width=".9"/>
<path d="M54 76Q56 58 68.5 57Q81 58 83 76z" fill="url(#hmDml1)" stroke="#A8352E" stroke-width="1"/><path d="M56 76q12 4 26 0" fill="#F2D7C0" stroke="#BFAF98" stroke-width=".8"/><circle cx="64" cy="66" r="2.2" fill="#FFF6EC"/><circle cx="74" cy="64" r="2" fill="#FFF6EC"/>` },
  lights: { n: '花园串灯', e: '💡', foot: null, max: 2, cat: 'garden', price: 90, w: 15, glow: true, walk: true, tip: '两根木柱拉一串小灯泡，晚上亮起来', art:
    `${SHD(10, 94, 8)}${SHD(90, 94, 8)}<defs>${LG('hmDli1', [[0, '#9C6B43'], [1, '#C99467']], 1, 0)}</defs>
<path d="M8 94V24h4v70zM88 94V24h4v70z" fill="url(#hmDli1)" stroke="#7A5233" stroke-width=".8"/><path d="M11 26v66M91 26v66" stroke="#E9C59B" stroke-width=".6"/><path d="M7 24h6M87 24h6" stroke="#7A5233" stroke-width="1.6" stroke-linecap="round"/>
<path d="M10 28Q50 52 90 28" stroke="#4A4A4A" stroke-width=".8" fill="none"/>
<g class="hm-dz-u-tw"><g><circle cx="20" cy="35.4" r="2.6" fill="#FFD36E"/><circle cx="30" cy="40.6" r="2.6" fill="#FF8FB3"/><circle cx="40" cy="43.8" r="2.6" fill="#8FD3FF"/><circle cx="50" cy="44.9" r="2.6" fill="#FFD36E"/><circle cx="60" cy="43.8" r="2.6" fill="#B6E388"/><circle cx="70" cy="40.6" r="2.6" fill="#FF8FB3"/><circle cx="80" cy="35.4" r="2.6" fill="#8FD3FF"/></g>
<g fill="#fff" opacity=".8"><circle cx="20.8" cy="34.6" r=".7"/><circle cx="30.8" cy="39.8" r=".7"/><circle cx="40.8" cy="43" r=".7"/><circle cx="50.8" cy="44.1" r=".7"/><circle cx="60.8" cy="43" r=".7"/><circle cx="70.8" cy="39.8" r=".7"/><circle cx="80.8" cy="34.6" r=".7"/></g></g>` },
  pinwheel: { n: '彩色小风车', e: '🌀', foot: null, max: 3, cat: 'garden', price: 30, w: 3.8, walk: true, tip: '有风的时候会转', art:
    `${SHD(50, 94, 16)}
<path d="M48.8 94V34h2.4v60z" fill="#E8DCC8" stroke="#A89676" stroke-width=".7"/><path d="M50.6 36v56" stroke="#fff" stroke-width=".5"/>
<g class="hm-dz-u-pin"><path d="M50 30L50 6Q66 10 50 30z" fill="#FF8FB3" stroke="#D9558C" stroke-width=".8"/><path d="M50 30L74 30Q70 46 50 30z" fill="#FFD36E" stroke="#D9A33A" stroke-width=".8"/><path d="M50 30L50 54Q34 50 50 30z" fill="#8FD3FF" stroke="#4E9CC9" stroke-width=".8"/><path d="M50 30L26 30Q30 14 50 30z" fill="#B6E388" stroke="#6FA84E" stroke-width=".8"/>
<path d="M52 10q6 4 2 12" stroke="#fff" stroke-width="1.2" fill="none" opacity=".7"/></g><circle cx="50" cy="30" r="2.2" fill="#fff" stroke="#A89676" stroke-width=".8"/>` },
  barrow: { n: '花推车', e: '🌼', foot: [.42, 1.2], max: 1, cat: 'garden', price: 60, w: 8, tip: '一车子的花', art:
    `${SHD(50, 94, 44)}<defs>${LG('hmDba1', [[0, '#C9925E'], [1, '#E7B884']], 1, 0)}</defs>
<path d="M60 74l32-14" stroke="#8A5E3A" stroke-width="3" stroke-linecap="round"/><path d="M70 76l2 16M58 76l-1 16" stroke="#7A5233" stroke-width="2.4" stroke-linecap="round"/>
<path d="M14 54h56l-6 24H22z" fill="url(#hmDba1)" stroke="#8A5E3A" stroke-width="1"/><path d="M16 62h52M18 70h48" stroke="#8A5E3A" stroke-width=".8" opacity=".7"/><path d="M16 56h52" stroke="#F4D3AA" stroke-width="1"/>
<circle cx="26" cy="84" r="9" fill="#5E4330" stroke="#3E2A1D" stroke-width="1"/><circle cx="26" cy="84" r="5" fill="#9C7A5C"/><circle cx="26" cy="84" r="1.6" fill="#3E2A1D"/><path d="M30 77a8 8 0 0 1 4 5" stroke="#B89A7C" stroke-width="1" fill="none"/>
${dzLf(20, 50, 5, 2, -30)}${dzLf(34, 46, 5, 2, 20)}${dzLf(50, 48, 5, 2, -20)}${dzLf(64, 48, 5, 2, 30)}
${dzFl(20, 46, 4.4, '#FF8FB3')}${dzFl(32, 40, 4.6, '#FFD36E', '#fff')}${dzFl(44, 46, 4.2, '#fff', '#FFC94D')}${dzFl(56, 40, 4.6, '#FF7A7A')}${dzFl(66, 46, 4, '#B8A6F5')}${dzFl(40, 34, 3.6, '#FF9DBC')}` },
  scarecrow: { n: '稻草人', e: '🌾', foot: [.2, .6], max: 1, cat: 'garden', price: 60, w: 6, tip: '帮你们看着花园', art:
    `${SHD(50, 94, 22)}<defs>${LG('hmDsc1', [[0, '#7FA6D6'], [1, '#A9C6EA']], 1, 0)}</defs>
<g class="hm-dz-u-sway"><path d="M48.5 94V30h3v64z" fill="#8A5E3A"/><path d="M14 46h72" stroke="#8A5E3A" stroke-width="3" stroke-linecap="round"/>
<path d="M34 42h32l4 28H30z" fill="url(#hmDsc1)" stroke="#4F78A8" stroke-width="1"/><path d="M38 42v28M50 42v28M62 42v28M32 52h36M31 62h38" stroke="#E76F6F" stroke-width="1.2" opacity=".55"/>
<path d="M34 43L16 47l1 6 18-3zM66 43l18 4-1 6-18-3z" fill="url(#hmDsc1)" stroke="#4F78A8" stroke-width=".9"/>
<path d="M12 46l-4-2M12 49l-5 1M12 52l-4 3M88 46l4-2M88 49l5 1M88 52l4 3M38 70l-2 6M46 70l-1 7M54 70l1 7M62 70l2 6" stroke="#E2B65C" stroke-width="1.6" stroke-linecap="round"/>
<circle cx="50" cy="32" r="10" fill="#E9D3A8" stroke="#B89A6A" stroke-width="1"/><path d="M45 31l2 2M47 31l-2 2M53 31l2 2M55 31l-2 2M45 37q5 3 10 0" stroke="#5E4330" stroke-width="1" fill="none"/><circle cx="44" cy="35" r="1.6" fill="#F4A3A3" opacity=".7"/><circle cx="56" cy="35" r="1.6" fill="#F4A3A3" opacity=".7"/>
<path d="M34 25h32l-3-4H37z" fill="#D9B45E" stroke="#A8862E" stroke-width=".9"/><path d="M41 21q1-9 9-9t9 9z" fill="#E7C46E" stroke="#A8862E" stroke-width=".9"/><path d="M41 19h18" stroke="#E76F6F" stroke-width="1.8"/></g>` },
  rosearch: { n: '玫瑰拱门', e: '🌹', foot: null, max: 1, cat: 'garden', price: 120, w: 9.5, walk: true, tip: '可以从下面走过去', art:
    `${SHD(14, 94, 8)}${SHD(86, 94, 8)}<defs>${LG('hmDra1', [[0, '#E9E4DA'], [1, '#FFFFFF']], 1, 0)}</defs>
<path d="M10 94V40Q10 8 50 8Q90 8 90 40V94h-6V40Q84 14 50 14Q16 14 16 40V94z" fill="url(#hmDra1)" stroke="#B5ADA0" stroke-width="1"/>
<path d="M10 54h6M10 68h6M10 82h6M84 54h6M84 68h6M84 82h6M18 30l-6-4M82 30l6-4M50 8v6" stroke="#B5ADA0" stroke-width="1.2"/>
<path d="M13 92q-6-20 2-38q4-24 26-36q20-6 34 6q14 12 12 30q4 20-2 36" fill="none" stroke="#4E9150" stroke-width="1.4"/>
${dzLf(14, 70, 4.4, 1.8, -50)}${dzLf(18, 46, 4.4, 1.8, 40)}${dzLf(30, 20, 4.4, 1.8, -20)}${dzLf(62, 13, 4.4, 1.8, 20)}${dzLf(82, 30, 4.4, 1.8, 60)}${dzLf(86, 58, 4.4, 1.8, -40)}${dzLf(84, 80, 4.4, 1.8, 40)}${dzLf(12, 86, 4, 1.6, 30)}
${dzRs(13, 60, 3.6)}${dzRs(20, 34, 3.8)}${dzRs(40, 12, 3.6)}${dzRs(56, 10, 3.2, '#FF9DBC')}${dzRs(76, 20, 3.8)}${dzRs(87, 44, 3.6, '#FF9DBC')}${dzRs(86, 70, 3.4)}${dzRs(14, 80, 3.2, '#FF9DBC')}` },
  // ── 屋里 ─────────────────────────────────────────────────────────────────────────────────────────────
  ruground: { n: '圆地毯', e: '🧶', foot: null, max: 2, cat: 'room', price: 50, w: 13, flat: true, tip: '软软的，铺在地上', art:
    `<defs><radialGradient id="hmDrg" cx=".6" cy=".4" r=".7"><stop offset="0" stop-color="#F6E4D4"/><stop offset="1" stop-color="#E2C3AE"/></radialGradient></defs>
<ellipse cx="50" cy="83" rx="47" ry="11" fill="url(#hmDrg)" stroke="#C49A82" stroke-width=".9"/><ellipse cx="50" cy="83" rx="37" ry="8.2" fill="none" stroke="#D7A48D" stroke-width="2.2"/><ellipse cx="50" cy="83" rx="25" ry="5.6" fill="#F0C9C0" stroke="#D7A48D" stroke-width="1"/><ellipse cx="50" cy="83" rx="12" ry="2.8" fill="none" stroke="#E2A79C" stroke-width="1.6"/>
<path d="M30 76q20-3 40 0" stroke="#fff" stroke-width="1.4" fill="none" opacity=".5"/>
<path d="M8 87l-3 2M14 91l-2 3M24 93.4l-1 3M36 94.6v3M50 95v3M64 94.6v3M76 93.4l1 3M86 91l2 3M92 87l3 2" stroke="#C49A82" stroke-width="1" stroke-linecap="round"/>` },
  rugheart: { n: '爱心地毯', e: '💗', foot: null, max: 2, cat: 'room', price: 60, w: 11, flat: true, tip: '一颗粉色的大爱心', art:
    `<defs>${LG('hmDrh', [[0, '#FFC2D4'], [1, '#F08FAE']])}</defs>
<path d="M50 96Q14 84 10 78Q4 70 16 66Q28 62 50 72Q72 62 84 66Q96 70 90 78Q86 84 50 96z" fill="url(#hmDrh)" stroke="#D9668A" stroke-width="1"/>
<path d="M50 91Q22 82 18 78Q14 72 22 70Q32 68 50 76Q68 68 78 70Q86 72 82 78Q78 82 50 91z" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="2.4 1.8" opacity=".75"/>
<path d="M62 69q12-3 18 0" stroke="#fff" stroke-width="1.6" fill="none" opacity=".6" stroke-linecap="round"/>` },
  beanbag: { n: '懒人沙发', e: '🛋️', foot: [.42, 1.2], max: 2, cat: 'room', price: 60, w: 9, tip: '一坐就陷进去', art:
    `${SHD(50, 94, 38)}<defs><radialGradient id="hmDbb" cx=".66" cy=".28" r=".85"><stop offset="0" stop-color="#FFD2B4"/><stop offset=".55" stop-color="#F3A27C"/><stop offset="1" stop-color="#CF7350"/></radialGradient></defs>
<g class="hm-dz-u-bag"><path d="M14 90Q6 72 20 56Q32 40 52 42Q74 44 84 60Q94 76 86 90Q50 98 14 90z" fill="url(#hmDbb)" stroke="#B9623F" stroke-width="1"/>
<path d="M26 66q18 9 46 3M34 54q10 5 26 3M22 82q28 6 56 0" stroke="#C9704D" stroke-width="1" fill="none" opacity=".55"/><path d="M60 47q14 4 18 13" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".55"/></g>` },
  piano: { n: '小钢琴', e: '🎹', foot: [.44, 1.6], max: 1, cat: 'room', price: 180, w: 11, tip: '立式钢琴和一张小凳子', art:
    `${SHD(50, 94, 46)}<defs>${LG('hmDpn1', [[0, '#8A5A3C'], [.6, '#A8714B'], [1, '#BD855B']], 1, 0)}${LG('hmDpn2', [[0, '#B47C55'], [1, '#D79D70']])}</defs>
<path d="M10 22h80v48H10z" fill="url(#hmDpn1)" stroke="#5E3B26" stroke-width="1"/><path d="M8 18h84v5H8z" fill="url(#hmDpn2)" stroke="#5E3B26" stroke-width=".9"/><path d="M10 19.4h80" stroke="#F0C79E" stroke-width=".8"/>
<rect x="16" y="28" width="68" height="20" rx="1.4" fill="#7A4D33" stroke="#5E3B26" stroke-width=".8"/><path d="M18 30h64" stroke="#C99467" stroke-width=".6" opacity=".7"/>
<path d="M38 32h24v12H38z" fill="#FBF6EC" stroke="#C9B48F" stroke-width=".6"/><path d="M41 35h18M41 38h18M41 41h12" stroke="#7A6A55" stroke-width=".6"/><circle cx="46" cy="37.4" r=".9" fill="#3A2F2A"/><circle cx="53" cy="40.4" r=".9" fill="#3A2F2A"/>
<path d="M6 52h88v6H6z" fill="#A8714B" stroke="#5E3B26" stroke-width=".9"/><rect x="8" y="53" width="84" height="5" fill="#FBF8F2" stroke="#BFB3A3" stroke-width=".5"/>
<path d="M14 53v5M20 53v5M26 53v5M32 53v5M38 53v5M44 53v5M50 53v5M56 53v5M62 53v5M68 53v5M74 53v5M80 53v5M86 53v5" stroke="#C9BEAE" stroke-width=".5"/>
<path d="M12.4 53h2.6v3h-2.6zM18.4 53h2.6v3h-2.6zM30.4 53h2.6v3h-2.6zM36.4 53h2.6v3h-2.6zM42.4 53h2.6v3h-2.6zM54.4 53h2.6v3h-2.6zM60.4 53h2.6v3h-2.6zM72.4 53h2.6v3h-2.6zM78.4 53h2.6v3h-2.6zM84.4 53h2.6v3h-2.6z" fill="#2B2420"/>
<path d="M10 58h80v12H10z" fill="url(#hmDpn1)" stroke="#5E3B26" stroke-width=".9"/><path d="M12 70v22M88 70v22" stroke="#5E3B26" stroke-width="3" stroke-linecap="round"/><path d="M20 90h60" stroke="#5E3B26" stroke-width="1.6"/><path d="M42 88h4M54 88h4" stroke="#D4B26A" stroke-width="1.6" stroke-linecap="round"/>
<path d="M30 78h40l2 4H28z" fill="#E8B985" stroke="#8C6440" stroke-width=".8"/><path d="M28 82h44v3H28z" fill="#C99467"/><path d="M32 85v9M68 85v9" stroke="#8C6440" stroke-width="2" stroke-linecap="round"/><path d="M31 79h36" stroke="#FFE7C4" stroke-width=".7"/>` },
  fireplace: { n: '暖暖壁炉', e: '🔥', foot: [.44, 1.2], max: 1, cat: 'room', price: 160, w: 11, glow: true, tip: '冬天最暖，晚上会亮', art:
    `${SHD(50, 94, 46)}<defs>${LG('hmDfp1', [[0, '#C9BBA9'], [.6, '#E3D8CA'], [1, '#EFE7DC']], 1, 0)}<radialGradient id="hmDfpg" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#FFB34D" stop-opacity=".9"/><stop offset="1" stop-color="#FF7A2E" stop-opacity="0"/></radialGradient>${LG('hmDfpf', [[0, '#FFF2A8'], [.5, '#FFB13D'], [1, '#F0552E']])}</defs>
<ellipse class="hm-dz-u-glow" cx="50" cy="92" rx="50" ry="10" fill="url(#hmDfpg)"/>
<path d="M12 30h76v64H12z" fill="url(#hmDfp1)" stroke="#9C9080" stroke-width="1"/>
<path d="M12 44h76M12 58h76M12 72h76M12 86h76M30 30v14M60 30v14M22 44v14M48 44v14M76 44v14M16 58v14M84 58v14M16 72v14M84 72v14M16 86v8M84 86v8" stroke="#B9AC9A" stroke-width=".7"/>
<path d="M6 24h88v7H6z" fill="#A8714B" stroke="#6B4530" stroke-width="1"/><path d="M8 25.4h84" stroke="#E2B48A" stroke-width=".9"/>
<path d="M26 94V60q0-12 24-12t24 12v34z" fill="#2E2420" stroke="#6B5E50" stroke-width="1"/><path d="M30 94V61q0-9 20-9t20 9v33" fill="none" stroke="#4A3B33" stroke-width="1"/>
<path d="M34 90l32-4M34 86l32 4" stroke="#7A4D33" stroke-width="3.4" stroke-linecap="round"/><path d="M35 89.4l30-3.8" stroke="#A8714B" stroke-width="1" stroke-linecap="round"/>
<g class="hm-dz-u-fire"><path d="M38 88Q34 76 42 68Q42 76 46 76Q44 64 52 56Q52 68 58 72Q60 64 62 66Q66 76 62 88z" fill="url(#hmDfpf)"/><path d="M44 88Q42 80 47 75Q48 81 51 80Q51 72 55 68Q56 78 58 88z" fill="#FFF3B8" opacity=".9"/></g>
<rect x="20" y="13" width="4" height="11" rx="1" fill="#FBF6EC" stroke="#C9B48F" stroke-width=".6"/><path d="M22 13q-1.6-2.6 0-4q1.6 1.4 0 4z" fill="#FFC94D"/><rect x="76" y="15" width="4" height="9" rx="1" fill="#FBF6EC" stroke="#C9B48F" stroke-width=".6"/><path d="M78 15q-1.6-2.6 0-4q1.6 1.4 0 4z" fill="#FFC94D"/>
<rect x="42" y="12" width="16" height="12" rx="1" fill="#E7C46E" stroke="#A8862E" stroke-width=".8"/><rect x="44.4" y="14.4" width="11.2" height="7.2" fill="#BFE0F2"/><path d="M49 21l2-3 2 3" stroke="#FF8FB3" stroke-width="1.2" fill="none"/>` },
  wardrobe: { n: '衣柜', e: '🚪', foot: [.44, 1.2], max: 1, cat: 'room', price: 120, w: 9, tip: '两扇门，挂得下你们俩的衣服', art:
    `${SHD(50, 94, 40)}<defs>${LG('hmDwr1', [[0, '#C08A5E'], [1, '#DDAA7A']], 1, 0)}${LG('hmDwr2', [[0, '#A9754C'], [1, '#C79566']], 1, 0)}</defs>
<path d="M16 10h68v80H16z" fill="#5E3F2B" stroke="#5E3B26" stroke-width="1"/>
<path d="M20 22h60" stroke="#8C6A48" stroke-width="1.4"/><path d="M28 22v4l-4 10h10l-4-10M28 22" fill="#8FB8E8" stroke="#4F78A8" stroke-width=".7"/><path d="M26 26q4-2 6 0l4 30H22z" fill="#8FB8E8" stroke="#4F78A8" stroke-width=".8"/><path d="M42 22v4M38 26q4-2 8 0l6 32H32z" fill="#FFB7CC" stroke="#D9668A" stroke-width=".8"/><path d="M60 22v4M56 26q4-2 8 0l2 26H54z" fill="#F7E3B8" stroke="#BFA06A" stroke-width=".8"/><path d="M72 22v4M68 26q4-2 8 0l1 22H67z" fill="#B6E3C2" stroke="#5E9E70" stroke-width=".8"/>
<g class="hm-dz-u-dl"><path d="M16 10h34v80H16z" fill="url(#hmDwr2)" stroke="#6B4530" stroke-width="1"/><rect x="20" y="16" width="26" height="30" rx="1.4" fill="none" stroke="#8C5E3E" stroke-width=".9"/><rect x="20" y="52" width="26" height="32" rx="1.4" fill="none" stroke="#8C5E3E" stroke-width=".9"/><circle cx="46" cy="50" r="1.6" fill="#E7C46E" stroke="#A8862E" stroke-width=".5"/></g>
<g class="hm-dz-u-dr"><path d="M50 10h34v80H50z" fill="url(#hmDwr1)" stroke="#6B4530" stroke-width="1"/><rect x="54" y="16" width="26" height="30" rx="1.4" fill="none" stroke="#9C6B43" stroke-width=".9"/><rect x="54" y="52" width="26" height="32" rx="1.4" fill="none" stroke="#9C6B43" stroke-width=".9"/><circle cx="54" cy="50" r="1.6" fill="#E7C46E" stroke="#A8862E" stroke-width=".5"/><path d="M78 14v72" stroke="#F2CFA4" stroke-width="1" opacity=".7"/></g>
<path d="M12 5h76v6H12z" fill="#B47C55" stroke="#6B4530" stroke-width=".9"/><path d="M14 6.4h72" stroke="#F0C79E" stroke-width=".8"/><path d="M18 90v4M82 90v4" stroke="#5E3B26" stroke-width="3" stroke-linecap="round"/>` },
  dresser: { n: '梳妆台', e: '🪞', foot: [.42, 1.2], max: 1, cat: 'room', price: 100, w: 8, tip: '一面椭圆镜子和小抽屉', art:
    `${SHD(50, 94, 40)}<defs>${LG('hmDds1', [[0, '#E6D2C0'], [1, '#FBF1E6']], 1, 0)}${LG('hmDds2', [[0, '#D8EEF8'], [.5, '#B7D9EC'], [1, '#E8F5FB']], 1, 1)}</defs>
<ellipse cx="50" cy="28" rx="20" ry="24" fill="#E7C46E" stroke="#A8862E" stroke-width="1"/><ellipse cx="50" cy="28" rx="16.4" ry="20.4" fill="url(#hmDds2)"/><path d="M40 16q4-6 10-8M56 36q6-6 6-14" stroke="#fff" stroke-width="2" fill="none" opacity=".7" stroke-linecap="round"/>
<g class="hm-dz-u-spk" fill="#fff"><path d="M58 18l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/><path d="M42 34l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></g>
<path d="M44 52h12v4H44z" fill="#C9A86A"/>
<path d="M12 56h76v4H12z" fill="#FBF1E6" stroke="#B9A48E" stroke-width=".9"/><path d="M14 60h72v24H14z" fill="url(#hmDds1)" stroke="#B9A48E" stroke-width=".9"/><path d="M14 72h72M50 60v24" stroke="#B9A48E" stroke-width=".8"/><circle cx="44" cy="66" r="1.4" fill="#C9A86A"/><circle cx="56" cy="66" r="1.4" fill="#C9A86A"/><circle cx="44" cy="78" r="1.4" fill="#C9A86A"/><circle cx="56" cy="78" r="1.4" fill="#C9A86A"/>
<path d="M18 84v10M82 84v10" stroke="#B9A48E" stroke-width="2.4" stroke-linecap="round"/>
<path d="M20 50h6l1 6h-8z" fill="#FFB7CC" stroke="#D9668A" stroke-width=".6"/><rect x="21.6" y="46" width="2.8" height="4" fill="#E7C46E"/><path d="M72 48h8v8h-8z" fill="#B8A6F5" stroke="#7E6CC4" stroke-width=".6" rx="2"/><rect x="74.6" y="45" width="2.8" height="3" fill="#E7C46E"/>` },
  desk: { n: '小书桌', e: '📚', foot: [.44, 1.4], max: 1, cat: 'room', price: 100, w: 10, tip: '一盏台灯、一摞书、一盆小花', art:
    `${SHD(50, 94, 46)}<defs>${LG('hmDdk1', [[0, '#B47C55'], [1, '#D7A274']], 1, 0)}<radialGradient id="hmDdkg"><stop offset="0" stop-color="#FFE7A8" stop-opacity=".8"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient></defs>
<circle class="hm-dz-u-glow" cx="24" cy="44" r="22" fill="url(#hmDdkg)"/>
<path d="M8 54h84v5H8z" fill="#D9A56E" stroke="#8C6440" stroke-width=".9"/><path d="M10 55.4h80" stroke="#FFE2BC" stroke-width=".8"/><path d="M62 59h28v18H62z" fill="url(#hmDdk1)" stroke="#8C6440" stroke-width=".9"/><path d="M62 68h28" stroke="#8C6440" stroke-width=".8"/><path d="M73 63.4h6M73 72.4h6" stroke="#F2D1A6" stroke-width="1.6" stroke-linecap="round"/>
<path d="M12 59v35M88 77v17M64 77v17" stroke="#8C6440" stroke-width="2.6" stroke-linecap="round"/>
<path d="M22 54l2-3h6l2 3z" fill="#7E858D"/><path d="M27 51l-6-14 10-6" stroke="#7E858D" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M26 28l12-4 4 8-12 4z" fill="#F4A3A3" stroke="#C26A6A" stroke-width=".8"/>
<path d="M44 54v-5h16v5zM45 49v-4h14v4zM43 45v-4h15v4z" fill="#8FB8E8" stroke="#4F78A8" stroke-width=".6"/><path d="M45 49v-4h14v4z" fill="#FF9DBC" stroke="#D9668A" stroke-width=".6"/><path d="M43 45v-4h15v4z" fill="#F7E3B8" stroke="#BFA06A" stroke-width=".6"/>
<path d="M72 54l1-7h8l1 7z" fill="#E8B985" stroke="#8C6440" stroke-width=".7"/>${dzLf(74, 44, 3, 1.4, -30)}${dzLf(80, 43, 3, 1.4, 30)}${dzFl(77, 40, 2, '#FF8FB3')}
<path d="M26 70h22l2 4H24z" fill="#D9A56E" stroke="#8C6440" stroke-width=".8"/><path d="M28 74v20M46 74v20" stroke="#8C6440" stroke-width="2" stroke-linecap="round"/><path d="M28 62h18v8H28z" fill="#C99467" stroke="#8C6440" stroke-width=".8"/>` },
  speaker: { n: '小音箱', e: '🔊', foot: [.26, .6], max: 1, cat: 'room', price: 120, w: 6.6, tip: '放歌的时候声音从这里出来：走得越近越大声', art:
    `<ellipse cx="50" cy="94" rx="24" ry="3.1" fill="rgba(60,30,20,.2)"/><rect x="24" y="12" width="52" height="80" rx="10" fill="#E2B27C" stroke="#9A6F4A" stroke-width="3"/><rect x="30" y="18" width="40" height="68" rx="7" fill="#6B5A80" stroke="#463A5A" stroke-width="2"/><path d="M33 24H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 28H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 32H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 36H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 40H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 44H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 48H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 52H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 56H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 60H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 64H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 68H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 72H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 76H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><path d="M33 80H67" stroke="#5E4F72" stroke-width=".8" opacity=".55"/><circle cx="50" cy="33" r="8" fill="#85739C" stroke="#463A5A" stroke-width="2"/><circle cx="50" cy="33" r="3.4" fill="#E3D8F2"/><g class="hm-av-woof"><circle cx="50" cy="61" r="16" fill="#85739C" stroke="#463A5A" stroke-width="2.4"/><circle cx="50" cy="61" r="10.5" fill="#9786AE"/><circle cx="50" cy="61" r="5" fill="#E3D8F2"/></g><path transform="translate(50 80.5) scale(0.9)" d="M0 4.6C-2.6 2.7-4.6 1-3.5-.9c.9-1.4 2.9-1.2 3.5.3.6-1.5 2.6-1.7 3.5-.3C4.6 1 2.6 2.7 0 4.6z" fill="#FF8FB3"/><circle class="hm-av-led" cx="65.5" cy="22.5" r="2" fill="#B9B0C8"/><rect x="28" y="91" width="7" height="3" rx="1.2" fill="#9A6F4A"/><rect x="65" y="91" width="7" height="3" rx="1.2" fill="#9A6F4A"/><path d="M29 16H45" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>` },
  computer: { n: '小电脑', e: '💻', foot: [.44, 1.4], max: 1, cat: 'room', price: 200, w: 12.5, tip: '听歌、放你们的照片、重看小电影、一起看视频', art:
    `<defs><linearGradient id="hmavsv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC9DC"/><stop offset="1" stop-color="#C8C2F5"/></linearGradient></defs><ellipse cx="50" cy="94" rx="42" ry="5.5" fill="rgba(60,30,20,.2)"/><path d="M15 66V92M85 66V92" stroke="#A7B1C2" stroke-width="4" stroke-linecap="round"/><rect x="60" y="66" width="21" height="12" rx="2" fill="#F1F4F8" stroke="#A7B1C2" stroke-width="2"/><rect x="67.5" y="71" width="6" height="2" rx="1" fill="#A7B1C2"/><rect x="8" y="59.5" width="84" height="7" rx="3" fill="#FFFFFF" stroke="#A7B1C2" stroke-width="2.6"/><path d="M45 50h10l2 6h-14z" fill="#E58AAB"/><rect x="40" y="55" width="20" height="2.6" rx="1.2" fill="#D9739A"/><rect x="19" y="10" width="62" height="42" rx="7" fill="#F8B7CC" stroke="#E58AAB" stroke-width="3"/><g class="hm-av-scr" data-k="saver"><rect x="24" y="15" width="52" height="32" rx="3" fill="url(#hmavsv)"/><path transform="translate(50 28) scale(2.1)" d="M0 4.6C-2.6 2.7-4.6 1-3.5-.9c.9-1.4 2.9-1.2 3.5.3.6-1.5 2.6-1.7 3.5-.3C4.6 1 2.6 2.7 0 4.6z" fill="#FF6F9F"/><circle cx="32" cy="21" r="1.2" fill="#fff"/><circle cx="68" cy="23" r="1" fill="#fff"/><circle cx="62" cy="40" r="1.1" fill="#fff"/><circle cx="35" cy="39" r=".9" fill="#fff"/></g><rect x="23" y="55.6" width="27" height="4.2" rx="1.6" fill="#EEF2F7" stroke="#A7B1C2" stroke-width="1.3"/><path d="M26 57.7h21" stroke="#C9D3E2" stroke-width="1.2" stroke-dasharray="1.8 1.2"/><ellipse cx="63" cy="57.6" rx="3.3" ry="2.3" fill="#EEF2F7" stroke="#A7B1C2" stroke-width="1.3"/><rect x="74" y="49" width="9" height="10.4" rx="2" fill="#FFF3D6" stroke="#D9B45C" stroke-width="1.8"/><path d="M83 52.5q3.6 0 3.6 2.6t-3.6 2.6" fill="none" stroke="#D9B45C" stroke-width="1.8"/><path d="M77 46q-1.4-2 0-4M80 46.5q-1.4-2 0-4" stroke="#C9D3E2" stroke-width="1.2" fill="none" stroke-linecap="round"/><rect x="11" y="51" width="7" height="8.4" rx="1.6" fill="#E9A07A" stroke="#B9724F" stroke-width="1.6"/><ellipse cx="14.5" cy="47" rx="3" ry="5" fill="#7CC27F" stroke="#3F8F4F" stroke-width="1.4"/><path d="M24 13.5H40" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>` },
  rocker: { n: '摇椅', e: '🪑', foot: [.4, 1.2], max: 1, cat: 'room', price: 80, w: 9, tip: '坐上去会慢慢摇', art:
    `${SHD(50, 94, 36)}<defs>${LG('hmDrk1', [[0, '#A8764C'], [1, '#D2A06F']], 1, 0)}${LG('hmDrk2', [[0, '#FBE2D0'], [1, '#EDB79C']])}</defs>
<g class="hm-dz-u-rock"><path d="M12 89Q50 98 88 89" fill="none" stroke="#7E5434" stroke-width="3.4" stroke-linecap="round"/><path d="M13 88.4Q50 97 87 88.4" fill="none" stroke="#C99467" stroke-width=".9" stroke-linecap="round"/>
<path d="M26 92V64M74 92V64" stroke="#8A5E3A" stroke-width="3" stroke-linecap="round"/>
<path d="M28 64V20M72 64V20" stroke="url(#hmDrk1)" stroke-width="3.6" stroke-linecap="round"/>
<path d="M26 21Q50 12 74 21" stroke="#A8764C" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M29 19Q50 11.6 71 19" stroke="#ECC596" stroke-width="1" fill="none"/>
<path d="M39 22v34M50 20v36M61 22v34" stroke="#B9875B" stroke-width="3"/><path d="M40 23v32M51 21v34M62 23v32" stroke="#E7C095" stroke-width=".8"/>
<path d="M17 50h12M71 50h12" stroke="#A8764C" stroke-width="3.4" stroke-linecap="round"/><path d="M19 51v16M81 51v16" stroke="#8A5E3A" stroke-width="2.4"/>
<path d="M22 60h56l3 7H19z" fill="#C99467" stroke="#8A5E3A" stroke-width="1"/><path d="M25 55q25-4 50 0l2 6q-27 3-54 0z" fill="url(#hmDrk2)" stroke="#CF9479" stroke-width=".9"/><path d="M30 56.4q18-2.4 36 0" stroke="#fff" stroke-width="1" fill="none" opacity=".7"/>
<rect x="19" y="67" width="62" height="4" rx="1" fill="#9C6B43"/></g>` },
  cattree: { n: '猫爬架', e: '🐈', foot: [.36, 1], max: 1, cat: 'room', price: 70, w: 6, tip: '宠物最喜欢待在最上面', art:
    `${SHD(50, 94, 40)}<defs>${LG('hmDct1', [[0, '#D9C2A0'], [1, '#F0DFC4']], 1, 0)}</defs>
<path d="M14 86h72v8H14z" fill="#B8A6F5" stroke="#7E6CC4" stroke-width="1"/><path d="M16 87.4h68" stroke="#DCD3FF" stroke-width="1"/>
<path d="M24 86V50M70 86V30" stroke="url(#hmDct1)" stroke-width="7"/><path d="M20 54l8 4M20 62l8 4M20 70l8 4M20 78l8 4M66 36l8 4M66 46l8 4M66 56l8 4M66 66l8 4M66 76l8 4" stroke="#B89A6A" stroke-width=".9"/>
<path d="M10 46h30v5H10z" fill="#B8A6F5" stroke="#7E6CC4" stroke-width=".9"/><path d="M54 24h32v5H54z" fill="#B8A6F5" stroke="#7E6CC4" stroke-width=".9"/>
<path d="M38 70h26v16H38z" fill="#C9B8F8" stroke="#7E6CC4" stroke-width=".9"/><circle cx="51" cy="78" r="5" fill="#5E4E8A"/><circle cx="34" cy="56" r="3" fill="#FF8FB3" stroke="#D9558C" stroke-width=".7"/><path d="M34 51v-5" stroke="#999" stroke-width=".6"/>` },
  monstera: { n: '龟背竹', e: '🪴', foot: [.3, .7], max: 3, cat: 'room', price: 50, w: 6.5, tip: '裂开的大叶子，屋里一下子绿了', art:
    `${SHD(50, 94, 26)}<defs>${LG('hmDms1', [[0, '#D9C9B4'], [1, '#F4EADC']], 1, 0)}<radialGradient id="hmDms2" cx=".66" cy=".3" r=".8"><stop offset="0" stop-color="#8FCB7E"/><stop offset="1" stop-color="#3F8A4A"/></radialGradient></defs>
<path d="M50 72q-2-20-16-36M50 72q2-24 18-40M50 72q-8-12-28-14M50 72q8-10 26-10M50 72v-36" stroke="#4E8F4E" stroke-width="1.6" fill="none"/>
<path d="M34 36q-16-8-22 6q8 10 22-6zM68 32q14-10 22 2q-8 12-22-2zM22 58q-14 2-14 12q14 2 14-12zM76 62q14-2 16 8q-14 6-16-8zM50 36q-10-18 2-30q12 12-2 30z" fill="url(#hmDms2)" stroke="#336F3C" stroke-width=".9"/>
<path d="M20 38l6-2M18 42l7 0M76 28l6 2M80 34l5 3M14 66l6-2M84 66l-6-2M48 20l4 0M48 26l4 0" stroke="#F4EADC" stroke-width="1.6" stroke-linecap="round"/>
<path d="M34 72h32l-4 22H38z" fill="url(#hmDms1)" stroke="#A89676" stroke-width="1"/><path d="M32 70h36v5H32z" fill="#E9DCC8" stroke="#A89676" stroke-width=".9"/><path d="M60 76l-2 16" stroke="#fff" stroke-width="1.2" opacity=".6"/>` },
  aquarium: { n: '鱼缸', e: '🐠', foot: [.44, 1.2], max: 1, cat: 'room', price: 150, w: 9, tip: '小鱼在里面游来游去', art:
    `${SHD(50, 94, 42)}<defs>${LG('hmDaq1', [[0, '#BFE8F8'], [1, '#5FAED6']])}</defs>
<path d="M14 72h72v22H14z" fill="#A8714B" stroke="#6B4530" stroke-width="1"/><path d="M16 74h68" stroke="#E2B48A" stroke-width=".8"/><path d="M50 74v18" stroke="#6B4530" stroke-width=".8"/>
<rect x="12" y="26" width="76" height="46" rx="2" fill="url(#hmDaq1)" stroke="#6E8FA3" stroke-width="1.2"/><path d="M12 30h76" stroke="#E8F7FD" stroke-width="1.4" opacity=".8"/>
<path d="M14 72q10-6 20-2t20-2 20 2 12-2v4H14z" fill="#E7D3A8"/><path d="M22 70q-4-14 2-24M26 70q4-10 0-20M72 70q4-14-2-22M76 70q-2-10 2-16" stroke="#4E9150" stroke-width="2" fill="none" stroke-linecap="round"/>
<g class="hm-dz-u-fish"><path d="M40 46q6-5 12 0q-6 5-12 0zM52 46l4-3v6z" fill="#FF9A4D" stroke="#C9631F" stroke-width=".6"/><circle cx="43" cy="45.4" r=".7" fill="#1E2430"/></g>
<g class="hm-dz-u-fish2"><path d="M60 58q5-4 10 0q-5 4-10 0zM60 58l-3-2.4v4.8z" fill="#FFD36E" stroke="#C99A2E" stroke-width=".6"/><circle cx="67.4" cy="57.4" r=".6" fill="#1E2430"/></g>
<g class="hm-dz-u-bub" fill="none" stroke="#fff" stroke-width=".6" opacity=".8"><circle cx="34" cy="50" r="1.2"/><circle cx="35" cy="42" r=".9"/><circle cx="33" cy="35" r=".7"/></g>
<path d="M70 28l12 40" stroke="#fff" stroke-width="3" opacity=".22"/>` },
  cafe: { n: '早餐小圆桌', e: '☕', foot: [.42, 1.4], max: 1, cat: 'room', price: 70, w: 15, tip: '两杯咖啡、一枝花', art:
    `${SHD(50, 94, 44)}<defs>${LG('hmDcf1', [[0, '#3E4650'], [1, '#626C78']], 1, 0)}</defs>
<path d="M14 52v40M12 52h4" stroke="#3E4650" stroke-width="2" stroke-linecap="round"/><path d="M14 52q-4 8 0 22" stroke="#626C78" stroke-width="1.4" fill="none"/><path d="M14 74h14l1.4 3H14z" fill="#E8B985" stroke="#8C6440" stroke-width=".8"/><path d="M15 77v15M28 77v15" stroke="#3E4650" stroke-width="1.6" stroke-linecap="round"/>
<path d="M86 52v40M84 52h4" stroke="#3E4650" stroke-width="2" stroke-linecap="round"/><path d="M86 52q4 8 0 22" stroke="#626C78" stroke-width="1.4" fill="none"/><path d="M86 74H72l-1.4 3H86z" fill="#F2C896" stroke="#8C6440" stroke-width=".8"/><path d="M85 77v15M72 77v15" stroke="#3E4650" stroke-width="1.6" stroke-linecap="round"/>
<ellipse cx="50" cy="64" rx="15" ry="2.8" fill="#FBF8F2" stroke="#AFA494" stroke-width=".8"/><path d="M35 64v1.6q15 3.6 30 0V64" fill="#E3DACC" stroke="#AFA494" stroke-width=".7"/><path d="M50 67v24M44 92h12" stroke="url(#hmDcf1)" stroke-width="2" stroke-linecap="round"/>
<path d="M39 58h7l-.6 5h-5.8zM54 58h7l-.6 5h-5.8z" fill="#fff" stroke="#BFB3A3" stroke-width=".7"/><path d="M46 59.4q2 0 2 1.4t-2 1.4M61 59.4q2 0 2 1.4t-2 1.4" stroke="#BFB3A3" stroke-width=".7" fill="none"/><ellipse cx="42.5" cy="58.2" rx="3.3" ry=".8" fill="#7A4D33"/><ellipse cx="57.5" cy="58.2" rx="3.3" ry=".8" fill="#7A4D33"/>
<g class="hm-dz-u-steam" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".8"><path d="M42 55q-2-3 0-5t0-5"/><path d="M57 55q2-3 0-5t0-5"/></g>
<path d="M48.6 62v-6h2.8v6z" fill="#D7EEF8" stroke="#8FB0C2" stroke-width=".5"/><path d="M50 56v-6" stroke="#4E9150" stroke-width=".8"/>${dzFl(50, 48, 1.8, '#FF8FB3')}` },
  // ── 墙上 ─────────────────────────────────────────────────────────────────────────────────────────────
  picture: { n: '风景画', e: '🖼️', foot: null, max: 3, cat: 'wall', price: 40, w: 6.5, tip: '山、太阳和一条小路', art:
    `<rect x="8" y="14" width="84" height="68" rx="2" fill="#2A1A10" opacity=".14" transform="translate(-2.4 2.4)"/><defs>${LG('hmDpt1', [[0, '#9ED4F2'], [1, '#E6F4FB']])}${LG('hmDpt2', [[0, '#C79668'], [1, '#E7BE90']], 1, 0)}</defs>
<rect x="8" y="14" width="84" height="68" rx="2" fill="url(#hmDpt2)" stroke="#8C6440" stroke-width="1"/><rect x="15" y="21" width="70" height="54" fill="url(#hmDpt1)" stroke="#A8764C" stroke-width=".8"/>
<circle cx="70" cy="34" r="6" fill="#FFD36E"/><path d="M15 62l18-18 12 10 14-16 26 24v13H15z" fill="#7FB37A"/><path d="M15 66l18-14 12 8 14-12 26 18v9H15z" fill="#5E9A5C"/><path d="M45 75q4-8 12-12" stroke="#F4E2B8" stroke-width="3" fill="none"/><path d="M56 37l4-3 4 4" fill="#fff" opacity=".8"/>
<path d="M60 21h12L50 75H38z" fill="#fff" opacity=".12"/>` },
  heartpic: { n: '爱心挂画', e: '💖', foot: null, max: 2, cat: 'wall', price: 40, w: 5, tip: '粉色的心', art:
    `<rect x="12" y="12" width="76" height="76" rx="3" fill="#2A1A10" opacity=".14" transform="translate(-2.4 2.4)"/><defs>${LG('hmDhp1', [[0, '#E2BE6E'], [1, '#F6DB96']], 1, 0)}${LG('hmDhp2', [[0, '#FF9DBC'], [1, '#E9668F']])}</defs>
<rect x="12" y="12" width="76" height="76" rx="3" fill="url(#hmDhp1)" stroke="#A8862E" stroke-width="1"/><rect x="19" y="19" width="62" height="62" fill="#FFF6F0" stroke="#C9A86A" stroke-width=".8"/>
<path d="M50 72Q26 56 28 42Q30 32 40 32Q47 32 50 39Q53 32 60 32Q70 32 72 42Q74 56 50 72z" fill="url(#hmDhp2)" stroke="#C9466E" stroke-width="1"/><path d="M58 37q8 0 9 7" stroke="#fff" stroke-width="2" fill="none" opacity=".7" stroke-linecap="round"/>
<path d="M62 19h10L42 81H32z" fill="#fff" opacity=".14"/>` },
  usframe: { n: '我们俩的合照', e: '📷', foot: null, max: 2, cat: 'wall', price: 50, w: 5.5, tip: '你们俩手拉手（以后也可以放你们自己的照片）', art:
    `<rect x="12" y="10" width="76" height="80" rx="3" fill="#2A1A10" opacity=".14" transform="translate(-2.4 2.4)"/><defs>${LG('hmDuf1', [[0, '#FBF6EC'], [1, '#FFFFFF']], 1, 0)}${LG('hmDuf2', [[0, '#FFE3EC'], [1, '#E8F1FF']])}</defs>
<rect x="12" y="10" width="76" height="80" rx="3" fill="url(#hmDuf1)" stroke="#B9AC9A" stroke-width="1"/><rect x="19" y="17" width="62" height="58" fill="url(#hmDuf2)" stroke="#D2C6B6" stroke-width=".7"/>
<circle cx="38" cy="46" r="10" fill="#FFFCF6" stroke="#CFC3B4" stroke-width="1"/><path d="M31 37q-3-10 2-12q4 2 3 10M44 37q3-10-2-12q-4 2-3 10" fill="#DCE6F5" stroke="#A9BBD8" stroke-width=".8"/><circle cx="62" cy="46" r="10" fill="#FFD9E4" stroke="#E995B2" stroke-width="1"/><path d="M55 37q-3-10 2-12q4 2 3 10M68 37q3-10-2-12q-4 2-3 10" fill="#FFC4D6" stroke="#E995B2" stroke-width=".8"/><path d="M66 34l-4-3 1 4zM66 34l4-3-1 4z" fill="#FF8FB3"/>
<circle cx="35" cy="45" r="1" fill="#3A2F3C"/><circle cx="41" cy="45" r="1" fill="#3A2F3C"/><circle cx="59" cy="45" r="1" fill="#3A2F3C"/><circle cx="65" cy="45" r="1" fill="#3A2F3C"/><path d="M36.6 49q1.4 1.4 2.8 0M60.6 49q1.4 1.4 2.8 0" stroke="#3A2F3C" stroke-width=".8" fill="none"/>
<path d="M38 56q2 10 0 14M62 56q-2 10 0 14M44 60q6 4 12 0" stroke="#3A2F3C" stroke-width="1" fill="none" opacity=".35"/><path d="M47 60q3-2 6 0" stroke="#FF8FB3" stroke-width="1.4" fill="none"/><path d="M50 26l1.4-2a1.6 1.6 0 0 1 2.4 2l-3.8 3.4-3.8-3.4a1.6 1.6 0 0 1 2.4-2z" fill="#FF8FB3"/>
<path d="M22 80h56" stroke="#D2C6B6" stroke-width=".8"/><path d="M64 17h9L46 75h-9z" fill="#fff" opacity=".18"/>` },
  fairy: { n: '星星串灯', e: '✨', foot: null, max: 2, cat: 'wall', price: 60, w: 16, glow: true, tip: '挂在墙上，晚上一闪一闪', art:
    `<path d="M4 26Q14 40 26 30T50 30T74 30T96 26" stroke="#7A6A55" stroke-width=".8" fill="none"/>
<g class="hm-dz-u-tw">${dzStar(12, 33, 3.4, '#FFD36E')}${dzStar(24, 34, 3, '#FFE7A8')}${dzStar(37, 27, 3.4, '#FFD36E')}${dzStar(50, 31, 3, '#FFE7A8')}${dzStar(63, 27, 3.4, '#FFD36E')}${dzStar(76, 34, 3, '#FFE7A8')}${dzStar(88, 30, 3.4, '#FFD36E')}</g>` },
  mirror: { n: '圆镜子', e: '🪞', foot: null, max: 1, cat: 'wall', price: 50, w: 5, tip: '照一照今天的你们', art:
    `<circle cx="47.6" cy="52.4" r="38" fill="#2A1A10" opacity=".14"/><defs>${LG('hmDmr1', [[0, '#C9A24E'], [1, '#F2D489']], 1, 0)}${LG('hmDmr2', [[0, '#DCEFF8'], [.55, '#B9DAEB'], [1, '#EEF8FC']], 1, 1)}</defs>
<path d="M50 4v8" stroke="#8C6A48" stroke-width="1"/><circle cx="50" cy="4" r="1.6" fill="#8C6A48"/>
<circle cx="50" cy="50" r="38" fill="url(#hmDmr1)" stroke="#9C7A2E" stroke-width="1"/><circle cx="50" cy="50" r="31" fill="url(#hmDmr2)" stroke="#B89440" stroke-width=".8"/>
<path d="M30 40q6-14 20-18M62 72q12-8 14-22" stroke="#fff" stroke-width="3" fill="none" opacity=".7" stroke-linecap="round"/>
<g class="hm-dz-u-spk" fill="#fff"><path d="M64 30l1.2 3.4 3.4 1.2-3.4 1.2L64 39.2l-1.2-3.4-3.4-1.2 3.4-1.2z"/><path d="M38 62l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></g>` },
  macrame: { n: '编织挂毯', e: '🧶', foot: null, max: 1, cat: 'wall', price: 40, w: 5, tip: '手工编的，软软的', art:
    `<path d="M14 18h72" stroke="#A8764C" stroke-width="4" stroke-linecap="round"/><path d="M16 17h68" stroke="#E2B48A" stroke-width="1" stroke-linecap="round"/><path d="M28 18L50 8l22 10" stroke="#C9B48F" stroke-width=".8" fill="none"/>
<path d="M22 20v14l8 8 8-8 8 8 8-8 8 8 8-8 8 8V20" fill="#FBF3E4" stroke="#CDBA98" stroke-width=".9"/>
<path d="M22 34l8 8 8-8M38 34l8 8 8-8M54 34l8 8 8-8M30 42l8 8 8-8M46 42l8 8 8-8M38 50l12 12 12-12" stroke="#B9A47E" stroke-width="1.4" fill="none"/>
<path d="M30 42v8M70 42v8M50 62v8" stroke="#CDBA98" stroke-width="1.2"/><circle cx="50" cy="62" r="2.6" fill="#F4A3A3" stroke="#C26A6A" stroke-width=".6"/>
<path d="M24 34v30M28 38v32M32 44v30M68 44v30M72 38v32M76 34v30M44 64v22M48 66v24M52 66v24M56 64v22" stroke="#E9DCC4" stroke-width="1.2" stroke-linecap="round"/>` },
  wallshelf: { n: '墙上小架子', e: '📚', foot: null, max: 2, cat: 'wall', price: 60, w: 8, tip: '摆一盆小植物、几本书、一支蜡烛', art:
    `<defs>${LG('hmDws1', [[0, '#B47C55'], [1, '#D9A774']], 1, 0)}<radialGradient id="hmDwsg"><stop offset="0" stop-color="#FFE3A6" stop-opacity=".8"/><stop offset="1" stop-color="#FFE3A6" stop-opacity="0"/></radialGradient></defs>
<path d="M8 62h84v6H8z" fill="#2A1A10" opacity=".14" transform="translate(-2 2.4)"/><path d="M8 62h84v6H8z" fill="url(#hmDws1)" stroke="#7A5233" stroke-width=".9"/><path d="M10 63.2h80" stroke="#F2D1A6" stroke-width=".8"/>
<path d="M18 68v12l8-12M82 68v12l-8-12" stroke="#5E4330" stroke-width="1.6" fill="none" stroke-linejoin="round"/>
<path d="M14 62l1.6-10h12l1.6 10z" fill="#F4EADC" stroke="#A89676" stroke-width=".8"/>${dzLf(18, 46, 4, 1.8, -30)}${dzLf(26, 44, 4, 1.8, 30)}${dzLf(22, 40, 3.6, 1.6, 0)}
<path d="M38 62V40h6v22zM45 62V44h6v18zM52 62V42h5v20z" fill="#8FB8E8" stroke="#4F78A8" stroke-width=".7"/><path d="M45 62V44h6v18z" fill="#FF9DBC" stroke="#D9668A" stroke-width=".7"/><path d="M52 62V42h5v20z" fill="#B6E3C2" stroke="#5E9E70" stroke-width=".7"/><path d="M58 62l6-18 5 1.6-6 16.4z" fill="#F7E3B8" stroke="#BFA06A" stroke-width=".7"/>
<circle class="hm-dz-u-glow" cx="80" cy="44" r="14" fill="url(#hmDwsg)"/><rect x="77" y="48" width="6" height="14" rx="1" fill="#FBF6EC" stroke="#C9B48F" stroke-width=".7"/><path d="M80 48v-2" stroke="#3A2F2A" stroke-width=".6"/><path class="hm-dz-u-flame" d="M80 46q-2.4-3.4 0-6q2.4 2.6 0 6z" fill="#FFC94D"/>` },
  wreath: { n: '花环', e: '💐', foot: null, max: 2, cat: 'wall', price: 40, w: 5, tip: '一圈叶子和小花，系着蝴蝶结', art:
    `<circle cx="48.4" cy="51.6" r="30" fill="none" stroke="#2A1A10" stroke-width="10" opacity=".07"/>
<circle cx="50" cy="50" r="30" fill="none" stroke="#4E9150" stroke-width="10"/><circle cx="50" cy="50" r="30" fill="none" stroke="#6FAF66" stroke-width="5" stroke-dasharray="6 5"/>
${dzLf(50, 20, 5, 2, 0)}${dzLf(72, 28, 5, 2, 45)}${dzLf(80, 50, 5, 2, 90)}${dzLf(72, 72, 5, 2, 135)}${dzLf(28, 72, 5, 2, 45)}${dzLf(20, 50, 5, 2, 90)}${dzLf(28, 28, 5, 2, 135)}
${dzFl(62, 22, 3.4, '#FF9DBC')}${dzFl(79, 40, 3, '#fff', '#FFC94D')}${dzFl(78, 62, 3.4, '#FFD36E', '#fff')}${dzFl(22, 38, 3.4, '#fff', '#FFC94D')}${dzFl(24, 62, 3, '#FF9DBC')}${dzFl(38, 21, 3, '#FFD36E', '#fff')}
<circle cx="66" cy="76" r="1.8" fill="#E8484F"/><circle cx="69" cy="73" r="1.6" fill="#E8484F"/><circle cx="34" cy="78" r="1.8" fill="#E8484F"/>
<path d="M50 80l-10 6 2-10zM50 80l10 6-2-10z" fill="#FF8FB3" stroke="#D9558C" stroke-width=".8" stroke-linejoin="round"/><circle cx="50" cy="79" r="3" fill="#FFB3CB" stroke="#D9558C" stroke-width=".8"/><path d="M46 84l-3 10M54 84l3 10" stroke="#FF8FB3" stroke-width="2" stroke-linecap="round"/>` },
};

// the house stops selling what is 呆呆's (猫爬架 moved to 呆呆的小窝's shop) and what the 小窝 keeps (鱼缸); owned ones stay
const DECO_RETIRED = new Set(['aquarium', 'cattree']);
const DZ = 'hm_d_', DECO_ORDER = Object.keys(DECO);
// the festival pieces bought before 布置 came out stand where you put them now — still only in their festival, and in
// the row on the lawn they always stood in until you move them
const FEST_PIECES = {
  hm_lamp: { own: 'hm_lamp', n: '花园小路灯', svg: POSTLAMP, w: 2.8, glow: 1, foot: [.12, .4] },
  hm_snowman: { own: 'hm_snowman', fest: 'xmas', n: '雪人', svg: SNOWMAN, w: 5.6, foot: [.3, .6] },
  hm_lion: { own: 'hm_lion', fest: 'cny', n: '红灯笼串', svg: LANTERNS, w: 9, glow: 1, foot: [.45, .4] },   // the 小窝 has the 舞狮
  hm_mailbox: { own: 'hm_mailbox', fest: 'vday', n: '情侣信箱', svg: MAIL, w: 3.4, foot: [.15, .4] },
  hm_rabbit: { own: 'hm_rabbit', fest: 'midautumn', n: '月亮小路灯', svg: MOONLAMP, w: 3.4, glow: 1, foot: [.15, .4] },   // the 小窝 has the 兔子灯
  'hm_rabbit~2': { own: 'hm_rabbit', fest: 'midautumn', n: '小月亮路灯', svg: MOONLAMP, w: 2.9, glow: 1, foot: [.15, .4] },
  hm_pumpkin: { own: 'hm_pumpkin', fest: 'halloween', n: '南瓜小路灯', svg: PUMPKINLAMP, w: 3.4, glow: 1, cls: 'hm-pumpkin', foot: [.15, .4] },   // the 小窝 has the 南瓜灯
  'hm_pumpkin~2': { own: 'hm_pumpkin', fest: 'halloween', n: '小南瓜路灯', svg: PUMPKINLAMP, w: 2.9, glow: 1, cls: 'hm-pumpkin', foot: [.15, .4] },
};
const FEST_ORDER = Object.keys(FEST_PIECES);
// the house's own furniture is a piece too (2026-11-30: 「can help the free furniture also can move?」): each level's
// `things`, ids by kind and by which one of that kind (hm_b_lamp, hm_b_lamp_2) — the same id from level to level, so a sofa
// you moved stays where you put it after an upgrade (clamped into the new rooms). Never bought and never put away:
// ↶ 放回原处 sends it back to where the house had it.
const BUILTIN_N = { nstand: '床头柜', sofa2: '双人沙发', ctable: '茶几', tv: '电视柜', lamp: '落地灯', plant: '盆栽', shelf: '书架', bed: '双人床', bear: '小熊', stove: '灶台', table: '餐桌', fridge: '冰箱', bench: '长椅' };
function builtins() {
  const seen = {};
  return (LVS[G.lv] || LVS[1]).things.map(([k, x, y, w]) => { const n = seen[k] = (seen[k] || 0) + 1; return { id: 'hm_b_' + k + (n > 1 ? '_' + n : ''), k, x, y, w }; });
}
// how high each drawing reaches in its 100 × 100 box (the top of what is drawn; the feet are at ~90) — measured from the
// drawings on 2026-11-30. It is how deep the floor behind a piece is that you can't stand on (drawnH).
const ART_TOP = { sofa2: 28, ctable: 50, tv: 13, bed: 8, bear: 17, lamp: 9, tree: 1, stove: 26, table: 24, pethouse: 14, fridge: 6, shelf: 6, plant: 2, bench: 40, nstand: 26 };
// 🪑 furniture you can use like the real thing (2026-12-06: 「this can sit and use, help me check all furniture」).
// SEAT: where you sit on a piece — x as a share of its width from its middle, `top` the seat's height in its 100 box (the
// floor is at 94), `pose` how you sit (swing / rock / bag / low), `face` which way you look (1 right, -1 left), `pv` (the
// swing) where the ropes hang from. The seats come after the sofa's, the bed's and the bench's, in the catalog's order.
const SEAT = {
  swing: { xs: [-.24, .24], top: 70, pose: 'swing', pv: 10 },   // the seat at knee height, the bar well above your heads
  parasol: { xs: [-.33, .33], top: 74, face: [1, -1] },
  cafe: { xs: [-.33, .33], top: 74, face: [1, -1] },
  picnic: { xs: [-.24, .24], top: 90, pose: 'low' },
  rocker: { xs: [0], top: 57, pose: 'rock' },
  beanbag: { xs: [0], top: 68, pose: 'bag' },
};
// USE: what a tap does once you have walked up to it. sw: a switch (on by itself after dark, a tap turns it on or off for
// both of you until the next dusk or dawn); the rest are one-off and the partner's phone plays the same.
const USE = { fountain: 'wish', sakura: 'shake', pinwheel: 'spin', birdhouse: 'bird', mirror: 'spark', dresser: 'spark', wardrobe: 'doors',
  flowerbed: 'smell', rosearch: 'smell', barrow: 'smell', fireplace: 'sw', desk: 'sw', wallshelf: 'sw', mushlamp: 'sw', lights: 'sw', fairy: 'sw' };
const USE_KINDS = new Set(['wish', 'shake', 'spin', 'bird', 'spark', 'doors', 'smell']);
const DECO_TOP = { swing: 2, beanbag: 42, piano: 18, fireplace: 12, wardrobe: 5, dresser: 4, desk: 24, speaker: 12, computer: 10, rocker: 12, cattree: 24, monstera: 6, aquarium: 26, cafe: 46 };
const drawnH = (def, s) => def.w * s * 4 / 3 * (def.ar || 1) * (100 - (def.top != null ? def.top : 20)) / 100;   // in the scene's height units
const WALKWAY = 2.6;   // the front of every floor stays clear of indoor pieces: it is the way from room to room
const arOf = (svg) => { const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg); return m ? +m[2] / +m[1] : 1; };   // how tall it stands for its width
const dzId = (key, copy) => DZ + key + (copy > 1 ? '_' + copy : '');
const dzCache = new Map();
// what a piece id is: a copy of a catalog piece (hm_d_bush_2), a festival piece (hm_rabbit~2), or nothing (null)
function dzDef(id) {
  if (typeof id !== 'string' || id.length > 40) return null;
  if (id.startsWith('hm_b_')) return builtinDef(id);
  if (dzCache.has(id)) return dzCache.get(id);
  let d = null;
  if (Object.prototype.hasOwnProperty.call(FEST_PIECES, id)) {
    const f = FEST_PIECES[id];
    d = { id, n: f.n, cat: 'garden', w: f.w, glow: !!f.glow, flat: false, walk: false, cls: f.cls || '', foot: f.foot || null, svg: f.svg, ar: arOf(f.svg), fest: f.fest || '', own: f.own };
  } else {
    const m = /^hm_d_([a-z]+)(?:_([23]))?$/.exec(id), it = m && Object.prototype.hasOwnProperty.call(DECO, m[1]) ? DECO[m[1]] : null, copy = m && m[2] ? +m[2] : 1;
    if (it && copy <= it.max) d = { id, key: m[1], copy, n: it.n + (copy > 1 ? ` ${copy}` : ''), cat: it.cat, w: it.w, glow: !!it.glow, flat: !!it.flat, walk: !!it.walk, cls: '', foot: it.foot, svg: `<svg viewBox="0 0 100 100" aria-hidden="true">${it.art}</svg>`, ar: 1, fest: '', own: id, top: DECO_TOP[m[1]] };
  }
  dzCache.set(id, d);
  return d;
}
// a piece of the house's own furniture on this level (it depends on the level, so it is kept by level)
function builtinDef(id) {
  const key = G.lv + '|' + id;
  if (dzCache.has(key)) return dzCache.get(key);
  const b = builtins().find(q => q.id === id);
  const d = b ? { id, n: BUILTIN_N[b.k] || b.k, cat: 'room', w: b.w, glow: false, flat: false, walk: false, cls: '', foot: THING_FOOT[b.k] || [.4, 1], svg: art(b.k), ar: arOf(art(b.k)), fest: '', own: '', builtin: b.k, home: [b.x, b.y], top: ART_TOP[b.k] } : null;
  dzCache.set(key, d);
  return d;
}
const dzCopies = (key) => { let n = 0; for (let c = 1; c <= DECO[key].max; c++) if (owns(dzId(key, c))) n++; return n; };
const dzNext = (key) => { for (let c = 1; c <= DECO[key].max; c++) if (!owns(dzId(key, c))) return dzId(key, c); return null; };
// 去摆 from the shop: the first copy you own that is still 收起, else the first one (it gets selected where it stands)
const dzGoId = (key) => { const deco = (G.view && G.view.deco) || {}; let first = null; for (let c = 1; c <= DECO[key].max; c++) { const id = dzId(key, c); if (!owns(id)) continue; if (!deco[id]) return id; first = first || id; } return first; };
// every piece you can place: each copy you own, and the festival pieces you own
function dzOwned() {
  const out = builtins().map(b => b.id);   // the house's own furniture first
  for (const k of DECO_ORDER) for (let c = 1; c <= DECO[k].max; c++) { const id = dzId(k, c); if (owns(id)) out.push(id); }
  for (const id of FEST_ORDER) if (owns(FEST_PIECES[id].own)) out.push(id);
  return out;
}
const dzOut = (def) => !def.fest || showFest(def.fest);   // a festival piece is only out in its festival
// where each piece stands now: its place in the save, else (a festival piece) its old spot in the row on the lawn
function dzPieces() {
  const deco = (G.view && G.view.deco) || {}, out = [];
  let fx0 = 4;
  for (const id of dzOwned()) {
    const def = dzDef(id); if (!def || !dzOut(def)) continue;
    const at = deco[id];
    if (at) { const [x, y] = dzClamp(def, at[0], at[1]); out.push({ id, def, x, y, fl: !!at[2], placed: true }); }
    else if (FEST_PIECES[id]) { out.push({ id, def, x: fx0 + def.w / 2, y: 98.6, fl: false, placed: false }); fx0 += def.w + 2.2; }
    else if (def.builtin) out.push({ id, def, x: def.home[0], y: def.home[1], fl: false, placed: false });   // (the house's own spots are good ones)
  }
  return out;
}
const dzSig = () => JSON.stringify([G.lv, (G.view && G.view.deco) || {}, dzOwned(), G.festKey, G.arr ? G.arr.sel : '']);
const dzScale = (def, y) => { const fi = floorOfY(y), F = floorsOf()[fi] || floorsOf()[0]; return def.cat === 'wall' ? depthS(F.back, fi) : depthS(y, fi); };
// Where a piece may stand, the house's own way: as boxes in the scene's units (x across, y down in %), each with the
// x-range it allows at a depth — a room's side walls lean in towards the back, so a piece stays inside them at whatever
// depth it stands, by its own half-width (a wide piano never pokes through a wall). Garden pieces: the garden's lawn up to
// the house, the strip of lawn in front of the house, the balcony (it's outdoors). Room pieces: every room's floor but the
// stairs. Wall pieces: a room's back wall, low enough that they stay under the ceiling.
const dzHalf = (def, y) => def.w * dzScale(def, y) / 2 * .86;   // (a drawing has a little air at its sides)
function dzRegions(def) {
  const L = LVS[G.lv], F = L.floors, out = [];
  const flat = (x0, x1, y0, y1) => ({ y0, y1, xr: (y, hw) => [x0 + hw, x1 - hw] });
  const room = (r, y0, y1) => { const Fr = F[r.f], dx = dxOf(r); return { y0, y1, xr: (y, hw) => { const u = clamp((Fr.front - y) / (Fr.front - Fr.back), 0, 1); return [r.x0 + dx * u + .3 + hw, r.x1 - dx * u - .3 - hw]; } }; };
  if (def.cat === 'garden') {
    out.push(flat(.8, L.garden - .4, F[0].back - .6, 99));
    out.push(flat(L.garden + .4, L.world - .8, F[0].front + 1.2, 99));
    for (const r of L.rooms) if (r.open) out.push(room(r, F[r.f].back + 1.2, F[r.f].front - .4));
    return out;
  }
  for (const r of L.rooms) {
    if (/^hall/.test(r.id)) continue;
    const Fr = F[r.f], dx = dxOf(r);
    if (def.cat === 'room') out.push(room(r, Fr.back + 1.2, Math.min(Fr.front - .3, band(r.f)[1] - WALKWAY)));   // never on the way from room to room
    else if (!r.open) { const h = def.w * depthS(Fr.back, r.f) * def.ar * 4 / 3; out.push(flat(r.x0 + dx + .6, r.x1 - dx - .6, Math.min(r.top + DC + 1 + h, Fr.back - 1.5), Fr.back - 1.5)); }
  }
  return out;
}
// the nearest point inside them (going into the room counts more, as everywhere in the house)
function dzClamp(def, x, y) {
  let best = null, bd = Infinity;
  for (const R of dzRegions(def)) {
    const cy = clamp(y, R.y0, R.y1); let [xa, xb] = R.xr(cy, dzHalf(def, cy));
    if (xa > xb) xa = xb = (xa + xb) / 2;   // (a room narrower than the piece: its middle)
    const cx = clamp(x, xa, xb), d = Math.hypot(cx - x, (cy - y) * 1.6);
    if (d < bd) { bd = d; best = [cx, cy]; }
  }
  return best || [x, y];
}
// …and never inside anything else: what takes up room is a piece's footprint on a floor (the same one you walk round) or
// its picture on a wall. A rug may lie under things, but not in the pond.
function dzRect(def, x, y) {
  const w = def.w * dzScale(def, y);
  if (def.cat === 'wall') return { x0: x - w / 2, x1: x + w / 2, y0: y - w * def.ar * 4 / 3, y1: y };
  if (def.flat) return { x0: x - w * .45, x1: x + w * .45, y0: y - 1.2, y1: y, flat: 1 };
  const f = def.foot || (def.walk ? [.42, .8] : [.3, .6]);
  return { x0: x - w * f[0], x1: x + w * f[0], y0: y - f[1], y1: y + .25 };
}
// a thing on the screen, in the scene's units
function dzWorldRect(el) {
  const r = el.getBoundingClientRect(); if (!r.width || !UI.scene) return null;
  const sc = UI.scene.getBoundingClientRect(), u = G.W / 100;
  return { x0: (r.left - sc.left) / u + G.camX, x1: (r.right - sc.left) / u + G.camX, y0: (r.top - sc.top - G.top) / G.H * 100, y1: (r.bottom - sc.top - G.top) / G.H * 100 };
}
// what a piece may not stand on: on a floor, everything with a footprint (the house's furniture, the 小窝's pieces, the
// pots, the garden's tree and pet house), the pond, the pieces you placed; on a wall, the windows, the clock, the 小窝's
// window and pictures, the other wall pieces
function dzSolids(def, self) {
  const out = [], L = LVS[G.lv], wall = def.cat === 'wall';
  if (wall) {
    for (const r of L.rooms) if (r.win) {
      const F = L.floors[r.f], dx = dxOf(r), a0 = r.x0 + dx, b0 = r.x1 - dx, top = r.top + DC, [cxf, ww, whh] = r.win, cx = a0 + (b0 - a0) * cxf, wy = top + (F.back - top) * .22;
      out.push({ x0: cx - ww / 2 - 1, x1: cx + ww / 2 + 1, y0: wy - 1, y1: wy + whh + 1 });
    }
    if (UI.house) for (const el of $$('.hm-clock, .hm-mwin, .hm-pwall, .hm-mpw', UI.house)) { const q = dzWorldRect(el); if (q) out.push(q); }
  } else {
    for (const o of G.obst || []) if (o.what !== 'deco' && !o.behind) out.push({ x0: o.x0 + BODY_X, x1: o.x1 - BODY_X, y0: o.y0 + BODY_Y, y1: o.y1 - BODY_Y });
    if (L.pond) { const [px, py, pw, ph] = L.pond; out.push({ x0: px, x1: px + pw, y0: py, y1: py + ph, pond: 1 }); }
  }
  for (const p of dzPieces()) if (p.id !== self && (p.def.cat === 'wall') === wall) { const q = dzRect(p.def, p.x, p.y); if (q && !q.flat) out.push(q); }
  return out;
}
function dzHit(q, solids) { for (const o of solids) { if (q.flat && !o.pond) continue; if (q.x0 < o.x1 && q.x1 > o.x0 && q.y0 < o.y1 && q.y1 > o.y0) return true; } return false; }
// where it may stand, nearest to (x, y), clear of everything: rings outwards from the wanted spot (with nowhere clear in
// reach, it stands where it may and overlaps)
function dzFree(def, x, y, self, solids) {
  solids = solids || dzSolids(def, self);
  const [cx, cy] = dzClamp(def, x, y);
  if (!dzHit(dzRect(def, cx, cy), solids)) return [cx, cy];
  for (let r = .6; r <= 30; r += .6) {
    let best = null, bd = Infinity;
    const n = Math.max(8, Math.round(r * 3));
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2, [qx, qy] = dzClamp(def, x + Math.cos(a) * r, y + Math.sin(a) * r / 1.6);
      if (dzHit(dzRect(def, qx, qy), solids)) continue;
      const d = Math.hypot(qx - x, (qy - y) * 1.6); if (d < bd) { bd = d; best = [qx, qy]; }
    }
    if (best) return best;
  }
  return [cx, cy];
}
// a piece put out from the tray: in the middle of what you are looking at, somewhere clear
function dzSpot(def, cx, self) {
  const F = floorsOf()[0], y = def.cat === 'garden' ? (cx < LVS[G.lv].garden ? G0 + 3 : 96.5) : def.cat === 'room' ? (F.back + F.front) / 2 : F.back - 3;
  return dzFree(def, cx, y, self).map(v => Math.round(v * 10) / 10);
}
// while you drag, where it may go glows softly: the lawns, the floors or the walls it belongs on
function dzZones(def) {
  const L = LVS[G.lv], polys = dzRegions(def).map((R) => { const [a0, a1] = R.xr(R.y0, 0), [b0, b1] = R.xr(R.y1, 0); return `<polygon points="${a0.toFixed(2)},${R.y0.toFixed(2)} ${a1.toFixed(2)},${R.y0.toFixed(2)} ${b1.toFixed(2)},${R.y1.toFixed(2)} ${b0.toFixed(2)},${R.y1.toFixed(2)}"/>`; }).join('');
  return `<svg class="hm-dz-zones" viewBox="0 0 ${L.world} 100" preserveAspectRatio="none" style="width:${L.world}%" aria-hidden="true">${polys}</svg>`;
}
// the width you can see the house in: the whole screen, but for the tray at the side of a phone on its side
const viewW = () => (G.arr && G.viewW ? G.viewW : G.VW);
function dzHtml(p) {
  const { def, x, y } = p, fi = floorOfY(y), F = floorsOf()[fi] || floorsOf()[0], s = dzScale(def, y), sel = !!(G.arr && G.arr.sel === p.id);
  // you walk round it. Indoors it blocks wherever it stands (no piece stands on the front of a floor, so the way from room
  // to room stays open), and so does the floor behind it, as deep as it is tall: the two of you are drawn in front of
  // everything, so standing there you would be standing IN it (reported 2026-11-30: CS on the 茶几). Garden pieces still
  // leave the front of the lawn open.
  if (def.foot && !def.flat && !def.walk && def.cat !== 'wall' && y <= F.front + .01 && G.obst && (def.cat === 'room' || y < passY(fi) - .3))
    addObst(x, y, def.w * s * def.foot[0], def.foot[1], fi, 'deco', def.cat === 'room' ? drawnH(def, s) : 0, def.builtin || def.key || p.id);
  const z = sel ? 9000 : def.cat === 'wall' ? 2 : def.flat ? 3 : Math.round(y * 10);
  let tool = '';
  if (sel) {   // its two buttons ride above it (below it when that would be under the buttons at the top)
    const topPx = G.top + (y - def.w * s * def.ar * 4 / 3) / 100 * G.H, below = topPx < (G.hudB || 0) + 64;
    tool = `<div class="hm-dz-tool${below ? ' hm-dz-below' : ''}"><button type="button" data-a="arr-flip">↔ 翻转</button><button type="button" data-a="arr-stow">${FEST_PIECES[p.id] || def.builtin ? '↶ 放回原处' : '↶ 收起'}</button></div>`;
  }
  const av = avKind(p.id);
  return `<div class="hm-abs hm-thing hm-dz-item${def.cat === 'room' || def.cat === 'wall' ? ' hm-in' : ''}${def.glow ? ' hm-glows' : ''}${def.cls ? ' ' + def.cls : ''}${sel ? ' hm-dz-sel' : ''}" data-dz="${p.id}"${av ? ` data-av="${av}"` : ''} style="left:${x}%;top:${y}%;width:${(def.w * s).toFixed(2)}%;z-index:${z}">${p.fl ? `<div class="hm-dz-fl">${def.svg}</div>` : def.svg}${tool}</div>`;
}
function renderDeco() {
  if (!UI.props) return;
  for (const el of $$('.hm-dz-item', UI.props)) el.remove();
  G.obst = (G.obst || []).filter(o => o.what !== 'deco');
  const D = G.arr && G.arr.drag, pcs = dzPieces();
  UI.props.insertAdjacentHTML('beforeend', pcs.map(p => (D && D.moved && p.id === D.id ? { ...p, x: D.x, y: D.y } : p)).map(dzHtml).join(''));
  G.dzSig = dzSig();
  // the 客厅's sofa is a piece now: its two seats go where it stands, and moving it from under someone stands them up
  const sofas = pcs.filter(p => p.def.builtin === 'sofa2').map(p => ({ id: p.id, x: p.x, y: p.y, w: p.def.w }));
  // 😴 the bed's two spots are seats too (after the sofas'), so walking there, the partner's phone and standing up come for free
  const beds = pcs.filter(p => p.def.builtin === 'bed').map(p => ({ id: p.id, x: p.x, y: p.y, w: p.def.w }));
  const benches = pcs.filter(p => p.def.builtin === 'bench').map(p => ({ id: p.id, x: p.x, y: p.y, w: p.def.w }));
  const dseats = pcs.filter(p => p.def.key && SEAT[p.def.key] && p.placed).map(p => ({ id: p.id, key: p.def.key, x: p.x, y: p.y, w: p.def.w, fl: p.fl }));
  const sig = JSON.stringify([sofas, beds, benches, dseats]);
  G.beds = beds; G.benches = benches; G.dseats = dseats;
  if (G.sofaSig && G.sofaSig !== sig) for (const k of ['cs', 'yy']) if (P[k] && (P[k].sit >= 0 || P[k].sitWant >= 0)) standUp(P[k]);
  G.sofas = sofas;
  if (G.sofaSig !== sig && G.W) seatsUpdate();   // (only the seats: re-setting the room's size restyles the whole house)
  G.sofaSig = sig;
  unstick(); useMark(); swPaint(); tvPaint();
  if (G.arr) arrTray();
  avPaint(); auPlace(true);
}
// someone standing where a piece of furniture now is (it was moved onto them, or a place saved before these rules) steps
// out to the nearest free spot — the same sum on both phones, so nothing needs saying
function unstick() {
  for (const k of ['cs', 'yy']) {
    const a = P[k];
    if (!a || a.fi < 0 || a.sit >= 0 || a.sitWant >= 0 || a.path.length || a.hv || (a.after && a.after.sit != null)) continue;
    if (blocked(a.x, a.y, a.fi)) { [a.x, a.y] = nearFree(a.fi, a.x, a.y); place(a); }
  }
}

/* ── 🎨 布置 mode: the walking buttons give way to a tray of your pieces; tap one in the house to pick it up, drag it,
   ↔ 翻转 or ↶ 收起 it; 完成. The house shrinks to stand above the tray (onResize), so what you drag is never under it;
   a drag on empty ground moves the view, and a piece dragged to the side of the screen moves the view with it. Each drop
   is one save action, on both phones at once; while you drag, the partner's phone sees the piece move ('dz'). ── */
const DZ_TABS = [['garden', '花园'], ['room', '屋里'], ['wall', '墙上']];
function arrOpen(pick) {
  if (!G.open || !UI.root) return;
  closeSheet(); closeActs(); stopHold(); hideHint();
  if (!G.arr) {
    G.arr = { sel: null, tab: 'garden', camT: G.camX, drag: null, pan: null, edge: 0, sentAt: 0 };
    UI.root.classList.add('hm-dz-on');
    UI.root.insertAdjacentHTML('beforeend', `<div class="hm-dz-top"><span class="hm-dz-ic" aria-hidden="true">🎨</span><div class="hm-dz-tt"><b>布置我们的家</b><small>点一下选中 · 拖到想放的地方</small></div><button type="button" class="hm-dz-done" data-a="arr-done">完成</button></div><div class="hm-dz-tray" role="region" aria-label="你们的东西"></div>`);
    UI.dzTop = UI.root.querySelector('.hm-dz-top'); UI.dzTray = UI.root.querySelector('.hm-dz-tray');
  }
  const d = pick && dzDef(pick); if (d) G.arr.tab = d.cat;
  renderDeco(); onResize();
  if (d) arrPick(pick);
}
function arrClose() {
  if (!G.arr) return;
  G.arr = null;
  UI.root.classList.remove('hm-dz-on');
  for (const el of [UI.dzTop, UI.dzTray]) if (el && el.parentNode) el.parentNode.removeChild(el);
  UI.dzTop = UI.dzTray = null;
  G.camT = null;   // the view goes back to following you
  renderDeco(); onResize();
}
function arrTray() {
  if (!G.arr || !UI.dzTray) return;
  const own = dzOwned().map(dzDef).filter(Boolean), deco = G.view.deco || {}, tab = G.arr.tab;
  const row = UI.dzTray.querySelector('.hm-dz-cards'), left = row ? row.scrollLeft : 0;
  const tabs = DZ_TABS.map(([k, n]) => { const c = own.filter(d => d.cat === k).length; return `<button type="button" class="hm-dz-tab${k === tab ? ' on' : ''}" data-dz-tab="${k}" role="tab" aria-selected="${k === tab}">${n}${c ? ` ${c}` : ''}</button>`; }).join('');
  const cards = own.filter(d => d.cat === tab).map(d => {
    const out = dzOut(d), at = !!deco[d.id] || (!!FEST_PIECES[d.id] && out) || !!d.builtin, sel = G.arr.sel === d.id;
    const st = !out ? `${FESTS[d.fest].n}那几天出来` : sel ? '选中了 · 拖它走' : d.builtin ? (deco[d.id] ? '挪过了 · 点一下选中' : '房子自带 · 点一下选中') : at ? '摆着 · 点一下选中' : '收起了 · 点一下摆出来';
    return `<button type="button" class="hm-dz-card${sel ? ' on' : ''}${at ? ' out' : ''}" data-dz-card="${d.id}"${out ? '' : ' disabled'}><span class="hm-dz-art">${d.svg}</span><b>${esc(d.n)}</b><small>${st}</small></button>`;
  }).join('');
  UI.dzTray.innerHTML = `<div class="hm-dz-tabs" role="tablist">${tabs}</div><div class="hm-dz-cards">${cards}<button type="button" class="hm-dz-card hm-dz-shop" data-a="arr-shop"><span class="hm-dz-art" aria-hidden="true">🛍️</span><b>去小店</b><small>${cards ? '再添一些' : '这里还没有东西'}</small></button></div>`;
  const nr = UI.dzTray.querySelector('.hm-dz-cards'); if (nr) nr.scrollLeft = left;
}
// a tray card or 去摆: select a piece where it stands (and bring it into view), or put one out where you are looking
function arrPick(id) {
  const def = dzDef(id); if (!def || !G.arr) return;
  if (!dzOut(def)) return say(`${def.n}只在${FESTS[def.fest].n}那几天出来`);
  const p = dzPieces().find(q => q.id === id);
  G.arr.sel = id;
  if (p) { arrFocus(p.x); renderDeco(); return; }
  const vis = viewW() / (G.W / 100), [x, y] = dzSpot(def, G.arr.camT + vis / 2, id);
  act({ t: 'place', k: id, x, y, fl: 0 });
  say(`${def.n}摆出来了 · 拖到想放的地方`);
}
function arrFocus(x) { const vis = viewW() / (G.W / 100), max = LVS[G.lv].world - vis; if (max > 0) G.arr.camT = clamp(x - vis / 2, 0, max); }
function arrFlip() { const p = G.arr && dzPieces().find(q => q.id === G.arr.sel); if (p) act({ t: 'place', k: p.id, x: p.x, y: p.y, fl: p.fl ? 0 : 1 }); }
function arrStow() {
  const id = G.arr && G.arr.sel, def = dzDef(id); if (!def) return;
  G.arr.sel = null;
  const moved = !!(G.view.deco || {})[id];
  if (moved) act({ t: 'stow', k: id }); else renderDeco();
  say(def.builtin && !moved ? `${def.n}本来就在这里` : FEST_PIECES[id] || def.builtin ? `${def.n}放回原来的地方了` : `${def.n}收起来了 · 在下面这一排`);
}
function arrDown(e) {
  const A = G.arr; if (!A || e.button > 0 || e.target.closest('.hm-dz-tool')) return;
  const el = e.target.closest('.hm-dz-item'), [wx, wy] = sceneXY(e);
  if (el) {
    const id = el.dataset.dz, p = dzPieces().find(q => q.id === id); if (!p) return;
    e.preventDefault();
    if (A.sel !== id) { A.sel = id; renderDeco(); }
    A.drag = { id, pid: e.pointerId, ox: p.x - wx, oy: p.y - wy, x: p.x, y: p.y, fl: p.fl, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, moved: false, solids: dzSolids(p.def, id) };
  } else A.pan = { pid: e.pointerId, sx: e.clientX, cam0: A.camT, moved: false };
  try { UI.scene.setPointerCapture(e.pointerId); } catch (err) {}
}
function arrMove(e) {
  const A = G.arr; if (!A) return;
  if (A.drag && e.pointerId === A.drag.pid) {
    const D = A.drag; D.cx = e.clientX; D.cy = e.clientY;
    if (!D.moved && Math.hypot(e.clientX - D.sx, e.clientY - D.sy) < 5) return;
    if (!D.moved) { D.moved = true; const el = UI.props.querySelector(`.hm-dz-item[data-dz="${D.id}"]`); if (el) el.classList.add('hm-dz-drag'); UI.props.insertAdjacentHTML('afterbegin', dzZones(dzDef(D.id))); try { navigator.vibrate && navigator.vibrate(8); } catch (err) {} }
    A.edge = e.clientX < 44 ? -1 : e.clientX > viewW() - 44 ? 1 : 0;
    arrDragTo();
  } else if (A.pan && e.pointerId === A.pan.pid) {
    const dx = e.clientX - A.pan.sx; if (Math.abs(dx) > 5) A.pan.moved = true;
    if (A.pan.moved) { const vis = viewW() / (G.W / 100), max = Math.max(0, LVS[G.lv].world - vis); A.camT = clamp(A.pan.cam0 - dx / (G.W / 100), 0, max); }
  }
}
// the piece under the finger, kept where it may stand; the partner's phone is told every 120 ms
function arrDragTo() {
  const A = G.arr, D = A && A.drag, def = D && dzDef(D.id); if (!def) return;
  const [wx, wy] = sceneXY({ clientX: D.cx, clientY: D.cy }), [x, y] = dzFree(def, wx + D.ox, wy + D.oy, D.id, D.solids);
  D.x = x; D.y = y;
  const el = UI.props.querySelector(`.hm-dz-item[data-dz="${D.id}"]`);
  if (el) { el.style.left = x.toFixed(2) + '%'; el.style.top = y.toFixed(2) + '%'; el.style.width = (def.w * dzScale(def, y)).toFixed(2) + '%'; }
  const now = performance.now(); if (now - A.sentAt > 120) { A.sentAt = now; send('dz', { k: D.id, x: r1(x), y: r1(y) }); }
}
function arrUp(e) {
  const A = G.arr; if (!A) return;
  if (A.drag && e.pointerId === A.drag.pid) {
    const D = A.drag; A.drag = null; A.edge = 0;
    for (const z of $$('.hm-dz-zones', UI.props)) z.remove();
    if (D.moved) act({ t: 'place', k: D.id, x: r1(D.x), y: r1(D.y), fl: D.fl ? 1 : 0 });
  } else if (A.pan && e.pointerId === A.pan.pid) {
    const moved = A.pan.moved; A.pan = null;
    if (!moved && A.sel) { A.sel = null; renderDeco(); }   // a tap on nothing lets go of the selection
  }
}
// the keyboard while arranging: ← → ↑ ↓ move the piece you picked, F turns it round, Delete puts it away, Esc is 完成
function arrKey(e) {
  const k = keyName(e), p = G.arr.sel && dzPieces().find(q => q.id === G.arr.sel);
  if (KEY_V[k] && !/^[wasd]$/.test(k)) {
    e.preventDefault(); if (!p) { say('先点一样东西选中它'); return true; }
    const [dx, dy] = KEY_V[k], [x, y] = dzFree(p.def, p.x + dx * 1.5, p.y + dy * (p.def.cat === 'wall' ? 1.5 : 1), p.id);
    act({ t: 'place', k: p.id, x: r1(x), y: r1(y), fl: p.fl ? 1 : 0 }); arrFocus(x); return true;
  }
  if (k === 'f' && !e.repeat) { e.preventDefault(); arrFlip(); return true; }
  if ((k === 'Delete' || k === 'Backspace') && !e.repeat) { e.preventDefault(); arrStow(); return true; }
  if (KEY_MENU[k]) { e.preventDefault(); return true; }   // the menus wait until 完成
  return KEY_V[k] ? (e.preventDefault(), true) : false;   // W A S D don't walk while arranging
}
// the save's places as any phone wrote them: well-formed [x, y, flip] for ids that look like pieces, at most 160 (a
// piece this phone doesn't know yet — from a newer app — is kept, so an older phone saving doesn't wipe it)
function dzNorm(o) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(o)) {
    if (n >= 160) break;
    if (!/^hm_[a-z0-9_~]{1,36}$/.test(k) || !Array.isArray(v) || v.length < 2) continue;
    const x = +v[0], y = +v[1];
    if (!isFinite(x) || !isFinite(y) || x < -5 || x > 160 || y < 0 || y > 100) continue;
    out[k] = [x, y, v[2] ? 1 : 0]; n++;
  }
  return out;
}
// the partner placed, moved or put away a piece: on this phone at once (their phone saves it)
function dzHeardOp(o) {
  if (!o || o.who !== CHAR[peerK()] || !dzDef(o.k)) return;
  const op = { t: o.t, k: o.k, x: +o.x, y: +o.y, fl: o.fl ? 1 : 0, who: o.who, id: String(o.id || '').slice(0, 24), date: G.today };
  if (op.t === 'place' && !(okX(op.x) && okY(op.y))) return;
  if (!apply(G.view, op)) return;
  G.remote.push({ op, at: Date.now() });
  recompute();
  const now = Date.now(); if (now - (G.dzSaidAt || 0) > 6000) { G.dzSaidAt = now; say(`🎨 ${nameOf(peerK())} 在布置家里`); }
}
// …and while they drag one, it moves here too (only their drop is saved)
function dzHeardDrag(m) {
  const def = dzDef(m.k);
  if (!def || !okX(m.x) || !okY(m.y) || !UI.props || (G.arr && G.arr.drag && G.arr.drag.id === m.k)) return;
  const el = UI.props.querySelector(`.hm-dz-item[data-dz="${m.k}"]`); if (!el) return;
  const [x, y] = dzClamp(def, m.x, m.y);
  el.style.left = x + '%'; el.style.top = y + '%'; el.style.width = (def.w * dzScale(def, y)).toFixed(2) + '%';
  if (!el.classList.contains('hm-dz-sel')) el.style.zIndex = def.cat === 'wall' ? 2 : def.flat ? 3 : Math.round(y * 10);
}
/* What is for sale is split by where it goes (asked 2026-11-30: 「house item should buy at house, the small shop can show
   outside house item」, 「and the house should be same」): 🏠 房子 sells the house and what goes IN it (屋里 furniture, 墙上
   pieces), 🎁 小店 what goes OUTSIDE (花园, and the festival things, which stand in the garden). Both are tabs of the
   same cards. */
const SHOP_TABS = [['garden', '花园'], ['fest', '节日']];
const HOUSE_TABS = [['lv', '房子'], ['room', '屋里'], ['wall', '墙上']];
const decoCount = (k) => DECO_ORDER.filter(x => DECO[x].cat === k && (!DECO_RETIRED.has(x) || dzCopies(x))).length;
function tabsHtml(list, on, attr) {
  return `<div class="hm-dz-tabs hm-dz-stabs" role="tablist">${list.map(([k, n]) => `<button type="button" class="hm-dz-tab${k === on ? ' on' : ''}" data-${attr}="${k}" role="tab" aria-selected="${k === on}">${n}${DECO_ORDER.some(x => DECO[x].cat === k) ? ` ${decoCount(k)}` : ''}</button>`).join('')}</div>`;
}
// the cards of one kind of piece: buy (another copy, while there is one to buy), 去摆
function decoCards(cat) {
  let c = 0; try { c = API.coins(); } catch (e) {}
  const cards = DECO_ORDER.filter(k => DECO[k].cat === cat && (!DECO_RETIRED.has(k) || dzCopies(k))).map(k => {
    const it = DECO[k], have = dzCopies(k), next = DECO_RETIRED.has(k) ? '' : dzNext(k), poor = c < it.price;
    const buyB = next ? `<button type="button" class="hm-buy" data-buy="${next}"${poor ? ' disabled' : ''}>${poor ? `还差 🪙 ${it.price - c}` : `${have ? '再买一个' : '买'} 🪙 ${it.price}`}</button>` : '';
    const goB = have ? `<button type="button" class="hm-dz-go" data-dz-go="${dzGoId(k)}">去摆</button>` : '';
    const tags = [it.glow ? '<span class="hm-tagx keep">晚上会亮</span>' : '', it.flat ? '<span class="hm-tagx keep">可以踩上去</span>' : '', k === 'rosearch' ? '<span class="hm-tagx keep">可以走过去</span>' : '',
      it.max > 1 ? `<span class="hm-tagx">${have ? `有 ${have} 个 · 最多 ${it.max}` : `最多 ${it.max} 个`}</span>` : have ? '<span class="hm-tagx">已经是你们的 ✓</span>' : ''].join('');
    return `<div class="hm-item hm-dz-it"><span class="hm-dz-art" aria-hidden="true"><svg viewBox="0 0 100 100">${it.art}</svg></span><b>${it.n}</b><span class="hm-tip">${it.tip}</span>${tags ? `<div class="hm-tags">${tags}</div>` : ''}<div class="hm-dz-btns">${buyB}${goB}</div></div>`;
  }).join('');
  const where = cat === 'wall' ? '挂在每个房间的墙上' : cat === 'room' ? '摆在每个房间的地上，阳台也行' : '摆在花园、门前的草地上，阳台也行';
  const other = cat === 'garden' ? '屋里和墙上的东西在「🏠 房子」里买。' : '花园里的东西在「🎁 小店」里买。';
  return `<p class="hm-how">买来的东西在「🎨 布置」里${where}，以后想挪就挪。一直都有得买，不用等节日。${other}🪙 你们有 ${c} 小窝币。</p><div class="hm-items">${cards}</div>`;
}
// 🎁 小店: outside. During a festival it opens on 节日: those pieces are only on sale for a few days
function shopHtml() {
  const tab = SHOP_TABS.some(t => t[0] === G.shopTab) ? G.shopTab : Object.keys(FESTS).some(f => festWin(f, G.today).on) ? 'fest' : 'garden';
  return tabsHtml(SHOP_TABS, tab, 'shop-tab') + (tab === 'fest' ? festShopHtml() : decoCards('garden'));
}

/* ── the three houses. x is in % of the scene's WIDTH and may run past 100 (a bigger house is a wider world and the
   view follows you); y is in % of the scene's height. A room is a box seen from the front with its front wall taken
   away: `top` is the front edge of its ceiling, and it stands on its storey's floor `f`. Furniture is [kind, x, y of its
   feet, width]; pots are [x, y]. ── */
const LVS = {
  1: { name: '小木屋', world: 100, garden: 40,
       floors: [{ back: 76, front: 92 }],
       rooms: [{ id: 'living', n: '客厅', x0: 40, x1: 92, top: 46, f: 0, win: [.62, 7, 7.5] }],
       roof: [36, 96, 22, 46], chim: [80, 4, 9],
       things: [['lamp', 44, 79.4, 4], ['tv', 81, 79.6, 13], ['sofa2', 55, 84.2, 19], ['ctable', 57, 88.2, 11], ['plant', 89, 88.6, 6]], pots: [[13, G0], [26, G0]], garden_things: [['tree', 6, 80, 14], ['pethouse', 35.4, 80.5, 6]] },
  2: { name: '小平房', world: 132, garden: 40,
       floors: [{ back: 76, front: 92 }],
       rooms: [{ id: 'living', n: '客厅', x0: 40, x1: 92, top: 46, f: 0, win: [.62, 7, 7.5] }, { id: 'bed', n: '卧室', x0: 92, x1: 128, top: 46, f: 0, win: [.5, 7, 8], clock: .84 }],
       roof: [36, 132, 20, 46], chim: [118, 4, 9],
       things: [['lamp', 44, 79.4, 4], ['tv', 81, 79.6, 13], ['sofa2', 55, 84.2, 19], ['ctable', 57, 88.2, 11], ['shelf', 96.8, 78.8, 7.4], ['nstand', 103.4, 79.4, 5.6], ['bed', 113.6, 81.6, 18.4], ['nstand', 123.8, 79.4, 5.6], ['bear', 98.6, 88.6, 3.6], ['plant', 125.4, 88.6, 5.4]],
       pots: [[9, G0], [20, G0], [31, G0]], garden_things: [['tree', 4, 80, 14], ['pethouse', 35.4, 80.5, 6]] },
  3: { name: '两层小楼', world: 142, garden: 40,
       floors: [{ back: 78, front: 92 }, { back: 45.5, front: 56 }],
       rooms: [
         { id: 'living', n: '客厅', x0: 40, x1: 92, top: 59, f: 0, win: [.62, 6.5, 6.5] }, { id: 'hall', n: '楼梯', x0: 92, x1: 104, top: 59, f: 0 },
         { id: 'kitchen', n: '厨房', x0: 104, x1: 140, top: 59, f: 0, win: [.5, 6, 6] },
         { id: 'bed', n: '二楼卧室', x0: 40, x1: 92, top: 24, f: 1, win: [.36, 7, 7.5] }, { id: 'hall2', n: '楼梯', x0: 92, x1: 104, top: 24, f: 1, clock: .4 },
         { id: 'balcony', n: '阳台', x0: 104, x1: 140, top: 24, f: 1, open: true }],
       roof: [36, 144, 6, 24], chim: [128, 4, 8],
       things: [['lamp', 44, 81.4, 4], ['tv', 81, 81.6, 13], ['sofa2', 55, 85.2, 19], ['ctable', 57, 88.6, 11], ['stove', 112, 82, 9], ['table', 124, 86, 11], ['fridge', 134, 81, 8], ['shelf', 46.6, 47.8, 7.4], ['nstand', 56.2, 48.4, 5.6], ['bed', 66.6, 50.6, 18.4], ['nstand', 77, 48.4, 5.6], ['bear', 86.4, 54.6, 3.6], ['bench', 133, 48.8, 8]],
       pots: [[8, G0], [16, G0], [24, G0], [32, G0], [111, G1], [121, G1]],
       garden_things: [['tree', 4, 80, 14], ['pethouse', 35.4, 80.5, 5.6]],
       stairs: { bx: 94.2, by: 86.5, tx: 101.6, ty: 50.5 }, pond: [3, 93.6, 24, 5], balcony: [104, 140] },
};

/* ── the shared save ──────────────────────────────────────────────────────────────────────────── */
// { v, pots: [null | { id, seed, at, w: { date: bits } }], picked, album: { seed: n }, log: [[date, who, seed]], pos: { char1: {x, f, at} } }
const blank = () => ({ v: 1, pots: [], picked: 0, album: {}, log: [], pos: {}, deco: {} });
const clone = (d) => JSON.parse(JSON.stringify(d));
function norm(d) {
  const b = blank();
  if (!d || typeof d !== 'object') return b;
  return { ...b, ...d, pots: Array.isArray(d.pots) ? d.pots.slice(0, 6) : [], album: d.album && typeof d.album === 'object' ? d.album : {},
    log: Array.isArray(d.log) ? d.log : [], pos: d.pos && typeof d.pos === 'object' ? d.pos : {}, picked: Number.isInteger(d.picked) && d.picked >= 0 ? d.picked : 0, deco: dzNorm(d.deco),
    tv: Array.isArray(d.tv) ? d.tv.filter(q => q && /^[A-Za-z0-9_-]{11}$/.test(q.v || '')).slice(-30) : [], pl: plNorm(d.pl),
    notes: Array.isArray(d.notes) ? d.notes.filter(n => n && typeof n.id === 'string' && BIT[n.to] && BIT[n.by]).slice(-4) : [] };
}
// 🎵 我们的歌单: { off: [song ids not on the list], n: { song id: the name you gave it } }
function plNorm(p) {
  const off = p && Array.isArray(p.off) ? [...new Set(p.off.filter(k => typeof k === 'string' && SONG_ID.test(k)))].slice(-120) : [];
  const n = {};
  if (p && p.n && typeof p.n === 'object') for (const [k, v] of Object.entries(p.n).slice(0, 120)) if (SONG_ID.test(k) && typeof v === 'string' && v.trim()) n[k] = v.trim().slice(0, PL_NAME);
  return { off, n };
}
// How far a planting has got, from its waterings alone — derived, so two phones can never disagree.
// One of you watering = one step, both of you the same day = two. A growing plant left WILT days droops;
// the watering that saves it doesn't make it grow.
function grow(p, today) {
  if (!p) return { stage: 0, wilted: false, last: null, days: 0 };
  const days = Object.keys(p.w || {}).filter(d => d <= today).sort();
  let stage = 0, last = null;
  for (const d of days) {
    if (stage >= 5) break;
    if (stage >= 1 && last && dayDiff(last, d) >= WILT) { last = d; continue; }
    stage = Math.min(5, stage + (p.w[d] === 3 ? 2 : 1));
    last = d;
  }
  const wilted = stage >= 1 && stage < 5 && !!last && dayDiff(last, today) >= WILT;
  return { stage, wilted, last, days: days.length };
}
// Every change to the garden is one of these. apply() returns the new save, or null when the action no
// longer makes sense on this save (the flower was already picked, the pot was already planted…) — which
// is also what makes replaying an action after a refused write safe.
function apply(data, op) {
  const d = clone(norm(data));
  const p = d.pots[op.pot];
  if (op.t === 'plant') {
    if (p || !SEEDS[op.seed] || !(op.pot >= 0 && op.pot < 6)) return null;
    while (d.pots.length <= op.pot) d.pots.push(null);
    d.pots[op.pot] = { id: op.id, seed: op.seed, at: op.date, by: op.who, w: {} };
    return d;
  }
  if (op.t === 'water') {
    if (!p || p.id !== op.id) return null;
    const g = grow(p, op.date), bit = BIT[op.who];
    if (!bit || g.stage >= 5 || ((p.w[op.date] || 0) & bit)) return null;
    p.w[op.date] = (p.w[op.date] || 0) | bit;
    return d;
  }
  if (op.t === 'pick') {
    if (!p || p.id !== op.id || grow(p, op.date).stage < 5) return null;
    d.pots[op.pot] = null;
    d.picked += 1;
    d.album[p.seed] = (d.album[p.seed] || 0) + 1;
    d.log = d.log.concat([[op.date, op.who, p.seed, p.id]]).slice(-30);
    return d;
  }
  if (op.t === 'pos') {
    if (!BIT[op.who]) return null;
    d.pos[op.who] = { x: Math.round(op.x * 10) / 10, ...(typeof op.y === 'number' && isFinite(op.y) ? { y: Math.round(op.y * 10) / 10 } : {}), f: op.f ? 1 : 0, at: op.at,
      ...(op.z ? { z: 1, zt: typeof op.zt === 'number' && op.zt <= op.at ? op.zt : op.at } : {}) };
    return d;
  }
  // 🌙 something left for the partner to find (盖被子): four at most; read, it goes
  if (op.t === 'note') {
    if (!BIT[op.who] || !BIT[op.to] || op.who === op.to || op.k !== 'tuck' || typeof op.id !== 'string' || !/^n[a-z0-9]{4,24}$/.test(op.id) || !(op.at > 0)) return null;
    if (d.notes.some(n => n.id === op.id)) return null;
    d.notes = [...d.notes, { id: op.id, by: op.who, to: op.to, k: op.k, at: op.at }].slice(-4);
    return d;
  }
  if (op.t === 'noteseen') {
    const n = d.notes.find(q => q.id === op.id);
    if (!n || n.to !== op.who) return null;
    d.notes = d.notes.filter(q => q.id !== op.id);
    return d;
  }
  // 🎨 布置: put a piece somewhere (or move it, or turn it round), or put it away
  if (op.t === 'place') {
    if (!dzDef(op.k) || !(typeof op.x === 'number' && isFinite(op.x) && op.x >= -5 && op.x <= 160) || !(typeof op.y === 'number' && isFinite(op.y) && op.y >= 0 && op.y <= 100)) return null;
    d.deco = { ...d.deco, [op.k]: [Math.round(op.x * 10) / 10, Math.round(op.y * 10) / 10, op.fl ? 1 : 0] };
    return d;
  }
  if (op.t === 'stow') {
    if (!d.deco[op.k]) return null;
    const n = { ...d.deco }; delete n[op.k]; d.deco = n;
    return d;
  }
  // 📺 我们的片单: the videos you have watched together, newest last, thirty at most
  if (op.t === 'tvadd') {
    if (!/^[A-Za-z0-9_-]{11}$/.test(op.v || '') || !BIT[op.who]) return null;
    const L = (d.tv || []).filter(q => q.v !== op.v);
    L.push({ v: op.v, n: String(op.n || op.v).slice(0, 60), by: op.who, at: +op.at || 0 });
    d.tv = L.slice(-30);
    return d;
  }
  if (op.t === 'tvdel') {
    if (!(d.tv || []).some(q => q.v === op.v)) return null;
    d.tv = d.tv.filter(q => q.v !== op.v);
    return d;
  }
  // 🎵 我们的歌单: tick a song on or off the list, or give it a name (an empty name gives it back its own)
  if (op.t === 'songoff') {
    const ks = Array.isArray(op.ks) ? op.ks.slice(0, 60) : [op.k];
    if (!ks.length || !ks.every(k => SONG_ID.test(k || '')) || !BIT[op.who]) return null;
    const off = new Set(d.pl.off), was = off.size + ':' + [...off].join();
    for (const k of ks) { if (op.off) off.add(k); else off.delete(k); }
    if (off.size + ':' + [...off].join() === was) return null;
    d.pl = { ...d.pl, off: [...off].slice(-120) };
    return d;
  }
  if (op.t === 'songname') {
    if (!SONG_ID.test(op.k || '') || !BIT[op.who]) return null;
    const v = String(op.n || '').trim().slice(0, PL_NAME), n = { ...d.pl.n };
    if ((n[op.k] || '') === v) return null;
    if (v) n[op.k] = v; else delete n[op.k];
    d.pl = { ...d.pl, n };
    return d;
  }
  return null;
}
const fold = (data, ops) => ops.reduce((acc, op) => apply(acc, op) || acc, norm(data));
// Is this action of ours already in the save? (A write can land with its answer lost on the way back;
// the retry is then refused, and the save it hands back already holds what we did.)
function landed(data, op) {
  const d = norm(data), p = d.pots[op.pot];
  if (op.t === 'plant') return !!p && p.id === op.id;
  if (op.t === 'water') return !!p && p.id === op.id && !!((p.w || {})[op.date] & BIT[op.who]);
  if (op.t === 'pick') return d.log.some(e => e[3] === op.id && e[1] === op.who);
  if (op.t === 'place') { const v = d.deco[op.k]; return !!v && v[0] === Math.round(op.x * 10) / 10 && v[1] === Math.round(op.y * 10) / 10 && v[2] === (op.fl ? 1 : 0); }
  if (op.t === 'stow') return !d.deco[op.k];
  if (op.t === 'songoff') return (Array.isArray(op.ks) ? op.ks : [op.k]).every(k => d.pl.off.includes(k) === !!op.off);
  if (op.t === 'songname') return (d.pl.n[op.k] || '') === String(op.n || '').trim().slice(0, PL_NAME);
  return false;
}
// who got there first, from the save
function firstBy(data, op) {
  const d = norm(data), p = d.pots[op.pot];
  if (op.t === 'pick') { const e = d.log.slice().reverse().find(e => e[3] === op.id); return e ? e[1] : ''; }
  if (op.t === 'plant') return p ? (p.by || '') : '';
  return '';
}

/* ── state ─────────────────────────────────────────────────────────────────────────────────────── */
let API = null;
const G = {
  open: false, lv: 1, me: 'cs', W: 0, H: 0, camX: 0, camT: 0, raf: 0, last: 0, hold: 0, lead: 'me',
  srv: { data: blank(), rev: 0, loaded: false }, pending: [], remote: [], view: blank(), busy: false, failAt: 0,
  partner: { at: 0, on: false, x: 0, f: 0, v: HOME_V, away: false }, today: '', fest: null, fests: new Set(), festKey: '', season: '', night: false, dusk: false,
  timers: [], lastStatus: '', lastPots: '', tab: 'garden', sheet: null, dayTick: 0,
};
const UI = {};
const P = {};       // the two people, keyed cs / yy
let pet = null;
const meK = () => G.me, peerK = () => OTHER[G.me];
const nameOf = (k) => (API && API.names && API.names[k]) || (k === 'cs' ? 'CS' : 'YY');

/* ── dates and festivals ─────────────────────────────────────────────────────────────────────── */
// Every theme the app has on a date, not only the one that wins it: on 12-24 the 周年 wins the sky, but
// it is still 圣诞 in the garden. [{ id, name }], cached per day.
const dayCache = new Map(), festCache = new Map();
function themesAt(d) {
  if (dayCache.has(d)) return dayCache.get(d);
  let r = [];
  try { r = (API.themesAt(d) || []).filter(t => t && FESTS[t.id]); } catch (e) {}
  dayCache.set(d, r);
  return r;
}
const festOn = (id, d) => themesAt(d).some(t => t.id === id);
// a festival's window: from a week before it until a few days after (a week after the anniversary)
function festWin(id, today) {
  const k = id + today;
  if (festCache.has(k)) return festCache.get(k);
  const grace = id === 'anniv' ? 7 : 2;
  let on = false;
  for (let i = -grace; i <= 7 && !on; i++) on = festOn(id, addDays(today, i));
  let left = 0;
  if (on) {
    let end = -grace;
    for (let i = -grace; i <= 40; i++) if (festOn(id, addDays(today, i))) end = i;
    left = Math.max(1, end + grace + 1);
  }
  const r = { on, left };
  festCache.set(k, r);
  return r;
}
// the festival that colours the sky: the app's own winner when it is one of ours
function topFest(d, all) { let top = null; try { top = API.themeAt(d); } catch (e) {} return top && all.some(x => x.id === top.id) ? top.id : all[0].id; }
function seasonOf(today) { const m = +today.slice(5, 7); return m >= 3 && m <= 5 ? 'spring' : m <= 8 && m >= 6 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'; }
function seedState(key, today) {
  const s = SEEDS[key], picked = G.view.picked || 0;
  if (s.fest) { const w = festWin(s.fest, today); return w.on ? { ok: true, left: w.left } : { ok: false, why: `${FESTS[s.fest].n}的时候才能种` }; }
  return picked >= s.unlock ? { ok: true } : { ok: false, why: `收满 ${s.unlock} 朵花解锁（还差 ${s.unlock - picked}）` };
}

/* ── drawing pots and flowers ────────────────────────────────────────────────────────────────── */
function bloom(shape, col, top) {
  const cx = 50, cy = top - 3;
  let p = '';
  const ring = (n, r, rx, ry, fill) => { for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; p += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rx}" ry="${ry}" transform="rotate(${(a * 57.3 + 90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${fill}"/>`; } };
  if (shape === 'daisy') { ring(11, 8, 2.6, 6.5, col); p += `<circle cx="${cx}" cy="${cy}" r="4.6" fill="#FFD34E" stroke="#E8A32E" stroke-width="1.2"/>`; }
  else if (shape === 'sun') { ring(13, 10, 3, 7, col); p += `<circle cx="${cx}" cy="${cy}" r="7" fill="#8A5A2B" stroke="#5E3B19" stroke-width="1.4"/><circle cx="48" cy="${cy - 2}" r="1.4" fill="#C9965A"/>`; }
  else if (shape === 'cup') p += `<path d="M40 ${cy + 4}Q38 ${cy - 8} 43 ${cy - 11}L46.5 ${cy - 4}L50 ${cy - 12}L53.5 ${cy - 4}L57 ${cy - 11}Q62 ${cy - 8} 60 ${cy + 4}Q50 ${cy + 11} 40 ${cy + 4}Z" fill="${col}" stroke="rgba(0,0,0,.22)" stroke-width="1.6" stroke-linejoin="round"/><path d="M45 ${cy}q2 -5 0 -8" stroke="#fff" stroke-width="1.6" opacity=".55" fill="none" stroke-linecap="round"/>`;
  else if (shape === 'cluster') { const pts = [[0, 0], [-6, -2], [6, -2], [-3, -7], [3, -7], [-5, 4], [5, 4], [0, 6], [0, -11]]; for (const [dx, dy] of pts) p += `<circle cx="${cx + dx}" cy="${cy + dy}" r="4.2" fill="${col}" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`; p += `<circle cx="${cx - 2}" cy="${cy - 3}" r="1.5" fill="#fff" opacity=".6"/>`; }
  else if (shape === 'spike') { for (let k = 0; k < 6; k++) p += `<ellipse cx="${cx + (k % 2 ? 2.2 : -2.2)}" cy="${cy + 6 - k * 4.2}" rx="${3.4 - k * .3}" ry="2.6" fill="${col}" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`; }
  else if (shape === 'star5') { for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 5; p += `<circle cx="${(cx + Math.cos(a) * 6.6).toFixed(1)}" cy="${(cy + Math.sin(a) * 6.6).toFixed(1)}" r="5.6" fill="${col}" stroke="rgba(0,0,0,.16)" stroke-width="1"/>`; } p += `<circle cx="${cx}" cy="${cy}" r="3.6" fill="#FFF3B0" stroke="#E8B04B" stroke-width="1"/>`; }
  else if (shape === 'rose') p += `<circle cx="${cx}" cy="${cy}" r="9" fill="${col}" stroke="#B5283F" stroke-width="1.6"/><path d="M${cx - 5} ${cy + 1}q5 -9 10 0q-5 5 -10 0zM${cx - 2.5} ${cy - 1}q2.5 -4 5 0" fill="none" stroke="#B5283F" stroke-width="1.5" stroke-linecap="round"/>`;
  else if (shape === 'poin') { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; const x1 = cx + Math.cos(a) * 11, y1 = cy + Math.sin(a) * 11, x2 = cx + Math.cos(a + .45) * 4, y2 = cy + Math.sin(a + .45) * 4, x3 = cx + Math.cos(a - .45) * 4, y3 = cy + Math.sin(a - .45) * 4; p += `<path d="M${x2.toFixed(1)} ${y2.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}L${x3.toFixed(1)} ${y3.toFixed(1)}Z" fill="${col}" stroke="#A72A22" stroke-width="1.2" stroke-linejoin="round"/>`; } p += `<circle cx="${cx}" cy="${cy}" r="2.4" fill="#FFD34E"/><circle cx="${cx + 3}" cy="${cy + 1}" r="1.4" fill="#7FBF5A"/>`; }
  else if (shape === 'pumpkin') p += `<path d="M50 ${top - 3}q3 -6 8 -6" stroke="#4F8E46" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="50" cy="${top + 8}" rx="16" ry="12" fill="#FF9E3D" stroke="#C96A1C" stroke-width="2.5"/><path d="M50 ${top - 3}V${top + 19}M41 ${top - 1}Q36 ${top + 8} 41 ${top + 18}M59 ${top - 1}Q64 ${top + 8} 59 ${top + 18}" stroke="#C96A1C" stroke-width="1.6" fill="none"/>`;
  return p;
}
function potSvg(pl, g, inPot = true) {
  const s = pl ? SEEDS[pl.seed] || SEEDS.daisy : null;
  const stage = pl ? g.stage : -1, stem = [0, 14, 24, 34, 42, 46][Math.max(0, stage)], top = 62 - stem;
  let p = '';
  if (stage === 0) p += '<ellipse cx="50" cy="60" rx="7" ry="3.4" fill="#5E3A26"/><path d="M47 58q3 -3 6 0" stroke="#8A5A3B" stroke-width="1.6" fill="none"/>';
  else if (stage > 0) {
    const big = s.shape === 'sun' && stage >= 3 ? 1.12 : 1;
    p += `<g class="hm-plant"${big !== 1 ? ` transform="translate(50 62) scale(1 ${big}) translate(-50 -62)"` : ''}><path d="M50 62V${top}" stroke="#3E8E4A" stroke-width="4" stroke-linecap="round"/>`;
    if (stage === 1) p += `<path d="M50 ${top}q-9 -8 -14 -2q6 5 14 2zM50 ${top}q9 -8 14 -2q-6 5 -14 2z" fill="#5DB565"/>`;
    if (stage >= 2) p += `<path d="M50 ${62 - stem * .42}q-14 -10 -20 -2q8 6 20 2z" fill="#5DB565"/><path d="M50 ${62 - stem * .55}q14 -10 20 -2q-8 6 -20 2z" fill="#5DB565"/>`;
    if (stage >= 3) p += `<path d="M50 ${62 - stem * .78}q-10 -8 -15 -2q6 5 15 2z" fill="#6CC274"/>`;
    if (stage === 4) p += `<path d="M50 ${top + 3}q-8 -10 0 -18q8 8 0 18z" fill="${s.col}" stroke="rgba(0,0,0,.2)" stroke-width="1.5"/>`;
    if (stage === 5) p += bloom(s.shape, s.col, top);
    p += '</g>';
  }
  const potArt = inPot ? `<path d="M28 62H72L65 94H35Z" fill="#E58A5C" stroke="#B9653C" stroke-width="3" stroke-linejoin="round"/><rect x="25" y="57" width="50" height="9" rx="4" fill="#F2A275" stroke="#B9653C" stroke-width="3"/>` : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${inPot ? '<ellipse cx="50" cy="96" rx="26" ry="4" fill="rgba(40,30,20,.2)"/><ellipse class="hm-soil" cx="50" cy="60" rx="21" ry="4" fill="#7A4E35"/>' : ''}${p}${potArt}</svg>`;
}
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const glowOf = (s) => (s.glow === 'moon' ? 'rgba(140,210,255,.95)' : s.glow === 'gold' ? 'rgba(255,215,94,.95)' : rgba(s.col, .85));

/* ── one pot, as this phone sees it ── */
function potInfo(i) {
  const pl = G.view.pots[i] || null, g = grow(pl, G.today), myBit = BIT[CHAR[meK()]], peerBit = BIT[CHAR[peerK()]];
  const bits = pl ? (pl.w[G.today] || 0) : 0;
  return { pl, g, seed: pl ? SEEDS[pl.seed] || SEEDS.daisy : null, mine: !!(bits & myBit), theirs: !!(bits & peerBit),
    empty: !pl, bloom: !!pl && g.stage >= 5, thirsty: !!pl && g.stage < 5 && !(bits & myBit) };
}
function potHtml(i) {
  const L = LVS[G.lv], [x, y] = L.pots[i], q = potInfo(i), sc = depthS(y, floorOfY(y));
  const cls = ['hm-pot'];
  if (q.empty) cls.push('hm-empty');
  if (q.thirsty) cls.push('hm-thirsty');
  if (q.bloom) cls.push('hm-bloom');
  if (q.pl && q.g.stage >= 2) cls.push('hm-grown');
  if (q.seed && q.seed.glow === 'moon') cls.push('hm-glow-moon');
  if (q.pl && q.mine) cls.push('hm-wet');
  if (q.g.wilted) cls.push('hm-wilt');
  const what = q.empty ? '空花盆，点一下种花' : q.bloom ? `${q.seed.n}开花了，点一下收进图鉴` : `${q.seed.n}，${q.g.wilted ? '蔫了，快浇水' : q.mine ? '今天浇过了' : '点一下浇水'}`;
  return `<div class="${cls.join(' ')}" data-i="${i}" style="left:${x}%;top:${y}%;--s:${sc.toFixed(3)};z-index:${Math.round(y * 10)}${q.seed ? `;--hm-glow:${glowOf(q.seed)}` : ''}" role="button" tabindex="0" aria-label="${i + 1} 号花盆：${what}">${potSvg(q.pl, q.g)}${q.theirs && !q.bloom ? `<span class="hm-pmark" style="background:${peerK() === 'cs' ? '#7FB2EC' : '#FF9CC4'}" aria-hidden="true"></span>` : ''}</div>`;
}

/* ── the scene ───────────────────────────────────────────────────────────────────────────────── */
const box = (cls, x, y, w, h, inner = '', style = '') => `<div class="hm-abs ${cls}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;${style}">${inner}</div>`;
const thingAt = (svg, x, y, w, cls = '') => `<div class="hm-abs hm-thing ${cls}" style="left:${x}%;top:${y}%;width:${w}%">${svg}</div>`;
const owns = (id) => { try { return !!API.owns(id); } catch (e) { return false; } };
const showFest = (id) => !!FESTS[id] && festWin(id, G.today).on;
/* ── the house in 3D (2026-11-26: 「make it can move up and down also and make it more 3D and more real」) ──
   Every room is a box seen from the front with its front wall taken away: a back wall, a floor running back in
   perspective, the two side walls and the ceiling closing in toward the back, shadow where they meet, light where
   the window is. Walls between rooms are wall at the back and a doorway at the front, so you go round by the door.
   It is all one drawing (one <svg> in the scene's own units: x is % of the width, y % of the height), redrawn only
   when the house, the season or the time of day changes; what stands on a floor (furniture, pots, the two of you,
   the pet) goes in front of it and is ordered by how far forward it stands. */
const DC = 2.4;                                    // how far a ceiling reaches in
const dxOf = (r) => Math.min(4.2, (r.x1 - r.x0) * .12);   // how far a room's side walls reach in
const floorsOf = () => LVS[G.lv].floors;
// where feet can be on a floor: a little off the back wall, up to its front edge
const band = (fi) => { const F = floorsOf()[fi] || floorsOf()[0]; return [F.back + 2.2, F.front - .6]; };
// the back part of a floor is wall between rooms; this far forward there is a doorway
const DOOR_U = .42, DOOR_V = .7;
const passY = (fi) => { const F = floorsOf()[fi] || floorsOf()[0]; return F.front - DOOR_U * (F.front - F.back) + .4; };
// 0 at the back of a floor, 1 at its front: further back is drawn smaller
const depthT = (y, fi) => { const [b, f] = band(fi < 0 ? 0 : fi); return clamp((y - b) / (f - b), 0, 1); };
const depthS = (y, fi) => .8 + .2 * depthT(y, fi);
const floorOfY = (y) => (floorsOf().length > 1 && y < floorsOf()[1].front + 2.5 ? 1 : 0);
// the walls across a floor that have a doorway: between rooms, and the front door onto the garden
// (kept per level: a walk asks this thousands of times — read it, never change it)
const WALLS_C = {};
function walls(fi) {
  const key = G.lv + ':' + fi; if (WALLS_C[key]) return WALLS_C[key];
  const L = LVS[G.lv], rs = L.rooms.filter(r => r.f === fi), xs = [];
  rs.forEach((r, k) => { if (k > 0 || (fi === 0 && L.garden)) xs.push(r.x0); });
  return (WALLS_C[key] = xs.sort((a, b) => a - b));
}
// how far along a floor you can go
function xRange(fi) {
  const L = LVS[G.lv];
  if (fi === 1) return [42, (L.balcony ? L.balcony[1] : 92) - 2];
  return [3, L.rooms.filter(r => r.f === 0).reduce((m, r) => Math.max(m, r.x1), 0) - 2];
}
function clampPos(x, y, fi) { const [x0, x1] = xRange(fi < 0 ? 0 : fi), [b, f] = band(fi < 0 ? 0 : fi); return [clamp(x, x0, x1), clamp(y, b, f)]; }
// a step from (x0, y0) to (x1, y1): a wall is solid from the back of the floor to its doorway. You stop against it
// (not jitter at it), and in the doorway you can go out toward the front but not back into the wall beside it.
const WALL_W = .45;
function wallStop(fi, x0, x1, y0, y1) {
  if (fi < 0) return [x1, y1];
  const py = passY(fi);
  for (const b of walls(fi)) {
    if (y1 >= py) continue;
    const inNow = Math.abs(x0 - b) < WALL_W, inNext = Math.abs(x1 - b) < WALL_W;
    if (inNow && inNext) y1 = Math.max(y1, Math.min(y0, py));                       // in the doorway, stepping back
    else if (!inNow && (inNext || (x0 - b) * (x1 - b) < 0)) x1 = x0 < b ? b - WALL_W : b + WALL_W;   // walking into it
  }
  return [x1, y1];
}
// a walk on one floor: straight there, or forward to the doorways, along, and back
function within(fi, x0, y0, x1, y1) {
  const py = passY(fi) + .3;
  if (!walls(fi).some(b => (x0 - b) * (x1 - b) < 0) || (y0 >= py - .3 && y1 >= py - .3)) return [{ x: x1, y: y1, fi }];
  const pts = [];
  if (y0 < py) pts.push({ x: x0, y: py, fi });
  pts.push({ x: x1, y: Math.max(y1, py), fi });
  if (y1 < py) pts.push({ x: x1, y: y1, fi });
  return pts;
}
/* ── walking round the furniture (2026-11-26: 「make the entire design make it more real」) ──
   Everything that stands on a floor has a footprint on it (the sofa, the beds, the table, the stove, the pots, the
   tree's trunk, the 小窝's own pieces): the stick and the keys slide you along it instead of through it, and a walk
   finds its way round it (A* on a grid of the floor, then straightened), by the doorways as before. A walk that ENDS in
   one — a seat on the sofa, a spot beside the bed — goes to the nearest free square and then steps in. */
const BODY_X = 1.2, BODY_Y = .5;   // half a person across, and into the room
// footprint of something standing at (x, y) — its feet at its front, `depth` behind them — on floor fi
// (`back`: how far behind it you can't stand, as deep as it is tall, and as wide as a person is drawn — standing there
// you would be drawn in it. Walking minds it; placing a piece only minds the footprint.)
const CHAR_HALF = 2.8;   // half of what of a person is drawn, across (their feet are BODY_X)
function addObst(x, y, halfW, depth, fi, what, back = 0, kind = '') {
  G.obst.push({ x0: x - halfW - BODY_X, x1: x + halfW + BODY_X, y0: y - depth - BODY_Y, y1: y + .25 + BODY_Y, fi, what, kind });
  if (back > depth) G.obst.push({ x0: x - halfW - CHAR_HALF, x1: x + halfW + CHAR_HALF, y0: y - back - BODY_Y, y1: y - depth, fi, what, kind, behind: 1 });
}
// what stands on one floor, sorted out once per change of G.obst (a walk asks `blocked` tens of thousands of times)
let OBF = { a: null, n: -1, f: [] };
const obstOf = (fi) => { const a = G.obst || []; if (OBF.a !== a || OBF.n !== a.length) OBF = { a, n: a.length, f: [0, 1].map(k => a.filter(o => o.fi === k)) }; return OBF.f[fi] || []; };
const blocked = (x, y, fi) => { for (const o of obstOf(fi)) if (x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1) return true; return false; };
const wallAt = (fi, x, y) => fi >= 0 && y < passY(fi) && walls(fi).some(b => Math.abs(x - b) < WALL_W);
// the nearest place you can stand to (x, y) on floor fi — beside a piece rather than right in front of it (a person is as
// wide as the 茶几: in front, they hid it), and in front rather than behind it
function nearFree(fi, x, y, avoid) {
  if (fi < 0 || (!blocked(x, y, fi) && !avoid)) return [x, y];
  const [b0, f0] = band(fi), [x0, x1] = xRange(fi);
  let best = null, bd = Infinity;
  for (let yy = b0; yy <= f0 + 1e-6; yy += .35) for (let xx = Math.max(x0, x - 30); xx <= Math.min(x1, x + 30) + 1e-6; xx += .5) {
    if (blocked(xx, yy, fi) || wallAt(fi, xx, yy)) continue;
    if (avoid && Math.abs(xx - avoid.x) < 6 && Math.abs(yy - avoid.y) < 8) continue;   // not where someone already stands (people are tall: in front of them hides them too)
    const d = Math.hypot(xx - x, (yy - y) * (yy < y ? 2.4 : 1.8)); if (d < bd) { bd = d; best = [xx, yy]; }
  }
  if (!best) return [x, y];
  const r = [Math.round(best[0] * 10) / 10, Math.round(best[1] * 10) / 10];
  return blocked(r[0], r[1], fi) ? best : r;
}
// can you walk straight from one point to the other? (an end that is itself inside something doesn't count against it)
function clearLine(fi, x0, y0, x1, y1) {
  if (fi < 0) return true;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, (y1 - y0) * 1.6) / .3)), s0 = blocked(x0, y0, fi), s1 = blocked(x1, y1, fi);
  for (let k = 1; k < n; k++) {
    const t = k / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    if ((s0 && t * n < 4) || (s1 && (1 - t) * n < 4)) continue;
    if (blocked(x, y, fi) || wallAt(fi, x, y)) return false;
  }
  return true;
}
// A* over the floor: squares of 1 across and 0.7 into the room, eight ways, a step into the room costing more
function astar(fi, sx, sy, gx, gy) {
  const [X0, X1] = xRange(fi), [B, F] = band(fi), DX = 1, DY = .7;
  const W = Math.floor((X1 - X0) / DX) + 1, H = Math.floor((F - B) / DY) + 1, N = W * H;
  const px = (i) => X0 + i * DX, py = (j) => B + j * DY;
  const idx = (x, y) => clamp(Math.round((y - B) / DY), 0, H - 1) * W + clamp(Math.round((x - X0) / DX), 0, W - 1);
  const free = new Uint8Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = blocked(px(i), py(j), fi) || wallAt(fi, px(i), py(j)) ? 0 : 1;
  let s = idx(sx, sy), g = idx(gx, gy);
  free[s] = 1;
  if (!free[g]) {   // the nearest free square to where you are going
    let best = -1, bd = Infinity;
    for (let k = 0; k < N; k++) if (free[k]) { const d = Math.hypot(px(k % W) - gx, (py((k / W) | 0) - gy) * 1.6); if (d < bd) { bd = d; best = k; } }
    if (best < 0) return null;
    g = best;
  }
  const cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), shut = new Uint8Array(N);
  const hx = (k) => Math.hypot(px(k % W) - px(g % W), (py((k / W) | 0) - py((g / W) | 0)) * 1.6);
  const heap = [], push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top[1]; };
  cost[s] = 0; push(s, hx(s));
  while (heap.length) {
    const k = pop();
    if (k === g) break;
    if (shut[k]) continue;
    shut[k] = 1;
    const i = k % W, j = (k / W) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni; if (!free[n] || shut[n]) continue;
      if (di && dj && k !== s && (!free[j * W + ni] || !free[nj * W + i])) continue;   // no squeezing between two corners (but out of where you stand, any way: you may stand in a corner the grid can't see)
      const c = cost[k] + Math.hypot(di * DX, dj * DY * 1.6);
      if (c < cost[n]) { cost[n] = c; from[n] = k; push(n, c + hx(n)); }
    }
  }
  if (!isFinite(cost[g])) return null;
  const cells = []; for (let k = g; k !== -1 && k !== s; k = from[k]) cells.push([px(k % W), py((k / W) | 0)]);
  cells.reverse();
  // straightened: keep only the corners you can't see past
  const out = []; let ax = sx, ay = sy;
  for (let k = 0; k < cells.length; k++) {
    const nxt = cells[k + 1];
    if (!nxt || !clearLine(fi, ax, ay, nxt[0], nxt[1])) { out.push(cells[k]); [ax, ay] = cells[k]; }
  }
  return out;
}
// a walk's points, with a way found round anything in the way between each two on the same floor
function roundAbout(a, pts) {
  const out = []; let x = a.x, y = a.y, f = a.fi;
  for (const q of pts) {
    if (q.fi === f && f >= 0 && !clearLine(f, x, y, q.x, q.y)) {
      const mid = astar(f, x, y, q.x, q.y);
      // a grid square on top of where you are or where you are going is no corner: leave it out
      if (mid) for (const m of mid) if (Math.hypot(m[0] - x, m[1] - y) > .45 && Math.hypot(m[0] - q.x, m[1] - q.y) > .45) { out.push({ x: m[0], y: m[1], fi: f }); x = m[0]; y = m[1]; }
    }
    out.push(q); x = q.x; y = q.y; f = q.fi;
  }
  return out;
}
// a walk to (x, y) on floor fi, from wherever a is: up or down the stairs when it is the other floor
function route(a, x, y, fi) {
  const pts = roundAbout(a, route0(a, x, y, fi)), out = [];
  // then pulled straight: a corner you can see past from the last one kept (same floor, no furniture and no back part of
  // a wall in between) is left out, so a doorway's waypoint and a way round a table don't make a zigzag together
  let px = a.x, py = a.y, pf = a.fi;
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i], n = pts[i + 1];
    if (n && pf >= 0 && q.fi === pf && n.fi === pf && clearLine(pf, px, py, n.x, n.y)) continue;
    out.push(q); px = q.x; py = q.y; pf = q.fi;
  }
  return out;
}
function route0(a, x, y, fi) {
  const L = LVS[G.lv], s = L.stairs;
  if (!s) fi = 0;
  [x, y] = clampPos(x, y, fi);
  const af = a.fi == null ? 0 : a.fi;
  if (!s || af === fi) return within(fi, a.x, a.y, x, y);
  if (af === -1) return fi === 1 ? [{ x: s.tx, y: s.ty, fi: 1 }, ...within(1, s.tx, s.ty, x, y)] : [{ x: s.bx, y: s.by, fi: 0 }, ...within(0, s.bx, s.by, x, y)];
  return af === 0
    ? [...within(0, a.x, a.y, s.bx, s.by), { x: s.tx, y: s.ty, fi: 1 }, ...within(1, s.tx, s.ty, x, y)]
    : [...within(1, a.x, a.y, s.tx, s.ty), { x: s.bx, y: s.by, fi: 0 }, ...within(0, s.bx, s.by, x, y)];
}
// a point on a room's side wall (side -1 left, 1 right): u from its front edge (0) to the back (1), v from the floor (0) to the ceiling (1)
function wallPt(r, side, u, v) {
  const F = LVS[G.lv].floors[r.f], dx = dxOf(r);
  const x = side < 0 ? r.x0 + dx * u : r.x1 - dx * u;
  const yF = F.front + (F.back - F.front) * u, yC = r.top + DC * u;
  return [x, yF + (yC - yF) * v];
}
const hexRgb = (h) => { const n = parseInt(String(h).replace('#', '').slice(0, 6), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
// a colour a little darker (k < 0) or lighter (k > 0); anything that is not #rrggbb is left alone
function mixC(a, b, t) {
  if (!/^#[0-9a-f]{6}$/i.test(String(a)) || !/^#[0-9a-f]{6}$/i.test(String(b))) return a;
  const x = hexRgb(a), y = hexRgb(b);
  return '#' + x.map((v, i) => clamp(Math.round(v + (y[i] - v) * t), 0, 255).toString(16).padStart(2, '0')).join('');
}
function tone(c, k) {
  if (!/^#[0-9a-f]{6}$/i.test(String(c))) return c;
  const [r, g, b] = hexRgb(c), f = (v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return '#' + [f(r), f(g), f(b)].map(v => clamp(v, 0, 255).toString(16).padStart(2, '0')).join('');
}
// how each room looks; the 客厅 takes the 小窝's own wallpaper and floor
const LOOK = {
  living: { wall: ['#FBE7D3', '#F3D5B8'], floor: '#D3A67C' },
  bed: { wall: ['#EFE8FC', '#DDD2F5'], floor: '#E2C29E', rug: '#F6C6D8' },
  kitchen: { wall: ['#E9F5EB', '#D5EBDA'], floor: '#EFEBE3', tiles: true },
  hall: { wall: ['#F7EADB', '#ECD8C0'], floor: '#CFA176' },
  hall2: { wall: ['#F7EADB', '#ECD8C0'], floor: '#CFA176' },
};
function lookOf(r, room) {
  const base = LOOK[r.id] || LOOK.hall;
  if (r.id !== 'living' || !room || !room.paper) return base;
  const w = room.paper.wall, f = room.paper.floorTone;
  return { wall: Array.isArray(w) && w.length >= 2 ? [w[0], w[1]] : base.wall, floor: f || base.floor, mat: room.mat };
}
function houseSvg(L, room) {
  const W = L.world, F0 = L.floors[0], N = G.night, D = G.dusk, defs = [], g = [];
  const P2 = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const poly = (pts, attr) => `<polygon points="${pts.map(P2).join(' ')}" ${attr}/>`;
  // Lines, stripes, boards and pickets of one look go in as ONE path: the first version drew them one element each
  // (512 in the two-storey house), and styling that many cost a slow phone ~10 ms more every time the house opened.
  const acc = new Map();
  const add = (look, d) => acc.set(look, (acc.get(look) || '') + d);
  const flush = () => { for (const [look, d] of acc) g.push(`<path d="${d}" ${look}/>`); acc.clear(); };
  const shape = (pts) => 'M' + pts.map(P2).join('L') + 'Z';
  const seg = (a, b) => `M${P2(a)}L${P2(b)}`;
  const box = (x, y, w, h) => shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  const stroke = (c, w = 1, op = 1) => `fill="none" stroke="${c}" stroke-width="${w}"${op < 1 ? ` stroke-opacity="${op}"` : ''} vector-effect="non-scaling-stroke"`;
  const grad = (id, stops, v = true) => defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="${v ? 0 : 1}" y2="${v ? 1 : 0}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`);
  const rgrad = (id, stops, cx = .5, cy = .5, r = .6) => defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</radialGradient>`);
  const night = (k) => (N ? k : 0);
  // ── the lawn, the whole way across, its mown stripes running back toward the house
  const xmas = G.fests && G.fests.has('xmas'), S = G.season;
  const lawn = xmas ? ['#EEF3F9', '#FFFFFF'] : S === 'winter' ? ['#CFE0CB', '#E2EEDD'] : S === 'autumn' ? ['#A9BE6F', '#BBCB7E'] : ['#84BE77', '#9CD08B'];
  const lb = F0.back - 3;
  grad('hm3lawn', [[0, tone(lawn[0], night(-.55) || (D ? -.08 : 0))], [1, tone(lawn[1], night(-.5) || (D ? -.04 : 0))]]);
  g.push(`<rect x="-90" y="${lb}" width="${W + 180}" height="${106 - lb}" fill="url(#hm3lawn)"/>`);
  if (UI.ground) UI.ground.style.background = tone(lawn[1], night(-.5) || (D ? -.04 : 0));   // below the drawing, the lawn goes on in its own colour
  const vx = W / 2, vy = -260, ta = (lb - vy) / (106 - vy);
  for (let k = -26; k <= 26; k++) { const xa = vx + k * 9, xb = xa + 4.5; add(`fill="rgba(255,255,255,${N ? .03 : .07})"`, shape([[vx + (xa - vx) * ta, lb], [vx + (xb - vx) * ta, lb], [xb, 106], [xa, 106]])); }
  flush();
  rgrad('hm3pl', [[0, `rgba(255,255,230,${N ? .05 : .2})`], [1, 'rgba(255,255,230,0)']]); rgrad('hm3pd', [[0, `rgba(25,55,20,${N ? .08 : .06})`], [1, 'rgba(25,55,20,0)']]);
  { let t = 5; const rnd = () => { t = (t * 9301 + 49297) % 233280; return t / 233280; }; for (let k = 0; k < 16; k++) { const x = -30 + rnd() * (W + 60), y = lb + 4 + rnd() * (102 - lb), rx = 7 + rnd() * 12; g.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${(rx * .16).toFixed(1)}" fill="url(#${k % 2 ? 'hm3pl' : 'hm3pd'})"/>`); } }
  grad('hm3edge', [[0, 'rgba(40,70,30,.22)'], [1, 'rgba(40,70,30,0)']]);
  g.push(`<rect x="-90" y="${lb}" width="${W + 180}" height="2.4" fill="url(#hm3edge)"/>`);
  // tufts of grass on the lawn in front of the house (seeded, so the same tufts every time)
  if (!xmas) { let t = 7; const rnd = () => { t = (t * 9301 + 49297) % 233280; return t / 233280; }; for (let k = 0; k < 70; k++) { const x = -20 + rnd() * (W + 40), y = 94.5 + rnd() * 5, h = .8 + rnd() * .7; add(stroke(tone(S === 'winter' ? '#B9CDB5' : S === 'autumn' ? '#97A852' : '#6FAE63', night(-.5)), 1), seg([x - .3, y], [x - .5, y - h]) + seg([x, y], [x, y - h * 1.2]) + seg([x + .3, y], [x + .55, y - h])); } flush(); }
  // ── the garden: a picket fence along the back, stepping stones to the door, the pond
  if (L.garden) {
    const fy = lb + 1.4, fh = 6.4, pk = N ? '#8E8798' : '#FFF6EA', pkS = N ? '#6E687A' : '#E3D2BD';
    add(`fill="${pkS}"`, box(1, fy - fh * .62, L.garden - 2, .9) + box(1, fy - fh * .28, L.garden - 2, .9));
    for (let x = 1.4; x < L.garden - 1.5; x += 2.3) { add(`fill="${pk}"`, shape([[x, fy], [x, fy - fh + .9], [x + .55, fy - fh], [x + 1.1, fy - fh + .9], [x + 1.1, fy]])); add(`fill="${pkS}" opacity=".9"`, box(x + .8, fy - fh + .9, .3, fh - .9)); }
    flush();
    // a bed along the fence: a low hedge, and round blossoms in the season's colours on it (none in winter, none under snow).
    // A blob is an ellipse in scene units: 1 unit down the screen is .75 of one across, so ry = rx / .75 reads as round.
    if (!xmas) {
      const blob = (x, y, rx, ry) => `M${(x - rx).toFixed(2)},${y.toFixed(2)}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0`;
      const leaf = [S === 'winter' ? '#5E8C62' : '#4F9A55', S === 'winter' ? '#76A178' : '#67B46B'].map(c => tone(c, night(-.5)));
      g.push(`<rect x="1" y="${fy + .6}" width="${L.garden - 2}" height="2" fill="url(#hm3edge)"/>`);
      for (let x = 1.6, k = 0; x < L.garden - 1.6; x += 1.15, k++) add(`fill="${leaf[k % 2]}"`, blob(x, fy + .35 + (k % 2) * .18, .95, 1.05));
      flush();
      if (S !== 'winter') {
        const cols = S === 'autumn' ? ['#E8742E', '#C7432E', '#F2B33D', '#F09A3E'] : ['#FF8FB3', '#FFD75E', '#C69CFF', '#FFFFFF', '#FF9E6B'], at = [];
        for (let x = 2.1, k = 0; x < L.garden - 2; x += 1.55, k++) { const y = fy - .3 + ((k * 7) % 3) * .32; at.push([x, y]); add(`fill="${tone(cols[k % cols.length], night(-.45))}"`, blob(x, y, .52, .66)); }
        flush();
        for (const [x, y] of at) add(`fill="${tone('#FFF0A8', night(-.45))}"`, blob(x, y - .05, .17, .22));
        flush();
      }
    }
    const r0 = L.rooms[0];
    for (const [sx, sy, s] of [[r0.x0 - 3, F0.front - 3.6, 1], [r0.x0 - 7.5, F0.front - 1.9, .92], [r0.x0 - 12.2, F0.front - .4, .86]]) g.push(`<ellipse cx="${sx + .15}" cy="${sy + .45}" rx="${(1.9 * s).toFixed(2)}" ry="${(1.1 * s).toFixed(2)}" fill="rgba(30,45,20,.22)"/><ellipse cx="${sx}" cy="${sy}" rx="${(1.9 * s).toFixed(2)}" ry="${(1.1 * s).toFixed(2)}" fill="${N ? '#7B7D8C' : '#D9D2C6'}"/><ellipse cx="${sx - .2}" cy="${sy - .25}" rx="${(1.3 * s).toFixed(2)}" ry="${(.55 * s).toFixed(2)}" fill="rgba(255,255,255,${N ? .12 : .45})"/>`);
  }
  if (L.pond) {
    const [px, py, pw, ph] = L.pond, cx = px + pw / 2, cy = py + ph / 2;
    rgrad('hm3pond', [[0, N ? '#3C5A8C' : '#B8E2FF'], [.7, N ? '#2C4672' : '#86C8F0'], [1, N ? '#24395E' : '#6AB3E2']], .45, .4, .6);
    g.push(`<ellipse cx="${cx + .3}" cy="${cy + 1.3}" rx="${pw / 2 + 1.6}" ry="${ph / 2 + 1}" fill="rgba(30,45,20,.2)"/>`);
    for (let k = 0; k < 22; k++) { const an = k / 22 * Math.PI * 2, sz = .85 + ((k * 7) % 5) * .1, sx = cx + Math.cos(an) * (pw / 2 + .35), sy = cy + Math.sin(an) * (ph / 2 + .3); add(`fill="${tone(k % 3 ? '#B9B2A6' : '#A59D90', night(-.45))}"`, `M${(sx - 1.3 * sz).toFixed(2)},${sy.toFixed(2)}a${(1.3 * sz).toFixed(2)},${(.8 * sz).toFixed(2)} 0 1,0 ${(2.6 * sz).toFixed(2)},0a${(1.3 * sz).toFixed(2)},${(.8 * sz).toFixed(2)} 0 1,0 ${(-2.6 * sz).toFixed(2)},0`); add(`fill="rgba(255,255,255,${N ? .1 : .35})"`, `M${(sx - .7 * sz).toFixed(2)},${(sy - .3).toFixed(2)}a${(.7 * sz).toFixed(2)},.28 0 1,0 ${(1.4 * sz).toFixed(2)},0a${(.7 * sz).toFixed(2)},.28 0 1,0 ${(-1.4 * sz).toFixed(2)},0`); }
    flush();
    g.push(`<ellipse cx="${cx}" cy="${cy}" rx="${pw / 2}" ry="${ph / 2}" fill="url(#hm3pond)"/><ellipse cx="${cx}" cy="${cy - ph * .06}" rx="${pw / 2 - .4}" ry="${ph / 2 - .5}" fill="none" stroke="rgba(20,40,70,.25)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`
      + `<path d="M${cx + pw * .22},${cy + ph * .12}m-${pw * .07},0a${pw * .07},${ph * .16} 0 1,0 ${pw * .14},0a${pw * .07},${ph * .16} 0 0,0 -${pw * .07},-${ph * .16}l0,${ph * .16}z" fill="${N ? '#3E7A4A' : '#4FA85A'}"/>`
      + `<g stroke="${N ? '#3F6A44' : '#5E9A4E'}" stroke-width="1.6" fill="none">${[0, .6, 1.3, 1.8].map(o => `<path vector-effect="non-scaling-stroke" d="M${px + pw - 1.6 + o},${cy + .4}l${(o - .8) * .4},-${3.4 + o * .5}"/>`).join('')}</g><rect x="${px + pw - 1.1}" y="${cy - 3.3}" width=".55" height="1.4" rx=".27" fill="#7A5236"/>`);
    g.push(``
      + `<ellipse cx="${cx - pw * .18}" cy="${cy - ph * .18}" rx="${pw * .16}" ry="${ph * .1}" fill="rgba(255,255,255,${N ? .18 : .5})"/><ellipse cx="${cx + pw * .22}" cy="${cy + ph * .12}" rx="${pw * .07}" ry="${ph * .16}" fill="#5DB565"/><ellipse cx="${cx + pw * .08}" cy="${cy + ph * .2}" rx="${pw * .05}" ry="${ph * .12}" fill="#6CC274"/>`);
  }
  // ── the rooms
  grad('hm3ao', [[0, 'rgba(50,30,20,.26)'], [1, 'rgba(50,30,20,0)']]);
  grad('hm3ceil', [[0, N ? '#BDB1A4' : '#FFFBF6'], [1, N ? '#9C9083' : '#EADFD2']]);
  rgrad('hm3glow', [[0, 'rgba(255,220,160,.5)'], [.45, 'rgba(255,196,130,.16)'], [1, 'rgba(20,15,45,.34)']], .5, .2, .8);
  if (N) rgrad('hm3pool', [[0, 'rgba(255,226,170,.5)'], [1, 'rgba(255,226,170,0)']]);
  rgrad('hm3wglow', [[0, N ? 'rgba(255,214,150,0)' : 'rgba(255,252,236,.55)'], [1, 'rgba(255,252,236,0)']]);
  grad('hm3cornL', [[0, 'rgba(60,35,20,.16)'], [1, 'rgba(60,35,20,0)']], false);
  grad('hm3cornR', [[0, 'rgba(60,35,20,0)'], [1, 'rgba(60,35,20,.2)']], false);
  grad('hm3shaft', [[0, 'rgba(255,250,225,.5)'], [1, 'rgba(255,250,225,0)']]);
  const doorTo = (r, side) => {   // a doorway in this side wall: another room, or the garden through the front door
    const x = side < 0 ? r.x0 : r.x1;
    return L.rooms.some(q => q !== r && q.f === r.f && (side < 0 ? q.x1 === x : q.x0 === x)) || (side < 0 && r.f === 0 && r === L.rooms[0] && L.garden);
  };
  for (const r of L.rooms) {
    const F = L.floors[r.f], look = lookOf(r, room), dx = dxOf(r), id = r.id;
    const A = [r.x0, r.top], B = [r.x1, r.top], C = [r.x1, F.front], Dd = [r.x0, F.front];
    const a = [r.x0 + dx, r.top + DC], b = [r.x1 - dx, r.top + DC], c = [r.x1 - dx, F.back], d = [r.x0 + dx, F.back];
    // at night a lit room is the warmest, brightest thing on the screen: a little darker, a lot warmer
    const warm = (c) => (N ? mixC(tone(c, -.1), '#FFC98A', .16) : D ? mixC(c, '#FFB27A', .1) : c);
    const fl0 = warm(look.floor), wl = look.wall.map(warm);
    if (r.open) {   // the balcony: a deck in the open air, a low rail along its back
      grad('hm3deck', [[0, tone('#C99B74', night(-.4) - .1)], [1, tone('#DDB48C', night(-.38))]]);
      g.push(poly([d, c, C, Dd], 'fill="url(#hm3deck)"'));
      for (let k = 1; k < 9; k++) add(stroke('rgba(90,55,30,.28)'), seg([d[0] + (c[0] - d[0]) * k / 9, F.back], [Dd[0] + (C[0] - Dd[0]) * k / 9, F.front]));
      const rail = N ? '#A79E95' : '#FFF8EE';
      add(`fill="${rail}"`, box(d[0], F.back - 3.4, c[0] - d[0], .7));
      for (let x = d[0]; x <= c[0] + .01; x += 2.6) add(`fill="${rail}"`, box(x - .25, F.back - 3.4, .5, 3.4));
      flush();
      continue;
    }
    grad('hm3w_' + id, [[0, wl[0]], [1, wl[1]]]);
    grad('hm3f_' + id, [[0, tone(fl0, -.16)], [1, tone(fl0, .06)]]);
    // ceiling, back wall (with a picture rail, faint stripes and a skirting board), floor
    g.push(poly([A, B, b, a], 'fill="url(#hm3ceil)"') + poly([a, b, c, d], `fill="url(#hm3w_${id})"`));
    const wh = F.back - a[1], dado = F.back - wh * .3;
    // crown moulding under the ceiling
    add(`fill="${tone(wl[0], .35)}"`, box(a[0], a[1], b[0] - a[0], .7)); add('fill="rgba(60,35,20,.12)"', box(a[0], a[1] + .7, b[0] - a[0], .45));
    // wallpaper: a small repeating motif, faint
    for (let x = a[0] + 1.2, k = 0; x < b[0] - .6; x += 2.4, k++) for (let y = a[1] + 2.2 + (k % 2) * 1.6; y < dado - .8; y += 3.2) add(`fill="${tone(wl[1], -.07)}" fill-opacity=".55"`, shape([[x, y - .5], [x + .32, y], [x, y + .5], [x - .32, y]]));
    // the dado: panels below a rail, a little darker
    add(`fill="${tone(wl[1], -.06)}"`, box(a[0], dado, b[0] - a[0], F.back - dado));
    add(`fill="${tone(wl[0], .4)}"`, box(a[0], dado - .5, b[0] - a[0], .5)); add('fill="rgba(60,35,20,.16)"', box(a[0], dado, b[0] - a[0], .35));
    const pw = Math.max(3.4, (b[0] - a[0]) / Math.round((b[0] - a[0]) / 4.6));
    for (let x = a[0] + .7; x + pw - 1 < b[0]; x += pw) { add(stroke('rgba(255,255,255,.55)', 1), seg([x, F.back - 2], [x, dado + 1]) + seg([x, dado + 1], [x + pw - 1.4, dado + 1])); add(stroke('rgba(60,35,20,.18)', 1), seg([x + pw - 1.4, dado + 1], [x + pw - 1.4, F.back - 2]) + seg([x, F.back - 2], [x + pw - 1.4, F.back - 2])); }
    add(`fill="${tone(wl[1], -.2)}"`, box(a[0], F.back - 1.4, b[0] - a[0], 1.4));
    flush();
    // light round the window, shade in the corners
    if (r.win && !N) { const cxw = a[0] + (b[0] - a[0]) * r.win[0]; g.push(`<ellipse cx="${cxw}" cy="${a[1] + wh * .36}" rx="${r.win[1] * 1.5}" ry="${wh * .55}" fill="url(#hm3wglow)"/>`); }
    g.push(`<rect x="${a[0]}" y="${a[1]}" width="2.6" height="${wh}" fill="url(#hm3cornL)"/><rect x="${b[0] - 2.6}" y="${a[1]}" width="2.6" height="${wh}" fill="url(#hm3cornR)"/>`);
    g.push(`<rect x="${a[0]}" y="${F.back - 1.4}" width="${b[0] - a[0]}" height=".3" fill="rgba(255,255,255,.5)"/>` + poly([d, c, C, Dd], `fill="url(#hm3f_${id})"`));
    if (look.tiles) {   // a tiled floor: lines back to front and across, closer together further back
      for (let k = 1; k < 8; k++) add(stroke('rgba(120,110,95,.28)'), seg([d[0] + (c[0] - d[0]) * k / 8, F.back], [Dd[0] + (C[0] - Dd[0]) * k / 8, F.front]));
      for (let k = 1; k < 5; k++) { const t = 1 - Math.pow(1 - k / 5, 1.35), y = F.back + (F.front - F.back) * t; add(stroke('rgba(120,110,95,.28)'), seg([d[0] + (Dd[0] - d[0]) * t, y], [c[0] + (C[0] - c[0]) * t, y])); }
    } else {           // wooden boards, running back toward the middle of the room, and where one ends and the next begins
      const n = Math.max(4, Math.round((r.x1 - r.x0) / 4.4)), line = stroke(tone(fl0, -.3), 1, .55), joint = stroke(tone(fl0, -.3), 1, .4);
      for (let k = 0; k < n; k++) {   // every board a shade of its own, as real boards are
        const v = [0, .05, -.04, .03, -.06, .02, -.02][(k * 5 + r.x0) % 7];
        if (v) add(`fill="${v > 0 ? '#FFFFFF' : '#3A2210'}" fill-opacity="${Math.abs(v).toFixed(2)}"`, shape([[d[0] + (c[0] - d[0]) * k / n, F.back], [d[0] + (c[0] - d[0]) * (k + 1) / n, F.back], [Dd[0] + (C[0] - Dd[0]) * (k + 1) / n, F.front], [Dd[0] + (C[0] - Dd[0]) * k / n, F.front]]));
      }
      flush();
      for (let k = 1; k < n; k++) add(line, seg([d[0] + (c[0] - d[0]) * k / n, F.back], [Dd[0] + (C[0] - Dd[0]) * k / n, F.front]));
      for (let k = 0; k < n; k++) for (const t of [k % 2 ? .3 : .62, k % 3 ? .82 : .14]) {
        const x0 = d[0] + (c[0] - d[0]) * k / n, x1 = d[0] + (c[0] - d[0]) * (k + 1) / n, X0 = Dd[0] + (C[0] - Dd[0]) * k / n, X1 = Dd[0] + (C[0] - Dd[0]) * (k + 1) / n, y = F.back + (F.front - F.back) * t;
        add(joint, seg([x0 + (X0 - x0) * t, y], [x1 + (X1 - x1) * t, y]));
      }
    }
    flush();
    if (look.mat && Array.isArray(look.mat)) {   // the 小窝's rug
      const cx = (r.x0 + r.x1) / 2, cy = F.back + (F.front - F.back) * .55, rx = (r.x1 - r.x0) * .26, ry = (F.front - F.back) * .26;
      grad('hm3mat', [[0, look.mat[0]], [1, look.mat[1] || look.mat[0]]]);
      g.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#hm3mat)" opacity="${N ? .75 : .92}"/>`);
    } else if (id === 'living') {
      const cx = r.x0 + (r.x1 - r.x0) * .34, cy = F.back + (F.front - F.back) * .66, rx = (r.x1 - r.x0) * .25, ry = (F.front - F.back) * .2;
      g.push(`<rect x="${cx - rx}" y="${cy - ry}" width="${2 * rx}" height="${2 * ry}" rx="1" fill="${N ? '#8C6E62' : '#C9A28C'}"/><rect x="${cx - rx + .8}" y="${cy - ry + .7}" width="${2 * rx - 1.6}" height="${2 * ry - 1.4}" rx=".6" fill="none" stroke="${N ? '#E9D9C2' : '#F4E8D4'}" stroke-width="1.4" vector-effect="non-scaling-stroke"/><rect x="${cx - rx + 2}" y="${cy - ry + 1.7}" width="${2 * rx - 4}" height="${2 * ry - 3.4}" rx=".4" fill="none" stroke="${N ? '#A4867A' : '#B88E78'}" stroke-width="1" vector-effect="non-scaling-stroke"/>`);
      // a picture over the sofa
      const px = r.x0 + (r.x1 - r.x0) * .29, py = a[1] + wh * .3, pw2 = 8, ph2 = wh * .26;
      g.push(`<rect x="${px - pw2 / 2 - .5}" y="${py - .5}" width="${pw2 + 1}" height="${ph2 + 1}" fill="#9A6E45"/><rect x="${px - pw2 / 2}" y="${py}" width="${pw2}" height="${ph2}" fill="#F7F1E6"/><path d="${shape([[px - pw2 / 2 + .8, py + ph2 - .8], [px - 1.2, py + ph2 * .4], [px + .8, py + ph2 * .65], [px + 2.2, py + ph2 * .5], [px + pw2 / 2 - .8, py + ph2 - .8]])}" fill="#8FB89A"/><circle cx="${px + 2}" cy="${py + ph2 * .3}" r=".7" fill="#F2B33D"/><rect x="${px - pw2 / 2 - .5}" y="${py + ph2 + .5}" width="${pw2 + 1}" height=".5" fill="rgba(40,25,15,.18)"/>`);
    } else if (look.rug) g.push(`<ellipse cx="${(r.x0 + r.x1) / 2}" cy="${F.back + (F.front - F.back) * .58}" rx="${(r.x1 - r.x0) * .22}" ry="${(F.front - F.back) * .22}" fill="${tone(look.rug, night(-.3))}" opacity=".9"/>`);
    if (look.tiles) {   // the kitchen: tiles behind the worktop, cupboards either side of the window
      const ty0 = F.back - wh * .34, cxw = r.win ? a[0] + (b[0] - a[0]) * r.win[0] : -99, hw2 = r.win ? r.win[1] / 2 + 1.6 : 0;
      g.push(`<rect x="${a[0]}" y="${ty0.toFixed(2)}" width="${b[0] - a[0]}" height="${(wh * .34 - 1.4).toFixed(2)}" fill="${N ? 'rgba(255,240,215,.2)' : 'rgba(255,255,255,.55)'}"/>`);
      for (let x = a[0] + 1.6; x < b[0]; x += 1.6) add(stroke('rgba(110,135,120,.25)'), seg([x, ty0], [x, F.back - 1.4]));
      for (let y = ty0 + 1.2; y < F.back - 1.4; y += 1.2) add(stroke('rgba(110,135,120,.25)'), seg([a[0], y], [b[0], y]));
      flush();
      const cy0 = a[1] + wh * .12, ch = wh * .25, cab = N ? '#B7C7BA' : '#F6FBF7', cabE = N ? '#7E9283' : '#9DB8A4';
      for (const [x0, x1] of [[a[0] + 1, cxw - hw2], [cxw + hw2, b[0] - 1]]) {
        if (x1 - x0 < 3) continue;
        const nd = Math.max(1, Math.round((x1 - x0) / 4.2)), dw = (x1 - x0) / nd;
        g.push(`<rect x="${x0}" y="${(cy0 + ch).toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="1" fill="rgba(40,60,45,.16)"/>`);
        for (let k = 0; k < nd; k++) { const xx = x0 + k * dw; add(`fill="${cab}" stroke="${cabE}" stroke-width="1" vector-effect="non-scaling-stroke"`, box(xx + .15, cy0, dw - .3, ch)); add(`fill="${tone(cab, -.05)}"`, box(xx + .9, cy0 + 1, dw - 1.8, ch - 2)); add(`fill="${N ? '#E9D9B0' : '#C9A46A'}"`, box(k % 2 ? xx + 1 : xx + dw - 1.4, cy0 + ch - 2.6, .4, 1.6)); }
      }
      flush();
    }
    // the window on the back wall, and its light on the floor
    if (r.win) {
      const [cxf, ww, whh] = r.win, cx = a[0] + (b[0] - a[0]) * cxf, wy = a[1] + wh * .22, frame = '#FFF8EE', drape = tone(look.rug || '#F6C6D8', night(-.35));
      const glass = N ? ['#1B2450', '#33407A'] : D ? ['#FFB98A', '#FFE2C2'] : ['#9ED3F5', '#E3F4FD'];
      grad('hm3g_' + id, [[0, glass[0]], [1, glass[1]]]);
      g.push(`<rect x="${cx - ww / 2 - .5}" y="${wy - .6}" width="${ww + 1}" height="${whh + 1.2}" rx=".6" fill="${frame}"/><rect x="${cx - ww / 2}" y="${wy}" width="${ww}" height="${whh}" fill="url(#hm3g_${id})"/>`
        + `<path d="${box(cx - .2, wy, .4, whh) + box(cx - ww / 2, wy + whh / 2 - .25, ww, .5)}" fill="${frame}"/><rect x="${cx - ww / 2 - 1.2}" y="${wy + whh + .5}" width="${ww + 2.4}" height=".8" rx=".3" fill="${tone(wl[1], -.18)}"/>`
        + `<path d="${shape([[cx - ww / 2 - 2.2, wy - 1.4], [cx - ww / 2 + 1, wy - 1.4], [cx - ww / 2 + .2, F.back - .2], [cx - ww / 2 - 2.8, F.back - .2]]) + shape([[cx + ww / 2 - 1, wy - 1.4], [cx + ww / 2 + 2.2, wy - 1.4], [cx + ww / 2 + 2.8, F.back - .2], [cx + ww / 2 - .2, F.back - .2]])}" fill="${drape}" opacity=".92"/>`
        + `<path d="${[0, 1].map(sd => [.25, .55, .8].map(t => { const x0 = sd ? cx + ww / 2 - 1 + 3.2 * t : cx - ww / 2 - 2.2 + 3.2 * t; return seg([x0, wy - 1], [x0 + (sd ? .6 : -.6) * t, F.back - .4]); }).join('')).join('')}" ${stroke(tone(drape, -.18), 1, .7)}/>`
        + `<rect x="${cx - ww / 2 - 3.4}" y="${wy - 1.9}" width="${ww + 6.8}" height=".5" rx=".2" fill="#9A6E45"/>`);
      if (N) g.push(`<path d="${[[.25, .3], [.7, .2], [.55, .65]].map(([sx, sy]) => box(cx - ww / 2 + ww * sx - .15, wy + whh * sy - .2, .3, .4)).join('')}" fill="#FFF8DC"/>`);
      else g.push(poly([[cx - ww / 2, F.back], [cx + ww / 2, F.back], [cx + ww / 2 - 1.6, F.back + (F.front - F.back) * .78], [cx - ww / 2 - 4.4, F.back + (F.front - F.back) * .78]], `fill="${D ? 'rgba(255,190,140,.34)' : 'rgba(255,250,225,.36)'}"`)
        + poly([[cx - ww / 2, wy + whh], [cx + ww / 2, wy + whh], [cx + ww / 2 - 1.6, F.back + (F.front - F.back) * .78], [cx - ww / 2 - 4.4, F.back + (F.front - F.back) * .78]], 'fill="url(#hm3shaft)" opacity=".35"'));
    }
    // shade where the floor meets the back wall
    g.push(poly([d, c, [c[0] + .6, F.back + 2.6], [d[0] - .6, F.back + 2.6]], 'fill="url(#hm3ao)"'));
    // the side walls, darker the further from the light; a doorway at the front where there is somewhere to go
    for (const side of [-1, 1]) {
      const sw = side < 0 ? [A, a, d, Dd] : [B, b, c, C];
      g.push(poly(sw, `fill="${tone(wl[1], side < 0 ? -.07 : -.15)}"`) + poly([wallPt(r, side, 0, 0), wallPt(r, side, 1, 0), wallPt(r, side, 1, .06), wallPt(r, side, 0, .06)], `fill="${tone(wl[1], -.22)}"`));
      add(stroke('rgba(60,40,30,.25)'), seg(sw[1], sw[2]) + seg(sw[2], sw[3]));
      if (doorTo(r, side)) {
        const out = side < 0 && r === L.rooms[0] && r.f === 0;   // the front door: the garden outside
        g.push(poly([wallPt(r, side, 0, 0), wallPt(r, side, DOOR_U, 0), wallPt(r, side, DOOR_U, DOOR_V), wallPt(r, side, 0, DOOR_V)], `fill="${out ? tone('#BFE3B0', night(-.55)) : tone(wl[1], -.34)}" stroke="${N ? '#7A6650' : '#B98A5E'}" stroke-width="1.6" vector-effect="non-scaling-stroke"`));
      }
    }
    // the light: a lamp under the ceiling, lit at night, its pool of light on the floor
    const lx = (r.x0 + r.x1) / 2, ly = r.top + DC * .5;
    add(stroke('rgba(60,45,40,.7)'), seg([lx, ly], [lx, ly + 3]));
    flush();
    if (N) g.push(`<ellipse cx="${lx}" cy="${ly + 4.4}" rx="5" ry="${5 / .75}" fill="url(#hm3pool)"/>`);
    g.push(`<path d="M${lx - 2.2},${ly + 5.2}Q${lx - 2.2},${ly + 3} ${lx},${ly + 3}Q${lx + 2.2},${ly + 3} ${lx + 2.2},${ly + 5.2}Z" fill="${N ? '#FFE9B0' : '#E8DCC8'}" stroke="${N ? '#D9B66A' : '#B9A88E'}" stroke-width="1" vector-effect="non-scaling-stroke"/>`
      + `<ellipse cx="${lx}" cy="${ly + 5.2}" rx="2.2" ry=".5" fill="${N ? '#FFF6D8' : '#CDBFA8'}"/>`);
    if (N) g.push(poly([A, B, C, Dd], 'fill="url(#hm3glow)"') + `<ellipse cx="${lx}" cy="${F.back + (F.front - F.back) * .5}" rx="${(r.x1 - r.x0) * .36}" ry="${(F.front - F.back) * .42}" fill="url(#hm3pool)"/>`);
  }
  // ── the stairs: from the hall's floor up through the ceiling to the floor above
  if (L.stairs) {
    const s = L.stairs, n = 9, F1 = L.floors[1], cx0 = 97.2, cx1 = 99.4, hw0 = 4.4, hw1 = 3.4;
    const Y = (t) => s.by + 1.4 + (s.ty - s.by) * t, CX = (t) => cx0 + (cx1 - cx0) * t, HW = (t) => hw0 + (hw1 - hw0) * t;
    g.push(poly([[cx1 - hw1 - .8, F1.back + 1.4], [cx1 + hw1 + .8, F1.back + 1.4], [cx1 + hw1 + 1.6, F1.front - 1.2], [cx1 - hw1 - 1.6, F1.front - 1.2]], `fill="${N ? '#2C2236' : '#5A4234'}" opacity=".85"`));   // the opening in the floor above
    const tread = tone('#E6C29A', night(-.35)), riser = tone('#B98A5E', night(-.35)), str = tone('#8A5E3B', night(-.3));
    // (each step's four strips lie inside its own band of the flight, so all treads go in one shape, all risers in
    // another… — the same picture as 36 rectangles, in 4)
    const st4 = ['', '', '', ''], R4 = (x, y, w, h) => `M${x.toFixed(2)},${y.toFixed(2)}h${w.toFixed(2)}v${h.toFixed(2)}h${(-w).toFixed(2)}Z`;
    for (let k = n - 1; k >= 0; k--) {   // back (top) step first, the nearer ones over it
      const t0 = k / n, t1 = (k + 1) / n, yb = Y(t0), yt = Y(t1), th = (yb - yt) * .36, c = CX(t1), w = HW(t1);
      st4[0] += R4(c - w, yt, 2 * w, th); st4[1] += R4(c - w, yt + th, 2 * w, yb - yt - th); st4[2] += R4(c - w, yt + th, 2 * w, .45); st4[3] += R4(c - w, yt, 2 * w, .3);
    }
    g.push([tread, riser, 'rgba(40,20,10,.28)', 'rgba(255,255,255,.45)'].map((f, i) => `<path d="${st4[i]}" fill="${f}"/>`).join(''));
    for (const sd of [-1, 1]) g.push(poly([[CX(0) + sd * HW(0), Y(0)], [CX(0) + sd * (HW(0) + .9), Y(0)], [CX(1) + sd * (HW(1) + .9), Y(1)], [CX(1) + sd * HW(1), Y(1)]], `fill="${str}"`));
    // a rail on the open side, a post every other step, a newel at the foot
    for (let k = 0; k <= n; k += 2) { const t = k / n, x = CX(t) + HW(t) + .45, y = Y(t); add(stroke(tone('#A77A53', night(-.3)), 1.4), seg([x, y], [x, y - 5])); }
    add(stroke(str, 2.6), seg([CX(0) + HW(0) + .45, Y(0) - 5], [CX(1) + HW(1) + .45, Y(1) - 5]));
    flush();
    g.push(`<rect x="${(CX(0) + HW(0) - .2).toFixed(2)}" y="${(Y(0) - 6).toFixed(2)}" width="1.3" height="6" rx=".3" fill="${str}"/><circle cx="${(CX(0) + HW(0) + .45).toFixed(2)}" cy="${(Y(0) - 6.2).toFixed(2)}" r=".75" fill="${tone('#C9A27A', night(-.3))}"/>`);
  }
  // ── the house's front edges: the walls and floors cut through, a door where one leads on
  const wallC = N ? '#9F8F7E' : '#F8EAD8', edgeC = N ? '#6E5E4E' : '#C99B74', edge = `fill="${wallC}" stroke="${edgeC}" stroke-width="1" vector-effect="non-scaling-stroke"`;
  for (let fi = 0; fi < L.floors.length; fi++) {
    const F = L.floors[fi], rs = L.rooms.filter(r => r.f === fi);
    if (!rs.length) continue;
    const top = Math.min(...rs.map(r => r.top)), x0 = Math.min(...rs.map(r => r.x0)), x1 = Math.max(...rs.map(r => r.x1)), slab = fi === 0 ? 3.4 : 3;
    // the floor's front edge (the ground floor's is its foundation)
    if (fi === 0) {
      const fx = x0 - 1.6, fw = x1 - x0 + 3.2, fy = F.front, j = stroke(N ? 'rgba(15,10,8,.4)' : 'rgba(90,70,50,.38)');
      g.push(`<rect x="${fx}" y="${fy}" width="${fw}" height="${slab}" fill="${N ? '#5C524D' : '#BCAB98'}"/><rect x="${fx}" y="${fy}" width="${fw}" height="1" fill="${N ? '#7A6150' : '#C99B74'}"/><rect x="${fx}" y="${fy}" width="${fw}" height=".3" fill="rgba(255,255,255,.35)"/><rect x="${fx}" y="${fy + 1}" width="${fw}" height=".35" fill="rgba(40,25,15,.25)"/>`);
      for (let row = 0; row < 2; row++) { const y0 = fy + 1.25 + row * 1.08; if (!row) add(j, seg([fx, y0 + 1.08], [fx + fw, y0 + 1.08])); for (let x = fx + (row ? 1.7 : .3); x < fx + fw; x += 3.4) add(j, seg([x, y0], [x, y0 + 1.08])); }
      g.push(`<rect x="${fx}" y="${fy}" width="${fw}" height="${slab}" fill="none" stroke="${edgeC}" stroke-width="1" vector-effect="non-scaling-stroke"/>`);
    }
    else add(edge, box(x0 - 1.6, F.front, x1 - x0 + 3.2, slab));
    // each wall's cut edge: the outer walls thick, the inner ones thin, open from the floor up where a doorway is
    const xs = [...new Set(rs.flatMap(r => [r.x0, r.x1]))].sort((p, q) => p - q), doorH = (F.front - top) * DOOR_V;
    for (const x of xs) {
      const left = rs.find(r => r.x1 === x), right = rs.find(r => r.x0 === x);
      if ((left && left.open && !right) || (right && right.open && !left)) continue;   // the balcony's open end
      const outer = !left || !right || left.open || right.open, w = outer ? 1.6 : 1;
      const door = (left && right) || (!left && fi === 0 && L.garden), yEnd = door ? F.front - doorH : F.front;
      add(edge, box(!left ? x - w : !right ? x : x - w / 2, top, w, yEnd - top));
    }
  }
  flush();
  // the house's shadow on the lawn under its front edge
  grad('hm3base', [[0, 'rgba(30,45,20,.28)'], [1, 'rgba(30,45,20,0)']]);
  { const r0 = L.rooms[0], x1 = Math.max(...L.rooms.filter(r => r.f === 0).map(r => r.x1)); g.push(`<rect x="${r0.x0 - 2.4}" y="${F0.front + 3.4}" width="${x1 - r0.x0 + 4.8}" height="2.6" fill="url(#hm3base)"/>`); }
  // ── the roof: tiles along both slopes, the gable between them with a round window, the chimney standing on the right slope
  {
    const [rx0, rx1, ra, rb] = L.roof, mid = (rx0 + rx1) / 2, half = (rx1 - rx0) / 2, th = 3.6, dxi = th * half / (rb - ra);
    const slopeY = (x) => ra + (rb - ra) * Math.abs(x - mid) / half;
    const tileA = N ? '#8E3E4C' : D ? '#E06A6E' : '#E46F7E', tileB = N ? '#6E2C38' : '#B84B5C';
    defs.push(`<pattern id="hm3tile" width="2.4" height="1.5" patternUnits="userSpaceOnUse"><rect width="2.4" height="1.5" fill="${tileA}"/><path d="M0 1.5Q.6 .5 1.2 1.5Q1.8 .5 2.4 1.5" fill="none" stroke="${tileB}" stroke-width=".22"/></pattern>`);
    grad('hm3eave', [[0, 'rgba(40,20,20,.3)'], [1, 'rgba(40,20,20,0)']]);
    g.push(`<rect x="${rx0 + 3.6}" y="${rb}" width="${rx1 - rx0 - 7.2}" height="2.6" fill="url(#hm3eave)"/>`);
    // the chimney goes behind the slope it stands on
    const [cxc, cw, chh] = L.chim, xl = cxc - cw / 2, xr = cxc + cw / 2, yb = slopeY(xl), yt = yb - chh, brick = N ? '#7A4A36' : '#B5653F';
    g.push(poly([[xr, yt], [xr + 1.1, yt - .9], [xr + 1.1, slopeY(xr + 1.1) + .2], [xr, slopeY(xr) + .2]], `fill="${tone(brick, -.25)}"`) + poly([[xl, yt], [xr, yt], [xr, slopeY(xr) + .3], [xl, yb + .3]], `fill="${brick}"`));
    for (let y = yt + 1.4; y < yb; y += 1.4) add(stroke('rgba(60,25,15,.35)'), seg([xl, y], [xr, y]));
    flush();
    g.push(poly([[xl - .5, yt], [xr + .5, yt], [xr + 1.5, yt - 1], [xl + .5, yt - 1]], `fill="${tone(brick, .18)}"`) + `<rect x="${xl - .5}" y="${yt - .1}" width="${cw + 1}" height=".9" fill="${tone(brick, -.1)}"/>`);
    G.chimTop = [cxc, yt - 1];
    // the tiles, then the gable face over them
    g.push(poly([[rx0, rb], [mid, ra], [rx1, rb]], 'fill="url(#hm3tile)"') + `<path d="${seg([rx0, rb], [mid, ra]) + seg([mid, ra], [rx1, rb])}" ${stroke(tileB, 2)}/>`);
    if (xmas) g.push(poly([[rx0 + 1, rb - .6], [mid, ra - .5], [rx1 - 1, rb - .6], [rx1 - 2.4, rb - .6], [mid, ra + 1.4], [rx0 + 2.4, rb - .6]], 'class="hm-snowcap" fill="#FFFFFF" opacity=".95"'));
    const gab = N ? '#B8A898' : '#FFF4E6', gabL = N ? '#9C8C7C' : '#EED9C2';
    g.push(poly([[rx0 + dxi + 1.4, rb], [mid, ra + th], [rx1 - dxi - 1.4, rb]], `fill="${gab}"`));
    for (let y = ra + th + 2.2; y < rb - .4; y += 1.6) { const w = (y - ra - th) / (rb - ra - th) * (half - dxi - 1.4); add(stroke(gabL), seg([mid - w, y], [mid + w, y])); }
    flush();
    const wy = ra + th + (rb - ra - th) * .5, wr = Math.min(2.6, (rb - ra) * .14);
    g.push(`<ellipse cx="${mid}" cy="${wy}" rx="${wr + .5}" ry="${(wr + .5) / .75}" fill="#FFF8EE" stroke="${edgeC}" stroke-width="1" vector-effect="non-scaling-stroke"/><ellipse cx="${mid}" cy="${wy}" rx="${wr}" ry="${wr / .75}" fill="${N ? '#FFD982' : D ? '#FFC79A' : '#A9D8F6'}"/>`
      + `<path d="${box(mid - .18, wy - wr / .75, .36, 2 * wr / .75) + box(mid - wr, wy - .18, 2 * wr, .36)}" fill="#FFF8EE"/><rect x="${mid - 1.6}" y="${ra - .9}" width="3.2" height="1.6" rx=".7" fill="${tileB}"/>`);
  }
  // ── dusk and night over everything outdoors
  if (D || N) g.push(`<rect x="-90" y="${lb}" width="${W + 180}" height="${106 - lb}" fill="${N ? 'rgba(14,18,56,.12)' : 'rgba(255,150,90,.08)'}"/>`);
  if (D) g.push(`<rect x="-90" y="0" width="${W + 180}" height="${lb}" fill="rgba(255,140,80,.07)"/>`);
  if (N) {
    rgrad('hm3spill', [[0, 'rgba(255,214,150,.34)'], [1, 'rgba(255,214,150,0)']], .5, 0, .9);
    for (const r of L.rooms.filter(q => q.f === 0 && !q.open)) g.push(`<rect x="${r.x0 - 2}" y="${F0.front + 3.4}" width="${r.x1 - r.x0 + 4}" height="7" fill="url(#hm3spill)"/>`);
  }
  return `<svg class="hm-svg" viewBox="0 0 ${W} 100" preserveAspectRatio="none" style="width:${W}%" aria-hidden="true"><defs>${defs.join('')}</defs>${g.join('')}</svg>`;
}

function levelOf() { return owns('hm_lv3') ? 3 : owns('hm_lv2') ? 2 : 1; }
// the 客厅 is the couple's own room now: nothing of 呆呆的小窝 comes into it (its pieces, paper and floor stay there)
function roomLook() { return { items: [], paper: null, mat: null }; }
// The 客厅 is the couple's own 小窝: the same pieces where they put them, the same wallpaper and floor. Its wall pieces
// hang on the back wall; its floor pieces stand on the floor in perspective (the 小窝's floor is the lower 42% of its
// picture), smaller the further back, in among the two of you.
function backWall(r, room) {
  const F = LVS[G.lv].floors[r.f], dx = dxOf(r), x0 = r.x0 + dx, x1 = r.x1 - dx, y0 = r.top + DC, y1 = F.back;
  const items = room.items.map((o, z) => {
    if (!o.wall) return '';
    const size = (o.ratio || .5) * (o.s || 1) * .82;
    return `<div class="hm-mp hm-mpw" style="left:${clamp(+o.x || 50, 0, 100)}%;top:${clamp((+o.y || 30) / 58 * 100, 8, 100).toFixed(1)}%;z-index:${z + 2};font-size:calc(var(--hm-mh, 60px) * ${size.toFixed(3)})">${o.svg || `<span class="hm-mpe">${esc(o.art || '')}</span>`}</div>`;
  }).join('');
  return `<div class="hm-abs hm-bwall" style="left:${x0.toFixed(2)}%;top:${y0.toFixed(2)}%;width:${(x1 - x0).toFixed(2)}%;height:${(y1 - y0).toFixed(2)}%">${photoWall()}${items}</div>`;
}
function livingPieces(r, room) {
  const F = LVS[G.lv].floors[r.f], dx = dxOf(r);
  G.sofas = [];
  return room.items.map((o) => {
    if (o.wall) return '';
    const size = (o.ratio || .5) * (o.s || 1), t = clamp(((+o.y || 80) - 58) / 42, 0, 1);
    const y = F.back + (F.front - F.back) * t, xl = r.x0 + dx * (1 - t), xr = r.x1 - dx * (1 - t), x = xl + (xr - xl) * clamp(+o.x || 50, 0, 100) / 100;
    const sz = size * depthS(y, r.f);
    if (o.art === '🛋️') G.sofas.push({ x, y, size: sz });
    // its footprint: as wide as it is drawn (the room's own size unit, in floor units), about half that deep
    const wU = sz * Math.min((r.x1 - r.x0) * .36, (F.front - r.top) * .62 * .75);
    addObst(x, y, wU * .38, Math.min(2.6, wU * .32), r.f, o.art || 'piece');
    return `<div class="hm-mp hm-mpf" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;z-index:${Math.round(y * 10)};font-size:calc(var(--hm-mh, 60px) * ${sz.toFixed(3)})">${o.svg || `<span class="hm-mpe">${esc(o.art || '')}</span>`}</div>`;
  }).join('');
}
// 照片墙: the 今日拼图 the two of you have solved, pegged on a string under the ceiling (§7.34)
function photoWall() {
  const saved = (G.srv && G.srv.data && Array.isArray(G.srv.data.wall)) ? G.srv.data.wall : [];
  const pics = saved.map(w => { let src = ''; try { src = (API.photo && API.photo(w && w.p)) || ''; } catch (e) {} return src; }).filter(Boolean).slice(0, 4);
  if (!pics.length) return '';
  return `<div class="hm-pwall" role="img" aria-label="照片墙：拼好的 ${pics.length} 张今日拼图">${pics.map((src, i) =>
    `<span class="hm-pol" style="--i:${i};--n:${pics.length}"><i style="background-image:url('${esc(src).replace(/'/g, '%27')}')"></i></span>`).join('')}</div>`;
}
// what stands on a floor (the house's own furniture, the garden's things): smaller further back, ordered by where it stands
const propSvg = (svg, x, y, w, cls = '') => `<div class="hm-abs hm-thing${cls ? ' ' + cls : ''}" style="left:${x}%;top:${y}%;width:${(w * depthS(y, floorOfY(y))).toFixed(2)}%;z-index:${Math.round(y * 10)}">${svg}</div>`;
const THING_FOOT = { nstand: [.4, 1], sofa2: [.44, 2.2], ctable: [.4, 1.4], tv: [.44, 1.2], bed: [.44, 2.4], table: [.42, 1.6], stove: [.42, 1.8], bench: [.44, 1.2], bear: [.3, .7], lamp: [.18, .5], pethouse: [.42, 1.6], tree: [.12, 1], fridge: [.42, 1.6], shelf: [.44, 1], plant: [.3, .7] };
const propThing = (k, x, y, w, cls = '') => {
  const f = THING_FOOT[k];
  if (f && G.obst) addObst(x, y, w * depthS(y, floorOfY(y)) * f[0], f[1], floorOfY(y), k);
  return propSvg(art(k), x, y, w, cls);
};
const ACTOR_Z = 2000;   // above everything on the floors (furniture, pieces, pots, the balcony rail: all y·10, under 1000)
// 呆呆's door: the 宠物屋 in the garden leads into 呆呆的小窝. It wears the room's name, under the two of you.
function doorHtml(x, y, w) {
  const f = THING_FOOT.pethouse; if (f && G.obst) addObst(x, y, w * depthS(y, 0) * f[0], f[1], 0, 'pethouse');
  let nm = '小窝'; try { nm = (API.nestName && API.nestName()) || nm; } catch (e) {}
  const zz = !!(pet && pet.home);
  return `<div class="hm-abs hm-thing hm-door${zz ? ' hm-dsleep' : ''}" data-door="nest" role="button" tabindex="-1" aria-label="去${esc(nm)}${zz ? '（在睡觉）' : ''}" style="left:${x}%;top:${y}%;width:${(w * depthS(y, 0)).toFixed(2)}%;z-index:${Math.round(y * 10)}">${art('pethouse')}<span class="hm-door-tag"><span class="hm-door-tn">${esc(zz ? doorZText() : '🐾 ' + nm)}</span><span class="hm-zz hm-door-zz" aria-hidden="true"><i>z</i><i>z</i><i>Z</i></span></span></div>`;
}
function doorTap() {
  const L = LVS[G.lv], d = L.garden_things.find(t => t[0] === 'pethouse'); if (!d) return;
  const a = P[meK()], sy = clamp(d[2] + 2.4, band(0)[0], band(0)[1]);
  if (a.fi === 0 && Math.abs(a.x - d[1]) < 6 && Math.abs(a.y - sy) < 4) { goNest(); return; }
  walkMe(d[1] + (a.x < d[1] ? -3 : 3), sy, 0, { door: 'nest' });
}
function goNest() { close(); try { API.openNest(); } catch (e) {} }
// the front door: the doorway at the front of the 客厅's left wall, where a festival hangs things
function doorAt(L) { const r = L.rooms[0], F = L.floors[0]; return { x: r.x0, y0: F.front - (F.front - r.top) * DOOR_V, y1: F.front }; }
// → what goes on the house (h) and what stands on the lawn among the two of you (p)
function festDecor(L) {
  const [rx0, rx1, ra, rb] = L.roof, d = doorAt(L), on = (id) => G.fests.has(id);
  let h = '', p = '';
  if (on('cny')) h += box('hm-fu', d.x - .8, d.y0 - 3.4, 3, 0, '<span>福</span>', 'height:auto;aspect-ratio:1');
  if (on('anniv')) {
    const th = themesAt(G.today).find(t => t.id === 'anniv') || {}, mid = (rx0 + rx1) / 2, bw = Math.min(34, (rx1 - rx0) * .42);
    // a sign across the tiles, clear of the gable's round window
    h += box('hm-banner', mid - bw / 2, ra + (rb - ra) * .78 - 2.7, bw, 5.4, `💞 在一起${esc(th.name || '周年')} 💞`);
    p += propSvg(BALLOON('#FFD75E', '#E8A32E'), d.x - 4.4, d.y1 - 3.4, 3.2, 'hm-sway') + propSvg(BALLOON('#FF8FB3', '#E0508F'), d.x - 7, d.y1 - 2.6, 2.8, 'hm-sway');
  }
  if (owns('hm_lantern') && showFest('cny')) for (const x of [rx0 + 7, rx1 - 7]) h += `<div class="hm-abs hm-hang hm-glows" style="left:${x}%;top:${rb}%;width:3.2%">${LANTERN}</div>`;
  if (owns('hm_lights') && showFest('xmas')) { const n = Math.round((rx1 - rx0) / 4.6); for (let k = 0; k <= n; k++) { const x = rx0 + 3 + k * (rx1 - rx0 - 6) / n; h += box('hm-bulb', x, rb + .6, 1.3, 0, '', `height:auto;background:${['#FF6F9F', '#FFD75E', '#7FC4FF', '#7FD8A8'][k % 4]};animation-delay:${-(k * .37).toFixed(2)}s`); } }
  if (owns('hm_couplet') && showFest('cny')) { h += box('hm-couplet', d.x - 4.4, d.y0 + .4, 1.9, (d.y1 - d.y0) * .72, '春满人间'); h += box('hm-couplet', d.x + 1.6, d.y0 + .4, 1.9, (d.y1 - d.y0) * .72, '福到我家'); }
  if (owns('hm_arch') && showFest('vday')) for (let k = 0; k <= 6; k++) { const a = Math.PI * k / 6; h += `<span class="hm-abs hm-ah" style="left:${(d.x + Math.cos(a) * 3.4).toFixed(2)}%;top:${(d.y0 - Math.sin(a) * 4.2 + .8).toFixed(2)}%">💗</span>`; }
  // the garden's own pieces (路灯, 雪人, 兔子灯…) are 🎨 布置's now: renderDeco puts them where you put them, or in their old row
  return { h, p };
}
function renderHouse(opening) {
  if (!UI.house) return;
  const L = LVS[G.lv], room = roomLook(), fd = festDecor(L);
  let h = houseSvg(L, room) + backWall(L.rooms[0], room);
  for (const r of L.rooms) if (!/^hall/.test(r.id)) h += `<span class="hm-abs hm-rn" style="left:${(r.x0 + r.x1) / 2}%;top:${r.top}%">${r.n}</span>`;
  if (!REDUCE && G.chimTop) h += `<div class="hm-abs hm-smoke" style="left:${G.chimTop[0]}%;top:${G.chimTop[1]}%" aria-hidden="true"><i></i><i></i><i></i></div>`;
  // the garden's little lives: fireflies at night, butterflies by the flowers on a spring or summer day
  if (!REDUCE && L.garden) {
    const F0 = L.floors[0];
    if (G.night) for (let k = 0; k < 8; k++) h += `<i class="hm-fly" style="left:${(3 + (k * 4.7) % (L.garden - 6)).toFixed(1)}%;top:${(F0.back - 3 + (k * 3.3) % 12).toFixed(1)}%;animation-delay:${-(k * .83).toFixed(2)}s;animation-duration:${(3.4 + (k % 3) * .7).toFixed(1)}s"></i>`;
    else if (G.season === 'spring' || G.season === 'summer') for (const [x, dl] of [[10, 0], [27, -2.6]]) h += `<i class="hm-bfly" style="left:${x}%;top:${F0.back - 6}%;animation-delay:${dl}s">🦋</i>`;
  }
  // a clock on the wall, its hands set by the phone's own clock (and moved on every minute by the house's tick)
  for (const r of L.rooms) if (r.clock) {
    const dx = dxOf(r), F = L.floors[r.f], ax = r.x0 + dx, bx = r.x1 - dx, ay = r.top + DC;
    h += `<div class="hm-abs hm-clock" style="left:${(ax + (bx - ax) * r.clock).toFixed(2)}%;top:${(ay + (F.back - ay) * .3).toFixed(2)}%" aria-hidden="true"><i></i><i></i></div>`;
  }
  UI.house.innerHTML = h + fd.h;
  clockTick();
  cancelAnimationFrame(G.propsRaf); G.propsRaf = 0;
  if (opening) { G.propsRaf = requestAnimationFrame(() => { G.propsRaf = 0; if (G.open && UI.props) { renderProps(L, room, fd); try { if (API && API.ready) API.ready(); } catch (e) {} } }); return; }
  renderProps(L, room, fd);
}
// what stands on the floors: the 客厅's furniture, the house's own, the garden's things, the balcony's rail, the pots
function renderProps(L, room, fd) {
  G.obst = [];
  let p = livingPieces(L.rooms[0], room);   // (the house's own furniture is 🎨 布置's now: renderDeco puts it where you put it)
  for (const [k, x, y, w] of L.garden_things) {
    if (k === 'pethouse') { p += doorHtml(x, y, w); continue; }
    if (k === 'tree' && owns('hm_xtree') && showFest('xmas')) { p += propSvg(XTREE, x + 1, y + .6, w + 1.5, 'hm-glows hm-xtree'); continue; }
    p += propThing(k, x, y, w, k === 'tree' ? 'hm-tree' : '');
  }
  // the balcony's rail stands in front of whoever is out there
  if (L.balcony) { const F1 = L.floors[1]; p += `<div class="hm-abs hm-rail3" style="left:${L.balcony[0]}%;top:${F1.front - 4.6}%;width:${L.balcony[1] - L.balcony[0]}%;height:4.6%;z-index:${Math.round((F1.front + .1) * 10)}"></div>`; }
  p += fd.p;
  L.pots.forEach(([x, y], i) => { p += potHtml(i); addObst(x, y, 1.5, 1, floorOfY(y), 'pot'); });
  UI.props.innerHTML = p;
  renderDeco();
  G.lastPots = potsSig();
  sizeMini();
  controls();
  todo();
  // the house was drawn again (at midnight, a new day; a season): the dark rooms and lights-out in bed were in what was
  // just replaced, so they go back at once, with no fade (2026-12-24: lost at midnight, and bedTick saw nothing change)
  lightsRender(true);
  if (G.bedLvl && G.night) bedDim(G.bedLvl, bedOfMe(), true);
}
function clockTick() {
  if (!UI.house) return;
  const now = new Date(), m = now.getMinutes(), hr = now.getHours() % 12 + m / 60;
  for (const c of UI.house.querySelectorAll('.hm-clock')) { c.children[0].style.transform = `rotate(${(hr * 30).toFixed(1)}deg)`; c.children[1].style.transform = `rotate(${m * 6}deg)`; }
}
/* ── the night sky (2026-11-30: 「can add some animation on the star and add 流星」) ──
   Thirty stars that twinkle (three sizes; the four brightest are four-pointed and turn a little as they flare), a faint
   Milky Way, the moon in its real phase (the app's own moonSvg, §7.15), and 流星. When a 流星 falls is worked out from the
   clock and the couple — 15-second slots, each seeded by the couple and the slot — so both phones show the same one at
   the same moment and nothing is sent. On a real meteor shower's peak nights they come several to a slot. While one is
   in the sky, a tap on the open sky makes a wish: your partner's phone sees it, and a wish on the same 流星 together
   ends in hearts. Nothing here runs by day, behind a hidden page, or under reduced motion. */
const skyHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const skyRng = (s) => { let a = skyHash(String(s)); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// x, y in % of the sky; s 1 small, 2 medium, 3 bright (four-pointed); tw/td the twinkle's length and phase
const STARS = (() => {
  const r = skyRng('hm-stars'), out = [];
  while (out.length < 30) {
    const x = +(2 + r() * 96).toFixed(1), y = +(3 + r() * 56).toFixed(1);
    if (x > 76 && y < 30) continue;   // the moon's corner
    const n = out.length, s = n < 4 ? 3 : n < 12 ? 2 : 1;
    out.push({ x, y, s, c: ['#FFFFFF', '#FFF3D2', '#E4ECFF'][Math.floor(r() * 3)], tw: +(2.6 + r() * 3.4).toFixed(2), td: -+(r() * 6).toFixed(2) });
  }
  return out;
})();
const SPK = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0Q5.7 4.3 10 5Q5.7 5.7 5 10Q4.3 5.7 0 5Q4.3 4.3 5 0Z"/></svg>';
function starsHtml() {
  let h = '<i class="hm-milky"></i>';
  for (const st of STARS) {
    const pos = `left:${st.x}%;top:${st.y}%;--hm-tw:${st.tw}s;--hm-td:${st.td}s`;
    h += st.s === 3 ? `<i class="hm-star hm-spk" style="${pos}">${SPK}</i>` : `<i class="hm-star${st.s === 2 ? ' hm-st2' : ''}" style="${pos};background:${st.c}"></i>`;
  }
  return h;
}
// the moon as it really is tonight; 中秋 keeps its big golden one (it is full then anyway)
function moonHtml() {
  if (!G.night || (G.fests && G.fests.has('midautumn')) || !API || typeof API.moon !== 'function') return '';
  try { const m = API.moon(); return m && m.svg ? m.svg : ''; } catch (e) { return ''; }
}
// the real meteor showers, by the evening their peak night begins (the evening before and after count too)
const SHOWERS = [['01-03', '象限仪座'], ['04-22', '天琴座'], ['05-05', '宝瓶座η'], ['08-12', '英仙座'], ['10-21', '猎户座'], ['11-17', '狮子座'], ['12-13', '双子座']];
function showerOf(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return '';
  const [y, mo, d] = ymd.split('-').map(Number), t = Date.UTC(y, mo - 1, d);
  for (const [md, n] of SHOWERS) for (const yy of [y - 1, y, y + 1]) {
    const [pm, pd] = md.split('-').map(Number);
    if (Math.abs(t - Date.UTC(yy, pm - 1, pd)) <= 86400000) return n;
  }
  return '';
}
// the night a moment belongs to: before 06:00 it is still the night that began the evening before
function nightOf(ymd) {
  const h = new Date().getHours();
  if (h >= 6 || !/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return ymd;
  const [y, m, d] = ymd.split('-').map(Number), p = new Date(y, m - 1, d - 1);
  return `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, '0')}-${String(p.getDate()).padStart(2, '0')}`;
}
const MSLOT = 15000;
// the 流星 of one slot: the same list on both phones (fractions of the sky, so a phone and a laptop agree on where)
function meteorsIn(slot, shower) {
  const r = skyRng(`${(API && API.matchId) || 'demo'}:${slot}`), n = shower ? 2 + Math.floor(r() * 3) : (r() < .6 ? 1 : 0), out = [];
  for (let k = 0; k < n; k++) {
    const right = r() < .5;
    out.push({ id: slot * 8 + k, t: slot * MSLOT + Math.floor(r() * (MSLOT - 1200)), x: right ? .04 + r() * .5 : .46 + r() * .5, y: .04 + r() * .3,
      a: right ? 16 + r() * 22 : 142 + r() * 22, len: .7 + r() * .6, dist: .26 + r() * .22, dur: Math.round(650 + r() * 650) });
  }
  return out.sort((p, q) => p.t - q.t);
}
// the next one still to come: after now, and after the last one flown (a phone whose clock stands still must not fly it twice)
function nextMeteor(now = Date.now()) {
  const after = Math.max(now, G.metLastT || 0);
  let s = Math.floor(after / MSLOT);
  for (let i = 0; i < 16; i++, s++) { const m = meteorsIn(s, G.shower).find((q) => q.t > after); if (m) return m; }
  return null;
}
function meteorArm() {
  clearTimeout(G.metT); G.metT = 0;
  if (!G.open || !G.night || REDUCE || document.hidden) return;
  if (G.metLastT && Date.now() < G.metLastT - 60000) G.metLastT = 0;   // the clock went back (a phone set by hand)
  const m = nextMeteor(), wait = m ? m.t - Date.now() : Infinity;
  G.metT = wait <= 60000 ? setTimeout(() => { G.metT = 0; meteorFly(m); meteorArm(); }, Math.max(0, wait)) : setTimeout(meteorArm, 60000);
}
function meteorFly(m) {
  if (!UI.sky || !G.open || !G.night || REDUCE || document.hidden || !m) return;
  const W = G.VW || innerWidth, H = G.skyH || innerHeight * .4, len = Math.round(Math.min(W, 900) * .16 * m.len) + 30;
  // a short sky (a phone on its side) shortens the fall, so it ends in the sky and not behind the house
  const x = m.x * W, y = m.y * H, a = m.a * Math.PI / 180, d = Math.min(Math.min(W, 900) * m.dist, Math.max(40, (H * .94 - y) / Math.max(.05, Math.sin(a)))), dx = Math.cos(a) * d, dy = Math.sin(a) * d;
  const el = document.createElement('i'); el.className = 'hm-meteor'; el.innerHTML = `<b style="width:${len}px"></b>`;
  UI.sky.appendChild(el);
  const at = (f, sc) => `translate(${(x + dx * f).toFixed(1)}px,${(y + dy * f).toFixed(1)}px) rotate(${m.a.toFixed(1)}deg) scaleX(${sc})`;
  // the wish window runs on the page's own clock: the wall clock is only for agreeing with the other phone
  G.metLastT = Math.max(G.metLastT || 0, m.t || 0);
  G.metLive = { id: m.id, until: performance.now() + m.dur + 1800, wished: {} };
  try {
    const an = el.animate([{ transform: at(0, .15), opacity: 0 }, { transform: at(.16, 1), opacity: 1, offset: .16 }, { transform: at(.74, 1), opacity: .95, offset: .74 }, { transform: at(1, .5), opacity: 0 }], { duration: m.dur, easing: 'linear' });
    an.onfinish = () => el.remove();
  } catch (e) { el.remove(); }
  setTimeout(() => el.remove(), m.dur + 200);
}
// the open sky at a point (scene units): above the roof over the house, well above the fence beside it
function inAir(x, y) {
  const L = LVS[G.lv], [rx0, rx1, ra, rb] = L.roof, mid = (rx0 + rx1) / 2, half = (rx1 - rx0) / 2;
  if (x >= rx0 && x <= rx1) return y < ra + (rb - ra) * Math.abs(x - mid) / half - 1;
  return y < L.floors[0].back - 12;
}
const metLive = () => G.metLive && performance.now() < G.metLive.until ? G.metLive : null;
// by 'me' (a tap on the sky) or 'peer' (heard on the wire, for the same 流星 or one a moment off on their clock)
function wish(by, id) {
  const k = by === 'peer' ? peerK() : meK(), a = P[k], live = metLive();
  if (!a) return false;
  if (by !== 'peer' && !live) return false;
  const same = live && (by !== 'peer' || id === live.id);
  if (same) { if (live.wished[k]) return false; live.wished[k] = 1; }
  bubble(a, '🌠 许了个愿');
  fx(a.x, a.y - 19, '✨');
  if (by === 'peer') say(`🌠 ${nameOf(k)} 对着流星许了个愿`);
  else send('wish', { id: live.id });
  if (same && live.wished.cs && live.wished.yy) later(() => {
    const p = P.cs, q = P.yy;
    if (p.fi === q.fi && Math.abs(p.x - q.x) < 30) hearts((p.x + q.x) / 2, Math.min(p.y, q.y) - 18, 5);
    say('💞 你们对着同一颗流星许了愿');
  }, 500);
  return true;
}
// The sky fills the whole screen: sun or moon, clouds, stars, and what a festival puts in the air.
function renderSky() {
  if (!UI.sky) return;
  const on = (id) => G.fests.has(id);
  const moon = moonHtml();
  let h = `<div class="hm-sun${moon ? ' hm-moon' : ''}">${moon}</div>` + starsHtml();
  const CL = ['M22 86C6 86 2 64 20 60C16 40 42 30 58 42C62 18 96 10 112 30C122 8 160 6 172 32C190 22 214 34 212 54C234 56 238 86 216 86Z', 'M18 86C4 84 6 66 22 64C22 48 40 42 52 50C58 30 86 24 98 40C110 26 132 30 136 46C150 36 172 42 172 58C190 54 200 70 192 86Z'];
  h += '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="hmCl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--hm-cl1)"/><stop offset=".62" style="stop-color:var(--hm-cl2)"/><stop offset="1" style="stop-color:var(--hm-cl3)"/></linearGradient></defs></svg>';
  for (const [x, y, w, k] of [[4, 18, 26, 0], [58, 9, 19, 1], [70, 40, 22, 0]]) h += `<svg class="hm-cloud" style="left:${x}%;top:${y}%;width:${w}%" viewBox="0 0 240 96" aria-hidden="true"><path d="${CL[k]}" fill="url(#hmCl)"/><path d="M30 80Q120 92 210 80Q120 88 30 80Z" fill="var(--hm-cl3)" opacity=".5"/></svg>`;
  // birds now and then across the day sky (never at night, never with reduced motion)
  if (!REDUCE && !G.night) h += '<i class="hm-bird" style="top:22%;animation-delay:-3s"></i><i class="hm-bird" style="top:27%;animation-delay:-4.2s"></i><i class="hm-bird hm-bird2" style="top:16%;animation-delay:-14s"></i>';
  UI.sky.innerHTML = h;
  let f = '';
  if (on('xmas')) for (let k = 0; k < 22; k++) f += `<i class="hm-flake" style="left:${((k * 4.6 + 2) % 100).toFixed(1)}%;animation-delay:${-(k * .41).toFixed(2)}s;animation-duration:${(6 + (k % 5) * .7).toFixed(1)}s"></i>`;
  if (on('vday')) for (let k = 0; k < 8; k++) f += `<span class="hm-fheart" style="left:${6 + k * 12}%;animation-delay:${-(k * 0.9).toFixed(1)}s">💗</span>`;
  if (on('halloween')) for (const [x, y, dl] of [[10, 24, 0], [48, 14, -2.7], [72, 34, -5.1]]) f += `<div class="hm-bat" style="left:${x}%;top:${y}%;animation-delay:${dl}s">${BAT}</div>`;
  UI.skyfx.innerHTML = f;
}
const potsSig = () => JSON.stringify([G.today, G.lv, LVS[G.lv].pots.map((_, i) => { const q = potInfo(i); return [q.pl && q.pl.id, q.g.stage, q.g.wilted, q.mine, q.theirs]; })]);
function renderPots() {
  const sig = potsSig();
  todo();
  if (sig === G.lastPots) return;
  G.lastPots = sig;
  LVS[G.lv].pots.forEach((_, i) => { const el = UI.props && UI.props.querySelector(`.hm-pot[data-i="${i}"]`); if (el) el.outerHTML = potHtml(i); });
  renderPanel();
}
// the 客厅's furniture is sized off the room it stands in, like the 小窝's is off the pet (§7)
function sizeMini() {
  if (!G.W || !UI.world) return;
  const L = LVS[G.lv], r = L.rooms[0], F = L.floors[r.f], w = (r.x1 - r.x0) / 100 * G.W, h = (F.front - r.top) / 100 * G.H;
  const mh = Math.round(Math.min(w * .36, h * .62));
  if (G.mhPx !== mh) { G.mhPx = mh; UI.world.style.setProperty('--hm-mh', mh + 'px'); }
  seatsUpdate();
}
// two seats a sofa; the cushion is 42% up the drawing (sofa_blue's seat), and you sit just into it
function seatsUpdate() {
  const mh = G.mhPx || 60;
  G.seats = [];
  let g = 0;
  for (const f of G.sofas || []) {
    // the 客厅's own sofa is sized in % of the scene's width (its seat is 42% up its drawing too)
    const fi = floorOfY(f.y), wpx = f.w ? f.w * depthS(f.y, fi) / 100 * G.W : f.size * mh, half = wpx / 4 / G.W * 100;
    G.seats.push({ x: f.x - half, y: f.y + .35, fi, lift: .4 * wpx, g, pc: f.id, k: 0, kind: 'sofa' }, { x: f.x + half, y: f.y + .35, fi, lift: .4 * wpx, g, pc: f.id, k: 1, kind: 'sofa' });
    g++;
  }
  // a bed seen from its foot: the two pillows are 17.5% either side of the middle, 56% up the drawing. Lying down you are a
  // little smaller (ZS) and lifted until your eyes are on the pillow; the duvet (duvets()) covers you from the chin down.
  (G.beds || []).forEach((b, bi) => {
    const fi = floorOfY(b.y), ds = depthS(b.y, fi), bw = b.w * ds, bpx = bw / 100 * G.W, y = b.y + .3, sa = depthS(y, fi), chPx = .09 * G.W * 1.12 * sa;
    const lift = .56 * bpx + .3 / 100 * G.H - .554 * ZS * chPx;
    for (const side of [-1, 1]) G.seats.push({ x: b.x + side * bw * .2, y, fi, bed: bi, side, lift, g, pc: b.id, k: side < 0 ? 0 : 1, kind: 'bed' });
    g++;
  });
  // the bench upstairs: its seat is 36% up the drawing (bench art: the seat board at y 64)
  for (const b of G.benches || []) {
    const fi = floorOfY(b.y), wpx = b.w * depthS(b.y, fi) / 100 * G.W, half = wpx / 4 / G.W * 100;
    G.seats.push({ x: b.x - half, y: b.y + .35, fi, lift: .3 * wpx, g, pc: b.id, k: 0, kind: 'bench' }, { x: b.x + half, y: b.y + .35, fi, lift: .3 * wpx, g, pc: b.id, k: 1, kind: 'bench' });
    g++;
  }
  // the garden's and the rooms' own seats: the swing, the two chairs at a table, the picnic mat, the rocker, the beanbag
  for (const d of G.dseats || []) {
    const S = SEAT[d.key], fi = floorOfY(d.y), wpx = d.w * depthS(d.y, fi) / 100 * G.W, sc = d.w * depthS(d.y, fi);
    // a garden piece may stand further forward than anyone walks (the lawn in front of the house): the seat is at the
    // nearest place you can stand, and the lift (and the swing's pivot) make up the difference, so you still sit ON it
    const [yb0, yb1] = band(fi), sy = Math.min(yb1, Math.max(yb0, d.y + .35)), dy = (d.y + .35 - sy) / 100 * G.H;
    S.xs.forEach((fx, k) => {
      const m = d.fl ? -1 : 1, face = S.face ? S.face[k] * m : 0;
      G.seats.push({ x: d.x + fx * m * sc, y: sy, fi, pw: sc, lift: (94 - S.top) / 100 * wpx - dy, g, pc: d.id, k, kind: d.key, pose: S.pose || '', face,
        pv: S.pv != null ? (94 - S.pv) / 100 * wpx - dy : 0 });
    });
    g++;
  }
  bedRestore();
  for (const k of ['cs', 'yy']) if (P[k]) poseSit(P[k]);
  if (UI.sit) UI.sit.hidden = !G.seats.length;
  sitLabel();
}
const ZS = .8;   // how much smaller you are lying down: two heads fit on the two pillows
// the other seat of the same piece (-1: it has one seat), and a seat named by its piece and slot (a phone whose save is a
// moment behind may number the seats differently; the piece and slot mean the same on both)
const mate = (i) => { const q = G.seats && G.seats[i]; if (!q) return -1; return G.seats.findIndex((r, j) => j !== i && r.g === q.g); };
const seatOf = (s, pc, k) => { if (typeof pc === 'string' && Number.isInteger(k) && G.seats) { const i = G.seats.findIndex(q => q.pc === pc && q.k === k); if (i >= 0) return i; } return Number.isInteger(s) && G.seats && G.seats[s] ? s : -1; };
const seatMsg = (i) => { const q = G.seats && G.seats[i]; return q ? { s: i, pc: q.pc, k: q.k } : { s: i }; };
const isBed = (i) => !!(G.seats && G.seats[i] && G.seats[i].bed != null);
// the seat your partner is on — sitting, asleep in front of you, or asleep since they left (they are not here, but the spot is)
const peerSeat = () => { const b = P[peerK()]; return b && (G.partner.on || b.zAway) ? b.sit : -1; };
const Z_KEEP = 12 * 3600e3;   // left from bed less than this long ago: still asleep there (on both phones)
// the save remembers who left from bed; once the seats are known, put them back in it — your partner asleep, you waking up
function bedRestore() {
  if (!G.seats || !G.seats.some(s => s.bed != null)) return;
  const near = (p) => { let best = -1, bd = Infinity; G.seats.forEach((s, i) => { if (s.bed == null) return; const d = Math.hypot(s.x - p.x, s.y - (p.y || 0)); if (d < bd) { bd = d; best = i; } }); return bd < 12 ? best : -1; };
  const b = P[peerK()], zb = b && b.zPend;
  if (zb) { b.zPend = null; const i = near(zb); if (i >= 0 && !G.partner.on) { b.sit = i; b.zAway = zb; b.zAt = zb.zt || zb.at; b.x = G.seats[i].x; b.y = G.seats[i].y; b.fi = G.seats[i].fi; b.path = []; b.el.classList.add('hm-zaway'); status(); } }
  const a = P[meK()], za = a && a.zPend;
  if (za) {
    a.zPend = null; const i = near(za), t = peerSeat();
    if (i >= 0 && i !== t) {
      a.sit = i; a.x = G.seats[i].x; a.y = G.seats[i].y; a.fi = G.seats[i].fi; a.path = []; a.zAt = za.zt || za.at;
      if (pet) { pet.fi = a.fi; [pet.x, pet.y] = nearFree(a.fi, a.x + 6, a.y + 1.6); }
      // good morning: a stretch, eyes open, still in bed until you get up
      later(() => { if (a.sit !== i) return; a.awake = true; poseSit(a); a.el.classList.add('hm-stretch'); later(() => a.el.classList.remove('hm-stretch'), 1300); bubble(a, G.night ? '醒啦 🌙' : '早安 ☀️'); send('sit', { s: i, x: r1(a.x) }); }, 1300);
    }
  }
}
// sitting is a pose where you stand: nothing about walking, stairs or saving changes
function poseSit(a) {
  const s = a.sit >= 0 && G.seats ? G.seats[a.sit] : null, bed = !!(s && s.bed != null);
  a.el.classList.toggle('hm-sit', !!s && !bed);
  a.el.classList.toggle('hm-inbed', bed);
  a.el.classList.toggle('hm-sleep', bed && !a.awake);
  if (bed && !a.zAt) a.zAt = Date.now();
  if (!bed) { a.zAt = 0; a.awake = false; if (a.zAway) { a.zAway = null; a.el.classList.remove('hm-zaway'); } }
  duvets();
  // the lift is inside the drawing, which is drawn smaller further back
  if (s) a.el.style.setProperty('--hm-lift', (s.lift / depthS(s.y, s.fi || 0)).toFixed(1) + 'px');
  const pose = s && !bed ? s.pose || '' : '';
  for (const q of ['swing', 'rock', 'bag', 'low']) a.el.classList.toggle('hm-r-' + q, pose === q);
  if (pose === 'swing') a.el.style.setProperty('--hm-pv', (s.pv / depthS(s.y, s.fi || 0)).toFixed(1) + 'px');
  if (s && s.face) { const f = s.face < 0; if (a.flip !== f) { a.flip = f; a.el.classList.toggle('hm-flip', f); } }
  useMark();
  if (a.k === meK()) sitLabel();
}
// a swing or a rocker keeps the same time on both phones, and the one sitting on it with it: where it is in its swing comes
// from the clock (each animation's start is set back to the last whole swing), not from when anyone sat down
const SWING_MS = { 'hm-swg': 5200, 'hm-swg2': 5200, 'hm-rock': 3800 };
function animSync() {
  requestAnimationFrame(() => {
    if (!UI.props || !document.timeline) return;
    const now = document.timeline.currentTime, ep = performance.timeOrigin + now;
    const els = [...$$('.hm-dz-item.hm-used', UI.props), ...['cs', 'yy'].map(k => P[k] && P[k].el).filter(Boolean)];
    for (const el of els) for (const an of el.getAnimations({ subtree: true })) { const per = SWING_MS[an.animationName]; if (per) an.startTime = now - (ep % per); }
  });
}
// which pieces someone is on now: the swing swings (higher with two), the rocker rocks, the beanbag gives
function useMark() {
  if (!UI.props) return;
  const n = {};
  for (const k of ['cs', 'yy']) { const a = P[k], q = a && a.sit >= 0 && G.seats ? G.seats[a.sit] : null; if (q && q.pc && (k === meK() || G.partner.on || a.zAway)) n[q.pc] = (n[q.pc] || 0) + 1; }
  for (const el of $$('.hm-dz-item', UI.props)) {
    const c = n[el.dataset.dz] || 0, was = el.classList.contains('hm-used'), was2 = el.classList.contains('hm-used2');
    const part = was && !c ? el.querySelector('.hm-dz-u-swg,.hm-dz-u-rock') : null, cur = part ? parseFloat(getComputedStyle(part).rotate) || 0 : 0;
    el.classList.toggle('hm-used', c > 0); el.classList.toggle('hm-used2', c > 1);
    if (part) { const sw = part.classList.contains('hm-dz-u-swg'); settle(part, cur, sw ? (was2 ? 14 : 8) : 4, sw ? 2600 : 1600); }
  }
  const two = (k) => { const a = P[k], q = a && a.sit >= 0 && G.seats ? G.seats[a.sit] : null; return !!(q && q.pc && n[q.pc] > 1); };
  for (const k of ['cs', 'yy']) if (P[k]) P[k].el.classList.toggle('hm-r2', two(k));
  animSync();
}
// the 坐下 button says what it will do: get up, or sit / lie down on whatever is nearest
function sitLabel() {
  if (!UI.sit || !P.cs) return;
  const a = P[meK()], s = a.sit >= 0 && G.seats ? G.seats[a.sit] : null, n = s ? null : nearestSeat(a);
  const h = s ? (s.bed != null ? '<i>☀️</i><span>起床</span>' : '<i>🧍</i><span>站起来</span>')
    : n >= 0 && isBed(n) ? (G.night ? '<i>😴</i><span>睡觉</span>' : '<i>🛌</i><span>躺会儿</span>') : n >= 0 && G.seats[n].kind === 'swing' ? '<i>🌸</i><span>荡秋千</span>' : '<i>🛋️</i><span>坐下</span>';
  if (UI.sit.dataset.h !== h) { UI.sit.dataset.h = h; UI.sit.innerHTML = h; }
}
function nearestSeat(a) {
  const t = peerSeat(); let best = -1, bd = Infinity;
  (G.seats || []).forEach((s, i) => { if (i === t) return; const d = Math.abs(s.x - a.x) + Math.abs(s.y - a.y) + ((s.fi || 0) === Math.max(0, a.fi) ? 0 : 60); if (d < bd) { bd = d; best = i; } });
  return best;
}
// one duvet over each bed someone is in: drawn in front of the sleepers (the bed itself is behind them, as all furniture is)
function duvets() {
  if (!UI.props) return;
  const used = new Set();
  for (const k of ['cs', 'yy']) { const a = P[k], s = a && a.sit >= 0 && G.seats ? G.seats[a.sit] : null; if (s && s.bed != null) used.add(s.bed); }
  for (const el of $$('.hm-duvet', UI.props)) if (!used.has(+el.dataset.bed)) el.remove();
  for (const bi of used) {
    const b = (G.beds || [])[bi]; if (!b) continue;
    const fi = floorOfY(b.y), st = `left:${b.x}%;top:${b.y}%;width:${(b.w * depthS(b.y, fi)).toFixed(2)}%;z-index:${ACTOR_Z + Math.round((b.y + .3) * 10) + 3}`;
    let el = $(`.hm-duvet[data-bed="${bi}"]`, UI.props);
    if (!el) { el = document.createElement('div'); el.className = 'hm-abs hm-thing hm-in hm-duvet'; el.dataset.bed = bi; el.innerHTML = DUVET; UI.props.appendChild(el); }
    if (el.getAttribute('style') !== st) el.setAttribute('style', st);
  }
}
// the bed's turned-down sheet and duvet again, over whoever lies in it (the same shapes as ART.bed, in its 100×100 box)
const DUVET = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M8.6 51.2Q30 48.6 50 50.6Q70 48.6 91.4 51.2l1.2 6.3H7.4z" fill="#FBF7F1" stroke="#D7CEC2" stroke-width=".9" vector-effect="non-scaling-stroke"/>
  <path d="M7.4 57.5h85.2L98 79H2z" fill="url(#hmRbd)" stroke="#C98497" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  <path d="M20 61q12 5 26 1.5M55 63q14 4 30-1M14 72q18-4 34 0" stroke="#D88DA1" stroke-width="1" fill="none" opacity=".6"/>
  <path d="M4.6 69h90.8l1.8 7.4H2.8z" fill="#E8C77A" stroke="#BC9A4E" stroke-width=".8"/><path d="M8 72.6h84" stroke="#CDAA5C" stroke-width=".8" stroke-dasharray="2.4 1.6"/>
  <path d="M2 79h96l-1 9.5q-48 2.6-94 0z" fill="url(#hmRbf)" stroke="#B26E83" stroke-width="1"/></svg>`;
function standUp(a) {
  if (a.sit < 0 && a.sitWant < 0) return;
  const q = a.sit >= 0 && G.seats ? G.seats[a.sit] : null, chair = !!(q && q.bed == null);
  const hop = chair ? hopFrom(a) : null, cx = chair ? seatDrawX(a) : a.x, side = q && q.k ? 1 : -1, wasX = a.x + (a.sx || 0), wasY = a.y + (a.sy || 0);
  a.sit = -1; a.sitWant = -1; poseSit(a);
  if (hop) hopDown(a, hop);
  // off a seat you get DOWN: a step forward from where you sat (the middle, when you were alone on it), or with no room in
  // front (a swing on the front lawn) a step out to your side — never up on the same spot (asked 2026-12-06: 「make it real
  // like really come down from the 秋千」). Both phones do the same sum; a walk that follows replaces the step.
  if (chair && a.fi >= 0 && !a.path.length) {
    const o = a === P.cs ? P.yy : P.cs, ot = o && o.sit < 0 && (o.path.length ? o.path[o.path.length - 1] : o), avoid = o && o.fi === a.fi && ot ? { x: ot.x, y: ot.y } : null;
    const [, y1] = band(a.fi), [x0, x1] = xRange(a.fi);
    let x = cx, y = a.y;
    // (out past the piece's own edge: a step that leaves you standing over the swing's leg is still on the swing)
    if (y1 - a.y >= 1) y = Math.min(y1, a.y + 1.6); else x = Math.min(x1, Math.max(x0, cx + side * (q.pw ? q.pw / 2 + 1.6 : 2.2)));
    if (blocked(x, y, a.fi) || wallAt(a.fi, x, y) || (avoid && Math.abs(x - avoid.x) < 6 && Math.abs(y - avoid.y) < 8)) [x, y] = nearFree(a.fi, x, y, avoid);
    if (Math.hypot(x - wasX, y - wasY) < 4) { a.sx = wasX - x; a.sy = wasY - y; a.x = x; a.y = y; }   // a hop down, not a walk: drawn from the seat
    else { a.sx = wasX - cx; a.sy = wasY - a.y; a.x = cx; a.path = [{ x, y, fi: a.fi }]; }   // down where you sat, then a few steps out
    return;
  }
  // out of bed, you stand where you lay — in the bed; up, you step out to the nearest free spot
  if (a.fi >= 0 && !a.path.length && blocked(a.x, a.y, a.fi)) {
    // …and not onto your partner, who may be standing right by the sofa (they walked up to ask you to dance)
    const o = a === P.cs ? P.yy : P.cs, ot = o && (o.path.length ? o.path[o.path.length - 1] : o), avoid = o && o.fi === a.fi && ot ? { x: ot.x, y: ot.y } : null;
    const [x, y] = nearFree(a.fi, a.x, a.y, avoid); if (x !== a.x || y !== a.y) a.path = [{ x, y, fi: a.fi }];
  }
}
const fi0 = (a) => a.fi < 0 ? 0 : a.fi;
// on a seat for two (the sofa, a bench, the swing, the picnic mat) one alone sits in the middle, and when the other sits down
// each slides to their own side (asked 2026-12-06: 「if one person sit can make it at center then if two then left right」).
// Drawn only — a.sx / a.sy, eased to where you should be — and worked out on each phone from who sits where, so nothing is
// sent; where you are (a.x) stays the seat. The two chairs at a table are two seats, not one for two.
const PAIR = new Set(['sofa', 'bench', 'swing', 'picnic']);
function pairOf(a) {
  const q = a.sit >= 0 && G.seats ? G.seats[a.sit] : null;
  if (!q || !PAIR.has(q.kind)) return null;
  const j = mate(a.sit), r = j >= 0 ? G.seats[j] : null; if (!r) return null;
  const o = P[a.k === 'cs' ? 'yy' : 'cs'];
  return { q, r, mid: (q.x + r.x) / 2, two: !!(o && o.sit === j && (o.k === meK() || G.partner.on || o.zAway)) };
}
const seatDrawX = (a) => { const p = pairOf(a); return p && !p.two ? p.mid : a.x; };
function seatSlide(a, dt) {
  const k = REDUCE ? 1 : Math.min(1, dt * 7), tx = a.sit >= 0 ? seatDrawX(a) - a.x : 0, sx = a.sx || 0, sy = a.sy || 0;
  a.sx = Math.abs(tx - sx) < .02 ? tx : sx + (tx - sx) * k;
  a.sy = Math.abs(sy) < .02 ? 0 : sy - sy * k;
  // the swing turns about the middle of its bar, so one sitting at its side turns about that point too, not their own middle
  const p = a.sit >= 0 && G.seats[a.sit] && G.seats[a.sit].kind === 'swing' ? pairOf(a) : null;
  const v = (p ? (p.mid - a.x - a.sx) / 100 * G.W / depthS(a.y, fi0(a)) : 0).toFixed(1);
  if (v !== a.ox) { a.ox = v; a.el.style.setProperty('--hm-ox', v + 'px'); }
}
// climbing on: from the ground, a little over the seat, and down onto it
const cinOf = (a) => a.el && a.el.querySelector('.hm-cin');
function hopUp(a) {
  const q = a.sit >= 0 && G.seats ? G.seats[a.sit] : null, c = cinOf(a);
  if (REDUCE || !q || q.bed != null || !c || !c.animate) return;
  const L = q.lift / depthS(q.y, q.fi || 0);
  c.animate([{ translate: `0 ${L.toFixed(1)}px`, easing: 'cubic-bezier(.2,.7,.4,1)' }, { translate: '0 -6px', offset: .62, easing: 'ease-in' }, { translate: '0 0' }], { duration: 420 });
}
// getting off: read where you are on the seat (its height, the swing's tilt and the point it turns about) before the pose goes,
// then up a little and down to the ground, the tilt going out of you on the way
function hopFrom(a) {
  const q = a.sit >= 0 && G.seats ? G.seats[a.sit] : null, c = cinOf(a);
  if (REDUCE || !q || q.bed != null || !c || !c.animate) return null;
  const cs = getComputedStyle(c), r = cs.rotate, o = cs.transformOrigin.split(' ').map(parseFloat), L = q.lift / depthS(q.y, q.fi || 0);
  return { L, rot: r && r !== 'none' ? r : '0deg', org: o.length >= 2 && o.every(isFinite) ? `${o[0]}px ${(o[1] + L).toFixed(1)}px` : '' };
}
function hopDown(a, f) {
  const c = cinOf(a); if (!f || !c) return;
  if (f.org) c.style.transformOrigin = f.org;
  const an = c.animate([{ translate: `0 ${(-f.L).toFixed(1)}px`, rotate: f.rot, easing: 'cubic-bezier(.3,.6,.5,1)' },
    { translate: `0 ${(-f.L - 5).toFixed(1)}px`, rotate: '0deg', offset: .3, easing: 'cubic-bezier(.55,0,.9,.5)' }, { translate: '0 0', rotate: '0deg' }], { duration: 440 });
  an.onfinish = an.oncancel = () => { c.style.transformOrigin = ''; };
}
// nobody on it any more: a swing (or the rocker) goes on a few times, smaller each time, and comes to rest — not dead still at once
function settle(part, cur, amp, ms) {
  if (REDUCE || !part.animate) return;
  const A = Math.max(Math.abs(cur), amp * .5), g = cur > 0 ? -1 : 1;
  part.animate([{ rotate: cur + 'deg' }, { rotate: g * A * .62 + 'deg' }, { rotate: -g * A * .34 + 'deg' }, { rotate: g * A * .14 + 'deg' }, { rotate: '0deg' }], { duration: ms, easing: 'ease-in-out' });
}
function sitDown() {
  if (!G.seats || !G.seats.length) return;
  const a = P[meK()], taken = peerSeat();
  if (a.sit >= 0) { standUp(a); send('up', {}); return; }
  // the seat nearest you; next to your partner when they are sitting or asleep (seats come in pairs: a sofa, a bed)
  let best = nearestSeat(a);
  if (taken >= 0 && mate(taken) >= 0 && (best < 0 || isBed(best) === isBed(taken))) best = mate(taken);
  if (best < 0) return;
  walkMe(G.seats[best].x, G.seats[best].y, G.seats[best].fi || 0, { sit: best });
}
// which seat a tap on a sofa's picture means (-1: it wasn't on a sofa) — the seat nearer the tap. Only when the sofa is the
// nearest thing drawn there: the 茶几 stands in front of it, and a tap on the 茶几 is a tap on the 茶几.
function sofaSeatAt(tx, ty) {
  if (!G.seats || !G.seats.length) return -1;
  let top = null;
  for (const p of dzPieces()) {
    if (p.def.cat === 'wall' || (p.def.flat && !(p.def.key && SEAT[p.def.key]))) continue;
    const s = dzScale(p.def, p.y), w = p.def.w * s, h = p.def.flat ? w * .4 : drawnH(p.def, s);
    if (Math.abs(tx - p.x) > w * .46 || ty < p.y - h || ty > p.y + .4) continue;
    if (!top || p.y > top.y) top = p;
  }
  if (!top || top.def.builtin === 'bed') return -1;
  let best = -1, bd = Infinity;
  G.seats.forEach((q, i) => { const d = Math.abs(q.x - tx); if (q.pc === top.id && d < bd) { bd = d; best = i; } });
  return best;
}
// the lamp under a tap (a floor lamp or a bedside lamp, the house's own), and the room it lights
function lampAt(tx, ty) {
  for (const p of dzPieces()) {
    if (p.def.builtin !== 'lamp' && p.def.builtin !== 'nstand') continue;
    const s = dzScale(p.def, p.y), w = p.def.w * s, h = drawnH(p.def, s);
    if (Math.abs(tx - p.x) > Math.max(w * .6, 1.6) || ty < p.y - h - 1 || ty > p.y + .6) continue;
    const r = roomAt(p.x, p.y); if (r) return { x: p.x, y: p.y, room: r.id };
  }
  return null;
}
function roomAt(x, y) { const fi = floorOfY(y); return LVS[G.lv].rooms.find(q => q.f === fi && x >= q.x0 && x <= q.x1) || null; }
function lightFlip(id, quiet) {
  G.lights = G.lights || {};
  const off = !G.lights[id];
  if (off) G.lights[id] = 1; else delete G.lights[id];
  lightsRender();
  if (!quiet) { send('lt', { r: id, off: off ? 1 : 0 }); bubble(P[meK()], off ? '💡 关灯' : '💡 开灯'); }
}
// a room with its light off at night: dark, the moon at its window (the same darkness as lights-out in bed). now: the
// house was just drawn again, so a dark room is put back as it was, with no fade
function lightsRender(now) {
  if (!UI.props) return;
  const L = LVS[G.lv], F = floorsOf(), offs = G.night ? Object.keys(G.lights || {}) : [];
  for (const el of $$('.hm-rdark', UI.props)) if (!offs.includes(el.dataset.room)) el.remove();
  for (const id of offs) {
    const r = L.rooms.find(q => q.id === id); if (!r) continue;
    let el = $(`.hm-rdark[data-room="${id}"]`, UI.props);
    if (!el) { el = document.createElement('div'); el.className = 'hm-abs hm-bdim hm-rdark' + (now ? ' hm-on2' : ''); el.dataset.room = id; UI.props.appendChild(el); if (!now) requestAnimationFrame(() => el.classList.add('hm-on2')); }
    const wx = (r.win ? r.win[0] : .5) * 100, m = `radial-gradient(ellipse 13% 15% at ${wx}% 27%,rgba(0,0,0,.25),#000 100%)`;
    el.style.cssText = `left:${r.x0}%;top:${r.top}%;width:${r.x1 - r.x0}%;height:${F[r.f].front - r.top}%;z-index:8400;` + (r.win ? `-webkit-mask:${m};mask:${m}` : '');
  }
}
// the piece under a tap that does something when used (USE, or the TV) — the nearest one drawn there
function useAt(tx, ty) {
  let top = null;
  for (const p of dzPieces()) {
    const k = p.def.key ? USE[p.def.key] : p.def.builtin === 'tv' ? 'tv' : '';
    if (!k) continue;
    const s = dzScale(p.def, p.y), w = p.def.w * s, h = p.def.cat === 'wall' ? w * (p.def.ar || 1) * 4 / 3 : drawnH(p.def, s);
    if (Math.abs(tx - p.x) > Math.max(w * .46, 1.6) || ty < p.y - h - .6 || ty > p.y + .6) continue;
    const z = p.def.cat === 'wall' ? -1 : p.y;
    if (!top || z > top.z) top = { p, k, z };
  }
  return top && { id: top.p.id, k: top.k, x: top.p.x, y: top.p.y, wall: top.p.def.cat === 'wall', w: top.p.def.w * dzScale(top.p.def, top.p.y) };
}
// walk up to it (beside it, on your side; under it for something on the wall), then use it — at once when already there
function useGo(u) {
  const a = P[meK()], fi = floorOfY(u.y), [b0, f0] = band(fi);
  const tx = u.wall ? u.x : u.x + (a.x < u.x ? -1 : 1) * (u.w * .5 + 2.6), ty = u.wall ? b0 + 1.6 : clamp(u.y + 1.2, b0, f0);
  const [x, y] = nearFree(fi, tx, ty);
  if (a.fi === fi && Math.hypot(a.x - x, a.y - y) < 3.5) { if (u.k !== 'sw' && u.k !== 'tv') face(a, u.x); return useDo(u.id, u.k, true); }
  walkMe(x, y, fi, { use: { id: u.id, k: u.k } });
}
function face(a, x) { const f = x < a.x; if (a.flip !== f) { a.flip = f; a.el.classList.toggle('hm-flip', f); } }
const pieceEl = (id) => UI.props && UI.props.querySelector(`.hm-dz-item[data-dz="${id}"]`);
const flash = (id, cls, ms) => { const el = pieceEl(id); if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); clearTimeout(el['_' + cls]); el['_hm_' + cls.slice(3)] = 1; el['_' + cls] = setTimeout(() => { el.classList.remove(cls); el['_hm_' + cls.slice(3)] = 0; }, ms); };
const SEASON_FALL = { spring: '🌸', summer: '🍃', autumn: '🍂', winter: '❄️' };
function useDo(id, k, mine) {
  const p = dzPieces().find(q => q.id === id); if (!p) return;
  const a = P[mine ? meK() : peerK()], s = dzScale(p.def, p.y), w = p.def.w * s, top = p.y - (p.def.cat === 'wall' ? w * 4 / 3 : drawnH(p.def, s));
  if (k === 'sw') return swFlip(id);
  if (k === 'tv') return tvNext();
  if (mine && USE_KINDS.has(k) && k !== 'wish') send('use', { id, k });
  if (a && a.fi >= 0) face(a, p.x);
  if (k === 'wish') {
    const key = `hm_wish_${G.today}_${a.k}`; let done = false;
    if (mine) { try { done = !!localStorage.getItem(key); if (!done) localStorage.setItem(key, '1'); } catch (e) {} }
    if (done) { bubble(a, '今天已经许过愿啦 ✨'); return; }
    if (mine) send('use', { id, k });
    fx(p.x, top + 4, '🪙'); later(() => { fx(p.x, top + 10, '✨'); flash(id, 'hm-plop', 1200); }, 500); bubble(a, '许了一个愿 ✨');
  } else if (k === 'shake') {
    flash(id, 'hm-shake', 900); const e = SEASON_FALL[G.season] || '🌸';
    for (let i = 0; i < 6; i++) later(() => fx(p.x + (i % 3 - 1) * w * .28 + (i > 2 ? w * .1 : 0), top + 6 + (i % 2) * 6, e), i * 120);
  } else if (k === 'spin') { flash(id, 'hm-spin', 3000); fx(p.x, top, '🌀'); }
  else if (k === 'bird') { flash(id, 'hm-bird', 10000); later(() => fx(p.x + w * .2, top, '🎵'), 600); later(() => fx(p.x + w * .2, top - 2, '🎶'), 2600); }
  else if (k === 'spark') { flash(id, 'hm-spark', 2400); bubble(a, '今天也很好看 ✨'); }
  else if (k === 'doors') { flash(id, 'hm-open', 3600); bubble(a, a.k === 'cs' ? '穿哪件好呢' : '今天穿这件 👗'); }
  else if (k === 'smell') { fx(p.x, top + 4, '🌸'); bubble(a, '好香～'); }
}
// a switch: on by itself after dark (fireplace, desk lamp, candle, garden and fairy lights); a tap turns it the other way for
// both of you until dusk or dawn turns them all back to "by itself"
const swOn = (p) => { const v = (G.sw || {})[p.id]; return v != null ? !!v : !!G.night; };
function swFlip(id) {
  const p = dzPieces().find(q => q.id === id); if (!p) return;
  const on = !swOn(p); G.sw = G.sw || {}; G.sw[id] = on; swPaint(); send('sw', { id, on: on ? 1 : 0 });
  bubble(P[meK()], p.def.key === 'fireplace' ? (on ? '🔥 生火' : '熄火') : on ? '💡 开灯' : '关灯');
}
function swPaint() {
  if (!UI.props) return;
  for (const p of dzPieces()) { if (!p.def.key || USE[p.def.key] !== 'sw') continue; const el = pieceEl(p.id); if (el) el.classList.toggle('hm-lit', swOn(p)); }
}
// 📺 the TV: a tap goes 关 → 海底 → 动画片 → 烟花 → 关, on both phones; at night the screen lights the room a little
const TV_CH = 3, TV_N = ['', '海底世界', '动画片', '烟花'];
function tvNext() { G.tvc = ((G.tvc || 0) + 1) % (TV_CH + 1); tvPaint(); send('tvs', { c: G.tvc }); bubble(P[meK()], G.tvc ? `📺 ${TV_N[G.tvc]}` : '关电视'); }
function tvPaint() {
  if (!UI.props) return;
  for (const el of $$('.hm-dz-item[data-dz^="hm_b_tv"]', UI.props)) {
    let sc = el.querySelector('.hm-tvs');
    if (!G.tvc) { if (sc) sc.remove(); continue; }
    if (!sc) { sc = document.createElement('div'); sc.className = 'hm-tvs'; sc.innerHTML = '<i></i><b></b>'; el.appendChild(sc); }
    sc.dataset.c = G.tvc;
  }
}
// 🐦 a bird comes to the birdhouse now and then by day — when, worked out from the couple and the time, so both phones agree
function birdTick() {
  if (!UI.props || G.night) return;
  const t = Date.now(), slot = Math.floor(t / 40000), r = skyRng(`${(API && API.matchId) || 'demo'}:bird:${slot}`), at = r() < .55 ? Math.floor(r() * 28000) : -1, in40 = t % 40000;
  const on = at >= 0 && in40 >= at && in40 < at + 9000;
  for (const p of dzPieces()) if (p.def.key === 'birdhouse') { const el = pieceEl(p.id); if (el && !el._hm_bird) el.classList.toggle('hm-bird', on); }
}
// which bed spot a tap on a bed means (-1: not on a bed): the nearer pillow; only where the bed is the nearest thing drawn
function bedSpotAt(tx, ty) {
  if (!G.seats || !G.beds || !G.beds.length) return -1;
  let top = null;
  for (const p of dzPieces()) {
    if (p.def.cat === 'wall' || p.def.flat) continue;
    const s = dzScale(p.def, p.y), w = p.def.w * s, h = drawnH(p.def, s);
    if (Math.abs(tx - p.x) > w * .48 || ty < p.y - h || ty > p.y + .4) continue;
    if (!top || p.y > top.y) top = p;
  }
  if (!top || top.def.builtin !== 'bed') return -1;
  let best = -1, bd = Infinity;
  G.seats.forEach((q, i) => { if (q.bed == null || Math.abs(q.y - .3 - top.y) > .05) return; const d = Math.abs(q.x - tx); if (d < bd) { bd = d; best = i; } });
  return best;
}
// your partner asleep: 盖被子 (a note they find), 晚安吻, or lie down beside them
function zMenu(i) {
  zMenuClose();
  const b = P[peerK()], n = esc(nameOf(peerK()));
  const el = document.createElement('div');
  el.className = 'hm-zmenu'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `${nameOf(peerK())} 在睡觉`);
  el.innerHTML = `<div class="hm-zm-t">🌙 ${n} 在睡觉${b.zAt ? ` · ${hhmm(b.zAt)} 睡下的` : ''}</div>
    <div class="hm-zm-b"><button type="button" data-z="tuck"><i>🌙</i><span>盖被子</span></button><button type="button" data-z="kiss"><i>😘</i><span>晚安吻</span></button><button type="button" data-z="lie"><i>😴</i><span>一起睡</span></button></div>
    <button type="button" class="hm-zm-x" data-z="x" aria-label="关闭">✕</button>`;
  el.addEventListener('click', (e) => {
    const z = e.target.closest('[data-z]')?.dataset.z; if (!z) return;
    e.stopPropagation(); zMenuClose();
    if (z === 'lie') return sitAt(mate(i));
    if (z === 'tuck' || z === 'kiss') { const s = G.seats[i], fi = s.fi || 0, [x, y] = nearFree(fi, s.x + s.side * 3, s.y + 2.2); walkMe(x, y, fi, { zz: z, seat: i }); }
  });
  UI.root.appendChild(el); G.zMenu = el;
  el.querySelector('button')?.focus();
}
function zMenuClose() { if (G.zMenu) { G.zMenu.remove(); G.zMenu = null; } }
const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// done beside the bed (or heard from the partner's phone): the duvet settles, a heart; 盖被子 leaves a note in the save
function zDo(z, by) {
  const sleeper = P[by === meK() ? peerK() : meK()], doer = P[by];
  const du = $$('.hm-duvet', UI.props || document)[0];
  if (z === 'tuck') {
    if (du) { du.classList.remove('hm-tuck'); void du.offsetWidth; du.classList.add('hm-tuck'); }
    bubble(doer, '🌙'); if (by === meK()) say(`给 ${nameOf(peerK())} 盖好被子了 🌙`);
  } else { bubble(doer, '晚安 😘'); later(() => bubble(sleeper, '💗'), 500); }
}
// 🌙 at night, in bed: alone, the bedroom dims after 8 s; both of you in the same bed, after 6 s the light goes out, 「晚安」, and
// 呆呆 goes home to its 宠物屋 in the garden to sleep (no 宠物屋: it curls up at the foot of the bed). The same sum on both phones
// (who lies where is shared), so nothing is sent.
function bedTick() {
  if (!G.open || !G.seats) return;
  if (!G.night && G.lights && Object.keys(G.lights).length) { G.lights = {}; lightsRender(); }   // morning: the switches don't matter
  if (G.swNight !== G.night) { if (G.swNight != null) G.sw = {}; G.swNight = G.night; swPaint(); }   // dusk and dawn: every switch back to "by itself"
  birdTick();
  const me = P[meK()], pe = P[peerK()], sm = isBed(me.sit) ? G.seats[me.sit] : null, sp = isBed(pe.sit) && (G.partner.on || pe.zAway) ? G.seats[pe.sit] : null;
  const both = !!(sm && sp && sm.bed === sp.bed) && !me.awake && !pe.awake, want = !G.night || !sm || me.awake ? 0 : both ? 2 : 1;
  if (want !== G.bedWant) { G.bedWant = want; G.bedSince = Date.now(); }
  const lvl = want && Date.now() - G.bedSince >= (want === 2 ? 6000 : 8000) ? want : 0;
  if (lvl === G.bedLvl) return;
  const was = G.bedLvl; G.bedLvl = lvl;
  const b = sm && G.beds[sm.bed];
  bedDim(lvl, b);
  if (lvl === 2 && was !== 2 && b) {
    for (const a of [me, pe]) if (a === me || G.partner.on) bubble(a, '晚安 🌙');
    G.petBed = petHome();
    if (!G.petBed) { const fi = floorOfY(b.y), [x, y] = nearFree(fi, b.x + b.w * .32, b.y + 1.4); G.petBed = { x, y, fi }; }   // no 宠物屋: the foot of the bed
  } else if (lvl !== 2) G.petBed = null;
}
// the bed you lie in, if you do
function bedOfMe() { const me = P[meK()], sm = me && isBed(me.sit) && G.seats ? G.seats[me.sit] : null; return sm && G.beds ? G.beds[sm.bed] : null; }
// the bedroom's dark (lvl 1 dim, 2 lights out) over the room bed b stands in. now: put back at once after the house was
// drawn again, with no 2.6 s fade. (Not the .hm-rdark of a room whose light was switched off: that is lightsRender's.)
function bedDim(lvl, b, now) {
  const L = LVS[G.lv], F = floorsOf();
  let el = UI.props && $('.hm-bdim:not(.hm-rdark)', UI.props);
  if (lvl && b) {
    const fi = floorOfY(b.y), r = L.rooms.find(q => q.f === fi && b.x >= q.x0 && b.x <= q.x1);
    if (r) {
      if (!el) { el = document.createElement('div'); el.className = 'hm-abs hm-bdim' + (now ? ' hm-on' + lvl : ''); UI.props.appendChild(el); }
      // darkness, but the moon still comes in through the window: a soft hole where it is, and its light on the floor
      const wx = (r.win ? r.win[0] : .5) * 100;
      el.style.cssText = `left:${r.x0}%;top:${r.top}%;width:${r.x1 - r.x0}%;height:${F[fi].front - r.top}%;z-index:8500;` +
        `-webkit-mask:radial-gradient(ellipse 13% 15% at ${wx}% 27%,rgba(0,0,0,.25),#000 100%);mask:radial-gradient(ellipse 13% 15% at ${wx}% 27%,rgba(0,0,0,.25),#000 100%)`;
      const set = () => { el.classList.toggle('hm-on1', lvl === 1); el.classList.toggle('hm-on2', lvl === 2); };
      if (now) set(); else requestAnimationFrame(set);
    }
  } else if (el) { el.classList.toggle('hm-on1', false); el.classList.toggle('hm-on2', false); }
}
// both of you asleep: 呆呆 (or the baby) goes home to sleep too — out to its own 宠物屋 in the garden and in at its door,
// and z z z rise over the roof; when one of you gets up it comes back out (asked 2026-12-06: 「if we both sleep then we pet
// or baby should go back and sleep」). Worked out on each phone from who is asleep, like the lights, so nothing is sent.
function petHome() {
  const d = LVS[G.lv].garden_things.find(t => t[0] === 'pethouse'); if (!d) return null;
  const [b0, b1] = band(0), [x, y] = nearFree(0, d[1], clamp(d[2] + .9, b0, b1));
  return { x, y, fi: 0, home: 1 };
}
const petNm = () => { try { return (API.petName && API.petName()) || (API.pet && API.pet.name) || '小宝贝'; } catch (e) { return '小宝贝'; } };   // an older app.js has no petName(): its pet's own name, never a made-up one
const doorZText = () => `💤 ${petNm()}睡着了`;
function doorSleep(on) {
  const d = UI.props && $('.hm-door', UI.props);
  if (d) {
    d.classList.toggle('hm-dsleep', on); d.setAttribute('aria-label', d.getAttribute('aria-label').replace(/（在睡觉）$/, '') + (on ? '（在睡觉）' : ''));
    let nm = '小窝'; try { nm = (API.nestName && API.nestName()) || nm; } catch (e) {}
    const t = $('.hm-door-tn', d); if (t) t.textContent = on ? doorZText() : '🐾 ' + nm;
  }
  // the view stays on the two of you in bed, so on a phone 呆呆 just walks off the screen: say where it went
  if (on && G.open) say(`💤 ${petNm()}回自己的小窝睡觉了`);
}
// 盖被子 left for you while you were away: said once, then gone from the save (on every phone)
function noteCheck() {
  if (!G.open || !G.view || !Array.isArray(G.view.notes)) return;
  const mine = G.view.notes.filter(n => n.to === CHAR[meK()]);
  if (!mine.length) return;
  G.notesSeen = G.notesSeen || new Set();
  const n = mine.find(q => !G.notesSeen.has(q.id)); if (!n) return;
  G.notesSeen.add(n.id);
  const by = n.by === CHAR.cs ? 'cs' : 'yy', today = new Date(n.at).toDateString() === new Date().toDateString();
  say(`🌙 ${nameOf(by)} ${today ? '' : '昨晚 '}${hhmm(n.at)} 来看过你，给你盖了被子`);
  later(() => act({ t: 'noteseen', who: CHAR[meK()], id: n.id }), 2500);
  if (mine.length > 1) later(noteCheck, 5200);
}
// sit there — or on the other seat when your partner is on it; tapped where you already sit, you stand up
function sitAt(i) {
  const a = P[meK()], taken = peerSeat();
  if (a.sit === i) { standUp(a); send('up', {}); return; }
  if (i === taken) { const j = mate(i); if (j < 0 || j === a.sit) { say(`${nameOf(peerK())} 坐在那里了`); return; } i = j; }
  walkMe(G.seats[i].x, G.seats[i].y, G.seats[i].fi || 0, { sit: i });
}
const TOGETHER = { sofa: '一起坐在沙发上 💕', bench: '一起坐在长椅上 💕', swing: '一起荡秋千 💕', parasol: '面对面坐着 🍹', cafe: '一起喝咖啡 ☕', picnic: '一起野餐 🧺' };
function together() {
  const a = P.cs, b = P.yy, qa = a.sit >= 0 && G.seats ? G.seats[a.sit] : null, qb = b.sit >= 0 && G.seats ? G.seats[b.sit] : null;
  if (qa && qb && qa.g === qb.g && qa.bed == null && G.partner.on) {
    fx((qa.x + qb.x) / 2, qa.y - 20, '💕'); say(TOGETHER[qa.kind] || TOGETHER.sofa);
    if (qa.kind === 'swing') hearts((qa.x + qb.x) / 2, qa.y - 18, 5);
  }
}

/* ── people (and the pet) ─────────────────────────────────────────────────────────────────────── */
function makeActor(k) {
  const el = document.createElement('div');
  el.className = 'hm-ch'; el.dataset.k = k;
  el.innerHTML = `<div class="hm-cin"><span class="hm-you" aria-hidden="true">▼</span><span class="hm-tag"></span><span class="hm-zz" aria-hidden="true"><i>z</i><i>z</i><i>Z</i></span>${charSvg(k)}</div>`;
  UI.actors.appendChild(el);
  return { k, el, x: k === 'cs' ? 54 : 70, y: G0 + (k === 'cs' ? 1 : -1), fi: 0, vx: 0, vy: 0, path: [], after: null, flip: false, hv: null, sit: -1, sitWant: -1 };
}
// fi: the floor someone is on (0 the ground floor, 1 upstairs, -1 on the stairs)
function where(a) {
  const L = LVS[G.lv];
  if (a.fi === -1) return '楼梯上';
  const fi = a.fi || 0;
  if (fi === 0 && a.x < L.garden) return '花园';
  const r = L.rooms.find(r => r.f === fi && a.x >= r.x0 && a.x <= r.x1);
  return r ? r.n : '家里';
}
const near = () => P.cs && P.yy && G.partner.on && P.cs.fi >= 0 && P.cs.fi === P.yy.fi && Math.hypot(P.cs.x - P.yy.x, (P.cs.y - P.yy.y) * 1.6) < 9;

/* ── what you do ───────────────────────────────────────────────────────────────────────────────── */
function fx(x, y, t) { if (!UI.actors) return; const e = document.createElement('div'); e.className = 'hm-pop'; e.textContent = t; e.style.left = x + '%'; e.style.top = y + '%'; UI.actors.appendChild(e); setTimeout(() => e.remove(), 1300); }
let toastT = 0;
function say(t) {
  const el = G.avOpen && UI.avSay ? UI.avSay : UI.toast; if (!el) return;
  for (const o of [UI.toast, UI.avSay]) if (o && o !== el) o.hidden = true;
  el.textContent = t; el.hidden = false; clearTimeout(toastT);
  toastT = setTimeout(() => { if (UI.toast) UI.toast.hidden = true; if (UI.avSay) UI.avSay.hidden = true; }, 2600);
}
function drops(x, y, who) {
  if (REDUCE || !UI.actors) return;
  for (let n = 0; n < 6; n++) { const d = document.createElement('div'); d.className = 'hm-abs hm-drop'; d.style.left = (x - 2 + Math.random() * 4) + '%'; d.style.top = (y - 13 + Math.random() * 3) + '%'; d.style.background = who === 'cs' ? '#7FB2EC' : '#FF9CC4'; d.style.animationDelay = (n * 60) + 'ms'; UI.actors.appendChild(d); setTimeout(() => d.remove(), 900 + n * 60); }
}
const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
// what tapping a pot means for this phone right now
function potAction(i) {
  const q = potInfo(i);
  if (q.empty) return openSeeds(i);
  if (q.bloom) return goTo(i, { t: 'pick', pot: i, id: q.pl.id });
  if (q.mine) { say(q.theirs ? `今天你们两个都浇过了 💧💧 明天再来` : `今天浇过这盆了，明天再浇 · ${nameOf(peerK())} 也浇的话长得更快`); return goTo(i, null); }
  return goTo(i, { t: 'water', pot: i, id: q.pl.id });
}
function goTo(i, op) {
  // stand beside the pot, not in front of it, so the flower stays in sight
  const [x, y] = LVS[G.lv].pots[i], fi = floorOfY(y), a = P[meK()];
  let sx = x + (a.x < x ? -5.5 : 5.5);
  if (clampPos(sx, y, fi)[0] !== sx) sx = x + (a.x < x ? 5.5 : -5.5);
  walkMe(sx, y + .4, fi, op ? { op } : null);
}
// An action starts once you are standing at the pot. It goes into the save through do_() — which applies
// it here at once, tells the partner's phone, and saves it (retrying on top of whatever they saved).
function act(op) {
  const who = CHAR[meK()], full = { ...op, who, date: G.today, id: op.id || newId() };
  if (op.t === 'plant') full.id = newId();
  const had = (G.view.pots[op.pot] || {}).seed;
  const next = apply(G.view, full);
  if (!next) { renderPots(); return false; }
  G.pending.push(full);
  store.set(pendKey(), G.pending);
  recompute();
  const [x, y] = LVS[G.lv].pots[op.pot] || [P[meK()].x, G0];
  if (op.t === 'water') { drops(x, y, meK()); const q = potInfo(op.pot); say(q.g.stage >= 5 ? `${q.seed.e} 开花啦！再点一下收进图鉴` : q.theirs ? `💧 浇好了 · 今天你们都浇了，长了两格` : `💧 浇好了 · 明天还能再浇`); }
  if (op.t === 'pick') { const s = SEEDS[had]; fx(x, y - 12, s && s.shape === 'pumpkin' ? '🎃' : '🧺'); say(`🧺 收了${s && s.shape === 'pumpkin' ? '一个南瓜' : `一朵${s ? s.n : '花'}`} · 宠物 +${PICK_EXP} EXP · 小窝币 +${PICK_EXP / 2}`); }
  if (op.t === 'plant') { const s = SEEDS[op.seed]; fx(x, y - 10, '🌱'); say(`🌱 种下了${s.n} · 每天浇水，${nameOf(peerK())} 也浇会长得更快`); }
  send('op', { op: full });
  flush();
  return true;
}
const pendKey = () => `hm_pending_${API && API.matchId || 'demo'}_${CHAR[meK()]}`;
// Every newer save comes in here — our own write, the partner's, or the one a refused write hands back —
// so the app always hears of it (its flower count is pet EXP and 小窝币).
function setSrv(data, rev) {
  const before = G.srv.loaded ? (G.srv.data.picked || 0) : null;
  G.srv = { data: norm(data), rev: rev || 0, loaded: true };
  const grew = before !== null && (G.srv.data.picked || 0) > before;
  try { API.onSave(G.srv.data, grew); } catch (e) {}
  // a flower is 小窝币: the balance and what it can buy change with it
  if (grew) { renderCoins(); renderPanel(); }
}
function recompute() {
  const before = G.view.picked;
  // the partner's actions we were told about wait on top until their own save lands (or they turn out
  // to be in the save already, which apply() notices)
  const now = Date.now();
  G.remote = G.remote.filter(r => now - r.at < 30000);
  let v = norm(G.srv.data);
  G.remote = G.remote.filter(r => { const n = apply(v, r.op); if (n) { v = n; return true; } return false; });
  for (const op of G.pending) v = apply(v, op) || v;
  G.view = v;
  if (G.open) noteCheck();
  renderPots();
  if (dzSig() !== G.dzSig) renderDeco();
  if (v.picked !== before) renderPanel();
}
// Save everything not yet saved, on top of the newest save. A refused write (the partner saved first)
// hands back their save, and our actions are replayed on it; any that no longer make sense are dropped
// and said out loud.
async function flush() {
  if (G.busy || !G.pending.length || !API) return;
  G.busy = true;
  let waiting = false;
  try {
    for (let tries = 0; tries < 5 && G.pending.length; tries++) {
      const ops = G.pending.slice();
      let data = norm(G.srv.data);
      const kept = [], lost = [], wait = [];
      for (const op of ops) {
        const n = apply(data, op);
        if (n) { data = n; kept.push(op); continue; }
        if (landed(data, op)) continue;
        // It builds on something the partner did that this phone has heard of but not loaded yet (they
        // planted, you watered within the second): it waits for their save instead of being dropped.
        // Found by home-live-test, which lost a watering one run in four.
        if (G.remote.length && apply(fold(data, G.remote.map(r => r.op)), op)) wait.push(op);
        else lost.push(op);
      }
      for (const op of lost) explainLost(op, data);
      const gone = ops.filter(o => !kept.includes(o) && !wait.includes(o));
      if (!kept.length) { G.pending = G.pending.filter(o => !gone.includes(o)); if (wait.length) { waiting = true; break; } continue; }
      let res;
      try { res = await API.save.put(data, G.srv.rev); }
      catch (e) {
        if (e && e.stale) { setSrv(e.data, e.rev); continue; }
        throw e;
      }
      setSrv(data, res.rev);
      G.pending = G.pending.filter(o => !kept.includes(o) && !gone.includes(o));
      store.set(pendKey(), G.pending);
      send('saved', { rev: res.rev });
      if (wait.length) { waiting = true; break; }
    }
    G.failAt = 0;
    // waiting on the partner's save: load it shortly (their 'saved' usually gets here first and loads it);
    // if it never comes, their action leaves G.remote after 30 s and ours is dropped then, and said so
    if (waiting) later(() => loadSave(true), 1200);
    // still something unsaved after five refusals in a row (both phones busy at once): try again shortly
    else if (G.pending.length) later(flush, 2500 + Math.random() * 2000);
  } catch (e) {
    if (e && e.status >= 400 && e.status < 500) {
      // the server refused the save itself (not a race): retrying the same thing would refuse forever
      G.pending = [];
      say('这一下没存上，已经换成最新的花园');
      later(() => loadSave(true), 300);
    } else {
      // offline or the server is unwell: keep the actions (they are on the phone too) and try again soon
      G.failAt = Date.now();
      later(flush, 8000);
    }
  } finally {
    G.busy = false;
    store.set(pendKey(), G.pending);
    recompute();
  }
}
function explainLost(op, data) {
  const by = firstBy(data, op), o = nameOf(KEY[by] || peerK());
  if (op.t === 'pick') say(by && by === op.who ? '🌸 这朵花已经收进图鉴了' : `🌸 ${o} 先把这朵花收进图鉴了`);
  else if (op.t === 'plant') say(by && by === op.who ? '🌱 这个花盆已经种上了' : `🌱 ${o} 刚在这个花盆里种了别的`);
  else if (op.t === 'water') say('💧 这盆花刚刚变了，再看一眼');
}
async function loadSave(quiet) {
  if (!API) return;
  try {
    const r = await API.save.get();
    if (!G.open) return;
    // while the house is still coming in (its frames, then the app behind going still), the save waits: one that was
    // already on the phone used to be laid out in the same frame as the buttons — the slowest frame of the opening
    if (G.houseRaf || G.propsRaf) {
      const api0 = API, nf = () => new Promise(res => requestAnimationFrame(() => res()));
      while (G.houseRaf || G.propsRaf) await nf();
      await nf(); await nf();
      if (!G.open || API !== api0) return;
    }
    if (r.rev !== G.srv.rev || !G.srv.loaded) setSrv(r.data, r.rev);
    recompute(); renderPanel(); status();
    if (G.pending.length) flush();
  } catch (e) { if (!quiet) say('花园没加载出来，网络好像不太好'); }
}

/* ── moving ───────────────────────────────────────────────────────────────────────────────────── */
function walkMe(x, y, fi, after = null) {
  const a = P[meK()];
  // up to a piece of furniture, never onto it: a seat is the one thing you step into
  if (!(after && after.sit != null) && fi >= 0 && blocked(x, y, fi)) [x, y] = nearFree(fi, x, y);
  if (G.dance) stopDance(false);
  if (a.sit >= 0) { standUp(a); send('up', {}); }
  if (G.hold) { G.hold = null; if (G.keys) G.keys.clear(); }
  a.hv = null;
  a.path = route(a, x, y, fi); a.after = after;
  G.lead = 'me';
  hideHint();
  const t = a.path[a.path.length - 1];
  send('go', { x: r1(a.x), y: r1(a.y), f: a.fi, tx: r1(t.x), ty: r1(t.y), tf: t.fi });
}
const r1 = (v) => Math.round(v * 10) / 10;
function hideHint() { if (UI.hint && !UI.hint.hidden) { UI.hint.hidden = true; store.set('hm_hinted', 1); } }
// What you can do right now, as one tap: pick a flower, water the nearest thirsty pot, plant an empty one.
function todo() {
  if (!UI.todo || !P.cs) return;
  const L = LVS[G.lv], a = P[meK()];
  // What can only be done today comes first: a drooping plant, then today's watering. A flower waits to be
  // picked however long it takes, and an empty pot can be planted any day.
  let bloom = -1, empty = -1;
  const thirsty = [], wilted = [];
  L.pots.forEach((_, i) => { const q = potInfo(i); if (q.bloom) { if (bloom < 0) bloom = i; } else if (q.thirsty) { thirsty.push(i); if (q.g.wilted) wilted.push(i); } else if (q.empty && empty < 0) empty = i; });
  const dist = (i) => { const [x, y] = L.pots[i]; return Math.abs(x - a.x) + (floorOfY(y) === Math.max(0, a.fi) ? 0 : 40); };
  const nearest = (list) => list.slice().sort((p, q) => dist(p) - dist(q))[0];
  let t, i = -1;
  if (wilted.length) { i = nearest(wilted); t = `🥀 有 ${wilted.length} 盆花蔫了 · 快去浇水`; }
  else if (thirsty.length) { i = nearest(thirsty); t = `💧 还有 ${thirsty.length} 盆花等你浇水 · 点这里`; }
  else if (bloom >= 0) { t = '🧺 花开了！点这里去收花'; i = bloom; }
  else if (empty >= 0) { t = '🌱 还有空花盆 · 点这里种一盆'; i = empty; }
  else t = '✅ 今天的花都照顾好了';
  // A new suggestion bounces three times to be noticed, then rests. It restarts by switching between two
  // identical animations — re-measuring the page to restart one cost a slow phone 35 ms while opening.
  if (UI.todo.textContent !== t) { UI.todo.textContent = t; UI.todo.dataset.n = UI.todo.dataset.n === '1' ? '0' : '1'; }
  UI.todo.dataset.todo = String(i);
  UI.todo.classList.toggle('hm-done', i < 0);
  UI.todo.hidden = false;
}
function mark(x, y) { if (!UI.actors) return; const m = document.createElement('div'); m.className = 'hm-abs hm-mark'; m.style.left = x + '%'; m.style.top = y + '%'; UI.actors.appendChild(m); setTimeout(() => m.remove(), 750); }
// A pot drawn 25px wide on a phone is a small target, so a tap a little beside it, or on the flower
// above it, still counts. Not more than that: in the Lv3 garden the pots stand 8% apart, and the lawn
// below them and the air above must still walk you there.
function nearPot(x, y) {
  const L = LVS[G.lv];
  let best = -1, bd = Infinity;
  L.pots.forEach(([px, py], i) => { const dx = Math.abs(x - px); if (dx < 4.6 && y > py - 15 && y < py + 3 && dx < bd) { bd = dx; best = i; } });
  return best;
}
const sceneXY = (e) => { const r = UI.scene.getBoundingClientRect(); return [(e.clientX - r.left) / (G.W / 100) + G.camX, (e.clientY - r.top - G.top) / G.H * 100]; };
function onScenePointer(e) {
  if (e.button > 0 || !G.open || G.arr) return;
  if (UI.acts && !UI.acts.hidden) { closeActs(); return; }
  if (e.target.closest('.hm-hint')) return;
  const potEl = e.target.closest('.hm-pot');
  if (potEl) { e.preventDefault(); return potAction(+potEl.dataset.i); }
  const avEl = e.target.closest('.hm-dz-item[data-av]');
  if (avEl) { e.preventDefault(); return avTap(avEl); }
  const door = e.target.closest('[data-door]');
  if (door) { e.preventDefault(); return doorTap(); }
  const [tx, ty] = sceneXY(e);
  let hit = nearPot(tx, ty);
  // a pot's tap zone is generous (beside it, the flower above it); a swing or a fountain standing IN FRONT of the pot is
  // drawn over that zone, and a tap on its picture is for it (the pot itself still answers a tap right on it, above)
  if (hit >= 0) {
    const py = LVS[G.lv].pots[hit][1], s = sofaSeatAt(tx, ty), u = useAt(tx, ty);
    const sp = s >= 0 ? dzPieces().find(p => p.id === G.seats[s].pc) : null;
    if ((sp && sp.y > py) || (u && !u.wall && u.y > py)) hit = -1;
  }
  if (hit >= 0) { e.preventDefault(); return potAction(hit); }
  const edge = e.target.closest('.hm-edge');
  // walk to the partner — to where they are going, if they are still on their way
  if (edge) { e.preventDefault(); const b = P[peerK()], t = b.path.length ? b.path[b.path.length - 1] : b; walkMe(t.x + (t.x > P[meK()].x ? -6 : 6), t.y, t.fi >= 0 ? t.fi : 0); return; }
  // the floor under the tap, at the depth of the tap (a tap on a wall or in the air: the back of that floor)
  if (metLive() && inAir(tx, ty)) { e.preventDefault(); wish('me'); return; }
  // a tap on the sofa sits you on it; anything else walks you to where you tapped — up to a piece of furniture, not onto it
  const seat = sofaSeatAt(tx, ty);
  if (seat >= 0) { e.preventDefault(); sitAt(seat); return; }
  const lamp = G.night ? lampAt(tx, ty) : null;
  if (lamp) { e.preventDefault(); const a = P[meK()], fi = floorOfY(lamp.y), [x, y] = nearFree(fi, lamp.x + (a.x < lamp.x ? -2.5 : 2.5), lamp.y + 2);
    if (a.fi === fi && Math.hypot(a.x - x, a.y - y) < 4) lightFlip(lamp.room); else walkMe(x, y, fi, { lamp: lamp.room }); return; }
  const bs = bedSpotAt(tx, ty);
  if (bs >= 0) { e.preventDefault(); if (bs === peerSeat() && !P[peerK()].awake) zMenu(bs); else sitAt(bs === peerSeat() ? mate(bs) : bs); return; }
  const use = useAt(tx, ty);
  if (use) { e.preventDefault(); useGo(use); return; }
  const fi = floorOfY(ty), [b0, f0] = band(fi);
  let [mx, my] = clampPos(tx, clamp(ty, b0, f0), fi);
  [mx, my] = nearFree(fi, mx, my);
  walkMe(mx, my, fi); mark(mx, my);
}
// v: which way the stick or the arrow keys point ({ x, y }, each -1, 0 or 1; y -1 is into the room, 1 out of it)
function startHold(v) {
  if (!v || (!v.x && !v.y)) return stopHold();
  const a = P[meK()];
  if (G.dance) stopDance(false);
  if (a.sit >= 0) { standUp(a); send('up', {}); }
  const was = G.hold;
  G.hold = v; a.hv = v; a.after = null; if (a.fi !== -1) a.path = []; G.lead = 'me';
  hideHint();
  if (!was || was.x !== v.x || was.y !== v.y) send('hold', { x: r1(a.x), y: r1(a.y), f: a.fi, dx: v.x, dy: v.y });
}
function stopHold() {
  if (!G.hold) return;   // (nothing held: leaving the app must not cut a walk short)
  G.hold = null;
  const a = P[meK()]; a.hv = null;
  send('stop', { x: r1(a.x), y: r1(a.y), f: a.fi });
}
/* ── the two of you together (2026-11-26: 「improve the interaction between both character with more real」) ──
   Next to each other, 💞 互动 opens four things to do: you walk up to your partner first (a hug is close, a high-five
   an arm's length), turn to face each other, and it plays on both phones — 抱抱 leans in with happy eyes and hearts,
   亲亲 leans further and makes the other blush, 击掌 raises a hand each with a 啪, 牵手 keeps you side by side: whoever
   walks leads, the other walks beside them, on both phones, until 放手 (or the stairs part you). */
const ACTS = {
  hug: { e: '🤗', n: '抱抱', say: '抱抱～', gap: 3.2 },
  kiss: { e: '😘', n: '亲亲', say: 'mua～', gap: 2.8 },
  five: { e: '✋', n: '击掌', say: '耶！', gap: 4.4 },
  hand: { e: '🤝', n: '牵手', say: '走吧～', gap: 3.6 },
  dance: { e: '💃', n: '跳舞', say: '一起跳～', gap: 4.2 },
};
const HAND_GAP = 3.6;
function interact(kind) {
  if (!Object.prototype.hasOwnProperty.call(ACTS, kind)) return;
  closeActs();
  if (kind === 'dance' && G.dance) { stopDance(true); return; }
  if (kind === 'dance' && !(G.mu && G.mu.on && muSource())) { say('先放一首歌，才能一起跳舞'); return; }
  if (kind === 'hand' && G.hand) { letGo(true); return; }
  if (!near()) { say(G.partner.on ? `走到 ${nameOf(peerK())} 身边才能${ACTS[kind].n}` : `${nameOf(peerK())} 不在家，等 TA 回来再${ACTS[kind].n}`); return; }
  const a = P[meK()], b = P[peerK()], side = a.x <= b.x ? -1 : 1;
  // walk up to them, on the side you are on, at their depth; it plays once you are there
  walkMe(b.x + side * ACTS[kind].gap, b.y, b.fi, { act: kind });
}
const hug = () => interact('hug');
// both phones play it the same way: face each other, then the thing itself
function playAct(kind, by) {
  const a = P.cs, b = P.yy, left = a.x <= b.x, who = P[by] || a, other = who === a ? b : a;
  // both stand for it, on both phones — each phone stands both up, so nothing needs saying. Sitting, the sofa's pose held a
  // partner down through a hug or a dance on one phone while the other phone had them standing (found 2026-11-30).
  standUp(a); standUp(b);
  if (G.dance) stopDance(false);
  for (const k of ['cs', 'yy']) {
    const p = P[k], toRight = (k === 'cs') === left;
    p.flip = !toRight; p.el.classList.toggle('hm-flip', p.flip);
    p.el.style.setProperty('--hm-lean', (toRight ? 1 : -1) * (kind === 'kiss' ? 17 : kind === 'hug' ? 12 : 0) + 'deg');
  }
  const mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - 15.5;
  const pose = (cls, ms) => { for (const p of [a, b]) { p.el.classList.add(cls, 'hm-happy'); clearTimeout(p['t_' + cls]); p['t_' + cls] = setTimeout(() => p.el.classList.remove(cls, 'hm-happy'), ms); } };
  bubble(who, ACTS[kind].say);
  if (kind === 'hug') { pose('hm-hug', 1700); hearts(mx, my, 4); }
  else if (kind === 'kiss') { pose('hm-kiss', 1500); other.el.classList.add('hm-blush'); setTimeout(() => other.el.classList.remove('hm-blush'), 2600); fx(mx, my + 2, '💋'); setTimeout(() => hearts(mx, my, 3), 450); }
  else if (kind === 'five') { pose('hm-five', 900); setTimeout(() => { fx(mx, my + 4, '✨'); bubble(other, '啪！'); }, 260); }
  else if (kind === 'hand') { G.hand = { order: left ? 'cs' : 'yy' }; for (const p of [a, b]) p.el.classList.add('hm-holding'); hearts(mx, my + 6, 1); actsButton(); }
  else if (kind === 'dance') startDance();
}
/* 💃 跳舞 is a state, like holding hands (2026-11-30: 「when i click dance, another characters no dance」): the two of you and
   the pet dance to the beat of what is playing until one of you walks, sits or taps 停下来, the music stops, or one of you
   leaves. Each of those already reaches both phones (a walk, a sit, the music, leaving), so each phone ends it the same way
   on its own; only 停下来 is said out loud ('dance'). It used to be six seconds of one pose, which a sitting partner sat out. */
function startDance() {
  G.dance = { at: Date.now() }; G.danceN = 0;
  for (const p of [P.cs, P.yy]) p.el.classList.add('hm-dance', 'hm-happy');
  if (pet && pet.el) pet.el.classList.add('hm-pdance');
  hearts((P.cs.x + P.yy.x) / 2, Math.min(P.cs.y, P.yy.y) - 15.5, 2);
  actsButton();
}
function stopDance(tell) {
  if (!G.dance) return;
  G.dance = null;
  for (const k of ['cs', 'yy']) if (P[k]) P[k].el.classList.remove('hm-dance', 'hm-happy');
  if (pet && pet.el) pet.el.classList.remove('hm-pdance');
  if (tell) send('dance', { on: 0 });
  actsButton();
}
// every so often a note rises from between the two of you (none under reduced motion)
function danceTick() {
  if (REDUCE || !G.dance || (G.danceN = (G.danceN || 0) + 1) % 5) return;
  const a = P.cs, b = P.yy, i = G.danceN / 5;
  fx((a.x + b.x) / 2 + (i % 2 ? 2.6 : -2.6), Math.min(a.y, b.y) - 13, i % 2 ? '♫' : '♪');
}
function letGo(tell) {
  if (!G.hand) return;
  G.hand = null;
  for (const k of ['cs', 'yy']) if (P[k]) { P[k].el.classList.remove('hm-holding'); P[k].tow = null; }
  if (UI.hheart) UI.hheart.hidden = true;
  if (tell) send('hand', { on: 0 });
  actsButton();
}
// a little line over someone's head
function bubble(p, text) {
  if (!UI.actors || !p) return;
  const e = document.createElement('div'); e.className = 'hm-say'; e.textContent = text;
  const s = depthS(p.y, p.fi < 0 ? 0 : p.fi);
  e.style.left = (p.x + (p.sx || 0)) + '%'; e.style.top = (p.y + (p.sy || 0) - 15.5 * s) + '%';
  UI.actors.appendChild(e); setTimeout(() => e.remove(), 2200);
}
function hearts(x, y, n) {
  if (REDUCE || !UI.actors) { fx(x, y, '💞'); return; }
  for (let k = 0; k < n; k++) {
    const e = document.createElement('div'); e.className = 'hm-heart'; e.textContent = k % 3 === 1 ? '💕' : '💗';
    e.style.left = (x + (k - (n - 1) / 2) * 1.6) + '%'; e.style.top = y + '%'; e.style.animationDelay = (k * 140) + 'ms';
    UI.actors.appendChild(e); setTimeout(() => e.remove(), 1700 + k * 140);
  }
}
function wave() {
  const a = P[meK()];
  fx(a.x, a.y - 17, '👋'); handWave(a);
  send('wave', {});
}
function handWave(p) { p.el.classList.add('hm-waving'); clearTimeout(p.tw); p.tw = setTimeout(() => p.el.classList.remove('hm-waving'), 1500); }
// the 💞 button: there when you are next to each other (and while you hold hands, to let go)
function actsButton() {
  if (!UI.hug) return;
  const on = near() || !!G.hand || !!G.dance;
  UI.hug.disabled = UI.hug.hidden = !on;
  if (!on) closeActs();
  if (UI.acts) { const b = UI.acts.querySelector('[data-act="hand"]'); if (b) b.innerHTML = G.hand ? '<i>👐</i><span>放手</span>' : '<i>🤝</i><span>牵手</span>'; }
  if (UI.acts) { const d = UI.acts.querySelector('[data-act="dance"]'); if (d) { d.hidden = !G.dance && !(G.mu && G.mu.on && muSource()); d.innerHTML = G.dance ? '<i>🧍</i><span>停下来</span>' : '<i>💃</i><span>跳舞</span>'; } }   // dancing needs a song; dancing, it stops you
}
function openActs() { if (!UI.acts) return; if (!UI.acts.hidden) return closeActs(); actsButton(); UI.acts.hidden = false; UI.hug.setAttribute('aria-expanded', 'true'); const f = UI.acts.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
function closeActs() { if (UI.acts && !UI.acts.hidden) { UI.acts.hidden = true; if (UI.hug) UI.hug.setAttribute('aria-expanded', 'false'); } }

/* ── 🔊 音箱 · 💻 电脑 · 🎹 小钢琴 (2026-11-30: 「in the house can buy speaker and computer, speaker to come out with sound,
   then the computer can display video or music」, and 「小钢琴也能弹」) ──
   The house has one sound: a song playing from the 小音箱 (or, with no speaker out, the 电脑's own little speaker), and
   whatever someone plays on the 小钢琴. It is heard from where it stands: near it is loud, a wall muffles it, a floor more,
   the garden is faint, and it comes from your left or right (Web Audio — iOS ignores <audio>.volume, so nothing here sets
   it). Both phones play the same song from the same second: what is playing is a song and the moment it started
   (`G.mu`, on the live channel as `mu`), and each phone works out where in it to be; a song that ends moves to the next on
   both phones by the same rule, with nothing sent. Nobody home, nothing playing: the last one out takes the music along.
   The app's own ♫ waits while the house plays (API.song), as it does for a game. */
const AV_KINDS = { speaker: 1, computer: 1, piano: 1 };
const avKind = (id) => { const m = /^hm_d_(speaker|computer|piano)(?:_\d)?$/.exec(id || ''); return m ? m[1] : ''; };
// the app's own songs (durations as the browsers decode them, so both phones move to the next one together)
const SONG_FILES = [
  { id: 'f_rhw', n: 'Right Here Waiting', sub: '钢琴版', src: 'Right Here Waiting (Piano Version).mp3', d: 163.51 },
  { id: 'f_aty', n: 'A Thousand Years', sub: '钢琴版', src: 'A Thousand Years (Piano).mp3', d: 265.87 },
  { id: 'f_hbd', n: '生日快乐', sub: '八音盒', src: 'happy-birthday-musicbox.m4a', d: 56.47 },
  { id: 'f_poc', n: 'Pochacco 小曲', sub: '', src: 'no-copyright-music-pochacco-lulu.mp3', d: 70.79 },
];
/* The music box: tunes old enough to be nobody's (each a few hundred years old), played by the phone itself — no
   recording, nothing to download. NOTE:BEATS, R a rest; `bass` keeps time with the tune and loops with it. */
const TUNES = [
  { id: 't_star', n: '小星星', bpm: 100, mel: 'C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2 G5:1 G5:1 F5:1 F5:1 E5:1 E5:1 D5:2 G5:1 G5:1 F5:1 F5:1 E5:1 E5:1 D5:2 C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2',
    bass: 'C4:2 C4:2 F4:2 C4:2 F4:2 C4:2 G3:2 C4:2 C4:2 F4:2 C4:2 G3:2 C4:2 F4:2 C4:2 G3:2 C4:2 C4:2 F4:2 C4:2 F4:2 C4:2 G3:2 C4:2' },
  { id: 't_joy', n: '欢乐颂', bpm: 112, mel: 'E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 C5:1 C5:1 D5:1 E5:1 E5:1.5 D5:.5 D5:2 E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 C5:1 C5:1 D5:1 E5:1 D5:1.5 C5:.5 C5:2 D5:1 D5:1 E5:1 C5:1 D5:1 E5:.5 F5:.5 E5:1 C5:1 D5:1 E5:.5 F5:.5 E5:1 D5:1 C5:1 D5:1 G4:2 E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 C5:1 C5:1 D5:1 E5:1 D5:1.5 C5:.5 C5:2',
    bass: 'C4:2 C4:2 G3:2 G3:2 C4:2 C4:2 G3:2 G3:2 C4:2 C4:2 G3:2 G3:2 C4:2 C4:2 G3:2 C4:2 G3:4 G3:2 C4:2 G3:2 C4:2 G3:4 C4:2 C4:2 G3:2 G3:2 C4:2 C4:2 G3:2 C4:2' },
  { id: 't_elise', n: '致爱丽丝', bpm: 330, mel: 'E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:2 R:1 C4:1 E4:1 A4:1 B4:2 R:1 E4:1 G#4:1 B4:1 C5:2 R:1 E4:1 E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:2 R:1 C4:1 E4:1 A4:1 B4:2 R:1 E4:1 C5:1 B4:1 A4:2 R:4',
    bass: 'R:2 R:6 A3:6 E3:6 A3:6 R:6 A3:6 E3:6 A3:6' },
  { id: 't_green', n: '绿袖子', bpm: 116, mel: 'A4:1 C5:2 D5:1 E5:1.5 F5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:2 A4:1 C5:2 D5:1 E5:1.5 F5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:3 R:3 G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:3 G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:3 A4:2',
    bass: 'R:1 A3:3 C4:3 G3:3 E3:3 A3:3 A3:3 E3:3 E3:3 A3:3 C4:3 G3:3 E3:3 A3:3 E3:3 A3:3 A3:3 C4:3 C4:3 G3:3 E3:3 A3:3 A3:3 E3:3 E3:3 C4:3 C4:3 G3:3 E3:3 A3:3 E3:3 A3:3 A3:2' },
  { id: 't_canon', n: '卡农', bpm: 64, mel: 'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2 D5:1 F#5:1 A5:1 G5:1 F#5:1 D5:1 F#5:1 E5:1 D5:1 B4:1 D5:1 A5:1 G5:1 B5:1 A5:1 G5:1',
    bass: 'D4:2 A3:2 B3:2 F#3:2 G3:2 D3:2 G3:2 A3:2 D4:2 A3:2 B3:2 F#3:2 G3:2 D3:2 G3:2 A3:2 D4:2 A3:2 B3:2 F#3:2 G3:2 D3:2 G3:2 A3:2' },
  { id: 't_auld', n: '友谊地久天长', bpm: 88, mel: 'G4:1 C5:1.5 C5:.5 C5:1 E5:1 D5:1.5 C5:.5 D5:1 E5:1 C5:1.5 C5:.5 E5:1 G5:1 A5:3 A5:1 G5:1.5 E5:.5 E5:1 C5:1 D5:1.5 C5:.5 D5:1 E5:1 C5:1.5 A4:.5 A4:1 G4:1 C5:3',
    bass: 'R:1 C4:4 G3:4 C4:4 F3:4 C4:4 G3:4 F3:2 G3:2 C4:3' },
  { id: 't_bells', n: '铃儿响叮当', bpm: 120, fest: 'xmas', mel: 'E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4 F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 E5:1 D5:1 D5:1 E5:1 D5:2 G5:2 E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4 F5:1 F5:1 F5:1 F5:1 F5:1 E5:1 E5:1 E5:.5 E5:.5 G5:1 G5:1 F5:1 D5:1 C5:4',
    bass: 'C4:4 C4:4 C4:4 C4:4 F3:4 C4:4 G3:4 G3:4 C4:4 C4:4 C4:4 C4:4 F3:4 C4:4 G3:4 C4:4' },
];
const NOTE_I = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = (s) => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); return m ? 12 * (+m[3] + 1) + NOTE_I[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) : null; };
// a voice as [start, midi | null, length] in seconds, and its whole length
function voiceOf(str, bpm) {
  const sec = 60 / bpm, out = []; let t = 0;
  for (const tok of str.trim().split(/\s+/)) { const [n, b] = tok.split(':'); const d = +b * sec; out.push([t, n === 'R' ? null : midiOf(n), d]); t += d; }
  return { notes: out.filter(q => q[1] != null), len: t };
}
const tuneCache = new Map();
function tuneOf(id) {
  if (tuneCache.has(id)) return tuneCache.get(id);
  const t = TUNES.find(q => q.id === id); if (!t) return null;
  const mel = voiceOf(t.mel, t.bpm), bass = voiceOf(t.bass, t.bpm), reps = Math.max(1, Math.min(3, Math.ceil(55 / mel.len)));
  const r = { ...t, mel, bass, loop: mel.len, d: +(mel.len * reps).toFixed(2), sub: '八音盒' };
  tuneCache.set(id, r); return r;
}
// every song, in the order both phones play it: the app's songs, yours, then the music box (a festival's tune only in its
// days) — with 我们的歌单 on top, one checklist both phones share (the home save's `pl`): a song left unticked is hidden and
// never played; a name of your own replaces its title everywhere (`n0` keeps the original).
const SONG_ID = /^[ftu]_[A-Za-z0-9_-]{1,48}$/, PL_NAME = 40;
function songsAll() {
  const up = (G.songs || []).map(s => ({ id: 'u_' + s.id, n: s.title, sub: `${nameOf(KEY[s.char] || 'cs')} 加的`, up: s, d: +s.duration || 0 })).filter(s => s.d > 0);
  const tunes = TUNES.filter(t => !t.fest || (G.fests && G.fests.has(t.fest))).map(t => tuneOf(t.id));
  const pl = (G.view && G.view.pl) || { off: [], n: {} }, off = new Set(pl.off || []), names = pl.n || {};
  return [...SONG_FILES, ...up, ...tunes].map(s => ({ ...s, n0: s.n, n: names[s.id] || s.n, off: off.has(s.id) }));
}
const songList = () => songsAll().filter(s => !s.off);
const songById = (id) => songsAll().find(s => s.id === id) || null;   // a song unticked while it plays still finishes
// what plays after a song: the next one, the same one, or one the shuffle picks — from the song and when it started, so
// both phones pick the same one without asking each other
function songAfter(id, mode, at) {
  const A = songsAll(), L = A.filter(s => !s.off), i = L.findIndex(s => s.id === id);
  if (!L.length) return null;
  if (mode === 'one' && i >= 0) return L[i];
  if (mode === 'shuf' && L.length > 1) { const r = skyRng('mu:' + at)(); let j = Math.floor(r * (L.length - (i >= 0 ? 1 : 0))); if (j >= i && i >= 0) j++; return L[j]; }
  if (i >= 0) return L[(i + 1) % L.length];
  // taken off the list while it played: the next ticked one after where it stood
  const k = A.findIndex(s => s.id === id);
  for (let j = 1; j <= A.length; j++) { const q = A[(k + j + A.length) % A.length]; if (!q.off) return q; }
  return L[0];
}
// where the song is now: walking forward from the one that started, one song after another, as both phones do
function muNow(now = Date.now()) {
  const m = G.mu; if (!m || !m.id) return null;
  if (!m.on) { const s = songById(m.id); return s ? { s, pos: Math.max(0, m.pos || 0), at: m.at } : null; }
  let s = songById(m.id), at = m.at, n = 0;
  if (!s) return null;
  while (s.d > 0 && now - at >= s.d * 1000 && n < 500) { at += s.d * 1000; s = songAfter(s.id, m.mode, at) || s; n++; }
  return { s, pos: (now - at) / 1000, at };
}

/* the sound graph: one <audio> for files (through Web Audio), the music box and the piano into the same chain */
const AU = { ctx: null, el: null, src: null, bus: null, vol: null, lp: null, pan: null, master: null, key: null, unlocked: false, url: '', synth: null, timer: 0, held: false };
// 50 ms of silence that unlocks the <audio> on the first tap. It must hold samples: an empty WAV is fine in Chrome but
// Safari can't decode it (MEDIA_ERR_DECODE), and the failed unlock left every iPhone and iPad deaf to whatever no tap of
// its own started — a song the partner picked, the next song — while the screen said it was playing (reported 2026-12-01)
const SILENT = 'data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
// iOS plays Web Audio as ambient sound, which its silent mode mutes (the music box and the piano are Web Audio): while
// the house's music plays or the piano is open, ask for media playback, as the app's own ♫ gets; back to normal after
function auSession() { try { const s = navigator.audioSession, want = AU.held || G.keysOn ? 'playback' : 'auto'; if (s && s.type !== want) s.type = want; } catch (e) {} }
// a context that is not running gets a nudge: suspended (no tap yet) or, on an iPhone or iPad, interrupted (the screen
// locked, a call, Siri) — it used to wake only from suspended, so after the iPad slept the house played to nobody
function auWake() { try { if (AU.ctx && AU.ctx.state !== 'running' && AU.ctx.state !== 'closed') { const r = AU.ctx.resume(); if (r && r.catch) r.catch(() => {}); } } catch (e) {} }
function auInit() {
  if (AU.ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  try {
    const c = AU.ctx = new AC();
    AU.el = new Audio(); AU.el.preload = 'auto'; AU.el.crossOrigin = 'anonymous'; AU.el.playsInline = true; AU.el.setAttribute('playsinline', '');
    AU.src = c.createMediaElementSource(AU.el);
    AU.bus = c.createGain(); AU.vol = c.createGain(); AU.lp = c.createBiquadFilter(); AU.lp.type = 'lowpass'; AU.lp.frequency.value = 20000;
    AU.master = c.createGain(); AU.master.gain.value = store.get('hm_mute', 0) ? 0 : 1;
    AU.key = c.createGain();   // the piano, which stands somewhere else: its own place
    AU.keyLp = c.createBiquadFilter(); AU.keyLp.type = 'lowpass'; AU.keyLp.frequency.value = 20000;
    AU.src.connect(AU.bus); AU.bus.connect(AU.vol).connect(AU.lp);
    if (c.createStereoPanner) { AU.pan = c.createStereoPanner(); AU.keyPan = c.createStereoPanner(); AU.lp.connect(AU.pan).connect(AU.master); AU.key.connect(AU.keyLp).connect(AU.keyPan).connect(AU.master); }
    else { AU.lp.connect(AU.master); AU.key.connect(AU.keyLp).connect(AU.master); }
    AU.master.connect(c.destination);
    AU.el.addEventListener('ended', () => { AU.ended = AU.url; if (G.open) later(muApply, 60); });
    return true;
  } catch (e) { AU.ctx = null; return false; }
}
// sound on a phone needs a tap: the first one in the house starts the sound and lets the <audio> play from then on
function auUnlock() {
  if (!auInit()) return;
  auWake();
  if (AU.unlocked) return;
  AU.unlocked = true;
  // only a refusal means "still locked": a song replacing the clip mid-play rejects it too (AbortError), and is not one
  try { if (!AU.url) { const el = AU.el; el.src = SILENT; const p = el.play(); if (p && p.then) p.then(() => { if (!AU.url) el.pause(); }, (e) => { if (e && e.name === 'NotAllowedError') AU.unlocked = false; }); } } catch (e) { AU.unlocked = false; }
  later(muApply, 30);
}
// what the house sounds like from where you stand (the speaker, or the computer, or the piano at x, y on floor f)
function hearFrom(src, me) {
  if (!src || !me) return { g: 0, lp: 20000, pan: 0, why: '' };
  const L = LVS[G.lv], fi = me.fi < 0 ? 0 : me.fi, inRoom = (x, f) => L.rooms.find(r => r.f === f && x >= r.x0 && x < r.x1) || null;
  const out = me.x < Math.min(...L.rooms.map(r => r.x0)), mine = out ? null : inRoom(me.x, fi), theirs = inRoom(src.x, src.f);
  const other = !!(mine && theirs && mine.id !== theirs.id), floors = !out && fi !== src.f;
  const dist = Math.hypot(me.x - src.x, (me.y - src.y) * 1.6) + (floors ? 18 : 0);
  let g = clamp(1.08 - dist / 90, .15, 1), lp = 20000;
  if (out) { g *= .42; lp = 650; } else if (floors) { g *= .6; lp = 950; } else if (other) { g *= .72; lp = 1500; }
  return { g, lp, pan: clamp((src.x - me.x) / 35, -.8, .8), why: out ? 'out' : floors ? 'floor' : other ? 'wall' : 'room' };
}
// where the music comes from: the speaker if it is out, else the computer (quieter: its own little speaker)
// (asked several times a second — where the sound comes from — so it looks only at the speaker, the computer and the piano,
// not at every piece in the house)
function avPiece(kind) {
  const deco = (G.view && G.view.deco) || {};
  for (const id in deco) {
    if (avKind(id) !== kind || !owns(id)) continue;
    const def = dzDef(id); if (!def || !dzOut(def)) continue;
    const [x, y] = dzClamp(def, deco[id][0], deco[id][1]);
    return { x, y, f: floorOfY(y), id };
  }
  return null;
}
function muSource() { const s = avPiece('speaker'); if (s) return { ...s, k: 'speaker', g: 1 }; const c = avPiece('computer'); return c ? { ...c, k: 'computer', g: .55 } : null; }
let auLast = '';
function auPlace(force) {
  if (!AU.ctx || !G.open) return;
  const me = P[meK()]; if (!me) return;
  const src = muSource(), key = `${me.x.toFixed(1)}|${me.y.toFixed(1)}|${me.fi}|${src ? src.x + ',' + src.y : '-'}`;
  if (!force && key === auLast) return; auLast = key;
  const t = AU.ctx.currentTime, h = hearFrom(src, me);
  AU.vol.gain.setTargetAtTime(h.g * (src ? src.g : 0) * .95, t, .08); AU.lp.frequency.setTargetAtTime(h.lp, t, .08); if (AU.pan) AU.pan.pan.setTargetAtTime(h.pan, t, .08);
  G.auHear = h;
  const pi = avPiece('piano');
  if (pi) { const k = hearFrom(pi, me); AU.key.gain.setTargetAtTime(k.g * .9, t, .05); AU.keyLp.frequency.setTargetAtTime(k.lp, t, .05); if (AU.keyPan) AU.keyPan.pan.setTargetAtTime(k.pan, t, .05); }
}
// one plucked note: the music box is a sine with a few bright overtones that rings and dies away; the piano is rounder
function pluck(m, t, vol, len, kind, dest) {
  const c = AU.ctx, g = c.createGain(), f = 440 * Math.pow(2, (m - 69) / 12);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (kind === 'piano' ? .008 : .005)); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  g.connect(dest);
  const parts = kind === 'piano' ? [[1, 1, 'triangle'], [2, .35, 'sine'], [3, .12, 'sine'], [4.01, .05, 'sine']] : [[1, 1, 'sine'], [2, .28, 'sine'], [3.01, .09, 'sine'], [4.2, .03, 'sine']];
  for (const [mul, a, type] of parts) { const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = f * mul; og.gain.value = a; o.connect(og).connect(g); o.start(t); o.stop(t + len + .05); }
}
// the music box, from a point in its song: notes scheduled a moment ahead on the audio clock (no drift), only while on
function synthStart(tune, pos) {
  synthStop();
  const c = AU.ctx, lp = tune.loop, into = ((pos % lp) + lp) % lp;
  const S = AU.synth = { tune, base: c.currentTime - into, idx: [0, 0], voices: [tune.mel.notes, tune.bass.notes] };
  S.voices.forEach((v, k) => { let i = 0; while (i < v.length && v[i][0] < into - .01) i++; S.idx[k] = i; });
  const tick = () => {
    if (AU.synth !== S) return;
    const ahead = c.currentTime + .3;
    for (let guard = 0; guard < 64; guard++) {
      let best = -1, bt = Infinity;
      S.voices.forEach((v, k) => { if (S.idx[k] < v.length) { const at = S.base + v[S.idx[k]][0]; if (at < bt) { bt = at; best = k; } } });
      if (best < 0) { S.base += lp; S.idx = [0, 0]; continue; }
      if (bt > ahead) break;
      const n = S.voices[best][S.idx[best]++];
      if (bt >= c.currentTime - .02) pluck(n[1], Math.max(bt, c.currentTime), best ? .1 : .2, best ? 2.2 : Math.min(1.8, .6 + n[2] * 2), 'box', AU.bus);
    }
  };
  tick(); AU.timer = setInterval(tick, 60);
}
function synthStop() { clearInterval(AU.timer); AU.timer = 0; AU.synth = null; }
// The app's own song (♫) waits while the house makes a sound of its own: the house's music, or a video you are watching
// (asked 2026-11-30: 「auto close the main sound from the page」). One set of reasons: the two used to share one flag, so
// the music stopping for a video handed the app's song back while the video played — exactly what was reported.
const QUIET = new Set();
function quiet(why, on) {
  const was = QUIET.size > 0;
  if (on) QUIET.add(why); else QUIET.delete(why);
  const now = QUIET.size > 0;
  if (now !== was) { try { if (API.song) { if (now) API.song.hold(); else API.song.free(); } } catch (e) {} }
}
function quietAll() { if (!QUIET.size) return; QUIET.clear(); try { if (API.song) API.song.free(); } catch (e) {} }
// what each phone does every quarter second: be where the song is (the right song, at the right second), quietly fix drift
function muApply() {
  if (!G.open) return;
  const now = muNow(), audible = !!(now && G.mu.on && muSource());
  if (audible && !AU.held) { AU.held = true; quiet('mu', true); auSession(); }
  if (!audible && AU.held) { AU.held = false; quiet('mu', false); auSession(); }
  if (G.dance && !audible) stopDance(false);   // the song stopped: so does the dancing
  if (!AU.ctx || !AU.unlocked) { avPaint(); return; }
  if (!audible) { if (!AU.el.paused) AU.el.pause(); synthStop(); avPaint(); return; }
  const s = now.s;
  if (s.mel) {   // the music box
    if (!AU.el.paused) AU.el.pause();
    const cur = AU.synth ? (((AU.ctx.currentTime - AU.synth.base) % s.loop) + s.loop) % s.loop : 0, want = ((now.pos % s.loop) + s.loop) % s.loop, off = Math.abs(cur - want);
    if (!AU.synth || AU.synth.tune.id !== s.id || Math.min(off, s.loop - off) > .35) synthStart(s, now.pos);
  } else {
    synthStop();
    const url = s.src ? encodeURI(s.src) : (s.up && G.songUrl[s.up.id]) || '';
    if (!url) { if (s.up) songFetch(s.up); avPaint(); return; }
    const el = AU.el;
    if (AU.url !== url) { AU.url = url; AU.ended = ''; el.src = url; el.load(); el.addEventListener('loadedmetadata', () => { if (AU.url === url) { const n2 = muNow(); if (n2 && n2.s.id === s.id) { try { el.currentTime = Math.min(n2.pos, s.d - .05); } catch (e) {} } el.play().catch(() => {}); } }, { once: true }); avPaint(); return; }
    if (now.pos >= s.d - .05 || AU.ended === url) { avPaint(); return; }   // its end: wait for the next song, never start it over
    if (el.readyState >= 1 && Math.abs(el.currentTime - now.pos) > .45) { try { el.currentTime = now.pos; } catch (e) {} }
    if (el.paused) el.play().catch(() => {});
  }
  avPaint();
}
// the house's music, changed here: tell the partner, then be it here too. rev orders changes; a tie goes to CS.
function muSet(next, quiet) {
  G.mu = { ...next, rev: (G.mu.rev || 0) + 1, by: CHAR[meK()] };
  if (!quiet) send('mu', { mu: G.mu });
  muApply(); avScreenRender();
}
function muHeard(m) {
  const x = m && m.mu;
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || x.id.length > 40 || !Number.isFinite(x.at) || !Number.isInteger(x.rev)) return;
  const mode = ['list', 'one', 'shuf'].includes(x.mode) ? x.mode : 'list';
  const mine = G.mu.rev || 0;
  if (x.rev < mine || (x.rev === mine && G.me === 'cs' && x.by !== 'char1')) return;
  const was = G.mu.on;
  G.mu = { id: x.id, at: x.at, on: !!x.on, pos: Number.isFinite(x.pos) ? x.pos : 0, mode, rev: x.rev, by: x.by === 'char2' ? 'char2' : 'char1' };
  if (x.on && !was) { const s = songById(x.id); say(`🎵 ${nameOf(peerK())} 放了「${s ? s.n : '一首歌'}」`); if (!AU.unlocked) avNudge(); }
  muApply(); avScreenRender();
}
function muPlay(id) {
  const s = songById(id); if (!s) return;
  auUnlock();
  if (!muSource()) { say('先在 🎨 布置 里把小音箱或电脑摆出来'); return; }
  if (G.tv && G.tv.on) tvSet({ ...G.tv, on: false, t: tvTime() });
  muSet({ id, at: Date.now(), on: true, pos: 0, mode: G.mu.mode || 'list' });
}
function muToggle() {
  auUnlock();
  const n = muNow();
  if (!n) { const L = songList(); if (L.length) muPlay(L[0].id); return; }
  if (G.mu.on) muSet({ ...G.mu, id: n.s.id, at: n.at, on: false, pos: n.pos });
  else { if (!muSource()) { say('先在 🎨 布置 里把小音箱或电脑摆出来'); return; } muSet({ ...G.mu, id: n.s.id, at: Date.now() - n.pos * 1000, on: true }); }
}
function muSkip(dir) {
  const n = muNow(), L = songList(); if (!L.length) return;
  const i = n ? L.findIndex(s => s.id === n.s.id) : -1, s = dir < 0 ? L[i < 0 ? L.length - 1 : (i - 1 + L.length) % L.length] : (n ? songAfter(n.s.id, G.mu.mode === 'one' ? 'list' : G.mu.mode, Date.now()) : L[0]);
  muPlay(s.id);
}
function muMode() { const order = ['list', 'shuf', 'one'], m = order[(order.indexOf(G.mu.mode || 'list') + 1) % 3], n = muNow(); muSet({ ...G.mu, mode: m, ...(n ? { id: n.s.id, at: n.at } : {}) }); say(m === 'shuf' ? '🔀 随机播放' : m === 'one' ? '🔂 单曲循环' : '🔁 按顺序放'); }
function muStopLocal() { synthStop(); if (AU.el) { try { AU.el.pause(); } catch (e) {} } if (AU.held) { AU.held = false; quiet('mu', false); } auSession(); }
function muMute() {
  const m = store.get('hm_mute', 0) ? 0 : 1; store.set('hm_mute', m);
  if (AU.ctx) AU.master.gain.setTargetAtTime(m ? 0 : 1, AU.ctx.currentTime, .05);
  say(m ? '🔇 这部手机先不出声（TA 那边照常）' : '🔊 有声音了'); avPaint();
}
// a song started on the partner's phone before this one had a tap: say so, and the next tap anywhere starts the sound
function avNudge() { if (UI.avNow) UI.avNow.classList.add('hm-av-tap'); }

/* the room: the speaker lights up and pulses, notes rise from it, the computer's screen shows what is on, the pet sways */
const SCR = {
  off: '<rect x="24" y="15" width="52" height="32" rx="3" fill="#2E3448"/><path d="M30 15L44 15L30 33Z" fill="#fff" opacity=".07"/>',
  saver: '<rect x="24" y="15" width="52" height="32" rx="3" fill="url(#hmavsv)"/><path transform="translate(50 28) scale(2.1)" d="M0 4.6C-2.6 2.7-4.6 1-3.5-.9c.9-1.4 2.9-1.2 3.5.3.6-1.5 2.6-1.7 3.5-.3C4.6 1 2.6 2.7 0 4.6z" fill="#FF6F9F"/><circle cx="32" cy="21" r="1.2" fill="#fff"/><circle cx="68" cy="23" r="1" fill="#fff"/><circle cx="62" cy="40" r="1.1" fill="#fff"/><circle cx="35" cy="39" r=".9" fill="#fff"/>',
  music: '<rect x="24" y="15" width="52" height="32" rx="3" fill="#3C2F5C"/><rect x="28" y="19" width="17" height="17" rx="2.5" fill="#FF9EC0"/><circle cx="36.5" cy="27.5" r="6.2" fill="#2E2A3C"/><circle cx="36.5" cy="27.5" r="2.2" fill="#FFE27A"/><g class="hm-av-bars">' + [[49, 9], [53, 15], [57, 6], [61, 12], [65, 17], [69, 8]].map(([x, h], i) => `<rect x="${x}" y="${36 - h}" width="2.6" height="${h}" rx="1" fill="#8FE3FF" style="--i:${i}"/>`).join('') + '</g><rect x="28" y="40.5" width="44" height="2" rx="1" fill="#5D4E85"/><rect x="28" y="40.5" width="18" height="2" rx="1" fill="#FF8FB3"/>',
  video: '<rect x="24" y="15" width="52" height="32" rx="3" fill="#24324A"/><path d="M24 40Q40 30 52 37T76 33V47H24Z" fill="#2F4A5E"/><circle cx="50" cy="29" r="7" fill="#fff" opacity=".9"/><path d="M47.6 25.4V32.6L53.6 29Z" fill="#E0508F"/>',
};
function avPaint() {
  if (!UI.props || !G.open) return;
  const on = !!(G.mu && G.mu.on && muNow()), src = muSource(), s = on ? muNow().s : null, beat = s && s.bpm ? 60 / s.bpm : .55;
  UI.root.style.setProperty('--hm-beat', beat.toFixed(3) + 's');
  for (const el of UI.props.querySelectorAll('.hm-dz-item[data-av]')) {
    const k = el.dataset.av, live = on && src && src.id === el.dataset.dz;
    el.classList.toggle('hm-av-on', !!live);
    if (k === 'computer') {
      // a video playing comes first; a paused one waits on the screen behind the slideshow and the music
      const tvOn = tvLive() && G.tv.on, tvPaused = tvLive() && !G.tv.on;
      const want = tvOn ? 'video' : G.avShow && G.avShow.on ? 'photo' : on ? 'music' : tvPaused ? 'vpause' : 'saver', g = el.querySelector('.hm-av-scr');
      const key = want + (want === 'photo' ? G.avShow.i : '') + (want === 'video' || want === 'vpause' ? G.tv.v + (G.yt ? 'y' : '') : '');
      if (g && g.dataset.k !== key) {
        g.dataset.k = key;
        if (want === 'photo') { const ph = (G.avPhotos || [])[G.avShow.i]; g.innerHTML = ph ? `<rect x="24" y="15" width="52" height="32" rx="3" fill="#fff"/><image href="${esc(ph.image)}" x="25.5" y="16.5" width="49" height="29" preserveAspectRatio="xMidYMid slice"/>` : SCR.saver; }
        else if (want === 'video' || want === 'vpause') g.innerHTML = tvScreen(want === 'video');
        else g.innerHTML = SCR[want];
      }
    }
  }
  if (pet && pet.el) pet.el.classList.toggle('hm-groove', on && !!src && !REDUCE);
  const pc = !!avPiece('computer');
  if (G.avOpen && !pc) avScreenClose();   // the computer was put away: so is its screen
  if (!pc && G.yt) ytDrop();               // …and the video it was showing
  if (UI.avNow) {
    UI.avNow.hidden = !on && !(G.tv && G.tv.on && !G.avOpen && pc && !G.yt);   // (watching here: the small window says it)
    UI.avNow.classList.toggle('hm-av-nopc', !pc);
    if (!UI.avNow.hidden) {
      if (G.avTop) UI.avNow.style.top = (!G.avTop[2] && UI.todo && !UI.todo.hidden ? G.avTop[1] : G.avTop[0]) + 'px';
      const tvOn = G.tv && G.tv.on && !on;
      UI.avNow.querySelector('.hm-av-t').textContent = tvOn ? `📺 ${G.tv.by === CHAR[meK()] ? '你' : nameOf(peerK())}在放「${G.tv.n || '一个视频'}」· 一起看` : `🎵 ${s.n}${s.sub ? ' · ' + s.sub : ''}`;
      UI.avNow.querySelector('[data-a="av-mute"]').textContent = store.get('hm_mute', 0) ? '🔇' : '🔊';
      const pp = UI.avNow.querySelector('[data-a="av-pp"]'); pp.hidden = tvOn; pp.textContent = on ? '⏸' : '▶'; pp.setAttribute('aria-label', on ? '暂停' : '放');
      UI.avNow.classList.toggle('hm-av-tv', !!tvOn);
    }
  }
  actsButton();
}
// The room's computer while a video is on (asked 2026-11-30 with a picture of it: 「for the monitor can move also while the
// video is playing」). YouTube's player can't play in something 80 px wide — it asks for 200 × 200 — so the screen shows the
// video's own frames that YouTube publishes as pictures (its cover and three moments from it), one after another with a slow
// zoom, a little red dot while it plays, and how far along it is when this phone has the player. Paused: still, with ⏸.
function tvScreen(playing) {
  const v = encodeURIComponent(G.tv.v), many = playing && tvFrames(G.tv.v), run = many && !REDUCE ? ' hm-av-run' : '';
  const frames = (many ? ['mqdefault', 'mq1', 'mq2', 'mq3'] : ['mqdefault']).map((f, i) => `<image class="hm-av-fr" style="--i:${i}" href="https://i.ytimg.com/vi/${v}/${f}.jpg" x="24" y="15" width="52" height="32" preserveAspectRatio="xMidYMid slice"/>`).join('');
  return `<defs><clipPath id="hmavclip"><rect x="24" y="15" width="52" height="32" rx="3"/></clipPath></defs><rect x="24" y="15" width="52" height="32" rx="3" fill="#24324A"/>`
    + `<g clip-path="url(#hmavclip)" class="hm-av-reel${run}">${frames}</g>`   // (not hm-av-vid: that is the big screen's video space, §1.1)
    + (playing ? '<circle class="hm-av-live" cx="28.6" cy="19.4" r="1.7" fill="#FF4D6D"/>' : '<rect x="24" y="15" width="52" height="32" rx="3" fill="rgba(20,16,40,.35)"/><rect x="45.6" y="25" width="3" height="11" rx="1.2" fill="#fff"/><rect x="51.4" y="25" width="3" height="11" rx="1.2" fill="#fff"/>')
    + (G.yt ? `<rect x="24" y="45" width="52" height="2" fill="rgba(0,0,0,.35)"/><rect class="hm-av-prog" x="24" y="45" width="52" height="2" fill="#FF4D6D"/>` : '');
}
// does YouTube have the three moments for this video? A live stream doesn't, and its stand-in is a little grey picture
// (120 wide, where a moment is 320): asked once a video, and the screen is drawn again when the answer is yes
function tvFrames(v) {
  G.tvFr = G.tvFr || {};
  if (Object.prototype.hasOwnProperty.call(G.tvFr, v)) return G.tvFr[v];
  G.tvFr[v] = false;
  const im = new Image();
  im.onload = () => { if (im.naturalWidth < 300) return; G.tvFr[v] = true; const g = UI.props && UI.props.querySelector('.hm-dz-item[data-av="computer"] .hm-av-scr'); if (g) g.dataset.k = ''; avPaint(); };
  im.src = `https://i.ytimg.com/vi/${encodeURIComponent(v)}/mq1.jpg`;
  return false;
}
// how far along the video is, on the room's computer (only this phone's player knows how long the video is)
function tvProg() {
  const el = UI.props && UI.props.querySelector('.hm-av-prog'); if (!el || !G.yt || !G.ytReady) return;
  let d = 0; try { d = G.yt.getDuration ? G.yt.getDuration() : 0; } catch (e) {}
  if (d > 0) el.style.setProperty('--p', Math.max(0, Math.min(1, tvTime() / d)).toFixed(4));
}
// notes rising from the speaker while it plays (one every two beats; none under reduced motion)
function avNotes() {
  if (REDUCE || !G.open || !UI.props) return;
  const el = UI.props.querySelector('.hm-dz-item.hm-av-on[data-av="speaker"]'); if (!el) return;
  const n = document.createElement('i'); n.className = 'hm-av-note'; n.textContent = Math.random() < .5 ? '♪' : '♫';
  n.style.left = (20 + Math.random() * 50) + '%'; n.style.color = ['#FF8FB3', '#8FE3FF', '#FFE27A', '#B9A7F2'][Math.floor(Math.random() * 4)];
  el.appendChild(n); setTimeout(() => n.remove(), 2300);
}
// every quarter second while the house is open: where the song is, where you are, the clock on the screen
function avTick() {
  if (!G.open) return;
  if (G.mu && G.mu.on) {
    const n = muNow();
    // a song that ended moves on: CS (or whoever is home alone) says so, the other phone already did the same sum
    if (n && G.mu.id !== n.s.id && (G.me === 'cs' || !G.partner.on)) { G.mu = { ...G.mu, id: n.s.id, at: n.at, rev: (G.mu.rev || 0) + 1, by: CHAR[meK()] }; send('mu', { mu: G.mu }); }
    muApply();
    if ((G.avBeat = (G.avBeat || 0) + 1) % 5 === 0) avNotes();
  }
  auPlace();
  if (G.yt) { tvSync(); tvProg(); }
  if (G.dance) danceTick();
  avScreenTick();
}

/* the computer's big screen: 🎵 音乐 · 🖼️ 相册 · 🎬 小电影 · 📺 一起看. Open by walking up to the computer and tapping it;
   ✕ / Esc closes it and the music goes on. Every list item is a button, every value from a person goes through esc(). */
const AV_TABS = [['music', '🎵 音乐'], ['photo', '🖼️ 相册'], ['film', '🎬 小电影'], ['watch', '📺 一起看']];
const fmtT = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function avScreenOpen(tab) {
  if (!UI.avMon) return;
  // the screen is the computer's: with no computer out there is no screen (the bar under the menus still runs the
  // speaker's music). Reported 2026-11-30: the bar opened 一起看 in a house that had only a speaker.
  if (!avPiece('computer')) { say(owns('hm_d_computer') ? '先在 🎨 布置 里把 💻 小电脑摆出来，才有屏幕' : '在 🏠 房子 › 屋里 买一台 💻 小电脑，就能换歌、看相册、看小电影、一起看'); return; }
  auUnlock();
  G.avOpen = true; G.avTab = tab || G.avTab || 'music';
  UI.avMon.hidden = false; UI.root.classList.add('hm-av-open');
  closeSheet(); closeActs(); keysClose();
  if (G.avTab === 'photo') phLoad().then(() => avScreenRender());
  if (G.avTab === 'film') filmsLoad();
  avScreenRender(true);
  tvFollow();
  const f = UI.avMon.querySelector('.hm-av-tab.on'); if (f) f.focus({ preventScroll: true });
}
function avScreenClose() {
  if (!G.avOpen) return;
  plRenSave(true); G.avEdit = false; if (UI.avSay) UI.avSay.hidden = true;
  G.avOpen = false; if (UI.avMon) UI.avMon.hidden = true; UI.root.classList.remove('hm-av-open');
  tvPlace();   // a video goes on in its small window, never where nobody can see it (YouTube asks for that too)
  avPaint();
}
// 🎵 我们的歌单's checklist and names
function plTick(k) {
  const s = songById(k); if (!s) return;
  if (!s.off && songList().length <= 1) { say('歌单里至少要留一首'); return; }
  // what plays now stays where it is: the walk from the song that started is redone on the new list, so start it from here
  const n = muNow(); if (n && G.mu.on && n.s.id !== G.mu.id) muSet({ ...G.mu, id: n.s.id, at: n.at });
  act({ t: 'songoff', k, off: !s.off });
  avScreenRender();
}
function plGroup(g) {
  const A = songsAll(), grp = A.filter(s => (g === 'box') === !!s.mel), turnOff = grp.every(s => !s.off);
  if (turnOff && A.filter(s => !s.off && !grp.includes(s)).length === 0) { say('歌单里至少要留一首：先给另一组打个勾'); return; }
  const ks = grp.filter(s => s.off !== turnOff).map(s => s.id); if (!ks.length) return;
  const n = muNow(); if (n && G.mu.on && n.s.id !== G.mu.id) muSet({ ...G.mu, id: n.s.id, at: n.at });
  act({ t: 'songoff', ks, off: turnOff });
  avScreenRender();
}
// save a rename in progress (quiet: only if it changed — leaving the field by another button keeps what was typed)
function plRenSave(quiet) {
  const k = G.avRen; if (!k) return;
  const i = UI.avPane && UI.avPane.querySelector('[data-r2="rename"]'), s = songById(k);
  const v = String(i ? i.value : G.avRenV || '').trim().slice(0, PL_NAME);
  G.avRen = null; G.avRenV = null;
  if (s && v && v !== s.n) { act({ t: 'songname', k, n: v === s.n0 ? '' : v }); if (!quiet) say(`✏️ 改好了 · 现在叫「${v}」`); }
  if (!quiet) avScreenRender();
}
// a partner's change to the list: redraw the music screen, but never under a name being typed
function plRender() {
  if (G.avOpen && G.avTab === 'music' && !G.avRen) avScreenRender();
  avPaint();
}
function avScreenRender(force) {
  if (!UI.avMon || !G.avOpen) return;
  const tab = G.avTab;
  { const i = UI.avPane && UI.avPane.querySelector('[data-r2="rename"]'); if (i && G.avRen) G.avRenV = i.value; }
  if (force || UI.avMon.dataset.tab !== tab) {
    UI.avMon.dataset.tab = tab;
    UI.avTabs.innerHTML = AV_TABS.map(([k, n]) => `<button type="button" role="tab" class="hm-av-tab${k === tab ? ' on' : ''}" aria-selected="${k === tab}" data-avtab="${k}">${n}</button>`).join('');
  }
  UI.avPane.innerHTML = tab === 'music' ? musicHtml() : tab === 'photo' ? photoHtml() : tab === 'film' ? filmHtml() : watchHtml();
  if (tab === 'watch') ytMount();
  tvPlace();
  avScreenTick();
}
// the bits that move every quarter second: the clock and the bar on the music screen, the photo that is up
function avScreenTick() {
  if (!G.avOpen || !UI.avPane) return;
  if (G.avTab === 'music') {
    const n = muNow(), bar = UI.avPane.querySelector('.hm-av-bar i'), t = UI.avPane.querySelector('.hm-av-pos');
    if (n && bar) { bar.style.width = (100 * Math.min(1, n.pos / (n.s.d || 1))).toFixed(1) + '%'; if (t) t.textContent = fmtT(n.pos); }
    const cur = UI.avPane.dataset.song || '', id = n ? n.s.id + (G.mu.on ? '1' : '0') : '';
    if (cur !== id && !G.avRen) { UI.avPane.dataset.song = id; UI.avPane.innerHTML = musicHtml(); }
  }
  if (G.avTab === 'photo') { const i = phIndex(); if (UI.avPane.dataset.ph !== String(i)) { UI.avPane.innerHTML = photoHtml(); } }
}

/* 🎵 */
function musicHtml() {
  const n = muNow(), cur = n ? n.s : null, on = !!(G.mu && G.mu.on), src = muSource(), mode = G.mu.mode || 'list', ed = !!G.avEdit;
  const row = (s, i) => {
    const mine = s.up && s.up.char === CHAR[meK()], playing = cur && cur.id === s.id;
    if (ed && G.avRen === s.id) return `<form class="hm-av-ren" onsubmit="return false"><input type="text" data-r2="rename" maxlength="${PL_NAME}" value="${esc(G.avRenV != null ? G.avRenV : s.n)}" aria-label="给「${esc(s.n0)}」改个名字" enterkeyhint="done"><button type="button" data-a="av-rensave" class="hm-av-go">好</button><button type="button" data-a="av-renno">取消</button>${s.n !== s.n0 ? `<button type="button" data-a="av-renreset" class="hm-av-ren0">用原名「${esc(s.n0)}」</button>` : ''}</form>`;
    if (ed) return `<div class="hm-av-row hm-av-er${s.off ? ' off' : ''}"><button type="button" data-chk="${esc(s.id)}" role="checkbox" aria-checked="${!s.off}"><span class="hm-av-ck" aria-hidden="true">${s.off ? '' : '✓'}</span><span class="hm-av-nm"><b>${esc(s.n)}</b>${s.n !== s.n0 || s.sub ? `<small>${esc(s.n !== s.n0 ? '原名 ' + s.n0 : s.sub)}</small>` : ''}</span><small class="hm-av-d">${fmtT(s.d)}</small></button><button type="button" class="hm-av-del" data-ren="${esc(s.id)}" aria-label="给「${esc(s.n)}」改名字">✏️</button>${mine ? `<button type="button" class="hm-av-del" data-del="${esc(s.up.id)}" aria-label="删掉${esc(s.n)}">🗑</button>` : ''}</div>`;
    return `<div class="hm-av-row${playing ? ' on' : ''}"><button type="button" data-song="${esc(s.id)}" aria-pressed="${!!playing}"><span class="hm-av-i">${playing && on ? '🔊' : i}</span><b>${esc(s.n)}</b><small>${esc(s.sub || '')}</small><small class="hm-av-d">${fmtT(s.d)}</small></button></div>`;
  };
  const A = songsAll(), L = ed ? A : A.filter(s => !s.off), ours = L.filter(s => !s.mel), box = L.filter(s => s.mel), hidden = A.length - A.filter(s => !s.off).length;
  const canAdd = !!(API.songs && API.songs.ok && API.songs.ok());
  const all = (g, k) => g.length ? `<button type="button" class="hm-av-all" data-all="${k}">${g.every(s => !s.off) ? '全部取消' : '全部打勾'}</button>` : '';
  if (ed) return `<div class="hm-av-h hm-av-edh"><span>编辑歌单 · ${A.length - hidden} / ${A.length} 首打了勾</span><button type="button" class="hm-av-add" data-a="av-edit">完成</button></div>
    <p class="hm-av-note2">点一首打勾或取消：打了勾的才会放。✏️ 改名字。你们两个人看到的是同一张歌单。</p>
    ${G.avUp ? upHtml() : ''}
    <div class="hm-av-h"><span>我们的歌</span><span class="hm-av-hb">${all(ours, 'ours')}${canAdd ? '<button type="button" class="hm-av-add" data-a="av-add">＋ 加一首</button>' : ''}</span></div><div class="hm-av-list">${ours.map((s, i) => row(s, i + 1)).join('')}</div>
    <div class="hm-av-h"><span>八音盒 · 手机自己弹的老曲子</span>${all(box, 'box')}</div>
    <div class="hm-av-list">${box.map((s, i) => row(s, ours.length + i + 1)).join('')}</div>`;
  return `<div class="hm-av-now2"><div class="hm-av-cover" aria-hidden="true">${VINYL}</div><div class="hm-av-tt"><b>${cur ? esc(cur.n) : '还没放歌'}</b><small>${cur ? esc(cur.sub || '') : '点下面的歌开始放'}</small>
    <div class="hm-av-bar"><i></i></div><div class="hm-av-times"><span class="hm-av-pos">${fmtT(n ? n.pos : 0)}</span><span>${fmtT(cur ? cur.d : 0)}</span></div></div></div>
    <div class="hm-av-ctl"><button type="button" data-a="av-prev" aria-label="上一首">⏮</button><button type="button" class="big" data-a="av-pp" aria-label="${on ? '暂停' : '放'}">${on ? '⏸' : '▶'}</button><button type="button" data-a="av-next" aria-label="下一首">⏭</button><button type="button" data-a="av-mode" aria-label="播放方式">${mode === 'shuf' ? '🔀' : mode === 'one' ? '🔂' : '🔁'}</button><button type="button" data-a="av-mute" aria-label="这部手机静音">${store.get('hm_mute', 0) ? '🔇' : '🔊'}</button></div>
    <div class="hm-av-chips"><span class="hm-av-chip">${src ? (src.k === 'speaker' ? '🔊 从小音箱放出来' : '💻 电脑自己的小喇叭 · 摆一个小音箱更好听') : '先在 🎨 布置 里把小音箱或电脑摆出来'}</span>${G.partner.on ? `<span class="hm-av-chip p">💞 ${esc(nameOf(peerK()))} 也在家 · 听到的是同一秒</span>` : ''}</div>
    <div class="hm-av-h"><span>我们的歌单 · ${L.length} 首</span><span class="hm-av-hb"><button type="button" class="hm-av-add hm-av-ed" data-a="av-edit">✏️ 编辑歌单</button>${canAdd ? '<button type="button" class="hm-av-add" data-a="av-add">＋ 加一首</button>' : ''}</span></div>
    ${G.avUp ? upHtml() : ''}
    ${ours.length ? `<div class="hm-av-list">${ours.map((s, i) => row(s, i + 1)).join('')}</div>` : ''}
    ${box.length ? `<div class="hm-av-h"><span>八音盒 · 手机自己弹的老曲子</span></div><div class="hm-av-list">${box.map((s, i) => row(s, ours.length + i + 1)).join('')}</div>` : ''}
    <p class="hm-av-note2">${hidden ? `还有 ${hidden} 首没打勾，在 ✏️ 编辑歌单 里。` : ''}想加一首老曲子？告诉 Claude 曲名就好。</p>`;
}
const VINYL = '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#FF9EC0"/><circle cx="32" cy="32" r="23" fill="#2E2A3C"/><circle cx="32" cy="32" r="16" fill="none" stroke="#4A4560" stroke-width="1"/><circle cx="32" cy="32" r="8.5" fill="#FFE27A"/><path d="M32 36.2c-2.4-1.8-4.2-3.3-3.2-5 .8-1.3 2.6-1.1 3.2.3.6-1.4 2.4-1.6 3.2-.3 1 1.7-.8 3.2-3.2 5z" fill="#FF6F9F"/></svg>';

/* ＋ 加一首: a file from the phone or the laptop, into the couple's own private storage (API.songs), on both phones */
const UP_MAX = 10 * 1024 * 1024, UP_N = 20;
function upHtml() {
  const u = G.avUp;
  if (u.busy) return `<div class="hm-av-upf"><b>正在上传「${esc(u.title)}」…</b><small>${u.pct ? u.pct + '%' : ''} 别关掉家</small></div>`;
  return `<form class="hm-av-upf" data-a="av-upform" onsubmit="return false"><label><span>歌名</span><input type="text" maxlength="40" value="${esc(u.title)}" data-r2="uptitle" aria-label="歌名"></label>
    <small>${fmtT(u.d)} · ${(u.file.size / 1048576).toFixed(1)} MB</small>${u.err ? `<b class="hm-av-uperr" role="alert">${esc(u.err)}</b>` : ''}<div class="hm-av-upb"><button type="button" data-a="av-upgo" class="hm-av-go">上传</button><button type="button" data-a="av-upno">取消</button></div></form>`;
}
function upPick() {
  if (!(API.songs && API.songs.ok && API.songs.ok())) return;
  if ((G.songs || []).length >= UP_N) { say(`歌单里最多放 ${UP_N} 首自己的歌，先删掉一首`); return; }
  // the input stays in the page (inside the house: game-cover hides the body's) while the picker is open — an iPhone or
  // iPad can let a file input that is in no page go before its change arrives
  UI.root.querySelectorAll('.hm-av-pick').forEach(e => e.remove());
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*,.mp3,.m4a,.aac,.wav'; inp.className = 'hm-av-pick'; inp.hidden = true;
  UI.root.appendChild(inp);
  inp.onchange = () => {
    const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
    if (f.size > UP_MAX) { say('这首太大了：一首歌要在 10 MB 以内'); return; }
    upLength(f).then((d) => { G.avUp = { file: f, d: Math.round(d * 100) / 100, title: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || '我们的歌' }; avScreenRender(); },
      () => say('这个文件放不了，换一个 mp3 / m4a 试试'));
  };
  inp.click();
}
// how long a picked song is: from an <audio>'s metadata, or — if that never comes (an iPad may hold back loading what no
// tap started) — by decoding it through Web Audio
function upLength(f) {
  return new Promise((res, rej) => {
    const a = new Audio(), url = URL.createObjectURL(f); let done = false, t = 0;
    const end = (d) => { if (done) return; done = true; clearTimeout(t); URL.revokeObjectURL(url); a.removeAttribute('src'); if (Number.isFinite(d) && d >= 1) res(d); else rej(); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => end(a.duration); a.onerror = () => end(NaN);
    t = setTimeout(() => { if (!auInit() || !f.arrayBuffer) return end(NaN); f.arrayBuffer().then(b => AU.ctx.decodeAudioData(b)).then(buf => end(buf.duration), () => end(NaN)); }, 4000);
    a.src = url; try { a.load(); } catch (e) {}
  });
}
async function upGo() {
  const u = G.avUp; if (!u || u.busy) return;
  const t = UI.avPane.querySelector('[data-r2="uptitle"]'), title = (t ? t.value : u.title).trim().slice(0, 40) || '我们的歌';
  u.title = title; u.busy = true; u.err = ''; avScreenRender();
  try {
    await API.songs.add(u.file, title, u.d, (p) => { u.pct = p; const b = UI.avPane && UI.avPane.querySelector('.hm-av-upf small'); if (b) b.textContent = p + '% 别关掉家'; });
    G.avUp = null; await songsLoad(); send('songs', {}); say(`🎵 「${title}」加好了，${G.partner.on ? nameOf(peerK()) + '那边也有了' : '两个人的歌单里都有'}`);
  } catch (e) { u.busy = false; u.err = /full/.test(e && e.message) ? `歌单里最多放 ${UP_N} 首自己的歌` : /big/.test(e && e.message) ? '这首太大了：一首歌要在 10 MB 以内' : /SN 404/.test(e && e.message) ? '上传自己的歌还没开通，开通以后就能传了' : '没传上去，网络好像不太好，再试一次'; }
  avScreenRender();
}
async function upDel(id) {
  const s = (G.songs || []).find(q => q.id === id); if (!s) return;
  if (G.avDel !== id) { G.avDel = id; say(`再点一次 🗑 就删掉「${s.title}」`); later(() => { if (G.avDel === id) G.avDel = null; }, 4000); return; }
  G.avDel = null;
  try { await API.songs.remove(id); } catch (e) { say('没删掉，等会儿再试'); return; }
  if (G.mu.id === 'u_' + id) muSet({ ...G.mu, on: false, pos: 0 });
  await songsLoad(); send('songs', {}); avScreenRender();
}
async function songsLoad() {
  const s = API.songs, ask = s && (s.maybe ? s.maybe() : s.ok && s.ok());
  if (!ask) { G.songs = []; return; }
  try { G.songs = (await s.list()) || []; } catch (e) { G.songs = G.songs || []; }
  if (G.avOpen) avScreenRender();
}
// a song of yours is downloaded once on each phone (API.songs keeps it), then played from the phone itself
async function songFetch(up) {
  if (!up || G.songUrl[up.id] || G.songGet[up.id]) return;
  G.songGet[up.id] = true;
  try { const b = await API.songs.blob(up.id); if (b) G.songUrl[up.id] = URL.createObjectURL(b); } catch (e) {}
  G.songGet[up.id] = false;
  if (G.open) muApply();
}

/* 🖼️ your photos from 我们的时光, one every five seconds, the same one on both phones (shared like the music: `ph`) */
const PH_MS = 5000;
async function phLoad() { if (G.avPhotos) return G.avPhotos; try { G.avPhotos = (await API.photos()) || []; } catch (e) { G.avPhotos = []; } return G.avPhotos; }
function phIndex() { const s = G.avShow, n = (G.avPhotos || []).length; if (!s || !n) return 0; if (!s.on) return ((s.i % n) + n) % n; return (((s.i + Math.floor((Date.now() - s.at) / PH_MS)) % n) + n) % n; }
function phSet(next) { G.avShow = { ...next, rev: ((G.avShow && G.avShow.rev) || 0) + 1, by: CHAR[meK()] }; send('ph', { show: G.avShow }); avPaint(); if (G.avOpen) avScreenRender(); }
function phHeard(m) {
  const x = m && m.show; if (!x || !Number.isInteger(x.i) || !Number.isFinite(x.at) || !Number.isInteger(x.rev)) return;
  const mine = (G.avShow && G.avShow.rev) || 0; if (x.rev < mine || (x.rev === mine && G.me === 'cs')) return;
  G.avShow = { on: !!x.on, i: x.i, at: x.at, rev: x.rev, by: x.by };
  phLoad().then(() => { avPaint(); if (G.avOpen) avScreenRender(); });
}
function photoHtml() {
  const L = G.avPhotos;
  if (!L) return '<p class="hm-av-empty">正在拿照片…</p>';
  if (!L.length) return '<p class="hm-av-empty">「我们的时光」里还没有照片。放几张进去，这里就能一张一张放给你们看。</p>';
  const i = phIndex(), ph = L[i], on = !!(G.avShow && G.avShow.on), n = muNow();
  UI.avPane && (UI.avPane.dataset.ph = String(i));
  return `<div class="hm-av-photo"><img src="${esc(ph.image)}" alt="${esc(ph.caption || '我们的照片')}" onerror="this.closest('.hm-av-photo').classList.add('hm-av-dead')"><span>照片暂时打不开</span></div>
    <div class="hm-av-cap">${esc(ph.date || '')}${ph.caption ? ' · ' + esc(ph.caption) : ''} · 第 ${i + 1} 张 / 共 ${L.length} 张</div>
    <div class="hm-av-ctl"><button type="button" data-a="ph-prev" aria-label="上一张">⏮</button><button type="button" class="big" data-a="ph-pp" aria-label="${on ? '停' : '放'}">${on ? '⏸' : '▶'}</button><button type="button" data-a="ph-next" aria-label="下一张">⏭</button></div>
    <div class="hm-av-chips">${n && G.mu.on ? `<span class="hm-av-chip">🎵 配乐：${esc(n.s.n)}</span>` : '<span class="hm-av-chip">🎵 想要配乐，在「音乐」里放一首</span>'}${G.partner.on ? `<span class="hm-av-chip p">👀 ${esc(nameOf(peerK()))} 那边是同一张</span>` : ''}<span class="hm-av-chip">💻 屋里的小电脑也在放</span></div>`;
}

/* 🎬 the films you have opened before: the latest 周年 film and your 生日 surprises; the ones still to come stay locked */
async function filmsLoad() { try { G.avFilms = (await API.films()) || []; } catch (e) { G.avFilms = []; } if (G.avOpen && G.avTab === 'film') avScreenRender(); }
function filmHtml() {
  const L = G.avFilms;
  if (!L) return '<p class="hm-av-empty">正在找小电影…</p>';
  if (!L.length) return '<p class="hm-av-empty">还没有小电影。周年和生日那天打开过的，以后都能在这里重看。</p>';
  return L.map(f => `<div class="hm-av-film"><span class="ic" aria-hidden="true">${f.k === 'anniv' ? '🎞️' : '🎂'}</span><div><b>${esc(f.n)}</b><small>${esc(f.sub || '')}</small></div>${f.ok ? `<button type="button" class="hm-av-go" data-film="${esc(f.k)}|${esc(f.id || '')}">▶ 重看</button>` : `<span class="hm-av-lock">🔒 ${esc(f.lock || '到了那天')}</span>`}</div>`).join('');
}
async function filmPlay(k, id) {
  muStopLocal(); if (G.yt) tvStopHere(); G.filmOn = true;
  let ok = false; try { ok = await API.playFilm(k, id); } catch (e) {}
  if (!ok) { G.filmOn = false; say('暂时打不开，等会儿再试'); muApply(); return; }
  // back to the house's music once the film is closed
  const wait = () => { if (!G.open) return; if (API.filmOpen && API.filmOpen()) { later(wait, 600); return; } G.filmOn = false; muApply(); };
  later(wait, 1500);
}

/* 📺 一起看: a YouTube link, both phones on the same second. YouTube's own player (youtube-nocookie), never hidden, at
   least 200 px each way; what travels is the video, the second, and whether it is playing (`tv`), and reactions (`rx`). */
const RX = ['❤️', '😂', '😮', '😭', '👏'];
function ytId(s) {
  s = String(s || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(/^https?:/i.test(s) ? s : 'https://' + s), h = u.hostname.replace(/^(www|m|music)\./, '');
    let id = '';
    if (h === 'youtu.be') id = u.pathname.slice(1, 12);
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') { id = (u.searchParams.get('v') || '').slice(0, 11); if (!id) { const m = /\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/.exec(u.pathname); if (m) id = m[1]; } }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
  } catch (e) { return ''; }
}
const tvTime = () => (G.tv ? (G.tv.on ? G.tv.t + (Date.now() - G.tv.at) / 1000 : G.tv.t) : 0);
function watchHtml() {
  const tv = tvLive() ? G.tv : null, list = (G.view.tv || []).slice().reverse();
  return `<form class="hm-av-url" data-a="tv-form" onsubmit="return false"><input type="url" inputmode="url" placeholder="贴一个 YouTube 链接…" aria-label="YouTube 链接" data-r2="tvurl"><button type="button" class="hm-av-go" data-a="tv-go">放</button></form>
    <div class="hm-av-vid">${tv && tv.v ? '' : '<p class="hm-av-empty">贴一个链接，两个人一起看。一边暂停两边都停，一边拖进度两边都跳过去。关上电脑，视频在小窗里接着放。</p>'}</div>
    ${tv && tv.v ? `<div class="hm-av-rx">${RX.map(e => `<button type="button" data-rx="${e}" aria-label="发一个 ${e}">${e}</button>`).join('')}<div class="hm-av-rxfly" aria-hidden="true"></div></div>` : ''}
    <div class="hm-av-chips">${G.partner.on ? `<span class="hm-av-chip p">💞 ${esc(nameOf(peerK()))} ${G.tvPeer ? '也在看' : '在家 · 放了 TA 就能一起看'}</span>` : `<span class="hm-av-chip">${esc(nameOf(peerK()))} 回家以后，放的是同一个画面</span>`}</div>
    ${list.length ? `<div class="hm-av-h"><span>我们的片单</span></div><div class="hm-av-list">${list.map(q => `<div class="hm-av-row${tv && tv.v === q.v ? ' on' : ''}"><button type="button" data-tv="${esc(q.v)}"><span class="hm-av-i">▶</span><b>${esc(q.n || q.v)}</b><small>${esc(nameOf(KEY[q.by] || 'cs'))} 加的</small></button><button type="button" class="hm-av-del" data-tvdel="${esc(q.v)}" aria-label="从片单里拿掉">✕</button></div>`).join('')}</div>` : ''}`;
}
function ytLoad() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (G.ytP) return G.ytP;
  G.ytP = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { try { if (prev) prev(); } catch (e) {} res(); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { G.ytP = null; rej(new Error('yt')); };
    document.head.appendChild(s);
    setTimeout(() => { if (!(window.YT && window.YT.Player)) { G.ytP = null; rej(new Error('yt-timeout')); } }, 15000);
  });
  return G.ytP;
}
// YouTube's player goes in a box of its own once and stays there while you watch: over the screen on 📺, closed it is the
// small window (tvPlace). It is never moved in the page — an iframe that is moved is reloaded, and a reloaded player on an
// iPhone may not start again without a tap.
function ytMount() {
  if (G.yt || G.ytMounting || !tvLive() || !UI.tvBox) return;
  G.ytMounting = true;
  ytLoad().then(() => {
    G.ytMounting = false;
    if (G.yt || !G.open || !tvLive() || !avPiece('computer')) return;
    UI.tvBox.innerHTML = '<div></div>';
    G.yt = new window.YT.Player(UI.tvBox.firstChild, {
      host: 'https://www.youtube-nocookie.com', videoId: G.tv.v, width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1, start: Math.floor(tvTime()) },
      events: { onReady: () => { G.ytReady = true; tvSync(true); }, onStateChange: (e) => ytState(e.data) },
    });
    quiet('tv', true);   // the app's own song waits while you watch
    tvPlace();
  }, () => { G.ytMounting = false; say('YouTube 打不开，网络好像不太好'); });
}
function ytDrop() {
  if (G.yt) { try { G.yt.destroy(); } catch (e) {} }
  G.yt = null; G.ytReady = false; G.ytLast = null;
  if (UI.tvBox) UI.tvBox.innerHTML = '';
  quiet('tv', false);
  tvPlace();
}
// the player told us something: if it was the person here (not us following the partner), everyone follows them
function ytState(s) {
  if (!G.yt || !G.tv || performance.now() < (G.tvMute || 0)) return;
  let t = 0; try { t = G.yt.getCurrentTime(); } catch (e) {}
  if (s === 1) { ytTitle(); if (!G.tv.on || Math.abs(t - tvTime()) > 1.5) { G.ytLast = { t, at: performance.now() }; tvSet({ ...G.tv, on: true, t, at: Date.now() }); } }
  else if (s === 2 && G.tv.on) tvSet({ ...G.tv, on: false, t, at: Date.now() });
  else if (s === 0 && G.tv.on) tvSet({ ...G.tv, on: false, t, at: Date.now() });
}
function ytTitle() {
  let n = ''; try { n = (G.yt.getVideoData() || {}).title || ''; } catch (e) {}
  n = String(n).slice(0, 60);
  if (n && G.tv.n !== n) { G.tv = { ...G.tv, n }; send('tv', { tv: G.tv }); tvTitle(); }
  const has = (G.view.tv || []).some(q => q.v === G.tv.v);
  if (!has) act({ t: 'tvadd', v: G.tv.v, n: n || G.tv.v, at: Date.now() });
  else if (n && (G.view.tv || []).some(q => q.v === G.tv.v && q.n !== n)) act({ t: 'tvadd', v: G.tv.v, n, at: Date.now() });
}
// follow the shared state: the right video, the right second (within 1.5 s), playing or not
function tvSync(force) {
  if (!G.yt || !G.ytReady || !G.tv) return;
  const want = tvTime(), now = performance.now();
  try {
    const vd = (G.yt.getVideoData && G.yt.getVideoData()) || {};
    if (vd.video_id && vd.video_id !== G.tv.v) { G.tvMute = now + 1500; G.ytLast = null; G.yt.loadVideoById({ videoId: G.tv.v, startSeconds: want }); if (!G.tv.on) G.yt.pauseVideo(); return; }
    const st = G.yt.getPlayerState(), t = G.yt.getCurrentTime();
    // a skip on this phone's own player — its bar, a double tap, the arrow keys (reported 2026-12-01: 「the video cant
    // skip」): this ran every quarter second and pulled the video straight back to the shared second, so a skip lasted a
    // moment. A jump the player can't have made by playing (ahead of where it could be, or back) is the person here, and
    // both phones go there instead. Not right after a jump of our own (G.tvMute), and nothing to compare with until then.
    const L = G.ytLast;
    if (!force && L && now >= (G.tvMute || 0) && Number.isFinite(t)) {
      let rate = 1; try { rate = (G.yt.getPlaybackRate && G.yt.getPlaybackRate()) || 1; } catch (e) {}
      if (t > L.t + (now - L.at) / 1000 * rate + 1.5 || t < L.t - 1.5) {
        G.ytLast = { t, at: now };
        tvSet({ ...G.tv, t, at: Date.now() });
        return;
      }
    }
    if (force || Math.abs(t - want) > 1.5) { G.tvMute = now + 1200; G.yt.seekTo(want, true); }
    if (G.tv.on && st !== 1 && st !== 3) { G.tvMute = now + 1200; G.yt.playVideo(); }
    if (!G.tv.on && st === 1) { G.tvMute = now + 1200; G.yt.pauseVideo(); }
    G.ytLast = now < (G.tvMute || 0) ? null : { t, at: now };
  } catch (e) {}
}
function tvSet(next, quiet) {
  G.tv = { v: next.v, n: next.n || '', t: Math.max(0, +next.t || 0), at: next.at || Date.now(), on: !!next.on, rev: ((G.tv && G.tv.rev) || 0) + 1, by: CHAR[meK()] };
  if (!quiet) send('tv', { tv: G.tv });
  if (G.tv.on && G.mu && G.mu.on) { const n = muNow(); if (n) muSet({ ...G.mu, id: n.s.id, at: n.at, on: false, pos: n.pos }); }   // the video's sound, not the music
  tvSync(); avPaint(); tvTitle();
}
function tvHeard(m) {
  const x = m && m.tv;
  if (!x || typeof x !== 'object' || !/^[A-Za-z0-9_-]{11}$/.test(x.v || '') || !Number.isFinite(x.t) || !Number.isFinite(x.at) || !Number.isInteger(x.rev)) return;
  const mine = (G.tv && G.tv.rev) || 0;
  if (x.rev < mine || (x.rev === mine && G.me === 'cs' && x.by !== 'char1')) return;
  const was = G.tv && G.tv.on && G.tv.v === x.v;
  G.tv = { v: x.v, n: String(x.n || '').slice(0, 60), t: Math.max(0, x.t), at: x.at, on: !!x.on && !x.gone, rev: x.rev, by: x.by === 'char2' ? 'char2' : 'char1', ...(x.gone ? { gone: 1 } : {}) };
  G.tvPeer = true;
  if (G.tv.gone) { ytDrop(); if (G.avOpen && G.avTab === 'watch') avScreenRender(); avPaint(); return; }   // taken off on their phone
  if (x.on && !was && !G.yt && !(G.avOpen && G.avTab === 'watch')) say(`📺 ${nameOf(peerK())} 在放「${G.tv.n || '一个视频'}」· 点上面一起看`);
  if (G.yt) tvSync(); else if (G.avOpen && G.avTab === 'watch') avScreenRender();
  tvTitle(); avPaint();
}
// the video that is on, taken off (✕ on it in 我们的片单, asked 2026-11-30: 「need to remove the link when dw to see ady」): it
// stops on both phones and isn't on any more — before, it played on and its next 「playing」 put it back in the list
function tvOff() {
  if (!G.tv) return;
  G.tv = { v: G.tv.v, n: G.tv.n || '', t: 0, at: Date.now(), on: false, gone: 1, rev: (G.tv.rev || 0) + 1, by: CHAR[meK()] };
  send('tv', { tv: G.tv });
  ytDrop(); avPaint();
}
const tvLive = () => !!(G.tv && G.tv.v && !G.tv.gone);
function tvGo(v) {
  const id = ytId(v);
  if (!id) { say('这不是 YouTube 的链接：复制视频的分享链接再贴进来'); return; }
  tvSet({ v: id, n: '', t: 0, at: Date.now(), on: true });   // a player that is up loads it (tvSync); none yet: the screen makes one
  avScreenRender();
}
/* The small window (asked 2026-11-30: 「can this display on the screen while this still running after close the pop up」):
   close the computer's screen and the video goes on in a window over the house — its title, ⤢ back to the big screen, ✕ to
   stop watching — in the corner you dragged it to last (each phone its own). YouTube asks for a player at least 200 × 200
   with nothing in front of it: the window is never smaller, sits above everything in the house but the big screen, and keeps
   clear of the buttons at the top and the bottom. On 📺 一起看 the same box sits exactly over the screen's video space
   (hm-tv-dock), clipped where the screen's list scrolls it away, as any page clips a video it scrolls. */
const TV_MIN = 200, TV_BAR = 34, TV_PX = 6, TV_PB = 12;   // the bar, and the frame round the player (thicker at the foot, where its grips are)
// the frame's share of the window's width and height: the sides and the foot, or (bar at the side) the left, the top and the foot
const tvPad = (side) => (side ? { x: TV_PX, y: TV_PX + TV_PB } : { x: TV_PX * 2, y: TV_PB });
const tvSideOf = (A) => A.y1 - A.y0 < TV_BAR + TV_MIN + TV_PB + 4;
function tvTitle() { if (!UI.tvT) return; const t = (G.tv && G.tv.n) || '一起看'; if (UI.tvT.textContent !== t) UI.tvT.textContent = t; }
// where the window may go: under what is at the top, above the buttons at the bottom (or the 布置 tray), inside the safe area
function tvArea() {
  const rr = UI.root.getBoundingClientRect(), cs = UI.safeb ? getComputedStyle(UI.safeb) : null;
  const sl = cs ? parseFloat(cs.paddingLeft) || 0 : 0, sr = cs ? parseFloat(cs.paddingRight) || 0 : 0;
  // the computer's screen open on another tab: over the screen, in its bottom corner, clear of the tabs at its top
  if (G.avOpen) return { x0: 8 + sl, x1: rr.width - 8 - sr, y0: (G.hudB || 60) + 2, y1: rr.height - 8 - (UI.safeb ? UI.safeb.offsetHeight : 0), short: rr.height < 560, rr, over: true };
  const x1 = (G.arr && G.viewW ? G.viewW : rr.width) - 8 - sr, tops = [];
  if (G.arr) { if (UI.dzTray && !(G.viewW && G.viewW < rr.width - 1)) tops.push(UI.dzTray.getBoundingClientRect().top - rr.top); }
  else for (const el of [UI.ctlL, UI.ctlR, UI.todo]) if (el && !el.hidden) { const r = el.getBoundingClientRect(); if (r.height && r.top - rr.top > rr.height / 2) tops.push(r.top - rr.top); }
  return { x0: 8 + sl, x1, y0: (G.hudB || 60) + 2, y1: (tops.length ? Math.min(...tops) : rr.height) - 8, short: rr.height < 560, rr };
}
// the biggest player the free space holds (16:9, the bar and the frame round it)
function tvFit(A, side) {
  const P = tvPad(side), room = A.x1 - A.x0 - P.x - (side ? TV_BAR : 0), roomH = A.y1 - A.y0 - P.y - (side ? 0 : TV_BAR);
  return Math.round(Math.max(TV_MIN, Math.min(room, roomH > TV_MIN ? roomH * 16 / 9 : TV_MIN)));
}
// the window for a player `bw` wide: the player's size and the window's (never under YouTube's 200 × 200)
function tvGeom(bw, side) {
  const P = tvPad(side), bh = Math.round(Math.max(TV_MIN, bw * 9 / 16));
  return { bw, bh, ww: bw + P.x + (side ? TV_BAR : 0), wh: bh + P.y + (side ? 0 : TV_BAR) };
}
function tvPlace() {
  const w = UI.tvWin; if (!w) return;
  if (!G.yt || !G.open) { if (!w.hidden) { w.hidden = true; w.classList.remove('hm-tv-dock', 'hm-tv-mini', 'hm-tv-side', 'hm-tv-over'); } return; }
  tvTitle();
  const slot = G.avOpen && G.avTab === 'watch' && UI.avPane ? UI.avPane.querySelector('.hm-av-vid') : null;
  w.hidden = false;
  if (slot) {
    const rr = UI.root.getBoundingClientRect(), r = slot.getBoundingClientRect(), pr = UI.avPane.getBoundingClientRect();
    w.classList.add('hm-tv-dock'); w.classList.remove('hm-tv-mini', 'hm-tv-side', 'hm-tv-over');
    w.style.left = (r.left - rr.left).toFixed(1) + 'px'; w.style.top = (r.top - rr.top).toFixed(1) + 'px'; w.style.width = r.width.toFixed(1) + 'px';
    UI.tvBox.style.width = r.width.toFixed(1) + 'px'; UI.tvBox.style.height = r.height.toFixed(1) + 'px';
    const ct = Math.max(0, pr.top - r.top), cb = Math.max(0, r.bottom - pr.bottom);
    w.style.clipPath = ct || cb ? `inset(${ct.toFixed(1)}px 0 ${cb.toFixed(1)}px 0)` : '';
    return;
  }
  if (G.tvDrag || G.tvRs) return;   // a finger is moving it or sizing it: it is where the finger says
  w.style.clipPath = '';
  const A = tvArea(), side = tvSideOf(A);
  w.classList.add('hm-tv-mini'); w.classList.remove('hm-tv-dock'); w.classList.toggle('hm-tv-side', side); w.classList.toggle('hm-tv-over', !!A.over);
  // its size: the one you chose (each phone its own), else the usual — never under YouTube's 200, never past the free space
  const wantW = G.tvW || store.get('hm_tvw', 0) || (A.short ? 356 : 427);
  const g = tvGeom(Math.round(Math.max(TV_MIN, Math.min(wantW, tvFit(A, side)))), side);
  UI.tvBox.style.width = g.bw + 'px'; UI.tvBox.style.height = g.bh + 'px'; w.style.width = g.ww + 'px';
  // where: wherever you left it, as a share of the free space, so a turned phone or a smaller window keeps it in the same
  // part of the screen (over the computer's screen: its bottom corner)
  const [fx, fy] = A.over ? [1, 1] : tvPos();
  w.style.left = Math.round(A.x0 + fx * Math.max(0, A.x1 - A.x0 - g.ww)) + 'px';
  w.style.top = Math.round(A.y0 + fy * Math.max(0, A.y1 - A.y0 - g.wh)) + 'px';
}
const tvCorner = () => { const c = store.get('hm_tvc', ''); return /^[tb][lr]$/.test(c) ? c : (G.VW >= 600 ? 'tr' : 'tl'); };
// where the window sits, 0–1 across and down the free space; a phone that kept a corner (before 2026-12-01) starts there
function tvPos() {
  const p = store.get('hm_tvp', null);
  if (Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && isFinite(v))) return p.map(v => clamp(v, 0, 1));
  const c = tvCorner(); return [c[1] === 'l' ? 0 : 1, c[0] === 't' ? 0 : 1];
}
// the corner the window is nearest to: what ⇲ grows away from
const tvNear = () => { const [fx, fy] = UI.tvWin && UI.tvWin.classList.contains('hm-tv-over') ? [1, 1] : tvPos(); return (fy < .5 ? 't' : 'b') + (fx < .5 ? 'l' : 'r'); };
// keep where the window is now; within 24px of an edge of the free space it sits on that edge
function tvKeepPos() {
  const A = tvArea(); if (A.over) return;
  const r = UI.tvWin.getBoundingClientRect(), L = r.left - A.rr.left, T = r.top - A.rr.top;
  const one = (a, len, lo, hi) => { const free = hi - lo - len; if (free <= 0 || a - lo < 24) return 0; if (hi - (a + len) < 24) return 1; return Math.round(clamp((a - lo) / free, 0, 1) * 1000) / 1000; };
  store.set('hm_tvp', [one(L, r.width, A.x0, A.x1), one(T, r.height, A.y0, A.y1)]);
}
function tvKeepSize(show) {
  const r = UI.tvBox.getBoundingClientRect();   // what it really is (the free space may have held it back) is what is kept
  G.tvW = Math.round(r.width); store.set('hm_tvw', G.tvW);
  if (show) { const A = tvArea(), top = tvFit(A, tvSideOf(A)); say(`📺 小窗 ${Math.round(r.width)}×${Math.round(r.height)}${G.tvW >= top - 2 ? ' · 最大' : ''}`); }
}
// right after the screen opens it is still growing into place: the box follows it for half a second
function tvFollow() { const t0 = performance.now(); const step = () => { tvPlace(); if (G.avOpen && performance.now() - t0 < 520) requestAnimationFrame(step); }; requestAnimationFrame(step); }
// ✕ on the small window: you stop watching on this phone. A partner who is home watches on; with nobody home the video
// waits where you left it, instead of running on with nobody in front of it.
function tvStopHere() {
  if (G.tv && G.tv.on && !G.partner.on) tvSet({ ...G.tv, on: false, t: tvTime(), at: Date.now() });
  ytDrop(); avPaint();
}
// ⇲ (asked 2026-11-30: 「can make the video pop adjust the size?」): a tap goes to the next of 小 · 中 · 大 · 最大, a drag
// makes it any size, growing away from the corner it is nearest to. Each phone remembers its own (hm_tvw).
function tvSizes() {
  const A = tvArea(), top = tvFit(A, tvSideOf(A)), base = A.short ? 356 : 427, out = [];
  for (const v of [TV_MIN, Math.min(top, base), Math.min(top, Math.max(base, 640)), top].map(Math.round)) if (!out.length || v > out[out.length - 1] + 8) out.push(v);
  return out;
}
function szDown(e) {
  if (e.button > 0 || !UI.tvWin.classList.contains('hm-tv-mini')) return;
  e.preventDefault(); e.stopPropagation();
  G.tvSz = { id: e.pointerId, x: e.clientX, y: e.clientY, w0: UI.tvBox.getBoundingClientRect().width, c: tvNear(), moved: false };
  try { UI.tvSz.setPointerCapture(e.pointerId); } catch (err) {}
}
function szMove(e) {
  const Z = G.tvSz; if (!Z || e.pointerId !== Z.id) return;
  const dx = e.clientX - Z.x, dy = e.clientY - Z.y; if (!Z.moved && Math.hypot(dx, dy) < 6) return;
  if (!Z.moved) UI.tvWin.classList.add('hm-tv-drag');
  Z.moved = true;
  const sx = Z.c[1] === 'l' ? 1 : -1, sy = Z.c[0] === 't' ? 1 : -1, grow = Math.abs(dx) > Math.abs(dy) * 16 / 9 ? dx * sx : dy * sy * 16 / 9;
  G.tvW = Math.max(TV_MIN, Z.w0 + grow); tvPlace();
}
function szUp(e) {
  const Z = G.tvSz; if (!Z || e.pointerId !== Z.id) return;
  G.tvSz = null; UI.tvWin.classList.remove('hm-tv-drag');
  if (!Z.moved) {   // a tap: the next size
    const S = tvSizes(), w = UI.tvBox.getBoundingClientRect().width, i = S.findIndex(v => v > w + 4);
    G.tvW = i < 0 ? S[0] : S[i];
  }
  tvPlace(); tvKeepSize(true);
}
// a double click (or double tap) on the bar: as big as the free space allows, and again back to the size before
function tvMax() {
  if (!UI.tvWin.classList.contains('hm-tv-mini')) return;
  const S = tvSizes(), top = S[S.length - 1], w = UI.tvBox.getBoundingClientRect().width;
  if (w < top - 4) { G.tvPrev = w; G.tvW = top; } else G.tvW = G.tvPrev && G.tvPrev < top - 4 ? G.tvPrev : S[Math.min(1, S.length - 1)];
  tvPlace(); tvKeepSize(true);
}
/* Any edge or corner sizes it (asked 2026-12-01: 「can make it more flexible to adjust the size?」), like a window on a
   laptop: the edge or corner across from the one held stays put, the player keeps 16:9 and stays between 200 and the free
   space. The grips are in the frame round the player and just outside it — never over the player itself. */
function rsDown(e) {
  if (e.button > 0 || !UI.tvWin.classList.contains('hm-tv-mini')) return;
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget, rr = UI.root.getBoundingClientRect(), r = UI.tvWin.getBoundingClientRect();
  const L = r.left - rr.left, T = r.top - rr.top;
  G.tvRs = { id: e.pointerId, c: el.dataset.c, el, rr, L, T, R: L + r.width, B: T + r.height, A: tvArea(), side: UI.tvWin.classList.contains('hm-tv-side'), moved: false };
  UI.tvWin.classList.add('hm-tv-drag');
  try { el.setPointerCapture(e.pointerId); } catch (err) {}
}
function rsMove(e) {
  const Z = G.tvRs; if (!Z || e.pointerId !== Z.id) return;
  Z.moved = true;
  const { c, A, side } = Z, P = tvPad(side), bx = P.x + (side ? TV_BAR : 0), by = P.y + (side ? 0 : TV_BAR);
  const px = e.clientX - Z.rr.left, py = e.clientY - Z.rr.top;
  const hl = c.includes('l'), hr = c.includes('r'), ht = c.includes('t'), hb = c.includes('b');
  const ax = hl ? Z.R : Z.L, ay = ht ? Z.B : Z.T;   // what stays put
  const fromW = (hl ? ax - px : px - ax) - bx, fromH = ((ht ? ay - py : py - ay) - by) * 16 / 9;
  let bw = (hl || hr) && (ht || hb) ? Math.max(fromW, fromH) : (hl || hr) ? fromW : fromH;
  const maxW = (hl ? ax - A.x0 : A.x1 - ax) - bx, maxH = (ht ? ay - A.y0 : A.y1 - ay) - by;
  bw = Math.round(clamp(bw, TV_MIN, Math.max(TV_MIN, Math.min(maxW, maxH >= TV_MIN ? maxH * 16 / 9 : TV_MIN))));
  const g = tvGeom(bw, side);
  G.tvW = bw;
  UI.tvBox.style.width = g.bw + 'px'; UI.tvBox.style.height = g.bh + 'px'; UI.tvWin.style.width = g.ww + 'px';
  UI.tvWin.style.left = Math.round(hl ? ax - g.ww : ax) + 'px'; UI.tvWin.style.top = Math.round(ht ? ay - g.wh : ay) + 'px';
}
function rsUp(e) {
  const Z = G.tvRs; if (!Z || e.pointerId !== Z.id) return;
  G.tvRs = null; UI.tvWin.classList.remove('hm-tv-drag');
  if (!Z.moved) return;
  tvKeepPos(); tvKeepSize(true); tvPlace();
}
// drag the window by its bar, anywhere in the free space (near an edge it sits on it)
function tvDown(e) {
  if (e.button > 0 || e.target.closest('button') || !UI.tvWin.classList.contains('hm-tv-mini')) return;
  const r = UI.tvWin.getBoundingClientRect(), rr = UI.root.getBoundingClientRect();
  G.tvDrag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, rr, x: e.clientX, y: e.clientY, moved: false };
  UI.tvWin.classList.add('hm-tv-drag');
  try { UI.tvBar.setPointerCapture(e.pointerId); } catch (err) {}
  e.preventDefault();
}
function tvMove(e) {
  const D = G.tvDrag; if (!D || e.pointerId !== D.id) return;
  if (!D.moved && Math.hypot(e.clientX - D.x, e.clientY - D.y) < 4) return;
  D.moved = true;
  const w = UI.tvWin;
  w.style.left = clamp(e.clientX - D.dx - D.rr.left, 0, D.rr.width - w.offsetWidth) + 'px';
  w.style.top = clamp(e.clientY - D.dy - D.rr.top, 0, D.rr.height - w.offsetHeight) + 'px';
}
function tvUp(e) {
  const D = G.tvDrag; if (!D || e.pointerId !== D.id) return;
  G.tvDrag = null; UI.tvWin.classList.remove('hm-tv-drag');
  if (!D.moved) {   // a tap on the bar moves nothing; two quick ones make it as big as it goes, and back (a mouse or a finger)
    const now = performance.now();
    if (now - (G.tvTap || 0) < 360) { G.tvTap = 0; tvMax(); } else G.tvTap = now;
    return;
  }
  tvKeepPos(); tvPlace();
}
// a reaction floats up beside the video, never over it (YouTube asks for nothing in front of its player): out of the row of
// reactions under it on the big screen, off the top of the small window when the screen is closed
function rxFly(e, who) {
  const dock = G.avOpen && G.avTab === 'watch', box = dock ? UI.avPane && UI.avPane.querySelector('.hm-av-rxfly') : G.yt && UI.tvWin && !UI.tvWin.hidden ? UI.tvRx : null;
  if (box) { const s = document.createElement('span'); s.textContent = e; s.style.left = (8 + Math.random() * 78) + '%'; box.appendChild(s); setTimeout(() => s.remove(), 2000); }
  else if (who === 'peer') bubble(P[peerK()], e);
}
// one hook for every button the speaker, the computer and the piano add (onClick asks this first)
function avClick(b) {
  const d = b.dataset;
  if (d.avtab) { G.avTab = d.avtab; if (d.avtab === 'photo') phLoad().then(() => avScreenRender()); if (d.avtab === 'film') filmsLoad(); avScreenRender(true); const t = UI.avMon.querySelector('.hm-av-tab.on'); if (t) t.focus({ preventScroll: true }); return true; }
  if (d.song) { muPlay(d.song); return true; }
  if (d.chk) { plTick(d.chk); return true; }
  if (d.all) { plGroup(d.all); return true; }
  if (d.ren) { plRenSave(true); G.avRen = d.ren; G.avRenV = null; avScreenRender(); const i = UI.avPane.querySelector('[data-r2="rename"]'); if (i) { i.focus(); i.select(); } return true; }
  if (d.del) { upDel(d.del); return true; }
  if (d.film) { const [k, id] = d.film.split('|'); filmPlay(k, id); return true; }
  if (d.tv) { tvGo(d.tv); return true; }
  if (d.tvdel) { if (G.tv && G.tv.v === d.tvdel && !G.tv.gone) tvOff(); act({ t: 'tvdel', v: d.tvdel }); later(avScreenRender, 50); return true; }
  if (d.rx) { if (RX.includes(d.rx)) { rxFly(d.rx, 'me'); send('rx', { e: d.rx }); } return true; }
  if (d.pk != null) return true;   // the piano's keys play on pointerdown (data-pk: data-key is the keyboard hints' label)
  switch (d.a) {
    case 'av-open': auUnlock(); avScreenOpen(G.tv && G.tv.on && !(G.mu && G.mu.on) ? 'watch' : 'music'); return true;
    case 'av-close': avScreenClose(); return true;
    case 'tv-big': avScreenOpen('watch'); return true;
    case 'tv-stop': tvStopHere(); return true;
    case 'av-edit': plRenSave(true); G.avEdit = !G.avEdit; G.avRen = null; avScreenRender(); return true;
    case 'av-rensave': plRenSave(); return true;
    case 'av-renno': G.avRen = null; G.avRenV = null; avScreenRender(); return true;
    case 'av-renreset': { const k = G.avRen; G.avRen = null; G.avRenV = null; if (k) act({ t: 'songname', k, n: '' }); avScreenRender(); return true; }
    case 'av-pp': muToggle(); return true;
    case 'av-prev': muSkip(-1); return true;
    case 'av-next': muSkip(1); return true;
    case 'av-mode': muMode(); return true;
    case 'av-mute': auUnlock(); muMute(); if (G.avOpen) avScreenRender(); return true;
    case 'av-add': upPick(); return true;
    case 'av-upgo': upGo(); return true;
    case 'av-upno': G.avUp = null; avScreenRender(); return true;
    case 'ph-pp': { const i = phIndex(); phSet({ on: !(G.avShow && G.avShow.on), i, at: Date.now() }); return true; }
    case 'ph-prev': case 'ph-next': { const n = (G.avPhotos || []).length; if (!n) return true; const i = (phIndex() + (d.a === 'ph-next' ? 1 : -1) + n) % n; phSet({ on: !!(G.avShow && G.avShow.on), i, at: Date.now() }); return true; }
    case 'tv-go': { const inp = UI.avPane.querySelector('[data-r2="tvurl"]'); tvGo(inp ? inp.value : ''); return true; }
    case 'keys-x': keysClose(); return true;
    case 'keys-lo': keysOct(-1); return true;
    case 'keys-hi': keysOct(1); return true;
  }
  return false;
}

/* 🎹 the 小钢琴 plays: walk up to it and tap it, a row of keys comes up. Each key sounds at the piano (heard from where
   you stand, like the speaker) and travels as one tiny message (`pk`), so your partner hears what you play from wherever
   they are in the house. Ten white keys and their black keys, an octave up or down; on a laptop A–; are the white keys,
   W E T Y U O P the black ones. */
const WHITE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16], BLACK = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5], [13, 7], [15, 8]];
const KEY_W = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'], KEY_B = { w: 1, e: 3, t: 6, y: 8, u: 10, o: 13, p: 15 };
function keysOpen() {
  if (!UI.keys) return;
  auUnlock(); closeSheet(); closeActs(); avScreenClose();
  G.keysOn = true; G.keysBase = G.keysBase || 60; auSession();
  UI.keys.hidden = false; UI.root.classList.add('hm-piano-up');
  keysRender(); bubble(P[meK()], '🎹');
}
function keysClose() { if (!G.keysOn) return; G.keysOn = false; if (UI.keys) UI.keys.hidden = true; UI.root.classList.remove('hm-piano-up'); auSession(); }
function keysOct(d) { G.keysBase = clamp((G.keysBase || 60) + 12 * d, 36, 84); keysRender(); }
function keysRender() {
  const b = G.keysBase, n = (m) => ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][m % 12];
  UI.keys.querySelector('.hm-piano-row').innerHTML = WHITE.map((o, i) => `<button type="button" class="hm-kw" data-pk="${b + o}" aria-label="${n(b + o)}${Math.floor((b + o) / 12) - 1}"><span>${i === 0 ? 'C' + (Math.floor(b / 12) - 1) : ''}</span></button>`).join('')
    + BLACK.map(([o, after]) => `<button type="button" class="hm-kb" data-pk="${b + o}" style="left:calc(${(after + 1) * 10}% - 3.2%)" aria-label="${n(b + o)}${Math.floor((b + o) / 12) - 1}"></button>`).join('');
}
let keyAt = [];
function keyHit(m, by) {
  if (!Number.isInteger(m) || m < 24 || m > 108) return;
  if (AU.ctx && AU.unlocked) { auPlace(true); pluck(m, AU.ctx.currentTime + .01, .5, 1.7, 'piano', AU.key); }
  const el = UI.keys && UI.keys.querySelector(`[data-pk="${m}"]`); if (el && by === 'me') { el.classList.add('down'); setTimeout(() => el.classList.remove('down'), 160); }
  const pi = UI.props && UI.props.querySelector('.hm-dz-item[data-av="piano"]');
  if (pi && !REDUCE) { const s = document.createElement('i'); s.className = 'hm-av-note'; s.textContent = '♪'; s.style.left = (25 + Math.random() * 50) + '%'; s.style.color = by === 'me' ? '#FF8FB3' : '#8FE3FF'; pi.appendChild(s); setTimeout(() => s.remove(), 2000); }
  if (by === 'me') {
    const now = performance.now(); keyAt = keyAt.filter(t => now - t < 1000);
    if (keyAt.length < 16) { keyAt.push(now); send('pk', { n: m }); }   // at most 16 a second on the wire
  }
}
function keysDown(e) {
  const k = e.target.closest('[data-pk]'); if (!k) return;
  e.preventDefault(); keyHit(+k.dataset.pk, 'me');
}
// a laptop's letters, while the keys are up
function keysKey(e) {
  if (!G.keysOn || e.repeat) return false;
  const k = (e.key || '').toLowerCase(), i = KEY_W.indexOf(k), b = Object.prototype.hasOwnProperty.call(KEY_B, k) ? KEY_B[k] : -1;
  if (i < 0 && b < 0) return false;
  e.preventDefault(); keyHit((G.keysBase || 60) + (i >= 0 ? WHITE[i] : b), 'me'); return true;
}

// a tap on the speaker, the computer or the piano: walk up to it, then use it (the speaker plays or pauses, the computer
// opens its screen, the piano its keys)
function avTap(el) {
  const id = el.dataset.dz, k = el.dataset.av, p = dzPieces().find(q => q.id === id); if (!p) return;
  auUnlock();
  const a = P[meK()], fi = floorOfY(p.y), [, f0] = band(fi), sy = clamp(p.y + 2.6, band(fi)[0], f0);
  if (a.fi === fi && Math.abs(a.x - p.x) < 7 && Math.abs(a.y - sy) < 4) { avUse(k); return; }
  walkMe(p.x + (a.x < p.x ? -2 : 2), sy, fi, { av: k });
}
// someone just came home: whoever has something on tells them (the song from its start, so they join it mid-way)
function avHello() {
  const now = performance.now(); if (now - (G.avHelloAt || 0) < 400) return; G.avHelloAt = now;   // a hello repeats until the channel joins; each gets the answer
  if (G.mu && G.mu.id) send('mu', { mu: G.mu });
  if (G.tv && G.tv.v) send('tv', { tv: G.tv });
  if (G.avShow) send('ph', { show: G.avShow });
}
// the heartbeat says which song and which video the partner's phone has: one that missed a change is sent it again
function avBehind(m) {
  if (Number.isInteger(m.mr) && G.mu && G.mu.id && m.mr < (G.mu.rev || 0)) send('mu', { mu: G.mu });
  if (Number.isInteger(m.tr) && G.tv && G.tv.v && m.tr < (G.tv.rev || 0)) send('tv', { tv: G.tv });
}
function avUse(k) {
  if (k === 'computer') avScreenOpen();
  else if (k === 'piano') keysOpen();
  else if (k === 'speaker') muToggle();
}

/* ── the live channel: where the partner is, and what they just did ───────────────────────────── */
function send(t, data) { if (!API || !API.online || !G.open) return false; try { return API.live.send('hm', { v: HOME_V, t, who: CHAR[meK()], ...data }); } catch (e) { return false; } }
function beat() { const a = P[meK()]; if (!a) return; const t = a.path[a.path.length - 1]; send('st', { s: a.sit, w: a.awake ? 1 : 0, x: r1(a.x), y: r1(a.y), f: a.fi, tx: t ? r1(t.x) : undefined, ty: t ? r1(t.y) : undefined, tf: t ? t.fi : undefined, dx: a.hv ? a.hv.x : 0, dy: a.hv ? a.hv.y : 0, lv: G.lv, mr: (G.mu && G.mu.rev) || 0, tr: (G.tv && G.tv.rev) || 0 }); }
const okX = (x) => typeof x === 'number' && isFinite(x) && x >= -5 && x <= 160;
const okY = (y) => typeof y === 'number' && isFinite(y) && y >= 0 && y <= 100;
const dir1 = (v) => (v === 1 || v === -1 ? v : 0);
function onLive(m) {
  if (!G.open || !m || typeof m !== 'object') return;
  // never trust the wire: our own login on another device is not the partner, and a broken message is dropped
  if (m.who !== CHAR[peerK()]) return;
  if (m.v !== HOME_V) { if (!G.verSaid) { G.verSaid = 1; say(`${nameOf(peerK())} 的 App 版本不一样，两个人都重新打开一下 App`); } return; }
  const b = P[peerK()];
  const wasOn = G.partner.on;
  G.partner.at = Date.now(); G.partner.on = true; G.partner.away = false;
  if (!wasOn) { b.el.classList.remove('hm-off'); if (m.t !== 'bye' && m.t !== 'away') { say(`👋 ${nameOf(peerK())} 回家了`); later(() => { bubble(b, '我回来啦～'); handWave(P[meK()]); }, 400); } }
  // where a message says they are, kept on the floor they are on; how far that is from where this phone has them
  const at = (x, y, f) => { const fi = f === 1 && LVS[G.lv].stairs ? 1 : 0, [cx, cy] = clampPos(x, okY(y) ? y : (fi ? G1 : G0), fi); return { x: cx, y: cy, fi }; };
  const off = (q) => Math.hypot(b.x - q.x, (b.y - q.y) * 1.6) + (b.fi !== q.fi ? 99 : 0);
  const jump = (q) => { b.x = q.x; b.y = q.y; b.fi = q.fi; b.path = []; };
  const toward = (q) => { b.path = route(b, q.x, q.y, q.fi); };
  switch (m.t) {
    case 'hi': avHello(); if (b.zAway) standUp(b);
      if (m.sw && typeof m.sw === 'object' && !Object.keys(G.sw || {}).length) { G.sw = {}; for (const [id, on] of Object.entries(m.sw)) if (dzPieces().some(p => p.id === id && p.def.key && USE[p.def.key] === 'sw')) G.sw[id] = !!on; swPaint(); }
      if (Number.isInteger(m.tvc) && m.tvc > 0 && m.tvc <= TV_CH && !G.tvc) { G.tvc = m.tvc; tvPaint(); }
      if (Array.isArray(m.lt) && !Object.keys(G.lights || {}).length && m.lt.length) { G.lights = {}; for (const id of m.lt) if (typeof id === 'string' && LVS[G.lv].rooms.some(q => q.id === id)) G.lights[id] = 1; lightsRender(); } if (okX(m.x)) { const q = at(m.x, m.y, m.f); if (!wasOn) jump(q); else if (off(q) > 7) toward(q); } seatFrom(b, m); beat(); if (m.lv && m.lv !== G.lv) refreshOwned(); break;
    case 'st': if (b.hv && !m.dx && !m.dy) b.hv = null; if (!b.path.length && !b.hv && b.sit < 0 && okX(m.x)) { const q = at(m.x, m.y, m.f); if (off(q) > 7) toward(q); } seatFrom(b, m); if (m.lv && m.lv > G.lv) refreshOwned(); avBehind(m); break;
    case 'zz': if ((m.k === 'tuck' || m.k === 'kiss') && peerSeat() < 0) { if (okX(m.x)) { const q = at(m.x, m.y, m.f); b.x = q.x; b.y = q.y; b.fi = q.fi; b.path = []; } zDo(m.k, peerK()); } break;
    case 'go': standUp(b); if (G.dance) stopDance(false); if (okX(m.tx)) { if (okX(m.x)) { const q = at(m.x, m.y, m.f); if (off(q) > 10) jump(q); } b.hv = null; toward(at(m.tx, m.ty, m.tf)); G.lead = 'peer'; } break;
    case 'hold': { standUp(b); if (G.dance && (m.dx || m.dy)) stopDance(false); const v = { x: dir1(m.dx), y: dir1(m.dy) }; if (okX(m.x)) { const q = at(m.x, m.y, m.f); if (off(q) > 4) jump(q); } b.path = []; b.hv = v.x || v.y ? v : null; G.lead = 'peer'; break; }
    case 'stop': b.hv = null; if (okX(m.x)) toward(at(m.x, m.y, m.f)); break;
    case 'sit': { const si = seatOf(m.s, m.pc, m.k); if (si >= 0) { const q = G.seats[si]; if (G.dance) stopDance(false); b.hv = null; b.path = route(b, q.x, q.y, q.fi || 0); b.sitWant = si; } break; }
    case 'use': if (typeof m.id === 'string' && USE_KINDS.has(m.k) && dzPieces().some(p => p.id === m.id)) useDo(m.id, m.k, false); break;
    case 'sw': if (typeof m.id === 'string' && dzPieces().some(p => p.id === m.id && p.def.key && USE[p.def.key] === 'sw')) { G.sw = G.sw || {}; G.sw[m.id] = !!m.on; swPaint(); } break;
    case 'tvs': if (Number.isInteger(m.c) && m.c >= 0 && m.c <= TV_CH) { G.tvc = m.c; tvPaint(); } break;
    case 'up': standUp(b); break;
    case 'wake': if (b.sit >= 0) { b.awake = true; poseSit(b); bubble(b, '早安 ☀️'); } break;
    case 'lt': if (typeof m.r === 'string' && LVS[G.lv].rooms.some(q => q.id === m.r) && !!(G.lights || {})[m.r] !== !!m.off) lightFlip(m.r, true); break;
    case 'act': if (typeof m.k === 'string' && Object.prototype.hasOwnProperty.call(ACTS, m.k)) {
        // they walked up to you: put them where they say (a moment's walk at most), then play it here too
        if (okX(m.x)) { const q = at(m.x, m.y, m.f); if (off(q) > .6) { b.x = q.x; b.y = q.y; b.fi = q.fi; } b.path = []; b.hv = null; }
        standUp(b);
        if (P.cs.fi === P.yy.fi && Math.hypot(P.cs.x - P.yy.x, (P.cs.y - P.yy.y) * 1.6) < 14) { standUp(P[meK()]); playAct(m.k, peerK()); }
        else say(`💞 ${nameOf(peerK())} 想${ACTS[m.k].n}，走过去吧`);
      } break;
    case 'hand': if (!m.on) letGo(false); break;
    case 'dance': if (!m.on) stopDance(false); break;
    case 'wave': fx(b.x, b.y - 17, '👋'); handWave(b); say(`👋 ${nameOf(peerK())} 在跟你招手`); break;
    case 'wish': if (Number.isInteger(m.id) && m.id >= 0) wish('peer', m.id); break;
    case 'mu': muHeard(m); break;
    case 'tv': tvHeard(m); break;
    case 'ph': phHeard(m); break;
    case 'rx': if (RX.includes(m.e)) rxFly(m.e, 'peer'); break;
    case 'pk': if (Number.isInteger(m.n)) keyHit(m.n, 'peer'); break;
    case 'songs': songsLoad(); break;
    case 'op': if (m.op && typeof m.op === 'object' && (m.op.t === 'place' || m.op.t === 'stow')) { dzHeardOp(m.op); break; }
      if (m.op && typeof m.op === 'object' && (m.op.t === 'songoff' || m.op.t === 'songname') && m.op.who === CHAR[peerK()]) {
        const op = { t: m.op.t, k: String(m.op.k || ''), off: !!m.op.off, n: String(m.op.n || '').slice(0, PL_NAME), who: m.op.who, id: String(m.op.id || '').slice(0, 24), date: G.today };
        if (Array.isArray(m.op.ks)) op.ks = m.op.ks.slice(0, 60).map(String);
        const before = songById(op.k);
        if (apply(G.view, op)) {
          G.remote.push({ op, at: Date.now() }); recompute(); plRender();
          const who = nameOf(peerK()), after = songById(op.k);
          if (op.t === 'songname') say(`✏️ ${who} 把「${before ? before.n : '一首歌'}」改名叫「${after ? after.n : op.n}」`);
          else if (op.ks) say(op.off ? `🎵 ${who} 把 ${op.ks.length} 首拿出了歌单` : `🎵 ${who} 把 ${op.ks.length} 首放回了歌单`);
          else say(op.off ? `🎵 ${who} 把「${before ? before.n : '一首歌'}」拿出了歌单` : `🎵 ${who} 把「${before ? before.n : '一首歌'}」放回了歌单`);
        }
        break;
      }
      if (m.op && typeof m.op === 'object' && (m.op.t === 'tvadd' || m.op.t === 'tvdel') && m.op.who === CHAR[peerK()]) { const op = { t: m.op.t, v: String(m.op.v || ''), n: String(m.op.n || '').slice(0, 60), at: +m.op.at || 0, who: m.op.who, id: String(m.op.id || '').slice(0, 24), date: G.today }; if (apply(G.view, op)) { G.remote.push({ op, at: Date.now() }); recompute(); if (G.avOpen && G.avTab === 'watch') avScreenRender(); } break; }
      if (m.op && typeof m.op === 'object' && ['plant', 'water', 'pick'].includes(m.op.t) && m.op.who === CHAR[peerK()] && Number.isInteger(m.op.pot) && m.op.pot >= 0 && m.op.pot < 6) {
        const op = { t: m.op.t, pot: m.op.pot, id: String(m.op.id || '').slice(0, 24), seed: m.op.seed, who: m.op.who, date: /^\d{4}-\d{2}-\d{2}$/.test(m.op.date || '') ? m.op.date : G.today };
        if (apply(G.view, op)) {
          G.remote.push({ op, at: Date.now() });
          const [x, y] = LVS[G.lv].pots[op.pot] || [b.x, G0];
          if (op.t === 'water') { drops(x, y, peerK()); say(`💧 ${nameOf(peerK())} 浇了水`); }
          if (op.t === 'pick') { fx(x, y - 12, '🧺'); say(`🧺 ${nameOf(peerK())} 收了一朵花 · 宠物 +${PICK_EXP} EXP`); }
          if (op.t === 'plant') { fx(x, y - 10, '🌱'); say(`🌱 ${nameOf(peerK())} 种下了${(SEEDS[op.seed] || {}).n || '新的种子'}`); }
          recompute();
        }
      } break;
    case 'saved': if (Number.isInteger(m.rev) && m.rev > G.srv.rev) loadSave(true); break;
    case 'dz': dzHeardDrag(m); break;
    case 'lv': case 'own': refreshOwned(); break;
    case 'bye': case 'away':
      G.partner.on = false; G.partner.away = true; b.hv = null; b.el.classList.add('hm-off'); letGo(false); stopDance(false);
      if (okX(m.x)) { G.partner.last = { x: m.x, ...(okY(m.y) ? { y: m.y } : {}), f: m.f === 1 ? 1 : 0, at: Date.now() }; toward(at(m.x, m.y, m.f)); }
      say(m.t === 'bye' ? `${nameOf(peerK())} 出门了` : `${nameOf(peerK())} 暂时离开了`); break;
  }
  status();
}
async function refreshOwned() {
  try { await API.reloadOwned(); } catch (e) {}
  if (!G.open) return;
  const lv = levelOf();
  if (lv !== G.lv) setLevel(lv, true); else { renderHouse(); renderPanel(); }
  renderCoins();
}

/* ── the frame: ease in, cruise, ease out; transforms only ───────────────────────────────────── */
function stepActor(a, dt, max) {
  if (a.hv && a.fi !== -1 && !a.path.length) return holdStep(a, dt);
  if (a.tow && towStep(a, dt)) return true;
  const t = a.path[0];
  if (!t) { a.vx *= .7; a.vy *= .7; return false; }
  if (t.fi != null && t.fi !== a.fi) a.fi = -1;   // going up or down the stairs
  // a step into the room counts for more than one along it: it is foreshortened
  const dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy * 1.6);
  if (REDUCE) { a.x = t.x; a.y = t.y; if (t.fi != null) a.fi = t.fi; a.path.shift(); return true; }
  const want = Math.min(max, d * 6), k = 1 - Math.exp(-10 * dt), ux = d > .01 ? dx / d : 0, uy = d > .01 ? dy / d : 0;
  a.vx += (ux * want - a.vx) * k; a.vy += (uy * want - a.vy) * k;
  let nx = a.x + a.vx * dt, ny = a.y + a.vy * dt;
  // a walk goes round the furniture, and the turn at a corner must not carry you into it (the speed still points the old
  // way for a moment): slide along it, as the stick does — unless the point you are making for is itself inside something
  // (a seat you step into), or you started inside (you walk out)
  if (a.slideT0 !== t) { a.slideT0 = t; a.slideStuck = 0; }
  if (a.fi >= 0 && a.slideStuck < .35 && blocked(nx, ny, a.fi) && !blocked(a.x, a.y, a.fi) && !blocked(t.x, t.y, a.fi)) {
    if (!blocked(nx, a.y, a.fi)) { ny = a.y; a.vy = 0; }
    else if (!blocked(a.x, ny, a.fi)) { nx = a.x; a.vx = 0; }
    else { a.vx = ux * want; a.vy = uy * want; nx = a.x + a.vx * dt; ny = a.y + a.vy * dt; }   // straight for the corner instead
    // (a walk that can't get round — no way was found — must not stand there for ever: after a moment it goes on through)
    if (Math.hypot(nx - a.x, ny - a.y) < .02) a.slideStuck += dt;
  }
  a.x = nx; a.y = ny;
  if (d < .35) { a.x = t.x; a.y = t.y; if (t.fi != null) a.fi = t.fi; a.path.shift(); }
  return true;
}
// Hand in hand, the follower keeps pace: the leader's own speed plus a pull to the spot beside them, so a walk TOWARD
// the follower moves them on ahead instead of walking through them, and nobody is left behind. A first version
// re-planned a path every 180 ms, and since a path slows down as it ends, the leader overtook the follower every time
// (found on a screenshot). Too far, or something in the way: it walks a path instead (together3 finds it).
function towStep(a, dt) {
  // only the one being led is towed: the moment they set off themselves (a tap, the stick, the partner's own walk) they
  // lead, and a tow left over from before would wipe the walk they just started
  const leadK = G.lead === 'peer' && G.partner.on ? peerK() : meK();
  if (!G.hand || a.k === leadK || a.tow.lead.k !== leadK) { a.tow = null; return false; }
  const { lead, side } = a.tow;
  a.tow.clear = false;
  if (lead.fi < 0 || a.fi !== lead.fi || a.sit >= 0) return false;
  const [tx, ty] = clampPos(lead.x + side * HAND_GAP, lead.y, lead.fi), dx = tx - a.x, dy = ty - a.y;
  if (Math.hypot(dx, dy * 1.6) > 7 || !clearLine(a.fi, a.x, a.y, tx, ty)) return false;
  a.tow.clear = true; a.path = [];
  if (REDUCE) { const moved = Math.abs(dx) + Math.abs(dy) > .01; a.x = tx; a.y = ty; a.vx = a.vy = 0; return moved; }
  let vx = lead.vx + dx * 9, vy = lead.vy + dy * 9;
  const sp = Math.hypot(vx, vy * 1.6);
  if (sp > 46) { vx *= 46 / sp; vy *= 46 / sp; }
  a.vx = vx; a.vy = vy;
  [a.x, a.y] = clampPos(a.x + vx * dt, a.y + vy * dt, a.fi);
  return Math.hypot(vx, vy) > 1.5;
}
// holding hands: whoever moved last leads and the other walks beside them (the same rule on both phones, so it looks the
// same on both); standing close and still: you turn to each other, and now and then a heart floats up
function together3(dt) {
  const a = P.cs, b = P.yy;
  if (!a || !b) return;
  if (G.hand) {
    const lead = G.lead === 'peer' && G.partner.on ? P[peerK()] : P[meK()], fol = lead === a ? b : a;
    // the stairs part you (a hand can't be held up a staircase), and so does your partner leaving
    if (!G.partner.on || lead.fi < 0 || (fol.fi >= 0 && lead.fi !== fol.fi)) letGo(false);
    else if (fol.sit >= 0 && lead.path.length) standUp(fol);   // sitting, and they set off: you get up and go with them
    if (G.hand) {
      const side = G.hand.order === fol.k ? -1 : 1, [tx, ty] = clampPos(lead.x + side * HAND_GAP, lead.y, lead.fi);
      lead.tow = null;
      if (!fol.tow || fol.tow.lead !== lead || fol.tow.side !== side) fol.tow = { lead, side, clear: false };
      // kept pace with by towStep when the way is clear; otherwise a path round whatever is between them
      const last = fol.path.length ? fol.path[fol.path.length - 1] : fol;
      const now = performance.now();
      if (!fol.tow.clear && fol.sit < 0 && !fol.hv && (Math.abs(last.x - tx) > .35 || Math.abs(last.y - ty) > .3) && (now - (G.hand.at || 0) > 180 || !fol.path.length)) { G.hand.at = now; fol.path = route(fol, tx, ty, lead.fi); }
      if (UI.hheart) {
        UI.hheart.hidden = false;
        const s = depthS((a.y + b.y) / 2, Math.max(0, a.fi));
        UI.hheart.style.transform = `translate3d(${(((a.x + b.x) / 2) / 100 * G.W).toFixed(1)}px,${((((a.y + b.y) / 2) - 5.6 * s) / 100 * G.H).toFixed(1)}px,0) translate(-50%,-50%) scale(${s.toFixed(2)})`;
        UI.hheart.style.zIndex = String(ACTOR_Z + Math.round(Math.max(a.y, b.y) * 10) + 3);
      }
    }
  }
  const still = (p) => !p.path.length && !p.hv && Math.hypot(p.vx, p.vy) < 1 && p.sit < 0;
  if (near() && still(a) && still(b)) {
    // turned to each other
    const left = a.x <= b.x;
    for (const [p, toRight] of [[a, left], [b, !left]]) if (p.flip !== !toRight && !p.el.classList.contains('hm-hug')) { p.flip = !toRight; p.el.classList.toggle('hm-flip', p.flip); }
    G.closeT = (G.closeT || 0) + dt;
    if (G.closeT > 4.5) { G.closeT = 0; if (!REDUCE) hearts((a.x + b.x) / 2, Math.min(a.y, b.y) - 14, 1); }
  } else G.closeT = 0;
}
// the stick or the arrow keys: straight on that way, along the walls, held back by the back part of a wall
function holdStep(a, dt) {
  const n = Math.hypot(a.hv.x, a.hv.y) || 1, wx = a.hv.x / n * 26, wy = a.hv.y / n * 13, k = REDUCE ? 1 : 1 - Math.exp(-12 * dt);
  a.vx += (wx - a.vx) * k; a.vy += (wy - a.vy) * k;
  let [x, y] = clampPos(a.x + a.vx * dt, a.y + a.vy * dt, a.fi);
  [x, y] = wallStop(a.fi, a.x, x, a.y, y);
  if (!blocked(a.x, a.y, a.fi) && blocked(x, y, a.fi)) {   // furniture: slide along it
    if (!blocked(x, a.y, a.fi)) y = a.y; else if (!blocked(a.x, y, a.fi)) x = a.x; else { x = a.x; y = a.y; }
  }
  if (Math.abs(x - a.x) < 1e-4) a.vx = 0;    // against a wall: no speed kept up to burst through
  if (Math.abs(y - a.y) < 1e-4) a.vy = 0;
  a.x = x; a.y = y;
  return true;
}
// transforms only, and only when something changed
function place(a) {
  const s = a.fi === -1 ? .88 : depthS(a.y, a.fi);
  const t = `translate3d(${((a.x + (a.sx || 0)) / 100 * G.W).toFixed(1)}px,${((a.y + (a.sy || 0)) / 100 * G.H).toFixed(1)}px,0) translate(-50%,-100%) scale(${s.toFixed(3)})`;
  if (t !== a.tf) { a.tf = t; a.el.style.transform = t; }
  // the two of you and the pet are drawn in front of every piece of furniture, wherever you stand (asked 2026-11-30:
  // 「the characters always front」); among yourselves the nearer one is in front
  const z = ACTOR_Z + Math.round(a.y * 10) + 2;
  if (z !== a.z) { a.z = z; a.el.style.zIndex = String(z); }
}
function frame(t) {
  G.raf = 0;
  if (!G.open) return;
  if (!G.W) { G.raf = requestAnimationFrame(frame); return; }
  const dt = G.last ? Math.min(.05, (t - G.last) / 1000) : .016; G.last = t;
  for (const k of ['cs', 'yy']) {
    const a = P[k];
    const moving = stepActor(a, dt, 34);
    a.el.classList.toggle('hm-walk', moving && Math.hypot(a.vx, a.vy) > 3);
    if (Math.abs(a.vx) > 2) { const f = a.vx < 0; if (f !== a.flip) { a.flip = f; a.el.classList.toggle('hm-flip', f); } }
    seatSlide(a, dt);
    place(a);
    if (k === meK() && !a.path.length && a.after) {
      const af = a.after; a.after = null;
      if (af.op) act(af.op);
      if (af.sit != null && G.seats && G.seats[af.sit]) { a.sit = af.sit; poseSit(a); hopUp(a); send('sit', { ...seatMsg(af.sit), x: r1(a.x) }); together(); }
      if (af.use) useDo(af.use.id, af.use.k, true);
      if (af.act && near()) { playAct(af.act, meK()); send('act', { k: af.act, x: r1(a.x), y: r1(a.y), f: a.fi }); }
      if (af.lamp) lightFlip(af.lamp);
      if (af.zz && af.seat === peerSeat()) {
        zDo(af.zz, meK()); send('zz', { k: af.zz, x: r1(a.x), y: r1(a.y), f: a.fi });
        if (af.zz === 'tuck') act({ t: 'note', who: CHAR[meK()], to: CHAR[peerK()], k: 'tuck', at: Date.now(), id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
      }
      if (af.av) avUse(af.av);
      if (af.door === 'nest') goNest();
    }
    // the partner sits once their walk to the seat is done
    if (k === peerK() && a.sitWant >= 0 && !a.path.length) { a.sit = a.sitWant; a.sitWant = -1; poseSit(a); hopUp(a); together(); }
  }
  together3(dt);
  { const a = P.cs, b = P.yy, close = a.fi === b.fi && Math.abs(a.x - b.x) < 7.5 && Math.abs(a.y - b.y) < 3, right = a.x > b.x ? a : b;
    for (const p of [a, b]) { const up = close && p === right; if (p.tagUp !== up) { p.tagUp = up; p.el.classList.toggle('hm-tagup', up); } } }
  // the pet follows whoever moved last (the same rule on both phones, so it is in the same place on both)
  if (pet) {
    const lead = G.lead === 'peer' && G.partner.on ? P[peerK()] : P[meK()];
    const end = lead.path.length ? lead.path[lead.path.length - 1] : lead; let lf = end.fi >= 0 ? end.fi : Math.max(0, lead.fi);
    let [b0, f0] = band(lf), bx = lead.x + (lead.flip ? 5.5 : -5.5), by = clamp(lead.y - 1.4, b0, f0);   // a little behind you
    if (G.petBed) { bx = G.petBed.x; by = G.petBed.y; lf = G.petBed.fi; }   // lights out: home to its 宠物屋 (petHome)
    const tgt = pet.path.length ? pet.path[pet.path.length - 1] : pet;
    if (pet.fi !== -1 && (Math.abs(tgt.x - bx) > 3 || Math.abs(tgt.y - by) > 2.5 || (tgt.fi != null ? tgt.fi : pet.fi) !== lf)) pet.path = route(pet, bx, by, lf);
    const pm = stepActor(pet, dt, 40);
    pet.el.classList.toggle('hm-walk', pm && Math.hypot(pet.vx, pet.vy) > 3);
    if (Math.abs(pet.vx) > 2) { const f = pet.vx < 0; if (f !== pet.flip) { pet.flip = f; pet.el.classList.toggle('hm-flip', f); } }
    place(pet);
    const rest = !!G.petBed && !pm && !pet.path.length, curl = rest && !G.petBed.home, home = rest && !!G.petBed.home;
    if (curl !== !!pet.curl) { pet.curl = curl; pet.el.classList.toggle('hm-pcurl', curl); }
    if (home !== !!pet.home) { pet.home = home; pet.el.classList.toggle('hm-phome', home); doorSleep(home); }
  }
  camera(dt);
  edges();
  const s = `${where(P.cs)}|${where(P.yy)}|${near()}|${G.partner.on}`;
  if (s !== G.lastStatus) { G.lastStatus = s; status(); }
  G.raf = requestAnimationFrame(frame);
}
// a bigger house is wider than the screen: the view keeps you in its middle part
function camera(dt) {
  const L = LVS[G.lv], vis = viewW() / (G.W / 100), max = L.world - vis, a = P[meK()];
  if (G.arr && G.arr.drag && G.arr.edge && max > 0) { G.arr.camT = clamp(G.arr.camT + G.arr.edge * 28 * dt, 0, max); arrDragTo(); }
  let t;
  if (G.arr) t = max <= 0 ? max / 2 : clamp(G.arr.camT, 0, max);   // arranging: the view is yours to move
  else if (max <= 0) t = max / 2;                     // the whole house fits: keep it in the middle
  else {
    t = G.camT == null ? a.x - vis * .45 : G.camT;
    if (a.x - t > vis * .66) t = a.x - vis * .66; else if (a.x - t < vis * .34) t = a.x - vis * .34;
    t = clamp(t, 0, max);
  }
  const first = G.camT == null;
  G.camT = t;
  G.camX = REDUCE || first ? t : G.camX + (t - G.camX) * (1 - Math.exp(-5 * dt));
  if (Math.abs(G.camX - t) < .02) G.camX = t;
  const px = (-G.camX / 100 * G.W).toFixed(1);
  if (px !== G.camPx) { G.camPx = px; UI.world.style.transform = `translate3d(${px}px,0,0)`; UI.hills.style.transform = `translate3d(${(px * .4).toFixed(1)}px,0,0)`; }
}
// the partner outside the view: a little tag at that edge, which walks you to them
function edges() {
  const b = P[peerK()], vis = G.VW / (G.W / 100);
  const side = !G.partner.on ? '' : b.x < G.camX + 2 ? 'l' : b.x > G.camX + vis - 2 ? 'r' : '';
  if (side !== G.edge) {
    G.edge = side;
    UI.edge.hidden = !side;
    if (side) {
      UI.edge.className = 'hm-edge hm-edge-' + side; UI.edge.style.top = (G.top + G.H * .5).toFixed(0) + 'px';
      UI.edge.innerHTML = side === 'l' ? `‹ ${esc(nameOf(peerK()))}` : `${esc(nameOf(peerK()))} ›`;
      UI.edge.setAttribute('aria-label', `${nameOf(peerK())} 在${where(b)}，点一下走过去`);
    }
  }
}
const ago = (t) => { const h = (Date.now() - t) / 3600e3; return h < 24 ? `${Math.max(1, Math.round(h))} 小时前` : `${Math.round(h / 24)} 天前`; };
function status() {
  if (!UI.status) return;
  sitLabel();
  const o = peerK(), a = P[meK()], b = P[o];
  const same = where(a) === where(b);
  let s;
  if (!API.online) s = `你在${where(a)} · 登录后 ${esc(nameOf(o))} 才会一起来`;
  else if (!G.partner.on && b.zAway) s = `🌙 ${esc(nameOf(o))} 在睡觉 · ${hhmm(b.zAway.zt || b.zAway.at)} 睡下的 · 你在${where(a)}`;
  else if (!G.partner.on) { const saved = (G.view.pos || {})[CHAR[o]], heard = G.partner.last, pos = heard && (!saved || heard.at >= saved.at) ? heard : saved; s = `${esc(nameOf(o))} 不在家${pos && pos.at ? ` · 上次在${pos.z ? `床上 · ${ago(pos.at)}` : where({ x: pos.x, fi: pos.f ? 1 : 0 })}` : ''} · 你在${where(a)}`; }
  else s = same ? `和 ${esc(nameOf(o))} 都在${where(a)} 💞` : `你在${where(a)} · ${esc(nameOf(o))} 在${where(b)}`;
  UI.status.innerHTML = `<i class="hm-dot${G.partner.on ? ' on' : ''}"></i><span>${s}</span>`;
  // 💞 互动 shows up when you are next to your partner — it is the thing to do then, and one less button otherwise
  actsButton();
  controls();
}
// the stairs button: only in the two-storey house, and it says which way you'd go
function controls() {
  if (!UI.stairs || !P.cs) return;
  const L = LVS[G.lv], a = P[meK()], up = a.fi !== 1;
  UI.stairs.hidden = !L.stairs;
  UI.stairs.dataset.go = up ? 'up' : 'down';
  UI.stairs.innerHTML = up ? '<i>⬆</i><span>上楼</span>' : '<i>⬇</i><span>下楼</span>';
  UI.stairs.setAttribute('aria-label', up ? '上楼' : '下楼');
}

/* ── level, coins, shop ───────────────────────────────────────────────────────────────────────── */
function setLevel(lv, celebrate) {
  G.lv = lv;
  for (const k of ['cs', 'yy']) if (P[k]) { P[k].sit = -1; P[k].sitWant = -1; }
  for (const a of [P.cs, P.yy, pet].filter(Boolean)) { if (!(a.fi >= 0 && a.fi < LVS[lv].floors.length)) { a.fi = 0; a.y = G0; } [a.x, a.y] = clampPos(a.x, a.y, a.fi); a.path = []; a.after = null; a.hv = null; }
  G.hold = null;
  renderHouse(); onResize(); G.camT = null; renderPanel(); status();
  if (celebrate) { say(`🏠 ${LVS[lv].name}盖好了：${lv === 2 ? '多了卧室和宠物小屋，花园 3 个花盆' : '多了厨房、楼梯、二楼卧室和阳台，池塘也有了'}`); fx(P[meK()].x, P[meK()].y - 18, '🎉'); }
}
function renderCoins() { if (UI.coins) { let c = 0; try { c = API.coins(); } catch (e) {} UI.coins.innerHTML = `🪙 ${c}<span class="hm-coinq" aria-hidden="true">?</span>`; } }
async function buy(id) {
  const dz = !HOUSE[id] && dzDef(id), it = HOUSE[id] || (dz && dz.key ? { n: DECO[dz.key].n, e: DECO[dz.key].e, price: DECO[dz.key].price, dz: dz.key } : null);
  if (!it || owns(id)) return;
  if (it.needs && !owns(it.needs)) return say(`先${HOUSE[it.needs].n}`);
  if (it.fest && !festWin(it.fest, G.today).on) return say(`${FESTS[it.fest].n}的时候才卖`);
  let c = 0; try { c = API.coins(); } catch (e) {}
  if (c < it.price) return say(`🪙 小窝币不够，还差 ${it.price - c} · 收花也能攒`);
  const btn = G.sheet && G.sheet.querySelector(`[data-buy="${id}"]`);
  if (btn) { btn.disabled = true; btn.textContent = '…'; }
  let ok = false;
  try { ok = await API.buy(id, { name: it.n, icon: it.e, price: it.price }); } catch (e) { ok = false; }
  if (!G.open) return;
  if (!ok) { say('没买成，网络好像不太好，再试一次'); renderPanel(); return; }
  renderCoins();
  // a new house is something to look at: the sheet gets out of the way (the shop stays open for more)
  if (it.lv) { closeSheet(); setLevel(levelOf(), true); send('lv', { lv: G.lv }); }
  else if (it.dz) { renderPanel(); renderDeco(); say(`${it.e} ${it.n}买好了 · 点「去摆」放进家里`); send('own', { id }); }
  else { renderHouse(); renderPanel(); say(`${it.e} ${it.n}放好了${it.fest ? `，以后每年${FESTS[it.fest].n}都会摆出来` : ''}`); send('own', { id }); }
}

/* ── the sheets behind the buttons: 玩法 / 花园 / 房子 / 小店 ──────────────────────────────────── */
const SHEETS = {
  help: { t: '❓ 怎么玩', html: () => helpHtml() },
  garden: { t: '🌱 花园', html: () => gardenHtml() },
  house: { t: '🏠 房子', html: () => houseHtml() },
  shop: { t: '🎁 小店', html: () => shopHtml() },
};
// an open sheet follows what happens behind it (a flower picked, a partner's upgrade…)
function renderPanel() {
  const k = G.sheetKind;
  if (!G.sheet || !SHEETS[k]) return;
  const body = G.sheet.querySelector('.hm-sheet-body'), top = body.scrollTop;
  body.innerHTML = SHEETS[k].html();
  body.scrollTop = top;
}
function openSheet(kind) {
  const S = SHEETS[kind]; if (!S) return;
  sheetShell(kind, S.t, S.html());
  $$('.hm-mbtn', UI.root).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sheet === kind)));
}
function sheetShell(kind, title, html) {
  closeSheet();
  const sh = document.createElement('div');
  sh.className = 'hm-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', title.replace(/^\S+\s/, ''));
  sh.innerHTML = `<div class="hm-sheet-in"><div class="hm-sheet-top"><b>${title}</b><button type="button" class="hm-x" data-a="close-sheet" aria-label="关闭">✕</button></div><div class="hm-sheet-body">${html}</div></div>`;
  sh.addEventListener('click', (e) => { if (e.target === sh) closeSheet(); });
  UI.root.appendChild(sh); G.sheet = sh; G.sheetKind = kind;
  hideHint();
  return sh;
}
function helpHtml() {
  const o = esc(nameOf(peerK()));
  return `<div class="hm-help">
    <section><h4>👣 走路</h4><p>点地板，就走过去：左右、往里、往外都可以。按住左下角的摇杆，往哪边推就往哪边走（往上推是往屋里走）。走到后面人会小一点，可以走到沙发和桌子后面；房间之间要从靠前的门口过。房子比屏幕大的时候，画面会跟着你走。两层小楼按 ⬆ 上楼 / ⬇ 下楼，或者直接点楼上。</p></section>
    <section class="hm-keys"><h4>⌨️ 电脑键盘</h4><p><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> 或 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 按住走路（两个一起按是斜着走）· <kbd>F</kbd> 上下楼 · <kbd>空格</kbd> 下一步 · <kbd>E</kbd> 浇水 / 收花 / 种花 · <kbd>H</kbd> 抱抱 · <kbd>L</kbd> 牵手 / 放手 · <kbd>J</kbd> 招手 · <kbd>K</kbd> 坐下 · <kbd>1</kbd>–<kbd>4</kbd> 玩法 / 花园 / 房子 / 小店 · <kbd>Esc</kbd> 关掉</p></section>
    <section><h4>🌱 种花</h4><p>点空花盆选种子，种子不用买。<b>每人每天给每盆花浇一次水</b>，你和 ${o} 都浇的那天长两格，长满 5 格开花：一个人要 5 天，两个人一起 3 天。<b>三天没人浇会蔫</b>，浇一下就好（那一次不长）。</p>
      <p>开了花点一下收进图鉴：宠物 <b>+${PICK_EXP} EXP</b>，小窝币 <b>+${PICK_EXP / 2}</b>。收满 3 / 6 / 10 / 15 朵会解锁新种子；节日还有限定种子。</p></section>
    <section><h4>💞 一起</h4><p>两个人都打开「我们的家」的时候，对方手机上马上看到你走路、浇水、收花。走到 ${o} 身边点 💞 互动：抱抱、亲亲、击掌、牵手（牵着手谁走，另一个就跟着走）；客厅有沙发就能一起 🛋️ 坐下。宠物跟着最后走动的那个人。</p></section>
    <section><h4>🏠 房子</h4><p>客厅就是你们的小窝，家具摆在哪这里就在哪。在「🏠 房子」里用小窝币升级成小平房、两层小楼（和小窝的家具同一个钱包）。</p></section>
    <section><h4>🎨 布置</h4><p>一直有东西卖：花园里的（秋千、樱花树、喷泉……）在「🎁 小店」，屋里和墙上的（钢琴、地毯、挂画……）在「🏠 房子」。买了以后在「🏠 房子 › 🎨 布置」里摆：点一下选中，按住拖到想放的地方——花园、门前的草地、每个房间的地上，画和串灯挂在墙上；可以 ↔ 翻转、↶ 收起。两个人看到的是同一个家，一个在摆的时候，另一个看得到它在动。电脑上用方向键挪、F 翻转、Delete 收起。</p></section>
    <section><h4>🎁 节日</h4><p>节日那几天，家里自己换上节日的样子。「🎁 小店」卖节日装饰，买了以后每年这个节日都会自己摆出来。</p></section>
  </div>`;
}
function gardenHtml() {
  const L = LVS[G.lv], v = G.view, o = esc(nameOf(peerK()));
  const rows = L.pots.map((_, i) => {
    const q = potInfo(i);
    let what, today, cls = '';
    if (q.empty) { what = '空花盆'; today = '点一下种花'; cls = ' hm-pr-empty'; }
    else {
      const steps = Array.from({ length: 5 }, (_, k) => `<i class="${k < q.g.stage ? 'on' : ''}"></i>`).join('');
      what = `${q.seed.e} ${q.seed.n}<span class="hm-steps" aria-label="长到第 ${q.g.stage} 格，共 5 格">${steps}</span>`;
      today = q.bloom ? '开花了 · 点一下收' : q.g.wilted ? '蔫了 · 快浇水救救它' : `今天：你${q.mine ? ' 💧' : ' 还没浇'} · ${o}${q.theirs ? ' 💧' : ' 还没浇'}`;
      if (q.bloom) cls = ' hm-pr-bloom'; else if (q.g.wilted) cls = ' hm-pr-wilt'; else if (q.thirsty) cls = ' hm-pr-thirsty';
    }
    return `<button type="button" class="hm-prow${cls}" data-pot="${i}"><span class="hm-pn">${i + 1}</span><span class="hm-pw">${what}</span><span class="hm-pt">${today}</span></button>`;
  }).join('');
  const album = SEED_ORDER.map(k => {
    const s = SEEDS[k], n = v.album[k] || 0, st = seedState(k, G.today);
    return `<div class="hm-alb${n ? ' got' : ''}${st.ok ? '' : ' locked'}"><span class="hm-ae" aria-hidden="true">${potSvg({ seed: k, w: {} }, { stage: 5 }, false)}</span><b>${s.n}</b><span>${n ? `收了 ${n} 朵` : st.ok ? (s.fest ? `${FESTS[s.fest].n}限定 · 现在能种` : '现在能种') : st.why}</span></div>`;
  }).join('');
  return `<p class="hm-how">点一盆花，就走过去浇水、种花或者收花。每人每天每盆浇一次，<b>两个人都浇长得更快</b>；三天没人浇会蔫。开花收进图鉴：宠物 <b>+${PICK_EXP} EXP</b>，小窝币 +${PICK_EXP / 2}。</p>
    <div class="hm-prows">${rows}</div>
    <div class="hm-go2"><button type="button" class="hm-wide" data-go="garden">🌷 走去花园</button><button type="button" class="hm-wide" data-go="living">🛋️ 回客厅</button></div>
    <div class="hm-sumline">🌸 一共收了 <b>${v.picked || 0}</b> 朵花${(v.log || []).length ? ` · 最近一朵：${esc(nameOf(KEY[v.log[v.log.length - 1][1]] || 'cs'))} 收的${(SEEDS[v.log[v.log.length - 1][2]] || {}).n || '花'}` : ''}</div>
    <h4 class="hm-h4">花园图鉴</h4><div class="hm-albs">${album}</div>`;
}
function houseHtml() {
  const tab = HOUSE_TABS.some(t => t[0] === G.houseTab) ? G.houseTab : 'lv';
  if (tab !== 'lv') return tabsHtml(HOUSE_TABS, tab, 'house-tab') + decoCards(tab);
  let c = 0; try { c = API.coins(); } catch (e) {}
  const lvRow = (lv) => {
    const L = LVS[lv], id = lv === 2 ? 'hm_lv2' : lv === 3 ? 'hm_lv3' : '', it = HOUSE[id];
    const have = lv <= G.lv, next = lv === G.lv + 1;
    const desc = lv === 1 ? '客厅和一个 2 盆花的小花园' : it.tip;
    const btn = have ? `<span class="hm-have">${lv === G.lv ? '现在住这里' : '住过 ✓'}</span>`
      : next ? `<button type="button" class="hm-buy" data-buy="${id}"${c < it.price ? ' disabled' : ''}>${c < it.price ? `还差 🪙 ${it.price - c}` : `升级 🪙 ${it.price}`}</button>`
      : `<span class="hm-have">先升到 Lv${lv - 1}</span>`;
    return `<div class="hm-lvc${have ? ' have' : ''}${lv === G.lv ? ' cur' : ''}"><b>Lv${lv} ${L.name}</b><span>${desc}</span>${btn}</div>`;
  };
  return `${tabsHtml(HOUSE_TABS, 'lv', 'house-tab')}<div class="hm-lvs">${[1, 2, 3].map(lvRow).join('')}</div>
    <p class="hm-how">升级用小窝币，和小窝的家具是同一个钱包：宠物长大会攒，花园收花也会攒。两个人谁升级都一样，房子是你们两个的。</p>
    <button type="button" class="hm-wide" data-a="arr">🎨 布置我们的家（花园、门前、屋里、墙上）</button>
    <button type="button" class="hm-wide" data-a="nest">🐾 去${esc((API.nestName && API.nestName()) || '小窝')}（花园的宠物屋也能进去）</button>`;
}
function festShopHtml() {
  let c = 0; try { c = API.coins(); } catch (e) {}
  const on = Object.keys(FESTS).filter(f => festWin(f, G.today).on);
  const items = Object.keys(HOUSE).filter(id => !HOUSE[id].lv && (!HOUSE[id].fest || on.includes(HOUSE[id].fest)));
  const stored = Object.keys(HOUSE).filter(id => HOUSE[id].fest && !on.includes(HOUSE[id].fest) && owns(id));
  const card = (id) => {
    const it = HOUSE[id], have = owns(id), w = it.fest ? festWin(it.fest, G.today) : null, poor = c < it.price;
    const tags = [it.fest ? (w.on ? `<span class="hm-tagx">${FESTS[it.fest].n}限定 · 还有 ${w.left} 天</span>` : `<span class="hm-tagx">${FESTS[it.fest].n}</span>`) : '', have && it.fest ? `<span class="hm-tagx keep">每年${FESTS[it.fest].n}摆出来</span>` : ''].join('');
    const label = have ? '已经是你们的 ✓' : poor ? `还差 🪙 ${it.price - c}` : `买 🪙 ${it.price}`;
    return `<div class="hm-item"><span class="hm-em">${it.e}</span><b>${it.n}</b>${it.tip ? `<span class="hm-tip">${it.tip}</span>` : ''}<div class="hm-tags">${tags}</div><button type="button" class="hm-buy" data-buy="${id}"${have || poor || (it.fest && !w.on) ? ' disabled' : ''}>${label}</button></div>`;
  };
  const seeds = SEED_ORDER.filter(k => SEEDS[k].fest && festWin(SEEDS[k].fest, G.today).on);
  const next = nextFest();
  return `<p class="hm-how">${on.length ? `${on.map(f => FESTS[f].e + ' ' + FESTS[f].n).join('、')}的节日小店开了：限定的东西只在这几天卖，买了以后每年这个节日自己摆出来。到了节日那天，家里还会自己换上节日的样子。` : `平常日子也有能买的东西。${next ? `下一个节日：${FESTS[next.id].e} ${FESTS[next.id].n}，还有 ${next.in} 天开卖。` : ''}`}</p>
    ${seeds.length ? `<p class="hm-how">🌱 ${seeds.map(k => SEEDS[k].n).join('、')}种子现在可以种（不用买，点空花盆就能选）。</p>` : ''}
    <div class="hm-items">${items.map(card).join('')}</div>
    ${stored.length ? `<p class="hm-how">📦 收起来的节日装饰，到时候自己摆出来：${stored.map(id => `${HOUSE[id].e} ${HOUSE[id].n}（${FESTS[HOUSE[id].fest].n}）`).join('、')}</p>` : ''}`;
}
// the next festival whose shop is not open yet, and how many days until it opens (a week before it)
function nextFest() {
  for (let i = 1; i <= 400; i++) {
    const t = themesAt(addDays(G.today, i)).find(t => !festWin(t.id, G.today).on);
    if (t) return { id: t.id, in: Math.max(1, i - 7) };
  }
  return null;
}
// the seed picker, over the house
function openSeeds(i) {
  const opts = SEED_ORDER.map(k => ({ k, s: SEEDS[k], st: seedState(k, G.today) }));
  const sh = sheetShell('seeds', `🌱 ${i + 1} 号花盆种什么？`,
    `<div class="hm-seeds">${opts.map(({ k, s, st }) => `<button type="button" class="hm-seed" data-seed="${k}" data-pot-i="${i}"${st.ok ? '' : ' disabled'}><span class="hm-ae" aria-hidden="true">${potSvg({ seed: k, w: {} }, { stage: 5 }, false)}</span><b>${s.n}</b><span>${st.ok ? (s.fest ? `${FESTS[s.fest].n}限定` : s.tip || '每天浇水') : st.why}</span></button>`).join('')}</div>
    <p class="hm-how">种子不用买。种下以后每天浇水，${esc(nameOf(peerK()))} 也浇会长得更快。</p>`);
  const first = sh.querySelector('.hm-seed:not([disabled])'); if (first) first.focus();
}
function closeSheet() {
  if (G.sheet) { G.sheet.parentNode && G.sheet.parentNode.removeChild(G.sheet); G.sheet = null; G.sheetKind = ''; }
  if (UI.root) $$('.hm-mbtn', UI.root).forEach(b => b.setAttribute('aria-pressed', 'false'));
}

/* ── styles (scoped: every class starts with hm-, §1.1) ───────────────────────────────────────── */
function css() {
  if (document.getElementById('hm-style')) return;
  const st = document.createElement('style'); st.id = 'hm-style';
  st.textContent = `
.hm-root[hidden],.hm-root [hidden]{display:none!important}
.hm-root{--hm-ink:#3A2F4F;--hm-sub:#5E5378;--hm-line:rgba(150,120,190,.26);--hm-solid:#FFFFFF;--hm-glass:rgba(255,255,255,.88);--hm-sh:0 6px 16px -9px rgba(60,40,110,.55);--hm-pink:#E0508F;--hm-pink-ink:#B23A72;--hm-pink-soft:#FFE3EE;--hm-blue-ink:#2D65A3;--hm-blue-soft:#E1ECFA;--hm-mint:#2F8A5C;--hm-mint-soft:#E2F5EA;--hm-gold:#9A5C12;--hm-gold-soft:#FFF1D6;--hm-sky1:#A7D8F5;--hm-sky2:#E4F4FC;--hm-grass1:#9BD08A;--hm-grass2:#7DBE74;--hm-u:4px;
  position:fixed;inset:0;z-index:150;overflow:hidden;color:var(--hm-ink);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;overscroll-behavior:none}
html[data-theme="dark"] .hm-root{--hm-ink:#F0EAF8;--hm-sub:#CFC5E6;--hm-line:rgba(190,170,230,.24);--hm-solid:#2E284A;--hm-glass:rgba(40,34,68,.88);--hm-sh:0 6px 16px -9px rgba(0,0,0,.8);--hm-pink:#FF7FB0;--hm-pink-ink:#FFA3C8;--hm-pink-soft:rgba(255,127,176,.18);--hm-blue-ink:#A6CBFF;--hm-blue-soft:rgba(127,176,240,.18);--hm-mint:#8FE0B4;--hm-mint-soft:rgba(127,216,168,.16);--hm-gold:#FFC266;--hm-gold-soft:rgba(255,194,102,.16);--hm-grass1:#8CC47D;--hm-grass2:#6FAE67}
@media (prefers-reduced-motion:no-preference){.hm-root{animation:hm-in .28s ease-out}}
@keyframes hm-in{from{opacity:0}}
:where(.hm-root) button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.hm-root button:focus-visible,.hm-scene:focus-visible,.hm-pot:focus-visible{outline:3px solid #3F7FC4;outline-offset:2px}
/* the screen: sky, a strip of lawn under everything, and the house standing on it */
.hm-scene{position:absolute;inset:0;overflow:hidden;cursor:pointer;background:linear-gradient(180deg,var(--hm-sky1),var(--hm-sky2) 78%);contain:layout paint}
.hm-scene.hm-dusk{background:linear-gradient(180deg,#F6A98C,#FFE3C9 78%)}
.hm-scene.hm-night{background:linear-gradient(180deg,#121637,#2B2D63 78%)}
.hm-sky{position:absolute;left:0;right:0;pointer-events:none}
.hm-skyfx{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2}
.hm-ground{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(180deg,var(--hm-grass1),var(--hm-grass2))}
.hm-night .hm-ground{background:linear-gradient(180deg,#3E6E52,#2F5A44)}
.hm-s-winter .hm-ground{background:linear-gradient(180deg,#DDEBD8,#BFD8BC)}
.hm-night.hm-s-winter .hm-ground{background:linear-gradient(180deg,#5B7A70,#4A665E)}
.hm-f-xmas .hm-ground{background:linear-gradient(180deg,#FFFFFF,#E9F1FA)}
.hm-night.hm-f-xmas .hm-ground{background:linear-gradient(180deg,#D3DBE8,#BFC9D9)}
.hm-band{position:absolute;left:0;top:0;width:100px;height:75px}
.hm-lay{position:absolute;inset:0;will-change:transform}
.hm-abs{position:absolute}
.hm-unsized .hm-band,.hm-unsized .hm-ground,.hm-unsized .hm-sky{display:none}
.hm-sun{position:absolute;right:8%;top:10%;width:clamp(34px,10vmin,64px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 40% 38%,#FFFCEB,#FFE89A 52%,#FFD66E);box-shadow:0 0 16px 6px rgba(255,238,170,.65),0 0 64px 30px rgba(255,238,170,.28)}
.hm-dusk .hm-sun{top:46%;background:radial-gradient(circle at 42% 40%,#FFE2B8,#FFB06A 55%,#FF8F4E);box-shadow:0 0 18px 8px rgba(255,170,100,.55),0 0 70px 34px rgba(255,150,90,.25)}
.hm-night .hm-sun{background:#F4EDCA;box-shadow:0 0 0 8px rgba(244,237,202,.15)}
.hm-scene.hm-f-midautumn.hm-night .hm-sun{width:clamp(56px,16vmin,104px);background:#FFE08A;box-shadow:0 0 26px 10px rgba(255,214,120,.5)}
.hm-sky{--hm-cl1:#FFFFFF;--hm-cl2:#F1F5FA;--hm-cl3:#BFCEE2}
.hm-dusk .hm-sky{--hm-cl1:#FFF1E4;--hm-cl2:#F8C3AE;--hm-cl3:#B4879F}
.hm-night .hm-sky{--hm-cl1:#4E5888;--hm-cl2:#363F70;--hm-cl3:#232A52}
.hm-cloud{position:absolute;height:auto;aspect-ratio:240/96;overflow:visible;opacity:.96}
.hm-night .hm-cloud{opacity:.55}
/* 🔊 音箱 · 💻 电脑 · 🎹 小钢琴 (every class hm-av- / hm-piano-, §1.1) */
.hm-dz-item[data-av]{pointer-events:auto;cursor:pointer}
.hm-dz-on .hm-dz-item[data-av]{cursor:grab}
.hm-av-on .hm-av-led{fill:#FF6FA8;filter:drop-shadow(0 0 2px #FF6FA8)}
.hm-av-note{position:absolute;bottom:62%;font-style:normal;font-weight:900;font-size:calc(var(--hm-u,4px)*4);line-height:1;pointer-events:none;text-shadow:0 0 6px rgba(255,255,255,.7);opacity:0}
.hm-dz-item[data-av]{overflow:visible}
@media (prefers-reduced-motion:no-preference){
  .hm-av-on .hm-av-woof{transform-box:fill-box;transform-origin:50% 50%;animation:hm-av-beat var(--hm-beat,.55s) ease-out infinite}
  .hm-av-note{animation:hm-av-rise 2.2s ease-out forwards}
  .hm-pet.hm-groove:not(.hm-walk) .hm-pin>svg{transform-origin:50% 100%;animation:hm-av-groove calc(var(--hm-beat,.55s)*2) ease-in-out infinite alternate}
  .hm-ch.hm-dance .hm-bd{animation:hm-av-dance calc(var(--hm-beat,.55s)*2) ease-in-out infinite alternate!important}
  .hm-ch.hm-dance .hm-hr,.hm-ch.hm-dance .hm-hl{animation:hm-av-arms calc(var(--hm-beat,.55s)*2) ease-in-out infinite alternate}
  .hm-ch.hm-dance .hm-hl{animation-delay:calc(var(--hm-beat,.55s)*-1)}
  .hm-av-run .hm-av-fr{transform-box:fill-box;transform-origin:50% 50%;animation:hm-av-fr 12s linear infinite;animation-delay:calc(var(--i) * -3s)}
  .hm-av-live{animation:hm-av-blink 1.4s ease-in-out infinite}
  .hm-ch.hm-dance .hm-f1{animation:hm-step var(--hm-beat,.55s) ease-in-out infinite}
  .hm-ch.hm-dance .hm-f2{animation:hm-step var(--hm-beat,.55s) ease-in-out calc(var(--hm-beat,.55s)*-.5) infinite}
  .hm-pet.hm-pdance .hm-pin>svg{transform-origin:50% 100%;animation:hm-pdance var(--hm-beat,.55s) ease-in-out infinite alternate!important}
  .hm-av-bars rect{transform-box:fill-box;transform-origin:50% 100%;animation:hm-av-bar .5s ease-in-out infinite alternate;animation-delay:calc(var(--i)*-.13s)}
}
@keyframes hm-av-beat{0%{transform:scale(1.08)}55%,100%{transform:scale(1)}}
@keyframes hm-av-rise{0%{opacity:0;transform:translate(0,0) rotate(-8deg)}18%{opacity:1}100%{opacity:0;transform:translate(18%,-160%) rotate(10deg)}}
@keyframes hm-av-groove{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}
@keyframes hm-av-dance{from{transform:translateY(0) rotate(-9deg)}to{transform:translateY(-7%) rotate(9deg)}}
@keyframes hm-av-fr{0%{opacity:0;transform:scale(1.03)}5%{opacity:1}25%{opacity:1;transform:scale(1.14)}30%{opacity:0;transform:scale(1.16)}100%{opacity:0;transform:scale(1.16)}}
@keyframes hm-av-blink{50%{opacity:.25}}
.hm-av-run .hm-av-fr{opacity:0}
.hm-av-prog{transform-box:fill-box;transform-origin:0 50%;transform:scaleX(var(--p,0))}
@keyframes hm-pdance{from{transform:translateY(0) rotate(-8deg)}to{transform:translateY(-10%) rotate(8deg)}}
@keyframes hm-av-arms{from{transform:rotate(-40deg)}to{transform:rotate(-110deg)}}
@keyframes hm-av-bar{from{transform:scaleY(.35)}to{transform:scaleY(1)}}
/* what is playing, under the menus: tap it for the screen; ⏸ and 🔊 for this phone */
.hm-av-now{position:absolute;z-index:31;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;max-width:calc(100% - 24px);padding:5px 6px 5px 6px;border-radius:999px;background:rgba(43,34,69,.92);color:#F4EEFF;box-shadow:0 8px 20px -10px rgba(0,0,0,.6)}
.hm-av-now[hidden]{display:none}
.hm-av-now .hm-av-t{border:0;background:none;color:inherit;font-weight:600;font-size:13.5px;line-height:1.2;font-family:inherit;padding:6px 8px;min-height:34px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:62vw;text-align:left}
.hm-av-now button:not(.hm-av-t){border:0;width:34px;height:34px;flex:none;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:14px}
.hm-av-now button[data-a="av-pp"]{background:#FF8FB3;color:#2A1020}
.hm-av-now.hm-av-tv{background:rgba(224,80,143,.95)}
.hm-av-now.hm-av-tap .hm-av-t::after{content:' · 点一下听';color:#FFD3E2}
/* the computer's big screen */
.hm-av-mon{position:absolute;inset:0;z-index:70;display:grid;align-content:center;justify-items:center;padding:calc(10px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));background:rgba(20,14,40,.55)}
.hm-av-mon[hidden]{display:none}
.hm-av-frame{width:min(560px,100%);display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;max-height:100%;min-height:0;min-width:0}
.hm-av-bez{width:100%;min-width:0;grid-template-columns:minmax(0,1fr);box-sizing:border-box;background:#F8B7CC;border:3px solid #E58AAB;border-radius:22px;padding:9px;box-shadow:0 18px 40px -18px rgba(60,20,60,.6),inset 0 2px 0 rgba(255,255,255,.5);min-height:0;display:grid}
.hm-av-scrn{min-width:0;grid-template-columns:minmax(0,1fr);background:#2B2245;border-radius:13px;padding:9px 11px 12px;display:grid;grid-template-rows:auto minmax(0,1fr);gap:8px;color:#F4EEFF;min-height:0;max-height:calc(100dvh - 90px)}
.hm-av-stand{width:22%;height:12px;background:#E58AAB;clip-path:polygon(14% 0,86% 0,100% 100%,0 100%)}
.hm-av-base{width:40%;height:7px;border-radius:5px;background:#D9739A}
.hm-av-top{display:flex;align-items:center;gap:6px}
.hm-av-tabs{display:flex;gap:4px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
.hm-av-tab{flex:none;border:0;border-radius:999px;padding:6px 10px;min-height:34px;font-weight:700;font-size:13px;line-height:1;font-family:inherit;background:rgba(255,255,255,.08);color:#BDB2DA;white-space:nowrap}
.hm-av-tab.on{background:#FF8FB3;color:#2A1020}
.hm-av-x{border:0;width:34px;height:34px;flex:none;border-radius:50%;background:rgba(255,255,255,.12);color:#F4EEFF;font-size:15px}
.hm-av-pane{min-width:0;overflow-y:auto;overscroll-behavior:contain;display:grid;gap:9px;align-content:start;min-height:0;padding-right:2px}
.hm-av-now2{display:grid;grid-template-columns:60px minmax(0,1fr);gap:12px;align-items:center}
.hm-av-cover svg{width:60px;height:60px;display:block}
.hm-av-tt b{display:block;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hm-av-tt small{color:#BDB2DA;font-size:12.5px}
.hm-av-bar{height:5px;border-radius:3px;background:rgba(255,255,255,.14);position:relative;margin-top:6px}
.hm-av-bar i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:3px;background:#FF8FB3}
.hm-av-times{display:flex;justify-content:space-between;font-size:11.5px;color:#BDB2DA;margin-top:3px;font-variant-numeric:tabular-nums}
.hm-av-ctl{display:flex;justify-content:center;gap:8px}
.hm-av-ctl button{border:0;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.1);color:#fff;font-size:16px}
.hm-av-ctl button.big{width:48px;height:48px;background:#FF8FB3;color:#2A1020;font-size:19px}
.hm-av-chips{display:flex;flex-wrap:wrap;gap:6px}
.hm-av-chip{font-size:12.5px;padding:4px 10px;border-radius:999px;background:rgba(143,227,255,.12);color:#CFF4FF}
.hm-av-chip.p{background:rgba(255,143,179,.14);color:#FFD3E2}
.hm-av-h{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:700;color:#BDB2DA;letter-spacing:.04em;margin-top:2px}
.hm-av-add{border:0;font-weight:700;font-size:12.5px;font-family:inherit;color:#2A1020;background:#FF8FB3;border-radius:999px;padding:5px 11px;min-height:30px}
.hm-av-list{display:grid;gap:2px}
.hm-av-hb{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.hm-av-ed{background:rgba(255,255,255,.12);color:#F3EEFF}
.hm-av-edh{font-size:13px;color:#FFD2E1}
.hm-av-ck{width:22px;height:22px;border-radius:7px;border:2px solid #FF8FB3;background:#FF8FB3;color:#2A1020;display:grid;place-items:center;font-size:13px;font-weight:900;line-height:1;animation:hm-av-ck .22s ease-out}
@keyframes hm-av-ck{0%{transform:scale(.6)}70%{transform:scale(1.15)}100%{transform:scale(1)}}
.hm-av-row.off .hm-av-ck{animation:none}
.hm-av-er>button:first-child{grid-template-columns:22px minmax(0,1fr) auto}
.hm-av-nm{display:grid;min-width:0;line-height:1.3}
.hm-av-nm b,.hm-av-nm small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hm-av-nm small{font-size:11.5px}
.hm-av-ren input:focus{outline:2px solid #FFD2E1;outline-offset:1px}
.hm-av-all{border:0;background:none;color:#FFB3CB;font:inherit;font-size:12.5px;font-weight:700;padding:4px 6px;min-height:30px;border-radius:8px}
.hm-av-scrn{position:relative}
.hm-av-say{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:3;width:max-content;max-width:calc(100% - 24px);background:#FFE3EC;color:#3A1430;font-weight:800;font-size:13px;line-height:1.4;padding:7px 14px;border-radius:99px;box-shadow:0 8px 22px -8px rgba(0,0,0,.65);pointer-events:none;text-align:center;animation:hm-av-say .2s ease-out}
@keyframes hm-av-say{from{opacity:0;transform:translate(-50%,6px)}to{opacity:1;transform:translate(-50%,0)}}
@media (prefers-reduced-motion:reduce){.hm-av-say{animation:none}}
@media (prefers-reduced-motion:reduce){.hm-av-ck{animation:none}}
.hm-av-row.off .hm-av-ck{background:none;border-color:#7E75A3}
.hm-av-row.off b,.hm-av-row.off small{opacity:.55}
.hm-av-ren{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px;border-radius:9px;background:rgba(255,143,179,.12)}
.hm-av-ren input{flex:1 1 160px;min-width:0;font:inherit;font-size:16px;color:#fff;background:rgba(0,0,0,.25);border:1.5px solid #FF8FB3;border-radius:8px;padding:7px 9px}
.hm-av-ren button{border:0;font:inherit;font-size:13px;font-weight:700;border-radius:999px;padding:6px 12px;min-height:34px;background:rgba(255,255,255,.12);color:#F3EEFF}
.hm-av-ren .hm-av-go{background:#FF8FB3;color:#2A1020}
.hm-av-ren .hm-av-ren0{flex-basis:100%;background:none;color:#BDB2DA;text-align:left;padding:2px 4px;min-height:28px}
.hm-av-row{display:flex;align-items:center;border-radius:9px}
.hm-av-row>button:first-child{flex:1;min-width:0;display:grid;grid-template-columns:22px minmax(0,1fr) auto auto;gap:8px;align-items:center;border:0;background:none;color:inherit;font-size:14px;font-family:inherit;text-align:left;padding:8px 6px;min-height:40px}
.hm-av-row.on{background:rgba(255,143,179,.14)}.hm-av-row.on b{color:#FF8FB3}
.hm-av-row b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hm-av-row small{color:#BDB2DA;font-size:12px;white-space:nowrap}
.hm-av-i{color:#BDB2DA;font-size:12.5px;text-align:center}
.hm-av-del{border:0;background:none;color:#BDB2DA;width:38px;height:38px;font-size:14px;flex:none}
.hm-av-note2{font-size:12.5px;color:#BDB2DA;margin:2px 0 0}
.hm-av-upf{display:grid;gap:6px;padding:10px;border-radius:12px;background:rgba(255,255,255,.07)}
.hm-av-upf label{display:grid;gap:4px;font-size:12.5px;color:#BDB2DA}
.hm-av-upf input{border:1.5px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:#fff;border-radius:10px;padding:8px 10px;font-size:15px;font-family:inherit}
.hm-av-upf small{color:#BDB2DA;font-size:12px}
.hm-av-uperr{color:#FFB3C8;font-size:13px;font-weight:700}
.hm-av-upb{display:flex;gap:8px}.hm-av-upb button{border:0;border-radius:999px;padding:8px 16px;font-weight:700;font-size:14px;font-family:inherit;background:rgba(255,255,255,.12);color:#fff}
.hm-av-go{border:0;font-weight:700;padding:8px 14px;border-radius:999px;background:#FF8FB3;color:#2A1020;font-family:inherit;font-size:13.5px;white-space:nowrap}
.hm-av-empty{font-size:13.5px;color:#BDB2DA;text-align:center;padding:14px 6px;margin:0}
.hm-av-photo{position:relative;border-radius:10px;overflow:hidden;border:4px solid #fff;background:#fff;aspect-ratio:4/3}
.hm-av-photo img{display:block;width:100%;height:100%;object-fit:cover}
.hm-av-photo span{display:none;position:absolute;inset:0;place-items:center;color:#67628A;font-size:13px;background:linear-gradient(135deg,#FFD3E2,#D9D2FF)}
.hm-av-photo.hm-av-dead span{display:grid}
.hm-av-cap{font-size:12.5px;color:#BDB2DA;text-align:center}
.hm-av-film{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px;border-radius:12px;background:rgba(255,255,255,.06)}
.hm-av-film .ic{width:48px;height:48px;border-radius:10px;display:grid;place-items:center;font-size:23px;background:linear-gradient(135deg,#FFB3CB,#B9A7F2)}
.hm-av-film b{display:block;font-size:14px}.hm-av-film small{color:#BDB2DA;font-size:12px}
.hm-av-lock{font-size:12px;color:#BDB2DA;white-space:nowrap}
.hm-av-url{display:flex;gap:6px}
.hm-av-url input{flex:1;min-width:0;border:1.5px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:#fff;border-radius:10px;padding:8px 10px;font-size:14px;font-family:inherit}
.hm-av-vid{position:relative;min-height:200px;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#141024;display:grid;place-items:center}
.hm-av-vid iframe,.hm-av-vid .hm-av-yt{position:absolute;inset:0;width:100%;height:100%;border:0}
.hm-av-vid .hm-av-empty{position:relative;z-index:1}
.hm-av-rxfly{position:absolute;inset:0;pointer-events:none;z-index:2}
.hm-av-rxfly span{position:absolute;bottom:8%;font-size:26px;animation:hm-av-rx 2.1s ease-out forwards}
@keyframes hm-av-rx{0%{opacity:0;transform:translateY(0) scale(.6)}15%{opacity:1;transform:scale(1.1)}100%{opacity:0;transform:translateY(-150px) scale(1)}}
.hm-av-rx{display:flex;gap:8px;justify-content:center;position:relative}
.hm-av-rx .hm-av-rxfly span{bottom:20%;animation:hm-tv-rx 1.8s ease-out forwards}
.hm-tv{position:absolute;z-index:66;display:flex;flex-direction:column;background:#241C3E;border-radius:14px;box-shadow:0 16px 36px -14px rgba(10,6,30,.8),0 0 0 2px rgba(255,170,205,.6)}
.hm-tv[hidden]{display:none}
.hm-tv-bar{flex:none;display:flex;align-items:center;gap:6px;height:34px;padding:0 4px 0 9px;color:#F6F0FF;font-size:13px;font-weight:800;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
.hm-tv-ic{flex:none;font-size:15px}
.hm-tv-t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hm-tv-b{flex:none;border:0;width:32px;height:28px;border-radius:9px;background:rgba(255,255,255,.14);color:#fff;font-size:15px;font-weight:900;cursor:pointer;display:grid;place-items:center}
.hm-tv-b:focus-visible{outline:2px solid #FF9EC0;outline-offset:1px}
.hm-tv-sz{touch-action:none;cursor:nwse-resize}
.hm-tv-box{position:relative;flex:none;overflow:hidden;background:#000;border-radius:0 0 13px 13px}
.hm-tv-box iframe{display:block;width:100%;height:100%;border:0}
.hm-tv-rx{position:absolute;left:0;right:0;bottom:100%;height:0;pointer-events:none}
.hm-tv-rx span{position:absolute;bottom:0;font-size:24px;animation:hm-tv-rx 1.8s ease-out forwards}
@keyframes hm-tv-rx{0%{opacity:0;transform:translateY(8px) scale(.6)}15%{opacity:1;transform:translateY(0) scale(1.1)}100%{opacity:0;transform:translateY(-46px) scale(1)}}
.hm-tv.hm-tv-side{flex-direction:row-reverse}
.hm-tv.hm-tv-side .hm-tv-bar{width:34px;height:auto;flex-direction:column;justify-content:flex-start;padding:7px 0;gap:7px}
.hm-tv.hm-tv-side .hm-tv-t{display:none}
.hm-tv.hm-tv-side .hm-tv-box{border-radius:13px 0 0 13px}
.hm-tv.hm-tv-dock{z-index:72;background:none;box-shadow:none;border-radius:10px}
.hm-av-open .hm-tv.hm-tv-mini{z-index:72}
.hm-tv.hm-tv-dock .hm-tv-bar{display:none}
.hm-tv.hm-tv-dock .hm-tv-box{border-radius:10px}
.hm-tv.hm-tv-drag{opacity:.92}
.hm-tv.hm-tv-drag .hm-tv-bar{cursor:grabbing}
.hm-tv.hm-tv-drag .hm-tv-box iframe{pointer-events:none}
/* the small window's frame — thin at the sides, a foot with grips — and the edges and corners that size it, all in the frame
   or just outside it, never over the player (YouTube asks for nothing in front of it) */
.hm-tv.hm-tv-mini{padding:0 6px 12px}
.hm-tv.hm-tv-mini.hm-tv-side{padding:6px 0 12px 6px}
.hm-tv.hm-tv-mini .hm-tv-box{border-radius:3px 3px 8px 8px}
.hm-tv.hm-tv-mini.hm-tv-side .hm-tv-box{border-radius:8px 3px 3px 8px}
.hm-tv-rs{position:absolute;z-index:3;display:none;touch-action:none}
.hm-tv.hm-tv-mini .hm-tv-rs{display:block}
.hm-tv-rs[data-c="tl"]{left:-14px;top:-14px;width:18px;height:18px;cursor:nwse-resize}
.hm-tv-rs[data-c="tr"]{right:-14px;top:-14px;width:18px;height:18px;cursor:nesw-resize}
.hm-tv-rs[data-c="t"]{left:4px;right:4px;top:-9px;height:9px;cursor:ns-resize}
.hm-tv-rs[data-c="l"]{left:-10px;top:4px;bottom:12px;width:16px;cursor:ew-resize}
.hm-tv-rs[data-c="r"]{right:-10px;top:34px;bottom:12px;width:16px;cursor:ew-resize}
.hm-tv.hm-tv-side .hm-tv-rs[data-c="r"]{top:4px;width:10px}
.hm-tv-rs[data-c="b"]{left:24px;right:24px;bottom:-10px;height:22px;cursor:ns-resize}
.hm-tv-rs[data-c="bl"]{left:-14px;bottom:-14px;width:38px;height:26px;cursor:nesw-resize}
.hm-tv-rs[data-c="br"]{right:-14px;bottom:-14px;width:38px;height:26px;cursor:nwse-resize}
.hm-tv-rs[data-c="bl"]::before,.hm-tv-rs[data-c="br"]::before{content:"";position:absolute;bottom:16.5px;width:10px;height:9px;opacity:.85;background:radial-gradient(circle,#FFC8DD 1.15px,transparent 1.55px) 0 0/3px 3px;transition:opacity .15s}
.hm-tv-rs[data-c="br"]::before{right:24px;clip-path:polygon(100% 0,100% 100%,0 100%)}
.hm-tv-rs[data-c="bl"]::before{left:24px;clip-path:polygon(0 0,100% 100%,0 100%)}
.hm-tv-rs:hover::before,.hm-tv.hm-tv-drag .hm-tv-rs::before{opacity:1}
.hm-tv.hm-tv-over .hm-tv-rs[data-c*="b"],.hm-tv.hm-tv-over .hm-tv-rs[data-c*="r"]{display:none}
@media (prefers-reduced-motion:reduce){.hm-tv-rx span,.hm-av-rx .hm-av-rxfly span{animation:hm-tv-rxs 1.6s linear forwards}}
@keyframes hm-tv-rxs{0%,70%{opacity:1}100%{opacity:0}}
.hm-av-rx button{border:0;width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.1);font-size:19px}
.hm-short .hm-av-scrn{max-height:calc(100dvh - 40px)}
.hm-short .hm-av-frame{width:min(640px,100%)}
.hm-short .hm-av-stand,.hm-short .hm-av-base{display:none}
.hm-short .hm-av-vid{min-height:200px;aspect-ratio:auto;height:200px}
/* 🎹 the keys (hm-piano: .hm-keys is ❓ 玩法's keyboard section, hidden on a phone) */
.hm-piano{position:absolute;z-index:60;left:50%;transform:translateX(-50%);bottom:calc(10px + env(safe-area-inset-bottom,0px));width:min(560px,calc(100% - 20px));padding:10px 10px 12px;border-radius:20px;background:var(--hm-solid);color:var(--hm-ink);box-shadow:0 -6px 24px -10px rgba(40,20,80,.45);display:grid;gap:8px}
.hm-piano[hidden]{display:none}
.hm-piano-top{display:flex;align-items:center;gap:8px}.hm-piano-top b{flex:1;font-size:14.5px}
.hm-piano-top button{border:0;min-width:38px;height:38px;border-radius:999px;background:var(--hm-line);color:var(--hm-ink);font-weight:700;font-size:14px;font-family:inherit;padding:0 10px}
.hm-piano-row{position:relative;display:grid;grid-template-columns:repeat(10,1fr);gap:3px;height:clamp(120px,22vh,170px);touch-action:none;user-select:none;-webkit-user-select:none}
.hm-kw{border:1.5px solid #CFC6DD;border-radius:0 0 9px 9px;background:linear-gradient(#fff,#F4F0FA);display:flex;align-items:flex-end;justify-content:center;padding-bottom:6px;font-size:11px;color:#8A83A6}
.hm-kb{position:absolute;top:0;width:6.4%;height:60%;border:0;border-radius:0 0 6px 6px;background:linear-gradient(#4A4560,#2E2A3C);z-index:1}
.hm-kw.down{background:linear-gradient(#FFD3E2,#FFB3CB)}.hm-kb.down{background:linear-gradient(#E0508F,#B9366F)}
.hm-piano-up .hm-ctl{display:none!important}
.hm-av-open .hm-todo,.hm-av-open .hm-av-now,.hm-av-open .hm-ctl{visibility:hidden}
.hm-av-nopc .hm-av-t{cursor:default}

/* the night sky: stars that twinkle, a faint Milky Way, the real moon, 流星 (every class hm-, §1.1) */
.hm-star{position:absolute;width:2px;height:2px;margin:-1px 0 0 -1px;border-radius:50%;background:#FFF8DC;display:none;box-shadow:0 0 3px rgba(255,248,220,.7)}
.hm-star.hm-st2{width:3px;height:3px;margin:-1.5px 0 0 -1.5px;box-shadow:0 0 5px 1px rgba(255,248,220,.55)}
.hm-star.hm-spk{width:11px;height:11px;margin:-5.5px 0 0 -5.5px;background:none;box-shadow:none}
.hm-star.hm-spk svg{display:block;width:100%;height:100%;fill:#FFF8E6;filter:drop-shadow(0 0 2.5px rgba(255,240,200,.95))}
.hm-night .hm-star{display:block}
.hm-milky{position:absolute;left:-15%;top:-4%;width:130%;height:50%;transform:rotate(-13deg);background:radial-gradient(50% 30% at 46% 50%,rgba(200,208,255,.15),rgba(200,208,255,.05) 55%,rgba(200,208,255,0) 76%);display:none;pointer-events:none}
.hm-night .hm-milky{display:block}
.hm-sun.hm-moon{background:none;box-shadow:none;filter:drop-shadow(0 0 10px rgba(244,237,202,.5))}
.hm-sun.hm-moon svg{display:block;width:100%;height:100%}
.hm-meteor{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;opacity:0;transform-origin:0 0}
.hm-meteor b{position:absolute;right:0;top:-1px;height:2px;border-radius:2px;background:linear-gradient(90deg,rgba(220,232,255,0),rgba(220,232,255,.5) 55%,#fff)}
.hm-meteor b::after{content:'';position:absolute;right:-2.5px;top:-2px;width:6px;height:6px;border-radius:50%;background:#fff;box-shadow:0 0 8px 3px rgba(196,216,255,.85)}
@media (prefers-reduced-motion:no-preference){
.hm-night .hm-star{animation:hm-tw var(--hm-tw,3.6s) ease-in-out var(--hm-td,0s) infinite}
.hm-night .hm-star.hm-spk{animation-name:hm-spk}
}
@keyframes hm-tw{0%,100%{opacity:.32;transform:scale(.75)}50%{opacity:1;transform:scale(1.15)}}
@keyframes hm-spk{0%,100%{opacity:.55;transform:scale(.72) rotate(0deg)}50%{opacity:1;transform:scale(1.18) rotate(22deg)}}
.hm-hills{overflow:visible}.hm-hf{fill:#B7D6C8}.hm-hn{fill:#93C489}.hm-ht{fill:#6AA466}
.hm-s-autumn .hm-hn{fill:#B5C17A}.hm-s-autumn .hm-ht{fill:#C08A4A}
.hm-s-winter .hm-hf{fill:#D3E1E6}.hm-s-winter .hm-hn{fill:#BFD4C3}.hm-s-winter .hm-ht{fill:#86A68E}
.hm-dusk .hm-hf{fill:#DCB1A6}.hm-dusk .hm-hn{fill:#A9AE86}.hm-dusk .hm-ht{fill:#7F9266}
.hm-night .hm-hf{fill:#2D385C}.hm-night .hm-hn{fill:#2A4646}.hm-night .hm-ht{fill:#203B36}
.hm-rn{transform:translate(-50%,-50%);font-size:clamp(9px,calc(var(--hm-u) * 1.6),14px);font-weight:800;line-height:1.5;color:#6B4A30;background:#FFF6EA;border:1.5px solid #C99B74;padding:0 6px;border-radius:8px;white-space:nowrap;z-index:8;pointer-events:none}
.hm-night .hm-rn{background:#E9D8C4;color:#4A3322}
.hm-mwin{position:absolute;right:10%;top:12%;width:calc(var(--hm-mh,60px) * .48);height:calc(var(--hm-mh,60px) * .40);border-radius:6px;border:2px solid rgba(255,255,255,.8);background:linear-gradient(180deg,#BFE4FF,#EAF6FF);box-shadow:0 2px 6px rgba(0,0,0,.1);z-index:1}
.hm-pwall{position:absolute;left:5%;top:2.5%;width:56%;height:24%;z-index:1;pointer-events:none;display:flex;justify-content:space-evenly;align-items:flex-start;border-top:1.5px solid rgba(130,90,60,.5);border-radius:50% 50% 0 0/18% 18% 0 0}
.hm-pol{position:relative;width:calc(var(--hm-mh,60px) * .19);background:#FFFDF8;padding:calc(var(--hm-mh,60px) * .012) calc(var(--hm-mh,60px) * .012) calc(var(--hm-mh,60px) * .036);margin-top:calc(var(--hm-mh,60px) * .03);box-shadow:0 2px 4px rgba(0,0,0,.2);transform:rotate(calc((var(--i) - (var(--n) - 1) / 2) * 5deg));transform-origin:50% 0}
.hm-pol::before{content:"";position:absolute;left:50%;top:calc(var(--hm-mh,60px) * -.024);width:calc(var(--hm-mh,60px) * .022);height:calc(var(--hm-mh,60px) * .05);transform:translateX(-50%);border-radius:2px;background:#E9A86B}
.hm-pol i{display:block;width:100%;aspect-ratio:1;background:#EADFD3 center/cover no-repeat}
.hm-mwin i{position:absolute;inset:0;background:linear-gradient(rgba(255,255,255,.75) 0 0) 50% 0/2px 100% no-repeat,linear-gradient(rgba(255,255,255,.75) 0 0) 0 50%/100% 2px no-repeat}
.hm-dusk .hm-mwin{background:linear-gradient(180deg,#FFC48A,#FFE0C0)}
.hm-night .hm-mwin{background:linear-gradient(180deg,#1B2450,#2E3B72)}
.hm-mp{position:absolute;transform:translate(-50%,-100%);pointer-events:none;line-height:0}
.hm-mp .decor-svg,.hm-mp svg{width:1em;height:1em;display:block;overflow:visible}
.hm-mpf{filter:drop-shadow(0 2px 1.5px rgba(60,30,20,.28))}
.hm-mpe{font-size:1em;line-height:1}
/* the house in 3D: one drawing, then what stands on the floors (ordered by how far forward it stands, among the two of you) */
.hm-svg{position:absolute;left:0;top:0;height:100%;overflow:visible;pointer-events:none}
.hm-props{position:absolute;inset:0}
.hm-bwall{overflow:hidden;pointer-events:none}
.hm-night .hm-bwall{filter:brightness(.8) saturate(.92)}
.hm-night .hm-props .hm-mpf{filter:brightness(.84) drop-shadow(0 2px 1.5px rgba(0,0,0,.3))}
.hm-night .hm-props .hm-thing:not(.hm-glows){filter:brightness(.6) saturate(.72)}
.hm-night .hm-props .hm-thing.hm-in:not(.hm-glows){filter:sepia(.16) saturate(1.06) brightness(.96)}
.hm-dusk .hm-props .hm-thing:not(.hm-glows){filter:sepia(.14) saturate(1.1) brightness(.97)}
.hm-rn{opacity:0;transition:opacity .5s}.hm-rn.hm-rn-on{opacity:1}
.hm-rail3{pointer-events:none;background:linear-gradient(#FFF8EE,#FFF8EE) 0 0/100% 15% no-repeat,repeating-linear-gradient(90deg,#FFF8EE 0 1.1%,transparent 1.1% 4.4%);filter:drop-shadow(0 1px 1px rgba(80,50,30,.3))}
.hm-night .hm-rail3{filter:brightness(.6)}
.hm-smoke{width:0;height:0;pointer-events:none}
.hm-smoke i{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,.75);opacity:0}
.hm-night .hm-smoke i{background:rgba(200,200,230,.35)}
@media (prefers-reduced-motion:no-preference){.hm-smoke i{animation:hm-smoke 4.2s ease-out infinite}.hm-smoke i:nth-child(2){animation-delay:-1.4s}.hm-smoke i:nth-child(3){animation-delay:-2.8s}}
@keyframes hm-smoke{0%{transform:translate(0,0) scale(.5);opacity:0}15%{opacity:.7}100%{transform:translate(16px,-48px) scale(1.9);opacity:0}}
.hm-thing{transform:translate(-50%,-100%);pointer-events:none}
.hm-door{pointer-events:auto;cursor:pointer}
.hm-door-tag{position:absolute;left:50%;bottom:100%;transform:translate(-50%,-2px);white-space:nowrap;font:800 11px/1.3 system-ui,-apple-system,'PingFang SC',sans-serif;color:#6B4A3A;background:#FFF8EE;border:1.5px solid #E2C9A8;border-radius:999px;padding:2px 8px;box-shadow:0 3px 8px -4px rgba(80,50,30,.45);pointer-events:none}
.hm-night .hm-door-tag{background:#3A3150;color:#F3E6FF;border-color:#5C4E7A}
.hm-clock{width:calc(var(--hm-u) * 3.4);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:#FFFDF8;border:max(2px,calc(var(--hm-u) * .42)) solid #C99B74;box-shadow:0 1px 3px rgba(60,40,20,.3),inset 0 -2px 3px rgba(120,90,60,.15);pointer-events:none;box-sizing:border-box}
.hm-night .hm-clock{background:#E5DCCD;border-color:#8E6E52}
.hm-clock i{position:absolute;left:50%;bottom:50%;width:2px;margin-left:-1px;height:28%;background:#5A4A3A;border-radius:1px;transform-origin:50% 100%}
.hm-clock i+i{height:40%;width:1.5px;margin-left:-.75px}
.hm-clock::after{content:'';position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:#5A4A3A}
.hm-bird{position:absolute;left:-6%;width:14px;height:6px;border-top:2.5px solid rgba(70,80,110,.6);border-radius:50% 50% 0 0;opacity:.9}
.hm-bird::after{content:'';position:absolute;left:12px;top:-2.5px;width:14px;height:6px;border-top:2.5px solid rgba(70,80,110,.6);border-radius:50% 50% 0 0}
.hm-dusk .hm-bird,.hm-dusk .hm-bird::after{border-top-color:rgba(90,50,60,.6)}
.hm-fly{position:absolute;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#FFF6B8;box-shadow:0 0 8px 3px rgba(255,236,140,.7);pointer-events:none;opacity:0}
.hm-bfly{position:absolute;font-size:clamp(10px,calc(var(--hm-u) * 1.9),18px);pointer-events:none}
@media (prefers-reduced-motion:no-preference){
  .hm-bird{animation:hm-birdfly 24s linear infinite}.hm-bird2{animation-duration:31s}
  .hm-fly{animation:hm-glowfly 3.6s ease-in-out infinite}
  .hm-bfly{animation:hm-flutter 7s ease-in-out infinite}
  .hm-tree svg{transform-origin:50% 96%;animation:hm-breeze 6.5s ease-in-out infinite}
}
@keyframes hm-birdfly{0%{transform:translateX(0) translateY(0)}50%{transform:translateX(60vw) translateY(-14px)}100%{transform:translateX(120vw) translateY(4px)}}
@keyframes hm-glowfly{0%,100%{opacity:0;transform:translate(0,0)}30%{opacity:1}60%{opacity:.85;transform:translate(14px,-10px)}80%{opacity:.2;transform:translate(6px,-16px)}}
@keyframes hm-flutter{0%,100%{transform:translate(0,0) scaleX(1)}25%{transform:translate(18px,-12px) scaleX(-1)}50%{transform:translate(34px,-2px) scaleX(1)}75%{transform:translate(14px,8px) scaleX(-1)}}
@keyframes hm-breeze{0%,100%{transform:rotate(-1.4deg)}50%{transform:rotate(1.4deg)}}
.hm-thing svg{width:100%;height:auto;display:block;overflow:visible}
.hm-s-spring .hm-tree .hm-leaf{fill:url(#hmRtlSp)}.hm-s-spring .hm-tree .hm-fruit{fill:#FFB3CB;r:4.4px}
.hm-s-autumn .hm-tree .hm-leaf{fill:url(#hmRtlAu);stroke:#A5582A}.hm-s-autumn .hm-tree .hm-leaf-top{fill:#F5B85A}.hm-s-autumn .hm-tree .hm-fruit{fill:#D9534F}
.hm-s-winter .hm-tree .hm-leaf{fill:url(#hmRtlWi);stroke:#6F8A78}.hm-s-winter .hm-tree .hm-fruit{fill:#FFFFFF}
.hm-pot{position:absolute;transform:translate(-50%,-100%) scale(var(--s,1));transform-origin:50% 100%;width:7%;cursor:pointer;pointer-events:auto}
.hm-pot svg{width:100%;height:auto;display:block;overflow:visible;pointer-events:none}
.hm-pot.hm-thirsty::after,.hm-pot.hm-bloom::after,.hm-pot.hm-empty::after{content:'💧';position:absolute;left:50%;top:-28%;transform:translateX(-50%);font-size:clamp(10px,calc(var(--hm-u) * 2.4),22px);pointer-events:none}
.hm-pot.hm-bloom::after{content:'🧺';top:-46%}
.hm-pot.hm-empty::after{content:'＋';top:-6%;font-weight:900;color:#7A4E35;font-size:clamp(12px,calc(var(--hm-u) * 2.8),26px)}
@media (prefers-reduced-motion:no-preference){.hm-pot.hm-thirsty::after,.hm-pot.hm-bloom::after{animation:hm-hint 1.4s ease-in-out infinite}}
@keyframes hm-hint{50%{transform:translate(-50%,-4px)}}
.hm-pot::before{content:'';position:absolute;left:50%;top:62%;width:150%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;z-index:-1;opacity:0;pointer-events:none;transition:opacity .4s}
.hm-pot.hm-thirsty::before{opacity:1;background:radial-gradient(closest-side,rgba(150,210,255,.85),rgba(150,210,255,0))}
@media (prefers-reduced-motion:no-preference){.hm-pot.hm-thirsty::before{animation:hm-thirst 1.8s ease-in-out infinite}}
@keyframes hm-thirst{50%{transform:translate(-50%,-50%) scale(1.18);opacity:.5}}
.hm-night .hm-pot.hm-bloom::before,.hm-night .hm-pot.hm-glow-moon.hm-grown::before{opacity:1;width:210%;top:30%;background:radial-gradient(closest-side,var(--hm-glow),rgba(255,255,255,0));animation:none}
.hm-night .hm-pot.hm-bloom svg,.hm-night .hm-pot.hm-glow-moon.hm-grown svg{filter:drop-shadow(0 0 5px var(--hm-glow))}
.hm-pot.hm-wet .hm-soil{fill:#4A2E22}
.hm-pot.hm-wilt .hm-plant{transform:rotate(16deg);transform-origin:50% 62%;filter:saturate(.35) brightness(.92)}
.hm-pmark{position:absolute;right:-8%;bottom:30%;width:24%;aspect-ratio:1;border-radius:50%;box-shadow:0 0 0 2px #fff;pointer-events:none}
.hm-drop{z-index:4000;width:1.2%;aspect-ratio:.7;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:#7FB2EC;pointer-events:none}
@media (prefers-reduced-motion:no-preference){.hm-drop{animation:hm-fall .7s ease-in forwards}}
@keyframes hm-fall{to{transform:translateY(160%);opacity:0}}
.hm-actors{pointer-events:none}
.hm-ch,.hm-pet{position:absolute;left:0;top:0;pointer-events:none;will-change:transform;transform-origin:50% 100%}
.hm-ch{width:9%;transition:opacity .4s}
.hm-ch.hm-off{opacity:.45}
.hm-pet{width:6.6%}
.hm-ch svg,.hm-pet svg{width:100%;height:auto;display:block;overflow:visible}
.hm-pet svg{margin-bottom:-4%}
.hm-ch .hm-bd{transform-origin:50% 90%}
.hm-ch.hm-flip .hm-face,.hm-pet.hm-flip .hm-pin{transform:scaleX(-1);transform-origin:50% 50%}
@media (prefers-reduced-motion:no-preference){
  .hm-ch.hm-walk .hm-bd{animation:hm-bob .36s ease-in-out infinite}
  .hm-ch.hm-walk .hm-f1{animation:hm-step .36s ease-in-out infinite}.hm-ch.hm-walk .hm-f2{animation:hm-step .36s ease-in-out -.18s infinite}
  .hm-ch:not(.hm-walk):not(.hm-off) .hm-bd{animation:hm-breathe 3.2s ease-in-out infinite}
  .hm-pet.hm-walk .hm-pin{animation:hm-hop .3s ease-in-out infinite}
  .hm-pet.hm-flip.hm-walk .hm-pin{animation-name:hm-hopf}
}
.hm-ch.hm-hug .hm-bd,.hm-ch.hm-kiss .hm-bd{animation:none!important;transform:rotate(var(--hm-lean,0deg));transition:transform .35s cubic-bezier(.3,1.5,.5,1)}
.hm-ch .hm-eyes{transform-origin:50px 50px}
.hm-ch .hm-joyeyes{display:none}
.hm-ch.hm-happy .hm-eyes{display:none}.hm-ch.hm-happy .hm-joyeyes{display:inline}
.hm-ch .hm-cheek{opacity:.55;transition:opacity .4s}.hm-ch.hm-blush .hm-cheek,.hm-ch.hm-kiss .hm-cheek{opacity:1}
.hm-ch .hm-hl{transform-origin:16px 64px}.hm-ch .hm-hr{transform-origin:84px 64px;transition:transform .22s ease-out}
.hm-ch.hm-five .hm-hr{transform:rotate(-115deg)}
.hm-ch.hm-holding .hm-hr{transform:rotate(-28deg)}
@media (prefers-reduced-motion:no-preference){
  .hm-ch .hm-eyes{animation:hm-blink 5.4s infinite}.hm-ch[data-k="yy"] .hm-eyes{animation-delay:-2.3s;animation-duration:6.1s}
  .hm-ch.hm-waving .hm-hr{animation:hm-wavehand .32s ease-in-out 4 alternate}
  .hm-heart{animation:hm-heartup 1.6s ease-out forwards}
  .hm-say{animation:hm-sayin .22s ease-out}
}
@keyframes hm-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes hm-wavehand{from{transform:rotate(-30deg)}to{transform:rotate(-95deg)}}
@keyframes hm-heartup{0%{opacity:0;transform:translate(-50%,-50%) scale(.4)}20%{opacity:1;transform:translate(-50%,-80%) scale(1)}100%{opacity:0;transform:translate(-50%,-260%) scale(.9)}}
@keyframes hm-sayin{from{opacity:0;transform:translate(-50%,-80%) scale(.8)}}
.hm-heart{position:absolute;transform:translate(-50%,-50%);font-size:clamp(12px,calc(var(--hm-u) * 2.6),24px);pointer-events:none;z-index:5000}
.hm-hheart{position:absolute;left:0;top:0;font-size:clamp(10px,calc(var(--hm-u) * 1.9),18px);pointer-events:none;will-change:transform}
@media (prefers-reduced-motion:no-preference){.hm-hheart{animation:hm-beat 1.1s ease-in-out infinite}}
@keyframes hm-beat{50%{opacity:.75}}
.hm-say{position:absolute;transform:translate(-50%,-100%);background:var(--hm-solid);color:var(--hm-ink);font-weight:800;font-size:clamp(11px,calc(var(--hm-u) * 1.7),15px);line-height:1.3;padding:4px 10px;border-radius:12px;box-shadow:0 4px 12px -4px rgba(0,0,0,.4);white-space:nowrap;pointer-events:none;z-index:5001}
.hm-say::after{content:'';position:absolute;left:50%;bottom:-5px;width:10px;height:10px;background:inherit;transform:translateX(-50%) rotate(45deg)}
.hm-acts{position:absolute;z-index:21;right:max(12px,env(safe-area-inset-right,0px));bottom:calc(92px + env(safe-area-inset-bottom,0px));display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px;border-radius:20px;background:var(--hm-glass);box-shadow:var(--hm-sh);width:min(220px,calc(100% - 24px));box-sizing:border-box}
.hm-actb[hidden]{display:none}
.hm-actb{min-height:52px;border:0;border-radius:14px;background:var(--hm-pink-soft);display:flex;align-items:center;justify-content:center;gap:6px;font-weight:800;font-size:14px}
.hm-actb i{font-style:normal;font-size:20px}
@media (prefers-reduced-motion:no-preference){.hm-acts:not([hidden]){animation:hm-up .18s ease-out}}
@keyframes hm-bob{50%{transform:translateY(-3.5px) rotate(-2.5deg)}}
@keyframes hm-step{50%{transform:translateY(-6px)}}
@keyframes hm-breathe{50%{transform:scale(1.015,.985)}}
@keyframes hm-hop{50%{transform:translateY(-3px)}}
@keyframes hm-hopf{0%,100%{transform:scaleX(-1)}50%{transform:scaleX(-1) translateY(-3px)}}
.hm-cin{position:relative}
.hm-dz-u-swg{transform-box:view-box;transform-origin:50px 10px}.hm-dz-u-rock{transform-box:view-box;transform-origin:50px 92px}
.hm-ch.hm-sit .hm-cin{transform:translateY(calc(var(--hm-lift,0px) * -1))}
/* 🪑 the furniture's own moving parts: hidden until they happen (a bird, a sparkle), lit after dark (lamps, fire, candle) */
.hm-dz-item .hm-dz-u-glow,.hm-dz-item .hm-dz-u-bird,.hm-dz-item .hm-dz-u-spk,.hm-dz-item .hm-dz-u-snow{opacity:0;transition:opacity .6s}
.hm-dz-item.hm-lit .hm-dz-u-glow,.hm-dz-item.hm-bird .hm-dz-u-bird,.hm-dz-item.hm-spark .hm-dz-u-spk,.hm-s-winter .hm-dz-u-snow{opacity:1}
.hm-dz-item.hm-sw:not(.hm-lit) .hm-dz-u-fire,.hm-dz-item:not(.hm-lit) .hm-dz-u-fire,.hm-dz-item:not(.hm-lit) .hm-dz-u-flame{opacity:0}
.hm-dz-u-fire,.hm-dz-u-flame{transition:opacity .5s}
.hm-night .hm-props .hm-dz-item.hm-lit{filter:none}
.hm-dz-item.hm-used .hm-dz-u-bag{transform-box:view-box;transform-origin:50px 94px;scale:1.07 .9;transition:scale .3s}
.hm-dz-u-bag{transition:scale .3s}
.hm-dz-item.hm-open .hm-dz-u-dl{transform-box:view-box;transform-origin:16px 50px;scale:.16 1}
.hm-dz-item.hm-open .hm-dz-u-dr{transform-box:view-box;transform-origin:84px 50px;scale:.16 1}
.hm-dz-u-dl,.hm-dz-u-dr{transition:scale .45s ease-in-out}
.hm-ch.hm-r-low .hm-cin{transform:translateY(calc(var(--hm-lift,0px) * -1)) scaleY(.94);transform-origin:50% 100%}
.hm-ch.hm-r-bag .hm-cin{transform:translateY(calc(var(--hm-lift,0px) * -1)) scale(1.02,.95);transform-origin:50% 100%}
.hm-s-summer .hm-dz-u-bloom .hm-dz-u-b1{fill:#A9DA92}.hm-s-summer .hm-dz-u-bloom .hm-dz-u-b2{fill:#80BE70}.hm-s-summer .hm-dz-u-bloom .hm-dz-u-b3{fill:#5F9E58}
.hm-s-autumn .hm-dz-u-bloom .hm-dz-u-b1{fill:#FFCB72}.hm-s-autumn .hm-dz-u-bloom .hm-dz-u-b2{fill:#F29E4C}.hm-s-autumn .hm-dz-u-bloom .hm-dz-u-b3{fill:#D6733C}
.hm-s-summer .hm-dz-u-bloom .hm-dz-u-b0,.hm-s-autumn .hm-dz-u-bloom .hm-dz-u-b0,.hm-s-summer .hm-dz-u-pet,.hm-s-winter .hm-dz-u-bloom,.hm-s-winter .hm-dz-u-pet,.hm-s-winter .hm-dz-u-flw{display:none}
.hm-s-autumn .hm-dz-u-pet ellipse{fill:#F29E4C}
.hm-tvs{position:absolute;left:13%;top:15%;width:74%;height:38%;overflow:hidden;border-radius:1px;pointer-events:none;box-shadow:0 0 14px 3px rgba(150,205,255,.45)}
.hm-tvs i,.hm-tvs b{position:absolute;inset:0;display:block}
.hm-tvs[data-c="1"]{background:linear-gradient(#3C9AD0,#0D3D66)}
.hm-tvs[data-c="1"] i{background:radial-gradient(circle at 20% 80%,rgba(255,255,255,.7) 0 3%,transparent 4%),radial-gradient(circle at 70% 60%,rgba(255,255,255,.6) 0 2%,transparent 3%),radial-gradient(circle at 45% 90%,rgba(255,255,255,.6) 0 2.5%,transparent 3.5%)}
.hm-tvs[data-c="1"] b{left:-30%;width:26%;top:42%;height:22%;inset:auto auto auto -30%;background:radial-gradient(ellipse at 40% 50%,#FF9A4D 0 55%,transparent 57%);border-radius:50%}
.hm-tvs[data-c="2"]{background:linear-gradient(#9ED8F7 0 62%,#86C77A 62%)}
.hm-tvs[data-c="2"] i{background:radial-gradient(ellipse at 30% 115%,#6DB563 0 45%,transparent 46%),radial-gradient(circle at 82% 22%,#FFE07A 0 9%,transparent 10%)}
.hm-tvs[data-c="2"] b{width:18%;height:32%;left:40%;top:30%;inset:30% auto auto 40%;border-radius:50%;background:radial-gradient(circle at 35% 35%,#FFC2D6,#F0709A)}
.hm-tvs[data-c="3"]{background:linear-gradient(#141B3A,#2B2350)}
.hm-tvs[data-c="3"] i{background:radial-gradient(circle at 30% 40%,rgba(255,180,90,.95) 0 3%,rgba(255,120,150,.6) 8%,transparent 16%),radial-gradient(circle at 72% 30%,rgba(140,220,255,.95) 0 3%,rgba(160,140,255,.5) 9%,transparent 17%)}
.hm-tvs[data-c="3"] b{background:radial-gradient(circle at 55% 65%,rgba(255,240,140,.95) 0 3%,rgba(255,170,90,.5) 9%,transparent 18%)}
@media (prefers-reduced-motion:no-preference){
  .hm-dz-item.hm-used .hm-dz-u-swg{animation:hm-swg 2.6s ease-in-out 0s infinite alternate}
  .hm-dz-item.hm-used2 .hm-dz-u-swg,.hm-ch.hm-r-swing.hm-r2 .hm-cin{animation-name:hm-swg2}
  .hm-ch.hm-r-swing .hm-cin{transform-origin:calc(50% + var(--hm-ox,0px)) calc(100% - var(--hm-pv,0px));animation:hm-swg 2.6s ease-in-out 0s infinite alternate}
  .hm-dz-item.hm-used .hm-dz-u-rock{animation:hm-rock 1.9s ease-in-out 0s infinite alternate}
  .hm-ch.hm-r-rock .hm-cin{transform-origin:50% 100%;animation:hm-rock 1.9s ease-in-out 0s infinite alternate}
  .hm-dz-u-water{stroke-dasharray:4 3;animation:hm-water .8s linear infinite}
  .hm-dz-u-rip ellipse{transform-box:fill-box;transform-origin:50% 50%;animation:hm-rip 2.6s ease-out infinite}
  .hm-dz-u-rip ellipse:nth-child(2){animation-delay:-.9s}.hm-dz-u-rip ellipse:nth-child(3){animation-delay:-1.7s}
  .hm-dz-u-pin{transform-box:view-box;transform-origin:50px 30px;animation:hm-spin 5s linear infinite}
  .hm-dz-item.hm-spin .hm-dz-u-pin{animation-duration:.45s}
  .hm-dz-u-pet ellipse{animation:hm-petal 7s linear infinite}.hm-dz-u-pet ellipse:nth-child(2){animation-delay:-2.4s}.hm-dz-u-pet ellipse:nth-child(3){animation-delay:-4.8s}
  .hm-dz-item.hm-shake .hm-dz-u-bloom{transform-box:view-box;transform-origin:50px 90px;animation:hm-shake .3s ease-in-out 3}
  .hm-dz-u-fish{animation:hm-fish 8s ease-in-out infinite alternate}.hm-dz-u-fish2{animation:hm-fish 6s ease-in-out -3s infinite alternate-reverse}
  .hm-dz-u-bub circle{animation:hm-bub 3s ease-in infinite}.hm-dz-u-bub circle:nth-child(2){animation-delay:-1s}.hm-dz-u-bub circle:nth-child(3){animation-delay:-2s}
  .hm-dz-item.hm-lit .hm-dz-u-fire{transform-box:fill-box;transform-origin:50% 100%;animation:hm-fire .45s ease-in-out infinite alternate}
  .hm-dz-item.hm-lit .hm-dz-u-flame{transform-box:fill-box;transform-origin:50% 100%;animation:hm-fire .7s ease-in-out infinite alternate}
  .hm-dz-item.hm-lit .hm-dz-u-tw circle,.hm-dz-item.hm-lit .hm-dz-u-tw polygon{animation:hm-tw 1.6s ease-in-out infinite alternate}
  .hm-dz-item.hm-lit .hm-dz-u-tw :nth-child(2n){animation-delay:-.8s}.hm-dz-item.hm-lit .hm-dz-u-tw :nth-child(3n){animation-delay:-1.3s}
  .hm-dz-u-steam path{animation:hm-steam 2.8s ease-out infinite}.hm-dz-u-steam path:nth-child(2){animation-delay:-1.4s}
  .hm-dz-u-sway{transform-box:view-box;transform-origin:50px 94px;animation:hm-sway 5s ease-in-out infinite alternate}
  .hm-dz-item.hm-bird .hm-dz-u-bird{animation:hm-hop .9s ease-in-out infinite alternate}
  .hm-dz-item.hm-spark .hm-dz-u-spk path{transform-box:fill-box;transform-origin:50% 50%;animation:hm-spk .6s ease-in-out 4 alternate}
  .hm-dz-item.hm-plop .hm-dz-u-rip ellipse{animation-duration:.7s}
  .hm-tvs[data-c="1"] b{animation:hm-tvfish 6s linear infinite}.hm-tvs[data-c="1"] i{animation:hm-tvbub 3s linear infinite}
  .hm-tvs[data-c="2"] b{animation:hm-tvball 1.1s cubic-bezier(.3,0,.7,1) infinite alternate}
  .hm-tvs[data-c="3"] i{animation:hm-tvfw 1.8s ease-out infinite}.hm-tvs[data-c="3"] b{animation:hm-tvfw 1.8s ease-out -.9s infinite}
}
@keyframes hm-swg{from{rotate:-8deg}to{rotate:8deg}}
@keyframes hm-swg2{from{rotate:-14deg}to{rotate:14deg}}
@keyframes hm-rock{from{rotate:-4deg}to{rotate:4deg}}
@keyframes hm-water{to{stroke-dashoffset:-7}}
@keyframes hm-rip{0%{scale:.4;opacity:.9}100%{scale:1.4;opacity:0}}
@keyframes hm-spin{to{rotate:360deg}}
@keyframes hm-petal{0%{translate:0 -10px;opacity:0}12%{opacity:1}100%{translate:-14px 34px;opacity:0}}
@keyframes hm-shake{0%,100%{rotate:0deg}25%{rotate:-3deg}75%{rotate:3deg}}
@keyframes hm-fish{from{translate:-14px 0}to{translate:16px -3px}}
@keyframes hm-bub{0%{translate:0 0;opacity:0}20%{opacity:.8}100%{translate:1px -14px;opacity:0}}
@keyframes hm-fire{from{scale:1 1}to{scale:1.06 .9}}
@keyframes hm-tw{from{opacity:1}to{opacity:.45}}
@keyframes hm-steam{0%{translate:0 2px;opacity:0}30%{opacity:.8}100%{translate:1px -7px;opacity:0}}
@keyframes hm-sway{from{rotate:-1.6deg}to{rotate:1.6deg}}
@keyframes hm-hop{from{translate:0 0}to{translate:0 -1.6px}}
@keyframes hm-spk{from{scale:.4;opacity:.3}to{scale:1.3;opacity:1}}
@keyframes hm-tvfish{to{left:110%}}
@keyframes hm-tvbub{from{translate:0 0}to{translate:0 -30%}}
@keyframes hm-tvball{from{top:20%}to{top:58%}}
@keyframes hm-tvfw{0%{scale:.3;opacity:0}20%{opacity:1}100%{scale:1.3;opacity:0}}
.hm-ch.hm-sit .hm-shadow{opacity:0}
.hm-ch.hm-sit .hm-bd{animation:none!important}
.hm-ch .hm-zeyes,.hm-ch .hm-zz{display:none}
.hm-ch.hm-inbed .hm-cin{transform:translateY(calc(var(--hm-lift,0px) * -1)) scale(${ZS});transform-origin:50% 100%}
.hm-ch.hm-inbed .hm-shadow,.hm-ch.hm-inbed .hm-f1,.hm-ch.hm-inbed .hm-f2{opacity:0}
.hm-ch.hm-inbed .hm-bd{animation:none!important}
.hm-ch.hm-sleep .hm-eyes,.hm-ch.hm-sleep .hm-joyeyes{display:none!important}.hm-ch.hm-sleep .hm-zeyes{display:inline}
.hm-ch.hm-sleep .hm-zz{display:block;position:absolute;left:66%;top:2%;width:40%;height:40%;pointer-events:none}
.hm-zz i{position:absolute;left:0;bottom:0;font:italic 900 clamp(13px,3.2vmin,20px)/1 system-ui,sans-serif;color:#5A70D2;text-shadow:0 0 2px #fff,0 0 4px #fff,0 1px 0 #fff;opacity:0;animation:hm-zz 3.6s ease-out infinite}
.hm-zz i:nth-child(2){animation-delay:1.2s}.hm-zz i:nth-child(3){animation-delay:2.4s;font-size:clamp(16px,4vmin,24px)}
@keyframes hm-zz{0%{opacity:0;transform:translate(0,0) scale(.6)}25%{opacity:1}100%{opacity:0;transform:translate(1.6em,-2.6em) scale(1.15)}}
.hm-ch.hm-zaway{opacity:1!important}
.hm-ch.hm-stretch .hm-bd{animation:hm-stretch 1.2s ease-in-out!important;transform-origin:50px 100px}
@keyframes hm-stretch{0%,100%{transform:none}35%{transform:scale(1.1,.9)}65%{transform:scale(.94,1.08)}}
.hm-duvet{pointer-events:none}
.hm-duvet.hm-tuck svg{animation:hm-tuck .7s ease-out;transform-origin:50% 90%}
@keyframes hm-tuck{0%{transform:none}35%{transform:scale(1.03,.95)}70%{transform:scale(.99,1.02)}100%{transform:none}}
.hm-bdim{pointer-events:none;background:linear-gradient(180deg,rgba(10,12,40,.78),rgba(14,14,46,.66));opacity:0;transition:opacity 2.6s ease}
.hm-bdim.hm-on1{opacity:.42}.hm-bdim.hm-on2{opacity:1}
.hm-pet.hm-pcurl .hm-pin{transform:scale(1.08,.8);transform-origin:50% 100%;transition:transform .8s ease}
.hm-pet{transition:opacity .5s ease}.hm-pet .hm-pin{transition:scale .6s ease,translate .6s ease}
.hm-pet.hm-phome{opacity:0;transition:opacity .6s ease .15s}.hm-pet.hm-phome .hm-pin{scale:.62;translate:0 -9%;transform-origin:50% 100%}
.hm-door-zz{display:none}.hm-door.hm-dsleep .hm-door-zz{display:block;position:absolute;left:calc(100% - 4px);bottom:40%;width:2.6em;height:2.6em;pointer-events:none}
.hm-zmenu{position:absolute;left:50%;bottom:calc(112px + env(safe-area-inset-bottom));translate:-50% 0;z-index:80;min-width:min(300px,92vw);padding:12px 14px 14px;border-radius:20px;
  background:rgba(32,28,62,.94);color:#fff;box-shadow:0 14px 40px rgba(0,0,0,.35);text-align:center}
.hm-zm-t{font-weight:800;font-size:14px;margin:0 26px 10px;opacity:.92}
.hm-zm-b{display:flex;gap:8px;justify-content:center}
.hm-zm-b button{flex:1;min-width:76px;min-height:58px;border:none;border-radius:14px;background:rgba(255,255,255,.12);color:#fff;font-weight:800;font-size:13px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}
.hm-zm-b button i{font-style:normal;font-size:20px}
.hm-zm-b button:hover,.hm-zm-b button:focus-visible{background:rgba(255,255,255,.22);outline:none}
.hm-zm-x{position:absolute;top:6px;right:8px;width:36px;height:36px;border:none;border-radius:18px;background:none;color:#fff;font-size:16px;cursor:pointer;opacity:.8}
@media (prefers-reduced-motion:reduce){.hm-zz i{animation:none;opacity:.85}.hm-zz i:nth-child(2){transform:translate(.8em,-1.2em)}.hm-zz i:nth-child(3){transform:translate(1.6em,-2.6em)}
  .hm-ch.hm-stretch .hm-bd,.hm-duvet.hm-tuck svg{animation:none!important}.hm-bdim{transition:none}}
.hm-tag{position:absolute;left:50%;top:-21px;transform:translateX(-50%);font-size:clamp(10px,calc(var(--hm-u) * 1.5),13px);font-weight:800;padding:1px 7px;border-radius:9px;background:var(--hm-solid);color:var(--hm-ink);white-space:nowrap;max-width:9em;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 6px -3px rgba(0,0,0,.4)}
.hm-ch.hm-me .hm-tag{background:var(--hm-ink);color:var(--hm-solid)}
.hm-ch.hm-tagup .hm-tag{top:-42px}.hm-ch.hm-tagup .hm-you{top:-59px}
.hm-you{display:none;position:absolute;left:50%;top:-38px;transform:translateX(-50%);color:var(--hm-pink);font-size:13px;line-height:1}
.hm-ch.hm-me .hm-you{display:block}
@media (prefers-reduced-motion:no-preference){.hm-ch.hm-me .hm-you{animation:hm-youbob 1s ease-in-out infinite}}
@keyframes hm-youbob{50%{transform:translate(-50%,-4px)}}
.hm-pop{position:absolute;transform:translate(-50%,-100%);font-size:clamp(16px,calc(var(--hm-u) * 4),34px);pointer-events:none;z-index:5000}
@media (prefers-reduced-motion:no-preference){.hm-pop{animation:hm-popup 1.2s ease-out forwards}}
@keyframes hm-popup{from{opacity:0;margin-top:0}20%{opacity:1}to{opacity:0;margin-top:-40px}}
.hm-mark{width:7%;aspect-ratio:3.2;border-radius:50%;border:3px solid var(--hm-pink);transform:translate(-50%,-50%);pointer-events:none;z-index:5}
@media (prefers-reduced-motion:no-preference){.hm-mark{animation:hm-ring .7s ease-out forwards}}
@keyframes hm-ring{from{opacity:1;transform:translate(-50%,-50%) scale(.5)}to{opacity:0;transform:translate(-50%,-50%) scale(1.4)}}
.hm-toast{position:absolute;left:50%;top:120px;transform:translateX(-50%);background:var(--hm-solid);color:var(--hm-ink);font-weight:800;font-size:13px;padding:6px 14px;border-radius:99px;box-shadow:0 6px 16px -8px rgba(0,0,0,.5);z-index:30;pointer-events:none;max-width:calc(100% - 32px);text-align:center;line-height:1.4}
.hm-hint{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(340px,calc(100% - 32px));box-sizing:border-box;background:var(--hm-solid);color:var(--hm-ink);border-radius:22px;padding:16px 18px;box-shadow:0 18px 40px -18px rgba(40,20,80,.7);z-index:25;cursor:default}
.hm-hint > b{display:block;font-size:19px;text-align:center;margin-bottom:8px}
.hm-hint ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.hm-hint li{display:flex;align-items:center;gap:10px;font-size:14.5px;font-weight:700;line-height:1.45}
.hm-hint li i{font-style:normal;flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--hm-pink-soft);font-size:17px}
.hm-hint-b{display:grid;grid-template-columns:1.4fr 1fr;gap:8px;margin-top:14px}
.hm-hint-b button{min-height:46px;border-radius:14px;font-weight:800;font-size:15px}
.hm-hb1{border:0;color:#fff;background:linear-gradient(180deg,#F57FB0,#E0508F);box-shadow:0 10px 18px -12px rgba(220,70,140,.9)}
.hm-hb2{border:1.5px solid var(--hm-line);background:transparent}
.hm-todo{position:absolute;left:50%;top:calc(110px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:19;max-width:calc(100% - 24px);min-height:40px;padding:0 16px;border:0;border-radius:99px;font-weight:800;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff;background:linear-gradient(180deg,#5FB7F0,#3F7FC4);box-shadow:0 8px 18px -10px rgba(40,90,170,.9)}
.hm-todo.hm-done{color:var(--hm-mint);background:var(--hm-glass);box-shadow:var(--hm-sh)}
@media (prefers-reduced-motion:no-preference){.hm-todo:not(.hm-done){animation:hm-nudge 1.1s ease-in-out 3}.hm-todo[data-n="1"]:not(.hm-done){animation-name:hm-nudge2}}
@keyframes hm-nudge{0%,100%{transform:translateX(-50%)}50%{transform:translateX(-50%) translateY(-2px)}}
@keyframes hm-nudge2{0%,100%{transform:translateX(-50%)}50%{transform:translateX(-50%) translateY(-2px)}}
.hm-edge{position:absolute;z-index:16;transform:translateY(-50%);border:0;border-radius:99px;padding:6px 12px;font-weight:800;font-size:13px;background:var(--hm-pink);color:#fff;box-shadow:0 6px 14px -8px rgba(0,0,0,.6);min-height:36px}
.hm-edge-l{left:max(8px,env(safe-area-inset-left,0px))}.hm-edge-r{right:max(8px,env(safe-area-inset-right,0px))}
/* the buttons over the game: top for where you are and the menus, bottom for moving and doing */
.hm-top{position:absolute;left:0;right:0;top:0;z-index:20;display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) 0 max(12px,env(safe-area-inset-left,0px));pointer-events:none}
.hm-top > *{pointer-events:auto}
.hm-x{width:44px;height:44px;border-radius:50%;border:0;background:var(--hm-glass);box-shadow:var(--hm-sh);font-size:18px;flex:none}
.hm-title{flex:1;min-width:0;min-height:44px;box-sizing:border-box;background:var(--hm-glass);box-shadow:var(--hm-sh);border-radius:16px;padding:4px 12px;display:flex;flex-direction:column;justify-content:center}
.hm-title b{font-size:15px;line-height:1.3}
.hm-status{font-weight:700;font-size:12px;color:var(--hm-sub);display:flex;align-items:center;gap:6px;min-width:0;line-height:1.35}
.hm-status span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.hm-dot{width:8px;height:8px;border-radius:50%;background:#B9AFC9;flex:none}
.hm-dot.on{background:#3DBE7A;box-shadow:0 0 0 3px rgba(61,190,122,.22)}
.hm-coins{border:0;font-family:inherit;cursor:pointer;flex:none;min-height:44px;box-sizing:border-box;display:flex;align-items:center;font-weight:800;font-variant-numeric:tabular-nums;font-size:15px;padding:0 14px;border-radius:99px;background:var(--hm-glass);box-shadow:var(--hm-sh);color:var(--hm-gold)}
.hm-menu{position:absolute;left:0;right:0;top:calc(60px + env(safe-area-inset-top,0px));z-index:20;display:flex;justify-content:center;gap:8px;padding:0 max(12px,env(safe-area-inset-right,0px)) 0 max(12px,env(safe-area-inset-left,0px));pointer-events:none}
.hm-mbtn{pointer-events:auto;flex:1 1 0;max-width:132px;min-width:0;min-height:42px;padding:0 4px;border:0;border-radius:99px;background:var(--hm-glass);box-shadow:var(--hm-sh);font-weight:800;font-size:14px;white-space:nowrap}
.hm-mbtn[aria-pressed="true"]{background:var(--hm-pink);color:#fff}
.hm-ctl{position:absolute;z-index:20;bottom:calc(10px + env(safe-area-inset-bottom,0px));display:flex;align-items:flex-end;gap:8px}
.hm-ctl-l{left:max(12px,env(safe-area-inset-left,0px))}
.hm-ctl-r{right:max(12px,env(safe-area-inset-right,0px))}
/* the stick: push it the way to walk — up is into the room, down out toward you */
.hm-joy{position:relative;flex:none;width:112px;height:112px;border-radius:50%;background:var(--hm-glass);box-shadow:var(--hm-sh),inset 0 2px 8px rgba(255,255,255,.35);touch-action:none;cursor:grab}
.hm-joy-k{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:radial-gradient(circle at 38% 30%,#FFFFFF,#DCE8F8 58%,#AFC6E6);box-shadow:0 5px 12px -4px rgba(40,60,110,.6);pointer-events:none;transition:transform .14s ease-out}
.hm-joy.hm-on .hm-joy-k{transition:none}
.hm-ja{position:absolute;font-size:11px;line-height:1;color:var(--hm-blue-ink);opacity:.62;pointer-events:none}
.hm-ja-u{left:50%;top:7px;transform:translateX(-50%)}.hm-ja-d{left:50%;bottom:7px;transform:translateX(-50%)}.hm-ja-l{left:8px;top:50%;transform:translateY(-50%)}.hm-ja-r{right:8px;top:50%;transform:translateY(-50%)}
.hm-act{width:54px;min-height:66px;border:0;background:none;padding:0;display:flex;flex-direction:column;align-items:center;gap:3px}
.hm-act i{font-style:normal;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font-size:22px;background:var(--hm-glass);box-shadow:var(--hm-sh)}
.hm-act span{font-size:11.5px;font-weight:800;line-height:1.5;padding:0 6px;border-radius:8px;background:var(--hm-glass);color:var(--hm-ink);white-space:nowrap}
.hm-act:disabled{cursor:default}
.hm-act:disabled i,.hm-act:disabled span{opacity:.55}
.hm-act[data-a="acts"]:not(:disabled) i{background:linear-gradient(180deg,#F57FB0,#E0508F)}
.hm-act:not(:disabled):active i{transform:scale(.94)}
.hm-safeb{position:absolute;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);padding:0 env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px);visibility:hidden;pointer-events:none}
.hm-mbtn i{font-style:normal;margin-right:4px}
.hm-short .hm-menu{left:auto;top:calc(8px + env(safe-area-inset-top,0px));padding:0}
.hm-short .hm-mbtn{flex:0 0 auto;min-height:44px;padding:0 12px}
.hm-short .hm-title{flex:0 1 auto;width:auto}
.hm-short .hm-coins{margin-left:auto}
.hm-coinq{display:inline-grid;place-items:center;width:17px;height:17px;margin-left:6px;border-radius:50%;background:var(--hm-gold);color:#fff;font-size:11px;font-weight:900;line-height:1}
.hm-icons .hm-mbtn span{display:none}
.hm-icons .hm-mbtn i{margin:0}
.hm-icons .hm-mbtn{padding:0 13px}
/* a narrow phone: smaller bottom buttons; the narrowest puts ⬆/⬇ above ◀ ▶ */
@media (max-width:389px){.hm-joy{width:100px;height:100px}.hm-act{width:48px;min-height:62px}.hm-act i{width:42px;height:42px;font-size:20px}.hm-ctl{gap:6px}}
@media (max-width:339px){.hm-joy{width:92px;height:92px}.hm-joy-k{width:40px;height:40px;margin:-20px 0 0 -20px}.hm-act{width:44px}.hm-act i{width:40px;height:40px;font-size:19px}.hm-act span{font-size:10.5px;padding:0 3px}.hm-ctl{gap:4px}.hm-ctl-l{left:8px}.hm-ctl-r{right:8px}.hm-mbtn{font-size:13px}.hm-mbtn i{margin-right:2px}}
@media (max-width:299px){.hm-ctl-l{flex-wrap:wrap-reverse;width:100px}}
/* a laptop shows which key does what; a touch screen never does */
.hm-keys{display:none}
.hm-help kbd{display:inline-block;min-width:20px;padding:1px 5px;margin:0 1px;border-radius:5px;font-weight:700;font-size:12px;line-height:1.5;font-family:inherit;text-align:center;background:rgba(120,110,170,.14);box-shadow:inset 0 -1px 0 rgba(0,0,0,.18)}
@media (hover:hover) and (pointer:fine){
  .hm-keys{display:block}
  .hm-act,.hm-pad,.hm-mbtn,.hm-joy{position:relative}
  .hm-root [data-key]::after{content:attr(data-key);position:absolute;top:-5px;right:-5px;min-width:17px;height:17px;padding:0 4px;border-radius:5px;display:grid;place-items:center;font:800 10px/1 system-ui,sans-serif;color:#3A3550;background:rgba(255,255,255,.95);box-shadow:0 1px 3px rgba(0,0,0,.28);pointer-events:none}
  .hm-root .hm-mbtn[data-key]::after{top:-4px;right:-4px}
  .hm-todo::before{content:'空格';display:inline-block;margin-right:7px;padding:1px 6px;border-radius:5px;font-size:10.5px;font-weight:800;background:rgba(255,255,255,.28)}
}
.hm-short .hm-joy{width:80px;height:80px}.hm-short .hm-joy-k{width:36px;height:36px;margin:-18px 0 0 -18px}.hm-short .hm-ja{font-size:9px}
.hm-short .hm-todo{top:auto;bottom:calc(14px + env(safe-area-inset-bottom,0px));max-width:calc(100% - 440px);animation:none}
/* the sheets behind the buttons */
.hm-sheet{position:absolute;inset:0;z-index:40;background:rgba(30,20,50,.38);display:flex;align-items:flex-end;justify-content:center;padding:0 max(10px,env(safe-area-inset-right,0px)) 0 max(10px,env(safe-area-inset-left,0px))}
.hm-sheet-in{width:100%;max-width:600px;max-height:min(80vh,calc(100% - 70px));display:flex;flex-direction:column;background:var(--hm-solid);color:var(--hm-ink);border-radius:22px 22px 0 0;box-shadow:0 -10px 30px -12px rgba(0,0,0,.5);user-select:text;-webkit-user-select:text}
@media (prefers-reduced-motion:no-preference){.hm-sheet-in{animation:hm-up .22s ease-out}}
@keyframes hm-up{from{transform:translateY(30px);opacity:0}}
.hm-sheet-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:17px;padding:12px 14px 6px}
.hm-sheet-top .hm-x{background:rgba(120,100,160,.14);box-shadow:none}
.hm-sheet-body{overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:4px 14px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.hm-how{margin:0;font-size:13.5px;line-height:1.6;color:var(--hm-sub)}
.hm-how b{color:var(--hm-ink)}
.hm-help{display:flex;flex-direction:column;gap:12px}
.hm-help section{border-radius:16px;background:rgba(150,120,190,.1);padding:10px 14px}
.hm-help h4{margin:0 0 4px;font-size:15px}
.hm-help p{margin:4px 0 0;font-size:14px;line-height:1.65;color:var(--hm-sub)}
.hm-help b{color:var(--hm-ink)}
.hm-prows{display:flex;flex-direction:column;gap:6px}
.hm-prow{display:grid;grid-template-columns:28px 1fr;grid-template-areas:"n w" "n t";column-gap:10px;row-gap:1px;text-align:left;border:1.5px solid var(--hm-line);background:var(--hm-solid);border-radius:14px;padding:8px 12px;min-height:52px;align-items:center}
.hm-pn{grid-area:n;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:13px;background:rgba(150,120,190,.14)}
.hm-pw{grid-area:w;font-weight:800;font-size:14px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.hm-pt{grid-area:t;font-size:12.5px;color:var(--hm-sub)}
.hm-steps{display:inline-flex;gap:3px}
.hm-steps i{width:9px;height:9px;border-radius:50%;background:rgba(150,120,190,.25)}
.hm-steps i.on{background:#5DB565}
.hm-pr-thirsty{border-color:rgba(80,150,230,.5)}
.hm-pr-bloom{border-color:#E0508F;background:var(--hm-pink-soft)}
.hm-pr-wilt{border-color:#D9902A;background:var(--hm-gold-soft)}
.hm-go2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.hm-sumline{font-size:14px;font-weight:800}
.hm-h4{margin:6px 0 0;font-size:15px}
.hm-albs{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
.hm-alb{border:1.5px solid var(--hm-line);background:var(--hm-solid);border-radius:14px;padding:8px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px;min-width:0}
.hm-alb b{font-size:13px}
.hm-alb span:last-child{font-size:11.5px;color:var(--hm-sub);line-height:1.35}
.hm-alb.locked .hm-ae{filter:grayscale(1) opacity(.45)}
.hm-alb.got{border-color:rgba(93,181,101,.6)}
.hm-ae{display:block;width:44px;height:44px}
.hm-ae svg{width:100%;height:100%;display:block;overflow:visible}
.hm-lvs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
@media (max-width:520px){.hm-lvs{grid-template-columns:1fr}}
.hm-lvc{border:1.5px solid var(--hm-line);background:var(--hm-solid);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:4px;min-width:0}
.hm-lvc b{font-size:15px}
.hm-lvc span{font-size:12.5px;color:var(--hm-sub);line-height:1.45}
.hm-lvc.cur{border-color:var(--hm-pink);background:var(--hm-pink-soft)}
.hm-lvc .hm-have{font-weight:800;color:var(--hm-mint);margin-top:auto}
.hm-buy{margin-top:auto;min-height:42px;border:0;border-radius:12px;font-weight:800;color:#fff;background:linear-gradient(180deg,#F57FB0,#E0508F)}
.hm-buy:disabled{background:var(--hm-line);color:var(--hm-sub);cursor:default}
.hm-wide{min-height:46px;border-radius:14px;border:1.5px solid var(--hm-line);background:var(--hm-solid);font-weight:800}
.hm-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.hm-item{border:1.5px solid var(--hm-line);background:var(--hm-solid);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:4px;min-width:0}
.hm-em{font-size:28px;line-height:1.1}
.hm-item b{font-size:14px}
.hm-tip{font-size:12px;color:var(--hm-sub)}
.hm-tags{display:flex;gap:4px;flex-wrap:wrap}
.hm-tagx{font-size:11px;font-weight:800;border-radius:99px;padding:1px 8px;background:var(--hm-pink-soft);color:var(--hm-pink-ink)}
.hm-tagx.keep{background:var(--hm-gold-soft);color:var(--hm-gold)}
.hm-seeds{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:8px}
.hm-seed{border:1.5px solid var(--hm-line);background:transparent;border-radius:14px;padding:8px;display:flex;flex-direction:column;align-items:center;gap:2px;min-height:96px;text-align:center}
.hm-seed b{font-size:13px}
.hm-seed span:last-child{font-size:11px;color:var(--hm-sub);line-height:1.3}
.hm-seed:disabled{opacity:.55;cursor:default}
.hm-seed:disabled .hm-ae{filter:grayscale(1)}
.hm-seed:not(:disabled):active{transform:scale(.97)}
/* festivals */
.hm-scene.hm-f-cny:not(.hm-night){background:linear-gradient(180deg,#FFC8A8,#FFF0E2 78%)}
.hm-scene.hm-f-vday:not(.hm-night){background:linear-gradient(180deg,#FFC9DF,#FFF1F7 78%)}
.hm-scene.hm-f-midautumn:not(.hm-night){background:linear-gradient(180deg,#F7D9A0,#FFF6E2 78%)}
.hm-scene.hm-f-halloween:not(.hm-night){background:linear-gradient(180deg,#9C86CF,#EADCF8 78%)}
.hm-scene.hm-f-halloween.hm-night{background:linear-gradient(180deg,#1C1038,#3D2462 78%)}
.hm-scene.hm-f-xmas:not(.hm-night){background:linear-gradient(180deg,#BCD6EF,#F5F9FF 78%)}
.hm-scene.hm-f-anniv:not(.hm-night){background:linear-gradient(180deg,#FFD9E6,#FFF6EC 78%)}
.hm-snowcap{clip-path:polygon(50% 0,81% 100%,72% 86%,64% 98%,56% 84%,48% 98%,40% 84%,32% 98%,25% 88%,19% 100%);background:#FFFFFF}
.hm-snowground{background:linear-gradient(180deg,#FFFFFF,#E9F1FA)}
.hm-night .hm-snowground,.hm-night .hm-snowcap{filter:brightness(.82)}
.hm-flake{position:absolute;top:-2%;width:6px;height:6px;border-radius:50%;background:#FFFFFF;box-shadow:0 0 3px rgba(255,255,255,.9)}
.hm-fheart{position:absolute;top:90%;font-size:clamp(12px,4vmin,22px);opacity:.85}
.hm-bat{position:absolute;display:none;width:clamp(28px,9vmin,56px)}
.hm-night .hm-bat,.hm-dusk .hm-bat{display:block}
.hm-bat svg{width:100%;height:auto;display:block}
@media (prefers-reduced-motion:no-preference){
  .hm-flake{animation:hm-snow 7s linear infinite}
  .hm-fheart{animation:hm-floatup 6s ease-in infinite}
  .hm-bat{animation:hm-batfly 8s ease-in-out infinite}
  .hm-night .hm-bulb{animation:hm-twinkle 1.6s ease-in-out infinite}
  .hm-sway{animation:hm-sway 3s ease-in-out infinite;transform-origin:50% 100%}
}
@keyframes hm-snow{from{top:-2%}to{top:100%}}
@keyframes hm-floatup{from{top:90%;opacity:0}15%{opacity:.9}to{top:12%;opacity:0}}
@keyframes hm-batfly{50%{transform:translate(60%,30%)}}
@keyframes hm-twinkle{50%{opacity:.45}}
@keyframes hm-sway{0%,100%{transform:translate(-50%,-100%) rotate(-3deg)}50%{transform:translate(-50%,-100%) rotate(3deg)}}
.hm-fu{background:#E5402E;border:2px solid #FFD75E;transform:translate(-50%,-50%) rotate(45deg);display:grid;place-items:center;z-index:5}
.hm-fu span{transform:rotate(-45deg);color:#FFD75E;font-weight:900;font-size:clamp(8px,calc(var(--hm-u) * 1.8),18px)}
.hm-couplet{background:#E5402E;color:#FFD75E;writing-mode:vertical-rl;font-weight:800;font-size:clamp(6px,calc(var(--hm-u) * 1.3),13px);display:grid;place-items:center;border-radius:2px;letter-spacing:.1em;overflow:hidden;z-index:5}
.hm-banner{background:#FF8FB3;color:#FFFFFF;font-weight:800;border-radius:6px;display:grid;place-items:center;font-size:clamp(8px,calc(var(--hm-u) * 1.7),16px);white-space:nowrap;box-shadow:0 3px 6px -3px rgba(0,0,0,.3);overflow:hidden;z-index:6}
.hm-hang{transform:translate(-50%,0);pointer-events:none;z-index:6}
.hm-hang svg{width:100%;height:auto;display:block;overflow:visible}
.hm-ah{transform:translate(-50%,-50%);font-size:clamp(8px,calc(var(--hm-u) * 1.6),16px);pointer-events:none;z-index:6}
.hm-bulb{width:1.3%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);z-index:6}
.hm-night .hm-glows svg,.hm-night .hm-bulb{filter:drop-shadow(0 0 5px rgba(255,214,120,.95))}
.hm-night .hm-bulb{box-shadow:0 0 6px 2px rgba(255,236,170,.8)}
.hm-night .hm-pumpkin .hm-jack{fill:#FFD75E}
.hm-night .hm-xtree .hm-bx{fill:#FFF3B0}
.hm-night .hm-bulbglass{fill:#FFF3B0}
/* 🎨 布置: the pieces, the tray, the top bar, the shop's tabs (every class hm-dz-, §1.1) */
.hm-dz-fl{transform:scaleX(-1)}
.hm-dz-fl>svg,.hm-dz-item>svg{display:block;width:100%;height:auto}
.hm-dz-water{stroke-dasharray:4 3;animation:hm-dz-flow 1.1s linear infinite}
@keyframes hm-dz-flow{to{stroke-dashoffset:-7}}
.hm-dz-spin{transform-box:fill-box;transform-origin:50% 50%;animation:hm-dz-turn 5s linear infinite}
@keyframes hm-dz-turn{to{transform:rotate(360deg)}}
.hm-dz-fish{animation:hm-dz-swim 6s ease-in-out infinite alternate}
@keyframes hm-dz-swim{from{transform:translateX(-7px)}to{transform:translateX(7px)}}
.hm-dz-on .hm-top,.hm-dz-on .hm-menu,.hm-dz-on .hm-ctl,.hm-dz-on .hm-todo,.hm-dz-on .hm-edge,.hm-dz-on .hm-acts{display:none!important}
.hm-dz-on .hm-dz-item{pointer-events:auto;cursor:grab;touch-action:none}
.hm-dz-on .hm-dz-item:active{cursor:grabbing}
.hm-dz-sel{outline:2.5px dashed var(--hm-pink);outline-offset:4px;border-radius:12px;background:rgba(224,80,143,.07)}
@media (hover:hover) and (pointer:fine){.hm-dz-on .hm-dz-item:not(.hm-dz-sel):hover{outline:2px dashed rgba(224,80,143,.45);outline-offset:4px;border-radius:12px}}
.hm-dz-tool{position:absolute;left:50%;bottom:100%;transform:translate(-50%,-10px);display:flex;gap:6px;white-space:nowrap;pointer-events:auto;z-index:2}
.hm-dz-tool.hm-dz-below{bottom:auto;top:100%;transform:translate(-50%,10px)}
.hm-dz-tool button{border:0;border-radius:999px;padding:0 13px;min-height:38px;font-weight:800;font-size:13.5px;font-family:inherit;background:var(--hm-solid);color:var(--hm-ink);box-shadow:var(--hm-sh)}
.hm-dz-top{position:absolute;z-index:30;top:calc(8px + env(safe-area-inset-top,0px));left:max(10px,env(safe-area-inset-left,0px));right:max(10px,env(safe-area-inset-right,0px));max-width:720px;margin:0 auto;display:flex;align-items:center;gap:10px;padding:9px 10px 9px 14px;background:var(--hm-solid);color:var(--hm-ink);border-radius:20px;box-shadow:var(--hm-sh)}
.hm-dz-ic{font-size:22px;line-height:1}
.hm-dz-tt{min-width:0}.hm-dz-tt b{display:block;font-size:15px;font-weight:900}.hm-dz-tt small{display:block;font-size:12px;color:var(--hm-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hm-dz-done{margin-left:auto;flex:none;min-height:42px;padding:0 20px;border:0;border-radius:999px;font-weight:900;font-size:15px;color:#fff;background:linear-gradient(180deg,#F57FB0,#E0508F);box-shadow:0 4px 12px -6px rgba(224,80,143,.9)}
.hm-dz-tray{position:absolute;z-index:30;bottom:calc(8px + env(safe-area-inset-bottom,0px));left:max(10px,env(safe-area-inset-left,0px));right:max(10px,env(safe-area-inset-right,0px));max-width:720px;margin:0 auto;display:grid;gap:8px;padding:10px 10px 11px;background:var(--hm-solid);color:var(--hm-ink);border-radius:22px;box-shadow:0 -6px 24px -10px rgba(40,20,80,.45)}
.hm-dz-tabs{display:flex;gap:6px;flex-wrap:wrap}
.hm-dz-tab{border:0;border-radius:999px;padding:0 13px;min-height:34px;font-weight:800;font-size:13.5px;background:var(--hm-line);color:var(--hm-ink)}
.hm-dz-tab.on{background:var(--hm-pink);color:#fff}
.hm-dz-cards{display:flex;gap:8px;overflow-x:auto;overscroll-behavior:contain;touch-action:pan-x;scroll-snap-type:x proximity;padding:1px 1px 3px;scrollbar-width:thin}
.hm-dz-card{flex:0 0 88px;scroll-snap-align:start;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 4px 7px;border:1.5px solid var(--hm-line);border-radius:16px;background:var(--hm-solid);color:var(--hm-ink);font-family:inherit}
.hm-dz-card b{max-width:100%;font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hm-dz-card small{font-size:10.5px;line-height:1.25;color:var(--hm-sub);text-align:center}
.hm-dz-card.on{border-color:var(--hm-pink);background:var(--hm-pink-soft)}
.hm-dz-card:disabled{opacity:.5}
.hm-dz-art{width:56px;height:56px;display:flex;align-items:center;justify-content:center;font-size:30px;line-height:1}
.hm-dz-art svg{width:100%;height:100%;display:block}
/* a phone on its side: the tray stands at the right, the top bar is a small pill at the left, the house keeps its height */
.hm-short .hm-dz-top{right:auto;max-width:min(360px,calc(100% - 236px));padding:6px 8px 6px 12px}.hm-short .hm-dz-tt small{display:none}.hm-short .hm-dz-done{min-height:38px;padding:0 16px}
.hm-short .hm-dz-tray{left:auto;top:calc(8px + env(safe-area-inset-top,0px));width:196px;margin:0;padding:8px;gap:6px;grid-template-rows:auto minmax(0,1fr);align-content:stretch}
.hm-short .hm-dz-tab{min-height:30px;font-size:12px;padding:0 9px}
.hm-short .hm-dz-cards{flex-direction:column;overflow-x:hidden;overflow-y:auto;touch-action:pan-y;scroll-snap-type:y proximity}
.hm-short .hm-dz-card{flex:0 0 auto;flex-direction:row;justify-content:flex-start;gap:8px;padding:5px 8px}
.hm-short .hm-dz-card b{flex:1;min-width:0;text-align:left}.hm-short .hm-dz-card small{display:none}.hm-short .hm-dz-art{width:38px;height:38px;flex:none}
.hm-dz-zones{position:absolute;left:0;top:0;height:100%;z-index:1;pointer-events:none;overflow:visible}
.hm-dz-zones polygon{fill:rgba(224,80,143,.1);stroke:rgba(224,80,143,.6);stroke-width:1.4px;stroke-dasharray:5 4;vector-effect:non-scaling-stroke}
@media (prefers-reduced-motion:no-preference){.hm-dz-zones{animation:hm-dz-in .18s ease-out}}
@keyframes hm-dz-in{from{opacity:0}}
.hm-dz-drag>svg,.hm-dz-drag>.hm-dz-fl{filter:drop-shadow(0 7px 5px rgba(40,20,60,.28));translate:0 -3%}
.hm-dz-stabs{margin-bottom:2px}
.hm-dz-it .hm-dz-art{width:76px;height:76px;align-self:center}
.hm-dz-btns{display:flex;gap:6px;margin-top:auto}.hm-dz-btns .hm-buy{flex:1;margin-top:0;padding:0 8px}
.hm-dz-go{min-height:42px;padding:0 13px;border-radius:12px;border:1.5px solid var(--hm-pink);background:transparent;color:var(--hm-pink);font-weight:800;font-family:inherit}
@media (prefers-reduced-motion:reduce){.hm-root *{animation:none!important;transition:none!important}}
`;
  document.head.appendChild(st);
}

/* ── open / close ─────────────────────────────────────────────────────────────────────────────── */
function later(fn, ms) { const t = setTimeout(() => { G.timers = G.timers.filter(x => x !== t); if (G.open) fn(); }, ms); G.timers.push(t); }
function build() {
  css();
  const root = document.createElement('div');
  // hm-unsized: the house's drawing stays out of layout until onResize knows its size (the ResizeObserver's first
  // call, in the same frame) — otherwise the first frame styled and laid it out at no size, then all over again
  root.className = 'hm-root hm-unsized'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '我们的家');
  root.innerHTML = `
    <div class="hm-scene" data-r="scene" tabindex="0" aria-label="我们的家：点地板走过去，点花盆浇水；电脑上可以用方向键">
      <div class="hm-sky" data-r="sky"></div>
      <div class="hm-ground" data-r="ground"></div>
      <div class="hm-band" data-r="band">
        <div class="hm-lay" data-r="hills"></div>
        <div class="hm-lay" data-r="world"><div class="hm-lay" data-r="house"></div><div class="hm-lay hm-actors" data-r="actors"><div class="hm-props" data-r="props"></div></div></div>
      </div>
      <div class="hm-skyfx" data-r="skyfx" aria-hidden="true"></div>
      <button type="button" class="hm-edge" data-r="edge" hidden></button>
      <div class="hm-hint" data-r="hint"${store.get('hm_hinted', 0) ? ' hidden' : ''} role="dialog" aria-label="欢迎回家">
        <b>欢迎回家 🏡</b>
        <ol><li><i>👆</i><span>点地板就走过去，往里往外都行；按住左下角的摇杆也能走</span></li><li><i>🌱</i><span>去花园种花，每人每天浇一次水</span></li><li><i>💞</i><span>两个人一起浇，花长得更快</span></li></ol>
        <div class="hm-hint-b"><button type="button" class="hm-hb1" data-a="hint-ok">开始吧</button><button type="button" class="hm-hb2" data-a="hint-help">看玩法</button></div>
      </div>
      <div class="hm-toast" data-r="toast" hidden></div>
    </div>
    <div class="hm-top">
      <button type="button" class="hm-x" data-a="x" aria-label="关闭">✕</button>
      <div class="hm-title" data-r="title"><b>🏡 我们的家</b><div class="hm-status" data-r="status" aria-live="polite"></div></div>
      <button class="hm-coins" data-r="coins" data-a="coins" aria-label="小窝币 · 怎么赚">🪙 0</button>
    </div>
    <nav class="hm-menu" data-r="menu" aria-label="家里的菜单">
      <button type="button" class="hm-mbtn" data-sheet="help" data-key="1" aria-pressed="false" aria-label="玩法"><i>❓</i><span>玩法</span></button>
      <button type="button" class="hm-mbtn" data-sheet="garden" data-key="2" aria-pressed="false" aria-label="花园"><i>🌱</i><span>花园</span></button>
      <button type="button" class="hm-mbtn" data-sheet="house" data-key="3" aria-pressed="false" aria-label="房子"><i>🏠</i><span>房子</span></button>
      <button type="button" class="hm-mbtn" data-sheet="shop" data-key="4" aria-pressed="false" aria-label="小店"><i>🎁</i><span>小店</span></button>
    </nav>
    <button type="button" class="hm-todo" data-r="todo" data-a="todo" hidden></button>
    <div class="hm-ctl hm-ctl-l" data-r="ctlL">
      <div class="hm-joy" data-r="joy" data-key="WASD" role="group" aria-label="摇杆：按住往哪边推就往哪边走，往上是往屋里走（电脑上用方向键）"><i class="hm-ja hm-ja-u">▲</i><i class="hm-ja hm-ja-d">▼</i><i class="hm-ja hm-ja-l">◀</i><i class="hm-ja hm-ja-r">▶</i><i class="hm-joy-k" data-r="joyk"></i></div>
      <button type="button" class="hm-pad hm-act" data-r="stairs" data-go="up" data-key="F" hidden><i>⬆</i><span>上楼</span></button>
    </div>
    <div class="hm-ctl hm-ctl-r" data-r="ctlR">
      <button type="button" class="hm-act" data-r="hug" data-a="acts" data-key="H" aria-haspopup="menu" aria-expanded="false" disabled hidden><i>💞</i><span>互动</span></button>
      <button type="button" class="hm-act" data-r="sit" data-a="sit" data-key="K" hidden><i>🛋️</i><span>坐下</span></button>
      <button type="button" class="hm-act" data-a="wave" data-key="J"><i>👋</i><span>招手</span></button>
    </div>
    <div class="hm-acts" data-r="acts" role="menu" aria-label="和 TA 一起" hidden>${Object.entries(ACTS).map(([k, v]) => `<button type="button" role="menuitem" class="hm-actb" data-act="${k}"><i>${v.e}</i><span>${v.n}</span></button>`).join('')}</div>
    <div class="hm-av-now" data-r="avNow" hidden><button type="button" class="hm-av-t" data-a="av-open"></button><button type="button" data-a="av-pp" aria-label="暂停 / 放">⏯</button><button type="button" data-a="av-mute" aria-label="这部手机静音">🔊</button></div>
    <div class="hm-piano" data-r="keys" role="group" aria-label="小钢琴" hidden><div class="hm-piano-top"><b>🎹 小钢琴</b><button type="button" data-a="keys-lo" aria-label="低一个八度">−</button><button type="button" data-a="keys-hi" aria-label="高一个八度">＋</button><button type="button" data-a="keys-x" aria-label="不弹了">✕</button></div><div class="hm-piano-row"></div></div>
    <div class="hm-av-mon" data-r="avMon" role="dialog" aria-label="小电脑" hidden><div class="hm-av-frame"><div class="hm-av-bez"><div class="hm-av-scrn"><div class="hm-av-top"><div class="hm-av-tabs" data-r="avTabs" role="tablist"></div><button type="button" class="hm-av-x" data-a="av-close" aria-label="关上电脑">✕</button></div><div class="hm-av-pane" data-r="avPane"></div><div class="hm-av-say" data-r="avSay" role="status" aria-live="polite" hidden></div></div></div><div class="hm-av-stand"></div><div class="hm-av-base"></div></div></div>
    <div class="hm-tv" data-r="tvWin" role="region" aria-label="正在一起看的视频" hidden><div class="hm-tv-bar" data-r="tvBar"><span class="hm-tv-ic" aria-hidden="true">📺</span><span class="hm-tv-t" data-r="tvT"></span><button type="button" class="hm-tv-b hm-tv-sz" data-r="tvSz" aria-label="调大小：点一下换大小（小、中、大、最大），也可以拖窗口的边和角">⇲</button><button type="button" class="hm-tv-b" data-a="tv-big" aria-label="放大，回到电脑屏幕上看">⤢</button><button type="button" class="hm-tv-b" data-a="tv-stop" aria-label="不看了">✕</button></div><div class="hm-tv-box" data-r="tvBox"></div><div class="hm-tv-rx" data-r="tvRx" aria-hidden="true"></div>${['tl', 't', 'tr', 'l', 'r', 'bl', 'b', 'br'].map(c => `<i class="hm-tv-rs" data-c="${c}" aria-hidden="true"></i>`).join('')}</div>
    <i class="hm-safeb" data-r="safeb" aria-hidden="true"></i>`;
  document.body.appendChild(root);
  UI.root = root;
  for (const el of $$('[data-r]', root)) UI[el.dataset.r] = el;
  // hills far behind the house, moving a little slower than it; wide enough for a wide screen
  { const wave = (f) => { let d = 'M0 20'; for (let x = 0; x <= 410; x += 5) d += 'L' + x + ' ' + f(x).toFixed(2); return d + 'L410 20Z'; };
    let t = 11; const rnd = () => { t = (t * 9301 + 49297) % 233280; return t / 233280; };
    let tl = 'M0 20L0 17.4'; for (let x = 0; x < 410;) { const w = 1.2 + rnd() * 1.6, h = .9 + rnd() * 1.5; tl += `Q${(x + w * .1).toFixed(2)} ${(17.4 - h).toFixed(2)} ${(x + w / 2).toFixed(2)} ${(17.4 - h).toFixed(2)}Q${(x + w * .9).toFixed(2)} ${(17.4 - h).toFixed(2)} ${(x + w).toFixed(2)} 17.4`; x += w; }
    UI.hills.innerHTML = `<svg class="hm-abs hm-hills" style="left:-130%;top:56%;width:410%;height:20%" viewBox="0 0 410 20" preserveAspectRatio="none" aria-hidden="true"><path class="hm-hf" d="${wave(x => 9 + 3.2 * Math.sin(x / 23) + 2 * Math.sin(x / 9.1 + 1))}"/><path class="hm-hn" d="${wave(x => 13.4 + 2.2 * Math.sin(x / 17 + 2) + 1.2 * Math.sin(x / 6.3))}"/><path class="hm-ht" d="${tl}L410 20Z"/></svg>`; }
  root.addEventListener('click', onClick);
  UI.keys.addEventListener('pointerdown', keysDown);
  UI.avMon.addEventListener('click', (e) => { if (e.target === UI.avMon) avScreenClose(); });
  UI.avPane.addEventListener('scroll', () => { if (G.yt) tvPlace(); }, { passive: true });
  UI.tvBar.addEventListener('pointerdown', tvDown); UI.tvBar.addEventListener('pointermove', tvMove);
  UI.tvBar.addEventListener('pointerup', tvUp); UI.tvBar.addEventListener('pointercancel', tvUp);
  UI.tvSz.addEventListener('pointerdown', szDown); UI.tvSz.addEventListener('pointermove', szMove);
  UI.tvSz.addEventListener('pointerup', szUp); UI.tvSz.addEventListener('pointercancel', szUp);
  for (const g of UI.tvWin.querySelectorAll('.hm-tv-rs')) { g.addEventListener('pointerdown', rsDown); g.addEventListener('pointermove', rsMove); g.addEventListener('pointerup', rsUp); g.addEventListener('pointercancel', rsUp); }
  UI.avMon.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.r2 === 'tvurl') { e.preventDefault(); tvGo(e.target.value); } });
  UI.scene.addEventListener('click', onScenePointer);
  UI.scene.addEventListener('pointerdown', arrDown); UI.scene.addEventListener('pointermove', arrMove);
  UI.scene.addEventListener('pointerup', arrUp); UI.scene.addEventListener('pointercancel', arrUp);
  UI.world.addEventListener('keydown', (e) => { const p = e.target.closest && e.target.closest('.hm-pot'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); potAction(+p.dataset.i); } });
  // the stick: eight ways, like the keys (the same on both phones: the partner's phone walks them the same way)
  const joy = UI.joy;
  const jmove = (e) => {
    const J = G.joy; if (!J || e.pointerId !== J.id) return;
    let dx = e.clientX - J.cx, dy = e.clientY - J.cy;
    const len = Math.hypot(dx, dy), max = J.r * .6;
    if (len > max) { dx *= max / len; dy *= max / len; }
    UI.joyk.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`;
    if (len < J.r * .18) return stopHold();
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)), v = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][(a + 8) % 8];
    startHold({ x: v[0], y: v[1] });
  };
  const jend = (e) => { const J = G.joy; if (!J || (e && e.pointerId !== J.id)) return; G.joy = null; joy.classList.remove('hm-on'); UI.joyk.style.transform = ''; stopHold(); };
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault(); try { joy.setPointerCapture(e.pointerId); } catch (err) {}
    const r = joy.getBoundingClientRect();
    G.joy = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2 };
    joy.classList.add('hm-on'); jmove(e);
  });
  joy.addEventListener('pointermove', jmove); joy.addEventListener('pointerup', jend); joy.addEventListener('pointercancel', jend); joy.addEventListener('lostpointercapture', jend);
  joy.addEventListener('contextmenu', (e) => e.preventDefault());
  P.cs = makeActor('cs'); P.yy = makeActor('yy');
  UI.hheart = document.createElement('div'); UI.hheart.className = 'hm-hheart'; UI.hheart.textContent = '💗'; UI.hheart.hidden = true; UI.hheart.setAttribute('aria-hidden', 'true'); UI.actors.appendChild(UI.hheart);
  if (API.pet && API.pet.svg) {
    const el = document.createElement('div'); el.className = 'hm-pet'; el.innerHTML = `<div class="hm-pin">${API.pet.svg}</div>`;
    el.setAttribute('aria-hidden', 'true'); UI.actors.appendChild(el);
    pet = { el, x: 47, y: G0 - 1.5, fi: 0, vx: 0, vy: 0, path: [], flip: false };
  } else pet = null;
  // The size arrives from the ResizeObserver after the first layout. Reading it here would force that
  // layout in the middle of building, which was most of what opening the house cost on a slow phone.
  try { G.ro = new ResizeObserver(onResize); G.ro.observe(UI.scene); } catch (e) { addEventListener('resize', onResize); requestAnimationFrame(onResize); }
}
function onResize() {
  if (!UI.scene) return;
  const vw = UI.scene.clientWidth, vh = UI.scene.clientHeight;
  if (!vw || !vh) return;
  // A phone on its side is short: the menus join the title row and the "next thing" chip moves down
  // between the buttons at the bottom, so the house keeps most of the height.
  const short = vh < 520 && vw > vh;
  UI.root.classList.toggle('hm-short', short);
  if (short) {
    // one row: ✕, where you are, the menus, 🪙 — the menus stand left of the coins, the title takes what is
    // left, and when that is too little the menus keep only their icons
    const cr = UI.coins.getBoundingClientRect(), xr = UI.root.querySelector('.hm-x').getBoundingClientRect();
    UI.menu.style.right = Math.max(12, vw - cr.left + 8).toFixed(0) + 'px';
    UI.root.classList.remove('hm-icons');
    let ml = UI.menu.getBoundingClientRect().left;
    if (ml - xr.right - 16 < 120) { UI.root.classList.add('hm-icons'); ml = UI.menu.getBoundingClientRect().left; }
    UI.title.style.maxWidth = Math.max(56, ml - xr.right - 16).toFixed(0) + 'px';
  } else { UI.menu.style.right = ''; UI.title.style.maxWidth = ''; UI.root.classList.remove('hm-icons'); }
  const rr = UI.root.getBoundingClientRect();
  // the buttons at the top: the title row, the menus, and (upright) the "next thing" chip under them
  const arr = !!(G.arr && UI.dzTop && UI.dzTray), menuB = (arr ? UI.dzTop : UI.menu).getBoundingClientRect().bottom - rr.top, top = arr || short ? menuB + 6 : menuB + 4 + 40 + 6, sb = UI.safeb.offsetHeight || 0;
  const upright = vw < 640 && vh > vw * 1.2, world = LVS[G.lv].world;
  const want = upright ? 44 : clamp(vw / 9.5, 58, 110);
  // upright, the house only needs to show from its highest room down: the sky above it may run behind the menus
  const tallU = upright ? 75 * (1 - (Math.min(...LVS[G.lv].rooms.map(r => r.top)) - 4) / 100) : 75;
  const fit = (reserve) => Math.max(1, Math.min(vw / want, (vh - sb - top - reserve) / tallU));
  let s = fit(0);
  // the buttons at the bottom stand on the lawn; if the lawn is too thin under them, the house moves up
  // the bottom buttons' real height (they get smaller on a narrow phone, and on the narrowest ⬆/⬇ sits
  // above ◀ ▶), with their margin and a little air
  const lawn = (k) => (100 - floorsOf()[0].front - 3.4) / 100 * 75 * k, ctl = arr ? (short ? 0 : UI.dzTray.offsetHeight + 14) : Math.max(UI.ctlL.offsetHeight, UI.ctlR.offsetHeight, 46) + 16;
  const sideRoom = !arr && (vw - world * s) / 2 >= 200;   // a wide screen: the buttons stand beside the house
  let reserve = sideRoom ? 0 : arr ? ctl : Math.max(0, ctl - lawn(s));
  if (arr) s = fit(reserve);   // arranging: the whole house stands above the tray, the lawn in front of it too
  else if (reserve) { s = fit(reserve); reserve = Math.max(0, ctl - lawn(s)); }
  G.viewW = arr && short ? Math.max(200, vw - UI.dzTray.getBoundingClientRect().width - 26) : 0;
  G.VW = vw; G.VH = vh; G.W = 100 * s; G.H = 75 * s; G.top = vh - sb - reserve - G.H; G.hudB = top; G.camPx = null;
  UI.band.style.cssText = `top:${G.top.toFixed(1)}px;width:${G.W.toFixed(1)}px;height:${G.H.toFixed(1)}px;--hm-u:${s.toFixed(3)}px`;
  UI.ground.style.top = (G.top + (floorsOf()[0].back - 3) / 100 * G.H).toFixed(1) + 'px';
  G.skyH = Math.max(60, G.top + .55 * G.H - top);
  UI.sky.style.cssText = `top:${top.toFixed(1)}px;height:${G.skyH.toFixed(1)}px`;
  UI.root.style.setProperty('--hm-u', s.toFixed(3) + 'px');
  UI.todo.style.top = short ? '' : (menuB + 4).toFixed(0) + 'px';
  // what is playing goes under the menus — under the 「下一步」 chip too when that is up there (on a phone held sideways it is at the bottom)
  G.avTop = [Math.round(menuB + 6), Math.round(menuB + 4 + Math.max(36, UI.todo.offsetHeight || 0) + 8), short];
  UI.toast.style.top = (top + 2).toFixed(0) + 'px';
  // (the first time, a frame later: the first frame lays out the buttons, the next one the house — together they were
  // the slowest frame of the opening on a slow phone)
  if (UI.root.classList.contains('hm-unsized')) requestAnimationFrame(() => { if (UI.root) UI.root.classList.remove('hm-unsized'); });
  sizeMini();
  G.edge = null;
  tvPlace();
}
/* ── the keyboard (asked 2026-11-25: 「for laptop can use keyboard 我们的家」) ──
   ← → ↑ ↓ or W A S D walk for as long as they are held — two at once go diagonally, ↑ is into the room and ↓ out of
   it — F takes the stairs, Space does the 「下一步」 chip, E waters / picks / plants the pot you stand by, H 抱抱,
   J 招手, K 坐下 (again: stand up), 1–4 the menus, Esc closes a sheet or the house. Never while typing, never with
   ⌘/Ctrl/Alt (those are the browser's). */
const KEY_MENU = { 1: 'help', 2: 'garden', 3: 'house', 4: 'shop' };
const keyName = (e) => (e.key && e.key.length === 1 ? e.key.toLowerCase() : e.key);
const KEY_V = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };
function keysV() { let x = 0, y = 0; for (const k of G.keys || []) { const v = KEY_V[k]; if (v) { x += v[0]; y += v[1]; } } return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }; }
function onKey(e) {
  if (G.zMenu && e.key === 'Escape') { e.preventDefault(); zMenuClose(); return; }
  const box = e.target && e.target.dataset ? e.target.dataset.r2 : '';
  if (G.avOpen && box && (e.key === 'Enter' || e.key === 'Escape') && !e.isComposing) {
    e.preventDefault();
    if (box === 'rename') { if (e.key === 'Enter') plRenSave(); else { G.avRen = null; G.avRenV = null; avScreenRender(); } return; }
    if (e.key === 'Enter') { if (box === 'uptitle') upGo(); else if (box === 'tvurl') tvGo(e.target.value); return; }
  }
  if (e.key === 'Escape') { if (G.avOpen) avScreenClose(); else if (G.keysOn) keysClose(); else if (UI.acts && !UI.acts.hidden) closeActs(); else if (G.sheet) closeSheet(); else if (G.arr) arrClose(); else close(); return; }
  if (G.avOpen) return;   // the screen has its own buttons and its own text box
  if (keysKey(e)) return;
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))) return;
  if (G.arr && !G.sheet && arrKey(e)) return;
  const k = keyName(e);
  if (KEY_MENU[k]) { e.preventDefault(); if (G.sheetKind === KEY_MENU[k]) closeSheet(); else openSheet(KEY_MENU[k]); return; }
  if (G.sheet || (UI.hint && !UI.hint.hidden && (k === ' ' || k === 'Enter'))) return;   // a sheet or the welcome card: their own buttons
  if (KEY_V[k]) {
    e.preventDefault();
    if (!G.keys.has(k)) { G.keys.add(k); G.keyAt = performance.now(); G.keyTap = k; startHold(keysV()); }
    return;
  }
  const a = P[meK()], L = LVS[G.lv];
  if (e.repeat) return;
  if (k === 'f') { e.preventDefault(); if (!L.stairs) return say('两层小楼才有楼梯'); const up = a.fi !== 1; walkMe(a.x, up ? G1 : G0, up ? 1 : 0); return; }
  if (k === ' ' || k === 'Enter') {
    if (e.target && e.target.closest && e.target.closest('button')) return;   // a focused button presses itself
    e.preventDefault(); if (UI.todo && !UI.todo.hidden) UI.todo.click(); return;
  }
  if (k === 'e') { e.preventDefault(); const i = potHere(); if (i >= 0) potAction(i); else say('走到花盆旁边，再按 E'); return; }
  if (k === 'h') { e.preventDefault(); hug(); return; }
  if (k === 'l') { e.preventDefault(); interact('hand'); return; }
  if (k === 'j') { e.preventDefault(); wave(); return; }
  if (k === 'k') { e.preventDefault(); if (a.sit >= 0 || (G.seats && G.seats.length)) sitDown(); else say('客厅里摆一张沙发，就能坐下'); return; }
}
function onKeyUp(e) {
  const k = keyName(e);
  if (!KEY_V[k] || !G.keys || !G.keys.has(k)) return;
  G.keys.delete(k);
  const v = keysV();
  if (v.x || v.y) return startHold(v);
  stopHold();
  // a quick tap is a step; holding is a walk
  if (G.keyTap === k && performance.now() - (G.keyAt || 0) < 180) { const a = P[meK()], [dx, dy] = KEY_V[k]; walkMe(a.x + dx * 8, a.y + dy * 3.5, Math.max(0, a.fi)); }
}
// a held key whose release went to another window would walk forever
function onBlur() { if (G.keys) G.keys.clear(); stopHold(); }
// the pot you stand by, on your floor, or -1
function potHere() {
  const a = P[meK()], L = LVS[G.lv];
  let best = -1, bd = 8;
  (L.pots || []).forEach((pp, i) => { if (floorOfY(pp[1]) !== a.fi) return; const d = Math.hypot(a.x - pp[0], (a.y - pp[1]) * 1.6); if (d < bd) { bd = d; best = i; } });
  return best;
}
function onClick(e) {
  // any tap in the house lets it make sound (phones need one) — once the house has something that makes sound: starting
  // the sound costs ~200 ms the first time (measured, a Mac), and in a house with no speaker, computer or piano that was
  // a hitch on the first walk for nothing
  if (AU.unlocked ? AU.ctx && AU.ctx.state !== 'running' : avPiece('speaker') || avPiece('computer') || avPiece('piano')) auUnlock();
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (avClick(b)) return;
  if (b.dataset.a === 'x') return close();
  if (b.dataset.a === 'coins') { try { API.coinGuide(); } catch (err) {} return; }
  if (b.dataset.a === 'close-sheet') return closeSheet();
  if (b.dataset.a === 'hint-ok') return hideHint();
  if (b.dataset.a === 'hint-help') { hideHint(); return openSheet('help'); }
  if (b.dataset.a === 'todo') { const i = +b.dataset.todo; if (i >= 0) { closeSheet(); return potAction(i); } return openSheet('garden'); }
  if (b.dataset.sheet) { if (G.sheetKind === b.dataset.sheet) return closeSheet(); return openSheet(b.dataset.sheet); }
  if (b.dataset.a === 'acts') return openActs();
  if (b.dataset.act) return interact(b.dataset.act);
  if (b.dataset.a === 'wave') return wave();
  if (b.dataset.a === 'sit') return sitDown();
  if (b.dataset.a === 'nest') { close(); try { API.openNest(); } catch (err) {} return; }
  if (b.dataset.seed) { const i = +b.dataset.potI; closeSheet(); return goTo(i, { t: 'plant', pot: i, seed: b.dataset.seed }); }
  if (b.dataset.a === 'arr') return arrOpen();
  if (b.dataset.a === 'arr-done') return arrClose();
  if (b.dataset.a === 'arr-flip') return arrFlip();
  if (b.dataset.a === 'arr-stow') return arrStow();
  if (b.dataset.a === 'arr-shop') { const t = G.arr ? G.arr.tab : 'garden'; arrClose(); if (t === 'room' || t === 'wall') { G.houseTab = t; return openSheet('house'); } G.shopTab = 'garden'; return openSheet('shop'); }
  if (b.dataset.dzTab && G.arr) { G.arr.tab = b.dataset.dzTab; return arrTray(); }
  if (b.dataset.dzCard) return arrPick(b.dataset.dzCard);
  if (b.dataset.dzGo) return arrOpen(b.dataset.dzGo);
  if (b.dataset.shopTab) { G.shopTab = b.dataset.shopTab; return renderPanel(); }
  if (b.dataset.houseTab) { G.houseTab = b.dataset.houseTab; return renderPanel(); }
  if (b.dataset.buy) return buy(b.dataset.buy);
  if (b.dataset.pot) { closeSheet(); return potAction(+b.dataset.pot); }
  const go = b.dataset.go, a = P[meK()], L = LVS[G.lv];
  if (!go) return;
  if (G.sheet) closeSheet();
  if (go === 'up') return walkMe(a.x, G1, 1);
  if (go === 'down') return walkMe(a.x, G0, 0);
  if (go === 'garden') { walkMe(20, G0 + 2, 0); mark(20, G0 + 2); return; }
  if (go === 'living') { const r = L.rooms[0], x = (r.x0 + r.x1) / 2 - 3; walkMe(x, G0, 0); mark(x, G0); return; }
}
function onVis() {
  if (!G.open) return;
  if (document.hidden) { if (G.keys) G.keys.clear(); stopHold(); meteorArm(); const a = P[meK()]; send('away', { x: r1(a.x), y: r1(a.y), f: a.fi }); return; }
  tickDay(); loadSave(true); auWake();
  hello();   // the channel reopens on its own a moment after the phone wakes
}
// say hello once the channel is up (it takes a moment to join), then the heartbeat keeps it fresh
function hello() {
  if (!API || !API.online) return;
  clearTimeout(G.helloT);
  let tries = 0;
  const go = () => { G.helloT = 0; if (!G.open || document.hidden) return; if (send('hi', helloData())) return; if (++tries < 30) G.helloT = setTimeout(go, 600); };
  G.helloT = setTimeout(go, 300);
}
const helloData = () => { const a = P[meK()], q = a.sit >= 0 && G.seats ? G.seats[a.sit] : null; return { x: r1(a.x), y: r1(a.y), f: a.fi, lv: G.lv, s: a.sit, sp: q ? q.pc : undefined, sk: q ? q.k : undefined, w: a.awake ? 1 : 0, lt: Object.keys(G.lights || {}), sw: G.sw, tvc: G.tvc || 0 }; };
// where the partner sits or lies, as their phone says (hello, heartbeat): a phone that came home late still sees them in bed
function seatFrom(b, m) {
  if (!Number.isInteger(m.s) || b.path.length || b.hv) return;
  const si = m.s >= 0 ? seatOf(m.s, m.sp, m.sk) : -1;
  if (si >= 0) { if (b.sit !== si || !!b.awake !== !!m.w) { const q = G.seats[si]; b.sit = si; b.sitWant = -1; b.x = q.x; b.y = q.y; b.fi = q.fi; b.awake = !!m.w; poseSit(b); } }
  else if (m.s < 0 && b.sit >= 0) standUp(b);
}
// the date this phone is on: thirst resets at midnight, festivals come and go
function tickDay(force, opening) {
  let t = G.today; try { t = API.today(); } catch (e) {}
  const per = (document.documentElement.getAttribute('data-period') || 'day');
  const night = per === 'night', dusk = per === 'dusk';
  const changed = t !== G.today || night !== G.night || dusk !== G.dusk;
  if (t !== G.today) festCache.clear();
  G.today = t; G.night = night; G.dusk = dusk; G.shower = night ? showerOf(nightOf(t)) : '';
  const all = themesAt(t), fest = all.length ? topFest(t, all) : null, fests = all.map(x => x.id).join();
  const season = seasonOf(t);
  if (force || changed || fest !== G.fest || season !== G.season || fests !== G.festKey) {
    G.fest = fest; G.season = season; G.festKey = fests; G.fests = new Set(all.map(x => x.id));
    const sc = UI.scene;
    if (sc) {
      sc.classList.toggle('hm-night', night); sc.classList.toggle('hm-dusk', dusk);
      for (const f of Object.keys(FESTS)) sc.classList.toggle('hm-f-' + f, f === fest);
      for (const s of ['spring', 'summer', 'autumn', 'winter']) sc.classList.toggle('hm-s-' + s, s === season);
    }
    // Opening is staged a frame at a time — the house fades in over 0.3 s, so nobody sees it arrive in parts, and on a
    // slow phone no single frame has to do it all: (1) the buttons, and the house's size from the ResizeObserver;
    // (2) the house and the sky; (3) what stands on the floors; then the app behind goes still (API.ready). Done in one
    // or two frames, the first one ran to 110–170 ms at 4× CPU (smooth-test).
    if (opening) { cancelAnimationFrame(G.houseRaf); G.houseRaf = requestAnimationFrame(() => { G.houseRaf = 0; if (!G.open) return; renderHouse(true); renderSky(); }); }
    else { renderHouse(); renderSky(); }
    renderPanel();
  }
  meteorArm();
}
function open(api) {
  API = api;
  if (G.open) close(true);
  G.me = api.me === 'yy' ? 'yy' : 'cs';
  G.open = true; G.last = 0; G.metLastT = 0; G.metLive = null; G.hold = null; G.keys = new Set(); G.joy = null; G.hand = null; G.closeT = 0; G.camX = 0; G.camT = null; G.camPx = null; G.lead = 'me'; G.edge = null; G.verSaid = 0; G.sheet = null; G.sheetKind = '';
  G.arr = null; G.dzSig = ''; G.dzSaidAt = 0; G.shopTab = null; G.houseTab = null;
  G.mhPx = 0; G.sofaSig = ''; G.dance = null; G.tvDrag = null;
  G.mu = { rev: 0, mode: 'list' }; G.tv = null; G.tvPeer = false; G.avShow = null; G.avPhotos = null; G.avFilms = null; G.avOpen = false; G.avTab = 'music'; G.avUp = null; G.keysOn = false; G.filmOn = false;
  G.songs = []; G.songUrl = G.songUrl || {}; G.songGet = {}; G.auHear = null;
  G.partner = { at: 0, on: false, x: 0, f: 0, away: false };
  G.srv = { data: blank(), rev: 0, loaded: false }; G.remote = [];
  G.pending = store.get(pendKey(), []).filter(op => op && op.t && op.who === CHAR[G.me]);
  if (api.initial) G.srv = { data: norm(api.initial.data), rev: api.initial.rev || 0, loaded: true };
  G.view = fold(G.srv.data, G.pending);
  G.today = ''; G.fest = undefined; G.fests = new Set(); G.festKey = null; G.season = '';
  festCache.clear(); dayCache.clear();
  try { G.today = API.today(); } catch (e) { G.today = new Date().toISOString().slice(0, 10); }
  G.lv = levelOf();
  build();
  // where each of you was when you last left
  const pos = G.view.pos || {};
  for (const k of ['cs', 'yy']) { const p = pos[CHAR[k]]; if (p && typeof p.x === 'number') { const fi = p.f && LVS[G.lv].stairs ? 1 : 0; P[k].fi = fi; [P[k].x, P[k].y] = clampPos(p.x, typeof p.y === 'number' ? p.y : (fi ? G1 : G0), fi); if (p.z && Date.now() - p.at < Z_KEEP && Date.now() >= p.at - 6e4) P[k].zPend = { x: p.x, y: p.y, at: p.at, zt: p.zt }; } }
  if (pet) { const m = P[meK()]; pet.fi = m.fi; [pet.x, pet.y] = clampPos(m.x - 6, m.y - 1.5, m.fi); }
  P[meK()].el.classList.add('hm-me');
  P[peerK()].el.classList.add('hm-off');
  for (const k of ['cs', 'yy']) P[k].el.querySelector('.hm-tag').textContent = (k === meK() ? '我 · ' : '') + nameOf(k);
  tickDay(true, true); renderCoins(); status();
  if (G.night && G.shower && !REDUCE) { const k = 'hm_shower_' + nightOf(G.today); if (!store.get(k, 0)) { store.set(k, 1); later(() => say(`🌠 今晚是${G.shower}流星雨 · 抬头看看天上，看到流星点一下天空许个愿`), 1800); } }
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVis);
  if (API.online) {
    API.live.on('hm', onLive);
    API.live.want(true);
    hello();
    G.beat = setInterval(() => { if (!G.open || document.hidden) return; beat(); if (G.partner.on && Date.now() - G.partner.at > GONE_MS) { G.partner.on = false; P[peerK()].el.classList.add('hm-off'); P[peerK()].hv = null; letGo(false); stopDance(false); status(); } }, BEAT_MS);
  }
  G.poll = setInterval(() => { if (G.open && !document.hidden) { tickDay(); if (!G.partner.on || !API.online) loadSave(true); } }, POLL_MS);
  G.tick = setInterval(() => { if (G.open) { tickDay(); recompute(); clockTick(); } }, 60000);
  loadSave(!!api.initial);
  G.raf = requestAnimationFrame(frame);
  G.avT = setInterval(avTick, 250);
  G.bedT = setInterval(bedTick, 1000); G.bedLvl = 0; G.bedWant = 0; G.petBed = null; G.lights = {}; G.sw = {}; G.tvc = 0; G.swNight = null;
  later(noteCheck, 900);
  songsLoad();
}
function close(quiet) {
  if (!G.open) return;
  // where I was, so the partner's phone can say so while I'm away
  const a = P[meK()];
  if (a && API) {
    const op = { t: 'pos', who: CHAR[meK()], x: a.x, y: a.y, f: a.fi === 1 ? 1 : 0, at: Date.now(), ...(isBed(a.sit) && !a.awake ? { z: 1, zt: a.zAt || Date.now() } : {}) };
    if (apply(G.view, op)) { G.pending.push(op); store.set(pendKey(), G.pending); flushOnClose(); }
  }
  if (a) send('bye', { x: r1(a.x), y: r1(a.y), f: a.fi }); else send('bye', {});
  // the music goes with whoever leaves last; a partner still home keeps it playing on their phone
  clearInterval(G.avT); clearInterval(G.bedT); zMenuClose(); avScreenClose(); ytDrop(); stopDance(false); keysClose(); muStopLocal(); quietAll();
  G.open = false; G.arr = null;
  closeSheet();
  if (G.raf) cancelAnimationFrame(G.raf); G.raf = 0;
  cancelAnimationFrame(G.propsRaf); G.propsRaf = 0; cancelAnimationFrame(G.houseRaf); G.houseRaf = 0;
  clearInterval(G.beat); clearInterval(G.poll); clearInterval(G.tick); clearTimeout(G.helloT); clearTimeout(G.metT); G.metT = 0; G.metLive = null;
  for (const t of G.timers) clearTimeout(t); G.timers = [];
  try { G.ro && G.ro.disconnect(); } catch (e) {}
  document.removeEventListener('keydown', onKey);
  document.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onBlur);
  document.removeEventListener('visibilitychange', onVis);
  removeEventListener('resize', onResize);
  if (API && API.online) { try { API.live.on('hm', () => {}); API.live.want(false); } catch (e) {} }
  if (UI.root) UI.root.remove();
  for (const k of Object.keys(UI)) delete UI[k];
  pet = null; delete P.cs; delete P.yy;
  if (!quiet && API && API.onClose) { try { API.onClose(); } catch (e) {} }
}
// leaving still saves where you stood (and anything not saved yet), without holding the screen up
function flushOnClose() {
  const api = API;
  const ops = G.pending.slice();
  (async () => {
    let srv = { data: G.srv.data, rev: G.srv.rev };
    for (let tries = 0; tries < 4 && ops.length; tries++) {
      // an action that does not apply yet (it builds on the partner's save, not loaded) stays on the phone's
      // list and is replayed the next time the house opens, instead of being taken off unsent
      let data = norm(srv.data); const done = [];
      for (const op of ops) { const n = apply(data, op); if (n) { data = n; done.push(op); } else if (landed(data, op)) done.push(op); }
      const clear = () => { const sent = new Set(done.map(o => JSON.stringify(o))); store.set(pendKeyFor(api), store.get(pendKeyFor(api), []).filter(o => !sent.has(JSON.stringify(o)))); };
      if (!done.some(op => apply(norm(srv.data), op))) { clear(); return null; }   // nothing new to write
      try {
        const r = await api.save.put(data, srv.rev);
        // take only what this sent off the phone's list: the house may already be open again with new actions
        clear();
        try { api.onSave(data, (data.picked || 0) > ((srv.data && srv.data.picked) || 0)); } catch (e) {}
        return r;
      }
      catch (e) { if (e && e.stale) { srv = { data: e.data, rev: e.rev }; continue; } return null; }
    }
  })();
}
const pendKeyFor = (api) => `hm_pending_${api && api.matchId || 'demo'}_${CHAR[G.me]}`;

const actorTest = (a) => ({ x: a.x, y: a.y, f: a.fi, where: where(a), path: a.path.length, hold: a.hv ? [a.hv.x, a.hv.y] : 0, s: a.fi === -1 ? .88 : depthS(a.y, a.fi), z: +a.el.style.zIndex || 0, sit: a.sit, flip: !!a.flip });
css();   // when the file loads (its own task), so opening doesn't also pay for restyling the page
window.HomeGame = {
  open, close: () => close(),
  isOpen: () => !!G.open, sheet: (k) => { if (G.open) openSheet(k); },
  // for the tests: the rules on their own, and the state of the open house
  test: {
    api: () => API, pl: () => clone((G.view && G.view.pl) || null), plSaved: () => clone((G.srv.data && G.srv.data.pl) || null),
    SEEDS, HOUSE, LVS, FESTS, grow, apply, fold, blank, norm, festWin, seedState: (k) => seedState(k, G.today),
    state: () => !G.open ? null : ({
      me: G.me, lv: G.lv, today: G.today, fest: G.fest, season: G.season, night: G.night, camX: G.camX, W: G.W, H: G.H,
      rev: G.srv.rev, pending: G.pending.length, remote: G.remote.length, view: clone(G.view), partner: { ...G.partner }, lead: G.lead,
      cs: actorTest(P.cs), yy: actorTest(P.yy),
      pet: pet ? { x: pet.x, y: pet.y, f: pet.fi } : null, near: !!near(),
      pots: LVS[G.lv].pots.map((_, i) => { const q = potInfo(i); return { seed: q.pl && q.pl.seed, id: q.pl && q.pl.id, stage: q.g.stage, wilted: q.g.wilted, mine: q.mine, theirs: q.theirs, thirsty: q.thirsty, bloom: q.bloom, empty: q.empty }; }),
    }),
    act: (op) => act(op), potAction: (i) => potAction(i), walk: (x, f, y) => walkMe(x, y != null ? y : (f ? G1 : G0), f ? 1 : 0), tick: () => { tickDay(); recompute(); clockTick(); },
    teleport: (x, f, y) => { const a = P[meK()]; a.fi = f ? 1 : 0; [a.x, a.y] = clampPos(x, y != null ? y : (f ? G1 : G0), a.fi); a.path = []; a.hv = null; },
    hold: (dx, dy) => startHold({ x: dx, y: dy }), stop: () => stopHold(),
    geo: () => ({ floors: clone(floorsOf()), band: floorsOf().map((_, i) => band(i)), passY: floorsOf().map((_, i) => passY(i)), walls: floorsOf().map((_, i) => walls(i)), xRange: floorsOf().map((_, i) => xRange(i)), seats: clone(G.seats || []), stairs: LVS[G.lv].stairs || null }),
    route: (x, y, f) => route(P[meK()], x, y, f), depth: (y, f) => depthS(y, f),
    interact: (k) => interact(k), hand: () => (G.hand ? { order: G.hand.order } : null),
    hear: (m) => onLive({ v: HOME_V, who: CHAR[peerK()], ...m }), dance: () => !!G.dance, quiet: () => [...QUIET], yt: () => !!G.yt,
    tvWin: () => { const w = UI.tvWin; if (!w || w.hidden) return null; const r = w.getBoundingClientRect(), b = UI.tvBox.getBoundingClientRect(); return { mode: w.classList.contains('hm-tv-dock') ? 'dock' : 'mini', side: w.classList.contains('hm-tv-side'), x: r.left, y: r.top, w: r.width, h: r.height, bx: b.left, by: b.top, bw: b.width, bh: b.height, title: UI.tvT.textContent, area: (() => { const A = tvArea(); return { x0: A.x0, x1: A.x1, y0: A.y0, y1: A.y1 }; })() }; },
    nearFree: (f, x, y) => nearFree(f, x, y), builtins: () => builtins(), seatsNow: () => clone(G.seats || []), sofaSeatAt: (x, y) => sofaSeatAt(x, y),
    bedSpotAt: (x, y) => bedSpotAt(x, y), sitAt: (i) => sitAt(i), sitDown: () => sitDown(), zMenu: (i) => zMenu(i),
    redraw: () => tickDay(true),
    bed: () => ({ lvl: G.bedLvl, want: G.bedWant, petBed: clone(G.petBed), petHome: !!(pet && pet.home), pet: pet ? { x: pet.x, y: pet.y, fi: pet.fi } : null, beds: clone(G.beds || []), notes: clone((G.view && G.view.notes) || []),
      me: { sit: P[meK()].sit, awake: !!P[meK()].awake }, peer: { sit: P[peerK()].sit, awake: !!P[peerK()].awake, away: !!P[peerK()].zAway },
      label: UI.sit ? UI.sit.textContent : '', duvets: $$('.hm-duvet').length, dim: (() => { const e = $('.hm-bdim:not(.hm-rdark)'); return e ? (e.classList.contains('hm-on2') ? 2 : e.classList.contains('hm-on1') ? 1 : 0) : 0; })() }),
    bedSince: (ms) => { G.bedSince = Date.now() - ms; bedTick(); }, useAt: (x, y) => useAt(x, y), useDo: (id, k) => useDo(id, k, true), sw: () => ({ ...G.sw }), tvc: () => G.tvc || 0, mate: (i) => mate(i), lampAt: (x, y) => lampAt(x, y), lights: () => Object.keys(G.lights || {}), lightFlip: (r) => lightFlip(r), peerSeat: (s, w) => { const b = P[peerK()]; seatFrom(b, { s, w }); },
    // a partner who is home, on this phone only (the two-phone tests do it for real)
    fakePeer: (x, y, f = 0) => { G.partner.on = true; G.partner.at = Date.now() + 1e9; const b = P[peerK()]; b.el.classList.remove('hm-off'); b.fi = f; [b.x, b.y] = clampPos(x, y != null ? y : G0, f); b.path = []; b.hv = null; status(); },
    peerWalk: (x, f = 0, y) => { const b = P[peerK()]; b.path = route(b, x, y != null ? y : (f ? G1 : G0), f); G.lead = "peer"; },
    classes: () => ({ cs: P.cs.el.className, yy: P.yy.el.className }),
    obst: () => clone(G.obst || []), blocked: (x, y, f = 0) => blocked(x, y, f), clearLine: (f, x0, y0, x1, y1) => clearLine(f, x0, y0, x1, y1),
    flush: () => flush(), load: () => loadSave(true),
    DECO, FEST_PIECES, dzDef: (id) => { const d = dzDef(id); return d ? { ...d, svg: undefined } : null; },
    dz: () => dzPieces().map(p => ({ id: p.id, x: p.x, y: p.y, fl: p.fl, placed: p.placed })), dzOwned: () => dzOwned(),
    dzClamp: (id, x, y) => dzClamp(dzDef(id), x, y), dzFree: (id, x, y) => dzFree(dzDef(id), x, y, id), dzRect: (id, x, y) => dzRect(dzDef(id), x, y), dzSolids: (id) => dzSolids(dzDef(id), id), viewW: () => viewW(),
    sky: () => ({ stars: UI.sky ? UI.sky.querySelectorAll('.hm-star').length : 0, spk: UI.sky ? UI.sky.querySelectorAll('.hm-spk').length : 0, moon: !!(UI.sky && UI.sky.querySelector('.hm-sun.hm-moon svg')),
      shower: G.shower || '', armed: !!G.metT, next: nextMeteor(), live: metLive() ? { id: G.metLive.id, wished: { ...G.metLive.wished } } : null, flying: UI.sky ? UI.sky.querySelectorAll('.hm-meteor').length : 0 }),
    av: () => ({ mu: G.mu ? { ...G.mu } : null, now: (() => { const n = muNow(); return n ? { id: n.s.id, pos: n.pos } : null; })(), list: songList().map(q => q.id), src: muSource(), hear: G.auHear,
      open: !!G.avOpen, tab: G.avTab, keys: !!G.keysOn, tv: G.tv ? { ...G.tv } : null, show: G.avShow ? { ...G.avShow, i: phIndex() } : null, songs: (G.songs || []).map(q => q.id),
      au: { ctx: !!AU.ctx, unlocked: AU.unlocked, url: AU.url, paused: AU.el ? AU.el.paused : null, synth: AU.synth ? AU.synth.tune.id : '', vol: AU.vol ? +AU.vol.gain.value.toFixed(3) : null, lp: AU.lp ? Math.round(AU.lp.frequency.value) : null, held: AU.held } }),
    avHear: (x, y, f, k) => hearFrom(k ? avPiece(k) : muSource(), { x, y, fi: f }), avPlay: (id) => muPlay(id), avToggle: () => muToggle(), avSkip: (d) => muSkip(d), avOpen: (t) => avScreenOpen(t), avClose: () => avScreenClose(),
    avUse: (k) => avUse(k), refreshOwned: () => refreshOwned(), keyHit: (m) => keyHit(m, 'me'), tvGo: (v) => tvGo(v), ytId: (v) => ytId(v), songAfter: (id, mode, at) => (songAfter(id, mode, at) || {}).id, TUNES, tuneOf: (id) => { const t = tuneOf(id); return t ? { d: t.d, loop: t.loop, n: t.mel.notes.length, b: t.bass.notes.length, bassLen: t.bass.len } : null; },
    meteorsIn: (slot, shower) => meteorsIn(slot, shower), showerOf: (d) => showerOf(d), nightOf: (d) => nightOf(d), fly: (m) => meteorFly(m || nextMeteor()), wish: () => wish('me'), inAir: (x, y) => inAir(x, y), STARS,
    arr: () => (G.arr ? { sel: G.arr.sel, tab: G.arr.tab, camT: G.arr.camT, dragging: !!G.arr.drag } : null), arrOpen: (id) => arrOpen(id), arrClose: () => arrClose(), arrPick: (id) => arrPick(id),
  },
};
})();
