"use strict";
// @ts-nocheck
/*
 * KB GIS — 기사 전문 불러오기·정제 (브라우저)
 *
 * 1) 수집기가 확보한 전문: bodies/<id>.json (가장 빠르고 정확)
 * 2) 없으면 공개 CORS 프록시로 원문 페이지를 받아 브라우저에서 추출
 *    - Mozilla Readability(vendor/readability.js)로 본문 컨테이너를 찾고
 *    - article-clean.js(수집기와 같은 규칙)로 광고·관련기사·바이라인·사진설명·
 *      저작권 꼬리 등 기사와 무관한 텍스트를 걷어낸다.
 * 3) 받은 전문은 세션·localStorage 에 캐시해 다시 열 때 즉시 표시한다.
 */
// ─── 캐시 ───────────────────────────────────────────────────
const LS_BODY_KEY = 'kbgis.bodies';
const bodyCache = {};
const bodyStore = {
    get(id) { try {
        const m = JSON.parse(localStorage.getItem(LS_BODY_KEY) || '{}');
        return (m[id] && m[id].b) || '';
    }
    catch {
        return '';
    } },
    set(id, body) {
        try {
            const m = JSON.parse(localStorage.getItem(LS_BODY_KEY) || '{}');
            m[id] = { b: body, t: Date.now() };
            const ks = Object.keys(m);
            if (ks.length > 150)
                ks.sort((a, b) => m[a].t - m[b].t).slice(0, ks.length - 150).forEach((k) => { delete m[k]; });
            localStorage.setItem(LS_BODY_KEY, JSON.stringify(m));
        }
        catch { /* 저장 공간 부족 등은 무시 */ }
    },
};
// ─── 정제 규칙 (article-clean.js 가 없을 때도 최소한 동작하도록 보조 규칙 유지) ──
const FOOTER_RE = /저작권법?|무단\s*(?:사용|전재|복사|배포)|재배포\s*금지|등록번호|사업자등록번호|등록일자|발행일자|발행인|편집인|정보보호\s*책임자|청소년\s*보호책임자|고충처리인|대표전화|보도원칙|반론이나\s*정정|추후보도/;
const RELATED_RE = /관련\s*기사|많이\s*본\s*뉴스|인기\s*기사|추천\s*기사|함께\s*본\s*기사|핫\s*클릭|실시간\s*뉴스|이\s*시각\s*(?:추천|인기|주요)|화제의\s*뉴스|기자\s*구독|댓글\s*정책/;
const SITE_BOILER = /No\.?1\s*종합|종합\s*경제지|빠르고,?\s*정확하게|정확하게\s*전달|대한민국\s*(대표|No\.?1)/;
const DEAD_PAGE_RE = /존재하지\s*않는\s*(?:링크|기사|페이지)|삭제된\s*기사|삭제\s*되었거나|기사를\s*찾을\s*수\s*없|페이지를\s*찾을\s*수\s*없|요청하신\s*페이지|page\s*not\s*found|404\s*not\s*found/i;
function isSentencey(s) {
    const t = String(s).trim();
    if (/(?:다|요)\.["'”’]?\s*$|[.!?]["'”’]?\s*$/.test(t))
        return true;
    return t.length > 160 && /(?:다|요)\.|[.!?]/.test(t);
}
function looksJunky(s) {
    if (!s)
        return false;
    const t = String(s);
    if (SITE_BOILER.test(t.slice(0, 140)))
        return true;
    const ell = (t.match(/…|\.\.\./g) || []).length;
    return ell >= 4 && t.length < 3500;
}
// 문단 배열 정제 — 공용 규칙(ArticleClean) 우선
function cleanParas(paras, title) {
    const list = (paras || []).map((p) => String(p || '').trim()).filter(Boolean);
    if (typeof ArticleClean !== 'undefined')
        return ArticleClean.clean(list, { title }).paragraphs;
    return list.filter((p) => !FOOTER_RE.test(p) && !RELATED_RE.test(p.slice(0, 24)));
}
function cleanBodyText(text, title) {
    return cleanParas(String(text || '').replace(/\r/g, '').split(/\n+/), title).join('\n\n');
}
// ─── 원문 HTML → 본문 ────────────────────────────────────────
// JSON-LD 본문 / Readability / <p> 모음 세 후보를 정제해 가장 충실한 것을 쓴다.
function parseArticleHtml(html, title) {
    try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const cands = [];
        // (1) JSON-LD articleBody
        for (const el of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
            let data;
            try {
                data = JSON.parse(el.textContent);
            }
            catch {
                continue;
            }
            const nodes = [];
            const push = (x) => { if (Array.isArray(x))
                x.forEach(push);
            else if (x && typeof x === 'object')
                nodes.push(x); };
            push(Array.isArray(data) ? data : (data['@graph'] || data));
            for (const n of nodes) {
                if (n.articleBody && String(n.articleBody).trim().length > 120)
                    cands.push({ w: 1, p: cleanParas(String(n.articleBody).split(/\n+/), title) });
            }
        }
        // (2) Readability — 본문 컨테이너 추출(광고·위젯 블록 배제)
        if (typeof Readability !== 'undefined') {
            try {
                const art = new Readability(doc.cloneNode(true), { charThreshold: 200 }).parse();
                if (art && art.content) {
                    const d2 = new DOMParser().parseFromString(`<div id="kbgis-root">${art.content}</div>`, 'text/html');
                    const root = d2.getElementById('kbgis-root');
                    const blocks = (typeof ArticleClean !== 'undefined') ? ArticleClean.paragraphsFromNode(root) : Array.from(root.querySelectorAll('p')).map((p) => p.textContent);
                    const rp = cleanParas(blocks, title);
                    cands.push({ w: rp.length >= 2 ? 1.3 : 1, p: rp }); // 읽기 모드 엔진 결과 우선
                }
            }
            catch { /* 다음 후보로 */ }
        }
        // (3) 본문 컨테이너의 <p> (최후 수단)
        const scopes = Array.from(doc.querySelectorAll('article, [itemprop~="articleBody"], [class*="article"], [id*="article"], [class*="news_"], [class*="view_"], [class*="content"]'));
        let best = null, bestLen = 0;
        for (const sc of scopes) {
            const len = Array.from(sc.querySelectorAll('p')).reduce((n, p) => n + p.textContent.trim().length, 0);
            if (len > bestLen) {
                bestLen = len;
                best = sc;
            }
        }
        const ps = Array.from((bestLen > 250 ? best : doc).querySelectorAll('p')).map((p) => p.textContent.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 30 && isSentencey(s));
        if (ps.length)
            cands.push({ w: 0.8, p: cleanParas(ps, title) });
        let pick = null, score = -1;
        for (const { w, p: c } of cands) {
            const sc = (c.join('').length + Math.min(c.length, 10) * 40) * w;
            if (sc > score) {
                score = sc;
                pick = c;
            }
        }
        const out = pick ? pick.join('\n\n').slice(0, 12000) : '';
        return looksJunky(out) ? '' : out;
    }
    catch {
        return '';
    }
}
// r.jina.ai 리더 출력(마크다운) → 문단
function parseReaderText(t) {
    if (!t)
        return '';
    const s = String(t)
        .replace(/^(Title|URL Source|Published Time|Warning):.*$/gm, '')
        .replace(/^Markdown Content:\s*$/m, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
    const paras = s.split(/\n{2,}/).map((x) => x.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
        .filter((x) => x.length > 30 && !/^[#>*\-|=]/.test(x) && /[가-힣a-zA-Z]{5,}/.test(x) && isSentencey(x));
    const out = cleanParas(paras).join('\n\n').slice(0, 12000);
    return looksJunky(out) ? '' : out;
}
// 응답 바이트 → 문자열 (EUC-KR 등 인코딩 감지 — 국내 언론사 일부는 아직 EUC-KR)
function decodeBytes(buf, contentType) {
    const bytes = new Uint8Array(buf);
    let cs = (String(contentType || '').match(/charset=["']?([\w-]+)/i) || [])[1] || '';
    if (!cs) {
        const head = new TextDecoder('latin1').decode(bytes.slice(0, 4096));
        cs = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || '';
    }
    cs = cs.toLowerCase();
    if (/^(?:euc-?kr|ks_c_5601-1987|cp949|x-windows-949|ms949)$/.test(cs))
        cs = 'euc-kr';
    try {
        return new TextDecoder(cs || 'utf-8').decode(bytes);
    }
    catch {
        return new TextDecoder('utf-8').decode(bytes);
    }
}
// 공개 CORS 프록시 — 모두 동시에 시도해 가장 먼저 성공한 본문을 쓴다.
const CORS_PROXIES = [
    { mk: (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u), kind: 'html' },
    { mk: (u) => 'https://r.jina.ai/' + u, kind: 'text' },
    { mk: (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u), kind: 'html' },
    { mk: (u) => 'https://api.codetabs.com/v1/proxy/?quest=' + encodeURIComponent(u), kind: 'html' },
];
async function fetchBodyViaProxies(url, signal, title) {
    let sawDead = false;
    const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));
    const attempt = async (p) => {
        const r = await Promise.race([fetch(p.mk(url), { signal }), timeout(7000)]);
        if (!r.ok)
            throw new Error('http');
        const raw = p.kind === 'text'
            ? await Promise.race([r.text(), timeout(5000)])
            : decodeBytes(await Promise.race([r.arrayBuffer(), timeout(5000)]), r.headers.get('content-type'));
        const body = p.kind === 'text' ? parseReaderText(raw) : parseArticleHtml(raw, title);
        // 프록시가 다른 페이지(메인·다른 기사)를 돌려준 경우를 걸러낸다 — 제목 핵심어가 본문에 있어야 한다
        if (body && body.length > 120 && titleOk(title, body))
            return body;
        if (DEAD_PAGE_RE.test(String(raw).slice(0, 8000)))
            sawDead = true;
        throw new Error('empty');
    };
    const attempts = CORS_PROXIES.map((p) => attempt(p));
    try {
        const body = typeof Promise.any === 'function'
            ? await Promise.any(attempts)
            : await new Promise((res, rej) => { let left = attempts.length; attempts.forEach((a) => a.then(res, () => { if (--left === 0)
                rej(new Error('all')); })); });
        return { body, dead: false };
    }
    catch {
        return { body: '', dead: sawDead };
    }
}
// 기사 전문 로드 — 캐시 → bodies/ → 프록시 순
// 제목-본문 일치 검사(수집기와 같은 규칙)
const titleOk = (title, body) => (typeof ArticleClean === 'undefined' || !ArticleClean.matchesTitle) ? true : ArticleClean.matchesTitle(title, body);
// 영문 기사 번역(수집기가 문단 단위로 저장): { n: 번역된 앞 문단 수, p: [한국어 문단…] }
const koCache = {};
// 수집기가 Claude 로 골라 둔 문단별 핵심 구절(bodies/<id>.json 의 hl: { p: 구절, k: 읽은 문단 앞 20자 })
const hlCache = {};
// 수집기가 저장해 둔 본문 파일 — 같은 기사를 동시에 두 번 받지 않도록 진행 중 요청을 공유한다
const archivePending = {};
function fetchArchiveBody(sel) {
    if (!sel || !sel.b)
        return Promise.resolve(null);
    if (!archivePending[sel.id]) {
        archivePending[sel.id] = fetch(`./bodies/${sel.id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            .then((j) => {
            if (!j || !j.body) {
                delete archivePending[sel.id];
                return null;
            }
            const b = j.ko ? String(j.body).trim() : cleanBodyText(j.body, sel.ko);
            if (!titleOk(sel.ko, b))
                return null; // 제목과 무관한 본문은 쓰지 않음
            bodyCache[sel.id] = b;
            if (j.ko && Array.isArray(j.ko.p))
                koCache[sel.id] = j.ko;
            if (j.hl && Array.isArray(j.hl.p))
                hlCache[sel.id] = j.hl;
            return b;
        });
    }
    return archivePending[sel.id];
}
// 목록이 뜨면 위쪽 기사들의 본문 파일을 미리 받아 둔다(탭하면 바로 열림)
function prefetchBodies(list, n = 24) {
    const run = () => (list || []).filter((a) => a.b && !bodyCache[a.id]).slice(0, n).forEach((a, i) => setTimeout(() => fetchArchiveBody(a), i * 120));
    if (typeof requestIdleCallback === 'function')
        requestIdleCallback(run, { timeout: 3000 });
    else
        setTimeout(run, 1200);
}
async function loadArticleBody(sel, signal) {
    if (bodyCache[sel.id] && (!sel.tr || koCache[sel.id]))
        return { body: bodyCache[sel.id], ko: koCache[sel.id] || null, hl: hlCache[sel.id] || null, src: 'cache' };
    const stored = !sel.tr && bodyStore.get(sel.id);
    if (stored && titleOk(sel.ko, stored)) {
        bodyCache[sel.id] = stored;
        return { body: stored, src: 'cache' };
    }
    if (sel.b) {
        const b = await fetchArchiveBody(sel);
        if (b)
            return { body: b, ko: koCache[sel.id] || null, hl: hlCache[sel.id] || null, src: 'archive' };
    }
    if (!sel.url || /news\.google\.com/i.test(sel.url) || !/^https?:\/\//i.test(sel.url))
        return { body: '', src: '' };
    const r = await fetchBodyViaProxies(sel.url, signal, sel.ko);
    if (r.body) {
        bodyCache[sel.id] = r.body;
        bodyStore.set(sel.id, r.body);
    }
    return { body: r.body, dead: r.dead, src: r.body ? 'live' : '' };
}
// 본문 문자열 → 읽기 좋은 문단 배열. 개행이 없는 옛 본문은 2~3문장씩 묶는다.
function toParagraphs(text, title) {
    if (!text)
        return [];
    let t = String(text).replace(/\r/g, '').trim();
    t = t.replace(/(다\.|요\.)(?=[가-힣A-Za-z"'‘“])/g, '$1 '); // "…했다.다음" 붙음 정리
    let paras = /\n/.test(t) ? t.split(/\n+/) : [t];
    // 한 덩어리 본문은 문장 단위로 쪼개 문단을 만든다
    paras = paras.flatMap((p) => {
        if (p.length < 420)
            return [p];
        const ss = splitSentences(p);
        const out = [];
        let buf = [];
        for (const s of ss) {
            buf.push(s);
            if (buf.length >= 3 || buf.join(' ').length > 220) {
                out.push(buf.join(' '));
                buf = [];
            }
        }
        if (buf.length)
            out.push(buf.join(' '));
        return out;
    });
    paras = cleanParas(paras, title);
    // 마지막 문단이 문장 중간에서 끊긴 리드면 말줄임 표시
    if (paras.length) {
        const last = paras[paras.length - 1];
        if (last.length <= 160 && !isSentencey(last) && !/…$/.test(last))
            paras[paras.length - 1] = last.replace(/[\s·,]+$/, '') + '…';
    }
    return paras;
}
// ─── 핵심 문장 (형광펜) ─────────────────────────────────────
// 금액·비율 + 출자/인수/선임 같은 행위 + 기사 주체 기관이 함께 있는 문장이 핵심이다.
const AMOUNT_RE = /[\d,.]+\s*(?:조|억|만)\s*(?:원|달러|유로|파운드|엔)|\$\s?[\d,.]+\s*(?:billion|million|bn|mn|m\b|b\b)?|€\s?[\d,.]+|£\s?[\d,.]+|[\d.]+\s*%|[\d,.]+\s*(?:billion|million)\b|[\d,.]+\s*bp\b/i;
const KEY_ACTION_RE = /출자|약정|커밋|결성|클로징|클로즈|조성|모집|인수|매각|매입|투자하|투자한다|투자했|선임|임명|내정|취임|영입|증자|자본\s*확충|배정|배분|계약|체결|확보|돌파|기록했|급증|급감|확대|철회|무산|합의|출범|설립|진출|선정|final\s*close|acquir|invest|appoint|raise[sd]?|commit/i;
function scoreKeySentence(s, inst) {
    let sc = 0;
    if (AMOUNT_RE.test(s))
        sc += 3;
    if (KEY_ACTION_RE.test(s))
        sc += 2;
    if (inst && inst !== '출처 미상' && s.includes(inst))
        sc += 1;
    if (/CIO|기금이사|운용본부장|최고투자책임자/.test(s))
        sc += 1;
    return sc;
}
// 문장 나누기 — 구형 iOS 사파리에서도 동작하도록 lookbehind 정규식을 쓰지 않는다.
// "3.5%", "U.S." 같은 약어 속 마침표에서는 자르지 않는다(마침표 뒤 공백 + 다음 글자가 있어야 끊음).
function splitSentences(p) {
    return String(p)
        .replace(/(다\.|요\.|[.!?。]["'”’)]?)\s+(?=[가-힣A-Z0-9"'“‘(\[])/g, '$1\u0001')
        .split('\u0001').map((s) => s.trim()).filter(Boolean);
}
// 문단별 핵심 주제 — 문단마다 '누가 무엇을 (얼마에) 했나'를 담은 절 하나만 돌려준다.
// 문장을 절(쉼표·연결어미 기준)로 나눠 금액·행위어·주체가 모인 절을 고르고, 앞뒤의
// 접속어('한편', 'Meanwhile')와 전달 표현('~고 밝혔다', 'the company said')은 뺀다.
// 금액·행위어가 없는 문단은 첫 문장(주제문)의 핵심 절을 쓴다.
const TOPIC_ACTION_RE = new RegExp(KEY_ACTION_RE.source + '|대출|주선|펀딩|리파이낸싱|상장|철수|clos(?:e[sd]?|ing)|acquisition|sold|sells?|selling|launch(?:e[sd])?|rais(?:e[sd]?|ing)|hard cap|hires?|hired|named|merg(?:e[sd]?|er)|lend(?:s|ing)?|loans?|financ(?:e[sd]?|ing)|deploy', 'i');
const TREND_RE = /늘|증가|감소|줄|확대|축소|최고|최대|최저|급증|급감|상승|하락|부상|record|surge|jump|soar|slump|fell|declin|grew|growth|largest|biggest/i;
const KO_LEAD_RE = /^(?:한편|또한|또|특히|이에\s*따라|이어|아울러|이와\s*함께|그러면서|다만|이번에|앞서|현재|최근|실제로|이로써|이에|이를\s*통해)\s*,?\s*/;
const KO_SRC_RE = /^[^,]{0,40}(?:에\s*따르면|업계에\s*따르면)\s*,?\s*/;
const KO_TAIL_RE = /(?:다|라)?고\s*(?:밝혔|전했|말했|설명했|덧붙였|강조했|언급했|발표했)다?\.?$|(?:것으로|것이라고)\s*(?:알려졌|전해졌|파악됐|예상됐|보인)다?\.?$|(?:것)?이라고\s*(?:밝혔|말했)다?\.?$/;
const EN_LEAD_RE = /^(?:Meanwhile|Additionally|In addition|Separately|However|Also|Further(?:more)?|Moreover|Earlier|Last (?:week|month|year)|This (?:week|month)|On (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))\s*,?\s*/i;
const EN_TAIL_RE = /,?\s*(?:according to [^,]{2,60}|(?:the (?:company|firm|group|fund|manager)|it|he|she|they|[A-Z][\w.&'’-]*(?:\s[A-Z][\w.&'’-]*){0,3}) (?:said|says|announced|noted|added)(?: (?:on|in) [\w ,]{2,30})?)\.?$/;
function clauseSpans(s, ko) {
    const re = ko
        ? /,\s+|;\s+|(?<=[가-힣])(?:으며|며|면서|지만|는데|으나|했고|하고|되고|됐고|이고)\s+(?!있|싶|나서|말았)/g
        : /,\s+(?!(?:which|who|Inc|Ltd|LLC|LP|L\.P)\b)|;\s+|\s+[—–]\s+|\s+(?:while|whereas|but)\s+/g;
    const out = [];
    let last = 0, m;
    // 괄호 안에서는 자르지 않는다
    const depth = (i) => { let d = 0; for (let k = 0; k < i; k++) {
        if (s[k] === '(' || s[k] === '[')
            d++;
        else if ((s[k] === ')' || s[k] === ']') && d > 0)
            d--;
    } return d; };
    while ((m = re.exec(s))) {
        if (depth(m.index))
            continue;
        const end = m.index + (ko && /^[가-힣]/.test(m[0]) ? m[0].trimEnd().length : 0);
        if (end - last >= 6) {
            out.push([last, end]);
            last = m.index + m[0].length;
        }
    }
    out.push([last, s.length]);
    return out.filter(([a, b]) => b - a >= 4);
}
// 회사 연혁·일반 소개·출처 표현 — 형광펜 후보에서 감점
const BOILER_RE = /설립(?:된|했|한)|창업|본사를\s*둔|본사는|에\s*따르면|라고\s*밝혔|founded in|headquartered|is a (?:leading|global|privately)|according to|said in a statement/i;
// 절 하나를 뜻이 통하는 구절로 다듬는다 → [시작, 끝](문장 안 위치) 또는 null
function tidySpan(s, a, b, ko) {
    // 너무 짧은 절은 옆 절까지 붙여 뜻이 통하게
    if (b - a < (ko ? 14 : 30)) {
        const sp = clauseSpans(s, ko);
        const k = sp.findIndex(([x]) => x === a);
        if (k >= 0 && sp[k + 1])
            b = sp[k + 1][1];
        else if (k > 0)
            a = sp[k - 1][0];
    }
    let seg = s.slice(a, b);
    const trimL = (re) => { const m = seg.match(re); if (m && m[0].length < seg.length - 8) {
        a += m[0].length;
        seg = seg.slice(m[0].length);
    } };
    const trimR = (re) => { const m = seg.match(re); if (m && m.index > 8) {
        b = a + m.index;
        seg = seg.slice(0, m.index);
    } };
    if (ko) {
        trimL(KO_SRC_RE);
        trimL(KO_LEAD_RE);
        trimR(KO_TAIL_RE);
    }
    else {
        trimL(EN_LEAD_RE);
        trimR(EN_TAIL_RE);
    }
    // 앞뒤 문장부호·짝 없는 괄호 정리
    const l0 = seg.length - seg.replace(/^[\s,“"‘'(\[]+/, '').length;
    a += l0;
    seg = seg.slice(l0);
    seg = seg.replace(/[\s,.;:”"’'\]]+$/, '');
    b = a + seg.length;
    const open = (seg.match(/\(/g) || []).length, close = (seg.match(/\)/g) || []).length;
    if (open > close) {
        const k = s.indexOf(')', b);
        if (k > 0 && k - b < 30)
            b = k + 1;
        else {
            b = a + seg.lastIndexOf('(');
        }
        seg = s.slice(a, b).replace(/[\s,]+$/, '');
        b = a + seg.length;
    }
    const cap = ko ? 64 : 120;
    if (seg.length > cap && ko) {
        // 한국어는 서술어가 끝에 오므로 끝을 살리고, 앞은 조사 뒤(주어·목적어 경계)에서 시작한다
        let x0 = seg.length - cap;
        x0 = Math.max(0, x0 - 12);
        const win = seg.slice(x0, x0 + 40);
        const pm = win.match(/[가-힣)](?:은|는|이|가|을|를|에서|에게|에|으로|로|와|과|의|도)\s/);
        if (pm)
            x0 += pm.index + pm[0].length;
        else {
            while (x0 < seg.length && !/\s/.test(seg[x0 - 1]))
                x0++;
        }
        a += x0;
        seg = seg.slice(x0);
        b = a + seg.length;
    }
    else if (seg.length > cap) {
        // 너무 길면 금액·행위어가 있는 쪽을 단어 경계에서 자른다
        const m = seg.match(AMOUNT_RE) || seg.match(TOPIC_ACTION_RE);
        const mid = m ? m.index + m[0].length / 2 : 0;
        let x0 = Math.max(0, Math.min(seg.length - cap, Math.round(mid - cap / 2)));
        while (x0 > 0 && !/\s/.test(seg[x0 - 1]))
            x0--;
        let x1 = Math.min(seg.length, x0 + cap);
        while (x1 < seg.length && !/\s/.test(seg[x1]))
            x1++;
        a += x0;
        seg = seg.slice(x0, x1).replace(/[\s,.;:]+$/, '');
        b = a + seg.length;
    }
    return seg.length < 6 ? null : [a, b];
}
// 문단별 핵심 구절(규칙) — 최대 2개 [[시작, 끝], …](문단 안 위치, 앞에서부터).
// 첫 구절은 점수가 가장 높은 절, 두 번째는 다른 문장에서 금액·행위어가 함께 있는 등 충분히 중요한 절만.
function keyPhrases(p, inst, max = 2) {
    const text = String(p || '');
    if (text.length < 40)
        return [];
    const ko = /[가-힣]/.test(text);
    const sents = [];
    let cur = 0;
    for (const s of splitSentences(text)) {
        const at = text.indexOf(s, cur);
        if (at < 0)
            continue;
        sents.push({ s, at });
        cur = at + s.length;
    }
    const cands = [];
    sents.forEach((x, si) => {
        for (const [a, b] of clauseSpans(x.s, ko)) {
            const c = x.s.slice(a, b);
            let sc = (AMOUNT_RE.test(c) ? 3 : 0) + (TOPIC_ACTION_RE.test(c) ? 2 : 0) + (TREND_RE.test(c) ? 1 : 0)
                + (inst && inst !== '출처 미상' && c.toLowerCase().includes(String(inst).toLowerCase()) ? 1 : 0)
                + (/CIO|기금이사|본부장|최고투자책임자|Chief Investment Officer/.test(c) ? 1 : 0)
                + (/연기금|공제회|국민연금|기관투자가|기관 투자자|출자자|LP\b|pension|endowment|sovereign|insurer/i.test(c) ? 1 : 0)
                + (si === 0 ? 2.2 : 0) + (a === 0 ? 0.3 : 0) - (ko && b < x.s.length ? 0.5 : 0)
                - (BOILER_RE.test(c) ? 2 : 0);
            if (c.length < (ko ? 10 : 20))
                sc -= 2;
            if (sc >= 1.5)
                cands.push({ sc, si, at: x.at, s: x.s, a, b });
        }
    });
    cands.sort((x, y) => y.sc - x.sc);
    const out = [];
    for (const c of cands) {
        if (out.length >= max)
            break;
        if (out.length === 1 && (c.sc < 3 || out[0].si === c.si))
            continue; // 두 번째는 다른 문장의 확실히 중요한 절만
        const r = tidySpan(c.s, c.a, c.b, ko);
        if (!r)
            continue;
        const span = [c.at + r[0], c.at + r[1]];
        if (out.some((o) => span[0] < o.span[1] && o.span[0] < span[1]))
            continue;
        out.push({ si: c.si, span });
    }
    return out.map((o) => o.span).sort((x, y) => x[0] - y[0]);
}
// 수집기가 Claude 로 골라 둔 핵심 구절(hl.p) 중 이 문단에 그대로 들어 있는 것 → 최대 2개 위치.
// Claude 가 읽은 문단(hl.k: 문단 앞 20자)인데 고른 구절이 없으면 칠하지 않는다(광고·기자 소개 등).
// Claude 가 읽지 않은 문단(긴 기사의 뒷부분)이나 hl 이 없는 기사는 규칙(keyPhrases)으로. 반환: [[시작, 끝], …]
function hlSpans(text, hl, inst) {
    const t = String(text || '');
    if (hl && Array.isArray(hl.p)) {
        const out = [];
        for (const ph of hl.p) {
            if (out.length >= 2)
                break;
            const at = ph ? t.indexOf(ph) : -1;
            if (at < 0)
                continue;
            const sp = [at, at + ph.length];
            if (out.some((o) => sp[0] < o[1] && o[0] < sp[1]))
                continue;
            out.push(sp);
        }
        if (out.length)
            return out.sort((x, y) => x[0] - y[0]);
        if (Array.isArray(hl.k) && hl.k.includes(t.trim().slice(0, 20)))
            return [];
    }
    return keyPhrases(t, inst, 2);
}
// 소제목 판정 — 짧고 문장이 아니며 바로 뒤에 본문 문단이 이어지는 줄
function isSubhead(p, next) {
    const t = String(p || '').trim();
    return t.length >= 4 && t.length <= 60 && !isSentencey(t) && !!next && String(next).length > t.length;
}
// ─── 용어 표시 ───────────────────────────────────────────────
// 기사 전체에서 용어마다 '처음 나온 한 곳'에만 점선 밑줄을 긋는다(최대 limit 개).
// 반환: 문장 문자열 → [{ t: '문자열' } | { t: '매칭', g: 용어 }] 조각 배열을 만드는 함수
function makeTermMarker(limit = 12) {
    const used = new Set();
    const globals = GLOSSARY.map((g) => ({ g, re: new RegExp(g.aliases.source, g.aliases.flags.replace('g', '')) }));
    return function mark(text) {
        const parts = [];
        let rest = String(text);
        while (rest && used.size < limit) {
            let best = null;
            for (const { g, re } of globals) {
                if (used.has(g.id))
                    continue;
                const m = rest.match(re);
                if (m && m[0] && (!best || m.index < best.idx || (m.index === best.idx && m[0].length > best.len)))
                    best = { g, idx: m.index, len: m[0].length };
            }
            if (!best)
                break;
            if (best.idx > 0)
                parts.push({ t: rest.slice(0, best.idx) });
            parts.push({ t: rest.slice(best.idx, best.idx + best.len), g: best.g });
            used.add(best.g.id);
            rest = rest.slice(best.idx + best.len);
        }
        if (rest)
            parts.push({ t: rest });
        return parts;
    };
}
