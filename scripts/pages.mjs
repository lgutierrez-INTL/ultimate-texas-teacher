import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const file = new URL('../index.html', import.meta.url);
function page(endpoint) {
  const html = readFileSync(file, 'utf8');
  const csp = /connect-src [^;]+;/g, setting = /const TABLE_ENDPOINT='[^']*';/g;
  if (html.match(csp)?.length !== 1 || html.match(setting)?.length !== 1) {
    throw Error('Revisa la configuración de la CSP y TABLE_ENDPOINT en index.html.');
  }
  return html.replace(csp, `connect-src ${endpoint || "'none'"};`)
    .replace(setting, `const TABLE_ENDPOINT='${endpoint}';`);
}

if (process.argv[2] === 'configure') {
  const endpoint = process.argv[3];
  if (endpoint !== 'off' && !/^wss:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(endpoint)) {
    throw Error('Usa el origen exacto wss://nombre.subdominio.workers.dev sin ruta, o "off".');
  }
  writeFileSync(file, page(endpoint === 'off' ? '' : endpoint));
} else {
  createServer((req, res) => {
    if (req.method !== 'GET' || !['/', '/index.html'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(page('ws://127.0.0.1:8787'));
  }).listen(8788, '127.0.0.1', () => console.log('Vista local: http://127.0.0.1:8788'));
}
