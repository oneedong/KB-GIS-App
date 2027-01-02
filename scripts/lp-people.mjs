#!/usr/bin/env node
/*
 * KB GIS — 국내 LP 인사정보(CIO·기관장·투자 라인 인사) 추출 — Claude
 *
 * 수집기(collect-news.mjs)가 모은 기사 가운데 국내 기관 + 인사 단서가 제목에 있는 기사만 골라
 * Claude 에게 '누가·어느 기관의·어떤 직함으로·어떻게(선임·내정·승진·퇴임·공모…)' 를 읽게 한다.
 * 정규식 추출은 이전 직장을 새 기관으로 잡거나('신민식 전 한화생명 CIO' → 한화생명 CIO),
 * 낱말을 이름으로 잡는('현재'·'이끌던') 오류가 잦아 이 방식으로 바꿨다.
 *
 * 지어낸 정보가 들어가지 않게 결과를 코드로 다시 확인한다.
 *   · 이름은 기사 제목·본문에 그대로 나와야 하고, 한글 2~4자 이름 모양이어야 한다.
 *   · 기관은 국내 LP 목록(KOREAN_LPS)에 있고 기사에도 나와야 한다(앱의 Korea LP 화면과 이어지게 정식 이름으로).
 *   · '공모' 상태는 기사에 공모·후보·인선 같은 말이 있어야 한다.
 * 한 번 읽은 기사는 people.json 에 결과를 남겨 다시 묻지 않는다(뉴스 목록에서 빠진 뒤에도 인사 기록은 400일 유지).
 * 뉴스 목록은 약 1개월치라, 처음 한 번은 주요 기관(연기금·공제회·중앙회·정책금융·대형 보험사)별로 과거 1년 인사 기사를
 * 구글 뉴스에서 찾아 대기열(people.json queue)에 넣고 하루 한도 안에서 며칠에 걸쳐 읽는다.
 * 결과는 insights.json 의 cios(기관별 CIO 현황)·execs(기관장·투자 라인 인사)로 들어간다 — 앱의 Korea LP 화면이 읽는다.
 *
 *   node scripts/lp-people.mjs              # 새 인사 기사만 읽고 people.json·insights.json 갱신(수집 워크플로가 실행)
 *   node scripts/lp-people.mjs --selftest   # 키·네트워크 없이 검증·집계 규칙 시험
 *
 * 비용: Claude 예산 장부의 'people' 작업(하루 한도는 claude.mjs JOB_CAP). 한도를 넘으면 남은 기사는 다음 날로 미룬다.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { KOREAN_LPS, fetchArticleText, parseFeed, resolveGoogleNewsUrlAsync } from './collect-news.mjs';
import { openBudget, ask, claudeReady, MODELS } from './claude.mjs';

const ROOT = new URL('../', import.meta.url);
const PEOPLE_FILE = new URL('people.json', ROOT);
const WINDOW_DAYS = 150;          // 이 기간 안의 기사만 새로 읽는다
const KEEP_DAYS = 400;            // 인사 기록 보관 기간
const PER_CALL = 6;               // 한 번에 읽는 기사 수
const BODY_CHARS = 1200;          // 기사당 본문 앞부분 길이(인사 기사는 첫 문단에 핵심이 있다)
const MAX_READ_PER_RUN = 48;      // 한 회차에 새로 읽는 기사 수(원문 받기 시간 제한 — 나머지는 다음 회차)

// 제목에 이런 말이 있어야 인사 기사 후보
const CUE = /인사|선임|임명|내정|취임|영입|승진|발탁|선출|퇴임|사임|물러|교체|공모|인선|후보|CIO|최고투자책임자|기금이사|본부장|실장|부문장|이사장|사장|대표이사|직무대행|단장|팀장|부사장|전무|상무/;
export const ACTIONS = ['선임', '내정', '승진', '영입', '이동', '연임', '직무대행', '퇴임', '사임', '공모'];
const NAMED = new Set(['선임', '내정', '승진', '영입', '이동', '연임']);
const NOT_NAME = /^(?:신임|현재|전임|이번|이끌|이끌던|이날|당시|대표|사장|본부장|실장|팀장|부장|위원|이사|회장|부문|기금|연금|공제|투자|운용|대체|국민|한국|후임|차기|최근|올해|내년|직무|대행|공모|후보)$/;

const GRP = (t) => (['연기금', '공제회', '중앙회', '은행'].includes(t) ? t
  : ['자산운용사', '증권사'].includes(t) ? '운용·증권'
  : ['보험사', '캐피탈'].includes(t) ? '보험·캐피탈' : '기타');
const kstMs = (ts) => Date.parse(ts || 0) || 0;
const days = (a, b) => Math.abs(kstMs(a) - kstMs(b)) / 864e5;

// 기관 이름 → 국내 LP 목록의 정식 이름(앱 Korea LP 와 같은 이름). 목록에 없으면 null.
export function canonInst(name) {
  const s = String(name || '').trim();
  if (!s) return null;
  for (const [re, nm, type] of KOREAN_LPS) if (nm === s || re.test(s)) return type === '해외 GP' ? null : { name: nm, type, re };
  return null;
}

// Claude 가 돌려준 한 건을 기사 원문과 대조해 확인 — 통과하면 정리된 기록, 아니면 null
export function validate(r, text) {
  if (!r || !ACTIONS.includes(r.action)) return null;
  const inst = canonInst(r.inst);
  if (!inst || !inst.re.test(text)) return null;                       // 국내 LP 목록 밖이거나 기사에 없는 기관
  const person = String(r.person || '').replace(/\s+/g, '').trim();
  const title = String(r.title || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  const role = ['CIO', 'HEAD', 'EXEC'].includes(r.role) ? r.role : 'EXEC';
  if (r.action === '공모') {
    if (role === 'EXEC') return null;                                  // 공모 추적은 CIO·기관장만
    if (!/공모|모집|후보|인선|공석|선임\s*절차|추천/.test(text)) return null;
    return { inst: inst.name, type: inst.type, person: '', role, title: title || (role === 'CIO' ? 'CIO' : '기관장'), action: '공모', prev: '' };
  }
  if (!/^[가-힣]{2,4}$/.test(person) || NOT_NAME.test(person) || !text.includes(person)) return null;   // 기사에 그대로 나오는 이름만
  if (!title) return null;
  const prev = String(r.prev || '').replace(/^\s*(?:전|前)\s*/, '').trim().slice(0, 40);
  return { inst: inst.name, type: inst.type, person, role, title, action: r.action === '사임' ? '퇴임' : r.action, prev };
}

// 한 기사에서 나온 기록 정리 — 같은 사람·기관·역할 중복을 없애고, 같은 사람이 두 기관에 잡혔는데
// 한쪽 기관이 다른 기록의 '이전 소속'이면(예: KIC CIO 신민식, prev=한화생명 CIO) 이전 소속 쪽 기록을 버린다.
export function tidyArticle(recs) {
  const u = recs.filter((r, j, arr) => arr.findIndex((y) => y.inst === r.inst && y.person === r.person && y.role === r.role) === j);
  return u.filter((r) => !r.person || !u.some((o) => o !== r && o.person === r.person && o.inst !== r.inst && o.prev && (canonInst(o.prev) || {}).name === r.inst));
}

// 인사 캐시가 앱 목록을 대신할 만큼 채워졌나 — 읽은 기사가 있고 결과가 하나라도 있어야 한다(수집기도 같은 기준)
export const peopleReady = (p) => !!p && Object.values(p.articles || {}).some((a) => a.recs && !a.twinOf) && ((p.cios || []).length + (p.execs || []).length) > 0;

// 캐시 → 앱용 목록(cios·execs)
export function aggregate(cache, nowMs = Date.now()) {
  const recs = [];
  for (const [id, a] of Object.entries(cache.articles || {})) {
    if (nowMs - kstMs(a.ts) > KEEP_DAYS * 864e5) continue;
    for (const r of a.recs || []) recs.push({ ...r, id, url: a.url, gurl: a.gurl, source: a.source, date: dateOf(a.ts, nowMs), ts: a.ts });
  }
  recs.sort((x, y) => (y.ts || '').localeCompare(x.ts || '') || x.id.localeCompare(y.id));
  const votes = new Map();
  for (const r of recs) { const k = `${r.inst}|${r.role}|${r.person}`; votes.set(k, (votes.get(k) || 0) + 1); }
  const vote = (r) => votes.get(`${r.inst}|${r.role}|${r.person}`) || 0;

  // CIO 현황 — 기관당 1건. 최신 소식을 기본으로 하되, 이름이 확인된 선임 소식은 그 뒤 60일 안의
  // '공모·인선' 언급(회고 기사)보다 우선하고, 7일 안에 다른 이름이 맞서면 보도가 많은 쪽.
  const cioByInst = new Map();
  for (const r of recs.filter((x) => x.role === 'CIO')) {
    const cur = cioByInst.get(r.inst);
    if (!cur) { cioByInst.set(r.inst, r); continue; }
    const named = (x) => NAMED.has(x.action) || x.action === '직무대행';
    if (cur.action === '공모' && named(r) && days(cur.ts, r.ts) <= 60) cioByInst.set(r.inst, r);
    else if (named(cur) && named(r) && cur.person !== r.person && days(cur.ts, r.ts) <= 7 && vote(r) > vote(cur)) cioByInst.set(r.inst, r);
  }
  // 표시 날짜·링크는 같은 소식(기관·사람·역할·조치가 같고 30일 이내)의 첫 보도 — 후속 해설 기사 날짜가 아니라 인사 발표일
  const first = (r) => recs.filter((x) => x.inst === r.inst && x.person === r.person && x.role === r.role && x.action === r.action
    && (r.role === 'CIO' || x.title === r.title) && x.ts <= r.ts && days(x.ts, r.ts) <= 30).pop() || r;
  const STATUS = { 선임: '선임', 영입: '선임', 승진: '선임', 이동: '선임', 내정: '내정', 연임: '연임', 직무대행: '직무대행', 퇴임: '퇴임', 공모: '공모·인선 진행' };
  const cios = [...cioByInst.values()].map((r0) => {
    const r = { ...r0, ...pick(first(r0)) };
    const status = STATUS[r.action] || '선임';
    const note = status === '선임' ? `신임 CIO ${r.person}${r.prev ? ` (전 ${r.prev})` : ''}`
      : status === '내정' ? `CIO 내정 ${r.person}${r.prev ? ` (전 ${r.prev})` : ''}`
      : status === '연임' ? `CIO ${r.person} 연임`
      : status === '직무대행' ? `CIO 직무대행 ${r.person}`
      : status === '퇴임' ? `CIO ${r.person} 퇴임`
      : 'CIO 공모·인선 진행 중';
    return { inst: r.inst, group: GRP(r.type), status, person: r.person, title: r.title, background: r.prev, note, n: vote(r), source: r.source, url: r.url, gurl: r.gurl, date: r.date, ts: r.ts };
  }).sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));

  // 기관장·투자 라인 인사 — 같은 기관·같은 사람은 최신 1건(직함이 바뀌면 최신 직함)
  const execByKey = new Map();
  function pick(x) { return { id: x.id, url: x.url, gurl: x.gurl, source: x.source, date: x.date, ts: x.ts }; }
  for (const r of recs.filter((x) => x.role !== 'CIO' && x.person)) {
    const k = `${r.inst}|${r.person}`;
    if (!execByKey.has(k)) execByKey.set(k, r);
  }
  const execs = [...execByKey.values()].map((r0) => ({ ...r0, ...pick(first(r0)) })).map((r) => ({
    key: `${r.inst}|${r.person}|${r.title}`, inst: r.inst, group: GRP(r.type), person: r.person, title: r.title, action: r.action, prev: r.prev,
    role: r.role, n: vote(r), source: r.source, url: r.url, gurl: r.gurl, date: r.date, ts: r.ts,
  })).sort((a, b) => (b.ts || '').localeCompare(a.ts || '')).slice(0, 80);
  return { cios, execs };
}

// 제목이 거의 같은 기사(같은 소식을 여러 매체가 낸 것)는 한 번만 묻는다. 기준: 낱말 겹침 0.7 이상 · 3일 이내 ·
// 제목의 조치어(선임·내정·공모…)가 같을 것. 'KIC CIO에 신민식' 과 'KIC CIO에 김철수'(이름만 다름, 0.6)나
// '…신민식 내정'(11.18)과 '…신민식 선임'(11.23)처럼 단계가 다른 소식은 묶지 않는다(2026-12 실측: 묶여서 내정 기사가 선임으로 잡혔다).
const toks = (t) => new Set(String(t || '').replace(/\[[^\]]*\]/g, ' ').toLowerCase().split(/[^0-9a-z가-힣]+/).filter((w) => w.length >= 2));
const jacc = (a, b) => { let i = 0; a.forEach((w) => { if (b.has(w)) i++; }); return i / Math.max(1, a.size + b.size - i); };
const TWIN = 0.7;
const ACT_RE = /선임|내정|임명|공모|퇴임|사임|승진|연임|직무대행|영입|취임|발탁|선출|교체|물러|유력|후보/g;
const actsOf = (t) => [...new Set(String(t || '').match(ACT_RE) || [])].sort().join(',');
export const isTwin = (a, tsa, b, tsb) => days(tsa, tsb) <= 3 && actsOf(a) === actsOf(b) && jacc(toks(a), toks(b)) >= TWIN;
const hid = (s) => createHash('sha1').update(String(s)).digest('base64url').slice(0, 12);
// 앱 표시용 날짜(KST) — 올해면 MM.DD, 아니면 YY.MM.DD
export function dateOf(ts, nowMs = Date.now()) {
  const d = new Date(kstMs(ts) + 9 * 36e5), y = new Date(nowMs + 9 * 36e5).getUTCFullYear();
  const md = `${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
  return d.getUTCFullYear() === y ? md : `${String(d.getUTCFullYear()).slice(2)}.${md}`;
}

const SYSTEM = `너는 한국 기관투자자(연기금·공제회·중앙회·국부펀드·정책금융기관·은행·보험·증권·자산운용) 인사 기사를 읽고 인사 정보를 뽑는 도우미다.
기사에 쓰인 사실만 옮기고, 추측하거나 기사에 없는 이름·직함을 만들지 않는다.

각 기사에서 '새로 어떤 자리를 맡거나(선임·내정·승진·영입·이동·연임·직무대행) 물러난(퇴임·사임)' 사람을 모두 뽑는다.
- inst: 그 사람이 '이번 인사로 일하게 되는(또는 물러나는) 기관'. 이전 직장이 아니다.
  예) "KIC, 한화생명 출신 신민식 CIO 선임" → inst=한국투자공사, prev=한화생명 CIO (한화생명 CIO 로 넣지 않는다)
- person: 기사에 쓰인 한글 이름 그대로(직함·호칭 빼고). 이름이 없으면 그 사람은 넣지 않는다.
- role: CIO(최고투자책임자·기금이사·투자운용부문장·기금운용본부장·자금운용이사처럼 기관 전체 투자를 총괄하는 자리) /
        HEAD(이사장·사장·회장·대표 등 기관장) / EXEC(그 밖의 본부장·부문장·실장·단장·팀장·임원)
  COO(경영관리부문장)·CFO·CRO 는 CIO 가 아니다 → EXEC.
- title: 새 직함(예: 투자운용부문장(CIO), 대체투자본부장, 부동산투자실장, 이사장). 퇴임이면 물러나는 직함.
- action: 선임·내정·승진·영입·이동·연임·직무대행·퇴임·사임·공모 중 하나
- prev: 이전 소속·직함(기사에 있을 때만, '전' 없이). 없으면 빈 문자열.
- 은행·보험·증권·자산운용·캐피탈은 투자·자산운용 관련 자리(CIO, 자산운용·투자 부문, 대체투자·해외투자·부동산·인프라·사모·IB·구조화)와 대표(HEAD)만 넣고,
  리테일·디지털·영업·인사·홍보·준법 같은 자리는 넣지 않는다. 연기금·공제회·중앙회·국부펀드·정책금융기관은 기관장과 투자 관련 자리를 넣는다.
- 이름 없이 CIO·기관장 '공모·후보 압축·인선 진행'만 다룬 기사는 person 을 빈 문자열, action=공모 로 한 건 넣는다.
- 기사 본문에서 지나가듯 언급된 과거 인사(예: "지난해 선임된 ○○ CIO는")는 넣지 않는다. 이 기사가 전하는 인사만.
- 해외 운용사(GP) 인사, 일반 기업 인사, 정치인 인사는 넣지 않는다. 해당 인사가 없으면 people 을 빈 배열로.
모든 기사 번호(n)에 대해 한 항목씩 돌려준다.`;
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'people'],
    properties: { n: { type: 'integer' }, people: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['inst', 'person', 'role', 'title', 'action', 'prev'],
      properties: { inst: { type: 'string' }, person: { type: 'string' }, role: { type: 'string', enum: ['CIO', 'HEAD', 'EXEC'] },
        title: { type: 'string' }, action: { type: 'string', enum: ACTIONS }, prev: { type: 'string' } } } } } } } },
};

// ── 최초 1회 과거 1년치 보강: 뉴스 목록(약 1개월)에서 빠진 예전 인사를 기관별로 찾아 대기열에 넣는다 ──
// 기사에 흔히 쓰이는 약칭으로 찾는다(국내 LP 목록의 정식 이름으로 다시 맞춘다).
const BACKFILL = ['국민연금', '한국투자공사', '사학연금', '공무원연금', '우정사업본부', '행정공제회', '교직원공제회', '군인공제회', '경찰공제회',
  '과학기술인공제회', '대한소방공제회', '건설근로자공제회', '지방재정공제회', '노란우산', '새마을금고중앙회', '농협중앙회', '수협중앙회', '신협중앙회',
  '산림조합중앙회', '건설공제조합', '전문건설공제조합', '엔지니어링공제조합', '한국성장금융', '한국벤처투자', '근로복지공단', '산업은행', '수출입은행',
  '삼성생명', '한화생명', '교보생명', '신한라이프', 'NH농협생명', '미래에셋생명', '삼성화재', 'DB손해보험', '현대해상', 'KB손해보험', 'KB라이프', '동양생명', '흥국생명', '코리안리'];
const PER_INST = 6;               // 기관당 서로 다른 소식 최대 건수(최신순)
// 보험사 이름이 들어간 스포츠 구단 기사(프로배구 KB손해보험·흥국생명 등) — 인사 낱말(영입·교체)이 겹쳐 걸러 둔다
const SPORTS = /프로배구|배구|농구|야구|축구|골프|씨름|선수|감독|구단|V-?리그|KBL|KBO/;
async function rss(q) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ko&gl=KR&ceid=KR:ko`;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 KBGIS-collector' }, signal: AbortSignal.timeout(15000) });
      if (r.ok) return parseFeed(await r.text());
    } catch {}
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error('rss failed');
}
async function buildBackfill(cache, nowMs = Date.now()) {
  let ok = 0, streak = 0;
  const found = [];
  cache.backfillTriedAt = new Date(nowMs).toISOString();
  for (const name of BACKFILL) {
    if (streak >= 5) { console.warn('보강: 구글 뉴스가 연속 5회 응답하지 않아 중단 — 3시간 뒤 다시'); return false; }
    const inst = canonInst(name);
    if (!inst) { console.warn(`보강: 국내 LP 목록에 없는 이름 ${name}`); continue; }
    const fin = ['보험사', '은행', '증권사', '자산운용사', '캐피탈'].includes(inst.type);
    const q = `${name} ${fin ? '(자산운용 OR 투자 OR CIO OR 대표) (부문장 OR 본부장 OR CIO OR 사장 OR 대표)' : '(CIO OR 기금이사 OR 본부장 OR 부문장 OR 실장 OR 이사장 OR 사장 OR 대표)'} (선임 OR 임명 OR 내정 OR 취임 OR 공모 OR 승진 OR 영입 OR 퇴임) when:365d`;
    let items;
    try { items = await rss(q); ok++; streak = 0; } catch { streak++; continue; }
    const mine = items.filter((it) => CUE.test(it.title) && !SPORTS.test(it.title) && inst.re.test(it.title) && nowMs - (Date.parse(it.pub) || 0) <= 365 * 864e5)
      .map((it) => ({ id: 'Q' + hid(it.link), ts: new Date(Date.parse(it.pub)).toISOString(), gurl: it.link, source: it.source, ko: it.title, inst: inst.name }))
      .sort((a, b) => b.ts.localeCompare(a.ts));
    const keep = [];
    for (const x of mine) {
      if (keep.some((k) => isTwin(x.ko, x.ts, k.ko, k.ts))) continue;
      keep.push(x);
      if (keep.length >= PER_INST) break;
    }
    keep.forEach((x, rank) => found.push({ ...x, rank }));
  }
  if (ok < BACKFILL.length * 0.5) { console.warn(`보강 검색 ${ok}/${BACKFILL.length}개만 응답 — 다음 회차에 다시`); return false; }
  // 기관마다 가장 최근 소식부터 돌아가며(1순위 전부 → 2순위 전부 …) 읽게 한다
  found.sort((a, b) => a.rank - b.rank || b.ts.localeCompare(a.ts));
  cache.queue = found.map(({ rank, ...x }) => x);
  cache.backfill = { at: new Date(nowMs).toISOString(), queries: ok, found: found.length };
  console.log(`과거 1년 보강 대기열 ${found.length}건(검색 ${ok}/${BACKFILL.length})`);
  return true;
}

async function textOf(a) {
  let body = '';
  if (a.b) { try { body = JSON.parse(await readFile(new URL(`bodies/${a.id}.json`, ROOT), 'utf8')).body || ''; } catch {} }
  if (!body && (a.legacy || a.queued || !a.body)) {           // 본문 파일이 없으면 원문을 받아 본다
    let url = a.url;
    if (!url && a.gurl) { url = await resolveGoogleNewsUrlAsync(a.gurl).catch(() => a.gurl); a.url = url; }
    if (url) { const r = await fetchArticleText(url, a.ko || '').catch(() => null); body = (r && r.text) || ''; }
  }
  if (!body) body = a.body || '';
  return `${a.ko || ''}\n${String(body).replace(/\s+/g, ' ').slice(0, BODY_CHARS)}`.trim();
}

async function main() {
  if (process.argv.includes('--selftest')) return selftest();
  const news = JSON.parse(await readFile(new URL('news.json', ROOT), 'utf8'));
  let cache = { v: 1, articles: {} };
  try { cache = JSON.parse(await readFile(PEOPLE_FILE, 'utf8')); cache.articles = cache.articles || {}; } catch {}
  cache.fail = cache.fail || {};
  // 쌍둥이 재검사 — 규칙이 강화돼 지금 기준으로 쌍둥이가 아니거나, 원래 기사가 '원문 없음'이면 지워서 다시 읽는다
  for (const [id, a] of Object.entries(cache.articles)) {
    if (!a.twinOf) continue;
    const src = cache.articles[a.twinOf];
    if (!src || src.unread || !isTwin(a.title, a.ts, src.title, src.ts)) delete cache.articles[id];
  }
  // v2: 제목만 있어도 읽도록 바뀌어, 예전에 '원문 없음'으로 닫은 기사 중 제목이 있는 것은 다시 읽는다
  if ((cache.v || 1) < 2) {
    for (const [id, a] of Object.entries(cache.articles)) if (a.unread && !a.legacy && (a.title || '').length >= 12) delete cache.articles[id];
    cache.v = 2;
  }

  // ① 최근 국문 기사 중 제목에 인사 단서 + 국내 LP 이름(최신 기사부터)
  const since = Date.now() - WINDOW_DAYS * 864e5;
  const cand = news.filter((a) => kstMs(a.ts) >= since && a.lang !== 'en' && CUE.test(a.ko || '') && KOREAN_LPS.some(([re, , t]) => t !== '해외 GP' && re.test(a.ko || '')))
    .sort((x, y) => (y.ts || '').localeCompare(x.ts || ''));
  // ② 처음 한 번: 예전 정규식 추출로 남아 있던 항목 중 뉴스 목록에서 빠진 기사도 원문을 다시 받아 확인
  const legacy = [];
  if (!cache.legacyDone) {
    let ins = {};
    try { ins = JSON.parse(await readFile(new URL('insights.json', ROOT), 'utf8')); } catch {}
    const have = new Set([...news.map((a) => a.url), ...Object.values(cache.articles).map((a) => a.url)]);
    for (const x of [...(ins.cios || []), ...(ins.execs || [])]) {
      if (!x.url || have.has(x.url)) continue;
      have.add(x.url);
      legacy.push({ id: 'L' + hid(x.url), url: x.url, gurl: x.gurl, source: x.source, ts: x.ts, ko: '', legacy: true });
    }
  }
  // ③ 처음 한 번: 과거 1년 기관별 보강 대기열
  if (!cache.backfill && !process.env.PEOPLE_NO_BACKFILL && Date.now() - kstMs(cache.backfillTriedAt) > 3 * 36e5) await buildBackfill(cache);
  if (cache.queue) cache.queue = cache.queue.filter((a) => !SPORTS.test(a.ko || ''));
  const queued = (cache.queue || []).map((a) => ({ ...a, queued: true }));

  const todo = [...cand, ...legacy, ...queued].filter((a) => !cache.articles[a.id] && (cache.fail[a.id] || 0) < 2);
  console.log(`인사 후보: 최근 기사 ${cand.length}건 · 예전 항목 재확인 ${legacy.length}건 · 보강 대기 ${queued.length}건 → 아직 안 읽은 ${todo.length}건`);

  // ④ 제목이 거의 같은 기사는 이미 읽은 결과를 그대로 쓴다(같은 소식 중복 호출 방지)
  const seen = Object.entries(cache.articles).filter(([, a]) => a.title && a.recs && !a.unread).map(([id, a]) => ({ id, title: a.title, ts: a.ts }));
  const fresh = [];
  let twins = 0;
  for (const a of todo) {
    if (a.legacy) { fresh.push(a); continue; }
    const twin = seen.find((x) => isTwin(a.ko, a.ts, x.title, x.ts));
    if (twin) { cache.articles[a.id] = { ts: a.ts, url: a.url, gurl: a.gurl, source: a.source, title: a.ko, twinOf: twin.id }; twins++; continue; }
    fresh.push(a);
    seen.push({ id: a.id, title: a.ko, ts: a.ts });
  }

  if (!claudeReady()) console.log('Claude 키 없음 — 새 기사는 다음 회차에');
  const budget = claudeReady() ? await openBudget('people') : null;
  let done = 0, left;
  const batch = fresh.slice(0, MAX_READ_PER_RUN), T0 = Date.now();
  let empty = 0;
  for (let i = 0; budget && i < batch.length;) {
    if (Date.now() - T0 > 8 * 60e3) { console.warn('인사: 8분 초과 — 남은 기사는 다음 회차로'); break; }   // 워크플로 단계 제한(12분) 안에서 끝내기
    // 묶음 채우기 — 제목도 본문도 못 받은 기사(예전 항목 원문 삭제 등)는 묻지 않고 '확인 불가'로 닫는다
    const group = [], texts = [];
    while (i < batch.length && group.length < PER_CALL) {
      const a = batch[i++], t = await textOf(a);
      if (t.length < 12) { cache.articles[a.id] = { ts: a.ts, url: a.url, gurl: a.gurl, source: a.source, title: a.ko || '', recs: [], unread: true }; empty++; continue; }
      group.push(a); texts.push(t);
    }
    if (!group.length) break;
    const prompt = group.map((a, k) => `[${k + 1}] 날짜: ${(a.ts || '').slice(0, 10)}\n${texts[k]}`).join('\n\n');
    const res = await ask(budget, { model: MODELS.people, system: SYSTEM, prompt, maxTokens: 4000, effort: 'medium', schema: SCHEMA });
    if (!res) { for (const a of group) delete cache.articles[a.id]; break; }          // 한도·키 오류 → 남은 기사는 다음 회차
    if (!res.json || !Array.isArray(res.json.items)) {                               // 응답 형식 오류 → 이 묶음만 다음에 다시(최대 2번)
      for (const a of group) cache.fail[a.id] = (cache.fail[a.id] || 0) + 1;
      continue;
    }
    for (let k = 0; k < group.length; k++) {
      const a = group[k], item = res.json.items.find((x) => x.n === k + 1) || { people: [] };
      const text = texts[k];
      const recs = tidyArticle((item.people || []).map((r) => validate(r, text)).filter(Boolean));
      cache.articles[a.id] = { ts: a.ts, url: a.url, gurl: a.gurl, source: a.source, title: a.ko || texts[k].slice(0, 60), recs, ...(a.legacy ? { legacy: true } : {}) };
      delete cache.fail[a.id];
      done++;
    }
    await writeFile(PEOPLE_FILE, JSON.stringify(cache) + '\n');   // 묶음마다 저장 — 중간에 끊겨도 이미 낸 비용의 결과는 남게
  }
  left = fresh.filter((a) => !cache.articles[a.id]).length;
  // 쌍둥이 기사: 원래 기사 결과를 잇는다. 원래 기사를 아직 못 읽었으면 지워서 다음 회차에 다시 본다.
  for (const [id, a] of Object.entries(cache.articles)) {
    if (!a.twinOf) continue;
    const src = cache.articles[a.twinOf];
    if (src && src.recs) a.recs = src.recs; else delete cache.articles[id];
  }
  if (legacy.every((a) => cache.articles[a.id] || (cache.fail[a.id] || 0) >= 2)) cache.legacyDone = true;
  if (cache.queue) cache.queue = cache.queue.filter((a) => !cache.articles[a.id] && (cache.fail[a.id] || 0) < 2);

  // 오래된 기록 정리 후 집계
  for (const [id, a] of Object.entries(cache.articles)) if (Date.now() - kstMs(a.ts) > KEEP_DAYS * 864e5) delete cache.articles[id];
  const { cios, execs } = aggregate(cache);
  cache.updatedAt = new Date().toISOString();
  cache.model = MODELS.people;
  cache.cios = cios; cache.execs = execs;
  await writeFile(PEOPLE_FILE, JSON.stringify(cache) + '\n');
  // insights.json 의 CIO·인사 목록 교체(나머지 항목은 수집기가 만든 그대로).
  // 아직 한 건도 읽지 못했으면(키 없음·첫 회차 한도 초과) 기존 목록을 그대로 둔다 — 빈 목록으로 덮지 않게.
  if (peopleReady(cache) && existsSync(new URL('insights.json', ROOT))) {
    const ins = JSON.parse(await readFile(new URL('insights.json', ROOT), 'utf8'));
    ins.cios = cios; ins.execs = execs; ins.peopleAt = cache.updatedAt;
    await writeFile(new URL('insights.json', ROOT), JSON.stringify(ins, null, 0));
  }
  if (budget) { await budget.save(); console.log(budget.summary()); }
  console.log(`인사 기사 ${done}건 읽음 · 같은 소식 ${twins}건 재사용${empty ? ` · 원문 없음 ${empty}건` : ''}${left ? ` · 남은 ${left}건은 다음 회차로` : ''} → CIO ${cios.length}곳 · 인사 ${execs.length}건`);
}

function selftest() {
  const kic = '한국투자공사 CIO에 한화 출신 신민식 선임, COO에 대체투자본부장 신용선. 한국투자공사(KIC)는 신임 투자운용부문장(CIO)에 신민식 전 한화생명 CIO를 선임했다고 밝혔다.';
  const v1 = validate({ inst: '한국투자공사', person: '신민식', role: 'CIO', title: '투자운용부문장(CIO)', action: '선임', prev: '전 한화생명 CIO' }, kic);
  const v2 = validate({ inst: '한화생명', person: '신민식', role: 'CIO', title: 'CIO', action: '선임', prev: '' }, kic);           // 한화생명은 기사에 '한화 출신'·'한화생명 CIO'로 나오지만…
  const v3 = validate({ inst: '한국투자공사', person: '김철수', role: 'EXEC', title: '대체투자본부장', action: '선임', prev: '' }, kic);   // 기사에 없는 이름
  const v4 = validate({ inst: '한국투자공사', person: '현재', role: 'EXEC', title: '대체투자본부장', action: '내정', prev: '' }, '한국투자공사 대체투자본부장 현재 공석… 내정');
  const v5 = validate({ inst: 'Blackstone', person: '신민식', role: 'CIO', title: 'CIO', action: '선임', prev: '' }, kic);            // 국내 LP 아님
  const v6 = validate({ inst: '군인공제회', person: '', role: 'CIO', title: 'CIO', action: '공모', prev: '' }, '군인공제회, CIO 공모 착수…후보 3명 압축');
  const v7 = validate({ inst: '군인공제회', person: '', role: 'EXEC', title: '팀장', action: '공모', prev: '' }, '군인공제회 팀장 공모');
  const ok1 = v1 && v1.inst === '한국투자공사' && v1.prev === '한화생명 CIO' && v1.person === '신민식';
  const tidy = tidyArticle([v1, v2, v1].filter(Boolean));
  const ok1b = v2 && tidy.length === 1 && tidy[0].inst === '한국투자공사';   // 이전 직장(한화생명) 쪽 기록은 버린다
  const ok2 = !v3 && !v4 && !v5 && !v7 && v6 && v6.action === '공모' && v6.person === '';
  const art = (id, ts, recs, src = 'x') => [id, { ts, date: ts.slice(5, 10).replace('-', '.'), url: `https://e.com/${id}`, source: src, title: id, recs }];
  const cache = { articles: Object.fromEntries([
    art('a1', '2026-11-23T01:00:00Z', [v1, { inst: '한국투자공사', type: '연기금', person: '신용선', role: 'EXEC', title: '경영관리부문장(COO)', action: '선임', prev: '대체투자본부장' }]),
    art('a2', '2026-11-23T02:00:00Z', [v1]),
    art('a3', '2026-11-24T01:00:00Z', [{ ...v1, action: '선임' }]),
    art('a4', '2026-12-10T01:00:00Z', [{ inst: '한국투자공사', type: '연기금', person: '', role: 'CIO', title: 'CIO', action: '공모', prev: '' }]),   // 회고 기사의 '공모' 언급
    art('b1', '2026-11-01T01:00:00Z', [{ inst: '군인공제회', type: '공제회', person: '', role: 'CIO', title: 'CIO', action: '공모', prev: '' }]),
    art('c1', '2026-11-26T01:00:00Z', [{ inst: '삼성자산운용', type: '자산운용사', person: '이시완', role: 'EXEC', title: '대체투자부문장', action: '승진', prev: '' }]),
    art('c2', '2026-10-01T01:00:00Z', [{ inst: '삼성자산운용', type: '자산운용사', person: '이시완', role: 'EXEC', title: '대체투자본부장', action: '선임', prev: '' }]),
    art('old', '2024-01-01T01:00:00Z', [{ inst: '국민연금공단', type: '연기금', person: '홍길동', role: 'HEAD', title: '이사장', action: '선임', prev: '' }]),
  ]) };
  for (const a of Object.values(cache.articles)) a.recs = a.recs.map((r) => ({ type: '연기금', ...r }));
  const { cios, execs } = aggregate(cache, Date.parse('2026-12-15T00:00:00Z'));
  const kicC = cios.find((c) => c.inst === '한국투자공사'), mil = cios.find((c) => c.inst === '군인공제회');
  const ok3 = kicC && kicC.status === '선임' && kicC.person === '신민식' && kicC.n === 3 && kicC.date === '11.23' && kicC.url === 'https://e.com/a1' && kicC.note === '신임 CIO 신민식 (전 한화생명 CIO)' && mil && mil.status === '공모·인선 진행';
  const lee = execs.filter((e) => e.person === '이시완');
  const ok4 = lee.length === 1 && lee[0].title === '대체투자부문장' && execs.some((e) => e.person === '신용선') && !execs.some((e) => e.person === '홍길동') && !execs.some((e) => e.person === '신민식');
  const T = '2026-11-23T01:00:00Z', T2 = '2026-11-24T01:00:00Z';
  const ok5 = isTwin('KIC, 신임 CIO에 신민식 선임…COO엔 신용선', T, 'KIC, 신임 CIO에 한화생명 출신 신민식 선임…COO엔 신용선', T2)
    && !isTwin('KIC 신임 CIO에 신민식', T, '군인공제회 CIO 공모 착수', T2)
    && !isTwin('KIC 신임 CIO에 신민식', T, 'KIC 신임 CIO에 김철수', T2)                       // 이름만 다른 제목은 다른 소식
    && !isTwin('KIC 신임 CIO에 한화 출신 신민식', T, 'KIC 신임 CIO에 한화 출신 신민식 선임', T2)      // 단계(조치어)가 다르면 다른 소식
    && !isTwin('KIC, 신임 CIO에 신민식 선임…COO엔 신용선', T, 'KIC, 신임 CIO에 신민식 선임…COO엔 신용선', '2026-11-30T00:00:00Z')
    && dateOf('2026-11-22T16:30:00Z', Date.parse(T)) === '11.23' && dateOf('2025-12-01T00:00:00Z', Date.parse(T)) === '25.12.01';
  const all = ok1 && ok1b && ok2 && ok3 && ok4 && ok5;
  console.log(all ? 'SELFTEST PASS' : `SELFTEST FAIL (validate ${ok1}/${ok1b}/${ok2} cio ${ok3} execs ${ok4} twin ${ok5})`, all ? '' : JSON.stringify({ cios, execs: execs.map((e) => [e.inst, e.person, e.title]) }));
  if (!all) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
