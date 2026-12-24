// 느린 망·멈춘 망에서도 앱이 바로 열리는지 (2026-12-23: 연결이 멈추면 저장본이 있어도 흰 화면이던 것)
//   node tests/network.mjs            서버를 직접 띄워 서비스워커를 켠 채 확인한다
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const net = { stall: false, noJs: false, delay: 0, log: [], swap: {} };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  net.log.push(p);
  if (net.stall || (net.noJs && p.endsWith('.js'))) return;                                                // 연결은 됐는데 답이 없는 상태
  const f = join(ROOT, p), body = net.swap[p] || (existsSync(f) && statSync(f).isFile() ? readFileSync(f) : null);
  setTimeout(() => {
    if (!body) { r.writeHead(404); return r.end(); }
    const etag = `"${createHash('md5').update(body).digest('hex')}"`;
    if (q.headers['if-none-match'] === etag) { r.writeHead(304, { etag }); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', etag, 'cache-control': 'max-age=600' }); r.end(body);
  }, net.delay);
});
await new Promise((ok) => server.listen(0, ok));
const url = `http://localhost:${server.address().port}/`;
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) failed++; };
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const open = async (set, limit) => {
  Object.assign(net, { stall: false, noJs: false, delay: 0, log: [] }, set);
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const t = Date.now(); p.goto(url).catch(() => {});
  const ms = await p.waitForFunction(() => document.body && document.body.innerText.length > 400, null, { timeout: limit, polling: 50 }).then(() => Date.now() - t, () => null);
  return { p, ms, errs };
};
try {
  const a = await open({}, 15000);
  ok(a.ms !== null && !a.errs.length, `첫 방문 ${a.ms}ms ${a.errs.join(' / ')}`);
  await a.p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  await a.p.waitForTimeout(800);
  // 앱 마크: 다 열리면 사라지고, 새로고침 단추를 누르면 옅게 보였다가 사라진다
  const vis = () => a.p.evaluate(() => { const m = document.getElementById('mark'); return [m.className, getComputedStyle(m).visibility, +getComputedStyle(m.firstElementChild).opacity]; });
  await a.p.waitForFunction(() => getComputedStyle(document.getElementById('mark')).visibility === 'hidden', null, { timeout: 5000 });
  const m0 = await vis();
  // 보이는 순간을 누르기 전부터 기다린다 — 누른 뒤 정해진 시간에 한 번만 보면, 느린 점검 서버에서는 이미 걷히는 중일 수 있다
  const seen = a.p.waitForFunction(() => { const m = document.getElementById('mark'), o = +getComputedStyle(m.firstElementChild).opacity; return m.className === 'veil' && o > .5 && [m.className, getComputedStyle(m).visibility, o]; }, null, { timeout: 5000, polling: 'raf' }).then((h) => h.jsonValue(), () => ['', '', 0]);
  await a.p.getByLabel('새로고침').click(); const m1 = await seen;
  await a.p.waitForFunction(() => document.getElementById('mark').className === 'out', null, { timeout: 3000 }); await a.p.waitForTimeout(300); const m2 = await vis(); await a.p.waitForTimeout(1000); const m3 = await vis();
  ok(m0[1] === 'hidden' && m1[0] === 'veil' && m1[2] > .5 && m2[2] > 0 && m2[2] < m1[2] && m3[1] === 'hidden' && m3[2] === 0, `앱 마크 — 새로고침하면 보였다가 옅어지며 사라짐 ${JSON.stringify([m0, m1, m2, m3])}`);
  await a.p.close();

  const b = await open({ stall: true }, 8000);
  ok(b.ms !== null && b.ms < 3000 && !b.errs.length, `연결 멈춤 — 저장본으로 열림 ${b.ms}ms ${b.errs.join(' / ')}`);
  await b.p.close(); server.closeAllConnections();

  // 느린 망: 저장본을 먼저 보여 주고, 늦게 온 새 기사로 바꾼다
  const news = JSON.parse(readFileSync(join(ROOT, 'feed/news.json'), 'utf8')), first = news[0], title = '네트워크 점검용 새 기사 제목';
  net.swap['/feed/news.json'] = Buffer.from(JSON.stringify([{ ...first, id: 'nettest1', ko: title, tko: undefined, ts: new Date(Date.parse(first.ts) + 6e4).toISOString() }, ...news]));
  // 자료 확인 후 1분은 저장본을 바로 쓰므로(RECENT) 확인 시각을 옛것으로 돌려놓는다
  const c0 = await ctx.newPage(); Object.assign(net, { stall: false, delay: 0 }); await c0.goto(url);
  await c0.evaluate(async () => { const c = await caches.open('kbgis-data'); for (const k of await c.keys()) { const r = await c.match(k), h = new Headers(r.headers); h.set('x-kb-at', '0'); if (k.url.includes('news.json')) h.set('etag', '"old"'); await c.put(k, new Response(await r.blob(), { headers: h })); } });
  await c0.close();
  const c = await open({ delay: 2500 }, 8000);
  ok(c.ms !== null && c.ms < 3000, `느린 망 — 저장본으로 열림 ${c.ms}ms`);
  const got = await c.p.waitForFunction((t) => document.body.innerText.includes(t), title, { timeout: 12000 }).then(() => true, () => false);
  ok(got, '느린 망 — 늦게 온 새 기사가 화면에 반영');
  ok(!net.log.some((p) => /^\/js\/|^\/vendor\//.test(p)), '다시 열 때 화면 파일을 서버에 묻지 않음');
  await c.p.close();

  // 저장본이 없는 첫 방문인데 연결이 멈추면: 흰 화면 대신 앱 마크 + 안내
  const x = await browser.newContext({ viewport: { width: 390, height: 844 } }), xp = await x.newPage();
  Object.assign(net, { stall: false, noJs: true, delay: 0 }); xp.goto(url).catch(() => {});
  ok(await xp.getByText('다시 열기').waitFor({ state: 'visible', timeout: 12000 }).then(() => true, () => false), '첫 방문에 연결이 멈추면 안내와 다시 열기');
  await x.close();
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
console.log(failed ? `실패 ${failed}건` : '네트워크 테스트 통과');
process.exit(failed ? 1 : 0);
