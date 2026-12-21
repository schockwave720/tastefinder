// 그림발굴 화면: ① API 넣기 ② 인공지능 고르기 ③ 사이트 ④ 찾을 것 ⑤ 썸네일 ⑥ 크게 보기·저장·원래 사이트(LB, hunt.js)
// 키는 localStorage('key_<id>')에만. 저장소에는 절대 안 들어감.
const byId = id => document.getElementById(id);
const PROV = [
  ['openrouter', 'OpenRouter'], ['gemini', 'Gemini 🔎'], ['gemini2', 'Gemini 예비'], ['anthropic', 'Claude 🔎'], ['openai', 'OpenAI 🔎'], ['xai', 'Grok 🔎'],
  ['deepseek', 'DeepSeek'], ['moonshot', 'Kimi'], ['groq', 'Groq'], ['cerebras', 'Cerebras'], ['inception', 'Mercury'], ['civitai', 'Civitai'], ['novelai', 'NovelAI 🎨'], ['meta', 'Meta Muse 🎨']
];
const mask = k => k ? '••••' + k.slice(-4) : '';

// ---------- ① API: 붙여넣은 글/파일에서 키를 골라낸다 ----------
function parseKeys(text) {
  const found = {}, lines = String(text || '').split(/\r?\n/); let sec = '', dead = false;
  const put = (id, k, last) => { if (!found[id] || last) found[id] = k; };
  for (const line of lines) {
    if (/^사용 흔적 없음|확인 후 삭제\)\s*$/.test(line.trim())) dead = true;
    const h = line.match(/^\s*(\d+(?:-[a-z])?|[A-Z])\.\s+(.+)/); if (h) { sec = h[2].toLowerCase(); if (/^[A-Z]$/.test(h[1]) && dead) sec = 'dead'; continue; }
    if (sec === 'dead' || /상태:\s*invalid/i.test(line)) continue;
    const s = sec + ' ' + line.toLowerCase();
    for (const k of line.match(/(pst-[\w]{30,}|sk-or-v1-[a-f0-9]{40,}|sk-ant-[\w-]{20,}|xai-[\w]{20,}|AIza[\w-]{30,}|AQ\.[\w-]{20,}|gsk_[\w]{20,}|csk-[\w]{20,}|sk-proj-[\w-]{20,}|sk-[\w]{20,}|sk_[\w]{20,}|\b[a-f0-9]{32}\b)/g) || []) {
      if (k.startsWith('pst-')) put('novelai', k);
      else if (k.startsWith('sk-or-')) put('openrouter', k, true);
      else if (k.startsWith('sk-ant-')) put('anthropic', k);
      else if (k.startsWith('xai-')) put('xai', k);
      else if (/^(AIza|AQ\.)/.test(k)) { if (!found.gemini) found.gemini = k; else if (!found.gemini2 && found.gemini !== k) found.gemini2 = k; }
      else if (k.startsWith('gsk_')) put('groq', k);
      else if (k.startsWith('csk-')) put('cerebras', k);
      else if (k.startsWith('sk-proj-') || (/^sk-/.test(k) && /openai|dall/.test(s))) put('openai', k);
      else if (/^sk-/.test(k) && /deepseek/.test(s) && !/sambanova/.test(s)) put('deepseek', k);
      else if (/^sk-/.test(k) && /moonshot|kimi/.test(s)) put('moonshot', k);
      else if (/^sk_/.test(k) && /inception|mercury/.test(s)) put('inception', k);
      else if (/meta|muse|llama/.test(s)) put('meta', k);
      else if (/^[a-f0-9]{32}$/.test(k) && /civitai/.test(s)) put('civitai', k);
    }
  }
  return found;
}
function saveKeys(found) { for (const [id, k] of Object.entries(found)) localStorage.setItem('key_' + id, k); }
function paintKeys() {
  const rows = PROV.map(([id, label]) => { const k = localStorage.getItem('key_' + id) || ''; return `<div class="krow ${k ? 'on' : ''}" data-id="${id}"><span class="ok">${k ? '✓' : ''}</span><b>${esc(label)}</b><input type="password" placeholder="키 없음" value="${esc(k)}" autocomplete="off"></div>`; });
  byId('keyRows').innerHTML = rows.join('');
  byId('keyRows').querySelectorAll('.krow').forEach(r => { const inp = r.querySelector('input'); inp.onchange = () => { const v = inp.value.trim(); v ? localStorage.setItem('key_' + r.dataset.id, v) : localStorage.removeItem('key_' + r.dataset.id); paintKeys(); loadAI(true); }; });
  const n = PROV.filter(([id]) => localStorage.getItem('key_' + id)).length;
  byId('keySum').textContent = n ? `· ${n}개 들어 있음` : '· 아직 없음';
}
function doParse(text) {
  const f = parseKeys(text), ids = Object.keys(f);
  if (!ids.length) { byId('keyMsg').textContent = '알아볼 수 있는 키가 없어'; return; }
  saveKeys(f); byId('keyPaste').value = ''; byId('keyMsg').textContent = `✓ ${ids.length}개 저장: ` + ids.map(id => (PROV.find(p => p[0] === id) || [id, id])[1].replace(' 🔎', '') + ' ' + mask(f[id])).join(' · ');
  paintKeys(); loadAI(true);
}

// ---------- ② 인공지능 고르기 ----------
async function loadAI(force) {
  const sel = byId('aiSel'), info = byId('aiInfo'); info.textContent = '모델 목록 불러오는 중…';
  try { await DIR.listModels(force); } catch (e) { }
  if (getKey('openrouter')) MODELS.load(false).catch(() => { });
  const L = DIR.lists || {}, opts = [['auto', '자동 — 가진 키 중에서 알아서 (추천)']];
  const add = (prov, label, sels) => { for (const [v, t] of sels) opts.push([v, `${label} · ${t}`]); };
  if (getKey('gemini')) add('gemini', 'Gemini 🔎', [...new Set(L.gemini || ['gemini-flash-latest'])].slice(0, 4).map(m => ['gemini:' + m, m]));
  if (getKey('anthropic')) add('anthropic', 'Claude 🔎', (L.anthropic || ['claude-sonnet-4-5']).map(m => ['anthropic:' + m, m]));
  for (const [n, p] of Object.entries(DIR.OA)) if (getKey(p.key)) add(n, p.label + (['openai', 'xai'].includes(n) ? ' 🔎' : ''), (L[n] || []).map(m => ['oa:' + n + ':' + m, m]));
  if (getKey('openrouter')) opts.push(['or:google/gemini-2.5-flash', 'OpenRouter · gemini-2.5-flash'], ['or:anthropic/claude-sonnet-4.5', 'OpenRouter · claude-sonnet-4.5'], ['or:x-ai/grok-4', 'OpenRouter · grok-4']);
  const cur = MODELS.manual();
  sel.innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  sel.value = opts.some(o => o[0] === cur) ? cur : 'auto';
  paintAIInfo();
}
function paintAIInfo() {
  const s = HUNT.searcher(), n = byId('aiSel').options.length - 1;
  byId('aiInfo').textContent = !HUNT.aiReady() ? '① 에 AI 키를 넣으면 골라서 쓸 수 있어. 없어도 사이트 검색은 돼.'
    : `이 AI가 지시사항을 검색어로 바꾸고, 🔎 표시 AI는 그 사이트 안을 직접 웹검색까지 해. 지금 웹검색 담당: ${s ? s.p + ' ' + s.model : '없음 (🔎 키가 없음)'} · 고를 수 있는 모델 ${n}개`;
}

// ---------- ③ 사이트 ----------
const SS = { KEY: 'tf_simple_sites', list() { try { const a = JSON.parse(store(this.KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }, save(a) { store(this.KEY, JSON.stringify(a)); } };
const QUICK = ['civitai', 'pinterest', 'reddit', 'youtube', 'x', 'danbooru', 'deviantart', 'wikimedia', 'openverse', 'artstation', 'pixabay', 'arca'];
const say = (t, cls) => { const s = byId('status'); s.className = cls || ''; s.textContent = t; };
function kindLabel(name) { const r = HUNT.resolveSite(name), al = !r.link && r.k && !r.k.includes(name.toLowerCase()) ? '→ ' + r.k[0] + ' · ' : ''; return al + (r.run ? '바로 연결' : r.tpl ? '검색 페이지' : r.link || r.host ? '페이지 긁기' : 'AI가 알아봄'); }
function addSite(raw) {
  const parts = String(raw || '').split(/[,，、]|\s+(?:그리고|랑|하고|and)\s+/).map(x => x.trim()).filter(Boolean); if (parts.length > 1) return parts.forEach(addSite);
  const name = (parts[0] || '').replace(/(에서|에|사이트)$/,'').trim(); if (!name) return;
  const a = SS.list(); if (a.some(s => s.name.toLowerCase() === name.toLowerCase())) { say(`"${name}"은(는) 이미 있어`); return; }
  a.push({ name, on: true }); SS.save(a); paintSites(); say(`✓ ${name} 추가 (${kindLabel(name)})`);
}
function paintSites() {
  const box = byId('mySites'), a = SS.list();
  box.innerHTML = a.length ? a.map((s, i) => `<span class="site ${s.on ? '' : 'off'}" data-i="${i}"><input type="checkbox" ${s.on ? 'checked' : ''} title="이번 검색에 포함"> ${esc(s.name)} <small>${esc(kindLabel(s.name))}</small><button class="x" title="삭제">✕</button></span>`).join('')
    : '<span class="muted">아직 없어. 대충 써서 ＋ 추가하거나 아래 버튼을 눌러. 하나도 안 고르면 AI가 지시에 맞는 곳을 골라 줘.</span>';
  box.querySelectorAll('.site').forEach(el => { const i = +el.dataset.i;
    el.querySelector('input').onchange = e => { const a = SS.list(); a[i].on = e.target.checked; SS.save(a); paintSites(); };
    el.querySelector('.x').onclick = () => { const a = SS.list(); a.splice(i, 1); SS.save(a); paintSites(); }; });
  const have = new Set(a.map(s => s.name.toLowerCase()));
  byId('quick').innerHTML = QUICK.filter(q => !have.has(q)).map(q => `<button class="ghost" data-q="${q}">${q}</button>`).join('');
  document.querySelectorAll('#quick button').forEach(b => b.onclick = () => addSite(b.dataset.q));
}

// ---------- 못 찾았거나 막혔을 때: 손으로 열어 볼 링크 하나 (크롬 수집기 없이) ----------
function webHint(sec, s, info, blocked) {
  const url = (blocked && blocked.url) || HUNT.browseUrl(s.name, info.q, info.tags, info.host, info.tpl), d = document.createElement('div'); d.className = 'blocked';
  const why = blocked ? (blocked.status === 451 ? '그 지역에서 법으로 막힌 사이트라' : '사이트가 자동 접속을 막아서') : '로그인해야 보이는 곳이거나 검색어가 안 맞아서';
  d.innerHTML = `🙈 <b>${esc(s.name)}</b>는 ${why} 여기선 거의 못 가져왔어.${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗ ${esc(s.name)} 검색을 새 창으로 열기</a>${blocked && blocked.status === 451 ? ' (VPN 켜고)' : ''}` : ''} <span class="muted">— 대신 아래 🛟 비슷한 곳에서 더 찾아 둘게.</span>`;
  sec.insertBefore(d, sec.querySelector('.thumbs'));
}
function paintHealth() { const e = byId('health'); if (!e) return; const ok = (t, g, msg) => `<span title="${esc(msg)}">${t} <b style="color:${g ? 'var(--a)' : '#fc6'}">${g ? '정상' : msg}</b></span>`;
  const relay = !!(store('tf_relay_tok') || (typeof VAULT !== 'undefined' && VAULT.keys && VAULT.keys.openrouter));
  e.innerHTML = [ok('🔑 AI', HUNT.aiReady(), '키 없음'), ok('🌐 웹 수집', relay, '금고 PIN 한 번 필요'), ok('🎨 NovelAI', !!getKey('novelai'), '키 없음')].join(''); }

// ---------- ⑤ 썸네일 ----------
function cell(c) {
  const d = document.createElement('div'), src = viewUrl(c.thumb || c.full) || c.thumbData, link = c.url && c.url !== '#' ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" title="원래 사이트 새 창">↗</a>` : '';
  if (src) {
    d.className = 'tcell';
    d.innerHTML = `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(src)}" alt="">${c.video || c.embed ? '<span class="vid">▶ 영상</span>' : ''}${c.score != null ? `<span class="score" title="${esc(c.reason || '')}">★ ${c.score}</span>` : ''}<div class="cap">${esc(c.title)}</div><div class="btns"><button class="sv" title="저장">💾</button><button class="nv" title="이 그림 변형 (NAI·나노바나나·GPT·Grok·Muse)">🎨</button>${link}</div>`;
    const im = d.querySelector('img'), alt = [...new Set([c.full && viewUrl(c.full), c.full, c.thumb, proxied(c.thumb || c.full), proxied(c.full)].filter(u => u && u !== src))]; let k = 0;
    im.onerror = () => { if (k < alt.length) { im.src = alt[k++]; return; } // 직접 → 원본 → 🛰 대신 받아 주는 서버
      if (c.thumbData && im.src !== c.thumbData) im.src = c.thumbData; else d.style.display = 'none'; };
  } else { d.className = 'tcell txt'; d.innerHTML = `📝 ${esc(c.title)}<br><span class="muted">${esc((c.text || '').slice(0, 160))}</span><div class="btns" style="opacity:1">${link}</div>`; }
  d._c = c; d.onclick = e => { if (e.target.closest('a')) return; if (e.target.classList.contains('nv')) return NAI.open(c); const all = [...document.querySelectorAll('#out .tcell')].filter(x => x._c && x.style.display !== 'none'); LB.open(all.map(x => x._c), Math.max(0, all.indexOf(d))); if (e.target.classList.contains('sv')) setTimeout(() => document.querySelector('#lb .lb-save').click(), 50); };
  return d;
}
// ---------- 섞어 보여주기 + 비슷한 그림 접기 ----------
// 사이트별로 묶지 않고, 찾아오는 대로 사이트를 번갈아 한 장씩 흘려 넣는다. 같은 글·연작·같은 그림(크기만 다른 것)은 대표 1장 + "+N" 배지.
const MIX = { grid: null, q: new Map(), timer: null, keys: new Map(), hs: [], n: 0 };
const normT = t => String(t || '').toLowerCase().replace(/\(제목 없음\)/g, '').replace(/[\d#№_\-–—.,:;!?'"()[\]{}|/\\~*+=]+/g, ' ').replace(/\b(part|pt|page|p|vol|ch|chapter|no|ep|화|편|부)\b/g, ' ').replace(/\s+/g, ' ').trim();
function imgKey(u) { try { const x = new URL(u); let f = x.pathname.split('/').pop() || ''; f = f.replace(/\.\w+$/, '').replace(/_p\d+(_(master|square|custom)1200)?$/, '').replace(/[-_](\d{2,4}x\d{2,4}|small|medium|large|thumb|orig)$/i, ''); return f.length >= 6 ? 'i:' + f.toLowerCase() : ''; } catch (e) { return ''; } }
function dupKeys(c) {
  const k = [], im = c.full || c.thumb; if (im) { const a = imgKey(im); if (a) k.push(a); }
  for (const o of c.orig || []) { const a = imgKey(o); if (a) k.push(a); }
  const u = String(c.url || '').split('#')[0]; if (u && u !== '#' && u !== im && u !== c.thumb && !/search|[?&](q|tags|keyword|query|s)=/i.test(u)) k.push('u:' + u.replace(/^https?:\/\/(www\.|old\.)?/, '').replace(/\/$/, ''));
  const t = normT(c.title); if (t.length >= 6 && c.by) k.push('t:' + (c.by || '').toLowerCase() + '|' + t);
  return [...new Set(k)];
}
function dHash(src) { return new Promise(res => { if (!src || src.startsWith('data:') === false && !/^https?:/.test(src)) return res(null); const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
  const t = setTimeout(() => res(null), 8000); im.onload = () => { clearTimeout(t); try { const cv = document.createElement('canvas'); cv.width = 9; cv.height = 8; const x = cv.getContext('2d'); x.drawImage(im, 0, 0, 9, 8); const d = x.getImageData(0, 0, 9, 8).data; let h = []; for (let y = 0; y < 8; y++) for (let i = 0; i < 8; i++) { const p = (y * 9 + i) * 4, q = p + 4; h.push((d[p] + d[p + 1] + d[p + 2]) > (d[q] + d[q + 1] + d[q + 2]) ? 1 : 0); } res(h); } catch (e) { res(null); } }; im.onerror = () => { clearTimeout(t); res(null); }; im.src = src; }); }
const ham = (a, b) => { let n = 0; for (let i = 0; i < 64; i++) n += a[i] !== b[i]; return n; };
function mixStart(out) {
  out.innerHTML = `<div id="siteNotes"></div><div class="sec" id="mixSec"><h3>🎯 발굴한 그림 <small>0장</small></h3><div class="thumbs"></div></div>`;
  MIX.grid = out.querySelector('#mixSec .thumbs'); MIX.q.clear(); MIX.keys.clear(); MIX.hs = []; MIX.n = 0; clearInterval(MIX.timer); MIX.timer = null;
}
function mixCount() { const h = document.querySelector('#mixSec h3 small'); if (h) { const d = MIX.grid ? MIX.grid.querySelectorAll('.tcell.dupe').length : 0; h.textContent = `${MIX.n}장${d ? ` · 비슷한 ${d}장은 접어 둠 (+N 배지 누르면 펼침)` : ''} · 찾은 순서대로 섞음`; } }
function foldInto(rep, d) { d.classList.add('dupe'); d.style.display = 'none'; rep._dups = (rep._dups || []).concat([d]); rep.after(d);
  let b = rep.querySelector('.dups'); if (!b) { b = document.createElement('span'); b.className = 'dups'; rep.appendChild(b); b.onclick = e => { e.stopPropagation(); const open = !rep._open; rep._open = open; rep._dups.forEach(x => { x.style.display = open ? '' : 'none'; }); b.textContent = open ? '접기' : `+${rep._dups.length} 비슷`; }; }
  b.textContent = rep._open ? '접기' : `+${rep._dups.length} 비슷`; if (rep._open) d.style.display = ''; }
function mixAdd(c) {
  if (!MIX.grid) return; const d = cell(c); if (d.style.display === 'none') return;
  const ks = dupKeys(c), hit = ks.map(k => MIX.keys.get(k)).find(x => x && x.isConnected);
  if (hit) { foldInto(hit, d); mixCount(); return; }
  ks.forEach(k => MIX.keys.set(k, d)); MIX.grid.appendChild(d); MIX.n++; mixCount();
  if (c.thumb && !c.video) dHash(c.thumb).then(h => { if (!h || !d.isConnected || d.classList.contains('dupe')) return; const m = MIX.hs.find(x => x.d !== d && x.d.isConnected && !x.d.classList.contains('dupe') && ham(x.h, h) <= 5);
    if (m) { foldInto(m.d, d); MIX.n--; mixCount(); } else MIX.hs.push({ h, d }); });
}
function mixFeed(site, items) {
  if (!items || !items.length) return; const q = MIX.q.get(site) || []; q.push(...items); MIX.q.set(site, q);
  if (MIX.timer) return;
  MIX.timer = setInterval(() => { const ks = [...MIX.q.keys()].filter(k => MIX.q.get(k).length); if (!ks.length) { clearInterval(MIX.timer); MIX.timer = null; return; }
    for (let r = ks.length - 1; r > 0; r--) { const j = Math.floor(Math.random() * (r + 1)); [ks[r], ks[j]] = [ks[j], ks[r]]; } // 사이트 순서도 매번 섞음
    for (const k of ks) mixAdd(MIX.q.get(k).shift()); }, 120);
}
// 🛟 대타 창고: 키·로그인 없이 열리고 그림이 많은 곳 (고른 사이트가 비면 여기서 채움)
const BACKUP = ['danbooru', 'civitai', 'yande.re', 'reddit'];
async function go() {
  const ask = byId('ask').value.trim(), kind = byId('kind').value; let sites = SS.list().filter(s => s.on);
  if (!ask) return say('④ 에 무엇을 찾을지 적어 줘', 'err');
  if (!sites.length) { say('🤖 사이트를 안 골라서 AI가 어울리는 곳을 고르는 중…'); sites = (await HUNT.pickSites(ask, kind)).map(name => ({ name, on: true })); say('🤖 AI가 고른 사이트: ' + sites.map(s => s.name).join(', ')); }
  store('tf_simple_ask', ask); store('tf_simple_kind', kind);
  const btn = byId('go'); btn.disabled = true; const out = byId('out'); mixStart(out); byId('detail').textContent = '';
  const lines = {}, upd = () => say(Object.values(lines).join('\n'));
  const dlog = m => { const d = byId('detail'); d.textContent += m + '\n'; };
  const secs = sites.map(s => { const sec = document.createElement('div'); sec.className = 'snote'; sec.innerHTML = `<b>${esc(s.name)}</b> <small>찾는 중…</small><div class="thumbs" hidden></div>`; byId('siteNotes').appendChild(sec); return sec; });
  let total = 0, i = 0;
  const worker = async () => { while (i < sites.length) { const k = i++, s = sites[k], sec = secs[k];
    lines[k] = `⏳ ${s.name}…`; upd();
    try {
      let items = await HUNT.find({ siteIn: s.name, ask, kind, N: 40, nsfw: true, log: m => dlog(m) });
      if (items.length > 1 && PREFS.mode() === 'rank' && HUNT.aiReady()) { lines[k] = `🤖 ${s.name}: ${items.length}개를 내 취향 순으로 고르는 중…`; upd(); items = await HUNT.rerank(items, ask); }
      mixFeed(s.name, items); total += items.length;
      if (items.length < 3 || items.blocked) { weak.push(s.name); webHint(sec, s, items, items.blocked); }
      sec.querySelector('small').textContent = items.length ? `${items.length}개` : items.blocked ? '막힘' : '못 찾았어 (자세한 기록 참고)';
      lines[k] = items.length ? `✓ ${s.name}: ${items.length}개` : items.blocked ? `🚧 ${s.name}: 사이트가 막아서 0개` : `✗ ${s.name}: 0개`;
    } catch (e) { sec.querySelector('small').textContent = '실패'; lines[k] = `✗ ${s.name}: ${e.message}`; weak.push(s.name); webHint(sec, s, { q: ask, tags: [] }); }
    upd(); } };
  const weak = [];
  await Promise.all([worker(), worker(), worker()]);
  // 🛟 고른 곳이 비었거나 막혔으면(pixiv·X 로그인벽 등) — 키·로그인 없이 열리는 그림 창고에서 대신 찾아 채운다
  if ((weak.length || total < 12) && kind !== 'text') {
    const have = new Set(sites.map(s => (HUNT.resolveSite(s.name).host || s.name).toLowerCase()));
    const back = BACKUP.filter(n => !have.has((HUNT.resolveSite(n).host || n).toLowerCase())).slice(0, 3);
    if (back.length) {
      lines.b = `🛟 ${weak.length ? weak.join(', ') + '에서 거의 못 찾아서' : '결과가 적어서'} 대신 ${back.join(', ')}에서도 찾는 중…`; upd();
      await Promise.all(back.map(async n => { try { let it = await HUNT.find({ siteIn: n, ask, kind, N: 30, nsfw: true, log: m => dlog(m) });
        if (it.length > 1 && PREFS.mode() === 'rank' && HUNT.aiReady()) it = await HUNT.rerank(it, ask);
        it.forEach(c => { c.src = '🛟 ' + (c.src || n); }); mixFeed('🛟' + n, it); total += it.length; lines['b' + n] = `🛟 ${n}: ${it.length}개`; } catch (e) { lines['b' + n] = `🛟 ${n}: ${e.message}`; } upd(); }));
      delete lines.b;
    }
  }
  lines.z = total ? `→ 모두 ${total}개 · 찾은 순서대로 섞어서, 비슷한 건 접어서 보여줘 · 썸네일을 누르면 크게, 💾 저장, ↗ 원래 사이트` : '→ 못 찾았어. 찾는 말을 바꾸거나(영어·태그로), 사이트를 다른 곳으로 바꿔 봐.';
  upd(); btn.disabled = false;
}

(window.VAULT_READY || Promise.resolve()).then(() => {
  paintVault(); paintKeys(); paintSites(); loadAI(false);
  byId('keyParse').onclick = () => doParse(byId('keyPaste').value);
  byId('keyFile').onchange = async e => { const f = e.target.files[0]; if (f) doParse(await f.text()); e.target.value = ''; };
  byId('aiSel').onchange = e => { store('tf_ai_sel', e.target.value); paintAIInfo(); };
  byId('aiRefresh').onclick = () => loadAI(true);
  byId('addBtn').onclick = () => { const el = byId('siteIn'); addSite(el.value); el.value = ''; el.focus(); };
  byId('siteIn').onkeydown = e => { if (e.key === 'Enter') byId('addBtn').click(); };
  byId('ask').value = store('tf_simple_ask') || ''; byId('kind').value = store('tf_simple_kind') || 'image';
  byId('ask').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } };
  byId('go').onclick = go;
  const prefPaint = () => { const m = PREFS.mode(); byId('prefSum').textContent = m === 'off' ? '· 꺼짐' : m === 'query' ? '· 검색어에 반영' : '· 검색어 + 취향 순 정렬'; };
  byId('prefTaste').value = PREFS.taste(); byId('prefOrders').value = PREFS.orders(); byId('prefMode').value = PREFS.mode(); prefPaint();
  byId('prefTaste').oninput = e => PREFS.set('taste', e.target.value); byId('prefOrders').oninput = e => PREFS.set('orders', e.target.value);
  byId('prefMode').onchange = e => { PREFS.set('mode', e.target.value); prefPaint(); };
  byId('prefResetTaste').onclick = () => { PREFS.reset('taste'); byId('prefTaste').value = PREFS.taste(); };
  byId('prefResetOrders').onclick = () => { PREFS.reset('orders'); byId('prefOrders').value = PREFS.orders(); };
  window.onVaultChange = () => loadAI(true);
  setInterval(paintHealth, 3000); paintHealth();
});
