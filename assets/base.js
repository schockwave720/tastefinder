// 공용 도우미 — pro.html(app.js)과 첫 화면(simple.js)이 같이 씀.
const $ = s => document.querySelector(s);
const DEF = { model: 'google/gemini-2.5-flash-lite', fallback: 'google/gemma-4-26b-a4b-it:free', relay: 'https://tastefinder-relay.schockwave719.workers.dev', subs: 'StableDiffusion,aiArt,ImaginaryCharacters,oilpainting,ukiyoe', pins: 'schockwave719/fyhov' };
const store = (k, v) => v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const civThumb = (url, type) => url.replace(/\/(original=true|width=\d+)[^/]*\//, type === 'video' ? '/anim=false,width=450/' : '/width=450/');
function relayURL(path) {
  const r = (store('tf_relay') || DEF.relay).replace(/\/$/, '');
  if (!r) throw new Error('중계 주소가 없어서 건너뜀 (⚙️ 설정 → 중계 주소)');
  return r + path;
}
const UPWHY = { 429: '"너무 자주 온다"며 잠깐 막았어', 403: '자동 접속(봇)을 막았어', 451: '이 지역에선 법으로 막혀 있어', 503: '봇 확인 화면을 띄웠어', 404: '그 주소가 없대', 401: '로그인해야 보여 준대', 500: '사이트 쪽이 고장났어', 502: '사이트가 응답을 안 해' };
function plainUp(msg) { const m = String(msg).match(/upstream (\d+)\s*(\S*)/); if (!m) return msg; const h = m[2] || '사이트'; return `${h}가 ${UPWHY[m[1]] || '거절했어'} (${m[1]})`; }
async function relayJSON(path) {
  for (let t = 0; ; t++) {
    const j = await (await fetch(relayURL(path))).json();
    if (j.error && /upstream 429/.test(j.error) && t < 2) { await new Promise(r => setTimeout(r, 1500 * (t + 1) + Math.random() * 500)); continue; } // 429면 쉬었다가 두 번 더
    if (j.error) throw Object.assign(new Error(plainUp(j.error)), { status: +((j.error.match(/upstream (\d+)/) || [])[1]) || 0 });
    return j.items || [];
  }
}
const unesc = s => (s || '').replace(/&amp;/g, '&');
function redditItem(d) {
  let img = '';
  try { const im = d.preview.images[0]; const rs = im.resolutions || []; img = unesc((rs[Math.min(3, rs.length - 1)] || im.source).url); } catch (e) { }
  if (!img && d.media_metadata) { const m = Object.values(d.media_metadata)[0]; img = unesc((m && m.p && m.p.length && m.p[Math.min(3, m.p.length - 1)].u) || (m && m.s && m.s.u) || ''); }
  if (!img && /^https?:.*\.(jpe?g|png|webp|gif)$/i.test(d.url || '')) img = d.url;
  if (!img && /^https?:/.test(d.thumbnail || '')) img = d.thumbnail;
  return { src: 'Reddit', id: 'rd' + d.id, url: 'https://www.reddit.com' + (d.permalink || `/comments/${d.id}`), thumb: img, title: d.title + (d.selftext ? ' — ' + d.selftext.slice(0, 120) : ''),
    extra: 'r/' + d.subreddit, by: d.author, pop: (d.score || 0) + (d.num_comments || 0) * 2, popText: `▲ ${d.score || 0} · 💬 ${d.num_comments || 0}`, adult: !!d.over_18, isPost: !img };
}
const xIdOf = s => (String(s).match(/status(?:es)?\/(\d{6,})/) || String(s).match(/^(\d{6,})$/) || [])[1];

// 썸네일 주소 → 원본 후보(좋은 것부터). 사이트별 규칙. 틀려도 다음 후보로 넘어가니 안전.
function origCands(u) {
  u = String(u || ''); if (!/^https?:\/\//.test(u)) return [];
  const out = [], add = x => { if (x && x !== u && !out.includes(x)) out.push(x); };
  let m;
  if (/pbs\.twimg\.com\/media\//.test(u)) { const b = u.split(/[?:]/).slice(0, 2).join(':').replace(/:(small|medium|large|thumb|orig)$/, ''), f = (u.match(/format=(\w+)/) || u.match(/\.(jpg|png|webp)\b/) || [])[1] || 'jpg'; add(b.replace(/\.(jpg|png|webp)$/, '') + '?format=' + f + '&name=orig'); add(b.replace(/\.(jpg|png|webp)$/, '') + '?format=' + f + '&name=4096x4096'); }
  if ((m = u.match(/^https:\/\/i\.pximg\.net\/(?:c\/[^/]+\/)?(?:img-master|custom-thumb)\/img\/([\d/]+)\/(\d+_p\d+)_(?:master|square|custom)1200\.\w+/))) { add(`https://i.pximg.net/img-original/img/${m[1]}/${m[2]}.png`); add(`https://i.pximg.net/img-original/img/${m[1]}/${m[2]}.jpg`); add(`https://i.pximg.net/img-master/img/${m[1]}/${m[2]}_master1200.jpg`); }
  if (/image\.civitai\.com\//.test(u)) add(u.replace(/\/(anim=false,)?(width|height)=\d+[^/]*\//, '/original=true/'));
  if ((m = u.match(/^https:\/\/preview\.redd\.it\/([\w-]+\.(?:jpe?g|png|gif|webp))/))) add('https://i.redd.it/' + m[1]);
  if (/namu\.la\//.test(u) && !/type=orig/.test(u)) add(u + (u.includes('?') ? '&' : '?') + 'type=orig');
  if ((m = u.match(/^(https:\/\/i\.pinimg\.com)\/\d+x\/(.+)$/))) { add(m[1] + '/originals/' + m[2]); add(m[1] + '/736x/' + m[2]); }
  if ((m = u.match(/^(https:\/\/i\.ytimg\.com\/vi\/[\w-]+)\/(?:hq|mq|sd)?default\.jpg/))) add(m[1] + '/maxresdefault.jpg');
  if ((m = u.match(/^(.+)-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))(\?.*)?$/)) && /wp-content|uploads/.test(u)) add(m[1] + m[2]);
  if (/danbooru\.donmai\.us\/.*\/(?:sample|180x180|360x360|720x720)\//.test(u)) { /* 어댑터가 이미 원본을 줌 */ }
  return out;
}
const promote = u => origCands(u)[0] || u;
const refererFor = (img, page) => /pximg\.net/.test(img) ? 'https://www.pixiv.net/' : /twimg\.com/.test(img) ? 'https://x.com/' : /namu\.la/.test(img) ? 'https://arca.live/' : (() => { try { return new URL(page || img).origin + '/'; } catch (e) { return ''; } })();
// 보여주기용 주소: 남의 사이트에서 부르면 막는 그림 서버 → 공개 거울. (pixiv: i.pximg.net → i.pixiv.re)
const viewUrl = u => String(u || '').replace(/^https:\/\/i\.pximg\.net\//, 'https://i.pixiv.re/');
// 🛰 그림 대신 받아 주는 공개 서버(wsrv.nl): 핫링크·CORS로 막힌 그림도 대부분 보여 주고 저장되게. 크롬 수집기 대신.
// 원본 주소만 넘어가고 키·로그인은 안 넘어간다. pixiv(i.pximg.net)는 거울(i.pixiv.re)로 먼저 바꿔서 보냄.
const proxied = (u, save) => { u = viewUrl(u); if (!/^https?:\/\//.test(u) || /^https:\/\/wsrv\.nl\//.test(u)) return ''; return 'https://wsrv.nl/?url=' + encodeURIComponent(u) + '&n=-1' + (save ? '&q=100' : ''); };
