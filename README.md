# 아직 없는 문서

AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 찾아, 첫 문서를 쓸 준비물을 만든다.
평일 밤, 새 문서를 쓰고 싶은데 주제가 없는 사람이 연다.

- 배포 주소: https://not-yet-written.pages.dev
- 출처: GenRank.com (Source: GenRank.com)
- 코드: https://github.com/jinseokim-a/not-yet-written
- 시연 영상: https://www.youtube.com/watch?v=Z07W1XGAn_E
- 화면 캡처: [`docs/screenshots/`](docs/screenshots/)
- 만든 사람: 김진서 (단독 명의)

## 실행 방법

Node.js 22 이상만 있으면 된다. 외부 패키지 설치가 없다(`npm install` 불필요).

```bash
npm test                 # 단위·계약·배치·렌더·HTTP 테스트 (185개)
npm run dev              # http://localhost:8787 로 연다 (키 없이 예시 데이터로 동작)
npm run refresh          # 평일에 GENRANK_API_KEY로 실제 GenRank.com API 갱신 (일요일은 호출 0회)
npm run export           # 저장된 스냅샷으로 정적 배포본 dist/ 생성
npm run check            # 문구·디자인 금지 규칙 + 키 노출 검사
node scripts/smoke.mjs http://localhost:8787   # 서버를 띄운 채 스모크 검사
```

키가 없으면 화면 위에 "가상의 예시 데이터" 배너가 뜬다. `.dev.vars.example`을 `.dev.vars`로 복사해 `GENRANK_API_KEY`에 자기 키를 넣거나 환경변수로 설정한 뒤 `npm run refresh`한다. `.dev.vars`는 커밋하지 않는다.
키는 배치(`scripts/refresh.mjs` → `src/server/refresh.mjs` → `src/server/genrank.mjs`)만 읽는다. 화면 요청을 처리하는 서버(`server.mjs`, `src/server/app.mjs`)는 GenRank.com API를 부르지 않고, 저장소·화면·로그에 키를 남기지 않는다.

## 쓴 GenRank.com API 경로

Base URL: `https://www.genrank.com/api/v2` — 모든 라우트 GET, `Authorization: Bearer grk_…`, 모든 데이터 라우트에 `language=ko`.
호출은 `src/server/genrank.mjs` 한 파일에만 모여 있고, 응답 코드에 이름·횟수를 적어 두지 않는다.

| 경로 | 쓰는 값 | 호출 시점 | 전체 갱신 1회 최대 |
|---|---|---|---|
| `GET /runs` | status, completed_at, week_start | 평일 09:00~11:30, 30분마다 새 주 completed 확인 | 6/일 |
| `GET /categories` | key, name_ko, questions | 에디션당 1회 | 1 |
| `GET /categories/{key}/matrix` | 표면별 mentions, trials (최근 4주) | 에디션당 분야별 1회 | 12 |
| `GET /categories/{key}/rankings` | id·slug·name, week_start, methodology_version | 에디션당 분야별 1회(+첫 실행은 지난주 1회) | 12 (+12) |
| `GET /categories/{key}/citations` | domains[].domain, responses | 에디션당 분야별 1회 | 12 |
| `GET /entities/{id}/overview` | 상위 질문, 공동언급, `partial`, `entity.site` | 빈 문서 후보마다 1회 | 120 |
| `GET /entities/{id}` | `entity.site.host` (overview에 site 키가 없을 때만) | 해당 빈 문서마다 1회 | 최대 120 |
| `GET /questions/{slug}/results` | responses[].entities, responses[].citations (url·domain·title·type) | 중복 제거한 질문마다 1회 | 360 |

- 다건 조회 `GET /questions/results`는 쓰지 않는다.
- `response_text`(답변 원문)는 읽지도 저장하지도 로그에 남기지도 않는다.
- `score`·`rank`는 저장하지 않으며, 순위는 어느 화면에도 표시하지 않는다.
- `429`는 `Retry-After`를 지킨다. `RATE_LIMITED`는 그 초만큼 멈추고, `QUOTA_EXCEEDED`는 갱신을 멈추고 이전 에디션을 유지한다.
- 남은 한도(`X-Quota-Remaining`)가 한도의 10% 이하가 되면 배치를 멈춘다.
- 일요일(KST)에는 호출 함수가 아예 실행되지 않는다(크론도 월~토, 함수 안에서도 KST 요일 검사).

## 화면 — 휴대폰 375px · 태블릿 768px · 데스크톱 1440px

| 휴대폰 375px | 태블릿 768px | 데스크톱 1440px |
|---|---|---|
| ![휴대폰 375px 첫 화면](docs/screenshots/mobile-home.png) | ![태블릿 768px 첫 화면](docs/screenshots/tablet-home.png) | ![데스크톱 1440px 첫 화면](docs/screenshots/desktop-home.png) |

반응형 스타일: [`src/client/styles.css`](src/client/styles.css) — 기본(모바일 375px) · `@media (min-width: 600px)` 태블릿 · `@media (min-width: 960px)` 데스크톱
핵심 선택자: `.sheet` 원고면(화면 폭 전체 → 안쪽 여백 32px → 옆판과 2단) · `.flow` 준비 세 단계(세로 3줄 → 가로 3칸) · `.ledger-row` 장부(위아래 → 좌우) · `.evidence-side` 옆판(1단 → 2단 → 따라오는 옆 칸)

다른 화면 캡처 7장(모두 10장): `docs/screenshots/` — `mobile-field.png` · `mobile-name.png` · `mobile-question.png` · `tablet-name.png` · `desktop-field.png` · `desktop-name.png` · `desktop-question.png`

## 이번 주 발견

보드게임 '스팟 잇!'은 최근 4주 AI 답변에 **77번** 나왔는데, 한국어 위키백과에는 문서가 없다(2026-12-28 10:02 KST 대조).
2026-12-27 주에 이 이름이 나온 질문은 3개이고, 그 답변에서 모은 인용 페이지는 **30개, 도메인은 22곳**이다.
많이 인용된 곳은 a-ha.io 3건, boardlife.co.kr·koreaboardgames.com·naver.com·okaroma.com 각 2건이다.

문서가 없는 다른 이름도 있다.

| 이름 | 최근 4주 AI 답변 | 인용 도메인 |
|---|---|---|
| 〈패왕별희〉 | 40번 | 21곳 |
| 펭귄 얼음 깨기 | 38번 | 13곳 |
| 우봉고 | 28번 | 13곳 |
| PlayX4 | 25번 | 30곳 |

2026-12-27 주 측정 전체를 대조한 결과는 이렇다. 출처: GenRank.com, 대조와 집계는 이 서비스의 계산이다.

| 항목 | 값 |
|---|---|
| 분야 | 12개 |
| 확인한 이름 | 580개 |
| 한국어 위키백과에 문서가 없는 이름 | **148개** (없음 140 · 다른 언어판만 8) |
| 그중 인용 도메인이 2곳 이상인 이름 | **69개** |
| 나머지 이름의 판정 | 있음 306 · 넘겨주기 77 · 동음이의 42 · 확인 필요 7 |
| 빈 문서 이름이 나온 질문 | 54개 |
| 이번 주 새로 나온 이름 | 34개 |
| 이번 주 채워진 이름 | 0개 |
| 빈 문서에 딸린 인용 페이지 | 927개, 서로 다른 도메인 288곳 |

- 출처 후보는 분야마다 빈 문서 최대 10개까지만 받고, 이름마다 최대 30쪽을 저장한다. 아직 받지 않은 이름은 0곳이 아니라 "인용 도메인 확인 전"으로 적는다.
- 이번이 실제 데이터로 만든 첫 에디션이다. 그래서 빈 문서 148개는 모두 2026-12-27 주에 처음 잡힌 것으로 기록되어 있고, 채워진 이름은 다음 에디션부터 셀 수 있다.

## 화면

| 휴대폰 375px | 데스크톱 1440px |
|---|---|
| ![휴대폰 첫 화면](docs/screenshots/mobile-home.png) | ![데스크톱 첫 화면](docs/screenshots/desktop-home.png) |
| ![휴대폰 이름 페이지](docs/screenshots/mobile-name.png) | ![데스크톱 이름 페이지](docs/screenshots/desktop-name.png) |
| ![휴대폰 분야 페이지](docs/screenshots/mobile-field.png) | ![데스크톱 분야 페이지](docs/screenshots/desktop-field.png) |
| ![휴대폰 질문 페이지](docs/screenshots/mobile-question.png) | ![데스크톱 질문 페이지](docs/screenshots/desktop-question.png) |
| ![태블릿 첫 화면](docs/screenshots/tablet-home.png) | ![태블릿 이름 페이지](docs/screenshots/tablet-name.png) |

배포 주소 https://not-yet-written.pages.dev 의 화면을 Chromium(Noto CJK 글꼴)으로 찍은 2026-12-29 라이브 캡처 10장이다(2026-12-27 주 측정).
위에서부터 첫 화면, 이름 페이지(문서 준비지), 분야 페이지, 질문 페이지, 맨 아래 태블릿 768×1024다.

## 화면에서 근거를 바로 보여 주는 방식

발견을 뒷받침하는 출처가 화면에 보인다. 이름과 횟수만 적지 않고, 어느 질문의 답에 나왔는지와 그 답이 어떤 페이지를 인용했는지를 같은 화면에 둔다.

| 자리 | 보이는 근거 |
|---|---|
| 원고면의 근거 장부 (홈·분야·이름) | 최근 4주 AI 답변 횟수, 인용한 도메인·페이지 수, 이름이 나온 질문 수, 위키백과 대조 결과와 시각, 측정 주, GenRank.com 원문 링크 |
| 옆판 "이 발견을 뒷받침하는 출처" (홈·분야) | 상위 도메인 5곳과 건수, 인용 페이지 최대 5개의 제목·도메인·원문 주소, "이 질문의 빈 문서" 링크 |
| 옆판 "이 이름이 나온 질문" (홈·분야) | 질문 문장, 질문 페이지, GenRank.com 질문 원문 |
| 옆판 "이번 주 대조 결과" (홈·분야) | 분야 12개 전체의 집계와 측정 주 |
| 분야 페이지 `/f/{key}` | 분야 장부(확인한 이름·문서 없음·도메인 2곳 이상·질문 수), 이 분야의 질문 목록, 다른 빈 문서마다 인용 도메인 수 |
| 이름 페이지 `/n/{slug}` | 도메인별 건수, 페이지 종류, 처음 빈 문서로 잡힌 주, 출처 후보마다 질문 원문 링크 |
| 질문 페이지 `/q/{slug}` | 그 답에 나온 빈 문서 이름마다 횟수, 인용 도메인 수, 인용 페이지 최대 5개 |

- 스팟 잇!의 이름 페이지에는 `인용 도메인 22곳: a-ha.io 3건 · …`과 `인용 페이지 종류: 기타 19건 · 커뮤니티 6건 · 포털 2건 · 소셜 2건`이 적힌다(많은 순서로 네 종류까지).
- 횟수는 최근 4주 합계, 인용 페이지는 한 주의 답변에서 모은 것이라 화면에서도 기간을 나눠 적는다.
- 인용 페이지는 "이 이름을 다룬 출처"가 아니라 "이 이름이 나온 답변이 인용한 페이지"다. 문서의 출처로 쓸 수 있는지는 쓰는 사람이 읽고 고른다.
- 휴대폰에서는 `이 문서 준비하기` 버튼을 장부보다 먼저 두어 첫 화면에서 바로 누를 수 있다.

## GenRank.com 연결

원문 링크의 앞부분은 모두 `https://www.genrank.com`이다.

| 화면 | 보여 주는 데이터 | 원문 링크 | 측정 주 표기 |
|---|---|---|---|
| 첫 화면 `/` | 이름, 횟수, 인용 페이지, 질문 | 이름 `/ko-kr/e/{slug}` · 분야 `/ko-kr/c/{key}` · 질문 `/ko-kr/q/{slug}` | 소개 문장, 근거 장부, 옆판 |
| 분야 `/f/{key}` | 분야 장부, 이름, 질문 목록 | 분야 `/ko-kr/c/{key}`(모든 분야) · 목록의 질문마다 `/ko-kr/q/{slug}` · 원고면 이름 `/ko-kr/e/{slug}` | 분야 머리, 근거 장부, 옆판 |
| 이름 `/n/{slug}` | 횟수, 출처 후보, 질문 | 이름 `/ko-kr/e/{slug}` · 분야 `/ko-kr/c/{key}` · 질문과 출처마다 `/ko-kr/q/{slug}` | 근거 장부, 출처마다 |
| 질문 `/q/{slug}` | 질문, 빈 문서 이름, 인용 페이지 | 질문 `/ko-kr/q/{slug}` · 분야 `/ko-kr/c/{key}` · 이름마다 `/ko-kr/e/{slug}` | 질문 아래, 이름마다 |

모든 화면의 푸터에 `출처: GenRank.com`을 적고, 데이터를 보여 주는 화면에는 `YYYY-MM-DD 주 측정`을 함께 적는다.

## 다시 찾아오는 이유

- **주간 측정**: GenRank.com이 매주 새로 측정하므로 첫 후보와 횟수, 인용 페이지가 바뀔 수 있다. 화면에는 다음 측정까지 남은 날이 나온다(2026-12-28 배포본은 6일).
- **새로 나온 이름**: 지난주(2026-12-20) 목록에 없던 빈 문서 이름을 따로 센다. 이번 주는 34개다. 분야 페이지에서는 그 분야의 새 이름만 모아 보여 준다.
- **채워진 이름**: 지난 에디션에서 비어 있던 문서가 생기면 채워진 이름으로 옮겨 센다. 이번 주는 0개다.
- **준비 중 목록**: 뼈대를 복사한 이름은 화면 위 "준비 중"에 남는다. 로그인 없이 브라우저의 `localStorage`에만 저장하고, 한 번에 지울 수 있다.
- **갱신 기록**: `/status`에서 측정 주, 마지막 갱신 결과, 위키백과 대조 시각을 볼 수 있다.

## 디자인

빨간 펜으로 고친 원고지를 본떴다. 책상 위에 종이 한 장이 놓여 있고, 맨 위에 이름이 붉은 글씨로 크게 적혀 있다.

- **색**: 책상 `#E6ECE8`, 원고면 `#FCFDFB`, 잉크 `#17211C`, 괘선 `#B9C4BD`. 붉은색 `#B0281F`는 원고면 맨 위의 큰 이름에만 쓴다.
- **글꼴**: 이름은 명조(`Noto Serif CJK KR`), 나머지는 고딕(`Noto Sans CJK KR`, `Apple SD Gothic Neo`)이다. 기기에 있는 글꼴을 쓰고 외부 글꼴 서버를 부르지 않는다.
- **괘선**: 장부와 목록은 상자로 나누지 않고 굵은 선 하나와 얇은 괘선으로 항목을 가른다.
- **휴대폰(375×812)**: 상단 막대를 고정하고, 분야 칩은 한 줄로 밀어 본다. 원고면은 화면 폭을 다 쓰고, 세 값 → 이름 → 결론 → `이 문서 준비하기` → 준비 세 단계 → 근거 장부 순서로 놓는다. 소개 문장은 원고면 아래로 내린다. 준비 세 단계는 한 줄에 한 단계씩이다. 근거 장부는 항목을 위, 값을 아래에 쌓는다. 누르는 높이는 주 버튼 52px, 출처 고르기 줄 44px, 분야 칩 42px, 작은 링크 36px이다.
- **태블릿(600~959px)**: 좌우 여백을 32px로 넓히고 이름을 56px로 키운다. 분야 칩은 줄을 바꿔 모두 보이고, 준비 세 단계는 가로 세 칸, 장부는 항목과 값을 좌우로 놓는다. 옆판은 원고면 아래에서 2단이 되고 출처 칸이 더 넓다.
- **데스크톱(960px 이상)**: 홈·분야는 원고면과 옆판(320px, 1120px부터 360px)의 2단이고, 옆판은 스크롤해도 따라온다. 이름 페이지는 왼쪽에 원고면, 오른쪽에 문서 준비지를 둔다.
- **쓰지 않은 것**: 그라데이션, 그림자, 유리 효과, 그림문자, 한쪽 색 띠, 카드 격자. 외부 글꼴과 외부 스크립트도 없다. 이 가운데 문자열로 찾을 수 있는 것은 `scripts/check-copy.mjs`가 검사한다.

## 빈 결과·느린 응답·오류를 알리는 방법

| 상황 | 화면에 나오는 것 |
|---|---|
| 분야에 보여 줄 후보가 없음 | "이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다."와 빈 문서가 있는 다른 분야 링크 |
| 출처 후보가 없음 | "출처 후보를 찾지 못했다." 아직 받지 않았으면 "출처를 아직 확인하지 못했다." |
| 출처 도메인이 2곳 미만 | "출처 부족 — 지금은 쓰지 않는 편이 낫다"와 출처가 있는 다음 이름 링크. 뼈대 복사와 편집 창 링크는 뺀다 |
| 준비지 재확인이 느림 | 1.2초가 지나면 "위키백과 응답이 늦다. (마지막 대조 시각)에는 문서가 없었다."로 바꾸고, 응답이 오면 결과로 다시 바꾼다 |
| 준비지 재확인 실패 | "위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다."와 `다시 확인` 버튼 |
| 그사이 문서가 생김 | "그사이 (이름) 문서가 생겼다"와 문서 링크. 복사·편집 버튼을 숨긴다 |
| 저장본이 지난 측정 주의 것 | 화면 위 배너 "(날짜) 주 측정 결과다. 새 측정은 끝난 뒤 평일에 반영된다." |
| GenRank.com API 오류 | 배너 "GenRank.com에서 새 데이터를 받지 못했다. 마지막으로 받은 주의 결과를 보여 준다." |
| 호출 한도 소진 | 배너 "이번 갱신에 쓸 호출을 모두 썼다. (날짜) 주 결과를 그대로 보여 준다." |
| 없는 주소 | 404 "찾는 페이지가 없다"와 첫 화면·분야 링크 |
| 화면 생성 실패 | 500 "화면을 만들지 못했다"와 첫 화면 링크(Node 서버로 열 때) |

- API 오류와 한도 소진 배너는 저장본의 `meta.genrank_refresh.status` 값을 읽어 띄운다. 지금 배치는 실패하면 이전 저장본을 건드리지 않고 결과를 `data/refresh-log.json`에만 적는다. 그래서 실제 갱신 실패는 이 두 배너가 아니라 지난 측정 주 배너와 `/status`의 최근 갱신 기록에 나타난다.
- 정적 배포본의 배너, 남은 날, `/status`는 `npm run export`를 실행한 시점의 값이다. 준비지 재확인만 열 때마다 새로 묻는다.

## 4차 개선에서 바꾼 것

2026-12-29에 고쳤다.

| 지적된 항목 | 바꾼 것 | 확인할 곳 |
|---|---|---|
| 독창성: 횟수로 이름을 늘어놓는 흔한 형식에 가깝다 | 이름 바로 위에 `AI 답변 × 인용 도메인 × 위키백과 문서 없음` 세 값의 교차를 두고, 버튼 아래에 `빈칸 확인 → 출처 읽고 고르기 → 뼈대 복사·편집 창` 세 단계를 놓았다 | `/`, `/f/{key}`, `renderBlankAxis`·`renderFlow`(`src/server/render.mjs`) |
| 놀랄 만한 사실이 근거와 함께 보이지 않는다 | 횟수·인용 페이지 수와 문서 0개를 한 문단에서 맞대고, 같은 분야에서 이미 문서가 있는 이름 몇 개보다 더 자주 나왔는지 센다 | `/`, `/n/{slug}`, `renderBlankFact`(`src/server/render.mjs`), `documentedPeers`(`src/core/evidence.mjs`) |
| 첫 화면 설명이 길다 | 소개를 한 문장으로 줄였다. 휴대폰에서는 원고면 아래에 둔다 | `/`, `renderHomePage`(`src/server/render.mjs`) |
| 누가 언제 쓰는지 | 세 사람의 여는 순간, 하는 일, 남는 것을 표로 적었다 | `/about`, [3분 워크플로](#3분-워크플로--누가-언제-쓰나) |
| 휴대폰 완성도와 반응형 배치 | 기본·600px·960px 세 구간으로 정리하고 태블릿 배치를 새로 만들었다 | `src/client/styles.css` |
| README 앞부분에 화면 근거가 없다 | API 경로 표 바로 뒤에 세 폭의 캡처와 스타일 경로를 올렸다 | README 맨 앞 |

새 숫자는 모두 화면을 만들 때 스냅샷에서 센다. 값이 없는 항목은 0으로 적지 않고 뺀다.

## 3분 워크플로 — 누가 언제 쓰나

| 쓰는 사람 | 여는 순간 | 첫 화면에서 하는 일 | 3분 뒤 손에 남는 것 |
|---|---|---|---|
| 위키 편집자 | 평일 밤, 새 문서를 하나 쓰고 싶은데 주제가 없을 때 | 분야를 고르고 이름 위의 세 값을 본 뒤 「이 문서 준비하기」를 누른다 | 읽은 출처만 들어간 위키 문법 뼈대와 열린 편집 창 |
| 브랜드·기관 담당자 | 맡은 이름이 AI 답변에는 나오는데 위키백과에도 있는지 궁금할 때 | 분야에서 이름을 찾아 횟수, 인용 도메인, 문서 유무를 확인한다 | 답변이 인용한 페이지 목록과 대조 시각. 이해관계가 있으므로 문서는 직접 만들지 않는다 |
| 리서처 | AI 답변과 백과사전이 어긋나는 사례가 필요할 때 | 분야 장부의 문서 없는 이름 수를 보고, 이름이 나온 질문과 인용 페이지를 연다 | 측정 주, 질문, 인용 페이지, GenRank.com 원문 링크가 갖춰진 사례 하나 |

3분은 이름을 고르고 뼈대를 복사하기까지다. 출처를 끝까지 읽고 본문을 쓰는 시간은 따로 든다.

## 2차 개선에서 바꾼 것

2026-12-28에 고쳤다.

| 지적된 항목 | 바꾼 것 | 확인할 곳 |
|---|---|---|
| 휴대폰 화면 완성도와 확인 자료 | 분야 칩 한 줄, 화면 폭을 다 쓰는 원고면, 항목과 값을 쌓은 장부, 첫 화면 안의 주 버튼. 배포 화면 캡처 8장 추가 | [화면](#화면), `src/client/styles.css` |
| 발견을 뒷받침하는 출처 | 원고면 근거 장부, 옆판의 인용 도메인·페이지 제목·질문, 이름 페이지의 도메인·종류별 건수 | `/`, `/f/{key}`, `/n/{slug}`, `src/core/evidence.mjs` |
| 독창성과 뉴스 가치 | 첫 화면에 횟수·인용 도메인·문서 없음을 함께 놓고, 이번 주 전체 대조 결과(580개 중 148개)를 공개 | `/`, [이번 주 발견](#이번-주-발견) |
| 다시 찾아올 이유 | 옆판 "다시 오면 달라지는 것": 다음 측정까지 남은 날, 새로 나온 이름, 준비 중 목록, 갱신 상태 | `/`, `/f/{key}`, `/status` |
| 분야·질문별 GenRank.com 원문 링크 | 분야 12개 모두와 질문·이름·출처마다 원문 링크 | `/f/{key}`, `/q/{slug}`, `/n/{slug}` |
| 빈 결과·느린 응답·오류 안내 | 이미 있던 안내 문구와 화면을 상황별로 정리하고, 배너가 뜨는 조건을 적음 | [안내 방법](#빈-결과느린-응답오류를-알리는-방법), `src/core/copy.mjs`, `src/client/app.js` |

## 응답 저장과 주간 갱신을 확인하는 코드

| 하는 일 | 함수와 줄 |
|---|---|
| 새 에디션 저장(`{week_start}.json`과 `latest.json` 교체, 최근 8개 보관) | `saveSnapshot` — `src/server/store.mjs:91` |
| 저장본 읽기(화면은 이 함수로만 데이터를 얻는다) | `loadSnapshot` — `src/server/store.mjs:67` · 갱신 때 이전 에디션 읽기 `loadLatestLive` — `src/server/store.mjs:81` |
| 새 주 `completed` 확인 | `pickRuns` — `src/server/refresh.mjs:56` · 새 주가 없으면 `no_new_week`로 끝냄 — `src/server/refresh.mjs:237` |
| 게시 조건 검사 | `runRefresh` 안의 `unmet` — `src/server/refresh.mjs:459` |
| 이전 에디션 유지 | 조건 미달이면 `saveBuilding`으로 따로 저장 — `src/server/refresh.mjs:472` · 통과했을 때만 `saveSnapshot` — `src/server/refresh.mjs:476` |
| ETag 저장과 조건부 요청 | `createEtagStore` — `src/server/store.mjs:112` · `If-None-Match` — `src/server/genrank.mjs:156` (`/runs`에만 쓴다) |
| `Retry-After` 지키기 | `retryAfterSeconds` — `src/server/genrank.mjs:34` · 대기 뒤 재시도 — `src/server/genrank.mjs:191` |
| 한도 예비분에서 멈추기 | `noteQuota` — `src/server/genrank.mjs:125` · `assertAllowed` — `src/server/genrank.mjs:116` |

검사는 `tests/refresh.test.mjs`와 `tests/genrank.test.mjs`에 있다.

## 빈 결과·느린 응답·API 오류 화면의 코드 위치

| 상황 | 코드 |
|---|---|
| 상태 문구 전체 | `stateCopy` — `src/core/copy.mjs:105` · 키: `empty`, `slow`, `apiErrorGenrank`, `apiErrorWiki`, `stale`, `quota`, `recheckNone`, `recheckExists`, `recheckFailed`, `rechecking` |
| 빈 분야 | `renderFieldEmpty` — `src/server/render.mjs:509` · 첫 화면은 `renderHomePage` — `src/server/render.mjs:449` |
| 지난 주·API 오류·한도 소진 배너 | `renderBanners` — `src/server/render.mjs:134` · 조건 판단 `pageState` — `src/server/render.mjs:94` |
| 준비지 재확인 | `runRecheck` — `src/client/app.js:262` |
| 1.2초 느림 타이머 | `recheckTimer` — `src/client/app.js:276` |
| 재확인 실패와 `다시 확인` | `showRetry` — `src/client/app.js:300` |
| 화면 생성 실패 | `renderErrorPage` — `src/server/render.mjs:1003` |

## 외부 데이터: 한국어 위키백과·위키데이터

| 대상 | 요청 | 쓰는 값 |
|---|---|---|
| 한국어 위키백과 | `action=query&redirects=1&prop=pageprops&titles=…` (한 번에 50개 이하) | 문서 유무, 넘겨주기, 동음이의 |
| 한국어 위키백과 | `action=query&list=backlinks&bltitle=…&blnamespace=0` | 이 제목을 링크한 문서 수 |
| 위키데이터 | `action=wbsearchentities`, `action=wbgetentities` | 이름·별칭 정확 일치 후보, 언어판 링크, 항목 종류(사람·기업 제외) |

User-Agent는 `NotYetWritten/1.0 (article preparation service)` 하나만 쓴다.
본문은 가져오지 않고 제목·유무·링크 수만 쓴다. 위키 호출이 실패하면 "없음"이 아니라 "확인 필요"로 둔다.
화면의 "이 문서 준비하기" 페이지(`/n/{slug}`)는 열릴 때 `/api/wiki-check/{slug}`로 제목을 한 번 더 묻는다.
이 API는 저장된 이름의 slug만 받고, 모르는 slug는 위키에 묻지 않고 404를 돌려준다.

## 환경변수

| 이름 | 읽는 곳 | 비밀 | 용도 |
|---|---|---|---|
| `GENRANK_API_KEY` | `scripts/refresh.mjs`(배치)만 | 예 | GenRank.com API 호출. 화면 Worker·브라우저·저장소에 넣지 않는다 |
| `GENRANK_API_BASE` | 배치 | 아니오 | 기본 `https://www.genrank.com/api/v2` (테스트용) |
| `WIKI_API_BASE`, `WIKIDATA_API_BASE` | 서버·배치 | 아니오 | 기본 한국어 위키백과·위키데이터 API (테스트용) |
| `PUBLIC_SITE_URL` | 렌더·export | 아니오 | canonical, og:image, sitemap의 기준 주소 |
| `PUBLIC_REPO_URL` | 렌더(푸터) | 아니오 | 푸터의 "코드 보기" 링크. 비면 렌더하지 않는다 |
| `SNAPSHOT_PATH` | 서버 | 아니오 | 특정 스냅샷 파일로 열기 (상태 화면 시험용) |
| `STORE_DIR` | 서버·배치 | 아니오 | 스냅샷 저장 폴더(기본 `data/`) |
| `PORT`, `HOST` | 서버 | 아니오 | 기본 8787, 0.0.0.0 |

## 라우트

| 경로 | 내용 |
|---|---|
| `/` | 첫 화면. 기본 분야의 빈 문서 한 장과 분야 칩 3개 |
| `/f` | 분야 12개와 분야별 F2 요약 |
| `/f/{category-key}` | 분야 페이지. F2·F3, 빈 문서 한 장, 다른 이름 목록, 이번 주 새로 나온 이름 |
| `/n/{entity-slug}` | 이름 페이지. 결론, 근거, 문서 준비지(출처 후보·뼈대·편집 창·이어 줄 문서) |
| `/q/{question-slug}` | 질문 페이지. 그 질문의 답에 나온 빈 문서 이름과 인용 페이지 |
| `/about` | 계산 방법, 판정 규칙, 출처·라이선스, 개인정보, 만든 방법 |
| `/status` | 측정 주, 마지막 갱신 결과, 위키 대조 시각, 남은 한도(키 값 없음) |
| `/api/wiki-check/{entity-slug}` | 준비 시점 위키백과 재확인 JSON (저장된 slug만) |
| `/og/{n\|f\|q}/{slug}.svg` | 공유 그림 1200×630 SVG ("출처: GenRank.com · YYYY-MM-DD 주 측정") |
| `/sitemap.xml`, `/robots.txt` | 색인용. 차단 규칙 없음 |
| `/static/styles.css`, `/static/app.js` | 이 서비스만의 스타일과 준비지 스크립트(외부 글꼴·스크립트 0) |

모든 화면은 서버에서 HTML을 만들어 내려보낸다. 자바스크립트를 꺼도 이름, 결론, 횟수, 측정 주, 링크,
출처 체크 상자, 뼈대 미리보기, 편집 창 링크가 그대로 보인다. 스크립트는 재확인·복사·준비 중 목록만 맡는다.

## 데이터 갱신

1. GitHub Actions 워크플로 템플릿(`.github/weekly-refresh.yml.example`를 `.github/workflows/weekly-refresh.yml`로 복사) 또는 로컬 `npm run refresh`가 평일 09:00~11:59 KST에 15분마다 돈다.
2. `GET /runs`에서 저장된 주보다 새로운 주가 `completed`일 때만 갱신을 시작한다.
3. 분야 목록 → matrix → rankings(이번 주·지난주) → citations → 위키백과·위키데이터 대조 → overview → 질문 결과 → 출처 후보 → 이웃 문서·역링크 순으로 받는다.
4. 게시 조건: 분야 12개의 matrix·rankings가 모두 있음, 이름의 95% 이상 대조 완료, 서로 다른 도메인 2곳 이상인 빈 문서가 1개 이상.
5. 조건을 통과하면 `data/snapshots/latest.json`(및 `{week_start}.json`)을 교체한다. 실패·한도 소진·미달이면 이전 에디션을 그대로 둔다.
6. 화면은 저장본만 읽는다. 방문할 때 GenRank.com을 부르지 않는다.
7. 저장 스냅샷은 최근 8개 에디션까지 보관한다(`data/snapshots/`).

`data/`의 스냅샷·캐시·로그는 `.gitignore` 대상이며 저장소에 올리지 않는다.

## 계산 방법

- **M(e)**: 최근 4주 표면별 `mentions`의 단순 합(가중치 없음, `score` 미사용). null인 표면은 0으로 바꾸지 않고 합에서 빼며 "일부 표면 값 없음"을 표시한다.
- **T(e)**: 표면별 `trials`의 합. 저장만 하고 화면에는 쓰지 않는다.
- **빈 문서**: 문서 유무 판정이 "없음" 또는 "다른 언어판만"인 이름. "확인 필요"는 세지 않는다.
- **K(c)**: 분야 c의 한 주 답변 중 `ko.wikipedia.org`를 인용한 답변 수. 상위 50 도메인에 없으면 0으로 적지 않고 F3 문장을 뺀다.
- **S(e) / D(e)**: 이 이름이 나온 답변이 인용한 페이지에서 공식 사이트(`entity.site.host`)와 위키백과·위키미디어를 뺀 모음과 서로 다른 등록 도메인 수.
- **L(e)**: 공동언급 상위 10개 중 한국어 위키백과 문서가 있는 이름, 최대 5개.
- **R(e)**: 제목을 링크한 한국어 위키백과 일반 문서 수(최대 500까지 셈).
- **새로 나온 이름**: 이번 주와 지난주 rankings의 id 집합 차이 ∩ 빈 문서. 방법론 major 버전이 다르면 계산하지 않는다.
- **채워짐**: 이전 에디션에서 빈 문서였는데 이번 대조에서 문서가 생긴 이름.
- 이 서비스가 정한 기준: 첫 화면 후보 M≥5·D≥2, 분야마다 준비지 최대 10개, 이름당 질문 최대 3개, 이어 줄 문서 최대 5개, 게시 조건 대조 95%. 위키백과의 등재 기준이 아니다.

문서 유무 판정은 PRD 7.3의 9개 규칙 순서(조회 실패 → 확인 필요, 동음이의, 넘겨주기, 제목 문서 있음,
위키데이터 정확 일치+한국어판 있음 → 있음, 둘 이상·사람·기업 → 확인 필요, 다른 언어판만, 비슷한 이름만 → 확인 필요, 없음)를 따른다.
`src/core/match.mjs`에 구현되어 있고 `tests/core.test.mjs`가 규칙마다 검사한다.

## 테스트

```bash
npm test                                   # node --test tests/index.js — 185개 통과
npm run check                              # check-copy + check-secrets
node scripts/export-static.mjs             # dist/ 정적 배포본
node scripts/smoke.mjs http://localhost:8787
```

- 단위·계약·배치 테스트는 모두 오프라인이다(가짜 fetch). 실제 키가 없어도 통과한다.
- 브라우저 검증은 `../qa/qa_e2e.py`(Playwright Chromium, 375×812·1440×900, JS 끔 포함)로 했고 결과는 `../qa/qa-e2e-result.json`에 있다.
- `docs/screenshots/`의 캡처는 저장소 밖의 Playwright Chromium 스크립트로 배포 주소를 열어 찍는다.
- 키 노출 검사: `bash scripts/check-secrets.sh` → `grk_` 뒤에 긴 문자열이 붙은 형태 0건, `data/`·`dist/` 포함.

## 다른 분야로 바꿔 쓰기

1. `config/fields.mjs`의 `FIELDS`에서 분야 `key`(GenRank.com 카테고리 key)와 `name`, 그리고 뼈대에 쓸 문단 제목 `sections`를 바꾼다.
2. `config/thresholds.mjs`에서 기준값(M≥5, D≥2, 분야당 10개 등)을 조정한다.
3. 자기 GenRank.com API 키를 `https://www.genrank.com/api-key`에서 발급받아 `.dev.vars`에 넣고 `npm run refresh`를 실행한다.
   키는 한 사람 계정에 하나이며, 남의 키를 쓰거나 공유하면 안 된다.
4. `PUBLIC_SITE_URL`을 자기 배포 주소로 바꾸고 `npm run export` → Cloudflare Pages에 올린다.
5. 다른 언어판(en·ja)으로 바꾸려면 `language=ko`를 쓰는 곳(단일 상수)을 바꾸고, 위키백과 API 주소도 그 언어판으로 바꾼다. 지수는 언어끼리 섞이지 않는다.

## 출처와 측정 주

- 모든 화면과 공유 그림에 **출처: GenRank.com**을 적는다. GenRank.com 또는 위키미디어 재단이 만들거나 보증한 서비스가 아니다.
- 측정 주는 `YYYY-MM-DD 주 측정` 형식이며, 날짜는 응답의 `week_start`(그 주 일요일, KST)다. 주차 번호는 계산하지 않는다.
- M은 "최근 4주", K와 출처 후보는 "한 주" 기준임을 문장 옆에 적는다.
- AI 답변에 나온 횟수는 품질이나 판매 순위가 아니고, 문서를 만들 근거도 되지 않는다.
- GenRank.com 데이터는 API v2 실응답만 쓰고, 561개 분야 중 12개 분야의 상위 이름만 다룬다. 전체 목록 내려받기나 공개 API를 두지 않는다.
- 횟수 합계와 문서 유무 대조는 이 서비스의 계산이다.

## 만든 방법과 출처

- AI 코딩 도구: Claude (Anthropic) — Claude Code `claude-opus-5-6` (effort: high).
  사용 부위: 기획·요구사항 정리, PRD 작성, 코드 작성·리팩터링, 테스트 작성, 문서·문구 교정.
  서비스 안에서는 언어 모델을 호출하지 않으며 문서 본문을 생성하지 않는다.
- 외부 데이터: GenRank.com API v2(출처: GenRank.com), 한국어 위키백과 MediaWiki API(제목·유무·링크만, 본문 CC BY-SA 4.0), 위키데이터(CC0).
- 인용된 외부 페이지: 제목과 주소만 표시(각 저작권자).
- 글꼴: 새로 내려받지 않고 기기의 명조·고딕 글꼴(`Noto Serif KR`, `Noto Serif CJK KR`, `Apple SD Gothic Neo`, `Noto Sans CJK KR`, `Malgun Gothic`)을 쓴다. 외부 글꼴 서버를 부르지 않는다.
- 라이브러리: 없음. Node.js 22 내장 기능(`node:http`, `node:test`, `fetch`)과 순수 HTML/CSS/JS만 쓴다.
- 배포: Cloudflare Pages(정적 `dist/` + Pages Function `/api/wiki-check`), GitHub Actions(평일 갱신 템플릿).

## 배포 절차

```bash
# 1) 공개 저장소에 올리기 (app/ 폴더가 저장소 루트)
git init && git add . && git commit -m "아직 없는 문서: 첫 구현"
git remote add origin https://github.com/<계정>/not-yet-written.git
git push -u origin main

# 2) 실제 데이터 스냅샷 만들기 (평일, KST)
export GENRANK_API_KEY=...        # 또는 .dev.vars
npm run refresh                   # data/snapshots/latest.json 생성

# 3) 배포 주소를 넣어 정적 배포본 만들기
PUBLIC_SITE_URL=https://not-yet-written.pages.dev PUBLIC_REPO_URL=https://github.com/<계정>/not-yet-written npm run export

# 4) Cloudflare Pages에 올리기 (Pages Function 포함)
npx --yes wrangler pages deploy dist --project-name=not-yet-written --branch=main
```

- `functions/api/wiki-check/[slug].js`는 Pages Functions로 함께 배포된다. 정적 배포본의 `/data/names.json`에서 slug→label을 찾고, 모르는 slug는 위키에 묻지 않는다.
- 정적 배포본의 `/status`는 `npm run export`를 실행한 시점의 상태다. 최신 갱신 결과는 workflow의 실행 요약(`refresh.out`)과 `data/refresh-log.json`에서 본다.
- GitHub Actions 비밀값: `GENRANK_API_KEY`, `CLOUDFLARE_API_TOKEN`(Pages 배포 권한), `CLOUDFLARE_ACCOUNT_ID`. 저장소 변수: `PUBLIC_SITE_URL`.
- 무료 요금제의 Cloudflare Pages는 정적 요청·Functions 호출 한도 안에서 쓴다. 방문자는 GenRank.com을 부르지 않으므로 한도 소진이 화면을 멈추지 않는다.

## 알려진 한계 (이번 단계에서 하지 않은 것)

- `data/`의 실데이터 스냅샷은 저장소에 올리지 않는다. 배포본은 2026-12-28에 받은 2026-12-27 주 실측 스냅샷(12분야 580이름·148 빈 문서)을 쓰고, 저장소를 새로 받으면 예시 스냅샷(`src/fixtures/snapshot.example.json`, 가상의 예시 데이터)으로 동작하다가 `npm run refresh`로 실데이터를 새로 받는다.
- 공유 그림은 SVG다. PNG(1080×1350 카드 저장)와 RSS는 P1 항목으로 남겨 두었다.
- `/status`의 정적 배포본은 빌드 시점 값이며 서버 상태를 실시간으로 보여 주지 않는다.
- 위키백과 재확인은 준비 시점 1회만 하며, 저장된 판정을 바꾸지 않는다(다음 갱신 때 반영).
- 클립보드 자동 복사는 HTTPS 또는 localhost에서만 동작하고, 그 밖에는 글상자로 펼친다.

## 라이선스

직접 쓴 코드는 MIT(`LICENSE`). GenRank.com 데이터, 한국어 위키백과·위키데이터, 인용 페이지의 제목·주소는 각자의 조건을 따른다.
