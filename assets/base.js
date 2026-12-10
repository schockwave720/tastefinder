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
async function relayJSON(path) {
  const j = await (await fetch(relayURL(path))).json();
  if (j.error) throw new Error(j.error);
  return j.items || [];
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
