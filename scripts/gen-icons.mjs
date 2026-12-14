// PWA 아이콘 생성 — 로컬 Chromium 으로 HTML 배지를 그려 PNG 로 저장한다.
// KB GIS 앱 아이콘 한 쌍(KB 노랑 #FFBC00 · KB 회색 #60584C):
//   KB GIS Market       — 노랑 바탕, 회색 KB 상자          ← 이 저장소 (KB GIS Meeting Note 저장소와 같은 스크립트)
//   KB GIS Meeting Note — 회색 바탕, 노랑 KB 상자
//   웹앱 아이콘은 원형 심볼(symbolHtml), 안드로이드 APK(--android)는 예전 글자형(html) 그대로
//   node scripts/gen-icons.mjs            (= market, icons/ 에 씀)
import { createRequire } from 'module';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const Y = '#FFBC00', G = '#60584C';
const APPS = {
  market: { bg: Y, box: G, boxText: Y, gis: G, name: ['Market'], nameColor: G },
  note:   { bg: G, box: Y, boxText: G, gis: Y, name: ['Meeting', 'Note'], nameColor: '#FFFFFF' },
};

// inset = 내용을 가운데로 모으는 비율(마스크용 아이콘은 안전 영역 안에 들어오도록 더 작게)
// round = 모서리를 둥글게 깎고 바깥은 투명(구형 안드로이드), fgOnly = 바탕 없이 전경만(적응형 아이콘)
function html(app, S, inset, { round = false, fgOnly = false } = {}) {
  const a = APPS[app], k = 1 - inset * 2, u = (f) => +(S * f * k).toFixed(2), o = S * inset;
  const nameSize = a.name.length > 1 ? 0.155 : 0.19;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;background:transparent}
    .c{position:relative;width:${S}px;height:${S}px;background:${fgOnly ? 'transparent' : a.bg};overflow:hidden;font-family:Inter,'Helvetica Neue',Arial,sans-serif;${round ? 'border-radius:22.5%;' : ''}}
    .in{position:absolute;left:${o}px;top:${o}px;width:${S - 2 * o}px;height:${S - 2 * o}px}
    .kb{position:absolute;left:${u(.14)}px;top:${u(.14)}px;width:${u(.30)}px;height:${u(.30)}px;border-radius:${u(.07)}px;
        background:${a.box};color:${a.boxText};font:900 ${u(.15)}px/${u(.30)}px Inter,sans-serif;text-align:center;letter-spacing:-.03em}
    .gis{position:absolute;left:${u(.50)}px;top:${u(.235)}px;font:800 ${u(.11)}px/1 Inter,sans-serif;color:${a.gis};letter-spacing:.06em}
    .name{position:absolute;left:${u(.14)}px;bottom:${u(.13)}px;font:800 ${u(nameSize)}px/1.02 Inter,sans-serif;color:${a.nameColor};letter-spacing:-.03em}
  </style></head><body><div class="c"><div class="in">
    <div class="kb">KB</div><div class="gis">GIS</div><div class="name">${a.name.join('<br>')}</div>
  </div></div></body></html>`;
}

// 원형 심볼(2026-12) — KB GIS Meeting Note 바탕화면 아이콘과 같은 모양: 둥근 바탕 가운데 KB 상자, 그 아래 GIS.
// 앱 이름은 OS 가 아이콘 아래에 따로 붙이므로 심볼에는 넣지 않는다. 짝 앱과는 색을 서로 바꿔 구분(Market 노랑 바탕).
// 비율은 짝 앱 아이콘(원 지름 기준)을 재서 맞췄다: KB 상자 31% · 위에서 20%, GIS 글자 21.5% · 위에서 54%.
const SYM = { market: { gis: G }, note: { gis: '#FFFFFF' } };
function symbolHtml(app, S, inset, { circle = false } = {}) {
  const a = APPS[app], k = 1 - inset * 2, u = (f) => +(S * f * k).toFixed(2), o = S * inset;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;background:transparent}
    .c{position:relative;width:${S}px;height:${S}px;background:${a.bg};overflow:hidden;${circle ? 'border-radius:50%;' : ''}}
    .in{position:absolute;left:${o}px;top:${o}px;width:${S - 2 * o}px;height:${S - 2 * o}px}
    .kb{position:absolute;left:${u(.345)}px;top:${u(.20)}px;width:${u(.31)}px;height:${u(.31)}px;border-radius:${u(.075)}px;
        background:${a.box};color:${a.boxText};font:900 ${u(.15)}px/${u(.31)}px Inter,'Helvetica Neue',Arial,sans-serif;text-align:center;letter-spacing:-.03em}
    .gis{position:absolute;left:0;right:0;top:${u(.54)}px;text-align:center;font:800 ${u(.215)}px/1 Inter,'Helvetica Neue',Arial,sans-serif;
        color:${SYM[app].gis};letter-spacing:.04em;text-indent:.04em}
  </style></head><body><div class="c"><div class="in"><div class="kb">KB</div><div class="gis">GIS</div></div></div></body></html>`;
}

const app = process.argv[2] || 'market', dir = process.argv[3] || 'icons', android = process.argv.includes('--android');
if (!APPS[app]) { console.error('market 또는 note'); process.exit(2); }
const targets = android ? [
  // 적응형 아이콘 전경(108dp, xxxhdpi=432px). 원형 마스크에도 안 잘리게 가운데 60%에 배치. 바탕색은 res/values/colors.xml
  { file: 'drawable-nodpi/ic_launcher_foreground.png', size: 432, inset: 0.2, fgOnly: true },
  ...[['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]
    .map(([d, size]) => ({ file: `mipmap-${d}/ic_launcher.png`, size, inset: 0, round: true })),
] : [
  // 일반 아이콘(PC 바탕화면·작업표시줄·브라우저 탭)은 원형 심볼, 바깥은 투명 — KB GIS Meeting Note 와 같은 모양.
  // 마스크용·아이폰용은 OS 가 직접 모양을 깎으므로 꽉 찬 사각형 바탕에 같은 심볼(아이폰은 투명 부분이 검게 나온다).
  // 마스크용은 안드로이드가 지름 80% 원으로 깎으므로 심볼을 80% 안에 그려 깎인 뒤 원형 아이콘과 똑같이 보이게 한다.
  { file: 'icon-192.png',         size: 192, inset: 0, circle: true, symbol: true },
  { file: 'icon-512.png',         size: 512, inset: 0, circle: true, symbol: true },
  { file: 'maskable-512.png',     size: 512, inset: 0.1, symbol: true },
  { file: 'apple-touch-icon.png', size: 180, inset: 0.04, symbol: true },
];
const browser = await chromium.launch();
for (const t of targets) {
  mkdirSync(dirname(`${dir}/${t.file}`), { recursive: true });
  const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
  await page.setContent(t.symbol ? symbolHtml(app, t.size, t.inset, t) : html(app, t.size, t.inset, t), { waitUntil: 'networkidle' });
  await page.locator('.c').screenshot({ path: `${dir}/${t.file}`, omitBackground: true });
  await page.close();
  console.log('wrote', `${dir}/${t.file}`);
}
await browser.close();
