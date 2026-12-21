// 🎯 한 줄 발굴 — "지시사항 + 사이트 이름(또는 링크)"만 넣으면 그 사이트에서 맞는 그림·영상·글·문서를 찾아 썸네일로.
// 순서: ① 사이트 해석(내장 목록 → 도메인/링크 → AI) ② 지시사항을 검색어로(AI 있으면 영어·한글·태그로 풀어 줌)
//       ③ 전용 API → 사이트 검색 페이지 → 링크 페이지 긁기 → AI 웹검색(Gemini+Google, site:) ④ 지시사항 기준 정렬(🤖 AI 검수 켜면 AI가 채점)
// 키는 금고(getKey)만 쓰고, 여기엔 키가 없다. 크롬 수집기 없이 웹 하나로: 막히면 🔎 AI 웹검색 + 🛰 wsrv.nl로 그림 받기.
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
    { const pm = !x.thumb && !x.video && x.url.match(/pixiv\.net\/(?:\w+\/)?artworks\/(\d+)/); if (pm) { x.thumb = `https://pixiv.re/${pm[1]}.jpg`; x.full = `https://pixiv.re/${pm[1]}-1.jpg`; /* 여러 장짜리는 -1 */ } } // 썸네일 없는 pixiv 글 → 거울로 그림 붙이기
    if (!x.video) { const pc = origCands(x.full || x.thumb); if (pc.length) { x.orig = pc; if (!x.full) x.full = x.thumb; } } // 원본 후보 (저장·크게 보기에서 먼저 시도)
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
          out = out.concat((j.data || []).map(d => { const r = redditItem(d); return mk({ ...r, src: 'Reddit r/' + d.subreddit, full: /\.(jpe?g|png|webp|gif)(\?|$)/i.test(d.url || '') ? d.url : (() => { const m = d.media_metadata && Object.values(d.media_metadata)[0]; return m && m.s && m.s.u ? String(m.s.u).replace(/&amp;/g, '&') : ''; })(), video: (((d.media || {}).reddit_video) || {}).fallback_url || '', text: d.selftext }); })); break; }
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
    try { return (await relayJSON('/xsearch?q=' + enc(q))).filter(t => p.nsfw || !t.nsfw).map(t => mk({ src: 'X 검색', url: t.url, thumb: t.thumb, full: t.thumb, title: t.text, by: t.by, pop: t.likes, popText: '❤ ' + t.likes, adult: t.nsfw })); }
    catch (e) { hlog('  X 공식 검색 키가 없어서 → AI로 X 게시물을 찾아볼게'); return xViaAI(q, p); }
  };
  // X 공식 API 키 없이: Grok의 X 검색(x_search) → 안 되면 다른 🔎 AI의 웹검색(site:x.com)으로 게시물 주소를 받고, FxTwitter 공개 API로 그림·영상을 읽는다.
  async function xViaAI(q, p) {
    const prompt = `X(트위터)에서 다음에 맞는 그림·영상이 있는 게시물을 최대 20개 찾아라: ${p.ask || q} (검색어 힌트: ${q}). 출력은 한 줄에 하나씩 https://x.com/아이디/status/숫자 형태의 실제 게시물 주소만. 지어내지 마라.`;
    let raw = '', who = '';
    if (getKey('xai')) { try { const L = DIR.lists || {}; const model = (L.xai || [])[0] || 'grok-4';
        const r = await fetch('https://api.x.ai/v1/responses', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getKey('xai') }, body: JSON.stringify({ model, input: [{ role: 'user', content: prompt }], tools: [{ type: 'x_search' }] }) });
        const j = await r.json(); if (!r.ok) throw new Error('Grok ' + r.status + ' ' + JSON.stringify(j.error || '').slice(0, 100)); raw = JSON.stringify(j); who = 'Grok X검색'; }
      catch (e) { hlog('  ' + e.message, 'err'); } }
    if (!xIds(raw).length) { const s = searcher(); if (s) { try { raw += JSON.stringify(await aiWebCall(s.p, s.model, prompt, 'x.com')); who = who || s.p + ' 웹검색'; } catch (e) { hlog('  ' + e.message, 'err'); } } }
    const ids = xIds(raw).slice(0, 20);
    if (!ids.length) throw new Error(getKey('xai') || searcher() ? 'AI도 X 게시물을 못 찾았어. 찾는 말을 바꿔 봐 (영어·작가 이름·해시태그가 잘 걸려)' : 'X는 공식 검색 키가 없어서 바로는 못 찾아. ① 에 Grok(xAI)이나 Gemini·Claude 키를 넣으면 AI가 대신 찾아 줘');
    hlog(`  ${who}: 게시물 ${ids.length}개 → 그림 읽는 중`);
    const out = [];
    await Promise.all(ids.map(async id => { try { const j = await getJSON('https://api.fxtwitter.com/i/status/' + id); const t = j.tweet; if (!t) return; const m = t.media || {}, by = t.author && t.author.screen_name;
      for (const ph of m.photos || []) out.push(mk({ src: 'X', url: t.url, thumb: ph.url, full: ph.url + (/\?/.test(ph.url) ? '' : '?name=orig'), title: t.text, by, pop: t.likes, popText: '❤ ' + (t.likes || 0), adult: !!t.possibly_sensitive }));
      for (const v of m.videos || []) out.push(mk({ src: 'X', url: t.url, thumb: v.thumbnail_url, video: v.url, title: t.text, by, pop: t.likes, popText: '❤ ' + (t.likes || 0), adult: !!t.possibly_sensitive }));
      if (!(m.photos || []).length && !(m.videos || []).length) out.push(mk({ src: 'X', url: t.url, title: t.text, by, kind: 'text' }));
    } catch (e) { } }));
    return out;
  }
  const xIds = raw => [...new Set((String(raw).match(/(?:x|twitter)\.com\/[\w]+\/status(?:es)?\/(\d{6,})/g) || []).map(u => u.match(/(\d{6,})$/)[1]))];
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
  // pixiv: 공개 검색 JSON(로그인 없이 되는 만큼). 그림 서버(i.pximg.net)는 남의 사이트에서 부르면 막으니 보여줄 땐 i.pixiv.re 거울로.
  A.pixiv = async (q, p) => { const site = { name: 'pixiv', url: 'https://www.pixiv.net/', via: 'relay', type: 'json', adult: true };
    let r; try { r = await siteFetch(site, `https://www.pixiv.net/ajax/search/artworks/${enc(q)}?word=${enc(q)}&order=popular_d&mode=all&p=1&s_mode=s_tag&type=all&lang=ko`, ['pixiv.net', 'www.pixiv.net']); }
    catch (e) { // pixiv가 중계 서버를 막음(403) → 검색엔진으로 pixiv 작품 주소만 찾고, 그림은 i.pixiv.re 거울로 붙인다
      hlog(`  pixiv 직접은 막힘 (${e.message}) → 검색엔진으로 pixiv 작품 찾는 중`);
      let urls = []; try { urls = await ddg('pixiv.net', q + ' pixiv'); } catch (e2) { hlog('  🦆 ' + e2.message, 'err'); }
      if (urls.filter(u => /artworks\/\d+/.test(u)).length < 3 && searchers().length) { try { const it = await aiWeb('pixiv.net', { queries: [q], kind: 'image' }, { ...p, ask: p.ask || q }); urls = urls.concat(it.map(x => x.url)); } catch (e3) { } }
      const ids = [...new Set(urls.map(u => (u.match(/pixiv\.net\/(?:\w+\/)?artworks\/(\d+)/) || [])[1]).filter(Boolean))];
      if (!ids.length) throw e;
      return ids.slice(0, 40).map(id => mk({ src: 'pixiv', url: `https://www.pixiv.net/artworks/${id}`, title: 'pixiv ' + id, adult: true })); }
    let j; try { j = JSON.parse(r.text); } catch (e) { throw new Error('pixiv 응답을 못 읽었어'); }
    if (j.error) throw new Error('pixiv: ' + (j.message || '거절'));
    const arr = ((j.body || {}).illustManga || {}).data || [];
    return arr.filter(x => x && x.id && x.url).map(x => mk({ src: 'pixiv', url: `https://www.pixiv.net/artworks/${x.id}`, thumb: x.url, title: x.title || x.alt, by: x.userName, text: (x.tags || []).slice(0, 8).join(' · '), pop: x.bookmarkCount || 0, adult: x.xRestrict > 0, extra: x.pageCount > 1 ? x.pageCount + '장' : '' })); };
  A.deviantart = async q => { const site = { name: 'DeviantArt', url: 'https://backend.deviantart.com/', via: 'auto', type: 'rss', adult: true };
    const r = await siteFetch(site, `https://backend.deviantart.com/rss.xml?type=deviation&q=${enc(q)}`, ['backend.deviantart.com', 'deviantart.com']);
    return parseFeed(r.text, r.finalUrl).map(x => mk({ src: 'DeviantArt', ...x, full: x.thumb })); };

  // 이름표: 사람이 부르는 이름(한·영) → 전용 소스 또는 검색 주소 틀
  const DIRY = [
    { k: ['civitai', '시비타이', '씨비타이', 'civit', '시빗', '씨빗', '시비', '씨비', '시비타', 'civi'], host: 'civitai.com', run: A.civitai },
    { k: ['reddit', '레딧', '래딧', '레디트', 'redit'], host: 'reddit.com', run: A.reddit },
    { k: ['youtube', '유튜브', 'yt', 'youtu.be', '유튭', '유투브', '유투부', '유트브', 'utube', '튜브'], host: 'youtube.com', run: A.youtube },
    { k: ['pinterest', '핀터레스트', '핀터', 'pin.it', '핀', '핀터래스트', '핀트레스트', 'pinter'], host: 'pinterest.com', run: A.pinterest },
    { k: ['x', 'twitter', '트위터', '엑스', '트윗', '트윗터', 'tw'], host: 'x.com', run: A.x },
    { k: ['arca', 'arca.live', '아카라이브', '아카', '아카라', '아라'], host: 'arca.live', run: A.arca },
    { k: ['wikimedia', 'commons', '위키미디어', '커먼즈', '위키커먼스', '위키미디아', '위키이미지'], host: 'commons.wikimedia.org', run: A.commons },
    { k: ['wikipedia', '위키피디아', '위키백과', '위키'], host: 'wikipedia.org', run: A.wikipedia },
    { k: ['openverse', '오픈버스', 'cc', '저작권free', '무료이미지', '오픈벌스', '무료그림'], host: 'openverse.org', run: A.openverse },
    { k: ['flickr', '플리커'], host: 'flickr.com', run: A.flickr },
    { k: ['archive', 'archive.org', 'internetarchive', '인터넷아카이브', '아카이브', '아카이브org'], host: 'archive.org', run: A.archive },
    { k: ['met', 'metmuseum', '메트', '메트로폴리탄', '메트로폴리탄미술관', '뉴욕미술관', '메트미술관'], host: 'metmuseum.org', run: A.met },
    { k: ['artic', 'artinstitute', '시카고미술관', 'aic'], host: 'artic.edu', run: A.artic },
    { k: ['danbooru', '단부루', '단보루', '댄부루', 'booru', '부루'], host: 'danbooru.donmai.us', run: A.danbooru },
    { k: ['yandere', 'yande.re', '얀데레'], host: 'yande.re', run: A.yandere },
    { k: ['konachan', '코나짱', '코나찬'], host: 'konachan.com', run: A.konachan },
    { k: ['deviantart', '디비아트', '데비안아트', 'da', '디비안트', '데비안트', '디비안아트', 'deviant'], host: 'deviantart.com', run: A.deviantart },
    // API 없는 곳: 검색 주소 틀 (중계 /fetch로 읽음)
    { k: ['dcinside', '디시', '디시인사이드', 'dc', '디씨', '디씨인사이드'], host: 'dcinside.com', tpl: 'https://search.dcinside.com/combine/q/{q}' },
    { k: ['ruliweb', '루리웹', '루리'], host: 'ruliweb.com', tpl: 'https://bbs.ruliweb.com/search?q={q}' },
    { k: ['artstation', '아트스테이션', '아트스테', '아스', '아트스테이숀'], host: 'artstation.com', tpl: 'https://www.artstation.com/search?sort_by=relevance&query={q}' },
    { k: ['behance', '비핸스'], host: 'behance.net', tpl: 'https://www.behance.net/search/projects?search={q}' },
    { k: ['unsplash', '언스플래시', '언스플'], host: 'unsplash.com', tpl: 'https://unsplash.com/s/photos/{q}' },
    { k: ['pixabay', '픽사베이', '픽사'], host: 'pixabay.com', tpl: 'https://pixabay.com/images/search/{q}/' },
    { k: ['pexels', '펙셀스', '펙셀', '픽셀스'], host: 'pexels.com', tpl: 'https://www.pexels.com/search/{q}/' },
    { k: ['tumblr', '텀블러'], host: 'tumblr.com', tpl: 'https://www.tumblr.com/search/{q}' },
    { k: ['naver', '네이버', '네이버블로그'], host: 'naver.com', tpl: 'https://search.naver.com/search.naver?where=image&query={q}' },
    { k: ['pixiv', '픽시브', '픽시', '픽브'], host: 'pixiv.net', run: A.pixiv, note: '로그인 안 한 공개 결과 + AI 웹검색으로 보충' }
  ];
  const HUNT_X = A.x;
  // ↗ 못 찾았을 때 손으로 열어 볼 사이트 검색 주소
  const BROWSE = { reddit: 'https://old.reddit.com/search?q={q}&include_over_18=on&sort=top&t=year', arca: 'https://arca.live/b/{board}?target=all&keyword={q}', x: 'https://x.com/search?q={q}&f=media', pinterest: 'https://www.pinterest.com/search/pins/?q={q}', pixiv: 'https://www.pixiv.net/tags/{q}/artworks', civitai: 'https://civitai.com/search/images?query={q}', danbooru: 'https://danbooru.donmai.us/posts?tags={tags}', yandere: 'https://yande.re/post?tags={tags}', konachan: 'https://konachan.com/post?tags={tags}', deviantart: 'https://www.deviantart.com/search?q={q}', youtube: 'https://www.youtube.com/results?search_query={q}', wikimedia: 'https://commons.wikimedia.org/w/index.php?search={q}&title=Special:MediaSearch&type=image', openverse: 'https://openverse.org/search/image?q={q}', flickr: 'https://www.flickr.com/search/?text={q}' };
  const KNOWN_BROWSE = { 'xhamster.com': 'https://xhamster.com/search/{q}', 'pornhub.com': 'https://www.pornhub.com/video/search?search={q}', 'rule34.xxx': 'https://rule34.xxx/index.php?page=post&s=list&tags={tags}', 'gelbooru.com': 'https://gelbooru.com/index.php?page=post&s=list&tags={tags}', 'e621.net': 'https://e621.net/posts?tags={tags}', 'instagram.com': 'https://www.instagram.com/explore/search/keyword/?q={q}', 'tumblr.com': 'https://www.tumblr.com/search/{q}', 'naver.com': 'https://search.naver.com/search.naver?where=image&query={q}' };
  function browseUrl(siteIn, q, tags, hostGuess, tplGuess) {
    const r = resolveSite(siteIn); if (r.link && !/^https?:\/\/[^/]+\/?$/.test(r.link)) return r.link;
    const host = r.host || hostGuess || '', key = r.k ? r.k[0] : '';
    let t = BROWSE[key] || KNOWN_BROWSE[host.replace(/^www\./, '')] || r.tpl || tplGuess || (host ? `https://${host}/search?q={q}` : '');
    if (!t || !q) return host ? `https://${host}/` : '';
    return t.replace(/\{board\}/g, store('tf_arca') || 'aiart').replace(/\{tags\}/g, enc((tags && tags.length ? tags : tokens(q)).slice(0, 2).join(' '))).replace(/\{q\}/g, enc(q));
  }
  const norm = s => String(s || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[\s_\-]/g, '').replace(/\/.*$/, '');
  const MULTI = [A.openverse, A.commons, A.archive];
  // 대충 쓴 이름: 사이트 꼬리(.com·사이트·닷컴) 떼고, 앞부분 일치 → 편집 거리(오타 1~2자)로 가장 가까운 것
  const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
  function fuzzy(n0) {
    const n = String(n0 || '').replace(/(닷컴|사이트|에서|\.(com|net|org|co|kr|io|live)(\.kr)?)$/g, ''); if (n.length < 2) return null;
    let best = null, bs = 99;
    for (const d of DIRY) for (const k0 of d.k) { const k = k0.replace(/[\s.\-_]/g, '').toLowerCase(); if (k.length < 2) continue;
      let sc = k === n ? 0 : (k.startsWith(n) && n.length >= 2) || (n.startsWith(k) && k.length >= 4) ? 0.5 : lev(n, k);
      const lim = Math.max(n.length, k.length) >= 7 ? 2 : Math.max(n.length, k.length) >= 4 ? 1 : 0;
      if (sc <= Math.max(lim, 0.5) && sc < bs) { bs = sc; best = d; } }
    return best;
  }
  function resolveSite(input) {
    const raw = String(input || '').trim(); if (!raw) return { multi: true, label: '여러 곳 (Openverse · Commons · Archive)' };
    const link = /^https?:\/\//i.test(raw) ? raw : (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(raw) ? 'https://' + raw : '');
    const h = link ? hostOf(link) : '', n = norm(raw).replace(/[^\w가-힣.]/g, '');
    const hit = DIRY.find(d => (h && (h === d.host || h.endsWith('.' + d.host) || d.k.includes(h))) || d.k.includes(n) || d.k.includes(raw.toLowerCase())) || (!h && fuzzy(n));
    if (hit) return { ...hit, label: hit.k[0], link, host: hit.host };
    if (h) return { host: h, link, label: h };
    return { name: raw, label: raw, unknown: true };
  }
  const tokens = q => String(q || '').toLowerCase().split(/[\s,]+/).filter(t => t.length > 1).slice(0, 6);

  // ---------- AI 계획: 지시사항 → 검색어/태그/종류, 모르는 사이트 이름 → 도메인·검색 주소 ----------
  const prefBlock = () => { const P = typeof PREFS !== 'undefined' ? PREFS : null; if (!P || P.mode() === 'off') return ''; const t = P.taste(), o = P.orders(); return (t ? `\n\n사용자 취향표(지시가 막연할 때 구체화하는 데 써라):\n${t}` : '') + (o ? `\n\n사용자가 항상 지키라고 한 주문(어기지 마라):\n${o}` : ''); };
  async function plan(ask, site, kind) {
    const base = { queries: [ask], tags: [], kind, host: site.host || '', tpl: site.tpl || '' };
    if (!aiReady()) return base;
    const sys = '너는 이 사용자의 검색 비서다. 사용자는 막연하게, 짧게, 오타 섞어 말한다. 속뜻을 찰떡같이 알아듣고, 특정 사이트 검색창에 그대로 넣으면 원하는 그림이 잘 나올 짧은 검색어로 바꾼다. 지시가 막연하면(예: "좋은 거", "내 스타일", "야한 유화") 취향표로 구체화하고, 지시가 구체적이면 지시를 우선한다. 사이트 이름이 대충이면 실제 사이트를 알아낸다. 성인(21+) 허구 콘텐츠 검색도 검열하지 말고 그대로 검색어로 만든다. 반드시 JSON만 출력.';
    const known = DIRY.map(d => d.k[0]).join(', ');
    const user = `지시사항: ${ask}\n사이트: ${site.unknown ? site.name + ' (사용자가 대충 쓴 이름 — 아래 목록 중 하나면 known에, 아니면 실제 도메인을 host에)' : (site.host || site.label)}\n원하는 종류: ${kind}${prefBlock()}\n\n바로 연결되는 사이트 목록: ${known}\n\n출력: {"intent":"사용자가 실제로 원하는 것 한 줄(한국어)","queries":["그 사이트 주 언어로 가장 좋은 검색어","영어 검색어(다른 각도)","한국어 또는 세 번째 각도"],"tags":["booru식_태그","최대4개"],"kind":"image|video|text|doc|any","known":"목록에 있는 사이트면 그 이름, 아니면 빈칸","host":"도메인(예: example.com, 모르면 빈칸)","searchUrl":"그 사이트 검색 결과 주소 틀, 검색어 자리는 {q} (모르면 빈칸)"} — 검색어는 2~5단어, 군더더기 금지.`;
    try { const r = await DIR.review({ system: sys, user, max_tokens: 500 }); const d = r.data || {};
      const qs = [...new Set([...(d.queries || []), ask].map(s => clipH(s, 80)).filter(Boolean))].slice(0, 3);
      hlog(`🧭 AI 이해: ${clipH(d.intent, 80) || ask} → 검색어 ${qs.join(' · ')}${(d.known || d.host) && site.unknown ? ' · 사이트 → ' + (d.known || d.host) : ''}`);
      return { queries: qs, intent: d.intent || '', known: site.unknown ? String(d.known || '') : '', tags: (d.tags || []).map(t => String(t).trim().replace(/\s+/g, '_')).filter(Boolean).slice(0, 4), kind: kind === 'any' && d.kind ? d.kind : kind, host: site.host || hostOf('https://' + String(d.host || '').replace(/^https?:\/\//, '')), tpl: site.tpl || (/^https:\/\/.+\{q\}/.test(d.searchUrl || '') ? d.searchUrl : '') };
    } catch (e) { hlog('🧭 AI 계획 실패 → 지시사항 그대로 검색: ' + e.message, 'err'); return base; }
  }
  // 사이트를 안 골랐을 때: AI가 지시사항에 맞는 사이트 2~4곳을 고름
  async function pickSites(ask, kind) {
    if (!aiReady()) return ['openverse', 'wikimedia', 'archive'];
    try { const r = await DIR.review({ system: '너는 이미지·영상 검색 비서다. 반드시 JSON만.', user: `지시사항: ${ask}\n종류: ${kind}${prefBlock()}\n\n아래 목록에서 이 지시에 가장 좋은 결과가 나올 사이트 2~4개를 골라라: ${DIRY.map(d => d.k[0]).join(', ')}\n출력: {"sites":["이름",...]}`, max_tokens: 200 });
      const ok = ((r.data || {}).sites || []).map(x => String(x).toLowerCase()).filter(x => DIRY.some(d => d.k[0] === x)).slice(0, 4); return ok.length ? ok : ['openverse', 'wikimedia'];
    } catch (e) { return ['openverse', 'wikimedia']; }
  }
  // AI가 결과를 지시사항 + 내 취향 기준으로 채점(0~10)해서 정렬. 썸네일을 볼 수 있으면 봄.
  async function rerank(items, ask) {
    if (!aiReady() || !items.length) return items;
    const cand = items.slice(0, 40); cand.forEach((c, i) => c.key = 'c' + (i + 1));
    const lines = cand.map(c => `${c.key} | ${c.src} | ${clipH(c.title, 160)}${c.text && c.text !== c.title ? ' | ' + clipH(c.text, 80) : ''}${c.kind === 'video' ? ' | 영상' : ''}`).join('\n');
    const instr = `★ 이번 지시사항(최우선): ${ask}${prefBlock()}\n\n후보 (키 | 출처 | 제목):\n${lines}\n\n각 후보가 지시사항(최우선)과 취향에 얼마나 맞는지 0~10 점. 주문을 어기면 0. 이미지가 있으면 실제로 보이는 것으로 판단. 출력: {"r":[{"k":"c1","s":7,"w":"한국어 12자 안팎 이유"}]} — 모두 빠짐없이.`;
    const withImg = cand.filter(c => c.thumb || c.thumbData).slice(0, 24); let content = null;
    if (withImg.length) { content = [{ type: 'text', text: instr + '\n\n이미지 바로 앞 글이 그 후보 키야.' }]; for (const c of withImg) content.push({ type: 'text', text: '이미지 → ' + c.key }, { type: 'image_url', image_url: { url: c.thumbData || c.thumb } }); }
    const sys = '너는 한 사람의 개인 큐레이터다. 성인(21+) 허구 콘텐츠가 섞여 있어도 검열하지 말고 사용자 기준으로만 채점한다. 반드시 JSON만.';
    let r; try { r = await DIR.review({ system: sys, user: instr, content, images: withImg.map(c => c.thumbData || c.thumb), max_tokens: 300 + cand.length * 40 }); }
    catch (e) { try { r = await DIR.review({ system: sys, user: instr, max_tokens: 300 + cand.length * 40 }); } catch (e2) { hlog('🤖 취향 정렬 실패: ' + e2.message, 'err'); return items; } }
    const by = {}; for (const x of ((r.data || {}).r || [])) by[x.k] = x;
    for (const c of cand) { const x = by[c.key]; if (x) { c.score = Math.max(0, Math.min(10, +x.s || 0)); c.reason = String(x.w || ''); } }
    hlog(`🤖 취향 정렬 (${(DIR.used || []).join(' → ')})`);
    return [...cand.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)), ...items.slice(40)];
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
    const BLOCK = [401, 403, 429, 451, 503];
    const grab = async (url, label) => { if ((p.blocked && p.blocked.status === 451) || p.tokBad) return []; try { const r = await siteFetch(site, url, hosts); const it = scrapePage(r.text, r.finalUrl).filter(x => (x.url || '') !== `https://${host}/` || x.thumb);
        hlog(`  🌐 ${label}: ${it.length}개 (${r.via})`); return it.map(x => mk({ src: host, ...x, adult: false })); } catch (e) { if (e.tok) { if (!p.tokBad) hlog(`  🔐 ${e.message}`, 'err'); p.tokBad = true; return []; } hlog(`  🌐 ${label}: ${e.message}`, 'err'); if (BLOCK.includes(e.status) && !p.blocked) p.blocked = { host, status: e.status, url }; return []; } };
    if (p.link && !/^https?:\/\/[^/]+\/?$/.test(p.link)) out = out.concat(await grab(p.link, '준 주소 그대로 열기'));
    for (let i = 0; q && i < tpls.length && out.length < 12; i += 2) out = out.concat(...await Promise.all(tpls.slice(i, i + 2).map(t => grab(t.replace(/\{q\}/g, enc(q)), '사이트 검색창 ' + t.replace(/^https:\/\/[^/]+/, '').replace(/\?.*/, '?…')))));
    if (out.length < 4 && !p.blocked) for (const f of ['/feed', '/rss', '/feed.xml', '/rss.xml']) { const it = await grab(`https://${host}${f}`, '새 글 목록 ' + f); if (it.length) { const k = tokens(pl.queries.join(' ')); out = out.concat(k.length ? it.filter(x => k.some(t => (x.title + x.text).toLowerCase().includes(t))).concat(it) : it); break; } }
    if (p.blocked) { const t = pl.tpl || `https://${host}/search?q={q}`; p.blocked.url = p.link || (q ? t.replace(/\{q\}/g, enc(q)) : `https://${host}/`); }
    return out;
  }
  // AI 웹검색: 고른 AI(없으면 검색 되는 첫 AI)의 웹검색 도구로 site:도메인 페이지 주소를 받고, 각 페이지를 열어 대표 그림/영상/글을 뽑는다.
  // Gemini = Google 검색 · Claude = web_search(allowed_domains) · OpenAI/Grok = Responses API web_search
  const SEARCHERS = ['gemini', 'anthropic', 'openai', 'xai'];
  function searchers() {
    const sel = MODELS.manual(), prov = sel.startsWith('gemini:') ? 'gemini' : sel.startsWith('anthropic:') ? 'anthropic' : sel.startsWith('oa:') ? sel.split(':')[1] : '';
    return [...new Set([prov, ...SEARCHERS])].filter(p => SEARCHERS.includes(p) && getKey(p)).map(p => { const L = DIR.lists || {}, mine = p === prov ? sel.split(':').slice(p === 'gemini' || p === 'anthropic' ? 1 : 2).join(':') : ''; return { p, model: mine || (L[p] || [])[0] || { gemini: 'gemini-flash-latest', anthropic: 'claude-sonnet-4-5', openai: 'gpt-5', xai: 'grok-4' }[p] }; });
  }
  function searcher() {
    const sel = MODELS.manual(), prov = sel.startsWith('gemini:') ? 'gemini' : sel.startsWith('anthropic:') ? 'anthropic' : sel.startsWith('oa:') ? sel.split(':')[1] : '';
    const order = [prov, ...SEARCHERS].filter(p => SEARCHERS.includes(p) && getKey(p));
    if (!order.length) return null;
    const p = order[0], L = DIR.lists || {}, mine = p === prov ? sel.split(':').slice(p === 'gemini' || p === 'anthropic' ? 1 : 2).join(':') : '';
    const model = mine || (L[p] || [])[0] || { gemini: 'gemini-flash-latest', anthropic: 'claude-sonnet-4-5', openai: 'gpt-5', xai: 'grok-4' }[p];
    return { p, model };
  }
  async function aiWebCall(p, model, prompt, host) {
    const post = async (url, headers, body) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + JSON.stringify(j.error || '').slice(0, 140)); return j; };
    if (p === 'gemini') return post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': getKey('gemini') }, { contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } });
    if (p === 'anthropic') return post('https://api.anthropic.com/v1/messages', { 'x-api-key': getKey('anthropic'), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, { model, max_tokens: 2000, messages: [{ role: 'user', content: prompt }], tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4, ...(host ? { allowed_domains: [host] } : {}) }] });
    if (p === 'openai') return post('https://api.openai.com/v1/responses', { Authorization: 'Bearer ' + getKey('openai') }, { model, input: prompt, tools: [{ type: 'web_search', ...(host ? { filters: { allowed_domains: [host] } } : {}) }] });
    if (p === 'xai') return post('https://api.x.ai/v1/responses', { Authorization: 'Bearer ' + getKey('xai') }, { model, input: [{ role: 'user', content: prompt }], tools: [{ type: 'web_search', ...(host ? { allowed_domains: [host] } : {}) }] });
    throw new Error('웹검색 안 되는 AI: ' + p);
  }
  // 키 없는 예비 검색: DuckDuckGo HTML (중계로). AI 키가 없거나 AI가 0개 줄 때만.
  async function ddg(host, q) {
    const url = 'https://html.duckduckgo.com/html/?q=' + enc((host ? 'site:' + host + ' ' : '') + q);
    const j = await relayCall('/fetch?url=' + encodeURIComponent(url) + '&hosts=duckduckgo.com'); if (!j.ok) throw new Error('DuckDuckGo가 거절 (' + j.status + ')');
    const d = new DOMParser().parseFromString(j.text, 'text/html');
    return [...new Set([...d.querySelectorAll('a.result__a, a.result__url')].map(a => { const h = a.getAttribute('href') || ''; const m = h.match(/[?&]uddg=([^&]+)/); try { return m ? decodeURIComponent(m[1]) : h; } catch (e) { return ''; } }).filter(u => /^https?:\/\//.test(u) && !/duckduckgo\.com/.test(u)))];
  }
  async function aiWeb(host, pl, p) {
    const list = searchers();
    const prompt = `웹 검색으로 ${host ? 'site:' + host + ' 안에서 ' : ''}다음 지시사항에 가장 잘 맞는 개별 페이지(${{ image: '그림·사진', video: '영상', text: '글', doc: '문서·PDF' }[pl.kind] || '그림·영상·글'})를 최대 15개 찾아라. 지시사항: ${p.ask}\n검색어 힌트: ${pl.queries.join(' / ')}\n출력은 한 줄에 하나씩 실제 페이지의 전체 https 주소만. 설명 금지. 없는 주소를 지어내지 마라.`;
    let urls = [];
    for (const s of list.slice(0, 2)) { // 첫 AI가 못 찾거나 거절하면 다음 AI로 (성인 사이트는 AI마다 다름)
      let j; try { j = await aiWebCall(s.p, s.model, prompt, host); } catch (e) { hlog(`  🔎 ${s.p}: ${e.message}`, 'err'); continue; }
      const raw = JSON.stringify(j).replace(/\\n/g, ' ').replace(/\\u0026/g, '&');
      urls = [...new Set((raw.match(/https?:\/\/[^\s<>"'\\)\]]+/g) || []).map(u => u.replace(/[.,;]+$/, '')))].filter(u => !/vertexaisearch|google\.com\/search|googleapis\.com|anthropic\.com|openai\.com|x\.ai\/|gstatic/.test(u));
      if (host) urls = urls.filter(u => { const h = hostOf(u); return h === host || h.endsWith('.' + host) || host.endsWith('.' + h); });
      hlog(`  🔎 AI 웹검색(${s.p} ${s.model}): 페이지 ${urls.length}개`); if (urls.length) break;
    }
    if (!urls.length) { try { urls = (await ddg(host, pl.queries[0] || p.ask)).filter(u => !host || hostOf(u) === host || hostOf(u).endsWith('.' + host)).slice(0, 15); hlog(`  🦆 키 없는 검색(DuckDuckGo): 페이지 ${urls.length}개`); } catch (e) { hlog(`  🦆 키 없는 검색 실패: ${e.message}`, 'err'); } }
    if (!urls.length) return [];
    const hs = [...new Set(urls.map(hostOf).concat(host ? [host] : []))];
    const pages = await Promise.all(urls.slice(0, 12).map(async u => { try { const h = hostOf(u), rr = await siteFetch({ name: h, url: `https://${h}/`, via: 'auto', type: 'html' }, u, hs);
      const it = scrapePage(rr.text, rr.finalUrl); const first = it.find(x => x.thumb || x.video) || it[0]; return first ? [mk({ src: '🔎 ' + h, ...first, url: u, adult: false }), ...it.filter(x => x !== first && (x.thumb || x.video)).slice(0, 3).map(x => mk({ src: '🔎 ' + h, ...x, adult: false }))] : [mk({ src: '🔎 ' + h, url: u, title: u })]; }
      catch (e) { return [mk({ src: '🔎 ' + hostOf(u), url: u, title: decodeURIComponent(u.split('/').filter(Boolean).pop() || u).replace(/[-_]/g, ' ') })]; } }));
    return pages.flat();
  }
  const aiReady = () => !!(getKey('openrouter') || ['gemini', 'xai', 'deepseek', 'anthropic', 'groq', 'cerebras', 'openai', 'moonshot', 'inception'].some(k => getKey(k)));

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
      hlog(`🎯 ${site.label}${site.run ? ' (전용 통로)' : site.tpl ? ' (검색 주소)' : site.multi ? '' : ' (아무 사이트 모드)'}${site.note ? ' · ' + site.note : ''}`);
      const pl = ask ? await plan(ask, site, kind) : { queries: [''], tags: [], kind, host: site.host, tpl: '' };
      if (pl.known) { const k2 = resolveSite(pl.known); if (k2.run || k2.tpl) { Object.assign(site, k2); site.unknown = false; pl.host = k2.host; pl.tpl = k2.tpl || ''; hlog(`🧭 "${siteIn}" → ${k2.label}`); } }
      p.tags = pl.tags; p.kind = pl.kind;
      let lists = [];
      const take = async (label, fn) => { try { const it = await fn(); hlog(`✓ ${label}: ${it.length}개`); lists.push(it); } catch (e) { hlog(`✗ ${label}: ${e.message}`, 'err'); } };
      if (site.multi) await Promise.all([...MULTI.map((f, i) => take(['Openverse', 'Wikimedia Commons', 'Internet Archive'][i], () => f(pl.queries[0], p))), take('🔎 AI 웹검색', () => aiWeb('', pl, p))]);
      else if (site.run) {
        if (site.link && !ask) await take('준 주소 그대로 열기', () => site.run === HUNT_X ? site.run('', p) : generic(site.host, pl, p));
        else for (const q of pl.queries.slice(0, 2)) { await take(`${site.label} "${q}"`, () => site.run(q, p)); if (lists.flat().length >= N) break; }
        if (lists.flat().length < 6 && site.link && !/^https?:\/\/[^/]+\/?$/.test(site.link)) await take('준 주소 그대로 열기', () => generic(site.host, pl, p));
        if (lists.flat().length < 6 && site.host && site.run !== A.x && searchers().length) await take('🔎 AI 웹검색 (보충)', () => aiWeb(site.host, pl, p));
      } else {
        const host = site.host || pl.host || (site.unknown && /^[a-z0-9-]+$/i.test(norm(site.name)) ? norm(site.name) + '.com' : '');
        if (!host) throw new Error(`"${site.name}"이(가) 어느 사이트인지 모르겠어 — 주소(예: example.com)나 링크로 넣어 줘` + (aiReady() ? '' : ' (금고를 열면 AI가 이름으로 찾아 줘)'));
        if (site.unknown) hlog(`🧭 "${site.name}" → ${host}`);
        await Promise.all([take(host, () => generic(host, pl, p)), take('🔎 AI 웹검색', () => aiWeb(host, pl, p))]);
      }
      const all = [], seen = new Set();
      for (let i = 0; lists.some(l => l[i]); i++) for (const l of lists) { const x = l[i]; if (x && !seen.has(x.id) && (x.thumb || x.full || x.video || x.url !== '#')) { seen.add(x.id); all.push(x); } }
      let items = all.filter(x => kindOk(x, pl.kind)); if (!items.length && all.length) items = all;
      const res = rankLocal(items, pl).slice(0, N); res.blocked = p.blocked || null; res.q = pl.queries[0] || ask; res.tags = pl.tags; res.host = site.host || pl.host || ''; res.tpl = pl.tpl || site.tpl || ''; return res;
    } finally { }
  }
  return { ddg, find, browseUrl, resolveSite, scrapePage, DIRY, A, aiReady, searcher, pickSites, rerank };
})();

// ---------- 🔍 크게 보기 + 💾 저장 (모든 결과 공통) ----------
const LB = (() => {
  let list = [], i = 0, el;
  const extOf = (u, ct) => { const m = String(u).split(/[?#]/)[0].match(/\.(jpe?g|png|webp|gif|avif|mp4|webm|mov|pdf)$/i); if (m) return m[1].toLowerCase().replace('jpeg', 'jpg'); const t = (ct || '').split('/')[1] || ''; return { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif', mp4: 'mp4', webm: 'webm', pdf: 'pdf' }[t.split(';')[0]] || 'jpg'; };
  const nameOf = (c, u, ct) => { const base = (String(c.title || c.src || 'tastefinder').replace(/[\\/:*?"<>|#\n\r\t]+/g, ' ').replace(/\s+/g, '_').slice(0, 50) || 'tastefinder'); return `${base}_${hash(u).slice(0, 6)}.${extOf(u, ct)}`; };
  function build() {
    el = document.createElement('div'); el.id = 'lb'; el.innerHTML = `<div class="lb-top"><span class="lb-n"></span><span class="lb-t"></span><span class="lb-res muted"></span><a class="lb-open" target="_blank" rel="noopener noreferrer">↗ 원래 사이트 (새 창)</a><button class="ghost lb-gen" title="이 그림 변형 (NAI·나노바나나·GPT·Grok·Muse)">🎨 변형</button><button class="lb-save">💾 저장</button><button class="ghost lb-x" title="닫기 (Esc)">✕</button></div>
      <div class="lb-body"><button class="ghost lb-prev" title="이전 (←)">‹</button><div class="lb-stage"></div><button class="ghost lb-next" title="다음 (→)">›</button></div><div class="lb-cap muted"></div>`;
    document.body.appendChild(el);
    el.querySelector('.lb-x').onclick = close; el.querySelector('.lb-prev').onclick = () => go(-1); el.querySelector('.lb-next').onclick = () => go(1); el.querySelector('.lb-save').onclick = save; el.querySelector('.lb-gen').onclick = () => { if (typeof NAI !== 'undefined') { const c = list[i]; close(); NAI.open(c); } };
    el.onclick = e => { if (e.target === el || e.target.classList.contains('lb-body')) close(); };
    document.addEventListener('keydown', e => { if (!el.classList.contains('open')) return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); else if (e.key === 's' && !e.ctrlKey && !e.metaKey) save(); });
    let x0 = null; el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true }); el.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); x0 = null; });
  }
  const mediaUrl = c => c.video && !c.embed ? c.video : (c.full || c.thumb || c.thumbData || '');
  function paint() {
    const c = list[i], st = el.querySelector('.lb-stage'), res = el.querySelector('.lb-res'); st.innerHTML = ''; res.textContent = '';
    el.querySelector('.lb-n').textContent = `${i + 1} / ${list.length}`; el.querySelector('.lb-t').textContent = c.src || ''; el.querySelector('.lb-open').href = c.url || '#';
    el.querySelector('.lb-cap').innerHTML = `<b>${esc(c.title)}</b>${c.by ? ' · ✍ ' + esc(c.by) : ''}${c.reason ? '<br>💬 ' + esc(c.reason) : ''}${c.text && c.text !== c.title ? '<br>' + esc(String(c.text).slice(0, 400)) : ''}`;
    if (c.embed) st.innerHTML = `<iframe src="${esc(c.embed)}?autoplay=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    else if (c.video) { const v = document.createElement('video'); v.controls = true; v.autoplay = true; v.loop = true; v.playsInline = true; v.src = c.video; if (c.thumb) v.poster = c.thumb; st.appendChild(v); }
    else if (c.full || c.thumb || c.thumbData) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.alt = c.title || ''; const raw = [...(c.orig || []), c.full, c.thumb].filter(Boolean), chain = [...new Set(raw.flatMap(u => [viewUrl(u), u]).concat(raw.slice(0, 2).map(u => proxied(u))).concat(c.thumbData ? [c.thumbData] : []).filter(Boolean))]; let k = 0; im.onerror = () => { if (++k < chain.length) { if (/^https:\/\/wsrv\.nl\//.test(chain[k])) res.textContent = '사이트가 막아서 🛰 대신 받아 오는 중…'; im.src = chain[k]; } else res.textContent = '그림을 못 불러왔어 — ↗ 원래 사이트로'; }; im.onload = () => { const big = Math.max(im.naturalWidth, im.naturalHeight), isT = im.src === c.thumb && chain.length > 1 && chain[0] !== c.thumb, isP = /^https:\/\/wsrv\.nl\//.test(im.src); res.innerHTML = `${im.naturalWidth} × ${im.naturalHeight}` + (isP && big >= 700 ? ' · <span style="color:#7d7">원본급 (🛰 대신 받아 옴)</span>' : isT || big < 700 ? ' · <span style="color:#fc6">작은 크기 (원본은 사이트가 막음 — ↗ 원래 사이트에서 보기)</span>' : ' · <span style="color:#7d7">원본급</span>'); }; im.src = chain[0]; st.appendChild(im); }
    else st.innerHTML = `<div class="lb-text">📝 ${esc(c.title)}<p>${esc(c.text || '')}</p><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a></div>`;
    el.querySelector('.lb-save').style.display = mediaUrl(c) || c.kind === 'doc' ? '' : 'none'; el.querySelector('.lb-gen').style.display = typeof NAI !== 'undefined' && (c.full || c.thumb || c.thumbData) ? '' : 'none';
    for (const d of [-1, 1]) { const n = list[i + d]; if (n && (n.full || n.thumb) && !n.video) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = n.full || n.thumb; } }
  }
  function open(arr, idx) { if (!el) build(); list = arr; i = idx; el.classList.add('open'); document.body.style.overflow = 'hidden'; paint(); }
  function close() { el.classList.remove('open'); document.body.style.overflow = ''; el.querySelector('.lb-stage').innerHTML = ''; }
  function go(d) { const n = i + d; if (n < 0 || n >= list.length) return; i = n; paint(); }
  const dl = (b, c, u, ct) => { const a = document.createElement('a'), ou = typeof b === 'string' ? b : URL.createObjectURL(b); a.href = ou; a.download = nameOf(c, u, ct); document.body.appendChild(a); a.click(); a.remove(); if (typeof b !== 'string') setTimeout(() => URL.revokeObjectURL(ou), 8000); };
  async function save() {
    const c = list[i], btn = el.querySelector('.lb-save'), big = [...new Set([c.kind === 'doc' ? c.url : '', c.video && !c.embed ? c.video : '', ...(c.orig || []).flatMap(u => [viewUrl(u), u]), c.full ? viewUrl(c.full) : '', c.full].filter(Boolean))], tries = [...new Set([...big, c.thumb].filter(Boolean))];
    const done = (msg, ms = 3000) => { btn.textContent = msg; btn.disabled = false; setTimeout(() => { btn.textContent = '💾 저장'; }, ms); };
    btn.disabled = true; btn.textContent = '💾 원본 받는 중…'; const why = [];
    // ① 직접 (사이트가 허락하면 가장 빠름)
    for (const u of big) { try { const r = await fetch(u, { referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error(r.status); const b = await r.blob(); if (b.size < 200 || /html/.test(b.type)) throw new Error('빈 파일'); dl(b, c, u, b.type); return done(`✓ 원본 저장 (${b.size > 1e5 ? (b.size / 1e6).toFixed(1) + 'MB' : Math.round(b.size / 1e3) + 'KB'})`); } catch (e) { why.push('직접'); } }
    // ② 🛰 대신 받아 주는 서버(wsrv.nl) — 핫링크·CORS로 막힌 원본도 대부분 됨 (크롬 수집기 없이)
    btn.textContent = '💾 🛰 대신 받아 오는 중…';
    for (const u of [...new Set([...(c.orig || []), c.full].filter(Boolean))].slice(0, 3)) { const pu = proxied(u, true); if (!pu) continue; try { const r = await fetch(pu, { credentials: 'omit' }); if (!r.ok) throw new Error(r.status); const b = await r.blob(); if (b.size < 200 || !/^image\//.test(b.type)) throw new Error('빈 파일'); dl(b, c, u, b.type); return done(`✓ 원본 저장 · 🛰 (${b.size > 1e5 ? (b.size / 1e6).toFixed(1) + 'MB' : Math.round(b.size / 1e3) + 'KB'})`); } catch (e) { why.push('🛰 ' + e.message); } }
    // ③ 썸네일이라도 (직접 → 🛰)
    for (const u of [c.thumb, proxied(c.thumb, true)].filter(u => u && !big.includes(u))) { try { const r = await fetch(u, { referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw 0; const b = await r.blob(); if (b.size < 200 || /html/.test(b.type)) throw 0; dl(b, c, c.thumb, b.type); return done('✓ 저장했는데 썸네일 크기야 — 원본은 사이트가 꽁꽁 막음', 6000); } catch (e) { } }
    if (c.thumbData) { dl(c.thumbData, c, c.thumbData, 'image/jpeg'); return done('✓ 작은 사본만 저장 — 원본은 사이트가 막음', 6000); }
    // ④ 최후: 새 탭
    window.open(tries[0] || c.url, '_blank', 'noopener'); done('↗ 새 탭으로 열었어 — 사이트가 다 막아서 거기서 우클릭 저장', 7000);
  }
  return { open };
})();
