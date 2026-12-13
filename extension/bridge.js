// 그림발굴하기 툴 탭 전용 다리: 확장프로그램 ↔ 이 탭. 허용된 출처(schockwave720.github.io, localhost)에서만 동작하고,
// 같은 창(e.source === window) + 같은 출처의 메시지만 받는다. 쿠키·토큰은 여기를 지나가지 않는다.
(() => {
  const OK = /^(https:\/\/schockwave720\.github\.io|http:\/\/(localhost|127\.0\.0\.1))(:\d+)?$/;
  if (!OK.test(location.origin)) return;
  const VER = chrome.runtime.getManifest().version;
  const post = m => window.postMessage({ tf: 'collector', ...m }, location.origin);
  chrome.runtime.onMessage.addListener(msg => { if (msg && msg.cmd === 'push') post({ type: 'push', items: msg.items || [], page: msg.page || '', job: msg.job || '' }); else if (msg && msg.cmd === 'exploreStep') post({ type: 'exploreStep', job: msg.job, step: msg.step, pages: msg.pages, url: msg.url, title: msg.title, n: msg.n, total: msg.total }); });
  let getting = false; // 수집함을 200개씩 나눠 받아서 그때그때 넘김 (한 번에 다 밀면 무거움)
  async function getAll() {
    if (getting) return; getting = true;
    try { let off = 0; do { const r = await chrome.runtime.sendMessage({ cmd: 'getInbox', offset: off, limit: 200 }) || {}; post({ type: 'inbox', items: r.items || [], total: r.total || 0 }); off = r.next || 0; } while (off); }
    catch (err) { } finally { getting = false; }
  }
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data; if (!d || d.tf !== 'app') return;
    try {
      if (d.type === 'ping') post({ type: 'hello', version: VER });
      else if (d.type === 'get') getAll();
      else if (d.type === 'clear') chrome.runtime.sendMessage({ cmd: 'clearInbox' });
      else if (d.type === 'hunt' && /^https:\/\//.test(String(d.url || ''))) chrome.runtime.sendMessage({ cmd: 'hunt', url: String(d.url), seconds: Math.min(60, Math.max(5, +d.seconds || 15)), job: String(d.job || '') }, r => post({ type: 'huntDone', job: d.job, ...(r || {}) }));
      else if (d.type === 'explore' && /^https:\/\//.test(String(d.url || ''))) chrome.runtime.sendMessage({ cmd: 'explore', url: String(d.url), opts: { pages: +d.pages || 10, seconds: +d.seconds || 8, words: Array.isArray(d.words) ? d.words.map(String).slice(0, 30) : [] }, job: String(d.job || '') }, r => post({ type: 'huntDone', job: d.job, ...(r || {}) }));
      else if (d.type === 'fetchImg' && /^https?:\/\//.test(String(d.url || ''))) chrome.runtime.sendMessage({ cmd: 'fetchImg', url: String(d.url), ref: String(d.ref || '') }, r => post({ type: 'img', id: d.id, ...(r || { error: '수집기 응답 없음' }) }));
    } catch (err) { /* 확장프로그램이 새로 로드됨 — 탭 새로고침 필요 */ }
  });
  post({ type: 'hello', version: VER });
})();
