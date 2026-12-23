"use strict";
// @ts-nocheck
/*
 * KB GIS — GP 한국 오피스 위계도 (사용자 요청 2026-12-23)
 * 위계도·인사 변동·검색은 gpk.js(KB GIS 와 공용, 일반 스크립트)가 그리고, 여기서는 GP 프로필 연결만 붙인다.
 * 자료 = gp-korea.json 하나(사람이 정리, 기사로 확인한 것만). KB GIS 앱도 이 파일을 읽으므로 고치면 두 앱에 함께 반영된다.
 */
let gpkKeep = null; // GP 프로필에 다녀와도 보던 갈래·검색어를 그대로 둔다
function GpKorea({ data, only, target, onTargetDone, gpNames, onGp }) {
    const box = useRef(null), view = useRef(null), link = useRef(null);
    link.current = (f) => (f.gp && gpNames && gpNames.includes(f.gp) ? () => onGp(f.gp) : null);
    useEffect(() => {
        view.current = Gpk.mount(box.current, { data, only, state: only ? null : gpkKeep, link: (f) => link.current(f) });
        return () => { if (!only)
            gpkKeep = view.current.state(); view.current.destroy(); view.current = null; };
    }, [data, only]);
    useEffect(() => { if (!only && view.current)
        view.current.relink(); }, [gpNames]);
    useEffect(() => { if (target && view.current) {
        view.current.open(target);
        onTargetDone();
    } }, [target, data]);
    return React.createElement("div", { ref: box });
}
