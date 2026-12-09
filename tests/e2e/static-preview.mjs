import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const output = resolve(process.argv[4] || 'dist');
const port = Number(process.argv[2]);
const mount = process.argv[3];
const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json'],
  ['.woff2', 'font/woff2'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);

createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  const path = resolve(output, pathname.slice(mount.length) || 'index.html');
  if (!pathname.startsWith(mount) || !path.startsWith(output + sep)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const file = await readFile(path);
    response.writeHead(200, { 'Content-Type': types.get(extname(path)) ?? 'application/octet-stream' });
    response.end(request.method === 'HEAD' ? undefined : file);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1');
