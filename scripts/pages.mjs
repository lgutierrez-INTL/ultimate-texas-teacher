import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { buildPage, validEndpoint } from './build.mjs';

const mode = process.argv[2];
if (mode === 'build' || mode === 'configure') {
  let endpoint;
  if (mode === 'configure') {
    endpoint = process.argv[3] === 'off' ? '' : process.argv[3];
    if (!validEndpoint(endpoint)) throw Error('Usa wss://nombre.subdominio.workers.dev sin ruta, o "off".');
  }
  const html = buildPage(endpoint);
  if (mode === 'configure') writeFileSync(new URL('../src/endpoint.json', import.meta.url), JSON.stringify(endpoint) + '\n');
  writeFileSync(new URL('../index.html', import.meta.url), html.replaceAll('\n', '\r\n'));
} else {
  createServer((req, res) => {
    if (req.method !== 'GET' || !['/', '/index.html'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const html = buildPage('ws://127.0.0.1:8787');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    } catch (error) {
      console.error(error);
      res.writeHead(500).end('No se pudo compilar la aplicación.');
    }
  }).listen(8788, '127.0.0.1', () => console.log('Vista local: http://localhost:8788'));
}
