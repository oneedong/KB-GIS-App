#!/usr/bin/env node
/*
 * 펀드 이름 표기 "[운용사] 펀드명" — 사용자 요청(2026-12-21): 주간 시장현황 본문에서 펀드명 앞에 항상 [GP 운용사명].
 *   fundLabel('I Squared', 'I Squared Capital Global Infrastructure Fund IV') → '[I Squared] Global Infrastructure Fund IV'
 *   (펀드명이 운용사명으로 시작하면 대괄호 뒤에서는 운용사명·회사 꼬리말을 뗀다. 떼고 나서 번호만 남으면 원래 이름 그대로)
 *   gpTagText(문장, 펀드 기록[]) — 그 주 펀드 기록(gp·fund)에 있는 펀드가 문장에 나오면 '[운용사] 펀드명' 으로 맞춘다.
 *   LLM 이 이미 붙인 '[X] X …' 중복도 정리한다.
 *   node scripts/fund-label.mjs --selftest
 * 앱(src/weekly.tsx)은 보고서의 label 값을 그대로 쓴다(없으면 같은 규칙의 짧은 판).
 */
const SUFFIX = new Set(['capital', 'partners', 'management', 'advisors', 'advisers', 'group', 'investments', 'investment', 'holdings', 'llc', 'lp', 'l.p', '&', 'company', 'co', 'inc', 'ltd', 'limited', 'investors', 'am']);
const NUMERAL = /^(?:[ivxlc]+(?:-[a-d])?|\d+(?:호)?|\(?[a-z]{2,6}\s?[ivx0-9]*\)?)$/i;
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ');
const low = (w) => w.toLowerCase().replace(/[.,]/g, '');
const isNum = (t) => /^(?:[ivxlc]+(?:-[a-d])?|\d+호?)$/i.test(t);
// 번호·회사 꼬리말이 아닌 낱말이 하나라도 있나(예: 'Fund VII' 는 있음, 'III'·'Partners III' 는 없음)
const meaningful = (rest) => rest.split(' ').some((t) => /[A-Za-z가-힣]/.test(t) && !isNum(t) && !SUFFIX.has(low(t)));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function fundCore(gp, fund) {
  const g = norm(gp);
  const f = norm(fund).replace(/,?\s*L\.?P\.?$/i, '').trim();
  if (!f || f.toLowerCase() === g.toLowerCase()) return '';
  // 운용사명(또는 꼬리말을 뗀 짧은 이름: 'Perceptive Advisors' → 'Perceptive')으로 시작하면 그 뒤만
  for (const a of g ? aliases(g) : []) {
    if (!f.toLowerCase().startsWith(a.toLowerCase() + ' ')) continue;
    const rest = f.slice(a.length).trim();
    let r2 = rest;
    for (;;) { const i = r2.indexOf(' '); if (i < 0) break; const w = r2.slice(0, i); if (!SUFFIX.has(low(w))) break; r2 = r2.slice(i + 1); }
    if (meaningful(r2)) return r2;
    if (meaningful(rest)) return rest;
  }
  return f;
}
export function fundLabel(gp, fund) {
  const g = norm(gp), c = fundCore(g, fund);
  return c ? (g ? `[${g}] ${c}` : c) : g;
}
// 운용사 이름의 짧은 꼴(꼬리말 뗀 것): 'J.F. Lehman & Company' → 'J.F. Lehman'
function aliases(gp) {
  const g = norm(gp), out = new Set([g]);
  const ws = g.split(' ');
  while (ws.length > 1 && SUFFIX.has(low(ws[ws.length - 1]))) { ws.pop(); out.add(ws.join(' ')); }
  return [...out].filter((a) => a.length >= 3).sort((a, b) => b.length - a.length);
}
const flex = (s) => esc(s).replace(/\\?\s+/g, '\\s+');
// gps = 그 주에 나온 운용사 이름들 — '운용사 + 영문 이름 + Fund/Trust/BDC/ELTIF(+번호)' 꼴이면 펀드 기록에 없어도 붙인다
//   'Pantheon Global Infrastructure Fund V' → '[Pantheon] Global Infrastructure Fund V'
export function gpTagText(text, recs, gps) {
  let t = String(text || '');
  if (!t) return t;
  const seen = new Set();
  for (const r of recs || []) {
    const g = norm(r.gp), f = norm(r.fund).replace(/,?\s*L\.?P\.?$/i, '').trim(), c = fundCore(g, r.fund);
    if (!g || !c || seen.has(g + '|' + c)) continue;
    seen.add(g + '|' + c);
    const al = aliases(g).map(flex).join('|');
    const names = [f];
    // 운용사명을 뗀 이름은 낱말이 둘 이상(번호 빼고)일 때만 따로 찾는다 — 'Fund IV' 같은 이름은 운용사가 바로 앞에 있을 때만
    const distinct = c.split(' ').filter((w) => !isNum(w)).length >= 2;
    if (c !== f && distinct) names.push(c);
    const nameRe = names.map(flex).join('|');
    const parts = [`(?:(?:${al})\\s+(?:${flex(c)}))`, `(?:${nameRe})`];
    const re = new RegExp(`(?<![A-Za-z0-9])(?<!\\]\\s?)(?:${parts.join('|')})(?![A-Za-z0-9])`, 'gi');
    t = t.replace(re, `[${g}] ${c}`);
  }
  const K = [...new Set((gps || []).flatMap((x) => String(x || '').split(/[·,/]|\s+and\s+/)).map(norm).filter((x) => /^[A-Za-z]/.test(x) && x.length >= 3))].sort((a, b) => b.length - a.length);
  if (K.length) {
    const kre = new RegExp(`(?<![A-Za-z0-9\\[])(?<!\\]\\s?)(${K.map(flex).join('|')})\\s+((?:[A-Z][A-Za-z0-9&'’.-]*\\s+){1,6}?(?:Fund|Trust|BDC|ELTIF)(?:\\s+(?:[IVXL]+|\\d{1,2})(?![A-Za-z0-9]))?)(?![A-Za-z])`, 'g');
    t = t.replace(kre, (m, g, name) => `[${g}] ${name}`);
  }
  // '[X] X …' 중복 정리(LLM 이 운용사명이 든 펀드명 앞에 괄호를 붙인 경우)
  t = t.replace(/\[([^\]\n]{2,60})\]\s+([^\s][^\n]*)/g, (m, g, rest) => {
    if (!rest.toLowerCase().startsWith(g.toLowerCase() + ' ')) return m;
    const after = rest.slice(g.length + 1);
    const next = after.split(/[\s,.(]/).slice(0, 3).join(' ');
    return meaningful(next) ? `[${g}] ${after}` : m;
  });
  return t;
}

function selftest() {
  const cases = [
    [['I Squared', 'I Squared Capital Global Infrastructure Fund IV'], '[I Squared] Global Infrastructure Fund IV'],
    [['J.F. Lehman & Company', 'J.F. Lehman & Company Fund VII'], '[J.F. Lehman & Company] Fund VII'],
    [['Godspeed Capital', 'Godspeed Capital Management Fund IV'], '[Godspeed Capital] Fund IV'],
    [['American Industrial Partners', 'American Industrial Partners Capital Fund IX, L.P'], '[American Industrial Partners] Fund IX'],
    [['Alcazar Energy', 'Alcazar Energy Partners III'], '[Alcazar Energy] Alcazar Energy Partners III'],
    [['Urban Partners', 'NSF VI'], '[Urban Partners] NSF VI'],
    [['Third Harbor Partners', ''], 'Third Harbor Partners'],
    [['Synergy Capital', 'Synergy Capital Private Credit 3호 펀드'], '[Synergy Capital] Private Credit 3호 펀드'],
    [['산은인프라자산운용', 'RE100 생산적금융 펀드'], '[산은인프라자산운용] RE100 생산적금융 펀드'],
    [['Nuveen', 'Nuveen CLO Issuance Fund III'], '[Nuveen] CLO Issuance Fund III'],
    [['Perceptive Advisors', 'Perceptive Credit Opportunities Fund V'], '[Perceptive Advisors] Credit Opportunities Fund V'],
    [['Focus Healthcare Partners', 'Focus Senior Housing Fund III LP'], '[Focus Healthcare Partners] Focus Senior Housing Fund III'],
  ];
  let ok = true;
  for (const [[g, f], want] of cases) { const got = fundLabel(g, f); if (got !== want) { ok = false; console.log('label FAIL', g, '|', f, '→', got, '≠', want); } }
  const recs = [{ gp: 'Urban Partners', fund: 'NSF VI' }, { gp: 'J.F. Lehman & Company', fund: 'J.F. Lehman & Company Fund VII' },
    { gp: 'Nuveen', fund: 'Nuveen CLO Issuance Fund III' }, { gp: 'I Squared', fund: 'I Squared Capital Global Infrastructure Fund IV' }];
  const tcases = [
    ['Urban Partners NSF VI가 €4 bil로 클로징함.', '[Urban Partners] NSF VI가 €4 bil로 클로징함.'],
    ['대형 클로징은 J.F. Lehman Fund VII $4 bil 등.', '대형 클로징은 [J.F. Lehman & Company] Fund VII $4 bil 등.'],
    ['Nuveen CLO Issuance Fund III $541 mil', '[Nuveen] CLO Issuance Fund III $541 mil'],
    ['[Nuveen] CLO Issuance Fund III 은 그대로', '[Nuveen] CLO Issuance Fund III 은 그대로'],
    ['Global Infrastructure Fund IV (GIF IV)', '[I Squared] Global Infrastructure Fund IV (GIF IV)'],
    ['다른 운용사 Fund VII 는 그대로', '다른 운용사 Fund VII 는 그대로'],
    ['[Pantheon] Pantheon Global Infrastructure Fund V를 마감', '[Pantheon] Global Infrastructure Fund V를 마감'],
  ];
  for (const [inp, want] of tcases) { const got = gpTagText(inp, recs); if (got !== want) { ok = false; console.log('text FAIL', JSON.stringify(inp), '→', JSON.stringify(got)); } }
  const K = ['Pantheon', 'Blackstone', 'PGIM·Partners Group', 'Hines', 'Stonepeak', 'Apollo'];
  const kcases = [
    ['Pantheon Global Infrastructure Fund V를 $10.1 bil로 마감함.', '[Pantheon] Global Infrastructure Fund V를 $10.1 bil로 마감함.'],
    ['Blackstone Digital Infrastructure Trust는 인수하기로 함.', '[Blackstone] Digital Infrastructure Trust는 인수하기로 함.'],
    ['Hines European Core Fund의 첫 그린본드', '[Hines] European Core Fund의 첫 그린본드'],
    ['Blackstone Private Credit Fund와 Apollo Debt Solutions BDC 지분', '[Blackstone] Private Credit Fund와 [Apollo] Debt Solutions BDC 지분'],
    ['Stonepeak Bernhard Capital Partners와 함께 Cleco 인수', 'Stonepeak Bernhard Capital Partners와 함께 Cleco 인수'],
    ['Blackstone이 펀드를 모집함. Blackstone Fund 조성', 'Blackstone이 펀드를 모집함. Blackstone Fund 조성'],
    ['[Pantheon] Global Infrastructure Fund V', '[Pantheon] Global Infrastructure Fund V'],
  ];
  for (const [inp, want] of kcases) { const got = gpTagText(inp, [], K); if (got !== want) { ok = false; console.log('gp FAIL', JSON.stringify(inp), '→', JSON.stringify(got)); } }
  console.log(ok ? 'SELFTEST PASS' : 'SELFTEST FAIL');
  if (!ok) process.exit(1);
}
if (process.argv[1] && process.argv[1].endsWith('fund-label.mjs') && process.argv.includes('--selftest')) selftest();
