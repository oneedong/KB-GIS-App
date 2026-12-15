#!/usr/bin/env node
/*
 * KB GIS — 기사 본문 형광펜(문단별 핵심 구절) — Claude Haiku 5.5
 *
 * 앱의 기사 화면은 문단마다 핵심 구절에 형광펜을 칠한다. 규칙(금액·행위어 점수)만으로는 '맥락상 중요한' 부분을
 * 자주 놓쳐(예: "출자 규모는 약 1조원이다"만 칠하고 '국내 기관 4곳이 I Squared GIF 4호 출자를 검토'는 놓침),
 * 수집한 본문을 Claude 가 읽고 문단마다 핵심 구절을 1~2개 고르게 한다. 영문 기사는 영문과 한국어 번역 양쪽 모두.
 *
 * 지어낸 표시가 없도록: 고른 구절은 문단 원문에 '그대로' 들어 있어야만 저장한다(한 글자라도 다르면 버림).
 * 결과는 bodies/<id>.json 의 hl 에 저장 — { h: 본문 해시, p: [구절…(문단 순, 중요한 것 먼저)], k: [읽은 문단 앞 20자…] }.
 * 본문이 바뀌면(해시가 달라지면) 다시 고른다. 앱은 hl 이 없는 기사에는 예전처럼 규칙으로 칠한다.
 *
 *   node scripts/highlights.mjs              # 아직 고르지 않은 기사(최신부터)만 처리 — 수집 워크플로가 실행
 *   node scripts/highlights.mjs --selftest   # 키·네트워크 없이 검증 규칙 시험
 *
 * 비용: Haiku 5.5(입력 $0.10/출력 $0.50 per 1M) — 기사당 약 $0.0005. 하루 한도는 claude.mjs JOB_CAP.hl.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { openBudget, ask, claudeReady, MODELS } from './claude.mjs';

const ROOT = new URL('../', import.meta.url);
const MAX_PER_RUN = 90;           // 한 회차 최대 기사 수(나머지는 다음 회차 — 최신 기사부터)
const MAX_PARAS = 14;             // 기사당 읽는 문단 수(뒤쪽 문단은 앱이 규칙으로 칠한다)
const MAX_CHARS = 6500;           // 기사당 언어별 글자 수 상한
const CONCURRENCY = 3;
const PER_CALL = 7;                // 한 번에 보내는 문단 수 — 응답이 길어져 잘리지 않게(2026-12 실측: 14문단 한 번에는 18% 가 출력 한도 초과)

export const hashOf = (j) => createHash('sha1').update(String(j.body || '') + '\n' + ((j.ko && j.ko.p) || []).join('\n')).digest('base64url').slice(0, 12);
const paras = (t) => String(t || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
// 개행 없이 한 덩어리인 국문 본문은 3문장씩 나눠 준다(구절은 어차피 원문의 일부라 앱 문단과 무관하게 찾아진다)
function chunk(p) {
  if (p.length < 600) return [p];
  const ss = p.replace(/(다\.|요\.|[.!?])\s+(?=[가-힣A-Z0-9"'“‘(])/g, '$1\u0001').split('\u0001');
  const out = []; let buf = [];
  for (const s of ss) { buf.push(s.trim()); if (buf.length >= 3 || buf.join(' ').length > 400) { out.push(buf.join(' ')); buf = []; } }
  if (buf.length) out.push(buf.join(' '));
  return out;
}

// 기사 → Claude 에 보낼 문단 짝 [{ en, ko }] (국문 기사는 ko 만)
export function pairsOf(j) {
  const body = paras(j.body);
  const isKo = /[가-힣]/.test(String(j.body).slice(0, 400)) && !j.ko;
  const out = [];
  let enLen = 0, koLen = 0;
  if (isKo) {
    for (const p of body.flatMap(chunk)) {
      if (out.length >= MAX_PARAS || koLen > MAX_CHARS) break;
      out.push({ en: '', ko: p }); koLen += p.length;
    }
  } else {
    const kp = (j.ko && Array.isArray(j.ko.p)) ? j.ko.p : [];
    for (let i = 0; i < body.length; i++) {
      if (out.length >= MAX_PARAS || enLen > MAX_CHARS) break;
      out.push({ en: body[i], ko: String(kp[i] || '') }); enLen += body[i].length; koLen += String(kp[i] || '').length;
    }
  }
  return out.filter((x) => (x.en || x.ko).length >= 40);   // 짧은 줄(소제목·사진설명)은 칠하지 않는다
}

const QUOTE = `['"‘’“”]`, DOT = '[·・ㆍ∙]', DASH = '[-‐–—]';
function fuzzyRe(s) {
  const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(esc.replace(/\s+/g, '\\s*').replace(/['"‘’“”]/g, QUOTE).replace(/[·・ㆍ∙]/g, DOT).replace(/[-‐–—]/g, DASH));
}
// 고른 구절 검증 — 문단 원문에 그대로 있어야 하고, 길이가 적당하고, 서로 겹치지 않아야 한다
export function pick(list, text, ko) {
  const out = [];
  for (const raw of (list || []).slice(0, 3)) {
    const s = String(raw || '').trim().replace(/^[\s"“‘'(]+|[\s,.;:"”’')]+$/g, '');
    if (s.length < (ko ? 6 : 12) || s.length > (ko ? 80 : 170)) continue;
    let at = text.indexOf(s), got = s;
    if (at < 0) {
      // 띄어쓰기·따옴표·가운뎃점만 다르게 옮긴 경우는 원문에서 찾아 원문 그대로를 쓴다(내용이 다르면 여전히 버림)
      const m = text.match(fuzzyRe(s));
      if (!m) continue;                                                     // 원문에 없는 구절(바꿔 쓴 표현)은 버린다
      at = m.index; got = m[0];
    }
    if (got.length > text.length * 0.85) continue;                          // 문단 거의 전부를 칠하면 강조가 아니다
    if (out.some((o) => { const b = text.indexOf(o); return at < b + o.length && b < at + got.length; })) continue;
    out.push(got);
    if (out.length >= 2) break;
  }
  return out;
}

const SYSTEM = `너는 KB증권 해외대체투자(사모펀드·사모대출·부동산·인프라·항공기금융) 판매 담당자가 기사를 빨리 읽도록 핵심 구절에 형광펜을 칠한다.
각 문단에서 맥락상 가장 중요한 구절을 고른다. 중요한 내용이 두 가지면 2개, 하나면 1개, 광고·저작권·기자 소개·구독 안내처럼 기사 내용이 아니면 0개.

무엇이 중요한가(위에서부터 우선):
1) 기사의 사건 그 자체 — 누가(운용사·투자자·기관) 무엇을(펀드 결성·클로징 단계·출자·인수·매각·대출·인사) 얼마에 했는가
2) 국내 기관(연기금·공제회·보험사 등)의 출자·투자 움직임
3) 펀드 규모·목표·하드캡·클로징 일정, 수익률(IRR·배수)·조건
4) 그 일이 일어난 이유, 시장에 주는 의미, 향후 계획·전망
피할 것: 회사 연혁·일반 소개("○○년 설립된…"), 출처 표현("~에 따르면", "~라고 밝혔다", "said"), 접속어로 시작하는 부분, 단순 배경 설명.

규칙:
- 구절은 그 문단 원문에서 한 글자도 바꾸지 않고 그대로 복사한 '연속된' 부분이어야 한다(띄어쓰기·문장부호 포함). 요약·번역·바꿔쓰기 금지.
- 뜻이 통하는 절 단위로: 한국어 10~45자, 영어 5~18단어. 문장 전체가 짧고 모두 핵심이면 문장 전체도 된다.
- 영문(EN)과 한국어 번역(KO)이 함께 있으면, 같은 내용을 양쪽에서 각각 고른다(EN 구절과 KO 구절이 서로 대응).
- 모든 문단 번호(n)에 대해 한 항목씩 돌려준다.`;
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['paras'],
  properties: { paras: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'en', 'ko'],
    properties: { n: { type: 'integer' }, en: { type: 'array', items: { type: 'string' } }, ko: { type: 'array', items: { type: 'string' } } } } } },
};

export function promptOf(title, pairs) {
  return `제목: ${title || ''}\n\n` + pairs.map((x, i) => `[${i + 1}]` + (x.en ? `\nEN: ${x.en}` : '') + (x.ko ? `\nKO: ${x.ko}` : '')).join('\n\n');
}
// → { p: 구절들, k: Claude 가 '칠할 것 없음'으로 판단한 것으로 볼 수 있는 문단 앞 20자 }
// 한쪽 언어만 구절이 살아남은 문단(다른 쪽은 검증에서 탈락)은 k 에 넣지 않아 앱이 규칙으로 칠하게 한다.
export function collect(pairs, items) {
  const out = [], keys = [];
  const key = (t) => t.trim().slice(0, 20);
  pairs.forEach((x, i) => {
    const it = (items || []).find((y) => y && y.n === i + 1);
    if (!it) return;
    const en = x.en ? pick(it.en, x.en, false) : [], ko = x.ko ? pick(it.ko, x.ko, true) : [];
    out.push(...en, ...ko);
    const none = !en.length && !ko.length;
    if (x.en && (en.length || none)) keys.push(key(x.en));
    if (x.ko && (ko.length || none)) keys.push(key(x.ko));
  });
  return { p: [...new Set(out)], k: [...new Set(keys)] };
}

// 출력 한도로 잘린 응답에서도 끝까지 쓰인 문단 항목({"n":…,"en":[…],"ko":[…]})은 살려 쓴다
export function salvage(text) {
  const out = [], t = String(text || ''), START = /\{\s*"n"\s*:/g;
  let m = START.exec(t);
  while (m) {
    const i = m.index;
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let k = i; k < t.length; k++) {
      const c = t[k];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { end = k; break; } }
    }
    if (end < 0) break;
    try { const o = JSON.parse(t.slice(i, end + 1)); if (o && Number.isInteger(o.n)) out.push(o); } catch {}
    START.lastIndex = end + 1; m = START.exec(t);
  }
  return out;
}

async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
}

async function main() {
  if (process.argv.includes('--selftest')) return selftest();
  if (!claudeReady()) { console.log('형광펜: Claude 키 없음 — 건너뜀(앱은 규칙으로 표시)'); return; }
  const news = JSON.parse(await readFile(new URL('news.json', ROOT), 'utf8'));
  const list = news.filter((a) => a.b).sort((x, y) => (y.ts || '').localeCompare(x.ts || ''));
  const todo = [];
  for (const a of list) {
    if (todo.length >= MAX_PER_RUN) break;
    let j;
    try { j = JSON.parse(await readFile(new URL(`bodies/${a.id}.json`, ROOT), 'utf8')); } catch { continue; }
    if (!j || !j.body) continue;
    const h = hashOf(j);
    if (j.hl && j.hl.h === h && !(j.hl.err && j.hl.err < 2)) continue;   // 이미 골랐거나 두 번 실패한 기사는 건너뜀
    todo.push({ a, j, h });
  }
  console.log(`형광펜: 새로 고를 기사 ${todo.length}건(최대 ${MAX_PER_RUN}/회차)`);
  if (!todo.length) return;
  const budget = await openBudget('hl');
  let done = 0, phrases = 0, failed = 0, stopped = false;
  const T0 = Date.now();
  await pool(todo, CONCURRENCY, async ({ a, j, h }) => {
    if (stopped || Date.now() - T0 > 6 * 60e3) { stopped = true; return; }
    const pairs = pairsOf(j);
    const r = { p: [], k: [] };
    let bad = 0;
    for (let c = 0; c < pairs.length; c += PER_CALL) {
      const part = pairs.slice(c, c + PER_CALL);
      const res = await ask(budget, { model: MODELS.hl, system: SYSTEM, prompt: promptOf(a.ko, part), maxTokens: 3000, schema: SCHEMA });
      if (!res) { stopped = true; if (!c) return; break; }                   // 한도·오류 → 첫 묶음부터 못 했으면 다음 회차에 이 기사 전체를 다시
      const items = res.json && Array.isArray(res.json.paras) ? res.json.paras : salvage(res.text);   // 잘린 응답은 끝난 문단만
      if (!items.length) { bad++; console.warn(`형광펜: ${a.id} 응답 형식 오류(${res.stop || '?'})`); continue; }
      const got = collect(part, items);
      r.p.push(...got.p); r.k.push(...got.k);
    }
    if (bad && !r.p.length) {                                                // 전부 실패 → 한 번만 다시(그래도 안 되면 앱은 규칙으로)
      failed++;
      j.hl = { h, p: [], k: [], err: ((j.hl && j.hl.h === h && j.hl.err) || 0) + 1 };
      await writeFile(new URL(`bodies/${a.id}.json`, ROOT), JSON.stringify(j));
      return;
    }
    // k: Claude 가 읽고 '칠할 것 없음'으로 본 문단(앞 20자) — 앱은 이 문단은 칠하지 않고, 그 밖의 문단은 규칙으로 칠한다
    j.hl = { h, p: [...new Set(r.p)], k: [...new Set(r.k)] };
    await writeFile(new URL(`bodies/${a.id}.json`, ROOT), JSON.stringify(j));
    done++; phrases += r.p.length;
  });
  await budget.save();
  console.log(budget.summary());
  console.log(`형광펜: ${done}건 저장(구절 ${phrases}개)${failed ? ` · 형식 오류 ${failed}건` : ''}${stopped ? ' · 한도·시간으로 나머지는 다음 회차' : ''}`);
}

function selftest() {
  const j = {
    body: 'ClickHouse raised $500 million in a Series E financing led by Growth Equity at Goldman Sachs Alternatives, lifting the database infrastructure company’s valuation to $25 billion.\nFollowing its January financing, ClickHouse acquired Langfuse, an open-source platform for tracing, monitoring and evaluating AI-agent performance.',
    ko: { n: 2, p: ['ClickHouse가 Goldman Sachs Alternatives의 Growth Equity가 주도한 시리즈 E 라운드에서 5억 달러를 조달했다. 이로써 기업가치는 250억 달러로 높아졌다.', '1월 투자 유치 이후 ClickHouse는 오픈소스 플랫폼 Langfuse를 인수했다.'] },
  };
  const pairs = pairsOf(j);
  const items = [
    { n: 1, en: ['ClickHouse raised $500 million in a Series E financing', 'lifting the database infrastructure company’s valuation to $25 billion'], ko: ['시리즈 E 라운드에서 5억 달러를 조달했다', '기업가치는 250억 달러로 높아졌다'] },
    { n: 2, en: ['ClickHouse acquired Langfuse', 'ClickHouse bought Langfuse'], ko: ['Langfuse를 인수했다'] },   // 두 번째 EN 은 원문에 없음 → 버림
  ];
  const got = collect(pairs, items).p;
  const ok1 = got.length === 6 && !got.includes('ClickHouse bought Langfuse') && got.includes('lifting the database infrastructure company’s valuation to $25 billion');
  // 띄어쓰기·따옴표만 다르게 옮긴 구절은 원문 그대로로 복원, 내용이 다르면 버림. KO 가 탈락한 문단은 k 에서 빠져 앱이 규칙으로 칠함
  const fz = pick(['ClickHouse 는 오픈소스 플랫폼', '오픈 소스 플랫폼 Langfuse를 샀다'], j.ko.p[1], true);
  const c2 = collect(pairs, [{ n: 1, en: ['ClickHouse raised $500 million in a Series E financing'], ko: ['없는 구절입니다 정말로'] }, { n: 2, en: [], ko: [] }]);
  const ok6 = fz.length === 1 && fz[0] === 'ClickHouse는 오픈소스 플랫폼' && !c2.k.includes(j.ko.p[0].slice(0, 20)) && c2.k.includes(j.body.split('\n')[1].slice(0, 20));
  const t = '국내 주요 기관투자가 4곳은 글로벌 인프라 전문 투자운용사 아이스퀘어드 캐피탈이 조성하는 펀드에 출자 약정을 검토 중이다. 출자 규모는 약 1조원이다.';
  const ok2 = pick(['국내 주요 기관투자가 4곳은', '출자 약정을 검토 중이다', '출자 약정을 검토', '없는 구절이다'], t, true).join('|') === '국내 주요 기관투자가 4곳은|출자 약정을 검토 중이다';   // 겹치는 구절·없는 구절 제외, 최대 2개
  const ok3 = pick([t], t, true).length === 0;                                                         // 문단 전부는 강조가 아님
  const ok4 = pairsOf({ body: '가'.repeat(30) + '\n' + '국내 기관이 해외 사모대출 펀드에 출자했다. '.repeat(3) }).length === 1;   // 짧은 줄 제외
  const ok5 = hashOf(j) === hashOf({ ...j }) && hashOf(j) !== hashOf({ ...j, body: j.body + ' ' });
  // 잘린 응답: 끝까지 쓰인 항목만 살림(문자열 속 중괄호·따옴표도 처리)
  const sv = salvage('{"paras":[{"n":1,"en":["a {b} \\"c\\""],"ko":[]}, { "n": 2, "en": ["x"], "ko": ["y"] },{"n":3,"en":["잘린');
  const ok7 = sv.length === 2 && sv[0].en[0] === 'a {b} "c"' && sv[1].ko[0] === 'y';
  const all = ok1 && ok2 && ok3 && ok4 && ok5 && ok6 && ok7;
  console.log(all ? 'SELFTEST PASS' : `SELFTEST FAIL ${[ok1, ok2, ok3, ok4, ok5, ok6, ok7]}`, all ? '' : JSON.stringify(got));
  if (!all) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
