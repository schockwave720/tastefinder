// tastefinder-relay — Cloudflare Worker (배포 안 됨). 비밀값 없음.
// 브라우저가 CORS 때문에 직접 못 읽는 곳(arca.live, YouTube)을 대신 읽어 JSON으로 돌려준다.
// 허용 목록 밖 주소는 안 읽는다(열린 프록시 아님).
//   GET /health
//   GET /arca?board=aiart&mode=best&keyword=&p=1     → {items:[{title,url,thumb,views,rate,comments,time}]}
//   GET /yt?q=검색어&period=day|week|month            → {items:[{id,title,channel,views,published,thumb,url}]}  (조회수순)
//   GET /ytrss?channel=UCxxxx 또는 @handle            → {items:[...]}
const ORIGIN_OK = /^(https:\/\/schockwave720\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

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

// 조회수순 + 기간 필터 (YouTube 검색 sp 값)
const SP = { day: 'CAMSAggC', week: 'CAMSAggD', month: 'CAMSAggE', all: 'CAM%3D' };

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
    const u = new URL(req.url);
    try {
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
      return json({ error: 'not found' }, origin, 404);
    } catch (e) { return json({ error: String(e.message || e) }, origin, 502); }
  }
};
