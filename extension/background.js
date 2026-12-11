// 그림발굴 수집기 — 서비스 워커. 수집한 항목을 (1) 작은 썸네일로 만들어 (2) 수집함에 저장하고 (3) 그림발굴하기 툴 탭에만 전달한다.
// 네트워크 요청은 "이미지 썸네일 받기"뿐이고, 이 브라우저가 이미 로드한 이미지 주소에만 한다. 외부 서버로 보내는 건 없다.
const APP_URLS = ['https://schockwave720.github.io/tastefinder/*', 'http://localhost/*', 'http://127.0.0.1/*'];
const CAP = 2000;
let q = Promise.resolve();
const lock = fn => (q = q.then(fn, fn));
const hash = s => { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

async function setReferer(host, ref) { // 핫링크 막는 사이트(Pixiv 등)용: 썸네일 받을 때만 Referer를 그 페이지 출처로
  const id = 1 + (parseInt(hash(host), 36) % 900000);
  try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id], addRules: [{ id, priority: 1, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'set', value: ref }] }, condition: { requestDomains: [host], tabIds: [-1], resourceTypes: ['xmlhttprequest', 'other'] } }] }); } catch (e) { }
}
async function thumbData(u) {
  try {
    const r = await fetch(u, { credentials: 'include', signal: AbortSignal.timeout(9000) }); if (!r.ok) return '';
    const b = await r.blob(); if (b.size > 25e6) return '';
    const bmp = await createImageBitmap(b); const s = Math.min(1, 384 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
    const c = new OffscreenCanvas(w, h); c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const out = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.62 })).arrayBuffer());
    return out.length < 90000 ? 'data:image/jpeg;base64,' + b64(out) : '';
  } catch (e) { return ''; }
}
async function enrich(items, deadlineMs) {
  const end = Date.now() + deadlineMs, todo = items.filter(x => x.thumb && !x.thumbData).slice(0, 120);
  const refs = new Map(); for (const x of todo) { try { refs.set(new URL(x.thumb).hostname, x.pageOrigin || new URL(x.url).origin); } catch (e) { } }
  for (const [h, r] of refs) await setReferer(h, r.replace(/\/?$/, '/'));
  let i = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { while (i < todo.length && Date.now() < end) { const x = todo[i++]; x.thumbData = await thumbData(x.thumb); } }));
}
async function addToInbox(items) {
  return lock(async () => {
    const { inbox = [] } = await chrome.storage.local.get('inbox'); const m = new Map(inbox.map(x => [x.id, x])); let added = 0;
    for (const x of items) { if (!m.has(x.id)) added++; else if (!x.thumbData && m.get(x.id).thumbData) x.thumbData = m.get(x.id).thumbData; m.set(x.id, x); }
    const all = [...m.values()].sort((a, b) => b.ts - a.ts).slice(0, CAP);
    await chrome.storage.local.set({ inbox: all }); return { added, total: all.length };
  });
}
async function pushToApp(items, page, job) {
  const tabs = await chrome.tabs.query({ url: APP_URLS }); let ok = 0;
  for (const t of tabs) { try { await chrome.tabs.sendMessage(t.id, { cmd: 'push', items, page, job: job || '' }); ok++; } catch (e) { /* 그 탭에 다리가 없음(새로고침 필요) */ } }
  return { appTabs: tabs.length, delivered: ok };
}
async function handleItems(items, page, job) {
  const clean = (items || []).slice(0, 400).map(x => ({ ...x, id: x.id || hash(x.video || x.thumb || x.url), ts: x.ts || Date.now() }));
  await enrich(clean, 10000);
  const r = await addToInbox(clean); const p = await pushToApp(clean, page, job);
  return { ...r, ...p, thumbs: clean.filter(x => x.thumbData).length, n: clean.length };
}
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (!msg) return;
  if (msg.cmd === 'items') { handleItems(msg.items, msg.page, msg.job).then(send, e => send({ error: String(e) })); return true; }
  if (msg.cmd === 'getInbox') { chrome.storage.local.get('inbox').then(r => send({ items: r.inbox || [] })); return true; }
  if (msg.cmd === 'clearInbox') { lock(() => chrome.storage.local.set({ inbox: [] })).then(() => send({ ok: true })); return true; }
  if (msg.cmd === 'status') { Promise.all([chrome.storage.local.get('inbox'), chrome.tabs.query({ url: APP_URLS })]).then(([r, t]) => send({ total: (r.inbox || []).length, appTabs: t.length })); return true; }
});

// 🖐 그림발굴이 시킨 "내 브라우저로 직접 뒤지기": 작은 창(포커스 안 뺏음)으로 검색 주소를 열고 → 다 뜨면 스크롤하며 수집 → 그림발굴 탭으로 보냄 → 창 닫기.
// 내 브라우저의 로그인(쿠키)이 그대로 쓰임. 비밀번호·쿠키는 읽지도 저장하지도 않음. 0개면(로그인 필요 등) 창을 앞으로 띄워서 내가 보게 함.
const waitLoad = (tabId, ms) => new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; chrome.tabs.onUpdated.removeListener(on); res(); } };
  const on = (id, info) => { if (id === tabId && info.status === 'complete') setTimeout(fin, 1500); }; chrome.tabs.onUpdated.addListener(on); setTimeout(fin, ms); });
async function hunt(url, seconds, job) {
  const w = await chrome.windows.create({ url, focused: false, type: 'normal', width: 1100, height: 900, left: 40, top: 40 });
  const tab = w.tabs[0]; await waitLoad(tab.id, 30000);
  let r = {};
  try {
    try { await chrome.tabs.sendMessage(tab.id, { cmd: 'ping' }); } catch (e) { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['collect.js'] }); }
    r = await chrome.tabs.sendMessage(tab.id, { cmd: 'scrollCollect', seconds, job }) || {};
  } catch (e) { r = { error: String(e.message || e) }; }
  if ((r.n || 0) > 0) { try { await chrome.windows.remove(w.id); } catch (e) { } }
  else { try { await chrome.windows.update(w.id, { focused: true }); } catch (e) { } r.leftOpen = true; }
  return { n: r.n || 0, added: r.added || 0, error: r.error || '', leftOpen: !!r.leftOpen, url };
}
chrome.runtime.onMessage.addListener((msg, sender, send) => { if (msg && msg.cmd === 'hunt') { hunt(msg.url, msg.seconds || 15, msg.job).then(send, e => send({ error: String(e) })); return true; } });

// 💾 원본 저장 도우미: 앱이 "이 그림 원본 받아 줘" 하면 네 브라우저(네 로그인 쿠키 + 그 사이트 Referer)로 받아서 앱에만 돌려준다.
async function fetchImg(url, ref) {
  const u = new URL(url); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('주소가 이상해');
  if (ref) await setReferer(u.hostname, ref);
  const r = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error('사이트가 거절 (' + r.status + ')');
  const b = await r.blob(); if (b.size > 60e6) throw new Error('너무 커 (60MB 넘음)'); if (b.size < 200) throw new Error('빈 파일');
  const ct = b.type || r.headers.get('content-type') || 'application/octet-stream'; if (/text\/html/.test(ct)) throw new Error('그림 대신 웹페이지가 왔어 (로그인 필요?)');
  return { data: 'data:' + ct.split(';')[0] + ';base64,' + b64(new Uint8Array(await b.arrayBuffer())), ct, size: b.size };
}
chrome.runtime.onMessage.addListener((msg, sender, send) => { if (msg && msg.cmd === 'fetchImg') { fetchImg(String(msg.url), String(msg.ref || '')).then(send, e => send({ error: String(e.message || e) })); return true; } });
