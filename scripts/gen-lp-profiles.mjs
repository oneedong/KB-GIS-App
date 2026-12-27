/*
 * KB GIS — 국내 LP 프로필(lp-profiles.json) 생성기
 *
 * institutions.json 의 전체 118개 기관에 대해 placement agent 관점의 프로필을
 * 만든다. 주요 LP 는 손으로 검증한 상세 프로필(CURATED)을, 그 외 기관은 업권
 * 유형 기준의 일반 프로필(TYPE_TEMPLATE)을 부여한다. 영문명은 collect-news.mjs
 * 분류 사전의 정규식에서 자동 추출한다. 각 프로필에는 갱신일(updatedAt)과 정보
 * 기준(asOf)을 표기한다.
 *
 *   node scripts/gen-lp-profiles.mjs
 *
 * 매주(lp-refresh 워크플로) 실행한다. 운용자산은 allocations.json 의 최신 확인값으로 덮고, updatedAt 은 그 확인일이다
 * — 글(운용 개요 등)을 다시 검증한 날은 textAt 에 따로 남긴다.
 */
import { readFile, writeFile } from 'fs/promises';

// 프로필을 손봤을 때 이 날짜를 갱신한다. (KST 기준 표기) — 기관별로 다시 검증한 날은 CURATED_DATES 에 따로 적는다
const UPDATED = '2026.07.06';
const CURATED_DATES = { '국민연금': '2026.10.16' };

// ── 영문명 자동 추출 (collect-news.mjs 사전 정규식에서) ──────────
const src = await readFile(new URL('./collect-news.mjs', import.meta.url), 'utf8');
const blk = src.slice(src.indexOf('const KOREAN_LPS'), src.indexOf('const FOREIGN_GPS'));
const re = /\[\/(.*?)\/i,\s*'([^']+)',\s*'([^']+)'\]/g;
const engByName = {};
let m;
while ((m = re.exec(blk))) {
  const [, body, name] = m;
  const alts = body.split('|').map(a =>
    a.replace(/\\b/g, '').replace(/\\s\??/g, ' ').replace(/\\\./g, '.')
     .replace(/[?]/g, '').replace(/\\/g, '').replace(/\s+/g, ' ').trim()
  );
  // 한글이 없고 영문자를 포함한 후보 중 가장 긴 것을 영문명으로.
  const eng = alts
    .filter(a => /[A-Za-z]/.test(a) && !/[가-힣]/.test(a) && a.length > 1)
    .sort((a, b) => b.length - a.length)[0];
  if (eng) engByName[name] = eng;
}

// ── 업권 유형별 일반 프로필 템플릿 (수치 없는 정성적 설명) ──────────
const TYPE_TEMPLATE = {
  '연기금': {
    summary: '공적·준공적 연금 성격의 기관투자자. 장기 연금부채에 맞춰 국내외 자산을 분산 운용하며 대체투자 비중을 점진 확대하고 있다.',
    altFocus: '해외 부동산·인프라·사모투자·사모대출에 위탁운용과 블라인드펀드 출자를 중심으로 분산 투자한다.',
    mandate: '블라인드펀드 출자 중심',
    tags: ['연기금', '장기 운용'],
  },
  '공제회': {
    summary: '회원의 공제·복지 재원을 운용하는 공제회. 절대수익을 추구하며 대체투자 비중이 높은 편이다.',
    altFocus: '국내외 부동산·인프라·사모대출·PEF에 블라인드펀드 출자와 직접투자로 분산한다.',
    mandate: '블라인드펀드·직접투자',
    tags: ['공제회', '절대수익 추구'],
  },
  '중앙회': {
    summary: '회원 조합의 여유자금을 통합 운용하는 중앙기구. 대규모 자금을 국내외 자산에 배분한다.',
    altFocus: '부동산·인프라·PEF·사모대출에 블라인드펀드 출자와 직접투자로 참여한다.',
    mandate: '블라인드펀드 출자',
    tags: ['중앙회', '대규모 운용'],
  },
  '은행': {
    summary: '예수금 기반 자산을 운용하는 은행. 자기자본투자(PI)와 대체투자로 수익원을 다변화한다.',
    altFocus: '해외 부동산·인프라·사모대출 딜에 자기자본투자(PI), 셀다운, 직접투자로 참여한다.',
    mandate: 'PI·셀다운·직접투자',
    tags: ['은행', 'PI 투자'],
  },
  '보험사': {
    summary: '보험 부채의 장기성에 맞춰 자산을 운용하는 보험사. 안정적 현금흐름의 인컴형 대체투자를 선호한다.',
    altFocus: '해외 사모대출·인프라·부동산 등 장기 인컴형 자산에 위탁·직접 출자한다.',
    mandate: '장기 인컴형 대체투자',
    tags: ['보험사', '인컴형 대체 선호'],
  },
  '캐피탈': {
    summary: '여신전문 금융회사. 자기자본을 기반으로 대체투자와 구조화금융을 수행한다.',
    altFocus: '부동산·인프라 프로젝트금융(PF), 사모대출, 메자닌 등에 투자한다.',
    mandate: '구조화금융·메자닌',
    tags: ['캐피탈', '구조화금융'],
  },
  '증권사': {
    summary: '자기자본투자(PI)와 셀다운을 병행하는 증권사. 해외 대체투자 딜의 주관·인수·재매각을 수행한다.',
    altFocus: '해외 부동산·인프라 딜을 인수해 기관(LP)에 셀다운하거나 자기자본으로 PI 투자한다.',
    mandate: '딜 주관·인수·셀다운',
    tags: ['증권사', '딜 소싱·셀다운'],
  },
  '자산운용사': {
    summary: '기관·리테일 자금을 위탁받아 펀드를 설정·운용하는 운용사. 대체투자 펀드의 GP로서 국내 기관(LP) 자금을 모집한다.',
    altFocus: '부동산·인프라·PE 펀드를 설정해 국내 LP를 모집·운용하며, 일부는 자기 계정으로도 투자한다.',
    mandate: '펀드 설정·운용 (GP)',
    tags: ['자산운용사', '대체투자 GP'],
  },
};

// ── 손으로 검증한 상세 프로필 (주요 LP) ─────────────────────────
// 설립연도·본부·운용 성격은 공개된 안정적 사실(기관 홈페이지·연차보고서) 기준.
// aum 은 공시 근사치이며 aumAsOf 로 기준 시점을 표기(국민연금·KIC 는 verified).
const CURATED = {
  '국민연금': {
    founded: 1987, hq: '전북 전주', aum: 1528, aumAsOf: '2026년 3월 말', aumVerified: true,
    summary: '국내 최대이자 세계 3대 연기금. 기금운용본부(전주)가 국내외 주식·채권·대체투자를 직접·위탁 병행 운용한다.',
    altFocus: '대체투자는 사모투자·부동산·인프라 부문이 직접투자, 블라인드펀드 출자, 코인베스트로 운용. 해외 비중이 약 88%로 글로벌 GP 출자를 지속 확대.',
    mandate: '블라인드펀드 출자 · 코인베스트 · 직접투자',
    tags: ['세계 3대 연기금', '해외 대체투자 확대', '글로벌 GP 핵심 LP'],
  },
  '한국투자공사': {
    founded: 2005, hq: '서울 (뉴욕·런던·싱가포르 해외사무소)', aum: 304, aumAsOf: '2024년 말', aumVerified: true,
    summary: '정부·한국은행 자산을 위탁받아 운용하는 국부펀드(SWF). 자산 전액을 해외에 투자한다.',
    altFocus: '사모주식·부동산·인프라·헤지펀드·사모대출에 걸쳐 글로벌 분산. 대형 GP 펀드 출자와 공동투자(코인베스트)를 적극 활용.',
    mandate: '글로벌 분산 · 코인베스트 · 대형 GP 출자',
    tags: ['국부펀드', '100% 해외운용', '코인베스트 적극'],
  },
  '사립학교교직원연금공단': {
    founded: 1974, hq: '전남 나주', aum: 24, aumAsOf: '2023년 말',
    summary: '사립학교 교직원을 위한 연금기금. 안정적 장기수익을 목표로 대체투자 비중을 꾸준히 확대해 왔다.',
    altFocus: '국내외 부동산·인프라·사모투자에 위탁·블라인드펀드 중심으로 출자. 해외 대체 비중을 점진 확대.',
    mandate: '블라인드펀드 출자 중심',
    tags: ['연기금', '대체 비중 확대'],
  },
  '한국교직원공제회': {
    founded: 1971, hq: '서울 여의도', aum: 50, aumAsOf: '2023년 말',
    summary: '유·초·중·고 교직원 대상 국내 최대 공제회. 회원 급여·복지 재원을 장기 운용한다.',
    altFocus: '대체투자 비중이 높은 대표 공제회. 해외 부동산·인프라·사모대출·PEF에 블라인드펀드와 직접투자로 분산.',
    mandate: '블라인드펀드 · 직접투자 · 해외 비중 높음',
    tags: ['국내 최대 공제회', '대체투자 비중 높음', '해외 PE/RE 핵심 LP'],
  },
  '대한지방행정공제회': {
    founded: 1975, hq: '서울', aum: 37, aumAsOf: '2026년 (기금 30조+ 돌파)',
    summary: '지방행정 공무원 대상 공제회. 대체투자 선도 기관으로 꼽힌다.',
    altFocus: '포트폴리오의 절반 이상을 대체투자에 배분. 해외 사모대출·인프라·부동산 블라인드펀드 출자에 적극적.',
    mandate: '대체 비중 50%+ · 해외 사모대출 선호',
    tags: ['대체투자 선도', '해외 사모대출 적극'],
  },
  '군인공제회': {
    founded: 1984, hq: '서울', aum: 15, aumAsOf: '2023년 말',
    summary: '직업군인 대상 공제회. 금융투자와 사업부문을 병행 운용한다.',
    altFocus: '국내외 부동산·인프라·PEF 출자. 항공기금융 등 실물자산 투자 경험 보유.',
    mandate: '실물자산 · 블라인드펀드 출자',
    tags: ['공제회', '실물자산 투자'],
  },
  '과학기술인공제회': {
    founded: 2003, hq: '서울', aum: 13, aumAsOf: '2023년 말',
    summary: '과학기술인 대상 공제회. 적극적 대체투자로 성장한 중형 LP.',
    altFocus: '해외 사모대출·인프라·PEF 블라인드펀드 출자에 활발. 신규 GP 발굴에 개방적.',
    mandate: '블라인드펀드 출자 · 신규 GP 개방적',
    tags: ['중형 LP', '신규 GP 개방적'],
  },
  '공무원연금공단': {
    founded: 1982, hq: '제주', aum: 9, aumAsOf: '2023년 말',
    summary: '공무원 대상 연금기금. 운용 규모 대비 대체투자 비중을 확대 중.',
    altFocus: '국내외 부동산·인프라·사모투자에 위탁 중심 출자.',
    mandate: '위탁 운용 중심',
    tags: ['연기금', '대체 확대'],
  },
  '우정사업본부': {
    founded: 2000, hq: '세종',
    summary: '예금·보험 양대 기금을 운용하는 대형 기관투자자. 안정성과 수익성을 함께 추구한다.',
    altFocus: '예금·보험 계정 모두 해외 대체투자(부동산·인프라·사모)에 위탁·블라인드펀드로 출자.',
    mandate: '예금·보험 양대 계정 · 위탁 출자',
    tags: ['대형 기관투자자', '예금·보험 양대 기금'],
  },
  '새마을금고중앙회': {
    founded: 1982, hq: '서울',
    summary: '전국 새마을금고 중앙기구. 대규모 여유자금을 운용하는 핵심 LP.',
    altFocus: '국내외 부동산·인프라·PEF·사모대출에 블라인드펀드와 직접투자로 분산.',
    mandate: '블라인드펀드 · 직접투자',
    tags: ['대형 LP', '부동산·인프라 활발'],
  },
  '농업협동조합중앙회': {
    founded: 1961, hq: '서울',
    summary: '전국 농협의 중앙기구. 상호금융 등 대규모 자금을 통합 운용한다.',
    altFocus: '국내외 부동산·인프라·PEF·사모대출에 블라인드펀드 출자.',
    mandate: '블라인드펀드 출자',
    tags: ['중앙회', '상호금융 운용'],
  },
  '수산업협동조합중앙회': {
    founded: 1962, hq: '서울',
    summary: '전국 수협의 중앙기구. 상호금융 여유자금을 운용한다.',
    altFocus: '부동산·인프라·사모대출 등에 위탁·블라인드펀드로 참여.',
    mandate: '블라인드펀드 출자',
    tags: ['중앙회', '상호금융 운용'],
  },
  '삼성생명보험': {
    founded: 1957, hq: '서울', aum: 310, aumAsOf: '일반계정 총자산',
    summary: '국내 최대 생명보험사. 보험 일반계정의 장기부채에 맞춰 자산을 운용한다.',
    altFocus: '해외 부동산·인프라·사모대출 등 장기·인컴형 대체투자 선호. 안정적 현금흐름 자산에 집중.',
    mandate: '장기 인컴형 · 해외 사모대출/인프라',
    tags: ['최대 생보사', '인컴형 대체 선호'],
  },
  '교보생명보험': {
    founded: 1958, hq: '서울',
    summary: '대형 생명보험사. 보험계정 자산을 장기 운용한다.',
    altFocus: '해외 부동산·인프라·사모대출 등 인컴형 대체투자에 위탁·직접 출자.',
    mandate: '장기 인컴형 대체투자',
    tags: ['대형 생보사', '인컴형 대체'],
  },
  '한화생명보험': {
    founded: 1946, hq: '서울',
    summary: '대형 생명보험사. 보험부채 매칭을 위한 장기 자산운용을 한다.',
    altFocus: '해외 사모대출·인프라·부동산 등 장기 인컴형 대체투자 확대.',
    mandate: '장기 인컴형 대체투자',
    tags: ['대형 생보사', '인컴형 대체'],
  },
  '경찰공제회': {
    founded: 1989, hq: '서울', aum: 6, aumAsOf: '2026년',
    summary: '경찰공무원 대상 공제회. 약 6조원 자산을 운용하며, 2026년 6월 2년 8개월 만에 CIO를 선임하고 운용 전략을 재정비 중이다.',
    altFocus: '국내외 부동산·인프라·사모대출·PEF에 위탁·블라인드펀드로 출자. 국내주식 한도를 10%→15%로 상향하는 등 포트폴리오 개편 진행.',
    mandate: '위탁 · 블라인드펀드 출자',
    tags: ['공제회', 'CIO 신규 선임', '운용전략 개편'],
  },
  '건설근로자공제회': {
    founded: 1997, hq: '서울',
    summary: '건설근로자 퇴직공제부금을 운용하는 기관. 안정성 중심의 장기 운용을 한다.',
    altFocus: '채권 중심 포트폴리오에 국내외 부동산·인프라·사모대출 등 대체투자를 위탁으로 편입.',
    mandate: '위탁 운용 중심',
    tags: ['공제회', '퇴직공제 기금'],
  },
  '대한소방공제회': {
    founded: 1991, hq: '서울',
    summary: '소방공무원 대상 공제회. 회원 복지 재원을 안정적으로 운용한다.',
    altFocus: '국내외 부동산·인프라·사모대출 등에 위탁·블라인드펀드로 참여.',
    mandate: '위탁 · 블라인드펀드 출자',
    tags: ['공제회'],
  },
  '중소기업중앙회': {
    founded: 1962, hq: '서울',
    summary: '중소기업 협동조합의 중앙기구. 소기업·소상공인 대상 노란우산공제 기금을 운용하는 대형 LP다.',
    altFocus: '노란우산공제 자산을 채권 중심으로 운용하며 국내외 사모대출·부동산·인프라·PEF 출자를 확대 중.',
    mandate: '노란우산공제 · 위탁 출자',
    tags: ['중앙회', '노란우산공제 운용'],
  },
  '신용협동조합중앙회': {
    founded: 1964, hq: '대전',
    summary: '전국 신협의 중앙기구. 조합 여유자금을 통합 운용한다.',
    altFocus: '국내외 부동산·인프라·사모대출에 위탁·블라인드펀드로 참여.',
    mandate: '블라인드펀드 출자',
    tags: ['중앙회', '상호금융 운용'],
  },
  '산림조합중앙회': {
    founded: 1962, hq: '서울',
    summary: '전국 산림조합의 중앙기구. 상호금융 여유자금을 운용한다.',
    altFocus: '부동산·인프라·사모대출 등 대체투자에 위탁으로 참여.',
    mandate: '위탁 출자',
    tags: ['중앙회', '상호금융 운용'],
  },
  '한국산업은행': {
    founded: 1954, hq: '서울 여의도',
    summary: '국책 정책금융기관. 기업금융·구조조정과 함께 인프라·PF 금융의 국내 최대 플레이어다.',
    altFocus: '인프라·에너지 PF 주선과 정책펀드(앵커) 출자, 해외 인프라·사모 딜 참여. 정책형 뉴딜펀드 등 모펀드 운용 경험 보유.',
    mandate: 'PF 주선 · 정책펀드 앵커 출자',
    tags: ['정책금융', '인프라 금융', '앵커 LP'],
  },
  '한국수출입은행': {
    founded: 1976, hq: '서울 여의도',
    summary: '공적수출신용기관(ECA). 수출·해외투자·해외자원개발 금융을 지원한다.',
    altFocus: '해외 인프라·에너지 프로젝트 금융과 선박·항공기 금융 등 실물자산 금융에 강점.',
    mandate: '프로젝트 금융 · 실물자산 금융',
    tags: ['정책금융', 'ECA', '항공기·선박 금융'],
  },
  '중소기업은행': {
    founded: 1961, hq: '서울',
    summary: '중소기업 정책금융을 담당하는 국책은행(IBK). 자회사(IBK캐피탈·IBK투자증권)와 함께 대체투자에 참여한다.',
    altFocus: '모험자본 공급과 함께 국내외 인프라·부동산·사모 딜에 PI·펀드 출자로 참여.',
    mandate: 'PI · 펀드 출자',
    tags: ['국책은행', '중기 정책금융'],
  },
  '삼성화재해상보험': {
    founded: 1952, hq: '서울',
    summary: '국내 최대 손해보험사. 장기 보험부채에 맞춘 안정적 자산운용을 한다.',
    altFocus: '해외 인프라·부동산·사모대출 등 인컴형 대체투자에 위탁·직접 출자.',
    mandate: '장기 인컴형 대체투자',
    tags: ['최대 손보사', '인컴형 대체'],
  },
  '미래에셋증권': {
    founded: 1999, hq: '서울',
    summary: '자기자본 국내 최대급 증권사. 해외 대체투자에 가장 적극적인 증권사로 꼽힌다.',
    altFocus: '해외 부동산·인프라·사모 딜을 자기자본(PI)으로 인수 후 기관에 셀다운. 글로벌 오피스·호텔 등 대형 실물 딜 경험 다수.',
    mandate: 'PI 인수 · 셀다운',
    tags: ['자기자본 최대급', '해외 딜 적극'],
  },
  '한국투자증권': {
    founded: 1974, hq: '서울 여의도',
    summary: '한국금융지주 계열 대형 증권사. IB·자산관리와 함께 대체투자 딜 주선에 활발하다.',
    altFocus: '해외 부동산·인프라·사모대출 딜 주선·인수·셀다운과 자기자본 투자 병행.',
    mandate: '딜 주선 · 인수 · 셀다운',
    tags: ['대형 IB', '딜 소싱'],
  },
  'NH투자증권': {
    founded: 1969, hq: '서울 여의도',
    summary: '농협금융지주 계열 대형 증권사. IB 부문이 강하며 대체투자 딜 주선에 활발하다.',
    altFocus: '해외 부동산·인프라 딜 인수·셀다운, 인수금융 주선, 자기자본 투자 병행.',
    mandate: '딜 주선 · 셀다운 · 인수금융',
    tags: ['대형 IB', '인수금융 강자'],
  },
  '이지스자산운용': {
    founded: 2010, hq: '서울',
    summary: '국내 최대 부동산 전문 자산운용사. 국내외 실물자산 펀드의 대표 GP다.',
    altFocus: '국내외 오피스·물류·주거 등 부동산 펀드를 설정·운용하고 해외 부동산 재간접·공동투자를 확대.',
    mandate: '부동산 펀드 설정·운용 (GP)',
    tags: ['최대 부동산 운용사', '실물자산 GP'],
  },
  '미래에셋자산운용': {
    founded: 1997, hq: '서울',
    summary: '국내 대표 글로벌 자산운용사. 해외 법인·ETF(Global X)와 함께 대체투자 펀드를 운용한다.',
    altFocus: '해외 부동산·인프라·PE 펀드 운용과 글로벌 호텔·오피스 등 실물 딜 투자 경험 다수.',
    mandate: '글로벌 펀드 운용 (GP)',
    tags: ['글로벌 운용사', '해외 실물 딜'],
  },
};

// 설립연도 (웹 검색·공개자료로 확인). 합병 연혁이 있는 곳은 통용되는 전신
// 설립연도를 사용한다. 상세 요약이 없는 기관은 유형 템플릿을 함께 쓴다.
const FOUNDED = {
  // 은행 (전신/창립 기준)
  '한국산업은행': 1954, '중소기업은행': 1961, '한국수출입은행': 1976,
  'KB국민은행': 1963, '신한은행': 1982, '하나은행': 1971, '우리은행': 1899, 'NH농협은행': 2012,
  '한국씨티은행': 2004, 'SC제일은행': 1929, '부산은행': 1967, '경남은행': 1970,
  '광주은행': 1968, '전북은행': 1969, '수협은행': 2016, 'iM뱅크': 1967,
  // 보험 (전신/창립 기준)
  '삼성생명보험': 1957, '한화생명보험': 1946, '교보생명보험': 1958, '신한라이프생명보험': 2021,
  '삼성화재해상보험': 1952, '현대해상화재보험': 1955, 'DB손해보험': 1962, 'KB손해보험': 1959,
  '메리츠화재해상보험': 1922, '한화손해보험': 1946, '롯데손해보험': 1947, '흥국생명보험': 1950,
  '동양생명보험': 1989, '미래에셋생명보험': 1988, 'KDB생명보험': 1973, '코리안리재보험': 1963,
  // 증권 (전신/창립 기준)
  '미래에셋증권': 1999, '한국투자증권': 1974, 'NH투자증권': 1969, '삼성증권': 1982,
  'KB증권': 1962, '신한투자증권': 2002, '메리츠증권': 1973, '대신증권': 1962,
  '하나증권': 1977, '키움증권': 2000, '교보증권': 1949, '신영증권': 1955,
  'IBK투자증권': 2008, '다올투자증권': 1955, '유진투자증권': 1954, '현대차증권': 1962,
  'DB금융투자': 1982, '한화투자증권': 1962,
  // 자산운용 (창립 기준)
  '미래에셋자산운용': 1997, '삼성자산운용': 1998, '한화자산운용': 1988, 'KB자산운용': 1988,
  '신한자산운용': 1996, '키움투자자산운용': 1989, 'NH아문디자산운용': 1988,
  '이지스자산운용': 2010, '마스턴투자운용': 2009, '코람코자산신탁': 2001,
  '하나대체투자자산운용': 2007, '삼성SRA자산운용': 2014, '제이알투자운용': 2008,
  // 중앙회·공제회 (창립 기준)
  '신용협동조합중앙회': 1964, '산림조합중앙회': 1962, '저축은행중앙회': 1973,
  '중소기업중앙회': 1962, '경찰공제회': 1989, '대한소방공제회': 1991, '건설근로자공제회': 1997,
  '건설공제조합': 1963, '전문건설공제조합': 1992, '엔지니어링공제조합': 2001,
  '전기공사공제조합': 1989, '한국지방재정공제회': 1987, '근로복지공단': 1995,
  '한국벤처투자': 2005,
};

// 리더십 (웹 검색 확인 · asOf 표기). 이사장/회장(CEO)·CIO 를 이름·출생연도·이력
// 까지 담는다. 인사는 자주 바뀌므로 asOf 로 확인 시점을 함께 표기한다.
const LEADERSHIP = {
  '국민연금': {
    asOf: '2026.10',
    ceo: { title: '이사장', name: '김성주', born: 1964, bio: '서울대 국사학과 졸업, 제19·21대 국회의원. 2017~2020년 16대 이사장에 이어 2025.12 제19대 이사장 재임명(임기 2028.12).' },
    cio: { title: '기금이사(CIO)', name: '이규홍', note: '2026.9.15 취임(임기 2년). 직전 사학연금 자금운용 총괄 — Mingtiandi·국내 보도 기준.' },
  },
  '한국교직원공제회': {
    asOf: '2026.11',
    ceo: { title: '이사장', name: '정갑윤', born: 1950, bio: '울산대 화학공학 졸업, 16~20대 국회의원·19대 국회부의장. 2023.12 제23대 이사장 취임, 임기 2026.12.17 만료 — 제24대 이사장 선임 절차 진행(2026.11 MTN 보도).' },
    cio: { title: '기금운용총괄이사(CIO)', name: '고재택', born: 1968, bio: '교직원공제회 주식운용팀장·대체투자2팀장·기금운용전략실장 역임. 2025.2 선임(임기 3년).' },
  },
  '대한지방행정공제회': {
    asOf: '2026.06',
    ceo: { title: '이사장', name: '김기영', bio: '고려대 지질학과·美 인디애나대 행정대학원 석사, 행정고시 38회. 충남 행정부지사·행안부 정부청사관리본부장 역임. 2026.5 선출.' },
    cio: { title: '사업이사(CIO)', name: '허장', bio: '서울대 경영학 학·석사. 삼성생명 증권사업부장·DB손해보험 투자사업본부장 역임. 2022.2 취임, 2025.4 연임.' },
  },
  '군인공제회': {
    asOf: '2026.11',
    ceo: { title: '이사장', name: '', note: '정재관 전 이사장 2026.8 퇴임, 후임 인선 진행(2026.11 딜사이트 보도).' },
  },
  '공무원연금공단': {
    asOf: '2026.10',
    ceo: { title: '이사장', name: '김우호', note: '2026.10 취임.' },
  },
  '중소기업중앙회': {
    asOf: '2026.06',
    cio: { title: '노란우산 자산운용본부장(CIO)', name: '노철규', bio: '한화생명 증권운용·대체투자사업, 한화자산운용 실물대체운용본부장 역임. 2026.6 내정(임기 2년).' },
  },
  '과학기술인공제회': {
    asOf: '2026.08',
    ceo: { title: '이사장', name: '황판식', note: '2026.8 딜사이트 보도 기준.' },
    cio: { title: 'CIO(자산운용본부장)', name: '강문필', bio: '서울대 경제학과 졸업, 우리자산운용 거쳐 과기공 기업투자실장·세마인베스트먼트 대표 역임. 2026.6 선임.' },
  },
  '사립학교교직원연금공단': {
    asOf: '2026.09',
    ceo: { title: '이사장', name: '김창수', bio: '중앙대 경영학부 교수·총장 역임, 사학연금 자산운용위원회 위원 역임. 2026.9.28 제21대 이사장 취임(임기 3년).' },
    cio: { title: '자금운용관리단장(CIO)', name: '백주현', bio: '전 공무원연금공단 자금운용단장. 2026.7 내정.' },
  },
  '한국투자공사': {
    asOf: '2026.07',
    ceo: { title: '사장', name: '박일영', note: '2026.2 실적 발표 기준.' },
    cio: { title: '투자운용본부장(CIO)', name: '이훈', born: 1969, bio: '서강대 경제·버클리 MBA, 2022.8 취임. 설립 후 첫 CIO 공개모집이 무산(2026.7)되며 이훈 체제가 당분간 유지 — 재공모 수순 전망.' },
  },
  '새마을금고중앙회': {
    asOf: '2026.06',
    ceo: { title: '중앙회장', name: '김인', born: 1952, bio: '경복고·서울대 사범대 졸업, 남대문새마을금고 이사장·중앙회 부회장 역임. 2023.12 회장 당선, 2025.12 제20대 회장 재선(임기 2026.3~2030.3).' },
    cio: { title: '자금운용부문장(CIO)', name: '윤지선', bio: '사학연금 출신. 약 100조원 자금운용을 총괄, 연임 유력.' },
  },
  '경찰공제회': {
    asOf: '2026.07',
    cio: { title: 'CIO(금융투자이사)', name: '강승오', bio: '전 신한투자증권 강북영업본부장. 2026.6 대의원회 선출·경찰청 승인(임기 2년), 2년 8개월 CIO 공백 해소.' },
  },
};

// ── 로스터 로드 → 프로필 생성 ───────────────────────────────────
const roster = JSON.parse(await readFile(new URL('../institutions.json', import.meta.url), 'utf8')).institutions;
const profiles = {};
let curatedCount = 0;
// 기관장(이사장·회장·사장) 취임·퇴임 보도(insights.execs 의 HEAD)를 리더십에 반영한다. 2026-12: 사학연금 김창수·공무원연금 김우호 이사장
// 취임이 인사 목록에는 있는데 프로필에는 옛 이름이 남아 있었다. 인사 목록은 오래된 것부터 빠지므로, 한 번 반영한 것은 지난 프로필에서 이어받는다.
function applyHead(p, name) {
  const base = p.leadership || null, old = PREV[name] && PREV[name].leadership && PREV[name].leadership.ceo;
  const L = (INSIGHTS.execs || []).filter((x) => x.inst === name && x.role === 'HEAD' && !/^부|본부장|부문장|관리대표/.test(x.title)).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  const IN = /선임|연임|내정|영입|이동|승진/, at = (x) => String(x.ts || '').slice(0, 7).replace('-', '.');
  const inn = L.find((x) => IN.test(x.action) && !/직무대행/.test(x.title)), out = L.find((x) => x.action === '퇴임');
  const since = (base && base.ceoAt) || (base && base.ceo && base.asOf) || '';
  let ceo = null;
  if (inn && at(inn) >= since) ceo = { title: inn.title.replace(/^제\d+대\s*/, ''), name: inn.person, note: `${at(inn)} ${inn.action} — 기사 기준(${inn.source || '뉴스'})${inn.prev ? ` · 전 ${inn.prev}` : ''}`, auto: true, at: at(inn) };
  else if (out && at(out) >= since && base && base.ceo && base.ceo.name === out.person) ceo = { title: base.ceo.title, name: '', note: `${out.person} 전 ${base.ceo.title.replace(/^신임\s*/, '')} ${at(out)} 퇴임 — 기사 기준(${out.source || '뉴스'})`, auto: true, at: at(out) };
  else if (old && old.auto && old.at >= since) ceo = old;
  if (!ceo || (base && base.ceo && ceo.name && base.ceo.name === ceo.name)) return;
  p.leadership = { ...(base || { cio: null }), asOf: base && base.asOf > ceo.at ? base.asOf : ceo.at, ceo };
}
// 리더십(이사장/CEO·CIO) 구조를 프로필에 붙인다.
function attachLeadership(p, name) {
  const L = LEADERSHIP[name];
  if (L) p.leadership = { asOf: L.asOf || UPDATED, ceo: L.ceo || null, cio: L.cio || null, ...(L.ceoAt ? { ceoAt: L.ceoAt } : {}) };
  // 기사에서 확인된 CIO 선임(insights.json)이 프로필과 다르면 자동 반영 — 수집기가 3시간마다, 이 생성기가
  // 매주(lp-refresh) 돈다. 사람이 검증한 이름과 같으면 그대로 두고, 다르면 '기사 기준'으로 표시해 덮는다.
  // 기사 기준 CIO 는 인사 기사 판독(lp-people.mjs → insights.peopleAt) 결과만 쓴다 — 예전 정규식 추출은 이전 직장을 새 기관으로
  // 잡아(2026-11: KIC 신임 CIO 신민식이 한화생명·국민연금 CIO 로, 전 KIC CIO 이훈이 수출입은행 CIO 로) 검증된 이름을 덮었다.
  // 기사 달이 검증 기준일(asOf)보다 이르면 검증 쪽이 더 새 정보이므로 덮지 않는다(과거 1년 보강분 대비).
  applyHead(p, name);
  const c = INSIGHTS.peopleAt ? (INSIGHTS.cios || []).find((x) => x.inst === name && x.status === '선임' && x.person) : null;
  const ym = c ? String(c.ts || '').slice(0, 7).replace('-', '.') : '';
  const oldCio = PREV[name] && PREV[name].leadership && PREV[name].leadership.cio;
  const cioAt = L && L.cio ? L.asOf : '';                              // 대표 인사만 새로 반영해 asOf 가 올라간 경우에도 CIO 는 자기 기준일로 견준다
  if (!c && oldCio && oldCio.auto && oldCio.at && oldCio.at >= cioAt && (!L || !L.cio || L.cio.name !== oldCio.name)) p.leadership = { ...(p.leadership || { ceo: null, asOf: oldCio.at }), cio: oldCio };
  if (c && ym && !(cioAt && ym < cioAt) && (!p.leadership || !p.leadership.cio || p.leadership.cio.name !== c.person)) {
    const bg = c.background ? (c.background === '내부' ? ' · 내부 출신' : ` · 전 ${c.background}`) : '';
    p.leadership = { ...(p.leadership || { ceo: null }), asOf: p.leadership && p.leadership.asOf > ym ? p.leadership.asOf : ym,
      cio: { title: (p.leadership && p.leadership.cio && p.leadership.cio.title) || c.title || 'CIO', name: c.person, note: `${ym} 선임 — 기사 기준(${c.source || '뉴스'})${bg}`, auto: true, at: ym } };
  }
  return p;
}
const ALLOC = await readFile(new URL('../allocations.json', import.meta.url), 'utf8').then(JSON.parse).catch(() => ({ institutions: [] }));
const dot = (d) => String(d || '').replace(/-/g, '.');
// 운용자산을 최신 확인값으로 — 비중 표(institutions)가 있으면 그 값, 없으면 총자산 기사(aums)
function attachAum(p, name) {
  const a = (ALLOC.institutions || []).find((x) => x.name === name), b = (ALLOC.aums || {})[name];
  if (a && a.aum != null) { p.aum = a.aum; p.aumAsOf = a.aumAsOf || a.asOf || p.aumAsOf; }
  else if (b && b.aum != null) { p.aum = b.aum; p.aumAsOf = b.asOf; p.aumSrc = { name: b.source, url: b.sourceUrl, s: b.s }; }
  const at = [a && a.checkedAt, b && b.checkedAt].filter(Boolean).map(dot).sort().pop();
  if (at) p.updatedAt = at;
  return p;
}
const PREV = await readFile(new URL('../lp-profiles.json', import.meta.url), 'utf8').then((t) => JSON.parse(t).profiles).catch(() => ({}));
const INSIGHTS = await readFile(new URL('../insights.json', import.meta.url), 'utf8').then(JSON.parse).catch(() => ({}));

for (const inst of roster) {
  const { name, type } = inst;
  const eng = engByName[name] || '';
  const cur = CURATED[name];
  let p;
  if (cur) {
    curatedCount++;
    p = {
      eng: cur.eng || eng,
      ...cur,
      curated: true,
      updatedAt: CURATED_DATES[name] || UPDATED,
      textAt: CURATED_DATES[name] || UPDATED,
    };
    attachAum(p, name);
    p.asOf = p.aumAsOf ? `${p.aumAsOf} 공시·보도 기준` : '기관 공시·연차보고서 기준';
  } else {
    const t = TYPE_TEMPLATE[type] || TYPE_TEMPLATE['자산운용사'];
    p = {
      eng,
      summary: t.summary,
      altFocus: t.altFocus,
      mandate: t.mandate,
      tags: t.tags,
      curated: false,
      updatedAt: UPDATED,
      asOf: `${UPDATED} 기준 · 업권 유형(${type}) 일반 정보`,
    };
    if (FOUNDED[name]) p.founded = FOUNDED[name];
  }
  profiles[name] = attachLeadership(p, name);
}

const updatedAt = dot(ALLOC.checkedAt) || UPDATED;
const data = {
  updatedAt,
  note: 'Placement agent 관점의 국내 LP 프로필. 주요 LP 는 검증된 상세 프로필(curated:true), 그 외는 업권 유형 기준 일반 프로필(curated:false). 설립연도·운용 성격은 공개 자료 기준이며, AUM·CIO·대체투자 배분·관련 기사는 앱에서 뉴스·공시(insights.json·allocations.json·news.json)로 자동 반영됩니다. 각 프로필의 updatedAt(갱신일)·asOf(정보 기준)를 함께 표기합니다.',
  count: Object.keys(profiles).length,
  curatedCount,
  profiles,
};
await writeFile(new URL('../lp-profiles.json', import.meta.url), JSON.stringify(data, null, 0));
console.log(`lp-profiles.json: ${data.count} profiles (${curatedCount} curated, ${data.count - curatedCount} type-based), updatedAt ${updatedAt}`);
