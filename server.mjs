import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const port = Number(process.env.PORT ?? 8080);
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript'};
const files = new Set([
  'online.mjs', 'network.mjs', 'room.mjs', 'node_modules/peerjs/dist/peerjs.min.js',
  'index.html', 'style.css', 'app.mjs', 'assets.mjs', 'keyboard.mjs', 'renderer.mjs', 'engine.mjs',
  'campaign.mjs', 'campaign-enemies.mjs', 'world-renderer.mjs', 'password.mjs',
  'original-DOS/DYNA.EXE', 'original-DOS/DEMO.DAT',
  ...['01','02','04','05','06','07','08','15','18','19'].map(id => 'original-DOS/GFX/' + id + '.IMG')
]);
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0].slice(1) || 'index.html';
  if (!files.has(path) || !['GET','HEAD'].includes(req.method)) { res.writeHead(404).end(); return; }
  try {
    const data = await readFile(new URL(path, import.meta.url));
    res.writeHead(200, {'Content-Type': types[extname(path)] ?? 'application/octet-stream', 'Content-Length': data.length});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404).end(); }
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log('Dyna Blaster: http://127.0.0.1:' + server.address().port));
