"use strict";
// @ts-nocheck
/*
 * KB GIS — 기관 프로필(국내 LP·해외 GP)과 투자내역
 *
 * 프로필은 두 층으로 이뤄진다.
 *   - 기준 정보: lp-profiles.json / gp-profiles.json / allocations.json (공시·연차보고서 기준, 기준일 표기)
 *   - 수시 갱신: investments.json(투자내역) · insights.json(CIO·실무 인사·AUM·지방이전·수익률) · news.json(기사)
 *     — 3시간마다 수집기가 기사에서 뽑아 갱신한다. 모든 항목은 근거 기사 링크를 함께 둔다.
 */
// ─── 투자내역 한 줄 ──────────────────────────────────────────
function DealRow({ c, onOpen, showInst, onInst, first, compact }) {
    const e = c.lead;
    const pending = e.status && e.status !== '확정';
    if (compact) {
        // 홈 카드용 두 줄 요약: [행위] 기관 금액 · 날짜 / 제목 한 줄
        return (React.createElement("div", { onClick: () => onOpen && onOpen(e), style: { padding: '12px 0', borderTop: first ? 'none' : `1px solid ${KB.line2}`, cursor: 'pointer' } },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                React.createElement(Tag, { tone: /출자|결성|선정|출자사업/.test(e.kind) ? 'yellow' : 'base' }, e.kind),
                React.createElement("span", { style: { font: F(700, 14.5), color: KB.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, e.inst),
                e.amount && React.createElement("span", { style: { font: F(700, 14), color: KB.gray, whiteSpace: 'nowrap' } }, e.amount),
                pending && React.createElement("span", { style: { font: F(500, 12), color: KB.mute, whiteSpace: 'nowrap' } }, e.status),
                React.createElement("span", { style: { marginLeft: 'auto', font: F(500, 12), color: KB.mute, whiteSpace: 'nowrap', paddingLeft: 6 } }, shortWhen(e))),
            React.createElement("div", { style: { font: F(500, 14, 1.45), color: KB.ink2, marginTop: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, nm(e.title))));
    }
    return (React.createElement("div", { onClick: () => onOpen && onOpen(e), style: { padding: '14px 0', borderTop: first ? 'none' : `1px solid ${KB.line2}`, cursor: onOpen ? 'pointer' : 'default' } },
        React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
            React.createElement(Tag, { tone: /출자|결성|선정|출자사업/.test(e.kind) ? 'yellow' : 'base' }, e.kind),
            pending && React.createElement(Tag, { tone: "outline" }, e.status),
            c.overseas && React.createElement("span", { style: { font: F(500, 12), color: KB.mute } }, "\uD574\uC678"),
            React.createElement("span", { style: { marginLeft: 'auto', font: F(500, 12), color: KB.mute } }, shortWhen(e))),
        (showInst || e.amount) && (React.createElement("div", { style: { display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
            showInst && (React.createElement("span", { onClick: (ev) => { if (onInst) {
                    ev.stopPropagation();
                    onInst(e);
                } }, style: { font: F(700, 15), color: KB.ink, textDecoration: onInst ? 'underline' : 'none', textDecorationColor: KB.line, textUnderlineOffset: 3 } }, e.inst)),
            e.amount && React.createElement("span", { style: { font: F(700, 15), color: KB.gray } }, e.amount),
            e.counterpart && React.createElement("span", { style: { font: F(500, 13), color: KB.sub } },
                e.role === 'LP' ? '운용사 ' : 'LP ',
                e.counterpart))),
        React.createElement("div", { style: { font: F(500, 14.5, 1.5), color: KB.ink2, marginTop: 6, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, nm(e.title)),
        React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 5 } },
            e.source,
            c.items.length > 1 ? ` 외 ${c.items.length - 1}건 보도` : '')));
}
// ─── 투자내역 목록(필터 포함) ─────────────────────────────────
// events: investments.json 의 항목 배열(최신순). grouped: 'date' | 'inst'
// 검색어가 투자내역 한 건에 걸리는지(기관·상대방·행위·금액·제목, 한글 음역도 인정)
function dealHit(e, q) {
    if (!q)
        return true;
    const t = `${e.inst} ${e.counterpart || ''} ${e.kind} ${e.amount || ''} ${e.title} ${nm(e.title)}`.toLowerCase();
    const a = q.trim().toLowerCase(), b = (nm(q.trim()) || '').toLowerCase();
    return t.includes(a) || (!!b && t.includes(b));
}
function DealList({ events, onOpen, onInst, showInst, limit, emptyTitle, emptyDesc, defaultOverseas = false, grouped, query }) {
    const [ov, setOv] = React.useState(defaultOverseas);
    const [fk, setFk] = React.useState('all');
    const [more, setMore] = React.useState(false);
    const base = (events || []).filter((e) => dealHit(e, query));
    const filt = DEAL_FILTERS.find((f) => f[0] === fk);
    const list = base.filter((e) => (!ov || e.overseas) && (!filt[2] || filt[2].test(e.kind)));
    const clusters = clusterDeals(list);
    const counts = DEAL_FILTERS.map(([k, , re]) => [k, base.filter((e) => (!ov || e.overseas) && (!re || re.test(e.kind))).length]);
    const shown = limit && !more ? clusters.slice(0, limit) : clusters;
    const ovCount = base.filter((e) => e.overseas).length;
    let body;
    if (!clusters.length) {
        body = React.createElement(Empty, { compact: true, icon: "briefcase", title: query ? `'${query}' 검색 결과가 없습니다` : (emptyTitle || '해당하는 투자내역이 없습니다'), desc: query ? '' : emptyDesc });
    }
    else if (grouped === 'table') {
        body = React.createElement(DealTable, { clusters: clusters, onOpen: onOpen, onInst: onInst });
    }
    else if (grouped === 'inst') {
        const by = {};
        clusters.forEach((c) => { (by[c.inst] = by[c.inst] || []).push(c); });
        const insts = Object.keys(by).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b));
        body = insts.map((name, i) => (React.createElement("div", { key: name, style: { marginTop: i ? 22 : 4 } },
            React.createElement("div", { onClick: () => onInst && onInst(by[name][0].lead), style: { display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 8, borderBottom: `2px solid ${KB.ink}`, cursor: onInst ? 'pointer' : 'default' } },
                React.createElement("span", { style: { font: F(700, 16), color: KB.ink } }, name),
                React.createElement(Tag, { tone: by[name][0].role === 'GP' ? 'dark' : 'yellow' }, by[name][0].role === 'GP' ? '해외 GP' : '국내 LP'),
                React.createElement("span", { style: { marginLeft: 'auto', font: F(600, 12.5), color: KB.sub } },
                    by[name].length,
                    "\uAC74"),
                onInst && React.createElement("span", { style: { color: KB.faint } },
                    React.createElement(Ico, { n: "chevron", size: 16, sw: 2 }))),
            by[name].slice(0, 4).map((c, j) => React.createElement(DealRow, { key: c.key + j, c: c, first: j === 0, onOpen: onOpen })),
            by[name].length > 4 && React.createElement("div", { onClick: () => onInst && onInst(by[name][0].lead), style: { font: F(600, 13), color: KB.sub, padding: '10px 0 0', cursor: 'pointer' } },
                name,
                " \uD22C\uC790\uB0B4\uC5ED ",
                by[name].length,
                "\uAC74 \uBAA8\uB450 \uBCF4\uAE30"))));
    }
    else if (grouped === 'date') {
        let last = '';
        body = shown.map((c, i) => {
            const lb = dayLabel(c.ms);
            const head = lb !== last ? React.createElement("div", { key: 'h' + i, style: { font: F(700, 13), color: KB.sub, padding: i ? '18px 0 2px' : '4px 0 2px' } }, lb) : null;
            last = lb;
            return React.createElement(React.Fragment, { key: c.key + i },
                head,
                React.createElement(DealRow, { c: c, first: !!head, onOpen: onOpen, onInst: onInst, showInst: showInst }));
        });
    }
    else {
        body = shown.map((c, i) => React.createElement(DealRow, { key: c.key + i, c: c, first: i === 0, onOpen: onOpen, onInst: onInst, showInst: showInst }));
    }
    return (React.createElement("div", null,
        React.createElement("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 12 } },
            React.createElement(Chip, { active: ov, onClick: () => setOv((v) => !v), count: ovCount }, "\uD574\uC678\uB9CC"),
            React.createElement("span", { style: { width: 1, background: KB.line, margin: '6px 2px', flexShrink: 0 } }),
            DEAL_FILTERS.map(([k, label], i) => (counts[i][1] > 0 || k === 'all') && React.createElement(Chip, { key: k, active: fk === k, onClick: () => setFk(k), count: counts[i][1] }, label))),
        body,
        limit && !more && clusters.length > limit && grouped !== 'inst' && (React.createElement("div", { onClick: () => setMore(true), style: { textAlign: 'center', padding: '14px 0 2px', font: F(600, 13.5), color: KB.sub, cursor: 'pointer', borderTop: `1px solid ${KB.line2}` } },
            clusters.length - limit,
            "\uAC74 \uB354 \uBCF4\uAE30"))));
}
// ─── 투자내역 표(기관·운용사별, 거래 유형별) ─────────────────────
// 거래 유형 — 기사에서 뽑은 행위를 표의 열로 쓰기 좋게 묶는다
const DEAL_TYPES = [
    ['출자', /^펀드 출자$|^출자 유치$/],
    ['결성', /^펀드 결성$/],
    ['투자', /^투자$|^공동투자$/],
    ['인수', /^인수$/],
    ['매각', /^매각$/],
    ['대출', /^대출/],
    ['세컨더리', /^세컨더리$/],
    ['출자사업·선정', /^출자사업$|^위탁운용사 선정$/],
];
const dealType = (kind) => (DEAL_TYPES.find(([, re]) => re.test(kind || '')) || ['기타'])[0];
const ymLabel = (ms) => { const { y, m } = kstYMD(ms); return `${y}년 ${pad2(m)}월`; };
// 미팅노트 표 양식: 회색 머리(가운데·굵게) + 모든 칸 테두리
const TH = { ...GRID.th, font: F(700, 12.5), padding: '6px 6px' };
const TD = { ...GRID.td, font: F(500, 13, 1.45), padding: '7px 7px', verticalAlign: 'top' };
// 요약 표의 숫자 하나를 이루는 거래 목록 — 연도별로 묶고(최신 연도부터), 각 거래는 시기·금액·내용·출처를 보여 준다.
// type 이 '합계'면 거래 유형 태그를, '기타'면 기사에서 뽑은 원래 행위를 함께 적는다. 거래를 누르면 근거 기사를 연다.
const BREAKDOWN_PAGE = 12;
function DealBreakdown({ name, type, rows, onOpen, onJump, onClose }) {
    const [all, setAll] = React.useState(false);
    const sorted = rows.slice().sort((a, b) => b.ms - a.ms);
    const shown = all ? sorted : sorted.slice(0, BREAKDOWN_PAGE);
    const years = [];
    shown.forEach((c) => { const y = kstYMD(c.ms).y; let g = years.find((x) => x.y === y); if (!g)
        years.push(g = { y, list: [] }); g.list.push(c); });
    const yearTotal = (y) => sorted.filter((c) => kstYMD(c.ms).y === y).length;
    return (React.createElement("div", null,
        React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 8, borderBottom: `1.5px solid ${KB.warm}` } },
            React.createElement("span", { style: { width: 4, height: 14, background: KB.yellow, flexShrink: 0 } }),
            React.createElement("span", { style: { font: F(700, 14), color: KB.ink, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
            React.createElement("span", { style: { font: F(600, 13), color: KB.sub, whiteSpace: 'nowrap' } },
                type,
                " ",
                rows.length,
                "\uAC74 \uAD6C\uC131"),
            React.createElement("span", { role: "button", "aria-label": "\uB2EB\uAE30", onClick: onClose, style: { marginLeft: 'auto', display: 'flex', padding: 4, cursor: 'pointer', color: KB.mute } },
                React.createElement(Ico, { n: "close", size: 16, sw: 2 }))),
        years.map((g) => (React.createElement("div", { key: g.y },
            React.createElement("div", { style: { font: F(700, 12.5), color: KB.gray, padding: '10px 0 2px' } },
                g.y,
                "\uB144 \u00B7 ",
                yearTotal(g.y),
                "\uAC74"),
            g.list.map((c, i) => {
                const e = c.lead;
                const t = dealType(e.kind);
                const tag = type === '합계' ? t : type === '기타' ? e.kind : (e.kind !== t ? e.kind : '');
                const meta = [
                    e.status && e.status !== '확정' ? e.status : '',
                    e.counterpart ? (e.role === 'LP' ? `운용사 ${e.counterpart}` : `LP ${e.counterpart}`) : '',
                    c.overseas ? '해외' : '',
                    e.source + (c.items.length > 1 ? ` 외 ${c.items.length - 1}건 보도` : ''),
                ].filter(Boolean).join(' · ');
                return (React.createElement("div", { key: c.key + i, role: "button", onClick: () => onOpen && onOpen(e), style: { padding: '9px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none', cursor: 'pointer' } },
                    React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                        React.createElement("span", { style: { font: F(600, 12), color: KB.sub, whiteSpace: 'nowrap' } },
                            pad2(kstYMD(c.ms).m),
                            ".",
                            pad2(kstYMD(c.ms).d)),
                        tag && React.createElement(Tag, { tone: /출자|결성|선정|출자사업/.test(tag) ? 'yellow' : 'base' }, tag),
                        React.createElement("span", { style: { marginLeft: 'auto', font: F(700, 13), color: e.amount ? KB.gray : KB.faint, whiteSpace: 'nowrap' } }, e.amount || '금액 미공개')),
                    React.createElement("div", { style: { font: F(500, 13.5, 1.5), color: KB.ink, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'keep-all' } }, nm(e.title)),
                    React.createElement("div", { style: { font: F(500, 11.5, 1.5), color: KB.mute, marginTop: 2 } }, meta)));
            })))),
        React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 14, paddingTop: 8, borderTop: `1px solid ${KB.line2}`, font: F(600, 12.5), color: KB.sub } },
            !all && sorted.length > BREAKDOWN_PAGE && React.createElement("span", { role: "button", onClick: () => setAll(true), style: { cursor: 'pointer' } },
                sorted.length - BREAKDOWN_PAGE,
                "\uAC74 \uB354 \uBCF4\uAE30"),
            React.createElement("span", { role: "button", onClick: onJump, style: { marginLeft: 'auto', cursor: 'pointer' } },
                name,
                " \uC0C1\uC138 \uD45C\uB85C \uC774\uB3D9 \u203A"))));
}
function DealTable({ clusters, onOpen, onInst }) {
    const desktop = useDesktop();
    const by = {};
    clusters.forEach((c) => { (by[c.inst] = by[c.inst] || []).push(c); });
    const insts = Object.keys(by).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b));
    const typesUsed = DEAL_TYPES.map(([t]) => t).concat('기타').filter((t) => clusters.some((c) => dealType(c.lead.kind) === t));
    const anchor = (name) => 'dt-' + name.replace(/[^0-9A-Za-z가-힣]/g, '');
    const jump = (name) => { const el = document.getElementById(anchor(name)); if (el)
        el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    // 숫자를 누르면 그 행 바로 아래에 구성 거래를 펼친다(같은 숫자를 다시 누르면 닫힘).
    // 표는 옆으로 넘겨 보는 넓은 표라, 펼친 내용은 보이는 폭(panelW)에 맞춰 왼쪽에 고정한다.
    const [open, setOpen] = React.useState(null);
    const wrapRef = React.useRef(null);
    const [panelW, setPanelW] = React.useState(0);
    React.useEffect(() => {
        if (!open)
            return undefined;
        const fit = () => { if (wrapRef.current)
            setPanelW(wrapRef.current.clientWidth); };
        fit();
        window.addEventListener('resize', fit);
        return () => window.removeEventListener('resize', fit);
    }, [open]);
    const toggle = (name, type) => setOpen((o) => (o && o.name === name && o.type === type ? null : { name, type }));
    const isOpen = (name, type) => !!open && open.name === name && open.type === type;
    const cellOn = { background: KB.yellowTint, boxShadow: `inset 0 0 0 2px ${KB.yellow}` };
    return (React.createElement("div", null,
        React.createElement("div", { style: { font: F(700, 14.5), color: KB.blue, margin: '4px 0 8px' } },
            "\uAE30\uAD00\uBCC4 \uAC70\uB798 \uC720\uD615 \uC694\uC57D ",
            React.createElement("span", { style: { font: F(500, 12), color: KB.mute } }, "\uC22B\uC790\uB97C \uB204\uB974\uBA74 \uAD6C\uC131 \uAC70\uB798 \u00B7 \uC774\uB984\uC744 \uB204\uB974\uBA74 \uC0C1\uC138 \uD45C")),
        React.createElement("div", { ref: wrapRef, style: { overflowX: 'auto', background: KB.card } },
            React.createElement("table", { style: { borderCollapse: 'collapse', width: '100%', minWidth: 120 + typesUsed.length * 62 } },
                React.createElement("thead", null,
                    React.createElement("tr", null,
                        React.createElement("th", { style: { ...TH, position: 'sticky', left: 0, zIndex: 1 } }, "\uAE30\uAD00"),
                        typesUsed.map((t) => React.createElement("th", { key: t, style: { ...TH, textAlign: 'center' } }, t)),
                        React.createElement("th", { style: { ...TH, textAlign: 'center' } }, "\uD569\uACC4"))),
                React.createElement("tbody", null, insts.map((name) => {
                    const rowOpen = !!open && open.name === name;
                    const pick = open && open.name === name ? (open.type === '합계' ? by[name] : by[name].filter((c) => dealType(c.lead.kind) === open.type)) : [];
                    return (React.createElement(React.Fragment, { key: name },
                        React.createElement("tr", null,
                            React.createElement("td", { onClick: () => jump(name), style: { ...TD, font: F(600, 13), color: KB.ink, whiteSpace: 'nowrap', position: 'sticky', left: 0, background: rowOpen ? KB.yellowTint : KB.card, cursor: 'pointer' } }, name),
                            typesUsed.map((t) => {
                                const n = by[name].filter((c) => dealType(c.lead.kind) === t).length;
                                return (React.createElement("td", { key: t, role: n ? 'button' : undefined, "aria-label": n ? `${name} ${t} ${n}건 구성 보기` : undefined, onClick: n ? () => toggle(name, t) : undefined, style: { ...TD, textAlign: 'center', color: n ? KB.ink : KB.faint, font: n ? F(700, 13) : F(400, 13), cursor: n ? 'pointer' : 'default', ...(isOpen(name, t) ? cellOn : {}) } }, n || '·'));
                            }),
                            React.createElement("td", { role: "button", "aria-label": `${name} 합계 ${by[name].length}건 구성 보기`, onClick: () => toggle(name, '합계'), style: { ...TD, textAlign: 'center', font: F(700, 13), color: KB.gray, cursor: 'pointer', ...(isOpen(name, '합계') ? cellOn : {}) } }, by[name].length)),
                        rowOpen && pick.length > 0 && (React.createElement("tr", null,
                            React.createElement("td", { colSpan: typesUsed.length + 2, style: { ...TD, padding: 0, background: KB.bg } },
                                React.createElement("div", { style: { position: 'sticky', left: 0, width: panelW || '100%', boxSizing: 'border-box', padding: '10px 12px 10px' } },
                                    React.createElement(DealBreakdown, { key: open.name + open.type, name: name, type: open.type, rows: pick, onOpen: onOpen, onJump: () => jump(name), onClose: () => setOpen(null) })))))));
                })))),
        insts.map((name) => {
            const rows = by[name].slice().sort((a, b) => {
                const ta = DEAL_TYPES.findIndex(([t]) => t === dealType(a.lead.kind)), tb = DEAL_TYPES.findIndex(([t]) => t === dealType(b.lead.kind));
                return ((ta < 0 ? 99 : ta) - (tb < 0 ? 99 : tb)) || (b.ms - a.ms);
            });
            const role = rows[0].role;
            return (React.createElement("div", { key: name, id: anchor(name), style: { marginTop: 26, scrollMarginTop: 12 } },
                React.createElement("div", { onClick: () => onInst && onInst(rows[0].lead), style: { display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 8, cursor: onInst ? 'pointer' : 'default' } },
                    React.createElement("span", { style: { font: F(700, 16), color: KB.ink } }, name),
                    React.createElement(Tag, { tone: role === 'GP' ? 'dark' : 'yellow' }, role === 'GP' ? '해외 GP' : '국내 LP'),
                    React.createElement("span", { style: { marginLeft: 'auto', font: F(600, 12.5), color: KB.sub } },
                        rows.length,
                        "\uAC74")),
                React.createElement("div", { style: { overflowX: 'auto', background: KB.card } },
                    React.createElement("table", { style: { borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: desktop ? 0 : 520 } },
                        React.createElement("colgroup", null,
                            React.createElement("col", { style: { width: 92 } }),
                            React.createElement("col", { style: { width: 84 } }),
                            React.createElement("col", null),
                            React.createElement("col", { style: { width: 92 } })),
                        React.createElement("thead", null,
                            React.createElement("tr", null,
                                React.createElement("th", { style: TH }, "\uAC70\uB798 \uC720\uD615"),
                                React.createElement("th", { style: TH }, "\uC2DC\uAE30"),
                                React.createElement("th", { style: TH }, "\uB0B4\uC6A9"),
                                React.createElement("th", { style: { ...TH, textAlign: 'right' } }, "\uAE08\uC561"))),
                        React.createElement("tbody", null, rows.map((c, i) => {
                            const t = dealType(c.lead.kind);
                            const first = i === 0 || dealType(rows[i - 1].lead.kind) !== t;
                            const span = first ? rows.filter((r) => dealType(r.lead.kind) === t).length : 0;
                            const e = c.lead;
                            return (React.createElement("tr", { key: c.key + i, onClick: () => onOpen && onOpen(e), style: { cursor: 'pointer' } },
                                first && React.createElement("td", { rowSpan: span, style: { ...GRID.tag, verticalAlign: 'middle' } },
                                    t,
                                    e.kind !== t && span === 1 ? React.createElement("div", { style: { font: F(500, 11), color: KB.mute } }, e.kind) : null),
                                React.createElement("td", { style: { ...TD, whiteSpace: 'nowrap', font: F(500, 12.5), color: KB.sub } }, ymLabel(c.ms)),
                                React.createElement("td", { style: TD },
                                    React.createElement("div", { style: { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, nm(e.title)),
                                    React.createElement("div", { style: { font: F(500, 11.5), color: KB.mute, marginTop: 3 } }, [e.status && e.status !== '확정' ? e.status : '', e.counterpart ? (e.role === 'LP' ? `운용사 ${e.counterpart}` : `LP ${e.counterpart}`) : '', c.overseas ? '해외' : '', e.source].filter(Boolean).join(' · '))),
                                React.createElement("td", { style: { ...TD, textAlign: 'right', font: F(700, 13), color: e.amount ? KB.gray : KB.faint } }, e.amount || '–')));
                        }))))));
        })));
}
// ─── 기사 한 줄(프로필 안) ────────────────────────────────────
function MiniArticle({ a, onOpen, first }) {
    return (React.createElement("div", { onClick: () => onOpen(a.id), style: { padding: '13px 0', borderTop: first ? 'none' : `1px solid ${KB.line2}`, cursor: 'pointer' } },
        React.createElement("div", { style: { font: F(500, 14.5, 1.5), color: KB.ink } }, nm(a.ko)),
        React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 5 } },
            a.source,
            " \u00B7 ",
            shortWhen(a),
            a.cat === '인사' ? ' · 인사' : a.cat === '이전' ? ' · 지방이전' : '')));
}
// 최근 동향 요약 — 기사 수·자산군 분포·최신 기사
function RecentActivity({ articles, onOpen }) {
    const now = Date.now();
    const n30 = articles.filter((a) => now - itemMs(a) < 30 * 86400000).length;
    const mix = {};
    articles.forEach((a) => { if (a.asset)
        mix[a.asset] = (mix[a.asset] || 0) + 1; });
    const mixList = Object.entries(mix).sort((a, b) => b[1] - a[1]);
    if (!articles.length)
        return React.createElement(Empty, { compact: true, icon: "clock", title: "\uCD5C\uADFC 3\uAC1C\uC6D4 \uAE30\uC0AC \uC5C6\uC74C", desc: "\uC0C8 \uAE30\uC0AC\uAC00 \uC218\uC9D1\uB418\uBA74 \uC790\uB3D9\uC73C\uB85C \uBC18\uC601\uB429\uB2C8\uB2E4." });
    return (React.createElement("div", null,
        React.createElement("div", { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 } },
            React.createElement(Metric, { label: "\uCD5C\uADFC 30\uC77C \uAE30\uC0AC", value: `${n30}건` }),
            React.createElement(Metric, { label: "\uCD5C\uADFC 3\uAC1C\uC6D4 \uAE30\uC0AC", value: `${articles.length}건` })),
        mixList.length > 0 && (React.createElement("div", { style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 } }, mixList.map(([k, c]) => React.createElement(Tag, { key: k, tone: "outline" },
            (ASSET[k] && ASSET[k].label) || k,
            " ",
            c))))));
}
// 연도별 대체투자 비중 추이
function AltTrend({ trend }) {
    if (!trend || trend.length < 2)
        return null;
    const W = 340, H = 150, L = 34, R = 12, TP = 16, B = 26;
    const v = trend.map((t) => t.altPct);
    const lo = Math.floor(Math.min(...v) / 5) * 5, hi = Math.ceil(Math.max(...v) / 5) * 5, span = Math.max(hi - lo, 5);
    const x = (i) => L + i * (W - L - R) / (trend.length - 1);
    const y = (p) => TP + (1 - (p - lo) / span) * (H - TP - B);
    const pts = trend.map((t, i) => `${x(i)},${y(t.altPct)}`).join(' ');
    return (React.createElement("svg", { viewBox: `0 0 ${W} ${H}`, style: { width: '100%', height: 'auto', display: 'block' } },
        [lo, lo + span / 2, hi].map((g, i) => (React.createElement("g", { key: i },
            React.createElement("line", { x1: L, y1: y(g), x2: W - R, y2: y(g), stroke: KB.line2, strokeWidth: "1" }),
            React.createElement("text", { x: L - 6, y: y(g) + 4, textAnchor: "end", fontSize: "11", fill: KB.mute, fontFamily: FONT_STACK },
                Math.round(g),
                "%")))),
        React.createElement("polyline", { points: pts, fill: "none", stroke: KB.gray, strokeWidth: "2.2", strokeLinejoin: "round" }),
        trend.map((t, i) => (React.createElement("g", { key: i },
            React.createElement("circle", { cx: x(i), cy: y(t.altPct), r: "4", fill: i === trend.length - 1 ? KB.yellow : KB.card, stroke: KB.gray, strokeWidth: "2" }),
            React.createElement("text", { x: x(i), y: y(t.altPct) - 9, textAnchor: "middle", fontSize: "11", fontWeight: "600", fill: KB.ink, fontFamily: FONT_STACK }, t.altPct),
            React.createElement("text", { x: x(i), y: H - 7, textAnchor: "middle", fontSize: "11", fill: KB.mute, fontFamily: FONT_STACK }, t.year))))));
}
// 링크 줄(외부 기사) — 근거 기사로 이동
const ExtLink = ({ href, children, first }) => {
    const ok = href && /^https?:\/\//.test(href);
    return (React.createElement("a", { href: ok ? href : undefined, target: "_blank", rel: "noopener noreferrer", style: { display: 'block', textDecoration: 'none', color: 'inherit', padding: '13px 0', borderTop: first ? 'none' : `1px solid ${KB.line2}` } }, children));
};
// 프로필 머리
function ProfileHead({ kicker, name, sub, tags, meta, updated }) {
    return (React.createElement("div", { style: { padding: '20px 20px 18px', background: KB.bg } },
        React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } }, kicker),
        React.createElement("div", { style: { font: F(700, 25, 1.3), color: KB.ink, letterSpacing: '-.03em', marginTop: 10 } }, name),
        sub && React.createElement("div", { style: { font: F(500, 13.5), color: KB.mute, marginTop: 4 } }, sub),
        meta && React.createElement("div", { style: { font: F(500, 13), color: KB.sub, marginTop: 8 } }, meta),
        tags && tags.length > 0 && (React.createElement("div", { style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 } }, tags.map((t) => React.createElement(Tag, { key: t, tone: "outline" }, t)))),
        updated && React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 5, font: F(500, 12), color: KB.mute, marginTop: 14 } },
            React.createElement(Ico, { n: "refresh", size: 14, sw: 1.8 }),
            updated)));
}
function ProfileFrame({ backLabel, onBack, title, children }) {
    const desktop = useDesktop();
    return (React.createElement("div", { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: desktop ? KB.band : KB.bg } },
        React.createElement(TopBar, { onBack: onBack, backLabel: backLabel, title: desktop ? title : '' }),
        React.createElement("div", { style: { flex: 1, minHeight: 0, overflowY: 'auto' } },
            React.createElement("div", { style: { maxWidth: desktop ? 880 : 'none', margin: '0 auto', padding: desktop ? '20px 24px 48px' : '0 0 32px' } }, children))));
}
// ─── 국내 LP 프로필 ──────────────────────────────────────────
function LpProfile({ name, group, profile, alloc, cio, execs, aumNews, move, returns, articles, deals, invUpdatedAt, insUpdatedAt, onBack, onOpenArticle, onOpenDeal, onOpenInst }) {
    const desktop = useDesktop();
    const p = profile || {};
    const aum = alloc && alloc.aum != null ? alloc.aum : (p.aum != null ? p.aum : null);
    const press = alloc && !alloc.verified && alloc.basis === 'press';
    const aumAsOf = press
        ? `보도 기준 · 비중 ${alloc.asOf || ''}${alloc.aum != null && alloc.aumAsOf && alloc.aumAsOf !== alloc.asOf ? ` · AUM ${alloc.aumAsOf}` : ''}`
        : alloc && alloc.aum != null ? (alloc.asOf || '공시 기준') : (p.aumAsOf || '');
    const latest = articles[0];
    const L = p.leadership || {};
    // 기사에서 확인된 CIO 소식이 프로필 기준일(leadership.asOf, YYYY.MM)보다 새로우면 그것이 최신 — 프로필의 옛 CIO 줄은 숨긴다.
    // 기준일보다 오래된 기사(과거 1년 보강분)는 프로필이 이미 반영한 것으로 보고 보이지 않는다.
    const asOfMs = L.asOf ? Date.parse(String(L.asOf).replace('.', '-') + '-01T00:00:00+09:00') || 0 : 0;
    const cioFresh = !!cio && (!asOfMs || (Date.parse(cio.ts || '') || 0) >= asOfMs);
    const cioIsNewer = cioFresh && cio.status === '선임' && cio.person && (!L.cio || !L.cio.name || L.cio.name !== cio.person);
    const ovDeals = deals.filter((d) => d.overseas).length;
    const head = (React.createElement(ProfileHead, { kicker: React.createElement(React.Fragment, null,
            React.createElement(Tag, { tone: "dark" }, group || '국내 LP'),
            p.curated ? React.createElement(Tag, { tone: "yellow" }, "\uAC80\uC99D \uD504\uB85C\uD544") : React.createElement(Tag, null, "\uC5C5\uAD8C \uC77C\uBC18 \uC815\uBCF4")), name: name, sub: p.eng, meta: [p.founded ? `설립 ${p.founded}년` : '', p.hq || '', p.mandate ? `출자 방식 ${p.mandate}` : ''].filter(Boolean).join(' · '), tags: p.tags, updated: `투자내역·인사·AUM 자동 갱신 · 최근 ${[invUpdatedAt, insUpdatedAt].filter(Boolean).sort().pop() || '-'}` }));
    return (React.createElement(ProfileFrame, { backLabel: "Korea LP", onBack: onBack, title: name },
        desktop ? React.createElement("div", { style: { background: KB.bg, border: `1px solid ${KB.line}`, borderRadius: 2, overflow: 'hidden' } }, head) : head,
        React.createElement(Section, { first: !desktop, title: "\uD575\uC2EC \uC9C0\uD45C", sub: aumAsOf },
            React.createElement("div", { style: { display: 'grid', gridTemplateColumns: desktop ? 'repeat(4, 1fr)' : '1fr 1fr', gap: 8 } },
                React.createElement(Metric, { label: "\uC6B4\uC6A9\uC790\uC0B0(AUM)", value: aum == null ? '–' : (alloc && alloc.aum != null ? '' : '약 ') + fmtJo(aum), note: aumNews && aumNews.display ? `기사 기준 ${aumNews.display} (${aumNews.date})` : '' }),
                React.createElement(Metric, { accent: true, label: "\uB300\uCCB4\uD22C\uC790 \uBE44\uC911", value: alloc && alloc.altPct != null ? fmtPct(alloc.altPct) : '–' }),
                React.createElement(Metric, { label: "\uB300\uCCB4\uD22C\uC790 \uAE08\uC561", value: alloc && alloc.altAmount != null ? fmtJo(alloc.altAmount) : '–' }),
                React.createElement(Metric, { label: "\uB300\uCCB4\uD22C\uC790 \uC911 \uD574\uC678", value: alloc && alloc.overseasAltPct != null ? fmtPct(alloc.overseasAltPct) : '–' })),
            alloc && alloc.sourceNote && React.createElement("div", { style: { font: F(400, 12.5, 1.65), color: KB.sub, marginTop: 12 } }, alloc.sourceNote),
            alloc && alloc.source && (React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 8 } },
                "\uCD9C\uCC98 ",
                alloc.sourceUrl ? React.createElement("a", { href: alloc.sourceUrl, target: "_blank", rel: "noopener noreferrer", style: { color: KB.sub } }, alloc.source) : alloc.source))),
        React.createElement(Section, { title: "\uD22C\uC790\uB0B4\uC5ED", sub: `해외 ${ovDeals} · 전체 ${deals.length}건` },
            React.createElement(DealList, { events: deals, onOpen: onOpenDeal, onInst: onOpenInst, limit: 6, defaultOverseas: false, emptyTitle: "\uC544\uC9C1 \uC218\uC9D1\uB41C \uD22C\uC790\uB0B4\uC5ED\uC774 \uC5C6\uC2B5\uB2C8\uB2E4", emptyDesc: "\uAE30\uC0AC \uC81C\uBAA9\uC5D0 \uCD9C\uC790\u00B7\uC778\uC218\u00B7\uD22C\uC790\u00B7\uC704\uD0C1\uC6B4\uC6A9\uC0AC \uC120\uC815 \uB4F1\uC774 \uB098\uC624\uBA74 \uADFC\uAC70 \uAE30\uC0AC\uC640 \uD568\uAED8 \uC790\uB3D9\uC73C\uB85C \uC313\uC785\uB2C8\uB2E4." })),
        React.createElement(Section, { title: "\uCD5C\uADFC \uB3D9\uD5A5", right: latest && React.createElement(More, { onClick: () => onOpenArticle(latest.id) }, "\uCD5C\uC2E0 \uAE30\uC0AC") },
            React.createElement(RecentActivity, { articles: articles })),
        (p.summary || p.altFocus) && (React.createElement(Section, { title: "\uC6B4\uC6A9 \uAC1C\uC694" },
            p.summary && React.createElement("div", { style: { font: F(400, 14.5, 1.75), color: KB.ink2 } }, p.summary),
            p.altFocus && (React.createElement("div", { style: { marginTop: 12, padding: '13px 15px', background: KB.band, borderRadius: 2 } },
                React.createElement("div", { style: { font: F(700, 12.5), color: KB.gray, marginBottom: 5 } }, "\uB300\uCCB4\uD22C\uC790 \uC811\uADFC"),
                React.createElement("div", { style: { font: F(400, 14, 1.7), color: KB.ink2 } }, p.altFocus))),
            !p.curated && React.createElement("div", { style: { font: F(400, 12, 1.6), color: KB.mute, marginTop: 10 } }, "\uC5C5\uAD8C(\uC720\uD615)\uC758 \uC77C\uBC18\uC801\uC778 \uC6B4\uC6A9 \uBC29\uC2DD \uAE30\uC900 \uC124\uBA85\uC785\uB2C8\uB2E4. \uAE30\uAD00\uBCC4 \uC218\uCE58\u00B7\uB3D9\uD5A5\uC740 \uC704 \uD22C\uC790\uB0B4\uC5ED\u00B7\uAE30\uC0AC\uB97C \uCC38\uACE0\uD558\uC138\uC694."))),
        (L.ceo || L.cio || cio) && (React.createElement(Section, { title: "\uB9AC\uB354\uC2ED", sub: L.asOf ? `${L.asOf} 기준` : '' },
            cioIsNewer && (React.createElement(ExtLink, { first: true, href: cio.url },
                React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                    React.createElement(Tag, { tone: "yellow" }, "CIO \u00B7 \uAE30\uC0AC \uAE30\uC900 \uCD5C\uC2E0"),
                    React.createElement("span", { style: { font: F(700, 15.5), color: KB.ink } }, cio.person),
                    cio.background && React.createElement("span", { style: { font: F(500, 13), color: KB.sub } }, cio.background === '내부' ? '내부 출신' : `전 ${cio.background}`)),
                React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 6 } },
                    cio.date,
                    " \u00B7 ",
                    cio.source))),
            [['대표', L.ceo], ['CIO', cioIsNewer ? null : L.cio]].filter(([, x]) => x).map(([badge, x], i) => (React.createElement("div", { key: badge, style: { padding: '13px 0', borderTop: cioIsNewer || i ? `1px solid ${KB.line2}` : 'none' } },
                React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                    React.createElement(Tag, null, x.title || badge),
                    x.name ? React.createElement("span", { style: { font: F(700, 15.5), color: KB.ink } }, x.name) : React.createElement("span", { style: { font: F(600, 14), color: KB.gray } }, "\uACF5\uC11D\u00B7\uC778\uC120 \uC9C4\uD589"),
                    x.born && React.createElement("span", { style: { font: F(500, 13), color: KB.mute } },
                        x.born,
                        "\uB144\uC0DD")),
                (x.bio || x.note) && React.createElement("div", { style: { font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 6 } }, x.bio || x.note)))),
            cioFresh && !cioIsNewer && !(L.cio && L.cio.name && cio.person === L.cio.name && cio.status === '선임') && (React.createElement(ExtLink, { href: cio.url },
                React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                    React.createElement(Tag, { tone: "outline" }, "CIO \uC778\uC120"),
                    React.createElement("span", { style: { font: F(600, 14), color: KB.ink } }, cio.note)),
                React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 6 } },
                    cio.date,
                    " \u00B7 ",
                    cio.source))))),
        execs && execs.length > 0 && (React.createElement(Section, { title: "\uAE30\uAD00\uC7A5\u00B7\uC6B4\uC6A9\uC870\uC9C1 \uC778\uC0AC", sub: "\uAE30\uAD00\uC7A5\u00B7\uD22C\uC790 \uB77C\uC778 \u00B7 \uC778\uC0AC \uAE30\uC0AC \uD310\uB3C5" }, execs.map((e, i) => (React.createElement(ExtLink, { key: e.key || i, first: i === 0, href: e.url },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                React.createElement("span", { style: { font: F(700, 15), color: KB.ink } }, e.person),
                React.createElement("span", { style: { font: F(500, 13.5), color: KB.sub } }, nm(e.title)),
                React.createElement(Tag, { tone: "outline" }, e.action)),
            e.prev && React.createElement("div", { style: { font: F(500, 12.5), color: KB.sub, marginTop: 4 } },
                "\uC804 ",
                e.prev),
            React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 5 } },
                e.date,
                " \u00B7 ",
                e.source)))))),
        move && (React.createElement(Section, { title: "\uC9C0\uBC29\uC774\uC804" },
            React.createElement(ExtLink, { first: true, href: move.url },
                React.createElement(Tag, { tone: "outline" }, move.stage),
                React.createElement("div", { style: { font: F(500, 14.5, 1.5), color: KB.ink, marginTop: 8 } }, nm(move.title)),
                React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 5 } },
                    move.date,
                    " \u00B7 ",
                    move.source)))),
        alloc && alloc.trend && alloc.trend.length >= 2 && (React.createElement(Section, { title: "\uB300\uCCB4\uD22C\uC790 \uBE44\uC911 \uCD94\uC774", sub: "\uC5F0\uB9D0 \uAE30\uC900 %" },
            React.createElement(AltTrend, { trend: alloc.trend }))),
        returns && returns.length > 0 && (React.createElement(Section, { title: "\uC790\uC0B0\uAD70\uBCC4 \uC218\uC775\uB960", sub: "\uAE30\uC0AC \uAE30\uC900" }, returns.map((r, i) => (React.createElement(ExtLink, { key: r.asset + i, first: i === 0, href: r.url },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 10 } },
                React.createElement("span", { style: { flex: 1, font: F(500, 15), color: KB.ink } }, r.label),
                React.createElement(Delta, { v: r.value, digits: 1, size: 15 }),
                React.createElement("span", { style: { font: F(500, 12), color: KB.mute } }, r.date))))))),
        React.createElement(Section, { title: "\uAD00\uB828 \uAE30\uC0AC", sub: `${articles.length}건` },
            articles.length ? articles.slice(0, 30).map((a, i) => React.createElement(MiniArticle, { key: a.id, a: a, first: i === 0, onOpen: onOpenArticle }))
                : React.createElement(Empty, { compact: true, title: `최근 3개월 ${name} 관련 기사가 없습니다` }),
            React.createElement("div", { style: { font: F(400, 12, 1.7), color: KB.mute, marginTop: 16 } },
                p.asOf ? `기준 정보 ${p.asOf}. ` : '',
                "\uD22C\uC790\uB0B4\uC5ED\u00B7\uC778\uC0AC\u00B7AUM\u00B7\uAD00\uB828 \uAE30\uC0AC\uB294 3\uC2DC\uAC04\uB9C8\uB2E4 \uAE30\uC0AC\uC5D0\uC11C \uC790\uB3D9 \uAC31\uC2E0\uB418\uBA70, \uAC01 \uD56D\uBAA9\uC740 \uADFC\uAC70 \uAE30\uC0AC\uB85C \uC5F0\uACB0\uB429\uB2C8\uB2E4."))));
}
// ─── 해외 GP 프로필 ──────────────────────────────────────────
function GpProfile({ name, profile, articles, deals, lpLinks, frEvents, aumNews, invUpdatedAt, brief, briefRefs, onBack, onOpenArticle, onOpenDeal, onOpenInst }) {
    const desktop = useDesktop();
    const p = profile || {};
    const latest = articles[0];
    const head = (React.createElement(ProfileHead, { kicker: React.createElement(React.Fragment, null,
            React.createElement(Tag, { tone: "dark" }, "Global GP"),
            p.listed && React.createElement(Tag, { tone: "outline" }, p.listed)), name: name, meta: [p.founded ? `설립 ${p.founded}년` : '', p.hq || ''].filter(Boolean).join(' · '), tags: p.tags, updated: `딜·펀드·기사 자동 갱신 · 최근 ${invUpdatedAt || '-'}` }));
    return (React.createElement(ProfileFrame, { backLabel: "Global GP", onBack: onBack, title: name },
        desktop ? React.createElement("div", { style: { background: KB.bg, border: `1px solid ${KB.line}`, borderRadius: 2, overflow: 'hidden' } }, head) : head,
        p.summary && (React.createElement("div", { style: { background: KB.bg, padding: desktop ? '16px 20px' : '0 20px 18px', marginTop: desktop ? 16 : 0, border: desktop ? `1px solid ${KB.line}` : 'none', borderRadius: desktop ? 2 : 0 } },
            React.createElement("div", { style: { font: F(400, 14.5, 1.75), color: KB.ink2 } }, p.summary))),
        brief && (brief.summary || (brief.points || []).length > 0) && (React.createElement(Section, { title: "\uCD5C\uADFC 2\uC8FC \uB3D9\uD5A5", sub: `Claude 요약 · ${brief.asOf || ''} · 기사 ${brief.n || 0}건 기준` },
            brief.summary && React.createElement(FocusNote, { style: { font: F(500, 14.5, 1.7) } }, nm(brief.summary)),
            React.createElement(Bullets, { style: { marginTop: 8 }, items: (brief.points || []).map((pt, i) => (React.createElement("span", { key: i, style: { wordBreak: 'keep-all' } },
                    nm(pt.text),
                    (pt.ids || []).filter((id) => briefRefs && briefRefs[id]).map((id) => (React.createElement(SrcLink, { key: id, name: briefRefs[id].s, onClick: () => onOpenArticle(id, { url: briefRefs[id].u }) })))))) }))),
        React.createElement(Section, { title: "\uD575\uC2EC \uC9C0\uD45C" },
            React.createElement("div", { style: { display: 'grid', gridTemplateColumns: desktop ? 'repeat(3, 1fr)' : '1fr 1fr', gap: 8 } },
                React.createElement(Metric, { label: "\uC6B4\uC6A9\uC790\uC0B0(AUM)", value: p.aum || '–', note: p.aumAsOf || '' }),
                aumNews && aumNews.display
                    ? React.createElement(Metric, { accent: true, label: "\uAE30\uC0AC \uAE30\uC900 AUM", value: aumNews.display, note: `${aumNews.date} · ${aumNews.source}` })
                    : React.createElement(Metric, { label: "\uD22C\uC790\uB0B4\uC5ED(\uB204\uC801)", value: `${deals.length}건` }),
                React.createElement(Metric, { label: "\uCD5C\uADFC 30\uC77C \uAE30\uC0AC", value: `${articles.filter((a) => Date.now() - itemMs(a) < 30 * 86400000).length}건` }))),
        React.createElement(Section, { title: "\uB51C\u00B7\uD22C\uC790 \uB0B4\uC5ED", sub: `${deals.length}건 · 인수·매각·펀드 결성·출자 유치` },
            React.createElement(DealList, { events: deals, onOpen: onOpenDeal, limit: 8, emptyTitle: "\uC544\uC9C1 \uC218\uC9D1\uB41C \uB51C\uC774 \uC5C6\uC2B5\uB2C8\uB2E4", emptyDesc: "\uAE30\uC0AC \uC81C\uBAA9\uC5D0 \uC778\uC218\u00B7\uB9E4\uAC01\u00B7\uD380\uB4DC \uACB0\uC131 \uB4F1\uC774 \uB098\uC624\uBA74 \uADFC\uAC70 \uAE30\uC0AC\uC640 \uD568\uAED8 \uC790\uB3D9\uC73C\uB85C \uC313\uC785\uB2C8\uB2E4." })),
        lpLinks && lpLinks.length > 0 && (React.createElement(Section, { title: "\uAD6D\uB0B4 LP\uC640\uC758 \uAC70\uB798", sub: "\uAE30\uC0AC\uC5D0\uC11C \uD568\uAED8 \uD655\uC778\uB41C \uAE30\uAD00" },
            React.createElement(DealList, { events: lpLinks, onOpen: onOpenDeal, onInst: onOpenInst, showInst: true, limit: 6 }))),
        frEvents && frEvents.length > 0 && (React.createElement(Section, { title: "\uD380\uB4DC\uB808\uC774\uC9D5" }, frEvents.slice(0, 6).map((f, i) => (React.createElement("div", { key: f.id + i, onClick: () => onOpenArticle(f.id, f), style: { padding: '13px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none', cursor: 'pointer' } },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                React.createElement(Tag, { tone: /파이널|클로즈/.test(f.stage) ? 'yellow' : 'outline' }, f.stage),
                f.size && React.createElement("span", { style: { font: F(700, 14), color: KB.gray } }, f.size),
                React.createElement("span", { style: { marginLeft: 'auto', font: F(500, 12), color: KB.mute } }, f.date)),
            React.createElement("div", { style: { font: F(500, 14.5, 1.5), color: KB.ink, marginTop: 6 } }, nm(f.title))))))),
        ((p.people && p.people.length) || p.note) && (React.createElement(Section, { title: "\uD575\uC2EC \uC778\uBB3C \u00B7 \uCEE4\uBC84\uB9AC\uC9C0" },
            (p.people || []).map((pp, i) => (React.createElement("div", { key: pp.name + i, style: { padding: '13px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none' } },
                React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                    React.createElement("span", { style: { font: F(700, 15.5), color: KB.ink } }, pp.name),
                    React.createElement("span", { style: { font: F(500, 13), color: KB.sub } }, nm(pp.title))),
                pp.note && React.createElement("div", { style: { font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 6 } }, pp.note)))),
            p.note && (React.createElement("div", { style: { marginTop: p.people && p.people.length ? 10 : 0, padding: '13px 15px', background: KB.yellowTint, borderRadius: 2 } },
                React.createElement("div", { style: { font: F(700, 12.5), color: KB.gray, marginBottom: 5 } }, "\uCEE4\uBC84\uB9AC\uC9C0 \uB178\uD2B8"),
                React.createElement("div", { style: { font: F(500, 14, 1.65), color: KB.ink2 } }, p.note))))),
        (p.flagship || (p.strengths && p.strengths.length)) && (React.createElement(Section, { title: "\uAC15\uC810 \uC804\uB7B5", sub: "\uADFC\uAC70 \uD3EC\uD568" },
            p.flagship && (React.createElement("div", { style: { padding: '12px 14px', background: KB.band, borderRadius: 2, marginBottom: 6 } },
                React.createElement("div", { style: { font: F(700, 12.5), color: KB.gray, marginBottom: 4 } }, "\uD50C\uB798\uADF8\uC2ED \uD380\uB4DC"),
                React.createElement("div", { style: { font: F(500, 14, 1.6), color: KB.ink2 } }, p.flagship))),
            (p.strengths || []).map((st, i) => (React.createElement("div", { key: i, style: { padding: '13px 0', borderTop: i || p.flagship ? `1px solid ${KB.line2}` : 'none' } },
                React.createElement("div", { style: { font: F(700, 15), color: KB.ink } }, st.k && ASSET[st.k] ? ASSET[st.k].label : (st.label || '전략')),
                st.note && React.createElement("div", { style: { font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 4 } }, st.note)))))),
        React.createElement(Section, { title: "\uCD5C\uADFC \uB3D9\uD5A5", right: latest && React.createElement(More, { onClick: () => onOpenArticle(latest.id) }, "\uCD5C\uC2E0 \uAE30\uC0AC") },
            React.createElement(RecentActivity, { articles: articles })),
        React.createElement(Section, { title: "\uAD00\uB828 \uAE30\uC0AC", sub: `${articles.length}건` },
            articles.length ? articles.slice(0, 30).map((a, i) => React.createElement(MiniArticle, { key: a.id, a: a, first: i === 0, onOpen: onOpenArticle }))
                : React.createElement(Empty, { compact: true, title: `최근 3개월 ${name} 관련 기사가 없습니다` }),
            React.createElement("div", { style: { font: F(400, 12, 1.7), color: KB.mute, marginTop: 16 } }, "\uAE30\uC900 \uC815\uBCF4\uB294 \uACF5\uAC1C \uC790\uB8CC(\uC5F0\uCC28\uBCF4\uACE0\uC11C\u00B7\uACF5\uC2DC\u00B7\uC8FC\uC694 \uBCF4\uB3C4) \uAE30\uC900\uC774\uBA70 AUM\uC740 \uADFC\uC0AC\uCE58\uC785\uB2C8\uB2E4. \uB51C\u00B7\uD380\uB4DC\uB808\uC774\uC9D5\u00B7\uAE30\uC0AC\u00B7\uAE30\uC0AC \uAE30\uC900 AUM\uC740 3\uC2DC\uAC04\uB9C8\uB2E4 \uC790\uB3D9 \uAC31\uC2E0\uB429\uB2C8\uB2E4."))));
}
// ─── 대체투자 배분 비교 (Korea LP › 배분·인사) ───────────────────
function AllocBars({ rows, sel, onSelect }) {
    const max = Math.max(...rows.map((r) => r.altPct || 0), 1);
    return (React.createElement("div", null, rows.map((r, i) => {
        const on = sel === r.name;
        return (React.createElement("div", { key: r.name, onClick: () => onSelect(r.name), style: { padding: '10px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none', cursor: 'pointer' } },
            React.createElement("div", { style: { display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 7 } },
                React.createElement("span", { style: { font: on ? F(700, 14.5) : F(500, 14.5), color: KB.ink, flex: 1 } },
                    r.name,
                    !r.verified && React.createElement("span", { style: { font: F(500, 11), color: KB.mute, marginLeft: 6 } }, "\uBCF4\uB3C4 \uAE30\uC900")),
                React.createElement("span", { style: { font: F(700, 14.5), color: KB.ink } }, fmtPct(r.altPct)),
                React.createElement("span", { style: { font: F(500, 12), color: KB.mute, minWidth: 64, textAlign: 'right' } }, fmtJo(r.altAmount))),
            React.createElement("div", { style: { position: 'relative', height: 8, borderRadius: 4, background: KB.band, overflow: 'hidden' } },
                React.createElement("div", { style: { position: 'absolute', inset: 0, width: (r.altPct / max * 100) + '%', background: on ? KB.gray : KB.faint, borderRadius: 4 } }),
                React.createElement("div", { style: { position: 'absolute', inset: 0, width: (r.altPct * (r.overseasAltPct || 0) / 100 / max * 100) + '%', background: KB.yellow, borderRadius: 4 } }))));
    })));
}
function AllocView({ alloc, insights, onOpenLp }) {
    const all = (alloc && alloc.institutions) || [];
    const [sel, setSel] = React.useState(null);
    const [q, setQ] = React.useState('');
    const desktop = useDesktop();
    const qa = q.trim().toLowerCase(), qb = (nm(q.trim()) || '').toLowerCase();
    const hit = (s) => { if (!qa)
        return true; const t = String(s || '').toLowerCase(); return t.includes(qa) || (!!qb && t.includes(qb)); };
    const rows = all.filter((r) => hit(`${r.name} ${r.group}`));
    const cur = rows.find((r) => r.name === sel) || rows[0];
    if (!all.length)
        return React.createElement(Empty, { title: "\uBC30\uBD84 \uB370\uC774\uD130\uB97C \uBD88\uB7EC\uC624\uB294 \uC911\uC785\uB2C8\uB2E4" });
    const ins0 = insights || {};
    const ins = qa ? {
        ...ins0,
        cios: (ins0.cios || []).filter((c) => hit(`${c.inst} ${c.note} ${c.status}`)),
        execs: (ins0.execs || []).filter((e) => hit(`${e.inst} ${e.title} ${e.person} ${e.action}`)),
        relocations: (ins0.relocations || []).filter((m) => hit(`${m.inst} ${m.title} ${m.stage}`)),
        aums: (ins0.aums || []).filter((x) => hit(x.inst)),
        assetReturns: (ins0.assetReturns || []).filter((r) => hit(`${r.label} ${r.inst || ''}`)),
    } : ins0;
    return (React.createElement(React.Fragment, null,
        React.createElement("div", { style: desktop ? { padding: 4, marginBottom: 14, background: KB.card, borderRadius: 2, border: `1px solid ${KB.line}` } : { padding: '16px 20px 0' } },
            React.createElement(SearchField, { value: q, onChange: setQ, onClear: () => setQ(''), placeholder: "\uAE30\uAD00\u00B7\uC778\uBB3C\u00B7\uC774\uC288 \uAC80\uC0C9 (\uC608: \uAD6D\uBBFC\uC5F0\uAE08, CIO, \uC804\uC8FC)" })),
        React.createElement(Section, { first: true, title: "\uAE30\uAD00\uBCC4 \uB300\uCCB4\uD22C\uC790 \uBE44\uC911", sub: alloc.asOf, right: React.createElement("span", { style: { display: 'flex', alignItems: 'center', gap: 10, font: F(500, 12), color: KB.sub } },
                React.createElement("span", { style: { display: 'flex', alignItems: 'center', gap: 4 } },
                    React.createElement("span", { style: { width: 10, height: 10, borderRadius: 2, background: KB.yellow } }),
                    "\uD574\uC678"),
                React.createElement("span", { style: { display: 'flex', alignItems: 'center', gap: 4 } },
                    React.createElement("span", { style: { width: 10, height: 10, borderRadius: 2, background: KB.faint } }),
                    "\uC804\uCCB4")) },
            rows.length ? React.createElement(AllocBars, { rows: rows, sel: cur && cur.name, onSelect: setSel }) : React.createElement(Empty, { compact: true, title: "\uC77C\uCE58\uD558\uB294 \uAE30\uAD00\uC774 \uC5C6\uC2B5\uB2C8\uB2E4" }),
            cur && (React.createElement("div", { style: { marginTop: 16, padding: 16, border: `1px solid ${KB.line}`, borderRadius: 2 } },
                React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 } },
                    React.createElement("span", { style: { font: F(700, 17), color: KB.ink } }, cur.name),
                    React.createElement(Tag, null, cur.group),
                    cur.verified ? React.createElement(Tag, { tone: "yellow" }, "\uACF5\uC2DC \uD655\uC815") : React.createElement(Tag, { tone: "outline" }, cur.basis === 'press' ? `보도 기준 · ${cur.asOf || ''}` : '공시 추정치')),
                React.createElement("div", { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 } },
                    React.createElement(Metric, { label: "\uC6B4\uC6A9\uC790\uC0B0(AUM)", value: fmtJo(cur.aum) }),
                    React.createElement(Metric, { accent: true, label: "\uB300\uCCB4\uD22C\uC790 \uAE08\uC561", value: fmtJo(cur.altAmount) }),
                    React.createElement(Metric, { label: "\uB300\uCCB4\uD22C\uC790 \uBE44\uC911", value: fmtPct(cur.altPct) }),
                    React.createElement(Metric, { label: "\uB300\uCCB4\uD22C\uC790 \uC911 \uD574\uC678", value: fmtPct(cur.overseasAltPct) })),
                (cur.sourceNote || cur.source) && (React.createElement("div", { style: { font: F(400, 12.5, 1.65), color: KB.sub, marginTop: 10 } },
                    cur.sourceNote && React.createElement("div", null, cur.sourceNote),
                    cur.source && React.createElement("div", { style: { marginTop: 4, color: KB.mute } },
                        "\uCD9C\uCC98 ",
                        cur.sourceUrl ? React.createElement("a", { href: cur.sourceUrl, target: "_blank", rel: "noopener noreferrer", style: { color: KB.sub } }, cur.source) : cur.source,
                        cur.checkedAt ? ` · ${cur.checkedAt} 확인` : ''))),
                React.createElement("div", { style: { marginTop: 12 } },
                    React.createElement(Btn, { kind: "dark", full: true, onClick: () => onOpenLp(cur.name) },
                        cur.name,
                        " \uD504\uB85C\uD544 \uBCF4\uAE30")))),
            alloc.note && React.createElement("div", { style: { font: F(400, 12, 1.65), color: KB.mute, marginTop: 12 } },
                "\u203B ",
                alloc.note)),
        React.createElement(Section, { title: "CIO \uC778\uC120 \uD604\uD669", sub: `인사 기사 판독·원문 대조${ins.updatedAt ? ' · ' + ins.updatedAt : ''}` }, (ins.cios || []).length ? ins.cios.map((c, i) => (React.createElement(ListRow, { key: c.inst + i, first: i === 0, chevron: true, onClick: () => onOpenLp(c.inst) },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                React.createElement("span", { style: { font: F(700, 15), color: KB.ink } }, c.inst),
                React.createElement(Tag, { tone: c.status === '선임' ? 'yellow' : 'outline' }, c.status)),
            React.createElement("div", { style: { font: F(500, 13.5), color: KB.ink2, marginTop: 5 } }, c.note),
            React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 4 } },
                c.date,
                " \u00B7 ",
                c.source)))) : React.createElement(Empty, { compact: true, title: "\uAE30\uC0AC\uC5D0\uC11C \uD655\uC778\uB41C CIO \uC778\uC120 \uC18C\uC2DD\uC774 \uC5C6\uC2B5\uB2C8\uB2E4" })),
        React.createElement(Section, { title: "\uAE30\uAD00\uC7A5\u00B7\uC6B4\uC6A9\uC870\uC9C1 \uC778\uC0AC", sub: "\uAE30\uAD00\uC7A5\u00B7\uBCF8\uBD80\uC7A5\u00B7\uC2E4\uC7A5\u00B7\uD300\uC7A5 \u00B7 \uCD5C\uADFC\uC21C" }, (ins.execs || []).length ? ins.execs.slice(0, 20).map((e, i) => (React.createElement(ListRow, { key: e.key || i, first: i === 0, chevron: true, onClick: () => onOpenLp(e.inst) },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                React.createElement("span", { style: { font: F(700, 15), color: KB.ink } }, e.inst),
                React.createElement("span", { style: { font: F(500, 13.5), color: KB.sub } }, nm(e.title))),
            React.createElement("div", { style: { font: F(500, 13.5), color: KB.ink2, marginTop: 5 } },
                e.person,
                " ",
                e.action,
                e.prev ? ` · 전 ${e.prev}` : ''),
            React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 4 } },
                e.date,
                " \u00B7 ",
                e.source)))) : React.createElement(Empty, { compact: true, title: "\uAE30\uC0AC\uC5D0\uC11C \uD655\uC778\uB41C \uC2E4\uBB34 \uC778\uC0AC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" })),
        React.createElement(Section, { title: "\uC9C0\uBC29\uC774\uC804 \uC774\uC288", sub: "\uACF5\uC81C\uD68C\u00B7\uAD6D\uCC45\uC740\uD589\u00B7\uC5F0\uAE30\uAE08" }, (ins.relocations || []).length ? ins.relocations.slice(0, 12).map((m, i) => (React.createElement(ListRow, { key: m.inst + i, first: i === 0, chevron: true, onClick: () => onOpenLp(m.inst) },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                React.createElement("span", { style: { font: F(700, 15), color: KB.ink } }, m.inst),
                React.createElement(Tag, { tone: "outline" }, m.stage)),
            React.createElement("div", { style: { font: F(500, 13.5, 1.5), color: KB.ink2, marginTop: 5 } }, nm(m.title)),
            React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 4 } },
                m.date,
                " \u00B7 ",
                m.source)))) : React.createElement(Empty, { compact: true, title: "\uC218\uC9D1\uB41C \uC9C0\uBC29\uC774\uC804 \uC774\uC288\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" })),
        React.createElement(Section, { title: "\uC6B4\uC6A9\uC790\uC0B0(AUM) \uCD5C\uC2E0\uD654", sub: "\uAE30\uC0AC \uC2A4\uD06C\uB9AC\uB2DD" },
            (ins.aums || []).filter((x) => x.unit === 'KRW').length ? ins.aums.filter((x) => x.unit === 'KRW').map((x, i) => (React.createElement(ListRow, { key: x.inst + i, first: i === 0, chevron: true, onClick: () => onOpenLp(x.inst) },
                React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 10 } },
                    React.createElement("span", { style: { flex: 1, font: F(500, 15), color: KB.ink } }, x.inst),
                    React.createElement("span", { style: { font: F(700, 15), color: KB.ink } }, x.display)),
                React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 4 } },
                    x.date,
                    " \u00B7 ",
                    x.source,
                    x.ref ? ` · 공시 ${Math.round(x.ref / 10000).toLocaleString('ko-KR')}조원` : '')))) : React.createElement(Empty, { compact: true, title: "\uAE30\uC0AC\uC5D0\uC11C \uD655\uC778\uB41C AUM \uC218\uCE58\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" }),
            React.createElement("div", { style: { font: F(400, 12, 1.65), color: KB.mute, marginTop: 10 } }, "\u2018\uC6B4\uC6A9\uC790\uC0B0\u00B7\uAE30\uAE08 \uADDC\uBAA8\u00B7\uC801\uB9BD\uAE08\u2019 \uBB38\uAD6C\uC640 \uD568\uAED8 \uC4F0\uC778 \uC218\uCE58\uB9CC \uBC18\uC601\uD558\uACE0, \uACF5\uC2DC AUM\uACFC \uADDC\uBAA8\uAC00 \uD06C\uAC8C \uB2E4\uB978 \uC218\uCE58(\uD558\uC704 \uD3EC\uD2B8\uD3F4\uB9AC\uC624 \uAE08\uC561 \uB4F1)\uB294 \uC81C\uC678\uD569\uB2C8\uB2E4.")),
        (ins.assetReturns || []).length > 0 && (React.createElement(Section, { title: "\uC790\uC0B0\uAD70\uBCC4 \uC218\uC775\uB960", sub: "\uCD5C\uADFC \uAE30\uC0AC \uAE30\uC900" }, ins.assetReturns.map((r, i) => (React.createElement(ExtLink, { key: r.asset + i, first: i === 0, href: r.url },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 10 } },
                React.createElement("span", { style: { flex: 1, font: F(500, 15), color: KB.ink } },
                    r.label,
                    r.inst ? React.createElement("span", { style: { color: KB.mute } },
                        " \u00B7 ",
                        r.inst) : null),
                React.createElement(Delta, { v: r.value, digits: 1, size: 15 }),
                React.createElement("span", { style: { font: F(500, 12), color: KB.mute } }, r.date)))))))));
}
// ─── 펀드레이징 (운용사·펀드별 모집 단계와 단계별 일자) ─────────────
const FR_STEPS = ['모집 중', '1차 클로즈', '중간 클로즈', '클로즈', '파이널 클로즈'];
const FR_LABEL = { '모집 중': '모집 개시', '1차 클로즈': '1차 클로즈', '중간 클로즈': '중간 클로즈', '클로즈': '클로즈(단계 미상)', '파이널 클로즈': '파이널 클로즈' };
const frTone = (st) => (st === '파이널 클로즈' ? 'dark' : st === '모집 중' ? 'outline' : 'yellow');
const stratOf = (f) => f.strategy || (ASSET[f.asset] && ASSET[f.asset].label) || 'Alternatives';
const fundTitle = (f) => f.fund || (/\bfund$|펀드$/i.test(f.gp) ? f.gp : `${f.gp} · ${stratOf(f)}`);
// 공식 펀드명을 못 찾은 경우 이름처럼 보이지 않게 표시
const Unnamed = ({ f }) => (f.fund ? null : React.createElement("span", { style: { font: F(500, 12), color: KB.mute, marginLeft: 6, whiteSpace: 'nowrap' } }, "\uD380\uB4DC\uBA85 \uBBF8\uD655\uC778"));
const frDate = (s) => (s && s.ts ? fmtDate(itemMs(s)) : '');
const lastStage = (f) => f.stages[f.stages.length - 1];
// 단계별 타임라인
function FundTimeline({ f, onOpenStage }) {
    const reached = new Set(f.stages.map((s) => s.stage));
    const steps = FR_STEPS.filter((k) => k !== '클로즈' || reached.has('클로즈'));
    return (React.createElement("div", { style: { marginTop: 12 } },
        steps.map((k, i) => {
            const s = f.stages.find((x) => x.stage === k);
            const last = i === steps.length - 1;
            const col = s ? (k === '파이널 클로즈' ? KB.ink : KB.yellow) : KB.line;
            return (React.createElement("div", { key: k, onClick: () => s && onOpenStage(s), style: { display: 'flex', gap: 12, cursor: s ? 'pointer' : 'default', minHeight: 32 } },
                React.createElement("div", { style: { width: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 } },
                    React.createElement("span", { style: { width: 11, height: 11, borderRadius: 6, marginTop: 4, background: s ? col : KB.card, border: `2px solid ${col}`, boxSizing: 'border-box' } }),
                    !last && React.createElement("span", { style: { flex: 1, width: 2, background: s ? KB.yellowLine : KB.line2, marginTop: 2 } })),
                React.createElement("div", { style: { flex: 1, minWidth: 0, paddingBottom: last ? 0 : 8 } },
                    React.createElement("div", { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
                        React.createElement("span", { style: { font: s ? F(600, 14) : F(500, 14), color: s ? KB.ink : KB.faint } }, FR_LABEL[k]),
                        s && React.createElement("span", { style: { font: F(600, 13), color: KB.sub } },
                            frDate(s),
                            s.dated ? '' : ' 보도'),
                        s && s.size && React.createElement("span", { style: { font: F(700, 13.5), color: KB.gray } }, s.size)),
                    s && React.createElement("div", { style: { font: F(500, 12.5, 1.45), color: KB.mute, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
                        s.source,
                        s.reports > 1 ? ` 외 ${s.reports - 1}건` : '',
                        " \u00B7 ",
                        nm(s.tko || s.title)))));
        }),
        f.dropped && f.dropped.length > 0 && (React.createElement("div", { style: { font: F(500, 12, 1.55), color: KB.mute, marginTop: 6, padding: '8px 10px', background: KB.band, borderRadius: 2 } },
            "\uC2DC\uAC04 \uC21C\uC11C\uAC00 \uB9DE\uC9C0 \uC54A\uB294 \uBCF4\uB3C4 ",
            f.dropped.length,
            "\uAC74(\uC608: \uD074\uB85C\uC988 \uC774\uD6C4\uC758 \u2018\uBAA8\uC9D1\u2019 \uAE30\uC0AC)\uC740 \uB2E4\uB978 \uBE48\uD2F0\uC9C0\uC774\uAC70\uB098 \uC7AC\uBCF4\uB3C4\uB85C \uBCF4\uACE0 \uD0C0\uC784\uB77C\uC778\uC5D0\uC11C \uC81C\uC678\uD588\uC2B5\uB2C8\uB2E4."))));
}
function FundCard({ f, onOpenStage, onGp, first }) {
    return (React.createElement("div", { style: { padding: '16px 0', borderTop: first ? 'none' : `1px solid ${KB.line2}` } },
        React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
            React.createElement(Tag, { tone: frTone(f.status) }, f.status),
            React.createElement(Tag, null, stratOf(f)),
            !f.fund && React.createElement("span", { style: { font: F(500, 12), color: KB.mute } }, "\uACF5\uC2DD \uD380\uB4DC\uBA85 \uBBF8\uD655\uC778")),
        React.createElement("div", { style: { font: F(700, 16.5, 1.4), color: KB.ink, marginTop: 8, wordBreak: 'keep-all' } }, fundTitle(f)),
        React.createElement("div", { style: { display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4, font: F(500, 13), color: KB.sub } },
            React.createElement("span", { onClick: () => onGp && onGp(f.gp), style: { font: F(600, 13), color: KB.gray, cursor: onGp ? 'pointer' : 'default' } }, f.gp),
            f.target && React.createElement("span", null,
                "\uBAA9\uD45C ",
                f.target),
            f.hardcap && React.createElement("span", null,
                "\uD558\uB4DC\uCEA1 ",
                f.hardcap)),
        React.createElement(FundTimeline, { f: f, onOpenStage: onOpenStage })));
}
// 운용사별 보기의 한 줄(누르면 타임라인 펼침)
function FundLine({ f, onOpenStage, first }) {
    const [open, setOpen] = React.useState(false);
    const ls = lastStage(f);
    // 모집 중 펀드의 '금액'이 목표액과 같으면 모은 돈처럼 보이지 않게 따로 표시하지 않는다
    const amt = ls && ls.size && !(f.status === '모집 중' && f.target && ls.size === f.target) ? ls.size : '';
    const meta = [f.fund ? stratOf(f) : '', ls ? `${FR_LABEL[ls.stage]} ${frDate(ls)}` : '', f.target ? `목표 ${f.target}` : ''].filter(Boolean).join(' · ');
    return (React.createElement("div", { style: { borderTop: first ? 'none' : `1px solid ${KB.line2}` } },
        React.createElement("div", { onClick: () => setOpen((o) => !o), style: { padding: '12px 0', cursor: 'pointer' } },
            React.createElement("div", { style: { display: 'flex', alignItems: 'flex-start', gap: 8 } },
                React.createElement("div", { style: { flex: 1, minWidth: 0, font: F(600, 15, 1.45), color: f.fund ? KB.ink : KB.ink2, wordBreak: 'keep-all', overflowWrap: 'anywhere' } },
                    f.fund || `${stratOf(f)} 펀드`,
                    React.createElement(Unnamed, { f: f })),
                React.createElement("span", { style: { color: KB.faint, transform: open ? 'rotate(180deg)' : 'none', display: 'flex', marginTop: 2 } },
                    React.createElement(Ico, { n: "down", size: 16, sw: 2 }))),
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 } },
                React.createElement(Tag, { tone: frTone(f.status) }, f.status),
                amt && React.createElement("span", { style: { font: F(700, 14), color: KB.gray, whiteSpace: 'nowrap' } }, amt),
                meta && React.createElement("span", { style: { font: F(500, 12.5, 1.5), color: KB.mute } }, meta))),
        open && React.createElement("div", { style: { paddingBottom: 12 } },
            React.createElement(FundTimeline, { f: f, onOpenStage: onOpenStage }))));
}
// 펀드레이징 캘린더 — 펀드별 단계(모집 개시·1차·중간·파이널 클로즈)를 날짜에 찍는다
const stageColor = (st) => (st === '파이널 클로즈' ? KB.ink : st === '모집 중' ? '#B5B7B9' : KB.yellow);
function FrCalendar({ funds, onOpenStage, onGp }) {
    const desktop = useDesktop();
    const evs = [];
    funds.forEach((f) => f.stages.forEach((st) => { const ms = itemMs(st); if (ms)
        evs.push({ f, st, ms, ...kstYMD(ms) }); }));
    evs.sort((a, b) => b.ms - a.ms);
    const latest = evs[0];
    const [ym, setYm] = React.useState(() => (latest ? [latest.y, latest.m] : [2026, 1]));
    const [day, setDay] = React.useState(null);
    const [y, m] = ym;
    const monthEvs = evs.filter((e) => e.y === y && e.m === m);
    const byDay = {};
    monthEvs.forEach((e) => { (byDay[e.d] = byDay[e.d] || []).push(e); });
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
    const move = (dm) => { const t = new Date(Date.UTC(y, m - 1 + dm, 1)); setYm([t.getUTCFullYear(), t.getUTCMonth() + 1]); setDay(null); };
    const today = kstYMD(Date.now());
    const shown = day ? (byDay[day] || []) : monthEvs;
    const cellH = desktop ? 78 : 50;
    let lastD = null;
    return (React.createElement("div", null,
        React.createElement("div", { style: { border: `1px solid ${KB.line}`, borderRadius: 2, background: KB.card, padding: desktop ? '12px 12px 10px' : '10px 6px 8px' } },
            React.createElement("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, marginBottom: 8 } },
                React.createElement("span", { onClick: () => move(-1), style: { cursor: 'pointer', color: KB.sub, transform: 'scaleX(-1)', display: 'flex' } },
                    React.createElement(Ico, { n: "chevron", size: 20, sw: 2 })),
                React.createElement("span", { style: { font: F(700, 16), color: KB.ink, minWidth: 110, textAlign: 'center' } },
                    y,
                    "\uB144 ",
                    pad2(m),
                    "\uC6D4"),
                React.createElement("span", { onClick: () => move(1), style: { cursor: 'pointer', color: KB.sub, display: 'flex' } },
                    React.createElement(Ico, { n: "chevron", size: 20, sw: 2 }))),
            React.createElement("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', textAlign: 'center' } },
                ['일', '월', '화', '수', '목', '금', '토'].map((w, i) => React.createElement("div", { key: w, style: { font: F(600, 12), color: i === 0 ? KB.up : i === 6 ? KB.down : KB.mute, padding: '4px 0 6px' } }, w)),
                cells.map((d, i) => {
                    if (!d)
                        return React.createElement("div", { key: 'e' + i, style: { height: cellH, borderTop: `1px solid ${KB.line2}` } });
                    const list = byDay[d] || [];
                    const on = day === d, isToday = today.y === y && today.m === m && today.d === d;
                    return (React.createElement("div", { key: d, onClick: () => list.length && setDay(on ? null : d), style: { height: cellH, borderTop: `1px solid ${KB.line2}`, padding: '4px 2px', cursor: list.length ? 'pointer' : 'default', background: on ? KB.yellowTint : 'transparent', overflow: 'hidden', boxSizing: 'border-box' } },
                        React.createElement("div", { style: { font: list.length ? F(700, 13) : F(500, 13), color: isToday ? KB.woodDeep : list.length ? KB.ink : KB.faint, textDecoration: isToday ? 'underline' : 'none' } }, d),
                        desktop ? list.slice(0, 2).map((e, j) => (React.createElement("div", { key: j, title: `${e.f.gp} · ${FR_LABEL[e.st.stage]}`, style: { marginTop: 2, font: F(600, 10.5, 1.3), color: e.st.stage === '파이널 클로즈' ? '#fff' : KB.ink, background: e.st.stage === '파이널 클로즈' ? KB.ink : e.st.stage === '모집 중' ? '#E3E9F0' : KB.yellowTint, borderRadius: 4, padding: '1px 3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' } }, e.f.gp))) : (React.createElement("div", { style: { display: 'flex', justifyContent: 'center', gap: 2, marginTop: 4, flexWrap: 'wrap' } }, list.slice(0, 3).map((e, j) => React.createElement("span", { key: j, style: { width: 6, height: 6, borderRadius: 3, background: stageColor(e.st.stage) } })))),
                        list.length > (desktop ? 2 : 3) && React.createElement("div", { style: { font: F(600, 10), color: KB.sub, marginTop: 1 } },
                            "+",
                            list.length - (desktop ? 2 : 3))));
                })),
            React.createElement("div", { style: { display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 8, font: F(500, 11.5), color: KB.sub } }, [['모집 중', '모집 개시'], ['1차 클로즈', '1차·중간 클로즈'], ['파이널 클로즈', '파이널 클로즈']].map(([k, l]) => (React.createElement("span", { key: k, style: { display: 'flex', alignItems: 'center', gap: 4 } },
                React.createElement("span", { style: { width: 8, height: 8, borderRadius: 4, background: stageColor(k) } }),
                l))))),
        React.createElement("div", { style: { display: 'flex', alignItems: 'baseline', gap: 8, margin: '18px 0 4px' } },
            React.createElement("span", { style: { font: F(700, 15), color: KB.ink } }, day ? `${m}월 ${day}일` : `${y}년 ${pad2(m)}월 일정`),
            React.createElement("span", { style: { font: F(500, 12.5), color: KB.sub } },
                shown.length,
                "\uAC74"),
            day && React.createElement("span", { onClick: () => setDay(null), style: { marginLeft: 'auto', font: F(600, 13), color: KB.gray, cursor: 'pointer' } }, "\uC774 \uB2EC \uC804\uCCB4 \uBCF4\uAE30")),
        shown.length ? shown.map((e, i) => {
            const head = !day && e.d !== lastD;
            lastD = e.d;
            return (React.createElement(React.Fragment, { key: e.f.fundKey + e.st.stage + i },
                head && React.createElement("div", { style: { font: F(700, 12.5), color: KB.sub, padding: i ? '14px 0 2px' : '6px 0 2px' } },
                    m,
                    "\uC6D4 ",
                    e.d,
                    "\uC77C (",
                    ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, e.d)).getUTCDay()],
                    ")"),
                React.createElement("div", { onClick: () => onOpenStage(e.st), style: { display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderTop: head ? 'none' : `1px solid ${KB.line2}`, cursor: 'pointer' } },
                    React.createElement("span", { style: { width: 8, height: 8, borderRadius: 4, background: stageColor(e.st.stage), marginTop: 6, flexShrink: 0 } }),
                    React.createElement("div", { style: { flex: 1, minWidth: 0 } },
                        React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                            React.createElement(Tag, { tone: frTone(e.st.stage) }, FR_LABEL[e.st.stage]),
                            React.createElement("span", { onClick: (ev) => { ev.stopPropagation(); onGp && onGp(e.f.gp); }, style: { font: F(700, 14), color: KB.gray } }, e.f.gp),
                            e.st.size && React.createElement("span", { style: { font: F(700, 14), color: KB.ink } }, e.st.size)),
                        React.createElement("div", { style: { font: F(600, 14, 1.45), color: e.f.fund ? KB.ink : KB.ink2, marginTop: 4, wordBreak: 'keep-all' } },
                            fundTitle(e.f),
                            React.createElement(Unnamed, { f: e.f })),
                        React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 3 } },
                            e.st.dated ? '본문 기재일' : '첫 보도일',
                            " \u00B7 ",
                            e.st.source,
                            e.st.reports > 1 ? ` 외 ${e.st.reports - 1}건` : '')))));
        }) : React.createElement(Empty, { compact: true, icon: "calendar", title: "\uC774 \uB2EC\uC5D0\uB294 \uAE30\uB85D\uB41C \uD380\uB4DC\uB808\uC774\uC9D5 \uC77C\uC815\uC774 \uC5C6\uC2B5\uB2C8\uB2E4", desc: "\uD654\uC0B4\uD45C\uB85C \uB2E4\uB978 \uB2EC\uC744 \uBCFC \uC218 \uC788\uC2B5\uB2C8\uB2E4." })));
}
function FundraisingView({ data, onOpen, onGp }) {
    const desktop = useDesktop();
    const [tab, setTab] = React.useState('gp');
    const [st, setSt] = React.useState('all');
    const [q, setQ] = React.useState('');
    const funds = (data && data.funds) || [];
    const items = (data && data.items) || [];
    const ql = q.trim().toLowerCase();
    const qn = (nm(q.trim()) || '').toLowerCase();
    const hitS = (s) => { const t = String(s || '').toLowerCase(); return t.includes(ql) || (!!qn && qn !== ql && t.includes(qn)); };
    const byQ = (f) => !ql || hitS(`${f.gp} ${f.fund || ''} ${f.strategy || ''} ${stratOf(f)} ${f.status} ${f.target || ''}`);
    const feed = items.filter((f) => !ql || hitS(`${f.gp || ''} ${f.fund || ''} ${f.stage} ${f.title} ${nm(f.title)} ${f.tko || ''} ${f.source}`));
    const matchSt = (f) => st === 'all' || f.status === st || (st === '클로즈' && f.status !== '모집 중');
    const list = funds.filter((f) => matchSt(f) && byQ(f));
    const finals = funds.filter((f) => f.status === '파이널 클로즈' && byQ(f)).sort((a, b) => ((a.finalTs || '') < (b.finalTs || '') ? 1 : -1));
    const cnt = (k) => funds.filter((f) => (k === 'all' ? true : k === '클로즈' ? f.status !== '모집 중' : f.status === k)).length;
    const openStage = (s) => onOpen(s.id, s);
    const byGp = {};
    funds.filter(byQ).forEach((f) => { (byGp[f.gp] = byGp[f.gp] || []).push(f); });
    const gps = Object.keys(byGp).sort((a, b) => byGp[b].length - byGp[a].length || a.localeCompare(b));
    const search = (React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 14px', background: KB.band, borderRadius: 2, marginBottom: 12 } },
        React.createElement(Ico, { n: "search", size: 18, color: KB.mute }),
        React.createElement("input", { value: q, onChange: (e) => setQ(e.target.value), placeholder: "\uC6B4\uC6A9\uC0AC\u00B7\uD380\uB4DC\uBA85\u00B7\uC804\uB7B5 \uAC80\uC0C9 (\uC608: Carlyle, \uC778\uD504\uB77C)", style: { flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', font: F(500, 15), color: KB.ink } }),
        q && React.createElement("span", { onClick: () => setQ(''), style: { color: KB.mute, cursor: 'pointer', display: 'flex' } },
            React.createElement(Ico, { n: "close", size: 18 }))));
    return (React.createElement("div", { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg } },
        React.createElement(TopBar, { big: true, title: "\uD380\uB4DC\uB808\uC774\uC9D5", sub: `운용사 ${gps.length}곳 · 펀드 ${funds.length}개(펀드명 확인 ${funds.filter((f) => f.fund).length}) · 보도 ${items.length}건${data && data.updatedAt ? ` · ${data.updatedAt} 갱신` : ''}`, border: false }),
        React.createElement(Tabs, { items: [['gp', '운용사별', gps.length], ['funds', '펀드별', funds.filter(byQ).length], ['final', 'Final Closed', finals.length], ['feed', '최신 보도', feed.length], ['cal', '캘린더']], value: tab, onChange: setTab, scroll: desktop, grid: desktop ? 0 : 3, pad: 20 }),
        React.createElement("div", { style: { flex: 1, minHeight: 0, overflowY: 'auto' } },
            React.createElement("div", { style: { maxWidth: desktop ? 880 : 'none', margin: '0 auto', padding: '16px 20px 30px' } },
                search,
                tab === 'cal' && React.createElement(FrCalendar, { funds: funds.filter(byQ), onOpenStage: openStage, onGp: onGp }),
                tab === 'funds' && (React.createElement(React.Fragment, null,
                    React.createElement("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 } }, [['all', '전체'], ['모집 중', '모집 중'], ['클로즈', '클로즈 전체'], ['1차 클로즈', '1차'], ['중간 클로즈', '중간'], ['파이널 클로즈', '파이널']].map(([k, l]) => React.createElement(Chip, { key: k, active: st === k, onClick: () => setSt(k), count: cnt(k) }, l))),
                    list.length ? list.map((f, i) => React.createElement(FundCard, { key: f.fundKey, f: f, first: i === 0, onOpenStage: openStage, onGp: onGp }))
                        : React.createElement(Empty, { compact: true, icon: "layers", title: "\uD574\uB2F9\uD558\uB294 \uD380\uB4DC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" }))),
                tab === 'final' && (finals.length ? (React.createElement("div", null,
                    React.createElement("div", { style: { font: F(500, 12.5, 1.6), color: KB.mute, marginBottom: 6 } }, "\uCD5C\uC885 \uACB0\uC131(\uD30C\uC774\uB110 \uD074\uB85C\uC988)\uB41C \uD380\uB4DC \u00B7 \uCD5C\uADFC \uC21C"),
                    finals.map((f, i) => {
                        const fin = f.stages.find((s) => s.stage === '파이널 클로즈');
                        return (React.createElement("div", { key: f.fundKey, onClick: () => fin && openStage(fin), style: { padding: '14px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none', cursor: 'pointer' } },
                            React.createElement("div", { style: { display: 'flex', alignItems: 'baseline', gap: 10 } },
                                React.createElement("span", { style: { flex: 1, minWidth: 0, font: F(700, 15.5, 1.4), color: f.fund ? KB.ink : KB.ink2, wordBreak: 'keep-all' } },
                                    fundTitle(f),
                                    React.createElement(Unnamed, { f: f })),
                                React.createElement("span", { style: { font: F(700, 15), color: KB.gray, whiteSpace: 'nowrap' } }, f.finalSize || '규모 미상')),
                            React.createElement("div", { style: { display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4, font: F(500, 12.5), color: KB.sub } },
                                React.createElement("span", { style: { fontWeight: 600, color: KB.gray } }, f.gp),
                                React.createElement("span", null, stratOf(f)),
                                React.createElement("span", null,
                                    "\uD30C\uC774\uB110 ",
                                    frDate(fin),
                                    fin && !fin.dated ? ' 보도' : ''),
                                f.target && React.createElement("span", null,
                                    "\uBAA9\uD45C ",
                                    f.target),
                                f.hardcap && React.createElement("span", null,
                                    "\uD558\uB4DC\uCEA1 ",
                                    f.hardcap))));
                    }))) : React.createElement(Empty, { compact: true, icon: "layers", title: "\uD30C\uC774\uB110 \uD074\uB85C\uC988\uB41C \uD380\uB4DC\uAC00 \uC544\uC9C1 \uC5C6\uC2B5\uB2C8\uB2E4" })),
                tab === 'gp' && (gps.length ? gps.map((g, gi) => {
                    const open = byGp[g].filter((f) => f.status === '모집 중');
                    const closed = byGp[g].filter((f) => f.status !== '모집 중');
                    return (React.createElement("div", { key: g, style: { marginTop: gi ? 18 : 2, border: `1px solid ${KB.line}`, borderRadius: 2, padding: '4px 16px 8px' } },
                        React.createElement("div", { onClick: () => onGp && onGp(g), style: { display: 'flex', alignItems: 'center', gap: 8, padding: '12px 0 10px', cursor: 'pointer' } },
                            React.createElement("span", { style: { font: F(700, 17), color: KB.ink } }, g),
                            React.createElement("span", { style: { marginLeft: 'auto', display: 'flex', gap: 6 } },
                                open.length > 0 && React.createElement(Tag, { tone: "outline" },
                                    "\uBAA8\uC9D1 \uC911 ",
                                    open.length),
                                closed.length > 0 && React.createElement(Tag, { tone: "yellow" },
                                    "\uD074\uB85C\uC988 ",
                                    closed.length)),
                            React.createElement("span", { style: { color: KB.faint } },
                                React.createElement(Ico, { n: "chevron", size: 16, sw: 2 }))),
                        open.length > 0 && (React.createElement(React.Fragment, null,
                            React.createElement("div", { style: { font: F(700, 12.5), color: KB.sub, padding: '8px 0 2px', borderTop: `1px solid ${KB.line}` } }, "\uBAA8\uC9D1 \uC911"),
                            open.map((f, i) => React.createElement(FundLine, { key: f.fundKey, f: f, first: i === 0, onOpenStage: openStage })))),
                        closed.length > 0 && (React.createElement(React.Fragment, null,
                            React.createElement("div", { style: { font: F(700, 12.5), color: KB.sub, padding: '8px 0 2px', borderTop: `1px solid ${KB.line}` } }, "\uD074\uB85C\uC988(\uBAA8\uC9D1 \uC644\uB8CC\u00B7\uC9C4\uD589)"),
                            closed.map((f, i) => React.createElement(FundLine, { key: f.fundKey, f: f, first: i === 0, onOpenStage: openStage }))))));
                }) : React.createElement(Empty, { compact: true, icon: "layers", title: "\uD574\uB2F9\uD558\uB294 \uC6B4\uC6A9\uC0AC\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" })),
                tab === 'feed' && !feed.length && React.createElement(Empty, { compact: true, icon: "layers", title: "\uD574\uB2F9\uD558\uB294 \uBCF4\uB3C4\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4" }),
                tab === 'feed' && feed.map((f, i) => (React.createElement("div", { key: f.key || f.id + i, onClick: () => onOpen(f.id, f), style: { padding: '14px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none', cursor: 'pointer' } },
                    React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                        React.createElement(Tag, { tone: frTone(f.stage) }, f.stage),
                        f.gp && React.createElement("span", { style: { font: F(700, 14), color: KB.ink } }, f.gp),
                        f.size && React.createElement("span", { style: { font: F(700, 14), color: KB.gray } }, f.size),
                        React.createElement("span", { style: { marginLeft: 'auto', font: F(500, 12), color: KB.mute } }, fmtDate(itemMs({ ts: f.pubTs || f.ts })))),
                    f.fund && React.createElement("div", { style: { font: F(600, 13.5), color: KB.gray, marginTop: 6 } }, f.fund),
                    React.createElement("div", { style: { font: F(500, 14.5, 1.5), color: KB.ink2, marginTop: 6 } }, nm(f.title)),
                    f.tko && React.createElement("div", { style: { font: F(500, 14, 1.5), color: KB.ko, marginTop: 2 } }, nm(f.tko)),
                    React.createElement("div", { style: { font: F(500, 12), color: KB.mute, marginTop: 4 } }, f.source)))),
                React.createElement("div", { style: { font: F(400, 12, 1.7), color: KB.mute, marginTop: 18, paddingTop: 14, borderTop: `1px solid ${KB.line}` } }, "\uACF5\uC2DD \uD380\uB4DC\uBA85\u00B7\uB2E8\uACC4\u00B7\uAE08\uC561\u00B7\uC77C\uC790\uB294 \uAE30\uC0AC \uBCF8\uBB38\uC5D0 \uC801\uD78C \uB0B4\uC6A9\uC5D0\uC11C \uBF51\uC2B5\uB2C8\uB2E4(\uBCF8\uBB38\uC5D0 \uC5C6\uB294 \uAC12\uC740 \uBE44\uC6CC \uB460). \uB2E8\uACC4 \uC77C\uC790\uB294 \uBCF8\uBB38\uC5D0 \uC2E4\uC81C \uB0A0\uC9DC\uAC00 \uC788\uC73C\uBA74 \uADF8 \uB0A0\uC9DC, \uC5C6\uC73C\uBA74 \uCCAB \uBCF4\uB3C4\uC77C(\u2018\uBCF4\uB3C4\u2019 \uD45C\uC2DC)\uC785\uB2C8\uB2E4. \uC2DC\uAC04 \uC21C\uC11C\uAC00 \uB9DE\uC9C0 \uC54A\uB294 \uBCF4\uB3C4\uB294 \uD0C0\uC784\uB77C\uC778\uC5D0\uC11C \uC81C\uC678\uD569\uB2C8\uB2E4. 3\uC2DC\uAC04\uB9C8\uB2E4 \uAC31\uC2E0\u00B7\uB204\uC801\uB429\uB2C8\uB2E4.")))));
}
