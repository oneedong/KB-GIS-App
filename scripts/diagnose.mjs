/*
 * 진단: 본문 수집 실패·번역 경로를 GitHub Actions 환경에서 직접 확인한다.
 *   node scripts/diagnose.mjs [bodies|translate|gemini|all]
 * (diagnose 워크플로에서 실행 — 샌드박스에서는 국내 언론사·구글 번역이 막혀 있어 Actions 에서 본다)
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fetchArticleText, fetchViaReader, resolveGoogleNewsUrlAsync, QUERIES, fetchQuery, isRelevant, enGpDeal } from './collect-news.mjs';
import { MAJOR, GENERAL, firmsOf } from './daily/feed.mjs';
const AC = createRequire(import.meta.url)('../article-clean.js');
const mode = process.argv[2] || 'all';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const host = (u) => (String(u).match(/https?:\/\/([^/]+)/) || [])[1] || '?';

// 운용사 묶음 검색(23-3)이 무엇을 받아 오고 무엇을 버리는지 — 저장하지 않고 화면에만 찍는다
async function gpQueries() {
  const qs = QUERIES.filter((q) => /OR lawsuit\) when:7d$/.test(q)), seen = new Set(), by = new Map();
  let got = 0, pass = 0, byDeal = 0; const newly = [], dropped = [];
  for (const q of qs) {
    let items = []; try { items = await fetchQuery(q); } catch (e) { console.log('실패', q.slice(0, 60), e.message); continue; }
    for (const r of items) {
      if (seen.has(r.title)) continue; seen.add(r.title); got++;
      const ok = isRelevant(r), f = firmsOf({ ko: r.title }, [...MAJOR, ...GENERAL]);
      for (const n of (f && f.names) || []) { const c = by.get(n) || [0, 0]; c[0]++; if (ok) c[1]++; by.set(n, c); }
      if (ok) { pass++; if (enGpDeal(r.title) && !/acquisition|deal|fund|raises?|private equity|infrastructure|real estate|names?|appoint/i.test(r.title)) { byDeal++; newly.push(r.title); } } else if (f) dropped.push(r.title);
    }
  }
  console.log(`== 묶음 검색 ${qs.length}개 · 받은 기사 ${got} · 통과 ${pass} · 그중 딜 동사 규칙 덕분(추정) ${byDeal}`);
  console.log([...by].sort((a, b) => b[1][1] - a[1][1]).map(([n, c]) => `${n} ${c[1]}/${c[0]}`).join(' · '));
  console.log('-- 새로 통과'); for (const t of newly.slice(0, 60)) console.log('  + ' + t.slice(0, 130));
  console.log('-- 운용사 이름이 있는데 버림'); for (const t of dropped.slice(0, 50)) console.log('  - ' + t.slice(0, 130));
}

async function bodies() {
  const news = JSON.parse(await readFile('news.json', 'utf8'));
  const ko = news.filter((a) => a.lang === 'ko' && !a.fetched);
  // 호스트별로 최대 3건씩 고르게
  const per = {}, pick = [];
  for (const a of ko) { const h = host(a.url); per[h] = (per[h] || 0) + 1; if (per[h] <= 3 && pick.length < 45) pick.push(a); }
  console.log(`== 국문 본문 미확보 ${ko.length}건 중 ${pick.length}건 진단`);
  const rows = [];
  for (const a of pick) {
    const r = { h: host(a.url), src: a.source };
    try {
      let url = a.url;
      if (/news\.google\.com/.test(url)) { const real = await resolveGoogleNewsUrlAsync(url); r.gres = /news\.google\.com/.test(real) ? 'FAIL' : host(real); url = real; }
      if (!/news\.google\.com/.test(url)) {
        const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(12000) }).catch((e) => ({ err: e.message }));
        if (res.err) r.status = 'ERR ' + res.err.slice(0, 40);
        else {
          r.status = res.status; r.final = host(res.url); r.ct = (res.headers.get('content-type') || '').slice(0, 30);
          const html = await res.text(); r.html = html.length;
          r.bot = /captcha|cf-chl|Access Denied|정상적인 접근|비정상적인 접근|robot|Just a moment/i.test(html.slice(0, 20000)) ? 'BOT' : '';
          r.js = /<noscript|window\.location|location\.replace/i.test(html.slice(0, 4000)) && html.length < 5000 ? 'JSREDIR' : '';
          r.titleInHtml = AC.titleTokens ? AC.titleTokens(a.ko).filter((t) => html.includes(t)).length + '/' + AC.titleTokens(a.ko).length : '';
        }
        const fr = await fetchArticleText(url, a.ko);
        r.ext = (fr.text || '').length; r.via = fr.via || ''; r.match = fr.text ? AC.matchesTitle(a.ko, fr.text) : '';
        if ((fr.text || '').length < 250) { const alt = await fetchViaReader(url); r.reader = (alt || '').length; r.rmatch = alt ? AC.matchesTitle(a.ko, alt) : ''; }
      }
    } catch (e) { r.err = e.message.slice(0, 60); }
    rows.push(r);
    console.log(JSON.stringify(r), '|', a.ko.slice(0, 40));
  }
  const by = {};
  for (const r of rows) { const k = r.gres === 'FAIL' ? 'google 해석 실패' : r.status === 200 ? (r.ext >= 250 ? (r.match ? 'OK(지금은 성공)' : '제목 불일치') : r.reader >= 250 ? '리더로만 성공' : r.bot ? '봇 차단 페이지' : '추출 실패(200)') : `HTTP ${r.status}`; by[k] = (by[k] || 0) + 1; }
  console.log('== 원인별 집계', JSON.stringify(by));
}

async function translate() {
  console.log('== 구글 번역(gtx) 무료 엔드포인트');
  const samples = ['Blackstone closed its latest infrastructure fund at $8.5bn, above its target.', 'KKR agreed to acquire a stake in a Korean data center operator.'];
  let ok = 0, fail = 0;
  for (let i = 0; i < 25; i++) {
    const q = samples[i % 2] + ' ' + i;
    try {
      const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t&q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (r.ok) { const j = await r.json(); ok++; if (i < 2) console.log(' ', r.status, (j[0] || []).map((x) => x[0]).join('')); }
      else { fail++; console.log('  HTTP', r.status); }
    } catch (e) { fail++; console.log('  ERR', e.message); }
  }
  console.log(`  25회 연속: 성공 ${ok}, 실패 ${fail}`);
  // 긴 본문(POST)
  const long = Array.from({ length: 12 }, (_, i) => `Paragraph ${i}: Apollo Global Management said its private credit fund saw redemption requests fall in the third quarter, while Ares Management raised $4.2 billion for its structured solutions strategy.`).join('\n\n');
  try {
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t', { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'q=' + encodeURIComponent(long), signal: AbortSignal.timeout(15000) });
    const j = r.ok ? await r.json() : null;
    console.log('  POST long', long.length, 'chars →', r.status, j ? (j[0] || []).map((x) => x[0]).join('').length + ' chars' : '');
    if (j) console.log('  ', (j[0] || []).map((x) => x[0]).join('').slice(0, 200));
  } catch (e) { console.log('  POST ERR', e.message); }
}

async function gemini() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) { console.log('== GEMINI_API_KEY 없음'); return; }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}&pageSize=200`).catch(() => null);
  if (!r || !r.ok) { console.log('== gemini models HTTP', r && r.status); return; }
  const j = await r.json();
  const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
  console.log('== Gemini generateContent 모델', names.length, names.filter((n) => /flash|gemma/i.test(n)).join(', '));
  for (const m of names.filter((n) => /^(gemini-(flash|2\.\d-flash|flash-lite|2\.\d-flash-lite)(-latest)?|gemma-3-27b-it)$/.test(n)).slice(0, 8)) {
    const t0 = Date.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: 'Translate to Korean: Blackstone closed its fund.' }] }] }), signal: AbortSignal.timeout(60000) }).catch((e) => ({ status: 'ERR ' + e.message }));
    console.log(`  ${m}: ${res.status} ${Date.now() - t0}ms`);
  }
}

async function peek() {
  const news = JSON.parse(await readFile('news.json', 'utf8'));
  const seen = new Set(); const pick = [];
  for (const a of news.filter((x) => x.lang === 'ko' && !x.fetched && !/news\.google\.com/.test(x.url || ''))) { const h = host(a.url); if (!seen.has(h)) { seen.add(h); pick.push(a); } if (pick.length >= 16) break; }
  for (const a of pick) {
    try {
      const res = await fetch(a.url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko,en;q=0.8', Accept: 'text/html,application/xhtml+xml' }, redirect: 'manual', signal: AbortSignal.timeout(12000) });
      const html = await res.text();
      console.log(`\n### ${host(a.url)} status=${res.status} len=${html.length} set-cookie=${(res.headers.get('set-cookie') || '').slice(0, 160)} location=${res.headers.get('location') || ''}`);
      console.log(html.length < 3000 ? html.slice(0, 1200) : html.slice(0, 300).replace(/\s+/g, ' ') + ' … [body ' + (html.match(/<body[^>]*>/i) || [''])[0] + ']');
    } catch (e) { console.log('### ' + host(a.url) + ' ERR ' + e.message); }
  }
}
// 시세 원자료 확인: 야후 일봉(1mo/1d)과 당일 분봉(1d/5m)의 메타·마지막 봉을 그대로 찍는다.
// (일봉에 빈 날이 끼거나 장중 값이 종가처럼 쓰이는지 확인용)
async function quotes() {
  const day = (t, tz) => new Date((t + (tz || 0)) * 1000).toISOString().slice(0, 16).replace('T', ' ');
  for (const sym of ['^KS11', '^KQ11', '^GSPC', '^N225', '^STOXX50E', 'KRW=X', '^TNX', 'GC=F']) {
    for (const q of ['range=1mo&interval=1d', 'range=1d&interval=5m']) {
      try {
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?${q}`, { headers: { 'User-Agent': UA } });
        const j = await res.json();
        const r = j.chart.result[0], m = r.meta, tz = m.gmtoffset || 0;
        const ts = r.timestamp || [], cl = (((r.indicators || {}).quote || [])[0] || {}).close || [];
        const tail = ts.slice(-4).map((t, i) => `${day(t, tz)}=${cl[ts.length - Math.min(4, ts.length) + i]}`);
        const tp = (m.currentTradingPeriod || {}).regular || {};
        console.log(`${sym} [${q}] status=${res.status} price=${m.regularMarketPrice} time=${m.regularMarketTime ? day(m.regularMarketTime, tz) : '-'} previousClose=${m.previousClose} chartPreviousClose=${m.chartPreviousClose} ` +
          `regular=${tp.start ? day(tp.start, tz) : '-'}~${tp.end ? day(tp.end, tz) : '-'} now=${day(Math.floor(Date.now() / 1000), tz)} bars=${ts.length} nulls=${cl.filter((c) => c == null).length} tail: ${tail.join(' | ')}`);
      } catch (e) { console.log(`${sym} [${q}] ERR ${e.message}`); }
    }
  }
}
if (mode === 'gpq') await gpQueries();
if (mode.startsWith('q=')) for (const q of mode.slice(2).split('|')) { try { const xs = await fetchQuery(q); console.log(`== ${q} → ${xs.length}건`); for (const r of xs.slice(0, 8)) console.log(`  ${isRelevant(r) ? '+' : '-'} ${String(r.pub).slice(5, 16)} ${r.title.slice(0, 110)}`); } catch (e) { console.log('실패', q, e.message); } }   // q=검색어1|검색어2
if (mode === 'quotes') await quotes();
if (mode === 'peek') await peek();
if (mode === 'bodies' || mode === 'all') await bodies();
if (mode === 'translate' || mode === 'all') await translate();
if (mode === 'gemini' || mode === 'all') await gemini();
