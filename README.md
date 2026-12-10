# ⛏ 그림발굴 (tastefinder)

내 API 키와 AI로, 내가 고른 사이트에서 원하는 그림·영상·글을 찾아 썸네일로 보여 주는 개인용 웹 도구.
주소: https://schockwave720.github.io/tastefinder/

## 쓰는 순서
1. **API 넣기** — 키 목록 파일을 통째로 붙여넣거나 파일을 고르면 OpenRouter·Gemini·Claude·OpenAI·Grok·DeepSeek·Kimi·Groq·Cerebras·Mercury·Civitai 키를 알아서 골라 넣어. 칸마다 직접 고쳐도 돼.
   - 키는 **이 브라우저(localStorage)에만** 저장돼. 저장소에는 절대 안 올라가.
   - 🔐 예전 금고(`assets/keys.enc.js`, 암호문)는 PIN으로 열 수 있고, 아무 사이트를 직접 읽는 중계(`/fetch`) 토큰에 쓰여.
2. **인공지능 고르기** — 가진 키의 모델 중 하나(또는 자동). 이 AI가 지시사항을 사이트용 검색어로 바꾸고, 🔎 표시 AI(Gemini·Claude·OpenAI·Grok)는 그 사이트 안을 웹검색까지 해.
3. **사이트 정하기** — 이름(civitai, 핀터레스트, danbooru…)이나 주소/링크. 여러 개 넣고 체크로 켜고 끔.
4. **무엇을 찾을까** — 말로 쓰고 🔍 찾기.
5. **썸네일** — 사이트별로 나옴.
6. **크게 보기** — 썸네일을 누르면 화면 가득. ‹ › / 방향키 / 스와이프, 💾 저장(`s` 키), ↗ 원래 사이트를 새 창으로.

## 사이트 연결 방식
- 전용 API: Civitai · Reddit(Arctic Shift) · YouTube · Pinterest · X · arca · Wikimedia Commons · Wikipedia · Openverse · Flickr · Internet Archive · The Met · 시카고 미술관 · Danbooru · yande.re · Konachan · DeviantArt
- 검색 주소: 디시 · 루리웹 · ArtStation · Behance · Unsplash · Pixabay · Pexels · Tumblr · 네이버 이미지 · Pixiv
- 그 밖의 아무 사이트: 링크 페이지 긁기 → 흔한 검색 주소 → RSS → 🔎 AI 웹검색(site:도메인)
- 로그인해야 보이는 곳은 `extension/` 수집기 확장프로그램(별도).

## 파일
`index.html` · `assets/ui.js`(화면) · `assets/hunt.js`(검색·크게 보기·저장) · `assets/sites.js`(가져오기·파서) · `assets/director.js`·`or.js`·`models.js`(AI 호출) · `assets/vault.js`·`keys.enc.js`(금고) · `relay/`(Cloudflare Worker 중계) · `extension/`(수집기)
