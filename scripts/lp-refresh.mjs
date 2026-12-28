#!/usr/bin/env node
/*
 * KB GIS — 국내 LP 대체투자 배분·운용자산 주간 최신화 (allocations.json)
 *
 * 왜 필요한가(2026-10 점검): '기관별 대체투자 비중'이 국민연금·KIC 두 곳뿐이었다. 다른 기관은 기계가독
 * 공시가 없어 손으로 넣은 시드만 있었고, 갱신 스크립트는 어느 워크플로에도 연결돼 있지 않았다.
 *
 * 방법: 기관마다 구글 뉴스에서 '대체투자 비중'·'운용자산' 기사를 찾아 원문을 열고, 기관명(또는 기사 제목의
 * 기관)과 수치가 함께 나온 문장에서만 값을 뽑는다. 수익률·목표치(…까지 확대)·계획 문장은 버린다.
 * 결과는 '보도 기준'(verified:false, basis:'press')으로 표시하고 근거 문장·매체·날짜·링크를 함께 저장한다.
 * 국민연금·KIC(verified:true)는 기사로 덮지 않고 따로 확인한다 — 국민연금은 기금운용본부 홈페이지의 적립금과
 * 같은 기준월 보도의 대체투자 비중(서로 맞을 때만), KIC 는 연초 실적 발표.
 * 운용자산은 비중 기사가 없어도 aums 에 따로 모은다(2026-12: 교직원공제회 9월 말 91조원 발표가 비중 기사가 없다는 이유로 빠졌다).
 *
 *   node scripts/lp-refresh.mjs            # 갱신 후 allocations.json 저장
 *   node scripts/lp-refresh.mjs --dry      # 찾은 값만 출력
 *   node scripts/lp-refresh.mjs --selftest # 문장 추출 규칙 점검(네트워크 없음)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { openBudget, ask, claudeReady, MODELS } from './claude.mjs';

export const TARGETS = [
  ['한국교직원공제회', ['교직원공제회']], ['군인공제회', ['군인공제회']], ['대한지방행정공제회', ['행정공제회']],
  ['경찰공제회', ['경찰공제회']], ['과학기술인공제회', ['과학기술인공제회', '과학기술인공제']], ['공무원연금공단', ['공무원연금']],
  ['사립학교교직원연금공단', ['사학연금']], ['우정사업본부', ['우정사업본부', '우체국보험']], ['중소기업중앙회', ['노란우산']],
  ['새마을금고중앙회', ['새마을금고중앙회']], ['건설근로자공제회', ['건설근로자공제회', '건근공']], ['대한소방공제회', ['소방공제회']],
  ['농업협동조합중앙회', ['농협중앙회']], ['신용협동조합중앙회', ['신협중앙회']],
];

// 운용자산(총자산)만 확인하는 기관 — 대체투자 비중이 기사로 잘 나오지 않는 곳. 셋째 값은 이보다 작으면 받지 않는 하한(조원) —
// 해외법인·개별 펀드 규모가 회사 전체로 잡히지 않게(2026-12: 교보생명 미국법인 '운용자산 약 2조원')
export const AUM_ONLY = [
  ['수산업협동조합중앙회', ['수협중앙회'], 10], ['교보생명보험', ['교보생명'], 80], ['한화생명보험', ['한화생명'], 80], ['삼성생명보험', ['삼성생명'], 200],
  ['삼성화재해상보험', ['삼성화재'], 50], ['미래에셋자산운용', ['미래에셋자산운용'], 200], ['이지스자산운용', ['이지스자산운용'], 40],
];

const num = (s) => Number(String(s).replace(/,/g, ''));
// "29조7280억원" → 29.728 (조원), "5,000억원" → 0.5
export function joOf(s) {
  const m = String(s).match(/(\d[\d,]*(?:\.\d+)?)\s*조\s*(?:(\d[\d,]*)\s*억)?|(\d[\d,]*)\s*억/);
  if (!m) return null;
  if (m[3]) return num(m[3]) / 10000;
  return num(m[1]) + (m[2] ? num(m[2]) / 10000 : 0);
}
// 기준 시점 — 문장에 적힌 것만. 없으면 '' (보도일로 대신 표시)
export function asOfOf(s, pubYear) {
  let m = s.match(/(20\d{2})년\s*(\d{1,2})월\s*말/); if (m) return `${m[1]}년 ${m[2]}월 말`;
  m = s.match(/(20\d{2})년\s*(?:말|연말)/); if (m) return `${m[1]}년 말`;
  m = s.match(/(20\d{2})년\s*(?:상반기|1분기|2분기|3분기)\s*말?/); if (m) return m[0].replace(/\s+/g, ' ').trim();
  if (/지난해\s*말|작년\s*말|전년\s*말/.test(s) && pubYear) return `${pubYear - 1}년 말`;
  if (/(?:지난해|작년)\s*(?:[가-힣]+\s*)?(?:총\s*자산|자산\s*규모)/.test(s) && pubYear) return `${pubYear - 1}년 말`;
  if (/올해\s*상반기\s*말|상반기\s*말\s*기준/.test(s) && pubYear) return `${pubYear}년 6월 말`;
  m = s.match(/올해\s*(\d{1,2})월\s*말/); if (m && pubYear) return `${pubYear}년 ${m[1]}월 말`;
  m = s.match(/(\d{1,2})월\s*말\s*기준/); if (m && pubYear) return `${pubYear}년 ${m[1]}월 말`;
  return '';
}
const BAD_CTX = /수익률|수익|성과|평균|업계/;
// 문장 전체가 계획·전망·가정이거나 누군가의 주장이면(… 늘리겠다, … 계획에 따르면, … 했다면 … 추산, … 예상한다, … 는 주장이다) 현재 수치가 아니다
const NOT_FACT = /겠다|계획|방침|목표|전망|예정|추산|추정|가정|예상|주장|라면|었다면|했다면|머물렀다면/;
const AMT = String.raw`\d[\d,]*(?:\.\d+)?\s*조\s*(?:\d[\d,]*\s*억)?\s*원?|\d[\d,]*\s*억\s*원?`;
// 수치 바로 앞의 시점 표현(가장 가까운 것) — '2022년 68.2%에서 … 지난해 51.0%로'의 51.0 → 지난해
function localAsOf(prefix, pubYear) {
  const ms = [...prefix.matchAll(/(20\d{2})년(?:\s*(\d{1,2})월)?(\s*말)?|지난해(\s*말)?|작년(\s*말)?|올해\s*(\d{1,2})월\s*말|(\d{1,2})월\s*말/g)];
  if (!ms.length) return '';
  const m = ms[ms.length - 1];
  if (m[1]) return m[2] ? `${m[1]}년 ${m[2]}월 말` : `${m[1]}년${m[3] ? ' 말' : ''}`;
  if (/^(?:지난해|작년)/.test(m[0])) return pubYear ? `${pubYear - 1}년${m[4] || m[5] ? ' 말' : ''}` : '';
  const mo = m[6] || m[7];
  return mo && pubYear ? `${pubYear}년 ${mo}월 말` : '';
}
// 한 문장에서 대체투자 비중(%)·대체투자 금액·운용자산(조원)을 뽑는다(없으면 null)
export function extractFigures(sent, pubYear = null) {
  const s = String(sent || '').replace(/\s+/g, ' ');
  if (NOT_FACT.test(s)) return null;
  const out = {};
  const okPct = (v) => v >= 3 && v <= 95;
  if (/대체(?:투자|자산)/.test(s) && !/각각/.test(s)) {
    // (1) "대체투자 비중은 62.1%" · "비중은 2022년 68.2%에서 … 지난해 51.0%로"(마지막 값이 최신) · "전체 운용자산의 27.4%"
    const an = s.match(/대체(?:투자|자산)(?:\s*(?:자산|부문))?\s*(?:비중|비율)\s*(?:은|이|도|을|를)?\s*/);
    if (an) {
      const from = an.index + an[0].length;
      const clause = s.slice(from, from + 120).split(/비중|비율|반면|했다|됐다|이다|였다|다\./)[0];
      const nums = [...clause.matchAll(/(\d{1,2}(?:\.\d{1,2})?)\s*%(?!\s*포인트|p)/g)].filter((x) => {
        const after = clause.slice(x.index + x[0].length, x.index + x[0].length + 6);
        return clause[x.index - 1] !== '~' && !/^\s*(?:확대|축소|증가|감소|상승|하락|늘|줄)/.test(after);   // 증감폭(3~4% 확대)은 수준이 아니다
      });
      const last = nums[nums.length - 1];
      if (last) {
        const around = s.slice(Math.max(0, an.index - 20), from + last.index + last[0].length + 20);
        const v = Number(last[1]);
        if (!BAD_CTX.test(around) && okPct(v)) { out.altPct = v; const lo = localAsOf(clause.slice(0, last.index), pubYear); if (lo) out.asOf = lo; }
      }
    }
    // (2) "대체투자가 23조7093억원(70.1%)" — 금액(비중)
    let m = s.match(new RegExp(String.raw`대체(?:투자|자산)\s*(?:은|는|이|가)?\s*(?:약\s*)?(${AMT})\s*\(\s*(\d{1,2}(?:\.\d{1,2})?)\s*%\s*\)`));
    if (m && out.altPct == null && !BAD_CTX.test(s.slice(Math.max(0, m.index - 20), m.index + m[0].length + 10)) && okPct(Number(m[2]))) {
      out.altPct = Number(m[2]); const v = joOf(m[1]); if (v && v >= 0.3 && v <= 600) out.altAmount = v;
    }
    // (3) "74.8%가 대체투자"
    if (out.altPct == null) {
      m = s.match(/(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:가|를|이|는)?\s*대체(?:투자|자산)/);
      if (m && !BAD_CTX.test(s.slice(Math.max(0, m.index - 24), m.index + m[0].length + 24)) && okPct(Number(m[1]))) out.altPct = Number(m[1]);
    }
    // (4) 자산군을 늘어놓은 문장 — "채권 비중이 50.8%로 가장 크고, 대체투자 32.2%, 주식 11.5%, 단기자산 5.5% 순이다"
    if (out.altPct == null && /비중/.test(s) && /순(?:이다|이었다|으로)/.test(s) && !/수익/.test(s)) {
      m = s.match(/대체(?:투자|자산)\s*(\d{1,2}(?:\.\d{1,2})?)\s*%(?!\s*포인트|p)/);
      if (m && okPct(Number(m[1]))) out.altPct = Number(m[1]);
    }
    // 대체투자 금액 "대체투자 자산은 232조6000억원"
    m = s.match(/대체(?:투자|자산)\s*(?:자산|규모|금액|투자액|잔액|운용\s*규모|운용\s*자산)?\s*(?:은|는|이|가)?\s*(?:약\s*)?(\d[\d,]*(?:\.\d+)?\s*조\s*(?:\d[\d,]*\s*억)?)\s*원/);
    if (out.altAmount == null && m && !BAD_CTX.test(s.slice(Math.max(0, m.index - 10), m.index + m[0].length + 10)) && !/에서\s*$/.test(s.slice(m.index + m[0].length, m.index + m[0].length + 4))) { const v = joOf(m[1]); if (v && v >= 0.3 && v <= 600) out.altAmount = v; }
  }
  // 운용자산: "운용자산은 20조4569억원" · "총 29조7000억원 규모의 기금을 운용" · "AUM은 6조5000억원"
  const a = s.match(/(?:총\s*자산|(?<!대체\s?투자\s?|대체\s?자산\s?|해외\s?투자\s?|주식\s?|채권\s?)(?:운용\s*자산|운용\s*규모)|기금\s*(?:규모|적립금)|(?<!대체\s?)자산\s*규모|금융\s*자산|(?<!대체)투자\s*자산|AUM)\s*(?:은|는|이|가|을|를)?\s*(?:약\s*)?(\d[\d,]*(?:\.\d+)?\s*조\s*(?:\d[\d,]*\s*억)?)\s*원/)
    || s.match(/(?:총\s*)?(?:약\s*)?(\d[\d,]*(?:\.\d+)?\s*조\s*(?:\d[\d,]*\s*억)?)\s*원\s*규모(?:의\s*(?:기금|자산)|\s*(?:기금|자산)을\s*운용)/);
  // '20조원 이상'·'23조원 육박' 같은 어림값은 정확한 운용자산이 아니므로 쓰지 않는다
  // 전국 조합을 합친 총자산(신협 866개 조합 152조원)은 중앙회 운용자산이 아니다
  if (a && !/개\s*조합|조합원/.test(s) && !/^\s*(?:이상|넘|돌파|육박|안팎|가량|대로|까지)/.test(s.slice(a.index + a[0].length, a.index + a[0].length + 5))) { const v = joOf(a[1]); if (v && v >= 1 && v <= 2500) out.aum = v; }
  return Object.keys(out).filter((k) => k !== 'asOf').length ? out : null;
}
// 기사 한 건(제목+본문)에서 기관 수치 찾기 — 기관명이 문장에 있거나, 제목에 있고 문장 주어가 생략된 경우
export function figuresFromArticle(title, body, aliases, pubYear) {
  // 기관 묶음: 대상 기관들 + 국민연금·KIC(비교 대상으로 자주 나온다)
  const GROUPS = [...TARGETS.map(([, al]) => al), ...AUM_ONLY.map(([, al]) => al), ['국민연금'], ['한국투자공사', 'KIC']];
  const self = GROUPS.findIndex((al) => al.some((x) => aliases.includes(x)));
  const mentioned = (s) => GROUPS.map((al, i) => (al.some((x) => s.includes(x)) ? i : -1)).filter((i) => i >= 0);
  const sents = `${title}. ${body}`.split(/(?<=다\.|\.)\s+|\n+/).map((x) => x.trim()).filter(Boolean);
  const found = [];
  // 주어가 생략된 문장은 바로 앞에서 마지막으로 언급된 기관의 이야기로 읽는다(기사 문장의 일반적 흐름).
  // 다른 기관이 사이에 끼면 그 뒤 생략 문장은 이 기관 수치로 보지 않는다.
  let last = -1, base = '';   // base: 바로 앞 운용자산 문장의 기준 시점('작년 말 기준 5조원 … 운용한다. 자산군별로는 …')
  for (const s of sents) {
    const ms = mentioned(s);
    if (ms.length > 1) { last = ms[ms.length - 1]; continue; }   // 두 기관 이상(비교 문장) — 수치를 가져오지 않는다
    if (ms.length === 1) last = ms[0];
    if (last !== self) continue;
    const f = extractFigures(s, pubYear);
    const at = (f && f.asOf) || asOfOf(s, pubYear) || (/^(?:자산군별|자산별|부문별)/.test(s) ? base : '');
    if (f) found.push({ ...f, asOf: at, sentence: s.slice(0, 220) });
    base = f && f.aum ? at : '';
  }
  return found;
}

function selftest() {
  const cases = [
    ['교직원공제회의 대체투자 비중은 62.1%로 다른 공제회 대비 높은 편이다.', { altPct: 62.1 }],
    ['사학연금의 대체투자 비중은 전체 운용자산의 27.4% 수준이다.', { altPct: 27.4 }],
    ['지난해 말 군인공제회 투자운용자산의 74.8%가 대체투자와 부동산이다.', { altPct: 74.8 }],
    ['사학연금의 금융자산 규모는 전년 대비 약 3조9000억원 증가한 29조7280억원으로 확대됐다.', null],
    ['2024년 말 기준 군인공제회 총자산은 약 20조4569억원으로 운용수익률은 7.2%다.', { aum: 20.4569 }],
    ['대체투자 수익률은 2024년 7.9%에서 지난해 6.2%로 내려앉았다.', null],
    ['공제회는 2029년까지 대체투자 비중을 85.2%로 확대한다는 목표를 세웠다.', null],
    ['지난해 말 국민연금 대체투자 자산은 232조6000억원으로 전년보다 25조7000억원 증가했다.', { altAmount: 232.6 }],
    // 2026-10 실제 기사 문장(진단 로그) — 놓치던 문형과 걸러야 할 문형
    ['운용자산은 대체투자가 23조7093억원(70.1%)으로 가장 많고 주식 4조1515억원(12.27%), 단기자금 등 3조6547억원(10.8%), 채권 2조3104억원(6.8%) 순이다.', { altPct: 70.1, altAmount: 23.7093 }],
    ['투자자산 기준 대체투자 비중은 2022년 68.2%에서 2023년 60.2%, 2024년 53.2%, 지난해 51.0%로 3년 연속 뒷걸음질했다.', { altPct: 51.0 }],
    ['반면 주식, 채권, 대체투자 비중은 2년 전보다 각각 9.0%→7.8%, 21.4%→19.7%, 60.2%→51.0%로 축소됐다.', null],
    ['대신 대체투자는 64.1%까지 13%포인트 넘게 끌어올리고, 채권은 19.7%에서 21.8%로, 주식은 7.8%에서 9.7%로 높일 계획이다.', null],
    ['지난 5월 말 기준 공무원연금의 채권 보유액은 3조8727억원(22.5%), 주식은 5조6587억원(32.8%), 대체투자는 2조4054억(14.0%)으로 비중은 대략 2:3:1로 나타났다.', { altPct: 14.0, altAmount: 2.4054 }],
    ['주식이 2023년 말 수준(2조999억원)에 머물렀다면 5월 말 대체투자 비중은 20.2%가 아니라 28.7%로 추산된다.', null],
    ['2024년 발표한 2025~2029년 중장기 재무관리계획에서도 재무 악화 시 대응 방안으로 대체투자 비중을 30%에서 34%로, 해외투자 비중을 29.6%에서 36%로 늘리겠다고 밝힌 바 있다.', null],
    ['주식·채권·대체투자 등 사학연금의 유가증권 투자 가운데 대체투자 비중은 2016년 16.0%에서 지난해 25.5%까지 상승했다.', { altPct: 25.5 }],
    ['사학연금은 지난해 말 기준 국내채권, 대체투자, 해외주식, 국내주식, 해외채권 등 총 29조7000억원 규모의 기금을 운용하고 있다.', { aum: 29.7 }],
    ['□ 한편, 자산군별 운용수익률(시간가중수익률 기준)의 경우, 국내주식 90.9%, 해외주식 18.3%, 대체투자 7.8% 등의 순으로 나타났다.', null],
    ['노란우산공제회의 연간 자산배분 계획에 따르면 대체투자 비중은 2021년 23.5%, 2022년 24.8%, 2023년 26.9%까지 꾸준히 증가했다.', null],
    ['전년보다 채권·단기 비중을 줄이고 주식·대체투자 비중을 3~4% 확대해 위험자산의 비중을 높인 점이 눈에 띈다.', null],
    ['행정공제회는 대체투자와 주식, 채권을 아우른 포트폴리오를 운용하며 자산 규모를 20조원 이상으로 키워왔다.', null],
    ['9일 금융투자업계에 따르면 올해 9월 기준 공무원연금의 대체투자 운용 규모는 2조5666억원으로 집계됐다.', { altAmount: 2.5666 }],
    ['신협은 2024년 말 기준 866개 조합, 1700만명 조합원, 총 자산 152조원을 갖춘 서민금융의 중심 축으로 거듭났다.', null],
    // 2026-12-28 잘못 들어온 문장 — 노조 주장의 어림값, 상장 예상 기사
    ['대체투자 비중(약 80%)과 해외투자 비중(약 50%)이 높은 포트폴리오 특성상 금융 중심지인 서울을 떠나면 핵심 인력 유출로 이어져 결국 회원 자산 손실이 발생한다는 주장이다.', null],
    ['업계는 지주 전환과 함께 총자산 160조원에 달하는 대어급 IPO가 추진될 것으로 예상하고 있다.', null],
    // 2026-12-22 이데일리 — 줄임말 '건근공'과 이 두 문형을 놓치고 있었다
    ['건근공은 작년 말 기준 5조4631억원 규모 자산을 운용하고 있다.', { aum: 5.4631 }],
    ['자산군별로는 채권 비중이 50.8%로 가장 크고, 대체투자 32.2%, 주식 11.5%, 단기자산 5.5% 순이다.', { altPct: 32.2 }],
    ['경찰공제회의 AUM은 6조5000억원에 불과하지만 대체투자본부에서 총 12명이 근무 중이다.', { aum: 6.5 }],
  ];
  let ok = true;
  for (const [s, exp] of cases) {
    const got = extractFigures(s, 2026);
    const pass = exp === null ? !got || (!got.altPct && !got.aum && !got.altAmount) : Object.entries(exp).every(([k, v]) => got && Math.abs(got[k] - v) < 0.001);
    if (!pass) { ok = false; console.log('FAIL', JSON.stringify(got), '<=', s); }
  }
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { ok = false; console.log('FAIL', m, JSON.stringify(a), JSON.stringify(b)); } };
  eq(extractFigures('올해 9월 기준 공무원연금의 대체투자 운용 규모는 2조5666억원으로 집계됐다.', 2026).aum, undefined, '대체투자 운용 규모는 전체 운용자산이 아니다');
  eq([asOfOf('작년 총자산 33조8000억원·수익률 9.4%', 2026), asOfOf('군인공제회의 올해 상반기 말 기준 총자산은 24조9433억원을 기록했다.', 2026)], ['2025년 말', '2026년 6월 말'], 'asOf 상반기·작년');
  eq([monthOf('2026년 9월 말'), monthOf('2025년 말'), monthOf('', '2026-12-10')], [2026 * 12 + 9, 2025 * 12 + 12, 2026 * 12 + 10], 'monthOf');
  eq(npsMain('Tatal Fund (As of end-Sep 2026)\n1663.7KRW tn\nInvestment Income'), { y: 2026, m: 9, aum: 1663.7 }, '국민연금 홈페이지');
  eq(npsAlt('9월 말 기준 국민연금기금 자산 비중은 해외주식이 36.4%(604조8000억원)로 가장 컸다. 국내주식은 26.2%(435조2000억원), 국내채권 16.9%(280조4000억원), 대체투자 14.2%(237조원), 해외채권 5.8%(95조7000억원) 순이다.', 1663.7).altPct, 14.2, '국민연금 대체 비중');
  eq(npsAlt('대체투자 16.2%(247조6000억원)', 1663.7), null, '적립금과 맞지 않는 비중은 버린다');
  eq(kicOf('총운용자산(AUM)은 2320억달러(약 333조원)로, 역대 최대 규모였다. 전체 AUM에서 자산별 비중은 전통자산(주식·채권) 78.1%, 대체자산(사모주식·부동산·인프라·헤지펀드 등) 21.9%다.'), { usd: 2320, aum: 333, altPct: 21.9 }, 'KIC');
  const p0 = pickAum([{ aum: 12.7, asOf: '', pub: '2026-12-22', sourceUrl: 'a' }, { aum: 17.2, asOf: `${new Date().getFullYear()}년 1월 말`, pub: '2026-08-11', sourceUrl: 'b' }], 17.2);
  eq(p0 && p0.aum, 17.2, '기준일 있는 값 우선');
  const y0 = new Date().getFullYear() - 1;
  eq(newer({ asOf: '', pub: `${y0 + 1}-12-28` }, { aum: 1, asOf: `${y0}년 말`, pub: `${y0 + 1}-08-10` }), false, '기준일 없는 비중은 작년 말 값을 덮지 않는다');
  eq(pickPct([{ altPct: 80, asOf: '', pub: `${y0 + 1}-12-28` }, { altPct: 74.8, asOf: `${y0}년 말`, pub: `${y0 + 1}-08-10` }]).altPct, 74.8, '기준일 있는 비중 우선');
  const asof = [asOfOf('지난해 말 군인공제회', 2026), asOfOf('2025년 9월말 총자산', 2026), asOfOf('2024년 말 기준', 2026)];
  if (asof.join('|') !== '2025년 말|2025년 9월 말|2024년 말') { ok = false; console.log('asOf FAIL', asof); }
  const lo = extractFigures('투자자산 기준 대체투자 비중은 2022년 68.2%에서 2023년 60.2%, 2024년 53.2%, 지난해 51.0%로 3년 연속 뒷걸음질했다.', 2026);
  if (!lo || lo.asOf !== '2025년') { ok = false; console.log('localAsOf FAIL', lo); }
  const solo = figuresFromArticle('행정공제회, 대체투자 쏠림 점검', '운용자산은 대체투자가 23조7093억원(70.1%)으로 가장 많다.', ['행정공제회'], 2026);
  if (solo.length !== 1 || solo[0].altPct !== 70.1) { ok = false; console.log('solo FAIL', solo); }
  const cw = figuresFromArticle('부동산 대출 1000억 넣는 건근공', '건근공은 작년 말 기준 5조4631억원 규모 자산을 운용하고 있다. 자산군별로는 채권 비중이 50.8%로 가장 크고, 대체투자 32.2%, 주식 11.5%, 단기자산 5.5% 순이다.', ['건설근로자공제회', '건근공'], 2026);
  eq(cw.map((x) => [x.aum || x.altPct, x.asOf]), [[5.4631, '2025년 말'], [32.2, '2025년 말']], '건근공 기준 시점 이어받기');
  const mixed = figuresFromArticle('행정공제회·교직원공제회 대체투자 점검', '교직원공제회도 비슷하다. 운용자산은 대체투자가 23조7093억원(70.1%)으로 가장 많다.', ['행정공제회'], 2026);
  if (mixed.length !== 0) { ok = false; console.log('mixed FAIL', mixed); }
  const ante = figuresFromArticle('CIO 공백에 투자 멈춘 경찰공제회', '국민연금 출신 인사가 거론된다. 경찰공제회는 올해 배분안을 내놨다. 투자자산 기준 대체투자 비중은 2022년 68.2%에서 지난해 51.0%로 뒷걸음질했다.', ['경찰공제회'], 2026);
  if (ante.length !== 1 || ante[0].altPct !== 51) { ok = false; console.log('antecedent FAIL', ante); }
  const art = figuresFromArticle('교직원공제회, 해외 대체투자 확대', '공제회의 대체투자 비중은 62.1%다. 국민연금의 대체투자 비중은 16.2%다.', ['교직원공제회'], 2026);
  if (art.length !== 1 || art[0].altPct !== 62.1) { ok = false; console.log('article FAIL', art); }
  console.log(ok ? 'SELFTEST PASS' : 'SELFTEST FAIL');
  if (!ok) process.exit(1);
}

// 기준 시점 문자열 → 달 번호(비교용). 시점이 없으면 보도 두 달 전으로 본다
export function monthOf(asOf, pub = '') {
  const m = String(asOf || '').match(/(20\d{2})년(?:\s*(\d{1,2})월)?/); if (m) return +m[1] * 12 + (m[2] ? +m[2] : 12);
  const p = String(asOf || '').match(/(20\d{2})-(\d{2})/) || String(pub || '').match(/(20\d{2})-(\d{2})/);
  return p ? +p[1] * 12 + +p[2] - 2 : 0;
}
// ── 공시 확정 기관(국민연금·KIC) ─────────────────────────────
const EMON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export const NPS_URL = 'https://fund.nps.or.kr/eng/main.do';
// 국민연금 영문 홈페이지 첫 화면 "Total Fund (As of end-Sep 2026) 1663.7KRW tn"
export function npsMain(text) {
  const m = String(text).match(/T[oa]tal\s*Fund\s*\(As of end-([A-Za-z]{3})[a-z]*\.?\s*(20\d{2})\)\s*([\d,]+(?:\.\d+)?)\s*KRW\s*tn/i);
  return m && EMON[m[1].toLowerCase()] ? { y: +m[2], m: EMON[m[1].toLowerCase()], aum: num(m[3]) } : null;
}
// 보도의 '대체투자 14.2%(237조원)' — 공시 적립금으로 나눈 비중과 맞을 때만
export function npsAlt(text, aum) {
  for (const s of String(text).split(/(?<=다\.)\s+|\n+/)) for (const m of [...s.matchAll(/대체투자(?:가|는|은|\s*자산은?)?\s*(\d{1,2}(?:\.\d+)?)\s*%\s*\(\s*(?:약\s*)?(\d[\d,]*(?:\.\d+)?\s*조\s*(?:[\d,]+\s*억)?)\s*원?\s*\)/g)].map((x) => [x[1], x[2]])
    .concat([...s.matchAll(/대체투자(?:가|는|은|\s*자산은?)?\s*(\d[\d,]*(?:\.\d+)?\s*조\s*(?:[\d,]+\s*억)?)\s*원?\s*\(\s*(\d{1,2}(?:\.\d+)?)\s*%\s*\)/g)].map((x) => [x[2], x[1]]))) {
    const pct = Number(m[0]), amt = joOf(m[1]);
    if (amt && Math.abs(amt / aum * 100 - pct) <= 0.2) return { altPct: pct, altAmount: Math.round(amt * 10) / 10, s: s.trim().slice(0, 260) };
  }
  return null;
}
export function kicOf(text) {
  const t = String(text).replace(/\s+/g, ' ');
  const a = t.match(/(?:총\s?운용\s?자산|운용\s?자산|AUM)[^.]{0,60}?(\d[\d,]{3,})억\s?달러\s*\(\s*(?:한화\s*)?약?\s*(\d{3})조\s*(?:[\d,]+억)?\s*원?\s*\)/);
  const b = t.match(/대체\s?자산\s*(?:\([^)]{0,60}\))?\s*(?:은|이|비중은)?\s*(\d{1,2}(?:\.\d+)?)\s*%/);
  return a && b ? { usd: num(a[1]), aum: +a[2], altPct: Number(b[1]) } : null;
}
const stripTags = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
async function official(data, today, dry) {
  const { resolveGoogleNewsUrlAsync, fetchArticleText } = await import('./collect-news.mjs');
  const arts = async (q, ok) => {
    let L = []; try { L = (await search(q)).filter((x) => ok.test(x.title)); } catch (e) { console.warn(`검색 실패: ${e.message}`); }
    const out = [];
    for (const it of L.sort((a, b) => (Date.parse(b.pub) || 0) - (Date.parse(a.pub) || 0)).slice(0, 10)) {
      let url = it.link; try { url = await resolveGoogleNewsUrlAsync(it.link); } catch {}
      if (/news\.google\.com/.test(url)) continue;
      let text = ''; try { text = (await fetchArticleText(url, it.title)).text || ''; } catch {}
      if (text) out.push({ title: it.title, text, url, source: it.source, pub: Date.parse(it.pub) ? new Date(Date.parse(it.pub) + 9 * 3600e3).toISOString().slice(0, 10) : '' });
    }
    return out;
  };
  const putTrend = (inst, year, altPct, altAmount) => { inst.trend = (inst.trend || []).filter((t) => t.year !== year).concat({ year, altPct, altAmount }).sort((a, b) => a.year - b.year); };
  // 국민연금 — 적립금·기준월은 홈페이지, 대체투자 비중은 같은 기준월 보도
  const nps = data.institutions.find((x) => x.name === '국민연금');
  try {
    const r = await fetch(NPS_URL, { headers: { 'User-Agent': 'Mozilla/5.0 KBGIS-lp' }, signal: AbortSignal.timeout(20000) });
    const f = r.ok ? npsMain(stripTags(await r.text())) : null, cur = monthOf(nps.asOf);
    console.log(`국민연금(공시): ${f ? `${f.aum}조 (${f.y}년 ${f.m}월 말)` : `읽지 못함 HTTP ${r.status}`} · 현재 ${nps.aum}조 ${nps.asOf || ''}`);
    if (f && !dry) nps.checkedAt = today;
    if (f && f.y * 12 + f.m > cur && f.aum > 500 && f.aum < 4000) {
      let hit = null;
      for (const q of ['국민연금 적립금 대체투자 비중 "말 기준" 수익률', `국민연금 기금 ${f.m}월 말 적립금 조원 대체투자`]) {
        for (const a of await arts(q, /국민연금/)) { if (monthOf('', a.pub) + 2 <= f.y * 12 + f.m) continue; const x = npsAlt(a.text, f.aum); if (x) { hit = { ...x, ...a, text: '' }; break; } }
        if (hit) break;
      }
      console.log(`   대체투자: ${hit ? `${hit.altPct}% ${hit.altAmount}조 (${hit.source})  "${hit.s}"` : '같은 기준월 비중을 찾지 못해 기존 값 유지'}`);
      if (hit && !dry) {
        const asOf = `${f.y}년 ${f.m}월 말`;
        Object.assign(nps, { aum: f.aum, altPct: hit.altPct, altAmount: hit.altAmount, asOf, source: `국민연금 기금운용본부(${asOf})`, sourceUrl: NPS_URL, altUrl: hit.url,
          sourceNote: `${asOf} 기금 ${f.aum.toLocaleString('ko-KR')}조원(국민연금 홈페이지) · 대체투자 ${hit.altAmount}조원, ${hit.altPct}%(${hit.source} 보도). 대체투자 중 해외 ${nps.overseasAltPct}%는 2024년 말 기준.` });
        putTrend(nps, f.y, hit.altPct, hit.altAmount);
      }
    }
  } catch (e) { console.warn(`국민연금(공시) 확인 실패: ${e.message}`); }
  // KIC — 연 1회(연초) 실적 발표: 총운용자산(달러·원화)과 대체자산 비중이 함께 나온 기사
  const kic = data.institutions.find((x) => x.name === '한국투자공사');
  try {
    let hit = null; const L = await arts('한국투자공사 KIC 총운용자산 억달러 대체자산 비중 수익률', /한국투자공사|KIC/);
    for (const a of L) { const x = kicOf(a.text), y = +a.pub.slice(0, 4) - 1; if (x && /지난해|작년|\d{4}년/.test(a.text) && x.altPct > 10 && x.altPct < 45 && (!hit || y > hit.y)) hit = { ...x, y, source: a.source, url: a.url, pub: a.pub }; }
    console.log(`한국투자공사(연간): ${hit ? `${hit.usd}억 달러(${hit.aum}조) 대체 ${hit.altPct}% — ${hit.y}년 말, ${hit.source} ${hit.pub}` : '새 발표 없음'} · 현재 ${kic.aum}조 ${kic.asOf || ''}`);
    if (L.length && !dry) kic.checkedAt = today;
    if (hit && !dry && hit.y * 12 + 12 > monthOf(kic.asOf) && hit.pub.slice(5) < '07-01') {
      const alt = Math.round(hit.aum * hit.altPct / 100);
      Object.assign(kic, { aum: hit.aum, altPct: hit.altPct, altAmount: alt, asOf: `${hit.y}년 말`, source: `KIC ${hit.y}년 실적 발표(${hit.source} 보도)`, sourceUrl: hit.url,
        sourceNote: `${hit.y}년 말 운용자산 ${hit.usd.toLocaleString('ko-KR')}억 달러(약 ${hit.aum}조원), 대체자산 비중 ${hit.altPct}%(운용자산 × 비중으로 약 ${alt}조원). 전액 해외 운용.` });
      putTrend(kic, hit.y, hit.altPct, alt);
    }
  } catch (e) { console.warn(`KIC 확인 실패: ${e.message}`); }
}
// 운용자산 후보 → 기준 시점이 가장 최근인 것. 이전 값과 크게 다르면 다른 기사 한 건이 더 같은 값을 말할 때만
// 기준일이 적힌 값이 먼저 — '운용자산 12조7000억원 규모의 공무원연금'처럼 소개 문구에 붙은 수치는 몇 해 전 것일 때가 있다
const NOW_M = () => { const t = new Date(Date.now() + 9 * 3600e3); return t.getUTCFullYear() * 12 + t.getUTCMonth() + 1; };
const dated = (asOf) => /20\d{2}년/.test(String(asOf || ''));
export function newer(a, b) {                                      // a 가 b 를 대신할 만한가
  if (!b || !b.aum) return true;
  if (!dated(a.asOf) && dated(b.asOf) && NOW_M() - monthOf(b.asOf) <= 14) return false;
  return monthOf(a.asOf, a.pub) >= monthOf(b.asOf, b.pub);
}
const fresh = (x) => (dated(x.asOf) && NOW_M() - monthOf(x.asOf) <= 14 ? 1 : 0);
export function pickAum(list, prev) {
  const near = (a, b) => Math.abs(a - b) / Math.max(a, b) <= 0.05;
  return list.filter((x) => !prev || (x.aum / prev >= 0.6 && x.aum / prev <= 1.9) || list.some((y) => y.sourceUrl !== x.sourceUrl && near(x.aum, y.aum)))
    .sort((a, b) => fresh(b) - fresh(a) || monthOf(b.asOf, b.pub) - monthOf(a.asOf, a.pub) || (b.asOf ? 1 : 0) - (a.asOf ? 1 : 0) || b.pub.localeCompare(a.pub))[0] || null;
}

// 비중 후보도 기준일이 적힌 최근 값이 먼저, 그다음 기준 시점·보도일이 최근인 것
export function pickPct(list) {
  return [...list].sort((a, b) => fresh(b) - fresh(a) || monthOf(b.asOf, b.pub) - monthOf(a.asOf, a.pub) || b.pub.localeCompare(a.pub))[0] || null;
}

// 검색이 몰리면 구글이 429 를 준다 — 잠시 뒤 한 번 더. 연달아 막히면 더 기다리지 않고 넘어간다(2026-12: 기다리느라 실행이 20분 넘게 늘어짐)
let blocked = 0;
export async function newsFeed(url, headers) {
  let res = null;
  for (const wait of blocked >= 3 ? [0] : [0, 8000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (res.status !== 429 && res.status !== 503) break;
  }
  blocked = res.status === 429 || res.status === 503 ? blocked + 1 : 0;
  return res;
}
async function search(q) {
  const { parseFeed } = await import('./collect-news.mjs');
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:365d')}&hl=ko&gl=KR&ceid=KR:ko`;
  const res = await newsFeed(url, { 'User-Agent': 'Mozilla/5.0 KBGIS-lp' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFeed(await res.text());
}

let LP_BUDGET = null;
const HAIKU_SCHEMA = { type: 'object', additionalProperties: false, required: ['found', 'index', 'altPct', 'asOf'], properties: {
  found: { type: 'boolean' }, index: { type: 'integer' }, altPct: { type: 'number' }, asOf: { type: 'string' } } };
async function haikuPct(name, aliases, near) {
  if (!claudeReady()) return null;
  if (!LP_BUDGET) LP_BUDGET = await openBudget('lp');
  const prompt = `기관: ${name} (별칭: ${aliases.join(', ')})
아래는 이 기관을 다룬 기사에서 '대체'와 '%'가 함께 나온 문장들이다(번호. [기사일] 문장).
${near.map((x, i) => `${i}. [${x.pub}] ${x.s}`).join('\n')}

이 기관의 현재(또는 가장 최근 시점) 대체투자 비중이 사실로 적힌 문장이 있으면 found=true, 그 번호(index), 비중 숫자(altPct), 기준 시점(asOf, 예: "2025년 말", 문장에 없으면 "")을 답하라.
계획·목표·전망·가정("~했다면")·다른 기관의 수치·수익률·증감폭은 제외한다. 해당 문장이 없으면 found=false, index=-1, altPct=0, asOf="".`;
  const r = await ask(LP_BUDGET, { model: MODELS.lp, prompt, maxTokens: 200, thinking: { type: 'disabled' }, schema: HAIKU_SCHEMA });
  const o = r && r.json;
  if (!o || !o.found || !(o.index >= 0 && o.index < near.length)) return null;
  const x = near[o.index], v = Number(o.altPct);
  // 문장에 그 숫자가 그대로 있어야 하고(지어낸 값 방지), 계획·가정 문장이 아니어야 한다
  if (!(v >= 3 && v <= 95) || !new RegExp(`(^|[^\\d.])${String(v).replace('.', '\\.')}(\\.0)?\\s*%`).test(x.s) || /겠다|계획|목표|전망|예정|추산|예상|주장|라면|다면/.test(x.s)) return null;
  const asOf = /20\d{2}년/.test(o.asOf || '') ? o.asOf : asOfOf(x.s, x.pubYear);
  return { altPct: v, asOf, sentence: x.s, source: x.source, sourceUrl: x.sourceUrl, pub: x.pub, via: 'haiku' };
}

async function main() {
  if (process.argv.includes('--selftest')) return selftest();
  const dry = process.argv.includes('--dry');
  const { resolveGoogleNewsUrlAsync, fetchArticleText } = await import('./collect-news.mjs');
  const roster = JSON.parse(await readFile(new URL('../institutions.json', import.meta.url), 'utf8')).institutions;
  const path = new URL('../allocations.json', import.meta.url);
  const data = JSON.parse(await readFile(path, 'utf8'));
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  let changed = 0, aumChanged = 0, done = 0;
  data.aums = data.aums || {};
  const prof = JSON.parse(await readFile(new URL('../lp-profiles.json', import.meta.url), 'utf8')).profiles;
  await official(data, today, dry);
  for (const [name, aliases] of [...TARGETS, ...AUM_ONLY]) {
    let asked = 0; const items = [], aumOnly = AUM_ONLY.some(([n]) => n === name);
    for (const q of aumOnly ? [`${aliases[0]} ${/운용$/.test(name) ? '운용자산' : '총자산'} 조원`] : [`${aliases[0]} 대체투자 비중`, `${aliases[0]} 대체투자`, `${aliases[0]} 운용자산 조원`, `${aliases[0]} 총자산 조원`]) {
      try { items.push(...(await search(q))); asked++; } catch (e) { console.warn(`검색 실패 ${name}: ${e.message}`); }
    }
    const seen = new Set();
    const cands = items.filter((it) => aliases.some((x) => it.title.includes(x)) && /대체|자산|기금|운용|수익률/.test(it.title))
      .filter((it) => (seen.has(it.title) ? false : seen.add(it.title)))
      .sort((x, y) => (Date.parse(y.pub) || 0) - (Date.parse(x.pub) || 0)).slice(0, 10);
    let bestPct = null, opened = 0; const aumList = [], pctList = [];
    const near = [];                                   // 못 뽑았을 때 원인 확인용 — 대체·% 가 함께 나온 문장
    for (const it of cands) {
      const pubMs = Date.parse(it.pub) || 0, pubYear = pubMs ? new Date(pubMs).getFullYear() : null;
      let url = it.link;
      try { url = await resolveGoogleNewsUrlAsync(it.link); } catch {}
      let body = '';
      if (!/news\.google\.com/.test(url)) { try { body = (await fetchArticleText(url, it.title)).text || ''; } catch {} }
      if (body.length > 200) opened++;
      for (const x of `${it.title}. ${body}`.split(/(?<=다\.)\s+|\n+/)) if (/대체/.test(x) && /\d\s*%/.test(x) && near.length < 10) near.push({ s: x.trim().slice(0, 220), pubYear, source: it.source || '', sourceUrl: url, pub: pubMs ? new Date(pubMs).toISOString().slice(0, 10) : '' });
      for (const f of figuresFromArticle(it.title, body || it.desc || '', aliases, pubYear)) {
        const rec = { ...f, source: it.source || '', sourceUrl: url, pub: pubMs ? new Date(pubMs).toISOString().slice(0, 10) : '' };
        if (f.altPct != null) pctList.push(rec);
        if (f.aum != null) aumList.push(rec);
      }
    }
    bestPct = pickPct(pctList);
    const known = data.aums[name] || {}, cur = data.institutions.find((x) => x.name === name);
    const floor = (AUM_ONLY.find(([n]) => n === name) || [])[2] || 0;
    const bestAum = pickAum(aumList.filter((x) => x.aum >= floor), (cur && cur.aum) || known.aum || (prof[name] && prof[name].aum) || null);
    console.log(`${name}: 비중 ${bestPct ? `${bestPct.altPct}% (${bestPct.asOf || '보도 ' + bestPct.pub}, ${bestPct.source})` : '-'} · 운용자산 ${bestAum ? `${bestAum.aum.toFixed(1)}조 (${bestAum.asOf || '보도 ' + bestAum.pub}, ${bestAum.source})` : '-'}`);
    console.log(`   (후보 기사 ${cands.length}건 · 본문 확보 ${opened}건)`);
    if (bestPct) console.log(`   └ 비중: "${bestPct.sentence}"`);
    if (bestAum) console.log(`   └ 운용자산: "${bestAum.sentence}"`);
    // 규칙으로 못 뽑았으면 대체·%가 함께 나온 문장을 Claude Haiku 5.5 가 판독(문장 속 숫자와 일치할 때만 채택)
    if (!aumOnly && !bestPct && near.length) {
      bestPct = await haikuPct(name, aliases, near);
      if (bestPct) console.log(`   └ 비중(Haiku 판독): ${bestPct.altPct}% "${bestPct.sentence}"`);
    }
    if (dry && !bestPct) for (const x of near) console.log(`   · 미추출 후보: ${x.s}`);
    if (dry) { if (asked) done++; continue; }
    // 운용자산은 비중과 따로 적는다 — 비중 기사가 없어도 총자산 발표는 반영한다
    const old = known.aum ? known : cur && cur.aum && !cur.verified ? { aum: cur.aum, asOf: cur.aumAsOf } : null;
    if (bestAum && newer(bestAum, old)) {
      if (!known.aum || Math.abs(known.aum - bestAum.aum) > 0.05) aumChanged++;
      data.aums[name] = { aum: Math.round(bestAum.aum * 10) / 10, asOf: bestAum.asOf || `${bestAum.pub} 보도`, pub: bestAum.pub, source: bestAum.source, sourceUrl: bestAum.sourceUrl, s: bestAum.sentence.slice(0, 200) };
    }
    if (asked) done++;                                           // 검색이 막힌 기관은 확인일을 올리지 않는다
    if (asked) data.aums[name] = { ...(data.aums[name] || {}), checkedAt: today };
    const rec = data.aums[name];
    let inst = data.institutions.find((x) => x.name === name);
    if (inst && !inst.verified && rec && rec.aum && monthOf(rec.asOf, rec.pub) > monthOf(inst.aumAsOf) && newer(rec, { aum: inst.aum, asOf: inst.aumAsOf }) && !(inst.altAmount > rec.aum)) {
      inst.aum = rec.aum; inst.aumAsOf = rec.asOf;
      inst.sourceNote = `${String(inst.sourceNote || '').split(' · 운용자산:')[0]} · 운용자산: “${rec.s}”(${rec.source})`;
    }
    if (!bestPct) continue;
    if (inst && inst.verified) continue;                       // 공시 확정 수치는 기사로 덮지 않는다
    if (inst && inst.pub && inst.pub >= bestPct.pub) continue;  // 이미 같은/더 새 기사 반영
    if (inst && inst.altPct && !newer(bestPct, { aum: 1, asOf: inst.asOf, pub: inst.pub })) continue;   // 기준일 없는 어림값('약 80%')이 작년 말 확정치를 덮지 않게(2026-12-28 군인공제회)
    const group = (roster.find((r) => r.name === name) || {}).group || '';
    const next = {
      name, group, altPct: bestPct.altPct,
      altAmount: bestPct.altAmount != null ? Math.round(bestPct.altAmount * 10) / 10 : (bestAum && bestAum.aum ? null : null),
      // 다른 기사·시점의 운용자산이 대체투자 금액보다 작으면 서로 맞지 않으므로 운용자산은 비워 둔다
      aum: bestAum && !(bestPct.altAmount != null && bestPct.altAmount > bestAum.aum) ? Math.round(bestAum.aum * 10) / 10 : null,
      overseasAltPct: null, verified: false, basis: 'press',
      asOf: bestPct.asOf || `${bestPct.pub} 보도`, pub: bestPct.pub,
      aumAsOf: bestAum ? bestAum.asOf || `${bestAum.pub} 보도` : null,
      source: `${bestPct.source} 보도`, sourceUrl: bestPct.sourceUrl,
      sourceNote: `“${bestPct.sentence}”${bestAum && bestAum.sourceUrl !== bestPct.sourceUrl ? ` · 운용자산: “${bestAum.sentence}”(${bestAum.source})` : ''}`,
      checkedAt: today,
    };
    if (next.aum == null) next.aumAsOf = null;
    if (inst) Object.assign(inst, next); else data.institutions.push({ ...next, trend: [] });
    changed++;
  }
  const all = TARGETS.length + AUM_ONLY.length;
  console.log(`검색이 된 기관 ${done}/${all}`);
  if (dry) return;
  for (const x of data.institutions) if (x.basis === 'press' && (data.aums[x.name] || {}).checkedAt === today) x.checkedAt = today;
  if (done >= all / 2) data.checkedAt = today;
  if (data.institutions.some((x) => x.basis === 'press')) data.asOf = '공시 확정치 + 보도 기준(기관별 기준 시점 표기)';
  data.note = '국민연금·KIC는 기관 공시·실적 발표 수치, 그 밖의 기관은 최근 기사에 인용된 수치(보도 기준 — 기준 시점·근거 문장·출처 링크 함께 표시)입니다. 매주 월요일 자동으로 확인합니다.';
  data.institutions.sort((a, b) => (b.verified ? 1 : 0) - (a.verified ? 1 : 0) || b.altPct - a.altPct);
  await writeFile(path, JSON.stringify(data, null, 2) + '\n');
  console.log(`allocations.json: ${changed}개 기관 비중 갱신 · 운용자산 ${aumChanged}개 갱신`);
  if (LP_BUDGET) { await LP_BUDGET.save(); console.log(LP_BUDGET.summary()); }
}

if (process.argv[1] && process.argv[1].endsWith('lp-refresh.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
