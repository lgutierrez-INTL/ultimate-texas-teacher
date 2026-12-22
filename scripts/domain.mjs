import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';

// Prepare both origins locally; DNS, Pages verification and deployment are separate steps.
const host = process.argv[2]?.trim().toLowerCase();
if (!host || host.length > 253 || isIP(host) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) {
  throw Error('Indica solo el dominio propio verificado, sin protocolo, ruta ni puerto.');
}
const cname = new URL('../CNAME', import.meta.url);
const worker = new URL('../wrangler.toml', import.meta.url);
if (existsSync(cname) && readFileSync(cname, 'utf8').trim() !== host) {
  throw Error('Ya hay un dominio distinto. Revisa la migración de llaves antes de cambiarlo.');
}
const toml = readFileSync(worker, 'utf8');
const setting = /^APP_ORIGIN = "https:\/\/[^"]+"$/gm;
if (toml.match(setting)?.length !== 1) throw Error('Revisa APP_ORIGIN en wrangler.toml.');
writeFileSync(cname, host + '\n');
writeFileSync(worker, toml.replace(setting, `APP_ORIGIN = "https://${host}"`));
console.log(`Configuración local para https://${host}. No se modificaron DNS, Pages ni Cloudflare.`);
