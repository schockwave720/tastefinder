const $ = s => document.querySelector(s);
let tab = null, host = '', busy = false;
const say = (t, c) => { $('#msg').className = c || 'muted'; $('#msg').textContent = t; };
async function status() {
  const s = await chrome.runtime.sendMessage({ cmd: 'status' });
  $('#state').textContent = `수집함 ${s.total}개 · 그림발굴하기 툴 탭 ${s.appTabs ? s.appTabs + '개 연결' : '없음 (열어 두면 바로 전달돼)'}`;
}
async function ensureInjected() { // 확장 설치 전에 열려 있던 탭은 수집 스크립트가 없어서 지금 넣어 줌
  try { return await chrome.tabs.sendMessage(tab.id, { cmd: 'ping' }); }
  catch (e) { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['collect.js'] }); return await chrome.tabs.sendMessage(tab.id, { cmd: 'ping' }); }
}
function show(r) {
  if (!r) return say('응답이 없어 — 이 페이지에선 수집이 안 돼 (chrome:// 같은 특수 페이지)', 'err');
  if (r.error) return say(r.error, 'err');
  if (!r.n) return say(`✓ ${r.site || host}: 새로 모을 게 없어 (이미 수집함에 있거나, 이 페이지에 그림·영상이 안 보여)`, 'ok');
  say(`✓ ${r.site || host}: 이번에 ${r.n || 0}개 · 새로 ${r.added || 0}개 · 썸네일 ${r.thumbs || 0}개 · 툴 탭 ${r.delivered || 0}/${r.appTabs || 0}` + (r.appTabs && !r.delivered ? ' (툴 탭을 새로고침해 줘)' : ''), 'ok');
}
async function run(cmd, extra) {
  if (busy) return; busy = true; $('#once').disabled = true; say('수집 중…');
  try { await ensureInjected(); show(await chrome.tabs.sendMessage(tab.id, { cmd, ...extra })); } catch (e) { say('이 페이지에선 수집할 수 없어: ' + (e.message || e), 'err'); }
  busy = false; $('#once').disabled = false; $('#stop').style.display = 'none'; status();
}
(async () => {
  const forced = +new URLSearchParams(location.search).get('tab'); // 시험용: popup.html?tab=<탭 id>
  tab = forced ? await chrome.tabs.get(forced) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  try { host = new URL(tab.url).hostname.replace(/^www\./, ''); } catch (e) { }
  $('#site').textContent = host || '(이 페이지는 수집 불가)';
  const st = await chrome.storage.local.get(['autoHosts', 'onopen']); const auto = st.autoHosts || [];
  $('#auto').checked = auto.includes(host); $('#onopen').checked = st.onopen !== false;
  $('#auto').onchange = async e => { const a = new Set((await chrome.storage.local.get('autoHosts')).autoHosts || []); e.target.checked ? a.add(host) : a.delete(host); await chrome.storage.local.set({ autoHosts: [...a] }); say(e.target.checked ? '✓ 이 사이트는 이제 자동 수집' : '자동 수집 꺼짐'); };
  $('#onopen').onchange = e => chrome.storage.local.set({ onopen: e.target.checked });
  $('#once').onclick = () => run('collect'); $('#scroll').onclick = () => { $('#stop').style.display = ''; run('scrollCollect', { seconds: +$('#secs').value || 20 }); };
  $('#stop').onclick = () => chrome.tabs.sendMessage(tab.id, { cmd: 'stop' });
  $('#clear').onclick = async () => { await chrome.runtime.sendMessage({ cmd: 'clearInbox' }); say('수집함을 비웠어 (툴 쪽은 툴의 비우기 버튼)'); status(); };
  $('#open').onclick = async () => { const t = await chrome.tabs.query({ url: ['https://schockwave720.github.io/tastefinder/*'] }); t.length ? chrome.tabs.update(t[0].id, { active: true }) : chrome.tabs.create({ url: 'https://schockwave720.github.io/tastefinder/' }); };
  chrome.runtime.onMessage.addListener(m => { if (m && m.cmd === 'progress') say(`스크롤하며 수집 중… 지금까지 ${m.total}개`); });
  status();
  if (/^https?:/.test(tab.url || '') && st.onopen !== false) run('collect');
})();
