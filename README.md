# ⛏ 그림발굴하기 툴 (tastefinder)

Civitai · X · Pinterest · Reddit · arca.live · YouTube에서 인기 그림과 글을 모아. AI가 **내 취향표 + 📝 내 주문**을 기준으로 S/A/B/C 등급을 매겨 줘. 유튜브도사의 "천기누설 소재 탐색기"를 내 용도로 바꾼 거야.

- 기간, 키워드, 소스를 골라 ▶ 발굴 시작을 누르면 소스마다 고르게 섞어서 후보 약 50개를 모아.
- 채점은 OpenRouter를 브라우저에서 바로 불러.
  - 기본 모델은 `google/gemini-2.5-flash-lite`이고, 실패하면 무료 `google/gemma-4-26b-a4b-it:free`로 바꿔.
  - 썸네일까지 보면서 채점하면 한 번에 약 $0.002~0.003 들어.
- **📝 내 주문**은 항상 지킬 지시야. 이 기기에 저장되고, 채점할 때마다 최우선으로 들어가.
  - 기본값: 21세 이상만, 3D·유치한 그림체 금지, 검고 굵은 곱슬 음모, preset21, NAI 문법.
- 💸 **세션 한도**(기본 $1)를 넘으면 유료 호출을 막아.

## 소스
| 소스 | 방식 | 중계 |
|---|---|---|
| Civitai 그림·모델 | 공개 API (CORS *) | 안 씀 |
| Reddit 글·그림 | Arctic Shift 공개 아카이브 API (CORS *), 안 되면 중계 `/reddit` | 보통 안 씀 |
| X 글·그림 (링크) | 설정 → X 링크 칸에 게시물 주소를 붙이면 FxTwitter 공개 API로 읽음 (CORS *) | 안 씀 |
| X 검색 | X API 최근 검색. Worker 비밀값 `X_BEARER`가 있을 때만 됨 | **씀** (`/xsearch`) |
| Pinterest 검색 | 키 없는 공개 검색 | **씀** (`/pin`) |
| Pinterest 보드 RSS | `사용자/보드` 목록 | **씀** (`/pinrss`) |
| arca.live 념글 | 페이지 읽기 (가끔 403·429) | **씀** (`/arca`) |
| YouTube 검색·채널 RSS | 페이지 읽기 | **씀** (`/yt`, `/ytrss`) |

- Reddit 직접 API와 X 공개 타임라인은 서버(클라우드)에서 부르면 403·429로 막혀서 위 방식으로 바꿨어.

## 🔐 키
- `assets/keys.enc.js`에는 **암호문만** 있어. SOAP와 같은 방식이야(PBKDF2-SHA256 31만 회 + AES-GCM-256).
- ⚙️ 설정 → PIN을 넣고 🔓를 누르면 키가 이 탭 메모리에만 30분 동안 있다가 자동으로 지워져.
- 금고 대신 키를 직접 넣으면 그 키는 이 기기의 localStorage에만 저장돼.
- ⚠️ 공개 저장소의 암호문은 누구나 내려받아 PIN을 대입해 볼 수 있어. 그래서 PIN은 길게 하고, 공급자 쪽에도 지출 한도를 걸어 둬.
- 🔞 NSFW는 꺼진 상태로 시작해. 켜도 성인 썸네일은 흐리게 나오고, 눌러야 보여.

## 중계 (relay/)
- `relay/worker.js`는 Cloudflare Worker `tastefinder-relay`야. `https://tastefinder-relay.schockwave719.workers.dev`에 배포돼 있어.
- 허용 출처는 `schockwave720.github.io`와 localhost뿐이고, 허용한 사이트만 읽어.
- `/media`는 생성 결과 파일을 대신 받아 주는 곳이야. 허용된 출처에서 허용된 CDN을 부를 때만 써.
- 비밀값: `X_BEARER`(선택). 넣으면 X 검색이 켜져.
- 다시 배포하려면 `node relay/mkdeploy.mjs`로 Cloudflare API 코드를 만들어. 로컬에서 시험하려면 `node relay/dev_server.mjs`를 실행해(포트 8787).

## 올릴 파일
`index.html`, `taste.json`, `assets/`, `relay/`, `README.md`, `.gitignore`. `proof/`는 올리지 않아.
