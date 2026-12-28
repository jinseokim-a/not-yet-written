# 아직 없는 문서

AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 찾아,
첫 문서를 쓸 준비물을 만든다.
평일 밤, 새 문서를 쓰고 싶은데 주제가 없는 사람이 연다.

- 배포 주소: https://not-yet-written.pages.dev
- 코드: https://github.com/jinseokim-a/not-yet-written
- 시연 영상: 아직 없음 (촬영·업로드 뒤 이 자리에 적는다)
- 출처: GenRank.com (Source: GenRank.com)
- 만든 사람: 김진서 (단독 명의)

## 실행 방법

Node.js 22 이상만 있으면 된다. 외부 패키지 설치가 없다(`npm install` 불필요).

```bash
npm test                 # 단위·계약·배치·렌더·HTTP 테스트 (171개)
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
npm test                                   # node --test tests/index.js — 171개 통과
npm run check                              # check-copy + check-secrets
node scripts/export-static.mjs             # dist/ 정적 배포본
node scripts/smoke.mjs http://localhost:8787
```

- 단위·계약·배치 테스트는 모두 오프라인이다(가짜 fetch). 실제 키가 없어도 통과한다.
- 브라우저 검증은 `../qa/qa_e2e.py`(Playwright Chromium, 375×812·1440×900, JS 끔 포함)로 했고 결과는 `../qa/qa-e2e-result.json`에 있다.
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

- AI 코딩 도구: Claude (Anthropic) — Claude Code `claude-opus-5-6` (effort: medium).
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
