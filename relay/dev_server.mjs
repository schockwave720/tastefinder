// 로컬 테스트용: node relay/dev_server.mjs → http://localhost:8787 (Cloudflare 배포 없이 같은 코드를 돌림)
import http from 'node:http';
import worker from './worker.js';
const PORT = +process.env.PORT || 8787;
http.createServer(async (req, res) => {
  const r = await worker.fetch(new Request('http://localhost:' + PORT + req.url, { method: req.method, headers: req.headers }));
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log('relay dev on ' + PORT));
