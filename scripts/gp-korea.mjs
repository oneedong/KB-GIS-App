// GP 한국 오피스 자료(gp-korea.json) — 매주 갱신 때 쓰는 도구 (사용자 요청 2026-12-24: 매주 기사를 확인해 갱신)
//   node scripts/gp-korea.mjs cand [YYYY-MM-DD]   앱이 모은 기사(feed/news.json) 중 해외 운용사 한국 오피스 인사 후보(그날 이후). 원문을 열어 확인하기 전에는 반영하지 않는다
//   node scripts/gp-korea.mjs check               gp-korea.json 형식 점검(근거 기사·위계·날짜·종류·겹친 사람). 고친 뒤 올리기 전에 돌린다
// 자료 형식과 갱신 순서: KB-GIS-Meeting-Note 저장소 docs/GPKOREA.md
import { readFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const D = read('gp-korea.json'), firms = D.firms.concat(D.open);

function cand(since = '') {
  const move = /선임|승진|영입|사임|퇴사|퇴임|합류|이직|내정|물색|대표 체제|appoint|promot|hire|join|step(s|ped)? down/i;
  const korea = /한국|서울|국내|Korea|Seoul/i;
  const people = firms.flatMap((f) => [...(f.p || []), ...(f.left || [])]).map((p) => p.n);
  const names = [...new Set([...firms.flatMap((f) => [f.n, f.en, ...(f.al || [])]), ...Object.keys(read('gp-profiles.json').profiles)])];
  const has = (t, n) => (/^[\w .&']+$/.test(n) ? new RegExp(`(^|[^A-Za-z])${n.replace(/[.&]/g, '\\$&')}($|[^A-Za-z])`).test(t) : t.includes(n));
  const known = new Set(Object.values(D.src).map((s) => s[2]));
  const L = read('feed/news.json').filter((a) => {
    const t = `${a.ko} ${a.en || ''}`;
    return a.ts.slice(0, 10) >= since && !known.has(a.url) && move.test(t) && (people.some((n) => t.includes(n)) || (names.some((n) => has(t, n)) && korea.test(t)));
  });
  L.forEach((a) => console.log(`${a.ts.slice(0, 10)}  ${a.source}  ${a.ko}\n            ${a.url}`));
  console.log(`후보 ${L.length}건`);
}

function check() {
  const bad = [], day = /^\d{4}-\d{2}(-\d{2})?$/, kinds = ['선임', '승진', '영입', '이동', '퇴사', '직책 변경'];
  const src = (k, at) => { if (!D.src[k]) bad.push(`${at}: 근거 기사 '${k}' 없음`); };
  const move = (c, at) => { if (!day.test(c.d) || (c.d.length === 7 && !c.dl)) bad.push(`${at}: 날짜 ${c.d}`); if (!kinds.includes(c.k)) bad.push(`${at}: 종류 ${c.k}`); src(c.s, at); };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(D.asof)) bad.push(`asof ${D.asof}`);
  Object.entries(D.src).forEach(([k, s]) => { if (s.length !== 3 || !s[0] || !day.test(s[1]) || !/^https:\/\//.test(s[2])) bad.push(`src ${k}`); });
  firms.forEach((f) => {
    if (!f.n || (f.p && !f.k)) bad.push(`운용사 이름·키: ${f.n || f.k}`);
    if (f.vs) src(f.vs, f.n);
    if (!f.p) { if (!f.t) bad.push(`${f.n}: 까닭(t) 없음`); if (f.s) src(f.s, f.n); }
    (f.p || []).forEach((p) => { const at = `${f.n} ${p.n}`; if (!p.n || !p.t || ![1, 2, 3].includes(p.l)) bad.push(`${at}: 이름·직함·위계`); src(p.s, at); if (p.c) { move(p.c, at); if (!p.c.t) bad.push(`${at}: 변동 내용(c.t) 없음`); } });
    (f.left || []).forEach((p) => { const at = `${f.n} ${p.n}`; if (!p.n || !p.t || !p.x) bad.push(`${at}: 이름·직함·내용`); move(p, at); });
    const now = (f.p || []).map((p) => p.n); now.filter((n, i) => now.indexOf(n) !== i || (f.left || []).some((p) => p.n === n)).forEach((n) => bad.push(`${f.n}: ${n} 이 두 번(재직·떠난 사람)`));
  });
  const keys = D.firms.map((f) => f.k); if (new Set(keys).size !== keys.length) bad.push('운용사 키가 겹침');
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log(`gp-korea.json 이상 없음 — 운용사 ${D.firms.length}곳, ${D.firms.reduce((n, f) => n + f.p.length, 0)}명, ${D.asof} 기준`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'cand') cand(arg); else if (cmd === 'check') check(); else { console.error('쓰는 법: node scripts/gp-korea.mjs cand [YYYY-MM-DD] | check'); process.exit(1); }
