# 데일리 스크리닝 메일 렌더러

`render.py` — '글로벌 대체투자 GP·LP 데일리 스크리닝' 메일(매일 07:00 KST, 예약 작업이 발송)의 디자인을 고정하는 렌더러.
예약 작업 프롬프트의 render.py 원문을 그대로 옮긴 것이다(2026-12-21, 매일 다시 받아 적다 생기는 전사 오류를 없애려고 저장소에 둠).

    python3 scripts/daily/render.py <작업 폴더>/data.json   # 작업 폴더(저장소 밖)에서 실행

출력(실행한 폴더에): `KB_GIS_Alts_Daily_YYYYMMDD.html`(첨부) · `email.html`(본문) · `body.txt` · `att.b64`.
data.json 스키마·수집 규칙·수신자는 예약 작업 프롬프트에 있다(수신자 주소는 저장소에 두지 않는다).
디자인을 바꿀 때만 이 파일을 고친다.
