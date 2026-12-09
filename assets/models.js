// 🤖 AI 검수 모델 — OpenRouter /api/v1/models (24시간 캐시 · 🔄 새로고침)에서 "저렴하고 최신인 괜찮은 모델"을 자동으로 고른다.
// 규칙: ① 품질 계열만(Gemini·Claude Sonnet·GPT·Grok·DeepSeek·Qwen·Mistral·GLM·Kimi) ② 무료/배치/아주 작은 모델(nano·-mini·lite·haiku)·미리보기·이미지 생성·가드 제외
// ③ 문맥 ≥ 64k ④ 값 상한: 입력 ≤ $1/M, 출력 ≤ $1/M (설정에서 바꿈) ⑤ 썸네일을 보고 채점하면 이미지 입력 가능한 것만 ⑥ 남은 것 중 출시일(created)이 가장 최신.
const MODELS = {
  CACHE: 'tf_or_auto_v1', TTL: 24 * 3600 * 1000,
  FAM: [/^google\/gemini-/, /^anthropic\/claude-sonnet/, /^openai\/gpt-/, /^x-ai\/grok-/, /^deepseek\//, /^qwen\//, /^mistralai\//, /^z-ai\/glm/, /^moonshotai\/kimi/],
  BAD: /(:free|:batch|:tee|:online|:extended|-cyber|-legal|omni|image|audio|tts|embed|guard|preview|-exp\b|search|research|codex|coder|nano|-mini|lite|haiku|-\d+b-a\d+b|-\d+b\b|vl-|-distill|realtime|transcribe)/i,
  state: null,
  caps() { const n = k => { const v = +localStorage.getItem(k); return v > 0 ? v : 1; }; return { inMax: n('tf_cap_in'), outMax: n('tf_cap_out') }; },
  vision() { const v = document.getElementById('vision'); return v ? v.checked : true; },
  ok(m, vision) {
    const c = this.caps(), a = m.architecture || {}, pr = m.pricing || {}, inp = a.input_modalities || [], out = a.output_modalities || [];
    if (!this.FAM.some(r => r.test(m.id)) || this.BAD.test(m.id)) return false;
    if (!out.includes('text') || out.includes('image')) return false;
    if ((m.context_length || 0) < 64000) return false;
    const pi = +pr.prompt * 1e6, po = +pr.completion * 1e6;
    if (!(pi > 0) || !(po > 0) || pi > c.inMax || po > c.outMax) return false;
    if (vision && !inp.includes('image')) return false;
    return true;
  },
  brief(m) { return m ? { id: m.id, created: new Date((m.created || 0) * 1000).toISOString().slice(0, 10), in: +(+m.pricing.prompt * 1e6).toFixed(3), out: +(+m.pricing.completion * 1e6).toFixed(3) } : null; },
  async load(force) {
    const key = JSON.stringify({ c: this.caps(), v: this.vision() });
    if (!force) { try { const c = JSON.parse(localStorage.getItem(this.CACHE) || 'null'); if (c && Date.now() - c.at < this.TTL && c.key === key) { this.state = c; return c; } } catch (e) { } }
    const j = await (await fetch('https://openrouter.ai/api/v1/models')).json(), list = j.data || [], vis = this.vision();
    const ranked = list.filter(m => this.ok(m, vis)).sort((a, b) => (b.created || 0) - (a.created || 0));
    const manualList = list.filter(m => (m.architecture?.output_modalities || []).includes('text') && !(m.architecture?.output_modalities || []).includes('image') && !/:batch/.test(m.id) && this.FAM.some(r => r.test(m.id))).sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 60);
    this.state = { at: Date.now(), key, pick: this.brief(ranked[0]), alt: ranked.slice(1, 4).map(m => m.id), manual: manualList.map(m => this.brief(m)), total: list.length, vision: vis };
    localStorage.setItem(this.CACHE, JSON.stringify(this.state)); return this.state;
  },
  manual() { return (localStorage.getItem('tf_ai_sel') || 'auto').trim() || 'auto'; },
  // OpenRouter에서 시도할 모델 순서
  orChain() {
    const s = this.state || {}, m = this.manual();
    const first = m.startsWith('or:') ? [m.slice(3)] : [];
    return [...new Set([...first, s.pick && s.pick.id, ...(s.alt || []), 'google/gemini-2.5-flash'].filter(Boolean))];
  },
  label() {
    const s = this.state; if (!s) return '자동 모델 아직 못 고름 (🔄 눌러 줘)';
    const f = x => x ? x.id + ' (' + x.created + ', $' + x.in + '/$' + x.out + ' per M)' : '조건에 맞는 모델 없음';
    const m = this.manual();
    return (m !== 'auto' ? '🔒 수동: ' + m + ' · ' : '') + '자동 선택: ' + f(s.pick) + (s.vision ? ' · 썸네일 보기 가능' : '') + ' · ' + new Date(s.at).toLocaleString('ko-KR');
  }
};
