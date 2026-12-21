# AGENTS.md — 그림발굴(tastefinder) 인수인계서

이 저장소를 고치러 온 AI 에이전트(Muse 등)용 안내서. 사람용 사용법은 `README.md`.
**먼저 이 파일 전체를 읽고, 고칠 파일을 직접 열어 본 다음 손대라.**

---

## 0. 절대 규칙 (어기면 사고)

1. **비밀값을 저장소에 절대 넣지 마라.** 저장소는 **공개(public)** 다. API 키·토큰·PIN·쿠키를 코드, 커밋 메시지, 이슈, PR 어디에도 쓰지 마라. 키는 사용자 브라우저의 `localStorage`(`key_<id>`)나 암호화된 금고(`assets/keys.enc.js`, 암호문만)에만 있다.
2. **`assets/keys.enc.js`를 손으로 고치지 마라.** 암호문이다. 깨지면 금고가 안 열리고 중계 토큰도 같이 죽는다.
3. **첫 화면은 단순하게.** 사용자는 여러 패널 UI를 "못 쓰겠다"고 버렸다. 현재 6단계 구조(① API ② AI ③ 사이트 ④ 찾을 것 ⑤ 썸네일 ⑥ 크게 보기)를 유지하고, 새 기능은 접히는 칸이나 버튼 하나로 붙여라.
4. **사용자에게 전문용어 금지.** UI 문구는 쉬운 한국어 반말. relay = "중계 서버".
7. **크롬 수집기(확장프로그램)는 v16에서 없앴다. 다시 붙이지 마라.** 사용자가 "웹 하나로 잘 되게"를 원함. 막힌 건 🔎 AI 웹검색 · 🛟 대타 창고 · 🛰 wsrv.nl로 푼다.
5. **빌드 없음.** 순수 정적 사이트(HTML + 바닐라 JS, `<script>` 순서로 로드). 번들러·프레임워크·npm 의존성을 끌어들이지 마라.
6. 성인용 콘텐츠를 다루는 개인 도구다. 프롬프트 규칙상 **성인(21+)만**, 미성년 암시 태그는 네거티브로 막혀 있다(`preset21.js`의 `HOUSE_NEG`, `prefs.js`의 기본 지시). 이 안전장치는 건드리지 마라.

---

## 1. 한 줄 요약

사용자가 **"무엇을 찾을지(말로)" + "사이트 이름이나 링크(대충)"** 를 넣으면, 사용자 자신의 API 키와 AI로 그 사이트에서 그림·영상·글·문서를 찾아 **썸네일**로 보여 주고, 누르면 **크게 보기 + 저장 + 원본 열기**, 고른 그림을 **NovelAI로 변형**까지 한다.

- 주소: https://schockwave720.github.io/tastefinder/
- 배포: GitHub Pages, **`main` 브랜치 루트**가 그대로 배포됨. push하면 1~2분 뒤 반영. 사용자는 이 개인 도구에 대해 `main` 직접 push를 허락했다(단, 큰 변경은 먼저 말하고).

---

## 2. 파일 지도

| 파일 | 역할 |
|---|---|
| `index.html` | 유일한 화면. 스크립트 로드 순서가 곧 의존성 순서(아래). |
| `assets/style.css` | 전체 스타일. |
| `assets/keys.enc.js` | 🔐 암호화된 키 금고(암호문) + `APP_VAULT_IDS`(금고에 든 키 이름 목록). |
| `assets/vault.js` | 금고 열기(PIN → PBKDF2-SHA256 31만회 + AES-GCM-256), "이 기기에서 기억"(IndexedDB `tf_vault`, non-extractable 키), `getKey(id)` / `hasKey` / `needKey`. |
| `assets/spend.js` | 세션 지출 한도(`spend_cap`, 기본 $1). 유료 호출 전에 `SPEND.check`. |
| `assets/or.js` | OpenRouter 호출 도우미 `OR.chat`, 가격표·비용 계산. |
| `assets/models.js` | OpenRouter 모델 목록에서 "싸고 최신이고 괜찮은" 모델 자동 선택(`MODELS`, 24h 캐시). |
| `assets/director.js` | `DIR.chat(sel, …)` — 모든 AI 공급자 공통 호출 + 실패 시 대체 체인(OpenRouter → Gemini → Grok → DeepSeek → 기타). |
| `assets/base.js` | 공용: `$`, `esc`, `store`, `DEF`(기본 모델·중계 주소), `relayURL`, `relayJSON`(429 두 번 재시도), `plainUp`(오류를 쉬운 말로). |
| `assets/sites.js` | 가져오기·파서: `siteFetch`(직접 → 중계 `/fetch`), `parseHTMLItems`/`parseFeed`/`parseJSONItems`/`parseAuto`, `relayTokens`/`relayCall`, (수집함·수집기 코드는 v16에서 삭제) |
| `assets/prefs.js` | `PREFS` — 내 취향표 + 항상 넣을 프롬프트(localStorage `tf_pref_*`), 모드 rank/query/off. |
| `assets/hunt.js` | **핵심.** `HUNT` = 사이트 해석·검색어 만들기·사이트별 커넥터·AI 웹검색·정렬. `LB` = 크게 보기(라이트박스)·저장. |
| `assets/preset21.js` | NAI 화풍 프리셋 문자열 + `HOUSE_NEG`(공통 네거티브). 비밀 아님. |
| `assets/edit.js` | `EDIT` — NAI 말고 말로 고치는 엔진: 🍌 나노바나나(Gemini) · 🤖 GPT 이미지(OpenAI) · ⚡ Grok Imagine(xAI) · 🌀 Muse Image(Meta) · ➕ OpenRouter 이미지 모델 전부. 직접 키 없으면 OpenRouter의 같은 회사 모델로 대신. |
| `assets/nai.js` | `NAI` — 🎨 그림 변형 창. 엔진 고르기(NAI / EDIT 엔진 / 전부 한꺼번에) + NovelAI 변형(img2img / 캐릭터 참조 / 바이브 / 새로). |
| `assets/ui.js` | 화면 로직: 키 붙여넣기 파서, AI 선택, 사이트 칩, `go()`(검색 실행), 썸네일 `cell()`, 못 찾음 안내(`webHint`), 🛟 대타 창고(`BACKUP`). |
| `relay/worker.js` | Cloudflare Worker "중계 서버"(CORS·봇차단 우회용). |
| `relay/mkdeploy.mjs` | Cloudflare 커넥터용 배포 스크립트 생성기. |
| `relay/dev_server.mjs` | 로컬에서 Worker 돌리기(`node relay/dev_server.mjs` → :8787). |

스크립트 로드 순서(`index.html`):
`keys.enc → vault → spend → or → models → director → base → sites → prefs → hunt → preset21 → edit → nai → ui`

> ⚠️ 함정: 최상위 `const`(예: `PREFS`, `NAI`, `HUNT`)는 `window`에 안 붙는다. 다른 파일에서 쓸 땐 `typeof PREFS !== 'undefined'`로 확인하라. `window.PREFS`로 찾으면 항상 undefined.

---

## 3. 검색 흐름 (`ui.js go()` → `HUNT.find`)

1. **사이트 해석** `HUNT.resolveSite(input)`
   - 내장 목록 `DIRY`(별명·한글·오타 포함) → 못 찾으면 **퍼지 매칭**(별명 + Levenshtein 1~2자) → 링크면 도메인 → 그래도 모르면 AI가 사이트를 알아냄(`plan`의 `known`).
   - 사이트를 하나도 안 넣으면 `HUNT.pickSites(ask, kind)`가 AI로 어울리는 곳을 고름.
2. **검색어 만들기(AI 쿼리 재작성)** `plan(ask, site, kind)`
   - 고른 AI가 지시사항을 그 사이트에 맞는 검색어(영어·한글·booru 태그)로 풀어 줌. 여기에 `PREFS`의 취향표·고정 프롬프트가 들어감(`prefBlock`).
   - AI 키가 없으면 지시사항 단어 그대로 검색.
3. **가져오기** — 순서대로 시도:
   1. 전용 커넥터 `A.<site>`(아래 표)
   2. 사이트 검색 주소 틀(`tpl`, `{q}`) → 중계 `/fetch`로 읽고 파싱
   3. 링크 페이지 직접 긁기 `scrapePage`, 흔한 검색 주소, RSS (`generic`)
   4. **🔎 AI 웹검색** `aiWeb`: Gemini(google_search) / Claude / OpenAI / Grok 의 웹검색으로 `site:도메인` 검색 (`SEARCHERS`)
4. **정렬** — `rankLocal`(단어 점수) → 취향 순 정렬 켜면 `HUNT.rerank`가 AI에게 **썸네일까지 보여 주고 0~10점**(★).
5. 전용 통로 결과가 6개 미만이면 `find`가 그 사이트를 🔎 AI 웹검색으로 보충(X 제외).
6. 사이트별로 3개 미만·막힘이면 `webHint()`가 "새 창으로 열기" 링크 하나만 보여 주고, 전체가 적으면 `ui.js go()`가 **🛟 `BACKUP`**(danbooru·civitai·yande.re·reddit 중 안 고른 곳 3개)에서 대신 찾아 섞어 넣음.

### 전용 커넥터 (`hunt.js`의 `A.*`, `DIRY`)
- API/JSON: Civitai · Reddit(Arctic Shift) · YouTube · Pinterest · X · arca.live · Wikimedia Commons · Wikipedia · Openverse · Flickr · Internet Archive · The Met · 시카고 미술관(artic) · Danbooru · yande.re · Konachan · DeviantArt
- 검색 주소 틀(중계로 읽음): 디시 · 루리웹 · ArtStation · Behance · Unsplash · Pixabay · Pexels · Tumblr · 네이버 이미지 · Pixiv
- 사이트 없이 검색 = `MULTI`(Openverse · Commons · Archive)
- **새 사이트 추가** = `DIRY`에 `{ k:[별명들], host, run: A.xxx }` 또는 `{ k, host, tpl:'https://…{q}…' }` 한 줄. 로그인 필요한 곳이면 `BROWSE`/`KNOWN_BROWSE`에 검색 주소도 추가.

### X(트위터)
- Worker에 `X_BEARER`가 있으면 `/xsearch`(공식 API). **현재 없음.**
- 없으면 `xViaAI`: **Grok의 x_search** → 다른 🔎 AI의 `site:x.com` 웹검색으로 게시물 ID를 얻고 → **FxTwitter**로 그림을 읽음.

### 막힌 사이트 우회
- `siteFetch`: 브라우저 직접 → 안 되면 중계 `/fetch`.
- 중계도 403(봇 차단)/451(지역 법적 차단)이면 `webHint()`가 "새 창으로 열기" 링크를 보여 주고 🛟 대타 창고가 채움.
- 그래도 막히면 `webHint()` 링크 + 🛟 대타 창고.

---

## 4. 크게 보기·저장 (`hunt.js LB`)
- 썸네일 클릭 → 전체 화면. ‹ › / 방향키 / 스와이프, `s` = 저장, ↗ 원본 새 창, 🎨 NAI 변형.
- 🛰 `proxied(u, save)`(`base.js`) = `https://wsrv.nl/?url=…&n=-1`(저장은 `&q=100`). CORS 허용 공개 그림 중계. pixiv는 `viewUrl`로 i.pixiv.re로 바꾼 뒤 보냄.
- 썸네일·크게 보기: 직접 → 원본 → 🛰. 저장: 직접 → 🛰 원본 → 썸네일(직접·🛰) → 새 탭. NAI `sourceBlob`도 같은 순서.
- 결과 항목 공통 모양은 `mk()`가 만든다: `{ id, src, url, thumb, full, video, embed, title, text, by, kind('image'|'video'|'text'|'doc'), ... }`.

---

## 5. (삭제됨) 수집기 확장프로그램

v16에서 `extension/`, `downloads/collector.zip`, 앱 쪽 수집함·수집기 연동 코드를 모두 지웠다. 옛 코드는 git 기록(v15.2 `550f773`)에 있다. 되살리지 마라(규칙 7).

---

## 6. 키·금고·중계 토큰

**키 이름(값 아님!)** — `localStorage`의 `key_<id>`:
`openrouter, gemini, gemini2, anthropic, openai, xai, deepseek, moonshot, groq, cerebras, inception, civitai, novelai, meta`
(ui.js `PROV`. 예전 이름 호환: `or_key`, `civ_key`, `hf_key`)

- ① 단계에서 사용자가 키 목록 파일을 통째로 붙여넣으면 `parseKeys()`가 알아서 골라 `localStorage`에 넣는다. 저장소로는 안 감.
- `getKey(id)` 우선순위: 직접 넣은 키 → 열린 금고.
- **금고** `assets/keys.enc.js`: 들어 있는 이름 = `openrouter, civitai, gemini, gemini2, xai, deepseek, anthropic, groq, cerebras, inception, meta`. PIN으로 열고, "이 기기에서 기억" 켜면 다음부터 자동.
- **중계 토큰**: `X-Relay-Token = sha256('tfrelay:' + 금고의 OpenRouter 키)` 16진수. `relayCall`은 금고 토큰 → 캐시(`tf_relay_tok`) → 직접 넣은 키 순으로 시도하고 성공한 걸 기억. ⚠️ 사용자가 직접 넣은 OpenRouter 키는 금고 키와 **다르다** → 그 키로 만든 토큰은 안 맞음. 그래서 `/fetch` 쓰려면 금고가 열려 있어야 함.
- 그 밖 localStorage: `tf_ai_sel`(고른 AI), `tf_simple_sites`, `tf_simple_ask`, `tf_simple_kind`, `tf_pref_*`, `tf_dir_models`, `tf_or_auto_v1`, `spend_cap`.

---

## 7. 중계 서버 (Cloudflare Worker `tastefinder-relay`)

- 주소: `https://tastefinder-relay.schockwave719.workers.dev` (`base.js DEF.relay`)
- 허용 출처 `ORIGIN_OK`: `https://schockwave720.github.io`, `http://localhost[:port]`, `http://127.0.0.1[:port]`. 열린 프록시가 아니다.
- 경로: `/health` · `/arca` · `/yt` · `/ytrss` · `/reddit` · `/pin` · `/pinrss` · `/x` · `/xsearch` · `/media`(허용 CDN만, `MEDIA_HOSTS`) · `/fetch`(토큰 + `hosts=` 목록 안의 https 공개 도메인만, 리다이렉트도 매 홉 검사, 3MB 상한)
- **Worker 비밀값 이름**(값은 Cloudflare에만):
  - `FETCH_TOKEN` — `/fetch`용. 없으면 `/fetch`는 501.
  - `X_BEARER` — X 공식 검색용. **현재 미설정.**
- 배포: `node relay/mkdeploy.mjs > /tmp/x.js` 로 Cloudflare 커넥터(execute)용 코드를 만들어 실행. `keep_bindings: ['secret_text']`라 기존 비밀값 유지. **Cloudflare 접근 권한이 없는 세션은 재배포 불가** → `worker.js`를 고쳤으면 사용자에게 재배포가 필요하다고 분명히 말하라. 앱 쪽 수정만으로 끝낼 수 있으면 그게 우선.

---

## 8. 그림 변형 (`assets/nai.js` + `assets/edit.js`)

- 변형 창 맨 위에서 엔진 고르기(`tf_gen_eng`), 엔진별 모델(`tf_gen_model_<엔진>`).
- EDIT 엔진(`EDIT.run`): 원본을 긴 변 1536 JPEG로 줄여 지시를 **말 그대로** 보냄(태그 안 씀).
  - 🍌 `banana`: `generativelanguage…/v1beta/models/{model}:generateContent`, `responseModalities:['IMAGE','TEXT']`, 키 gemini → gemini2.
  - 🤖 `gpt`: `api.openai.com/v1/images/edits` multipart(`image[]`), 기본 `gpt-image-2.5-sunburst`.
  - ⚡ `grok`: `api.x.ai`(없으면 `api.grok.com`)`/v1/images/edits` JSON `image:{url:dataURL,type:'image_url'}`, 기본 `grok-imagine-image-2.0`.
  - 🌀 `muse`: `api.meta.ai/v1/images/edits` JSON `images:[{image_url}]`(400이면 `{type,image_url:{url}}`로 재시도), 기본 `muse-image-2.0`, 키 `meta`.
  - ➕ `other`: OpenRouter `POST /api/v1/images` + `input_references`, 모델 목록은 `/api/v1/models?output_modalities=image`(24h 캐시 `tf_or_img`).
  - 직접 키 없음 또는 브라우저 직통 실패(CORS) → OpenRouter의 같은 회사 모델로 대신.
  - 각 회사 콘텐츠 정책 거절은 그대로 알려 줌. **우회 코드 넣지 마라.** 성인물은 NAI 몫.
- `all` = 키 있는 EDIT 엔진(나노바나나·GPT·Grok·Muse)을 한꺼번에 돌려 비교.

### NAI
- 원본: `schockwave720/videomaker`가 NAI 코드·프리셋의 **원본(source of truth)**. 여기 것은 복사본. 규칙 바꾸면 거기와 맞출 것.
- **v18 원칙: 결과가 원본과 같은 캐릭터·같은 화풍이어야 한다.** (사용자 최우선 요구)
  - 기본 방식 = `auto`(v18.2): **교정 요청(교정·수정·고쳐·이상하·비율·fix 등, `FIX` 정규식)은 무조건 img2img**(바꾸는 정도 ≤0.42, noise 0, 원본 비율 그대로 ~1MP) — 정밀 참조는 새로 그리는 거라 "목 교정" 같은 요청에 쓰면 딴 그림이 됨. 새 장면·포즈는 `character`.
  - 취향표(PREFS)는 지시가 없을 때만 참고, 원본과 충돌하면 원본이 이김(취향표의 '유화·램프 빛 명암'이 원본을 덮어쓰던 문제).
  - **v19: NAI는 V5(`nai-diffusion-5-full`)만 쓴다. V4.5·바이브는 없앴다(사용자 요청). 되살리지 마라.**
  - `character` = **V5 정밀 참조**(2026-11-24 V5 지원 시작). `base_caption`: `character&style`(옷도 같게) · `character&style_anyoutfit` · `character_mainoutfit`(캐릭터만+옷도 같게) · `character` · `style` · `costume`(옷만). `director_reference_strength_values` = 참조 세기 0.1~5(기본 1.5), V5엔 Fidelity가 없어서 `secondary_strength_values` = 0.
  - 옛 `vibe` 호출은 `character` + `style`로 바꿔서 처리.
  - 화풍 기본 = `none`(원본 그림체 유지). preset21·oil은 사용자가 고를 때만 — 작가 태그가 원본 화풍을 덮어써서 "전혀 다른 그림"이 되던 원인.
  - `write()`는 원본 인물 외모(머리·눈·체형·의상)와 원본 그림체(매체·채색·선) 태그를 원본 그대로 먼저 쓰고, 지시가 바꾸라는 것만 바꾼다. 다른 작가·화풍 태그 금지.
  - 슬라이더 값은 방식마다 따로 기억(`tf_gen_sl5_<방식>`), 선택은 `tf_gen_mode2`·`tf_gen_ref5`·`tf_gen_same`·`tf_gen_style2`.
- 흐름: 그림 받기(`sourceBlob`, 막히면 "📁 원본 직접 올리기") → 고른 AI가 그림을 보고 태그 작성(`write`) → 화풍 붙이기(`compose`) → `generate`.
- 정밀 참조 실패 → img2img(바꾸는 정도 0.45)로 자동 재시도. 결과: 💾 저장 · 🔁 다시(seed) · 🎨 또 변형 · 프롬프트 직접 수정.
- 키: `localStorage key_novelai`. 응답은 zip → `unzipFirst`.

---

## 9. 알려진 버그·빈틈 (2026-12 기준)

- X 공식 검색 없음(`X_BEARER` 미설정) → Grok/AI 웹검색 품질에 의존.
- Brave Search / SerpApi 키가 금고에 없음 → 범용 검색 엔진 미연결. (Google CSE·Bing API는 사망/종료 예정, Pinterest·Reddit 공식 키는 사실상 불가.)
- 중계 토큰이 금고 OpenRouter 키에 묶여 있음 → 금고 안 열면 `/fetch` 계열 전부 실패.
- 저장: 🛰 wsrv.nl도 못 받는 곳(Referer 꼭 필요한 서버)은 썸네일 또는 새 탭.
- Pixiv·X는 로그인 없으면 결과 빈약 → AI 웹검색 + 🛟 대타 창고로 메움.
- 세션 샌드박스에서는 외부 API가 막혀 실제 검색 테스트 불가 → 목(mock) 테스트로 검증해 왔음.

---

## 10. 실행·테스트

```bash
# 앱: 정적 서버면 아무거나
python3 -m http.server 8080        # → http://localhost:8080
# 중계 로컬
node relay/dev_server.mjs          # → http://localhost:8787 (앱 설정에서 중계 주소를 바꿔서 테스트)
# 문법 검사
for f in assets/*.js relay/*.js; do node --check "$f" || echo "FAIL $f"; done
```
- 이전 작업자는 `puppeteer-core` + 가짜 응답(mock)으로 화면을 돌려 검증했다(`proof/`, `node_modules/`는 `.gitignore`). 실제 키로 테스트하지 마라 — 돈이 나간다(`SPEND` 한도 있음).
- 배포 확인: push 후 https://schockwave720.github.io/tastefinder/ 강력 새로고침, 콘솔 오류 확인.

## 11. 작업 방식 요령
- **push할 때마다 `index.html`의 `?v=숫자`(모든 assets 링크)와 머리글 `vNN` 표시를 같이 올려라.** 안 올리면 브라우저가 옛 JS를 들고 있어서 사용자는 "안 바뀌었다"고 느낀다.
- 커밋 메시지는 `vNN: 한 줄 요약` 형식(예: `v12: …`).
- 기능 하나 = 커밋 하나. 큰 UI 변경 전엔 사용자에게 먼저 보여 줘라.
- 사용자는 한국어, 짧고 직설적인 말투를 선호한다. 결과부터 말하라.
