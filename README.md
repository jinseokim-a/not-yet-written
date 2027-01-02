# 아직 없는 문서

AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 찾아, 첫 문서를 쓸 준비물을 만든다.
수요일 밤 10시, 퇴근 뒤 위키백과 편집 창을 열었는데 쓸 주제가 없을 때 연다.

- 배포 주소: https://not-yet-written.pages.dev
- 주간 피드(RSS): https://not-yet-written.pages.dev/feed.xml
- 출처: GenRank.com (Source: GenRank.com)
- 코드: https://github.com/jinseokim-a/not-yet-written
- 시연 영상: https://www.youtube.com/watch?v=Z07W1XGAn_E
- 화면 캡처: [`docs/screenshots/`](docs/screenshots/)
- 만든 사람: 김진서 (단독 명의)

## 실행 방법

Node.js 22 이상만 있으면 된다. 외부 패키지 설치가 없다(`npm install` 불필요).

```bash
npm test                 # 단위·계약·배치·렌더·HTTP 테스트 (262개)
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

## 이 데이터로만 밝혀진 3가지 사실

2026-12-27 주 스냅샷에서 바로 센 값이다. `/insights` 페이지, 첫 화면의 역설 대조표·발견 카드, 한 장 요약 SVG(`/insights/report.svg`)가 모두 같은 `computeInsights()`를 쓴다. [3가지 발견과 근거 전체](https://not-yet-written.pages.dev/insights) · [한 장 요약 1080×1350 SVG](https://not-yet-written.pages.dev/insights/report.svg)

1. **AI가 가장 자주 부르는 이름 20개 중 3개가 한국어 위키백과에 없다.** 1위 스팟 잇! — 최근 4주 AI 답변 77번 · 인용 도메인 22곳 · 한국어 위키백과 문서 0줄. 상위 100개로 넓히면 9개다.
2. **게임 이벤트는 50개 중 33개가 비었는데, 한국 영화는 50개 중 빈 문서가 하나도 없다.** 분야별 빈 문서 비율 — 게임 이벤트 66%(33/50) vs 한국 영화 0%(0/50). 격차 66%p.
3. **문서 없는 이름 148개는 AI 답변에 1147번 불렸고, 288개 도메인에서 인용됐다.** 인용 페이지 927개를 모았지만 한국어 위키백과 문서는 0개다. 도메인 2곳 이상 69개 · 5곳 이상 49개.

한 줄 인용(첫 화면과 `/insights`의 `한 줄 인용 복사` 버튼이 복사하는 문장): "AI가 가장 자주 부르는 이름 20개 중 3개는 한국어 위키백과에 없다. 1위 스팟 잇! — AI 답변 77번 · 인용 도메인 22곳 · 문서 0개. 출처: GenRank.com · 2026-12-27 주 측정"

## 화면 먼저 — 2027-01-02 라이브 캡처

배포 주소 https://not-yet-written.pages.dev 를 Playwright Chromium(Noto CJK 글꼴, 2배 해상도)으로 찍은 2027-01-02 캡처다(2026-12-27 주 측정). 29장이 `docs/screenshots/`에 있고, 아래는 그중 6장이다.

| 데스크톱 1440×900 홈 | 데스크톱 1440×900 빈칸 스튜디오 `/studio` |
|---|---|
| ![데스크톱 1440×900 첫 화면](docs/screenshots/desktop-home.png) | ![데스크톱 1440×900 빈칸 스튜디오: 왼쪽 목록, 오른쪽 빈칸 카드](docs/screenshots/desktop-studio.png) |

| 휴대폰 375×812 홈 | 문서 준비지 `/n/스팟-잇` | 첫 문단·각주 초안 빌더 | 빈칸 스튜디오 |
|---|---|---|---|
| ![휴대폰 375×812 첫 화면](docs/screenshots/mobile-home.png) | ![휴대폰 375×812 문서 준비지 스팟 잇!](docs/screenshots/mobile-name.png) | ![휴대폰 초안 빌더: 출처 2개를 체크해 각주 2개가 조립된 화면](docs/screenshots/mobile-name-draftview.png) | ![휴대폰 375×812 빈칸 스튜디오](docs/screenshots/mobile-studio.png) |

첫 화면에는 **AI 답변 77번(붉은 눈금 77개) ↔ 한국어 위키백과 0줄(빈 줄)** 을 나란히 세운 역설 대조표 `.paradox`가 이름 위에 있고, 그 아래로 `이 문서 준비하기`, `한 줄 공유 문장 복사`, `빈칸 카드 내려받기 · 1080×1350 SVG`가 이어진다. 스튜디오에서는 이름을 고를 때마다 카드·인용·원문 링크가 바뀌고, 초안 빌더에서는 체크한 출처가 그대로 각주가 된다.

### 휴대폰 375×812 첫 화면 — 위에서 아래로 글자 배치

```text
+--------------------------------------------+  상단 막대 52px, 스크롤해도 고정
| 아직 없는 문서               [준비 중 N]   |  16/24 굵게 · 버튼은 준비한 이름이 있을 때만
+--------------------------------------------+  책상 #E6ECE8 · 좌우 20px
| AI는 부르는데                              |  고딕 700 23/30 #17211C · y 67~127
| 백과사전에는 없는 이름                     |
| 2026-12-27 주 측정 · 매주 월요일 새 측정   |  주소 줄 14/22 · 날짜만 굵게 · y 145~211
| 주 갱신 · 이번 주 새로 뜬 빈칸 34개 ·      |  화면에서는 세 줄
| RSS 구독 · RSS 주소 복사 · 3가지 발견 ·    |  'RSS 주소 복사'는 누르면 주소가 복사되는 버튼
| 빈칸 스튜디오에서 골라 보기                |  /studio로 간다
| 이름·질문 찾기                             |  라벨 13/19 #4C5A53 · y 221~288
| [이름이나 질문을 넣어 보기 (예: ] [찾기]   |  입력칸·버튼 높이 44px #FCFDFB
| [보드게임 및 퍼즐] [산 및 등산로] [한국 >  |  칩 42px · 옆으로 민다 · y 300~350
+============================================+  원고면 #FCFDFB · 위 2px 먹선 · y 360
| AI 답변 77번 × 인용 도메인 22곳 ×          |  세 값 13/20 · y 376~396 · 화면에서는 한 줄
| 위키백과 문서 없음                         |  '문서 없음'에만 점선 밑줄
+--------------------------------------------+  역설 대조표 위 1px 괘선 · y 402~517
| AI 답변 · 최근 4주   |  한국어 위키백과    |  라벨 12.5/18 #4C5A53 · 가운데 1px 괘선
| 77번                |  0줄               |  숫자 명조 600 36/40 (77 붉은 #B0281F, 0 먹색) · 단위 15px
| ▮▮▮▮ 77개 눈금 …    |  ─ ─ ─ ─ 빈 줄 ─ ─  |  눈금 3×10px 2px 간격(한 번에 하나) ↔ 빈 줄 1px 점선
+--------------------------------------------+  아래 1px 괘선
| 스팟 잇!|                                  |  명조 600 44/50 #B0281F · 깜박이는 커서 · y 527~577
| 스팟 잇!는 최근 4주 AI 답변에 77번 나왔다. |  결론 17.5/27 #17211C · y 585~639
| 한국어 위키백과에는 아직 문서가 없다.      |
| [           이 문서 준비하기           ]   |  주 버튼 52px · 먹 바탕 · y 651~703
| 다른 이름 보기                             |  보조 링크 44px #1F4E79 · 아래 끝 y 755
| 한 줄 공유 문장 복사                       |  공유 줄 14.5/22 · 두 줄 y 757~845
+ - - - - - - 812px, 첫 화면 끝 - - - - - - +
| 빈칸 카드 내려받기 · 1080×1350 SVG         |  /card/스팟-잇.svg
| 1 빈칸 확인  12-28 10:02 대조, 문서 없음   |  준비 세 단계 y 855~1009 · 번호 상자 22px
| 2 출처 읽고 고르기                         |  제목 15/22 · 단계 사이 괘선 1px #B9C4BD
|   인용 페이지 30개 중 읽은 것만 체크       |  설명 13.5/21 #4C5A53
| 3 뼈대 복사·편집 창                        |
|   문단 제목 4개가 든 뼈대를 붙여 넣기      |
| 최근 4주 AI 답변이 77번 불렀고, …          |  해석 15.5/25
| 그런데 한국어 위키백과 문서는 0개다. …     |  이 문장만 굵게
| 최근 4주 AI 답변     77번                  |  장부: 화면에서는 항목이 위(13/19),
| 이 답변이 인용한 곳  22개 도메인 …         |  값이 아래(15.5/23), 행마다 괘선 1px
| 이 이름이 나온 질문  3개                   |
| 한국어 위키백과      문서 없음 · 대조 시각 |
| 측정 주              2026-12-27 주 측정    |
| GenRank.com 원문     이름·분야·질문 링크   |  링크 15px #1F4E79
+--------------------------------------------+  원고면 끝, 다시 책상 바탕 · y 1671
| 이 데이터로만 밝혀진 3가지                 |  발견 카드 y 1693~2254 · 위 2px 먹선 · 화면 폭 전체
| AI가 가장 자주 부르는 이름 20개 중 3개가 … |  제목 20/29 + 아래 1px 괘선
| "… 문서 0개. 출처: GenRank.com …"          |  인용문 15.5/25 · 한 줄 인용 복사
+--------------------------------------------+
| AI 답변에는 나오는데 위키백과에는 없는 …   |  소개 15/24 · y 2268~2338 · 휴대폰에서는 여기로 내린다
| 이번 주 새로 나온 이름 34개 · …            |  소식 y 2364~2516
| 다음 측정 시작까지 1일 · 1월 3일 (일) …    |  카운트다운 #next-measure
+--------------------------------------------+
| 지난 방문 이후                             |  두 번째 방문부터 보인다 · 위 2px 먹선 · 제목 20/29
| 지난 방문 01-02 · 준비 중 1개(체크 2/4) …  |  15.5/25 · 이어서 준비하기 링크
| 내 관심 분야                               |  담은 분야가 있을 때만 · 링크 44px
+--------------------------------------------+
| 출처 > 질문 > 대조 결과 > 다시 오면 …      |  옆판이 한 단으로 이어진다 · 푸터 y 4665~
+--------------------------------------------+
```

### 데스크톱 1440×900 첫 화면 — 왼쪽 원고면 704px, 오른쪽 옆판 360px

```text
+------------------------------------------------------------------------------------------------------------+
| 아직 없는 문서                                                                                             |  상단 막대 52px · 좌우 48px · 최대 1216px
+------------------------------------------------------------------------------------------------------------+
|        +--------------------------------------------------------+   +-----------------------------------+   |
|        | AI는 부르는데                                           |   | 이 발견을 뒷받침하는 출처          |   |  왼쪽 x 160 · 원고면 704px, 간격 56, 옆판 360px
|        | 백과사전에는 없는 이름                                  |   | a-ha.io 3 · boardlife.co.kr 2 …   |   |  소개 제목 36/46 · y 83~175
|        | AI 답변에는 나오는데 위키백과에는 없는 이름을 찾아…     |   |                                   |   |  소개 y 185~233
|        | 2026-12-27 주 측정 · 출처: GenRank.com                 |   | 이 이름이 나온 질문               |   |
|        | 2026-12-27 주 측정 · … · RSS 주소 복사 · 3가지 발견     |   | 질문 문장 · GenRank.com 질문 원문  |   |  주소 줄 두 줄 · y 249~293
|        | · 빈칸 스튜디오에서 골라 보기                           |   |                                   |   |
|        | 이름·질문 찾기 [________________________] [찾기]        |   |                                   |   |  찾기 y 303~347
|        | [보드게임 및 퍼즐] [산 및 등산로] [한국 영화] [12개 모두]|   | 이번 주 대조 결과                  |   |  칩 y 361~403
|        +========================================================+   | 분야 12 · 이름 580 · 문서 없음 148  |   |  원고면 y 421~1502
|        | AI 답변 77번 × 인용 도메인 22곳 × 위키백과 문서 없음    |   |                                   |   |  세 값 y 451~474
|        | AI 답변 · 최근 4주  │  한국어 위키백과                |   | 다시 오면 달라지는 것              |   |  역설 대조표 y 484~620
|        | 77번  ▮▮▮ 눈금 77개 │  0줄  ───────────────             |   |                                   |   |
|        | 스팟 잇!  (명조 600 64/72 #B0281F)                      |   |   (960px↑ 옆판은 스크롤 따라옴)     |   |  이름 y 636~708
|        | 스팟 잇!는 최근 4주 AI 답변에 77번 나왔다. …            |   |                                   |   |  결론 21/33 · y 716~782
|        | [이 문서 준비하기 280×52]  다른 이름 보기              |   |                                   |   |  주 버튼 y 794~846
|        | 한 줄 공유 문장 복사 · 빈칸 카드 내려받기 · 1080×1350   |   |                                   |   |  공유 줄 y 852~896
|        +- - - - - - - - - - 900px, 첫 화면 끝 - - - - - - - - - +   |                                   |   |
|        | 1 빈칸 확인      2 출처 읽고 고르기    3 뼈대 복사·편집 |   |                                   |   |  단계 y 914~1035
|        | 대조 문단 · 근거 장부(항목 8.4em | 값)                  |   |                                   |   |
|        +========================================================+   |                                   |   |
|        | 이 데이터로만 밝혀진 3가지                              |   |                                   |   |  발견 카드 y 1528~1978
|        | 이번 주 소식 · 다음 측정 (지난 방문 이후 · 내 관심 분야) |   +-----------------------------------+   |  소식 y 2004~2118
+------------------------------------------------------------------------------------------------------------+  푸터 y 2226~2408
```

### 빈칸 스튜디오 `/studio` — 휴대폰은 한 단, 데스크톱은 목록과 카드 두 단

```text
휴대폰 375×812                                   데스크톱 1440×900
+--------------------------------------------+  +----------------------------------------------------------------+
| AI는 부르는데 문서는 없는                  |  | AI는 부르는데 문서는 없는 이름을 골라 카드로 만든다             |  제목 y 103~148
| 이름을 골라 카드로 만든다    y 91~161      |  | 77번 ▮▮▮ 눈금 77개          │  0줄 ─────────────              |  역설 대조 리드
| 77번 ▮▮▮ 눈금 77개 | 0줄 ─ ─ ─            |  +================================================================+
+============================================+  | [전체 60] [보드게임 및 퍼즐 22] [산 및 등산로 1] … 칩 11개      |  조건 막대 y 422~599
| [전체 60] [보드게임 및 퍼즐 22] …          |  | 정렬 [AI 답변 많은 순]   최소 답변 [1번 이상]                   |
| 정렬 [AI 답변 많은 순]                     |  +----------------------------------------------------------------+
| 최소 답변 [1번 이상]         y 528~913     |  | 빈 문서 60개                                                    |  개수 y 611~634
+--------------------------------------------+  | 스팟 잇! (고른 줄: 붉은 이름)      | +------------------------+ |  목록 y 642~5265
| 빈 문서 60개                 y 925~948     |  | AI 답변 77번 · 인용 도메인 22곳 …  | | 빈칸 카드 1080×1350    | |  카드 y 642~1092
| 스팟 잇!  / 〈패왕별희〉 / … y 956~1356    |  | ================================== | | (폭 360px)             | |  고른 줄 아래 2px 먹선
|   목록 안에서 민다 · 첫 줄 높이 70px       |  | 〈패왕별희〉                       | +------------------------+ |
+--------------------------------------------+  | AI 답변 40번 · 인용 도메인 21곳 …  | 한 줄 인용                 |  첫 줄 높이 79px
| 빈칸 카드                    y 1436~1854   |  | ---------------------------------- | [한 줄 인용 복사]          |  복사 버튼 y 1205~1257
| [한 줄 인용 복사]            y 1967~2019   |  | 펭귄 얼음 깨기                     | 카드 내려받기 · 문서 준비  |
| 측정 주 · GenRank.com에서 보기 y 2115~2163 |  | …                                  | 측정 주 · GenRank.com 원문 |  원문 줄 y 1345~1393
+--------------------------------------------+  +----------------------------------------------------------------+
```

### 문서 준비지 `/n/스팟-잇` — 375px 세로 순서

| 자리 | y(375px) | 크기와 모양 |
|---|---|---|
| 원고면(세 값·역설 대조표·이름·공유 줄·장부·빈칸 카드) | 115~1611 | 첫 화면의 원고면과 같은 규칙 |
| 위키백과 재확인 `#recheck` | 1696~1722 | 16/26 굵게 · 상태에 따라 초록·주의색 |
| 내 편집 체크리스트 `.edit-checklist` | 1772~2046 | 4단계 · 줄마다 44px · 진행 막대 120×10px(y 1817~1827)와 `0/4 · 0%` |
| 출처 후보 30개 | 체크리스트 아래 | 체크 상자 22px · 줄마다 위아래 10px, 아래 1px 괘선 |
| 첫 문단·각주 초안 빌더 `.draft-builder` | 6712~6939 | 미리보기 `#draft-preview` 고정폭 13/21(빈 상태 y 6840~6887) · 복사 버튼 y 6895~6939 |

숫자 `23/30`은 글자 크기/줄 높이(px)이고, y는 Chromium에서 잰 위치다(2027-01-02 라이브 실측, `../qa/r8_live/layout-measure.json`). 768×1024 태블릿에서는 소개가 원고면 위로 돌아오고 준비 세 단계가 가로 세 칸, 장부가 항목·값 좌우 2열, 옆판이 2단이 된다. 1440×900 데스크톱에서는 원고면(1fr)+옆판(320px, 1120px부터 360px), 이름 페이지는 560px+512px의 2단이다.

- 첫 화면 주 버튼의 아래 끝은 375px에서 **703px**(812 안), 768px에서 **810px**(1024 안), 1440px에서 **846px**(900 안)이라 세 폭 모두 스크롤 없이 누를 수 있다. 주소 줄에 `RSS 주소 복사`와 `빈칸 스튜디오에서 골라 보기`가 들어가 7차보다 22px 내려갔다.
- 375×812에서는 공유 줄(y 757~845)의 첫 줄 `한 줄 공유 문장 복사`까지 첫 화면에 들어온다.
- 8개 폭(320·375·390·430·600·768·1024·1440) × 6화면(홈·분야·이름·질문·`/insights`·`/studio`) = **48조합의 가로 넘침 0**, 콘솔·페이지 오류 0이다.

`/insights`의 375px 배치: 맨 위 역설 대조 리드(`.paradox-lead`, y 427~542, AI 답변 77번 ↔ 한국어 위키백과 0줄) → 빈칸 스튜디오 링크 → 발견 3개(첫 발견 y 694~1010, 번호 줄 붉은 13/19 · 제목 22/31 · 설명 16/26, 발견 2 아래 격차 막대 두 개 `.fact-bars` 게임 이벤트 33/50 ↔ 한국 영화 0/50) → 분야 12줄(진행 막대 `<progress>`, `src/client/styles.css:522-530`) → TOP 5 표 → 이번 주 변화 → 공유 인용문.

### 이 서비스를 위해 정한 색·글꼴·크기·여백

| 항목 | 값 | 쓰는 곳 |
|---|---|---|
| 바탕 | 책상 `#E6ECE8` · 원고면 `#FCFDFB` · 알림 `#F6EFDC` | 화면 바탕 · 종이 한 장, 입력칸, 칩 · 배너 |
| 글자 | 먹 `#17211C` · 보조 `#4C5A53` · 링크 `#1F4E79` | 본문과 주 버튼 바탕 · 라벨, 설명 · 링크 |
| 뜻이 있는 색 | 교정 붉은색 `#B0281F` · 채워짐 `#17633F` · 주의 `#7A4B00` | 원고면 맨 위 큰 이름, 역설 대조표의 77과 눈금, `/insights`의 발견 번호와 비율 막대, 스튜디오에서 고른 이름 · 문서가 생김, 복사 완료, 체크리스트 진행 막대 · 출처 부족, 확인 실패 |
| 선 | 먹선 2px `#17211C` · 괘선 1px `#B9C4BD` · 조절선 1px `#6F7E76` | 원고면 위 · 역설 대조표, 장부, 단계, 목록 · 입력칸, 칩, 버튼 테두리 |
| 글꼴 | 이름·대조표 숫자 `Noto Serif KR` → `Noto Serif CJK KR` → `Nanum Myeongjo` → `AppleMyungjo` / 본문 `Pretendard` → `Apple SD Gothic Neo` → `Noto Sans CJK KR` / 뼈대·코드 `ui-monospace` | 기기에 있는 글꼴만 쓴다. 외부 글꼴 요청 0회. 횟수는 `tabular-nums`로 자릿수 폭을 맞춘다 |
| 이름 크기 | 44/50 → 56/64(600px부터) → 64/72(960px부터) | 13자 이상인 긴 이름은 30/37 → 40/49 → 46/55 |
| 역설 대조표 | 라벨 12.5/18 → 14/20 · 숫자 명조 600 36/40 → 44/48 → 52/56 · 단위 15/20 · 눈금 3×10px → 4×12px · 칸 간격 14 → 24px | AI 답변 77번(붉은 #B0281F) ↔ 한국어 위키백과 0줄(먹 #17211C) · 눈금은 한 번에 하나, 100개에서 멈추고 `+` · 오른쪽은 빈 줄 1px 점선 |
| 다른 글자 크기 | 소개 제목 23/30 → 31/40 → 36/46 · 결론 17.5/27 → 19.5/31 → 21/33 · 세 값 13/20 → 15/23 · 공유 줄 14.5/22 → 15/24 | 본문 16/26 · 장부 항목 13/19, 값 15.5/23 · 단계 제목 15/22, 설명 13.5/21 |
| 여백 | 화면 좌우 20 → 32 → 48px · 원고면 안쪽(위/좌우) 14/20 → 26/32 → 28/32px | 본문 최대 폭 1120px, 960px부터 1216px |
| 세로 간격(375px) | 세 값–대조표 6 · 대조표–이름 10 · 이름–결론 8 · 결론–버튼 12 · 버튼–공유 줄 2 · 공유 줄–단계 10 · 단계–해석 16 · 해석–장부 14px | 가까운 뜻끼리 좁게, 묶음 사이는 넓게 |
| 누르는 높이 | 주 버튼 52px(휴대폰은 가로 전체, 600px부터 최소 260px, 960px부터 280px) · 입력칸과 버튼 44px · 공유 줄 링크 44px · 스튜디오 칩·고르기 상자·체크리스트 줄·관심 분야 버튼 44px · 스튜디오 목록 줄 최소 56px · 첫 화면 칩 42px · 작은 링크 36px | 모서리 반경은 3px이 최대다 |
| 빈칸 스튜디오(8차) | 제목 26/35 → 34/45 · 목록 이름 명조 600 22/30 → 26/34 → 30/39 · 수치 13/19 · 카드 폭 전체 → 최대 420px → 360px 칸 | 휴대폰 목록은 최대 높이 400px 안에서 민다. 고른 줄은 이름을 붉게, 아래 괘선을 2px 먹선으로 바꾼다 |
| 편집 수첩·초안(8차) | 진행 막대 120×10px `#17633F` · 체크 줄 15/23 · 초안 미리보기 고정폭 13/21 | 색은 위의 토큰 11개만 쓴다 |
| 글자 명암비 | 원고면 위에서 먹 16.2:1 · 보조 7.1:1 · 이름 6.5:1 · 링크 8.5:1 | 글자는 WCAG AA 4.5:1 이상. 조절선 색(4.2:1)은 테두리와 곱셈 기호에만 쓴다 |
| 쓰지 않은 것 | 그라데이션, 그림자, 유리 효과, 그림문자, 한쪽 색 띠, 카드 격자, 크게 둥근 모서리, 인라인 스타일 | 문자열로 찾을 수 있는 것은 `scripts/check-copy.mjs`가 검사한다 |

### 스타일 파일에서 그대로 옮긴 규칙

[`src/client/styles.css`](src/client/styles.css)의 토큰(`src/client/styles.css:6-22`), 역설 대조표(`src/client/styles.css:184-204`), 이름(`src/client/styles.css:206-210`), 공유 줄(`src/client/styles.css:284-288`)에서 옮겼다.

```css
:root {
  --desk: #E6ECE8;
  --sheet: #FCFDFB;
  --ink: #17211C;
  --ink-soft: #4C5A53;
  --control: #6F7E76;
  --rule: #B9C4BD;
  --absent: #B0281F;
  --filled: #17633F;
  --caution: #7A4B00;
  --link: #1F4E79;
  --notice-bg: #F6EFDC;
  --serif: "Noto Serif KR", "Noto Serif CJK KR", "Nanum Myeongjo", "AppleMyungjo", serif;
  --sans: Pretendard, "Apple SD Gothic Neo", "Noto Sans CJK KR", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color-scheme: light;
}
.paradox {
  display: grid; grid-template-columns: minmax(0, 1fr) 1px minmax(0, 1fr); column-gap: 14px;
  min-width: 0; margin: 6px 0 10px; padding: 8px 0 9px; overflow-wrap: anywhere;
  border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule);
}
.paradox-rule { background: var(--rule); }
.paradox-k { font-size: 12.5px; line-height: 18px; letter-spacing: -0.01em; color: var(--ink-soft); }
.paradox-n {
  display: flex; align-items: baseline; gap: 3px; min-width: 0;
  font-family: var(--serif); font-size: 36px; line-height: 40px; letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums; color: var(--absent);
}
.paradox-n-zero { color: var(--ink); }
.paradox .tally { display: flex; flex-wrap: wrap; gap: 2px; min-width: 0; margin-top: 4px; }
.tick { flex: none; width: 3px; height: 10px; background: var(--absent); }
.paradox .tally-blank { height: 12px; margin-top: 4px; border-bottom: 1px dashed var(--rule); }
.name {
  font-family: var(--serif); font-weight: 600;
  font-size: 44px; line-height: 50px; letter-spacing: -0.035em;
  color: var(--absent); margin: 0 0 8px;
}
.sheet-share {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0 18px; min-width: 0; margin: 2px 0 0;
  font-size: 14.5px; line-height: 22px; overflow-wrap: anywhere;
}
.sheet-share a, .sheet-share button { display: inline-flex; align-items: center; min-width: 0; min-height: 44px; }
```

세 값 `.blank-axis`는 `src/client/styles.css:174`, 준비 단계 `.flow-step`은 `src/client/styles.css:224`, 장부 `.ledger-row`는 `src/client/styles.css:250`에 있다.
`@media (min-width: 600px)`은 `src/client/styles.css:626`에서 시작해 좌우 여백 32px, 이름 56px, 역설 대조표 숫자 44px, 칩 줄바꿈, 가로 세 칸 단계, 좌우 장부, 2단 옆판으로 바꾼다. `@media (min-width: 960px)`은 `src/client/styles.css:713`에서 시작해 원고면과 따라오는 옆판의 2단, 이름 64px, 대조표 숫자 52px, 최대 폭 1216px, 스튜디오의 목록·카드 2단으로 바꾼다. `@media (min-width: 1120px)`(`src/client/styles.css:760`)은 옆판을 360px로 넓히고 이름 페이지를 두 단으로 나눈다. 움직임을 줄이는 설정이면 `src/client/styles.css:769`에서 전환과 깜박임을 끈다.

6차에서 더한 측정 주 줄(`src/client/styles.css:473`), 발견 카드(`src/client/styles.css:478-481`), 제목 아래 괘선(`src/client/styles.css:483-486`), 인용문(`src/client/styles.css:492-495`), `/insights` 격차 막대(`src/client/styles.css:510`)·비율 줄(`src/client/styles.css:522-528`)의 규칙이다.

```css
.week-strip { font-size: 14px; line-height: 22px; color: var(--ink-soft); margin: 10px 0 10px; }
.insight-card {
  min-width: 0; margin: 22px -20px 0; padding: 16px 20px 18px;
  background: var(--sheet); border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule);
}
.insight-card h2 {
  font-size: 20px; line-height: 29px; letter-spacing: -0.02em; margin: 0 0 8px;
  padding-bottom: 8px; border-bottom: 1px solid var(--rule);
}
.share-quote {
  font-size: 15.5px; line-height: 25px; margin: 8px 0; padding: 10px 0;
  border-top: 1px solid var(--ink); border-bottom: 1px solid var(--rule);
}
.fact-bars { min-width: 0; margin: 0 0 14px; border-top: 1px solid var(--rule); overflow-wrap: anywhere; }
.rate-row, .fact-bar {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; align-items: center;
  padding: 9px 0; border-bottom: 1px solid var(--rule);
}
.rate-progress { width: 100%; height: 12px; accent-color: var(--absent); }
```

8차에서 더한 초안 미리보기(`src/client/styles.css:536-542`), 편집 수첩(`src/client/styles.css:545-571`), 빈칸 스튜디오(`src/client/styles.css:574-614`)에서 뼈대가 되는 규칙이다. 마지막 두 줄은 960px부터의 2단과 따라오는 카드다.

```css
.draft-preview {
  font-family: var(--mono); font-size: 13px; line-height: 21px; white-space: pre-wrap; overflow-wrap: anywhere; overflow-x: auto;
  background: var(--sheet); border: 1px solid var(--rule); padding: 12px; margin: 8px 0;
}
.checklist-progress-line progress { flex: none; width: 120px; height: 10px; accent-color: var(--filled); }
.interest-toggle[aria-pressed="true"] { background: var(--ink); border-color: var(--ink); color: var(--sheet); }
.revisit, .my-fields { min-width: 0; margin-top: 26px; padding-top: 14px; border-top: 2px solid var(--ink); }
.studio-controls { min-width: 0; padding: 12px 0 10px; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule); }
.studio-list { max-height: 400px; overflow-y: auto; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink); }
.studio-pick {
  display: block; width: 100%; min-height: 56px; padding: 9px 0; border: 0; background: none;
  color: var(--ink); font: inherit; text-align: left; cursor: pointer;
}
.studio-name {
  display: block; font-family: var(--serif); font-weight: 600; font-size: 22px; line-height: 30px;
  letter-spacing: -0.025em; overflow-wrap: anywhere;
}
.studio-pick[aria-pressed="true"] { border-bottom: 2px solid var(--ink); }
.studio-pick[aria-pressed="true"] .studio-name { color: var(--absent); }
  .studio-body { display: grid; grid-template-columns: minmax(0, 1fr) 360px; column-gap: 36px; align-items: start; }
  .studio-preview { position: sticky; top: 72px; margin-top: 0; }
```

### 흔한 AI 디자인을 피한 편집 원칙

1. **면과 괘선만 쓴다.** 상자를 둥글게 접거나 색을 채워 카드를 나누는 대신, 책상(`#E6ECE8`) 위에 원고면(`#FCFDFB`) 한 장을 놓고 굵은 먹선(2px)과 얇은 괘선(1px)으로 묶음을 가른다. 그라데이션·그림자·유리 효과·빛나는 테두리는 CSS 어디에도 없다(`scripts/check-copy.mjs`가 검사).
2. **색은 뜻이 있을 때만 더한다.** 기본은 먹(`#17211C`)과 보조(`#4C5A53`) 두 가지이고, 붉은색(`#B0281F`)은 교정 표시처럼 "문서 없음"과 AI 답변 횟수(역설 대조표의 77·눈금·`/insights` 비율 막대), 스튜디오에서 지금 고른 빈 문서 이름에만, 초록(`#17633F`)은 문서가 생겼을 때와 복사 완료, 체크리스트 진행에만 쓴다. 보라·파랑 그라데이션, 형광 강조색은 없다.
3. **그림문자·아이콘을 쓰지 않는다.** 번호는 22px 테두리 상자에 숫자(`1`·`2`·`3`)만 넣고, 아이콘 대신 말로 쓴다(이모지 0개).
4. **한글에 맞춘 활판 위계.** 제목은 고딕 700(23/30 → 31/40 → 36/46), 이름과 대조표 숫자는 명조 600, 본문은 16/26, 라벨은 13/19. `word-break: keep-all`로 낱말 가운데서 끊지 않고, 숫자는 `tabular-nums`로 자릿수를 맞추며, 제목은 `text-wrap: balance`로 마지막 줄에 한 글자만 남지 않게 한다.
5. **역설을 한 장면으로 그린다.** 첫 화면의 `.paradox`는 AI 답변 한 번에 눈금 하나(붉은 3×10px 막대)를 그어 77개를 쌓고, 위키백과 쪽은 빈 줄(1px 점선)로 둔다. 숫자만 적은 표가 아니라 "77번 말했는데 0줄"이 보이는 그림이다. 눈금은 100개에서 멈추고 `+`를 붙인다.
6. **한쪽 색 띠·같은 카드 격자를 쓰지 않는다.** 목록은 왼쪽 색 띠가 아니라 위 괘선과 아래 1px 선으로만 나뉘고(스튜디오에서 고른 줄도 이름 색과 아래 2px 먹선으로만 알린다, `src/client/styles.css:608-609`), 카드 격자 대신 원고면·장부·옆판의 세 면으로 나눈다. 모서리 반경은 버튼·입력칸·칩의 3px이 최대다.
7. **누르는 것은 넉넉하게.** 주 버튼 52px, 입력칸·공유 줄 링크·스튜디오 칩·체크리스트 줄 44px, 첫 화면 칩 42px. 375px에서 주 버튼 아래 끝이 703px이라 스크롤 전에 누른다.

### 스타일 경로와 다른 캡처

반응형 스타일: [`src/client/styles.css`](src/client/styles.css) — 기본(모바일 375px) · `@media (min-width: 600px)` 태블릿 · `@media (min-width: 960px)` 데스크톱
핵심 선택자: `.sheet` 원고면(화면 폭 전체 → 안쪽 여백 32px → 옆판과 2단) · `.paradox` 역설 대조표(2칸 + 가운데 1px 괘선) · `.flow` 준비 세 단계(세로 3줄 → 가로 3칸) · `.ledger-row` 장부(위아래 → 좌우) · `.evidence-side` 옆판(1단 → 2단 → 따라오는 옆 칸) · `.studio-body` 스튜디오(목록 아래 카드 → 목록 옆에 따라오는 카드)

2027-01-02 캡처 29장은 이렇게 나뉜다. `mobile-empty-field.png` 한 장만 로컬 서버 화면이고 나머지는 배포 주소에서 찍었다.

| 묶음 | 파일(`docs/screenshots/`) |
|---|---|
| 휴대폰 375×812 6장 | `mobile-home.png` · `mobile-name.png` · `mobile-field.png` · `mobile-question.png` · `mobile-insights.png` · `mobile-studio.png` |
| 태블릿 768×1024 4장 | `tablet-home.png` · `tablet-name.png` · `tablet-insights.png` · `tablet-studio.png` |
| 데스크톱 1440×900 6장 | `desktop-home.png` · `desktop-name.png` · `desktop-field.png` · `desktop-question.png` · `desktop-insights.png` · `desktop-studio.png` |
| 8차 새 기능 2장 | `mobile-name-draftview.png`(각주 2개가 조립된 초안) · `mobile-home-revisit.png`(지난 방문 이후·내 관심 분야) |
| 상태 10장 | `mobile-recheck-slow.png` · `mobile-recheck-error.png` · `mobile-recheck-filled.png` · `mobile-search-hits.png` · `mobile-search-empty.png` · `mobile-search-failed.png` · `mobile-share-copy.png` · `mobile-insights-share.png` · `mobile-resume-prep.png` · `mobile-empty-field.png` |
| 한 장 요약 1장 | `report-3-facts.png`(1080×1350) |

직접 고르고 만드는 기능: [빈칸 스튜디오와 첫 문단·각주 초안 빌더](#빈칸-스튜디오와-첫-문단각주-초안-빌더--8차-새-기능), [빈칸 카드, 매주 새 빈칸을 보내는 피드, 찾는 상자](#빈칸-카드주간-피드찾기--5차-새-기능).

## 빈 결과·느린 응답·API 오류 — 화면 상태와 실측 기록

2027-01-02 Playwright Chromium 375×812에서 확인했다. 느린 응답·오류·문서 생김은 라이브 페이지를 열고 브라우저가 받을 응답만 붙잡거나 끊거나 바꿔서 재현했다.

| 상황 | 화면에 나오는 것 | 확인한 값(`data-state`) | 코드 | 캡처 |
|---|---|---|---|---|
| 느린 응답 | 1.2초가 넘으면 "위키백과 응답이 늦다. 12-28 10:02에는 문서가 없었다." 응답이 오면 "지금도 문서가 없다 · 11:10 확인" | `pending` → `slow`(화면을 연 지 1,614ms에 읽은 값) → `ok` | `src/client/app.js:657` | [느린 응답](docs/screenshots/mobile-recheck-slow.png) |
| API 오류 | "위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다."와 `다시 확인` 버튼(`#recheck-retry`) | `error` | `src/client/app.js:738` | [API 오류](docs/screenshots/mobile-recheck-error.png) |
| 그사이 문서 생김 | "그사이 스팟 잇! 문서가 생겼다". 뼈대 복사·편집·초안 동작을 감춘다 | `filled` · `#prep-actions`, `#copy-bar`, `.skeleton-view`는 `hidden`(코드는 `#draft-builder`도 감춘다) | `src/client/app.js:723` (`hidePrepActions`) | [문서 생김](docs/screenshots/mobile-recheck-filled.png) |
| 빈 결과(찾기) | "찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다." | `empty` | `src/client/app.js:815` (`showMessage`) | [찾기 결과 없음](docs/screenshots/mobile-search-empty.png) |
| 찾기 색인 실패 | "찾기 목록을 받지 못했다. 분야 칩을 눌러 본다." | `error` | `src/client/app.js:771` (`loadIndex` 안) | [색인 실패](docs/screenshots/mobile-search-failed.png) |
| 빈 결과(분야) | "이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다."와 빈 문서가 있는 다른 분야 링크 | `empty` · 첫 화면은 `.sheet`, 분야 페이지는 `.conclusion`에 붙는다 | `src/server/render.mjs:535`(첫 화면) · `src/server/render.mjs:580`(`renderFieldEmpty`) | [빈 분야](docs/screenshots/mobile-empty-field.png) |
| 빈 결과(스튜디오) | 중국 영화 + 50번 이상을 고르면 "조건에 맞는 빈 문서가 없다. 횟수 조건을 낮춘다."와 `조건에 맞는 빈 문서 0개 · 전체 60개`. 카드 미리보기는 감춘다 | `#studio-empty`의 `empty` · 0행. 횟수 조건을 1번으로 되돌리면 1행 | `src/client/app.js:612` (`initStudio`) | — |
| 빈 초안 | 체크한 출처가 0개면 "출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다." | `empty` → 체크하면 `ready` | `src/client/app.js:349` (`initDraftBuilder`) | [조립된 초안](docs/screenshots/mobile-name-draftview.png) |
| 한 줄 인용 복사 | 첫 화면 발견 카드의 `한 줄 인용 복사`를 누르면 `복사했다`로 바뀌고 1.5초 뒤 돌아온다. 클립보드 내용 = `data-quote`(117자) | 버튼 글자 `복사했다` · 클립보드와 `data-quote` 일치 | `src/client/app.js:839`(`initCopyQuote`) | [인용 복사](docs/screenshots/mobile-share-copy.png) |

문구는 `src/core/copy.mjs`의 `stateCopy` 한 곳에 있고, 서버가 모든 화면의 `<script id="state-data">`로 내려보낸다. 브라우저 스크립트는 `ST(key, 기본 문장)`으로 그 값을 읽는다.

```js
// src/client/app.js:657-661
    recheckTimer = setTimeout(function () {
      recheck.textContent = ST('recheckSlow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.').replace('{when}', lastWhen);
      recheck.className = 'recheck state-caution';
      recheck.setAttribute('data-state', 'slow');
    }, 1200);
```

- 검증 로그 `../qa/r8_live/states-report.json`: `slow.elapsedMs` 1614 · `slow.after.state` `slow` · `slow.afterResolve.state` `ok` · `error.retry` true · `filled.prepActionsHidden` true · `search.emptyState` `empty` · `search_error.state` `error` · `quote.label` `복사했다` · `quote.match` true
- 스튜디오와 초안 로그 `../qa/r8_live/interact-report.json`: `studio_empty.emptyState` `empty` · `studio_empty.rows` 0 · `studio_after_reset.rows` 1 · `name_initial.draftState` `empty` · `name_draft.state` `ready`
- 빈 분야는 후보가 없는 스냅샷을 로컬 서버로 띄워 확인했다(`../qa/r8_live/empty-field.json`의 `state` `empty`). 나머지는 `https://not-yet-written.pages.dev`에서 확인했다.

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
| ![휴대폰 빈칸 스튜디오](docs/screenshots/mobile-studio.png) | ![데스크톱 빈칸 스튜디오](docs/screenshots/desktop-studio.png) |
| ![태블릿 첫 화면](docs/screenshots/tablet-home.png) | ![태블릿 이름 페이지](docs/screenshots/tablet-name.png) |

배포 주소 https://not-yet-written.pages.dev 의 화면을 Chromium(Noto CJK 글꼴)으로 찍은 2027-01-02 캡처 29장이다(2026-12-27 주 측정). `mobile-empty-field.png` 한 장만 후보가 없는 스냅샷을 로컬 서버로 띄운 화면이다.
위 표의 12장은 위에서부터 첫 화면, 이름 페이지(문서 준비지), 분야 페이지, 질문 페이지, 빈칸 스튜디오, 맨 아래 태블릿 768×1024다. 나머지 17장은 아래와 같다.

| 다른 캡처 | 보이는 것 |
|---|---|
| [`mobile-name-draftview.png`](docs/screenshots/mobile-name-draftview.png) | 8차: 출처 2개를 체크해 각주 2개가 조립된 초안 빌더 |
| [`mobile-home-revisit.png`](docs/screenshots/mobile-home-revisit.png) | 8차: 두 번째 방문의 첫 화면 — 다음 측정, 지난 방문 이후, 내 관심 분야 |
| [`tablet-studio.png`](docs/screenshots/tablet-studio.png) | 8차: 태블릿의 빈칸 스튜디오 |
| [`mobile-insights.png`](docs/screenshots/mobile-insights.png) · [`tablet-insights.png`](docs/screenshots/tablet-insights.png) · [`desktop-insights.png`](docs/screenshots/desktop-insights.png) | `/insights` 세 폭 |
| [`mobile-insights-share.png`](docs/screenshots/mobile-insights-share.png) | `/insights`의 공유 인용문과 복사 버튼 |
| [`mobile-share-copy.png`](docs/screenshots/mobile-share-copy.png) · [`mobile-search-hits.png`](docs/screenshots/mobile-search-hits.png) | 첫 화면 발견 카드의 인용 복사 · 이름·질문 찾기 결과 |
| [`report-3-facts.png`](docs/screenshots/report-3-facts.png) | 한 장 요약 `/insights/report.svg`(1080×1350) |
| [`mobile-recheck-slow.png`](docs/screenshots/mobile-recheck-slow.png) · [`mobile-recheck-error.png`](docs/screenshots/mobile-recheck-error.png) · [`mobile-recheck-filled.png`](docs/screenshots/mobile-recheck-filled.png) | 준비지 재확인: 느린 응답 · 오류 · 그사이 문서 생김 |
| [`mobile-search-empty.png`](docs/screenshots/mobile-search-empty.png) · [`mobile-search-failed.png`](docs/screenshots/mobile-search-failed.png) | 찾기: 결과 없음 · 색인 실패 |
| [`mobile-resume-prep.png`](docs/screenshots/mobile-resume-prep.png) | 뼈대를 복사한 뒤 첫 화면의 이어 쓰기 링크 |
| [`mobile-empty-field.png`](docs/screenshots/mobile-empty-field.png) | 기본 분야에 후보가 없는 첫 화면 (로컬) |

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
| 빈칸 스튜디오 `/studio` | 목록 줄마다 횟수·인용 도메인·분야, 고른 이름의 측정 주와 GenRank.com 이름 원문 링크 |
| 3가지 발견 `/insights` | 발견마다 이름·분야 페이지와 `GenRank.com에서 보기` 링크, 분야 12줄마다 원문 링크, TOP 5 행마다 원문 링크 |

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
| 3가지 발견 `/insights` | 발견, 분야 비율, TOP 5 | 분야 줄마다 `/ko-kr/c/{key}` · TOP 5 행마다 `/ko-kr/e/{slug}` | 머리, 이번 주 변화, 공유 인용문 |
| 빈칸 스튜디오 `/studio` | 빈 문서 60개, 고른 이름의 카드와 인용 | 맨 위 이름과 고른 이름 `/ko-kr/e/{slug}` | 소개 문장, 카드 아래, 인용문 |

모든 화면의 푸터에 `출처: GenRank.com`을 적고, 데이터를 보여 주는 화면에는 `YYYY-MM-DD 주 측정`을 함께 적는다.

### 항목별 원문 매핑

항목의 slug나 key를 그대로 원문 주소에 넣는다. 주소를 만드는 함수는 `src/core/skeleton.mjs:53-55`에만 있다.

| 항목 | 우리 화면 | GenRank.com 원문 | 만드는 함수 | 실제 예 |
|---|---|---|---|---|
| 이름 | `/n/{slug}` | `/ko-kr/e/{slug}` | `genrankEntityUrl` | `/n/스팟-잇` → [`/ko-kr/e/스팟-잇`](https://www.genrank.com/ko-kr/e/%EC%8A%A4%ED%8C%9F-%EC%9E%87) |
| 분야 | `/f/{key}` | `/ko-kr/c/{key}` | `genrankCategoryUrl` | `/f/products-baby-boardgames` → [`/ko-kr/c/products-baby-boardgames`](https://www.genrank.com/ko-kr/c/products-baby-boardgames) |
| 질문 | `/q/{slug}` | `/ko-kr/q/{slug}` | `genrankQuestionUrl` | `/q/board-games-families-kids-ko` → [`/ko-kr/q/board-games-families-kids-ko`](https://www.genrank.com/ko-kr/q/board-games-families-kids-ko) |

```js
// src/core/skeleton.mjs:53-55
export const genrankEntityUrl = (slug) => `${GENRANK_HOME_URL}/e/${encodeURIComponent(slug)}`;
export const genrankCategoryUrl = (key) => `${GENRANK_HOME_URL}/c/${encodeURIComponent(key)}`;
export const genrankQuestionUrl = (slug) => `${GENRANK_HOME_URL}/q/${encodeURIComponent(slug)}`;
```

- 2027-01-02에 브라우저로 `/ko-kr/e/스팟-잇`을 열어 제목 "스팟 잇!: GenRank.com 순위"를 확인했다. 그 페이지가 거는 질문 링크가 `/ko-kr/q/board-games-families-kids-ko`인 것도 확인했다.
- `tests/links.test.mjs`(10개)가 홈·분야·이름·질문·`/insights`·`/studio`의 HTML에서 원문 링크를 모두 뽑아, 스냅샷에 있는 이름·분야·질문으로만 가는지와 줄마다 그 줄의 항목으로 가는지 확인한다. 질문을 모르는 출처에는 질문 원문 링크를 달지 않고, 빈 스냅샷에서도 잘못된 주소를 만들지 않는다.
- 스튜디오는 원문 주소를 항목 데이터에 담아 보내므로, 이름을 고르면 링크도 그 이름의 원문으로 바뀐다. 펭귄 얼음 깨기를 골라 `/ko-kr/e/펭귄-얼음-깨기`로 바뀐 것을 확인했다.

### 데이터 행 옆 원문 링크 — 실제 HTML

2027-01-02에 만든 `dist/`에서 그대로 옮겼다. 차례로 `/f`의 분야 줄, 분야 페이지의 다른 이름 줄, `/insights`의 분야 줄, 질문 페이지의 이름 줄, `/insights`의 TOP 5 행이다.

```html
<li><a class="field-link" href="/f/products-baby-boardgames">보드게임 및 퍼즐</a><span class="field-sum">확인한 이름 50개 중 32개 문서 없음 · 확인 필요 1개 · <a href="https://www.genrank.com/ko-kr/c/products-baby-boardgames" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a></span><button type="button" class="interest-toggle" data-field="products-baby-boardgames" aria-pressed="false">관심 분야</button></li>

<li><a href="/n/%ED%8E%AD%EA%B7%84-%EC%96%BC%EC%9D%8C-%EA%B9%A8%EA%B8%B0">펭귄 얼음 깨기</a> <span class="muted">최근 4주 AI 답변 38번 · 인용 도메인 13곳</span> · <a href="https://www.genrank.com/ko-kr/e/%ED%8E%AD%EA%B7%84-%EC%96%BC%EC%9D%8C-%EA%B9%A8%EA%B8%B0" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a></li>

<li class="rate-row">
<a class="rate-field" href="/f/events-gaming">게임 이벤트</a>
<progress class="rate-progress" max="50" value="33" aria-label="게임 이벤트: 50개 중 33개 문서 없음"></progress>
<span class="rate-num">문서 없음 33/50 · 66%</span>
<a class="rate-src" href="https://www.genrank.com/ko-kr/c/events-gaming" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a>
</li>

<p class="hint">최근 4주 AI 답변 77번 · 2026-12-27 주 측정 · 인용 도메인 22곳 · <a href="https://www.genrank.com/ko-kr/e/%EC%8A%A4%ED%8C%9F-%EC%9E%87" target="_blank" rel="noopener noreferrer">GenRank.com 이름 원문</a></p>

<tr><th scope="row"><a href="/n/%EC%8A%A4%ED%8C%9F-%EC%9E%87">스팟 잇!</a></th><td data-label="최근 4주 AI 답변">77번</td><td data-label="인용 도메인">22곳</td><td data-label="분야"><a href="/f/products-baby-boardgames">보드게임 및 퍼즐</a></td><td data-label="원문"><a href="https://www.genrank.com/ko-kr/e/%EC%8A%A4%ED%8C%9F-%EC%9E%87" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a></td></tr>
```

같은 `dist/`에서 센 수다. 주소가 나온 횟수에는 JSON-LD의 `isBasedOn`, 출처 체크 상자의 `data-url`, 스튜디오 목록 데이터 60개의 원문 주소도 들어 있어, 누를 수 있는 링크 수를 따로 적었다.

| 화면 | `https://www.genrank.com`이 나온 횟수 | 그중 누를 수 있는 링크 | `GenRank.com에서 보기` 문구 |
|---|---|---|---|
| `/` | 16 | 16 | 4 |
| `/f` | 13 | 13 | 12 |
| `/f/products-baby-boardgames` | 47 | 47 | 28 |
| `/n/스팟-잇` | 43 | 41 | 5 |
| `/q/board-games-families-kids-ko` | 9 | 8 | 0 |
| `/insights` | 26 | 25 | 24 |
| `/studio` | 64 | 3 | 2 |

- 질문 페이지는 `GenRank.com에서 보기` 대신 `GenRank.com 질문 원문 보기`, `GenRank.com 분야 원문 보기`, `GenRank.com 이름 원문`으로 적는다.
- 6차에서 링크를 더한 곳: `/f`의 분야 줄, 분야·이름 페이지의 다른 빈 문서 줄, 새 이름 줄, 첫 화면 소식 줄, `/insights`의 분야 줄과 TOP 5 행, 옆판 대조 결과, 404의 분야 줄.

## 다시 찾아오는 이유

### 내 편집 수첩 — 이 브라우저에만 남는 기록(8차)

로그인 없이 편집을 이어 가게 하는 기록이다. 모두 `localStorage`에만 저장하고 서버로 보내지 않는다. 서버는 빈 자리와 견줄 목록만 내려보내고, 채우는 일은 브라우저가 한다.

| 기능 | 보이는 곳과 내용 | 저장 키 | 코드 |
|---|---|---|---|
| 편집 체크리스트 | 빈 문서 이름의 준비지 `.edit-checklist`. 문서 없음 확인 → 출처 읽고 고르기 → 뼈대나 초안 복사 → 편집 창에 붙여 넣기 4단계와 진행 막대 `2/4 · 50%`. 뼈대나 초안을 복사하면 복사 단계가 저절로 켜진다 | `nyw:check:v1` | `renderChecklist` `src/server/render.mjs:866` · `initChecklist` `src/client/app.js:388` · `autoCheckStep` `src/client/app.js:398` |
| 관심 분야 | 분야 페이지와 `/f` 목록의 버튼으로 담고 뺀다. 첫 화면 `#my-fields`에 담은 분야 링크가 모인다 | `nyw:fields:v1` | `renderInterestToggle` `src/server/render.mjs:517` · `initInterests` `src/client/app.js:427` |
| 지난 방문 요약 | 두 번째 방문부터 첫 화면 `#revisit`에 지난 방문 날짜, 준비 중인 이름 수와 체크 수, 그 뒤 새로 나온 이름 수를 적고 최근에 체크한 이름으로 잇는다 | `nyw:visit:v1` | `renderNotebook` `src/server/render.mjs:501` · `initRevisit` `src/client/app.js:491` |
| 다음 측정 카운트다운 | 첫 화면 소식의 `#next-measure`. 저장된 화면을 며칠 뒤에 열어도 지금 시각으로 다시 센다 | 저장 안 함 | `initCountdown` `src/client/app.js:504` |
| RSS 주소 복사 | 첫 화면 주소 줄의 버튼. 누르면 `https://not-yet-written.pages.dev/feed.xml`이 복사된다 | 저장 안 함 | `renderWeekStrip` `src/server/render.mjs:479` · `initCopyText` `src/client/app.js:522` |

2027-01-02 라이브 실측(`../qa/r8_live/interact-report.json`)이다.

- 체크리스트: `0/4 · 0%` → 첫 단계 체크 `1/4 · 25%` → 초안 복사 `2/4 · 50%` → 새로고침해도 `2/4 · 50%`.
- 첫 방문에서는 지난 방문과 관심 분야가 감춰져 있다. 다시 열면 "지난 방문 01-02 · 준비 중 1개(체크 2/4) · 그 뒤 새 이름 0개 이어서 준비하기 — 스팟 잇!"이 보이고, 링크는 `/n/스팟-잇`으로 간다([캡처](docs/screenshots/mobile-home-revisit.png)).
- 카운트다운: "다음 측정 시작까지 1일 · 1월 3일 (일) 00:00 KST"(`data-next`는 `2027-01-02T15:00:00.000Z`).
- RSS 주소 복사: 버튼이 `복사했다`로 바뀌고 클립보드가 피드 주소와 같다.

체크를 모두 풀면 준비 중인 이름으로 세지 않고, 깨진 저장값은 버린다. 검사는 `tests/revisit.test.mjs`(7개)와 `tests/client.test.mjs`에 있다.

### 매주 바뀌는 것

- **매주 월요일 새 측정 주**: 첫 화면 주소 줄 `.week-strip`에 `매주 월요일 새 측정 주 갱신`과 이번 주 새로 뜬 빈칸 34개(`/insights#new`), `RSS 주소 복사`, 빈칸 스튜디오 링크가 있다. 새 측정은 평일에 반영된다.
- **이어 쓰기**: 뼈대를 한 번 복사하면 첫 화면 `.week-strip`에 `내 준비 목록 이어 쓰기 — 스팟 잇!` 링크가 나타난다(로그인 없이 `localStorage`만).
- **주간 피드**: [`/feed.xml`](https://not-yet-written.pages.dev/feed.xml)을 RSS 리더로 구독하면 새로 나온 빈칸을 받는다. 이번 주는 34개다. `/insights`의 한 줄 인용과 한 장 요약도 측정 주가 바뀌면 새 숫자로 바뀐다.
- **주간 측정**: GenRank.com이 매주 새로 측정하므로 첫 후보와 횟수, 인용 페이지가 바뀔 수 있다. 화면에는 다음 측정까지 남은 날이 나온다(2027-01-02에는 1일).
- **새로 나온 이름**: 지난주(2026-12-20) 목록에 없던 빈 문서 이름을 따로 센다. 이번 주는 34개다. 분야 페이지에서는 그 분야의 새 이름만 모아 보여 준다.
- **채워진 이름**: 지난 에디션에서 비어 있던 문서가 생기면 채워진 이름으로 옮겨 센다. 이번 주는 0개다.
- **준비 중 목록**: 뼈대를 복사한 이름은 화면 위 "준비 중"에 남는다. 로그인 없이 브라우저의 `localStorage`에만 저장하고, 한 번에 지울 수 있다.
- **갱신 기록**: `/status`에서 측정 주, 마지막 갱신 결과, 위키백과 대조 시각을 볼 수 있다.

## 디자인

빨간 펜으로 고친 원고지를 본떴다. 책상 위에 종이 한 장이 놓여 있고, 맨 위에 이름이 붉은 글씨로 크게 적혀 있다.

- **색**: 책상 `#E6ECE8`, 원고면 `#FCFDFB`, 잉크 `#17211C`, 괘선 `#B9C4BD`. 붉은색 `#B0281F`는 원고면 맨 위의 큰 이름, 역설 대조표의 횟수와 눈금, `/insights`의 발견 번호·비율 막대, 스튜디오에서 고른 이름에만 쓴다.
- **글꼴**: 이름은 명조(`Noto Serif CJK KR`), 나머지는 고딕(`Noto Sans CJK KR`, `Apple SD Gothic Neo`)이다. 기기에 있는 글꼴을 쓰고 외부 글꼴 서버를 부르지 않는다.
- **괘선**: 장부와 목록은 상자로 나누지 않고 굵은 선 하나와 얇은 괘선으로 항목을 가른다.
- **휴대폰(375×812)**: 상단 막대를 고정하고, 분야 칩은 한 줄로 밀어 본다. 원고면은 화면 폭을 다 쓰고, 세 값 → 이름 → 결론 → `이 문서 준비하기` → 준비 세 단계 → 근거 장부 순서로 놓는다. 소개 문장은 원고면 아래로 내린다. 준비 세 단계는 한 줄에 한 단계씩이다. 근거 장부는 항목을 위, 값을 아래에 쌓는다. 누르는 높이는 주 버튼 52px, 출처 고르기 줄 44px, 분야 칩 42px, 작은 링크 36px이다.
- **태블릿(600~959px)**: 좌우 여백을 32px로 넓히고 이름을 56px로 키운다. 분야 칩은 줄을 바꿔 모두 보이고, 준비 세 단계는 가로 세 칸, 장부는 항목과 값을 좌우로 놓는다. 옆판은 원고면 아래에서 2단이 되고 출처 칸이 더 넓다.
- **데스크톱(960px 이상)**: 홈·분야는 원고면과 옆판(320px, 1120px부터 360px)의 2단이고, 옆판은 스크롤해도 따라온다. 이름 페이지는 왼쪽에 원고면, 오른쪽에 문서 준비지를 둔다.
- **찾기 상자**: 라벨 13px 아래에 44px 높이의 입력칸과 버튼을 한 줄로 놓고, 600px부터는 라벨까지 한 줄이다. 결과는 바로 아래에 펼치고 줄마다 위에 1px 괘선을 둔다.
- **빈칸 카드**: 원고면 안에 1080:1350 비율 그대로 놓는다. 휴대폰은 폭을 다 쓰고, 600px부터는 최대 360px로 가운데에 둔다.
- **측정 주 줄과 발견 카드**: 측정 주 줄(`.week-strip`)은 14/22px이고 날짜를 굵게, 링크 4개(새 빈칸·RSS 구독·3가지 발견·빈칸 스튜디오)와 `RSS 주소 복사` 버튼을 함께 둔다. 원고면 아래 `.insight-card`는 위 2px 먹선·아래 1px 괘선에 제목 20/29(600px부터 24/34), 인용문 `.share-quote`는 위아래 괘선으로 가른다. 휴대폰 순서는 제목 → 측정 주 줄 → 찾기 → 칩 → 원고면 → 발견 카드 → 소개 → 소식 → 지난 방문·관심 분야다.
- **`/insights`**: 최대 폭 880px. 맨 위에 역설 대조 리드(`.paradox-lead`)를 두고, 발견마다 `발견 N`을 붉은 13/19로, 제목 22/31(600px부터 27/37), 설명 16/26, 근거 줄 순서로 놓는다. 발견 2 아래 `.fact-bars`는 가장 많이 빈 분야와 가장 적게 빈 분야를 같은 눈금의 `<progress>` 막대 두 개로 비교한다(게임 이벤트 33/50 ↔ 한국 영화 0/50). 분야 줄은 375px에서 분야명 → 막대 → 숫자·링크 세 줄, 600px부터 `9em 1fr 11em 9.5em` 네 칸에 숫자를 오른쪽 맞춤한다. `progress`는 높이 12px, `accent-color: var(--absent)`다.
- **역설 대조표(7차)**: 첫 화면·이름 페이지·`/insights` 맨 위의 `.paradox`는 왼쪽 `AI 답변 · 최근 4주` 77번(붉은 명조 36/40, 600px부터 44/48, 960px부터 52/56)과 오른쪽 `한국어 위키백과` 0줄(먹색 명조)을 1px 괘선 하나로 가른다. 왼쪽 아래에는 답변 한 번에 하나씩 그은 눈금(`.tick` 3×10px, 600px부터 4×12px) 77개, 오른쪽에는 아무 눈금도 없는 빈 줄(1px 점선)이 있다.
- **공유 줄(7차)**: `.sheet-share`는 버튼 아래에 14.5/22(600px부터 15/24) 한 줄로, `한 줄 공유 문장 복사` 버튼과 `빈칸 카드 내려받기 · 1080×1350 SVG` 링크를 둔다. 600px부터 가운뎃점(·)이 보인다.
- **빈칸 스튜디오(8차)**: 조건 막대 `.studio-controls`는 위 2px 먹선·아래 1px 괘선, 칩과 고르기 상자는 44px이다. 목록 `.studio-list`는 휴대폰·태블릿에서 높이 400px 안에서 밀고, 960px부터는 전부 펼친 목록 옆에 360px 카드 칸이 따라온다.
- **편집 수첩·초안(8차)**: 체크리스트는 줄마다 44px와 아래 1px 괘선, 진행 막대는 120×10px 초록이다. 지난 방문·관심 분야는 위 2px 먹선과 제목 20/29로 가른다. 초안 미리보기는 고정폭 13/21에 1px 테두리이고, 빈 상태는 보조 글자색이다.
- **쓰지 않은 것**: 그라데이션, 그림자, 유리 효과, 그림문자, 한쪽 색 띠, 카드 격자. 외부 글꼴과 외부 스크립트도 없다. 이 가운데 문자열로 찾을 수 있는 것은 `scripts/check-copy.mjs`가 검사한다.

## 빈 결과·느린 응답·오류를 알리는 방법

| 상황 | 화면에 나오는 것 |
|---|---|
| 분야에 보여 줄 후보가 없음 | "이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다."와 빈 문서가 있는 다른 분야 링크 |
| 출처 후보가 없음 | "출처 후보를 찾지 못했다." 아직 받지 않았으면 "출처를 아직 확인하지 못했다." |
| 출처 도메인이 2곳 미만 | "출처 부족 — 지금은 쓰지 않는 편이 낫다"와 출처가 있는 다음 이름 링크. 뼈대 복사와 편집 창 링크는 뺀다 |
| 준비지 재확인이 느림 | 1.2초가 지나면 "위키백과 응답이 늦다. (마지막 대조 시각)에는 문서가 없었다."로 바꾸고, 응답이 오면 결과로 다시 바꾼다 |
| 준비지 재확인 실패 | "위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다."와 `다시 확인` 버튼 |
| 그사이 문서가 생김 | "그사이 (이름) 문서가 생겼다"와 문서 링크. 복사·편집 버튼과 초안 빌더를 숨긴다 |
| 찾는 이름이 없음 | "찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다." |
| 스튜디오 조건에 맞는 이름이 없음 | "조건에 맞는 빈 문서가 없다. 횟수 조건을 낮춘다." |
| 초안에 넣을 출처를 체크하지 않음 | "출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다." |
| 저장본이 지난 측정 주의 것 | 화면 위 배너 "(날짜) 주 측정 결과다. 새 측정은 끝난 뒤 평일에 반영된다." |
| GenRank.com API 오류 | 배너 "GenRank.com에서 새 데이터를 받지 못했다. 마지막으로 받은 주의 결과를 보여 준다." |
| 호출 한도 소진 | 배너 "이번 갱신에 쓸 호출을 모두 썼다. (날짜) 주 결과를 그대로 보여 준다." |
| 없는 주소 | 404 "찾는 페이지가 없다"와 첫 화면·분야 링크 |
| 화면 생성 실패 | 500 "화면을 만들지 못했다"와 첫 화면 링크(Node 서버로 열 때) |

- API 오류와 한도 소진 배너는 저장본의 `meta.genrank_refresh.status` 값을 읽어 띄운다. 지금 배치는 실패하면 이전 저장본을 건드리지 않고 결과를 `data/refresh-log.json`에만 적는다. 그래서 실제 갱신 실패는 이 두 배너가 아니라 지난 측정 주 배너와 `/status`의 최근 갱신 기록에 나타난다.
- 정적 배포본의 배너, 남은 날, `/status`는 `npm run export`를 실행한 시점의 값이다. 준비지 재확인은 열 때마다 새로 묻고, 첫 화면의 다음 측정 카운트다운은 브라우저가 지금 시각으로 다시 센다.

## 8차 개선에서 바꾼 것

2027-01-02에 고쳤다.

| 지적된 항목 (7차) | 바꾼 것 | 확인할 곳 |
|---|---|---|
| 독창성 5.4 — "이름 점검 보고서" | 조건을 바꿔 빈 문서를 고르면 카드·인용·원문 링크가 그 자리에서 바뀌는 빈칸 스튜디오 `/studio`. 이름 준비지에는 체크한 출처로 첫 문단 자리와 각주를 조립하는 초안 빌더 | [새 기능](#빈칸-스튜디오와-첫-문단각주-초안-빌더--8차-새-기능) · `renderStudioPage` `src/server/render.mjs:822` · `buildWikiDraft` `src/core/skeleton.mjs:33` · `initStudio` `src/client/app.js:540` · `tests/studio.test.mjs` |
| 사용자와 문제 7.5 — "재방문 설계" | 내 편집 수첩: 체크리스트 진행률, 관심 분야, 지난 방문 요약, 다음 측정 카운트다운, RSS 주소 복사. 브라우저에만 저장한다 | [다시 찾아오는 이유](#다시-찾아오는-이유) · `renderNotebook` `src/server/render.mjs:501` · `initChecklist` `src/client/app.js:388` · `initRevisit` `src/client/app.js:491` · `tests/revisit.test.mjs` |
| 디자인과 만듦새 7.8 — "화면 자료 없음" | 2027-01-02 캡처 29장, 홈·스튜디오·준비지 배치도, 색·글꼴·여백 표, CSS 발췌. 주 버튼 아래 끝 703px(375×812), 8폭 × 6화면 48조합 가로 넘침 0 | [화면 먼저](#화면-먼저--2027-01-02-라이브-캡처) · `docs/screenshots/` · `../qa/r8_live/report.json` |
| 검색 노출 9.0 — "주소마다 설정하는 코드" | 9종 주소의 제목·설명·대표 주소·공유 그림·JSON-LD를 `pageMeta` 한 곳에서 만든다. `/f`·`/studio`·`/about`·`/status`의 공유 그림 4종과 `og:image:alt`를 더했다 | [페이지마다 다른 제목](#페이지마다-다른-제목설명공유-그림) · `src/server/meta.mjs:223` · `tests/meta.test.mjs` |
| 안정성 9.5 — "상태 코드" | 상태 문구에 키 6개를 더해 `stateCopy` 한 곳에 모으고, 모든 화면의 `#state-data`로 내려보낸다. 상태마다 `data-state` 값을 두고 라이브에서 다시 쟀다 | [실측 기록](#빈-결과느린-응답api-오류--화면-상태와-실측-기록) · [코드 위치](#빈-결과느린-응답api-오류-화면의-코드-위치) · `src/core/copy.mjs:132-137` · `src/server/render.mjs:185` · `tests/stability.test.mjs` |
| GenRank.com 연결 9.2 — "항목별 원문 연결" | 이름 `/ko-kr/e/{slug}`, 분야 `/ko-kr/c/{key}`, 질문 `/ko-kr/q/{slug}`로 항목마다 그 항목의 원문에 가는지 화면 HTML에서 자동으로 확인한다 | [항목별 원문 매핑](#항목별-원문-매핑) · `src/core/skeleton.mjs:53-55` · `tests/links.test.mjs` |

- 화면 주소를 만드는 `nameHref`·`fieldHref`·`questionHref`·`cardHref`(`src/core/pages.mjs:6-9`)와 이름·분야·질문을 찾는 함수(`src/core/pages.mjs:11-31`)를 `src/core/pages.mjs`로 모아 `render.mjs`와 `meta.mjs`가 함께 쓴다.
- 새 색은 없다. 기존 색 토큰 11개만 쓰고, 그림자·그라데이션·한쪽 색 띠도 넣지 않았다.
- 테스트는 51개를 더해 **262개**다. 내역은 [테스트](#테스트)에 있다.
- 배포: Cloudflare Pages `https://b5638af0.not-yet-written.pages.dev` → `https://not-yet-written.pages.dev`. `/studio/`와 새 공유 그림 4종이 200으로 열린다.

## 7차 개선에서 바꾼 것

2027-01-01에 고쳤다.

| 지적된 항목 (6차) | 바꾼 것 | 확인할 곳 |
|---|---|---|
| 디자인과 만듦새 — "휴대폰 배치와 반응형 디자인을 확인할 자료가 없다" · "다른 참가작보다 완성도가 눈에 띄게 높다고 보기 어렵다" | README 앞쪽을 **캡처 4장 → 375×812·1440×900 글자 배치도 → 색·글꼴·크기·여백 표 → `styles.css` 실제 발췌 → 편집 원칙** 순서로 다시 짰다. 화면에는 역설 대조표 `.paradox`(붉은 눈금 77개 ↔ 빈 줄 0줄), 공유 줄 `.sheet-share`, `/insights` 격차 막대 `.fact-bars`를 더하고 제목 아래 괘선·`text-wrap: balance`·모바일 카드 폭·네 칸 기준선을 다듬었다 | 위 [화면 먼저](#화면-먼저--2027-01-02-라이브-캡처) 절 · `src/client/styles.css:184-204` · `src/client/styles.css:284-289` |
| 독창성 — "남에게 알릴 만큼 놀라운 장면이 뚜렷하지 않다" | 첫 화면 이름 위에 `AI 답변 77번 ↔ 한국어 위키백과 0줄` 역설 대조표. AI 답변 한 번에 눈금 하나(`.tick`, 100개 상한 뒤 `+`)를 긋고 위키백과 쪽은 빈 줄로 둔다. 그 아래 `한 줄 공유 문장 복사`(`data-quote`, `paradoxQuote`)와 `빈칸 카드 내려받기 · 1080×1350 SVG`(`/card/{slug}.svg`) | `src/server/render.mjs:262`(`renderParadox`) · `src/server/render.mjs:280`(`renderSheetShare`) · `src/core/copy.mjs:55`(`paradoxQuote`) |
| 사용자와 문제 — "두드러진 재방문 설계가 아니다" | 주간 새 빈칸 34개·RSS·`내 준비 목록 이어 쓰기`·3분 워크플로 동선은 그대로 두고, 375×812 첫 화면 안에 공유 줄(당시 y 735~779)까지 들어오게 맞췄다 | [다시 찾아오는 이유](#다시-찾아오는-이유) |
| 흔한 AI 디자인 — "실제 배치와 꾸밈이 드러나지 않는다" | 보라·파랑 그라데이션, 그림자, 그림문자, 한쪽 색 띠, 카드 격자 없이 기존 색 토큰만 쓴다(`check-copy` 검사). `/insights`는 600px↑에서 `[분야명 9em][막대 1fr][숫자 11em][원문 9.5em]` 네 칸 기준선을 맞췄다 | [흔한 AI 디자인을 피한 편집 원칙](#흔한-ai-디자인을-피한-편집-원칙) |

- 새 함수: `hasParadox`·`paradoxLabel`·`paradoxQuote` (`src/core/copy.mjs:52-64`). 숫자는 모두 스냅샷의 `mentions_4w`·`sourceDomainCount`·`wiki.status`에서 나온다(허구 0). 예문: "AI는 스팟 잇!을 77번 말했는데, 한국어 위키백과는 0줄이다. 인용 도메인 22곳 · 출처: GenRank.com · 2026-12-27 주 측정"
- `/insights`: 맨 위 역설 대조 리드(`renderParadoxLead` — `src/server/render.mjs:703`), 발견 2 아래 격차 막대 두 개(`renderFactBars` — `src/server/render.mjs:697`: 게임 이벤트 33/50 ↔ 한국 영화 0/50), 분야 12줄·TOP 5는 그대로.
- 첫 화면·이름 페이지 공유 줄: `한 줄 공유 문장 복사`(누르면 `복사했다`로 바뀌고 1.5초 뒤 돌아온다, `bindCopyQuote` — `src/client/app.js:842`) + `빈칸 카드 내려받기 · 1080×1350 SVG`. `#copy-quote`(`/insights` 페이지)도 같은 `data-copy-quote`로 묶었다.
- 타이포·여백: 제목 `.tagline`·`.fact-headline`·`.insight-card h2`에 `text-wrap: balance`, `.insight-card`는 375px에서 원고면과 같은 화면 폭(`margin: 22px -20px 0`), 제목 아래 1px 괘선, 600px↑ 준비 세 단계는 칸마다 위 괘선.
- 더한 테스트: `tests/design.test.mjs` 6개(역설 대조표 눈금 수·상한 100·없는 경우, `paradoxQuote`, 공유 줄, `/insights` 리드·격차 막대, `[data-copy-quote]`·CSS 규칙).
- 당시(2027-01-01) 라이브 실측: 주 버튼 아래 끝 **681px**(375) · **788px**(768) · **824px**(1440), 가로 넘침 **0**(8폭 × 5화면 = 40조합), 콘솔·페이지 오류 **0**, 역설 대조표 홈·이름·`/insights`에 있고 눈금 **77개**.

## 6차 개선에서 바꾼 것

2026-12-31에 고쳤다.

| 지적된 항목 | 바꾼 것 | 확인할 곳 |
|---|---|---|
| 뉴스가 될 만큼 놀라운 사실로 보이지 않는다 (데이터의 새 쓰임) | 스냅샷에서 바로 세는 발견 3가지(`computeInsights`·`buildFacts`)와 `/insights` 페이지(발견 3개, 분야 12줄 비율 막대, TOP 5, 이번 주 변화). README 앞과 첫 화면 카드에도 실었다 | [3가지 사실](#이-데이터로만-밝혀진-3가지-사실), [`/insights`](#이-데이터로만-알-수-있는-3가지--insights), `src/core/insights.mjs` |
| 남에게 알릴 만큼 새롭지 않다 (독창성) | 한 줄 인용(`shareQuote`, `#copy-quote`의 `data-quote`), 공유용 한 장 요약 `/insights/report.svg`(1080×1350), 공유 그림 `/og/insights.svg`(1200×630) | `/insights#share`, `renderInsightsReportSvg`(`src/server/render.mjs`) |
| 다시 찾아올 이유 (사용자와 문제) | 첫 화면 `.week-strip`("매주 월요일 새 측정 주 갱신 · 이번 주 새로 뜬 빈칸 34개 · RSS 구독 · 3가지 발견")과 `#resume-prep`("내 준비 목록 이어 쓰기 — 스팟 잇!", `localStorage`) | `/`, [다시 찾아오는 이유](#다시-찾아오는-이유) |
| 느린 응답·빈 결과·오류 동작이 확인되지 않는다 (안정성) | 상태마다 `data-state` 표식을 두고, 휴대폰 캡처와 실측 로그를 남겼다 | [화면 상태와 실측 기록](#빈-결과느린-응답api-오류--화면-상태와-실측-기록) |
| 각 데이터 옆 원문 링크 (GenRank.com 연결) | 분야 줄·이름 줄·표 행마다 원문 링크를 더하고, 실제 HTML과 화면별 링크 수를 적었다 | [원문 링크 HTML](#데이터-행-옆-원문-링크--실제-html) |
| 페이지마다 맞는 제목·설명·공유 그림 (검색 노출) | 페이지별 title·description·og:image 표에 `/insights` 행을 더하고, 647쪽의 제목이 모두 다른 것을 확인했다 | [페이지마다 다른 제목](#페이지마다-다른-제목설명공유-그림) |

## 5차 개선에서 바꾼 것

2026-12-31에 고쳤다.

| 지적된 항목 | 바꾼 것 | 확인할 곳 |
|---|---|---|
| 화면 모양과 스타일 내용이 글로 없다 (디자인) | README 앞에 375px 글자 배치도, 색·글꼴·크기·여백 표, CSS 발췌를 실었다. 찾기 상자와 빈칸 카드의 휴대폰·태블릿 규칙도 더했다 | [화면](#화면), `src/client/styles.css` |
| 횟수를 세어 보여 주는 리포트로 읽힌다 (독창성) | 이름마다 원고지 한 장짜리 빈칸 카드, 이번 주 새 이름 34개를 보내는 주간 빈칸 피드. 문서가 생기면 준비지를 닫는 흐름은 그대로 둔다 | [새 기능](#빈칸-카드주간-피드찾기--5차-새-기능), `renderBlankCardSvg`·`renderFeedXml`(`src/server/render.mjs`), `hidePrepActions`(`src/client/app.js`) |
| 결과 설명이 길고 여는 순간이 덜 구체적이다 (사용자와 문제) | 첫 화면 소개를 한 문장으로 줄이고, 여는 순간을 "수요일 밤 10시, 퇴근 뒤 위키백과 편집 창을 열었는데 쓸 주제가 없을 때"로 적었다 | `/`, `/about`, [3분 워크플로](#3분-워크플로--누가-언제-쓰나) |
| 직접 넣은 것에 따라 결과가 달라지는 곳이 적다 (핵심 기능) | 첫 화면에 이름·질문 찾기 상자를 두었다. 이름 580개와 질문 54개에서 찾는다 | `/`, `initFind`(`src/client/app.js`) |
| 페이지마다 맞는 제목·설명·공유 그림이 보이지 않는다 (검색 노출) | 화면 종류별 실제 값을 표로 적었다. 공유 그림은 이름 580개, 분야 12개, 질문 54개에 하나씩이다 | [페이지마다 다른 제목](#페이지마다-다른-제목설명공유-그림), `renderLayout`·`renderOgSvg` |
| 저장·갱신 코드가 보이지 않는다 (GenRank.com 연결) | 저장, 새 주 판정, 게시 조건, 조건부 요청 코드를 그대로 옮겼다 | [저장과 갱신](#응답을-저장하고-새-주에-갱신하는-코드) |
| 오류·빈 결과·느린 응답 동작이 보이지 않는다 (안정성) | 문구 정의와 화면에 띄우는 코드를 그대로 옮기고, 언제 뜨는지 적었다 | [코드 위치](#빈-결과느린-응답api-오류-화면의-코드-위치) |

## 빈칸 카드·주간 피드·찾기 — 5차 새 기능

**빈칸 카드** — `GET /card/{slug}.svg`

- 1080×1350 SVG 한 장이다. 책상 `#E6ECE8` 위 원고면 `#FCFDFB`에 이름을 붉은 명조로 적고, 그 아래 원고지 열 칸 세 줄을 비워 둔다.
- 적는 것: 이름, `AI 답변 77번`, `인용 도메인 22곳`, `한국어 위키백과 문서 없음`, `출처: GenRank.com · 2026-12-27 주 측정`, 이름 페이지 주소. 모르는 값은 0으로 적지 않고 줄째 뺀다.
- 문서가 없는 이름 148개만 만든다. 문서가 있거나 확인이 필요한 이름의 주소는 404다.
- 준비지를 열 수 있는 이름 69개의 `/n/{slug}`에는 미리보기 `<figure class="blank-card">`와 `내려받기` 링크가 있다.
- 코드: `renderBlankCardSvg` — `src/server/render.mjs:1418` · `renderBlankCardFigure` — `src/server/render.mjs:321`

**주간 빈칸 피드** — `GET /feed.xml`

- RSS 2.0이고 채널 이름은 `아직 없는 문서 — 이번 주 빈칸`이다.
- 이번 주 새로 나온 빈 문서 이름 34개를 보낸다. 새 이름이 없는 주에는 인용 도메인이 2곳 이상인 빈 문서를 답변 횟수 순으로 20개까지 보낸다.
- 항목 예: 제목 `우봉고 미니 — AI 답변 6번 · 한국어 위키백과 문서 없음`, 링크 `/n/{slug}`, 설명 `우봉고 미니는 최근 4주 AI 답변에 6번 나왔다. 한국어 위키백과에는 아직 문서가 없다. 출처: GenRank.com`
- 모든 화면의 `<head>`에 `application/rss+xml` 링크가 있고, 홈·분야 옆판과 푸터에도 링크가 있다.
- 코드: `renderFeedXml` — `src/server/render.mjs:1518`

**찾기** — 첫 화면 `#find-q`, `#find-results`와 `GET /data/search.json`

- 색인에는 이름 580개(답변 횟수 순: slug, label, fieldKey, field, mentions, domains, blank)와 문서 없는 이름이 나온 질문 54개가 들어 있다.
- 첫 입력 때 색인을 한 번만 받는다. 2글자부터 이름 8개, 질문 4개까지 링크로 보여 준다. `우봉고`를 넣으면 우봉고(28번)와 우봉고 미니(6번)가 나온다.
- 찾는 일은 브라우저 안에서 끝나므로 입력하는 동안 넣은 글자를 서버로 보내지 않는다. 결과가 없는데 `찾기`를 누르거나 자바스크립트가 없으면 폼이 `GET /f?q=…`로 넘어가 분야 목록을 연다. 이때는 넣은 글자가 주소에 실리지만 서버는 그 값을 쓰지 않는다.
- 코드: `initFind` — `src/client/app.js:751` · `renderSearchIndex` — `src/server/render.mjs:1546`

## 빈칸 스튜디오와 첫 문단·각주 초안 빌더 — 8차 새 기능

### 빈칸 스튜디오 — `GET /studio`

이름을 읽기만 하는 대신, 조건을 바꿔 가며 빈 문서를 고르고 그 자리에서 카드와 인용을 만든다.

- **목록**: `studioItems`(`src/core/studio.mjs:14`)가 답변에 나온 빈 문서를 AI 답변 횟수 → 인용 도메인 → 이름 순으로 60개까지 고른다. 전체 수는 `studioTotal`(`src/core/studio.mjs:11`)이 센다. 2026-12-27 주에는 전체 148개 중 60개이고, 60개는 10개 분야에 걸친다.
- **조건 막대**: 분야 칩 11개(`전체 60`과 이 목록에 이름이 있는 분야 10개), 정렬(AI 답변 많은 순·인용 도메인 많은 순·이름순), 최소 답변(1·10·30·50번 이상).
- **카드와 인용**: 고른 이름의 빈칸 카드 `/card/{slug}.svg`, 한 줄 인용 `#studio-quote`, `한 줄 인용 복사`, 카드 내려받기, `이 이름 문서 준비하기`(`/n/{slug}`), GenRank.com 이름 원문, 분야 링크가 함께 바뀐다.
- **맨 위**: `/insights`와 같은 역설 대조 리드(`renderParadoxLead`)로 가장 많이 불린 빈 문서를 보인다.
- **스크립트가 없어도**: 목록 60줄과 첫 이름의 카드·인용·링크는 서버가 그린다. 거르기와 고르기만 `initStudio`가 맡고, 문장과 원문 주소는 데이터 섬 `#studio-data`에서 읽는다.
- **들어가는 길**: 첫 화면 주소 줄의 `빈칸 스튜디오에서 골라 보기`, 모든 화면의 푸터, `/insights` 위쪽 링크, `sitemap.xml`.
- **코드**: `renderStudioPage` — `src/server/render.mjs:822` · `renderStudioRow` — `src/server/render.mjs:793` · `renderStudioControls` — `src/server/render.mjs:795` · `renderStudioPreview` — `src/server/render.mjs:807` · `initStudio` — `src/client/app.js:540`

| 2027-01-02 라이브에서 한 일 | 결과 |
|---|---|
| 처음 열기 | 60행 · `빈 문서 60개` · 첫 줄 스팟 잇!이 골라져 있음 |
| `보드게임 및 퍼즐` 칩 | 22행 · `조건에 맞는 빈 문서 22개 · 전체 60개` |
| 보드게임에서 `인용 도메인 많은 순` | 스팟 잇! → Outfoxed! → 펭귄 얼음 깨기 → 우봉고 |
| 펭귄 얼음 깨기 고르기 | 카드 `/card/펭귄-얼음-깨기.svg`, 원문 `/ko-kr/e/펭귄-얼음-깨기`, 준비지 `/n/펭귄-얼음-깨기`로 바뀜 |
| 한 줄 인용 복사 | 클립보드 = "AI는 펭귄 얼음 깨기를 38번 말했는데, 한국어 위키백과는 0줄이다. 인용 도메인 13곳 · 출처: GenRank.com · 2026-12-27 주 측정" |
| 중국 영화 + 50번 이상 | 0행 · `data-state="empty"` · 안내 문장. 횟수 조건을 되돌리면 1행(〈패왕별희〉 40번) |

고른 이름에 맞춰 카드·인용·링크를 한 번에 바꾸는 부분이다.

```js
// src/client/app.js:592-602
      var card = '/card/' + encodeURIComponent(it.slug) + '.svg';
      $('studio-card-img').src = card;
      $('studio-card-img').alt = it.label + ' 빈칸 카드 — ' + facts(it) + ' · 한국어 위키백과 문서 없음';
      $('studio-quote').textContent = it.quote;
      $('studio-copy').setAttribute('data-quote', it.quote);
      $('studio-download').href = card;
      $('studio-download').setAttribute('download', it.label + '-빈칸카드.svg');
      $('studio-open').href = '/n/' + encodeURIComponent(it.slug);
      $('studio-genrank').href = it.source;
      $('studio-field').href = '/f/' + encodeURIComponent(it.fieldKey);
      $('studio-field').textContent = it.fieldName + ' 분야';
```

### 첫 문단·각주 초안 빌더 — 이름 준비지 `/n/{slug}`

출처 체크 상자를 누르면 체크한 출처만으로 첫 문단 자리와 각주를 위키 문법으로 조립한다. 준비지를 열 수 있는 이름(인용 도메인 2곳 이상)에 있다.

2027-01-02에 스팟 잇! 준비지에서 출처 2개를 체크하고 복사한 글자다.

```text
'''스팟 잇!'''은/는 〔첫 문장을 직접 쓴다〕.<ref name="src-1">{{웹 인용 |url=https://www.a-ha.io/questions/45b68a34528e634f99200f3b29718c9f |제목=가족과 함께 즐길 7세 보드게임 추천 부탁드립니다 ｜ 궁금할 땐, 아하! |확인날짜=2027-01-02}}</ref><ref name="src-2">{{웹 인용 |url=https://www.a-ha.io/questions/47eee58cda167b7f90bcc3945eb0631a |제목=a-ha.io |확인날짜=2027-01-02}}</ref>

== 각주 ==
{{각주}}
```

- **정의 문장은 사람이 쓴다.** `〔첫 문장을 직접 쓴다〕` 자리만 두고 수치나 사실 문장을 만들지 않는다. 조사도 `은/는`으로 남겨 쓰는 사람이 고른다.
- **체크한 출처만 들어간다.** 주소에서 추적용 값을 떼고, 제목 안의 위키 문법 글자(`|`, `[`, `{` 등)는 전각으로 바꿔 틀이 깨지지 않게 한다.
- **체크 0개**면 미리보기가 `data-state="empty"`이고, 복사를 눌러도 "먼저 출처를 하나 이상 체크한다."만 알린다.
- **복사하면** 버튼이 `복사했다 · 각주 2개`로 바뀌고, 이름이 준비 중 목록에 남고, 체크리스트의 복사 단계가 켜진다. 클립보드 내용이 미리보기 글자와 같은 것을 확인했다.
- **클립보드를 쓸 수 없으면** 초안을 글상자에 펼쳐 직접 고르게 한다.
- **코드**: `buildWikiDraft` — `src/core/skeleton.mjs:33` · 같은 결과를 내는 브라우저 쪽 `buildDraft` — `src/client/app.js:86` · `initDraftBuilder` — `src/client/app.js:316` · `DRAFT_BUILDER` — `src/server/render.mjs:876` · `renderPrepSection` — `src/server/render.mjs:885`

```js
// src/core/skeleton.mjs:33-43
export function buildWikiDraft({ title, sources = [], date }) {
  const refs = sources
    .map((source) => ({ title: source.title, url: normalizeUrl(source.url) }))
    .filter((source) => source.url)
    .map((source, idx) => {
      const url = escapeWikiUrl(source.url);
      return `<ref name="src-${idx + 1}">{{웹 인용 |url=${url} |제목=${escapeWikiText(source.title) || url} |확인날짜=${date || 'YYYY-MM-DD'}}}</ref>`;
    });
  if (!refs.length) return '';
  return `'''${escapeWikiTitle(title)}'''은/는 〔첫 문장을 직접 쓴다〕.${refs.join('')}\n\n== 각주 ==\n{{각주}}\n`;
}
```

두 기능의 검사는 `tests/studio.test.mjs`(8개), `tests/revisit.test.mjs`(초안 2개), `tests/client.test.mjs`(실제 `app.js`를 작은 DOM에서 눌러 봄)에 있다.

## 이 데이터로만 알 수 있는 3가지 — /insights

- **페이지**: `/insights`는 `renderInsightsPage`(`src/server/render.mjs:730`)가 만들고 `renderLayout`으로 감싼다. h1은 `이 데이터로만 알 수 있는 3가지`이고 `Article` JSON-LD가 있다.
- **계산**: `computeInsights`(`src/core/insights.mjs:57`)가 스냅샷에서 `top20Blank`, `topBlank`, `topBlankRank`, `fieldRates`, `high`, `low`, `gap`, `mentionsBlank`, `sourceDomains`, `withSources`, `with5` 등을 센다. 횟수를 모르는 이름은 0번으로 치지 않고 순위에서 뺀다.
- **문장**: `buildFacts`(`src/core/insights.mjs:175`)가 발견 3문장과 근거 링크를, `shareQuote`(`src/core/insights.mjs:182`)가 한 줄 인용을 만든다. 상위 20개에 빈 문서가 없거나 셀 이름이 없는 주에는 그에 맞는 다른 문장을 쓴다. 예시 스냅샷에서도 같은 코드가 돈다.
- **분야 12줄과 TOP 5**: 비율은 `<progress class="rate-progress" max="50" value="33">`로 그린다. 줄마다 분야 페이지 링크와 `GenRank.com에서 보기`가 있고, TOP 5 표에는 이름·횟수·도메인·분야·원문 링크가 있다.
- **역설 대조 리드와 격차 막대(7차)**: 맨 위 `renderParadoxLead`(`src/server/render.mjs:703`)가 `.paradox paradox-lead`로 AI 답변 77번 ↔ 한국어 위키백과 0줄을 보여 주고, 발견 2 아래 `renderFactBars`(`src/server/render.mjs:697`)가 `high`·`low` 분야를 같은 눈금의 `<progress>` 두 개로 견준다. 견줄 분야가 없으면 넣지 않는다.
- **한 장 요약**: `/insights/report.svg`는 `renderInsightsReportSvg`(`src/server/render.mjs:1462`)가 만드는 1080×1350 SVG다. 붉은 번호 1·2·3, 발견 제목과 설명, `출처: GenRank.com · 2026-12-27 주 측정`, `not-yet-written.pages.dev/insights`를 적는다.
- **공유 그림**: `/og/insights.svg`는 `renderOgSvg(snapshot, 'insights', …)`가 만드는 1200×630 SVG다.
- **첫 화면**: `.week-strip`(`renderWeekStrip` — `src/server/render.mjs:479`)은 찾기 상자 위에, `.insight-card`(`renderInsightCard` — `src/server/render.mjs:487`)는 원고면 아래에 있다.
- **한 줄 인용 복사**: `#copy-quote`를 누르면 `initCopyQuote`(`src/client/app.js:839`)가 `data-quote`를 클립보드에 넣는다. 7차부터 `[data-copy-quote]` 버튼 전부(첫 화면 공유 줄 포함)에 붙는다. 복사할 수 없으면 인용문을 골라 준다.
- **이어 쓰기**: `renderResumePrep`(`src/client/app.js:126`)이 `localStorage`에 있는 준비 중 목록의 첫 이름으로 `#resume-prep`에 `내 준비 목록 이어 쓰기 — {이름}` 링크를 채운다. 목록이 비면 감춘다.
- **스튜디오로 잇기(8차)**: 대조 리드 아래 `빈칸 스튜디오에서 이름 골라 카드 만들기` 링크가 있다.
- **정적 배포본**: `scripts/export-static.mjs`가 `/insights`, `/insights/report.svg`, `/og/insights.svg`를 내보내고 `_headers`에 `/insights/report.svg` 캐시 규칙을 둔다.

## 페이지마다 다른 제목·설명·공유 그림

주소마다 쓰는 값은 `pageMeta(kind, snapshot, options)` 한 함수(`src/server/meta.mjs:223`)가 만든다. 화면 함수는 그 결과를 `renderLayout({ meta, … })`(`src/server/render.mjs:152`)에 넘기고, `renderLayout`이 `<head>`에 적는다. 아래는 2026-12-27 주 스냅샷으로 만든 실제 값이다.

| 종류(`kind`) | 주소(canonical) | `<title>` | meta description | og:image | JSON-LD |
|---|---|---|---|---|---|
| `home` | `/` | 아직 없는 문서 — AI는 부르는데 백과사전에는 없는 이름 | AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 찾아, 오늘 밤 첫 문서를 쓸 준비물을 만든다. 출처: GenRank.com | `/og/n/스팟-잇.svg` (첫 후보 이름의 그림) | WebSite |
| `allFields` | `/f` | 분야 12개 — 아직 없는 문서 | 12개 분야에서 한국어 위키백과에 문서가 없는 이름을 찾는다. 2026-12-27 주 측정. 출처: GenRank.com | `/og/f.svg` | CollectionPage |
| `field` | `/f/products-baby-boardgames` | 보드게임 및 퍼즐에서 아직 문서가 없는 이름 — 아직 없는 문서 | 보드게임 및 퍼즐의 이름 50개를 한국어 위키백과와 대조했다. 문서가 없는 이름은 32개다. 2026-12-27 주 측정. 출처: GenRank.com | `/og/f/products-baby-boardgames.svg` | CollectionPage · BreadcrumbList |
| `name` | `/n/스팟-잇` | 스팟 잇! — 아직 없는 문서 | 스팟 잇!는 최근 4주 AI 답변에 77번 나왔지만 한국어 위키백과에는 문서가 없다. 출처 후보 22곳과 문단 뼈대를 준비했다. 출처: GenRank.com | `/og/n/스팟-잇.svg` | WebPage · BreadcrumbList |
| `question` | `/q/board-games-families-kids-ko` | "아이와 가족이 함께 즐기기 좋은 보드게임은?"의 답에 나온, 문서 없는 이름 | 이 질문의 AI 답변에 나온 이름 가운데 한국어 위키백과에 문서가 없는 것과, 그 답변이 인용한 페이지를 모았다. 출처: GenRank.com | `/og/q/board-games-families-kids-ko.svg` | WebPage · BreadcrumbList |
| `insights` | `/insights` | 이 데이터로만 알 수 있는 3가지 — 아직 없는 문서 | AI가 가장 자주 부르는 이름 20개 중 3개가 한국어 위키백과에 없다. 문서 없는 이름 148개는 AI 답변에 1147번 불렸고, 288개 도메인에서 인용됐다. 2026-12-27 주 측정. 출처: GenRank.com | `/og/insights.svg` | Article |
| `studio` | `/studio` | 빈칸 스튜디오 — 아직 없는 문서 | AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름 60개에서 골라 빈칸 카드와 한 줄 인용을 만든다. 2026-12-27 주 측정. 출처: GenRank.com | `/og/studio.svg` | CollectionPage · BreadcrumbList |
| `about` | `/about` | 이 서비스에 대하여 — 아직 없는 문서 | 아직 없는 문서가 이름과 횟수를 계산하는 방법, 문서 유무 판정 규칙, 출처와 개인정보 처리. 출처: GenRank.com | `/og/about.svg` | AboutPage |
| `status` | `/status` | 상태 — 아직 없는 문서 | 아직 없는 문서의 측정 주, 마지막 갱신, 위키백과 대조 시각을 공개한다. 출처: GenRank.com | `/og/status.svg` | WebPage |

실제 태그에는 `https://not-yet-written.pages.dev`가 앞에 붙고 한글은 퍼센트 인코딩되며, 그림 주소 뒤에는 측정 주가 `?v=2026-12-27`로 붙는다.

- 배포본 `dist/`의 화면 652쪽(이름 580·분야 12·질문 54·나머지 6)의 `<title>`이 모두 다르다. 질문 페이지끼리는 제목만 다르고 설명은 같은 문장을 쓴다. 첫 화면은 첫 후보 이름의 공유 그림을 쓰므로 그 이름 페이지와 그림이 같다.
- 같은 값이 `og:title`, `og:description`, `twitter:title`, `twitter:description`, `twitter:image`에도 들어간다. `canonical`과 `og:url`은 페이지마다 자기 주소이고, 그림 설명 `og:image:alt`도 주소마다 적는다.
- 공유 그림은 1200×630 SVG 651장(이름 580·분야 12·질문 54·`/insights` 1·화면 4)이다. 코드는 `renderOgSvg` — `src/server/render.mjs:1339`.
- 8차에서 `/f`·`/studio`·`/about`·`/status`에도 자기 그림을 만들었다. 문구는 `PAGE_OG`(`src/server/render.mjs:1312`)에 있고 숫자는 스냅샷에서 센다. 주소 연결은 `PAGE_OG_KINDS`(`src/server/app.mjs:40`)다.
- `<head>`에는 `<link rel="alternate" type="application/rss+xml" title="아직 없는 문서 — 주간 빈칸" href="/feed.xml">`도 있다.
- `tests/meta.test.mjs`(6개)가 9개 주소의 제목·설명·canonical·og:image가 서로 다른지, JSON-LD를 읽을 수 있는지, 그림 주소가 200인지 확인한다(이름 페이지는 첫 후보가 아닌 이름으로 견준다).

주소 종류마다 다른 값을 정하는 코드다. 스튜디오의 예와, 공통으로 마무리하는 부분이다.

```js
// src/server/meta.mjs:172-179
  studio({ snapshot, siteUrl, week }) {
    const count = studioItems(snapshot).length;
    return {
      path: '/studio',
      title: `빈칸 스튜디오 — ${SITE_NAME}`,
      description: `AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름${count ? ` ${count}개에서` : '을'} 골라 빈칸 카드와 한 줄 인용을 만든다. ${week} 주 측정. ${SOURCE}`,
      image: '/og/studio.svg',
      imageAlt: '빈칸 스튜디오 — 빈 문서를 골라 카드로 만든다',

// src/server/meta.mjs:223-241
export function pageMeta(kind, snapshot, options = {}) {
  const build = BUILDERS[kind];
  if (!build) throw new Error(`모르는 화면 종류: ${kind}`);
  const week = snapshot.edition?.week_start || '';
  const siteUrl = (options.siteUrl || '').replace(/\/+$/, '');
  const page = build({ ...options, snapshot, siteUrl, week });
  const canonical = `${siteUrl}${page.path}`;
  const { title, description } = page;
  return {
    title,
    description,
    canonical,
    ogTitle: title,
    ogImage: `${siteUrl}${page.image}?v=${week}`,
    ogImageAlt: page.imageAlt,
    ogType: 'website',
    jsonLd: page.jsonLd({ title, description, canonical }),
  };
}
```

`dist/studio/index.html`의 `<head>`에서 다섯 줄을 그대로 옮겼다.

```html
<title>빈칸 스튜디오 — 아직 없는 문서</title>
<meta name="description" content="AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름 60개에서 골라 빈칸 카드와 한 줄 인용을 만든다. 2026-12-27 주 측정. 출처: GenRank.com">
<link rel="canonical" href="https://not-yet-written.pages.dev/studio">
<meta property="og:image" content="https://not-yet-written.pages.dev/og/studio.svg?v=2026-12-27">
<meta property="og:image:alt" content="빈칸 스튜디오 — 빈 문서를 골라 카드로 만든다">
```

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
| 위키 편집자 | 수요일 밤 10시, 퇴근 뒤 위키백과 편집 창을 열었는데 쓸 주제가 없을 때 | 분야를 고르고 이름 위의 세 값을 본 뒤 「이 문서 준비하기」를 누른다 | 읽은 출처만 들어간 위키 문법 뼈대와 열린 편집 창 |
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

## 응답을 저장하고 새 주에 갱신하는 코드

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

### 저장 — `src/server/store.mjs:91-103`

`runRefresh`가 게시 조건을 통과한 뒤에만 부른다(`src/server/refresh.mjs:476`). 주별 파일과 `latest.json`을 임시 파일에 쓴 뒤 이름을 바꿔 끝내고, 최근 8개 에디션만 남긴다.

```js
export function saveSnapshot(snapshot, { storeDir = DEFAULT_STORE_DIR } = {}) {
  const text = serialize(snapshot);
  const dir = snapshotsDir(storeDir);
  const editionPath = join(dir, `${snapshot.edition.week_start}.json`);
  writeAtomic(editionPath, text);
  writeAtomic(latestPath(storeDir), text);

  const removed = readdirSync(dir).filter((f) => EDITION_FILE_RE.test(f)).sort().reverse()
    .slice(THRESHOLDS.ARCHIVE_EDITIONS)
    .map((f) => join(dir, f));
  for (const path of removed) rmSync(path, { force: true });
  return { editionPath, latestPath: latestPath(storeDir), removed };
}
```

### 새 주만 갱신 — `src/server/refresh.mjs`

56~61줄 `pickRuns`는 측정이 끝난(`completed`) 주만 최신순으로 고른다. 233~237줄은 저장본보다 새로운 주가 없으면 `unchanged`로 끝낸다. 469~477줄은 게시 조건에 못 미치면 `saveBuilding`으로 따로 두고, 통과하면 `saveSnapshot`으로 교체한다.

```js
function pickRuns(runs) {
  return list(runs)
    .filter((r) => (r.scope ?? 'national') === 'national' && (r.language ?? 'ko') === 'ko')
    .filter((r) => r.status === 'completed' && DATE_RE.test(r.week_start))
    .sort((a, b) => (a.week_start < b.week_start ? 1 : -1));
}

// 233~237줄
    const runs = pickRuns(runsRes.body.runs);
    const run = runs[0];
    if (!run) return finish('unchanged', 'no_completed_run');
    const week = run.week_start;
    if (prev && prev.edition.week_start >= week) return finish('unchanged', 'no_new_week', { week_start: week });

// 469~477줄
    if (unmet.length > 0) {
      snapshot.edition.state = 'building';
      snapshot.edition.published_at = null;
      const path = dryRun ? null : saveBuilding(snapshot, { storeDir });
      return finish('partial', unmet.join(','), { ...summary, snapshotPath: path });
    }
    if (dryRun) return finish('updated', 'dry_run', summary);
    const { latestPath } = saveSnapshot(snapshot, { storeDir });
    return finish('updated', null, { ...summary, published: true, snapshotPath: latestPath });
```

### 조건부 요청, 대기, 한도 정지 — `src/server/genrank.mjs`

155~156줄은 저장해 둔 ETag를 `If-None-Match`로 보낸다. 189~194줄은 `Retry-After`만큼 기다렸다 다시 부른다. 120~122줄과 130~133줄은 남은 한도가 예비분(10%) 이하면 다음 요청부터 멈춘다.

```js
// 155~156줄
      const knownEtag = store?.get(requestKey);
      if (knownEtag) headers['If-None-Match'] = knownEtag;

// 189~194줄
      const { action, delayMs } = decideErrorAction({ status, code, retryAfterSec, attempt });
      if (action === 'retry' && attempt <= maxRetries) {
        if (status === 429) gate.noteRetryAfter(delayMs / 1000);
        await pause(delayMs);
        continue;
      }

// 130~133줄
    if (quotaLow({ remaining: dayRemaining, limit: dayLimit })
      || quotaLow({ remaining: monthRemaining, limit: monthLimit })) {
      stats.stopRequested = true;
    }

// 120~122줄
    if (stats.stopRequested) {
      throw new GenRankError('QUOTA_RESERVE', '남은 한도가 예비분 이하라 요청을 멈춘다');
    }
```

## 빈 결과·느린 응답·API 오류 화면의 코드 위치

| 상황 | 화면에 나오는 것 | 코드(파일:줄) | 함수 |
|---|---|---|---|
| 상태 문구 전체 | 아래 발췌 | `src/core/copy.mjs:121` | `stateCopy` · 키: `empty`, `slow`, `apiErrorGenrank`, `apiErrorWiki`, `stale`, `quota`, `recheckNone`, `recheckExists`, `recheckFailed`, `rechecking` + 8차 `recheckSlow`, `recheckCaution`, `findEmpty`, `findError`, `studioEmpty`, `draftEmpty` |
| 문구를 브라우저로 넘김 | 모든 화면의 `<script id="state-data" type="application/json">` | `src/server/render.mjs:185`, 넘기는 키는 `src/server/render.mjs:136` | `renderLayout`, `STATE_DATA` |
| 브라우저에서 문구를 읽음 | `#state-data`의 값. 없으면 함께 적은 기본 문장 | `src/client/app.js:39` | `ST(key, fallback)` |
| 빈 분야 | `empty` 문구와 빈 문서가 있는 다른 분야 링크 | `src/server/render.mjs:580`, 첫 화면은 `src/server/render.mjs:535` | `renderFieldEmpty`, `renderHomePage` |
| 지난 주·API 오류·한도 소진 | 화면 맨 위 배너 | `src/server/render.mjs:100`, 조건 판단은 `src/server/render.mjs:87` | `renderBanners`, `pageState` |
| 준비지 재확인 | "위키백과를 다시 확인하는 중" 뒤 결과 | `src/client/app.js:642` | `runRecheck` |
| 재확인이 1.2초 넘게 걸림 | "위키백과 응답이 늦다. …" | `src/client/app.js:657` | `recheckTimer` |
| 재확인 실패 | "위키백과를 확인하지 못했다. …"와 `다시 확인` 버튼 | `src/client/app.js:738`, 버튼은 `src/client/app.js:682` | `showRetry` |
| 동음이의 문서가 있음 | "동음이의 문서가 있다. 직접 확인한다."와 문서 링크, `다시 확인` 버튼 | `src/client/app.js:725` | `runRecheck` |
| 찾기 결과 없음 | "찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다." | `src/client/app.js:815` | `initFind` 안의 `draw` |
| 찾기 색인을 받지 못함 | "찾기 목록을 받지 못했다. 분야 칩을 눌러 본다." 다음 입력 때 다시 받는다 | `src/client/app.js:771` | `initFind` 안의 `loadIndex` |
| 스튜디오 조건에 맞는 이름 없음 | "조건에 맞는 빈 문서가 없다. 횟수 조건을 낮춘다." | 문구는 `src/server/render.mjs:827`, 보이고 감추기는 `src/client/app.js:612` | `renderStudioPage`, `initStudio` 안의 `drawStudio` |
| 체크한 출처 없음 | "출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다." | `src/client/app.js:348`, 서버가 적는 첫 안내는 `src/server/render.mjs:880` | `initDraftBuilder`, `DRAFT_BUILDER` |
| 화면 생성 실패 | 500 "화면을 만들지 못했다" | `src/server/render.mjs:1200` | `renderErrorPage` |

### `data-state` 값

| 값 | 뜻 | 붙는 곳 |
|---|---|---|
| `pending` → `slow` → `ok` | 묻는 중 → 1.2초 넘음 → 지금도 문서 없음 | `#recheck` |
| `filled` · `caution` · `error` | 그사이 문서가 생김 · 동음이의 문서 · 확인 실패 | `#recheck` |
| `hidden` · `hits` · `empty` · `error` | 입력 2글자 미만 · 결과 있음 · 결과 없음 · 색인 실패 | `#find-results` |
| `empty` · `ready` | 체크한 출처 없음 · 초안 조립됨 | `#draft-preview` |
| `empty` | 보여 줄 빈 문서가 없음 | 첫 화면 `.sheet`, 분야 페이지 `.conclusion`, `#studio-empty` |

### 문구 — `src/core/copy.mjs:122-137`

```js
  empty: state('empty', '이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다.', '빈 문서가 있는 분야 보기'),
  slow: state('slow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.', '출처 고르기'),
  apiErrorGenrank: state('apiErrorGenrank', 'GenRank.com에서 새 데이터를 받지 못했다. 마지막으로 받은 주의 결과를 보여 준다.', 'GenRank.com에서 보기'),
  apiErrorWiki: state('apiErrorWiki', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.', '위키백과에서 직접 확인'),
  stale: state('stale', '{week} 주 측정 결과다. 새 측정은 끝난 뒤 평일에 반영된다.', 'GenRank.com에서 최신 상태 보기'),
  quota: state('quota', '이번 갱신에 쓸 호출을 모두 썼다. {week} 주 결과를 그대로 보여 준다.', '저장된 결과 보기'),
  recheckNone: state('recheckNone', '지금도 문서가 없다', '위키백과에서 직접 확인'),
  recheckExists: state('recheckExists', '그사이 {label} 문서가 생겼다', '{label} 문서 보기'),
  recheckFailed: state('recheckFailed', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.', '다시 확인'),
  rechecking: state('rechecking', '위키백과를 다시 확인하는 중', ''),
  recheckSlow: state('recheckSlow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.', '출처 고르기'),
  recheckCaution: state('recheckCaution', '동음이의 문서가 있다. 직접 확인한다.', '동음이의 문서 보기'),
  findEmpty: state('findEmpty', '찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다.', ''),
  findError: state('findError', '찾기 목록을 받지 못했다. 분야 칩을 눌러 본다.', ''),
  studioEmpty: state('studioEmpty', '조건에 맞는 빈 문서가 없다. 횟수 조건을 낮춘다.', ''),
  draftEmpty: state('draftEmpty', '출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다.', ''),
```

- `empty`: 분야에 보여 줄 후보가 없을 때 원고면에 나온다.
- `rechecking`, `recheckSlow`, `recheckNone`, `recheckExists`, `recheckCaution`, `recheckFailed`: 준비지 재확인의 단계마다 쓴다. 브라우저에는 `recheckNone`이 `recheckOk`라는 이름으로 간다.
- `findEmpty`, `findError`, `studioEmpty`, `draftEmpty`: 찾기, 스튜디오, 초안 빌더의 빈 결과와 실패 문구다.
- `apiErrorGenrank`, `quota`: 저장본의 갱신 상태가 오류 또는 한도 소진일 때 배너로 나온다. 지금 배치가 실패하면 어디에 나타나는지는 [안내 방법](#빈-결과느린-응답오류를-알리는-방법) 아래에 적었다.
- `stale`: 저장본의 측정 주가 이번 주 일요일보다 앞설 때 배너로 나온다.

### 문구를 읽는 곳 — `src/client/app.js:34-42`

```js
  var stateData = null;
  function getStateData() {
    if (!stateData) stateData = readJson('state-data') || {};
    return stateData;
  }
  function ST(key, fallback) {
    var v = getStateData()[key];
    return typeof v === 'string' ? v : fallback;
  }
```

### 느린 응답과 요청 실패 — `src/client/app.js:657-661`, `src/client/app.js:738-744`

준비지를 열면 바로 묻고, 1.2초 안에 답이 없으면 늦다고 알린다. 요청이 실패하면 `다시 확인` 버튼을 붙인다.

```js
// src/client/app.js:657-661
    recheckTimer = setTimeout(function () {
      recheck.textContent = ST('recheckSlow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.').replace('{when}', lastWhen);
      recheck.className = 'recheck state-caution';
      recheck.setAttribute('data-state', 'slow');
    }, 1200);

// src/client/app.js:738-744
      .catch(function () {
        clearTimeout(recheckTimer);
        recheck.textContent = ST('recheckFailed', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.');
        recheck.className = 'recheck state-caution';
        recheck.setAttribute('data-state', 'error');
        showRetry();
      });
```

### 배너가 뜨는 조건 — `src/server/render.mjs:92-95`, `src/server/render.mjs:107-119`

예시 데이터가 아니고 지난 주 저장본이면 `stale`, 갱신 상태가 오류면 `apiErrorGenrank`, 한도 소진이면 `quota` 배너를 만든다.

```js
// src/server/render.mjs:92-95
  const stale = Boolean(week && week < latestSunday) || Boolean(edition.stale_at);
  const refreshStatus = snapshot.meta?.genrank_refresh?.status || '';
  const genrankError = refreshStatus === 'error' || refreshStatus === 'failed';
  const quotaExhausted = refreshStatus === 'quota_exhausted';

// src/server/render.mjs:107-119
  } else if (state.stale) {
    out.push(
      `<div class="banner banner-stale" data-banner="stale" role="status">${esc(fillCopy(stateCopy.stale.text, { week }))} <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com에서 최신 상태 보기</a></div>`,
    );
  }
  if (state.genrankError) {
    out.push(`<div class="banner banner-stale" data-banner="error" role="status">${esc(stateCopy.apiErrorGenrank.text)}</div>`);
  }
  if (state.quotaExhausted) {
    out.push(
      `<div class="banner banner-stale" data-banner="quota" role="status">${esc(fillCopy(stateCopy.quota.text, { week }))}</div>`,
    );
  }
```

`tests/stability.test.mjs`(6개)가 새 키 6개, 모든 화면의 `#state-data`, 상태 표식, 빈 결과, 500, 404를 확인하고, `tests/client.test.mjs`가 느림·없음·생김·동음이의·실패를 실제 `app.js`로 돌려 본다.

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
| `/` | 첫 화면. 이름·질문 찾기, 기본 분야의 빈 문서 한 장과 분야 칩 3개 |
| `/f` | 분야 12개와 분야별 F2 요약, 관심 분야 버튼 |
| `/studio` | 빈칸 스튜디오. 빈 문서 60개를 분야·횟수·정렬로 골라 카드·인용·원문 링크를 받는다 |
| `/insights` | 이 데이터로만 알 수 있는 3가지. 발견 3개·분야 12줄 비율·TOP 5·이번 주 변화·공유 인용문 |
| `/insights/report.svg` | 한 장 요약 1080×1350 SVG (`image/svg+xml`, `Cache-Control: public, max-age=604800`) |
| `/og/insights.svg` | `/insights` 공유 그림 1200×630 SVG |
| `/og/f.svg` | `/f` 공유 그림 1200×630 SVG |
| `/og/studio.svg` | `/studio` 공유 그림 1200×630 SVG |
| `/og/about.svg` | `/about` 공유 그림 1200×630 SVG |
| `/og/status.svg` | `/status` 공유 그림 1200×630 SVG |
| `/f/{category-key}` | 분야 페이지. F2·F3, 빈 문서 한 장, 다른 이름 목록, 이번 주 새로 나온 이름 |
| `/n/{entity-slug}` | 이름 페이지. 결론, 근거, 문서 준비지(체크리스트·출처 후보·뼈대·첫 문단과 각주 초안·편집 창·이어 줄 문서) |
| `/q/{question-slug}` | 질문 페이지. 그 질문의 답에 나온 빈 문서 이름과 인용 페이지 |
| `/about` | 계산 방법, 판정 규칙, 출처·라이선스, 개인정보, 만든 방법. 공유 그림은 `/og/about.svg` |
| `/status` | 측정 주, 마지막 갱신 결과, 위키 대조 시각, 남은 한도(키 값 없음). 공유 그림은 `/og/status.svg` |
| `/api/wiki-check/{entity-slug}` | 준비 시점 위키백과 재확인 JSON (저장된 slug만) |
| `/og/{n\|f\|q}/{slug}.svg` | 이름·분야·질문마다의 공유 그림 1200×630 SVG ("출처: GenRank.com · YYYY-MM-DD 주 측정") |
| `/card/{slug}.svg` | 빈칸 카드 1080×1350 (`image/svg+xml`). 문서가 없는 이름만, 나머지는 404 |
| `/feed.xml` | 주간 빈칸 피드 RSS 2.0 (`application/rss+xml`) |
| `/data/search.json` | 찾기 색인: 이름 580개와 질문 54개 (`application/json`) |
| `/sitemap.xml`, `/robots.txt` | 색인용. 차단 규칙 없음 |
| `/static/styles.css`, `/static/app.js` | 이 서비스만의 스타일과 브라우저 스크립트(외부 글꼴·스크립트 0) |

모든 화면은 서버에서 HTML을 만들어 내려보낸다. 자바스크립트를 꺼도 이름, 결론, 횟수, 측정 주, 링크,
출처 체크 상자, 뼈대 미리보기, 편집 창 링크가 그대로 보인다. 스튜디오의 목록 60줄과 첫 카드도 서버가 그린다.
스크립트는 찾기·재확인·복사·준비 중 목록·초안 조립·편집 수첩·스튜디오의 거르기와 고르기만 맡는다.

## 데이터 갱신

1. GitHub Actions 워크플로 템플릿(`.github/weekly-refresh.yml.example`를 `.github/workflows/weekly-refresh.yml`로 복사) 또는 로컬 `npm run refresh`가 평일 09:00~11:59 KST에 15분마다 돈다.
2. `GET /runs`에서 저장된 주보다 새로운 주가 `completed`일 때만 갱신을 시작한다.
3. 분야 목록 → matrix → rankings(이번 주·지난주) → citations → 위키백과·위키데이터 대조 → overview → 질문 결과 → 출처 후보 → 이웃 문서·역링크 순으로 받는다.
4. 게시 조건: 분야 12개의 matrix·rankings가 모두 있음, 이름의 95% 이상 대조 완료, 서로 다른 도메인 2곳 이상인 빈 문서가 1개 이상.
5. 조건을 통과하면 `data/snapshots/latest.json`(및 `{week_start}.json`)을 교체한다. 실패·한도 소진·미달이면 이전 에디션을 그대로 둔다.
6. 화면은 저장본만 읽는다. 방문할 때 GenRank.com을 부르지 않는다.
7. 저장 스냅샷은 최근 8개 에디션까지 보관한다(`data/snapshots/`).
8. `npm run export`는 저장본으로 공유 그림 651개(이름 580·분야 12·질문 54·`/insights` 1·`/f`·`/studio`·`/about`·`/status` 4), 한 장 요약 1개, 빈칸 카드 148개, 피드 항목 34개, 찾기 색인(이름 580개·질문 54개)을 함께 다시 만든다(2026-12-27 주 기준).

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
npm test                                   # node --test tests/index.js — 262개 통과
npm run check                              # check-copy + check-secrets
node scripts/export-static.mjs             # dist/ 정적 배포본
node scripts/smoke.mjs http://localhost:8787
```

- 단위·계약·배치 테스트는 모두 오프라인이다(가짜 fetch). 실제 키가 없어도 통과한다.
- 브라우저 검증은 `../qa/qa_e2e.py`(Playwright Chromium, 375×812·1440×900, JS 끔 포함)로 했고 결과는 `../qa/qa-e2e-result.json`에 있다.
- `docs/screenshots/`의 캡처는 저장소 밖의 Playwright Chromium 스크립트로 배포 주소를 열어 찍는다.
- 262개는 7차까지의 테스트에 8차 51개를 더한 수다. 7차까지는 5차까지의 194개, 6차 `tests/insights.test.mjs` 11개, 7차 `tests/design.test.mjs` 6개다.

| 8차에 더한 테스트 | 수 | 보는 것 |
|---|---|---|
| `tests/core.test.mjs`(추가분) | 2 | 첫 문단·각주 초안 `buildWikiDraft` |
| `tests/meta.test.mjs` | 6 | 9개 주소의 제목·설명·canonical·og:image가 다름, JSON-LD 파싱, `/og/*.svg` 200 |
| `tests/stability.test.mjs` | 6 | 새 상태 문구 6개, `#state-data`, 상태 표식, 빈 결과, 500, 404 |
| `tests/links.test.mjs` | 10 | 화면마다 항목별 GenRank.com 원문 링크 |
| `tests/studio.test.mjs` | 8 | 목록 순서와 60개 상한, 칩·조건, 미리보기, 빈 스냅샷, 특수 문자, 라우트와 링크, 출처 미확인 도메인 표시 |
| `tests/revisit.test.mjs` | 7 | 체크리스트, 초안 빌더, 지난 방문, 카운트다운, 관심 분야, 저장 키 |
| `tests/client.test.mjs` | 12 | 작은 DOM(`tests/mini_dom.mjs`)에서 실제 `app.js`를 눌러 본 동작 |

- 7차 `tests/design.test.mjs` 6개는 역설 대조표(이름보다 먼저, 눈금 77개·상한 100·`+`, 문서 있음·횟수 모름이면 없음), `paradoxQuote`(이름·횟수·0줄·출처, 횟수가 없으면 빈 문자열), 공유 줄(`data-copy-quote`·`/card/{slug}.svg` 내려받기), `/insights` 리드·격차 막대 두 개(빈 스냅샷에서는 없음), `[data-copy-quote]`와 새 CSS 규칙을 확인한다.
- 6차 `tests/insights.test.mjs` 11개는 이런 것을 본다.
  - `computeInsights`의 값을 스냅샷에서 다시 센 값과 대조하고, 분야 상태를 바꾸면 `high`·`low`·`gap`이 다시 계산되는지 확인한다.
  - `buildFacts`가 3문장을 내고, 횟수를 4321로 바꾸면 문장도 바뀌는지, `shareQuote`가 한 줄인지 확인한다.
  - `/insights` 페이지와 SVG, `dispatch`의 새 라우트 3개, sitemap, 첫 화면의 순서와 발견 카드, GenRank.com 원문 링크, `app.js`·`styles.css`의 새 규칙을 확인한다.
- 8차 화면 확인은 Playwright로 했다. `../qa/shoot_r8.py`는 라이브 375×812·768×1024·1440×900 캡처와 320~1440px 8개 폭의 가로 넘침, 콘솔·페이지 오류를 `../qa/r8_live/report.json`에 남긴다. `../qa/check_r8_interact.py`는 스튜디오·초안·체크리스트·재방문·RSS 복사를 `../qa/r8_live/interact-report.json`에, `../qa/check_r6_states.py`는 느림·오류·문서 생김·빈 결과·복사·이어 쓰기를 `../qa/r8_live/states-report.json`에 남긴다.

| 2027-01-02 라이브 실측 | 값 |
|---|---|
| 가로 넘침 | 0 (8개 폭 × 홈·분야·이름·질문·`/insights`·`/studio` = 48조합) |
| 콘솔·페이지 오류 | 0 |
| 첫 화면 주 버튼 아래 끝 | 703px(375) · 810px(768) · 846px(1440) — 812·1024·900 안 |
| 역설 대조표 | 홈·분야·이름·`/insights`·`/studio`에 있고 눈금 77개(100 상한) |
| `/insights` | 발견 3개 · 비율 막대 12개 + 격차 막대 2개 · GenRank.com 링크 25개 |
| `/studio` | 목록 60행 · 분야 칩 11개(전체 포함) · 거르기·고르기·인용 복사·빈 결과 확인 |
| 이름 준비지 | 체크리스트 4단계 · 초안 각주 2개 조립과 복사 일치 |
| 스모크 | 17/17 (`node scripts/smoke.mjs https://not-yet-written.pages.dev`) |
| `npm run export`가 보고한 파일 수 | 1,458개, 15MB (`404.html`·`names.json`·`_headers`는 따로 쓴다) |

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
  8차 개선(빈칸 스튜디오·초안 빌더·편집 수첩·`pageMeta`·상태 문구·테스트 50개)도 Claude Code `claude-opus-5-6` (effort: high)으로 코드와 테스트를 작성했고, README·캡처·배포는 에이전트가 마무리했다.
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
- 스튜디오 목록은 많이 불린 60개가 상한이다(전체는 148개). 2026-12-27 주에는 빈 문서가 14개 있는 야생 동물도 60개 안에 들지 못해 칩이 없다. 나머지 이름은 분야 페이지와 찾기에서 연다.
- 스튜디오의 60개 중 18개는 출처 후보를 아직 받지 않은 이름이라 도메인 수를 모른다. 다른 화면과 같이 `인용 도메인 0곳`이 아니라 `인용 도메인 확인 전`으로 적는다(`studioItems`의 `domains: null`). 이런 이름의 준비지에서는 뼈대와 초안 빌더가 열리지 않는다.
- 첫 문단 초안은 각주까지만 조립한다. 정의 문장과 본문은 쓰는 사람의 몫이다.
- 편집 수첩은 브라우저마다 따로 남는다. 기기를 바꾸거나 저장 공간을 비우면 이어지지 않는다.
- 공유 그림과 빈칸 카드는 SVG다. PNG로 저장하는 기능은 없다.
- `/status`의 정적 배포본은 빌드 시점 값이며 서버 상태를 실시간으로 보여 주지 않는다.
- 위키백과 재확인은 준비 시점 1회만 하며, 저장된 판정을 바꾸지 않는다(다음 갱신 때 반영).
- 클립보드 자동 복사는 HTTPS 또는 localhost에서만 동작하고, 그 밖에는 글상자로 펼친다.

## 라이선스

직접 쓴 코드는 MIT(`LICENSE`). GenRank.com 데이터, 한국어 위키백과·위키데이터, 인용 페이지의 제목·주소는 각자의 조건을 따른다.
