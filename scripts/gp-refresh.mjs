#!/usr/bin/env node
/*
 * KB GIS — 해외 GP 기준 정보 주간 최신화 (gp-profiles.json)
 *
 * 왜 필요한가(2026-12 점검): gp-profiles.json 을 고치는 자동 작업이 없어 72곳의 AUM 이 '2025 공시(약)'에 멈춰 있었다.
 *
 * 1) 운용자산(AUM) — 운용사가 보도자료 끝에 붙이는 회사 소개("As of September 30, 2026, … $479 billion of AUM")와
 *    기사 문장에서 뽑는다. 읽는 순서: 수집기가 모아 둔 본문(bodies/) → 회사 소개 페이지 → 구글 뉴스 검색.
 *    · 수치가 회사 전체 AUM 일 때만(부문·펀드·수수료 기준 AUM 제외), 서로 다른 매체 2곳 이상이 같은 값을 쓰거나
 *      회사 공식 문장(기준일이 적힌 문장·회사 사이트)일 때만 받는다. 여러 값이 있으면 Claude Haiku 가 고르되 문장 속 숫자와 같아야 한다.
 *    · 찾지 못하면 예전 값과 예전 기준 시점을 그대로 둔다. 값·기준 시점·매체·링크·근거 문장을 함께 저장한다.
 * 2) 최근 결성 펀드 — fundraising.json 에서 두 건 이상 보도된 최종 클로징만.
 *
 *   node scripts/gp-refresh.mjs             # 갱신
 *   node scripts/gp-refresh.mjs --dry       # 찾은 값만 출력
 *   node scripts/gp-refresh.mjs --offline   # 모아 둔 기사 본문만 사용(네트워크 없음)
 *   node scripts/gp-refresh.mjs --only=KKR,EQT
 *   node scripts/gp-refresh.mjs --selftest
 */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { openBudget, ask, claudeReady, MODELS } from './claude.mjs';

const ROOT = new URL('../', import.meta.url);
const readJson = async (f, d) => { try { return JSON.parse(await readFile(new URL(f, ROOT), 'utf8')); } catch { return d; } };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// 이름(프로필 키) → 기사 속 표기. sub: 이름 바로 뒤에 오면 회사 전체가 아닌 부문·상장 펀드, label: 표기 앞말, skip: AUM 이 없는 자문사 등
const G = (al, o = {}) => ({ al, ...o });
export const GPS = {
  Blackstone: G('Blackstone', { sub: 'Credit|Infrastructure|Real Estate|Mortgage|Secured|Private|Strategic|Energy|Tactical|Life|Growth|Multi', page: 'https://www.blackstone.com/the-firm/' }),
  KKR: G('KKR', { sub: 'Real|Infrastructure|Credit|Income|FS|Capital Markets', page: 'https://www.kkr.com/about' }),
  Apollo: G('Apollo(?: Global Management)?', { q: 'Apollo Global Management', sub: 'Commercial|Debt|Infrastructure|Sports|Asset|Realty|S3|Hospitals|Tyres', page: 'https://www.apollo.com/aboutus' }),
  Carlyle: G('(?:The )?Carlyle(?: Group)?', { q: 'Carlyle Group', sub: 'AlpInvest|Secured|Credit|Tactical|Private|Partners', page: 'https://www.carlyle.com/our-firm' }),
  Ares: G('Ares(?: Management)?(?: Corporation)?', { q: 'Ares Management', sub: 'Capital|Commercial|Industrial|Real Estate|Infrastructure|Credit|Core|Strategic|Private|Dynamic', page: 'https://www.aresmgmt.com/about-ares' }),
  Brookfield: G('Brookfield(?: Asset Management| Corporation)?', { q: 'Brookfield Asset Management', sub: 'Infrastructure|Renewable|Business|Wealth|Residential|Properties|Property|Reinsurance|Oaktree|Real', page: 'https://www.brookfield.com/about-us' }),
  BlackRock: G('BlackRock', { label: '전체 ', sub: 'TCP|Investment Institute|HPS|Real|Infrastructure|Private|Alternatives', page: 'https://www.blackrock.com/corporate/about-us' }),
  'Bain Capital': G('Bain Capital', { sub: 'Specialty|Credit|Ventures|Real|Private|Double|Life|Insurance|Crypto|GSS', page: 'https://www.baincapital.com/about-us' }),
  TPG: G('TPG', { sub: 'Angelo|Real|RE|Rise|NEXT|Twin|Credit|Peppertree|Growth|GP|Telecom|Specialty', page: 'https://www.tpg.com/about-us' }),
  CVC: G('CVC(?: Capital Partners)?', { q: 'CVC Capital Partners', sub: 'Credit|Secondary|Secondaries|DIF|Asia|Infrastructure|Income|Strategic', page: 'https://www.cvc.com/about/' }),
  EQT: G('EQT', { q: '"EQT" private equity firm', sub: 'Corporation|Infrastructure|Real|Exeter|Life|Ventures|Foundation|Nexus|Private Capital|Growth|Resources', page: 'https://eqtgroup.com/about' }),
  Advent: G('Advent(?: International)?', { q: 'Advent International', sub: 'Health|Technologies', page: 'https://www.adventinternational.com/about/' }),
  Permira: G('Permira', { sub: 'Credit', cum: true, label: '누적 약정 ', page: 'https://www.permira.com/about/permira-today' }),
  'Warburg Pincus': G('Warburg Pincus', { sub: 'Capital', page: 'https://warburgpincus.com/firm/' }),
  'Vista Equity': G('Vista(?: Equity(?: Partners)?)', { q: 'Vista Equity Partners', page: 'https://www.vistaequitypartners.com/about/' }),
  'Silver Lake': G('Silver Lake', { q: '"Silver Lake" technology investment', page: 'https://www.silverlake.com/about/' }),
  'Thoma Bravo': G('Thoma Bravo', { sub: 'Credit', page: 'https://www.thomabravo.com/about' }),
  'General Atlantic': G('General Atlantic', { sub: 'Credit', page: 'https://www.generalatlantic.com/about/' }),
  'Hellman & Friedman': G('Hellman (?:&|and) Friedman|H&F', { page: 'https://hf.com/about-us/' }),
  Cinven: G('Cinven', { page: 'https://www.cinven.com/who-we-are/' }),
  'CD&R': G('Clayton,? Dubilier (?:&|and) Rice|CD&R', { q: '"Clayton Dubilier"', page: 'https://www.cdr.com/about' }),
  Oaktree: G('Oaktree(?: Capital(?: Management)?)?', { q: 'Oaktree Capital Management', sub: 'Specialty|Strategic|Real|Gardens|Acquisition|Diversified', page: 'https://www.oaktreecapital.com/about' }),
  HPS: G('HPS(?: Investment Partners)?', { q: 'HPS Investment Partners', sub: 'Corporate', page: 'https://www.hpspartners.com/' }),
  'Sixth Street': G('Sixth Street', { sub: 'Specialty|Lending|Growth', page: 'https://sixthstreet.com/about/' }),
  'Blue Owl': G('Blue Owl(?: Capital(?: Inc\\.?)?)?', { q: 'Blue Owl Capital', sub: 'Capital Corporation|Technology|Credit|Real|Digital|Capital Corp|Income', page: 'https://www.blueowl.com/about-us' }),
  'Golub Capital': G('Golub Capital', { sub: 'BDC|Direct|Private', page: 'https://golubcapital.com/about/' }),
  ICG: G('ICG(?: plc)?|Intermediate Capital Group', { q: '"ICG" alternative asset manager', sub: 'Enterprise|Longbow|Real', page: 'https://www.icgam.com/about/' }),
  Tikehau: G('Tikehau(?: Capital)?', { q: 'Tikehau Capital', page: 'https://www.tikehaucapital.com/en/our-group' }),
  PIMCO: G('PIMCO', { label: '전체 ', sub: 'Prime|Flexible|Dynamic|Corporate|Income|Mortgage', page: 'https://www.pimco.com/us/en/about-us' }),
  PGIM: G('PGIM', { label: '전체 ', ban: 'PGIM (?:Credit|Real Estate|Fixed Income|Private)', sub: 'Real|Credit|Fixed|Private|Investments|Quantitative|Jennison|Multi|Global|India', page: 'https://www.pgim.com/about-pgim' }),
  GIP: G('Global Infrastructure Partners|GIP', { q: '"Global Infrastructure Partners"', page: 'https://www.global-infra.com/about/' }),
  Stonepeak: G('Stonepeak', { sub: 'Infrastructure|Credit|Asia', page: 'https://stonepeak.com/about' }),
  'I Squared': G('I Squared(?: Capital)?|ISQ', { q: 'I Squared Capital', page: 'https://isquaredcapital.com/about-us/' }),
  DigitalBridge: G('DigitalBridge(?: Group)?', { q: 'DigitalBridge', page: 'https://www.digitalbridge.com/' }),
  Macquarie: G('Macquarie Asset Management|MAM', { q: 'Macquarie Asset Management', cur: 'A$', label: 'MAM ', page: 'https://www.macquarie.com/au/en/about/company/macquarie-asset-management.html' }),
  Actis: G('Actis', { q: '"Actis" infrastructure investor', page: 'https://www.act.is/about-us/' }),
  Starwood: G('Starwood Capital(?: Group)?', { q: 'Starwood Capital Group', page: 'https://www.starwoodcapital.com/about/' }),
  Hines: G('Hines', { q: '"Hines" real estate', sub: 'Global|Private|U\\.S\\.|European', page: 'https://www.hines.com/about' }),
  Greystar: G('Greystar', { sub: 'Equity', page: 'https://www.greystar.com/about-greystar' }),
  PATRIZIA: G('PATRIZIA(?: SE)?', { q: 'PATRIZIA SE', page: 'https://www.patrizia.ag/en/company/' }),
  Nuveen: G('Nuveen', { label: '전체 ', sub: 'Real|Natural|Private|Green|Churchill|Credit|Infrastructure|Leveraged|Municipal|Global Cities', page: 'https://www.nuveen.com/global/about-us' }),
  Ardian: G('Ardian', { page: 'https://www.ardian.com/about-us' }),
  'Partners Group': G('Partners Group', { page: 'https://www.partnersgroup.com/en/about-us' }),
  'Hamilton Lane': G('Hamilton Lane', { duo: [/([\d.,]+) billion in discretionary assets/, /([\d.,]+) billion in non-discretionary assets/, (a, b) => `운용 $${a}B(+자문 $${b}B)`], sub: 'Private|Global|Alternative', page: 'https://www.hamiltonlane.com/en-us/about' }),
  StepStone: G('StepStone(?: Group)?', { q: 'StepStone Group', duo: [/\$([\d.,]+) billion of assets under management/, /\$([\d.,]+) billion of total capital/, (a, b) => `운용 $${a}B(자문 포함 $${b}B)`], sub: 'Private|Real|Infrastructure', page: 'https://www.stepstonegroup.com/about/' }),
  'Coller Capital': G('Coller(?: Capital| EQT)', { q: '"Coller" secondaries', page: 'https://www.collercapital.com/about/' }),
  Lexington: G('Lexington Partners', { q: '"Lexington Partners"', page: 'https://www.lexingtonpartners.com/about' }),
  Pantheon: G('Pantheon', { q: '"Pantheon" private markets', sub: 'Infrastructure|International|Resources', page: 'https://www.pantheon.com/about-us/' }),
  'Neuberger Berman': G('Neuberger(?: Berman)?', { q: 'Neuberger Berman', sub: 'Real|Municipal|High', page: 'https://www.nb.com/en/global/about-us' }),
  Fortress: G('Fortress(?: Investment Group)?', { q: 'Fortress Investment Group', sub: 'Biotech|Transportation|Real|Credit|Net', page: 'https://www.fortress.com/about' }),
  Cerberus: G('Cerberus(?: Capital Management)?', { q: 'Cerberus Capital Management', page: 'https://www.cerberus.com/about-cerberus/' }),
  Centerbridge: G('Centerbridge(?: Partners)?', { q: 'Centerbridge Partners', sub: 'Martello', page: 'https://www.centerbridge.com/about/' }),
  'Lone Star': G('Lone Star Funds|Lone Star', { q: '"Lone Star Funds"', skipAum: true }),
  'Angelo Gordon': G('TPG Angelo Gordon|Angelo Gordon', { q: 'TPG Angelo Gordon', page: 'https://www.angelogordon.com/about/' }),
  'Davidson Kempner': G('Davidson Kempner', { page: 'https://www.davidsonkempner.com/' }),
  BBAM: G('BBAM', { skipAum: true }),
  'PJT Park Hill': G('PJT Park Hill|Park Hill', { skipAum: true }),
  'Campbell Lutyens': G('Campbell Lutyens', { skipAum: true }),
  Evercore: G('Evercore', { skipAum: true }),
  Apax: G('Apax(?: Partners)?', { cum: true, label: '누적 약정 ', q: 'Apax Partners', sub: 'Global|Digital', page: 'https://www.apax.com/about-us/' }),
  Clearlake: G('Clearlake(?: Capital(?: Group)?)?', { q: 'Clearlake Capital', sub: 'Credit', page: 'https://clearlake.com/about/' }),
  'Francisco Partners': G('Francisco Partners', { cum: true, label: '누적 조달 ', page: 'https://www.franciscopartners.com/about' }),
  'Insight Partners': G('Insight Partners', { q: '"Insight Partners" software investor', page: 'https://www.insightpartners.com/about-us/' }),
  'Platinum Equity': G('Platinum Equity', { page: 'https://www.platinumequity.com/about-us' }),
  'L Catterton': G('L Catterton', { page: 'https://www.lcatterton.com/About.html' }),
  Bridgepoint: G('Bridgepoint(?: Group)?', { q: '"Bridgepoint" private equity', sub: 'Credit|Development|Education', page: 'https://www.bridgepointgroup.com/about-us' }),
  PAG: G('PAG', { q: '"PAG" Asia investment firm', sub: 'Real|Loan|Credit|Growth|Asia Loan', page: 'https://www.pag.com/en/about/' }),
  'MBK Partners': G('MBK Partners|MBK파트너스', { ko: 'MBK파트너스' }),
  Hillhouse: G('Hillhouse(?: Investment| Capital)?', { q: 'Hillhouse Investment', page: 'https://www.hillhouseinvestment.com/' }),
  'Affinity Equity Partners': G('Affinity Equity Partners|어피니티', { ko: '어피니티에쿼티파트너스', page: 'https://www.affinityequity.com/' }),
  Vontobel: G('Vontobel', { q: '"Vontobel" CHF', sub: 'Fund', page: 'https://www.vontobel.com/en-ch/about-vontobel/' }),
  'TwentyFour Asset Management': G('TwentyFour(?: Asset Management)?', { q: '"TwentyFour Asset Management"', page: 'https://www.twentyfouram.com/about-us' }),
};

const CUE = String.raw`(?:(?:regulatory |total |combined |gross )*(?:assets|capital)(?: and commitments)? under (?:management|advisement and management)|AUM)`;
const CUR = String.raw`(US\$|U\.S\.\s?\$|USD\s?|A\$|\$|EUR\s?|€|GBP\s?|£|CHF\s?)`;
const NUM = CUR + String.raw`\s?(\d[\d,]*(?:\.\d+)?)\s?\*?\s?(trillion|billion|tn|bn|T|B)(?![A-Za-z])\*?`;
// 회사 전체가 아닌 AUM — 수수료 기준·상시(에버그린)·부문·전략별
const PARTIAL = /fee[- ](?:paying|earning|related|generating)|perpetual|evergreen|wealth|insurance|platform|strateg(?:y|ies) (?:has|had|with)|credit AUM|private credit assets|real estate assets|infrastructure assets|secondaries assets|FAUM|FPAUM|FEAUM|dry powder|increase of|grew by|inflows/i;
// 수치 바로 앞에서는 '플랫폼'이 회사 전체를 가리키기도 한다(Ares 'global platform had …')
const PARTIAL_PRE = new RegExp(PARTIAL.source.replace('|platform', ''), 'i');
const FUTURE = /\b(?:target(?:s|ed|ing)?|aims?|plans? to|goal|which added|expects?|expected|could|would|by 20[23]\d|project(?:s|ed))\b/i;
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const MON = 'January|February|March|April|May|June|July|August|September|October|November|December';
const sym = (c) => { const t = c.replace(/\s/g, '').toUpperCase(); return /^(?:US\$|U\.S\.\$|USD|\$)$/.test(t) ? '$' : /EUR|€/.test(t) ? '€' : /GBP|£/.test(t) ? '£' : t === 'CHF' ? 'CHF ' : 'A$'; };
// 문장에 적힌 기준 시점 → { y, m } (없으면 null)
export function asOfEn(s, pub = '') {
  let m = s.match(new RegExp(String.raw`(?:as (?:of|at)|at|on|end of|ended)\s+(?:the end of\s+)?(${MON})\s*(?:\d{1,2}(?:st|nd|rd|th)?,?\s*)?,?\s*(20\d{2})`, 'i'));
  if (m) return { y: +m[2], m: MONTHS[m[1].toLowerCase()] };
  m = s.match(new RegExp(String.raw`(?:as (?:of|at)|at|on|ended)\s+\d{1,2}(?:st|nd|rd|th)?\s+(${MON}),?\s+(20\d{2})`, 'i'));
  if (m) return { y: +m[2], m: MONTHS[m[1].toLowerCase()] };
  m = s.match(/as (?:of|at)\s+(\d{1,2})\/(\d{1,2})\/(20\d{2})/i);
  if (m) return { y: +m[3], m: +m[1] > 12 ? +m[2] : +m[1] };
  m = s.match(/(?:as of|at)\s+(?:the end of\s+)?(?:Q([1-4])|(first|second|third|fourth) quarter(?: of)?)\s+(20\d{2})/i);
  if (m) return { y: +m[3], m: 3 * (m[1] ? +m[1] : ['first', 'second', 'third', 'fourth'].indexOf(m[2].toLowerCase()) + 1) };
  m = s.match(/as (?:of|at)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s*(\d{1,2})(?:,?\s*(20\d{2}))?(?!\d)/i);
  if (m && (m[3] || pub)) { const mo = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase()) + 1; return { y: m[3] ? +m[3] : +pub.slice(0, 4) - (mo > +pub.slice(5, 7) ? 1 : 0), m: mo }; }
  return null;
}
export const showAum = (x) => {
  const n = x.bn >= 1000 ? `${Math.round(x.bn / 10) / 100}T` : `${Math.round(x.bn * 10) / 10}B`;
  return `${x.qual === '~' ? '약 ' : ''}${x.cur}${n}${x.qual === '+' ? '+' : ''}`;
};
// 한 문장 → 회사 전체 AUM 후보. own: 회사 사이트처럼 주어가 분명한 글
export function aumFrom(sent, gp, { own = false, prev = '', pub = '' } = {}) {
  const c = GPS[gp]; if (!c) return null;
  const s = String(sent || '').replace(/\s+/g, ' ');
  const pats = [
    new RegExp(`${NUM}(?:\\s*\\([^)]{0,44}\\))?((?:\\s+(?:in|of|total|combined|global|client|private|market|markets|alternative|firmwide|firm-wide|across|its)){0,4})\\s+${CUE}`, 'gi'),
    new RegExp(`${CUE}(?:\\s*\\((?:AUM|"AUM"|“AUM”)\\))?((?:\\s+(?:of|was|were|is|are|totall?ed|totall?ing|reached|stood|at|to|rose|grew|climbed|grows|rises|climbs|hits|tops|now|exceeds?|exceeding|exceeded|surpass(?:es|ed|ing)|total|totals|approximately|about|around|roughly|over|more|than|nearly|some)){1,6})\\s+${NUM}`, 'gi'),
  ];
  const others = Object.entries(GPS).filter(([n]) => n !== gp);
  for (const [k, re] of pats.entries()) for (const m of s.matchAll(re)) {
    const [curr, num, unit] = k === 0 ? [m[1], m[2], m[3]] : [m[2], m[3], m[4]];
    const v = Number(num.replace(/,/g, '')) * (/^t/i.test(unit) ? 1000 : 1);
    if (!(v >= 1 && v < 20000)) continue;
    const before = s.slice(0, m.index), around = s.slice(Math.max(0, m.index - 60), m.index + m[0].length + 45);
    if (PARTIAL.test(m[0]) || PARTIAL_PRE.test(before.slice(-45)) || FUTURE.test(before.slice(-60))) continue;
    if (/^\s*(?:across|within|in|for) (?:its|the|our) [A-Za-z ]{0,40}(?:platform|business|strategy|division|arm|segment|group|funds?)\b/i.test(s.slice(m.index + m[0].length))) continue;
    // 주어 — 수치 바로 앞에서 마지막으로 나온 운용사가 이 회사여야 한다(부문 이름이 이어지면 제외)
    const lastOf = (al, own2 = true) => { let i = -1, tail = ''; for (const x of before.matchAll(new RegExp(`(?<![A-Za-z&가-힣])(?:${al})(?![A-Za-z가-힣])`, 'g'))) { if (!own2 && /(?:owned by|part of|subsidiary of|unit of|division of|arm of|backed by)[^,.]{0,60}$/i.test(before.slice(0, x.index))) continue; i = x.index; tail = before.slice(x.index + x[0].length); } return [i, tail]; };
    const [at, tail] = lastOf(c.al);
    const rival = Math.max(-1, ...others.map(([, o]) => lastOf(o.al, false)[0]));       // 'Vontobel 이 소유한 …'처럼 모회사로만 나온 이름은 다른 회사로 치지 않는다
    let strict = own || (at >= 0 && at >= rival);
    if (!own && c.ban && new RegExp(c.ban).test(before)) strict = false;
    if (at >= 0 && c.sub && new RegExp(`^(?:'s|’s)?\\s+(?:${c.sub})\\b`).test(tail)) {
      // 부문 이름이 마지막에 나왔어도 문장 주어가 회사 자신이면(“Carlyle operates through … Carlyle AlpInvest, … with $479 billion”) 받는다
      strict = own || (!c.ban && new RegExp(`^(?:${c.al})(?![A-Za-z])(?!(?:'s|’s)?\\s+(?:${c.sub})\\b)`).test(s));
    }
    // “With $479 billion of assets under management …, Carlyle's purpose is …”
    if (!strict && at < 0 && rival < 0 && /^(?:Today,?\s+)?With\s*(?:\w+\s*){0,3}$/i.test(before) && new RegExp(`^[^.]{0,70}?[,;]\\s*(?:the\\s+)?(?:${c.al})(?![A-Za-z])`, 'i').test(s.slice(m.index + m[0].length))) strict = true;
    if (!strict && (rival > at || !new RegExp(`(?<![A-Za-z&])(?:${c.al})(?![A-Za-z])`).test(prev))) continue;   // 다른 회사 이야기
    const q = `${before.slice(-28)} ${k === 1 ? m[1] : ''}`;
    const qual = /(?:more than|over|exceed\w*|in excess of|surpass\w*|above|upwards of)\s*(?:US)?\s*$/i.test(q.trimEnd()) ? '+' : /(?:approximately|about|around|roughly|nearly|almost|some|circa|c\.)\s*$/i.test(q.trimEnd()) ? '~' : '';
    return { bn: v, cur: c.cur && sym(curr) === '$' ? c.cur : sym(curr), qual, strict, asOf: asOfEn(s, pub), adv: /advisement|advisory|advised|supervision/i.test(around) };
  }
  // 누적 조달·약정액만 공개하는 곳(Apax·Permira·Francisco Partners) — 표기에 '누적'을 붙인다
  const z = c.cum && s.match(new RegExp(`(?:aggregate commitments of|committed capital of|raised|with|over|more than|approximately)[^$€£]{0,30}${NUM}(?=(?:\\s+(?:of|in))?\\s+(?:capital raised|capital raised to date)|[.,]|$)`, 'i'));
  if (z && /aggregate commitments|committed capital|capital raised|raised (?:over|more than|approximately)/i.test(s) && (own || new RegExp(`(?<![A-Za-z])(?:${c.al})(?![A-Za-z])`).test(s)))
    return { bn: Number(z[2].replace(/,/g, '')) * (/^t/i.test(z[3]) ? 1000 : 1), cur: sym(z[1]), qual: /over|more than/i.test(z[0]) ? '+' : /approximately/i.test(z[0]) ? '~' : '', strict: true, asOf: asOfEn(s, pub), adv: false };
  // 국문 — "MBK파트너스 … 운용자산은 약 340억 달러"
  const k = s.match(/운용\s?자산(?:\(AUM\))?(?:\s?규모)?(?:은|는|이|가|만)?\s*(약|총)?\s*(?:(\d+)조\s*)?(?:([\d,]+)억)?\s*(달러|유로)/);
  if (k && (k[2] || k[3]) && new RegExp(`(?:${c.al})`).test(s.slice(0, k.index)) && !/목표|전망|계획/.test(s)) {
    const bn = (k[2] ? +k[2] * 1000 : 0) + (k[3] ? Number(k[3].replace(/,/g, '')) / 10 : 0);
    if (bn >= 1) return { bn, cur: k[4] === '유로' ? '€' : '$', qual: k[1] === '약' ? '~' : '', strict: true, asOf: null, adv: false };
  }
  return null;
}
export const sentences = (t) => String(t || '').split(/(?<=[.!?])\s+(?=[A-Z“"가-힣])|\n+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.length > 20 && x.length < 900);
export function scanText(text, gp, meta, opt = {}) {
  const out = [], ss = sentences(text);
  ss.forEach((s, i) => { const f = aumFrom(s, gp, { ...opt, pub: meta.pub, prev: `${ss[i - 2] || ''} ${ss[i - 1] || ''}` }); if (f) out.push({ ...f, s: s.slice(0, 420), prev: f.strict ? '' : (ss[i - 1] || '').slice(-160), ...meta }); });
  return out;
}
const near = (a, b) => a.cur === b.cur && Math.abs(a.bn - b.bn) / Math.max(a.bn, b.bn) <= 0.03;
const when = (x) => (x.asOf ? x.asOf.y * 12 + x.asOf.m : x.pub ? +x.pub.slice(0, 4) * 12 + +x.pub.slice(5, 7) - 4 : +today().slice(0, 4) * 12 + +today().slice(5, 7) - 4);   // 기준일이 없는 소개 문구는 몇 달 전 수치일 때가 많아 보도 넉 달 전으로 본다
// 같은 값끼리 묶고, 받아들일 수 있는 묶음만 최신순으로
export function clusters(cands, prevBn = null) {
  const cl = [];
  for (const x of cands) { const c = cl.find((y) => near(y.x, x)); if (c) c.all.push(x); else cl.push({ x, all: [x] }); }
  for (const c of cl) {
    c.hosts = new Set(c.all.map((x) => x.host)).size;
    c.strict = c.all.some((x) => x.strict); c.official = c.all.some((x) => x.own || (x.strict && x.asOf));
    c.when = Math.max(...c.all.map(when));
    c.best = c.all.slice().sort((a, b) => (b.own ? 1 : 0) + (b.asOf ? 2 : 0) + (b.strict ? 4 : 0) - ((a.own ? 1 : 0) + (a.asOf ? 2 : 0) + (a.strict ? 4 : 0)) || (b.pub || '').localeCompare(a.pub || ''))[0];
    const r = prevBn ? c.x.bn / prevBn : 1;
    c.far = r < 0.6 || r > 1.9;
    c.ok = c.strict && (c.hosts >= 2 || c.official) && (!c.far || c.hosts >= 2);
  }
  return cl.sort((a, b) => b.when - a.when || b.hosts - a.hosts);
}
export const prevOf = (aum) => { const m = String(aum || '').match(/(US\$|A\$|\$|€|£|CHF)\s?([\d.,]+)\s?(T|B)/); return m ? { cur: m[1] === 'CHF' ? 'CHF ' : m[1], bn: Number(m[2].replace(/,/g, '')) * (m[3] === 'T' ? 1000 : 1) } : null; };

const PICK = { type: 'object', additionalProperties: false, required: ['index'], properties: { index: { type: 'integer' } } };
async function pick(budget, gp, cands) {
  const prompt = `운용사: ${gp}
아래는 기사·보도자료에서 이 회사의 운용자산(AUM)이 적힌 것으로 보이는 문장들이다(번호. [보도일, 매체] 문장).
${cands.map((x, i) => `${i}. [${x.pub || '게시 시점 모름'}, ${x.own ? '회사 홈페이지' : x.host}] ${x.prev ? `(앞 문장: ${x.prev}) ` : ''}${x.s}`).join('\n')}

회사 '전체'의 운용자산을 사실로 적은 문장 가운데 가장 최근 시점의 것 하나의 번호를 index 로 답하라.
특정 부문·전략·펀드·상장 자회사·수수료 기준·에버그린 상품의 운용자산, 유입액·증감액, 목표치, 다른 회사의 수치는 제외한다. 알맞은 문장이 없으면 -1.`;
  const r = await ask(budget, { model: MODELS.lp, prompt, maxTokens: 100, thinking: { type: 'disabled' }, schema: PICK });
  return r && r.json ? r.json.index : null;
}

const strip = (h) => h.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|li|h\d|section|td|tr)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;|&#x27;|&#39;/g, "'").replace(/&pound;/g, '£').replace(/&euro;/g, '€').replace(/&#36;|&dollar;/g, '$').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[ \t]+/g, ' ');
async function page(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(12000) });
    if (!r.ok || !/html|text/.test(r.headers.get('content-type') || 'html')) return { text: '', status: r.status };
    return { text: strip(await r.text()), status: r.status, url: r.url };
  } catch (e) { return { text: '', status: e.name }; }
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\d?\./, ''); } catch { return ''; } };
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

// 최근 결성 펀드 — 두 건 이상 보도되고 제목에 운용사 이름이 있는 최종 클로징 중 가장 최근 것
export function recentClose(gp, items, now = Date.now()) {
  const c = GPS[gp], by = new Map();
  for (const e of items) {
    if (e.gp !== gp || !/^(?:파이널 클로즈|클로즈)$/.test(e.stage) || !e.fund || !e.size || !(now - Date.parse(e.ts) < 540 * 864e5)) continue;
    if (!new RegExp(`(?:${c.al})`, 'i').test(e.title)) continue;
    if (/\b(?:ETF|Bond|Fixed Maturity|Income Fund|Liquidity|Index|ELTIF)\b/i.test(e.fund)) continue;                     // 공모·채권형 상품은 결성 소식이 아니다
    const v = moneyOf(e.size); if (!v) continue;
    const k = e.fundKey; if (!by.has(k)) by.set(k, []); by.get(k).push({ ...e, v });
  }
  const out = [];
  for (const L of by.values()) {
    const hosts = new Set(L.map((x) => x.source || hostOf(x.url))); if (hosts.size < 2) continue;
    const n = (x) => L.filter((y) => y.v.cur === x.v.cur && Math.abs(y.v.bn - x.v.bn) < 0.051 * x.v.bn).length;
    const best = L.slice().sort((a, b) => n(b) - n(a) || (b.stage === '파이널 클로즈' ? 1 : 0) - (a.stage === '파이널 클로즈' ? 1 : 0) || a.ts.localeCompare(b.ts))[0];
    if (n(best) < 2) continue;
    out.push({ fund: L.map((x) => x.fund).sort((a, b) => L.filter((x) => x.fund === b).length - L.filter((x) => x.fund === a).length)[0], size: `${best.v.cur}${best.v.bn >= 1 ? `${best.v.bn}B` : `${Math.round(best.v.bn * 1000)}M`}`, ts: L.map((x) => x.ts).sort()[0].slice(0, 10), id: best.id, url: best.url, source: best.source, n: L.length });
  }
  return out.sort((a, b) => b.ts.localeCompare(a.ts))[0] || null;
}
function moneyOf(s) {
  const m = String(s).match(/(US\$|USD|\$|€|EUR|£|GBP)\s?([\d,.]+)\s?(billion|million|bn|mn|m|b)\b/i); if (!m) return null;
  return { cur: sym(m[1]), bn: Math.round(Number(m[2].replace(/,/g, '')) * (/^b/i.test(m[3]) ? 1 : 0.001) * 1000) / 1000 };
}

// 운용사마다 한 줄 — 내려받는 크기는 작게, 무엇이 바뀌었는지는 줄 단위로 보이게
export const toLines = (f) => { const { profiles, ...head } = f; return `${JSON.stringify(head).slice(0, -1)},"profiles":{\n${Object.entries(profiles).map(([n, p]) => `${JSON.stringify(n)}:${JSON.stringify(p)}`).join(',\n')}\n}}\n`; };

function selftest() {
  const T = [
    ['Carlyle', 'Carlyle operates through Global Private Equity, Global Credit and Carlyle AlpInvest, its secondaries and portfolio finance arm, with $479 billion of AUM as of September 30, 2026.', 479],
    ['Carlyle', 'Carlyle (NASDAQ: CG) is a global investment firm. With $479 billion of assets under management as of September 30, 2026, Carlyle’s purpose is to invest wisely.', 479],
    ['KKR', 'KKR co-CEOs set for $1.4bn payday as firm targets $1tn AUM', null],
    ['Ares', "As of September 30, 2026, Ares Management Corporation's global platform had approximately $691 billion of assets under management, with operations across North America.", 691],
    ['Brookfield', 'Brookfield Infrastructure Partners is the flagship listed infrastructure platform of Brookfield Asset Management, a leading alternative asset manager, headquartered in New York with over $1 trillion of assets under management.', 1000],
    ['TPG', 'TPG is a global alternative asset manager with US$346 billion of assets under management across private equity, credit, real assets, and market solutions.', 346],
    ['Advent', 'Founded in 1984, Advent oversees more than $106 billion in assets under management and has made 467 investments across 45 countries.', 106],
    ['Silver Lake', 'Silver Lake is a global technology investment firm, with approximately $131 billion in combined assets under management and committed capital and a team of professionals.', 131],
    ['ICG', 'ICG (LSE: ICG) is a global alternative asset manager with $145bn* in AUM and more than three decades of experience generating attractive returns.', 145],
    ['PGIM', 'It pairs PGIM Credit, PGIM’s public and private credit arm with $1.2tn (£933.7bn) in assets under management, and PGIM Real Estate, which manages $186bn.', null],
    ['Nuveen', 'Nuveen reports approximately $46.6 billion of assets under management across its Leveraged Finance platform, spanning broadly syndicated loans.', null],
    ['Nuveen', 'Nuveen, a global investment manager with $2.6 trillion in assets under management, has closed $541 million in total capital commitments.', 2600],
    ['ICG', 'ICG lifted fee-earning AUM to $90 billion in the half.', null],
    ['Carlyle', "Carlyle's evergreen AUM exceeds $20 billion.", null],
    ['StepStone', 'StepStone AUM grows to $261bn.', 261],
    ['Ardian', 'Founded in 1996, Ardian is a global alternative asset manager with assets under management and advisory totaling around $200 billion.', null],
    ['PATRIZIA', 'PATRIZIA has EUR 55bn in assets under management (AUM) and employs around 800 professionals.', 55],
    ['KKR', 'KKR and Stonepeak, which has approximately $98 billion of assets under management, agreed the deal.', null],
    ['Blackstone', 'Blackstone aims to reach $2 trillion in assets under management by 2030.', null],
    ['Cinven', 'For Cinven a London-based private equity firm with approximately €44 billion (approximately $52.4 billion) in assets under management the acquisition continues.', 44],
    ['Francisco Partners', 'With more than $75 billion of capital raised, Francisco Partners is one of the largest technology-focused private equity firms.', 75],
    ['Apax', 'With more than 50 years of private equity experience in operational value creation, Apax has raised and advised funds with aggregate commitments of approximately $80 billion.', 80],
    ['Permira', 'Permira: Our Buyout, Growth Equity and Credit funds have total committed capital of over €90bn.', 90],
    ['Apax', 'Apax has agreed to sell the company in a deal worth over $3 billion.', null],
    ['KKR', 'KKR: $804 Billion In Assets Under Management And $1.6 Billion Q3 Adjusted Net Income', 804],
    ['TwentyFour Asset Management', 'There are two investment trusts run by TwentyFour Asset Management, a fixed income specialist owned by the Swiss asset management group Vontobel that looks after £24 billion in assets under management.', 24],
    ['MBK Partners', 'MBK파트너스의 운용자산은 약 340억 달러로 동북아 최대다.', 34],
  ];
  let ok = true;
  for (const [gp, s, exp, weak] of T) {
    const f = scanText(s, gp, { host: 'x', pub: '2026-12-01' }).find((x) => (weak ? true : x.strict)) || null;
    if (exp == null ? f : !f || Math.abs(f.bn - exp) > 0.01) { ok = false; console.log('FAIL', gp, exp, JSON.stringify(f), '<=', s); }
  }
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { ok = false; console.log('FAIL', m, a, b); } };
  eq(asOfEn('As of September 30, 2026, Ares'), { y: 2026, m: 9 }, 'asOf 1'); eq(asOfEn('at 30 June 2026'), { y: 2026, m: 6 }, 'asOf 2'); eq(asOfEn('as of June 2026, according'), { y: 2026, m: 6 }, 'asOf 3');
  eq(showAum({ bn: 1400, cur: '$', qual: '~' }), '약 $1.4T', 'show'); eq(showAum({ bn: 106, cur: '$', qual: '+' }), '$106B+', 'show+');
  eq(prevOf('전체 ~$12T · 대체 ~$600B'), { cur: '$', bn: 12000 }, 'prev'); eq(prevOf('~CHF 241B'), { cur: 'CHF ', bn: 241 }, 'prev chf');
  eq(asOfEn('in assets under management as of Sept. 30 in its filing', '2026-12-01'), { y: 2026, m: 9 }, 'asOf 4');
  const c = clusters([{ bn: 106, cur: '$', strict: true, host: 'a', pub: '2026-12-01' }, { bn: 109, cur: '$', strict: true, asOf: { y: 2026, m: 6 }, host: 'b', pub: '2026-12-01' }, { bn: 5, cur: '$', strict: true, asOf: { y: 2026, m: 9 }, host: 'c', pub: '2026-12-01' }], 90);
  eq(c.map((x) => [x.x.bn, x.ok]), [[5, false], [106, true]], 'cluster');
  console.log(ok ? 'SELFTEST PASS' : 'SELFTEST FAIL'); if (!ok) process.exit(1);
}

async function main() {
  const arg = (k) => process.argv.find((x) => x === `--${k}` || x.startsWith(`--${k}=`));
  if (arg('selftest')) return selftest();
  const dry = !!arg('dry'), offline = !!arg('offline'), only = (arg('only') || '').split('=')[1];
  const file = await readJson('gp-profiles.json', null), P = file.profiles, day = today();
  const names = Object.keys(P).filter((n) => !only || only.split(',').includes(n));
  for (const n of names) if (!GPS[n]) console.warn(`표기 규칙 없음: ${n}`);
  // 1) 모아 둔 기사 본문
  const news = new Map((await readJson('news.json', [])).map((a) => [a.id, a])), stored = [];
  for (const f of await readdir(new URL('bodies/', ROOT)).catch(() => [])) {
    const id = f.replace(/\.json$/, ''), a = news.get(id), b = await readJson(`bodies/${f}`, null);
    if (b && a) stored.push({ text: String(b.body || ''), host: hostOf(a.url) || a.source, source: a.source, url: a.url, pub: String(a.ts || '').slice(0, 10) });
  }
  const net = offline ? null : await import('./collect-news.mjs');
  const budget = claudeReady() ? await openBudget('lp') : null;
  const stat = { upd: [], same: [], none: [], page: 0 };
  const work = async (gp) => {
    const c = GPS[gp], p = P[gp]; if (!c || c.skipAum) return;
    const prev = prevOf(p.aum), cands = [];
    const add = (L) => { for (const x of L) if (!prev || x.cur === prev.cur || x.cur === '$' || x.cur === '€') cands.push(x); };
    for (const t of stored) if (new RegExp(`(?:${c.al})`).test(t.text)) add(scanText(t.text, gp, { host: t.host, source: t.source, url: t.url, pub: t.pub }));
    const enough = () => clusters(cands, prev && prev.bn).some((x) => x.ok && x.hosts >= 2 && x.best.asOf);
    let log = ''; const miss = new Set();
    const missed = (t, from) => { if (dry) for (const s of sentences(t)) if (new RegExp(`(?:${c.al})|^(?:The|Our|We|With|Its?|Today)\\b`).test(s) && new RegExp(NUM).test(s) && /manage|AUM|capital|commitments|assets/i.test(s)) miss.add(`${from}: ${s.slice(0, 260)}`); };
    if (net && !enough() && c.page) {
      const r = await page(c.page), L = scanText(r.text, gp, { host: hostOf(c.page), source: `${gp} 홈페이지`, url: c.page, pub: day }, { own: true }).map((x) => ({ ...x, own: true, pub: '' }));
      if (L.length) stat.page++; else missed(r.text, 'page'); add(L); log += ` · 회사 페이지 ${r.status}/${L.length}`;
    }
    if (net && !enough()) {
      const nm = c.q || gp, q = nm.includes('"') ? nm : `"${nm}"`;
      const seen = new Set(), items = [];
      const qs = [[`${q} "assets under management" when:100d`, 'en-US', 'US', 'US:en'], ...(P[gp].listed ? [[`${q} AUM quarter results billion when:120d`, 'en-US', 'US', 'US:en']] : []), [`${q} (site:businesswire.com OR site:prnewswire.com OR site:globenewswire.com) when:200d`, 'en-US', 'US', 'US:en']];
      if (c.ko) qs.push([`${c.ko} 운용자산 when:200d`, 'ko', 'KR', 'KR:ko']);
      for (const [query, hl, gl, ceid] of qs) {
        try {
          let r = null;
          for (const wait of [0, 6000, 20000]) {                    // 검색이 몰리면 구글이 429 를 준다 — 잠시 뒤 다시
            if (wait) await new Promise((x) => setTimeout(x, wait));
            r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${ceid}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
            if (r.status !== 429 && r.status !== 503) break;
          }
          if (!r.ok) log += ` · 검색 HTTP ${r.status}`;
          const L = r.ok ? net.parseFeed(await r.text()) : [];
          items.push(L.filter((x) => !seen.has(x.title) && seen.add(x.title)).sort((a, b) => (Date.parse(b.pub) || 0) - (Date.parse(a.pub) || 0)));
        } catch (e) { log += ` · 검색 ${e.name}`; }
      }
      // 제목에 적힌 수치("KKR: $804 Billion In Assets Under Management")도 후보로 쓴다
      for (const it of items.flat()) { const pub = Date.parse(it.pub) ? new Date(Date.parse(it.pub) + 9 * 3600e3).toISOString().slice(0, 10) : ''; add(scanText(it.title, gp, { host: it.source, source: it.source, url: it.link, pub })); }
      // 두 검색을 번갈아, 이름이 제목에 있는 것 먼저
      const order = []; for (let i = 0; i < 14; i++) for (const L of items) if (L[i]) order.push(L[i]);
      order.sort((a, b) => (new RegExp(c.al).test(b.title) ? 1 : 0) - (new RegExp(c.al).test(a.title) ? 1 : 0));
      let opened = 0;
      for (const it of order.slice(0, 12)) {
        if (enough()) break;
        let url = it.link; try { url = await net.resolveGoogleNewsUrlAsync(it.link); } catch {}
        if (/news\.google\.com/.test(url)) continue;
        const r = await page(url); if (r.text.length > 400) opened++;
        const pub = Date.parse(it.pub) ? new Date(Date.parse(it.pub) + 9 * 3600e3).toISOString().slice(0, 10) : '';
        add(scanText(r.text, gp, { host: hostOf(url), source: it.source, url, pub })); missed(r.text, hostOf(url));
      }
      log += ` · 검색 ${items.map((x) => x.length).join('+')}건 중 본문 ${opened}`;
    }
    const cl = clusters(cands, prev && prev.bn);
    // 값이 하나로 모이지 않으면 Haiku 가 고른다 — 고른 문장도 규칙(회사 전체·2곳 이상 또는 공식 문장)을 통과해야 한다
    let win = null;
    const uniq = cl.flatMap((x) => [x.best, ...x.all.filter((y) => y !== x.best).slice(0, 1)]).slice(0, 10);
    if (uniq.length && budget) {
      const i = await pick(budget, gp, uniq);
      if (i != null && i >= 0 && uniq[i]) { const w = cl.find((x) => x.all.includes(uniq[i])); if (w && (w.ok || (w.hosts >= 2 && !w.far) || (w.strict && !w.far))) win = w; }
      else if (i == null) win = cl.find((x) => x.ok) || null;
      if (!win) win = cl.find((x) => x.ok && !x.far && (x.hosts >= 2 || x.best.own)) || null;   // 두 곳 이상이 같은 값을 쓰거나 회사 사이트에 적힌 값은 규칙만으로도 받는다
    } else win = cl.find((x) => x.ok) || null;
    let b = win && win.best, line = b ? `${(c.label || '')}${showAum(b)}` : '', duo = false;
    // 솔루션 운용사(Hamilton Lane·StepStone)는 운용액과 자문액을 나눠 적는다
    if (b && c.duo) { const z = win.all.find((x) => c.duo[0].test(x.s) && c.duo[1].test(x.s)); if (z) { b = z; line = c.duo[2](z.s.match(c.duo[0])[1], z.s.match(c.duo[1])[1]); duo = true; } }
    // 종합운용사 — 따로 적어 둔 대체투자 부분은 여섯 달 안의 것만 이어 붙인다
    if (b && p.altAum && when(b) - p.altAum.when <= 6) line += ` · ${p.altAum.v}`;
    console.log(`${gp}: ${p.aum || '-'} (${p.aumAsOf || '-'}) → ${b ? `${line} [${b.asOf ? `${b.asOf.y}.${b.asOf.m}말` : `${b.pub || day} ${b.own ? '회사 홈페이지' : '보도'}`}, ${b.source || b.host}, 매체 ${win.hosts}곳${win.far ? ', 변동 큼' : ''}]` : '찾지 못함'} · 후보 ${cl.map((x) => `${showAum(x.x)}×${x.hosts}${x.ok ? '' : '?'}`).join(' ') || '없음'}${log}`);
    if (b) console.log(`   "${b.s.slice(0, 260)}"`);
    else { for (const x of cands.slice(0, 5)) console.log(`   ? ${x.strict ? '' : '(주어 불분명) '}${x.host} ${x.pub}: ${x.s.slice(0, 260)}`); for (const x of [...miss].slice(0, 7)) console.log(`   · ${x}`); }
    p.checkedAt = day;
    if (!b) { stat.none.push(gp); return; }
    const w0 = p.aumWhen || 0, w1 = when(b);
    if (w1 < w0) { stat.same.push(gp); return; }                       // 지금 값이 더 최근 것이면 그대로
    const asOf = b.asOf ? `${b.asOf.y}년 ${b.asOf.m}월 말` : `${(b.pub || day).slice(0, 7).replace('-', '.')} ${b.own ? '회사 홈페이지' : '보도'}`;
    (p.aum === line ? stat.same : stat.upd).push(gp);
    Object.assign(p, { aum: line, aumAsOf: asOf + (b.adv && !duo ? ' · 자문 포함' : ''), aumWhen: w1, aumSrc: { name: b.source || b.host, url: b.url, pub: b.pub, s: b.s.slice(0, 300) } });
  };
  const queue = names.slice(); await Promise.all(Array.from({ length: offline ? 1 : 5 }, async () => { while (queue.length) await work(queue.shift()); }));
  // 2) 최근 결성 펀드
  const fr = (await readJson('fundraising.json', {})).items || []; let nc = 0;
  for (const gp of names) { if (!GPS[gp]) continue; const x = recentClose(gp, fr); if (!x && P[gp].lastClose && Date.now() - Date.parse(P[gp].lastClose.ts) > 540 * 864e5) delete P[gp].lastClose; if (x) { P[gp].lastClose = x; nc++; if (dry) console.log(`   결성 ${gp}: ${x.fund} ${x.size} (${x.ts}, ${x.n}건)`); } }
  console.log(`gp-refresh: 새 값 ${stat.upd.length} · 그대로 ${stat.same.length} · 찾지 못함 ${stat.none.length}${stat.none.length ? ` (${stat.none.join(', ')})` : ''} · 회사 페이지에서 확인 ${stat.page} · 최근 결성 ${nc}`);
  if (budget) { await budget.save(); console.log(budget.summary()); }
  if (dry) return;
  if (!offline && !only) file.updatedAt = day.replace(/-/g, '.');
  await writeFile(new URL('gp-profiles.json', ROOT), toLines(file));
}

if (process.argv[1] && process.argv[1].endsWith('gp-refresh.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
