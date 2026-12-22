import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildSync } from 'esbuild';

const src = new URL('../src/', import.meta.url);
const read = name => readFileSync(new URL(name, src), 'utf8').replaceAll('\r\n', '\n');
export const validEndpoint = value => value === '' || /^wss:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(value);

export function buildPage(endpoint = JSON.parse(read('endpoint.json'))) {
  if (!validEndpoint(endpoint) && endpoint !== 'ws://127.0.0.1:8787') throw Error('Destino de mesas no válido.');
  const bundle = buildSync({
    absWorkingDir: fileURLToPath(src), entryPoints: ['app.js'], write: false, bundle: true,
    format: 'iife', charset: 'utf8', target: 'es2022', define: { TABLE_ENDPOINT: JSON.stringify(endpoint) }
  });
  const script = bundle.outputFiles[0].text;
  const hash = createHash('sha256').update('\n' + script).digest('base64');
  const origins = endpoint ? `${endpoint} ${endpoint.replace(/^ws/, 'http')}` : "'none'";
  const style = ['app.css', 'rooms.css', 'training.css'].map(read).join('');
  return read('shell.html').replace('{{HASH}}', hash).replace('{{CONNECT}}', origins)
    .replace('{{STYLE}}', () => style).replace('{{SCRIPT}}', () => script);
}
