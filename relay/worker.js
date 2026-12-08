// tastefinder-relay — Cloudflare Worker (배포 안 됨). 비밀값 없음.
// 브라우저가 CORS 때문에 직접 못 읽는 곳(arca.live, YouTube)을 대신 읽어 JSON으로 돌려준다.
// 허용 목록 밖 주소는 안 읽는다(열린 프록시 아님).
//   GET /health
//   GET /arca?board=aiart&mode=best&keyword=&p=1     → {items:[{title,url,thumb,views,rate,comments,time}]}
//   GET /yt?q=검색어&period=day|week|month            → {items:[{id,title,channel,views,published,thumb,url}]}  (조회수순)
//   GET /ytrss?channel=UCxxxx 또는 @handle            → {items:[...]}
//   GET /reddit?sub=StableDiffusion&q=&t=week&sort=top → {items:[...]}  (sub 비우면 전체 검색)
//   GET /pin?q=검색어                                   → {items:[...]}  (Pinterest 검색, 키 없음)
//   GET /pinrss?user=schockwave719&board=fyhov          → {items:[...]}  (Pinterest 사용자·보드 RSS)
//   GET /x?user=NASA                                    → {items:[...]}  (X 공개 타임라인, 키 없음)
//   GET /xsearch?q=…                                    → {items:[...]}  (X API 최근 검색 — Worker 비밀값 X_BEARER 있을 때만)
const ORIGIN_OK = /^(https:\/\/schockwave720\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

const MEDIA_HOSTS = ['wavespeed.ai', 'cloudfront.net', 'x.ai', 'hf.space', 'huggingface.co', 'novelai.net', 'r2.cloudflarestorage.com', 'r2.dev', 'googleapis.com', 'meta.ai', 'fbcdn.net'];
function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ORIGIN_OK.test(origin || '') ? origin : 'https://schockwave720.github.io',
    'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin'
  };
}
const json = (obj, origin, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600', ...cors(origin) } });
const strip = s => (s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const get = async (url, extra = {}, tries = 2) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'ko-KR,ko;q=0.9', ...extra } });
  if ((r.status === 403 || r.status === 429) && tries > 1) { await new Promise(z => setTimeout(z, 1500)); return get(url, extra, tries - 1); }
  if (!r.ok) throw new Error('upstream ' + r.status + ' ' + new URL(url).host);
  return r.text();
};

export function parseArca(html) {
  const out = [];
  for (const chunk of html.split('<a class="vrow column" ').slice(1)) {
    const c = chunk.split('</a>')[0];
    const href = (c.match(/href="([^"]+)"/) || [])[1];
    if (!href) continue;
    const title = strip((c.match(/<span class="title">([\s\S]*?)<\/span>\s*<span class="info">/) || c.match(/<span class="title">([\s\S]*?)<\/span>/) || [])[1]);
    const img = (c.match(/<img[^>]+src="([^"]+)"/) || [])[1];
    out.push({
      title, url: 'https://arca.live' + href.replace(/&amp;/g, '&').replace(/\?.*$/, ''),
      thumb: img ? (img.startsWith('//') ? 'https:' : '') + img.replace(/&amp;/g, '&') : '',
      views: +strip((c.match(/col-view">([^<]*)</) || [])[1]) || 0,
      rate: +strip((c.match(/col-rate[^"]*">([^<]*)</) || [])[1]) || 0,
      comments: +((c.match(/comment-count">\[(\d+)\]/) || [])[1] || 0),
      time: (c.match(/datetime="([^"]+)"/) || [])[1] || ''
    });
  }
  return out;
}

export function parseYtSearch(html) {
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return [];
  const out = [], seen = new Set();
  const walk = o => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    const v = o.videoRenderer;
    if (v && v.videoId && !seen.has(v.videoId)) {
      seen.add(v.videoId);
      out.push({
        id: v.videoId, title: (v.title && v.title.runs || []).map(r => r.text).join(''),
        channel: (v.ownerText && v.ownerText.runs || []).map(r => r.text).join(''),
        views: +(((v.viewCountText || {}).simpleText || '').replace(/[^\d]/g, '')) || 0,
        viewsText: (v.viewCountText || {}).simpleText || '', published: (v.publishedTimeText || {}).simpleText || '',
        thumb: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${v.videoId}`
      });
    }
    for (const k in o) walk(o[k]);
  };
  walk(JSON.parse(m[1]));
  return out;
}

export function parseYtRss(xml) {
  return xml.split('<entry>').slice(1).map(e => {
    const id = (e.match(/<yt:videoId>([^<]+)/) || [])[1];
    return {
      id, title: strip((e.match(/<title>([\s\S]*?)<\/title>/) || [])[1]),
      channel: strip((e.match(/<name>([\s\S]*?)<\/name>/) || [])[1]),
      views: +((e.match(/views="(\d+)"/) || [])[1] || 0), published: (e.match(/<published>([^<]+)/) || [])[1] || '',
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}`
    };
  });
}

const unesc = s => (s || '').replace(/&amp;/g, '&');
export function parseReddit(j) {
  return ((j.data && j.data.children) || []).map(c => c.data).filter(Boolean).map(d => {
    let img = '';
    try { img = unesc(d.preview.images[0].resolutions.slice(-2)[0].url || d.preview.images[0].source.url); } catch (e) { }
    if (!img && d.media_metadata) { const m = Object.values(d.media_metadata)[0]; img = unesc((m && m.p && m.p.length && m.p[m.p.length - 1].u) || (m && m.s && m.s.u) || ''); }
    if (!img && /^https?:.*\.(jpe?g|png|webp|gif)$/i.test(d.url || '')) img = d.url;
    if (!img && /^https?:/.test(d.thumbnail || '')) img = d.thumbnail;
    return { id: d.id, title: d.title, sub: d.subreddit, url: 'https://www.reddit.com' + d.permalink, thumb: img, score: d.score || 0, comments: d.num_comments || 0, nsfw: !!d.over_18, time: new Date((d.created_utc || 0) * 1000).toISOString(), text: (d.selftext || '').slice(0, 300) };
  });
}
export function parsePinSearch(j) {
  const r = (j.resource_response || {}).data || {}; const res = Array.isArray(r) ? r : (r.results || []);
  return res.filter(x => x && x.images).map(x => ({
    id: x.id, title: x.grid_title || x.title || (x.description || '').slice(0, 120) || (x.rich_summary && x.rich_summary.display_name) || '',
    url: /^\d+$/.test(String(x.id)) ? `https://www.pinterest.com/pin/${x.id}/` : (x.link || `https://www.pinterest.com/pin/${x.id}/`),
    thumb: ((x.images['474x'] || x.images['236x'] || x.images.orig) || {}).url || '',
    saves: (x.aggregated_pin_data && x.aggregated_pin_data.aggregated_stats && x.aggregated_pin_data.aggregated_stats.saves) || x.repin_count || 0,
    reactions: Object.values(x.reaction_counts || {}).reduce((a, b) => a + b, 0), by: (x.pinner && x.pinner.username) || ''
  }));
}
export function parsePinRss(xml) {
  return xml.split('<item>').slice(1).map(e => {
    const desc = (e.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '';
    const dd = desc.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const img = (dd.match(/src="([^"]+)"/) || [])[1] || '';
    return { title: strip((e.match(/<title>([\s\S]*?)<\/title>/) || [])[1]) || strip(dd).slice(0, 120), url: strip((e.match(/<link>([\s\S]*?)<\/link>/) || [])[1]), thumb: img.replace('/236x/', '/474x/'), time: (e.match(/<pubDate>([^<]+)/) || [])[1] || '' };
  });
}
export function parseXSynd(html) {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) return [];
  const d = JSON.parse(m[1]); const ents = (((d.props || {}).pageProps || {}).timeline || {}).entries || [];
  return ents.map(e => e.content && e.content.tweet).filter(Boolean).map(t => {
    const media = ((t.extended_entities || t.entities || {}).media || []);
    const u = (t.user || {}).screen_name || '';
    return { id: t.id_str, text: t.full_text || t.text || '', url: `https://x.com/${u}/status/${t.id_str}`, thumb: media[0] ? media[0].media_url_https : '', likes: t.favorite_count || 0, rts: t.retweet_count || 0, nsfw: !!t.possibly_sensitive, time: t.created_at ? new Date(t.created_at).toISOString() : '', by: u, video: media.some(x => x.type !== 'photo') };
  });
}

// 조회수순 + 기간 필터 (YouTube 검색 sp 값)
const SP = { day: 'CAMSAggC', week: 'CAMSAggD', month: 'CAMSAggE', all: 'CAM%3D' };

export default {
  async fetch(req, env = {}) {
    const origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
    const u = new URL(req.url);
    try {
      if (u.pathname === '/media') {
        // 생성 결과 파일 중계 (공급자 CDN이 CORS를 안 줄 때만). 허용된 출처 + 허용된 호스트만.
        if (!ORIGIN_OK.test(origin)) return json({ error: 'origin not allowed' }, origin, 403);
        let t; try { t = new URL(u.searchParams.get('url') || ''); } catch (e) { return json({ error: 'bad url' }, origin, 400); }
        const okHost = t.protocol === 'https:' && MEDIA_HOSTS.some(h => t.hostname === h || t.hostname.endsWith('.' + h));
        if (!okHost) return json({ error: 'host not allowed' }, origin, 403);
        const r = await fetch(t.toString(), { headers: { 'User-Agent': UA } });
        if (!r.ok) return json({ error: 'upstream ' + r.status }, origin, 502);
        const len = +(r.headers.get('content-length') || 0); if (len > 80e6) return json({ error: 'too large' }, origin, 413);
        return new Response(r.body, { headers: { 'Content-Type': r.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'private, max-age=3600', ...cors(origin) } });
      }
      if (u.pathname === '/health') return json({ ok: true }, origin);
      if (u.pathname === '/arca') {
        const board = (u.searchParams.get('board') || 'aiart').replace(/[^a-z0-9_]/gi, '');
        const q = new URLSearchParams({ mode: u.searchParams.get('mode') || 'best', p: String(Math.min(10, +u.searchParams.get('p') || 1)) });
        const kw = u.searchParams.get('keyword'); if (kw) { q.set('target', 'all'); q.set('keyword', kw.slice(0, 60)); }
        return json({ items: parseArca(await get(`https://arca.live/b/${board}?${q}`)) }, origin);
      }
      if (u.pathname === '/yt') {
        const q = (u.searchParams.get('q') || '').slice(0, 80);
        if (!q) return json({ error: 'q 필요' }, origin, 400);
        const sp = SP[u.searchParams.get('period')] || SP.week;
        return json({ items: parseYtSearch(await get(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${sp}`)) }, origin);
      }
      if (u.pathname === '/ytrss') {
        let ch = (u.searchParams.get('channel') || '').trim();
        if (ch.startsWith('@')) {
          const page = await get(`https://www.youtube.com/@${encodeURIComponent(ch.slice(1))}`);
          ch = (page.match(/"externalId":"(UC[\w-]{22})"/) || page.match(/channel_id=(UC[\w-]{22})/) || [])[1] || '';
        }
        if (!/^UC[\w-]{22}$/.test(ch)) return json({ error: '채널 ID(UC…) 또는 @핸들이 필요해' }, origin, 400);
        return json({ items: parseYtRss(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch}`)) }, origin);
      }
      if (u.pathname === '/reddit') {
        const sub = (u.searchParams.get('sub') || '').replace(/[^\w]/g, ''), q = (u.searchParams.get('q') || '').slice(0, 80);
        const t = ['hour', 'day', 'week', 'month', 'year', 'all'].includes(u.searchParams.get('t')) ? u.searchParams.get('t') : 'week';
        const path = q ? (sub ? `/r/${sub}/search.json?restrict_sr=1&q=${encodeURIComponent(q)}&sort=top&t=${t}&limit=50` : `/search.json?q=${encodeURIComponent(q)}&sort=top&t=${t}&limit=50`)
          : `/r/${sub || 'all'}/top.json?t=${t}&limit=50`;
        let lastErr;
        for (const host of ['https://www.reddit.com', 'https://old.reddit.com', 'https://api.reddit.com']) {
          try { return json({ items: parseReddit(JSON.parse(await get(host + path.replace('.json', host.includes('api.') ? '' : '.json'), { 'Accept': 'application/json' }, 1))), via: host }, origin); } catch (e) { lastErr = e; }
        }
        throw lastErr;
      }
      if (u.pathname === '/pin') {
        const q = (u.searchParams.get('q') || '').slice(0, 80); if (!q) return json({ error: 'q 필요' }, origin, 400);
        const data = encodeURIComponent(JSON.stringify({ options: { query: q, scope: 'pins', page_size: 50, bookmarks: [] }, context: {} }));
        const src = encodeURIComponent('/search/pins/?q=' + encodeURIComponent(q));
        const txt = await get(`https://www.pinterest.com/resource/BaseSearchResource/get/?source_url=${src}&data=${data}`, { 'Accept': 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest', 'X-Pinterest-AppState': 'active', 'X-Pinterest-PWS-Handler': 'www/search/[scope].js', 'Referer': 'https://www.pinterest.com/' });
        return json({ items: parsePinSearch(JSON.parse(txt)) }, origin);
      }
      if (u.pathname === '/pinrss') {
        const user = (u.searchParams.get('user') || '').replace(/[^\w.-]/g, ''), board = (u.searchParams.get('board') || '').replace(/[^\w.-]/g, '');
        if (!user) return json({ error: 'user 필요' }, origin, 400);
        return json({ items: parsePinRss(await get(`https://www.pinterest.com/${user}/${board ? board + '.rss' : 'feed.rss'}`)) }, origin);
      }
      if (u.pathname === '/x') {
        const user = (u.searchParams.get('user') || '').replace(/[^\w]/g, ''); if (!user) return json({ error: 'user 필요' }, origin, 400);
        return json({ items: parseXSynd(await get(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${user}`)) }, origin);
      }
      if (u.pathname === '/xsearch') {
        if (!env.X_BEARER) return json({ error: 'X 검색은 Worker 비밀값 X_BEARER(X API 키)가 있어야 해. 지금은 계정 목록(/x)만 돼' }, origin, 501);
        const q = (u.searchParams.get('q') || '').slice(0, 200) + ' has:images -is:retweet';
        const api = `https://api.x.com/2/tweets/search/recent?max_results=50&query=${encodeURIComponent(q)}&tweet.fields=public_metrics,created_at,possibly_sensitive&expansions=attachments.media_keys,author_id&media.fields=url,preview_image_url&user.fields=username`;
        const j = JSON.parse(await get(api, { Authorization: 'Bearer ' + env.X_BEARER, Accept: 'application/json' }, 1));
        const media = Object.fromEntries(((j.includes || {}).media || []).map(m => [m.media_key, m.url || m.preview_image_url]));
        const users = Object.fromEntries(((j.includes || {}).users || []).map(x => [x.id, x.username]));
        return json({ items: (j.data || []).map(t => ({ id: t.id, text: t.text, by: users[t.author_id] || '', url: `https://x.com/${users[t.author_id] || 'i'}/status/${t.id}`, thumb: media[((t.attachments || {}).media_keys || [])[0]] || '', likes: (t.public_metrics || {}).like_count || 0, rts: (t.public_metrics || {}).retweet_count || 0, nsfw: !!t.possibly_sensitive, time: t.created_at })) }, origin);
      }
      return json({ error: 'not found' }, origin, 404);
    } catch (e) { return json({ error: String(e.message || e) }, origin, 502); }
  }
};
