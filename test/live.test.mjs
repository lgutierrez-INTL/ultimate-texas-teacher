import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import WebSocket from 'ws';

const url = 'ws://127.0.0.1:8787', origin = 'http://localhost:8788';
async function client(t, name, code, secret, seconds = 30) {
  const ws = new WebSocket(url + (code ? '/mesa/' + code : '/nueva'), { origin });
  t.after(() => ws.close());
  const c = { ws, secret: secret || randomBytes(32).toString('hex'), messages: [] };
  ws.on('message', raw => {
    const data = JSON.parse(raw);
    if (data.type === 'state') c.state = data;
    c.messages.push(data);
  });
  c.wait = async (match, timeout = 9000) => {
    const signal = AbortSignal.timeout(timeout);
    while (!c.state || !match(c.state)) await once(ws, 'message', { signal });
    return c.state;
  };
  c.send = async (type, fields = {}, error = false) => {
    const answer = once(ws, 'message', { signal: AbortSignal.timeout(5000) });
    ws.send(JSON.stringify({ type, round: c.state.round, stage: c.state.hand?.stage, ...fields }));
    const [raw] = await answer;
    const data = JSON.parse(raw);
    assert.equal(data.type, error ? 'error' : 'state', data.message);
    return data;
  };
  await once(ws, 'open');
  const initial = Promise.race([
    once(ws, 'message').then(() => c),
    once(ws, 'close').then(([status, reason]) => { throw Error(`${status}: ${reason}`); })
  ]);
  ws.send(JSON.stringify({ type: 'hello', name, secret: c.secret, resume: !!secret, seconds }));
  return initial;
}

test('el Worker rechaza otros orígenes', async () => {
  const ws = new WebSocket(url + '/nueva', { origin: 'https://example.org' });
  const [err] = await once(ws, 'error');
  assert.match(err.message, /403/);
});

test('la API privada exige el origen de la app y una sesión incluso para leer la práctica', async () => {
  const api = 'http://127.0.0.1:8787/cuenta/load';
  const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Player': 'prueba-local' };
  const preflight = await fetch(api, { method: 'OPTIONS', headers });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
  const wrong = await fetch(api, { method: 'OPTIONS', headers: { Origin: 'https://example.org' } });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.headers.get('Access-Control-Allow-Origin'), null);
  const guest = await fetch(api, { method: 'POST', headers, body: '{}' });
  assert.equal(guest.status, 401);
  assert.equal(guest.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(Object.keys(await guest.json()), ['message']);
  const backup = await fetch('http://127.0.0.1:8787/cuenta/options', {
    method:'POST', headers, body:JSON.stringify({mode:'confirm'})
  });
  assert.equal(backup.status,401);
});

test('tres conectados: el anfitrión no puede saltarse al tercero y su salida activa un solo reparto', async t => {
  const a = await client(t, 'Ana');
  const b = await client(t, 'Beto', a.state.code);
  const c = await client(t, 'Caro', a.state.code);
  await Promise.all([a,b].map(p => p.wait(s => s.seats.length === 3)));
  await a.send('ready', { ante: 25, trips: 10 });
  await b.wait(s => s.seats[0].ready);
  await b.send('ready', { ante: 50, trips: 0 });
  await a.wait(s => s.seats[1].ready);
  await a.send('deal', {}, true);
  assert.equal(a.state.hand, null);
  assert.equal(a.state.me.funds, 1000);
  c.ws.close();
  await Promise.all([a,b].map(p => p.wait(s => s.round === 1)));
  assert.equal(a.state.me.funds, 940);
  assert.equal(b.state.me.funds, 900);
  const re = await client(t, 'Caro', a.state.code, c.secret);
  assert.equal(re.state.me.funds, 1000);
  assert.ok(!re.state.seats[2].hand);
  assert.ok(!re.state.seats[0].hand.cards);
  await a.wait(s => s.seats[2].online);
  await a.send('ready', { ante: 25, trips: 10, round: 0 }, true);
  assert.equal(a.state.me.funds, 940);
});

test('reconectar con una apuesta confirmada completa el mínimo sin un segundo cargo', async t => {
  const a = await client(t, 'Ana');
  const { code } = a.state;
  await a.send('ready', { ante: 25, trips: 10 });
  const b = await client(t, 'Beto', code);
  a.ws.close();
  await b.wait(s => !s.seats[0].online);
  await b.send('ready', { ante: 50, trips: 0 });
  assert.equal(b.state.hand, null);
  assert.equal(b.state.me.funds, 1000);
  const back = await client(t, 'Ana', code, a.secret);
  await b.wait(s => s.round === 1);
  assert.equal(back.state.round, 1);
  assert.equal(back.state.me.funds, 940);
  assert.equal(b.state.me.funds, 900);
  assert.equal(back.state.seats[1].hand.cards, undefined);
  const resumed = await client(t, 'Ana', code, a.secret);
  assert.equal(resumed.state.me.funds, 940);
  assert.deepEqual(resumed.state.seats[0].hand.cards, back.state.seats[0].hand.cards);
});

test('el marcador se actualiza en otros sockets sin enviar saldo, recargas, naipes ni pistas privadas', async t => {
  const a = await client(t, 'Ana');
  const b = await client(t, 'Beto', a.state.code);
  await a.wait(s => s.seats.length === 2);
  await a.send('ready', { ante: 10, trips: 0 });
  await b.wait(s => s.seats[0].ready);
  await b.send('ready', { ante: 25, trips: 0 });
  await a.wait(s => s.round === 1);
  await a.send('hint');
  const before = b.state;
  await a.send('refill', { seq: 0, amount: 87654 });
  const after = await b.wait(s => s.scoreboard[0].refilled);
  assert.deepEqual(after, { ...before, now: after.now, scoreboard: [
    { id: 1, name: 'Ana', good: 0, count: 0, net: 0, refilled: true }, before.scoreboard[1]
  ] });
  assert.ok(a.state.me.hint);
  assert.equal(a.state.me.funds, 88634);
  await a.send('act', { a: 4 });
  await b.wait(s => !s.seats[0].hand.pending);
  await b.send('act', { a: 4 });
  await a.wait(s => s.hand.stage === 3);
  const scores = b.state.scoreboard;
  assert.deepEqual(a.state.scoreboard, scores);
  assert.equal(scores.find(s => s.id === 1).net, a.state.me.result.net);
  await a.send('refill', { seq: 0, amount: 87654 }, true);
  a.ws.close();
  await b.wait(s => !s.seats[0].online);
  const back = await client(t, 'Ana', b.state.code, a.secret);
  assert.deepEqual(back.state.scoreboard, scores);
  assert.equal(back.state.me.refills, 1);
});

test('seis clientes: identidad, privacidad del protocolo, reingreso, chat y cierre', { timeout: 30000 }, async t => {
  const a = await client(t, 'A');
  const { code } = a.state;
  assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
  await a.send('ready', { ante: 25, trips: 10 });
  await a.send('deal', {}, true);
  const b = await client(t, 'B', code);
  await a.wait(s => s.seats.length === 2);
  await b.send('ready', { ante: 50, trips: 0 });
  await a.wait(s => s.round === 1);
  await b.wait(s => s.round === 1);
  const cards = a.state.seats[0].hand.cards, other = b.state.seats[1].hand.cards;
  assert.equal(new Set([...cards, ...other]).size, 4);
  assert.equal(a.state.me.funds, 940);
  assert.equal(b.state.me.funds, 900);
  await a.send('hint');
  await b.send('coach', { enabled: false });
  await a.send('chat', { text: 'Saludos <b>!</b>', id: 2, cards, hint: a.state.me.hint });
  await b.wait(s => s.chat.length === 1);
  assert.deepEqual(Object.keys(b.state.chat[0]).sort(), ['id','text','time']);
  assert.equal(b.state.chat[0].id, 1);
  assert.equal(b.state.me.coach, false);
  for (const msg of b.messages.filter(m => m.hand)) {
    assert.equal(msg.seats[0].hand.cards, undefined);
    assert.equal(msg.hand.dealer, undefined);
    assert.deepEqual(msg.hand.board, []);
    assert.doesNotMatch(JSON.stringify(msg), /"why"|"rule_id"|"key"|"secret"|"hint":true/);
  }
  await b.send('show', { id: 1 });
  await a.wait(s => s.seats[1].hand.shown);
  assert.deepEqual(a.state.seats[1].hand.cards, other);
  assert.equal(b.state.seats[0].hand.cards, undefined);
  const c = await client(t, 'C', code);
  assert.equal(c.state.me.pending, false);
  assert.equal(c.state.seats[0].hand.cards, undefined);
  assert.deepEqual(c.state.seats[1].hand.cards, other);
  await c.send('act', { id: 1, a: 0 }, true);
  await c.send('ready', { ante: 25, trips: 0 }, true);
  await assert.rejects(client(t, 'A', code, randomBytes(32).toString('hex')), /4004/);
  a.ws.terminate();
  await b.wait(s => !s.seats[0].online);
  assert.equal(b.state.host, 2);
  const re = await client(t, 'Otro', code, a.secret);
  assert.deepEqual(re.state.seats[0].hand.cards, cards);
  assert.equal(re.state.seats[0].name, 'A');
  assert.ok(re.state.me.hint);
  assert.equal(re.state.hand.deadline, a.state.hand.deadline);
  await b.wait(s => s.host === 1);
  await re.send('act', { a: 0 });
  await b.wait(s => !s.seats[0].hand.pending);
  await b.send('act', { a: 0 });
  await re.wait(s => s.hand.stage === 1);
  assert.deepEqual(re.state.hand.board, b.state.hand.board);
  assert.equal(re.state.hand.board.length, 3);
  await re.send('act', { a: 0, stage: 0 }, true);
  await re.send('act', { a: 0 });
  await b.wait(s => !s.seats[0].hand.pending);
  await b.send('act', { a: 0 });
  await re.wait(s => s.hand.stage === 2);
  assert.equal(re.state.hand.board.length, 5);
  await re.send('act', { a: -1 });
  await b.wait(s => s.seats[0].hand.play === -1);
  assert.equal(b.state.seats[0].hand.cards, undefined);
  assert.equal(b.state.hand.dealer, undefined);
  await re.send('show');
  await b.wait(s => s.seats[0].hand.shown);
  assert.deepEqual(b.state.seats[0].hand.cards, cards);
  await b.send('act', { a: 1 });
  await re.wait(s => s.hand.stage === 3);
  assert.equal(new Set([...cards,...other,...b.state.hand.board,...b.state.hand.dealer]).size, 11);
  assert.deepEqual(re.state.hand.dealer, b.state.hand.dealer);
  const net = re.state.me.net;
  await re.send('refill', { amount: 7000, seq: 0 });
  assert.equal(re.state.me.funds, 8000 + net);
  const all = [re, b, c];
  for (const name of ['D','E','F']) all.push(await client(t, name, code));
  await assert.rejects(client(t, 'G', code), /4003/);
  await Promise.all(all.map(p => p.wait(s => s.seats.length === 6)));
  await Promise.all(all.map(p => p.send('ready', { ante: 10, trips: 0 })));
  await Promise.all(all.map(p => p.wait(s => s.round === 2)));
  const holes = all.flatMap(p => {
    assert.ok(p.state.me.pending);
    const visible = p.state.seats.filter(s => s.hand.cards);
    assert.deepEqual(visible.map(s => s.id), [p.state.me.id]);
    return visible[0].hand.cards;
  });
  await Promise.all(all.map(p => p.send('act', { a: 4 })));
  await Promise.all(all.map(p => p.wait(s => s.hand.stage === 3)));
  for (const p of all) {
    assert.deepEqual(p.state.hand, re.state.hand);
    assert.equal(p.state.seats.filter(s => s.hand.cards).length, 1);
  }
  assert.equal(new Set([...holes, ...re.state.hand.board, ...re.state.hand.dealer]).size, 19);
  await re.send('finish');
  await c.wait(s => s.closed);
  assert.equal(c.state.hand, null);
  assert.equal(c.state.ranking.length, 6);
  assert.equal(c.state.ranking.find(s => s.id === 1).net, re.state.me.funds - 8000);
  assert.doesNotMatch(JSON.stringify(c.state), /"cards"|"steps"|"rule_id"|"secret"|"dealer"/);
  const final = await client(t, 'A', code, a.secret);
  assert.deepEqual(final.state.ranking, c.state.ranking);
});

test('alarmas reales: Check, Check, Fold incluso sin actividad; Play no vuelve a decidir', { timeout: 26000 }, async t => {
  const a = await client(t, 'Uno', undefined, undefined, 5);
  const b = await client(t, 'Dos', a.state.code);
  await a.wait(s => s.seats.length === 2);
  await a.send('ready', { ante: 10, trips: 0 });
  await b.wait(s => s.seats[0].ready);
  await b.send('ready', { ante: 10, trips: 0 });
  await a.wait(s => s.round === 1);
  await a.send('act', { a: 4 });
  for (const stage of [1, 2, 3]) {
    await b.wait(s => s.hand?.stage === stage);
    assert.equal(b.state.seats[0].hand.pending, false);
    assert.equal(b.state.me.pending, stage < 3);
    assert.equal(b.state.me.steps.length, stage);
  }
  await a.wait(s => s.hand.stage === 3);
  assert.deepEqual(a.state.me.steps.map(s => s.a), [4]);
  assert.deepEqual(b.state.me.steps.map(s => s.a), [0, 0, -1]);
  assert.equal(b.state.me.funds, 980);
  assert.equal(a.state.seats[1].hand.cards, undefined);
});

test('sin sockets abiertos, la mesa conserva la mano y no reinicia el plazo al volver', { timeout: 16000 }, async t => {
  const a = await client(t, 'A', undefined, undefined, 5);
  const { code } = a.state;
  const b = await client(t, 'B', code);
  await a.wait(s => s.seats.length === 2);
  await a.send('ready', { ante: 25, trips: 0 });
  await b.wait(s => s.seats[0].ready);
  await b.send('ready', { ante: 25, trips: 0 });
  const start = await a.wait(s => s.round === 1);
  await b.wait(s => s.round === 1);
  a.ws.terminate();
  b.ws.terminate();
  await new Promise(resolve => setTimeout(resolve, 5500));
  const resumed = await client(t, 'A', code, a.secret);
  const state = resumed.state;
  assert.deepEqual(state.seats[0].hand.cards, start.seats[0].hand.cards);
  assert.equal(state.seats[1].hand.cards, undefined);
  assert.equal(state.hand.board.length, 3);
  assert.equal(state.hand.deadline, start.hand.deadline + 5000);
  assert.equal(state.me.steps[0].auto, true);
  assert.equal(state.me.funds, start.me.funds);
});

test('alarma sin actividad: libera una plaza a los 120 s y conserva jugadores, chat y clasificación', { timeout: 155000 }, async t => {
  const a = await client(t, 'Ana', undefined, undefined, 5);
  const { code } = a.state, others = [];
  for (const name of ['Beto','Caro','Dani','Elena','Fer']) others.push(await client(t, name, code));
  const [b] = others;
  await Promise.all([a,...others].map(p => p.wait(s => s.seats.length === 6)));
  await a.send('chat', { text: 'Mi primera mano' });
  await a.send('refill', { amount: 500, seq: 0 });
  await Promise.all(others.map(p => p.wait(s => s.chat.length === 1)));
  await Promise.all([a,...others].map(p => p.send('ready', { ante: 25, trips: 10 })));
  await Promise.all([a,...others].map(p => p.wait(s => s.round === 1)));
  a.ws.close();
  const out = await b.wait(s => !s.seats[0].online);
  assert.equal(out.host, 2);
  assert.equal(out.seats.length, 6);
  const done = await b.wait(s => s.hand.stage === 3, 23000);
  assert.equal(done.seats[0].hand.play, -1);
  const released = await b.wait(s => s.seats.length === 5, 125000);
  assert.ok(released.now - out.now >= 120000);
  assert.deepEqual(released.seats.map(s => s.id), [2,3,4,5,6]);
  assert.equal(released.scoreboard.length, 5);
  assert.ok(!released.scoreboard.some(s => s.id === 1));
  assert.ok(released.seats.every(s => s.online));
  assert.equal(released.chat[0].name, 'Ana');
  assert.equal(released.host, 2);
  await assert.rejects(client(t, 'Ana', code, a.secret), /4004/);
  const fresh = await client(t, 'Ana', code);
  assert.equal(fresh.state.me.id, 7);
  assert.equal(fresh.state.me.funds, 1000);
  assert.equal(fresh.state.me.lastBet, null);
  assert.equal(fresh.state.me.result, undefined);
  assert.equal(fresh.state.seats.length, 6);
  assert.deepEqual(fresh.state.scoreboard.at(-1), {
    id: 7, name: 'Ana', good: 0, count: 0, net: 0, refilled: false
  });
  assert.ok(fresh.state.seats.every(s => !s.hand?.cards));
  await b.wait(s => s.seats.length === 6);
  await fresh.send('chat', { text: 'Entré de nuevo' });
  await b.wait(s => s.chat.length === 2);
  assert.deepEqual(b.state.chat.map(m => m.id), [1,7]);
  await b.send('finish');
  await fresh.wait(s => s.closed);
  assert.equal(fresh.state.ranking.find(s => s.id === 1).hands, 1);
  assert.equal(fresh.state.ranking.find(s => s.id === 7).hands, 0);
});
