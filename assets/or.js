// OpenRouter helper — 브라우저에서 직접 호출. 키는 이 기기의 localStorage에만 저장됨 (저장소에는 절대 없음).
const OR = {
  API: 'https://openrouter.ai/api/v1',
  prices: null,
  key() { return typeof getKey === 'function' ? getKey('openrouter') : (localStorage.getItem('or_key') || '').trim(); },
  async loadPrices() {
    if (this.prices) return this.prices;
    try {
      const j = await (await fetch(this.API + '/models')).json();
      this.prices = {};
      for (const m of j.data || []) this.prices[m.id] = { in: +m.pricing.prompt || 0, out: +m.pricing.completion || 0 };
    } catch (e) { this.prices = {}; }
    return this.prices;
  },
  async estimate(model, inChars, outTokens) {
    const p = (await this.loadPrices())[model] || { in: 0, out: 0 };
    const inTok = Math.ceil(inChars / 2.5);
    return { inTok, outTok: outTokens, usd: inTok * p.in + outTokens * p.out, known: !!(this.prices[model]) };
  },
  parseJSON(text) {
    if (!text) throw new Error('빈 응답');
    let t = text.replace(/```(?:json)?/gi, '').trim();
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) t = t.slice(a, b + 1);
    return JSON.parse(t);
  },
  // models: [주 모델, 무료 대체 모델]. 실패하면 다음 모델로.
  async chat({ models, messages, json = true, max_tokens = 4000, title = 'GrokBot App' }) {
    const key = typeof needKey === 'function' ? needKey('openrouter', 'OpenRouter') : this.key();
    if (!key) throw new Error('⚙️ 설정에서 OpenRouter 키를 먼저 넣어 줘');
    if (typeof SPEND !== 'undefined') SPEND.check(0.002, 'OpenRouter 글');
    let lastErr;
    for (const [i, model] of models.filter(Boolean).entries()) {
      try {
        const body = { model, messages, max_tokens, temperature: 0.3, usage: { include: true } };
        if (json && i === 0) body.response_format = { type: 'json_object' };
        const r = await fetch(this.API + '/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'HTTP-Referer': location.origin, 'X-Title': title },
          body: JSON.stringify(body)
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(model + ': ' + ((j.error && (j.error.message || j.error.code)) || ('HTTP ' + r.status)));
        const text = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        const out = { text, model, usage: j.usage || {} };
        if (json) out.data = this.parseJSON(text);
        return out;
      } catch (e) { lastErr = e; console.warn(e); if (/Insufficient credits|HTTP 402|\b402\b/.test(String(e.message || e))) break; }
    }
    throw lastErr;
  },
  costText(u) {
    if (!u) return '';
    const c = (u.cost != null) ? '$' + (+u.cost).toFixed(5) : '비용 정보 없음';
    return `토큰 입력 ${u.prompt_tokens || 0} · 출력 ${u.completion_tokens || 0} · ${c}`;
  },
  addSpend(u) {
    if (typeof SPEND !== 'undefined') { SPEND.add('OpenRouter', +(u && u.cost) || 0); return +localStorage.getItem('or_spend') || 0; }
    const v = (+localStorage.getItem('or_spend') || 0) + (+(u && u.cost) || 0);
    localStorage.setItem('or_spend', v.toFixed(6)); return v;
  }
};
