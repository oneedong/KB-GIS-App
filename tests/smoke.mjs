/*
 * 배포 전 점검(스모크 테스트): 앱을 실제 브라우저(Chromium)로 열어 주요 화면을 모두 눌러 보고,
 * 화면 오류(pageerror)·콘솔 오류가 하나라도 나면 실패로 끝난다.
 *   node tests/smoke.mjs            (playwright 패키지·Chromium 필요)
 * app-check 워크플로가 src·js·index.html 등이 바뀔 때마다 실행한다.
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try { const buf = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(buf); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

const errors = [];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function run(tag, viewport, steps) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(`${tag} CONSOLE ${m.text().slice(0, 200)}`); });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());     // 외부 요청(프록시·시세)은 막고 앱 자체만 본다
  await page.goto(base);
  await page.waitForTimeout(1500);
  for (const [label, fn] of steps) {
    try {
      await fn(page); await page.waitForTimeout(500);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) throw new Error(`가로로 ${over}px 넘침`);
      console.log(`ok   ${tag} ${label}`);
    }
    catch (e) { errors.push(`${tag} ${label}: ${e.message.split('\n')[0]}`); console.log(`FAIL ${tag} ${label}`); }
  }
  await ctx.close();
}
const nav = (l) => async (p) => p.locator(`nav [aria-label="${l}"]`).click();
const side = (l) => async (p) => p.locator('aside').getByText(l, { exact: true }).click();
const see = (t) => async (p) => p.getByText(t).first().waitFor({ state: 'visible' });

await run('mobile', { width: 390, height: 844 }, [
  ['홈', nav('홈')],
  ['시황', nav('시황')],
  ['시장현황', async (p) => { await nav('시장현황')(p); await see('자산군별 한눈에')(p); }],
  ['시장현황-자산군', async (p) => { await p.getByText('Private Credit', { exact: true }).first().click(); await see('운용사별 이슈')(p); }],
  ['펀드레이징', async (p) => { await nav('펀드레이징')(p); await p.getByText('캘린더', { exact: true }).first().click(); }],
  ['Korea LP', async (p) => { await nav('Korea LP')(p); await p.getByText('배분·인사', { exact: true }).first().click(); }],
  ['Global GP', nav('Global GP')],
  ['GP 한국 오피스', async (p) => {
    await p.getByText(/^한국 오피스/).first().click(); await p.locator('.gk-r').first().waitFor();
    if (await p.evaluate(() => [...document.querySelectorAll('.gk *')].some((e) => e.getBoundingClientRect().right > innerWidth + 1))) throw new Error('위계도가 화면 밖으로 나감');
    await p.locator('.gk-seg button').nth(1).click(); await p.locator('.gk-mv li').first().waitFor();
    await p.locator('.gk-seg button').first().click(); await p.locator('.gk-f.go').first().click(); await p.locator('.gk.one .gk-r').waitFor();   // 운용사 → GP 프로필 안 위계
    await p.locator('[aria-label="뒤로"]').click(); await p.locator('.gk-chart').waitFor();                                                   // 뒤로 → 보던 위계도
  }],
  ['전체', nav('전체')],
  ['투자내역', async (p) => { await p.getByText('투자내역', { exact: true }).first().click(); }],
  ['용어', async (p) => { await nav('전체')(p); await p.getByText('용어·개념', { exact: true }).first().click(); }],
  ['지방이전 지도', async (p) => {
    await nav('전체')(p); await p.getByText('지방이전', { exact: true }).first().click();
    await p.locator('.rl-m[data-r="jeonbuk"] .rl-t').click(); await p.locator('.rl-dh h3').waitFor();
    if (await p.evaluate(() => { const b = document.querySelector('.rl'); return [...b.querySelectorAll('.rl-side *')].some((e) => e.getBoundingClientRect().right > innerWidth + 1); })) throw new Error('명단이 화면 밖으로 나감');
    await p.locator('.rl-go').first().click(); await see('투자내역')(p);                      // 기관 이름 → Korea LP 프로필
    await p.locator('[aria-label="뒤로"]').click(); await p.locator('.rl-dh h3').waitFor();   // 뒤로 → 보던 지역 그대로
  }],
  ['기사 열기', async (p) => { await nav('홈')(p); const it = p.locator('text=/전문|EN/'); if (await it.count()) await it.first().click(); await p.waitForTimeout(1200); }],
]);
// 틀의 치수 = KB GIS 의 app.css 와 같은 값(왼쪽 메뉴 232 · 머리줄 64 · 아래 메뉴 58, 고른 것 = 노랑 막대). 디자인을 바꾸면 두 앱을 함께
await run('design', { width: 1440, height: 900 }, [['KB GIS 와 같은 틀(넓은 화면)', async (p) => {
  const d = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), on = document.querySelector('.k-side .on');
    return [r('.k-side').width, r('.k-top').height, r('.k-side .on').height, getComputedStyle(on, '::before').backgroundColor, getComputedStyle(document.body).backgroundColor].join(' '); });
  if (d !== '232 64 42 rgb(255, 188, 0) rgb(255, 255, 255)') throw new Error(d);
}]]);
await run('design', { width: 390, height: 844 }, [['KB GIS 와 같은 틀(휴대폰)', async (p) => {
  const d = await p.evaluate(() => [document.querySelector('.k-bn>div').getBoundingClientRect().height, document.querySelectorAll('.k-bn>div').length, getComputedStyle(document.querySelector('.k-bn>div')).fontSize].join(' '));
  if (d !== '58 7 11.5px') throw new Error(d);
}]]);
await run('desktop', { width: 1440, height: 900 }, [
  ['홈', side('홈')], ['데일리 시황', side('데일리 시황')], ['시장현황', side('시장현황')], ['Korea LP', side('Korea LP')],
  ['Global GP', side('Global GP')], ['펀드레이징', side('펀드레이징')], ['투자내역', side('투자내역')], ['용어·개념', side('용어·개념')],
  ['지방이전 지도', async (p) => {
    await side('지방이전')(p);
    const n = await p.evaluate(async () => { const D = await (await fetch('./relocation.json')).json(); return { cells: document.querySelectorAll('.rl-s').length, all: Relo.flat(D).length, sum: Relo.flat(D).filter((x) => !x.stay && !x.frm).length, total: D.total }; });
    if (n.cells !== n.all || n.sum !== n.total) throw new Error(`칸 ${n.cells}/${n.all}, 수도권에서 옮기는 기관 ${n.sum}/${n.total}`);
    await p.locator('.rl-m[data-r="busan"] .rl-t').hover(); await p.locator('.rl-tip dl').waitFor();
    await p.locator('.rl-m[data-r="busan"] .rl-s').first().hover(); await p.locator('.rl-tip.one').waitFor();
    await p.locator('.rl-find input').fill('공제회'); await p.locator('.rl-map svg.find .rl-s.hit').first().waitFor();
    await p.locator('.rl-x').click(); await p.locator('.rl-seg button').nth(1).click();
  }],
  ['검색(위 머리줄 — 어느 화면에서나)', async (p) => { await side('투자내역')(p); await p.locator('.k-top input').fill('KKR'); await p.getByText('기사', { exact: true }).first().waitFor(); }],
  ['검색 → 지방이전 지도', async (p) => { await p.locator('input').first().fill('공제회'); await p.getByText('지도에서 보기').click(); await p.locator('.rl-map svg.find .rl-s.hit').first().waitFor(); }],
  ['GP 한국 오피스 위계도', async (p) => {
    await side('Global GP')(p); await p.getByText(/^한국 오피스/).first().click(); await p.locator('.gk-chart').waitFor();
    const n = await p.evaluate(async () => {
      const D = await (await fetch('./gp-korea.json')).json(), P = D.firms.flatMap((f) => f.p), all = D.firms.concat(D.open).flatMap((f) => [...(f.p || []).flatMap((x) => [x, x.c]), ...(f.left || []), f.vs && { s: f.vs }, f.s && f]).filter(Boolean);
      const x = [1, 2, 3].map((l) => document.querySelector(`.gk-t[data-l="${l}"] .gk-n`).getBoundingClientRect().left);
      return { shown: document.querySelectorAll('.gk-chart .gk-n').length, people: P.length, noSrc: all.filter((y) => y.s && !D.src[y.s]).length + P.filter((y) => !y.s || ![1, 2, 3].includes(y.l)).length, order: x[0] < x[1] && x[1] < x[2], moves: Gpk.moves(D).length };
    });
    if (n.shown !== n.people || n.noSrc || !n.order) throw new Error(JSON.stringify(n));
    await p.locator('.gk-seg button').nth(1).click(); if (await p.locator('.gk-mv li').count() !== n.moves) throw new Error('인사 변동 수가 다름');
    await p.locator('.gk-find input').fill('없는사람'); await p.locator('.gk-no').waitFor(); await p.locator('.gk-x').click();
  }],
  ['검색 → GP 한국 오피스', async (p) => { await p.locator('.k-top input').fill('베인'); await p.getByText('위계도에서 보기').click(); await p.locator('.gk-r').waitFor(); }],
  ['북마크', side('북마크')],
]);
await browser.close();
server.close();
if (errors.length) { console.error('\n스모크 테스트 실패:\n' + errors.join('\n')); process.exit(1); }
console.log('\n스모크 테스트 통과');
