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
  if (msg.cmd === 'getInbox') { chrome.storage.local.get('inbox').then(r => { const a = r.inbox || [], off = Math.max(0, +msg.offset || 0), lim = Math.min(500, Math.max(1, +msg.limit || 2000)); send({ items: a.slice(off, off + lim), total: a.length, next: off + lim < a.length ? off + lim : 0 }); }); return true; } // 조각으로: 2000개를 한 번에 밀면 탭이 체함
  if (msg.cmd === 'clearInbox') { lock(() => chrome.storage.local.set({ inbox: [] })).then(() => send({ ok: true })); return true; }
  if (msg.cmd === 'status') { Promise.all([chrome.storage.local.get('inbox'), chrome.tabs.query({ url: APP_URLS })]).then(([r, t]) => send({ total: (r.inbox || []).length, appTabs: t.length })); return true; }
});

// 🖐 그림발굴이 시킨 "내 브라우저로 직접 뒤지기": 작은 창(포커스 안 뺏음)으로 검색 주소를 열고 → 다 뜨면 스크롤하며 수집 → 그림발굴 탭으로 보냄 → 창 닫기.
// 내 브라우저의 로그인(쿠키)이 그대로 쓰임. 비밀번호·쿠키는 읽지도 저장하지도 않음. 0개면(로그인 필요 등) 창을 앞으로 띄워서 내가 보게 함.
const waitLoad = (tabId, ms) => new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; chrome.tabs.onUpdated.removeListener(on); res(); } };
  const on = (id, info) => { if (id === tabId && info.status === 'complete') setTimeout(fin, 1500); }; chrome.tabs.onUpdated.addListener(on); setTimeout(fin, ms); });
const openWin = async url => { try { return await chrome.windows.create({ url, focused: false, type: 'normal', width: 1100, height: 900, left: 40, top: 40 }); } catch (e) { return chrome.windows.create({ url, focused: false, type: 'normal' }); } }; // 화면이 작으면 크기 지정 없이
async function hunt(url, seconds, job) {
  const w = await openWin(url);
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

// 🧭 탐험: 시작 주소에서 출발해 같은 사이트 안의 카테고리·채널·태그·게시판·글을 옮겨 다니며 그림을 모은다.
// 어디로 갈지는 "찾는 말"과 링크 글자/주소가 얼마나 맞는지 + 목록형 페이지 가산점으로 고른다(위쪽 몇 개 중 하나를 무작위 → 이리저리 돌아다님).
// 같은 사이트만, 쪽수·시간 제한, 쪽 사이 1.5~3초 쉼. 내 로그인 그대로, 비밀번호·쿠키는 안 읽음.
const siteOf = h => { const p = h.replace(/^www\./, '').split('.'); return p.length > 2 && /^(co|or|ne|go|ac|com|net|org)$/.test(p[p.length - 2]) ? p.slice(-3).join('.') : p.slice(-2).join('.'); };
async function toApp(m) { const tabs = await chrome.tabs.query({ url: APP_URLS }); for (const t of tabs) { try { await chrome.tabs.sendMessage(t.id, m); } catch (e) { } } }
async function explore(url, o, job) {
  const pages = Math.min(30, Math.max(2, +o.pages || 10)), secs = Math.min(30, Math.max(4, +o.seconds || 8)), words = (o.words || []).map(w => String(w).toLowerCase()).filter(w => w.length >= 2).slice(0, 30);
  const site = siteOf(new URL(url).hostname), end = Date.now() + Math.min(900, pages * (secs + 20)) * 1000;
  const w = await openWin(url); const tab = w.tabs[0];
  const seen = new Set(), queue = new Map(); let total = 0, step = 0, cur = url, err = '';
  const score = l => { const t = (l.text + ' ' + decodeURIComponent(l.href)).toLowerCase(); let s = 0; for (const k of words) if (t.includes(k)) s += 3;
    if (/tag|tags|category|categories|genre|board|\/b\/|channel|ranking|rank|popular|best|hot|trend|collection|gallery|search|keyword|explore|discover|list/i.test(l.href)) s += 2;
    if (l.nav) s += 1; if (l.img) s += 1; if (/artworks?\/|\/post\/|\/posts\/|\/p\/|\/status\/|\/view\/|\/\d{5,}/.test(l.href)) s += 0.5; if (l.href.length > 220) s -= 2; return s + Math.random(); };
  try {
    while (step < pages && Date.now() < end) {
      await waitLoad(tab.id, 25000); seen.add(cur.split('#')[0]); step++;
      try { await chrome.tabs.sendMessage(tab.id, { cmd: 'ping' }); } catch (e) { try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['collect.js'] }); } catch (e2) { } }
      let r = {}; try { r = await chrome.tabs.sendMessage(tab.id, { cmd: 'scrollCollect', seconds: secs, job }) || {}; } catch (e) { err = String(e.message || e); }
      total += r.n || 0;
      let L = {}; try { L = await chrome.tabs.sendMessage(tab.id, { cmd: 'links' }) || {}; } catch (e) { }
      for (const l of L.links || []) { let h; try { h = new URL(l.href); } catch (e) { continue; } const k = l.href.split('#')[0]; if (siteOf(h.hostname) !== site || seen.has(k)) continue; const sc = score(l); if (!queue.has(k) || queue.get(k).s < sc) queue.set(k, { s: sc, text: l.text }); }
      await toApp({ cmd: 'exploreStep', job, step, pages, url: cur, title: L.title || '', n: r.n || 0, total });
      const top = [...queue.entries()].filter(([k]) => !seen.has(k)).sort((a, b) => b[1].s - a[1].s).slice(0, 4); if (!top.length) break;
      const near = top.filter(x => x[1].s >= top[0][1].s - 1.5); const [next] = near[Math.floor(Math.random() * Math.min(near.length, 3))]; // 비슷하게 좋은 것들 중에서만 무작위 queue.delete(next); cur = next;
      await new Promise(res => setTimeout(res, 1500 + Math.random() * 1500));
      await chrome.tabs.update(tab.id, { url: next });
    }
  } catch (e) { err = String(e.message || e); }
  if (total > 0) { try { await chrome.windows.remove(w.id); } catch (e) { } } else { try { await chrome.windows.update(w.id, { focused: true }); } catch (e) { } }
  return { n: total, pages: step, error: total ? '' : err, leftOpen: !total, url };
}
chrome.runtime.onMessage.addListener((msg, sender, send) => { if (msg && msg.cmd === 'explore') { explore(msg.url, msg.opts || {}, msg.job).then(send, e => send({ error: String(e) })); return true; } });
