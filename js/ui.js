"use strict";
// @ts-nocheck
/*
 * KB GIS Market — 화면 부품
 *
 * 모양은 kb.css(KB GIS 와 두 저장소에 글자까지 같은 파일)의 .k-* 가 정하고, 여기서는 그 이름을 붙이기만 한다.
 * 색·글꼴도 kb.css 의 변수를 그대로 쓰므로 디자인은 kb.css 한 곳에서 고치면 두 앱에 함께 반영된다(사용자 요청 2026-12-24).
 * 원칙: 어두운 메뉴 | 목록 면 | 흰 내용 — 면으로 나누고, 상자·그림자·장식 선은 쓰지 않는다. 노랑은 고른 것·중요한 것에만.
 * 상승/하락은 국내 관행대로 빨강/파랑.
 *
 * 이 파일은 app.tsx 보다 먼저 로드되는 일반 스크립트다(index.html 참고).
 * 최상위 const/function 은 전역으로 공유되므로 React 훅은 React.useState 처럼 쓴다.
 */
const KB = {
    yellow: 'var(--kb-yellow)', // 고른 것·중요한 것
    yellowTint: 'var(--sel)', // 고른 줄
    gray: 'var(--kb-gray)', // KB Gray — 진한 막대·아이콘
    gold: 'var(--kb-gold)', // 링크 밑줄
    ink: 'var(--fg)', // 제목·본문
    ink2: 'var(--fg)',
    sub: 'var(--muted)', // 보조 글자
    mute: 'var(--muted)',
    ko: 'var(--muted)', // 영문 기사 한글 번역(병기)
    faint: 'var(--faint)',
    line: 'var(--line)', // 가는 선
    line2: 'var(--line)',
    rule: 'var(--rule)', // 제목 아래 진한 선
    soft: 'var(--soft)', // 막대그래프 바탕·자리표시
    bg: 'var(--page, var(--bg))', // 목록 면(.k-pane) 안에서는 그 바탕
    up: '#D2382F', // 상승(시세 관례)
    down: '#2A62C4', // 하락(시세 관례)
    pos: 'var(--s-go)',
};
// 폰트 단축: F(굵기, 크기, 행간) — 글자 크기는 13·14·15·16·18·26 여섯뿐(kb.css 와 같음). 사이 값은 가까운 쪽으로 맞춘다
const FONT_STACK = 'var(--f-body)';
const STEP = (s) => (s <= 13 ? 13 : s <= 14 ? 14 : s <= 15 ? 15 : s <= 16.5 ? 16 : s <= 20 ? 18 : 26);
const F = (w, size, lh) => `${w === 500 ? 400 : w} ${STEP(size)}px${lh ? '/' + lh : ''} ${FONT_STACK}`;
// 화면 모드(모바일/데스크톱)를 하위 컴포넌트가 알 수 있게
const UICtx = React.createContext({ desktop: false });
const useDesktop = () => React.useContext(UICtx).desktop;
const usePad = () => (useDesktop() ? 28 : 16); // 화면 좌우 여백 — 머리·탭·내용이 같은 왼쪽 선에서 시작한다
// ─── 아이콘 (24×24 선 아이콘, 이모지·유니코드 기호 대신) ─────────
const ICON_PATHS = {
    home: 'M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 19z',
    market: 'M3.5 20.5h17M5.5 16.5l4-5.2 3.6 2.8 5.4-7.1M15.5 7h3v3',
    bank: 'M3 20.5h18M4.5 20.5v-9.5M19.5 20.5v-9.5M2.8 10.2 12 4l9.2 6.2M8.5 20.5v-7M12 20.5v-7M15.5 20.5v-7',
    globe: 'M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6zM3.4 12h17.2M12 3.2c2.4 2.4 3.6 5.3 3.6 8.8s-1.2 6.4-3.6 8.8M12 3.2C9.6 5.6 8.4 8.5 8.4 12s1.2 6.4 3.6 8.8',
    menu: 'M4 6.5h16M4 12h16M4 17.5h16',
    grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
    search: 'M10.8 4a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6zM20 20l-4.3-4.3',
    bookmark: 'M6.5 3.5h11v17l-5.5-3.8-5.5 3.8z',
    share: 'M12 3.5v11M7.5 8 12 3.5 16.5 8M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13',
    back: 'M15 18.5 8.5 12 15 5.5',
    chevron: 'M9.5 5.5 16 12l-6.5 6.5',
    down: 'M5.5 9.5 12 16l6.5-6.5',
    close: 'M6 6l12 12M18 6 6 18',
    refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v5h-5',
    report: 'M5.5 3.5h13A1.5 1.5 0 0 1 20 5v14a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V5a1.5 1.5 0 0 1 1.5-1.5zM8 16.5v-3.5M12 16.5V8.5M16 16.5v-6',
    calendar: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 10h16M8.5 3v4M15.5 3v4',
    book: 'M4.5 5.5A2 2 0 0 1 6.5 3.5h12v14h-12a2 2 0 0 0-2 2zM4.5 19.5a2 2 0 0 0 2 2h12v-4',
    layers: 'M12 3.5 21 8.5l-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5',
    briefcase: 'M3.5 8.5A1.5 1.5 0 0 1 5 7h14a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5zM8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3.5 13h17',
    pin: 'M12 21s-6.7-6-6.7-11.1a6.7 6.7 0 0 1 13.4 0C18.7 15 12 21 12 21zM12 12.4a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    flag: 'M5.5 21V4M5.5 4.5h11l-2 3.5 2 3.5h-11',
    external: 'M14 4h6v6M20 4l-8.5 8.5M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10',
    info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.6v.2',
    clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
    user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5',
    filter: 'M4 5.5h16l-6.2 7.3v5.7l-3.6 1.8v-7.5z',
    check: 'M5 12.5 10 17.5 19.5 7',
    plus: 'M12 5v14M5 12h14',
};
function Ico({ n, size = 22, color = 'currentColor', sw = 1.7, fill = 'none', style }) {
    const d = ICON_PATHS[n];
    if (!d)
        return null;
    return (React.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: fill, stroke: color, strokeWidth: sw, strokeLinecap: "round", strokeLinejoin: "round", style: { display: 'block', flexShrink: 0, ...(style || {}) }, "aria-hidden": "true" },
        React.createElement("path", { d: d })));
}
// ─── 로고 — KB증권 로고 + GIS (누르면 새로고침, KB GIS 와 같음) ─────────────
function Logo({ onClick, white }) {
    return (React.createElement("div", { onClick: onClick, role: "button", title: "\uC0C8\uB85C\uACE0\uCE68", className: "k-logo" },
        React.createElement("img", { src: white ? './icons/kb-logo-w.svg' : './icons/kb-logo.svg', alt: "KB\uC99D\uAD8C" }),
        React.createElement("span", null, "GIS")));
}
// ─── 표 — 테두리·바탕색 없이 줄마다 가는 선(kb.css .k-t 와 같은 모양) ───────────
const GRID = {
    table: { width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' },
    th: { borderBottom: `1px solid ${KB.rule}`, font: F(600, 13, 1.5), color: KB.mute, textAlign: 'left', padding: '8px 14px 8px 0', whiteSpace: 'nowrap', verticalAlign: 'bottom' },
    td: { borderBottom: `1px solid ${KB.line}`, font: F(400, 14, 1.55), color: KB.ink, padding: '10px 14px 10px 0', verticalAlign: 'top' },
    tag: { borderBottom: `1px solid ${KB.line}`, font: F(600, 14, 1.55), color: KB.ink, textAlign: 'left', padding: '10px 14px 10px 0', verticalAlign: 'top' },
};
// 출처 이름 줄이기 — "THE ELEC, Korea Electronics Industry Media" → "THE ELEC" (좁은 화면에서 넘치지 않게)
const srcShort = (s) => { const t = String(s || '').split(/,\s|\s[-|–]\s/)[0].trim(); return !t ? '기사' : t.length > 22 ? t.slice(0, 21) + '…' : t; };
// 문장 끝 출처 링크 — 앞에 공백을 둬 줄바꿈 자리를 만들고, 한 링크가 줄보다 길면 말줄임으로 자른다.
function SrcLink({ name, onClick }) {
    return React.createElement(React.Fragment, null,
        ' ',
        React.createElement("span", { className: "k-src", onClick: onClick, title: name }, srcShort(name)));
}
// 불릿 — 작은 점, 둘째 단은 짧은 줄
function Bullets({ items, sub, style }) {
    const list = (items || []).filter(Boolean);
    if (!list.length)
        return null;
    return React.createElement("ul", { className: 'k-ul' + (sub ? ' sub' : ''), style: { font: F(400, sub ? 14 : 15), ...(style || {}) } }, list.map((x, i) => React.createElement("li", { key: i }, x)));
}
// 꼭 볼 한 줄 — 노랑 세로 막대 + 굵은 글자
function FocusNote({ children, style }) {
    return React.createElement("div", { className: "k-key", style: style },
        React.createElement("div", { style: { minWidth: 0 } }, children));
}
// ─── 화면 뼈대 ──────────────────────────────────────────────────
// 쪽 머리(big): 큰 제목 + 고르기(pick) + 한 줄 설명, 오른쪽에 글자 단추 / 안쪽 화면(onBack): 뒤로 + 아이콘
function TopBar({ title, sub, onBack, backLabel, right, big, pick }) {
    const desktop = useDesktop();
    if (big) {
        return (React.createElement("header", { className: "k-hd", style: { flexShrink: 0, margin: 0, padding: desktop ? '26px 28px 14px' : '16px 16px 8px' } },
            React.createElement("div", null,
                React.createElement("div", { className: "k-hl" },
                    React.createElement("h2", null, title),
                    pick),
                sub && React.createElement("p", { className: "k-lead" }, mt(sub))),
            right && React.createElement("div", { className: "k-act" }, right)));
    }
    return (React.createElement("div", { style: { flexShrink: 0 } },
        !desktop && React.createElement("div", { style: { height: 'env(safe-area-inset-top)' } }),
        React.createElement("div", { style: { minHeight: 52, display: 'flex', alignItems: 'center', gap: 6, padding: desktop ? '0 20px 0 28px' : '0 8px 0 16px' } },
            onBack && (React.createElement("div", { onClick: onBack, role: "button", "aria-label": "\uB4A4\uB85C", style: { display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: KB.ink, marginLeft: -7, minHeight: 44 } },
                React.createElement(Ico, { n: "back", size: 22, sw: 1.9 }),
                React.createElement("span", { style: { font: F(600, 14.5) } }, backLabel || '뒤로'))),
            React.createElement("div", { style: { flex: 1, minWidth: 0 } }),
            right && React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 2 } }, right))));
}
// 쪽 내용(스크롤 칸)
function Page({ children, max = 1680, flush, boxRef }) {
    const desktop = useDesktop();
    return (React.createElement("div", { ref: boxRef, style: { flex: 1, minHeight: 0, overflowY: 'auto', position: 'relative' } },
        React.createElement("div", { style: { maxWidth: desktop ? max + 56 : 'none', padding: desktop ? '20px 28px 56px' : flush ? '0 0 32px' : '12px 16px 32px' } }, children)));
}
// 상단바 아이콘 버튼
function IconBtn({ n, onClick, label, active, size = 21 }) {
    return (React.createElement("div", { onClick: onClick, role: "button", "aria-label": label, title: label, style: { width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: KB.ink } },
        React.createElement(Ico, { n: n, size: size, fill: active && n === 'bookmark' ? KB.yellow : 'none' })));
}
// 갈래 탭 — 고른 것 = 굵은 글자 + 노랑 밑줄
// grid: 열 수. 휴대폰에서 가로로 밀지 않고 여러 줄로 모두 보여 준다(양끝이 화면 여백에 맞음).
function Tabs({ items, value, onChange, grid, sm, flush }) {
    const pad = usePad();
    return (React.createElement("div", { style: { flexShrink: 0, padding: flush ? 0 : `0 ${pad}px` } },
        React.createElement("div", { className: 'k-tabs' + (sm ? ' sm' : '') + (grid ? ' grid' : ''), style: grid ? { gridTemplateColumns: `repeat(${grid}, auto)` } : undefined }, items.map(([k, label, count]) => (React.createElement("button", { key: k, type: "button", "aria-pressed": value === k, onClick: () => onChange(k) },
            React.createElement("b", { className: "k-tw", "data-b": label }, label),
            count != null && React.createElement("small", null, count)))))));
}
// 고르기 — active 가 있으면 여럿 중 하나, toggle 이면 켜고 끄기(옅은 바탕). 고른 것 = 어두운 바탕. 없으면 누르는 글자
function Chip({ active, onClick, children, count, toggle }) {
    const n = count != null && React.createElement("small", null, count);
    if (active === undefined)
        return React.createElement("button", { type: "button", className: "k-btn", onClick: onClick },
            children,
            n);
    return React.createElement("button", { type: "button", className: toggle ? 'k-tg' : 'k-opt', "aria-pressed": !!active, onClick: onClick },
        children,
        n);
}
const Opts = ({ children, style }) => React.createElement("div", { className: "k-opts", style: style }, children);
// 작은 이름표. tone: base(옅은 글자) | dark·yellow·outline(상태 — 노랑의 진하기로) | up·down·pos(색 글자)
const TAG_V = { dark: 1, yellow: 2, outline: 4 };
function Tag({ children, tone = 'base', style }) {
    const v = TAG_V[tone], c = { up: KB.up, down: KB.down, pos: KB.pos }[tone];
    if (v)
        return React.createElement("span", { className: "k-v", style: { '--v': `var(--v${v})`, '--vt': v === 4 ? 'var(--v4t)' : v === 1 ? 'var(--v1t)' : 'var(--fg)', ...(style || {}) } }, children);
    if (c)
        return React.createElement("span", { className: "k-sq", style: { font: F(600, 13, 1.6), '--c': c, ...(style || {}) } }, children);
    return React.createElement("span", { className: "k-meta", style: { whiteSpace: 'nowrap', ...(style || {}) } },
        React.createElement(Mt, null, children));
}
// 이름표 여럿을 넉넉한 간격으로 — 글자 속 ' · ' 자리마다 나눈다(글자 자체는 남아 복사·화면 읽기는 그대로)
function Mt({ children }) {
    const seg = [[]];
    React.Children.toArray(children).forEach((c) => {
        if (typeof c !== 'string') {
            seg[seg.length - 1].push(c);
            return;
        }
        c.split(' · ').forEach((t, i) => { if (i)
            seg.push([]); if (t)
            seg[seg.length - 1].push(t); });
    });
    const L = seg.filter((s) => s.length);
    if (L.length < 2)
        return React.createElement(React.Fragment, null, L[0] || null);
    return React.createElement("span", { className: "k-mt" }, L.map((s, i) => React.createElement("span", { key: i },
        i > 0 && React.createElement("i", { className: "k-dv" }, " \u00B7 "),
        s.map((x, k) => React.createElement(React.Fragment, { key: k }, x)))));
}
const mt = (x) => (typeof x === 'string' && x.includes(' · ') ? React.createElement(Mt, null, x) : x);
// 이름표 줄(배열)
const Dots = ({ items, style }) => React.createElement("div", { className: "k-tags", style: style }, items.filter(Boolean).map((x, i) => React.createElement("span", { key: i }, x)));
// 섹션 — 큰 제목 + 여백. 휴대폰에서는 좌우 16px 여백을 스스로 둔다(pad)
function Section({ title, sub, right, children, first, pad = true, id }) {
    const desktop = useDesktop();
    return (React.createElement("section", { id: id, className: "k-sec", style: { padding: pad && !desktop ? '0 16px' : 0, marginTop: first ? (desktop ? 0 : 14) : desktop ? 48 : 38 } },
        (title || right) && React.createElement("div", { className: "k-sh" },
            React.createElement("h3", null, title),
            sub && React.createElement("small", null, mt(sub)),
            right && React.createElement("span", { className: "r" }, right)),
        children));
}
// 소제목
function SubHead({ children, style }) {
    return React.createElement("div", { className: "k-sub", style: style }, children);
}
// 섹션 머리 오른쪽의 '더보기'
function More({ onClick, children = '전체보기' }) {
    return React.createElement("button", { type: "button", className: "k-btn sm", onClick: onClick }, children);
}
// 목록 한 줄(가는 선)
function ListRow({ children, onClick, first, pad = '12px 0', style }) {
    return React.createElement("div", { onClick: onClick, className: onClick ? 'k-hit' : undefined, style: { padding: pad, borderTop: first ? 'none' : `1px solid ${KB.line}`, ...(style || {}) } }, children);
}
// 목록을 넓은 화면에서 두 칸으로
const TwoCol = ({ children }) => (useDesktop() ? React.createElement("div", { className: "k-two" }, children) : React.createElement(React.Fragment, null, children));
// 핵심 수치 — 이름 · 큰 숫자 · 덧말
function Metric({ value, label, note, onClick }) {
    return React.createElement("div", { className: "k-num", onClick: onClick, style: { cursor: onClick ? 'pointer' : 'default' } },
        React.createElement("span", null, label),
        React.createElement("b", null, value),
        note && React.createElement("small", null, mt(note)));
}
// 빈 상태
function Empty({ title, desc, compact }) {
    return (React.createElement("div", { style: { padding: compact ? '18px 0' : '56px 24px', textAlign: 'center', color: KB.mute } },
        title && React.createElement("div", { style: { font: F(500, 14, 1.6) } }, title),
        desc && React.createElement("div", { style: { font: F(400, 13, 1.6), marginTop: 2 } }, desc)));
}
// 단추 — primary = 화면에 하나뿐인 노랑 단추, 나머지는 굵은 글자
function Btn({ children, onClick, kind = 'primary', href, style }) {
    const cls = 'k-btn' + (kind === 'primary' ? ' main' : '');
    return href
        ? React.createElement("a", { href: href, target: "_blank", rel: "noopener noreferrer", className: cls, style: style }, children)
        : React.createElement("button", { type: "button", onClick: onClick, className: cls, style: style }, children);
}
// 찾기 칸 — 돋보기 + 밑줄. onChange 가 없으면 누르는 자리(검색 화면으로)
function SearchField({ value, onChange, onFocus, placeholder, autoFocus, onClear, label }) {
    return (React.createElement("div", { className: "k-find", onClick: onChange ? undefined : onFocus, style: onChange ? undefined : { cursor: 'pointer' } },
        React.createElement(Ico, { n: "search", size: 19, color: KB.mute }),
        onChange
            ? React.createElement("input", { value: value, autoFocus: autoFocus, onFocus: onFocus, onChange: (e) => onChange(e.target.value), placeholder: placeholder, "aria-label": label || placeholder })
            : React.createElement("span", { style: { flex: 1, font: F(400, 15, 1.4), padding: '9px 0' } }, placeholder),
        value && onClear ? React.createElement("span", { role: "button", "aria-label": "\uC9C0\uC6B0\uAE30", onClick: onClear, style: { display: 'flex', cursor: 'pointer', padding: 6, marginRight: -6 } },
            React.createElement(Ico, { n: "close", size: 17 })) : null));
}
// 상승/하락 표시 (국내 관행: 상승 빨강 ▲ / 하락 파랑 ▼)
function Delta({ v, digits = 2, suffix = '%', size = 13 }) {
    if (v == null || !isFinite(v))
        return React.createElement("span", { style: { font: F(600, size), color: KB.mute } }, "\u2013");
    const up = v > 0, dn = v < 0;
    return (React.createElement("span", { style: { font: F(600, size), color: up ? KB.up : dn ? KB.down : KB.sub, whiteSpace: 'nowrap' } },
        up ? '▲' : dn ? '▼' : '',
        " ",
        Math.abs(v).toFixed(digits),
        suffix));
}
// 하단 시트(모바일) / 가운데 대화상자(데스크톱)
function Sheet({ open, onClose, title, children, wide }) {
    const desktop = useDesktop();
    if (!open)
        return null;
    return (React.createElement("div", { onClick: onClose, style: { position: 'absolute', inset: 0, background: 'rgba(30,27,22,.45)', zIndex: 50, display: 'flex', alignItems: desktop ? 'center' : 'flex-end', justifyContent: 'center', padding: desktop ? 24 : 0 } },
        React.createElement("div", { onClick: (e) => e.stopPropagation(), style: { width: '100%', maxWidth: desktop ? (wide ? 880 : 600) : 'none', maxHeight: '88vh', display: 'flex', flexDirection: 'column', background: KB.bg, overflow: 'hidden' } },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', padding: desktop ? '16px 24px 0' : '12px 16px 0', flexShrink: 0 } },
                React.createElement("div", { style: { flex: 1, font: F(700, 17, 1.4), color: KB.ink } }, title),
                React.createElement("button", { type: "button", className: "k-btn", onClick: onClose }, "\uB2EB\uAE30")),
            React.createElement("div", { style: { overflowY: 'auto', padding: desktop ? '14px 24px 24px' : '10px 16px calc(20px + env(safe-area-inset-bottom))' } }, children))));
}
