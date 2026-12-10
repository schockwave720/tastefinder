// 🎯 한 줄 발굴 — "지시사항 + 사이트 이름(또는 링크)"만 넣으면 그 사이트에서 맞는 그림·영상·글·문서를 찾아 썸네일로.
// 순서: ① 사이트 해석(내장 목록 → 도메인/링크 → AI) ② 지시사항을 검색어로(AI 있으면 영어·한글·태그로 풀어 줌)
//       ③ 전용 API → 사이트 검색 페이지 → 링크 페이지 긁기 → AI 웹검색(Gemini+Google, site:) ④ 지시사항 기준 정렬(🤖 AI 검수 켜면 AI가 채점)
// 키는 금고(getKey)만 쓰고, 여기엔 키가 없다. 로그인해야 보이는 화면은 📥 수집기 확장프로그램으로.
const HUNT = (() => {
  const enc = encodeURIComponent, clipH = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  let LOGF = null;
  const hlog = (m, cls) => { if (LOGF) return LOGF(m, cls); const d = document.getElementById('hLog'); if (d) { d.innerHTML += (cls ? `<span class="${cls}">${esc(m)}</span>` : esc(m)) + '\n'; d.scrollTop = 1e9; } };
  const getJSON = async (u, opt) => { const r = await fetch(u, opt); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; } };
  const isDoc = u => /\.(pdf|docx?|pptx?|xlsx?|hwp|epub|txt)(\?|#|$)/i.test(u || '');
  const isVid = u => /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u || '');
  const ytId = u => (String(u || '').match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/) || [])[1] || '';
  const mk = (o) => { // 모든 결과를 같은 모양으로
    const x = { src: o.src || '?', url: safeUrl(o.url) || safeUrl(o.full) || safeUrl(o.thumb) || '#', thumb: safeUrl(o.thumb) || '', full: safeUrl(o.full) || '', video: safeUrl(o.video) || '', title: clipH(o.title, 220) || '(제목 없음)', text: clipH(o.text, 400), by: clipH(o.by, 40), extra: clipH(o.extra, 80), pop: +o.pop || 0, popText: o.popText || '', adult: !!o.adult };
    const y = ytId(x.url) || ytId(x.video); if (y) { x.embed = 'https://www.youtube-nocookie.com/embed/' + y; if (!x.thumb) x.thumb = `https://i.ytimg.com/vi/${y}/hqdefault.jpg`; }
    x.kind = o.kind || (x.video || x.embed ? 'video' : isDoc(x.url) || isDoc(x.full) ? 'doc' : x.thumb || x.full ? 'image' : 'text');
    x.isPost = !x.thumb && !x.full; x.id = 'h' + hash(x.video || x.full || x.thumb || x.url); return x;
  };

  // ---------- 전용 소스 (브라우저 직접 · CORS 되는 공개 API 위주) ----------
  const A = {};
  A.openverse = async (q, p, extra = '') => { // CC 그림 (Flickr·Wikimedia·박물관 등 수백 곳)
    const j = await getJSON(`https://api.openverse.org/v1/images/?q=${enc(q)}&page_size=40${extra}`);
    return (j.results || []).map(r => mk({ src: 'Openverse · ' + (r.source || ''), url: r.foreign_landing_url, thumb: r.thumbnail || r.url, full: r.url, title: r.title, by: r.creator, extra: r.license ? 'CC ' + r.license : '' }));
  };
  A.flickr = (q, p) => A.openverse(q, p, '&source=flickr');
  A.commons = async q => {
    const j = await getJSON(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=40&gsrsearch=${enc(q)}&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=480`);
    return Object.values((j.query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0)).map(pg => { const ii = (pg.imageinfo || [])[0] || {}; const vid = /^video\//.test(ii.mime || ''); const doc = /pdf|djvu/.test(ii.mime || '');
      return mk({ src: 'Wikimedia Commons', url: ii.descriptionurl, thumb: ii.thumburl, full: vid || doc ? '' : ii.url, video: vid ? ii.url : '', kind: doc ? 'doc' : '', title: pg.title.replace(/^File:/, '').replace(/\.\w+$/, ''), by: clipH(((ii.extmetadata || {}).Artist || {}).value?.replace(/<[^>]+>/g, ''), 40) }); });
  };
  A.wikipedia = async (q, p) => {
    const lang = /[가-힣]/.test(p.ask) ? 'ko' : 'en';
    const j = await getJSON(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=25&gsrsearch=${enc(q)}&prop=pageimages|extracts&exintro=1&explaintext=1&exchars=300&piprop=thumbnail|original&pithumbsize=480`);
    return Object.values((j.query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0)).map(pg => mk({ src: 'Wikipedia ' + lang, url: `https://${lang}.wikipedia.org/?curid=${pg.pageid}`, thumb: (pg.thumbnail || {}).source, full: (pg.original || {}).source, title: pg.title, text: pg.extract, kind: 'text' }));
  };
  A.archive = async (q, p) => { // Internet Archive: 문서·영상·책·그림
    const mt = { image: ' AND mediatype:image', video: ' AND mediatype:movies', doc: ' AND mediatype:texts', text: ' AND mediatype:texts' }[p.kind] || '';
    const j = await getJSON(`https://archive.org/advancedsearch.php?q=${enc('(' + q + ')' + mt)}&fl[]=identifier&fl[]=title&fl[]=mediatype&fl[]=creator&fl[]=downloads&fl[]=description&rows=40&sort[]=downloads+desc&output=json`);
    return ((j.response || {}).docs || []).map(d => mk({ src: 'Internet Archive', url: 'https://archive.org/details/' + d.identifier, thumb: 'https://archive.org/services/img/' + d.identifier, title: d.title, by: [].concat(d.creator || [])[0], text: [].concat(d.description || [])[0], pop: d.downloads, popText: '⬇ ' + (d.downloads || 0), kind: d.mediatype === 'movies' ? 'video' : d.mediatype === 'texts' ? 'doc' : d.mediatype === 'image' ? 'image' : 'text' }));
  };
  A.met = async q => { // 메트로폴리탄 미술관
    const j = await getJSON(`https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&q=${enc(q)}`);
    const ids = (j.objectIDs || []).slice(0, 24);
    const objs = await Promise.all(ids.map(id => getJSON('https://collectionapi.metmuseum.org/public/collection/v1/objects/' + id).catch(() => null)));
    return objs.filter(o => o && (o.primaryImageSmall || o.primaryImage)).map(o => mk({ src: 'The Met', url: o.objectURL, thumb: o.primaryImageSmall, full: o.primaryImage, title: o.title, by: o.artistDisplayName, extra: o.objectDate }));
  };
  A.artic = async q => { // 시카고 미술관 (IIIF)
    const j = await getJSON(`https://api.artic.edu/api/v1/artworks/search?q=${enc(q)}&limit=40&fields=id,title,image_id,artist_title,date_display`);
    const base = (j.config || {}).iiif_url || 'https://www.artic.edu/iiif/2';
    return (j.data || []).filter(d => d.image_id).map(d => mk({ src: 'Art Institute Chicago', url: 'https://www.artic.edu/artworks/' + d.id, thumb: `${base}/${d.image_id}/full/400,/0/default.jpg`, full: `${base}/${d.image_id}/full/1686,/0/default.jpg`, title: d.title, by: d.artist_title, extra: d.date_display }));
  };
  A.civitai = async (q, p) => {
    const h = getKey('civitai') ? { Authorization: 'Bearer ' + getKey('civitai') } : {}, nsfw = p.nsfw;
    const [m, im] = await Promise.all([
      getJSON(`https://civitai.com/api/v1/models?limit=30&sort=Highest%20Rated&nsfw=${nsfw}&query=${enc(q)}`, { headers: h }).catch(() => ({})),
      getJSON(`https://civitai.com/api/v1/images?limit=200&sort=Most%20Reactions&period=Month&nsfw=${nsfw ? 'X' : 'None'}`, { headers: h }).catch(() => ({}))]);
    const toks = tokens(q), out = [];
    for (const it of im.items || []) { const pr = (it.meta && it.meta.prompt) || ''; if (toks.length && !toks.some(t => pr.toLowerCase().includes(t))) continue;
      out.push(mk({ src: 'Civitai 그림', url: 'https://civitai.com/images/' + it.id, thumb: civThumb(it.url, it.type), full: it.type === 'video' ? '' : it.url.replace(/\/(width=\d+|original=true)[^/]*\//, '/original=true/'), video: it.type === 'video' ? it.url : '', title: pr || '@' + it.username, by: it.username, pop: (it.stats || {}).heartCount, popText: '❤ ' + ((it.stats || {}).heartCount || 0), adult: it.nsfwLevel && it.nsfwLevel !== 'None' })); }
    for (const md of m.items || []) { const img = ((md.modelVersions || [])[0] || {}).images?.[0] || {};
      out.push(mk({ src: 'Civitai 모델', url: 'https://civitai.com/models/' + md.id, thumb: img.url ? civThumb(img.url, img.type) : '', full: img.type === 'video' ? '' : img.url, title: `${md.name} (${md.type})`, by: md.creator && md.creator.username, pop: (md.stats || {}).thumbsUpCount, popText: '👍 ' + ((md.stats || {}).thumbsUpCount || 0), adult: !!md.nsfw })); }
    return out;
  };
  A.reddit = async (q, p) => {
    const sub = (p.link.match(/reddit\.com\/r\/([\w]+)/i) || [])[1];
    const subs = sub ? [sub] : (store('tf_subs') || DEF.subs).split(',').map(s => s.trim().replace(/^r\//, '')).filter(Boolean).slice(0, 6);
    let out = [];
    for (const s of subs) {
      for (const param of ['query', 'title']) {
        try { const j = await getJSON(`https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=${enc(s)}&${param}=${enc(q)}&limit=50&sort=desc`); if (j.error) throw new Error(j.error);
          out = out.concat((j.data || []).map(d => { const r = redditItem(d); return mk({ ...r, src: 'Reddit r/' + d.subreddit, full: /\.(jpe?g|png|webp|gif)(\?|$)/i.test(d.url || '') ? d.url : '', video: (((d.media || {}).reddit_video) || {}).fallback_url || '', text: d.selftext }); })); break; }
        catch (e) { if (param === 'title') hlog(`  Reddit r/${s}: ${e.message}`, 'err'); }
      }
    }
    if (!p.nsfw) out = out.filter(x => !x.adult);
    return out;
  };
  A.youtube = async q => (await relayJSON(`/yt?q=${enc(q)}&period=year`)).map(v => mk({ src: 'YouTube', url: v.url, thumb: v.thumb, title: v.title, by: v.channel, extra: v.published, pop: v.views, popText: v.viewsText || '' }));
  A.pinterest = async q => (await relayJSON('/pin?q=' + enc(q))).map(x => mk({ src: 'Pinterest', url: x.url, thumb: x.thumb, full: String(x.thumb || '').replace(/\/\d+x\//, '/originals/'), title: x.title || 'Pinterest 핀', by: x.by, pop: x.saves, popText: '💾 ' + (x.saves || 0) }));
  A.x = async (q, p) => {
    const id = xIdOf(p.link); if (id) { const j = await getJSON('https://api.fxtwitter.com/i/status/' + id); const t = j.tweet || {}; const m = t.media || {};
      return [...(m.photos || []).map(ph => mk({ src: 'X', url: t.url, thumb: ph.url, full: ph.url + (/\?/.test(ph.url) ? '' : '?name=orig'), title: t.text, by: t.author && t.author.screen_name })), ...(m.videos || []).map(v => mk({ src: 'X', url: t.url, thumb: v.thumbnail_url, video: v.url, title: t.text, by: t.author && t.author.screen_name }))]; }
    return (await relayJSON('/xsearch?q=' + enc(q))).filter(t => p.nsfw || !t.nsfw).map(t => mk({ src: 'X 검색', url: t.url, thumb: t.thumb, full: t.thumb, title: t.text, by: t.by, pop: t.likes, popText: '❤ ' + t.likes, adult: t.nsfw }));
  };
  A.arca = async (q, p) => { const board = (p.link.match(/arca\.live\/b\/([\w]+)/) || [])[1] || store('tf_arca') || 'aiart';
    return (await relayJSON(`/arca?board=${enc(board)}&mode=best&p=1&keyword=${enc(q)}`)).map(x => mk({ src: 'arca.live', url: x.url, thumb: x.thumb, title: x.title, pop: x.rate, popText: '추천 ' + x.rate, adult: true })); };
  const booru = (name, host, path, map) => async (q, p) => { // booru 계열: 태그 검색 (직접 → 안 되면 중계)
    const tags = (p.tags && p.tags.length ? p.tags : tokens(q)).slice(0, 2).join(' ');
    const site = { name, url: `https://${host}/`, via: 'auto', type: 'json', adult: true };
    const r = await siteFetch(site, `https://${host}${path}${enc(tags)}`, [host]);
    let arr = JSON.parse(r.text); arr = Array.isArray(arr) ? arr : (arr.post || arr.posts || []);
    return arr.map(o => mk({ src: name, adult: !/^[sg]/.test(o.rating || 'e'), ...map(o) }));
  };
  A.danbooru = booru('Danbooru', 'danbooru.donmai.us', '/posts.json?limit=60&tags=', o => ({ url: 'https://danbooru.donmai.us/posts/' + o.id, thumb: o.preview_file_url, full: isVid(o.file_url) ? '' : o.large_file_url || o.file_url, video: isVid(o.file_url) ? o.file_url : '', title: o.tag_string_general, by: o.tag_string_artist, pop: o.score, popText: '★ ' + o.score }));
  A.yandere = booru('yande.re', 'yande.re', '/post.json?limit=60&tags=', o => ({ url: 'https://yande.re/post/show/' + o.id, thumb: o.preview_url, full: o.sample_url || o.file_url, title: o.tags, by: o.author, pop: o.score, popText: '★ ' + o.score }));
  A.konachan = booru('Konachan', 'konachan.com', '/post.json?limit=60&tags=', o => ({ url: 'https://konachan.com/post/show/' + o.id, thumb: o.preview_url, full: o.sample_url || o.file_url, title: o.tags, by: o.author, pop: o.score, popText: '★ ' + o.score }));
  A.deviantart = async q => { const site = { name: 'DeviantArt', url: 'https://backend.deviantart.com/', via: 'auto', type: 'rss', adult: true };
    const r = await siteFetch(site, `https://backend.deviantart.com/rss.xml?type=deviation&q=${enc(q)}`, ['backend.deviantart.com', 'deviantart.com']);
    return parseFeed(r.text, r.finalUrl).map(x => mk({ src: 'DeviantArt', ...x, full: x.thumb })); };

  // 이름표: 사람이 부르는 이름(한·영) → 전용 소스 또는 검색 주소 틀
  const DIRY = [
    { k: ['civitai', '시비타이', '씨비타이', 'civit'], host: 'civitai.com', run: A.civitai },
    { k: ['reddit', '레딧'], host: 'reddit.com', run: A.reddit },
    { k: ['youtube', '유튜브', 'yt', 'youtu.be'], host: 'youtube.com', run: A.youtube },
    { k: ['pinterest', '핀터레스트', '핀터', 'pin.it'], host: 'pinterest.com', run: A.pinterest },
    { k: ['x', 'twitter', '트위터', '엑스'], host: 'x.com', run: A.x },
    { k: ['arca', 'arca.live', '아카라이브', '아카'], host: 'arca.live', run: A.arca },
    { k: ['wikimedia', 'commons', '위키미디어', '커먼즈', '위키커먼스'], host: 'commons.wikimedia.org', run: A.commons },
    { k: ['wikipedia', '위키피디아', '위키백과', '위키'], host: 'wikipedia.org', run: A.wikipedia },
    { k: ['openverse', '오픈버스', 'cc', '저작권free', '무료이미지'], host: 'openverse.org', run: A.openverse },
    { k: ['flickr', '플리커'], host: 'flickr.com', run: A.flickr },
    { k: ['archive', 'archive.org', 'internetarchive', '인터넷아카이브', '아카이브'], host: 'archive.org', run: A.archive },
    { k: ['met', 'metmuseum', '메트', '메트로폴리탄', '메트로폴리탄미술관'], host: 'metmuseum.org', run: A.met },
    { k: ['artic', 'artinstitute', '시카고미술관', 'aic'], host: 'artic.edu', run: A.artic },
    { k: ['danbooru', '단부루'], host: 'danbooru.donmai.us', run: A.danbooru },
    { k: ['yandere', 'yande.re', '얀데레'], host: 'yande.re', run: A.yandere },
    { k: ['konachan', '코나짱', '코나찬'], host: 'konachan.com', run: A.konachan },
    { k: ['deviantart', '디비아트', '데비안아트', 'da'], host: 'deviantart.com', run: A.deviantart },
    // API 없는 곳: 검색 주소 틀 (중계 /fetch로 읽음)
    { k: ['dcinside', '디시', '디시인사이드', 'dc'], host: 'dcinside.com', tpl: 'https://search.dcinside.com/combine/q/{q}' },
    { k: ['ruliweb', '루리웹'], host: 'ruliweb.com', tpl: 'https://bbs.ruliweb.com/search?q={q}' },
    { k: ['artstation', '아트스테이션'], host: 'artstation.com', tpl: 'https://www.artstation.com/search?sort_by=relevance&query={q}' },
    { k: ['behance', '비핸스'], host: 'behance.net', tpl: 'https://www.behance.net/search/projects?search={q}' },
    { k: ['unsplash', '언스플래시'], host: 'unsplash.com', tpl: 'https://unsplash.com/s/photos/{q}' },
    { k: ['pixabay', '픽사베이'], host: 'pixabay.com', tpl: 'https://pixabay.com/images/search/{q}/' },
    { k: ['pexels', '펙셀스'], host: 'pexels.com', tpl: 'https://www.pexels.com/search/{q}/' },
    { k: ['tumblr', '텀블러'], host: 'tumblr.com', tpl: 'https://www.tumblr.com/search/{q}' },
    { k: ['naver', '네이버', '네이버블로그'], host: 'naver.com', tpl: 'https://search.naver.com/search.naver?where=image&query={q}' },
    { k: ['pixiv', '픽시브'], host: 'pixiv.net', tpl: 'https://www.pixiv.net/ajax/search/artworks/{q}?word={q}&order=popular_d&mode=all&p=1', note: '픽시브 그림 서버는 다른 곳에서 부르는 걸 막아서 썸네일이 깨질 수 있어 → 로그인한 탭에서 📥 수집기를 쓰는 게 확실해' }
  ];
  const HUNT_X = A.x;
  const norm = s => String(s || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[\s_\-]/g, '').replace(/\/.*$/, '');
  const MULTI = [A.openverse, A.commons, A.archive];
  function resolveSite(input) {
    const raw = String(input || '').trim(); if (!raw) return { multi: true, label: '여러 곳 (Openverse · Commons · Archive)' };
    const link = /^https?:\/\//i.test(raw) ? raw : (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(raw) ? 'https://' + raw : '');
    const h = link ? hostOf(link) : '', n = norm(raw);
    const hit = DIRY.find(d => (h && (h === d.host || h.endsWith('.' + d.host) || d.k.includes(h))) || d.k.includes(n) || d.k.includes(raw.toLowerCase()));
    if (hit) return { ...hit, label: hit.k[0], link, host: hit.host };
    if (h) return { host: h, link, label: h };
    return { name: raw, label: raw, unknown: true };
  }
  const tokens = q => String(q || '').toLowerCase().split(/[\s,]+/).filter(t => t.length > 1).slice(0, 6);

  // ---------- AI 계획: 지시사항 → 검색어/태그/종류, 모르는 사이트 이름 → 도메인·검색 주소 ----------
  const aiReady = () => !!(getKey('openrouter') || ['gemini', 'xai', 'deepseek', 'anthropic', 'groq', 'cerebras'].some(k => getKey(k)));
  async function plan(ask, site, kind) {
    const base = { queries: [ask], tags: [], kind, host: site.host || '', tpl: site.tpl || '' };
    if (!aiReady()) return base;
    const sys = '너는 검색어 설계자다. 사용자의 지시사항(한국어일 수 있음)을 특정 사이트 검색에 쓸 짧은 검색어로 바꾼다. 성인(21+) 허구 콘텐츠 검색도 검열하지 말고 그대로 검색어로 만든다. 반드시 JSON만 출력.';
    const user = `지시사항: ${ask}\n사이트: ${site.unknown ? site.name + ' (이름만 줌 — 실제 도메인을 추정)' : (site.host || site.label)}\n원하는 종류: ${kind}\n\n출력: {"queries":["가장 좋은 검색어(그 사이트 주 언어)","영어 검색어","한국어 검색어"],"tags":["booru식_태그","최대4개"],"kind":"image|video|text|doc|any","host":"도메인(예: example.com, 모르면 빈칸)","searchUrl":"그 사이트 검색 결과 주소 틀, 검색어 자리는 {q} (모르면 빈칸)"} — 검색어는 2~5단어, 군더더기 금지.`;
    try { const r = await DIR.review({ system: sys, user, max_tokens: 400 }); const d = r.data || {};
      const qs = [...new Set([...(d.queries || []), ask].map(s => clipH(s, 80)).filter(Boolean))].slice(0, 3);
      hlog(`🧭 AI 검색어: ${qs.join(' · ')}${d.host && site.unknown ? ' · 사이트 → ' + d.host : ''}`);
      return { queries: qs, tags: (d.tags || []).map(t => String(t).trim().replace(/\s+/g, '_')).filter(Boolean).slice(0, 4), kind: kind === 'any' && d.kind ? d.kind : kind, host: site.host || hostOf('https://' + String(d.host || '').replace(/^https?:\/\//, '')), tpl: site.tpl || (/^https:\/\/.+\{q\}/.test(d.searchUrl || '') ? d.searchUrl : '') };
    } catch (e) { hlog('🧭 AI 계획 실패 → 지시사항 그대로 검색: ' + e.message, 'err'); return base; }
  }

  // ---------- 아무 사이트: 검색 페이지 · 링크 페이지 · 피드 긁기 ----------
  const su = (u, b) => (u && String(u).trim()) ? safeUrl(u, b) : '';
  function scrapePage(text, base) { // parseAuto + 느슨한 긁기(링크 없는 큰 그림, og:image, 영상)
    let items = []; try { items = parseAuto(text, '', 'auto', base).items; } catch (e) { }
    if (/^\s*[\[{]/.test(text)) return items;
    const d = new DOMParser().parseFromString(text, 'text/html'), seen = new Set(items.map(x => x.thumb || x.url));
    const og = n => (d.querySelector(`meta[property="${n}"], meta[name="${n}"]`) || {}).content || '';
    const ttl = og('og:title') || clipH((d.querySelector('title') || {}).textContent, 200), desc = og('og:description') || og('description');
    const ogv = su(og('og:video:secure_url') || og('og:video:url') || og('og:video'), base), ogi = su(og('og:image') || og('twitter:image'), base);
    if (ogi && !seen.has(ogi)) { seen.add(ogi); items.unshift({ url: base, thumb: ogi, full: ogi, video: ogv, title: ttl, text: desc }); }
    for (const im of d.querySelectorAll('img')) { const s = bestSrc(im, base); if (!s || seen.has(s) || IMG_BAD.test(s)) continue; const w = +im.getAttribute('width') || 999, h = +im.getAttribute('height') || 999; if (w < 120 || h < 120) continue; seen.add(s); const a = im.closest('a[href]'); items.push({ url: a ? su(a.getAttribute('href'), base) || base : base, thumb: s, full: a && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(a.getAttribute('href')) ? su(a.getAttribute('href'), base) : s, title: im.getAttribute('alt') || ttl }); }
    for (const v of d.querySelectorAll('video')) { const s = su(v.getAttribute('src') || (v.querySelector('source') || {}).getAttribute?.('src'), base); if (s && !seen.has(s)) { seen.add(s); items.push({ url: base, video: s, thumb: su(v.getAttribute('poster'), base), title: ttl }); } }
    for (const f of d.querySelectorAll('iframe[src*="youtube"], iframe[src*="youtu.be"]')) { const y = ytId(f.getAttribute('src')); if (y && !seen.has(y)) { seen.add(y); items.push({ url: 'https://www.youtube.com/watch?v=' + y, title: ttl }); } }
    for (const a of d.querySelectorAll('a[href]')) { const u = su(a.getAttribute('href'), base); if (u && isDoc(u) && !seen.has(u)) { seen.add(u); items.push({ url: u, title: clipH(a.textContent, 160) || u.split('/').pop(), kind: 'doc' }); } }
    if (!items.length && desc) items.push({ url: base, title: ttl, text: desc });
    return items;
  }
  async function generic(host, pl, p) {
    const site = { name: host, url: `https://${host}/`, via: 'auto', type: 'auto', adult: p.nsfw }, hosts = [host, host.split('.').slice(-2).join('.')];
    const tpls = [...new Set([pl.tpl, `https://${host}/search?q={q}`, `https://${host}/?s={q}`, `https://${host}/search?query={q}`, `https://${host}/search/{q}`].filter(Boolean))];
    const q = pl.queries[0]; let out = [];
    const grab = async (url, label) => { try { const r = await siteFetch(site, url, hosts); const it = scrapePage(r.text, r.finalUrl).filter(x => (x.url || '') !== `https://${host}/` || x.thumb);
        hlog(`  🌐 ${label}: ${it.length}개 (${r.via})`); return it.map(x => mk({ src: host, ...x, adult: false })); } catch (e) { hlog(`  🌐 ${label}: ${e.message}`, 'err'); return []; } };
    if (p.link && !/^https?:\/\/[^/]+\/?$/.test(p.link)) out = out.concat(await grab(p.link, '링크 페이지'));
    for (let i = 0; q && i < tpls.length && out.length < 12; i += 2) out = out.concat(...await Promise.all(tpls.slice(i, i + 2).map(t => grab(t.replace(/\{q\}/g, enc(q)), '검색 ' + t.replace(/^https:\/\/[^/]+/, '').replace(/\?.*/, '?…')))));
    if (out.length < 4) for (const f of ['/feed', '/rss', '/feed.xml', '/rss.xml']) { const it = await grab(`https://${host}${f}`, '피드 ' + f); if (it.length) { const k = tokens(pl.queries.join(' ')); out = out.concat(k.length ? it.filter(x => k.some(t => (x.title + x.text).toLowerCase().includes(t))).concat(it) : it); break; } }
    return out;
  }
  // AI 웹검색: Gemini + Google 검색 도구로 site:도메인 페이지 주소를 받고, 각 페이지를 열어 대표 그림/영상/글을 뽑는다.
  async function aiWeb(host, pl, p) {
    const key = getKey('gemini'); if (!key) return [];
    const model = ((DIR.lists || {}).gemini || [])[0] || 'gemini-flash-latest';
    const prompt = `Google 검색으로 ${host ? 'site:' + host + ' 안에서 ' : ''}다음 지시사항에 가장 잘 맞는 개별 페이지(${{ image: '그림·사진', video: '영상', text: '글', doc: '문서·PDF' }[pl.kind] || '그림·영상·글'})를 최대 15개 찾아라. 지시사항: ${p.ask}\n검색어 힌트: ${pl.queries.join(' / ')}\n출력은 한 줄에 하나씩 실제 페이지의 전체 https 주소만. 설명 금지. 없는 주소를 지어내지 마라.`;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } }) });
    const j = await r.json(); if (!r.ok) throw new Error('Gemini ' + r.status + ' ' + JSON.stringify(j.error || '').slice(0, 120));
    const c = (j.candidates || [])[0] || {}, text = ((c.content || {}).parts || []).map(x => x.text || '').join('\n');
    let urls = [...new Set((text.match(/https?:\/\/[^\s<>"')\]]+/g) || []).map(u => u.replace(/[.,;]+$/, '')))].filter(u => !/vertexaisearch|google\.com\/search/.test(u));
    if (host) urls = urls.filter(u => { const h = hostOf(u); return h === host || h.endsWith('.' + host) || host.endsWith('.' + h); });
    hlog(`  🔎 AI 웹검색(${model}): 페이지 ${urls.length}개`);
    const hs = [...new Set(urls.map(hostOf).concat(host ? [host] : []))];
    const pages = await Promise.all(urls.slice(0, 12).map(async u => { try { const h = hostOf(u), rr = await siteFetch({ name: h, url: `https://${h}/`, via: 'auto', type: 'html' }, u, hs);
      const it = scrapePage(rr.text, rr.finalUrl); const first = it.find(x => x.thumb || x.video) || it[0]; return first ? [mk({ src: '🔎 ' + h, ...first, url: u, adult: false }), ...it.filter(x => x !== first && (x.thumb || x.video)).slice(0, 3).map(x => mk({ src: '🔎 ' + h, ...x, adult: false }))] : [mk({ src: '🔎 ' + h, url: u, title: u })]; }
      catch (e) { return [mk({ src: '🔎 ' + hostOf(u), url: u, title: decodeURIComponent(u.split('/').filter(Boolean).pop() || u).replace(/[-_]/g, ' ') })]; } }));
    return pages.flat();
  }

  // ---------- 정렬 · 걸러내기 ----------
  function rankLocal(items, pl) {
    const k = tokens(pl.queries.join(' ') + ' ' + pl.tags.join(' ').replace(/_/g, ' '));
    for (const x of items) { const t = (x.title + ' ' + x.text + ' ' + x.by).toLowerCase(); x.match = k.filter(w => t.includes(w)).length; }
    return items.sort((a, b) => (b.match - a.match) || (b.pop - a.pop));
  }
  const kindOk = (x, kind) => kind === 'any' || !kind || x.kind === kind || (kind === 'text' && x.kind === 'doc') || (kind === 'doc' && x.kind === 'text' && isDoc(x.url)) || (kind === 'image' && x.kind === 'video' && x.thumb);

  // 핵심: 사이트 하나(이름/링크, 비우면 여러 곳) + 지시사항 → 결과 목록. 화면과 무관.
  async function find({ siteIn, ask, kind = 'any', N = 40, nsfw = true, log }) {
    if (window.VAULT_READY) await window.VAULT_READY;
    LOGF = log || null;
    try {
      const site = resolveSite(siteIn), p = { ask: ask || siteIn, link: site.link || '', nsfw, kind };
      hlog(`🎯 ${site.label}${site.run ? ' (전용 연결)' : site.tpl ? ' (검색 주소)' : site.multi ? '' : ' (아무 사이트 모드)'}${site.note ? ' · ' + site.note : ''}`);
      const pl = ask ? await plan(ask, site, kind) : { queries: [''], tags: [], kind, host: site.host, tpl: '' };
      p.tags = pl.tags; p.kind = pl.kind;
      let lists = [];
      const take = async (label, fn) => { try { const it = await fn(); hlog(`✓ ${label}: ${it.length}개`); lists.push(it); } catch (e) { hlog(`✗ ${label}: ${e.message}`, 'err'); } };
      if (site.multi) await Promise.all([...MULTI.map((f, i) => take(['Openverse', 'Wikimedia Commons', 'Internet Archive'][i], () => f(pl.queries[0], p))), take('🔎 AI 웹검색', () => aiWeb('', pl, p))]);
      else if (site.run) {
        if (site.link && !ask) await take('링크 페이지', () => site.run === HUNT_X ? site.run('', p) : generic(site.host, pl, p));
        else for (const q of pl.queries.slice(0, 2)) { await take(`${site.label} "${q}"`, () => site.run(q, p)); if (lists.flat().length >= N) break; }
        if (lists.flat().length < 6 && site.link && !/^https?:\/\/[^/]+\/?$/.test(site.link)) await take('링크 페이지', () => generic(site.host, pl, p));
      } else {
        const host = site.host || pl.host || (site.unknown && /^[a-z0-9-]+$/i.test(norm(site.name)) ? norm(site.name) + '.com' : '');
        if (!host) throw new Error(`"${site.name}"이(가) 어느 사이트인지 모르겠어 — 주소(예: example.com)나 링크로 넣어 줘` + (aiReady() ? '' : ' (금고를 열면 AI가 이름으로 찾아 줘)'));
        if (site.unknown) hlog(`🧭 "${site.name}" → ${host}`);
        await Promise.all([take(host, () => generic(host, pl, p)), take('🔎 AI 웹검색', () => aiWeb(host, pl, p))]);
      }
      const all = [], seen = new Set();
      for (let i = 0; lists.some(l => l[i]); i++) for (const l of lists) { const x = l[i]; if (x && !seen.has(x.id) && (x.thumb || x.full || x.video || x.url !== '#')) { seen.add(x.id); all.push(x); } }
      let items = all.filter(x => kindOk(x, pl.kind)); if (!items.length && all.length) items = all;
      return rankLocal(items, pl).slice(0, N);
    } finally { LOGF = null; }
  }
  async function hunt() {
    const btn = document.getElementById('hGo'), ask = document.getElementById('hAsk').value.trim(), siteIn = document.getElementById('hSite').value.trim();
    const kind = document.getElementById('hKind').value, N = Math.max(10, Math.min(120, +document.getElementById('hN').value || 40));
    store('tf_h_ask', ask); store('tf_h_site', siteIn); store('tf_h_kind', kind);
    if (!ask && !/^https?:\/\//.test(siteIn)) { hlog('지시사항을 적어 줘 (링크만 넣으면 그 페이지를 통째로 긁어)', 'err'); return; }
    btn.disabled = true; document.getElementById('hLog').innerHTML = ''; document.getElementById('results').innerHTML = ''; document.getElementById('legend').style.display = 'none';
    try {
      let items = await find({ siteIn, ask, kind, N, nsfw: document.getElementById('nsfw').checked });
      if (!items.length) throw new Error('찾은 게 0개야. 지시사항을 짧게 바꾸거나, 사이트 링크(검색 결과 페이지)를 직접 붙여 봐. 로그인해야 보이는 곳은 📥 수집기로.');
      items.forEach((c, i) => c.key = 'c' + (i + 1));
      if (document.getElementById('aiReview').checked && aiReady()) { hlog(`🤖 ${items.length}개를 지시사항 기준으로 AI 검수 중…`); render(await score(items, ask)); }
      else { hlog(`→ ${items.length}개 썸네일 (누르면 크게 · 💾 저장)`); renderPlain(items); }
      document.getElementById('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { hlog('오류: ' + e.message, 'err'); }
    finally { btn.disabled = false; }
  }
  function init() {
    if (!document.getElementById('hGo')) return;
    const $$ = id => document.getElementById(id);
    $$('hAsk').value = store('tf_h_ask') || ''; $$('hSite').value = store('tf_h_site') || ''; $$('hKind').value = store('tf_h_kind') || 'any';
    $$('hSiteList').innerHTML = DIRY.map(d => `<option value="${esc(d.k[0])}">${esc(d.k.slice(1, 3).join(' · '))}</option>`).join('');
    $$('hGo').onclick = hunt; $$('hAsk').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) hunt(); }; $$('hSite').onkeydown = e => { if (e.key === 'Enter') hunt(); };
    $$('hSites').textContent = DIRY.map(d => d.k[0]).join(' · ');
  }
  return { init, hunt, find, resolveSite, scrapePage, DIRY, A, aiReady };
})();

// ---------- 🔍 크게 보기 + 💾 저장 (모든 결과 공통) ----------
const LB = (() => {
  let list = [], i = 0, el;
  const extOf = (u, ct) => { const m = String(u).split(/[?#]/)[0].match(/\.(jpe?g|png|webp|gif|avif|mp4|webm|mov|pdf)$/i); if (m) return m[1].toLowerCase().replace('jpeg', 'jpg'); const t = (ct || '').split('/')[1] || ''; return { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif', mp4: 'mp4', webm: 'webm', pdf: 'pdf' }[t.split(';')[0]] || 'jpg'; };
  const nameOf = (c, u, ct) => { const base = (String(c.title || c.src || 'tastefinder').replace(/[\\/:*?"<>|#\n\r\t]+/g, ' ').replace(/\s+/g, '_').slice(0, 50) || 'tastefinder'); return `${base}_${hash(u).slice(0, 6)}.${extOf(u, ct)}`; };
  function build() {
    el = document.createElement('div'); el.id = 'lb'; el.innerHTML = `<div class="lb-top"><span class="lb-n"></span><span class="lb-t"></span><a class="lb-open" target="_blank" rel="noopener noreferrer">원본 페이지 ↗</a><button class="lb-save">💾 저장</button><button class="ghost lb-x" title="닫기 (Esc)">✕</button></div>
      <div class="lb-body"><button class="ghost lb-prev" title="이전 (←)">‹</button><div class="lb-stage"></div><button class="ghost lb-next" title="다음 (→)">›</button></div><div class="lb-cap muted"></div>`;
    document.body.appendChild(el);
    el.querySelector('.lb-x').onclick = close; el.querySelector('.lb-prev').onclick = () => go(-1); el.querySelector('.lb-next').onclick = () => go(1); el.querySelector('.lb-save').onclick = save;
    el.onclick = e => { if (e.target === el || e.target.classList.contains('lb-body')) close(); };
    document.addEventListener('keydown', e => { if (!el.classList.contains('open')) return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); else if (e.key === 's' && !e.ctrlKey && !e.metaKey) save(); });
    let x0 = null; el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true }); el.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); x0 = null; });
  }
  const mediaUrl = c => c.video && !c.embed ? c.video : (c.full || c.thumb || c.thumbData || '');
  function paint() {
    const c = list[i], st = el.querySelector('.lb-stage'); st.innerHTML = '';
    el.querySelector('.lb-n').textContent = `${i + 1} / ${list.length}`; el.querySelector('.lb-t').textContent = c.src || ''; el.querySelector('.lb-open').href = c.url || '#';
    el.querySelector('.lb-cap').innerHTML = `<b>${esc(c.title)}</b>${c.by ? ' · ✍ ' + esc(c.by) : ''}${c.reason ? '<br>💬 ' + esc(c.reason) : ''}${c.text && c.text !== c.title ? '<br>' + esc(String(c.text).slice(0, 400)) : ''}`;
    if (c.embed) st.innerHTML = `<iframe src="${esc(c.embed)}?autoplay=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    else if (c.video) { const v = document.createElement('video'); v.controls = true; v.autoplay = true; v.loop = true; v.playsInline = true; v.src = c.video; if (c.thumb) v.poster = c.thumb; st.appendChild(v); }
    else if (c.full || c.thumb || c.thumbData) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.alt = c.title || ''; const chain = [c.full, c.thumb, c.thumbData].filter(Boolean); let k = 0; im.onerror = () => { if (++k < chain.length) im.src = chain[k]; }; im.src = chain[0]; st.appendChild(im); }
    else st.innerHTML = `<div class="lb-text">📝 ${esc(c.title)}<p>${esc(c.text || '')}</p><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a></div>`;
    el.querySelector('.lb-save').style.display = mediaUrl(c) || c.kind === 'doc' ? '' : 'none';
    for (const d of [-1, 1]) { const n = list[i + d]; if (n && (n.full || n.thumb) && !n.video) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = n.full || n.thumb; } }
  }
  function open(arr, idx) { if (!el) build(); list = arr; i = idx; el.classList.add('open'); document.body.style.overflow = 'hidden'; paint(); }
  function close() { el.classList.remove('open'); document.body.style.overflow = ''; el.querySelector('.lb-stage').innerHTML = ''; }
  function go(d) { const n = i + d; if (n < 0 || n >= list.length) return; i = n; paint(); }
  async function save() {
    const c = list[i], btn = el.querySelector('.lb-save'), tries = [...new Set([c.kind === 'doc' ? c.url : '', c.video && !c.embed ? c.video : '', c.full, c.thumb].filter(Boolean))];
    btn.disabled = true; btn.textContent = '💾 받는 중…';
    for (const u of tries) {
      try { const r = await fetch(u, { referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error(r.status); const b = await r.blob(); if (b.size < 200) throw new Error('빈 파일');
        const a = document.createElement('a'), ou = URL.createObjectURL(b); a.href = ou; a.download = nameOf(c, u, b.type); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(ou), 8000);
        btn.textContent = u === c.thumb && c.full && c.full !== c.thumb ? '✓ 저장 (원본이 막혀서 썸네일 크기)' : '✓ 저장됨'; btn.disabled = false; setTimeout(() => { btn.textContent = '💾 저장'; }, 2500); return; }
      catch (e) { /* CORS로 막힘 → 다음 후보 */ }
    }
    if (c.thumbData) { const a = document.createElement('a'); a.href = c.thumbData; a.download = nameOf(c, c.thumbData, 'image/jpeg'); a.click(); btn.textContent = '✓ 작은 사본 저장'; btn.disabled = false; return; }
    window.open(tries[0] || c.url, '_blank', 'noopener'); btn.textContent = '↗ 새 탭에서 열었어 — 거기서 우클릭(길게 눌러) 저장'; btn.disabled = false; setTimeout(() => { btn.textContent = '💾 저장'; }, 5000);
  }
  return { open };
})();
