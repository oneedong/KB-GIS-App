/* KB GIS Market service worker — 저장해 둔 것으로 바로 열고, 새것은 뒤에서 받는다
 *  (2026-12-23: 예전에는 열 때마다 화면 파일 14개를 서버에 확인한 뒤에야 화면을 띄웠고 시간 제한이 없어서,
 *   연결이 느리거나 멈추면 저장된 파일이 있어도 흰 화면에서 끝없이 기다렸다.)
 *  화면 파일(SHELL): 이 버전 캐시에서 바로. 새 배포는 뒤에서 설치되고 앱을 내렸을 때 새로 연다(index.html).
 *    CACHE 버전은 화면 파일 내용에서 계산한다 — 'npm run build' 가 고쳐 쓰고 App check 가 맞는지 확인한다(손으로 올리지 않는다).
 *  자료(*.json): 서버 답이 WAIT 안에 오면 새 자료, 늦으면 저장본을 먼저 주고 새 자료가 오면 창에 알린다({t:'kb-data', path} → app.tsx).
 *    ?fresh = 새로고침 단추 — 저장본으로 대신하지 않는다(못 받으면 실패로 알려야 하므로).
 */
const CACHE = 'kbgis-70c2a8d47b';
const DCACHE = 'kbgis-data', BCACHE = 'kbgis-bodies', FCACHE = 'kb-font-1';   // 글꼴은 KB GIS 와 같은 파일 — 바뀔 때만 이름을 올린다(두 앱 함께)
const FONTS = [400, 600, 700].map((w) => new URL(`./fonts/plex-kr-${w}.woff2`, self.location).href);
const WAIT = 1200, RECENT = 60e3, NET_LIMIT = 25e3, SEED_LIMIT = 6e3, BODY_MAX = 300;

const SHELL = [
  './',
  './index.html',
  './article-clean.js',
  './vendor/readability.js',
  './vendor/react.production.min.js',
  './vendor/react-dom.production.min.js',
  './kb.css',
  './relo.css',
  './relo.js',
  './gpk.css',
  './gpk.js',
  './js/ui.js',
  './js/data.js',
  './js/glossary.js',
  './js/reader.js',
  './js/brief.js',
  './js/profiles.js',
  './js/weekly.js',
  './js/article.js',
  './js/move.js',
  './js/gpkorea.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/kb-logo.svg',
  './icons/kb-logo-w.svg',
];
// 처음 설치 때 기기에 받아 두는 자료 — 다음에 열 때 연결이 없어도 내용이 보이게
const DATA = ['./feed/news.json', './market.json', './alt-brief.json', './insights.json', './feed/investments.json', './feed/fundraising.json',
  './allocations.json', './relocation.json', './gp-korea.json', './institutions.json', './lp-profiles.json', './gp-profiles.json', './gp-briefs.json', './briefs/index.json'];

const here = (u) => new URL(u, self.location).href;
const SHELLP = new Set(SHELL.map((u) => new URL(u, self.location).pathname));
const rel = (p) => { const s = new URL(self.registration.scope).pathname; return './' + (p.startsWith(s) ? p.slice(s.length) : p.replace(/^\//, '')); };
const after = (ms, v) => new Promise((r) => setTimeout(r, ms, v));
const net = (url, ms) => fetch(url, { cache: 'no-cache', ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {}) });   // ETag 로 확인 — 안 바뀌었으면 304 라 금방
const tag = (r) => (r && (r.headers.get('etag') || r.headers.get('last-modified'))) || '';
// 저장용 사본: 언제 확인했는지 적어 둔다. 본문은 이미 풀려 있으므로 압축 표시는 뗀다.
const stamped = (r) => { const h = new Headers(r.headers); h.delete('content-encoding'); h.delete('content-length'); h.set('x-kb-at', String(Date.now())); return new Response(r.body, { status: 200, headers: h }); };

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })));
    const d = await caches.open(DCACHE);
    await Promise.all(DATA.map(async (u) => {
      try {
        if (await d.match(here(u))) return;
        const old = await caches.match(here(u));                       // 예전 버전 캐시에 있던 자료를 이어받는다
        if (old) { await d.put(here(u), new Response(old.body, { headers: old.headers })); return; }
        const r = await net(here(u), SEED_LIMIT);
        if (r.ok) await d.put(here(u), stamped(r));
      } catch (e) { /* 나중에 열 때 받는다 — 자료 때문에 설치를 막지 않는다 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  const keep = new Set([CACHE, DCACHE, BCACHE]);
  event.waitUntil(
    // 두 앱이 주소(oneedong.github.io)를 함께 써서 캐시 목록도 하나다 — 이 앱의 이름(kbgis-)만 치운다
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('kbgis-') && !keep.has(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()).then(() => { seedFonts(); })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                     // 시세·본문 프록시는 브라우저가 바로
  if (SHELLP.has(url.pathname)) { event.respondWith(shell(req)); return; }
  if (/\/fonts\/[^/]+\.woff2$/.test(url.pathname)) { event.respondWith(font(req)); return; }
  if (/\.json$/.test(url.pathname)) { event.respondWith(data(event, url)); return; }
  event.respondWith(page(req));
});

async function shell(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try { return await net(req.url, NET_LIMIT); }
  catch (e) { return (req.mode === 'navigate' && await c.match(here('./index.html'))) || Response.error(); }
}

// 글꼴 세 벌을 뒤에서 미리 저장(다음에 열 때 바로 쓰게). 설치·활성화가 기다리지 않는다 — 못 받으면 font() 가 쓸 때 받는다
async function seedFonts() {
  try {
    const c = await caches.open(FCACHE);
    await Promise.all(FONTS.map(async (u) => { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } }));
  } catch (e) { /* 다음에 */ }
}
// 글꼴: 저장본이 있으면 바로, 없으면 받아서 저장(설치를 막지 않게 SHELL 에는 넣지 않는다 — 받는 동안은 기기 글꼴로 보인다)
async function font(req) {
  const c = await caches.open(FCACHE), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone()).catch(() => {});
  return r;
}

// 설치 안내·주간 보고서 등 그 밖의 파일: 서버 우선, 늦거나 끊기면 저장본
async function page(req) {
  const c = await caches.open(DCACHE), old = await c.match(req);
  try {
    const got = net(req.url, NET_LIMIT).then((r) => { if (r.ok && !r.redirected) c.put(req, r.clone()).catch(() => {}); return r; });
    if (!old) return await got;
    return (await Promise.race([got.catch(() => null), after(WAIT * 2, null)])) || old;
  } catch (e) { return old || (req.mode === 'navigate' && await caches.match(here('./index.html'))) || Response.error(); }
}

async function data(event, url) {
  const key = url.origin + url.pathname, fresh = url.searchParams.has('fresh'), isBody = /\/bodies\//.test(url.pathname);
  const d = await caches.open(isBody ? BCACHE : DCACHE);
  const old = fresh ? null : await d.match(key);
  if (old && Date.now() - (+old.headers.get('x-kb-at') || 0) < RECENT) return old;
  const was = tag(old);
  let late = false;                                                    // 저장본을 먼저 내줬는지
  const got = net(key, NET_LIMIT).then(async (r) => {
    if (r.status === 404) { await d.delete(key); return r; }
    if (!r.ok) return null;
    const full = stamped(r), copy = full.clone(), now = tag(r);
    const saved = d.put(key, copy).then(() => { if (late && !isBody && now !== was) return tell(url.pathname); if (isBody) return trim(d); }).catch(() => {});
    event.waitUntil(saved);
    if (late) await saved;
    return full;
  });
  if (!old) { try { return (await got) || Response.error(); } catch (e) { return Response.error(); } }
  const first = await Promise.race([got.catch(() => null), after(WAIT, null)]);
  if (first) return first;
  late = true;
  event.waitUntil(got.catch(() => {}));
  return old;
}

// 새 자료가 저장본보다 늦게 왔으면 창에 알려 다시 읽게 한다
async function tell(pathname) {
  const cl = await self.clients.matchAll({ type: 'window' });
  cl.forEach((c) => c.postMessage({ t: 'kb-data', path: rel(pathname) }));
}
// 기사 전문은 하루 수십 건씩 바뀌므로 최근 것만 남긴다
async function trim(c) {
  const ks = await c.keys();
  if (ks.length > BODY_MAX) await Promise.all(ks.slice(0, ks.length - BODY_MAX).map((k) => c.delete(k)));
}
