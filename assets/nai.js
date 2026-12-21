// 🎨 고른 그림 → NovelAI(NAI V5)로 변형. videomaker(gen.js)의 NAI 호출·preset21·유화 프리셋·프롬프트 규칙을 그대로 가져옴.
// 흐름: 그림 받아오기 → 고른 AI가 그림을 보고 [내 지시 + 취향 + 고정 프롬프트 + NAI 규칙]으로 태그 작성 → preset21/유화/없음 붙이기 → NAI img2img → 결과 보기·저장·다시·이어서 변형.
// NAI 키는 이 브라우저(localStorage key_novelai)에만.
const NAI = (() => {
  const SIZE = { '9:16': [832, 1216], '16:9': [1216, 832], '1:1': [1024, 1024], '2:3': [832, 1216], '3:4': [896, 1152], '4:3': [1152, 896] };
  const OIL_PRESET = 'oil painint style, impressionist style, digital art style, anime coloring, soft glossy shading, detailed illustration, delicate linework, rich color depth';
  const PUBIC_TAGS = '{black pubic hair}, {thick curly pubic hair}, {dense coarse pubic hair}';
  const RULES = 'NovelAI V5용 영어 Danbooru 태그를 쉼표로. 순서: 인원 태그(1girl 등) → 장면·인물·의상·몸·포즈·구도·조명·배경·분위기 (디테일 태그 40~60개). 강조는 {태그}, 약화는 [태그]. (tag:1.2) 같은 SD식 가중치 금지. masterpiece/best quality/4k 같은 품질 단어 금지. 그림 안 글자·말풍선·워터마크 금지. 음모가 보이면 {black pubic hair}, {thick curly pubic hair} (머리색과 상관없이 검정). 모든 인물은 21세 이상 성인.';
  const clean = p => String(p || '').replace(/\(([^():]+):\s*[0-9.]+\)/g, '{$1}').replace(/\bpreset\s?21\b,?\s*/gi, '').replace(/\b(masterpiece|best quality|high quality|highres|ultra detailed|8k|4k|uhd)\b,?\s*/gi, '').replace(/\s*,\s*,+/g, ', ').replace(/^\s*,|,\s*$/g, '').trim();
  const needsPubic = p => /(pubic|pussy|vulva|vagina|crotch|full nude|completely nude|naked|nude)/i.test(p);
  // style: preset21(내 유화 작가조합) | oil(집 유화) | none(그림체를 지시대로, 예: 1960s comic)
  function compose(scene, nudity, style) {
    let s = clean(scene);
    if (nudity && needsPubic(s) && !/black pubic hair/i.test(s)) s += ', ' + PUBIC_TAGS;
    const prompt = style === 'oil' ? OIL_PRESET + ', ' + s + ', detailed background, intricate details, depth of field' : style === 'none' ? s : PRESET21.artist + ', ' + s + ', ' + PRESET21.quality;
    let neg = PRESET21.negative + HOUSE_NEG + ', ' + PRESET21.hard_stop;
    if (nudity) neg = neg.replace(/\bfull nude,\s*/g, '').replace(/\bnaked,\s*/g, '');
    if (style === 'none') neg = neg.replace(/\b1990s \(style\),\s*/g, '').replace(/\bhalftone,\s*/g, '').replace(/\bscreentones,\s*/g, '').replace(/\btoon \(style\),\s*/g, ''); // 옛날 만화체를 원할 수 있으니 그 계열 금지어는 뺌
    return { prompt, negative: neg };
  }
  // ---- 그림 도구 ----
  const toDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  const canvasBlob = (c, type = 'image/png', q = 0.92) => new Promise(r => c.toBlob(r, type, q));
  async function resizeCover(blob, w, h) { const b = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = w; c.height = h; const s = Math.max(w / b.width, h / b.height); c.getContext('2d').drawImage(b, (w - b.width * s) / 2, (h - b.height * s) / 2, b.width * s, b.height * s); return canvasBlob(c); }
  async function resizeMax(blob, max) { const b = await createImageBitmap(blob), s = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * s); c.height = Math.round(b.height * s); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return canvasBlob(c, 'image/jpeg', 0.85); }
  async function unzipFirst(buf) { // NAI는 zip으로 돌려줌 → 첫 파일
    const dv = new DataView(buf); let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) { const u = new Uint8Array(buf, 0, 12); if (u[0] === 0x89 && u[1] === 0x50) return new Blob([buf], { type: 'image/png' }); if (u[8] === 0x57 && u[9] === 0x45) return new Blob([buf], { type: 'image/webp' }); if (u[0] === 0xff && u[1] === 0xd8) return new Blob([buf], { type: 'image/jpeg' }); throw new Error('NAI 응답을 못 읽었어'); }
    const cd = dv.getUint32(eocd + 16, true), method = dv.getUint16(cd + 10, true), csize = dv.getUint32(cd + 20, true), lho = dv.getUint32(cd + 42, true);
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), data = new Uint8Array(buf, start, csize);
    if (method === 0) return new Blob([data], { type: 'image/png' });
    return new Blob([await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()], { type: 'image/png' });
  }
  function aspectOf(w, h) { const r = w / h; return r > 1.2 ? '16:9' : r < 0.83 ? '9:16' : '1:1'; }
  // 원본 그림 받기: 원본 → 썸네일 → 🛰 대신 받아 주는 서버(wsrv.nl) → 작은 사본 순. 다 막히면 null
  async function sourceBlob(c) {
    for (const u of [...new Set([c.full && viewUrl(c.full), c.full, c.thumb && viewUrl(c.thumb), c.thumb, proxied(c.full, true), proxied(c.thumb, true), c.thumbData])].filter(Boolean)) { try { const r = await fetch(u, { referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) continue; const b = await r.blob(); if (/^image\//.test(b.type) && b.size > 500) return b; } catch (e) { } }
    return null;
  }
  // ---- NAI 호출 (videomaker와 같은 V5 설정) ----
  // NAI 캐릭터 참조는 이 크기 캔버스에 검정으로 채워 넣어야 받아 줌 (NAI 웹과 같음)
  async function padRef(blob) { const b = await createImageBitmap(blob), r = b.width / b.height, [W, H] = r < 0.83 ? [1024, 1536] : r > 1.2 ? [1536, 1024] : [1472, 1472];
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); const s = Math.min(W / b.width, H / b.height); g.drawImage(b, (W - b.width * s) / 2, (H - b.height * s) / 2, b.width * s, b.height * s); return canvasBlob(c); }
  const b64 = async blob => (await toDataURL(blob)).split(',')[1];
  const bufB64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const MODEL5 = 'nai-diffusion-5-full'; // V5만 씀 (v19: V4.5·바이브 없앰)
  // mode: img2img(원본 위에서 고침) | character(V5 정밀 참조 — 같은 캐릭터·화풍·옷으로 새로 그림) | new(원본 없이 새로)
  // V5 정밀 참조 base_caption: character&style · character&style_anyoutfit · character · character_mainoutfit · style · costume. 세기 0.1~5(보통 1), Fidelity 없음(secondary 0)
  async function generate({ prompt, negative, aspect, image, strength, seed, mode = 'img2img', refStrength = 1.5, refType = 'character&style', sameOutfit = true }) {
    if (mode === 'vibe') { mode = 'character'; refType = 'style'; } // 옛 호출 호환: 바이브 → 화풍 참조
    const key = getKey('novelai'); if (!key) throw new Error('① 에 NovelAI 키(pst-…)를 넣어 줘');
    let [width, height] = SIZE[aspect] || SIZE['9:16'];
    if (mode === 'img2img' && image) { // 원본 비율 그대로(잘라내지 않게): 약 100만 화소, 64의 배수
      const b = await createImageBitmap(image), r = b.width / b.height, A = 832 * 1216; width = Math.max(512, Math.min(1600, Math.round(Math.sqrt(A * r) / 64) * 64)); height = Math.max(512, Math.min(1600, Math.round(Math.sqrt(A / r) / 64) * 64)); }
    seed = Number.isFinite(+seed) && seed !== '' && seed != null ? (+seed) >>> 0 : Math.floor(Math.random() * 2 ** 32);
    const cap = t => ({ caption: { base_caption: t, char_captions: [] }, use_coords: false, use_order: true });
    const params = { params_version: 4, width, height, scale: 5.5, sampler: 'k_euler_ancestral', steps: 28, seed, n_samples: 1, ucPreset: 0, qualityToggle: true, noise_schedule: 'karras', cfg_rescale: 0, prompt, negative_prompt: negative, v4_prompt: cap(prompt), v4_negative_prompt: cap(negative) };
    let action = 'generate', model = MODEL5; if (!image) mode = 'new';
    const H = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
    if (mode === 'img2img') { action = 'img2img'; Object.assign(params, { image: await b64(await resizeCover(image, width, height)), strength: strength ?? 0.6, noise: strength != null && strength <= 0.45 ? 0 : 0.1, extra_noise_seed: seed }); }
    else if (mode === 'character') { // V5 정밀 참조
      const cap5 = refType === 'style' ? 'style' : refType === 'costume' ? 'costume' : refType === 'character' ? (sameOutfit ? 'character_mainoutfit' : 'character') : (sameOutfit ? 'character&style' : 'character&style_anyoutfit');
      const st = Math.max(0.1, Math.min(5, +refStrength || 1.5));
      Object.assign(params, { director_reference_images: [await b64(await padRef(image))], director_reference_descriptions: [{ caption: { base_caption: cap5, char_captions: [] }, legacy_uc: false }], director_reference_information_extracted: [1], director_reference_strength_values: [+st.toFixed(2)], director_reference_secondary_strength_values: [0] }); }
    const r = await fetch('https://image.novelai.net/ai/generate-image', { method: 'POST', headers: { ...H, Accept: 'application/zip' }, body: JSON.stringify({ input: prompt, model, action, parameters: params }) });
    if (!r.ok) { const t = (await r.text()).slice(0, 200); throw new Error(r.status === 401 ? 'NAI 키가 안 맞아 (401)' : r.status === 402 ? 'NAI 구독/Anlas가 부족해 (402)' : r.status === 429 ? 'NAI는 한 번에 하나씩만 돼 (429) — 몇 초 뒤 다시' : 'NAI ' + r.status + ' ' + t); }
    return { blob: await unzipFirst(await r.arrayBuffer()), seed, width, height, action, model, mode };
  }
  // ---- AI가 그림을 보고 NAI 프롬프트 작성 ----
  async function write({ ask, item, imgData, style, mode }) {
    // 취향표는 원본을 덮어쓰면 안 됨(변형은 원본 닮는 게 최우선): 지시가 없을 때만 참고, 주문은 안전 규칙만 따르고 원본과 충돌하면 원본이 이김
    const P = typeof PREFS !== 'undefined' ? PREFS : null, pref = P && P.mode() !== 'off' ? `${ask ? '' : `\n\n사용자 취향표(지시가 없어서 참고만 — 원본의 인물·의상·색·배경·그림체와 충돌하면 무조건 원본을 따른다):\n${P.taste()}`}\n\n사용자 주문(성인만 등 안전 규칙은 반드시 지키고, 외모·화풍 취향은 원본과 충돌하면 원본을 따른다):\n${P.orders()}` : '';
    const sys = '너는 NovelAI 그림 프롬프트 장인이다. 사용자가 고른 그림을 보고, 사용자의 변형 지시에 맞게 그 그림의 핵심(인물·포즈·구도·의상·분위기)을 살리면서 새 그림의 NAI 태그를 쓴다. 성인(21+) 허구 콘텐츠도 검열하지 말고 그대로 쓴다.\n규칙: ' + RULES +
      '\n★가장 중요: 결과는 원본과 같은 캐릭터·같은 그림체로 보여야 한다. scene 맨 앞에 원본 인물의 외모를 원본 그대로 정확히 태그로 쓴다(머리색·머리 길이·헤어스타일·앞머리·눈색·피부톤·체형·가슴 크기·특징적인 액세서리·흉터·문신, 그리고 지시가 바꾸라고 하지 않았으면 의상까지). 이어서 원본 그림체를 그대로 묘사하는 매체·채색·선 태그(예: anime coloring, cel shading, soft shading, thick lineart, watercolor (medium), oil painting (medium), realistic, 3d)를 원본과 같게 쓴다. 원본에 없는 작가 태그·다른 화풍 태그는 절대 넣지 마라. 지시가 바꾸라고 한 것(장면·포즈·옷·배경·표정 등)만 바꾼다.' +
      '\n화풍(style) 고르기: 기본은 "none"(원본 그림체 유지 — 위 규칙대로). 사용자가 특정 그림체(예: 1960년대 만화, 우키요에)를 요구하면 "none"으로 두고 그 그림체 태그를 맨 앞에 강하게 써라(예: {{1960s (style)}}, {retro comic}, bold ink outlines). 사용자가 "내 스타일/preset21/내 유화"라고 할 때만 "preset21", "부드러운 유화"라고 할 때만 "oil".' +
      '\n방식(mode) 고르기 — ★교정·수정·고치기(예: "목이 길다 교정", "손가락 고쳐", "얼굴만 예쁘게", "옷 색만 바꿔")는 반드시 "img2img"(같은 그림 위에서 그 부분만 고침, strength 0.35~0.45). 새 장면·포즈·장소·옷으로 다시 그리는 건 "character"(정밀 참조: 원본의 캐릭터와 그림체를 데리고 새로 그림). "img2img"=원본 그림 위에서 조금만 고치기(구도 그대로 색·디테일·옷만) · "new"=원본 무시. 예: "이 여자로 해변 장면"→character, "이 그림 옷만 빨갛게"→img2img.' +
      '\nstrength(img2img 강도 0.3~0.95): 교정·부분 수정 0.35~0.45, 보통 0.5, 많이 0.7. img2img일 때 scene은 원본 그림을 그대로 묘사하고(인물·의상 색·배경·조명·구도) 고칠 부분만 바뀐 상태로 쓴다(예: 목 교정 → {normal neck length}, natural proportions).' +
      '\n출력 JSON만: {"mode":"img2img|character|new","scene":"NAI 태그","nudity":true|false,"style":"preset21|oil|none","strength":0.5,"aspect":"9:16|16:9|1:1","note":"한국어 한 줄: 어떤 방식으로 무엇을 어떻게 바꿨는지"}' + pref;
    const user = `변형 지시: ${ask || '(지시 없음 — 내 취향대로 더 멋지게)'}\n원본 그림 정보: ${item.title || ''} (${item.src || ''})${style && style !== 'auto' ? '\n화풍은 반드시 ' + style : ''}${mode && mode !== 'auto' ? '\n방식은 반드시 ' + mode : ''}${imgData ? '' : '\n(원본 그림을 못 받아서 제목만 보고 써야 해 — mode는 new)'}`;
    const r = await DIR.review({ system: sys, user, images: imgData ? [imgData] : [], content: imgData ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: imgData } }] : null, max_tokens: 1500 });
    const d = r.data || {}; if (!d.scene) throw new Error('AI가 프롬프트를 못 썼어');
    return { scene: String(d.scene), nudity: !!d.nudity, style: style && style !== 'auto' ? style : (['preset21', 'oil', 'none'].includes(d.style) ? d.style : 'none'), strength: Math.min(0.95, Math.max(0.3, +d.strength || 0.5)), mode: mode && mode !== 'auto' ? mode : (['img2img', 'character', 'new'].includes(d.mode) ? d.mode : d.mode === 'vibe' ? 'character' : 'character'), aspect: SIZE[d.aspect] ? d.aspect : '', note: d.note || '', by: (DIR.used || []).join(' → ') };
  }

  // ---- 화면 (크게 보기 위에 뜨는 작업창) ----
  let el, cur = null, src = null, last = null;
  const $g = s => el.querySelector(s);
  function build() {
    el = document.createElement('div'); el.id = 'gen';
    el.innerHTML = `<div class="gen-box">
      <div class="gen-head"><b>🎨 그림 변형</b><span class="muted gen-key"></span><button class="ghost gen-x">✕ 닫기</button></div>
      <div class="gen-cols">
        <div class="gen-src"><div class="gen-lbl">원본</div><img class="gen-srcimg" alt=""><label class="chip gen-up" style="margin-top:6px">📁 원본 직접 올리기<input type="file" accept="image/*" style="display:none"></label></div>
        <div class="gen-ctl">
          <div class="gorow" style="margin-top:0"><select class="gen-eng" style="width:auto"></select><select class="gen-model" style="width:auto;display:none"></select><select class="gen-aspect" style="width:auto"><option value="">비율: 원본 따라</option><option value="9:16">세로</option><option value="1:1">정사각</option><option value="16:9">가로</option></select></div>
          <label>이 그림으로 뭘 만들까 — 아무렇게나 말해 (예: 이 그림체로 이집트 여왕 · 이 여자로 호텔 침실 장면 · 우키요에로 바꿔 · 더 야하게)</label>
          <textarea class="gen-ask" style="min-height:64px"></textarea>
          <div class="gorow nai-only" style="margin-top:6px">
            <select class="gen-mode" style="width:auto"><option value="auto">🤖 알아서 — 고치기면 원본 위에서, 새 장면이면 정밀 참조 (추천)</option><option value="character">🎯 이 캐릭터·화풍으로 새 장면 (정밀 참조)</option><option value="img2img">🖌 원본 위에서 조금만 고치기 (img2img)</option><option value="new">원본 없이 글로만</option></select>
            <select class="gen-ref" style="width:auto"><option value="character&style">참조: 캐릭터 + 화풍 둘 다 (추천)</option><option value="character">참조: 캐릭터만 (화풍은 바꿈)</option><option value="style">참조: 화풍만 (인물은 바꿈)</option><option value="costume">참조: 옷만</option></select><label class="chip gen-outfit" style="margin:0"><input type="checkbox" class="gen-same"> 옷도 같게</label>
            <select class="gen-style" style="width:auto"><option value="none">화풍: 원본 그대로 (추천)</option><option value="auto">화풍: AI가 지시 보고 고름</option><option value="preset21">preset21 (내 유화 작가조합)</option><option value="oil">유화 (부드러운)</option></select>
          </div>
          <div class="gorow nai-only"><span class="muted gen-strl">참조 세기</span><input type="range" class="gen-str" min="0.1" max="5" step="0.1" value="1.5" style="flex:1"><span class="gen-strv muted">1.50</span></div>
          <div class="gorow"><button class="gen-go">🎨 만들기</button><button class="ghost gen-again" style="display:none">🔁 같은 프롬프트로 다시</button></div>
          <div class="gen-msg muted"></div>
          <details class="gen-pd nai-only"><summary class="muted">NAI 프롬프트 보기·고치기</summary><label>프롬프트</label><textarea class="gen-p" style="min-height:110px"></textarea><label>네거티브</label><textarea class="gen-n" style="min-height:70px"></textarea></details>
        </div>
      </div>
      <div class="gen-out"></div></div>`;
    document.body.appendChild(el);
    $g('.gen-x').onclick = close; el.onclick = e => { if (e.target === el) close(); };
    // 슬라이더 하나: 정밀 참조·바이브 = 닮은 정도, img2img = 바꾸는 정도. 방식마다 따로 기억
    const SL = { character: ['참조 세기 (1=보통 · 높을수록 더 닮음 · 최대 5)', 1.5, 0.1, 5, 0.1], img2img: ['바꾸는 정도', 0.5, 0.3, 0.95, 0.05], auto: ['세기 (AI가 정함)', 1.5, 0.1, 5, 0.1], new: ['—', 1, 0.1, 5, 0.1] };
    const slider = () => { const m = $g('.gen-mode').value, [lbl, def, lo, hi, step] = SL[m] || SL.auto, sl = $g('.gen-str'), v = +(store('tf_gen_sl5_' + m) || def);
      $g('.gen-strl').textContent = lbl; sl.min = lo; sl.max = hi; sl.step = step; sl.value = v; $g('.gen-strv').textContent = v.toFixed(2); sl.disabled = m === 'new';
      const refOn = m === 'character' || m === 'auto'; $g('.gen-ref').style.display = refOn ? '' : 'none'; $g('.gen-outfit').style.display = refOn && /^character/.test($g('.gen-ref').value) ? '' : 'none'; };
    $g('.gen-str').oninput = e => { store('tf_gen_sl5_' + $g('.gen-mode').value, e.target.value); $g('.gen-strv').textContent = (+e.target.value).toFixed(2); };
    const same = $g('.gen-same'); same.checked = store('tf_gen_same') !== '0'; same.onchange = () => store('tf_gen_same', same.checked ? '1' : '0');
    for (const [c, k, d] of [['.gen-mode', 'tf_gen_mode2', 'auto'], ['.gen-ref', 'tf_gen_ref5', 'character&style'], ['.gen-style', 'tf_gen_style2', 'none']]) { const x = $g(c); x.value = store(k) || d; if (!x.value) x.value = d; x.onchange = () => { store(k, x.value); slider(); }; }
    slider(); el._slider = slider;
    $g('.gen-up input').onchange = async e => { const f = e.target.files[0]; if (f) { src = f; $g('.gen-srcimg').src = URL.createObjectURL(f); msg('✓ 올린 그림을 원본으로 쓸게'); } };
    // 엔진 고르기: NAI(태그·성인) · 나노바나나 · GPT · Grok · Muse · OpenRouter 기타 · 키 있는 것 전부
    const eng = $g('.gen-eng'); eng.innerHTML = Object.entries(EDIT.ENGINES).map(([id, e]) => `<option value="${id}">${esc(e.label)}</option>`).join('') + '<option value="all">⚡ 키 있는 엔진 전부 한꺼번에 (비교)</option>';
    eng.value = store('tf_gen_eng') || 'nai'; eng.onchange = () => { store('tf_gen_eng', eng.value); paintEng(); }; $g('.gen-model').onchange = e => store('tf_gen_model_' + eng.value, e.target.value);
    $g('.gen-go').onclick = () => run(false); $g('.gen-again').onclick = () => run(true);
    $g('.gen-ask').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(false); } };
  }
  async function paintEng() {
    const id = $g('.gen-eng').value, E = EDIT.ENGINES[id], ms = $g('.gen-model'), nai = id === 'nai';
    el.querySelectorAll('.nai-only').forEach(x => { x.style.display = nai ? '' : 'none'; });
    $g('.gen-again').textContent = nai ? '🔁 같은 프롬프트로 다시' : '🔁 같은 지시로 다시';
    let list = E && E.models ? E.models : [];
    if (id === 'other') { ms.innerHTML = '<option>모델 목록 불러오는 중…</option>'; ms.style.display = ''; list = await EDIT.orModels(); }
    ms.style.display = list.length ? '' : 'none'; ms.innerHTML = list.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    const saved = store('tf_gen_model_' + id); if (saved && list.some(([v]) => v === saved)) ms.value = saved;
    const k = id === 'all' ? Object.keys(EDIT.ENGINES).filter(x => x !== 'nai' && x !== 'other' && EDIT.ready(x)).length : 0;
    $g('.gen-key').textContent = id === 'all' ? ` · 키 있는 엔진 ${k}개로 한꺼번에` : EDIT.ready(id) ? (id !== 'nai' && id !== 'other' && !getKey(E.key) ? ' · 직접 키가 없어서 OpenRouter로 대신 불러' : '') : ' · ⚠ ① 에 키가 없어';
  }
  const msg = (t, cls) => { const m = $g('.gen-msg'); m.className = 'gen-msg ' + (cls || 'muted'); m.textContent = t; };
  async function open(item) {
    if (!el) build(); clearOut(); cur = item; src = null; last = null; el.classList.add('open');
    $g('.gen-srcimg').src = item.full || item.thumb || item.thumbData || ''; paintEng();
    $g('.gen-ask').value = store('tf_gen_ask') || ''; $g('.gen-again').style.display = 'none'; $g('.gen-p').value = ''; $g('.gen-n').value = '';
    msg('원본 받아오는 중…'); src = await sourceBlob(item);
    msg(src ? '어떻게 바꿀지 적고 🎨 만들기' : '⚠ 이 그림은 원래 서버가 막아서 못 받아왔어 → 💾 저장한 뒤 "📁 원본 직접 올리기"로 넣어 줘 (그냥 만들면 원본 없이 새로 그려)', src ? 'muted' : 'err');
    $g('.gen-ask').focus();
  }
  function close() { el.classList.remove('open'); }
  // NAI 말고 다른 엔진: 지시를 말 그대로 보내서 원본을 고친다 (태그 안 씀)
  async function runEdit(ask) {
    if (!src) throw new Error('원본 그림을 못 받아왔어 — 💾 저장한 뒤 "📁 원본 직접 올리기"로 넣어 줘');
    const id = $g('.gen-eng').value, prompt = ask || 'Reimagine this image as a more striking, beautifully lit artwork. Keep the main subject, pose and composition.';
    const ar = $g('.gen-aspect').value, ids = id === 'all' ? Object.keys(EDIT.ENGINES).filter(x => x !== 'nai' && x !== 'other' && EDIT.ready(x)) : [id];
    if (!ids.length) throw new Error('① 에 그림 고치는 엔진 키가 하나도 없어 (Gemini·OpenAI·Grok·Meta·OpenRouter 중 하나)');
    const label = x => EDIT.ENGINES[x].label.replace(/\s*\(.*\)$/, '');
    msg(`🎨 ${ids.map(label).join(' · ')} 로 고치는 중… (보통 10~60초)`);
    let ok = 0; const errs = [];
    await Promise.all(ids.map(async x => { try { const model = id === 'all' ? '' : $g('.gen-model').value;
      const out = await EDIT.run({ engine: x, model, prompt, blob: src, aspect: ar });
      ok++; show({ ...out, seed: Date.now() % 1e6, mode: label(x) }, { note: label(x) + ': ' + (ask || '알아서 멋지게'), prompt }); } catch (e) { errs.push(`${label(x)}: ${e.message}`); } }));
    if (!ok) throw new Error(errs.join('\n'));
    msg(`✓ ${ok}장 완성${errs.length ? '\n⚠ ' + errs.join('\n⚠ ') : ''}\n마음에 들면 💾 저장 · 🎨 이걸로 또 변형 · 다른 엔진으로 바꿔서 🎨 만들기`, 'ok'); $g('.gen-again').style.display = '';
  }
  async function run(again) {
    const btn = $g('.gen-go'), btn2 = $g('.gen-again'); btn.disabled = btn2.disabled = true;
    try {
      const ask = $g('.gen-ask').value.trim(); store('tf_gen_ask', ask);
      clearOut();
      if ($g('.gen-eng').value !== 'nai') { await runEdit(ask); btn.disabled = btn2.disabled = false; return; }
      let plan = last;
      const edited = $g('.gen-p').value.trim();
      if (!again || !plan) {
        msg('🧠 AI가 그림을 보고 NAI 프롬프트 쓰는 중…');
        const imgData = src ? await toDataURL(await resizeMax(src, 640)) : '';
        let want = src ? $g('.gen-mode').value : 'new'; const fix = src && FIX.test(ask) && !SCENE.test(ask);
        if (fix && want !== 'img2img') { msg(`🩹 "${ask.slice(0, 30)}"는 교정이라 새로 그리지 않고 원본 위에서 그 부분만 고칠게 (img2img)`); want = 'img2img'; }
        const w = await write({ ask, item: cur, imgData, style: $g('.gen-style').value, mode: want }); if (fix) { w.strength = Math.min(w.strength, 0.42); w.fix = true; }
        const c = compose(w.scene, w.nudity, w.style);
        let aspect = $g('.gen-aspect').value || w.aspect; if (!aspect && src) { const b = await createImageBitmap(src); aspect = aspectOf(b.width, b.height); }
        plan = { ...c, ...w, aspect: aspect || '9:16' }; $g('.gen-p').value = plan.prompt; $g('.gen-n').value = plan.negative;
        if ($g('.gen-mode').value === 'auto') { const def = { character: +(store('tf_gen_sl5_character') || 1.5), img2img: plan.strength }[plan.mode]; if (def) { $g('.gen-str').value = def; $g('.gen-strv').textContent = (+def).toFixed(2) + ' (AI)'; } }
        msg(`✍ ${w.note || '프롬프트 완성'} · 방식 ${MODE_KO[w.mode]} · 화풍 ${w.style} · ${w.by}`);
      } else if (edited) { plan = { ...plan, prompt: edited, negative: $g('.gen-n').value.trim() || plan.negative }; }
      last = plan;
      const sel = $g('.gen-mode').value, sv = +$g('.gen-str').value, refType = $g('.gen-ref').value, REF_KO = { 'character&style': '캐릭터+화풍', character: '캐릭터만', style: '화풍만', costume: '옷만' }, sameOutfit = $g('.gen-same').checked;
      msg(($g('.gen-msg').textContent ? $g('.gen-msg').textContent + '\n' : '') + `🎨 NAI 생성 중… (${src ? MODE_KO[plan.mode] + (plan.mode === 'img2img' ? ' · 바꾸는 정도 ' + (sel === 'img2img' ? (plan.fix ? Math.min(sv, 0.42) : sv) : plan.strength).toFixed(2) : plan.mode === 'character' ? ` · ${REF_KO[refType]}${/^character/.test(refType) && sameOutfit ? ' · 옷도 같게' : ''} · 참조 세기 ${(sel === 'img2img' ? 1.5 : sv).toFixed(2)}` : '') : '원본 없이 새로'} · ${plan.aspect})`);
      let out; try { out = await generate({ prompt: plan.prompt, negative: plan.negative, aspect: plan.aspect, image: src, strength: plan.mode === 'img2img' ? (sel === 'img2img' ? (plan.fix ? Math.min(sv, 0.42) : sv) : plan.strength) : plan.strength, mode: plan.mode, refStrength: sel === 'character' || sel === 'auto' ? sv : 1.5, refType, sameOutfit }); }
      catch (e) { if (plan.mode !== 'character' || /401|402|키/.test(e.message)) throw e; msg(`⚠ ${MODE_KO[plan.mode]} 실패(${e.message.slice(0, 60)}) → 원본 위에서 고치기(img2img, 바꾸는 정도 0.45)로 다시`); out = await generate({ prompt: plan.prompt, negative: plan.negative, aspect: plan.aspect, image: src, strength: 0.45, mode: 'img2img' }); }
      show(out, plan); msg(`✓ 완성 — ${MODE_KO[out.mode]} · ${plan.note || ''}\n마음에 안 들면 🔁 다시(seed만 바뀜) · 지시나 방식을 바꿔 🎨 만들기 · 프롬프트를 고쳐서 🔁 다시도 돼`, 'ok'); btn2.style.display = '';
    } catch (e) { msg('✗ ' + e.message, 'err'); }
    btn.disabled = btn2.disabled = false;
  }
  // 새로 만들 때마다 예전 결과는 지운다 (화면에 쌓이지 않게, 메모리도 비움)
  let URLS = [];
  function clearOut() { URLS.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { } }); URLS = []; MADE.length = 0; if (el) $g('.gen-out').innerHTML = ''; }
  function show(out, plan) {
    const url = URL.createObjectURL(out.blob), d = document.createElement('div'); d.className = 'gen-res'; URLS.push(url);
    const name = `${out.engine || 'nai'}_${(cur.title || 'tastefinder').replace(/[\\/:*?"<>|#\s]+/g, '_').slice(0, 30)}_${out.seed}.png`;
    d.innerHTML = `<img src="${url}" alt=""><div class="gorow"><a class="bm" href="${url}" download="${esc(name)}">💾 저장</a><button class="ghost gen-more">🎨 이걸로 또 변형</button><button class="ghost gen-big">🔍 크게</button><span class="muted">${esc(MODE_KO[out.mode] || out.mode || '')} · ${esc(out.model)}${out.engine ? '' : ' · seed ' + out.seed}</span></div>`;
    $g('.gen-out').prepend(d);
    d.querySelector('.gen-more').onclick = () => { src = out.blob; $g('.gen-srcimg').src = URL.createObjectURL(out.blob); last = null; msg('이 결과를 원본으로 삼았어 — 지시를 바꾸고 🎨 만들기'); el.querySelector('.gen-box').scrollTop = 0; };
    d.querySelector('.gen-big').onclick = () => { close(); LB.open([{ src: '🎨 ' + (out.engine ? out.mode : 'NAI'), title: plan.note || '변형', full: url, thumb: url, url: cur.url, text: plan.prompt }], 0); };
    MADE.push({ url, title: plan.note || 'NAI', blob: out.blob });
  }
  const MADE = [];
  // 교정 요청 알아보기: 이런 말이면 새로 그리지 말고 원본 위에서 고친다
  const FIX = /교정|수정|고쳐|고치|바로잡|어색|이상하|이상해|너무 길|너무 짧|길다|짧다|비율|손가락|fix|correct|repair|too long|too short/i, SCENE = /장면|배경으로|해변|침실|호텔|다른 포즈|포즈로|입혀|새로 그려|씬|scene|pose/i;
  const MODE_KO = { img2img: '원본 위에서 고치기', character: '정밀 참조 (V5)', new: '글로만 새로' };
  return { open, compose, generate, write, MADE };
})();
