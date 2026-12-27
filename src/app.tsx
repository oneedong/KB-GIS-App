// @ts-nocheck
/*
 * KB GIS — 해외대체투자 뉴스 앱 (화면 골격)
 *
 * TSX 를 tsc(--jsx react)로 js/ 에 컴파일한 일반 스크립트들로 동작한다(빌드 도구 없음).
 * 로드 순서(index.html): article-clean.js → vendor/readability.js → js/ui.js → js/data.js
 *   → js/glossary.js → js/reader.js → js/brief.js → js/profiles.js → js/article.js → js/move.js → js/gpkorea.js → js/app.js  (지방이전 지도 relo.js·GP 한국 오피스 gpk.js 는 js/ui.js 앞)
 */
const { useState, useRef, useEffect, useMemo } = React;

// ─── 저장(localStorage) ─────────────────────────────────────
const LS = 'kbgis.';
const store = {
  get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* 저장 공간 부족 등 */ } },
};

// ─── 내비게이션 ──────────────────────────────────────────────
const NAV = [['home', 'home', '홈'], ['brief', 'market', '시황'], ['weekly', 'report', '시장현황'], ['fund', 'layers', '펀드레이징'], ['korlp', 'bank', 'Korea LP'], ['gp', 'globe', 'Global GP'], ['menu', 'grid', '전체']];
// 넓은 화면 왼쪽 메뉴 — 검색은 위 머리줄에 늘 있다. gap = 성격이 다른 묶음 사이
const SIDE = [['home', 'home', '홈'], ['brief', 'market', '데일리 시황'], ['weekly', 'report', '시장현황'], ['korlp', 'bank', 'Korea LP', 'gap'], ['gp', 'globe', 'Global GP'], ['fund', 'layers', '펀드레이징'], ['deals', 'briefcase', '투자내역'], ['move', 'pin', '지방이전', 'gap'], ['learn', 'book', '용어·개념'], ['bookmarks', 'bookmark', '북마크']];
const HOME_TABS = [['전체', '전체'], ['GP', 'Global GP'], ['연기금', '연기금'], ['공제회', '공제회'], ['중앙회', '중앙회'], ['은행', '은행'], ['보험·캐피탈', '보험·캐피탈'], ['운용·증권', '운용·증권'], ['인사', '인사'], ['이전', '지방이전']];
const LIST_SCREENS = ['home', 'search', 'bookmarks'];
const PAGE = 120;

const newN = (n) => n > 0 && <span className="k-n" title="새 기사">{n > 99 ? '99+' : n}</span>;

function BottomNav({ active, onGo, badge }) {
  return (
    <nav className="k-bn">
      {NAV.map(([k, ic, label]) => (
        <div key={k} onClick={() => onGo(k)} role="button" aria-label={label} className={active === k ? 'on' : ''}>
          <Ico n={ic} size={23} sw={active === k ? 2.1 : 1.6} />{label}{k === 'home' && newN(badge)}
        </div>
      ))}
    </nav>
  );
}

function Sidebar({ active, onGo, badge, onRefresh }) {
  return (
    <aside className="k-side">
      <Logo white onClick={onRefresh} />
      {SIDE.map(([k, ic, label, gap]) => (
        <button key={k} type="button" onClick={() => onGo(k)} className={[active === k && 'on', gap].filter(Boolean).join(' ')}>
          <Ico n={ic} size={20} sw={active === k ? 2 : 1.7} /><b className="k-tw" data-b={label}>{label}</b>{k === 'home' && newN(badge)}
        </button>
      ))}
    </aside>
  );
}

// 머리줄 — 넓은 화면: 검색 + 최근 기사 시각·새로고침 / 휴대폰: 로고 + 검색·새로고침
function AppBar({ desktop, query, onQuery, onSearch, onRefresh, updated }) {
  if (desktop) {
    return (
      <div className="k-top">
        <SearchField value={query} onChange={onQuery} onFocus={onSearch} onClear={() => onQuery('')} placeholder="전체 검색 — 기사·기관·운용사·인물·용어" />
        {updated && <span className="k-meta">최근 기사 {updated}</span>}
        <IconBtn n="refresh" label="새로고침" onClick={onRefresh} />
      </div>
    );
  }
  return (
    <div style={{ flexShrink: 0, borderBottom: `1px solid ${KB.line}` }}>
      <div style={{ height: 'env(safe-area-inset-top)' }}></div>
      <div style={{ height: 54, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 6px 0 16px' }}>
        <Logo onClick={onRefresh} />
        <div style={{ display: 'flex' }}><IconBtn n="search" label="검색" onClick={onSearch} /><IconBtn n="refresh" label="새로고침" onClick={onRefresh} /></div>
      </div>
    </div>
  );
}

// ─── App ────────────────────────────────────────────────────
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// 가운데 앱 마크(index.html #mark): 'veil' = 보던 화면 위에 옅게, 'out' = 옅어지며 사라짐
const appMark = (cls) => { const m = document.getElementById('mark'); if (m) m.className = cls; };

function App() {
  const [screen, setScreen] = useState('home');
  const [prevScreen, setPrevScreen] = useState('home');
  const [filter, setFilter] = useState('전체');
  const [limit, setLimit] = useState(PAGE);
  const [query, setQuery] = useState('');
  const [bm, setBm] = useState(() => store.get('bookmarks', {}));
  const [read, setRead] = useState(() => store.get('read', {}));
  const [seen, setSeen] = useState(() => store.get('seen', null));
  const deadIds = () => store.get('deadIds', {}) || {};
  const [articles, setArticles] = useState(() => sortArticles((store.get('articles', []) || []).filter(isRealArticle).filter((a) => !deadIds()[a.id])));
  const [selectedId, setSelectedId] = useState(null);
  const [shareItem, setShareItem] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const homeScroll = useRef(null);

  const [alloc, setAlloc] = useState(null);
  const [insights, setInsights] = useState(null);
  const [market, setMarket] = useState(null);
  const [altBrief, setAltBrief] = useState(null);
  const [gpBriefs, setGpBriefs] = useState(null);
  const [briefIndex, setBriefIndex] = useState(null);
  const [briefSel, setBriefSel] = useState(null);
  const [briefCache, setBriefCache] = useState({});
  const [histSeries, setHistSeries] = useState(null);
  const [trendSel, setTrendSel] = useState(null);
  const [liveQuotes, setLiveQuotes] = useState(null);
  const [liveAt, setLiveAt] = useState('');
  const [liveBusy, setLiveBusy] = useState(false);
  const [roster, setRoster] = useState(null);
  const [profiles, setProfiles] = useState(null);
  const [profilesAt, setProfilesAt] = useState('');
  const [gpProfiles, setGpProfiles] = useState(null);
  const [gpProfilesAt, setGpProfilesAt] = useState('');
  const [fundraising, setFundraising] = useState(null);
  const [investments, setInvestments] = useState(null);
  const [relocation, setRelocation] = useState(null);
  const [gpKorea, setGpKorea] = useState(null);
  const [moveTarget, setMoveTarget] = useState(null);   // 지방이전 지도에서 열 기관·지역
  const [lpBack, setLpBack] = useState(null);           // 지방이전에서 연 기관 프로필은 뒤로 가면 지도로

  const [lpSel, setLpSel] = useState(null);
  const [lpTab, setLpTab] = useState('inst');
  const [moveAll, setMoveAll] = useState(false);     // 지방이전 탭: 기관별 현황 전부 펼치기
  const [lpGroup, setLpGroup] = useState('전체');
  const [lpQuery, setLpQuery] = useState('');
  const [gpSel, setGpSel] = useState(null);
  const [gpTab, setGpTab] = useState('list');
  const [gpkTarget, setGpkTarget] = useState(null);
  const [gpQuery, setGpQuery] = useState('');
  const [dealRole, setDealRole] = useState('all');
  const [dealView, setDealView] = useState('table');
  const [dealQuery, setDealQuery] = useState('');
  const [homeQuery, setHomeQuery] = useState('');
  const [bmQuery, setBmQuery] = useState('');
  const [termSel, setTermSel] = useState(null);
  const [learnFocus, setLearnFocus] = useState(null);

  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 900px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const h = (e) => setIsDesktop(e.matches);
    mq.addEventListener ? mq.addEventListener('change', h) : mq.addListener(h);
    return () => { mq.removeEventListener ? mq.removeEventListener('change', h) : mq.removeListener(h); };
  }, []);

  useEffect(() => { store.set('bookmarks', bm); }, [bm]);
  useEffect(() => { store.set('read', read); }, [read]);
  useEffect(() => { store.set('articles', articles.slice(0, 600)); prefetchBodies(articles); }, [articles]);
  useEffect(() => { if (seen) store.set('seen', seen); }, [seen]);
  // 첫 실행: 서버에서 받은 목록 전체를 '본 것'으로 시작한다. 저장해 둔 일부(600건)만으로 시작하면
  // 곧이어 받은 나머지가 전부 '새 기사'로 세어진다(첫 실행에 '새 기사 99+'가 뜨던 원인).
  const newsLoaded = useRef(false);
  useEffect(() => {
    if (seen === null && articles.length && newsLoaded.current) { const m = {}; articles.forEach((a) => { m[a.id] = true; }); setSeen(m); }
  }, [articles, seen]);
  const markSeen = (ids) => setSeen((s) => { const n = { ...(s || {}) }; ids.forEach((id) => { n[id] = true; }); return n; });

  const flash = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  // 기사 목록은 수집기 결과(news.json)를 그대로 따른다 — 수집기에서 빠진 기사는 화면에서도 사라진다.
  // 받아 온 파일이 지난번과 같으면(undefined) 화면을 다시 그리지 않는다.
  const LOADERS = {
    [API.news]: (d) => { if (Array.isArray(d) && d.length) { newsLoaded.current = true; setArticles(sortArticles(d.filter(isRealArticle).filter((a) => !deadIds()[a.id]))); } },
    [API.market]: (d) => { if (Array.isArray(d.kr) || Array.isArray(d.global)) setMarket(d); },
    [API.altBrief]: (d) => { if (Array.isArray(d.points)) setAltBrief(d); },
    [API.insights]: (d) => { if (d.cios || d.aums) setInsights(d); },
    [API.investments]: (d) => { if (Array.isArray(d.items)) setInvestments(d); },
    [API.fundraising]: (d) => { if (Array.isArray(d.items)) setFundraising(d); },
    [API.relocation]: (d) => { if (Array.isArray(d.regions)) setRelocation(d); },
    [API.gpKorea]: (d) => { if (Array.isArray(d.firms)) setGpKorea(d); },
    [API.alloc]: (d) => { if (Array.isArray(d.institutions)) { d.institutions = d.institutions.slice().sort((a, b) => b.altPct - a.altPct); setAlloc(d); } },
    [API.gpBriefs]: (d) => { if (d.gps) setGpBriefs(d); },
    [API.briefIndex]: (d) => { if (Array.isArray(d)) setBriefIndex(d); },
    [API.roster]: (d) => { if (Array.isArray(d.institutions)) setRoster(d.institutions); },
    [API.lpProfiles]: (d) => { if (d.profiles) { setProfiles(d.profiles); setProfilesAt(d.updatedAt || ''); } },
    [API.gpProfiles]: (d) => { if (d.profiles) { setGpProfiles(d.profiles); setGpProfilesAt(d.updatedAt || ''); } },
  };
  const loadData = (url, fresh) => getJsonIfChanged(url, fresh).then((d) => { if (d) LOADERS[url](d); return d; });
  const FIRST = [API.news, API.market, API.altBrief];   // 첫 화면에 보이는 것
  // 전체 다시 확인. 앱을 켜 둔 채(또는 홈 화면 앱을 다시 열어) 오래 지나도 어제 내용에 머물지 않게,
  // 화면으로 돌아올 때와 10분마다 서버에 바뀐 것이 있는지 묻는다(안 바뀐 파일은 다시 내려받지 않는다).
  const lastSync = useRef(0);
  const syncAll = (showToast) => {
    lastSync.current = Date.now();
    const first = FIRST.map((u) => loadData(u, showToast));
    if (showToast) { appMark('veil'); Promise.race([Promise.all([first[0], pause(350)]), pause(1200)]).then(() => appMark('out')); }   // 느려도 1.2초면 걷는다 — 결과는 알림으로
    if (showToast) first[0].then((d) => flash(Array.isArray(d) ? '최신 기사를 불러왔습니다' : d === undefined ? '이미 최신입니다' : '새로고침하지 못했습니다'));
    // 나머지 탭 자료(투자내역·펀드레이징 등 큰 파일)는 첫 화면 자료를 받은 뒤에 — 느린 망에서 서로 회선을 다투지 않게
    Promise.race([Promise.all(first), pause(2500)]).then(() => { Object.keys(LOADERS).filter((u) => !FIRST.includes(u)).forEach((u) => loadData(u, showToast)); });
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then((reg) => { if (reg) reg.update(); }).catch(() => {});   // 새 버전 배포 확인
    return first[0];
  };
  useEffect(() => {
    const news = syncAll(false), show = () => requestAnimationFrame(() => requestAnimationFrame(() => appMark('out')));
    if (articles.length) show(); else news.then(show, show);   // 저장된 기사가 있으면 바로, 처음이면 기사가 온 뒤에
    const maybe = () => { if (!document.hidden && Date.now() - lastSync.current > 5 * 60 * 1000) syncAll(false); };
    const t = setInterval(maybe, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', maybe);
    window.addEventListener('focus', maybe);
    window.addEventListener('online', maybe);
    // 느린 망에서 저장본을 먼저 보여 준 뒤 새 자료가 도착하면 서비스워커가 알려 준다(sw.js) → 그 파일만 다시 읽는다
    const sw = navigator.serviceWorker;
    const onData = (e) => { const m = e.data || {}; if (m.t === 'kb-data' && LOADERS[m.path]) loadData(m.path); };
    if (sw && sw.addEventListener) sw.addEventListener('message', onData);
    return () => { if (sw && sw.removeEventListener) sw.removeEventListener('message', onData); clearInterval(t); document.removeEventListener('visibilitychange', maybe); window.removeEventListener('focus', maybe); window.removeEventListener('online', maybe); };
  }, []);

  // 과거 일자 시황은 고를 때 받는다
  useEffect(() => {
    if (!briefSel || briefCache[briefSel] || (market && market.dateKey === briefSel)) return;
    getJson(API.brief(briefSel)).then((d) => { if (d && d.dateKey) setBriefCache((c) => ({ ...c, [briefSel]: d })); });
  }, [briefSel, market]);

  // 실시간 시세(CNBC 직접 조회)
  const refreshLive = React.useCallback(async () => {
    setLiveBusy(true);
    try {
      const out = {};
      // 지수·환율·금리·원자재·크립토를 CNBC 에서 한 번에(거래소 API 는 지역에 따라 CORS 로 막혀 쓰지 않음)
      Object.assign(out, (await liveCnbc().catch(() => ({}))) || {});
      if (Object.keys(out).length) {
        setLiveQuotes(out);
        const n = new Date();
        setLiveAt(`${pad2(n.getHours())}:${pad2(n.getMinutes())}`);
      }
    } finally { setLiveBusy(false); }
  }, []);
  // 홈(오늘의 시황 카드)·시황 화면에 있는 동안 60초마다, 앱이 가려져 있으면 쉬고 다시 보이면 바로 갱신
  useEffect(() => {
    if (screen !== 'brief' && screen !== 'home') return undefined;
    const tick = () => { if (!document.hidden) refreshLive(); };
    tick();
    const t = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [screen, refreshLive]);
  const openTrend = (row) => {
    if (!row || !row.symbol) return;
    setTrendSel(row);
    if (!histSeries) getJson(API.history).then((d) => { if (d && d.series) setHistSeries(d.series); });
  };

  // ─── 파생 데이터 ─────────────────────────────────────────
  const items = useMemo(() => articles.map((it) => {
    const known = assetKnown(it);
    const a = known ? ASSET[it.asset] : null;
    const inst = clean(it.inst) || '';
    return {
      ...it,
      ko: nm(stripMedia(clean(it.ko), it.source)), en: clean(it.en), tko: nm(it.tko), source: clean(it.source), inst,
      body: nm(it.body || ''),
      asset: known ? it.asset : '',
      assetLabel: a ? a.label : '',
      regionLabel: REGION[it.region] || '글로벌',
      catLabel: CAT_LABEL[it.cat] || '시장',
      instGroup: grp(it.instType),
      instLabel: it.cat === '마켓' ? '시장 동향' : inst,
      tagLabel: it.cat === '인사' ? '인사' : it.cat === '이전' ? '지방이전' : '',
      bookmarked: !!bm[it.id],
    };
  }), [articles, bm]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const artsByInst = useMemo(() => {
    const m = {};
    items.forEach((i) => { if (i.cat !== '마켓') (m[i.inst] = m[i.inst] || []).push(i); });
    return m;
  }, [items]);
  const invItems = (investments && investments.items) || [];
  const dealsByInst = useMemo(() => { const m = {}; invItems.forEach((e) => { (m[e.inst] = m[e.inst] || []).push(e); }); return m; }, [investments]);
  const dealsByArticle = useMemo(() => { const m = {}; invItems.forEach((e) => { (m[e.id] = m[e.id] || []).push(e); }); return m; }, [investments]);
  const allocRows = (alloc && alloc.institutions) || [];
  const newCount = seen ? items.filter((i) => !seen[i.id]).length : 0;
  const latestAt = items[0] ? `${fmtDate(itemMs(items[0]))} ${items[0].time || ''}` : '';

  // ─── 동작 ────────────────────────────────────────────────
  const go = (k) => {
    setLpBack(null);
    setQuery('');
    if (k === 'korlp' && (screen === 'korlp' || screen !== 'detail')) setLpSel(null);
    if (k === 'gp' && (screen === 'gp' || screen !== 'detail')) setGpSel(null);
    if (k === 'home' && screen === 'home') { setFilter('전체'); if (homeScroll.current) homeScroll.current.scrollTop = 0; }
    setScreen(k);
  };
  const openArticle = (id, fallback) => {
    if (!byId.has(id)) {
      const u = fallback && (fallback.gurl || fallback.url);
      if (u) window.open(u, '_blank', 'noopener');
      return;
    }
    setSelectedId(id);
    setRead((r) => ({ ...r, [id]: true }));
    markSeen([id]);
    if (isDesktop && LIST_SCREENS.includes(screen)) return;         // 데스크톱 목록 화면은 오른쪽 창에 연다
    if (screen !== 'detail') setPrevScreen(screen);
    setScreen('detail');
  };
  const openDeal = (e) => openArticle(e.id, e);
  const openInst = (x) => {
    if (!x || !x.inst) return;
    const isGp = x.role === 'GP' || x.instType === '해외 GP';
    if (isGp) { setGpSel(x.inst); setScreen('gp'); }
    else { setLpBack(null); setLpSel(x.inst); setScreen('korlp'); }
  };
  const openGpKorea = (t) => { setGpkTarget(t || null); setGpSel(null); setGpTab('korea'); setScreen('gp'); };
  const openMove = (t) => { setMoveTarget(t || null); setScreen('move'); };
  const toggleBm = (id, e) => { if (e && e.stopPropagation) e.stopPropagation(); setBm((b) => ({ ...b, [id]: !b[id] })); };
  const onShare = async (it) => {
    if (!it) return;
    if (navigator.share) {
      try { await navigator.share({ title: it.ko, text: it.ko, url: it.url }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    setShareItem(it);
  };
  const applyFilter = (key) => { setFilter(key); setLimit(PAGE); setScreen('home'); if (homeScroll.current) homeScroll.current.scrollTop = 0; };
  const onDead = (id) => { const m = deadIds(); m[id] = 1; store.set('deadIds', m); };
  const openTerm = (id) => setTermSel(id);
  const openLearn = (id) => { setTermSel(null); setLearnFocus(id || null); setScreen('learn'); };

  // ─── 홈 필터 ─────────────────────────────────────────────
  const filterFn = (() => {
    const f = filter;
    if (f === '전체') return () => true;
    if (f === 'GP') return (i) => i.instGroup === 'Global GP' && i.cat !== '인사';
    if (f === '인사') return (i) => i.cat === '인사';
    if (f === '이전') return (i) => i.cat === '이전';
    if (f === '마켓') return (i) => i.cat === '마켓';
    if (f === 'EN') return (i) => i.lang === 'en';
    if (GROUPS.includes(f)) return (i) => i.instGroup === f && i.cat !== '인사';
    if (ASSET[f]) return (i) => i.asset === f;
    if (REGION[f]) return (i) => i.region === f;
    return (i) => i.inst === f;
  })();
  // 목록 안 검색(한글 표기·영문 표기 모두 맞춤)
  const textHit = (qq) => {
    const a = qq.trim().toLowerCase();
    if (!a) return () => true;
    const b = (nm(qq.trim()) || '').toLowerCase();
    return (i) => { const t = `${i.ko} ${nm(i.ko)} ${i.tko || ''} ${i.inst} ${i.source} ${i.assetLabel || ''}`.toLowerCase(); return t.includes(a) || (!!b && b !== a && t.includes(b)); };
  };
  const feedItems = items.filter(filterFn).filter(textHit(homeQuery));
  const isHomeTab = HOME_TABS.some(([k]) => k === filter);
  const filterLabel = ASSET[filter] ? ASSET[filter].label : REGION[filter] ? REGION[filter] : filter === 'EN' ? '영문 기사' : filter === '마켓' ? '시장 동향' : filter;

  const sel = (selectedId && byId.get(selectedId)) || (isDesktop ? feedItems[0] : null) || null;

  // ─── 화면 조각 ───────────────────────────────────────────
  // 투자내역 공통 머리: 검색 + 보기 방식(최신순 / 기관별 / 기관별 표)
  const dealBar = (lbl, ph) => (
    <>
      <SearchField value={dealQuery} onChange={setDealQuery} onClear={() => setDealQuery('')} placeholder={ph} />
      <Opts style={{ margin: '12px 0 2px' }}>
        <Chip active={dealView === 'table'} onClick={() => setDealView('table')}>{lbl}별 표</Chip>
        <Chip active={dealView === 'inst'} onClick={() => setDealView('inst')}>{lbl}별</Chip>
        <Chip active={dealView === 'date'} onClick={() => setDealView('date')}>최신순</Chip>
      </Opts>
    </>
  );
  // 같은 소식은 한 건으로 묶어 보여 준다(북마크 목록은 그대로)
  const feedList = (list, opts = {}) => {
    const out = [];
    let last = null;
    // 묶음의 대표 기사가 다른 날짜일 수 있어 대표 기사 시각으로 다시 정렬한다(같은 날짜 머리글이 두 번 나오지 않게)
    const stories = opts.noGroup ? list.map((lead) => ({ lead, more: [] })) : clusterStories(list).map((c, i) => [c, i]).sort((x, y) => (itemMs(y[0].lead) - itemMs(x[0].lead)) || (x[1] - y[1])).map(([c]) => c);
    const shown = opts.all ? stories : stories.slice(0, limit);
    const counts = {};
    shown.forEach((c) => { const k = dayKeyOf(itemMs(c.lead)); counts[k] = (counts[k] || 0) + 1; });
    shown.forEach(({ lead: item, more }) => {
      const k = dayKeyOf(itemMs(item));
      if (!opts.flat && k !== last) { out.push(<DayHeader key={'d' + k + '-' + out.length} label={dayLabel(itemMs(item))} count={counts[k]} />); last = k; }
      out.push(<FeedItem key={item.id} item={item} more={more} isNew={!!(seen && !seen[item.id])} selected={isDesktop && sel && (sel.id === item.id || more.some((m) => m.id === sel.id))}
        onOpen={() => openArticle(item.id)} onOpenOther={(id) => openArticle(id)} onPress={() => fetchArchiveBody(item)} onBookmark={(e) => toggleBm(item.id, e)} />);
    });
    if (!opts.all && stories.length > shown.length) {
      out.push(<div key="more" onClick={() => setLimit((n) => n + PAGE)} style={{ padding: '14px 16px 22px' }}><span className="k-btn" role="button">기사 {Math.min(PAGE, stories.length - shown.length)}건 더 보기</span></div>);
    }
    return out;
  };

  const pad = isDesktop ? 28 : 16;
  const homeScreen = (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
      <div style={{ flexShrink: 0, paddingTop: isDesktop ? 14 : 4 }}>
        <Tabs grid={5} items={HOME_TABS.map(([k, l]) => [k, l])} value={isHomeTab ? filter : ''} onChange={(k) => { setFilter(k); setLimit(PAGE); if (homeScroll.current) homeScroll.current.scrollTop = 0; }} />
      </div>
      <div ref={homeScroll} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div style={{ padding: `8px ${pad}px 4px` }}>
          <SearchField value={homeQuery} onChange={(v) => { setHomeQuery(v); setLimit(PAGE); }} onClear={() => setHomeQuery('')} placeholder={`${isHomeTab && filter !== '전체' ? (HOME_TABS.find(([k]) => k === filter) || [, ''])[1] + ' ' : ''}기사 안에서 검색`} />
          {homeQuery.trim() && <div style={{ font: F(500, 12.5), color: KB.sub, marginTop: 8 }}>검색 결과 {feedItems.length}건</div>}
        </div>
        {!isHomeTab && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: `6px ${pad}px 4px` }}>
            <span style={{ font: F(700, 16) }}>{filterLabel}</span>
            <span className="k-meta">{feedItems.length}건</span>
            <span style={{ marginLeft: 'auto' }}><Btn kind="text" onClick={() => setFilter('전체')}>전체 기사로</Btn></span>
          </div>
        )}
        {filter === '이전' && <MoveLink data={relocation} onClick={() => openMove()} />}
        {filter === '전체' && !homeQuery.trim() && (
          <div style={{ paddingBottom: 6 }}>
            <BriefDigest market={market} live={liveQuotes} liveAt={liveAt} onOpen={() => setScreen('brief')} />
            <AltDigest alt={altBrief} onOpenArticle={(id, fb) => openArticle(id, fb)} />
          </div>
        )}
        {newCount > 0 && filter === '전체' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `10px ${pad}px 0` }}>
            <Tag tone="yellow">새 기사 {newCount}건</Tag>
            <Btn kind="text" onClick={() => markSeen(items.map((i) => i.id))}>모두 확인</Btn>
          </div>
        )}
        {feedItems.length === 0
          ? (homeQuery.trim() ? <Empty compact title="검색 결과가 없습니다" desc="다른 단어로 검색하거나 상단 검색에서 전체 기사를 찾아보세요." /> : <Empty title={`${filterLabel} 관련 최근 기사가 없습니다`} desc="새 기사가 수집되면 자동으로 표시됩니다." />)
          : feedList(feedItems)}
        <div style={{ padding: `14px ${pad}px 26px`, font: F(400, 12.5, 1.7), color: KB.mute }}>
          <Mt>기사 {items.length.toLocaleString('ko-KR')}건 · 국문·영문 뉴스 검색으로 3시간마다 수집{latestAt ? ` · 최근 ${latestAt}` : ''}</Mt>
        </div>
      </div>
    </div>
  );

  const briefView = (!briefSel || (market && market.dateKey === briefSel)) ? market : (briefCache[briefSel] || null);
  const briefScreen = (
    <BriefScreen b={briefView} market={market} briefIndex={briefIndex} onSelectDate={setBriefSel}
      live={liveQuotes} liveAt={liveAt} liveBusy={liveBusy} onRefreshLive={refreshLive} onPick={openTrend} />
  );

  // Korea LP
  const lpRows = useMemo(() => (roster || []).map((r) => {
    const d = dealsByInst[r.name] || [];
    const al = allocRows.find((x) => x.name === r.name);
    const pr = profiles && profiles[r.name];
    return { name: r.name, group: r.group, arts: (artsByInst[r.name] || []).length, deals: d.length, ov: d.filter((x) => x.overseas).length, aum: al ? al.aum : (pr && pr.aum), curated: !!(pr && pr.curated) };
  }).sort((a, b) => (b.deals * 3 + b.arts) - (a.deals * 3 + a.arts) || a.name.localeCompare(b.name)), [roster, dealsByInst, artsByInst, alloc, profiles]);
  const lpNames = useMemo(() => new Set((roster || []).map((r) => r.name)), [roster]);
  const lpDeals = invItems.filter((e) => e.role === 'LP');
  // 지방이전 — 기관별 최신 상황(insights.relocations) + 관련 기사 전체(분류 '이전')
  const moveNews = items.filter((i) => i.cat === '이전');
  const moves = (insights && insights.relocations) || [];
  const MOVE_TONE = { '이전 확정': 'dark', '이전 추진': 'yellow' };
  const lpScreen = (() => {
    if (lpSel) {
      const r = (roster || []).find((x) => x.name === lpSel);
      const al = allocRows.find((x) => x.name === lpSel);
      const ins = insights || {};
      return (
        <LpProfile name={lpSel} group={(r && r.group) || (al && al.group) || '국내 LP'} profile={profiles && profiles[lpSel]}
          alloc={al ? { ...al, asOf: al.asOf || (al.verified && al.source) || (alloc && alloc.asOf) || '' } : null}
          cio={(ins.cios || []).find((c) => c.inst === lpSel)} execs={(ins.execs || []).filter((e) => e.inst === lpSel)}
          aumNews={(ins.aums || []).find((x) => x.inst === lpSel)} move={(ins.relocations || []).find((x) => x.inst === lpSel)}
          returns={(ins.assetReturns || []).filter((x) => x.inst === lpSel)}
          articles={artsByInst[lpSel] || []} deals={dealsByInst[lpSel] || []}
          invUpdatedAt={investments && investments.updatedAt} insUpdatedAt={ins.updatedAt}
          onBack={() => { setLpSel(null); if (lpBack) { setScreen(lpBack); setLpBack(null); } }} onOpenArticle={openArticle} onOpenDeal={openDeal} onOpenInst={openInst} />
      );
    }
    const ql = lpQuery.trim();
    const rows = lpRows.filter((r) => (lpGroup === '전체' || r.group === lpGroup) && (!ql || r.name.includes(ql)));
    return (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
        <TopBar big title="Korea LP" sub={`국내 기관 ${(roster || []).length}곳 · 기준 정보 ${profilesAt || '-'} 확인`} />
        <Tabs items={[['inst', '기관', (roster || []).length], ['deals', '투자내역', lpDeals.length], ['alloc', '배분·인사'], ['move', '지방이전', moveNews.length]]} value={lpTab} onChange={setLpTab} />
        <Page flush={lpTab === 'alloc' || lpTab === 'move'}>
            {lpTab === 'inst' && (
              <>
                <SearchField value={lpQuery} onChange={setLpQuery} onClear={() => setLpQuery('')} placeholder="기관명 검색" />
                <Opts style={{ margin: '12px 0 4px' }}>
                  {['전체', ...GROUPS].map((g) => <Chip key={g} active={lpGroup === g} onClick={() => setLpGroup(g)} count={g === '전체' ? lpRows.length : lpRows.filter((r) => r.group === g).length}>{g}</Chip>)}
                </Opts>
                {!roster ? <Empty compact title="기관 목록을 불러오는 중입니다" /> : rows.length === 0 ? <Empty compact title="찾는 기관이 없습니다" /> : <TwoCol>{rows.map((r, i) => (
                  <ListRow key={r.name} first={i < (isDesktop ? 2 : 1)} onClick={() => setLpSel(r.name)}>
                    <div style={{ font: F(600, 15.5), color: KB.ink }}>{r.name}</div>
                    <div style={{ font: F(400, 13), color: KB.mute, marginTop: 3 }}>
                      <Mt>{[r.group, r.curated ? '검증 프로필' : '', r.aum ? `AUM ${fmtJo(r.aum)}` : '', r.arts ? `기사 ${r.arts}` : '', r.deals ? `투자내역 ${r.deals}${r.ov ? `(해외 ${r.ov})` : ''}` : ''].filter(Boolean).join(' · ')}</Mt>
                    </div>
                  </ListRow>
                ))}</TwoCol>}
              </>
            )}
            {lpTab === 'deals' && (
              <>
                {dealBar('기관', '기관·상대방·거래 검색 (예: 국민연금, 인수)')}
                <DealList events={lpDeals} query={dealQuery} onOpen={openDeal} onInst={openInst} showInst grouped={dealView} limit={dealView === 'date' ? 40 : null}
                  emptyTitle="아직 수집된 국내 LP 투자내역이 없습니다" emptyDesc="기관의 출자·인수·위탁운용사 선정 기사가 나오면 자동으로 쌓입니다." />
              </>
            )}
            {lpTab === 'alloc' && <AllocView alloc={alloc} insights={insights} onOpenLp={(n) => setLpSel(n)} />}
            {lpTab === 'move' && (
              <>
                <MoveLink flush data={relocation} onClick={() => openMove()} />
                <Section title="기관별 현황" sub="기관마다 가장 최근 기사 기준">
                  {moves.length ? <TwoCol>{(moveAll ? moves : moves.slice(0, 6)).map((m, i) => (
                    <ListRow key={m.inst + i} first={i === 0} onClick={() => setLpSel(m.inst)}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
                        <span style={{ font: F(700, 14.5), color: KB.ink, whiteSpace: 'nowrap' }}>{m.inst}</span>
                        <Tag tone={MOVE_TONE[m.stage] || 'outline'}>{m.stage}</Tag>
                        <span className="k-meta" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>{m.date}</span>
                      </div>
                      <div style={{ font: F(400, 13.5, 1.5), color: KB.sub, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nm(m.title)}</div>
                    </ListRow>
                  ))}</TwoCol> : <Empty compact title="수집된 지방이전 이슈가 없습니다" />}
                  {moves.length > 6 && <Btn kind="text" onClick={() => setMoveAll((v) => !v)} style={{ marginTop: 8 }}>{moveAll ? '접기' : `기관 ${moves.length - 6}곳 더 보기`}</Btn>}
                </Section>
                <Section title="관련 기사" sub={`${moveNews.length}건 · 최신순`} pad={false}>
                  {moveNews.length ? <div style={{ margin: isDesktop ? '0 -28px' : 0 }}>{feedList(moveNews, { all: true, flat: isDesktop })}</div> : <Empty compact title="최근 수집된 지방이전 기사가 없습니다" />}
                </Section>
              </>
            )}
        </Page>
      </div>
    );
  })();

  // Global GP
  const gpNames = gpProfiles ? Object.keys(gpProfiles) : [];
  // AUM(달러 환산, 십억 달러) 큰 순 — 프로필 AUM 이 없으면 기사 기준 AUM
  const aumB = (txt) => {
    const t = String(txt || '').replace(/,/g, '');
    // "전체 $15.5T · 사모시장 $336B" 처럼 대체투자 AUM 이 따로 있으면 그것으로 줄 세운다(대체투자 운용사 목록이므로)
    const m = t.match(/(?:대체|사모시장)\s*~?\s*([$€£])?\s*([\d.]+)\s*([TtBbMm])/) || t.match(/(A\$|CHF|[$€£])?\s*([\d.]+)\s*([TtBbMm])/);
    if (!m) return null;
    const v = parseFloat(m[2]) * ({ t: 1000, b: 1, m: 0.001 }[m[3].toLowerCase()]);
    return v * ({ '€': 1.15, '£': 1.3, 'A$': 0.66, CHF: 1.2 }[m[1]] || 1);
  };
  const gpRows = useMemo(() => gpNames.map((n) => {
    const d = dealsByInst[n] || [];
    const p = gpProfiles[n] || {};
    const news = ((insights && insights.aums) || []).find((x) => x.inst === n);
    const aum = aumB(p.aum) != null ? aumB(p.aum) : (news ? aumB(news.display) : null);
    // 대체투자 AUM 을 알 수 없는 종합운용사(전체 AUM 만 공개: PIMCO·PGIM 등)는 대체 전업사 뒤에 둔다
    const grp = aum == null ? 2 : (/전체/.test(p.aum || '') && !/대체|사모시장/.test(p.aum || '') ? 1 : 0);
    return { name: n, p, aum, grp, arts: (artsByInst[n] || []).length, deals: d.length };
  }).sort((a, b) => a.grp - b.grp || (b.aum || 0) - (a.aum || 0) || b.arts - a.arts), [gpProfiles, dealsByInst, artsByInst, insights]);
  const gpDeals = invItems.filter((e) => e.role === 'GP');
  const gpScreen = (() => {
    if (gpSel) {
      const ins = insights || {};
      const lpLinks = invItems.filter((e) => (e.role === 'LP' && e.counterpart === gpSel) || (e.role === 'GP' && e.inst === gpSel && e.counterpart));
      return (
        <GpProfile name={gpSel} profile={gpProfiles && gpProfiles[gpSel]} articles={artsByInst[gpSel] || []} deals={dealsByInst[gpSel] || []}
          lpLinks={lpLinks} frEvents={((fundraising && fundraising.items) || []).filter((f) => f.gp === gpSel)}
          aumNews={(ins.aums || []).find((x) => x.inst === gpSel)} invUpdatedAt={investments && investments.updatedAt}
          brief={gpBriefs && gpBriefs.gps && gpBriefs.gps[gpSel]} briefRefs={gpBriefs && gpBriefs.refs} korea={Gpk.of(gpKorea, gpSel) ? gpKorea : null} onKorea={() => openGpKorea()}
          onBack={() => setGpSel(null)} onOpenArticle={openArticle} onOpenDeal={openDeal} onOpenInst={openInst} />
      );
    }
    const ql = gpQuery.trim().toLowerCase();
    const rows = gpRows.filter((r) => !ql || r.name.toLowerCase().includes(ql));
    const frItems = (fundraising && fundraising.items) || [];
    return (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
        <TopBar big title="Global GP" sub={`해외 운용사 ${gpNames.length}곳 · 대체투자 AUM 순 · ${gpProfilesAt || '-'} 확인`} />
        <Tabs items={[['list', '운용사', gpNames.length], ['deals', '딜', gpDeals.length], ['korea', '한국 오피스', gpKorea ? gpKorea.firms.length : null]]} value={gpTab === 'fr' ? 'list' : gpTab} onChange={setGpTab} />
        <Page>
            {gpTab === 'korea' && (gpKorea
              ? <GpKorea data={gpKorea} target={gpkTarget} onTargetDone={() => setGpkTarget(null)} gpNames={gpNames} onGp={setGpSel} />
              : <Empty compact title="한국 오피스 자료를 불러오는 중입니다" />)}
            {gpTab === 'list' && (
              <>
                <SearchField value={gpQuery} onChange={setGpQuery} onClear={() => setGpQuery('')} placeholder="운용사 검색 (예: Blackstone, KKR)" />
                {!gpProfiles ? <Empty compact title="운용사 목록을 불러오는 중입니다" /> : <TwoCol>{rows.map((r, i) => (
                  <ListRow key={r.name} first={i < (isDesktop ? 2 : 1)} onClick={() => setGpSel(r.name)}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span style={{ font: F(500, 13), color: KB.mute, width: 24 }}>{r.aum != null ? gpRows.indexOf(r) + 1 : '–'}</span>
                      <span style={{ font: F(600, 15.5), color: KB.ink, flex: 1, minWidth: 0 }}>{r.name}</span>
                      <span style={{ font: F(700, 14), color: KB.ink }}>{r.p.aum || '–'}</span>
                    </div>
                    <div style={{ font: F(400, 13), color: KB.mute, marginTop: 3, paddingLeft: 32 }}>
                      <Mt>{[(r.p.strengths || []).slice(0, 3).map((s) => (s.k && ASSET[s.k] ? ASSET[s.k].label : s.label)).filter(Boolean).join('·'), r.arts ? `기사 ${r.arts}` : '', r.deals ? `딜 ${r.deals}` : ''].filter(Boolean).join(' · ')}</Mt>
                    </div>
                  </ListRow>
                ))}</TwoCol>}
              </>
            )}
            {gpTab === 'deals' && (
              <>
                {dealBar('운용사', '운용사·자산·거래 검색 (예: Blackstone, 매각)')}
                <DealList events={gpDeals} query={dealQuery} onOpen={openDeal} onInst={openInst} showInst grouped={dealView} limit={dealView === 'date' ? 40 : null} />
              </>
            )}
            {gpTab === 'fr' && (
              frItems.length === 0 ? <Empty compact title="수집된 모집·클로징 소식이 없습니다" /> : (
                <>
                  {frItems.map((f, i) => (
                    <div key={f.id + i} onClick={() => openArticle(f.id, f)} style={{ padding: '14px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none', cursor: 'pointer' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Tag tone={/파이널|클로즈/.test(f.stage) ? 'yellow' : 'outline'}>{f.stage}</Tag>
                        {f.gp && <span style={{ font: F(700, 14), color: KB.ink }}>{f.gp}</span>}
                        {f.size && <span style={{ font: F(700, 14), color: KB.ink }}>{f.size}</span>}
                        <span style={{ marginLeft: 'auto', font: F(500, 12), color: KB.mute }}>{f.date}</span>
                      </div>
                      <div style={{ font: F(500, 14.5, 1.5), color: KB.ink2, marginTop: 6 }}>{nm(f.title)}</div>
                      <div style={{ font: F(500, 12), color: KB.mute, marginTop: 4 }}>{f.source}</div>
                    </div>
                  ))}
                  <div style={{ font: F(400, 12, 1.7), color: KB.mute, marginTop: 14 }}>모집 단계·규모는 기사 표현을 그대로 옮긴 것이며 3시간마다 갱신됩니다.</div>
                </>
              )
            )}
        </Page>
      </div>
    );
  })();

  // 투자내역(전체)
  const dealsScreen = (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
      <TopBar big title="투자내역" sub={`국내 LP·해외 GP의 출자·인수·매각 ${invItems.length}건${investments ? ` · ${investments.updatedAt} 갱신` : ''}`} />
      <Tabs items={[['all', '전체', invItems.length], ['LP', '국내 LP', lpDeals.length], ['GP', '해외 GP', gpDeals.length]]} value={dealRole} onChange={setDealRole} />
      <Page>
          {dealBar(dealRole === 'GP' ? '운용사' : dealRole === 'LP' ? '기관' : '운용사·기관', '기관·운용사·거래 검색 (예: KKR, 출자, 국민연금)')}
          <DealList key={dealRole} query={dealQuery} events={dealRole === 'all' ? invItems : invItems.filter((e) => e.role === dealRole)} onOpen={openDeal} onInst={openInst} showInst grouped={dealView} limit={dealView === 'date' ? 50 : null} />
          <div style={{ font: F(400, 12, 1.7), color: KB.mute, marginTop: 18, paddingTop: 14, borderTop: `1px solid ${KB.line}` }}>
            기사 제목에 출자·인수·매각·펀드 결성 같은 행위가 명시된 경우에만 기록합니다. 금액은 기사 표기 그대로이며, 검토·협상 단계는 ‘추진·검토’로 따로 표시합니다. 같은 딜을 여러 매체가 보도하면 한 건으로 묶습니다.
          </div>
      </Page>
    </div>
  );

  // 전체 메뉴
  const groupCount = (g) => items.filter((i) => i.instGroup === g && i.cat !== '인사').length;
  const menuScreen = (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
      <Page flush>
        <div style={{ padding: '4px 16px 0' }}>
          {[['briefcase', '투자내역', invItems.length, () => setScreen('deals')], ['pin', '지방이전', relocation && relocation.total, () => openMove()],
            ['book', '용어·개념', GLOSSARY.length, () => openLearn()], ['bookmark', '북마크', Object.values(bm).filter(Boolean).length, () => setScreen('bookmarks')],
            ['user', '인사 동향', null, () => applyFilter('인사')], ['external', '영문 기사', null, () => applyFilter('EN')]].map(([ic, label, note, fn], i) => (
            <div key={label} onClick={fn} className="k-hit" style={{ display: 'flex', alignItems: 'center', gap: 14, height: 52, borderTop: i ? `1px solid ${KB.line}` : 'none' }}>
              <Ico n={ic} size={21} color={KB.mute} /><span style={{ font: F(500, 15.5) }}>{label}</span>{note != null && <span className="k-meta" style={{ marginLeft: 'auto' }}>{note}</span>}
            </div>
          ))}
        </div>
        <Section title="유형별 기사">
          <Opts>
            {GROUPS.map((g) => <Chip key={g} onClick={() => applyFilter(g)} count={groupCount(g)}>{g}</Chip>)}
            <Chip onClick={() => applyFilter('GP')} count={items.filter((i) => i.instGroup === 'Global GP' && i.cat !== '인사').length}>Global GP</Chip>
            <Chip onClick={() => applyFilter('마켓')} count={items.filter((i) => i.cat === '마켓').length}>시장 동향</Chip>
          </Opts>
        </Section>
        <Section title="자산군별 기사">
          <Opts>{Object.keys(ASSET).map((k) => <Chip key={k} onClick={() => applyFilter(k)} count={items.filter((i) => i.asset === k).length}>{ASSET[k].label}</Chip>)}</Opts>
        </Section>
        <Section title="지역별 기사">
          <Opts>{Object.keys(REGION).map((k) => <Chip key={k} onClick={() => applyFilter(k)} count={items.filter((i) => i.region === k).length}>{REGION[k]}</Chip>)}</Opts>
        </Section>
        <Section title="운용사별 기사">
          <Opts>{gpRows.filter((r) => r.arts > 0).slice().sort((a, b) => b.arts - a.arts).slice(0, 24).map((r) => <Chip key={r.name} onClick={() => applyFilter(r.name)} count={r.arts}>{r.name}</Chip>)}</Opts>
        </Section>
        <Section title="데이터 안내">
          {[
            ['기사', `국문·영문 뉴스 검색 결과를 3시간마다 수집합니다. 현재 ${items.length.toLocaleString('ko-KR')}건${latestAt ? `, 최근 ${latestAt}` : ''}.`],
            ['기사 전문', '수집할 때 원문에서 본문을 추출해 두고, 광고·관련기사·기자 정보 등은 제외합니다. 유료·차단 매체는 앞부분만 제공됩니다.'],
            ['투자내역·인사·AUM', '기사 제목과 본문에서 자동으로 뽑아 누적하며, 모든 항목은 근거 기사로 연결됩니다.'],
            ['기관 기준 정보', `운용자산·대체투자 비중·기관장을 공시와 보도로 매주 월요일 확인하며, 수치마다 기준 시점을 적습니다. 최근 확인 국내 LP ${profilesAt || '-'}, 해외 GP ${gpProfilesAt || '-'}.`],
            ['데일리 시황', '매일 08:00(KST)에 전일 시장을 정리합니다. 지표는 누르면 5년 추이를 볼 수 있습니다.'],
          ].map(([k, v], i) => (
            <div key={k} style={{ padding: '12px 0', borderTop: i ? `1px solid ${KB.line2}` : 'none' }}>
              <div style={{ font: F(600, 14), color: KB.ink }}>{k}</div>
              <div style={{ font: F(400, 13, 1.65), color: KB.sub, marginTop: 3 }}>{v}</div>
            </div>
          ))}
        </Section>
      </Page>
    </div>
  );

  // 검색 — 기사·기관·용어를 한 번에
  const q = query.trim().toLowerCase();
  const qn = (nm(query.trim()) || '').toLowerCase();       // '블랙스톤'으로 찾아도 Blackstone 기사가 나오게
  const hitQ = (s) => { const t = String(s || '').toLowerCase(); return t.includes(q) || (qn !== q && t.includes(qn)); };
  const searchScreen = (() => {
    const arts = q ? items.filter((i) => hitQ(`${i.ko} ${i.tko || ''} ${i.inst} ${i.source} ${i.assetLabel}`)) : [];
    const insts = q ? [
      ...(roster || []).filter((r) => r.name.toLowerCase().includes(q)).map((r) => ({ inst: r.name, role: 'LP', sub: r.group })),
      ...gpNames.filter((n) => hitQ(n)).map((n) => ({ inst: n, role: 'GP', sub: 'Global GP' })),
    ].slice(0, 8) : [];
    const terms = q ? GLOSSARY.filter((g) => `${g.term} ${g.en}`.toLowerCase().includes(q) || g.aliases.test(query.trim())).slice(0, 6) : [];
    const relo = q && relocation ? Relo.find(relocation, query) : [];
    const gpk = q && gpKorea ? Gpk.find(gpKorea, query).flatMap((x) => x.p.map((p) => ({ f: x.f, p }))) : [];
    const recent = items.filter((i) => read[i.id]).slice(0, 5);
    return (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
        {!isDesktop && (
          <div style={{ flexShrink: 0, padding: '0 16px 4px 6px' }}>
            <div style={{ height: 'env(safe-area-inset-top)' }}></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingTop: 6 }}>
              <IconBtn n="back" label="뒤로" onClick={() => setScreen('home')} />
              <div style={{ flex: 1 }}><SearchField value={query} onChange={setQuery} onClear={() => setQuery('')} autoFocus placeholder="기사·기관·인물·용어 검색" /></div>
            </div>
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {!q ? (
            <div style={{ padding: `18px ${pad}px` }}>
              <div className="k-sh" style={{ marginBottom: 8 }}><h3>추천 검색어</h3></div>
              <Opts>
                {['국민연금', '교직원공제회', 'Blackstone', 'KKR', '사모대출', '세컨더리', '데이터센터', '항공기'].map((t) => <Chip key={t} onClick={() => setQuery(t)}>{t}</Chip>)}
              </Opts>
              {recent.length > 0 && (
                <>
                  <div className="k-sh" style={{ marginTop: 28 }}><h3>최근 본 기사</h3></div>
                  {recent.map((a, i) => <MiniArticle key={a.id} a={a} first={i === 0} onOpen={openArticle} />)}
                </>
              )}
            </div>
          ) : (
            <>
              {insts.length > 0 && (
                <div style={{ padding: `14px ${pad}px 4px` }}>
                  <div className="k-sh"><h3>기관</h3><small>{insts.length}곳</small></div>
                  {insts.map((x, i) => (
                    <ListRow key={x.inst} first={i === 0} onClick={() => openInst(x)} pad="12px 0">
                      <span style={{ font: F(600, 15), color: KB.ink }}>{x.inst}</span>
                      <span style={{ font: F(500, 12.5), color: KB.mute, marginLeft: 8 }}>{x.sub}</span>
                    </ListRow>
                  ))}
                </div>
              )}
              {gpk.length > 0 && (
                <div style={{ padding: `14px ${pad}px 4px` }}>
                  <div className="k-sh">
                    <h3>GP 한국 오피스</h3><small>{gpk.length}명</small>
                    <span className="r"><More onClick={() => openGpKorea({ q: query.trim() })}>위계도에서 보기</More></span>
                  </div>
                  {gpk.slice(0, 5).map(({ f, p }, i) => (
                    <ListRow key={f.n + p.n} first={i === 0} onClick={() => openGpKorea({ firm: f.n })} pad="12px 0">
                      <span style={{ font: F(600, 15), color: KB.ink }}>{p.n}</span>
                      <span style={{ font: F(500, 12.5), color: KB.mute, marginLeft: 8 }}><Mt>{[f.n, p.u, p.gone ? `전 ${p.t} · ${p.k}` : p.t].filter(Boolean).join(' · ')}</Mt></span>
                    </ListRow>
                  ))}
                </div>
              )}
              {(relo.length > 0 || (relocation && /지방\s*이전|이전\s*기관|공공기관/.test(query))) && (
                <div style={{ padding: `14px ${pad}px 4px` }}>
                  <div className="k-sh">
                    <h3>지방이전</h3>{relo.length > 0 && <small>{relo.length}곳</small>}
                    <span className="r"><More onClick={() => openMove(relo.length ? { q: query.trim() } : null)}>지도에서 보기</More></span>
                  </div>
                  {relo.slice(0, 5).map((x, i) => (
                    <ListRow key={x.id} first={i === 0} onClick={() => openMove({ name: x.n })} pad="12px 0">
                      <span style={{ font: F(600, 15), color: KB.ink }}>{x.n}</span>
                      <span style={{ font: F(500, 12.5), color: KB.mute, marginLeft: 8 }}>{reloTo(x)}</span>
                    </ListRow>
                  ))}
                </div>
              )}
              {terms.length > 0 && (
                <div style={{ padding: `14px ${pad}px 6px` }}>
                  <div className="k-sh" style={{ marginBottom: 6 }}><h3>용어</h3></div>
                  <Opts>{terms.map((g) => <Chip key={g.id} onClick={() => openTerm(g.id)}>{g.term}</Chip>)}</Opts>
                </div>
              )}
              <div style={{ padding: `14px ${pad}px 0` }}><div className="k-sh" style={{ margin: 0 }}><h3>기사</h3><small>{arts.length}건</small></div></div>
              {arts.length ? feedList(arts, { flat: true, all: arts.length <= 200 }) : <Empty compact title="검색 결과가 없습니다" />}
            </>
          )}
        </div>
      </div>
    );
  })();

  const bmAll = items.filter((i) => bm[i.id]);
  const bmItems = bmAll.filter(textHit(bmQuery));
  const bookmarksScreen = (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: KB.bg }}>
      <TopBar big title="북마크" sub={`저장한 기사 ${bmAll.length}건`} />
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {bmAll.length > 0 && <div style={{ padding: `4px ${pad}px 4px` }}><SearchField value={bmQuery} onChange={setBmQuery} onClear={() => setBmQuery('')} placeholder="저장한 기사에서 검색" /></div>}
        {bmItems.length ? feedList(bmItems, { flat: true, all: true, noGroup: true })
          : bmAll.length ? <Empty compact title="검색 결과가 없습니다" />
          : <Empty title="저장한 기사가 없습니다" desc="기사 목록의 북마크 아이콘을 눌러 나중에 볼 기사를 저장하세요." />}
      </div>
    </div>
  );

  const detail = (full) => sel && (
    <ArticleDetail sel={sel} bookmarked={!!bm[sel.id]} onToggleBm={() => toggleBm(sel.id)} onShare={() => onShare(sel)}
      onBack={() => setScreen(prevScreen)} showBack={full} deals={dealsByArticle[sel.id] || []}
      onOpenDeal={openDeal} onOpenInst={(x) => openInst({ inst: x.inst, role: x.role, instType: x.instType })} onOpenTerm={openTerm} onDead={onDead} />
  );

  const screens = {
    home: homeScreen, brief: briefScreen, korlp: lpScreen, gp: gpScreen, menu: menuScreen,
    search: searchScreen, bookmarks: bookmarksScreen, deals: dealsScreen,
    fund: <FundraisingView data={fundraising} onOpen={openArticle} onGp={(g) => openInst({ inst: g, role: 'GP' })} />,
    learn: <LearnScreen focus={learnFocus} onFocusDone={() => setLearnFocus(null)} />,
    weekly: <WeeklyScreen onOpen={openArticle} />,
    move: <MoveScreen data={relocation} news={moveNews} lpNames={lpNames} target={moveTarget} onTargetDone={() => setMoveTarget(null)}
      onLp={(n) => { setLpSel(n); setLpBack('move'); setScreen('korlp'); }} onOpen={openArticle} onAllNews={() => applyFilter('이전')} />,
  };
  const navActive = screen === 'detail' ? prevScreen : screen;
  const bottomActive = ['home', 'brief', 'weekly', 'fund', 'korlp', 'gp'].includes(navActive) ? navActive : 'menu';
  const master = isDesktop && LIST_SCREENS.includes(screen);
  const inside = screen === 'detail' || screen === 'search' || (screen === 'korlp' && lpSel) || (screen === 'gp' && gpSel);   // '뒤로'가 있는 안쪽 화면
  const bar = (
    <AppBar desktop={isDesktop} query={query} onQuery={(v) => { setQuery(v); if (screen !== 'search') setScreen('search'); }} onSearch={() => setScreen('search')} onRefresh={() => syncAll(true)} updated={latestAt} />
  );

  return (
    <UICtx.Provider value={{ desktop: isDesktop }}>
      <div className="app-frame" style={isDesktop ? { flexDirection: 'row' } : {}}>
        {isDesktop && <Sidebar active={navActive} onGo={go} badge={newCount} onRefresh={() => syncAll(true)} />}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {(isDesktop || !inside) && bar}
          <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex' }}>
            {master && <div className="k-pane" style={{ width: 'clamp(380px, 28vw, 480px)', flexShrink: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{screens[screen]}</div>}
            <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              {screen === 'detail' ? detail(true) : master ? (detail(false) || <ArticleDetail sel={null} />) : (screens[screen] || homeScreen)}
            </div>
          </div>
          {!isDesktop && screen !== 'detail' && <BottomNav active={bottomActive} onGo={go} badge={newCount} />}
        </div>

        {trendSel && <TrendModal series={histSeries && histSeries[trendSel.symbol]} name={trendSel.name} unit={trendSel.unit} onClose={() => setTrendSel(null)} />}
        <TermSheet id={termSel} onClose={() => setTermSel(null)} onOpenTerm={openTerm} onLearn={() => openLearn(termSel)} />
        <ShareSheet open={!!shareItem} item={shareItem} onClose={() => setShareItem(null)} onCopied={() => { setShareItem(null); flash('기사 링크를 복사했습니다'); }} />
        {toast && (
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: isDesktop ? 32 : 82, background: KB.ink, color: KB.bg, font: F(500, 13.5), padding: '10px 16px', zIndex: 60, whiteSpace: 'nowrap' }}>{toast}</div>
        )}
      </div>
    </UICtx.Provider>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
