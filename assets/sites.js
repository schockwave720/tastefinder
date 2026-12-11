// 🌐 내 사이트 관리자 + 📥 수집함(확장프로그램/북마클릿) — 키는 여기 없음.
// 사이트: 이름 · 주소 틀({q}=키워드) · 종류(HTML/RSS/JSON) · 켜기/끄기 · 성인 표시. 이 기기 localStorage(tf_sites)에 저장, 내보내기/가져오기 JSON.
const SITES = {
  KEY: 'tf_sites',
  list() { try { const a = JSON.parse(localStorage.getItem(this.KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
  save(a) { localStorage.setItem(this.KEY, JSON.stringify(a)); },
  clean(s) {
    const name = String(s.name || '').trim().slice(0, 40), url = String(s.url || '').trim();
    if (!name) throw new Error('이름을 적어 줘');
    let u; try { u = new URL(url.replace('{q}', 'test')); } catch (e) { throw new Error('주소가 올바르지 않아 (https://… 로 시작)'); }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('http(s) 주소만 돼');
    return { id: s.id || ('s' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)), name, url, type: ['auto', 'html', 'rss', 'json'].includes(s.type) ? s.type : 'auto', via: ['auto', 'direct', 'relay'].includes(s.via) ? s.via : 'auto', adult: s.adult !== false && s.adult !== 'false' && s.adult !== 0, on: s.on !== false, defq: String(s.defq || '').slice(0, 80) };
  },
  add(s) { const a = this.list(); a.push(this.clean(s)); this.save(a); return a; },
  remove(id) { this.save(this.list().filter(x => x.id !== id)); },
  toggle(id, on) { this.save(this.list().map(x => x.id === id ? { ...x, on } : x)); },
  exportJSON() { return JSON.stringify({ tastefinder_sites: 1, sites: this.list() }, null, 2); },
  importJSON(text, replace) {
    const j = JSON.parse(text); const arr = Array.isArray(j) ? j : j.sites; if (!Array.isArray(arr)) throw new Error('sites 배열이 없어');
    const cur = replace ? [] : this.list(), ids = new Set(cur.map(x => x.id + '|' + x.url)); let n = 0;
    for (const s of arr) { const c = this.clean(s); if (!ids.has(c.id + '|' + c.url)) { cur.push(c); n++; } }
    this.save(cur); return n;
  },
  host(s) { try { return new URL(s.url.replace('{q}', 'x')).hostname.toLowerCase(); } catch (e) { return ''; } },
  resolve(s, kw) {
    if (s.url.includes('{q}')) { const q = kw || s.defq; if (!q) throw new Error('이 사이트는 키워드가 필요해 (주소에 {q}) — 키워드를 적거나 기본 검색어를 넣어 줘'); return s.url.replace(/\{q\}/g, encodeURIComponent(q)); }
    return s.url;
  }
};
const safeUrl = (u, base) => { try { const x = new URL(String(u || '').trim(), base); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.toString() : ''; } catch (e) { return ''; } };
const sha = async t => { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tfrelay:' + t)); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); };
/* 중계 열쇠 후보: 금고의 OpenRouter 키 → 예전에 통했던 열쇠(해시만 기억) → 직접 넣은 OpenRouter 키 */
async function relayTokens() { if (window.VAULT_READY) await window.VAULT_READY; const v = typeof VAULT !== 'undefined' && VAULT.keys && VAULT.keys.openrouter, m = getKey('openrouter');
  const c = [v && await sha(v), store('tf_relay_tok'), m && m !== v && await sha(m)].filter(Boolean);
  if (!c.length) throw Object.assign(new Error('중계 서버 열쇠가 없어 — 맨 위 🔐 금고에 PIN을 한 번 넣어 줘 (한 번 맞으면 이 브라우저가 기억해)'), { tok: true });
  return [...new Set(c)]; }
async function relayToken() { return (await relayTokens())[0]; }
async function relayCall(path) { let last; for (const t of await relayTokens()) { const r = await fetch(relayURL(path), { headers: { 'X-Relay-Token': t } }); const j = await r.json(); if (r.status === 401 && /토큰/.test(j.error || '')) { last = j; if (store('tf_relay_tok') === t) localStorage.removeItem('tf_relay_tok'); continue; } store('tf_relay_tok', t); return j; }
  throw Object.assign(new Error('중계 서버 열쇠가 안 맞아 — 맨 위 🔐 금고에 PIN을 한 번 넣어 줘. 한 번 맞으면 이 브라우저가 기억해서 다음부턴 안 물어봐'), { tok: true }); }

// 가져오기: 직접(CORS 되면) → 안 되면 중계 /fetch (내가 추가한 호스트만)
async function siteFetch(site, url, allHosts) {
  const tryDirect = site.via !== 'relay', tryRelay = site.via !== 'direct';
  let derr;
  if (tryDirect) {
    try { const r = await fetch(url, { credentials: 'omit' }); const text = await r.text(); if (r.ok) return { text, ct: r.headers.get('content-type') || '', finalUrl: r.url || url, via: '직접' }; derr = new Error('HTTP ' + r.status); if (!tryRelay) throw derr; }
    catch (e) { derr = e; if (!tryRelay) throw e; }
  }
  const host = SITES.host(site);
  const hosts = [...new Set([host, ...(allHosts || [])].filter(Boolean))].join(',');
  const j = await relayCall('/fetch?url=' + encodeURIComponent(url) + '&hosts=' + encodeURIComponent(hosts));
  if (j.error) throw new Error('중계 서버: ' + j.error);
  if (!j.ok) { const WHY = { 451: '이 사이트는 중계 서버가 있는 지역(한국 등)에서 법으로 막혀 있어', 403: '사이트가 자동 접속(봇)을 막았어', 429: '사이트가 너무 자주 왔다고 잠깐 막았어', 404: '그 주소는 없어', 503: '사이트가 봇 확인 화면을 띄웠어', 401: '로그인해야 볼 수 있어' };
    throw Object.assign(new Error(`${WHY[j.status] || '사이트가 거절했어'} (${host}, ${j.status})`), { status: j.status }); }
  return { text: j.text, ct: j.contentType || '', finalUrl: j.finalUrl || url, via: '중계' };
}

// ---- 파서 ----
const IMG_BAD = /(logo|icon|avatar|sprite|emoji|blank|pixel|spacer|loading|placeholder|badge|favicon|banner_|\/ads?\/|gravatar)/i;
function bestSrc(img, base) {
  const ss = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
  if (ss) { const c = ss.split(',').map(x => x.trim().split(/\s+/)).filter(x => x[0]).map(x => ({ u: x[0], w: parseFloat(x[1]) || 1 })).sort((a, b) => b.w - a.w); if (c[0]) { const u = safeUrl(c[0].u, base); if (u) return u; } }
  for (const a of ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-url', 'src']) { const v = img.getAttribute(a); if (v && !v.startsWith('data:')) { const u = safeUrl(v, base); if (u) return u; } }
  return '';
}
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
function parseFeed(text, base) {
  const d = new DOMParser().parseFromString(text, 'text/xml'); if (d.querySelector('parsererror')) throw new Error('RSS/XML 해석 실패');
  const out = [];
  for (const it of [...d.querySelectorAll('item, entry')]) {
    const q = sel => { const e = it.querySelector(sel); return e ? e.textContent : ''; };
    let link = q('link'); const al = it.querySelector('link[href]'); if (al) link = al.getAttribute('href') || link;
    const html = q('description') || q('content') || q('summary') || q('content\\:encoded'); let thumb = '', video = '';
    for (const m of [...it.getElementsByTagName('*')]) {
      const n = m.localName, u = m.getAttribute && (m.getAttribute('url') || m.getAttribute('href')), t = (m.getAttribute && (m.getAttribute('type') || m.getAttribute('medium'))) || '';
      if (!u) continue;
      if ((n === 'content' || n === 'thumbnail' || n === 'enclosure' || n === 'link') && /video/.test(t)) video = video || safeUrl(u, base);
      else if ((n === 'content' || n === 'thumbnail' || n === 'enclosure') && (/image/.test(t) || n === 'thumbnail' || !t)) thumb = thumb || safeUrl(u, base);
      else if (n === 'link' && /image/.test(t)) thumb = thumb || safeUrl(u, base);
    }
    if (!thumb && html) { const h = new DOMParser().parseFromString(html, 'text/html'); const im = h.querySelector('img'); if (im) thumb = bestSrc(im, base); const v = h.querySelector('video'); if (v && !video) video = safeUrl(v.getAttribute('src') || (v.querySelector('source') || {}).src, base); }
    const title = clip(q('title'), 220) || clip(new DOMParser().parseFromString(html || '', 'text/html').body.textContent, 220);
    out.push({ url: safeUrl(link, base), thumb, video, title, by: clip(q('author name') || q('author') || q('creator'), 40), time: q('pubDate') || q('updated') || q('published') || q('date'), text: clip(new DOMParser().parseFromString(html || '', 'text/html').body.textContent, 300) });
  }
  return out;
}
const JK = { title: ['title', 'name', 'caption', 'text', 'description', 'alt', 'prompt', 'body', 'content', 'tags', 'tag_string'], url: ['permalink', 'post_url', 'page_url', 'web_url', 'link', 'url', 'href', 'share_url'], thumb: ['preview_file_url', 'thumburl', 'sample_url', 'thumbnail', 'thumb', 'thumbnail_url', 'preview_url', 'preview', 'image_url', 'image', 'img', 'media_url', 'cover', 'file_url', 'large_file_url', 'url_o', 'src', 'picture'], video: ['video_url', 'video', 'mp4', 'gifv', 'animation'], by: ['author', 'username', 'user', 'uploader', 'owner', 'creator', 'artist', 'screen_name'], pop: ['score', 'up_score', 'fav_count', 'favorites', 'likes', 'like_count', 'upvotes', 'ups', 'reactions', 'views', 'view_count', 'stars'] };
function pickJ(o, keys, base, urlish) {
  for (const k of keys) {
    let v = o[k]; if (v == null) continue;
    if (Array.isArray(v)) v = v[0]; if (v && typeof v === 'object') v = v.url || v.src || v.href || v.large || v.original || v.medium || v.small || v.name || '';
    if (v === '' || v == null) continue;
    if (urlish) { const u = safeUrl(v, base); if (u) return u; } else return v;
  }
  return urlish ? '' : '';
}
function findArr(o, depth = 0) {
  if (Array.isArray(o)) return (o.length && typeof o[0] === 'object' && o[0]) ? o : null;
  if (!o || typeof o !== 'object' || depth > 4) return null; let best = null;
  const vs = Object.values(o); if (vs.length >= 2 && vs.every(v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length >= 3)) best = vs; // {id: {…}, id: {…}} 형태
  for (const v of vs) { const a = findArr(v, depth + 1); if (a && (!best || a.length > best.length)) best = a; }
  return best;
}
function parseJSONItems(text, base) {
  const j = JSON.parse(text); const arr = findArr(j.data && j.data.children ? j.data.children.map(c => c.data || c) : j) || [];
  return arr.slice(0, 200).map(o0 => {
    const o = { ...o0 }; for (const [k, v] of Object.entries(o0)) { const n = Array.isArray(v) ? v[0] : v; if (n && typeof n === 'object') for (const [k2, v2] of Object.entries(n)) if (!(k2 in o) && (typeof v2 === 'string' || typeof v2 === 'number')) o[k2] = v2; } // 한 단계 안쪽 값도 후보로
    const title = clip(pickJ(o, JK.title, base), 220), isImg = u => /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(u);
    let thumb = pickJ(o, JK.thumb, base, true); const video = pickJ(o, JK.video, base, true) || (thumb && /\.(mp4|webm)(\?|$)/i.test(thumb) ? thumb : '');
    if (thumb && !isImg(thumb) && /\.(mp4|webm)(\?|$)/i.test(thumb)) thumb = pickJ(o, ['preview_file_url', 'sample_url', 'thumbnail', 'preview_url', 'poster'], base, true) || '';
    return { url: pickJ(o, JK.url, base, true), thumb, video, title: title || '(제목 없음)', by: clip(pickJ(o, JK.by, base), 40), pop: +pickJ(o, JK.pop, base) || 0, text: clip(pickJ(o, ['selftext', 'content_text', 'summary', 'description'], base), 300) };
  }).filter(x => x.url || x.thumb);
}
function parseHTMLItems(text, base) {
  const d = new DOMParser().parseFromString(text, 'text/html'); const seen = new Set(), out = [];
  const add = it => { const key = it.url || it.thumb; if (!key || seen.has(key)) return; seen.add(key); out.push(it); };
  for (const a of [...d.querySelectorAll('a[href]')]) {
    const href = safeUrl(a.getAttribute('href'), base); if (!href || href === base || href.endsWith('#')) continue;
    const im = a.querySelector('img'), vd = a.querySelector('video');
    if (!im && !vd) continue;
    let thumb = im ? bestSrc(im, base) : safeUrl(vd.getAttribute('poster'), base); const video = vd ? safeUrl(vd.getAttribute('src') || (vd.querySelector('source') || {}).src, base) : '';
    if (!thumb || IMG_BAD.test(thumb)) { if (!video) continue; }
    const w = +(im && im.getAttribute('width')) || 999, h = +(im && im.getAttribute('height')) || 999; if (w < 60 || h < 60) continue;
    const card = a.closest('li, article, .item, .card, .post, .thing, [class*=item], [class*=card], [class*=post], tr') || a.parentElement;
    const title = clip((im && (im.getAttribute('alt') || im.getAttribute('title'))) || a.getAttribute('title') || (card && card.textContent), 200) || '(제목 없음)';
    add({ url: href, thumb, video, title, text: clip(card && card.textContent, 300) });
  }
  if (out.length < 5) { // 글 위주 목록: 제목 링크
    for (const a of [...d.querySelectorAll('h1 a[href], h2 a[href], h3 a[href], h4 a[href], .title a[href], a.title[href], a[class*=title][href], td.subject a[href]')].slice(0, 80)) {
      const href = safeUrl(a.getAttribute('href'), base), t = clip(a.textContent, 200); if (!href || t.length < 6) continue; add({ url: href, thumb: '', video: '', title: t, text: '' });
    }
  }
  if (!out.length) { const og = d.querySelector('meta[property="og:image"]'); if (og) add({ url: base, thumb: safeUrl(og.getAttribute('content'), base), title: clip((d.querySelector('title') || {}).textContent, 200), text: '' }); }
  return out;
}
function parseAuto(text, ct, type, base) {
  const t = type !== 'auto' ? type : (/json/.test(ct) || /^\s*[\[{]/.test(text)) ? 'json' : (/xml|rss|atom/.test(ct) || /^\s*<\?xml|^\s*<(rss|feed)\b/i.test(text)) ? 'rss' : 'html';
  return { type: t, items: t === 'json' ? parseJSONItems(text, base) : t === 'rss' ? parseFeed(text, base) : parseHTMLItems(text, base) };
}
async function fetchSite(site, kw, allHosts) {
  const url = SITES.resolve(site, kw), r = await siteFetch(site, url, allHosts), p = parseAuto(r.text, r.ct, site.type, r.finalUrl);
  const items = p.items.map((x, i) => ({ src: site.name, id: 'cs' + site.id + '_' + hash(x.url || x.thumb), url: x.url || url, thumb: x.thumb, video: x.video || '', title: x.title, by: x.by || '', extra: new URL(r.finalUrl).hostname, pop: (x.pop || 0) + (1000 - i) / 1e4, popText: x.pop ? '★ ' + x.pop : `#${i + 1}`, adult: site.adult, isPost: !x.thumb && !x.video, kind: x.video ? 'video' : x.thumb ? 'image' : 'post' }));
  return { items, via: r.via, type: p.type };
}
function hash(s) { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
async function srcCustom({ kw }) {
  const on = SITES.list().filter(s => s.on); if (!on.length) throw Object.assign(new Error('켜 둔 내 사이트가 없어 (🌐 내 사이트에서 추가)'), { soft: true });
  const hosts = on.map(s => SITES.host(s)); let out = [];
  for (const s of on) {
    try { const r = await fetchSite(s, kw, hosts); log(`  🌐 ${s.name}: ${r.items.length}개 (${r.type} · ${r.via})`); out = out.concat(r.items); }
    catch (e) { log(`  🌐 ${s.name}: ${e.message}`, 'err'); }
  }
  return out;
}

// ---- 📥 수집함: 확장프로그램(그림발굴 수집기) / 북마클릿 → 이 탭 ----
const INBOX = { map: new Map(), ext: false, ver: '', listeners: [] };
function inboxClean(x) {
  const url = safeUrl(x.url), thumb = safeUrl(x.thumb), video = safeUrl(x.video), td = typeof x.thumbData === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]{20,}$/.test(x.thumbData) && x.thumbData.length < 120000 ? x.thumbData : '';
  if (!url && !thumb && !td) return null;
  let host = ''; try { host = new URL(url || thumb).hostname.replace(/^www\./, ''); } catch (e) { }
  const full = safeUrl(x.full) || '', oc = video ? [] : origCands(full || thumb);
  return { src: clip(x.site || host, 30) || '수집함', id: 'ib' + hash(x.id || video || thumb || url), url: url || thumb, thumb, full: full || (oc.length ? thumb : ''), orig: oc, thumbData: td, video, title: clip(x.title || x.text, 220) || '(제목 없음)', text: clip(x.text, 300), by: clip(x.by, 40), extra: '📥 ' + host, pop: +x.pop || 0, popText: x.pop ? '★ ' + x.pop : '📥', adult: x.adult !== false, isPost: !thumb && !td && !video, kind: video ? 'video' : (thumb || td) ? 'image' : 'post', ts: +x.ts || Date.now() };
}
function inboxAdd(arr) { let n = 0; for (const x of arr || []) { const c = inboxClean(x); if (c && !INBOX.map.has(c.id)) { INBOX.map.set(c.id, c); n++; } } paintInbox(); return n; }
function paintInbox() {
  const el = document.getElementById('inboxInfo'); if (!el) return;
  el.innerHTML = `📥 수집함 <b>${INBOX.map.size}</b>개 · 확장프로그램 ${INBOX.ext ? '<span style="color:var(--s)">연결됨 v' + esc(INBOX.ver) + '</span>' : '<span class="muted">안 보임 (설치 전이거나 다른 탭)</span>'}`;
}
window.addEventListener('message', e => {
  const d = e.data; if (!d || typeof d !== 'object') return;
  if (d.tf === 'collector' && e.source === window && e.origin === location.origin) { // 확장프로그램 다리(bridge)만: 같은 창 + 같은 출처
    if (d.type === 'hello') { INBOX.ext = true; INBOX.ver = String(d.version || ''); paintInbox(); window.postMessage({ tf: 'app', type: 'get' }, location.origin); }
    else if (d.type === 'push' || d.type === 'inbox') { const n = inboxAdd(d.items); if (d.job && window.onCollect) window.onCollect((d.items || []).map(inboxClean).filter(Boolean), String(d.job), d.page || ''); if (n && window.onInbox) window.onInbox(n, d.page || ''); }
    else if (d.type === 'huntDone') { if (window.onHuntDone) window.onHuntDone(d); }
    else if (d.type === 'exploreStep') { if (window.onExploreStep) window.onExploreStep(d); }
    else if (d.type === 'img') { const w = EXTQ.get(d.id); if (w) { EXTQ.delete(d.id); w(d); } }
  } else if (d.tf === 'bookmarklet' && e.source && e.source === window.opener && window.__tfBmNonce && d.nonce === window.__tfBmNonce) { // 북마클릿: 이 탭을 연 바로 그 창에서, 내가 보낸 난수와 함께 온 것만
    const n = inboxAdd(d.items); if (window.onInbox) window.onInbox(n, d.page || '');
  }
});
// 수집기에게 "이 그림 원본을 네 브라우저로 받아 줘" — 네 로그인 + 사이트 Referer로. 돌아오는 건 data: 주소.
const EXTQ = new Map();
function extFetch(url, ref, ms = 50000) {
  if (!INBOX.ext) return Promise.reject(new Error('수집기 없음'));
  if (/^1\.|^2\.0\./.test(INBOX.ver)) return Promise.reject(new Error('수집기가 옛 버전(' + INBOX.ver + ') — 새 collector.zip으로 바꿔 줘'));
  const id = 'i' + Math.random().toString(36).slice(2);
  return new Promise((res, rej) => { const t = setTimeout(() => { EXTQ.delete(id); rej(new Error('수집기 응답 없음')); }, ms);
    EXTQ.set(id, d => { clearTimeout(t); d.error ? rej(new Error(d.error)) : res(d); });
    window.postMessage({ tf: 'app', type: 'fetchImg', url, ref, id }, location.origin); });
}
function initInbox() {
  paintInbox(); window.postMessage({ tf: 'app', type: 'ping' }, location.origin);
  if (location.hash.startsWith('#collect') && window.opener) { // 북마클릿이 연 창: 난수를 열어 준 창에만 알림
    window.__tfBmNonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
    try { window.opener.postMessage({ tf: 'tf-ready', nonce: window.__tfBmNonce }, '*'); } catch (e) { }
  }
  const b = document.getElementById('inboxClear'); if (b) b.onclick = () => { INBOX.map.clear(); window.postMessage({ tf: 'app', type: 'clear' }, location.origin); paintInbox(); log('📥 수집함을 비웠어 (확장프로그램 쪽도)'); };
}
async function srcInbox({ kw }) {
  if (INBOX.ext) { window.postMessage({ tf: 'app', type: 'get' }, location.origin); await new Promise(r => setTimeout(r, 400)); }
  let a = [...INBOX.map.values()].sort((x, y) => y.ts - x.ts);
  if (kw) { const k = kw.toLowerCase(); a = a.filter(x => (x.title + ' ' + x.text + ' ' + x.by + ' ' + x.src).toLowerCase().includes(k)); }
  if (!a.length) throw Object.assign(new Error('수집함이 비어 있어 — 로그인된 페이지에서 수집기(확장프로그램/북마클릿)를 눌러 줘'), { soft: true });
  return a.map((x, i) => ({ ...x, pop: x.pop || (a.length - i) / 100 }));
}

// ---- 🌐 내 사이트 UI ----
function paintSites() {
  const box = document.getElementById('siteList'); if (!box) return; const a = SITES.list();
  box.innerHTML = a.length ? a.map(s => `<div class="siterow" data-id="${esc(s.id)}"><label class="chip" style="margin:0"><input type="checkbox" class="stog" ${s.on ? 'checked' : ''}> ${esc(s.name)}</label><span class="muted sturl">${esc(s.url)}</span><span class="badge">${esc(s.type)}</span>${s.adult ? '<span class="badge">🔞</span>' : ''}<button class="sview">▶ 보기</button><button class="ghost stest">시험</button><button class="ghost sdel">삭제</button></div>`).join('') : '<p class="muted">아직 없어. 아래에서 추가해 줘.</p>';
  box.querySelectorAll('.siterow').forEach(r => {
    const id = r.dataset.id;
    r.querySelector('.stog').onchange = e => SITES.toggle(id, e.target.checked);
    r.querySelector('.sdel').onclick = () => { SITES.remove(id); paintSites(); };
    r.querySelector('.sview').onclick = () => { const all = SITES.list(); SITES.save(all.map(x => ({ ...x, on: x.id === id }))); paintSites(); run(['custom']).then(() => { SITES.save(all); paintSites(); }); };
    r.querySelector('.stest').onclick = async ev => {
      const s = SITES.list().find(x => x.id === id), b = ev.target; b.disabled = true; const m = document.getElementById('siteMsg');
      try { const kw = document.getElementById('kw').value.trim(); const r2 = await fetchSite(s, kw, SITES.list().filter(x => x.on || x.id === id).map(SITES.host)); m.className = 'muted'; m.textContent = `✓ ${s.name}: ${r2.items.length}개 (${r2.type} · ${r2.via})` + (r2.items[0] ? ' · 첫 항목: ' + r2.items[0].title.slice(0, 60) : ''); }
      catch (e) { m.className = 'err'; m.textContent = `✗ ${s.name}: ${e.message}`; }
      b.disabled = false;
    };
  });
}
function initSites() {
  paintSites(); const msg = (t, c) => { const m = document.getElementById('siteMsg'); m.className = c || 'muted'; m.textContent = t; };
  document.getElementById('siteAdd').onclick = () => {
    try {
      SITES.add({ name: sName.value, url: sUrl.value, type: sType.value, via: sVia.value, adult: sAdult.checked, defq: sDefq.value }); paintSites(); msg('✓ 추가됨: ' + sName.value);
      sName.value = ''; sUrl.value = ''; sDefq.value = '';
    } catch (e) { msg(e.message, 'err'); }
  };
  document.getElementById('siteExport').onclick = () => {
    const url = URL.createObjectURL(new Blob([SITES.exportJSON()], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'tastefinder-sites.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); msg('내 사이트 목록을 파일로 내려받았어');
  };
  document.getElementById('siteImportFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const n = SITES.importJSON(await f.text(), false); paintSites(); msg(`✓ ${n}개 가져옴`); } catch (x) { msg('가져오기 실패: ' + x.message, 'err'); } e.target.value = ''; };
  document.getElementById('siteImportBtn').onclick = () => { const t = siteImportText.value.trim(); if (!t) return msg('붙여넣을 JSON이 비어 있어', 'err'); try { const n = SITES.importJSON(t, false); paintSites(); msg(`✓ ${n}개 가져옴`); siteImportText.value = ''; } catch (x) { msg('가져오기 실패: ' + x.message, 'err'); } };
}
