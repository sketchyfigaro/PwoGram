import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { handleAuthRequest } from './auth.js';
import { handleApiRequest, runAutomations } from './api.js';
import { ready } from './db.js';

const root = resolve(new URL('..', import.meta.url).pathname);
const dist = join(root, 'dist');
const port = Number(process.env.PORT || 3000);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };
function sendFile(res, path) { if (!existsSync(path) || !statSync(path).isFile()) return false; res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'Cache-Control': extname(path) === '.html' ? 'no-cache' : 'public, max-age=3600' }); createReadStream(path).pipe(res); return true; }

await ready;
const server = createServer(async (req, res) => {
  try {
    if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    if (req.url?.startsWith('/api/auth')) { await handleAuthRequest(req, res, () => {}); return; }
    if (req.url?.startsWith('/api/')) { await handleApiRequest(req, res, () => {}); return; }
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    const requested = normalize(join(dist, pathname));
    if (requested !== dist && !requested.startsWith(`${dist}/`)) { res.writeHead(400); res.end('Bad request'); return; }
    if (sendFile(res, requested)) return;
    if (sendFile(res, join(dist, 'index.html'))) return;
    res.writeHead(404); res.end('Not found');
  } catch (error) { console.error('[server]', error); res.writeHead(500); res.end('Server error'); }
});
server.listen(port, '0.0.0.0', () => console.log(`PwoGram server listening on ${port}`));
const automationInterval = 15 * 60 * 1000;
void runAutomations().catch((error) => console.error('[automation]', error?.message || error));
setInterval(() => runAutomations().catch((error) => console.error('[automation]', error?.message || error)), automationInterval).unref();
