# AGENTS.md — 그림발굴(tastefinder) 인수인계서

이 저장소를 고치러 온 AI 에이전트(Muse 등)용 안내서. 사람용 사용법은 `README.md`.
**먼저 이 파일 전체를 읽고, 고칠 파일을 직접 열어 본 다음 손대라.**

---

## 0. 절대 규칙 (어기면 사고)

1. **비밀값을 저장소에 절대 넣지 마라.** 저장소는 **공개(public)** 다. API 키·토큰·PIN·쿠키를 코드, 커밋 메시지, 이슈, PR 어디에도 쓰지 마라. 키는 사용자 브라우저의 `localStorage`(`key_<id>`)나 암호화된 금고(`assets/keys.enc.js`, 암호문만)에만 있다.
2. **`assets/keys.enc.js`를 손으로 고치지 마라.** 암호문이다. 깨지면 금고가 안 열리고 중계 토큰도 같이 죽는다.
3. **첫 화면은 단순하게.** 사용자는 여러 패널 UI를 "못 쓰겠다"고 버렸다. 현재 6단계 구조(① API ② AI ③ 사이트 ④ 찾을 것 ⑤ 썸네일 ⑥ 크게 보기)를 유지하고, 새 기능은 접히는 칸이나 버튼 하나로 붙여라.
4. **사용자에게 전문용어 금지.** UI 문구는 쉬운 한국어 반말. 확장프로그램 = "수집기(크롬에 붙이는 작은 도우미)", relay = "중계 서버".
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
| `assets/sites.js` | 가져오기·파서: `siteFetch`(직접 → 중계 `/fetch`), `parseHTMLItems`/`parseFeed`/`parseJSONItems`/`parseAuto`, `relayTokens`/`relayCall`, **수집기 수신함 `INBOX`**(postMessage 수신). |
| `assets/prefs.js` | `PREFS` — 내 취향표 + 항상 넣을 프롬프트(localStorage `tf_pref_*`), 모드 rank/query/off. |
| `assets/hunt.js` | **핵심.** `HUNT` = 사이트 해석·검색어 만들기·사이트별 커넥터·AI 웹검색·정렬. `LB` = 크게 보기(라이트박스)·저장. |
| `assets/preset21.js` | NAI 화풍 프리셋 문자열 + `HOUSE_NEG`(공통 네거티브). 비밀 아님. |
| `assets/nai.js` | `NAI` — 고른 그림 → NovelAI 변형(img2img / 캐릭터 참조 / 바이브 / 새로). |
| `assets/ui.js` | 화면 로직: 키 붙여넣기 파서, AI 선택, 사이트 칩, `go()`(검색 실행), 썸네일 `cell()`, 수집기 연동(`browseHunt`, `extNeed`, `blockedHint`). |
| `relay/worker.js` | Cloudflare Worker "중계 서버"(CORS·봇차단 우회용). |
| `relay/mkdeploy.mjs` | Cloudflare 커넥터용 배포 스크립트 생성기. |
| `relay/dev_server.mjs` | 로컬에서 Worker 돌리기(`node relay/dev_server.mjs` → :8787). |
| `extension/` | **수집기** 크롬 확장(MV3, v2.3.0) 소스. |
| `downloads/collector.zip` | 사용자가 받는 수집기 압축본. **`extension/`을 고치면 이 zip도 다시 만들어 커밋**해야 사용자에게 반영된다. |

스크립트 로드 순서(`index.html`):
`keys.enc → vault → spend → or → models → director → base → sites → prefs → hunt → preset21 → nai → ui`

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
5. 결과가 3개 미만이고 수집기가 있으면 → **🖐 내 브라우저로 직접 뒤지기** 자동 실행(5장). 수집기가 없으면 `extNeed()`가 쉬운 말로 설치 안내.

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
- 중계도 403(봇 차단)/451(지역 법적 차단)이면 `blockedHint()`가 "네 브라우저로 열어서 수집기로 모으기" 3단계 안내 + 검색 결과 링크(451이면 VPN 언급)를 보여 줌.
- 결국 최종 우회로는 **수집기 확장**(사용자의 실제 브라우저·로그인으로 읽음).

---

## 4. 크게 보기·저장 (`hunt.js LB`)
- 썸네일 클릭 → 전체 화면. ‹ › / 방향키 / 스와이프, `s` = 저장, ↗ 원본 새 창, 🎨 NAI 변형.
- 저장: `fetch → blob → <a download>`. CORS·핫링크로 막히면 새 탭으로 열기로 대체.
- 결과 항목 공통 모양은 `mk()`가 만든다: `{ id, src, url, thumb, full, video, embed, title, text, by, kind('image'|'video'|'text'|'doc'), ... }`.

---

## 5. 수집기 확장프로그램 v2.3.0 (`extension/`)

로그인해야 보이는 사이트, 봇을 막는 사이트용. **쿠키·비밀번호는 읽지도 저장하지도 보내지도 않는다**(사용자 합의). 사용자의 평소 크롬 로그인 상태를 그대로 쓸 뿐.

- `bridge.js`: 앱 주소(`schockwave720.github.io/tastefinder/*`, `localhost`, `127.0.0.1`)에서만 돔. 앱 ↔ 확장 다리.
- `collect.js`: 모든 페이지에 들어가 보이는 그림·영상·글을 모음(스크롤 수집 포함).
- `background.js`: 수신함(`chrome.storage.local` `inbox`, 최대 2000개), 앱 탭으로 push, **hunt**(검색 주소를 포커스 없는 보통 창으로 열고 스크롤 수집 → 결과 있으면 창 닫음, 0개면 로그인하라고 창을 앞으로).
- `popup.*`: 아이콘 팝업(지금 페이지 수집 / 스크롤 수집 / 자동 수집 호스트 / 비우기).

**프로토콜 (`window.postMessage`, 같은 창·같은 origin만)**
- 앱 → 확장: `{tf:'app', type:'ping'|'get'|'clear'}`, `{tf:'app', type:'hunt', url, seconds, job}`
- 확장 → 앱: `{tf:'collector', type:'hello', version}`, `{type:'push', items, page, job}`, `{type:'inbox', items}`, `{type:'huntDone', job, n, leftOpen}`
- 항목: `{id, site, url, thumb, full, thumbData(jpeg dataURL ≤90KB, 384px), video, title, text, by, pop, adult, ts, pageUrl, pageOrigin}`
  - `full`(v2.3+): 그림을 감싼 링크가 그림 파일이면 그 주소, 아니면 줄이기 전 주소. 앱 `inboxClean`이 받아서 `origCands`와 함께 크게 보기·저장에 씀.
  - `get`(v2.3+): bridge가 수집함을 200개씩 나눠 `inbox` 메시지 여러 번으로 보냄(`total` 포함).
- 앱 쪽: `sites.js INBOX/initInbox/srcInbox`, `ui.js window.onCollect / window.onHuntDone / browseHunt`, `HUNT.browseUrl`(사이트별 검색 주소: `BROWSE`, `KNOWN_BROWSE`).
- 확장 고친 뒤: `manifest.json` 버전 올리기 → `downloads/collector.zip` 다시 만들기(`cd extension && zip -r ../downloads/collector.zip .`) → 사용자는 크롬에서 다시 로드해야 함.

---

## 6. 키·금고·중계 토큰

**키 이름(값 아님!)** — `localStorage`의 `key_<id>`:
`openrouter, gemini, gemini2, anthropic, openai, xai, deepseek, moonshot, groq, cerebras, inception, civitai, novelai`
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

## 8. NAI 변형 (`assets/nai.js`)

- 원본: `schockwave720/videomaker`가 NAI 코드·프리셋의 **원본(source of truth)**. 여기 것은 복사본. 규칙 바꾸면 거기와 맞출 것.
- 흐름: 그림 받기(`sourceBlob`, 막히면 "📁 원본 직접 올리기") → 고른 AI가 그림을 보고 `[내 지시 + 취향 + 고정 프롬프트 + NAI 규칙]`으로 태그 작성(`write`) → 화풍 붙이기(`compose`: `preset21` | `oil` | `none`) → `generate`.
- 방식 4가지(AI가 고르거나 사용자가 지정):
  - `img2img` — 원본 바탕 고치기, `nai-diffusion-5-full`
  - `character` — 캐릭터 참조(같은 인물 새 장면), `director_reference_*`, `nai-diffusion-4-5-full`
  - `vibe` — 그림체·분위기만(encode-vibe), V4.5
  - `new` — 글로만 새로
- 캐릭터/바이브 실패 → img2img로 자동 재시도. 결과: 💾 저장 · 🔁 다시(seed) · 🎨 또 변형 · 프롬프트 직접 수정.
- 키: `localStorage key_novelai`. 응답은 zip → `unzipFirst`.

---

## 9. 알려진 버그·빈틈 (2026-12 기준)

- X 공식 검색 없음(`X_BEARER` 미설정) → Grok/AI 웹검색 품질에 의존.
- Brave Search / SerpApi 키가 금고에 없음 → 범용 검색 엔진 미연결. (Google CSE·Bing API는 사망/종료 예정, Pinterest·Reddit 공식 키는 사실상 불가.)
- 중계 토큰이 금고 OpenRouter 키에 묶여 있음 → 금고 안 열면 `/fetch` 계열 전부 실패.
- 수집기: `blob:` 영상(X 등)은 주소를 못 뽑아 포스터 + 원문 링크만. (원본 주소 `full`·조각 전송은 v2.3.0에서 해결, 핫링크 원본 저장은 `fetchImg`로 해결)
- 저장: CORS 막힌 원본은 새 탭으로만 열림.
- Pixiv는 로그인 없으면 결과 빈약.
- 세션 샌드박스에서는 외부 API가 막혀 실제 검색 테스트 불가 → 목(mock) 테스트로 검증해 왔음.

---

## 10. 실행·테스트

```bash
# 앱: 정적 서버면 아무거나
python3 -m http.server 8080        # → http://localhost:8080  (수집기 bridge도 localhost에서 동작)
# 중계 로컬
node relay/dev_server.mjs          # → http://localhost:8787 (앱 설정에서 중계 주소를 바꿔서 테스트)
# 문법 검사
for f in assets/*.js extension/*.js relay/*.js; do node --check "$f" || echo "FAIL $f"; done
```
- 이전 작업자는 `puppeteer-core` + 가짜 응답(mock)으로 화면을 돌려 검증했다(`proof/`, `node_modules/`는 `.gitignore`). 실제 키로 테스트하지 마라 — 돈이 나간다(`SPEND` 한도 있음).
- 배포 확인: push 후 https://schockwave720.github.io/tastefinder/ 강력 새로고침, 콘솔 오류 확인.

## 11. 작업 방식 요령
- 커밋 메시지는 `vNN: 한 줄 요약` 형식(예: `v12: …`). 마지막 = v12(`33b71c7`).
- 기능 하나 = 커밋 하나. 큰 UI 변경 전엔 사용자에게 먼저 보여 줘라.
- 사용자는 한국어, 짧고 직설적인 말투를 선호한다. 결과부터 말하라.
