"use strict";
// @ts-nocheck
/*
 * KB GIS — 지방이전 화면 (사용자 요청 2026-12-23)
 * 지도·명단·검색은 relo.js(KB GIS 와 공용, 일반 스크립트)가 그리고, 여기서는 화면 틀·기관 프로필 연결·관련 기사만 붙인다.
 * 명단 자료 = relocation.json 하나. KB GIS 앱도 이 파일을 읽으므로 고치면 두 앱에 함께 반영된다.
 */
// 이전 명단의 기관 이름 → 국내 LP 목록의 이름(정식 이름·줄임말·다른 이름 순서로 찾는다)
const reloLp = (x, names) => [x.n, x.s, ...(x.al || [])].find((n) => n && names.has(n)) || null;
const reloTo = (x) => (x.stay ? '서울 잔류' : `${x.rn}${x.at ? ` ${x.at}` : ''} 이전 · ${x.c}`);
let reloKeep = null; // 기관 프로필·기사에 다녀와도 보던 지역·검색어를 그대로 둔다
function RelocationMap({ data, target, onTargetDone, lpNames, onLp }) {
    const box = useRef(null), map = useRef(null), link = useRef(null);
    link.current = (x) => { const n = reloLp(x, lpNames); return n ? () => onLp(n) : null; };
    useEffect(() => {
        map.current = Relo.mount(box.current, { data, head: false, state: reloKeep, link: (x) => link.current(x) });
        return () => { reloKeep = map.current.state(); map.current.destroy(); map.current = null; };
    }, [data]);
    useEffect(() => { if (map.current)
        map.current.relink(); }, [lpNames]);
    useEffect(() => { if (target && map.current) {
        map.current.open(target);
        onTargetDone();
    } }, [target, data]);
    return React.createElement("div", { ref: box });
}
function MoveScreen({ data, news, lpNames, target, onTargetDone, onLp, onOpen, onAllNews }) {
    const desktop = useDesktop();
    return (React.createElement("div", { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg } },
        React.createElement(TopBar, { big: true, title: "\uC9C0\uBC29\uC774\uC804", sub: data ? `${data.title} · ${data.announced.replace(/-/g, '.')} 발표` : '', border: desktop }),
        React.createElement("div", { style: { flex: 1, minHeight: 0, overflowY: 'auto' } },
            React.createElement("div", { style: { maxWidth: desktop ? 1280 : 'none', margin: '0 auto', padding: desktop ? '18px 28px 48px' : '4px 20px 32px', '--rl-room': '150px' } },
                data ? React.createElement(RelocationMap, { data: data, target: target, onTargetDone: onTargetDone, lpNames: lpNames, onLp: onLp }) : React.createElement(Empty, { compact: true, title: "\uC774\uC804 \uBA85\uB2E8\uC744 \uBD88\uB7EC\uC624\uB294 \uC911\uC785\uB2C8\uB2E4" }),
                news.length > 0 && (React.createElement("div", { style: { marginTop: 34 } },
                    React.createElement("div", { style: { display: 'flex', alignItems: 'baseline', paddingBottom: 7, borderBottom: `1.5px solid ${KB.warm}` } },
                        React.createElement("span", { style: { font: F(700, 16), color: KB.ink } },
                            "\uAD00\uB828 \uAE30\uC0AC ",
                            React.createElement("span", { style: { font: F(500, 13), color: KB.mute } }, news.length)),
                        React.createElement("span", { style: { marginLeft: 'auto' } },
                            React.createElement(More, { onClick: onAllNews }))),
                    news.slice(0, 6).map((a, i) => React.createElement(MiniArticle, { key: a.id, a: a, first: i === 0, onOpen: onOpen }))))))));
}
// 다른 화면(홈 '지방이전' 기사, Korea LP '지방이전')에서 지도로 가는 한 줄
function MoveLink({ data, onClick }) {
    if (!data)
        return null;
    return (React.createElement("div", { onClick: onClick, role: "button", style: { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', background: KB.yellowTint, borderBottom: `1px solid ${KB.yellowLine}`, cursor: 'pointer' } },
        React.createElement(Ico, { n: "pin", size: 18, color: KB.gray }),
        React.createElement("span", { style: { font: F(600, 13.5), color: KB.ink } }, "\uC774\uC804 \uC9C0\uC5ED \uC9C0\uB3C4"),
        React.createElement("span", { style: { font: F(500, 13), color: KB.sub } },
            data.regions.length,
            "\uAC1C \uC9C0\uC5ED \u00B7 ",
            data.total,
            "\uACF3"),
        React.createElement("span", { style: { marginLeft: 'auto', color: KB.gray } },
            React.createElement(Ico, { n: "chevron", size: 17, sw: 2 }))));
}
