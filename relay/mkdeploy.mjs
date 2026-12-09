// Cloudflare 커넥터(execute)용 배포 코드를 만든다: node relay/mkdeploy.mjs > /tmp/tf_relay_deploy.js
// /fetch 토큰(FETCH_TOKEN)도 같이 넣으려면: FETCH_TOKEN=$(...sha256 hex...) node relay/mkdeploy.mjs > /tmp/…  (토큰은 저장소에 안 남고, 만든 파일은 쓰고 바로 지움)
// 토큰 = sha256('tfrelay:' + 내 OpenRouter 키) 16진수 — 앱이 금고를 열면 똑같이 계산해서 X-Relay-Token 헤더로 보냄.
import fs from 'node:fs';
const code = fs.readFileSync(new URL('./worker.js', import.meta.url), 'utf8');
process.stdout.write(`async () => {
  const name = 'tastefinder-relay';
  const accs = await cloudflare.request({ method: 'GET', path: '/accounts' });
  const accountId = accs.result[0].id;
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({ main_module: 'worker.js', compatibility_date: '2026-11-01', keep_bindings: ['secret_text'] })], { type: 'application/json' }));
  form.append('worker.js', new Blob([${JSON.stringify(code)}], { type: 'application/javascript+module' }), 'worker.js');
  const up = await cloudflare.request({ method: 'PUT', path: \`/accounts/\${accountId}/workers/scripts/\${name}\`, body: form });
  ${process.env.FETCH_TOKEN ? `const sec = await cloudflare.request({ method: 'PUT', path: '/accounts/' + accountId + '/workers/scripts/' + name + '/secrets', body: { name: 'FETCH_TOKEN', text: ${JSON.stringify(process.env.FETCH_TOKEN)}, type: 'secret_text' } });` : 'const sec = null;'}
  const sd = await cloudflare.request({ method: 'POST', path: \`/accounts/\${accountId}/workers/scripts/\${name}/subdomain\`, body: { enabled: true, previews_enabled: false } });
  const sub = await cloudflare.request({ method: 'GET', path: \`/accounts/\${accountId}/workers/subdomain\` });
  return { upload: up.success, secret_set: sec ? sec.success : 'skipped', errors: up.errors, subdomain_enabled: sd.success, url: \`https://\${name}.\${sub.result && sub.result.subdomain}.workers.dev\` };
}`);
