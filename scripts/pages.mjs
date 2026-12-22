import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const file = new URL('../index.html', import.meta.url);
function page(endpoint) {
  const html = readFileSync(file, 'utf8');
  const csp = /connect-src [^;]+;/g, setting = /const TABLE_ENDPOINT='[^']*';/g;
  if (html.match(csp)?.length !== 1 || html.match(setting)?.length !== 1) {
    throw Error('Revisa la configuración de la CSP y TABLE_ENDPOINT en index.html.');
  }
  const page = html.replace(csp, `connect-src ${endpoint ? endpoint + ' ' + endpoint.replace(/^ws/, 'http') : "'none'"};`)
    .replace(setting, `const TABLE_ENDPOINT='${endpoint}';`);
  const code = page.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!code || !/script-src [^;]+;/.test(page)) throw Error('Falta el script de la página o su política.');
  const hash = createHash('sha256').update(code.replaceAll('\r\n', '\n')).digest('base64');
  return page.replace(/script-src [^;]+;/, `script-src 'sha256-${hash}';`);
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
