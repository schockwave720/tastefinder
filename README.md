# ⛏ 그림발굴 (tastefinder)

내 API 키와 AI로, 내가 고른 사이트에서 원하는 그림·영상·글을 찾아 썸네일로 보여 주는 개인용 웹 도구.
주소: https://schockwave720.github.io/tastefinder/

## 쓰는 순서
1. **API 넣기** — 키 목록 파일을 통째로 붙여넣거나 파일을 고르면 OpenRouter·Gemini·Claude·OpenAI·Grok·DeepSeek·Kimi·Groq·Cerebras·Mercury·Civitai 키를 알아서 골라 넣어. 칸마다 직접 고쳐도 돼.
   - 키는 **이 브라우저(localStorage)에만** 저장돼. 저장소에는 절대 안 올라가.
   - 🔐 예전 금고(`assets/keys.enc.js`, 암호문)는 PIN으로 열 수 있고, 아무 사이트를 직접 읽는 중계(`/fetch`) 토큰에 쓰여.
2. **인공지능 고르기** — 가진 키의 모델 중 하나(또는 자동). 이 AI가 지시사항을 사이트용 검색어로 바꾸고, 🔎 표시 AI(Gemini·Claude·OpenAI·Grok)는 그 사이트 안을 웹검색까지 해.
2-1. **⚙ 내 취향 · 항상 넣을 프롬프트** — 취향표와 고정 프롬프트(이 브라우저에만 저장). 모든 검색의 검색어 만들기에 들어가고, '취향 순 정렬'을 켜면 AI가 썸네일까지 보고 0~10점(★)으로 줄 세워.
3. **사이트 정하기** — 대충 써도 돼(시빗·핀터·유튭·트위터, 오타 1~2자 OK, 쉼표로 여러 개). 모르는 이름은 AI가 알아내고, 하나도 안 고르면 AI가 지시에 맞는 곳을 골라.
4. **무엇을 찾을까** — 말로 쓰고 🔍 찾기.
5. **썸네일** — 사이트별로 나옴.
6. **크게 보기** — 썸네일을 누르면 화면 가득. ‹ › / 방향키 / 스와이프, 💾 저장(`s` 키), ↗ 원래 사이트를 새 창으로.

## 🎨 고른 그림 → 변형 (NAI · 나노바나나 · GPT · Grok · Muse · OpenRouter 기타)
- 변형 창 맨 위에서 엔진을 골라: 🎨 NovelAI(태그·성인 OK) · 🍌 나노바나나(Gemini) · 🤖 GPT 이미지 · ⚡ Grok Imagine · 🌀 Muse Image(Meta) · ➕ OpenRouter의 다른 이미지 모델 · ⚡ 키 있는 엔진 전부 한꺼번에(비교).
- NAI 말고는 지시를 말 그대로 보내서 원본을 고쳐. 직접 키가 없으면 OpenRouter 키로 같은 회사 모델을 대신 불러.
- 나노바나나·GPT·Grok·Muse는 각 회사 콘텐츠 정책을 따라. 야한 건 거절될 수 있어 — 그건 NAI로.

### NAI
- 크게 보기의 **🎨 NAI 변형**(또는 썸네일의 🎨)을 누르고 아무렇게나 지시: "이 그림체로 이집트 여왕", "이 여자로 호텔 침실 장면", "우키요에로 바꿔".
- 고른 AI가 원본을 보고 **방식**을 골라: 원본 바탕 고치기(img2img, NAI V5) · 캐릭터 참조(같은 인물로 새 장면, NAI V4.5) · 바이브(그림체·분위기만 빌림, NAI V4.5) · 글로만 새로. 직접 골라도 돼.
- 프롬프트는 videomaker와 같은 규칙: NAI 태그, {강조}/[약화], preset21(risuxyz 작가조합 유화) · 유화 · 없음(지시한 그림체) 화풍 프리셋, 내 취향표와 고정 프롬프트 반영, 음모 규칙, 성인만.
- 결과: 💾 저장 · 🔁 다시(seed 바뀜) · 🎨 이걸로 또 변형 · 프롬프트 직접 고치기. 캐릭터/바이브가 실패하면 img2img로 자동으로 다시 해.
- 원본 서버가 그림을 막으면 저장한 뒤 "📁 원본 직접 올리기".

## 사이트 연결 방식
- 전용 API: Civitai · Reddit(Arctic Shift) · YouTube · Pinterest · X · arca · Wikimedia Commons · Wikipedia · Openverse · Flickr · Internet Archive · The Met · 시카고 미술관 · Danbooru · yande.re · Konachan · DeviantArt
- 검색 주소: 디시 · 루리웹 · ArtStation · Behance · Unsplash · Pixabay · Pexels · Tumblr · 네이버 이미지 · Pixiv
- 그 밖의 아무 사이트: 링크 페이지 긁기 → 흔한 검색 주소 → RSS → 🔎 AI 웹검색(site:도메인)
- X: 공식 검색 키가 없으면 Grok의 X 검색 → 다른 🔎 AI의 site:x.com 검색으로 게시물을 찾고 FxTwitter로 그림을 읽어.
- **크롬 수집기 없음(v16~).** 웹 하나로 끝:
  - 고른 사이트가 비거나 막히면(pixiv·X 로그인벽 등) 🔎 AI 웹검색으로 보충하고, 🛟 Danbooru·Civitai·yande.re·Reddit에서 대신 찾아 채워.
  - 핫링크·CORS로 막힌 썸네일·크게 보기·저장·NAI 원본은 🛰 wsrv.nl(공개 그림 중계)로 받아 와. 그림 주소만 넘어가고 키·로그인은 안 넘어가.

## 파일
> AI 에이전트가 고치러 왔다면 먼저 [`AGENTS.md`](AGENTS.md)(인수인계서)를 읽어.
`index.html` · `assets/ui.js`(화면) · `assets/hunt.js`(검색·크게 보기·저장) · `assets/sites.js`(가져오기·파서) · `assets/director.js`·`or.js`·`models.js`(AI 호출) · `assets/vault.js`·`keys.enc.js`(금고) · `relay/`(Cloudflare Worker 중계)
