// 🔐 내장 키 금고 — SOAP와 같은 형식. keys.enc.js에는 암호문만 있음 (PBKDF2-SHA256 31만 회 + AES-GCM-256).
// PIN으로 풀면 키는 이 탭 메모리에만 있고 30분 뒤 자동 폐기. 설정에 직접 넣은 키(localStorage)가 있으면 그게 먼저.
const VAULT = { tok: String(window.APP_VAULT || ''), ids: Array.isArray(window.APP_VAULT_IDS) ? window.APP_VAULT_IDS : [], keys: null, at: 0, timer: null, TTL: 30 * 60 * 1000, ITERS: 310000 };
const LEGACY = { openrouter: ['or_key'], civitai: ['civ_key'], hf: ['hf_key'] };
function b64uDec(t) { const pad = t.length % 4 === 2 ? '==' : t.length % 4 === 3 ? '=' : ''; return Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + pad), c => c.charCodeAt(0)); }
async function vaultOpen(tok, pin) {
  const u = b64uDec(tok); if (u[0] !== 1) throw new Error('금고 형식 오류');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: u.slice(1, 17), iterations: VAULT.ITERS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(17, 29) }, k, u.slice(29));
  return JSON.parse(new TextDecoder().decode(pt));
}
const vaultLive = () => !!VAULT.keys && Date.now() - VAULT.at < VAULT.TTL;
function vaultLock() { clearTimeout(VAULT.timer); VAULT.keys = null; VAULT.at = 0; paintVault(); }
async function vaultUnlock(pin) {
  if (!VAULT.tok) throw new Error('내장 키 금고가 비어 있어 (keys.enc.js)');
  try { VAULT.keys = await vaultOpen(VAULT.tok, String(pin || '').trim()); } catch (e) { throw new Error('PIN이 틀렸어'); }
  VAULT.at = Date.now(); clearTimeout(VAULT.timer); VAULT.timer = setTimeout(vaultLock, VAULT.TTL); paintVault();
}
function manualKey(id) { for (const k of ['key_' + id, ...(LEGACY[id] || [])]) { const v = (localStorage.getItem(k) || '').trim(); if (v) return v; } return ''; }
function getKey(id) { const m = manualKey(id); if (m) return m; if (VAULT.keys) { if (vaultLive()) return VAULT.keys[id] || ''; vaultLock(); } return ''; }
function hasKey(id) { return !!(manualKey(id) || VAULT.ids.includes(id)); }
function needKey(id, label) {
  const k = getKey(id); if (k) return k;
  if (VAULT.ids.includes(id)) { openVaultBox(); throw new Error(`🔐 ${label || id} 키는 금고에 있어. 위 PIN 칸에 PIN을 넣고 🔓 눌러 줘`); }
  throw new Error(`${label || id} 키가 없어 (⚙️ 설정에서 넣어 줘)`);
}
function openVaultBox() { const s = document.getElementById('settings'); if (s) s.classList.add('open'); const i = document.getElementById('vaultPin'); if (i) i.focus(); }
function paintVault() {
  const bar = document.getElementById('vaultBar'); if (!bar) return;
  if (!VAULT.tok) { bar.innerHTML = '<span class="muted">🔐 내장 키 금고 없음 — 키를 직접 넣어 써</span>'; return; }
  const live = vaultLive(), left = Math.max(0, Math.ceil((VAULT.TTL - (Date.now() - VAULT.at)) / 60000));
  bar.innerHTML = live ? `<span>🔓 내장 키 사용 중 (${VAULT.ids.length}개) · ${left}분 뒤 자동 잠금</span> <button class="ghost" id="vaultLockBtn">🔒 잠그기</button>`
    : `<span>🔐 내장 키 ${VAULT.ids.length}개 잠김</span> <input type="password" id="vaultPin" inputmode="numeric" placeholder="PIN" style="width:120px"> <button id="vaultBtn">🔓 열기</button> <span class="err" id="vaultErr"></span>`;
  if (live) document.getElementById('vaultLockBtn').onclick = vaultLock;
  else {
    const go = async () => { try { await vaultUnlock(document.getElementById('vaultPin').value); if (window.onVaultChange) window.onVaultChange(); } catch (e) { document.getElementById('vaultErr').textContent = e.message; } };
    document.getElementById('vaultBtn').onclick = go; document.getElementById('vaultPin').onkeydown = e => { if (e.key === 'Enter') go(); };
  }
}
setInterval(() => { if (VAULT.keys) paintVault(); }, 60000);
