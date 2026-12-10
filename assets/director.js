// 🤖 AI 검수 호출 + 대체 — videomaker v4(director.js)와 같은 방식. OpenRouter가 402(크레딧 없음)나 다른 오류로 실패하면
// 금고에 있는 다른 글·그림 모델 키로 차례로 시도: Gemini → Grok(xAI) → DeepSeek → 그 밖(Claude·Groq·Cerebras·Mercury·Meta).
const DIR = {
  OA: {
    xai: { label: 'xAI Grok', key: 'xai', base: 'https://api.x.ai/v1', vision: true, pick: ids => ids.filter(i => /^grok-\d/.test(i) && !/(imagine|multi-agent|non-reasoning|image|video)/.test(i)) },
    deepseek: { label: 'DeepSeek', key: 'deepseek', base: 'https://api.deepseek.com/v1', pick: ids => ids },
    groq: { label: 'Groq', key: 'groq', base: 'https://api.groq.com/openai/v1', pick: ids => ids.filter(i => /(gpt-oss-120b|qwen|llama-3\.3|kimi)/.test(i) && !/(guard|safeguard)/.test(i)) },
    cerebras: { label: 'Cerebras', key: 'cerebras', base: 'https://api.cerebras.ai/v1', pick: ids => ids },
    inception: { label: 'Mercury', key: 'inception', base: 'https://api.inceptionlabs.ai/v1', pick: ids => ids.filter(i => /^mercury-\d/.test(i)) },
    openai: { label: 'OpenAI', key: 'openai', base: 'https://api.openai.com/v1', vision: true, pick: ids => ids.filter(i => /^gpt-\d/.test(i) && !/(audio|realtime|image|search|transcribe|tts|codex|nano|instruct|pro|chat-latest|oss)/.test(i)) },
    moonshot: { label: 'Kimi', key: 'moonshot', base: 'https://api.moonshot.ai/v1', pick: ids => ids.filter(i => /kimi/.test(i) && !/vision/.test(i)) },
    meta: { label: 'Meta Muse', key: 'meta', base: 'https://api.meta.ai/v1', noJson: true, pick: ids => ids.filter(i => /^muse-(spark|ember)-[\d.]+$/.test(i)) }
  },
  lists: null, used: [],
  ver(id) { return (String(id).match(/\d+(?:\.\d+)?/g) || []).map(Number); },
  byVer(a, b) { const x = this.ver(a), y = this.ver(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return a < b ? -1 : 1; },
  async listModels(force) {
    const keys = ['gemini', 'anthropic', ...Object.values(this.OA).map(p => p.key)].filter(k => getKey(k)), sig = keys.join(',');
    if (!force) { try { const c = JSON.parse(localStorage.getItem('tf_dir_models') || 'null'); if (c && c.sig === sig && Date.now() - c.at < 24 * 3600 * 1000) return (this.lists = c.lists); } catch (e) { } }
    const lists = {}, get = async (url, h) => { const r = await fetch(url, { headers: h }); if (!r.ok) throw new Error(r.status); return r.json(); };
    await Promise.all(keys.map(async k => {
      try {
        if (k === 'gemini') { const j = await get('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { 'x-goog-api-key': getKey('gemini') });
          const ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', '')).filter(i => /^gemini-\d/.test(i) && !/(image|tts|live|audio|embed|robotics|computer|native|nano|omni|transcribe|customtools|preview)/.test(i)).sort((a, b) => this.byVer(a, b));
          lists.gemini = ['gemini-flash-latest', 'gemini-pro-latest', ...ids.slice(0, 3)]; }
        else if (k === 'anthropic') { const j = await get('https://api.anthropic.com/v1/models', { 'x-api-key': getKey('anthropic'), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }); lists.anthropic = (j.data || []).map(m => m.id).filter(i => !/haiku/.test(i)).slice(0, 3); }
        else { const p = Object.entries(this.OA).find(([, v]) => v.key === k); const j = await get(p[1].base + '/models', { Authorization: 'Bearer ' + getKey(k) }); lists[p[0]] = p[1].pick((j.data || []).map(m => m.id)).sort((a, b) => this.byVer(a, b)).slice(0, 3); }
      } catch (e) { console.warn('모델 목록 실패', k, e.message || e); }
    }));
    localStorage.setItem('tf_dir_models', JSON.stringify({ at: Date.now(), sig, lists })); return (this.lists = lists);
  },
  options() {
    const s = MODELS.state, g = [], f = x => x ? x.id + ' (' + x.created + ' · $' + x.in + '/$' + x.out + ')' : '';
    const or = [['auto', '🤖 자동 (기본) — 저렴·최신' + (s && s.pick ? ' — ' + s.pick.id : '')]];
    if (s && s.pick) or.push(['or:' + s.pick.id, '자동 선택: ' + f(s.pick)]);
    for (const id of (s && s.alt) || []) or.push(['or:' + id, '자동 후보: ' + id]);
    for (const x of (s && s.manual) || []) if (![s.pick && s.pick.id, ...((s && s.alt) || [])].includes(x.id)) or.push(['or:' + x.id, f(x)]);
    g.push({ label: 'OpenRouter', items: or });
    const L = this.lists || {};
    if (getKey('gemini') && L.gemini) g.push({ label: 'Gemini (직접 · 금고)', items: [...new Set(L.gemini)].map(i => ['gemini:' + i, i]) });
    if (getKey('xai') && L.xai) g.push({ label: 'xAI Grok (직접 · 금고)', items: L.xai.map(i => ['oa:xai:' + i, i]) });
    if (getKey('anthropic') && L.anthropic) g.push({ label: 'Claude (직접 · 금고)', items: L.anthropic.map(i => ['anthropic:' + i, i]) });
    const o = []; for (const [n, p] of Object.entries(this.OA)) if (n !== 'xai' && getKey(p.key) && L[n]) for (const i of L[n]) o.push(['oa:' + n + ':' + i, p.label + ' · ' + i]);
    if (o.length) g.push({ label: '그 밖의 글 모델 (금고 키)', items: o });
    return g;
  },
  // 이미지를 data: URL로 (Gemini·Claude는 base64가 필요). 못 받으면 null
  async toData(u) {
    if (/^data:/.test(u)) return u;
    try { const r = await fetch(u); if (!r.ok) return null; const b = await r.blob(); if (!/^image\//.test(b.type) || b.size > 4e6) return null;
      const bmp = await createImageBitmap(b), s = Math.min(1, 512 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.75); }
    catch (e) { return null; }
  },
  async chat(sel, { system, user, images = [], max_tokens = 4000, json = true, content = null }) {
    const [kind, a] = [sel.split(':')[0], sel.split(':')[1]], b = sel.split(':').slice(2).join(':');
    if (kind === 'gemini') {
      const model = sel.slice(7), imgs = (await Promise.all(images.map(u => this.toData(u)))).filter(Boolean);
      let parts;
      if (Array.isArray(content)) { parts = []; for (const x of content) { if (x.type === 'text') parts.push({ text: x.text }); else if (x.type === 'image_url') { const d = await this.toData(x.image_url.url); if (d) parts.push({ inline_data: { mime_type: (d.match(/^data:([^;]+)/) || [])[1] || 'image/jpeg', data: d.split(',')[1] } }); } } }
      else parts = [{ text: user }, ...imgs.map(d => ({ inline_data: { mime_type: (d.match(/^data:([^;]+)/) || [])[1] || 'image/jpeg', data: d.split(',')[1] } }))];
      const body = JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { ...(json ? { responseMimeType: 'application/json' } : {}), maxOutputTokens: Math.max(max_tokens, 8000), temperature: 0.3 } });
      const call = k => fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'POST', headers: { 'x-goog-api-key': k, 'Content-Type': 'application/json' }, body });
      let r = await call(needKey('gemini', 'Gemini')); if ((r.status === 429 || r.status === 403) && getKey('gemini2')) r = await call(getKey('gemini2'));
      const j = await r.json(); if (!r.ok) throw new Error('Gemini ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 160));
      const text = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join(''); return { data: json ? OR.parseJSON(text) : null, text, model: 'gemini/' + model, usage: {}, provider: 'Gemini', imgsSent: imgs.length };
    }
    if (kind === 'anthropic') {
      const model = sel.slice(10), imgs = (await Promise.all(images.map(u => this.toData(u)))).filter(Boolean);
      let content2;
      if (Array.isArray(content)) { content2 = []; for (const x of content) { if (x.type === 'text') content2.push({ type: 'text', text: x.text }); else if (x.type === 'image_url') { const d = await this.toData(x.image_url.url); if (d) content2.push({ type: 'image', source: { type: 'base64', media_type: (d.match(/^data:([^;]+)/) || [])[1] || 'image/jpeg', data: d.split(',')[1] } }); } } }
      else content2 = [...imgs.map(d => ({ type: 'image', source: { type: 'base64', media_type: (d.match(/^data:([^;]+)/) || [])[1] || 'image/jpeg', data: d.split(',')[1] } })), { type: 'text', text: user }];
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': needKey('anthropic', 'Claude'), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'Content-Type': 'application/json' }, body: JSON.stringify({ model, max_tokens, system, messages: [{ role: 'user', content: content2 }] }) });
      const j = await r.json(); if (!r.ok) throw new Error('Claude ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 160));
      const text = (j.content || []).map(c => c.text || '').join(''); return { data: json ? OR.parseJSON(text) : null, text, model: 'claude/' + model, usage: j.usage, provider: 'Claude' };
    }
    if (kind === 'oa') {
      const p = this.OA[a]; if (!p) throw new Error('모르는 공급자 ' + a);
      let imgs = images; if (images.length && p.vision) imgs = (await Promise.all(images.map(u => /^data:/.test(u) ? u : this.toData(u)))).filter(Boolean);
      let content2 = imgs.length && p.vision ? [{ type: 'text', text: user }, ...imgs.map(u => ({ type: 'image_url', image_url: { url: u } }))] : user;
      if (Array.isArray(content) && p.vision) { content2 = []; for (const x of content) { if (x.type === 'text') content2.push(x); else if (x.type === 'image_url') { const d = /^data:/.test(x.image_url.url) ? x.image_url.url : await this.toData(x.image_url.url); if (d) content2.push({ type: 'image_url', image_url: { url: d } }); } } }
      const body = { model: b, messages: [{ role: 'system', content: system }, { role: 'user', content: content2 }], max_tokens: Math.max(max_tokens, 4000), temperature: 0.3 };
      const call = js => fetch(p.base + '/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + needKey(p.key, p.label), 'Content-Type': 'application/json' }, body: JSON.stringify(js ? { ...body, response_format: { type: 'json_object' } } : body) });
      let r = await call(json && !p.noJson); if (r.status === 400 && json && !p.noJson) r = await call(false);
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(p.label + ' ' + r.status + ' ' + JSON.stringify(j.error || j).slice(0, 160));
      const text = ((j.choices || [])[0] || { message: {} }).message.content || ''; return { data: json ? OR.parseJSON(text) : null, text, model: a + '/' + b, usage: j.usage, provider: p.label };
    }
    throw new Error('모르는 모델 ' + sel);
  },
  // OpenRouter 다음 대체 순서: Gemini → Grok → DeepSeek → 그 밖. 그림이 있는데 그림을 못 보는 공급자는 뒤로.
  async fallbackChain(hasImages) {
    await this.listModels(); const L = this.lists || {}, c = [];
    if (getKey('gemini')) for (const m of [...new Set(L.gemini || ['gemini-flash-latest'])].slice(0, 2)) c.push({ sel: 'gemini:' + m, vision: true });
    if (getKey('xai')) for (const m of (L.xai || []).slice(0, 1)) c.push({ sel: 'oa:xai:' + m, vision: true });
    if (getKey('deepseek')) for (const m of (L.deepseek || []).slice(0, 1)) c.push({ sel: 'oa:deepseek:' + m, vision: false });
    if (getKey('anthropic')) for (const m of (L.anthropic || []).slice(0, 1)) c.push({ sel: 'anthropic:' + m, vision: true });
    for (const n of ['groq', 'cerebras', 'inception', 'meta']) if (getKey(this.OA[n].key)) for (const m of (L[n] || []).slice(0, 1)) c.push({ sel: 'oa:' + n + ':' + m, vision: false });
    return hasImages ? [...c.filter(x => x.vision), ...c.filter(x => !x.vision)] : c;
  },
  // 주 호출. sel: 'auto' | 'or:<id>' | 'gemini:<m>' | 'oa:<p>:<m>' | 'anthropic:<m>'
  async review({ system, user, images = [], max_tokens = 4000, content = null }) {
    const sel = MODELS.manual(); const errs = []; this.used = [];
    if (window.VAULT_READY) await window.VAULT_READY;
    const direct = sel !== 'auto' && !sel.startsWith('or:');
    if (!direct && getKey('openrouter')) {
      try { const r = await OR.chat({ models: sel.startsWith('or:') ? [sel.slice(3), ...MODELS.orChain().filter(x => x !== sel.slice(3))] : MODELS.orChain(), json: true, max_tokens, title: 'TasteFinder', messages: [{ role: 'system', content: system }, { role: 'user', content: content || (images.length ? [{ type: 'text', text: user }, ...images.map(u => ({ type: 'image_url', image_url: { url: u } }))] : user) }] });
        this.used.push('OpenRouter ' + r.model); return { ...r, provider: 'OpenRouter' }; }
      catch (e) { errs.push('OpenRouter: ' + String(e.message || e).slice(0, 120)); }
    } else if (!direct) errs.push('OpenRouter: 키 없음');
    const chain = direct ? [{ sel }] : await this.fallbackChain(images.length > 0);
    for (const c of chain) {
      try { const r = await this.chat(c.sel, { system, user, images: c.vision === false ? [] : images, max_tokens, json: true, content: c.vision === false ? null : content });
        if (r.data) { this.used.push((r.provider || c.sel) + ' ' + r.model + (errs.length ? ' (OpenRouter 실패 → 대체)' : '')); return { ...r, fellBack: errs.length > 0, errs }; }
        errs.push(c.sel + ': 빈 답'); }
      catch (e) { errs.push(c.sel + ': ' + String(e.message || e).slice(0, 120)); }
    }
    throw new Error('AI 검수 실패 — ' + errs.join(' / '));
  }
};
