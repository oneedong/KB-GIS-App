# KB GIS Market — Claude 작업 메모

공개 저장소 + GitHub Pages(main). 화면 소스는 `src/*.tsx` → `npm run build`(tsc → `js/`, `scripts/sw-version.mjs` 가 `sw.js` CACHE 버전 계산). 배포는 `DEPLOY.md`.

## 디자인은 항상 KB GIS 와 같게 (사용자 요청 2026-12-24)
- 자매 앱 `oneedong/KB-GIS-Meeting-Note`(KB GIS)와 **글자까지 같은 파일**: `kb.css`·`relo.js`·`relo.css`·`gpk.js`·`gpk.css`·`fonts/`·`scripts/same-design.mjs`. **원본은 이 저장소**.
- 바꾸는 순서: 이 저장소의 `kb.css` 등을 고침 → `npm run build` → `node tests/smoke.mjs` → 같은 파일을 KB GIS 로 복사(그쪽 `sw.js` CACHE 도 올림) → `node scripts/same-design.mjs <KB GIS 폴더>` → 이 저장소 먼저 push, 이어서 KB GIS push.
- 화면은 `src/ui.tsx` 부품(= `kb.css` 의 `.k-*`)으로 만든다. 한 앱에만 새 모양·새 색을 만들지 않는다.
- 원칙(2026-12-24 다시 잡음, 사용자 요청: 'AI 티가 너무 나'): 어두운 왼쪽 메뉴 | 목록 면(`--pane`) | 흰 내용 — 면으로 나누고 상자·그림자·제목 아래 선은 쓰지 않는다. 글꼴 IBM Plex Sans KR(`fonts/`, OFL) 400·600·700, 크기 26·18·15·14·13(`ui.tsx` `F` 가 사이 값을 맞춤).
  노랑은 '지금 고른 것·꼭 볼 것'에만. 상태 = 노랑의 진하기로 채운 이름표(`Tag` → `.k-v`), 짧은 이름표 여럿은 간격으로만 나눔(`Mt`·`Dots`). 제목 위에 작은 글자를 얹지 않고 제목 아래 한 줄로. 색은 `kb.css` 맨 위 변수로만.
  이모지·장식 화살표·작은 색 네모·세로 구분선·번호 상자·되풀이되는 정보·쓰는 법 설명 문장은 넣지 않는다. 자세한 것은 `kb.css` 머리말과 KB GIS 의 `docs/UI.md`.
- 두 앱은 주소(`oneedong.github.io`)를 함께 써서 캐시 목록도 하나다 — `sw.js` 는 자기 이름(`kbgis-`)만 치운다. 글꼴 캐시 `kb-font-1` 은 두 앱 공용 이름.

## 점검
- `node tests/smoke.mjs`('스모크 테스트 통과')·`node tests/network.mjs`('네트워크 테스트 통과'). 설치된 Chromium 을 쓰려면 `CHROMIUM_PATH=/opt/pw-browsers/chromium`.
- 자동 수집 커밋이 잦다 — 시작할 때와 push 전에 `git fetch origin && git rebase origin/main`, 겹치면 `js/`·`sw.js` 는 다시 빌드해서 맞춘다.
