import { DurableObject } from 'cloudflare:workers';
import { command, dealIfReady, enter, expire, newTable, SeatExpired, snapshot, syncReservations, TableError } from './table.mjs';
import { accountRequest, keyDigest } from './account.mjs';
export { Account } from './account.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const lifetime = 24 * 60 * 60 * 1000;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (request.headers.get('Origin') !== env.APP_ORIGIN) return new Response(null, { status: 403 });
    if (url.pathname.startsWith('/cuenta/')) return accountRequest(request, env, url);
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response(null, { status: 426 });
    }
    const create = url.pathname === '/nueva';
    if (url.search || (!create && !/^\/mesa\/[A-HJ-NP-Z2-9]{10}$/.test(url.pathname))) {
      return new Response(null, { status: 404 });
    }
    if (create) {
      const bytes = crypto.getRandomValues(new Uint8Array(10));
      url.pathname += '/' + Array.from(bytes, b => alphabet[b % 32]).join('');
    }
    const code = url.pathname.split('/')[2];
    return env.TABLES.get(env.TABLES.idFromName(code)).fetch(new Request(url, request));
  }
};

function seatKey(secret) {
  if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/.test(secret)) throw new TableError('Acceso no válido.');
  return keyDigest(secret);
}

function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) throw new TableError('Mensaje no válido.');
  let msg;
  try { msg = JSON.parse(raw); }
  catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    throw new TableError('Mensaje no válido.');
  }
  if (!msg || typeof msg.type !== 'string') throw new TableError('Falta la acción.');
  return msg;
}

export class Table extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const [, route, code] = new URL(request.url).pathname.split('/');
    if (this.ctx.getWebSockets().length >= 18) return new Response(null, { status: 429 });
    const pair = new WebSocketPair();
    const until = Date.now() + 15000;
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ code, create: route === 'nueva', until });
    const alarm = await this.ctx.storage.getAlarm();
    if (!alarm || alarm > until) await this.ctx.storage.setAlarm(until);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  webSocketMessage(ws, raw) { return this.update(ws, raw); }
  webSocketClose(ws) {
    ws.close(1000, '');
    return this.update(ws);
  }
  webSocketError(ws) { return this.update(ws); }
  alarm() { return this.update(); }

  update(ws, raw) {
    // Serialize admission, clock and actions, including across storage and digest awaits.
    return this.ctx.blockConcurrencyWhile(async () => {
      const storage = this.ctx.storage, now = Date.now();
      let t = await storage.get('table');
      const clients = new Map();
      let next = Infinity;
      for (const socket of this.ctx.getWebSockets()) {
        if (socket.readyState !== WebSocket.OPEN || (socket === ws && raw === undefined)) continue;
        const info = socket.deserializeAttachment();
        if (info.id) clients.set(socket, info.id);
        else if (info.until <= now) socket.close(4003, 'Tiempo de acceso agotado.');
        else if (socket !== ws) next = Math.min(next, info.until);
      }
      if (t && t.expires <= now) {
        for (const socket of this.ctx.getWebSockets()) socket.close(4003, 'La mesa venció.');
        await storage.deleteAll();
        return;
      }
      const timedOut = t && expire(t, now);
      const reservationsChanged = t && syncReservations(t, new Set(clients.values()), now);
      let membershipChanged = reservationsChanged || (ws && raw === undefined);
      let changed = timedOut, notify = timedOut || membershipChanged, privateUpdate = false;
      if (ws && raw !== undefined && ws.readyState === WebSocket.OPEN) {
        try {
          const msg = parse(raw);
          const info = ws.deserializeAttachment();
          if (!info.id) {
            if (msg.type !== 'hello' || !(now < info.until)) throw new TableError('Acceso no válido.');
            if (info.create && t) throw new TableError('Vuelve a crear la mesa.');
            if (!info.create && !t) throw new TableError('La mesa no existe o ya venció.');
            const key = await seatKey(msg.secret);
            const table = t || newTable(info.code, msg.seconds);
            const id = enter(table, key, msg);
            t = table;
            for (const [other, otherId] of clients) {
              if (otherId !== id) continue;
              clients.delete(other);
              other.serializeAttachment({ until: 0 });
              other.close(4001, 'Tu asiento se retomó en otra conexión.');
            }
            ws.serializeAttachment({ id });
            clients.set(ws, id);
            membershipChanged = true;
          } else {
            if (!t || !clients.has(ws)) throw new TableError('Asiento no disponible.');
            command(t, info.id, msg, new Set(clients.values()), now);
            privateUpdate = !timedOut && !membershipChanged && ['coach', 'hint'].includes(msg.type);
          }
          changed = notify = true;
        } catch (err) {
          if (!(err instanceof TableError)) throw err;
          if (clients.has(ws)) ws.send(JSON.stringify({ type: 'error', message: err.message }));
          else ws.close(err instanceof SeatExpired ? 4004 : 4003, err.message);
        }
      }
      if (t) {
        if (membershipChanged && dealIfReady(t, new Set(clients.values()), now)) changed = notify = true;
        if (changed && !t.closed) t.expires = now + lifetime;
        next = Math.min(next, t.expires, t.hand?.deadline ?? Infinity);
        if (!t.closed) for (const s of t.seats) next = Math.min(next, s.releaseAt ?? Infinity);
      }
      // KV and the alarm share the SQLite-backed Durable Object transaction.
      await storage.transaction(async tx => {
        if (t && (changed || reservationsChanged)) await tx.put('table', t);
        if (next === Infinity) await tx.deleteAlarm();
        else if (await tx.getAlarm() !== next) await tx.setAlarm(next);
      });
      if (t && notify) {
        const online = new Set(clients.values());
        for (const [socket, id] of clients) {
          if (privateUpdate && socket !== ws) continue;
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(snapshot(t, id, online, now)));
        }
      }
    });
  }
}
