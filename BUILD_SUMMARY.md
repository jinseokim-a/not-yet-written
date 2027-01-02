# BUILD SUMMARY — 아직 없는 문서 (GenRank.com 개발·영상 공모전 2027, 개발 트랙)

작성: 2026-12-27 (KST) · 작성자: 김진서 (단독 명의)
근거 문서: `../PRD.md`(v1.0, 2,560줄), `../00-official-facts.md`
작업 폴더: `/workspace/contests/genrank-dev-2027/app`

## 1. 한 줄 결과

PRD의 「아직 없는 문서」를 의존성 0개의 Node.js 22 앱으로 구현했다. 저장 스냅샷(없으면 분리된 가상의 예시 스냅샷)에서
서버 렌더링으로 첫 화면·분야·이름·질문·소개·상태 페이지를 만들고, GenRank.com API v2 갱신 파이프라인(`src/server/genrank.mjs`·`refresh.mjs`),
한국어 위키백과·위키데이터 대조(`src/server/wikimedia.mjs`), 준비 시점 재확인 API, 위키 문법 뼈대 복사와 편집 창 링크까지 붙였다.
실제 GenRank.com API 키가 아직 없어 **실응답 갱신은 실행하지 않았고, 화면은 "가상의 예시 데이터" 배너가 붙은 예시 스냅샷으로 검증했다.**

## 2. 구현 파일

```
app/
├─ package.json  package-lock 없음(의존성 0)  .gitignore  .dev.vars.example  LICENSE  README.md
├─ server.mjs                       로컬 HTTP 서버 진입점(.dev.vars 읽기)
├─ config/
│  ├─ fields.mjs                    분야 12개(실제 GenRank key) + 분야별 뼈대 문단 제목
│  └─ thresholds.mjs                M≥5, D≥2, 10개, 3개, 5개, 95%, 한도 예비분 10% 등
├─ src/core/
│  ├─ text.mjs                      NFC·조사(은/는·이/가)·HTML 이스케이프·외부 문자열 정제·KST 표기
│  ├─ count.mjs                     M·T 합(null은 0으로 바꾸지 않음), 필드별 집계
│  ├─ match.mjs                     문서 유무 판정 규칙 1~9
│  ├─ sources.mjs                   URL 정규화·등록 도메인·출처 후보(공식 사이트·위키 제외)·D
│  ├─ evidence.mjs                  (2차 개선) 인용 도메인·페이지 종류·분야·전체 집계
│  ├─ change.mjs                    새로 나온 이름·채워짐·방법론 major 비교
│  ├─ skeleton.mjs                  위키 문법 뼈대, 제목 치환, 편집·열람·역링크·GenRank 원문 URL
│  ├─ copy.mjs                      F1~F5 문장, 상태 문구 5종+재확인 문구, 출처·주의 상수
│  └─ quota.mjs                     KST 일요일, 다음 측정일, 오류별 재시도 결정, 분당 제한기, 한도 예비분
├─ src/server/
│  ├─ genrank.mjs                   Authorization 헤더를 만드는 유일한 파일. 429 Retry-After·재시도·ETag·한도
│  ├─ wikimedia.mjs                 위키백과 제목/넘겨주기/동음이의·백링크, 위키데이터 검색/항목, 재확인
│  ├─ store.mjs                     스냅샷(최근 8개)·ETag 캐시·갱신 로그, SNAPSHOT_PATH/최신 live/예시 순 로드
│  ├─ refresh.mjs                   주간 갱신 파이프라인(게시 조건·실패 시 이전 에디션 유지)
│  ├─ render.mjs                    HTML 렌더(레이아웃·홈·분야·전체 분야·이름·질문·소개·상태·404·500·sitemap·robots·OG SVG)
│  └─ app.mjs                       dispatch 라우터 + HTTP 핸들러 + /api/wiki-check
├─ src/client/
│  ├─ styles.css                    PRD 9절 토큰(#E6ECE8/#FCFDFB/#17211C/#B0281F/#17633F/#1F4E79…), 375 우선 2단 1440
│  └─ app.js                        재확인(1.2초 늦음 문구)·출처 체크→뼈대 갱신·복사(실패 시 글상자)·준비 중 목록(localStorage)
├─ src/fixtures/snapshot.example.json   가상의 예시 스냅샷(12분야 153이름, 63 빈 문서, 36질문, D≥2 35개)
├─ scripts/
│  ├─ build-fixture.mjs             예시 스냅샷 결정적 생성기
│  ├─ refresh.mjs                   갱신 CLI(키 없음 안내 exit 2, 일요일 호출 0회)
│  ├─ export-static.mjs             dist/ 정적 배포본(약 410파일: HTML·OG SVG·sitemap·robots·names.json·_headers·404)
│  ├─ check-copy.mjs                금지 문구·디자인 패턴·미채움 표식·그림 문자 검사
│  ├─ check-secrets.sh              grk_ 키 형태 문자열 검사(작업 파일·dist·data)
│  └─ smoke.mjs                     배포/로컬 스모크(14항목)
├─ functions/api/wiki-check/[slug].js   Cloudflare Pages Function(정적 배포본의 준비 시점 재확인)
├─ .github/workflows/weekly-refresh.yml 평일 15분 크론 갱신 + 정적 export + Pages 배포 템플릿
├─ tests/                           core·fixture·genrank·wikimedia·refresh·render + index.js (185 테스트, 4차 개선 시점)
└─ dist/                            예시 스냅샷으로 만든 정적 배포본(생성물, .gitignore)
```

## 3. PRD P0 대비 완료율

| 번호 | 기능 | 상태 | 근거 |
|---|---|---|---|
| P0-1 | 빈 문서 한 장(첫 HTML에 이름·F1·측정 주·두 원문 링크) | 완료 | `render.mjs` `renderHomePage`/`renderSheetMain`, QA "홈 h1…" 8항목, 375×812 주 버튼 위치 통과 |
| P0-2 | 분야 12개 `/f/{key}`, JS 없이 동작 | 완료 | `config/fields.mjs` 실제 key 12개, QA 칩 클릭·JS 끔 통과 |
| P0-3 | 위키백과 대조(규칙 1~9, 실패→확인 필요, 대조 시각) | 완료(자동 대조 실서버 확인, 규칙은 단위 테스트) | `core/match.mjs`, `server/wikimedia.mjs`, `/api/wiki-check` 실호출 200 `ok:true, status:'none'` 확인(12-27 22:31 KST), 대조 시각 표시 |
| P0-4 | 준비지(버튼 1번, 출처 제목·도메인·질문 링크, 공식 사이트·위키 제외) | 완료 | `/n/{slug}` `renderPrepSection`, QA 체크박스 3개·제목·링크 확인 |
| P0-5 | 준비 시점 재확인(문서 생김 감지·1.2초 늦음·실패 문구) | 완료 | `app.js` `runRecheck`, QA 늦음/실패/문서 생김 3종 통과 |
| P0-6 | 뼈대 복사(체크한 출처만, 본문 문장 없음, 실패 시 글상자) | 완료 | `core/skeleton.mjs` + `app.js`, QA 클립보드 내용 비교·글상자 통과 |
| P0-7 | 편집 창 링크(한글·공백·기호 정확 전달, D<2 숨김) | 완료 | QA href 정확 비교, D<2 테스트 |
| P0-8 | 이어 줄 문서(문서 있는 이름만, 같은 답변 안내) | 완료 | `renderPrepSection` neighbors, QA·단위 테스트 |
| P0-9 | 주간 변화(새로 나온 이름, 채워짐) | 완료 | `core/change.mjs`, `refresh.mjs`, 홈·분야 표시, fixture에 `new_name_ids` 18개 |
| P0-10 | 준비 중 목록(새로 고침 유지, 서버 전송 없음, 한 번에 지우기) | 완료 | `app.js` localStorage, QA 3항목 통과 |
| P0-11 | 이름·분야·질문 페이지 고유 title/desc/og/canonical, sitemap 200 | 완료 | QA 및 단위 테스트, 정적 배포본 스모크 14/14 |
| P0-12 | 상태 화면 5종(빈 결과·늦음·API 오류·이전 주·한도 소진) | 완료 | 단위 테스트 4종 + QA 늦음·오류·빈 결과(가짜 스냅샷) |
| P0-13 | 주간 갱신 배치(completed 확인·일요일 0회·실패 시 이전 유지) | 구현·모의 테스트 완료 (실 API 미검증) | `refresh.mjs` + `tests/refresh.test.mjs` 5묶음 |
| P0-14 | 출처 표시·원문 링크·측정 주 | 완료 | 모든 페이지 푸터·OG SVG·데이터 옆 표기, QA·단위 테스트 |
| P0-15 | 키 보안(서버 환경변수만, 저장소·번들·HTML·로그 0건) | 완료 | `check-secrets.sh` 통과, `genrank.mjs` 한 곳에서만 Authorization 생성, 스냅샷에 키 없음 테스트 |

P1 항목(빈 문서 그림 PNG 저장, Web Share, RSS, 잘못된 대조 알리기 이슈 링크)은 이번 단계에서 하지 않았다(웹 공유는 `navigator.share`가 있으면 공유 창을 여는 수준만 구현).

## 4. 검증 결과 (2026-12-27 KST)

| 검증 | 명령 | 결과 |
|---|---|---|
| 단위·계약·배치·렌더·HTTP | `node --test tests/index.js` | **185 / 185 통과**, 실패 0 — 4차 개선 시점(2026-12-29). 기존 180 + 새 5 |
| 브라우저 E2E (Playwright Chromium 159) | `python3 qa/qa_e2e.py` | **49 / 49 통과**, 실패 0 — 375×812·1440×900·320/375/390/430 가로 넘침 0·JS 끔 포함 |
| 동적 서버 스모크 | `node scripts/smoke.mjs http://localhost:8787` | 14 / 14 통과 |
| 정적 배포본 스모크 | `python3 -m http.server 8788 -d dist` + `node scripts/smoke.mjs http://localhost:8788` | 14 / 14 통과 (파일 약 410개, 3.7MB) |
| 문구·디자인 금지 검사 | `node scripts/check-copy.mjs` | 통과 (0건) |
| 키 노출 검사 | `bash scripts/check-secrets.sh` | 통과 (`grk_`+긴 문자열 0건) |
| 금지어 검사 | `grep -rniE '<조각으로 구성한 패턴>' app` | **0건** (경로·내용·테스트·JSON 포함) |
| 실제 위키백과 재확인 API | `GET /api/wiki-check/fx-products-baby-boardgames-01` | 200, `{"ok":true,"status":"none",…}` — 실 MediaWiki API 응답 확인 |
| `npm run refresh` (키 없음) | `node scripts/refresh.mjs` | "GENRANK_API_KEY가 설정되지 않았다…" 안내, exit 2, 호출 0회 |
| `npm run refresh` (가짜 키, 일요일) | `GENRANK_API_KEY=... node scripts/refresh.mjs` | 일요일(KST) 안내, exit 0, fetch 0회 |

- 스크린샷(`../qa/`): `01-home-375.png`, `01-home-375-full.png`, `02-field-375.png`, `03-name-prep-375.png`, `03-name-prep-375-full.png`, `04-home-1440.png`, `05-name-prep-1440.png`, `06-question-375.png`, `07-status-375.png`, `08-nojs-home-375.png`
- E2E 결과 JSON: `../qa/qa-e2e-result.json` (49항목 이름·통과 여부·상세)

## 5. 이번 단계에서 하지 않은 것 / 남은 작업

1. **GenRank API 키 발급·설정** (김진서 본인): `https://www.genrank.com/contest` 참가 등록은 되어 있으나 API 키가 볼트에 없다. `https://www.genrank.com/api-key`에서 발급 → `.dev.vars`의 `GENRANK_API_KEY=`에 넣는다(저장소 커밋 금지).
2. **첫 실제 갱신** (평일 09:00~11:59 KST, 일요일 불가): `npm run refresh` → `data/snapshots/latest.json`(mode live) 생성. 실응답이 PRD 7.1/계약 테스트의 필드와 같은지 첫 호출에서 확인하고, 다르면 `src/server/refresh.mjs`의 어댑터만 고친다. 게시 조건(12분야·95%·D≥2 1개)과 하루 호출 예산(≤529건)을 로그로 확인한다.
3. **첫 화면·분야 첫 이름 직접 대조**: 갱신 뒤 `/status`와 화면의 첫 이름을 한국어 위키백과에서 사람이 직접 확인하고, 필요하면 `names[id].wiki.checked_by_hand = true`로 표시한다.
4. **공개 GitHub 저장소**: `app/`을 저장소 루트로 초기 커밋(예: `jinseokim-a/not-yet-written` 공개). `.gitignore`가 `.dev.vars`·`data/`·`dist/`를 제외한다. 제출할 커밋 주소를 기록한다.
5. **Cloudflare Pages 배포**: `PUBLIC_SITE_URL=https://<project>.pages.dev PUBLIC_REPO_URL=<저장소> npm run export` → `npx wrangler pages deploy dist --project-name=not-yet-written --branch=main`. Pages Functions(`functions/api/wiki-check/[slug].js`)가 함께 올라간다. 로그인하지 않은 브라우저·휴대폰에서 `/`, `/n/…`, `/api/wiki-check/…` 확인.
6. **주간 갱신 자동화**: GitHub Actions 비밀값 `GENRANK_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`와 변수 `PUBLIC_SITE_URL` 설정. `.github/workflows/weekly-refresh.yml`이 평일 15분마다 갱신·export·배포한다.
7. **시연 영상**(2분 50초 계획, PRD 13절)과 **작품 소개 글**(최대 3곳), **GenRank 최종 제출**(배포 주소·커밋 주소·영상 주소·작품 설명·도구 표기).
8. (선택) OG 이미지 PNG 생성, 빈 문서 카드 1080×1350 PNG 저장(P1-1), RSS(P1-3).

## 6. 만든 방법

- AI 코딩 도구: Claude (Anthropic) — Claude Code `claude-opus-5-6` (effort: medium). 기획·PRD·코드·테스트·문서에 사용. 서비스 안에서 언어 모델을 호출하지 않는다.
- 빌드 로그: `../build-prompts/`(단계별 지시서), `../build-logs/`(Claude Code 출력·오류).
- 의존 패키지 0개, 외부 글꼴·스크립트 0개.

## 7. 2026-12-28 실데이터 갱신 및 공개 배포

- GenRank.com API v2 실호출로 **2026-12-27 주 측정** 스냅샷(`data/snapshots/latest.json`, mode `live`)을 게시했다. 게시 조건(분야 12개, 위키 대조 95% 이상, 출처 도메인 D≥2 빈 문서 1개 이상)을 통과했다.
- 결과: 분야 12개(각 50이름) · 고유 이름 **580개** · 빈 문서 **148개**(그중 D≥2 69개) · 질문 54개 · 이번 주 새로 나온 이름 34개 · 채워짐 0개.
- 문서 유무 대조: 있음 306, 넘겨주기 77, 동음이의 42, 확인 필요 7, 없음 140, 다른 언어판만 8.
- 실 API 호출: GenRank 요청 190회(분야 48 + overview 86 + 질문 결과 54 + runs·categories 2), 일일 한도 1,000 중 남은 한도 800. 실패 없음. 위키데이터 검색에서 429가 나와 Retry-After 동안 쉬었다.
- 공개 저장소: https://github.com/jinseokim-a/not-yet-written (`app/`이 루트, `data/`·`dist/`·`.dev.vars`는 올리지 않는다)
- 배포: Cloudflare Pages `not-yet-written` → https://not-yet-written.pages.dev (정적 `dist/` + Pages Function `/api/wiki-check/[slug]`)
- 주간 자동화 템플릿은 GitHub 연결 토큰에 `workflows` 권한이 없어 `.github/workflows/weekly-refresh.yml` 경로로 바로 올리지 못하고 같은 내용을 `.github/weekly-refresh.yml.example`로 올려 두었다. Actions를 켤 때 `.github/workflows/weekly-refresh.yml`로 복사하고 비밀값(`GENRANK_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`)과 변수(`PUBLIC_SITE_URL`)를 넣는다.
- 검사 결과: `node --test tests/index.js` **180/180**(2차 개선 시점) · `bash scripts/check-secrets.sh` 통과(키 형태 0건, data/ 포함) · 금지어 4종(대소문자 무시) src·config·README·BUILD_SUMMARY·dist·배포 HTML 0건. `check-copy`는 src·config·README·BUILD_SUMMARY에서 0건이고, 배포 HTML에서는 14건이 걸렸다 — 모두 GenRank.com 인용 페이지의 실제 제목에 들어 있던 그림문자 8건과 특정 금지 문구 6건(중복 포함; 예: kocca.kr의 게임쇼 일정 제목, YouTube 제목)으로, 이 서비스가 쓴 문구가 아닌 외부 인용문이라 PRD 10.6에 따라 사람이 읽고 그대로 두었다.
- 배포 후 확인: 비로그인 HTTP `GET /` 200, `/n/스팟-잇/` 200, `/api/wiki-check/스팟-잇` 200 `{"ok":true,"status":"none"}`, 없는 slug 404. 프로덕션 대상 `node scripts/smoke.mjs https://not-yet-written.pages.dev` **14/14** 통과. 스크린샷 `../qa/live-home.png`, `../qa/live-name-prep.png`(전체 높이 `-full.png` 포함).
- 첫 화면·분야 첫 이름을 한국어 위키백과에서 직접 대조: 스팟 잇!(없음) · 할리갈리(있음) · 설악산(있음) · 기생충→기생생물(넘겨주기) · 우봉고·펭귄 얼음 깨기(없음) 모두 자동 대조와 일치.

## 8. 2026-12-28 2차 개선 (R2 — Claude Code claude-opus-5-6, effort high)

- 바꾼 파일: `src/core/evidence.mjs`(새 파일), `src/server/render.mjs`, `src/client/styles.css`, `tests/render.test.mjs`, `README.md`, `BUILD_SUMMARY.md`, `docs/screenshots/*.png`(8장).
- 근거: 홈·분야·이름의 원고면에 근거 장부(`dl.ledger`)를 두고, 홈·분야에는 옆판(`aside.evidence-side`)으로 인용 출처·질문·이번 주 대조 결과·다시 오면 달라지는 것을 보여 준다.
- 분야·이름·질문 페이지: 분야 장부와 질문 목록, 인용 도메인·페이지 종류별 건수, 처음 빈 문서로 잡힌 주, 분야·이름·질문별 GenRank.com 원문 링크를 더했다.
- 디자인: 모바일은 상단 막대 고정, 분야 칩 한 줄, 첫 화면 안의 주 버튼, 위아래로 쌓은 장부. 데스크톱 홈·분야는 원고면과 360px 옆판의 2단이다.
- 지시서: `../build-prompts/r2_s1_evidence.md`, `r2_s2b_design.md`, `r2_s3_readme.md`.
- 테스트: `node --test tests/index.js` **180/180** 통과(기존 171 + 새 9). `bash scripts/check-secrets.sh` 통과.
- `node scripts/check-copy.mjs`: src·config·README·BUILD_SUMMARY 0건. `dist/`의 14건은 7절에 적은 외부 인용 제목이라 그대로 두었고, 이 때문에 명령 자체는 종료 코드 1을 낸다.
- 배포: https://not-yet-written.pages.dev (2026-12-27 주 측정 스냅샷).
- 화면 캡처: `docs/screenshots/{mobile,desktop}-{home,field,name,question}.png`. `../qa/shoot_r2.py`로 배포 주소를 찍었고, 8화면 모두 가로 넘침 0, 콘솔·페이지 오류 0건이었다.
- 남은 점: 갱신이 실패해도 저장본에는 실패 상태가 적히지 않아 API 오류·한도 소진 배너는 실제 실패 때 뜨지 않는다. 실패는 지난 측정 주 배너와 `/status` 기록으로만 보인다.

## 9. 2026-12-31 5차 개선 (R5 — Claude Code claude-opus-5-6, effort high)

- 바꾼 파일: `src/server/render.mjs`, `src/server/app.mjs`, `src/client/app.js`, `src/client/styles.css`, `src/core/copy.mjs`, `scripts/export-static.mjs`, `tests/render.test.mjs`, `README.md`, `BUILD_SUMMARY.md`.
- 새 기능 3개: 빈칸 카드 `/card/{slug}.svg`(1080×1350, 빈 문서 148개), 주간 빈칸 피드 `/feed.xml`(RSS 2.0, 새 이름 34개), 첫 화면 이름·질문 찾기(`/data/search.json`, 이름 580개·질문 54개). 3절에서 하지 않았다고 적은 RSS는 여기서 만들었다.
- 문서: README 앞에 375px 글자 배치도, 색·글꼴·크기·여백 표, CSS 발췌를 싣고, 페이지별 제목·설명·공유 그림 표와 저장·갱신·오류 처리 코드 발췌를 더했다.
- 문구: 위키 편집자의 여는 순간을 "수요일 밤 10시, 퇴근 뒤 위키백과 편집 창을 열었는데 쓸 주제가 없을 때"로 바꾸고 `/about`과 README를 맞췄다.
- 테스트: `node --test tests/index.js` **194/194** 통과. `bash scripts/check-secrets.sh` 통과.
- `node scripts/check-copy.mjs`: src·config·README·BUILD_SUMMARY 0건. `dist/`의 14건은 7절에 적은 외부 인용 제목 그대로다.
- 배포 주소: https://not-yet-written.pages.dev. 문서 단계에서는 export와 배포를 하지 않았다.

## 10. 2026-12-31 6차 개선 (R6 — Claude Code claude-opus-5-6, effort high)

- 바꾼 파일: `src/core/insights.mjs`·`tests/insights.test.mjs`(새 파일), `src/server/render.mjs`, `src/server/app.mjs`, `src/client/app.js`, `src/client/styles.css`, `src/core/skeleton.mjs`, `scripts/export-static.mjs`, `scripts/smoke.mjs`, `tests/index.js`, `README.md`, `BUILD_SUMMARY.md`, `docs/screenshots/*.png`.
- 새 기능: 3가지 발견 페이지 `/insights`, 한 장 요약 `/insights/report.svg`(1080×1350), 공유 그림 `/og/insights.svg`(1200×630). 첫 화면에는 측정 주 줄 `.week-strip`, 발견 카드 `.insight-card`, 한 줄 인용 복사 `#copy-quote`, 이어 쓰기 `#resume-prep`을 두었다.
- 상태와 링크: 재확인·찾기·빈 결과·배너에 상태 표식(`data-state`, `data-banner`)을 붙이고, 분야·이름·새 이름 줄마다 GenRank.com 원문 링크를 더했다.
- 문서: README 앞(API 표 바로 뒤)에 3가지 사실과 상태별 실측 기록을 싣고, 코드 줄 번호·발췌·숫자를 지금 파일에 맞췄다.
- 테스트: `node --test tests/index.js` **205/205** 통과(기존 194 + 새 11). `bash scripts/check-secrets.sh` 통과.
- `node scripts/check-copy.mjs`: 새로 걸린 것 0건. `dist/`의 14건은 7절에 적은 외부 인용 제목 그대로라 명령은 종료 코드 1을 낸다.
- 배포: https://not-yet-written.pages.dev (배포본 https://061de499.not-yet-written.pages.dev). 프로덕션 스모크 17/17. 문서 단계에서는 export와 배포를 하지 않았다.
- 캡처: `docs/screenshots/` 22장(새로 더한 12장 포함). `mobile-empty-field.png`만 로컬 서버 화면이고 나머지는 라이브다.

## 11. 2027-01-01 7차 개선 (R7 — Claude Code claude-opus-5-6, effort high + 에이전트 마무리)

- 바꾼 파일: `src/server/render.mjs`, `src/client/styles.css`, `src/client/app.js`, `src/core/copy.mjs`, `tests/design.test.mjs`(새 파일), `tests/insights.test.mjs`, `tests/index.js`, `README.md`, `BUILD_SUMMARY.md`, `docs/screenshots/`(24장, 2027-01-01 라이브 재촬영).
- 새 화면 요소: 첫 화면·이름 페이지·`/insights` 맨 위의 **역설 대조표** `.paradox` — 왼쪽 `AI 답변 · 최근 4주 77번`(붉은 명조·눈금 `.tick` 77개, 100개 상한 뒤 `+`) ↔ 오른쪽 `한국어 위키백과 0줄`(빈 줄 1px 점선). `renderParadox`·`renderParadoxLead`(render.mjs), `hasParadox`·`paradoxLabel`·`paradoxQuote`(copy.mjs). 숫자는 모두 스냅샷의 `mentions_4w`·`sourceDomainCount`·`wiki.status`에서 계산한다.
- 공유 동선: 시트 공유 줄 `.sheet-share` — `한 줄 공유 문장 복사`(`data-copy-quote`, `bindCopyQuote`)와 `빈칸 카드 내려받기 · 1080×1350 SVG`(`/card/{slug}.svg`). `initCopyQuote`가 `[data-copy-quote]` 버튼 전부에 붙는다.
- `/insights`: 맨 위 역설 대조 리드, 발견 2 아래 격차 막대 두 개 `.fact-bars`(게임 이벤트 33/50 ↔ 한국 영화 0/50), 600px↑ 비율 줄 네 칸 정렬(`9em 1fr 11em 9.5em`).
- 디자인 다듬기: 제목 `text-wrap: balance`, `.insight-card` 375px 화면 폭 전체·제목 아래 1px 괘선, 600px↑ 준비 세 단계 칸마다 위 괘선, `.week-strip` 링크 밑줄 절제, 비율 숫자 오른쪽 맞춤.
- README: API 표(30~50줄)는 그대로 두고, 바로 뒤에 `## 화면 먼저 — 2027-01-01 라이브 캡처 4장` → 375×812·1440×900 글자 배치도 → 색·글꼴·크기·여백 표 → `styles.css` 발췌 → `흔한 AI 디자인을 피한 편집 원칙`을 다시 모았다. `## 빈 결과·느린 응답·API 오류` 표는 그 아래로 옮기고 2027-01-01 실측값으로 갱신했다. 줄 번호 참조 56곳을 새 파일에 맞췄다.
- 테스트: `node --test tests/index.js` **211/211** 통과(기존 205 + `tests/design.test.mjs` 6). `bash scripts/check-secrets.sh` 통과. `node scripts/check-copy.mjs`: 새로 걸린 것 0건(`dist/` 14건은 기존 외부 인용 제목).
- 배포: https://not-yet-written.pages.dev (배포본 https://12a3b82e.not-yet-written.pages.dev, 2027-01-01). 라이브 실측: 주 버튼 아래 끝 681px(375)·788px(768)·824px(1440), 8폭×5화면 40조합 가로 넘침 0, 콘솔·페이지 오류 0, 역설 대조표 눈금 77개.

## 12. 2027-01-02 8차 개선 (R8 — Claude Code claude-opus-5-6, effort high + 에이전트 마무리)

- 바꾼 파일: `src/server/render.mjs`, `src/server/app.mjs`, `src/server/meta.mjs`(새 파일), `src/client/app.js`, `src/client/styles.css`, `src/core/copy.mjs`, `src/core/skeleton.mjs`, `src/core/studio.mjs`(새 파일), `src/core/pages.mjs`(새 파일), `scripts/export-static.mjs`, `tests/*`(새 파일 `meta`·`stability`·`links`·`studio`·`revisit`·`client`·`mini_dom`), `README.md`, `BUILD_SUMMARY.md`, `docs/screenshots/`(29장, 2027-01-02 라이브 재촬영).
- **빈칸 스튜디오 `/studio`**(독창성): `studioItems`(`src/core/studio.mjs:14`)가 답변에 나온 빈 문서 148개 중 많이 불린 60개를 고르고, `renderStudioPage`(`src/server/render.mjs:822`)가 목록·거르기(분야 칩, 정렬 3종, 최소 답변 1·10·30·50)·미리보기(`/card/{slug}.svg`·한 줄 인용·원문 링크)를 그린다. `initStudio`(`src/client/app.js:540`)가 즉시 교체·빈 결과 `data-state="empty"`. 출처를 아직 받지 않은 18개는 `인용 도메인 확인 전`(domains null). 홈 주소 줄·푸터·`/insights`·사이트맵에 링크.
- **첫 문단·각주 초안 빌더**(`/n/{slug}`): `buildWikiDraft`(`src/core/skeleton.mjs:33`)와 클라이언트 `buildDraft`(`app.js:86`)가 체크한 출처만 `<ref name="src-N">{{웹 인용 |url=… |제목=… |확인날짜=…}}</ref>` + `'''이름'''은/는 〔첫 문장을 직접 쓴다〕.` + `== 각주 == {{각주}}`로 조립. `#draft-builder`(`render.mjs:876`), `initDraftBuilder`(`app.js:316`).
- **내 편집 수첩**(localStorage): 체크리스트 4단계+`<progress>`% (`#edit-checklist`, `render.mjs:866`, `initChecklist` app.js:388), 관심 분야 토글(`.interest-toggle`, `initInterests` app.js:427), 지난 방문 요약(`#revisit`, `renderNotebook` render.mjs:501, `initRevisit` app.js:491), 다음 측정 카운트다운(`#next-measure[data-next]`, `initCountdown` app.js:504), RSS 주소 복사(`[data-copy-text]`, `initCopyText` app.js:522). 키: `nyw:check:v1`·`nyw:fields:v1`·`nyw:visit:v1`(브라우저에만).
- **주소별 메타 한 곳**: `pageMeta(kind, …)`(`src/server/meta.mjs:223`)가 9종 주소의 title·description·canonical·og 제목·og 그림·JSON-LD를 만들고 `renderLayout`(`render.mjs:152`)이 출력. 새 공유 그림 `/og/f.svg`·`/og/studio.svg`·`/og/about.svg`·`/og/status.svg`(`PAGE_OG` render.mjs:1312, `renderOgSvg` :1339), `og:image:alt`.
- **상태 문구·분기 한 곳**: `stateCopy` 새 키 6개(`src/core/copy.mjs:132-137`), `<script id="state-data">`(`render.mjs:185`)를 `app.js`의 `ST()`가 읽는다. `data-state`: pending·slow·ok·filled·caution·error·empty·hits·hidden·ready. `runRecheck` app.js:642, `initFind` app.js:751.
- **GenRank 원문 링크 검증**: `tests/links.test.mjs`가 `/ko-kr/e/{slug}`·`/ko-kr/c/{key}`·`/ko-kr/q/{slug}` 매핑을 홈·분야·이름·질문·`/insights`·`/studio`에서 확인. 2027-01-02 브라우저로 `/ko-kr/e/스팟-잇`(제목 "스팟 잇!: GenRank.com 순위") 확인.
- 테스트: `node --test tests/index.js` **262/262** 통과(기존 211 + 51). `check-copy` 새 발견 0건(`dist/` 14건은 기존 외부 인용 제목). `check-secrets` 통과. `export-static`: 1,458파일 15MB. 라이브 스모크 17/17.
- 배포: https://not-yet-written.pages.dev (배포본 https://b5638af0.not-yet-written.pages.dev, 2027-01-02). 라이브 실측: 주 버튼 아래 끝 **703px(375)·810px(768)·846px(1440)**, 8폭×6화면 **48조합 가로 넘침 0**, 콘솔·페이지 오류 0. `/studio/` 60행, 새 OG 4종 200.
- 상태 실측(라이브 `qa/r8_live/states-report.json`): 느림 pending→slow(1,200ms)→ok, 실패 error+다시 확인, 그사이 문서 생김 filled(준비 동작 숨김), 찾기 empty/error, 인용 복사 일치, 이어 쓰기 링크. 상호작용(`qa/r8_live/interact-report.json`): 스튜디오 거르기·정렬·선택·빈 결과·인용 복사, 초안 빌더 각주 2개·복사 일치·체크리스트 0/4→2/4 유지, 관심 분야·재방문 요약·RSS 복사.
