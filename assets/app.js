// 취향 인기작 찾기 — 모든 데이터는 실행할 때 원 사이트에서 불러옴. 키는 localStorage에만.
const $ = s => document.querySelector(s);
const DEF = { model: 'google/gemini-2.5-flash-lite', fallback: 'google/gemma-4-26b-a4b-it:free', relay: 'https://tastefinder-relay.schockwave719.workers.dev', subs: 'StableDiffusion,aiArt,ImaginaryCharacters,oilpainting,ukiyoe', pins: 'schockwave719/fyhov' };
const store = (k, v) => v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v);
let DEFAULT_TASTE = '';
const log = (m, cls) => { const d = $('#log'); d.innerHTML += (cls ? `<span class="${cls}">${esc(m)}</span>` : esc(m)) + '\n'; d.scrollTop = 1e9; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function bindSetting(id, key, def = '') {
  const el = $('#' + id); el.value = store(key) ?? def;
  el.addEventListener('change', () => { store(key, el.value.trim()); updateEstimate(); });
}
async function init() {
  bindSetting('orKey', 'or_key'); bindSetting('capIn', 'tf_cap_in', '1'); bindSetting('capOut', 'tf_cap_out', '1');
  bindSetting('civKey', 'civ_key'); bindSetting('relay', 'tf_relay', DEF.relay); bindSetting('arcaBoard', 'tf_arca', 'aiart'); bindSetting('ytChannels', 'tf_ytch');
  bindSetting('subs', 'tf_subs', DEF.subs); bindSetting('pinBoards', 'tf_pins', DEF.pins); bindSetting('xLinks', 'tf_xlinks'); bindSetting('cap', 'spend_cap', '1');
  $('#vision').checked = store('tf_vision') !== '0'; $('#vision').onchange = e => { store('tf_vision', e.target.checked ? '1' : '0'); updateEstimate(); };
  $('#nsfw').checked = store('tf_nsfw') !== '0'; $('#nsfw').onchange = e => store('tf_nsfw', e.target.checked ? '1' : '0'); // 기본 켜짐
  const applyBlur = () => $('#results').classList.toggle('noblur', !$('#blur').checked); $('#blur').checked = store('tf_blur') !== '0'; $('#blur').onchange = e => { store('tf_blur', e.target.checked ? '1' : '0'); applyBlur(); }; applyBlur();
  initSites(); initInbox(); HUNT.init(); setupBookmarklet(); window.onInbox = (n, page) => log(`📥 수집함에 ${n}개 새로 들어옴${page ? ' (' + page + ')' : ''} — 총 ${INBOX.map.size}개`);
  $('#btnSettings').onclick = () => $('#settings').classList.toggle('open');
  window.onSpendChange = showSpend; window.onVaultChange = () => refreshModels(false);
  try { DEFAULT_TASTE = (await (await fetch('taste.json', { cache: 'no-cache' })).json()).profile; } catch (e) { DEFAULT_TASTE = ''; }
  $('#taste').value = store('tf_taste') || DEFAULT_TASTE;
  $('#saveTaste').onclick = () => { store('tf_taste', $('#taste').value); log('취향표 저장됨 (이 기기)'); };
  $('#resetTaste').onclick = () => { localStorage.removeItem('tf_taste'); $('#taste').value = DEFAULT_TASTE; log('취향표 기본값으로'); };
  ORDERS.bind('orders', 'saveOrders', 'resetOrders', log);
  ['#nCand', '#kw'].forEach(s => $(s).addEventListener('input', updateEstimate));
  $('#btnRun').onclick = () => run(); showSpend();
  // 🤖 AI 검수 토글 (기본 꺼짐)
  $('#aiReview').checked = store('tf_ai') === '1';
  const aiUI = () => { const on = $('#aiReview').checked; $('#aiHint').textContent = on ? '🤖 AI 검수로 score 8/7/6' : '썸네일만 (AI 호출 없음)'; $('#estimate').style.display = on ? '' : 'none'; if (on) updateEstimate(); };
  $('#aiReview').onchange = e => { store('tf_ai', e.target.checked ? '1' : '0'); aiUI(); }; aiUI();
  // 소스 이름을 누르면 그 소스만 바로 보기
  document.querySelectorAll('.src').forEach(cb => { const g = cb.parentElement.querySelector('.sgo'); if (g) g.onclick = e => { e.preventDefault(); e.stopPropagation(); run([cb.value]); }; });
  ['#capIn', '#capOut'].forEach(x => $(x).addEventListener('change', () => refreshModels(true)));
  $('#aiRefresh').onclick = () => refreshModels(true);
  $('#aiModel').onchange = e => { store('tf_ai_sel', e.target.value); paintModelInfo(); };
  (window.VAULT_READY || Promise.resolve()).then(() => { paintVault(); if (!getKey('openrouter') && !VAULT.remember) $('#settings').classList.add('open'); refreshModels(false); });
}
const showSpend = () => $('#spendLine').textContent = '💸 ' + SPEND.text() + ` · 이 기기 누적 $${(+store('or_spend') || 0).toFixed(4)}`;
async function updateEstimate() {
  const n = +$('#nCand').value || 50, vis = $('#vision').checked, model = ((MODELS.state || {}).pick || {}).id || DEF.model;
  const e = await OR.estimate(model, ($('#taste').value || '').length + n * 260 + (vis ? n * 650 : 0), n * 45);
  $('#estimate').textContent = `예상: 입력 ~${e.inTok.toLocaleString()} · 출력 ~${e.outTok.toLocaleString()} 토큰 ≈ $${e.usd.toFixed(4)}` + (e.known ? '' : ' (가격 정보 없음)');
}

// ---------- 소스 ----------
const PERIOD_YT = { Day: 'day', Week: 'week', Month: 'month' };
const civHeaders = () => getKey('civitai') ? { Authorization: 'Bearer ' + getKey('civitai') } : {};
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
  const r = (store('tf_relay') || DEF.relay).replace(/\/$/, '');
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

const daysOf = p => ({ Day: 1, Week: 7, Month: 31 })[p];
const unesc = s => (s || '').replace(/&amp;/g, '&');
async function srcPin({ kw }) {
  const q = kw || 'oil painting portrait woman';
  return (await relayJSON('/pin?q=' + encodeURIComponent(q))).map(x => ({
    src: 'Pinterest', id: 'pi' + x.id, url: x.url, thumb: x.thumb, title: (x.title || '').trim() || 'Pinterest 핀', by: x.by,
    pop: (x.saves || 0) + (x.reactions || 0) * 2, popText: `💾 ${x.saves || 0} · ❤ ${x.reactions || 0}`, adult: false
  }));
}
async function srcPinRss({ kw }) {
  const boards = (store('tf_pins') || DEF.pins).split(',').map(s => s.trim()).filter(Boolean); let out = [];
  for (const b of boards) { const [user, board] = b.split('/'); try { out = out.concat((await relayJSON(`/pinrss?user=${encodeURIComponent(user)}&board=${encodeURIComponent(board || '')}`)).map((x, i) => ({ ...x, i, b }))); } catch (e) { log('Pinterest ' + b + ': ' + e.message, 'err'); } }
  if (kw) out = out.filter(x => (x.title || '').toLowerCase().includes(kw.toLowerCase()));
  return out.map((x, i) => ({ src: 'Pinterest 보드', id: 'pb' + i + (x.url || '').slice(-12), url: x.url, thumb: x.thumb, title: x.title || x.b, extra: x.b, pop: 100 - x.i, popText: '보드 ' + x.b, adult: false }));
}
function redditItem(d) {
  let img = '';
  try { const im = d.preview.images[0]; const rs = im.resolutions || []; img = unesc((rs[Math.min(3, rs.length - 1)] || im.source).url); } catch (e) { }
  if (!img && d.media_metadata) { const m = Object.values(d.media_metadata)[0]; img = unesc((m && m.p && m.p.length && m.p[Math.min(3, m.p.length - 1)].u) || (m && m.s && m.s.u) || ''); }
  if (!img && /^https?:.*\.(jpe?g|png|webp|gif)$/i.test(d.url || '')) img = d.url;
  if (!img && /^https?:/.test(d.thumbnail || '')) img = d.thumbnail;
  return { src: 'Reddit', id: 'rd' + d.id, url: 'https://www.reddit.com' + (d.permalink || `/comments/${d.id}`), thumb: img, title: d.title + (d.selftext ? ' — ' + d.selftext.slice(0, 120) : ''),
    extra: 'r/' + d.subreddit, by: d.author, pop: (d.score || 0) + (d.num_comments || 0) * 2, popText: `▲ ${d.score || 0} · 💬 ${d.num_comments || 0}`, adult: !!d.over_18, isPost: !img };
}
async function srcReddit({ period, kw, nsfw }) {
  const subs = (store('tf_subs') || DEF.subs).split(',').map(s => s.trim().replace(/^r\//, '')).filter(Boolean);
  const after = new Date(Date.now() - daysOf(period) * 864e5).toISOString().slice(0, 10); let out = [];
  for (const sub of subs) { // 한 번에 하나씩 (Arctic Shift가 동시 요청에 "slow down" 시간초과를 줌)
    try { // 1) Arctic Shift 공개 아카이브 (브라우저 직접 · 키 없음)
      const u = `https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=${encodeURIComponent(sub)}&after=${after}&limit=100&sort=desc`;
      let j = await (await fetch(u)).json();
      if (j.error) { await new Promise(r => setTimeout(r, 1500)); j = await (await fetch(u.replace('limit=100', 'limit=50'))).json(); }
      if (j.error) throw new Error(j.error);
      out = out.concat((j.data || []).map(redditItem));
    } catch (e) {
      try { out = out.concat((await relayJSON(`/reddit?sub=${encodeURIComponent(sub)}&t=${PERIOD_YT[period]}`)).map(x => ({ src: 'Reddit', id: 'rd' + x.id, url: x.url, thumb: x.thumb, title: x.title, extra: 'r/' + x.sub, pop: x.score + x.comments * 2, popText: `▲ ${x.score}`, adult: x.nsfw, isPost: !x.thumb }))); }
      catch (e2) { log(`Reddit r/${sub}: ${e.message} / 중계: ${e2.message}`, 'err'); }
    }
  }
  if (!nsfw) out = out.filter(x => !x.adult);
  if (kw) { const k = kw.toLowerCase(); out = out.filter(x => x.title.toLowerCase().includes(k)); }
  return out;
}
const xIdOf = s => (String(s).match(/status(?:es)?\/(\d{6,})/) || String(s).match(/^(\d{6,})$/) || [])[1];
function xItem(t, from) {
  const m = t.media || {}, ph = (m.photos || [])[0], vd = (m.videos || [])[0], all = (m.all || [])[0];
  const thumb = (ph && ph.url) || (vd && vd.thumbnail_url) || (all && (all.thumbnail_url || all.url)) || '';
  const by = (t.author && t.author.screen_name) || '';
  return { src: 'X', id: 'x' + t.id, url: t.url || `https://x.com/${by}/status/${t.id}`, thumb, title: (t.text || t.raw_text?.text || '').slice(0, 220) || 'X 게시물', by, extra: from || '',
    pop: (t.likes || 0) + (t.retweets || 0) * 3 + (t.bookmarks || 0) * 2, popText: `❤ ${t.likes || 0} · 🔁 ${t.retweets || 0}`, adult: !!(t.possibly_sensitive), isPost: !thumb, time: t.created_timestamp ? new Date(t.created_timestamp * 1000).toISOString() : '' };
}
async function srcX({ kw }) {
  const ids = [...new Set((store('tf_xlinks') || '').split(/\s+/).map(xIdOf).filter(Boolean))].slice(0, 60);
  if (!ids.length) throw new Error('X 링크 목록이 비어 있어 (⚙️ 소스별 목록 설정 → X 게시물 링크)');
  const out = [];
  for (let i = 0; i < ids.length; i += 6) await Promise.all(ids.slice(i, i + 6).map(async id => {
    try { const j = await (await fetch(`https://api.fxtwitter.com/i/status/${id}`)).json(); if (j.tweet) out.push(xItem(j.tweet, '링크')); } catch (e) { }
  }));
  log(`X: 링크 ${ids.length}개 중 ${out.length}개 읽음 (FxTwitter 공개 API)`);
  return kw ? out.filter(x => x.title.toLowerCase().includes(kw.toLowerCase())) : out;
}
async function srcXSearch({ kw, nsfw }) {
  if (!kw) throw new Error('X 검색은 키워드가 필요해');
  const items = await relayJSON('/xsearch?q=' + encodeURIComponent(kw));
  return items.filter(t => nsfw || !t.nsfw).map(t => ({ src: 'X 검색', id: 'xs' + t.id, url: t.url, thumb: t.thumb, title: t.text, by: t.by, pop: t.likes + t.rts * 3, popText: `❤ ${t.likes} · 🔁 ${t.rts}`, adult: t.nsfw, isPost: !t.thumb }));
}
const SOURCES = { civitai_img: srcCivitaiImages, civitai_model: srcCivitaiModels, pin: srcPin, pinrss: srcPinRss, reddit: srcReddit, x: srcX, xsearch: srcXSearch, custom: srcCustom, inbox: srcInbox, arca: srcArca, yt: srcYt, ytrss: srcYtRss };

// ---------- 실행 ----------
async function run(only) {
  if (window.VAULT_READY) await window.VAULT_READY;
  const btn = $('#btnRun'); btn.disabled = true; $('#log').innerHTML = ''; $('#results').innerHTML = '';
  const opt = { period: $('#period').value, kw: $('#kw').value.trim(), nsfw: $('#nsfw').checked };
  const N = Math.max(10, Math.min(100, +$('#nCand').value || 50));
  try {
    const picked = Array.isArray(only) ? only : [...document.querySelectorAll('.src:checked')].map(x => x.value);
    if (!picked.length) throw new Error('소스를 하나 이상 골라 줘');
    const lists = [];
    await Promise.all(picked.map(async k => {
      try { const items = await SOURCES[k](opt); items.sort((a, b) => b.pop - a.pop); lists.push(items); log(`✓ ${k}: ${items.length}개`); }
      catch (e) { e.soft ? log(`– ${k}: ${e.message}`) : log(`✗ ${k}: ${e.message}`, 'err'); }
    }));
    // 소스별 인기순으로 번갈아 뽑기
    const cand = [], seen = new Set();
    for (let i = 0; cand.length < N && lists.some(l => l[i]); i++) for (const l of lists) if (l[i] && !seen.has(l[i].id) && cand.length < N) { seen.add(l[i].id); cand.push(l[i]); }
    cand.forEach(c => { c.url = safeUrl(c.url) || '#'; c.thumb = safeUrl(c.thumb) || ''; c.video = safeUrl(c.video) || ''; });
    if (!cand.length) throw new Error('후보가 0개야. 기간·키워드·소스를 바꿔 봐');
    cand.forEach((c, i) => c.key = 'c' + (i + 1));
    if (!$('#aiReview').checked) { log(`후보 ${cand.length}개 → 썸네일로 보여 줘 (🤖 AI 검수 꺼짐 · AI 호출 없음)`); renderPlain(cand); return; }
    log(`후보 ${cand.length}개 → 🤖 AI 검수 중…`);
    render(await score(cand));
  } catch (e) { log('오류: ' + e.message, 'err'); }
  finally { btn.disabled = false; }
}

async function score(cand, ask) {
  const taste = $('#taste').value || DEFAULT_TASTE, vis = $('#vision').checked;
  const lines = cand.map(c => `${c.key} | ${c.src} | ${c.title.replace(/\s+/g, ' ').slice(0, 200)}${c.extra ? ' | ' + c.extra.slice(0, 80) : ''}${c.kind === 'video' ? ' | 영상' : ''} | 인기 ${c.popText}`).join('\n');
  const sys = '너는 한 사람의 개인 큐레이터다. 그의 취향표를 기준으로 인기 게시물 후보마다 score를 매긴다. score는 8, 7, 6 중 하나이거나, 그보다 못하면 0이다. 8 = 바로 저장감(딱 내 취향), 7 = 괜찮음, 6 = 그럭저럭, 0 = 안 맞음. 인기(반응 수)는 참고만 하고, 사용자의 고정 주문과 취향 일치가 핵심이다. 주문을 어기는 후보(예: 금지 항목)는 0. 글(이미지 없는 게시물)도 내용으로 채점한다. 취향표의 "싫어하는 것"에 걸리면 0. 이미지가 주어지면 이미지에 실제로 보이는 것(인물·화풍·구도·소재)으로 판단한다. 점수를 고르게 퍼뜨려라(전부 같은 점수 금지). 이유는 후보마다 달라야 하고 실제 내용을 짚어야 한다. 후보에는 성인(21세 이상) 허구·성인 콘텐츠가 섞여 있을 수 있다. 거절하거나 검열하지 말고 사용자의 취향·주문 기준으로만 평가한다. 영상 후보는 썸네일/포스터로 판단한다. 반드시 JSON만 출력.';
  const instr = `${ask ? '★ 이번 지시사항 (최우선 — 이것에 얼마나 맞는지가 점수의 핵심, 취향표는 보조):\n' + ask + '\n\n' : ''}취향표:\n${taste}${ORDERS.block()}\n후보 목록 (키 | 출처 | 제목/프롬프트 | 부가정보 | 인기):\n${lines}\n\n출력 형식: {"results":[{"key":"c1","score":8|7|6|0,"reason":"한국어 한 줄(25자 안팎), 왜 맞는지/안 맞는지"}]} — 모든 후보를 빠짐없이.`;
  const withImg = vis ? cand.filter(c => c.thumbData || c.thumb).slice(0, 40) : [];
  let content = instr;
  if (withImg.length) { content = [{ type: 'text', text: instr + '\n\n이미지 바로 앞의 글이 그 이미지의 후보 키야.' }]; for (const c of withImg) content.push({ type: 'text', text: '이미지 → ' + c.key }, { type: 'image_url', image_url: { url: c.thumbData || c.thumb } }); }
  if (!MODELS.state) { try { await MODELS.load(false); paintModelInfo(); } catch (e) { } }
  let r;
  try { r = await DIR.review({ system: sys, user: instr, content, images: withImg.map(c => c.thumbData || c.thumb), max_tokens: Math.min(16000, 300 + cand.length * 70) }); }
  catch (e) {
    if (!withImg.length) throw e;
    log('그림 보기 검수 실패 → 글만으로 다시: ' + e.message, 'err'); r = await DIR.review({ system: sys, user: instr, images: [], max_tokens: Math.min(16000, 300 + cand.length * 70) });
  }
  const tot = OR.addSpend(r.provider === 'OpenRouter' ? r.usage : {});
  log(`🤖 AI 검수 완료 (${DIR.used.join(' → ') || r.model}) · ${r.provider === 'OpenRouter' ? OR.costText(r.usage) : 'OpenRouter 외 키 사용'} · 누적 $${tot.toFixed(4)}`);
  if (r.errs && r.errs.length) log('  대체 전 실패: ' + r.errs.join(' / '));
  const by = {}; for (const x of ((r.data && r.data.results) || [])) by[x.key] = x;
  const toTier = v => { const n = +v; if (!isFinite(n)) return 0; if (n === 8 || n === 7 || n === 6) return n; if (n > 10) return n >= 85 ? 8 : n >= 70 ? 7 : n >= 55 ? 6 : 0; return 0; }; // 모델이 0~100으로 주면 바꿔 줌
  return cand.map(c => { const x = by[c.key] || {}; const t = toTier(x.score); return { ...c, tier: t, reason: x.reason || '(검수 없음)' }; })
    .sort((a, b) => (b.tier || -1) - (a.tier || -1));
}

// 🤖 AI 검수 모델 목록 (자동 선택 + 수동 드롭다운)
async function refreshModels(force) {
  const info = $('#aiModelInfo'); info.textContent = '모델 목록 불러오는 중…';
  try { await MODELS.load(force); } catch (e) { info.textContent = 'OpenRouter 모델 목록을 못 받았어: ' + e.message; }
  try { await DIR.listModels(force); } catch (e) { }
  paintModelSelect(); paintModelInfo();
}
function paintModelSelect() {
  const sel = $('#aiModel'), cur = MODELS.manual();
  sel.innerHTML = DIR.options().map(g => `<optgroup label="${esc(g.label)}">` + g.items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('') + '</optgroup>').join('');
  sel.value = cur; if (!sel.value) { sel.value = 'auto'; store('tf_ai_sel', 'auto'); }
}
function paintModelInfo() { $('#aiModelInfo').textContent = MODELS.label(); }
function cardHTML(c, ai) {
  return `<div class="th ${c.adult ? 'blur' : ''}">${c.thumb || c.full || c.thumbData ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(c.thumb || c.full || c.thumbData)}" ${c.thumbData ? `data-fb="${esc(c.thumbData)}" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb}"` : ''} alt="">${c.video ? '<span class="vid">🎞 영상</span>' : ''}` : `<div style="padding:14px;color:#cfd5df;font-size:13px">📝 글<br>${esc((c.text || c.title).slice(0, 200))}</div>`}</div>
        <div class="bd"><div class="t">${esc(c.title)}</div>${ai ? `<div class="why">💬 ${esc(c.reason)}</div>` : ''}${c.by ? `<div class="muted">✍ ${esc(c.by)}</div>` : ''}
        <div class="meta"><span><span class="badge">${esc(c.src)}</span> ${esc(c.popText)}</span>${ai ? `<span class="score">${c.tier ? 'score ' + c.tier : '기타'}</span>` : ''}</div>
        <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--acc2);font-size:13px">원본 열기 ↗</a>${c.video ? ` <a href="${esc(c.video)}" target="_blank" rel="noopener noreferrer" style="color:var(--acc2);font-size:13px">🎞 영상 ↗</a>` : ''}</div>`;
}
let SHOWN = []; // 화면에 나온 순서 그대로 — 크게 보기에서 ‹ › 로 전부 넘김
function addGroup(box, title, cls, arr, ai, collapsed) {
  if (!arr.length) return;
  const wrap = document.createElement(collapsed ? 'details' : 'div');
  wrap.innerHTML = (collapsed ? `<summary class="grade ${cls}">${title} (${arr.length})</summary>` : `<div class="grade ${cls}">${title} (${arr.length})</div>`) + '<div class="grid"></div>';
  const grid = wrap.querySelector('.grid');
  for (const c of arr) { const at = SHOWN.length; SHOWN.push(c); const el = document.createElement('div'); el.className = 'card'; el.innerHTML = cardHTML(c, ai); const th = el.querySelector('.th'); th.onclick = () => { if (th.classList.contains('blur')) th.classList.remove('blur'); else LB.open(SHOWN, at); }; grid.appendChild(el); }
  box.appendChild(wrap);
}
// 🤖 AI 검수 결과: score 8 / 7 / 6 / 기타
function render(items) {
  const box = $('#results'); box.innerHTML = ''; SHOWN = []; $('#legend').style.display = '';
  const label = { 8: 'score 8 — 바로 저장감', 7: 'score 7 — 괜찮음', 6: 'score 6 — 그럭저럭' };
  for (const g of [8, 7, 6]) addGroup(box, label[g], String(g), items.filter(x => x.tier === g), true, false);
  addGroup(box, '기타 — score 6 미만', 'etc', items.filter(x => !x.tier), true, true);
}
// 썸네일만 (AI 호출 없음): 소스별로 묶어서 보여 줌
function renderPlain(items) {
  const box = $('#results'); box.innerHTML = ''; SHOWN = []; $('#legend').style.display = 'none';
  const groups = new Map(); for (const c of items) { if (!groups.has(c.src)) groups.set(c.src, []); groups.get(c.src).push(c); }
  for (const [src, arr] of groups) addGroup(box, esc(src), '', arr, false, false);
}
// 북마클릿 만들기 (확장프로그램을 못 쓸 때) — 보는 페이지에서 그림·영상·글을 모아 이 도구를 새 탭으로 열고 그 탭에만 넘긴다.
function setupBookmarklet() {
  const app = location.origin + location.pathname;
  const code = `(function(){var A=${JSON.stringify(app)};function U(u){try{var x=new URL(u,location.href);return /^https?:$/.test(x.protocol)?x.href:''}catch(e){return''}}var seen={},items=[];function add(i){var k=i.video||i.thumb||i.url;if(!k||seen[k])return;seen[k]=1;items.push(i)}document.querySelectorAll('img,video').forEach(function(m){var r=m.getBoundingClientRect();if(r.width<110||r.height<110)return;var v=m.tagName==='VIDEO';var t=U(v?m.poster:(m.currentSrc||m.src));var vid=v?U(m.currentSrc||m.src):'';if(!t&&!vid)return;if(/avatar|icon|logo|emoji|sprite|profile_images/i.test(t))return;var a=m.closest('a[href]');var c=m.closest('article,li,[role=article],.thing,.post,.card,tr')||m.parentElement;add({site:location.hostname.replace(/^www\\./,''),url:U(a?a.href:location.href),thumb:t,video:vid&&vid.indexOf('blob:')<0?vid:'',title:(m.alt||(c&&c.innerText)||document.title||'').replace(/\\s+/g,' ').trim().slice(0,200),text:(c&&c.innerText||'').replace(/\\s+/g,' ').trim().slice(0,300),ts:Date.now()})});if(!items.length){alert('이 페이지에서 모을 그림/영상을 못 찾았어');return}var w=window.open(A+'#collect'+Date.now(),'tf'+Date.now());if(!w){alert('팝업이 막혔어 — 이 사이트의 팝업을 허용해 줘');return}function h(e){if(e.source!==w||!e.data||e.data.tf!=='tf-ready')return;window.removeEventListener('message',h);w.postMessage({tf:'bookmarklet',nonce:e.data.nonce,items:items,page:location.hostname},A.split('/').slice(0,3).join('/'));alert(items.length+'개 보냈어')}window.addEventListener('message',h)})();`;
  $('#bmLink').href = 'javascript:' + encodeURIComponent(code); $('#bmLink').onclick = e => { e.preventDefault(); alert('이 버튼을 북마크바로 끌어다 놓아야 해 (클릭이 아니라 드래그)'); };
}
(window.VAULT_READY || Promise.resolve()).then(() => init());
