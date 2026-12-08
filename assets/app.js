// 취향 인기작 찾기 — 모든 데이터는 실행할 때 원 사이트에서 불러옴. 키는 localStorage에만.
const $ = s => document.querySelector(s);
const DEF = { model: 'google/gemini-2.5-flash-lite', fallback: 'google/gemma-4-26b-a4b-it:free' };
const store = (k, v) => v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v);
let DEFAULT_TASTE = '';
const log = (m, cls) => { const d = $('#log'); d.innerHTML += (cls ? `<span class="${cls}">${esc(m)}</span>` : esc(m)) + '\n'; d.scrollTop = 1e9; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function bindSetting(id, key, def = '') {
  const el = $('#' + id); el.value = store(key) ?? def;
  el.addEventListener('change', () => { store(key, el.value.trim()); updateEstimate(); });
}
async function init() {
  bindSetting('orKey', 'or_key'); bindSetting('model', 'tf_model', DEF.model); bindSetting('fallback', 'tf_fallback', DEF.fallback);
  bindSetting('civKey', 'civ_key'); bindSetting('relay', 'tf_relay'); bindSetting('arcaBoard', 'tf_arca', 'aiart'); bindSetting('ytChannels', 'tf_ytch');
  $('#vision').checked = store('tf_vision') !== '0'; // 기본 켬 $('#vision').onchange = e => { store('tf_vision', e.target.checked ? '1' : '0'); updateEstimate(); };
  $('#nsfw').checked = false; // 항상 꺼진 상태로 시작
  $('#btnSettings').onclick = () => $('#settings').classList.toggle('open');
  if (!OR.key()) $('#settings').classList.add('open');
  try { DEFAULT_TASTE = (await (await fetch('taste.json', { cache: 'no-cache' })).json()).profile; } catch (e) { DEFAULT_TASTE = ''; }
  $('#taste').value = store('tf_taste') || DEFAULT_TASTE;
  $('#saveTaste').onclick = () => { store('tf_taste', $('#taste').value); log('취향표 저장됨 (이 기기)'); };
  $('#resetTaste').onclick = () => { localStorage.removeItem('tf_taste'); $('#taste').value = DEFAULT_TASTE; log('취향표 기본값으로'); };
  $('#resetSpend').onclick = e => { e.preventDefault(); store('or_spend', '0'); showSpend(); };
  ['#nCand', '#kw'].forEach(s => $(s).addEventListener('input', updateEstimate));
  $('#btnRun').onclick = run; showSpend(); updateEstimate();
}
const showSpend = () => $('#spend').textContent = '$' + (+store('or_spend') || 0).toFixed(4);
async function updateEstimate() {
  const n = +$('#nCand').value || 50, vis = $('#vision').checked, model = $('#model').value || DEF.model;
  const e = await OR.estimate(model, ($('#taste').value || '').length + n * 260 + (vis ? n * 650 : 0), n * 45);
  $('#estimate').textContent = `예상: 입력 ~${e.inTok.toLocaleString()} · 출력 ~${e.outTok.toLocaleString()} 토큰 ≈ $${e.usd.toFixed(4)}` + (e.known ? '' : ' (가격 정보 없음)');
}

// ---------- 소스 ----------
const PERIOD_YT = { Day: 'day', Week: 'week', Month: 'month' };
const civHeaders = () => store('civ_key') ? { Authorization: 'Bearer ' + store('civ_key') } : {};
const civThumb = (url, type) => url.replace(/\/(original=true|width=\d+)[^/]*\//, type === 'video' ? '/anim=false,width=450/' : '/width=450/');

async function srcCivitaiImages({ period, kw, nsfw }) {
  const u = new URL('https://civitai.com/api/v1/images');
  u.search = new URLSearchParams({ limit: '200', sort: 'Most Reactions', period, nsfw: nsfw ? 'X' : 'None' });
  const j = await (await fetch(u, { headers: civHeaders() })).json();
  let items = (j.items || []).map(it => {
    const s = it.stats || {};
    return {
      src: 'Civitai 그림', id: 'ci' + it.id, url: `https://civitai.com/images/${it.id}`, thumb: civThumb(it.url, it.type),
      title: (it.meta && it.meta.prompt || '').slice(0, 220) || `@${it.username || '?'} · ${it.baseModel || 'Civitai'} (프롬프트 비공개)`, by: it.username, extra: it.baseModel || '',
      pop: (s.likeCount || 0) + (s.heartCount || 0) * 2 + (s.laughCount || 0) + (s.commentCount || 0) * 2,
      popText: `❤ ${(s.heartCount || 0) + (s.likeCount || 0)}`, adult: it.nsfwLevel && it.nsfwLevel !== 'None'
    };
  });
  if (kw) { const k = kw.toLowerCase(); const m = items.filter(x => x.title.toLowerCase().includes(k)); log(`Civitai 그림: ${items.length}개 중 키워드 일치 ${m.length}개`); items = m; }
  return items;
}
async function srcCivitaiModels({ period, kw, nsfw }) {
  const u = new URL('https://civitai.com/api/v1/models');
  const q = { limit: '40', sort: 'Highest Rated', period, nsfw: nsfw ? 'true' : 'false' }; if (kw) q.query = kw;
  u.search = new URLSearchParams(q);
  const j = await (await fetch(u, { headers: civHeaders() })).json();
  return (j.items || []).map(m => {
    const img = ((m.modelVersions || [])[0] || {}).images?.find(i => nsfw || (i.nsfwLevel || 1) <= 1) || {};
    const s = m.stats || {};
    return {
      src: 'Civitai 모델', id: 'cm' + m.id, url: `https://civitai.com/models/${m.id}`, thumb: img.url ? civThumb(img.url, img.type) : '',
      title: `${m.name} (${m.type})`, extra: (m.tags || []).slice(0, 8).join(', '), by: m.creator && m.creator.username,
      pop: (s.thumbsUpCount || 0) + (s.downloadCount || 0) / 20, popText: `👍 ${s.thumbsUpCount || 0}`, adult: !!m.nsfw || (img.nsfwLevel || 1) > 1
    };
  });
}
function relayURL(path) {
  const r = (store('tf_relay') || '').replace(/\/$/, '');
  if (!r) throw new Error('중계 주소가 없어서 건너뜀 (⚙️ 설정 → 중계 주소)');
  return r + path;
}
async function relayJSON(path) {
  const j = await (await fetch(relayURL(path))).json();
  if (j.error) throw new Error(j.error);
  return j.items || [];
}
async function srcArca({ period, kw }) {
  const board = encodeURIComponent(store('tf_arca') || 'aiart'), days = { Day: 1, Week: 7, Month: 31 }[period];
  let all = [];
  for (const p of [1, 2, 3]) { try { all = all.concat(await relayJSON(`/arca?board=${board}&mode=best&p=${p}` + (kw ? '&keyword=' + encodeURIComponent(kw) : ''))); } catch (e) { log('arca ' + p + '쪽: ' + e.message, 'err'); } }
  const since = Date.now() - days * 864e5;
  return all.filter(x => !x.time || Date.parse(x.time) >= since).map((x, i) => ({
    src: 'arca', id: 'ar' + i + '_' + x.url.split('/').pop(), url: x.url, thumb: x.thumb, title: x.title, extra: `댓글 ${x.comments}`,
    pop: x.rate * 10 + x.views / 100, popText: `추천 ${x.rate} · 조회 ${x.views}`, adult: false
  }));
}
async function srcYt({ period, kw }) {
  if (!kw) throw new Error('YouTube 검색은 키워드가 필요해');
  return (await relayJSON(`/yt?q=${encodeURIComponent(kw)}&period=${PERIOD_YT[period]}`)).map(v => ({
    src: 'YouTube', id: 'yt' + v.id, url: v.url, thumb: v.thumb, title: v.title, by: v.channel, extra: v.published,
    pop: v.views / 1000, popText: v.viewsText || ('조회 ' + v.views), adult: false
  }));
}
async function srcYtRss({ period }) {
  const chs = (store('tf_ytch') || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!chs.length) throw new Error('YouTube 채널 목록이 비어 있어');
  const since = Date.now() - { Day: 1, Week: 7, Month: 31 }[period] * 864e5; let out = [];
  for (const c of chs) { try { out = out.concat(await relayJSON('/ytrss?channel=' + encodeURIComponent(c))); } catch (e) { log(c + ': ' + e.message, 'err'); } }
  return out.filter(v => Date.parse(v.published) >= since).map(v => ({
    src: 'YouTube 채널', id: 'yr' + v.id, url: v.url, thumb: v.thumb, title: v.title, by: v.channel, extra: v.published.slice(0, 10),
    pop: v.views / 1000, popText: '조회 ' + v.views.toLocaleString(), adult: false
  }));
}
const SOURCES = { civitai_img: srcCivitaiImages, civitai_model: srcCivitaiModels, arca: srcArca, yt: srcYt, ytrss: srcYtRss };

// ---------- 실행 ----------
async function run() {
  const btn = $('#btnRun'); btn.disabled = true; $('#log').innerHTML = ''; $('#results').innerHTML = '';
  const opt = { period: $('#period').value, kw: $('#kw').value.trim(), nsfw: $('#nsfw').checked };
  const N = Math.max(10, Math.min(100, +$('#nCand').value || 50));
  try {
    const picked = [...document.querySelectorAll('.src:checked')].map(x => x.value);
    if (!picked.length) throw new Error('소스를 하나 이상 골라 줘');
    const lists = [];
    await Promise.all(picked.map(async k => {
      try { const items = await SOURCES[k](opt); items.sort((a, b) => b.pop - a.pop); lists.push(items); log(`✓ ${k}: ${items.length}개`); }
      catch (e) { log(`✗ ${k}: ${e.message}`, 'err'); }
    }));
    // 소스별 인기순으로 번갈아 뽑기
    const cand = [], seen = new Set();
    for (let i = 0; cand.length < N && lists.some(l => l[i]); i++) for (const l of lists) if (l[i] && !seen.has(l[i].id) && cand.length < N) { seen.add(l[i].id); cand.push(l[i]); }
    if (!cand.length) throw new Error('후보가 0개야. 기간·키워드·소스를 바꿔 봐');
    log(`후보 ${cand.length}개 → AI 채점 중…`);
    cand.forEach((c, i) => c.key = 'c' + (i + 1));
    const scored = await score(cand);
    render(scored);
  } catch (e) { log('오류: ' + e.message, 'err'); }
  btn.disabled = false;
}

async function score(cand) {
  const taste = $('#taste').value || DEFAULT_TASTE, vis = $('#vision').checked;
  const lines = cand.map(c => `${c.key} | ${c.src} | ${c.title.replace(/\s+/g, ' ').slice(0, 200)}${c.extra ? ' | ' + c.extra.slice(0, 80) : ''} | 인기 ${c.popText}`).join('\n');
  const sys = '너는 한 사람의 개인 큐레이터다. 그의 취향표를 기준으로 인기 게시물 후보마다 0~100점을 매긴다. 인기(반응 수)는 참고만 하고, 취향 일치가 핵심이다. 취향표의 "싫어하는 것"에 걸리면 40점 이하. 이미지가 주어지면 이미지에 실제로 보이는 것(인물·화풍·구도·소재)으로 판단하고, 정보가 없으면 50점. 점수를 고르게 퍼뜨려라(전부 비슷한 점수 금지). 이유는 후보마다 달라야 하고 실제 내용을 짚어야 한다. 반드시 JSON만 출력.';
  const instr = `취향표:\n${taste}\n\n후보 목록 (키 | 출처 | 제목/프롬프트 | 부가정보 | 인기):\n${lines}\n\n출력 형식: {"results":[{"key":"c1","score":0-100,"reason":"한국어 한 줄(25자 안팎), 왜 맞는지/안 맞는지"}]} — 모든 후보를 빠짐없이.`;
  const content = vis ? [{ type: 'text', text: instr }, ...cand.filter(c => c.thumb).slice(0, 60).flatMap(c => [{ type: 'text', text: c.key }, { type: 'image_url', image_url: { url: c.thumb } }])] : instr;
  const models = [$('#model').value || DEF.model, $('#fallback').value || DEF.fallback];
  const r = await OR.chat({ models, title: 'TasteFinder', max_tokens: Math.min(16000, 120 + cand.length * 70), messages: [{ role: 'system', content: sys }, { role: 'user', content }] });
  const tot = OR.addSpend(r.usage); showSpend();
  log(`채점 완료 (${r.model}) · ${OR.costText(r.usage)} · 누적 $${tot.toFixed(4)}`);
  const by = {}; for (const x of (r.data.results || [])) by[x.key] = x;
  return cand.map(c => {
    const s = by[c.key] || {}; const sc = Math.max(0, Math.min(100, +s.score || 0));
    return { ...c, score: sc, reason: s.reason || '(채점 없음)', grade: sc >= 85 ? 'S' : sc >= 70 ? 'A' : sc >= 55 ? 'B' : 'C' };
  }).sort((a, b) => b.score - a.score);
}

function render(items) {
  const box = $('#results'); box.innerHTML = '';
  const label = { S: 'S급 — 딱 내 취향', A: 'A급 — 꽤 맞음', B: 'B급 — 볼 만함', C: 'C급 — 안 맞음' };
  for (const g of ['S', 'A', 'B', 'C']) {
    const arr = items.filter(x => x.grade === g); if (!arr.length) continue;
    const wrap = document.createElement(g === 'C' ? 'details' : 'div');
    wrap.innerHTML = (g === 'C' ? `<summary class="grade C">${label[g]} (${arr.length})</summary>` : `<div class="grade ${g}">${label[g]} (${arr.length})</div>`) + '<div class="grid"></div>';
    const grid = wrap.querySelector('.grid');
    for (const c of arr) {
      const el = document.createElement('div'); el.className = 'card';
      el.innerHTML = `<div class="th ${c.adult ? 'blur' : ''}">${c.thumb ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(c.thumb)}" alt="">` : '<div style="padding:30px;color:#666">이미지 없음</div>'}</div>
        <div class="bd"><div class="t">${esc(c.title)}</div><div class="why">💬 ${esc(c.reason)}</div>
        <div class="meta"><span><span class="badge">${esc(c.src)}</span> ${esc(c.popText)}</span><span class="score">${c.score}</span></div>
        <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--acc2);font-size:13px">원본 열기 ↗</a></div>`;
      const th = el.querySelector('.th'); th.onclick = () => th.classList.toggle('blur', false);
      grid.appendChild(el);
    }
    box.appendChild(wrap);
  }
}
init();
