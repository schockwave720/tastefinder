// Cloudflare 커넥터(execute)용 배포 코드를 만든다: node relay/mkdeploy.mjs > /tmp/tf_relay_deploy.js  (비밀값 없음)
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
  const sd = await cloudflare.request({ method: 'POST', path: \`/accounts/\${accountId}/workers/scripts/\${name}/subdomain\`, body: { enabled: true, previews_enabled: false } });
  const sub = await cloudflare.request({ method: 'GET', path: \`/accounts/\${accountId}/workers/subdomain\` });
  return { upload: up.success, errors: up.errors, subdomain_enabled: sd.success, url: \`https://\${name}.\${sub.result && sub.result.subdomain}.workers.dev\` };
}`);
