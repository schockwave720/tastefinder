// 🔐 내장 키 금고 — SOAP와 같은 형식. keys.enc.js에는 암호문만 있음 (PBKDF2-SHA256 31만 회 + AES-GCM-256).
// PIN으로 풀면 키는 이 탭 메모리에 있음. v4: "이 기기에서 기억"을 켜면 풀린 키를 이 기기의 IndexedDB에
// 추출 불가능한(non-extractable) AES-GCM 키로 암호화해서 저장 → 다음 방문부터 PIN 없이 자동으로 열림(자동 잠금 없음).
// 저장소(GitHub)에는 암호문만 있고, 기억된 키는 이 브라우저 밖으로 나가지 않아. 설정의 "잠그기·기억 지우기"로 언제든 지움.
const VAULT = { tok: String(window.APP_VAULT || ''), ids: Array.isArray(window.APP_VAULT_IDS) ? window.APP_VAULT_IDS : [], keys: null, at: 0, timer: null, TTL: 30 * 60 * 1000, ITERS: 310000, remember: false, auto: false };
const LEGACY = { openrouter: ['or_key'], civitai: ['civ_key'], hf: ['hf_key'] };
function b64uDec(t) { const pad = t.length % 4 === 2 ? '==' : t.length % 4 === 3 ? '=' : ''; return Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + pad), c => c.charCodeAt(0)); }
async function vaultOpen(tok, pin) {
  const u = b64uDec(tok); if (u[0] !== 1) throw new Error('금고 형식 오류');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: u.slice(1, 17), iterations: VAULT.ITERS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(17, 29) }, k, u.slice(29));
  return JSON.parse(new TextDecoder().decode(pt));
}
// ---- 이 기기에서 기억 (IndexedDB) ----
const VIDB = {
  db() { return new Promise((res, rej) => { const r = indexedDB.open('tf_vault', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k) { const d = await this.db(); return await new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async set(k, v) { const d = await this.db(); return await new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
  async del(k) { const d = await this.db(); return await new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
};
async function vaultRemember(keys) {
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); // extractable=false: JS에서도 키 바이트를 못 꺼냄
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(keys)));
  await VIDB.set('rec', { k, iv, ct, ids: Object.keys(keys).sort(), at: Date.now() });
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { }
  VAULT.remember = true; localStorage.setItem('vault_remember', '1');
}
async function vaultAutoUnlock() {
  try {
    if (!VAULT.tok || !window.indexedDB) return false;
    const rec = await VIDB.get('rec'); if (!rec) return false;
    const keys = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, rec.k, rec.ct)));
    if (VAULT.ids.some(id => !keys[id])) return false; // 금고에 새 키가 늘었으면 PIN을 한 번 더
    VAULT.keys = keys; VAULT.at = Date.now(); VAULT.remember = true; VAULT.auto = true; return true;
  } catch (e) { return false; }
}
async function vaultForget() { try { await VIDB.del('rec'); } catch (e) { } VAULT.remember = false; localStorage.setItem('vault_remember', '0'); vaultLock(true); }
const vaultLive = () => !!VAULT.keys && (VAULT.remember || Date.now() - VAULT.at < VAULT.TTL);
function vaultLock(force) { clearTimeout(VAULT.timer); VAULT.keys = null; VAULT.at = 0; VAULT.auto = false; paintVault(); if (force && window.onVaultChange) window.onVaultChange(); }
async function vaultUnlock(pin) {
  if (!VAULT.tok) throw new Error('내장 키 금고가 비어 있어 (keys.enc.js)');
  let keys; try { keys = await vaultOpen(VAULT.tok, String(pin || '').trim()); } catch (e) { throw new Error('PIN이 틀렸어'); }
  VAULT.keys = keys; VAULT.at = Date.now(); clearTimeout(VAULT.timer);
  if (keys.openrouter && typeof sha === 'function') sha(keys.openrouter).then(t => localStorage.setItem('tf_relay_tok', t)); // 🌐 웹 수집 열쇠는 따로 기억 → 다음부턴 금고 없이도 됨
  const cb = document.getElementById('vaultRemember'), want = cb ? cb.checked : localStorage.getItem('vault_remember') !== '0';
  if (want) { try { await vaultRemember(keys); } catch (e) { console.warn('기억 저장 실패', e); VAULT.remember = false; } } else { VAULT.remember = false; localStorage.setItem('vault_remember', '0'); }
  if (!VAULT.remember) VAULT.timer = setTimeout(vaultLock, VAULT.TTL);
  paintVault();
}
function manualKey(id) { for (const k of ['key_' + id, ...(LEGACY[id] || [])]) { const v = (localStorage.getItem(k) || '').trim(); if (v) return v; } return ''; }
function getKey(id) { const m = manualKey(id); if (m) return m; if (VAULT.keys) { if (vaultLive()) return VAULT.keys[id] || ''; vaultLock(); } return ''; }
function hasKey(id) { return !!(manualKey(id) || VAULT.ids.includes(id)); }
function needKey(id, label) {
  const k = getKey(id); if (k) return k;
  if (VAULT.ids.includes(id)) { openVaultBox(); throw new Error('🔐 ' + (label || id) + ' 키는 금고에 있어. 위 PIN 칸에 PIN을 넣고 🔓 눌러 줘'); }
  throw new Error((label || id) + ' 키가 없어 (⚙️ 설정에서 넣어 줘)');
}
function openVaultBox() { const i = document.getElementById('vaultPin'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }
function paintVault() {
  const bar = document.getElementById('vaultBar'); if (!bar) return;
  if (!VAULT.tok) { bar.innerHTML = '<span class="muted">🔐 내장 키 금고 없음 — 키를 직접 넣어 써</span>'; return; }
  const live = vaultLive(), left = Math.max(0, Math.ceil((VAULT.TTL - (Date.now() - VAULT.at)) / 60000));
  bar.innerHTML = live ? '<span>🔓 내장 키 사용 중 (' + VAULT.ids.length + '개) · ' + (VAULT.remember ? '이 기기에서 기억 중 (자동 잠금 없음)' : left + '분 뒤 자동 잠금') + '</span> <button class="ghost" id="vaultLockBtn">🔒 잠그기 · 기억 지우기</button>'
    : '<span>🔐 내장 키 ' + VAULT.ids.length + '개 잠김</span> <input type="password" id="vaultPin" placeholder="PIN (처음 한 번만)" style="width:170px" autocomplete="off"> <label class="chip" style="margin:0"><input type="checkbox" id="vaultRemember" ' + (localStorage.getItem('vault_remember') !== '0' ? 'checked' : '') + '> 이 기기에서 기억</label> <button id="vaultBtn">🔓 열기</button> <span class="err" id="vaultErr"></span>';
  if (live) document.getElementById('vaultLockBtn').onclick = () => vaultForget();
  else {
    const go = async () => { const b = document.getElementById('vaultBtn'); b.disabled = true; try { await vaultUnlock(document.getElementById('vaultPin').value); if (window.onVaultChange) window.onVaultChange(); } catch (e) { const er = document.getElementById('vaultErr'); if (er) er.textContent = e.message; const bb = document.getElementById('vaultBtn'); if (bb) bb.disabled = false; } };
    document.getElementById('vaultBtn').onclick = go; document.getElementById('vaultPin').onkeydown = e => { if (e.key === 'Enter') go(); };
  }
}
setInterval(() => { if (VAULT.keys && !VAULT.remember) paintVault(); }, 60000);
// 다른 스크립트가 기다릴 수 있게: 열 때 한 번 자동으로 풂 (기억된 게 있으면 PIN 없이)
window.VAULT_READY = vaultAutoUnlock().then(ok => { if (ok) paintVault(); return ok; });
