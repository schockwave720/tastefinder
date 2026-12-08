// 세션 지출 한도 — 이 탭(세션)에서 쓴 돈을 공급자별로 적고, 한도를 넘는 유료 호출은 막는다.
const SPEND = {
  cap() { return Math.max(0, +localStorage.getItem('spend_cap') || 1); },
  data() { try { return JSON.parse(sessionStorage.getItem('spend_sess') || '{}'); } catch (e) { return {}; } },
  total() { return Object.values(this.data()).reduce((a, b) => a + b, 0); },
  check(usd, what) {
    if (usd > 0 && this.total() + usd > this.cap() + 1e-9) throw new Error(`💸 세션 한도 $${this.cap().toFixed(2)} 초과 — ${what || ''} (예상 $${usd.toFixed(3)}, 이미 $${this.total().toFixed(3)}). ⚙️ 설정에서 한도를 올리면 계속돼`);
  },
  add(provider, usd) {
    const d = this.data(); d[provider] = (d[provider] || 0) + (+usd || 0); sessionStorage.setItem('spend_sess', JSON.stringify(d));
    localStorage.setItem('or_spend', ((+localStorage.getItem('or_spend') || 0) + (+usd || 0)).toFixed(6));
    if (window.onSpendChange) window.onSpendChange(); return this.total();
  },
  text() { const d = this.data(), parts = Object.entries(d).filter(([, v]) => v > 0).map(([k, v]) => `${k} $${v.toFixed(4)}`); return `이번 세션 $${this.total().toFixed(4)} / 한도 $${this.cap().toFixed(2)}` + (parts.length ? ' · ' + parts.join(' · ') : ''); }
};
