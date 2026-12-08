# 🔎 취향 인기작 찾기 (tastefinder)

여러 곳의 인기 게시물을 모으고, AI가 **내 취향표** 기준으로 S/A/B/C 등급을 매겨 줘. 유튜브도사 영상에 나온 "천기누설 소재 탐색기"를 본떴어.

- 기간(오늘/이번 주/이번 달), 키워드, 소스를 골라 ▶ 시작하기를 누르면 후보를 약 50개 모아.
- AI 채점은 OpenRouter를 브라우저에서 바로 불러. 기본 모델은 `google/gemini-2.5-flash-lite`이고, 실패하면 무료 모델 `google/gemma-4-26b-a4b-it:free`로 바꿔.
- 한 번 돌리면 약 $0.001(글만)~$0.003(썸네일까지 볼 때) 들어.
- 취향표 기본값은 `taste.json`에 있어. 앱의 ⚙️ 설정 → 🎯 취향표에서 고치면 이 기기에만 저장돼.

## 키와 보안
- OpenRouter 키와 Civitai 키(선택)는 ⚙️ 설정에 한 번 넣으면 **이 기기의 localStorage에만** 저장돼. 이 저장소에는 키가 없어.
- 🔞 NSFW는 항상 꺼진 상태로 시작해. 켜도 성인 썸네일은 흐리게 나오고, 눌러야 보여.
- 그림과 글은 실행할 때 원 사이트에서 바로 불러와. 이 저장소에는 아무것도 저장하지 않아.

## 소스
| 소스 | 방식 | 중계 필요 |
|---|---|---|
| Civitai 그림 (반응순) | 공개 API (`Access-Control-Allow-Origin: *`) | 아니 |
| Civitai 모델 | 공개 API | 아니 |
| arca.live 념글 | 브라우저 CORS 막힘 | **필요** |
| YouTube 검색 (조회수순·기간) | 브라우저 CORS 막힘 | **필요** |
| YouTube 채널 RSS | 브라우저 CORS 막힘 | **필요** |

## 중계 (relay/) — 아직 배포 안 함
`relay/worker.js`는 Cloudflare Worker야. 비밀값이 없고, 허용한 주소(arca.live, youtube.com)만 읽어서 JSON으로 돌려줘.
1. Cloudflare 대시보드 → Workers → Create → 이름 `tastefinder-relay` → `relay/worker.js` 내용을 붙여넣고 Deploy.
2. 나온 주소(`https://tastefinder-relay.<계정>.workers.dev`)를 앱 ⚙️ 설정 → 중계 주소에 넣어.
- 로컬에서 시험하려면 `node relay/dev_server.mjs`를 실행해(포트 8787).
- arca.live는 같은 곳에서 자주 부르면 403을 줄 수 있어. 그럴 땐 잠시 뒤에 다시 해.

## 올릴 파일
`index.html`, `taste.json`, `assets/`, `relay/`, `README.md`, `.gitignore`. `proof/`는 올리지 않아.
