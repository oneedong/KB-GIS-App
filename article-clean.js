/*
 * KB GIS — 기사 본문 정제 (수집기·앱 공용)
 *
 * 뉴스 페이지에서 떼어 낸 문단 목록에서 기사와 무관한 텍스트를 걷어낸다.
 *   - 광고·구독 유도·공유 버튼 문구
 *   - 관련기사·많이 본 뉴스 등 추천 위젯 (이런 표지가 나오면 그 뒤는 통째로 버림)
 *   - 기자 바이라인·이메일·사진 설명·저작권/등록정보 꼬리
 *   - 포털 TTS 안내·언어 선택 목록·메뉴 뭉치·다른 기사 헤드라인 나열
 *   - 영문 매체 꼬리(Reporting by… / Sign up… 등)
 *   - 같은 페이지에 이어 붙은 '다른 기사' 전문(무한 스크롤·속보 위젯) — cutForeign
 *
 * 브라우저에서는 <script> 로 불러 window.ArticleClean 으로, 수집기(Node)에서는
 * require() 로 같은 코드를 쓴다 — 거르는 기준이 두 곳에서 어긋나지 않게 하기 위함.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArticleClean = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── 여기서부터 끝까지 버린다: 본문 뒤에 붙는 위젯·꼬리의 시작 표지 ──
  const END_MARKERS = [
    /^(?:[■□▶▷☞※\-·\s]*)(?:관련\s*기사|관련뉴스|관련 뉴스|추천\s*기사|많이\s*본\s*(?:뉴스|기사)|인기\s*기사|함께\s*(?:본|보면\s*좋은)\s*기사|핫\s*클릭|이\s*시각\s*(?:주요|인기|추천)|화제의\s*뉴스|오늘의\s*주요\s*뉴스|최신\s*기사|주요\s*뉴스)\s*[:>]?\s*$/,
    /^(?:Related(?:\s+(?:articles|stories|coverage|news))?|Read more|More from|Most read|Popular|Trending|Recommended|You may also like|Also read|See also)\s*:?\s*$/i,
    /^(?:ⓒ|©)/,
    /(?:저작권자|Copyright)\s*[ⓒ©(]/i,
    // 보도자료 꼬리: "About Blackstone", "Forward-Looking Statements", "Media Contact" 이후는 회사 소개·연락처
    /^(?:About\s+[A-Z][\w&.,'’ ()-]{1,60}|Forward[- ]Looking Statements?|Cautionary (?:Note|Statement)[\w ]{0,40}|(?:Media|Press|Investor)\s+(?:Contacts?|Relations|Inquiries)|Contacts?|Disclaimer\b.*|More news and analyses on .*)\s*:?\s*$/i,
    // 본문이 끝난 뒤의 약관·위험 고지·쿠키 안내·댓글창·후원 안내 — 이 뒤로는 기사가 이어지지 않는다
    /^By accepting, you agree to our updated Terms of Service/i,
    /^(?:리스크\s*고지|Risk Disclosure)\s*:/i,
    /^This disclaimer \("Disclaimer"\) is applicable to the entire Site/i,
    /^(?:By using this site, you agree with our use of cookies|When you visit (?:our|any) website, (?:we|it may) store)/i,
    /^(?:No comments yet\b|Be the first to (?:share your thoughts|comment)|You must be logged in to post a comment|Your voice matters\. Discussions are moderated)/i,
    /^["“]?본지에\s*게재된\s*외부\s*기고\s*및\s*칼럼은/,
    /^.{0,8}(?:이\s*)?기사는?\s*어떠셨나요\s*\??\s*$/,
    /이\s*포스트는\s*네이버\s*블로그에서\s*작성된\s*게시글입니다/,
  ];

  // ── 단락 단위로 버리는 패턴 ──
  const DROP = [
    // 저작권·재배포·AI 학습 금지 고지
    /무단\s*(?:전재|복제|배포|사용)|재배포\s*금지|AI\s*학습.*(?:금지|이용)|all rights reserved/i,
    // 신문사 등록정보·발행인 꼬리
    /(?:등록번호|사업자등록번호|등록일자|발행일자|발행인|편집인|청소년\s*보호\s*책임자|고충처리인|대표전화)\s*[:：]/,
    // 포털 TTS·글자크기 안내
    /음성으로\s*듣기|음성\s*재생|본문\s*듣기|글자\s*크기\s*(?:설정|조절)|글씨\s*크기|텍스트\s*음성\s*변환|데이터\s*요금이\s*발생/,
    // 공유·스크랩·댓글 UI 문구
    /^(?:공유하기|스크랩|인쇄|좋아요|댓글|기사\s*저장|URL\s*복사|페이스북|트위터|카카오(?:톡|스토리)?|네이버\s*블로그)(?:\s*[\/·|]\s*\S+)*\s*$/,
    // 영문 매체 꼬리
    /^(?:Reporting by|Editing by|Additional reporting|Writing by|Compiled by|Our Standards|Sign up|Subscribe|Get the latest|Register (?:now|for)|Click here|For more (?:news|information)|This article (?:was|first)|Want to read more|Thomson Reuters|Bloomberg L\.P\.)/i,
    // 광고 표기만 있는 단락
    /^(?:AD|광고|Advertisement|ADVERTISEMENT|Sponsored(?: content)?|스폰서)\s*$/i,
    // 포털·언론사 안내문 (자동요약 안내, 윤리강령, 언론사 이동, 검색 선호 출처, 투자 책임 고지, 댓글 정책, 알림 설정)
    /자동\s*요약한\s*결과|요약\s*보기\s*자동\s*요약|윤리\s*강령|독자\s*편집\s*위원회|정정[‧·ㆍ]?\s*반론\s*보도|해당\s*언론사로\s*이동|에서\s*직접\s*확인하세요|선호\s*출처로?\s*추가|기사를\s*더\s*자주\s*볼\s*수|투자\s*판단의\s*참고용|투자\s*손실에\s*대한\s*책임|건전한\s*토론\s*문화|댓글은\s*표시가\s*제한|알림\s*설정하고|엄선한\s*주요\s*뉴스|글자\s*크기로\s*변경|파란\s*원을\s*좌우로/,
    // 영문 매체 안내문
    /preferred source on Google|MarketBeat|narrative science|instant news alert|translated from its original|^Like this article\?|editorial guidelines|ethics policy|reset your password|username or email|Already have an account|^(?:Log ?In|Sign ?In|Sign ?Up)\b.{0,30}$|^Powered by\b.{0,60}$/i,
    // 포털 AI 요약·추천 안내, 증권 정보 사이트의 투자 고지·가입 유도 문구
    /맥락을\s*이해하기\s*위해서는|본문\s*보기를\s*권장|기사를\s*질문\S{0,3}\s*응답\s*구조로|이\s*기사를\s*추천합니다|Simply\s*Wall\s*St.{0,12}(?:이\s*기사는|is general in nature)|arrow_(?:downward|upward|forward|back)|BigGo Finance|for reference only and (?:do|does) not constitute|Not investment advice|Past performance is no guarantee|(?:Seeking Alpha's|Analyst[’']s)\s*Disclosure|^Disclosure:\s*This article was edited|information released\.\s*What[’']s the impact|^Read our updated .{0,40}analysis|Join [\d,]+\+?\s*readers|verification email will be sent|you need to subscribe to read this article|become a Premium Subscriber|Premium subscribers receive|Registered users get \d+ free articles|See here for more information on licences/i,
    // 페이지 코드가 본문에 섞여 들어온 조각 (onclick 스크립트·CSS 유틸리티 클래스)
    /this\.(?:removeAttribute|setAttribute)\(|class=["'][\w\s:-]{6,}["']|\[&>[\w:>\[\]-]+\]|=>\s*\{|function\s*\(\)\s*\{/,
    // 증권 정보 사이트의 유료 서비스 광고(기사 뒤·중간에 끼움)
    /^본 콘텐츠는 투자 결과에 대한 법적 책임의 근거로 사용될 수 없습니다\.?$/,   // 뉴스핌 AI 요약 면책 문구
    /InvestingPro(?:의\s*적정가치|는\s*기관급)|ProPicks\s*AI|WarrenAI|AI\s*기반으로\s*\*{0,2}선정된\s*종목|적정가치\s*추정치를\s*살펴보는\s*것입니다|^대부분의\s*트레이더는\s*차트를\s*읽을\s*수|^Get a plan for [A-Z.]{1,8} before you enter|^Ask twice, get the same plan|^Set the suggested alerts and you[’']ll know/,
    // 쿠키 설정 안내
    /^These cookies (?:are necessary|enable|allow us|may be set)\b|^Under the California Consumer Privacy Act, you have the right/i,
    // 통신사 페이지의 AI 요약 위젯 문구
    /^분석\s*중\.{2,}$|^!?\s*AI가\s*자동\s*생성한\s*요약|^결과물\s*출력을\s*준비하고\s*있어요/,
    // 이전 글·다음 글 이동 줄, 본문 사이에 끼운 다른 기사 카드("Markets ##### Character.AI Wins …")
    /^Previous Post\s*#{2,4}\s/i, /^[A-Z][A-Za-z &]{2,30} #{3,6} \S/,
    // 매체별 고정 안내·후원·가입 문구
    /^무통장\s*입금\s*:|^후원금은\s|영향력\s*있는\s*미디어가\s*되는데|무료로\s*공개된\s*기사입니다/,
    /^Get unlimited online stories|^How often would you like to receive our newsletter|^A password will be e-mailed to you|^If you would like to access this article you must become|^Unlock the global benchmark for business news|^Have \$1M\+ saved for retirement|^Not sure which real estate deals you[’']re eligible|^A newsletter built for market enthusiasts|^Congress Just Filed Dozens of Trades|^Want to know who is raising, investing, and exiting|^FREE Breaking News Alerts from|^Receive full access to all new and archived articles|^Close \(X\) Set up related e-mail alerts/i,
    /^This (?:super|composite|super composite) rating is the result of|^The MSCI ESG score assesses/i,
    // 화면 코드 조각
    /data-\[state=|\bcursor-pointer\b.*\bpx-\d/,
    // 표 형태로 흩어진 종목 코드 줄 ("en | US0925… | BLACKSTONE INC. | …")
    /^[^|]{0,40}(?:\s\|\s[^|]{1,40}){3,}$/,
  ];

  // 짧은 단락에서만 버리는 패턴 (긴 본문 문장에 우연히 들어간 경우는 살린다)
  const DROP_IF_SHORT = [
    // '구독' 한 단어만으로는 판정하지 않는다(본문에 '구독형 펀드' 같은 표현이 있음)
    [/구독\s*(?:하기|신청|버튼|하세요|해\s*주세요)|구독자\s*전용|로그인|회원\s*가입|앱\s*(?:다운|설치)|뉴스레터|카카오톡\s*채널|네이버에서\s*.{0,20}구독|(?:제보|문의)\s*(?:하기|:)|기사\s*제보/, 110],
    [/^(?:사진|그래픽|자료|이미지|출처|영상|편집)\s*[=:]/, 120],
    [/(?:\/|\s|\()(?:사진|그래픽|이미지)\s*=\s*\S+(?:\s*(?:제공|캡처))?\)?\s*$/, 120],
    [/(?:제공|캡처|뉴스1|뉴시스|연합뉴스)\s*\)?\s*$/, 45],
    [/^[가-힣]{2,4}\s?(?:선임|수석|객원)?\s?(?:기자|특파원|통신원|앵커)\b/, 60],
    [/[\w.+-]+@[\w-]+\.[\w.-]+/, 80],
    [/^[▶▷☞→■□◆◇※«»‹›]/, 160],
    [/(?:좋아요|공유|스크랩|추천)\s*\d*\s*$/, 30],
    // 사진 설명(▲ 로 시작하는 국내 매체 캡션)
    [/^[▲△]\s*\S/, 220],
    // 영문 바이라인·게시 시각: "By Amit Chowdhry Sep 21, 2026", "Updated On Sep 23, 2026 at 05:05 PM IST"
    [/^By\s+[A-Z][\w.'’-]+(?:\s+[A-Z][\w.'’-]+){0,3}\b/, 80],
    [/^(?:Updated|Published|Posted|Last updated|First published)(?:\s+on)?\s*:?\s+\w/i, 80],
    [/^(?:Photo|Image|Credit|Source|Photograph)\s*:/i, 160],
    [/\b\d{1,2}:\d{2}\s*(?:AM|PM)?\s*\(?(?:UTC|GMT|IST|EST|EDT|KST|CET)\b/i, 90],
    // 국내 매체 게시 시각·기자 소개
    [/(?:발행일|입력|수정|승인|등록|송고)\s*:?\s*\d{4}[.\-/]\s?\d{1,2}[.\-/]\s?\d{1,2}/, 70],
    [/(?:취재|담당)(?:하고\s*있습니다|합니다)\.|보도하겠습니다\.?\s*$/, 240],
    [/This account is not managed or monitored|will not receive a response/i, 600],
    [/데이터\s*레터|뉴스레터|매일\s*아침\s*\d+\s*시/, 160],
    [/^(?:Read (?:Earlier|More|Next|Also)|Also Read|Recommended|Related)\s*:/i, 200],
    [/^(?:Price as of|Market capitali[sz]ation|Sector\s*\/\s*Industry|Index membership|Next earnings date|52[- ]week|P\/E ratio|Dividend yield)\b/i, 120],
    [/free trial|^Check (?:us )?out\b|Interactive Investor Tools|is a team of analysts|^Track .{0,40} performance through|explore our .{0,30}Portfolios/i, 300],
    [/확인할\s*수\s*있어요!?\s*$|^Price returns through\b|^(?:Month|Year)-to-date\b/i, 120],
    [/\d+\s*분\s*(?:걸림|읽기)|\d+\s*min(?:ute)?s?\s*read|댓글\s*남기기/i, 60],
  ];

  // 단락 앞의 바이라인 접두어(첫 단락은 통신사 표기까지): "(서울=연합뉴스) 홍길동 기자 =", "[이데일리 김OO 기자]", "[더벨]"
  const BYLINE_PREFIXES = [
    /^\s*[\[(【〔]\s*[^\])】〕]{0,30}?(?:=|기자|특파원|통신원)[^\])】〕]{0,30}[\])】〕]\s*/,
    /^\s*[가-힣]{2,4}\s?(?:선임|수석|객원)?\s?기자\s*=\s*/,
    /^\s*[\[【]\s*(?:더벨|딜사이트|인베스트조선|마켓인사이트|시그널|WEEKLY|단독|속보|종합|인터뷰)\s*[\]】]\s*/i,
    /^\s*[A-Z][A-Za-z .]{1,30},\s*[A-Z][a-z]{2,9}\.?\s*\d{1,2}\s*\((?:Reuters|Bloomberg|AP|AFP)\)\s*[-–—]\s*/,
    /^\s*[A-Z ]{3,30}\s*\((?:Reuters|Bloomberg|AP|AFP)\)\s*[-–—]\s*/,
  ];

  // 단락 안의 자잘한 꼬리 표기 제거 (사진 캡션 괄호, ▶ 링크 꼬리 등)
  function scrubInline(s) {
    return s
      .replace(/\s*[\[(]\s*(?:사진|그래픽|자료|이미지|영상)\s*=\s*[^\])]{1,40}[\])]\s*/g, ' ')
      .replace(/\s*\/\s*(?:사진|그래픽)\s*=\s*\S+(?:\s*(?:제공|캡처))?\s*$/g, '')
      .replace(/\s*[▶☞]\s*[^.!?。]{0,80}$/g, '')
      // 증권 정보 사이트가 문단 끝에 붙이는 매수·매도 유도 문구
      .replace(/\s*Should investors sell immediately\?\s*Or is it worth buying [^?]{1,60}\?/g, '')
      // Caixin 등 문단 번호 표식 — "[para. 1][para. 2]"
      .replace(/\s*(?:\[\s*para\.?\s*\d+\s*\]\s*)+/gi, ' ')
      .replace(/[ \t ]{2,}/g, ' ')
      .trim();
  }

  const LANG_TOKEN = /English|日本語|简体中文|繁體中文|Nederlands|Deutsch|Русский|Español|Italiano|Türkçe|tiếng\s*Việt|bahasa|ภาษาไทย|Français|Português/g;
  const isLangList = (s) => ((String(s).match(LANG_TOKEN) || []).length >= 3);
  // 메뉴 뭉치 — 공백이 거의 없거나 문장 종결이 전혀 없는 긴 덩어리
  function isNavBlob(t) {
    if (t.length < 120) return false;
    const spaces = (t.match(/\s/g) || []).length;
    const enders = (t.match(/다\.|요\.|[.!?]/g) || []).length;
    return spaces / t.length < 0.06 || (enders === 0 && t.length > 200);
  }
  // 다른 기사 헤드라인 나열 — 말줄임이 여럿인데 문장 종결이 없음
  function isHeadlineRun(t) {
    const ell = (t.match(/…|\.\.\./g) || []).length;
    return ell >= 2 && !/(?:다|요)\.|[.!?]\s/.test(t.replace(/\.\.\./g, ''));
  }
  // 한 단락 안에 다른 기사 제목을 번호·소제목으로 줄줄이 늘어놓은 목록
  // ("1. News • 4 hours ago … 2. News • …", "National ## Artemis … South Florida ## …") — 본문 요약 목록은 보통 7개를 넘지 않는다
  function isStoryList(t) {
    if ((t.match(/\S #{2,4} (?=\S)/g) || []).length >= 3) return true;
    // "… 11 hours ago … 2h ago …", "… 3시간 전 …" — 게시 시각이 여럿이면 기사 목록이다
    if ((t.match(/\b\d{1,2}\s?(?:h|hours?|m|min(?:ute)?s?|d|days?) ago\b|\d{1,2}\s?(?:분|시간)\s?전(?=\s|$)/g) || []).length >= 3) return true;
    let n = 0;
    for (const m of t.matchAll(/(?:^|\s)(\d{1,2})\. (?=\S)/g)) if (+m[1] <= 60) n++;
    if (n >= 8 && /^\s*\d{1,2}\. /.test(t)) return true;
    // 영문 제목 나열 — 낱말이 거의 다 대문자로 시작하고 문장 끝이 거의 없다
    const w = t.match(/[A-Za-z][A-Za-z’'-]{3,}/g) || [];
    return w.length >= 20 && w.filter((x) => /^[A-Z]/.test(x)).length >= w.length * 0.8
      && (t.match(/[a-z0-9)][.!?](?:\s|$)/g) || []).length <= 1 && (t.match(/[,;]/g) || []).length < w.length * 0.15;
  }
  // 문장형 단락인지(종결 표현 존재) — 짧은 조각이 문장이 아니면 위젯 잔재로 본다
  function isSentencey(t) {
    if (/(?:다|요|음|함|임)\.?["'”’)]?\s*$|[.!?。]["'”’)]?\s*$/.test(t)) return true;
    return t.length > 160 && /(?:다|요)\.|[.!?]\s/.test(t);
  }
  const norm = (s) => String(s).replace(/[\s"'“”‘’·…\-–—.,:;!?()[\]]/g, '').toLowerCase();

  /**
   * 문단 배열(또는 개행으로 나뉜 문자열)을 정제한다.
   * @returns {{ paragraphs: string[], paywalled: boolean }}
   */
  function clean(input, opts) {
    const title = (opts && opts.title) || '';
    let paras = Array.isArray(input) ? input.slice() : String(input || '').split(/\n+/);
    // 말줄임으로 잘린 요약(og:description) 뒤에 다른 글이 붙어 온 경우(“…관련 투자 기..  한국 남자 농구…”) 그 자리에서 나눈다
    paras = paras.flatMap((p) => String(p || '').split(/(?<=[가-힣A-Za-z0-9]\.\.|…)[ \t ]{2,}(?=\S)/));
    paras = paras.map((p) => String(p || '').replace(/\r/g, '').replace(/[ \t ]+/g, ' ').trim()).filter(Boolean);
    // 잘린 요약 단락(끝이 '..'·'…')은 뒤에 본문이 이어지면 버린다 — 본문과 중복이거나 다른 기사로 넘어가는 경계다
    paras = paras.filter((p, i) => !(i < paras.length - 1 && (/(?:[가-힣A-Za-z0-9]\.\.|…)$/.test(p) || (p.length <= 90 && /[A-Za-z]\.\.\.$/.test(p)))));

    const out = [];
    const seen = [];
    const openers = new Set();   // 통신사 바이라인으로 시작한 단락(뒤쪽에 있으면 다른 기사의 첫 문단일 수 있다)
    let paywalled = false;
    for (let i = 0; i < paras.length; i++) {
      let p = paras[i];
      // 본문 뒤 위젯·꼬리 시작 표지 → 이후 전부 버림(본문이 어느 정도 모였을 때만)
      if (END_MARKERS.some((re) => re.test(p)) && out.join('').length > 120) {
        // 추천·관련 기사 상자는 본문 중간에 끼워 넣는 매체도 있다 — 뒤에 이 기사 본문이 이어지면 상자만 건너뛴다
        const next = END_MARKERS.slice(0, 2).some((re) => re.test(p)) ? resumeAt(paras, i + 1, title) : -1;
        if (next < 0) break;
        i = next - 1;
        continue;
      }
      if (/유료\s*(?:회원|기사|콘텐츠|서비스)|구독자\s*전용|로그인\s*후\s*(?:이용|열람)|전문은\s*.{0,20}(?:유료|구독|로그인)|(?:PLUS|프리미엄)\s*(?:회원|기사)/.test(p) && p.length < 200) { paywalled = true; continue; }
      if (DROP.some((re) => re.test(p))) continue;
      if (DROP_IF_SHORT.some(([re, max]) => p.length <= max && re.test(p))) continue;
      if (isLangList(p) || isNavBlob(p) || isHeadlineRun(p) || isStoryList(p)) continue;
      // 인코딩이 깨진 단락(대체 문자 다수) — 다시 받아야 하므로 버린다
      if ((p.match(/\uFFFD/g) || []).length > 3) continue;
      const opener = DATELINE_AT_START.test(p);
      // 첫 본문 단락의 바이라인 접두어 제거
      // (포털이 리드 뒤에 기사 전체를 다시 붙이면 가운데 단락에도 바이라인이 나온다)
      for (const re of (out.length ? BYLINE_PREFIXES.slice(0, 3) : BYLINE_PREFIXES)) p = p.replace(re, '');
      p = scrubInline(p);
      if (p.length < 2) continue;
      // 너무 짧은데 문장도 아닌 조각(버튼·메뉴 잔재) 제거
      if (p.length < 25 && !isSentencey(p)) continue;
      // 제목을 그대로 반복한 첫 단락 제거
      if (!out.length && title && norm(p).startsWith(norm(title).slice(0, 30)) && p.length < title.length + 20) continue;
      // 앞 단락과 사실상 같은 반복 단락(포털이 리드를 재삽입) 제거. 앞쪽이 잘린 리드
      // (og:description)이고 뒤쪽이 온전한 문단이면 더 긴 쪽을 남긴다.
      const full = norm(p);
      const head = full.slice(0, 40);
      const j = head ? seen.findIndex((x) => x.includes(head) || full.startsWith(x.slice(0, 40))) : -1;
      if (j >= 0) {
        if (p.length > out[j].length) { out[j] = p; seen[j] = full.slice(0, 400); }
        continue;
      }
      seen.push(full.slice(0, 400));
      if (opener) openers.add(out.length);
      out.push(p);
    }
    return { paragraphs: dropHeadlineRuns(cutForeign(out, title, openers)), paywalled };
  }

  // 추천 기사 상자 뒤에서 이 기사 본문이 다시 시작하는 자리(없으면 -1): 다음 꼬리 표지·저작권 줄이 나오기 전에,
  // 제목의 낱말이 둘 이상 들어간 온전한 문장 단락. 추천 기사의 한 줄 제목은 짧거나 문장이 아니라 걸리지 않는다.
  function resumeAt(paras, from, title) {
    const tw = words(title);
    if (tw.size < 3) return -1;
    for (let i = from; i < paras.length && i < from + 12; i++) {
      const p = paras[i];
      if (END_MARKERS.some((re) => re.test(p)) || DROP[0].test(p)) return -1;
      if (p.length >= 80 && p.length < 900 && /(?:다|요)\.["'”’)]?$|[.!?]["'”’)]?$/.test(p) && shared(words(p), tw) >= 2) return i;
    }
    return -1;
  }

  // ── 이어 붙은 다른 기사 잘라내기 ──
  // 국내 매체 일부는 기사 아래에 '다음 기사'·속보의 전문을 같은 페이지에 붙여 둔다(무한 스크롤). 본문 추출기는 이를
  // 한 기사로 보고 뒤에 이어 붙이므로, 제목과 상관없는 글이 본문처럼 나온다(예: 연금 기사 뒤에 AI 채용 소송 기사).
  // 다음 신호가 나오면 그 단락부터 끝까지 버린다. 앞에 본문이 충분히 있을 때만 판단한다.
  //   1) 단락 가운데에 새 기사의 머리("제목 [서울=○○] 홍길동 기자 =")가 있고, 그 제목이 이 기사 제목과 다르다
  //   2) 뒤쪽 단락이 통신사 바이라인으로 시작하고, 이 기사 제목의 낱말이 하나도 없다
  //   3) 앞 단락들보다 훨씬 긴 한 덩어리(기사 한 편이 통째로)인데 제목·앞 본문과 겹치는 낱말이 거의 없다
  //   4) (국문) 마지막 세 단락 이상에 제목의 낱말이 하나도 없고 앞 본문과도 거의 겹치지 않는다 — 여러 소식을 모은 기사는 제외
  const DATELINE = '[\\[(【〔]\\s*[가-힣A-Za-z·,\\s]{1,14}=\\s*[가-힣A-Za-z0-9]{2,14}\\s*[\\])】〕]\\s*[가-힣]{2,4}(?:[·,]\\s*[가-힣]{2,4}){0,3}\\s?(?:선임|수석|객원|인턴)?\\s?(?:기자|특파원|통신원)\\s*=';
  const DATELINE_AT_START = new RegExp('^\\s*' + DATELINE);
  const DATELINE_IN = new RegExp(DATELINE);
  const words = (s) => new Set(titleTokens(enNames(String(s || ''))).filter((w) => !/^\d/.test(w)));
  const shared = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
  function cutForeign(list, title, openers) {
    if (list.length < 3) return list;
    const tw = words(title);
    const sizes = [];
    let preLen = 0;
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      if (k >= 2 && preLen >= 250) {
        const m = p.match(DATELINE_IN);
        if (m && m.index >= 6 && m.index <= 90) {
          const hw = words(p.slice(0, m.index));
          if (shared(hw, tw) < Math.max(1, hw.size * 0.5)) return list.slice(0, k);
        }
        if (tw.size >= 3 && openers && openers.has(k) && !shared(words(p), tw)) {
          // 바로 앞의 짧은 줄은 그 기사의 제목이다
          const h = list[k - 1];
          return list.slice(0, h.length <= 60 && !isSentencey(h) && k > 2 ? k - 1 : k);
        }
        const sorted = sizes.slice().sort((a, b) => a - b), mid = Math.max(sorted[sorted.length >> 1], 60);
        if (preLen >= 300 && p.length >= 900 && p.length >= mid * 6) {
          const pw = words(p), pre = list.slice(0, k).join(' '), hw = words(title + ' ' + pre);
          const t = shared(pw, tw);
          if (shared(pw, hw) <= pw.size * 0.12 && t <= Math.min(2, tw.size * 0.34) && (!tw.size || t < shared(words(pre), tw))) return list.slice(0, k);
        }
      }
      sizes.push(p.length); preLen += p.length;
    }
    return cutOffTopicTail(list, title, tw);
  }
  const ROUNDUP = /(?:\s|…)(?:外|외)\s*$|\[[^\]]*(?:단신|브리핑|풍향계|이모저모|NOW|주간|위클리|소식|동향|종합|리포트)[^\]]*\]|이모저모|단신|풍향계/i;
  function cutOffTopicTail(list, title, tw) {
    if (tw.size < 4 || !/[가-힣]/.test(title) || ROUNDUP.test(title)) return list;
    let k = list.length;
    while (k > 0 && !shared(words(list[k - 1]), tw)) k--;
    if (k < 4 || list.length - k < 3) return list;
    const tail = list.slice(k), text = tail.join(' ');
    if (text.length < 450 || (text.match(/[가-힣]/g) || []).length < text.length * 0.3) return list;
    const pw = words(text), hw = words(title + ' ' + list.slice(0, k).join(' '));
    return shared(pw, hw) <= pw.size * 0.09 ? list.slice(0, k) : list;
  }

  // 문장이 아닌 짧은 줄이 3개 이상 연달아 나오면 다른 기사 제목 목록·인물 명단 같은
  // 위젯 잔재로 본다(본문 소제목은 사이사이 문단이 있어 연달아 나오지 않는다).
  // '-', '•' 로 시작하는 목록은 본문 요약 목록일 수 있어 남긴다.
  function dropHeadlineRuns(list) {
    const isShortLine = (p) => p.length <= 100 && !isSentencey(p) && !/^[-•·‐]/.test(p);
    const keep = list.map(() => true);
    for (let i = 0; i < list.length;) {
      if (!isShortLine(list[i])) { i++; continue; }
      let j = i;
      while (j < list.length && isShortLine(list[j])) j++;
      if (j - i >= 3) for (let k = i; k < j; k++) keep[k] = false;
      i = j;
    }
    return list.filter((_, i) => keep[i]);
  }

  /** 문자열 본문을 정제한 뒤 '\n\n' 으로 이어 돌려준다. */
  function cleanText(text, opts) {
    return clean(String(text || '').split(/\n+/), opts).paragraphs.join('\n\n');
  }

  /**
   * Readability 가 돌려준 본문 HTML 조각에서 블록 단위 문단을 뽑는다.
   * (DOM 은 호출하는 쪽이 넘긴다 — 브라우저 DOMParser 또는 linkedom)
   */
  function paragraphsFromNode(root) {
    const blocks = [];
    const BLOCK = /^(P|H2|H3|H4|LI|BLOCKQUOTE|PRE|FIGCAPTION|TD)$/;
    const walk = (el) => {
      for (const c of Array.from(el.childNodes || [])) {
        if (c.nodeType !== 1) continue;
        const tag = String(c.tagName || '').toUpperCase();
        if (tag === 'FIGCAPTION' || tag === 'FIGURE' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'ASIDE' || tag === 'NAV') continue;
        if (BLOCK.test(tag)) {
          // <br> 로만 나뉜 긴 단락은 줄 단위로 쪼갠다
          const html = String(c.innerHTML || '');
          if (/<br\s*\/?>/i.test(html)) {
            html.split(/<br\s*\/?>/i).forEach((part) => {
              const t = part.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
              if (t) blocks.push(t);
            });
          } else {
            const t = String(c.textContent || '').replace(/\s+/g, ' ').trim();
            if (t) blocks.push(t);
          }
        } else {
          walk(c);
        }
      }
    };
    walk(root);
    return blocks;
  }

  // ── 제목-본문 일치 검사 ──
  // 프록시·리디렉트 문제로 다른 기사(예: 국민연금 기사 자리에 북한 DMZ 기사)가 본문으로 들어오는 것을
  // 막는다. 제목의 핵심 단어(국문 2자 이상 어간, 영문 3자 이상, 숫자)가 본문 앞부분에 충분히 나와야 한다.
  const STOP_KO = /^(?:관련|기자|뉴스|단독|종합|속보|오늘|내년|올해|지난|이번|위해|대한|통해|위한|것으로|있다|했다|한다|밝혔다|전망|확대|추진|검토|규모|최대|최고|사상|첫|새|더)$/;
  const STOP_EN = new Set('the and for with from into over after amid about than that this its their his her new has have will are was were been more most first says said report reports update updated exclusive news how why what who inc ltd llc plc group'.split(' '));
  function titleTokens(title) {
    const t = String(title || '').replace(/\[[^\]]{0,20}\]|【[^】]{0,20}】/g, ' ');
    const out = new Set();
    for (const w of t.match(/[가-힣]{2,}/g) || []) {
      const stem = w.replace(/(?:으로부터|로부터|에서는|에게서|으로|에서|에게|까지|부터|이다|이며|하고|하며|했다|한다|은|는|이|가|을|를|의|에|로|와|과|도|만|서)$/, '');
      if (stem.length >= 2 && !STOP_KO.test(stem)) out.add(stem.slice(0, 4));
    }
    for (const w of t.match(/[A-Za-z][A-Za-z0-9&'’-]{2,}/g) || []) {
      const lw = w.toLowerCase().replace(/['’]s$/, '');
      if (!STOP_EN.has(lw)) out.add(lw);
    }
    for (const w of t.match(/\d[\d.,]*/g) || []) if (w.replace(/\D/g, '').length >= 2) out.add(w.replace(/[.,]$/, ''));
    return [...out];
  }
  // ── 해외 기관·인명은 영문 원어로 ─────────────────────────────
  // 국내 언론·번역문이 한글로 음역한 해외 운용사·기관·인물 이름을 원래 영문 표기로 되돌린다.
  // (한국 기관·한국인 이름은 그대로.) 긴 이름을 먼저 둔다. 오탐이 없도록 금융 맥락에서
  // 사실상 한 가지 뜻으로만 쓰이는 표기만 넣었다.
  const EN_NAMES = [
    // 인물
    [/스티븐\s?슈워?츠먼/g, 'Stephen Schwarzman'], [/슈워?츠먼/g, 'Schwarzman'], [/존\s?그레이(?=\s|[은는이가을를의와과도,·]|$)/g, 'Jon Gray'],
    [/래리\s?핑크/g, 'Larry Fink'], [/헨리\s?크래비스/g, 'Henry Kravis'], [/마크\s?로완/g, 'Marc Rowan'], [/브루스\s?플랫/g, 'Bruce Flatt'],
    [/데이비드\s?루벤스타인/g, 'David Rubenstein'], [/조(?:셉)?\s?바라타/g, 'Joe Baratta'], [/바라타(?=\s|[은는이가을를의와과도,·]|$)/g, 'Baratta'],
    [/제롬\s?파월/g, 'Jerome Powell'], [/파월(?=\s?(?:의장|연준|Fed)|[은는이가을를의와과도,·]|\s|$)/g, 'Powell'],
    [/도널드\s?트럼프/g, 'Donald Trump'], [/트럼프/g, 'Trump'], [/스콧\s?베센트/g, 'Scott Bessent'], [/베센트/g, 'Bessent'],
    [/워런\s?버핏/g, 'Warren Buffett'], [/일론\s?머스크/g, 'Elon Musk'], [/젠슨\s?황/g, 'Jensen Huang'], [/칼\s?아이칸/g, 'Carl Icahn'],
    [/일함\s?알리예프/g, 'Ilham Aliyev'],
    // 운용사·기관
    [/블랙스톤/g, 'Blackstone'], [/블랙록/g, 'BlackRock'], [/골드만\s?삭스/g, 'Goldman Sachs'], [/모건\s?스탠리/g, 'Morgan Stanley'],
    [/(?:JP|제이피)\s?모[건간]\s?체이스/g, 'JPMorgan Chase'], [/(?:JP|제이피)\s?모[건간]/g, 'JPMorgan'],
    [/아폴로\s?글로벌(?:\s?매니지먼트)?/g, 'Apollo Global Management'], [/아폴로/g, 'Apollo'], [/칼라일(?:\s?그룹)?/g, 'Carlyle'],
    [/브룩필드\s?(?:자산운용|에셋\s?매니지먼트)/g, 'Brookfield Asset Management'], [/브룩필드/g, 'Brookfield'],
    [/베인\s?캐피[탈털]\s?벤처스/g, 'Bain Capital Ventures'], [/베인\s?캐피[탈털]/g, 'Bain Capital'], [/어드벤트\s?인터내셔널/g, 'Advent International'],
    [/퍼미라/g, 'Permira'], [/워버그\s?핀커스/g, 'Warburg Pincus'], [/실버\s?레이크/g, 'Silver Lake'], [/토마\s?브라보/g, 'Thoma Bravo'],
    [/제너럴\s?애틀랜틱/g, 'General Atlantic'], [/헬먼\s?(?:앤드?|&)\s?프리드먼/g, 'Hellman & Friedman'], [/오크트리(?:\s?캐피[탈털])?/g, 'Oaktree'],
    [/식스\s?스트리트/g, 'Sixth Street'], [/블루\s?아울/g, 'Blue Owl'], [/골럽\s?캐피[탈털]/g, 'Golub Capital'], [/핌코/g, 'PIMCO'],
    [/스톤피크/g, 'Stonepeak'], [/디지털\s?브리지/g, 'DigitalBridge'], [/맥쿼리\s?자산운용/g, 'Macquarie Asset Management'], [/맥쿼리/g, 'Macquarie'],
    [/스타우드\s?캐피[탈털]/g, 'Starwood Capital'], [/누빈/g, 'Nuveen'], [/아르?디안/g, 'Ardian'], [/(?<![가-힣A-Za-z])파트너스\s?그룹/g, 'Partners Group'],
    [/해밀턴\s?레인/g, 'Hamilton Lane'], [/스텝스톤/g, 'StepStone'], [/하버베스트/g, 'HarbourVest'], [/판테온/g, 'Pantheon'],
    [/렉싱턴\s?파트너스/g, 'Lexington Partners'], [/콜러\s?캐피[탈털]/g, 'Coller Capital'], [/(?:뉴|노이)버거\s?버먼/g, 'Neuberger Berman'],
    [/론스타/g, 'Lone Star'], [/서버러스/g, 'Cerberus'], [/포트리스/g, 'Fortress'], [/티시먼\s?스파이어/g, 'Tishman Speyer'],
    [/아레스\s?매니지먼트/g, 'Ares Management'], [/(?<![가-힣])아레스(?=\s|[은는이가을를의와과도,·]|$)/g, 'Ares'], [/아팩스|에이펙스\s?파트너스/g, 'Apax'], [/신벤/g, 'Cinven'],
    [/인베스코/g, 'Invesco'], [/피델리티/g, 'Fidelity'], [/뱅가드/g, 'Vanguard'], [/알리안츠/g, 'Allianz'], [/슈로더/g, 'Schroders'],
    [/노무라/g, 'Nomura'], [/소프트뱅크/g, 'SoftBank'], [/캘퍼스/g, 'CalPERS'], [/캘스타스/g, 'CalSTRS'], [/테마섹/g, 'Temasek'], [/무바달라/g, 'Mubadala'],
    [/싱가포르투자청/g, 'GIC'], [/아부다비투자청/g, 'ADIA'], [/캐나다연금투자위원회|CPP\s?인베스트먼츠?/g, 'CPP Investments'],
    [/온타리오\s?교원연금/g, "Ontario Teachers'"], [/세쿼이아(?:\s?캐피[탈털])?/g, 'Sequoia'], [/앤드리슨\s?호로위츠/g, 'Andreessen Horowitz'],
    [/뱅크\s?오브\s?아메리카/g, 'Bank of America'], [/도이(?:치|체)\s?(?:뱅크|방크)/g, 'Deutsche Bank'], [/바클레이즈/g, 'Barclays'],
    [/BNP\s?파리바/g, 'BNP Paribas'], [/미즈호/g, 'Mizuho'], [/엔비디아/g, 'Nvidia'], [/마이크로소프트/g, 'Microsoft'],
    [/클리프워터/g, 'Cliffwater'], [/액티스/g, 'Actis'], [/콕스\s?캐피[털탈]/g, 'Cox Capital'], [/사바\s?캐피[털탈]/g, 'Saba Capital'], [/온도\s?파이낸스/g, 'Ondo Finance'],
    [/HPS\s?코퍼레이트\s?렌딩\s?펀드/g, 'HPS Corporate Lending Fund'], [/릴라이언스\s?월드와이드/g, 'Reliance Worldwide'], [/오스탈/g, 'Austal'], [/메리어트/g, 'Marriott'], [/쉐라톤/g, 'Sheraton'],
    [/오라클/g, 'Oracle'], [/구글/g, 'Google'], [/아마존/g, 'Amazon'], [/오픈\s?AI/g, 'OpenAI'], [/존슨\s?(?:앤드?|&)\s?존슨/g, 'Johnson & Johnson'], [/나스닥/g, 'Nasdaq'],
    [/블룸버그/g, 'Bloomberg'], [/로이터/g, 'Reuters'], [/파이낸셜\s?타임스/g, 'Financial Times'], [/월스트리트저널/g, 'Wall Street Journal'],
  ];
  // 영문으로 바꾼 이름 바로 뒤에 조사가 아닌 한글 단어가 붙으면 띄어 쓴다(예: Macquarie자산운용 → Macquarie 자산운용)
  const PARTICLE = /^(?:으로|에서|에게|까지|부터|께서|처럼|보다|이나|이랑|라고|은|는|이|가|을|를|의|와|과|도|에|로|만|나|랑|측)/;
  function enNames(s) {
    if (!s || !/[가-힣]/.test(s)) return s;
    let t = String(s);
    for (const [re, en] of EN_NAMES) {
      re.lastIndex = 0;
      if (!re.test(t)) continue;
      re.lastIndex = 0;
      t = t.replace(re, (m, ...args) => {
        const str = args[args.length - 1], off = args[args.length - 2];
        const rest = str.slice(off + m.length);
        return /^[가-힣]/.test(rest) && !PARTICLE.test(rest) ? en + ' ' : en;
      });
    }
    return t;
  }

  function matchesTitle(title, text) {
    title = enNames(title); text = enNames(String(text || '').slice(0, 3000));
    const toks = titleTokens(title);
    if (toks.length < 2) return true;                         // 판단할 단서가 부족하면 통과
    const body = String(text || '').slice(0, 3000).toLowerCase();
    let hits = 0;
    for (const k of toks) if (body.includes(k.toLowerCase())) hits++;
    // 짧은 리드(부제·요약): 제목 핵심어가 하나라도 있으면 통과. 하나도 없으면 매체 소개문 등 엉뚱한 글이다(“…프리미엄 뉴스를 제공합니다”)
    if (body.length < 400) return hits >= 1 || toks.length < 3;
    const subjectHit = body.includes(toks[0].toLowerCase());   // 제목 첫 단어(대개 주체 기관)
    return hits >= 3 || hits / toks.length >= 0.34 || (hits >= 2 && subjectHit);
  }

  /**
   * 제목에 적힌 거래 시점이 게시일보다 한참 이전인 '옛 딜 소개 페이지'인가.
   * 예) "Apax Digital Fund invests in Pricefx $65M Series C (Jul 2020)", "… for $12.3B (closed February 2026)"
   */
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function staleTitle(title, ts, days) {
    const t = Date.parse(ts);
    if (isNaN(t)) return false;
    const m = String(title || '').match(/(?:\((?:closed |announced |completed )?|[—–-]\s)(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+((?:19|20)\d{2})\b/i);
    if (!m) return false;
    const when = Date.UTC(+m[2], MONTHS[m[1].toLowerCase().slice(0, 3)], 28);
    return when < t - (days || 60) * 86400000;
  }

  /*
   * 주소에 적힌 연·월이 보도일보다 한참 이전인가 — 검색이 옛 기사를 새 날짜로 돌려줄 때(본문을 열지 못해 발행일을 확인할 수 없는 매체).
   * 예) energynow.ca/2026/04/apollo-blackstone-and-kkr-vie-… 가 2026-12-25 기사로 들어왔다
   */
  function staleUrl(url, ts, days) {
    const t = Date.parse(ts), m = String(url || '').match(/^https?:\/\/[^/]+\/(?:[^?#]*\/)?((?:19|20)\d{2})\/(0?[1-9]|1[0-2])\//);
    return !!m && !isNaN(t) && Date.UTC(+m[1], +m[2], 1) < t - (days || 45) * 86400000;   // 그 달 말일 기준
  }

  return { clean, cleanText, paragraphsFromNode, isSentencey, matchesTitle, titleTokens, enNames, staleTitle, staleUrl };
});
