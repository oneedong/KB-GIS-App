// sw.js 의 CACHE 버전을 화면 파일(SHELL) 내용으로 계산해 적는다 — 화면 파일은 기기 저장본으로 바로 열리므로
// 버전이 안 바뀌면 새 화면이 반영되지 않는다. 손으로 올리다 빠뜨리지 않게 'npm run build' 가 함께 돌린다.
//   node scripts/sw-version.mjs            sw.js 고쳐 쓰기
//   node scripts/sw-version.mjs --check    맞는지만 확인(틀리면 종료 코드 1)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const list = [...sw.slice(sw.indexOf('const SHELL = ['), sw.indexOf('];', sw.indexOf('const SHELL = ['))).matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);
const re = /^const CACHE = 'kbgis-[^']*';/m;
if (!list.length || !re.test(sw)) { console.error('sw.js 에서 SHELL·CACHE 를 찾지 못했습니다'); process.exit(1); }
const h = createHash('sha256').update(sw.replace(re, ''));             // sw.js 자체가 바뀌어도 새 버전
for (const f of list) h.update(f).update(readFileSync(new URL(f, root)));
const line = `const CACHE = 'kbgis-${h.digest('hex').slice(0, 10)}';`;
if (sw.match(re)[0] === line) console.log('sw.js 버전 맞음:', line);
else if (process.argv.includes('--check')) { console.error(`sw.js 의 CACHE 가 화면 파일과 맞지 않습니다 — npm run build 를 돌려 함께 올려 주세요 (${line})`); process.exit(1); }
else { writeFileSync(new URL('sw.js', root), sw.replace(re, line)); console.log('sw.js 버전 갱신:', line); }
