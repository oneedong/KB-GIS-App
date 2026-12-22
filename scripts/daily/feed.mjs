// 데일리 스크리닝 메일의 1순위 소스 — 앱이 이미 모은 기사(news.json + bodies/)에서 대상 기관 기사만 추린다.
//   node scripts/daily/feed.mjs [--date YYYY-MM-DD] [--root <저장소 폴더>] [--out <파일.md>]
//   node scripts/daily/feed.mjs --show <기사 id> [<id> …]      기사 전문
//   node scripts/daily/feed.mjs --selftest
// 웹 검색은 색인이 하루 이상 늦어 당일 기사가 거의 안 나온다(2026-12-22 확인). 앱 기사는 3시간마다 구글 뉴스에서 받은 것이라 빠르다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// [표시 이름, 제목·리드 정규식, (선택) 제외 정규식] — 배치 순서는 예약 작업 프롬프트 §4 와 같다
export const MAJOR = [
  ['Oak Hill Advisors', /Oak Hill Advisors|\bOHA\b/, /Oak Hill Capital/], ['Apax Partners', /\bApax\b|에이팩스/], ['Jefferies', /Jefferies (?:Credit|Finance|Asset)|Leucadia/],
  ['BlackRock', /BlackRock|블랙록|\bHPS\b|Preqin|ElmTree/], ['Allianz Global Investors', /Allianz ?(?:GI|Global Investors)|알리안츠 ?(?:GI|글로벌)/],
  ['Neuberger Berman', /Neuberger|노이버거/], ['BC Partners', /BC Partners/], ['Wellington Management', /Wellington Management|웰링턴 ?매니지먼트/],
  ['DigitalBridge', /DigitalBridge|디지털브리지/], ['BBAM', /\bBBAM\b|Incline Aviation/], ['Partners Group', /(?<!Financial )Partners Group|파트너스그룹/],
  ['Global Infrastructure Partners', /Global Infrastructure Partners|\bGIP\b/], ['EQT AB', /\bEQT\b/, /EQT Corp|natural gas|Appalachia|Marcellus/i],
  ['PAG', /\bPAG\b/, /Penske/i], ['Carlyle', /Carlyle|칼라일/], ['Blackstone', /Blackstone|블랙스톤/], ['Crescent Capital', /Crescent Capital|크레센트 ?캐피/],
  ['Apollo', /Apollo(?! Hospital| Tyres?| Micro)|아폴로/], ['Ares Management', /\bAres\b|아레스/], ['I Squared Capital', /I Squared|\bISQ\b|아이스퀘어드/],
  ['Stonepeak', /Stonepeak|스톤피크/], ['CVC DIF', /\bCVC\b|\bDIF\b/, /corporate venture/i], ['TD Asset Management', /TD Asset Management|\bTDAM\b/],
];
export const GENERAL = [
  ['KKR', /\bKKR\b/], ['Brookfield', /Brookfield|브룩필드/], ['Bain Capital', /Bain Capital|베인캐피/], ['TPG', /\bTPG\b/], ['Advent International', /\bAdvent\b(?: International)?|어드벤트/],
  ['Permira', /Permira|퍼미라/], ['Warburg Pincus', /Warburg|워버그/], ['Vista Equity Partners', /Vista Equity/], ['Silver Lake', /Silver Lake|실버레이크/], ['Thoma Bravo', /Thoma Bravo/],
  ['General Atlantic', /General Atlantic|제너럴 ?애틀랜틱/], ['Hellman & Friedman', /Hellman ?(?:&|and) ?Friedman/], ['Cinven', /Cinven/], ['CD&R', /\bCD&R\b|Clayton,? Dubilier/],
  ['Clearlake Capital', /Clearlake/], ['Francisco Partners', /Francisco Partners/], ['Insight Partners', /Insight Partners/], ['Platinum Equity', /Platinum Equity/],
  ['Oaktree', /Oaktree|오크트리/], ['Sixth Street', /Sixth Street/], ['Blue Owl', /Blue Owl|블루아울/], ['Golub Capital', /Golub/], ['ICG', /\bICG\b|Intermediate Capital/], ['Tikehau Capital', /Tikehau|티케하우/],
  ['PIMCO', /PIMCO|핌코/i], ['PGIM', /PGIM/], ['Fortress', /Fortress Investment|\bFortress\b|포트리스/], ['Cerberus', /Cerberus|서버러스/], ['Centerbridge', /Centerbridge/], ['Lone Star', /Lone Star Funds|론스타/],
  ['Angelo Gordon', /Angelo Gordon/], ['Davidson Kempner', /Davidson Kempner/], ['L Catterton', /L Catterton|엘캐터톤/], ['Vontobel', /Vontobel|본토벨|폰토벨/], ['TwentyFour AM', /TwentyFour|트웬티포/],
  ['Macquarie AM', /Macquarie|맥쿼리/], ['Actis', /\bActis\b/], ['Starwood Capital', /Starwood|스타우드/], ['Hines', /\bHines\b|하인즈/], ['Greystar', /Greystar|그레이스타/], ['PATRIZIA', /PATRIZIA|파트리치아/i],
  ['Nuveen', /Nuveen|누빈/], ['Ardian', /Ardian|아디안/], ['Hamilton Lane', /Hamilton Lane|해밀턴레인/], ['StepStone', /StepStone|스텝스톤/], ['Coller Capital', /Coller\b|콜러/], ['Lexington Partners', /Lexington Partners/],
  ['Pantheon', /Pantheon|판테온/], ['Bridgepoint', /Bridgepoint|브릿지포인트/], ['MBK파트너스', /\bMBK\b/], ['힐하우스', /Hillhouse|힐하우스/], ['어피니티', /Affinity Equity|어피니티|어피너티/],
];
const LP_TYPES = new Set(['연기금', '공제회', '중앙회', '보험사', '은행', '증권사', '자산운용사']);
const CORE_LP = [['국민연금', /국민연금|\bNPS\b/], ['한국투자공사', /한국투자공사|\bKIC\b/], ['공무원연금', /공무원연금/], ['사학연금', /사학연금|사립학교교직원연금/], ['우정사업본부', /우정사업본부|우체국(?:보험|예금)/],
  ['교직원공제회', /교직원공제회/], ['행정공제회', /행정공제회/], ['군인공제회', /군인공제회/], ['과학기술인공제회', /과학기술인공제회|과기공/], ['새마을금고중앙회', /새마을금고/]];
// 메일에 실을 만한 국내 기사(해외·대체투자·출자·운용 인사) — 나머지는 제목만 보여 준다
const LP_KEEP = /해외|글로벌|[美英獨佛濠日]|미국|유럽|영국|독일|호주|일본|펀드|\bfund\b|오피스|데이터센터|물류센터|대체투자|사모|PEF|블라인드|인프라|부동산|출자|위탁운용|\bGP\b|크레[딧디]|세컨더리|공동투자|약정|\bCIO\b|(?:본부장|단장|부문장|이사장|팀장|실장).{0,12}(?:선임|임명|내정|영입|공모)|(?:선임|임명|내정|영입|공모).{0,12}(?:본부장|단장|부문장|이사장|팀장|실장)|해지|손실|환매/i;
const LP_SKIP = /지방\s*이전|부산\s*이전|전북\s*이전|노조|봉사|브랜드평판|주식\s*리밸런싱/;
const RULE_KR = /(?:금융위|금감원|금융당국|공정위|국회|정부).{0,30}(?:사모펀드|PEF|대체투자|사모대출|퇴직연금|자본시장법)|(?:사모펀드|PEF|대체투자|사모대출|퇴직연금|자본시장법).{0,30}(?:규제|개정|개편|감독|검사|제재|금융위|금감원|당국)/;

// 국내 LP 보강용 지면 — 파이낸셜뉴스 001·002 는 분야 구분 없는 최신기사 15건이라 기관 소식이 실리는 면으로 바꿨다. 이데일리는 프롬프트의 /news/Section/finance 가 오류로 첫 화면에 돌아가 현재 주소로 바꿨다(2026-12-22)
const PRESS = [['파이낸셜뉴스 fn마켓워치(기관 출자·딜)', 'https://www.fnnews.com/series/4687'], ['파이낸셜뉴스 금융·증권', 'https://www.fnnews.com/section/002001002002'], ['인베스트조선', 'https://www.investchosun.com/'], ['이데일리 경제·금융', 'https://www.edaily.co.kr/article/finance']];

const DAY = 864e5, KST = 9 * 36e5;
const kst = (ms) => { const s = new Date(ms + KST).toISOString(); return `${+s.slice(5, 7)}/${+s.slice(8, 10)} ${s.slice(11, 16)}`; };
// 직전 영업일 07:00 ~ 오늘 07:00 KST(토·일은 건너뛴다. 월요일은 금요일 07:00 부터), LP 는 5영업일
export function windows(date) {
  const end = Date.parse(`${date}T07:00:00+09:00`);
  const back = (n) => { let t = end; while (n > 0) { t -= DAY; const d = new Date(t + KST).getUTCDay(); if (d !== 0 && d !== 6) n--; } return t; };
  return { end, gp: back(1), lp: back(5), week: end - 7 * DAY };
}
const textOf = (a) => `${a.ko || ''}\n${a.tko || ''}`;
const hit = ([, re, no], s) => re.test(s) && !(no && no.test(s));
// 제목에 나온 기관을 우선하고, 제목에 없을 때만 리드 첫 400자에서 찾는다(그 경우 '본문 언급'으로 표시)
export function firmsOf(a, list) {
  const t = textOf(a), inTitle = list.filter((f) => hit(f, t)).map((f) => f[0]);
  if (inTitle.length) return { names: inTitle, where: 'title' };
  const lead = (a.body || '').slice(0, 400), inLead = list.filter((f) => hit(f, lead)).map((f) => f[0]);
  return inLead.length ? { names: inLead, where: 'lead' } : null;
}
const isDomesticLp = (a) => LP_TYPES.has(a.instType);
// 같은 소식 묶기 — 제목 글자쌍(bigram)이 절반 넘게 겹치면 같은 소식으로 본다. 대표는 전문이 있고 본문이 긴 기사.
const grams = (s) => { const t = String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''), g = new Set(); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); return g; };
export function cluster(rows) {
  const out = [];
  for (const r of rows.map((x) => ({ ...x, g: grams(x.a.tko || x.a.ko) })).sort((x, y) => (y.a.b ? 1e6 : 0) + (y.a.body || '').length - (x.a.b ? 1e6 : 0) - (x.a.body || '').length)) {
    const c = out.find((o) => { let n = 0; for (const k of r.g) if (o.g.has(k)) n++; return n / Math.max(1, Math.min(r.g.size, o.g.size)) >= 0.5; });
    if (c) c.more.push(r.a); else out.push({ ...r, more: [] });
  }
  return out.sort((x, y) => (x.a.ts < y.a.ts ? 1 : -1));
}
export function pickFeed(news, date) {
  const w = windows(date), all = [...MAJOR, ...GENERAL], inWin = new Map(), week = new Map(), lp = [], rule = [];
  for (const a of news) {
    const t = Date.parse(a.ts);
    if (!(t <= w.end + 36e5) || t < Math.min(w.week, w.lp)) continue;      // 실행이 07:00 보다 조금 늦어도 방금 들어온 기사를 쓴다
    if (isDomesticLp(a) && t >= w.lp) lp.push(a);
    else if (t >= w.lp && RULE_KR.test(a.ko || '')) rule.push(a);
    const f = firmsOf(a, all);
    if (!f) continue;
    const to = t >= w.gp ? inWin : t >= w.week ? week : null;
    if (to) for (const n of f.where === 'title' ? f.names : f.names.slice(0, 1)) (to.get(n) || to.set(n, []).get(n)).push({ a, where: f.where });
  }
  const seen = (n) => (inWin.get(n) || []).length + (week.get(n) || []).length;
  return { w, inWin, week, lp, rule, none: { major: MAJOR.map((f) => f[0]).filter((n) => !seen(n)), general: GENERAL.map((f) => f[0]).filter((n) => !seen(n)),
    core: CORE_LP.filter(([, re]) => !lp.some((a) => re.test(a.ko || '') && LP_KEEP.test(a.ko || ''))).map((c) => c[0]) } };
}
const oneLine = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const row = ({ a, where, more = [] }, lead) => `- [${a.id}] ${kst(Date.parse(a.ts))} · ${a.source} · ${a.tko || a.ko}${a.tko && lead ? ` / ${a.ko}` : ''}${where === 'lead' ? ' (본문 언급)' : ''}${a.b ? '' : ' (전문 없음)'}`
  + (more.length ? ` · 같은 소식 ${more.length}건 더: ${more.slice(0, 4).map((x) => `${x.source}[${x.id}]`).join(', ')}` : '')
  + (lead ? `${a.body ? `\n  ${oneLine(a.body, lead)}` : ''}\n  ${a.url}` : '');
export function report(r, date) {
  const L = [`# 앱 수집 기사 — ${date}`, `GP 구간 ${kst(r.w.gp)} ~ ${kst(r.w.end)} KST · 한국 LP ${kst(r.w.lp)} 이후 · 워치 ${kst(r.w.week)} 이후`, '전문은 `--show <id>`. 주소가 없는 줄(제목만)도 `--show` 가 주소를 보여 준다.', ''];
  const block = (title, list, map, lead, max = 99) => {
    L.push(`## ${title}`);
    const done = new Set();
    for (const [n] of list) {
      const cs = cluster((map.get(n) || []).filter((x) => !done.has(x.a.id) && (lead || x.where === 'title')));
      if (!cs.length) continue;
      L.push(`### ${n}${cs.length > max ? ` (${cs.length}건 중 ${max})` : ''}`);
      for (const c of cs.slice(0, max)) { for (const x of [c.a, ...c.more]) done.add(x.id); L.push(row(c, lead)); }
    }
    if (!done.size) L.push('(없음)');
    L.push('');
  };
  block('GP 구간내 — 주요', MAJOR, r.inWin, 260); block('GP 구간내 — 일반', GENERAL, r.inWin, 260);
  const keep = (a) => LP_KEEP.test(a.ko || '') && !LP_SKIP.test(a.ko || ''), by = (xs) => cluster(xs.map((a) => ({ a, where: '' })));
  const insts = [...new Set(r.lp.map((a) => a.inst))].sort((x, y) => x.localeCompare(y, 'ko'));
  L.push('## 한국 LP·금융기관 (5영업일)');
  for (const n of insts) { const cs = by(r.lp.filter((a) => a.inst === n && keep(a))); if (cs.length) L.push(`### ${n}`, ...cs.map((c) => row(c, 200))); }
  L.push('', '## 국내 규제 (5영업일)', ...(r.rule.length ? by(r.rule).map((c) => row(c, 160)) : ['(없음)']));
  L.push('', '## 한국 LP — 제목만(해외·대체투자 신호 없음)', ...insts.flatMap((n) => by(r.lp.filter((a) => a.inst === n && !keep(a))).slice(0, 5).map((c) => row(c, 0))), '');
  block('워치 후보(7일, 구간 이전, 제목만) — 주요', MAJOR, r.week, 0, 6); block('워치 후보(7일, 구간 이전, 제목만) — 일반', GENERAL, r.week, 0, 3);
  L.push('## 앱에 기사가 없는 대상 → 웹 검색으로 확인', `- 주요 GP(7일): ${r.none.major.join(', ') || '없음'}`, `- 일반 GP(7일): ${r.none.general.join(', ') || '없음'}`, `- 핵심 LP(5영업일, 투자·인사 기사 기준): ${r.none.core.join(', ') || '없음'}`,
    '', '## 언론사 지면 직접 확인(이 환경에서 접속 허용됨, 2026-12-22)', ...PRESS.map(([n, u]) => `- ${n} ${u}`));
  return L.join('\n') + '\n';
}

function selftest() {
  const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
  const mon = windows('2026-12-21'), tue = windows('2026-12-22'), sun = windows('2026-12-20');
  ok(kst(mon.gp) === '12/18 07:00' && kst(tue.gp) === '12/21 07:00' && kst(sun.gp) === '12/18 07:00', '직전 영업일');
  ok(kst(tue.lp) === '12/15 07:00' && kst(mon.lp) === '12/14 07:00', 'LP 5영업일');
  const A = (o) => ({ id: 'x', ts: '2026-12-21T05:00:00Z', source: 's', url: 'https://e.x/1', instType: '해외 GP', ...o });
  ok(firmsOf(A({ ko: 'EQT Corp to buy natural gas assets' }), MAJOR) === null, 'EQT 가스사 제외');
  ok(firmsOf(A({ ko: 'PAG: Penske Automotive raises dividend' }), MAJOR) === null, 'Penske 제외');
  ok(firmsOf(A({ ko: 'EQT closes fund', body: 'KKR' }), [...MAJOR, ...GENERAL]).names.join() === 'EQT AB', '제목 우선');
  ok(firmsOf(A({ ko: 'Deal closes', body: 'Backed by Permira' }), GENERAL).where === 'lead', '본문 언급');
  const r = pickFeed([A({ id: '1', ko: 'KKR buys X' }), A({ id: '2', ko: 'KKR old', ts: '2026-12-18T05:00:00Z' }), A({ id: '3', ko: 'KKR older', ts: '2026-12-10T05:00:00Z' }),
    A({ id: '4', ko: '국민연금 출자', instType: '연기금', inst: '국민연금', ts: '2026-12-15T05:00:00Z' }), A({ id: '5', ko: '금융위, 사모펀드 규제 개편', instType: '기타' })], '2026-12-22');
  ok(r.inWin.get('KKR').length === 1 && r.week.get('KKR').length === 1 && r.lp.length === 1 && r.rule.length === 1, '구간 나누기');
  ok(!r.none.general.includes('KKR') && r.none.major.includes('BBAM') && !r.none.core.includes('국민연금') && r.none.core.includes('군인공제회'), '빈 대상');
  ok(!firmsOf(A({ ko: 'Financial Partners Group arranges aircraft lease' }), MAJOR), '일본 FPG 제외');
  const c = cluster([{ a: A({ id: 'a', ko: '교보증권, 기관전용 사모펀드 GP 등록' }) }, { a: A({ id: 'b', ko: '교보증권, 기관전용 사모펀드 GP 등록…IB 다변화', b: 1 }) }, { a: A({ id: 'c', ko: 'KIC, 뉴욕 포럼 개최' }) }]);
  ok(c.length === 2 && c.some((x) => x.a.id === 'b' && x.more.length === 1), '같은 소식 묶기');
  ok(/워치 후보/.test(report(r, '2026-12-22')), '보고서');
  console.log('feed selftest: ok');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
  const root = (arg('--root') || fileURLToPath(new URL('../..', import.meta.url))).replace(/\/?$/, '/');
  if (process.argv.includes('--selftest')) selftest();
  else {
    const news = JSON.parse(readFileSync(root + 'news.json', 'utf8'));
    if (process.argv.includes('--show')) {
      for (const id of process.argv.slice(process.argv.indexOf('--show') + 1).filter((x) => /^[a-z0-9]+$/i.test(x))) {
        const a = news.find((x) => x.id === id), f = `${root}bodies/${id}.json`;
        if (!a) { console.log(`[${id}] 목록에 없음\n`); continue; }
        console.log(`[${id}] ${kst(Date.parse(a.ts))} · ${a.source} · ${a.ko}\n${a.url}\n${existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).body : a.body || '(본문 없음)'}\n`);
      }
    } else {
      const date = arg('--date') || new Date(Date.now() + KST).toISOString().slice(0, 10);
      const r = pickFeed(news, date), md = report(r, date), n = (m) => new Set([...m.values()].flat().map((x) => x.a.id)).size;
      if (arg('--out')) writeFileSync(arg('--out'), md); else process.stdout.write(md);
      const last = news.map((a) => a.ts).sort().pop();
      console.error(`최신 기사 ${kst(Date.parse(last))} KST · GP 구간내 ${n(r.inWin)}건 · 워치 후보 ${n(r.week)}건 · 한국 LP ${r.lp.length}건 · 앱에 없는 대상 주요 ${r.none.major.length} · 일반 ${r.none.general.length} · 핵심 LP ${r.none.core.length}`);
    }
  }
}
