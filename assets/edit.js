// 🎨 그림 변형 엔진들 — NAI 말고 말로 고치는 이미지 모델(나노바나나·GPT·Grok·Muse·OpenRouter 기타).
// 모두 브라우저에서 내 키로 바로 부른다. 키는 getKey()로만 꺼내고 저장소엔 없다.
// 공통 모양: run({ engine, model, prompt, blob, aspect }) → { blob, model, engine }
// 각 회사의 콘텐츠 정책은 그 회사가 판단한다. 거절되면 거절됐다고 그대로 알려 준다(우회하지 않음).
const EDIT = (() => {
  const toDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  const b64ToBlob = (b64, type = 'image/png') => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], { type }); };
  // 보낼 원본: 긴 변 1536px JPEG (요청이 너무 커지지 않게)
  async function prep(blob, max = 1536) { const b = await createImageBitmap(blob), s = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * s); c.height = Math.round(b.height * s);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); return new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)); }
  const POLICY = /content[_ ]?policy|safety|moderation|blocked|prohibited|SAFETY|IMAGE_SAFETY|PROHIBITED|refus/i;
  const why = (who, status, text) => { const t = String(text || '').slice(0, 220); if (POLICY.test(t)) return new Error(`${who}: 거절당했어 (그 회사 콘텐츠 정책) — 지시를 순하게 바꾸거나 🎨 NAI로 해 봐`); if (status === 401 || status === 403) return new Error(`${who} 키가 안 맞거나 권한이 없어 (${status})`); if (status === 429) return new Error(`${who}: 너무 자주 불렀대 — 잠깐 쉬었다가 (429)`); if (status === 402) return new Error(`${who}: 잔액이 없대 (402)`); return new Error(`${who} ${status || ''} ${t}`.trim()); };
  async function asBlob(d, who) { // 응답의 b64_json 또는 url → Blob
    if (d && d.b64_json) return b64ToBlob(d.b64_json, d.media_type || d.mime_type || 'image/png');
    if (d && d.url) { for (const u of [d.url, typeof proxied === 'function' ? proxied(d.url, true) : '']) { if (!u) continue; try { const r = await fetch(u, { credentials: 'omit' }); if (r.ok) { const b = await r.blob(); if (/^image\//.test(b.type)) return b; } } catch (e) { } } throw new Error(`${who}: 결과 그림 주소를 못 받았어`); }
    throw new Error(`${who}: 결과에 그림이 없어`);
  }

  // ---- 엔진 목록: id → { label, key(키 이름), models, def } ----
  const ENGINES = {
    nai: { label: '🎨 NovelAI (태그·성인 OK)', key: 'novelai' },
    banana: { label: '🍌 나노바나나 (Gemini)', key: 'gemini', models: [['gemini-3.1-flash-image', '나노바나나 2 (빠름·추천)'], ['gemini-3-pro-image', '나노바나나 Pro (고급)'], ['gemini-nano-banana-2.1', '나노바나나 2.1'], ['gemini-3.1-flash-lite-image', '나노바나나 2 Lite (제일 쌈)'], ['gemini-2.5-flash-image', '나노바나나 1 (옛날)']], or: /google\/gemini.*image/ },
    gpt: { label: '🤖 GPT 이미지 (OpenAI)', key: 'openai', models: [['gpt-image-2.5-sunburst', 'GPT Image 2.5 Sunburst (정밀·추천)'], ['gpt-image-2.5-flare', 'GPT Image 2.5 Flare'], ['gpt-image-2.6-sunburst', 'GPT Image 2.6 Sunburst'], ['gpt-image-2.6-flare', 'GPT Image 2.6 Flare'], ['gpt-image-2', 'GPT Image 2']], or: /openai\/gpt.*image/ },
    grok: { label: '⚡ Grok Imagine (xAI)', key: 'xai', models: [['grok-imagine-image-2.0', 'Grok Imagine 2.0 (추천)'], ['grok-imagine-image', 'Grok Imagine']], or: /x-?ai\/grok.*imag/ },
    muse: { label: '🌀 Muse Image (Meta)', key: 'meta', models: [['muse-image-2.0', 'Muse Image 2 (추천)'], ['muse-image-1.0', 'Muse Image 1 (웹검색 참고)']], or: /meta\/muse.*image/ },
    other: { label: '➕ 다른 이미지 모델 (OpenRouter)', key: 'openrouter', models: [] }
  };
  const COST = { banana: 0.04, gpt: 0.08, grok: 0.05, muse: 0.01, other: 0.06 }; // 대략치(세션 한도 계산용)

  // ---- OpenRouter: 그림 고치는 모델 목록(24시간 기억) ----
  let OR_LIST = null;
  async function orModels() {
    if (OR_LIST) return OR_LIST;
    try { const c = JSON.parse(localStorage.getItem('tf_or_img') || 'null'); if (c && Date.now() - c.t < 864e5 && c.list.length) return (OR_LIST = c.list); } catch (e) { }
    let list = [];
    try { const j = await (await fetch('https://openrouter.ai/api/v1/models?output_modalities=image')).json();
      list = (j.data || []).filter(m => { const a = m.architecture || {}; return (a.output_modalities || []).includes('image') && (a.input_modalities || ['image']).includes('image'); }).map(m => [m.id, m.name || m.id]); } catch (e) { }
    if (!list.length) list = [['google/gemini-2.5-flash-image', 'Google: Nano Banana'], ['openai/gpt-image-2', 'OpenAI: GPT Image 2'], ['meta/muse-image', 'Meta: Muse Image'], ['bytedance-seed/seedream-4.5', 'ByteDance: Seedream 4.5'], ['black-forest-labs/flux.2-pro', 'FLUX.2 Pro']];
    try { localStorage.setItem('tf_or_img', JSON.stringify({ t: Date.now(), list })); } catch (e) { }
    return (OR_LIST = list);
  }
  async function viaOpenRouter(model, prompt, img, aspect) {
    const key = getKey('openrouter'); if (!key) throw new Error('OpenRouter 키가 없어');
    const body = { model, prompt, n: 1, input_references: [{ type: 'image_url', image_url: { url: img } }] }; if (aspect) body.aspect_ratio = aspect;
    const r = await fetch('https://openrouter.ai/api/v1/images', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'X-Title': 'tastefinder' }, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw why('OpenRouter(' + model + ')', r.status, t);
    const j = JSON.parse(t); if (j.usage && j.usage.cost && typeof SPEND !== 'undefined') SPEND.add('openrouter', +j.usage.cost);
    return asBlob((j.data || [])[0], 'OpenRouter');
  }
  // 직접 키가 없으면 OpenRouter의 같은 회사 모델로 대신
  async function orFallback(eng, prompt, img, aspect) { const L = await orModels(), m = L.find(([id]) => ENGINES[eng].or && ENGINES[eng].or.test(id)); if (!m) throw new Error(`${ENGINES[eng].label}: 직접 키도 없고 OpenRouter에도 그 모델이 안 보여`); return { blob: await viaOpenRouter(m[0], prompt, img, aspect), model: m[0] + ' (OpenRouter)' }; }

  // ---- 회사별 직접 호출 ----
  async function banana(model, prompt, blob, img) {
    let last;
    for (const k of [getKey('gemini'), getKey('gemini2')].filter(Boolean)) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: blob.type || 'image/jpeg', data: img.split(',')[1] } }] }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } }) });
      const t = await r.text(); if (!r.ok) { last = why('나노바나나', r.status, t); if (r.status === 429 || r.status === 403) continue; throw last; }
      const j = JSON.parse(t), c = (j.candidates || [])[0] || {}, parts = (c.content || {}).parts || [], p = parts.find(x => x.inlineData || x.inline_data);
      if (!p) { const said = parts.map(x => x.text).filter(Boolean).join(' '); throw why('나노바나나', 0, (j.promptFeedback && j.promptFeedback.blockReason) || c.finishReason + ' ' + said); }
      const d = p.inlineData || p.inline_data; return b64ToBlob(d.data, d.mimeType || d.mime_type || 'image/png');
    }
    throw last || new Error('Gemini 키가 없어');
  }
  async function gpt(model, prompt, blob) {
    const f = new FormData(); f.append('model', model); f.append('prompt', prompt); f.append('image[]', blob, 'source.jpg'); f.append('n', '1');
    const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: 'Bearer ' + getKey('openai') }, body: f });
    const t = await r.text(); if (!r.ok) throw why('GPT 이미지', r.status, t); return asBlob((JSON.parse(t).data || [])[0], 'GPT 이미지');
  }
  async function grok(model, prompt, blob, img) {
    const body = JSON.stringify({ model, prompt, image: { url: img, type: 'image_url' }, response_format: 'b64_json' }); let last;
    for (const host of ['https://api.x.ai', 'https://api.grok.com']) { // 문서 주소가 grok.com으로 옮겨 가는 중이라 둘 다
      let r; try { r = await fetch(host + '/v1/images/edits', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getKey('xai') }, body }); } catch (e) { last = e; continue; }
      const t = await r.text(); if (r.ok) { const j = JSON.parse(t); return asBlob((j.data || [j])[0], 'Grok'); } last = why('Grok', r.status, t); if (r.status !== 404) throw last;
    }
    throw last;
  }
  async function muse(model, prompt, blob, img) { // Meta Model API (OpenAI 모양). images 항목 모양이 문서마다 달라서 두 가지로 시도
    const go = images => fetch('https://api.meta.ai/v1/images/edits', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getKey('meta') }, body: JSON.stringify({ model, prompt, images, response_format: 'b64_json', output_format: 'png' }) });
    let r = await go([{ image_url: img }]), t = await r.text();
    if (r.status === 400 && !POLICY.test(t)) { r = await go([{ type: 'image_url', image_url: { url: img } }]); t = await r.text(); }
    if (!r.ok) throw why('Muse', r.status, t); return asBlob((JSON.parse(t).data || [])[0], 'Muse');
  }
  const DIRECT = { banana, gpt, grok, muse };

  async function run({ engine, model, prompt, blob, aspect }) {
    const E = ENGINES[engine]; if (!E || engine === 'nai') throw new Error('엔진을 골라 줘');
    if (!blob) throw new Error('원본 그림이 없어 — 📁 원본 직접 올리기로 넣어 줘');
    const small = await prep(blob), img = await toDataURL(small);
    if (typeof SPEND !== 'undefined') SPEND.check(COST[engine] || 0.05, E.label);
    let out;
    if (engine === 'other') out = { blob: await viaOpenRouter(model, prompt, img, aspect), model: model + ' (OpenRouter)' };
    else if (getKey(E.key)) {
      try { out = { blob: await DIRECT[engine](model || E.models[0][0], prompt, small, img), model: model || E.models[0][0] }; if (typeof SPEND !== 'undefined') SPEND.add(engine, COST[engine] || 0); }
      catch (e) { if (POLICY.test(e.message) || !getKey('openrouter') || !/TypeError|Failed to fetch|NetworkError|CORS/i.test(String(e.name) + e.message)) throw e; out = await orFallback(engine, prompt, img, aspect); } // 브라우저 직통이 막히면(CORS) OpenRouter로
    } else if (getKey('openrouter')) out = await orFallback(engine, prompt, img, aspect);
    else throw new Error(`${E.label}: ① 에 ${E.key === 'meta' ? 'Meta(Muse)' : E.key} 키나 OpenRouter 키를 넣어 줘`);
    return { ...out, engine };
  }
  const ready = id => id === 'other' ? !!getKey('openrouter') : !!(getKey(ENGINES[id].key) || (id !== 'nai' && getKey('openrouter')));
  return { ENGINES, run, orModels, ready };
})();
