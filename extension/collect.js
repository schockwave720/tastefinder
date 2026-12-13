// 그림발굴 수집기 — 페이지에서 보이는 그림·영상(주소 또는 포스터)·글·작성자·링크를 모은다. 쿠키·토큰은 읽지도 보내지도 않는다.
(() => {
  if (window.__tfCollector) return; window.__tfCollector = true;
  const HOST = location.hostname.replace(/^www\./, '');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const abs = u => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  const BAD = /(avatar|profile_images|profile_pic|emoji|sprite|favicon|logo|icon|badge|blank|pixel|spacer|gravatar|\/ads?\/|banner_ad)/i;
  const hash = s => { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const q1 = (r, s) => { try { return r.querySelector(s); } catch (e) { return null; } };
  const qa = (r, s) => { try { return [...r.querySelectorAll(s)]; } catch (e) { return []; } };
  function srcOf(el) {
    if (el.tagName === 'VIDEO') return abs(el.poster || '');
    const ss = el.getAttribute('srcset') || el.getAttribute('data-srcset') || '';
    if (ss) { const c = ss.split(',').map(x => x.trim().split(/\s+/)).filter(x => x[0]).map(x => ({ u: x[0], w: parseFloat(x[1]) || 1 })).sort((a, b) => b.w - a.w); if (c[0] && !c[0].u.startsWith('data:')) return abs(c[0].u); }
    for (const v of [el.currentSrc, el.getAttribute('data-src'), el.getAttribute('data-original'), el.getAttribute('data-lazy-src'), el.src]) if (v && !v.startsWith('data:') && !v.startsWith('blob:')) return abs(v);
    return '';
  }
  function upgrade(u) {
    try { const x = new URL(u);
      if (x.hostname === 'pbs.twimg.com' && x.searchParams.has('name')) { x.searchParams.set('name', 'medium'); return x.href; }
      if (x.hostname === 'i.pinimg.com') return u.replace(/\/(\d+)x\//, '/474x/');
    } catch (e) { } return u;
  }
  const big = (m, min = 100) => { const r = m.getBoundingClientRect(); const w = Math.max(r.width, m.naturalWidth || m.videoWidth || 0), h = Math.max(r.height, m.naturalHeight || m.videoHeight || 0); return w >= min && h >= min; };
  const vidSrc = v => { const s = v.currentSrc || v.src || (q1(v, 'source') || {}).src || ''; return s && !s.startsWith('blob:') ? abs(s) : ''; };
  const num = s => { const m = String(s || '').replace(/,/g, '').match(/-?\d+(\.\d+)?\s*[kKmM]?/); if (!m) return 0; let n = parseFloat(m[0]); if (/k/i.test(m[0])) n *= 1e3; if (/m/i.test(m[0])) n *= 1e6; return n; };
  const BYSEL = '[rel=author], a[href*="/user/"], a[href*="/users/"], a[href*="/u/"], a[class*=author], [class*=username], [class*=nick], [class*=writer], [class*=uploader]';

  // 사이트별 카드 정의 (없으면 일반 방식). 실패하면 일반 방식으로 떨어진다.
  const A = (() => {
    if (/^(x|twitter)\.com$/.test(HOST)) return { name: 'X', adult: true, cards: () => qa(document, 'article[data-testid="tweet"], article[role="article"]'),
      text: c => clip((q1(c, '[data-testid="tweetText"]') || {}).innerText, 300),
      by: c => { const a = qa(c, '[data-testid="User-Name"] a[href^="/"]').find(x => !x.href.includes('/status/')); return a ? clip(a.getAttribute('href').replace(/^\//, '@'), 40) : ''; },
      url: c => { const t = q1(c, 'a[href*="/status/"] time'); const a = t ? t.closest('a') : q1(c, 'a[href*="/status/"]'); return a ? a.href : ''; },
      min: 60 };
    if (/pinterest\./.test(HOST)) return { name: 'Pinterest', adult: true, cards: () => qa(document, '[data-test-id="pin"], [data-test-id="pinWrapper"], div[role="listitem"]'), url: c => { const a = q1(c, 'a[href*="/pin/"]'); return a ? a.href : ''; }, text: c => clip((q1(c, 'img') || {}).alt, 200), min: 60 };
    if (/arca\.live$/.test(HOST)) return { name: 'arca.live', adult: true, cards: () => [...qa(document, 'a.vrow.column')],
      url: c => c.href, text: c => clip((q1(c, '.title') || {}).textContent, 250), by: c => clip((q1(c, '.user-info, .vcol.col-author') || {}).textContent, 30),
      pop: c => num((q1(c, '.col-rate') || {}).textContent) * 10 + num((q1(c, '.col-view') || {}).textContent) / 100, thumb: c => { const i = q1(c, '.vrow-preview img'); return i ? srcOf(i) : ''; }, min: 30 };
    if (/^old\.reddit\.com$/.test(HOST) || (/reddit\.com$/.test(HOST) && q1(document, '#siteTable'))) return { name: 'Reddit', cards: () => qa(document, '#siteTable > .thing[data-fullname]'),
      url: c => abs(c.getAttribute('data-permalink')), text: c => clip((q1(c, 'a.title') || {}).textContent, 250), by: c => clip(c.getAttribute('data-author'), 40), pop: c => num(c.getAttribute('data-score')),
      adult: c => c.classList.contains('over18') || c.getAttribute('data-nsfw') === 'true',
      thumb: c => { const u = c.getAttribute('data-url') || ''; if (/\.(jpe?g|png|gif|webp)(\?|$)/i.test(u) || /i\.redd\.it|i\.imgur/.test(u)) return abs(u); const i = q1(c, '.thumbnail img'); return i ? srcOf(i) : ''; }, min: 30 };
    if (/reddit\.com$/.test(HOST) && q1(document, 'shreddit-post')) return { name: 'Reddit', cards: () => qa(document, 'shreddit-post'),
      url: c => abs(c.getAttribute('permalink')), text: c => clip(c.getAttribute('post-title'), 250), by: c => clip(c.getAttribute('author'), 40), pop: c => num(c.getAttribute('score')), adult: c => c.hasAttribute('nsfw') || c.getAttribute('is-nsfw') === 'true', min: 60 };
    if (/pixiv\.net$/.test(HOST)) return { name: 'Pixiv', adult: true, cards: () => qa(document, 'li:has(a[href*="/artworks/"]), div:has(> a[href*="/artworks/"])').filter(c => q1(c, 'img')), url: c => { const a = q1(c, 'a[href*="/artworks/"]'); return a ? a.href : ''; }, min: 60 };
    return null;
  })();

  function describe(card, media) {
    const a = A || {}, g = (f, ...x) => { try { return f ? f(...x) : undefined; } catch (e) { return undefined; } };
    let thumb = g(a.thumb, card) || '', video = '';
    const vids = qa(card, 'video'); const v = vids.find(x => big(x, a.min || 100)) || (media && media.tagName === 'VIDEO' ? media : null);
    if (v) { video = vidSrc(v); if (!thumb) thumb = abs(v.poster || ''); }
    if (!thumb) { const imgs = (media && media.tagName === 'IMG' ? [media] : []).concat(qa(card, 'img')); const im = imgs.find(x => big(x, a.min || 100) && !BAD.test(srcOf(x))); if (im) thumb = srcOf(im); }
    if (!thumb && !video) return null;
    if (thumb && BAD.test(thumb) && !video) return null;
    const raw = thumb; thumb = upgrade(thumb);
    // 원본(크게 보기·저장용): 그림을 감싼 링크가 그림 파일 자체면 그게 원본, 아니면 줄이기 전 주소
    const IMGF = /\.(jpe?g|png|gif|webp|avif|bmp)$/i, la = [media && media.closest ? media.closest('a[href]') : null].concat(qa(card, 'a[href]')).filter(Boolean);
    const fl = la.map(x => abs(x.getAttribute('href') || '')).find(h => { try { return h && IMGF.test(new URL(h).pathname); } catch (e) { return false; } });
    const full = video ? '' : (fl && fl !== thumb ? fl : raw !== thumb ? raw : '');
    let url = g(a.url, card) || ''; if (!url) { const l = media && media.closest ? media.closest('a[href]') : null; url = l ? abs(l.href) : ''; }
    if (!url) { const ls = qa(card, 'a[href]').map(x => x.href).filter(h => abs(h) && h !== location.href && !/^javascript:/i.test(h)); url = ls.find(h => /status|pin\/|\/b\/|comments|post|view|artworks|images|read|article|\d{4,}/.test(h)) || ls[0] || location.href; }
    const text = g(a.text, card) || clip(card.innerText, 300);
    const by = g(a.by, card) || clip((q1(card, BYSEL) || {}).textContent, 40);
    const adultF = a.adult; const adult = typeof adultF === 'function' ? g(adultF, card) !== false : adultF !== false;
    return { id: hash(video || thumb || url), site: a.name || HOST, url: abs(url) || location.href, thumb, full, video, title: clip((media && media.alt) || text, 200) || document.title, text, by, pop: g(a.pop, card) || 0, adult, ts: Date.now(), pageUrl: location.href, pageOrigin: location.origin };
  }
  function cardOf(m) {
    let el = m, best = m.parentElement;
    for (let i = 0; i < 10; i++) { const p = el.parentElement; if (!p || p === document.body || p === document.documentElement) break; if (qa(p, 'img,video').filter(x => big(x)).length > 1) break; best = p; el = p; }
    return best || m;
  }
  const seen = new Set(); let pending = [];
  function scan(all) {
    const out = [], add = it => { if (!it) return; const k = it.video || it.thumb; if (all || !seen.has(k)) { seen.add(k); out.push(it); } };
    if (A) for (const c of A.cards()) add(describe(c, null));
    if (!out.length && !(A && !all && seen.size)) { // 일반 방식: 큰 그림/영상마다 카드 찾기
      const min = (A && A.min) || 100;
      for (const m of qa(document, 'img, video')) { if (!big(m, min)) continue; const s = m.tagName === 'IMG' ? srcOf(m) : (m.poster || vidSrc(m)); if (!s || BAD.test(s)) continue; add(describe(cardOf(m), m)); }
    }
    return out;
  }
  let JOB = '';
  async function send(items) {
    if (!items.length) return { n: 0 };
    try { return await chrome.runtime.sendMessage({ cmd: 'items', items, page: HOST, job: JOB }) || {}; } catch (e) { return { error: '확장프로그램 연결이 끊겼어 — 페이지를 새로고침해 줘' }; }
  }
  let stop = false;
  async function collectOnce() { const r = await send(scan(false)); return r; }
  async function scrollCollect(sec) {
    stop = false; const y0 = scrollY, end = Date.now() + sec * 1000; let stuck = 0; const agg = { n: 0, added: 0, thumbs: 0, delivered: 0, appTabs: 0, error: '' };
    const take = r => { agg.n += r.n || 0; agg.added += r.added || 0; agg.thumbs += r.thumbs || 0; agg.delivered = Math.max(agg.delivered, r.delivered || 0); agg.appTabs = Math.max(agg.appTabs, r.appTabs || 0); if (r.error) agg.error = r.error; try { chrome.runtime.sendMessage({ cmd: 'progress', total: agg.n }); } catch (e) { } };
    while (Date.now() < end && !stop) {
      take(await collectOnce());
      const before = document.documentElement.scrollHeight; scrollBy(0, Math.round(innerHeight * 0.85)); await sleep(1100);
      if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4 && document.documentElement.scrollHeight === before) { if (++stuck >= 3) break; } else stuck = 0;
    }
    take(await collectOnce()); scrollTo(0, y0); return agg;
  }
  chrome.runtime.onMessage.addListener((msg, s, send2) => {
    if (!msg) return;
    if (msg.cmd === 'collect') { collectOnce().then(r => send2({ ...r, site: A ? A.name : HOST })); return true; }
    if (msg.cmd === 'collectAll') { send(scan(true)).then(r => send2({ ...r, site: A ? A.name : HOST })); return true; }
    if (msg.cmd === 'scrollCollect') { JOB = msg.job || ''; scrollCollect(msg.seconds || 20).then(r => send2({ ...r, site: A ? A.name : HOST })); return true; }
    if (msg.cmd === 'stop') { stop = true; send2({ ok: true }); }
    if (msg.cmd === 'links') { // 🧭 탐험용: 이 페이지의 같은 사이트 링크 + 글자
      const out = new Map(), SKIP = /(logout|log-out|signout|sign-out|login|signin|signup|register|join|setting|account|password|privacy|terms|policy|help|support|contact|about|cart|checkout|purchase|premium|upload|delete|report|block|mute|ads?\b|advert|javascript:|mailto:|#$)/i;
      for (const a of qa(document, 'a[href]')) { const h = abs(a.getAttribute('href')); if (!h || out.has(h)) continue; let u; try { u = new URL(h); } catch (e) { continue; }
        if (SKIP.test(h) || /\.(zip|rar|7z|exe|dmg|apk|pdf|mp3|mp4|jpe?g|png|gif|webp)(\?|$)/i.test(u.pathname)) continue;
        const t = clip([a.textContent, a.title, a.getAttribute('aria-label'), (q1(a, 'img') || {}).alt].filter(Boolean).join(' '), 120);
        const nav = !!a.closest('nav, header, [role=navigation], [class*=menu], [class*=category], [class*=tab], [class*=gnb], [class*=lnb], aside');
        out.set(h, { href: h, text: t, nav, img: !!q1(a, 'img') }); if (out.size >= 500) break; }
      send2({ links: [...out.values()], title: document.title }); return true; }
    if (msg.cmd === 'ping') send2({ ok: true, host: HOST, adapter: A ? A.name : null });
  });
  // 자동 수집: 이 사이트를 켜 둔 경우, 스크롤·DOM 변화 때마다 새 항목만
  let obs = null, timer = null;
  function autoOn() { if (obs) return; const run = () => { clearTimeout(timer); timer = setTimeout(collectOnce, 1500); }; obs = new MutationObserver(run); obs.observe(document.body, { childList: true, subtree: true }); addEventListener('scroll', run, { passive: true }); run(); }
  function autoOff() { if (obs) { obs.disconnect(); obs = null; } }
  const applyAuto = async () => { try { const { autoHosts = [] } = await chrome.storage.local.get('autoHosts'); autoHosts.includes(HOST) ? autoOn() : autoOff(); } catch (e) { } };
  applyAuto(); try { chrome.storage.onChanged.addListener(c => { if (c.autoHosts) applyAuto(); }); } catch (e) { }
})();
