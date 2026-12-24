# KB GIS Market — Claude 작업 메모

공개 저장소 + GitHub Pages(main). 화면 소스는 `src/*.tsx` → `npm run build`(tsc → `js/`, `scripts/sw-version.mjs` 가 `sw.js` CACHE 버전 계산). 배포는 `DEPLOY.md`.

## 디자인은 항상 KB GIS 와 같게 (사용자 요청 2026-12-24)
- 자매 앱 `oneedong/KB-GIS-Meeting-Note`(KB GIS)와 **글자까지 같은 파일**: `kb.css`·`relo.js`·`relo.css`·`gpk.js`·`gpk.css`·`scripts/same-design.mjs`. **원본은 이 저장소**.
- 바꾸는 순서: 이 저장소의 `kb.css` 등을 고침 → `npm run build` → `node tests/smoke.mjs` → 같은 파일을 KB GIS 로 복사(그쪽 `sw.js` CACHE 도 올림) → `node scripts/same-design.mjs <KB GIS 폴더>` → 이 저장소 먼저 push, 이어서 KB GIS push.
- 화면은 `src/ui.tsx` 부품(= `kb.css` 의 `.k-*`)으로 만든다. 한 앱에만 새 모양·새 색을 만들지 않는다.
- 원칙: 흰 지면 한 장, 상자·그림자·색 바탕 대신 여백과 가는 선. 노랑은 '지금 고른 것·꼭 볼 것'에만. 제목은 크기와 굵기로, 하부 항목은 이름표 칸 | 내용 칸. 기준 화면 = 지방이전 지도.
  짧은 이름표 여럿은 가운뎃점 대신 가는 세로선(`ui.tsx` `Mt`·`Dots`, `kb.css` `.k-mt`·`.k-tags`). 제목 위에 작은 글자를 얹지 않고 제목 아래 한 줄로. 색은 `kb.css` 맨 위 변수로만.
  이모지·장식 화살표·번호 상자·되풀이되는 정보·쓰는 법 설명 문장은 넣지 않는다. 자세한 것은 `kb.css` 머리말과 KB GIS 의 `docs/UI.md`.

## 점검
- `node tests/smoke.mjs`('스모크 테스트 통과')·`node tests/network.mjs`('네트워크 테스트 통과'). 설치된 Chromium 을 쓰려면 `CHROMIUM_PATH=/opt/pw-browsers/chromium`.
- 자동 수집 커밋이 잦다 — 시작할 때와 push 전에 `git fetch origin && git rebase origin/main`, 겹치면 `js/`·`sw.js` 는 다시 빌드해서 맞춘다.
