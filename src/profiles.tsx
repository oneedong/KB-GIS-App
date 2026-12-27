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
    return (
      <div onClick={() => onOpen && onOpen(e)} style={{ padding: '12px 0', borderTop: first ? 'none' : `1px solid ${KB.line}`, cursor: 'pointer' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <Tag tone={/출자|결성|선정|출자사업/.test(e.kind) ? 'yellow' : 'base'}>{e.kind}</Tag>
          <span style={{ font: F(700, 14.5), color: KB.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.inst}</span>
          {e.amount && <span style={{ font: F(700, 14), color: KB.ink, whiteSpace: 'nowrap' }}>{e.amount}</span>}
          {pending && <span style={{ font: F(500, 12), color: KB.mute, whiteSpace: 'nowrap' }}>{e.status}</span>}
          <span style={{ marginLeft: 'auto', font: F(500, 12), color: KB.mute, whiteSpace: 'nowrap', paddingLeft: 6 }}>{shortWhen(e)}</span>
        </div>
        <div style={{ font: F(500, 14, 1.45), color: KB.ink2, marginTop: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nm(e.title)}</div>
      </div>
    );
  }
  return (
    <div onClick={() => onOpen && onOpen(e)} style={{ padding: '14px 0', borderTop: first ? 'none' : `1px solid ${KB.line}`, cursor: onOpen ? 'pointer' : 'default' }}>
      {(showInst || e.amount) && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
          {showInst && (
            <span onClick={(ev) => { if (onInst) { ev.stopPropagation(); onInst(e); } }} style={{ font: F(700, 15), color: KB.ink, textDecoration: onInst ? 'underline' : 'none', textDecorationColor: KB.line, textUnderlineOffset: 3 }}>{e.inst}</span>
          )}
          {e.amount && <span style={{ font: F(700, 15), color: KB.ink }}>{e.amount}</span>}
          {e.counterpart && <span style={{ font: F(500, 13), color: KB.sub }}>{e.role === 'LP' ? '운용사 ' : 'LP '}{e.counterpart}</span>}
        </div>
      )}
      <div style={{ font: F(500, 14.5, 1.5), color: KB.ink2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{nm(e.title)}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 5 }}>
        <div style={{ flex: 1, minWidth: 0 }}><Dots items={[<Tag tone={/출자|결성|선정|출자사업/.test(e.kind) ? 'yellow' : 'base'}>{e.kind}</Tag>, pending && <Tag tone="outline">{e.status}</Tag>, c.overseas && '해외', `${e.source}${c.items.length > 1 ? ` 외 ${c.items.length - 1}건 보도` : ''}`]} /></div>
        <span className="k-meta" style={{ whiteSpace: 'nowrap' }}>{shortWhen(e)}</span>
      </div>
    </div>
  );
}

// ─── 투자내역 목록(필터 포함) ─────────────────────────────────
// events: investments.json 의 항목 배열(최신순). grouped: 'date' | 'inst'
// 검색어가 투자내역 한 건에 걸리는지(기관·상대방·행위·금액·제목, 한글 음역도 인정)
function dealHit(e, q) {
  if (!q) return true;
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
    body = <Empty compact icon="briefcase" title={query ? `'${query}' 검색 결과가 없습니다` : (emptyTitle || '해당하는 투자내역이 없습니다')} desc={query ? '' : emptyDesc} />;
  } else if (grouped === 'table') {
    body = <DealTable clusters={clusters} onOpen={onOpen} onInst={onInst} />;
  } else if (grouped === 'inst') {
    const by = {};
    clusters.forEach((c) => { (by[c.inst] = by[c.inst] || []).push(c); });
    const insts = Object.keys(by).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b));
    body = insts.map((name, i) => (
      <div key={name} style={{ marginTop: i ? 22 : 4 }}>
        <div className="k-sh" onClick={() => onInst && onInst(by[name][0].lead)} style={{ cursor: onInst ? 'pointer' : 'default' }}>
          <h3>{name}</h3><small><Mt>{by[name][0].role === 'GP' ? '해외 GP' : '국내 LP'} · {by[name].length}건</Mt></small>
        </div>
        {by[name].slice(0, 4).map((c, j) => <DealRow key={c.key + j} c={c} first={j === 0} onOpen={onOpen} />)}
        {by[name].length > 4 && <div onClick={() => onInst && onInst(by[name][0].lead)} style={{ font: F(600, 13), color: KB.sub, padding: '10px 0 0', cursor: 'pointer' }}>{name} 투자내역 {by[name].length}건 모두 보기</div>}
      </div>
    ));
  } else if (grouped === 'date') {
    let last = '';
    body = shown.map((c, i) => {
      const lb = dayLabel(c.ms);
      const head = lb !== last ? <div key={'h' + i} style={{ font: F(700, 13.5), color: KB.ink, padding: i ? '20px 0 4px' : '6px 0 4px', borderBottom: `1px solid ${KB.line}` }}>{lb}</div> : null;
      last = lb;
      return <React.Fragment key={c.key + i}>{head}<DealRow c={c} first={!!head} onOpen={onOpen} onInst={onInst} showInst={showInst} /></React.Fragment>;
    });
  } else {
    body = shown.map((c, i) => <DealRow key={c.key + i} c={c} first={i === 0} onOpen={onOpen} onInst={onInst} showInst={showInst} />);
  }
  return (
    <div>
      <Opts style={{ margin: '14px 0 14px' }}>
        {DEAL_FILTERS.map(([k, label], i) => (counts[i][1] > 0 || k === 'all') && <Chip key={k} active={fk === k} onClick={() => setFk(k)} count={counts[i][1]}>{label}</Chip>)}
        <span style={{ marginLeft: 14 }}><Chip toggle active={ov} onClick={() => setOv((v) => !v)} count={ovCount}>해외만</Chip></span>
      </Opts>
      {body}
      {limit && !more && clusters.length > limit && grouped !== 'inst' && (
        <div style={{ paddingTop: 10, borderTop: `1px solid ${KB.line}` }}><Btn kind="text" onClick={() => setMore(true)}>{clusters.length - limit}건 더 보기</Btn></div>
      )}
    </div>
  );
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
const TH = GRID.th;
const TD = GRID.td;
// 요약 표의 숫자 하나를 이루는 거래 목록 — 연도별로 묶고(최신 연도부터), 각 거래는 시기·금액·내용·출처를 보여 준다.
// type 이 '합계'면 거래 유형 태그를, '기타'면 기사에서 뽑은 원래 행위를 함께 적는다. 거래를 누르면 근거 기사를 연다.
const BREAKDOWN_PAGE = 12;
function DealBreakdown({ name, type, rows, onOpen, onJump, onClose }) {
  const [all, setAll] = React.useState(false);
  const sorted = rows.slice().sort((a, b) => b.ms - a.ms);
  const shown = all ? sorted : sorted.slice(0, BREAKDOWN_PAGE);
  const years = [];
  shown.forEach((c) => { const y = kstYMD(c.ms).y; let g = years.find((x) => x.y === y); if (!g) years.push(g = { y, list: [] }); g.list.push(c); });
  const yearTotal = (y) => sorted.filter((c) => kstYMD(c.ms).y === y).length;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ font: F(700, 14), color: KB.ink, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
        <span style={{ font: F(600, 13), color: KB.sub, whiteSpace: 'nowrap' }}>{type} {rows.length}건 구성</span>
        <span style={{ marginLeft: 'auto' }}><button type="button" aria-label="닫기" className="k-btn sm" onClick={onClose}>닫기</button></span>
      </div>
      {years.map((g) => (
        <div key={g.y}>
          <div style={{ font: F(700, 13), color: KB.ink, padding: '12px 0 2px' }}><Mt>{g.y}년 · {yearTotal(g.y)}건</Mt></div>
          {g.list.map((c, i) => {
            const e = c.lead;
            const t = dealType(e.kind);
            const tag = type === '합계' ? t : type === '기타' ? e.kind : (e.kind !== t ? e.kind : '');
            const meta = [
              e.status && e.status !== '확정' ? e.status : '',
              e.counterpart ? (e.role === 'LP' ? `운용사 ${e.counterpart}` : `LP ${e.counterpart}`) : '',
              c.overseas ? '해외' : '',
              e.source + (c.items.length > 1 ? ` 외 ${c.items.length - 1}건 보도` : ''),
            ].filter(Boolean).join(' · ');
            return (
              <div key={c.key + i} role="button" onClick={() => onOpen && onOpen(e)} style={{ padding: '9px 0', borderTop: i ? `1px solid ${KB.line}` : 'none', cursor: 'pointer' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ font: F(600, 12), color: KB.sub, whiteSpace: 'nowrap' }}>{pad2(kstYMD(c.ms).m)}.{pad2(kstYMD(c.ms).d)}</span>
                  {tag && <Tag>{tag}</Tag>}
                  <span style={{ marginLeft: 'auto', font: F(700, 13), color: e.amount ? KB.ink : KB.faint, whiteSpace: 'nowrap' }}>{e.amount || '금액 미공개'}</span>
                </div>
                <div style={{ font: F(500, 13.5, 1.5), color: KB.ink, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'keep-all' }}>{nm(e.title)}</div>
                <div style={{ font: F(500, 12, 1.5), color: KB.mute, marginTop: 2 }}>{mt(meta)}</div>
              </div>
            );
          })}
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingTop: 8, borderTop: `1px solid ${KB.line}`, font: F(600, 12.5), color: KB.sub }}>
        {!all && sorted.length > BREAKDOWN_PAGE && <Btn kind="text" onClick={() => setAll(true)}>{sorted.length - BREAKDOWN_PAGE}건 더 보기</Btn>}
        <Btn kind="text" onClick={onJump}>{name} 상세 표</Btn>
      </div>
    </div>
  );
}
function DealTable({ clusters, onOpen, onInst }) {
  const desktop = useDesktop();
  const by = {};
  clusters.forEach((c) => { (by[c.inst] = by[c.inst] || []).push(c); });
  const insts = Object.keys(by).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b));
  const typesUsed = DEAL_TYPES.map(([t]) => t).concat('기타').filter((t) => clusters.some((c) => dealType(c.lead.kind) === t));
  const anchor = (name) => 'dt-' + name.replace(/[^0-9A-Za-z가-힣]/g, '');
  const jump = (name) => { const el = document.getElementById(anchor(name)); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  // 숫자를 누르면 그 행 바로 아래에 구성 거래를 펼친다(같은 숫자를 다시 누르면 닫힘).
  // 표는 옆으로 넘겨 보는 넓은 표라, 펼친 내용은 보이는 폭(panelW)에 맞춰 왼쪽에 고정한다.
  const [open, setOpen] = React.useState(null);
  const wrapRef = React.useRef(null);
  const [panelW, setPanelW] = React.useState(0);
  React.useEffect(() => {
    if (!open) return undefined;
    const fit = () => { if (wrapRef.current) setPanelW(wrapRef.current.clientWidth); };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);
  const toggle = (name, type) => setOpen((o) => (o && o.name === name && o.type === type ? null : { name, type }));
  const isOpen = (name, type) => !!open && open.name === name && open.type === type;
  const cellOn = { boxShadow: `inset 0 -3px 0 ${KB.yellow}` };
  return (
    <div>
      {/* 요약: 기관 × 거래 유형 건수 */}
      <div className="k-sh" style={{ marginTop: 14 }}><h3>기관별 거래 유형</h3><small>숫자를 누르면 그 거래</small></div>
      <div ref={wrapRef} style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 120 + typesUsed.length * 62 }}>
          <thead><tr>
            <th style={{ ...TH, position: 'sticky', left: 0, zIndex: 1, background: KB.bg }}>기관</th>
            {typesUsed.map((t) => <th key={t} style={{ ...TH, textAlign: 'right' }}>{t}</th>)}
            <th style={{ ...TH, textAlign: 'right', paddingRight: 0 }}>합계</th>
          </tr></thead>
          <tbody>
            {insts.map((name) => {
              const rowOpen = !!open && open.name === name;
              const pick = open && open.name === name ? (open.type === '합계' ? by[name] : by[name].filter((c) => dealType(c.lead.kind) === open.type)) : [];
              return (
                <React.Fragment key={name}>
                  <tr>
                    <td onClick={() => jump(name)} style={{ ...TD, font: F(600, 13), color: KB.ink, whiteSpace: 'nowrap', position: 'sticky', left: 0, background: KB.bg, cursor: 'pointer' }}>{name}</td>
                    {typesUsed.map((t) => {
                      const n = by[name].filter((c) => dealType(c.lead.kind) === t).length;
                      return (
                        <td key={t} role={n ? 'button' : undefined} aria-label={n ? `${name} ${t} ${n}건 구성 보기` : undefined} onClick={n ? () => toggle(name, t) : undefined}
                          style={{ ...TD, textAlign: 'right', color: n ? KB.ink : KB.faint, font: n ? F(600, 13.5, 1.55) : F(400, 13.5, 1.55), cursor: n ? 'pointer' : 'default', ...(isOpen(name, t) ? cellOn : {}) }}>{n || '·'}</td>
                      );
                    })}
                    <td role="button" aria-label={`${name} 합계 ${by[name].length}건 구성 보기`} onClick={() => toggle(name, '합계')}
                      style={{ ...TD, textAlign: 'right', paddingRight: 0, font: F(700, 13.5, 1.55), color: KB.ink, cursor: 'pointer', ...(isOpen(name, '합계') ? cellOn : {}) }}>{by[name].length}</td>
                  </tr>
                  {rowOpen && pick.length > 0 && (
                    <tr>
                      <td colSpan={typesUsed.length + 2} style={{ ...TD, padding: 0, background: KB.bg }}>
                        <div style={{ position: 'sticky', left: 0, width: panelW || '100%', boxSizing: 'border-box', padding: '10px 0 14px 16px' }}>
                          <DealBreakdown key={open.name + open.type} name={name} type={open.type} rows={pick} onOpen={onOpen} onJump={() => jump(name)} onClose={() => setOpen(null)} />
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* 기관별 상세 표: 거래 유형 → 시기(최신순) */}
      {insts.map((name) => {
        const rows = by[name].slice().sort((a, b) => {
          const ta = DEAL_TYPES.findIndex(([t]) => t === dealType(a.lead.kind)), tb = DEAL_TYPES.findIndex(([t]) => t === dealType(b.lead.kind));
          return ((ta < 0 ? 99 : ta) - (tb < 0 ? 99 : tb)) || (b.ms - a.ms);
        });
        const role = rows[0].role;
        return (
          <div key={name} id={anchor(name)} style={{ marginTop: 34, scrollMarginTop: 12 }}>
            <div className="k-sh" onClick={() => onInst && onInst(rows[0].lead)} style={{ cursor: onInst ? 'pointer' : 'default' }}>
              <h3>{name}</h3><small><Mt>{role === 'GP' ? '해외 GP' : '국내 LP'} · {rows.length}건</Mt></small>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: desktop ? 0 : 520 }}>
                <colgroup><col style={{ width: 92 }} /><col style={{ width: 84 }} /><col /><col style={{ width: 92 }} /></colgroup>
                <thead><tr><th style={TH}>거래 유형</th><th style={TH}>시기</th><th style={TH}>내용</th><th style={{ ...TH, textAlign: 'right', paddingRight: 0 }}>금액</th></tr></thead>
                <tbody>
                  {rows.map((c, i) => {
                    const t = dealType(c.lead.kind);
                    const first = i === 0 || dealType(rows[i - 1].lead.kind) !== t;
                    const span = first ? rows.filter((r) => dealType(r.lead.kind) === t).length : 0;
                    const e = c.lead;
                    return (
                      <tr key={c.key + i} className="k-hit" onClick={() => onOpen && onOpen(e)}>
                        {first && <td rowSpan={span} style={GRID.tag}>{t}{e.kind !== t && span === 1 ? <div style={{ font: F(500, 11), color: KB.mute }}>{e.kind}</div> : null}</td>}
                        <td style={{ ...TD, whiteSpace: 'nowrap', font: F(500, 12.5), color: KB.sub }}>{ymLabel(c.ms)}</td>
                        <td style={TD}>
                          <div style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{nm(e.title)}</div>
                          <div style={{ font: F(500, 11.5), color: KB.mute, marginTop: 3 }}>
                            <Mt>{[e.status && e.status !== '확정' ? e.status : '', e.counterpart ? (e.role === 'LP' ? `운용사 ${e.counterpart}` : `LP ${e.counterpart}`) : '', c.overseas ? '해외' : '', e.source].filter(Boolean).join(' · ')}</Mt>
                          </div>
                        </td>
                        <td style={{ ...TD, textAlign: 'right', paddingRight: 0, font: F(700, 13.5, 1.55), color: e.amount ? KB.ink : KB.faint }}>{e.amount || '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── 기사 한 줄(프로필 안) ────────────────────────────────────
function MiniArticle({ a, onOpen, first }) {
  return (
    <div onClick={() => onOpen(a.id)} style={{ padding: '13px 0', borderTop: first ? 'none' : `1px solid ${KB.line}`, cursor: 'pointer' }}>
      <div style={{ font: F(500, 14.5, 1.5), color: KB.ink }}>{nm(a.ko)}</div>
      <div style={{ font: F(500, 12), color: KB.mute, marginTop: 5 }}>
        <Mt>{a.source} · {shortWhen(a)}{a.cat === '인사' ? ' · 인사' : a.cat === '이전' ? ' · 지방이전' : ''}</Mt>
      </div>
    </div>
  );
}

// 최근 동향 요약 — 기사 수·자산군 분포·최신 기사
function RecentActivity({ articles, onOpen }) {
  const now = Date.now();
  const n30 = articles.filter((a) => now - itemMs(a) < 30 * 86400000).length;
  const mix = {};
  articles.forEach((a) => { if (a.asset) mix[a.asset] = (mix[a.asset] || 0) + 1; });
  const mixList = Object.entries(mix).sort((a, b) => b[1] - a[1]);
  if (!articles.length) return <Empty compact title="최근 3개월 기사 없음" desc="새 기사가 수집되면 자동으로 반영됩니다." />;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 32px', maxWidth: 560 }}>
        <Metric label="최근 30일 기사" value={`${n30}건`} />
        <Metric label="최근 3개월 기사" value={`${articles.length}건`} />
      </div>
      {mixList.length > 0 && (
        <Dots style={{ marginTop: 10 }} items={mixList.map(([k, c]) => `${(ASSET[k] && ASSET[k].label) || k} ${c}`)} />
      )}
    </div>
  );
}

// 연도별 대체투자 비중 추이
function AltTrend({ trend }) {
  if (!trend || trend.length < 2) return null;
  const W = 340, H = 150, L = 34, R = 12, TP = 16, B = 26;
  const v = trend.map((t) => t.altPct);
  const lo = Math.floor(Math.min(...v) / 5) * 5, hi = Math.ceil(Math.max(...v) / 5) * 5, span = Math.max(hi - lo, 5);
  const x = (i) => L + i * (W - L - R) / (trend.length - 1);
  const y = (p) => TP + (1 - (p - lo) / span) * (H - TP - B);
  const pts = trend.map((t, i) => `${x(i)},${y(t.altPct)}`).join(' ');
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 420, height: 'auto', display: 'block' }}>
      {[lo, lo + span / 2, hi].map((g, i) => (
        <g key={i}>
          <line x1={L} y1={y(g)} x2={W - R} y2={y(g)} stroke={KB.line2} strokeWidth="1" />
          <text x={L - 6} y={y(g) + 4} textAnchor="end" fontSize="11" fill={KB.mute} fontFamily={FONT_STACK}>{Math.round(g)}%</text>
        </g>
      ))}
      <polyline points={pts} fill="none" stroke={KB.gray} strokeWidth="2.2" strokeLinejoin="round" />
      {trend.map((t, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(t.altPct)} r="4" fill={i === trend.length - 1 ? KB.yellow : KB.bg} stroke={KB.gray} strokeWidth="2" />
          <text x={x(i)} y={y(t.altPct) - 9} textAnchor="middle" fontSize="11" fontWeight="600" fill={KB.ink} fontFamily={FONT_STACK}>{t.altPct}</text>
          <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="11" fill={KB.mute} fontFamily={FONT_STACK}>{t.year}</text>
        </g>
      ))}
    </svg>
  );
}

// 링크 줄(외부 기사) — 근거 기사로 이동
const ExtLink = ({ href, children, first }) => {
  const ok = href && /^https?:\/\//.test(href);
  return (
    <a href={ok ? href : undefined} target="_blank" rel="noopener noreferrer"
       style={{ display: 'block', textDecoration: 'none', color: 'inherit', padding: '13px 0', borderTop: first ? 'none' : `1px solid ${KB.line}` }}>
      {children}
    </a>
  );
};

// 프로필 머리
function ProfileHead({ kicker, name, sub, tags, meta, updated }) {
  const desktop = useDesktop();
  return (
    <div style={{ padding: desktop ? '0 0 4px' : '0 16px 4px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 12px' }}>
        <h2 style={{ margin: 0, font: F(800, desktop ? 28 : 24, 1.35), color: KB.ink }}>{name}</h2>
        <span className="k-meta">{mt(kicker)}</span>
      </div>
      <Dots style={{ marginTop: 3 }} items={[sub, ...(meta || [])]} />
      {tags && tags.length > 0 && <div className="k-meta" style={{ marginTop: 2 }}><Mt>{tags.join(' · ')}</Mt></div>}
      {updated && <div className="k-meta" style={{ marginTop: 2 }}>{updated}</div>}
    </div>
  );
}

function ProfileFrame({ backLabel, onBack, children }) {
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
      <TopBar onBack={onBack} backLabel={backLabel} />
      <Page flush max={1240}>{children}</Page>
    </div>
  );
}

// 기준 시점 표기 — '2026-08-07 보도' → '2026.08.07 보도'
const asOfTxt = (s) => String(s || '').replace(/(\d{4})-(\d{2})-(\d{2})(?= 보도)/g, '$1.$2.$3');
// 수치의 출처 한 줄
const SourceLine = ({ name, url }) => (
  <div style={{ font: F(500, 12), color: KB.mute, marginTop: 8 }}>
    출처 {url ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: KB.sub }}>{name}</a> : name}
  </div>
);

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
  const head = (
    <ProfileHead
      kicker={`${group || '국내 LP'} · ${p.curated ? '검증 프로필' : '업권 일반 정보'}`}
      name={name}
      sub={p.eng}
      meta={[p.founded ? `설립 ${p.founded}년` : '', p.hq || '', p.mandate ? `출자 방식 ${p.mandate}` : '']}
      tags={p.tags}
      updated={`최근 갱신 ${[invUpdatedAt, insUpdatedAt].filter(Boolean).sort().pop() || '-'}`}
    />
  );
  return (
    <ProfileFrame backLabel="Korea LP" onBack={onBack} title={name}>
      {head}

      <Section title="핵심 지표" sub={asOfTxt(aumAsOf)}>
        <div style={{ display: 'grid', gridTemplateColumns: desktop ? 'repeat(4, 1fr)' : '1fr 1fr', gap: desktop ? '0 32px' : '0 16px' }}>
          <Metric label="운용자산(AUM)" value={aum == null ? '–' : (alloc && alloc.aum != null ? '' : '약 ') + fmtJo(aum)} note={aum == null && aumNews && aumNews.display ? `기사 기준 ${aumNews.display} (${aumNews.date})` : ''} />
          <Metric label="대체투자 비중" value={alloc && alloc.altPct != null ? fmtPct(alloc.altPct) : '–'} />
          <Metric label="대체투자 금액" value={alloc && alloc.altAmount != null ? fmtJo(alloc.altAmount) : '–'} />
          <Metric label="대체투자 중 해외" value={alloc && alloc.overseasAltPct != null ? fmtPct(alloc.overseasAltPct) : '–'} />
        </div>
        {alloc && alloc.sourceNote && <div style={{ font: F(400, 12.5, 1.65), color: KB.sub, marginTop: 12 }}>{alloc.sourceNote}</div>}
        {alloc && alloc.source ? <SourceLine name={alloc.source} url={alloc.sourceUrl} />
          : p.aumSrc && <SourceLine name={`${p.aumSrc.name} 보도`} url={p.aumSrc.url} />}
      </Section>

      <Section title="투자내역" sub={`해외 ${ovDeals} · 전체 ${deals.length}건`}>
        <DealList events={deals} onOpen={onOpenDeal} onInst={onOpenInst} limit={6} defaultOverseas={false}
          emptyTitle="아직 수집된 투자내역이 없습니다"
          emptyDesc="기사 제목에 출자·인수·투자·위탁운용사 선정 등이 나오면 근거 기사와 함께 자동으로 쌓입니다." />
      </Section>

      <Section title="최근 동향" right={latest && <More onClick={() => onOpenArticle(latest.id)}>최신 기사</More>}>
        <RecentActivity articles={articles} />
      </Section>

      {(p.summary || p.altFocus) && (
        <Section title="운용 개요">
          {p.summary && <div style={{ font: F(400, 14.5, 1.75), color: KB.ink2 }}>{p.summary}</div>}
          {p.altFocus && (
            <div style={{ marginTop: 16 }}>
              <SubHead>대체투자 접근</SubHead>
              <div style={{ font: F(400, 14.5, 1.75), color: KB.ink }}>{p.altFocus}</div>
            </div>
          )}
          {!p.curated && <div style={{ font: F(400, 12, 1.6), color: KB.mute, marginTop: 10 }}>업권의 일반적인 운용 방식 기준</div>}
        </Section>
      )}

      {(L.ceo || L.cio || cio) && (
        <Section title="리더십" sub={L.asOf ? `${L.asOf} 기준` : ''}>
          {cioIsNewer && (
            <ExtLink first href={cio.url}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Tag tone="yellow">CIO</Tag>
                <span style={{ font: F(700, 15.5), color: KB.ink }}>{cio.person}</span>
                {cio.background && <span style={{ font: F(500, 13), color: KB.sub }}>{cio.background === '내부' ? '내부 출신' : `전 ${cio.background}`}</span>}
              </div>
              <div style={{ font: F(500, 12), color: KB.mute, marginTop: 6 }}><Mt>{cio.date} · {cio.source}</Mt></div>
            </ExtLink>
          )}
          {[['대표', L.ceo], ['CIO', cioIsNewer ? null : L.cio]].filter(([, x]) => x).map(([badge, x], i) => (
            <div key={badge} style={{ padding: '13px 0', borderTop: cioIsNewer || i ? `1px solid ${KB.line}` : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Tag>{x.title || badge}</Tag>
                {x.name ? <span style={{ font: F(700, 15.5), color: KB.ink }}>{x.name}</span> : <span style={{ font: F(600, 14), color: KB.ink }}>공석·인선 진행</span>}
                {x.born && <span style={{ font: F(500, 13), color: KB.mute }}>{x.born}년생</span>}
              </div>
              {(x.bio || x.note) && <div style={{ font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 6 }}>{x.bio || x.note}</div>}
            </div>
          ))}
          {cioFresh && !cioIsNewer && !(L.cio && L.cio.name && cio.person === L.cio.name && cio.status === '선임') && (
            <ExtLink href={cio.url}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Tag tone="outline">CIO 인선</Tag><span style={{ font: F(600, 14), color: KB.ink }}>{cio.note}</span></div>
              <div style={{ font: F(500, 12), color: KB.mute, marginTop: 6 }}><Mt>{cio.date} · {cio.source}</Mt></div>
            </ExtLink>
          )}
        </Section>
      )}

      {execs && execs.length > 0 && (
        <Section title="기관장·운용조직 인사" sub="인사 기사 기준">
          {execs.map((e, i) => (
            <ExtLink key={e.key || i} first={i === 0} href={e.url}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ font: F(700, 15), color: KB.ink }}>{e.person}</span>
                <span style={{ font: F(500, 13.5), color: KB.sub }}>{nm(e.title)}</span>
                <Tag tone="outline">{e.action}</Tag>
              </div>
              {e.prev && <div style={{ font: F(500, 12.5), color: KB.sub, marginTop: 4 }}>전 {e.prev}</div>}
              <div style={{ font: F(500, 12), color: KB.mute, marginTop: 5 }}><Mt>{e.date} · {e.source}</Mt></div>
            </ExtLink>
          ))}
        </Section>
      )}

      {move && (
        <Section title="지방이전">
          <ExtLink first href={move.url}>
            <Tag tone="outline">{move.stage}</Tag>
            <div style={{ font: F(500, 14.5, 1.5), color: KB.ink, marginTop: 8 }}>{nm(move.title)}</div>
            <div style={{ font: F(500, 12), color: KB.mute, marginTop: 5 }}><Mt>{move.date} · {move.source}</Mt></div>
          </ExtLink>
        </Section>
      )}

      {alloc && alloc.trend && alloc.trend.length >= 2 && (
        <Section title="대체투자 비중 추이" sub="연말 기준 %">
          <AltTrend trend={alloc.trend} />
        </Section>
      )}

      {returns && returns.length > 0 && (
        <Section title="자산군별 수익률" sub="기사 기준">
          {returns.map((r, i) => (
            <ExtLink key={r.asset + i} first={i === 0} href={r.url}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ flex: 1, font: F(500, 15), color: KB.ink }}>{r.label}</span>
                <Delta v={r.value} digits={1} size={15} />
                <span style={{ font: F(500, 12), color: KB.mute }}>{r.date}</span>
              </div>
            </ExtLink>
          ))}
        </Section>
      )}

      <Section title="관련 기사" sub={`${articles.length}건`}>
        {articles.length ? articles.slice(0, 30).map((a, i) => <MiniArticle key={a.id} a={a} first={i === 0} onOpen={onOpenArticle} />)
          : <Empty compact title={`최근 3개월 ${name} 관련 기사가 없습니다`} />}
        <div style={{ font: F(400, 12, 1.7), color: KB.mute, marginTop: 16 }}>
          운용자산·대체투자 비중은 매주 월요일 확인합니다{p.updatedAt && !/^2026\.07\.06$/.test(p.updatedAt) ? `(최근 확인 ${p.updatedAt})` : ''}. 투자내역·인사·관련 기사는 3시간마다 기사에서 갱신되며, 각 항목은 근거 기사로 연결됩니다.
        </div>
      </Section>
    </ProfileFrame>
  );
}

// ─── 해외 GP 프로필 ──────────────────────────────────────────
function GpProfile({ name, profile, articles, deals, lpLinks, frEvents, aumNews, invUpdatedAt, brief, briefRefs, korea, onKorea, onBack, onOpenArticle, onOpenDeal, onOpenInst }) {
  const desktop = useDesktop();
  const p = profile || {};
  const latest = articles[0];
  // 가장 최근에 결성한 펀드 — 플래그십 줄에 이미 적힌 금액이면 되풀이하지 않는다
  const close = p.lastClose && !String(p.flagship || '').includes(p.lastClose.size) ? p.lastClose : null;
  const head = (
    <ProfileHead
      kicker={['Global GP', p.listed].filter(Boolean).join(' · ')}
      name={name}
      meta={[p.founded ? `설립 ${p.founded}년` : '', p.hq || '']}
      tags={p.tags}
      updated={`최근 갱신 ${invUpdatedAt || '-'}`}
    />
  );
  return (
    <ProfileFrame backLabel="Global GP" onBack={onBack} title={name}>
      {head}
      {p.summary && (
        <div style={{ padding: desktop ? '10px 0 0' : '10px 16px 0' }}>
          <div style={{ font: F(400, 14.5, 1.75), color: KB.ink, maxWidth: 860 }}>{p.summary}</div>
        </div>
      )}

      {brief && (brief.summary || (brief.points || []).length > 0) && (
        <Section title="최근 2주 동향" sub={`Claude 요약 · ${brief.asOf || ''} · 기사 ${brief.n || 0}건 기준`}>
          {brief.summary && <FocusNote style={{ font: F(500, 14.5, 1.7) }}>{nm(brief.summary)}</FocusNote>}
          <Bullets style={{ marginTop: 8 }} items={(brief.points || []).map((pt, i) => (
            <span key={i} style={{ wordBreak: 'keep-all' }}>{nm(pt.text)}
              {(pt.ids || []).filter((id) => briefRefs && briefRefs[id]).map((id) => (
                <SrcLink key={id} name={briefRefs[id].s} onClick={() => onOpenArticle(id, { url: briefRefs[id].u })} />
              ))}
            </span>
          ))} />
        </Section>
      )}

      <Section title="핵심 지표">
        <div style={{ display: 'grid', gridTemplateColumns: desktop ? 'repeat(3, 1fr)' : '1fr 1fr', gap: desktop ? '0 32px' : '0 16px' }}>
          <Metric label="운용자산(AUM)" value={p.aum || '–'} note={p.aumAsOf || ''} />
          {!p.aumSrc && aumNews && aumNews.display
            ? <Metric label="기사 기준 AUM" value={aumNews.display} note={`${aumNews.date} · ${aumNews.source}`} />
            : <Metric label="투자내역(누적)" value={`${deals.length}건`} />}
          <Metric label="최근 30일 기사" value={`${articles.filter((a) => Date.now() - itemMs(a) < 30 * 86400000).length}건`} />
        </div>
        {p.aumSrc && <SourceLine name={p.aumSrc.name} url={p.aumSrc.url} />}
      </Section>

      <Section title="딜·투자 내역" sub={`${deals.length}건 · 인수·매각·펀드 결성·출자 유치`}>
        <DealList events={deals} onOpen={onOpenDeal} limit={8}
          emptyTitle="아직 수집된 딜이 없습니다"
          emptyDesc="기사 제목에 인수·매각·펀드 결성 등이 나오면 근거 기사와 함께 자동으로 쌓입니다." />
      </Section>

      {lpLinks && lpLinks.length > 0 && (
        <Section title="국내 LP와의 거래" sub="기사에서 함께 확인된 기관">
          <DealList events={lpLinks} onOpen={onOpenDeal} onInst={onOpenInst} showInst limit={6} />
        </Section>
      )}

      {frEvents && frEvents.length > 0 && (
        <Section title="펀드레이징">
          {frEvents.slice(0, 6).map((f, i) => (
            <div key={f.id + i} onClick={() => onOpenArticle(f.id, f)} style={{ padding: '13px 0', borderTop: i ? `1px solid ${KB.line}` : 'none', cursor: 'pointer' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Tag tone={/파이널|클로즈/.test(f.stage) ? 'yellow' : 'outline'}>{f.stage}</Tag>
                {f.size && <span style={{ font: F(700, 14), color: KB.ink }}>{f.size}</span>}
                <span style={{ marginLeft: 'auto', font: F(500, 12), color: KB.mute }}>{f.date}</span>
              </div>
              <div style={{ font: F(500, 14.5, 1.5), color: KB.ink, marginTop: 6 }}>{nm(f.title)}</div>
            </div>
          ))}
        </Section>
      )}

      {korea && (
        <Section title="한국 오피스" sub="기사로 확인한 위계" right={<More onClick={onKorea}>전체 운용사</More>}>
          <GpKorea data={korea} only={name} />
        </Section>
      )}

      {((p.people && p.people.length) || p.note) && (
        <Section title="핵심 인물과 커버리지">
          {(p.people || []).map((pp, i) => (
            <div key={pp.name + i} style={{ padding: '13px 0', borderTop: i ? `1px solid ${KB.line}` : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ font: F(700, 15.5), color: KB.ink }}>{pp.name}</span>
                <span style={{ font: F(500, 13), color: KB.sub }}>{nm(pp.title)}</span>
              </div>
              {pp.note && <div style={{ font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 6 }}>{pp.note}</div>}
            </div>
          ))}
          {p.note && (
            <div style={{ marginTop: p.people && p.people.length ? 12 : 0 }}>
              <SubHead>커버리지 노트</SubHead>
              <div style={{ font: F(400, 14.5, 1.75), color: KB.ink }}>{p.note}</div>
            </div>
          )}
        </Section>
      )}

      {(p.flagship || p.lastClose || (p.strengths && p.strengths.length)) && (
        <Section title="강점 전략">
          {p.flagship && (
            <div style={{ padding: '10px 0 14px' }}>
              <div style={{ font: F(700, 15), color: KB.ink }}>플래그십 펀드</div>
              <div style={{ font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 4 }}>{p.flagship}</div>
              {close && <div style={{ font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 2 }}>최근 결성 {close.fund} — {close.size}({close.ts.slice(0, 7).replace('-0', '.').replace('-', '.')})</div>}
            </div>
          )}
          {(p.strengths || []).map((st, i) => (
            <div key={i} style={{ padding: '13px 0', borderTop: i || p.flagship ? `1px solid ${KB.line}` : 'none' }}>
              <div style={{ font: F(700, 15), color: KB.ink }}>{st.k && ASSET[st.k] ? ASSET[st.k].label : (st.label || '전략')}</div>
              {st.note && <div style={{ font: F(400, 13.5, 1.65), color: KB.sub, marginTop: 4 }}>{st.note}</div>}
            </div>
          ))}
        </Section>
      )}

      <Section title="최근 동향" right={latest && <More onClick={() => onOpenArticle(latest.id)}>최신 기사</More>}>
        <RecentActivity articles={articles} />
      </Section>

      <Section title="관련 기사" sub={`${articles.length}건`}>
        {articles.length ? articles.slice(0, 30).map((a, i) => <MiniArticle key={a.id} a={a} first={i === 0} onOpen={onOpenArticle} />)
          : <Empty compact title={`최근 3개월 ${name} 관련 기사가 없습니다`} />}
        <div style={{ font: F(400, 12, 1.7), color: KB.mute, marginTop: 16 }}>
          운용자산은 매주 월요일 확인합니다{p.checkedAt ? `(최근 확인 ${p.checkedAt.replace(/-/g, '.')})` : ''}. 딜·펀드레이징·기사는 3시간마다 갱신됩니다.
        </div>
      </Section>
    </ProfileFrame>
  );
}

// ─── 대체투자 배분 비교 (Korea LP › 배분·인사) ───────────────────
function AllocBars({ rows, sel, onSelect }) {
  const max = Math.max(...rows.map((r) => r.altPct || 0), 1);
  return (
    <div>
      {rows.map((r, i) => {
        const on = sel === r.name;
        return (
          <div key={r.name} onClick={() => onSelect(r.name)} style={{ padding: '10px 0', borderTop: i ? `1px solid ${KB.line}` : 'none', cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 7 }}>
              <span style={{ font: on ? F(700, 14.5) : F(500, 14.5), color: KB.ink, flex: 1 }}>{r.name}{!r.verified && <span style={{ font: F(500, 11), color: KB.mute, marginLeft: 6 }}>보도 기준</span>}</span>
              <span style={{ font: F(700, 14.5), color: KB.ink }}>{fmtPct(r.altPct)}</span>
              <span style={{ font: F(500, 12), color: KB.mute, minWidth: 64, textAlign: 'right' }}>{fmtJo(r.altAmount)}</span>
            </div>
            <div style={{ position: 'relative', height: 8, background: KB.soft }}>
              <div style={{ position: 'absolute', inset: 0, width: (r.altPct / max * 100) + '%', background: on ? KB.gray : KB.faint }}></div>
              <div style={{ position: 'absolute', inset: 0, width: (r.altPct * (r.overseasAltPct || 0) / 100 / max * 100) + '%', background: KB.yellow }}></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AllocView({ alloc, insights, onOpenLp }) {
  const all = (alloc && alloc.institutions) || [];
  const [sel, setSel] = React.useState(null);
  const [q, setQ] = React.useState('');
  const desktop = useDesktop();
  const qa = q.trim().toLowerCase(), qb = (nm(q.trim()) || '').toLowerCase();
  const hit = (s) => { if (!qa) return true; const t = String(s || '').toLowerCase(); return t.includes(qa) || (!!qb && t.includes(qb)); };
  const rows = all.filter((r) => hit(`${r.name} ${r.group}`));
  const cur = rows.find((r) => r.name === sel) || rows[0];
  if (!all.length) return <Empty title="배분 데이터를 불러오는 중입니다" />;
  const ins0 = insights || {};
  const ins = qa ? {
    ...ins0,
    cios: (ins0.cios || []).filter((c) => hit(`${c.inst} ${c.note} ${c.status}`)),
    execs: (ins0.execs || []).filter((e) => hit(`${e.inst} ${e.title} ${e.person} ${e.action}`)),
    relocations: (ins0.relocations || []).filter((m) => hit(`${m.inst} ${m.title} ${m.stage}`)),
    aums: (ins0.aums || []).filter((x) => hit(x.inst)),
    assetReturns: (ins0.assetReturns || []).filter((r) => hit(`${r.label} ${r.inst || ''}`)),
  } : ins0;
  return (
    <>
      <div style={{ maxWidth: 640, padding: desktop ? '0 0 18px' : '4px 16px 0' }}><SearchField value={q} onChange={setQ} onClear={() => setQ('')} placeholder="기관·인물·이슈 검색 (예: 국민연금, CIO, 전주)" /></div>
      <Section first title="기관별 대체투자 비중" sub={alloc.asOf}
        right={<span style={{ display: 'flex', alignItems: 'center', gap: 10, font: F(500, 12), color: KB.sub }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, background: KB.yellow }}></span>해외</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, background: KB.faint }}></span>전체</span>
        </span>}>
        <div style={desktop ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 380px', gap: 56, alignItems: 'start' } : {}}>
        {rows.length ? <AllocBars rows={rows} sel={cur && cur.name} onSelect={setSel} /> : <Empty compact title="일치하는 기관이 없습니다" />}
        {cur && (
          <div style={desktop ? { position: 'sticky', top: 8 } : { marginTop: 26 }}>
            <div className="k-sh"><h3>{cur.name}</h3><small><Mt>{cur.group} · {cur.verified ? '공시 확정' : cur.basis === 'press' ? `보도 기준 ${cur.asOf || ''}` : '공시 추정치'}</Mt></small></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 24px', paddingTop: 4 }}>
              <Metric label="운용자산(AUM)" value={fmtJo(cur.aum)} />
              <Metric label="대체투자 금액" value={fmtJo(cur.altAmount)} />
              <Metric label="대체투자 비중" value={fmtPct(cur.altPct)} />
              <Metric label="대체투자 중 해외" value={fmtPct(cur.overseasAltPct)} />
            </div>
            {(cur.sourceNote || cur.source) && (
              <div style={{ font: F(400, 12.5, 1.65), color: KB.sub, marginTop: 10 }}>
                {cur.sourceNote && <div>{cur.sourceNote}</div>}
                {cur.source && <div style={{ marginTop: 4, color: KB.mute }}><Mt>출처 {cur.sourceUrl ? <a href={cur.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: KB.sub }}>{cur.source}</a> : cur.source}{cur.checkedAt ? ` · ${cur.checkedAt} 확인` : ''}</Mt></div>}
              </div>
            )}
            <div style={{ marginTop: 12 }}><Btn kind="text" onClick={() => onOpenLp(cur.name)}>{cur.name} 프로필</Btn></div>
          </div>
        )}
        </div>
        {alloc.note && <div style={{ font: F(400, 12, 1.65), color: KB.mute, marginTop: 12 }}>※ {alloc.note}</div>}
      </Section>

      <Section title="CIO 인선 현황" sub={`인사 기사 기준${ins.updatedAt ? ' · ' + ins.updatedAt : ''}`}>
        {(ins.cios || []).length ? ins.cios.map((c, i) => (
          <ListRow key={c.inst + i} first={i === 0} onClick={() => onOpenLp(c.inst)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ font: F(700, 15), color: KB.ink }}>{c.inst}</span>
              <Tag tone={c.status === '선임' ? 'yellow' : 'outline'}>{c.status}</Tag>
            </div>
            <div style={{ font: F(500, 13.5), color: KB.ink2, marginTop: 5 }}>{c.note}</div>
            <div style={{ font: F(500, 12), color: KB.mute, marginTop: 4 }}><Mt>{c.date} · {c.source}</Mt></div>
          </ListRow>
        )) : <Empty compact title="기사에서 확인된 CIO 인선 소식이 없습니다" />}
      </Section>

      <Section title="기관장·운용조직 인사" sub="기관장·본부장·실장·팀장 · 최근순">
        {(ins.execs || []).length ? ins.execs.slice(0, 20).map((e, i) => (
          <ListRow key={e.key || i} first={i === 0} onClick={() => onOpenLp(e.inst)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ font: F(700, 15), color: KB.ink }}>{e.inst}</span>
              <span style={{ font: F(500, 13.5), color: KB.sub }}>{nm(e.title)}</span>
            </div>
            <div style={{ font: F(500, 13.5), color: KB.ink2, marginTop: 5 }}><Mt>{e.person} {e.action}{e.prev ? ` · 전 ${e.prev}` : ''}</Mt></div>
            <div style={{ font: F(500, 12), color: KB.mute, marginTop: 4 }}><Mt>{e.date} · {e.source}</Mt></div>
          </ListRow>
        )) : <Empty compact title="기사에서 확인된 실무 인사가 없습니다" />}
      </Section>

      <Section title="운용자산(AUM) 최신화" sub="기사 스크리닝">
        {(ins.aums || []).filter((x) => x.unit === 'KRW').length ? ins.aums.filter((x) => x.unit === 'KRW').map((x, i) => (
          <ListRow key={x.inst + i} first={i === 0} onClick={() => onOpenLp(x.inst)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1, font: F(500, 15), color: KB.ink }}>{x.inst}</span>
              <span style={{ font: F(700, 15), color: KB.ink }}>{x.display}</span>
            </div>
            <div style={{ font: F(500, 12), color: KB.mute, marginTop: 4 }}><Mt>{x.date} · {x.source}{x.ref ? ` · 공시 ${Math.round(x.ref / 10000).toLocaleString('ko-KR')}조원` : ''}</Mt></div>
          </ListRow>
        )) : <Empty compact title="기사에서 확인된 AUM 수치가 없습니다" />}
        <div style={{ font: F(400, 12, 1.65), color: KB.mute, marginTop: 10 }}>‘운용자산·기금 규모·적립금’ 문구와 함께 쓰인 수치만 반영하고, 공시 AUM과 규모가 크게 다른 수치(하위 포트폴리오 금액 등)는 제외합니다.</div>
      </Section>

      {(ins.assetReturns || []).length > 0 && (
        <Section title="자산군별 수익률" sub="최근 기사 기준">
          {ins.assetReturns.map((r, i) => (
            <ExtLink key={r.asset + i} first={i === 0} href={r.url}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ flex: 1, font: F(500, 15), color: KB.ink }}>{r.label}{r.inst ? <span style={{ color: KB.mute, marginLeft: 8 }}>{r.inst}</span> : null}</span>
                <Delta v={r.value} digits={1} size={15} />
                <span style={{ font: F(500, 12), color: KB.mute }}>{r.date}</span>
              </div>
            </ExtLink>
          ))}
        </Section>
      )}
    </>
  );
}

// ─── 펀드레이징 (운용사·펀드별 모집 단계와 단계별 일자) ─────────────
const FR_STEPS = ['모집 중', '1차 클로즈', '중간 클로즈', '클로즈', '파이널 클로즈'];
const FR_LABEL = { '모집 중': '모집 개시', '1차 클로즈': '1차 클로즈', '중간 클로즈': '중간 클로즈', '클로즈': '클로즈(단계 미상)', '파이널 클로즈': '파이널 클로즈' };
const frTone = (st) => (st === '파이널 클로즈' ? 'dark' : st === '모집 중' ? 'outline' : 'yellow');
const stratOf = (f) => f.strategy || (ASSET[f.asset] && ASSET[f.asset].label) || 'Alternatives';
const fundTitle = (f) => f.fund || (/\bfund$|펀드$/i.test(f.gp) ? f.gp : `${f.gp} ${stratOf(f)}`);
// 공식 펀드명을 못 찾은 경우 이름처럼 보이지 않게 표시
const Unnamed = ({ f }) => (f.fund ? null : <span style={{ font: F(500, 12), color: KB.mute, marginLeft: 6, whiteSpace: 'nowrap' }}>펀드명 미확인</span>);
const frDate = (s) => (s && s.ts ? fmtDate(itemMs(s)) : '');
const lastStage = (f) => f.stages[f.stages.length - 1];

// 단계별 타임라인 — 지나온 단계만
function FundTimeline({ f, onOpenStage }) {
  const steps = FR_STEPS.filter((k) => f.stages.some((s) => s.stage === k));
  return (
    <div style={{ marginTop: 12 }}>
      {steps.map((k, i) => {
        const s = f.stages.find((x) => x.stage === k);
        const last = i === steps.length - 1;
        const col = stageColor(k);
        return (
          <div key={k} onClick={() => onOpenStage(s)} style={{ display: 'flex', gap: 10, cursor: 'pointer' }}>
            <div style={{ width: 9, display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
              <span style={{ width: 9, height: 9, marginTop: 6, background: col, flexShrink: 0 }}></span>
              {!last && <span style={{ flex: 1, width: 1, background: KB.line, marginTop: 2 }}></span>}
            </div>
            <div style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 8 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ font: F(600, 14), color: KB.ink }}>{FR_LABEL[k]}</span>
                <span style={{ font: F(600, 13), color: KB.sub }}>{frDate(s)}{s.dated ? '' : ' 보도'}</span>
                {s.size && <span style={{ font: F(700, 13.5), color: KB.ink }}>{s.size}</span>}
              </div>
              <div style={{ font: F(500, 12.5, 1.45), color: KB.mute, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.source}{s.reports > 1 ? ` 외 ${s.reports - 1}건` : ''}<i className="k-dv"> · </i>{nm(s.tko || s.title)}</div>
            </div>
          </div>
        );
      })}
      {f.dropped && f.dropped.length > 0 && (
        <div style={{ font: F(500, 12, 1.55), color: KB.mute, marginTop: 6 }}>
          시간 순서가 맞지 않는 보도 {f.dropped.length}건 제외
        </div>
      )}
    </div>
  );
}

function FundCard({ f, onOpenStage, onGp, first }) {
  return (
    <div style={{ padding: '16px 0', borderTop: first ? 'none' : `1px solid ${KB.line}` }}>
      <div style={{ font: F(700, 16.5, 1.4), color: KB.ink, wordBreak: 'keep-all' }}>{fundTitle(f)}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0 14px', flexWrap: 'wrap', marginTop: 4 }}>
        <Tag tone={frTone(f.status)}>{f.status}</Tag>
        <Tag>{stratOf(f)}</Tag>
        {!f.fund && <span style={{ font: F(500, 12), color: KB.mute }}>공식 펀드명 미확인</span>}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4, font: F(500, 13), color: KB.sub }}>
        <span onClick={() => onGp && onGp(f.gp)} style={{ font: F(600, 13), color: KB.ink, cursor: onGp ? 'pointer' : 'default' }}>{f.gp}</span>
        {f.target && <span>목표 {f.target}</span>}
        {f.hardcap && <span>하드캡 {f.hardcap}</span>}
      </div>
      <FundTimeline f={f} onOpenStage={onOpenStage} />
    </div>
  );
}

// 운용사별 보기의 한 줄(누르면 타임라인 펼침)
function FundLine({ f, onOpenStage, first }) {
  const [open, setOpen] = React.useState(false);
  const ls = lastStage(f);
  // 모집 중 펀드의 '금액'이 목표액과 같으면 모은 돈처럼 보이지 않게 따로 표시하지 않는다
  const amt = ls && ls.size && !(f.status === '모집 중' && f.target && ls.size === f.target) ? ls.size : '';
  const meta = [f.fund ? stratOf(f) : '', ls ? `${FR_LABEL[ls.stage]} ${frDate(ls)}` : '', f.target ? `목표 ${f.target}` : ''].filter(Boolean).join(' · ');
  return (
    <div style={{ borderTop: first ? 'none' : `1px solid ${KB.line}` }}>
      <div onClick={() => setOpen((o) => !o)} style={{ padding: '12px 0', cursor: 'pointer' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          {/* 운용사 카드 안이므로 이름 없는 펀드는 운용사명을 되풀이하지 않고 전략으로 부른다 */}
          <div style={{ flex: 1, minWidth: 0, font: F(600, 15, 1.45), color: f.fund ? KB.ink : KB.ink2, wordBreak: 'keep-all', overflowWrap: 'anywhere' }}>{f.fund || `${stratOf(f)} 펀드`}<Unnamed f={f} /></div>
          <span style={{ color: KB.faint, transform: open ? 'rotate(180deg)' : 'none', display: 'flex', marginTop: 2 }}><Ico n="down" size={16} sw={2} /></span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
          <Tag tone={frTone(f.status)}>{f.status}</Tag>
          {amt && <span style={{ font: F(700, 14), color: KB.ink, whiteSpace: 'nowrap' }}>{amt}</span>}
          {meta && <span style={{ font: F(500, 12.5, 1.5), color: KB.mute }}>{mt(meta)}</span>}
        </div>
      </div>
      {open && <div style={{ paddingBottom: 12 }}><FundTimeline f={f} onOpenStage={onOpenStage} /></div>}
    </div>
  );
}

// 펀드레이징 캘린더 — 펀드별 단계(모집 개시·1차·중간·파이널 클로즈)를 날짜에 찍는다
const stageColor = (st) => (st === '파이널 클로즈' ? KB.ink : st === '모집 중' ? '#B5B7B9' : KB.yellow);
function FrCalendar({ funds, onOpenStage, onGp }) {
  const desktop = useDesktop();
  const evs = [];
  funds.forEach((f) => f.stages.forEach((st) => { const ms = itemMs(st); if (ms) evs.push({ f, st, ms, ...kstYMD(ms) }); }));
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
  return (
    <div>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span onClick={() => move(-1)} style={{ cursor: 'pointer', color: KB.sub, transform: 'scaleX(-1)', display: 'flex' }}><Ico n="chevron" size={20} sw={2} /></span>
          <span style={{ font: F(700, 16), color: KB.ink }}>{y}년 {pad2(m)}월</span>
          <span onClick={() => move(1)} style={{ cursor: 'pointer', color: KB.sub, display: 'flex' }}><Ico n="chevron" size={20} sw={2} /></span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', textAlign: 'center' }}>
          {['일', '월', '화', '수', '목', '금', '토'].map((w, i) => <div key={w} style={{ font: F(600, 12), color: i === 0 ? KB.up : i === 6 ? KB.down : KB.mute, padding: '4px 0 6px' }}>{w}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={'e' + i} style={{ height: cellH, borderTop: `1px solid ${KB.line}` }}></div>;
            const list = byDay[d] || [];
            const on = day === d, isToday = today.y === y && today.m === m && today.d === d;
            return (
              <div key={d} onClick={() => list.length && setDay(on ? null : d)} style={{ height: cellH, borderTop: `1px solid ${KB.line}`, padding: '4px 2px', cursor: list.length ? 'pointer' : 'default', boxShadow: on ? `inset 0 -3px 0 ${KB.yellow}` : 'none', overflow: 'hidden', boxSizing: 'border-box' }}>
                <div style={{ font: list.length ? F(700, 13) : F(500, 13), color: isToday ? KB.ink : list.length ? KB.ink : KB.faint, textDecoration: isToday ? 'underline' : 'none' }}>{d}</div>
                {desktop ? list.slice(0, 2).map((e, j) => (
                  <div key={j} title={`${e.f.gp} · ${FR_LABEL[e.st.stage]}`} style={{ marginTop: 2, paddingLeft: 9, position: 'relative', font: F(500, 12, 1.35), color: KB.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' }}><span style={{ position: 'absolute', left: 0, top: 5, width: 6, height: 6, background: stageColor(e.st.stage) }}></span>{e.f.gp}</div>
                )) : (
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginTop: 4, flexWrap: 'wrap' }}>
                    {list.slice(0, 3).map((e, j) => <span key={j} style={{ width: 6, height: 6, background: stageColor(e.st.stage) }}></span>)}
                  </div>
                )}
                {list.length > (desktop ? 2 : 3) && <div style={{ font: F(600, 10), color: KB.sub, marginTop: 1 }}>+{list.length - (desktop ? 2 : 3)}</div>}
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, font: F(500, 11.5), color: KB.sub }}>
          {[['모집 중', '모집 개시'], ['1차 클로즈', '1차·중간 클로즈'], ['파이널 클로즈', '파이널 클로즈']].map(([k, l]) => (
            <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, background: stageColor(k) }}></span>{l}</span>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '18px 0 4px' }}>
        <span style={{ font: F(700, 15), color: KB.ink }}>{day ? `${m}월 ${day}일` : `${y}년 ${pad2(m)}월 일정`}</span>
        <span style={{ font: F(500, 12.5), color: KB.sub }}>{shown.length}건</span>
        {day && <span style={{ marginLeft: 'auto' }}><Btn kind="text" onClick={() => setDay(null)}>이 달 전체</Btn></span>}
      </div>
      {shown.length ? shown.map((e, i) => {
        const head = !day && e.d !== lastD;
        lastD = e.d;
        return (
          <React.Fragment key={e.f.fundKey + e.st.stage + i}>
            {head && <div style={{ font: F(700, 12.5), color: KB.sub, padding: i ? '14px 0 2px' : '6px 0 2px' }}>{m}월 {e.d}일 ({['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, e.d)).getUTCDay()]})</div>}
            <div onClick={() => onOpenStage(e.st)} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderTop: head ? 'none' : `1px solid ${KB.line}`, cursor: 'pointer' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Tag tone={frTone(e.st.stage)}>{FR_LABEL[e.st.stage]}</Tag>
                  <span onClick={(ev) => { ev.stopPropagation(); onGp && onGp(e.f.gp); }} style={{ font: F(700, 14), color: KB.ink }}>{e.f.gp}</span>
                  {e.st.size && <span style={{ font: F(700, 14), color: KB.ink }}>{e.st.size}</span>}
                </div>
                <div style={{ font: F(600, 14, 1.45), color: e.f.fund ? KB.ink : KB.ink2, marginTop: 4, wordBreak: 'keep-all' }}>{fundTitle(e.f)}<Unnamed f={e.f} /></div>
                <div style={{ font: F(500, 12), color: KB.mute, marginTop: 3 }}><Mt>{e.st.dated ? '본문 기재일' : '첫 보도일'} · {e.st.source}{e.st.reports > 1 ? ` 외 ${e.st.reports - 1}건` : ''}</Mt></div>
              </div>
            </div>
          </React.Fragment>
        );
      }) : <Empty compact title="이 달에는 기록된 펀드레이징 일정이 없습니다" />}
    </div>
  );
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
  const search = (
    <SearchField value={q} onChange={setQ} onClear={() => setQ('')} placeholder="운용사·펀드명·전략 검색 (예: Carlyle, 인프라)" />
  );
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
      <TopBar big title="펀드레이징" sub={`운용사 ${gps.length}곳 · 펀드 ${funds.length}개 · 보도 ${items.length}건${data && data.updatedAt ? ` · ${data.updatedAt} 갱신` : ''}`} />
      <Tabs items={[['gp', '운용사별', gps.length], ['funds', '펀드별', funds.filter(byQ).length], ['final', 'Final Closed', finals.length], ['feed', '최신 보도', feed.length], ['cal', '캘린더']]} value={tab} onChange={setTab} grid={desktop ? 0 : 3} />
      <Page>
          <div style={{ maxWidth: 640, marginBottom: 14 }}>{search}</div>
          {tab === 'cal' && <FrCalendar funds={funds.filter(byQ)} onOpenStage={openStage} onGp={onGp} />}
          {tab === 'funds' && (
            <>
              <Opts style={{ marginBottom: 6 }}>
                {[['all', '전체'], ['모집 중', '모집 중'], ['클로즈', '클로즈 전체'], ['1차 클로즈', '1차'], ['중간 클로즈', '중간'], ['파이널 클로즈', '파이널']].map(([k, l]) => <Chip key={k} active={st === k} onClick={() => setSt(k)} count={cnt(k)}>{l}</Chip>)}
              </Opts>
              {list.length ? <TwoCol>{list.map((f, i) => <FundCard key={f.fundKey} f={f} first={i < (desktop ? 2 : 1)} onOpenStage={openStage} onGp={onGp} />)}</TwoCol>
                : <Empty compact title="해당하는 펀드가 없습니다" />}
            </>
          )}
          {tab === 'final' && (finals.length ? (
            <div>
                            {finals.map((f, i) => {
                const fin = f.stages.find((s) => s.stage === '파이널 클로즈');
                return (
                  <div key={f.fundKey} onClick={() => fin && openStage(fin)} style={{ padding: '14px 0', borderTop: i ? `1px solid ${KB.line}` : 'none', cursor: 'pointer' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <span style={{ flex: 1, minWidth: 0, font: F(700, 15.5, 1.4), color: f.fund ? KB.ink : KB.ink2, wordBreak: 'keep-all' }}>{fundTitle(f)}<Unnamed f={f} /></span>
                      <span style={{ font: F(700, 15), color: KB.ink, whiteSpace: 'nowrap' }}>{f.finalSize || '규모 미상'}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4, font: F(500, 12.5), color: KB.sub }}>
                      <span style={{ fontWeight: 600, color: KB.ink }}>{f.gp}</span>
                      <span>{stratOf(f)}</span>
                      <span>파이널 {frDate(fin)}{fin && !fin.dated ? ' 보도' : ''}</span>
                      {f.target && <span>목표 {f.target}</span>}
                      {f.hardcap && <span>하드캡 {f.hardcap}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <Empty compact title="파이널 클로즈된 펀드가 아직 없습니다" />)}
          {tab === 'gp' && (gps.length ? <TwoCol>{gps.map((g, gi) => {
            const open = byGp[g].filter((f) => f.status === '모집 중');
            const closed = byGp[g].filter((f) => f.status !== '모집 중');
            return (
              <div key={g} style={{ marginTop: gi < (desktop ? 2 : 1) ? 6 : 30 }}>
                <div className="k-sh" onClick={() => onGp && onGp(g)} style={{ cursor: 'pointer' }}>
                  <h3>{g}</h3><small><Mt>{[open.length > 0 && `모집 중 ${open.length}`, closed.length > 0 && `클로즈 ${closed.length}`].filter(Boolean).join(' · ')}</Mt></small>
                </div>
                {open.length > 0 && (
                  <>
                    {open.map((f, i) => <FundLine key={f.fundKey} f={f} first={i === 0} onOpenStage={openStage} />)}
                  </>
                )}
                {closed.length > 0 && (
                  <>
                    {closed.map((f, i) => <FundLine key={f.fundKey} f={f} first={i === 0 && !open.length} onOpenStage={openStage} />)}
                  </>
                )}
              </div>
            );
          })}</TwoCol> : <Empty compact title="해당하는 운용사가 없습니다" />)}
          {tab === 'feed' && !feed.length && <Empty compact title="해당하는 보도가 없습니다" />}
          {tab === 'feed' && feed.map((f, i) => (
            <div key={f.key || f.id + i} onClick={() => onOpen(f.id, f)} style={{ padding: '14px 0', borderTop: i ? `1px solid ${KB.line}` : 'none', cursor: 'pointer' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Tag tone={frTone(f.stage)}>{f.stage}</Tag>
                {f.gp && <span style={{ font: F(700, 14), color: KB.ink }}>{f.gp}</span>}
                {f.size && <span style={{ font: F(700, 14), color: KB.ink }}>{f.size}</span>}
                <span style={{ marginLeft: 'auto', font: F(500, 12), color: KB.mute }}>{fmtDate(itemMs({ ts: f.pubTs || f.ts }))}</span>
              </div>
              {f.fund && <div style={{ font: F(600, 13.5), color: KB.ink, marginTop: 6 }}>{f.fund}</div>}
              <div style={{ font: F(500, 14.5, 1.5), color: KB.ink2, marginTop: 6 }}>{nm(f.title)}</div>
              {f.tko && <div style={{ font: F(500, 14, 1.5), color: KB.ko, marginTop: 2 }}>{nm(f.tko)}</div>}
              <div style={{ font: F(500, 12), color: KB.mute, marginTop: 4 }}>{f.source}</div>
            </div>
          ))}
          <div style={{ font: F(400, 12, 1.7), color: KB.mute, marginTop: 18, paddingTop: 14, borderTop: `1px solid ${KB.line}` }}>
            펀드명·단계·금액·일자는 기사 본문에서 뽑고, 본문에 날짜가 없으면 첫 보도일(‘보도’)을 씁니다. 3시간마다 갱신됩니다.
          </div>
      </Page>
    </div>
  );
}
