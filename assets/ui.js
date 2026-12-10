// 그림발굴 화면: ① API 넣기 ② 인공지능 고르기 ③ 사이트 ④ 찾을 것 ⑤ 썸네일 ⑥ 크게 보기·저장·원래 사이트(LB, hunt.js)
// 키는 localStorage('key_<id>')에만. 저장소에는 절대 안 들어감.
const byId = id => document.getElementById(id);
const PROV = [
  ['openrouter', 'OpenRouter'], ['gemini', 'Gemini 🔎'], ['gemini2', 'Gemini 예비'], ['anthropic', 'Claude 🔎'], ['openai', 'OpenAI 🔎'], ['xai', 'Grok 🔎'],
  ['deepseek', 'DeepSeek'], ['moonshot', 'Kimi'], ['groq', 'Groq'], ['cerebras', 'Cerebras'], ['inception', 'Mercury'], ['civitai', 'Civitai']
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
    for (const k of line.match(/(sk-or-v1-[a-f0-9]{40,}|sk-ant-[\w-]{20,}|xai-[\w]{20,}|AIza[\w-]{30,}|AQ\.[\w-]{20,}|gsk_[\w]{20,}|csk-[\w]{20,}|sk-proj-[\w-]{20,}|sk-[\w]{20,}|sk_[\w]{20,}|\b[a-f0-9]{32}\b)/g) || []) {
      if (k.startsWith('sk-or-')) put('openrouter', k, true);
      else if (k.startsWith('sk-ant-')) put('anthropic', k);
      else if (k.startsWith('xai-')) put('xai', k);
      else if (/^(AIza|AQ\.)/.test(k)) { if (!found.gemini) found.gemini = k; else if (!found.gemini2 && found.gemini !== k) found.gemini2 = k; }
      else if (k.startsWith('gsk_')) put('groq', k);
      else if (k.startsWith('csk-')) put('cerebras', k);
      else if (k.startsWith('sk-proj-') || (/^sk-/.test(k) && /openai|dall/.test(s))) put('openai', k);
      else if (/^sk-/.test(k) && /deepseek/.test(s) && !/sambanova/.test(s)) put('deepseek', k);
      else if (/^sk-/.test(k) && /moonshot|kimi/.test(s)) put('moonshot', k);
      else if (/^sk_/.test(k) && /inception|mercury/.test(s)) put('inception', k);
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
function kindLabel(name) { const r = HUNT.resolveSite(name); return r.run ? '바로 연결' : r.tpl ? '검색 페이지' : r.link || r.host ? '페이지 긁기' : 'AI가 찾아봄'; }
function addSite(raw) {
  const name = String(raw || '').trim(); if (!name) return;
  const a = SS.list(); if (a.some(s => s.name.toLowerCase() === name.toLowerCase())) { say(`"${name}"은(는) 이미 있어`); return; }
  a.push({ name, on: true }); SS.save(a); paintSites(); say(`✓ ${name} 추가 (${kindLabel(name)})`);
}
function paintSites() {
  const box = byId('mySites'), a = SS.list();
  box.innerHTML = a.length ? a.map((s, i) => `<span class="site ${s.on ? '' : 'off'}" data-i="${i}"><input type="checkbox" ${s.on ? 'checked' : ''} title="이번 검색에 포함"> ${esc(s.name)} <small>${esc(kindLabel(s.name))}</small><button class="x" title="삭제">✕</button></span>`).join('')
    : '<span class="muted">아직 없어. 위에 사이트 이름이나 주소를 넣고 ＋ 추가 (아래 버튼을 눌러도 돼)</span>';
  box.querySelectorAll('.site').forEach(el => { const i = +el.dataset.i;
    el.querySelector('input').onchange = e => { const a = SS.list(); a[i].on = e.target.checked; SS.save(a); paintSites(); };
    el.querySelector('.x').onclick = () => { const a = SS.list(); a.splice(i, 1); SS.save(a); paintSites(); }; });
  const have = new Set(a.map(s => s.name.toLowerCase()));
  byId('quick').innerHTML = QUICK.filter(q => !have.has(q)).map(q => `<button class="ghost" data-q="${q}">${q}</button>`).join('');
  document.querySelectorAll('#quick button').forEach(b => b.onclick = () => addSite(b.dataset.q));
}

// ---------- ⑤ 썸네일 ----------
function cell(c) {
  const d = document.createElement('div'), src = c.thumb || c.full || c.thumbData, link = c.url && c.url !== '#' ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" title="원래 사이트 새 창">↗</a>` : '';
  if (src) {
    d.className = 'tcell';
    d.innerHTML = `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(src)}" alt="">${c.video || c.embed ? '<span class="vid">▶ 영상</span>' : ''}<div class="cap">${esc(c.title)}</div><div class="btns"><button class="sv" title="저장">💾</button>${link}</div>`;
    const im = d.querySelector('img'); im.onerror = () => { if (c.full && im.src !== c.full) im.src = c.full; else d.style.display = 'none'; };
  } else { d.className = 'tcell txt'; d.innerHTML = `📝 ${esc(c.title)}<br><span class="muted">${esc((c.text || '').slice(0, 160))}</span><div class="btns" style="opacity:1">${link}</div>`; }
  d._c = c; d.onclick = e => { if (e.target.closest('a')) return; const all = [...document.querySelectorAll('#out .tcell')].filter(x => x._c && x.style.display !== 'none'); LB.open(all.map(x => x._c), Math.max(0, all.indexOf(d))); if (e.target.classList.contains('sv')) setTimeout(() => document.querySelector('#lb .lb-save').click(), 50); };
  return d;
}
async function go() {
  const ask = byId('ask').value.trim(), kind = byId('kind').value, sites = SS.list().filter(s => s.on);
  if (!sites.length) return say('③ 에서 사이트를 하나 이상 추가(체크)해 줘', 'err');
  if (!ask) return say('④ 에 무엇을 찾을지 적어 줘', 'err');
  store('tf_simple_ask', ask); store('tf_simple_kind', kind);
  const btn = byId('go'); btn.disabled = true; const out = byId('out'); out.innerHTML = ''; byId('detail').textContent = '';
  const lines = {}, upd = () => say(Object.values(lines).join('\n'));
  const dlog = m => { const d = byId('detail'); d.textContent += m + '\n'; };
  const secs = sites.map(s => { const sec = document.createElement('div'); sec.className = 'sec'; sec.innerHTML = `<h3>${esc(s.name)} <small>찾는 중…</small></h3><div class="thumbs"></div>`; out.appendChild(sec); return sec; });
  let total = 0, i = 0;
  const worker = async () => { while (i < sites.length) { const k = i++, s = sites[k], sec = secs[k];
    lines[k] = `⏳ ${s.name}…`; upd();
    try {
      const items = await HUNT.find({ siteIn: s.name, ask, kind, N: 40, nsfw: true, log: m => dlog(m) });
      const grid = sec.querySelector('.thumbs'); items.forEach(c => grid.appendChild(cell(c))); total += items.length;
      sec.querySelector('small').textContent = items.length ? `${items.length}개` : '못 찾았어 (자세한 기록 참고)';
      lines[k] = items.length ? `✓ ${s.name}: ${items.length}개` : `✗ ${s.name}: 0개`;
    } catch (e) { sec.querySelector('small').textContent = '실패'; lines[k] = `✗ ${s.name}: ${e.message}`; }
    upd(); } };
  await Promise.all([worker(), worker(), worker()]);
  lines.z = total ? `→ 모두 ${total}개 · 썸네일을 누르면 크게, 💾 저장, ↗ 원래 사이트` : '→ 하나도 못 찾았어. 찾는 말을 짧게(영어도) 바꾸거나, ① 에 Gemini/Claude 같은 🔎 AI 키를 넣어 봐.';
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
  window.onVaultChange = () => loadAI(true);
});
