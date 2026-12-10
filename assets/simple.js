// 첫 화면: ① 사이트 추가 → ② 무엇을 찾을까 → ③ 썸네일. 검색 엔진은 hunt.js(HUNT.find), 크게 보기·저장은 LB.
const SS = {
  KEY: 'tf_simple_sites',
  list() { try { const a = JSON.parse(store(this.KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
  save(a) { store(this.KEY, JSON.stringify(a)); }
};
const QUICK = ['civitai', 'pinterest', 'reddit', 'youtube', 'x', 'danbooru', 'deviantart', 'wikimedia', 'openverse', 'artstation', 'pixabay', 'arca'];
const say = (t, cls) => { const s = document.getElementById('status'); s.className = cls || ''; s.textContent = t; };

function kindLabel(name) { const r = HUNT.resolveSite(name); return r.run ? '바로 연결' : r.tpl ? '검색 페이지' : r.link || r.host ? '페이지 긁기' : 'AI가 찾아봄'; }
function addSite(raw) {
  const name = String(raw || '').trim(); if (!name) return;
  const a = SS.list(); if (a.some(s => s.name.toLowerCase() === name.toLowerCase())) { say(`"${name}"은(는) 이미 있어`); return; }
  a.push({ name, on: true }); SS.save(a); paint(); say(`✓ ${name} 추가 (${kindLabel(name)})`);
}
function paint() {
  const box = document.getElementById('mySites'), a = SS.list();
  box.innerHTML = a.length ? a.map((s, i) => `<span class="site ${s.on ? '' : 'off'}" data-i="${i}"><input type="checkbox" ${s.on ? 'checked' : ''} title="이번 검색에 포함"> ${esc(s.name)} <small>${esc(kindLabel(s.name))}</small><button class="x" title="삭제">✕</button></span>`).join('')
    : '<span class="muted">아직 없어. 위에 사이트 이름이나 주소를 넣고 ＋ 추가 (아래 버튼을 눌러도 돼)</span>';
  box.querySelectorAll('.site').forEach(el => {
    const i = +el.dataset.i;
    el.querySelector('input').onchange = e => { const a = SS.list(); a[i].on = e.target.checked; SS.save(a); paint(); };
    el.querySelector('.x').onclick = () => { const a = SS.list(); a.splice(i, 1); SS.save(a); paint(); };
  });
  const have = new Set(a.map(s => s.name.toLowerCase()));
  document.getElementById('quick').innerHTML = QUICK.filter(q => !have.has(q)).map(q => `<button class="ghost" data-q="${q}">${q}</button>`).join('');
  document.querySelectorAll('#quick button').forEach(b => b.onclick = () => addSite(b.dataset.q));
}

let SHOWN = [];
function cell(c) {
  const at = SHOWN.length; SHOWN.push(c);
  const d = document.createElement('div'); const src = c.thumb || c.full || c.thumbData;
  if (src) {
    d.className = 'tcell';
    d.innerHTML = `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(src)}" alt="">${c.video || c.embed ? '<span class="vid">▶ 영상</span>' : ''}<div class="cap">${esc(c.title)}</div><button class="sv" title="저장">💾</button>`;
    const im = d.querySelector('img'); im.onerror = () => { if (c.full && im.src !== c.full) im.src = c.full; else d.style.display = 'none'; };
  } else { d.className = 'tcell txt'; d.innerHTML = `📝 ${esc(c.title)}<br><span class="muted">${esc((c.text || '').slice(0, 160))}</span>`; }
  d.onclick = e => { LB.open(SHOWN, at); if (e.target.classList.contains('sv')) setTimeout(() => document.querySelector('#lb .lb-save').click(), 50); };
  return d;
}
async function go() {
  const ask = document.getElementById('ask').value.trim(), kind = document.getElementById('kind').value;
  const sites = SS.list().filter(s => s.on);
  if (!sites.length) return say('① 에서 사이트를 하나 이상 추가(체크)해 줘', 'err');
  if (!ask) return say('② 에 무엇을 찾을지 적어 줘', 'err');
  store('tf_simple_ask', ask); store('tf_simple_kind', kind);
  const btn = document.getElementById('go'); btn.disabled = true; const out = document.getElementById('out'); out.innerHTML = ''; SHOWN = [];
  const lines = {}; const upd = () => say(Object.values(lines).join('\n'));
  // 사이트마다 칸을 먼저 만들어 두고, 끝나는 대로 채운다
  const secs = sites.map(s => { const sec = document.createElement('div'); sec.className = 'sec'; sec.innerHTML = `<h3>${esc(s.name)} <small>찾는 중…</small></h3><div class="thumbs"></div>`; out.appendChild(sec); return sec; });
  let total = 0, i = 0;
  const worker = async () => { while (i < sites.length) { const k = i++, s = sites[k], sec = secs[k];
    lines[k] = `⏳ ${s.name}…`; upd(); let last = '';
    try {
      const items = await HUNT.find({ siteIn: s.name, ask, kind, N: 40, nsfw: true, log: m => { last = m; } });
      const grid = sec.querySelector('.thumbs'); items.forEach(c => grid.appendChild(cell(c))); total += items.length;
      sec.querySelector('small').textContent = items.length ? `${items.length}개` : '못 찾았어';
      lines[k] = items.length ? `✓ ${s.name}: ${items.length}개` : `✗ ${s.name}: 0개 ${last ? '(' + last.replace(/^[✗✓]\s*/, '') + ')' : ''}`;
    } catch (e) { sec.querySelector('small').textContent = '실패'; lines[k] = `✗ ${s.name}: ${e.message}`; }
    upd(); } };
  await Promise.all([worker(), worker(), worker()]);
  if (!total) lines.z = '→ 하나도 못 찾았어. 찾는 말을 짧게 바꾸거나(영어도 해 봐), 위 🔐 금고를 열어 봐 (AI 검색이 켜져).';
  else lines.z = `→ 모두 ${total}개 · 썸네일을 누르면 크게, 💾 누르면 저장`;
  upd(); btn.disabled = false;
}
(window.VAULT_READY || Promise.resolve()).then(() => {
  paintVault();
  document.getElementById('addBtn').onclick = () => { const el = document.getElementById('siteIn'); addSite(el.value); el.value = ''; el.focus(); };
  document.getElementById('siteIn').onkeydown = e => { if (e.key === 'Enter') document.getElementById('addBtn').click(); };
  document.getElementById('ask').value = store('tf_simple_ask') || ''; document.getElementById('kind').value = store('tf_simple_kind') || 'image';
  document.getElementById('ask').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } };
  document.getElementById('go').onclick = go;
  paint();
});
