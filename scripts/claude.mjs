// KB GIS — Claude API 공통 모듈: 하루 예산 장부(부서 키, 하루 $3 미만) + 호출 도우미
//
// 예산 규칙 — 어떤 경우에도 하루 합계가 $3를 넘지 않게 두 겹으로 막는다.
//  1) 작업별 하루 한도 capOf(job, 날짜) — 월요일은 JOB_CAP(합계 $2.95). 화~일은 월요일에만 도는 작업(weekly·gp·lp)의 몫을
//     수집·형광펜에 돌리고(DAILY_JOBS_CAP), 그날 weekly·gp·lp 를 따로 돌리면 다른 작업 몫을 뺀 나머지만 쓰게 한다(weeklyRoom).
//  1-2) 수집·형광펜은 시간대별 누적 한도(PACE)를 둔다 — 새벽 회차가 다 써서 낮·저녁 기사가 번역되지 않던 것(2026-12 매일)을 막는다.
//  2) 전체 하루 한도 DAILY_CAP($2.70) — 작업 시작 시 장부에 적힌 오늘(KST) 사용액 기준.
//  · 호출 전에 '최대 비용'(입력 추정 + max_tokens 를 모두 쓴다고 가정)을 계산해 남은 한도를 넘으면 부르지 않는다
//    → 호출한 쪽이 무료 엔진(Gemini·구글 번역)으로 넘어간다.
//  · 호출 후 응답의 실제 사용량(usage)으로 비용을 계산해 usage/<KST 날짜>.<작업>.json 에 쌓는다(워크플로가 커밋).
// 단가(1M 토큰당 USD, 2026-12 공시가 — Sonnet 5.6 은 5.5 와 같다). 캐시 쓰기는 입력의 1.25배, 일괄처리(Batch)는 50%.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';

export const PRICES = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cr: 0.01, cw: 0.125 },
  'claude-sonnet-5-6': { in: 2, out: 10, cr: 0.10, cw: 2.5 },
  'claude-sonnet-5-5': { in: 2, out: 10, cr: 0.10, cw: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cr: 0.20, cw: 5 },
  'claude-sonnet-5': { in: 2, out: 10, cr: 0.20, cw: 2.5 },
  'claude-opus-5': { in: 5, out: 25, cr: 0.50, cw: 6.25 },
  'claude-opus-4-8': { in: 5, out: 25, cr: 0.50, cw: 6.25 },
};
const WORST = { in: 10, out: 50, cr: 1, cw: 12.5 };                 // 모르는 모델(서버 폴백 등)은 최상위 단가로
const HAIKU_LONG = { in: 0.50, out: 2.50, cr: 0.05, cw: 0.625 };  // Haiku 5.5 는 프롬프트 10만 토큰 초과분 단가가 다르다

// 작업별 하루 한도(USD). 합계 2.95 < 3.
export const JOB_CAP = { collect: 1.70, weekly: 0.45, gp: 0.25, people: 0.15, hl: 0.20, brief: 0.12, lp: 0.04, test: 0.04 };
export const DAILY_CAP = Math.min(2.7, Number(process.env.LLM_DAILY_CAP) || 2.7);
export const HARD_CAP = 2.95;
export const COLLECT_RUN_CAP = 0.6;                                  // 수집 회차당 상한(하루에 여러 번 돈다)
const DAILY_JOBS_CAP = { collect: 2.10, hl: 0.30 };                  // 화~일: 2.10+0.30+people 0.15+brief 0.12+test 0.04 = 2.71
const WEEKLY_JOBS = ['weekly', 'gp', 'lp'];
const isMonday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
export const capOf = (job, day) => (!isMonday(day) && DAILY_JOBS_CAP[job]) || JOB_CAP[job] || 0;
// 화~일에 weekly·gp·lp 를 돌릴 때(실패 뒤 따라잡기·수동 실행) 쓸 수 있는 금액 — 동시에 돌 수 있는 다른 작업의 남은 몫을 먼저 뺀다
export function weeklyRoom(job, day, spent = {}) {
  const own = Math.max(0, (JOB_CAP[job] || 0) - (spent[job] || 0));
  if (isMonday(day)) return own;
  let total = 0, reserve = 0;
  for (const j of new Set([...Object.keys(JOB_CAP), ...Object.keys(spent)])) {
    const used = spent[j] || 0, left = Math.max(0, capOf(j, day) - used);
    total += used;
    if (j !== job) reserve += j === 'collect' ? Math.min(COLLECT_RUN_CAP, left) : left;
  }
  return Math.max(0, Math.min(own, HARD_CAP - total - reserve));
}
// KST 시각까지 써도 되는 비율(누적). 영문 기사의 40%가 09시 전에, 절반 가까이가 17시 이후에 들어온다(2026-12 최근 14일).
// 20시 전 12% 는 저녁 회차 몫 — 17시대 회차 하나가 남은 몫을 다 써서 밤 기사가 Claude 번역을 못 받던 것(2026-12-23).
const PACE_STEPS = [[9, 0.55], [17, 0.78], [20, 0.88], [24, 1]];
const PACE = { collect: PACE_STEPS, hl: PACE_STEPS };
export const paceOf = (job, hour) => { const t = PACE[job]; return t ? t.find(([h]) => hour < h)[1] : 1; };
// 작업별 모델 — 번역·기사 분석·펀드 정보 추출·인사 추출(people)·아침 브리핑·GP 동향·주간 분석은 Sonnet 5.6, 대량·단순 판독(기관 판독 lp·기사 형광펜 hl)은 Haiku 5.5
// Sonnet 5.6 은 생각하기(thinking)를 끌 수 없다 — between_tools·disabled 는 400. 생각한 토큰도 출력 요금과 max_tokens 에 들어가므로
// 부르는 쪽에서 effort 를 꼭 적고(안 적으면 medium), max_tokens 는 예상 출력의 2배쯤으로 둔다.
export const MODELS = { tr: 'claude-sonnet-5-6', fund: 'claude-sonnet-5-6', analyze: 'claude-sonnet-5-6', weekly: 'claude-sonnet-5-6', brief: 'claude-sonnet-5-6', gp: 'claude-sonnet-5-6', people: 'claude-sonnet-5-6', lp: 'claude-haiku-5-5', hl: 'claude-haiku-5-5' };
// 판단이 거의 필요 없는 대량 작업(번역·추출·분류·GP 동향)의 시스템 프롬프트 끝에 붙인다 — 공식 이전 안내의 문장 그대로.
// 2027-01-02 같은 기사 2건으로 비교: 번역 비용이 5.5(사고 끔)보다 effort low 만 쓰면 약 15%, 이 문장까지 넣으면 약 4% 늘었고 결과는 같았다.
export const QUICK = "Use zero thinking. Go on instinct and reply immediately. Even one line of thinking is too slow. The one exception is arithmetic that takes several steps: always work that out in your thinking, using only numbers. Your reply should still be complete. If you're missing information, look it up before you reply.";

const DIR = new URL('../usage/', import.meta.url);
export const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const kstHour = (ms = Date.now()) => new Date(ms + 9 * 3600e3).getUTCHours();

export function costOf(model, u = {}, batch = false) {
  const inTok = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  const p = model === 'claude-haiku-5-5' && inTok > 100000 ? HAIKU_LONG : PRICES[model] || WORST;
  const c = ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out + (u.cache_read_input_tokens || 0) * p.cr + (u.cache_creation_input_tokens || 0) * p.cw) / 1e6;
  return batch ? c / 2 : c;
}
// 입력 토큰 보수적 추정(한글이 섞인 글은 글자 2~3개가 토큰 1개 안팎)
// 입력 토큰 어림 — 일부러 넉넉하게(실측: 주간 프롬프트 한글 2.0만·ASCII 9.1만자 = 6.68만 토큰 → 이 식으로 7.3만).
// 한글은 글자당 약 1토큰, JSON·id·숫자가 많은 ASCII 는 1.8자당 1토큰으로 본다(영문 산문은 실제로 더 적게 든다).
export const estTokens = (s) => {
  const t = String(s || ''); let han = 0, asc = 0;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c < 128) asc++; else if (c >= 0xac00 && c <= 0xd7a3) han++; }
  return Math.ceil(han * 1.1 + (t.length - han - asc) + asc / 1.8);
};
export const maxCost = (model, text, maxTokens, batch = false) => costOf(model, { input_tokens: estTokens(text), output_tokens: maxTokens }, batch);

// 예산 열기 — 작업 시작 때 한 번. runCap: 이번 회차 상한(하루에 여러 번 도는 수집용)
export async function openBudget(job, { runCap = Infinity } = {}) {
  const day = kstDay();
  let files = [];
  try { files = await readdir(DIR); } catch {}
  let spentToday = 0, mine = null; const spent = {};
  for (const f of files.filter((x) => x.startsWith(day + '.') && x.endsWith('.json'))) {
    try { const j = JSON.parse(await readFile(new URL(f, DIR), 'utf8')); spentToday += j.cost || 0; spent[j.job] = j.cost || 0; if (j.job === job) mine = j; } catch {}
  }
  const rec = mine || { day, job, cost: 0, calls: 0, skipped: 0, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, byModel: {} };
  const startJob = rec.cost, dayCap = capOf(job, day);
  const cap = WEEKLY_JOBS.includes(job) ? startJob + weeklyRoom(job, day, spent) : dayCap * paceOf(job, kstHour());
  let run = 0;
  return {
    day, job, cap,
    remaining() { return Math.max(0, Math.min(DAILY_CAP - spentToday - run, cap - startJob - run, runCap - run)); },
    allow(est) { if (est <= this.remaining()) return true; rec.skipped++; return false; },
    add(model, usage = {}, cost) {
      run += cost; rec.cost = Math.round((rec.cost + cost) * 1e6) / 1e6; rec.calls++;
      rec.tokens.in += usage.input_tokens || 0; rec.tokens.out += usage.output_tokens || 0;
      rec.tokens.cacheRead += usage.cache_read_input_tokens || 0; rec.tokens.cacheWrite += usage.cache_creation_input_tokens || 0;
      rec.byModel[model] = Math.round(((rec.byModel[model] || 0) + cost) * 1e6) / 1e6;
      // 호출마다 바로 장부에 적는다 — 작업이 중간에 죽거나 시간 초과로 끊겨도 쓴 돈이 남도록
      try { rec.updatedAt = new Date().toISOString(); mkdirSync(DIR, { recursive: true }); writeFileSync(new URL(`${day}.${job}.json`, DIR), JSON.stringify(rec, null, 1) + '\n'); } catch {}
    },
    spentRun: () => run,
    async save() {
      if (!rec.calls && !rec.skipped) return;
      rec.updatedAt = new Date().toISOString();
      await mkdir(DIR, { recursive: true });
      await writeFile(new URL(`${day}.${job}.json`, DIR), JSON.stringify(rec, null, 1) + '\n');
    },
    summary() {
      return `claude[${job}] 이번 회차 $${run.toFixed(4)} · 오늘 ${job} $${rec.cost.toFixed(4)}/$${cap.toFixed(2)}${cap < dayCap ? `(하루 $${dayCap.toFixed(2)} 중 지금까지 쓸 수 있는 몫)` : ''} · 오늘 전체 $${(spentToday - startJob + rec.cost).toFixed(4)}/$${DAILY_CAP}`
        + `${rec.skipped ? ` · 한도로 건너뜀 ${rec.skipped}회` : ''}`;
    },
  };
}

let client = null, Anthropic = null, OFF = '';
async function sdk() {
  if (!client) { ({ default: Anthropic } = await import('@anthropic-ai/sdk')); client = new Anthropic(); }
  return client;
}
export const claudeReady = () => !!process.env.ANTHROPIC_API_KEY && !OFF;

// 한 번 묻기 → { text, json, model, cost } | null(키 없음·한도 초과·거절·오류 → 호출한 쪽이 다른 엔진으로)
//  schema: JSON 스키마를 주면 구조화 출력(output_config.format)으로 받아 json 에 파싱해 둔다
//  fallbacks: 안전 분류기가 거절하면 서버가 다른 모델로 이어서 답하게 한다(Opus 5.5 기본 권장)
export async function ask(budget, { model, system, prompt, maxTokens, effort, thinking, schema, fallbacks, stream }) {
  if (!claudeReady() || !budget) return null;
  if (!budget.allow(maxCost(model, (system || '') + prompt, maxTokens))) return null;
  const c = await sdk();
  const req = { model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
  if (system) req.system = system;
  const oc = {};
  if (effort) oc.effort = effort;
  if (schema) oc.format = { type: 'json_schema', schema };
  if (Object.keys(oc).length) req.output_config = oc;
  if (thinking) req.thinking = thinking;
  const run = async (withFallback) => {
    if (withFallback) {
      const b = { ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
      return stream ? c.beta.messages.stream(b).finalMessage() : c.beta.messages.create(b);
    }
    return stream ? c.messages.stream(req).finalMessage() : c.messages.create(req);
  };
  try {
    let msg;
    try { msg = await run(!!fallbacks); } catch (e) {
      if (fallbacks && e instanceof Anthropic.BadRequestError) msg = await run(false);   // 폴백 미지원 시 그대로
      else throw e;
    }
    // 서버 폴백으로 다른 모델이 이어 답했으면 두 단가 중 비싼 쪽으로 계산(과소 계상 방지)
    const cost = Math.max(costOf(model, msg.usage), costOf(msg.model || model, msg.usage));
    budget.add(msg.model || model, msg.usage, cost);
    if (msg.stop_reason === 'refusal') return null;
    // 끝내 스키마에 맞추지 못한 답(200 으로 온다)은 잘린 JSON 일 수 있어 통째로 버린다 — json 이 null 이면 부른 쪽이 형식 오류로 다룬다
    const bad = msg.stop_reason === 'schema_enforcement_failed';
    if (bad) console.warn(`claude ${model}: 스키마에 맞는 답을 내지 못해 버림`);
    const text = bad ? '' : msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let json = null;
    if (schema) { try { json = JSON.parse(text); } catch {} }
    return { text, json, model: msg.model || model, cost, stop: msg.stop_reason };
  } catch (e) {
    if (Anthropic && (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)) { OFF = `${e.status}`; console.warn(`claude 인증 오류(${e.status}) — 이번 회차는 무료 엔진으로`); }
    else if (Anthropic && e instanceof Anthropic.RateLimitError) { OFF = '429'; console.warn('claude 429(요청 한도) — 이번 회차는 무료 엔진으로'); }
    else if (Anthropic && e instanceof Anthropic.BadRequestError) console.warn(`claude 400 ${model}: ${String(e.message || '').slice(0, 200)}`);
    else console.warn(`claude 오류 ${model}: ${e.status || ''} ${String(e.message || e).slice(0, 160)}`);
    return null;
  }
}

// 일괄처리(Batch, 50% 할인) — 급하지 않은 주간 작업용. items: [{ id, prompt, system?, maxTokens, schema? }]
// 예산 안에 드는 앞쪽 항목만 보낸다(보낸 개수는 결과의 sent). waitMin 안에 끝나지 않으면 취소하고 끝난 것만 받는다(같은 회차에 정산).
export async function askBatch(budget, items, { model, effort, thinking, waitMin = 45 } = {}) {
  const out = new Map();
  out.sent = 0;
  if (!claudeReady() || !budget || !items.length) return out;
  let room = budget.remaining();
  const send = [];
  for (const it of items) {
    const est = maxCost(model, (it.system || '') + it.prompt, it.maxTokens, true);
    if (est > room) break;
    room -= est; send.push(it);
  }
  if (!send.length) { budget.allow(Infinity); return out; }
  out.sent = send.length;
  const c = await sdk();
  const params = (it) => {
    const p = { model, max_tokens: it.maxTokens, messages: [{ role: 'user', content: it.prompt }] };
    if (it.system) p.system = it.system;
    const oc = {};
    if (effort) oc.effort = effort;
    if (it.schema) oc.format = { type: 'json_schema', schema: it.schema };
    if (Object.keys(oc).length) p.output_config = oc;
    if (thinking) p.thinking = thinking;
    return p;
  };
  try {
    let batch = await c.messages.batches.create({ requests: send.map((it) => ({ custom_id: it.id, params: params(it) })) });
    const until = Date.now() + waitMin * 60e3;
    let canceled = false;
    while (batch.processing_status !== 'ended') {
      if (!canceled && Date.now() > until) { canceled = true; console.warn(`batch ${batch.id}: ${waitMin}분 안에 끝나지 않아 취소 — 끝난 항목만 반영`); await c.messages.batches.cancel(batch.id); }
      await new Promise((r) => setTimeout(r, 20000));
      batch = await c.messages.batches.retrieve(batch.id);
    }
    for await (const r of await c.messages.batches.results(batch.id)) {
      if (r.result.type !== 'succeeded') continue;
      const msg = r.result.message;
      const cost = Math.max(costOf(model, msg.usage, true), costOf(msg.model || model, msg.usage, true));
      budget.add(msg.model || model, msg.usage, cost);
      if (msg.stop_reason === 'refusal' || msg.stop_reason === 'schema_enforcement_failed') continue;
      const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      let json = null;
      try { json = JSON.parse(text); } catch {}
      out.set(r.custom_id, { text, json });
    }
  } catch (e) {
    console.warn(`claude batch 오류: ${e.status || ''} ${String(e.message || e).slice(0, 160)}`);
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('claude.mjs') && process.argv.includes('--selftest')) {
  const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
  const mon = '2026-12-21', tue = '2026-12-22', sum = (day, jobs) => jobs.reduce((t, j) => t + capOf(j, day), 0);
  ok(sum(mon, Object.keys(JOB_CAP)) <= HARD_CAP + 1e-9, '월요일 합계');
  ok(sum(tue, Object.keys(JOB_CAP).filter((j) => !WEEKLY_JOBS.includes(j))) <= HARD_CAP, '화~일 합계');
  ok(capOf('collect', tue) === 2.10 && capOf('collect', mon) === 1.70, '요일별 수집 한도');
  ok(weeklyRoom('weekly', mon, {}) === 0.45 && weeklyRoom('weekly', tue, { collect: 0.6 }) === 0.45, '화요일 아침 따라잡기는 그대로');
  ok(weeklyRoom('weekly', tue, { collect: 2.1, hl: 0.3, people: 0.15 }) < 0.45, '늦은 시각에는 줄어듦');
  for (const c of [0, 0.5, 1, 1.5, 2.1]) for (const h of [0, 0.3]) {
    const w = weeklyRoom('weekly', tue, { collect: c, hl: h }), rest = Math.min(COLLECT_RUN_CAP, 2.1 - c) + (0.3 - h) + 0.15 + 0.12 + 0.04;
    ok(w === 0 || c + h + w + rest <= HARD_CAP + 1e-9, `동시 실행 합계 ${c}/${h}`);
  }
  ok(paceOf('collect', 8) === 0.55 && paceOf('collect', 9) === 0.78 && paceOf('hl', 17) === 0.88 && paceOf('collect', 19) === 0.88 && paceOf('collect', 20) === 1 && paceOf('collect', 23) === 1 && paceOf('brief', 3) === 1, '시간대 누적 한도');
  console.log('claude budget selftest: ok');
}
