# 데일리 스크리닝 메일 렌더러

`render.py` — '글로벌 대체투자 GP·LP 데일리 스크리닝' 메일(매일 07:00 KST, 예약 작업이 발송)의 디자인을 고정하는 렌더러.
예약 작업 프롬프트의 render.py 원문을 그대로 옮긴 것이다(2026-12-21, 매일 다시 받아 적다 생기는 전사 오류를 없애려고 저장소에 둠).

    python3 scripts/daily/render.py <작업 폴더>/data.json   # 작업 폴더(저장소 밖)에서 실행

출력(실행한 폴더에): `KB_GIS_Alts_Daily_YYYYMMDD.html`(첨부) · `email.html`(본문) · `body.txt` · `att.b64`.
data.json 스키마·수집 규칙·수신자는 예약 작업 프롬프트에 있다(수신자 주소는 저장소에 두지 않는다).
디자인을 바꿀 때만 이 파일을 고친다.

## feed.mjs — 앱 수집 기사에서 후보 뽑기

메일의 1순위 소스. 앱이 3시간마다 모은 `news.json` 에서 대상 GP 75곳·한국 LP·국내 규제 기사를 구간별로 추리고, 같은 소식은 한 줄로 묶는다.
웹 검색 색인은 하루 이상 늦어 당일 기사가 거의 안 나오므로(2026-12-22 확인), 웹 검색은 이 목록이 비어 있는 대상을 보완하는 데 쓴다.

    node scripts/daily/feed.mjs --out <작업 폴더>/feed.md      # 오늘(KST) 기준. --date YYYY-MM-DD 로 날짜 지정
    node scripts/daily/feed.mjs --show <기사 id> …            # 기사 전문·주소
    node scripts/daily/feed.mjs --selftest

대상 기관을 바꾸면 여기의 `MAJOR`·`GENERAL` 과 `scripts/collect-news.mjs` 의 검색어 (23)·(23-3) 을 함께 고친다.
