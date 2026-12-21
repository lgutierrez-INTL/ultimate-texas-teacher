import test from 'node:test';
import assert from 'node:assert/strict';
import { newTable, enter, command, dealIfReady, expire, SeatExpired, snapshot, syncReservations, TableError } from '../worker/table.mjs';
import { advancedDecision, plays, settle } from '../worker/rules.generated.mjs';

function fixture(n = 2, seconds = 10) {
  const t = newTable('ABCDEFGHJK', seconds), online = new Set();
  const add = i => online.add(enter(t, 'key' + i, { name: 'Jugador ' + i }));
  for (let i = 1; i <= n; i++) add(i);
  const send = (id, type, fields = {}) => command(t, id, {
    type, round: t.round, stage: t.hand?.stage, ...fields
  }, online, 1000);
  const view = id => JSON.parse(JSON.stringify(snapshot(t, id, online, 1000)));
  function deal() {
    for (const id of online) send(id, 'ready', { ante: 25, trips: 10 });
  }
  return { t, online, add, send, view, deal };
}

test('mesas anteriores: cada desconexión continua reserva exactamente 120 segundos', () => {
  const { t, online, send, view } = fixture(6);
  delete t.nextId;
  send(6, 'refill', { amount: 700, seq: 0 });
  send(6, 'ready', { ante: 25, trips: 10 });
  send(6, 'chat', { text: 'Me desconecto' });
  online.delete(6);
  const start = 500000;
  syncReservations(t, online, start);
  syncReservations(t, online, start + 119999);
  assert.throws(() => enter(t, 'extra', { name: 'Otra persona' }), /seis jugadores/);
  assert.equal(enter(t, 'key6', { resume: true }), 6);
  online.add(6);
  syncReservations(t, online, start + 120000);
  assert.equal(view(6).me.funds, 1700);
  assert.deepEqual(view(6).me.bet, { ante: 25, trips: 10 });
  online.delete(6);
  const again = start + 150000;
  syncReservations(t, online, again);
  syncReservations(t, online, again + 119999);
  assert.equal(view(1).seats.length, 6);
  syncReservations(t, online, again + 120000);
  assert.equal(view(1).seats.length, 5);
  assert.throws(() => enter(t, 'key6', { resume: true }), SeatExpired);
  assert.throws(() => view(6), TableError);
  assert.throws(() => send(6, 'unready'), TableError);
  const next = enter(t, 'nuevo', { name: 'Jugador 6' });
  assert.equal(next, 7);
  online.add(next);
  syncReservations(t, online, again + 900000);
  assert.equal(view(next).seats.length, 6);
  assert.equal(view(next).me.funds, 1000);
  assert.equal(view(next).me.bet, null);
  assert.equal(view(next).scoreboard.length, 6);
  assert.deepEqual(view(next).scoreboard.at(-1), {
    id: 7, name: 'Jugador 6', refilled: false, good: 0, count: 0, net: 0
  });
  assert.equal(view(next).chat[0].name, 'Jugador 6');
  assert.equal(view(next).chat[0].id, 6);
  send(1, 'finish');
  assert.equal(view(next).ranking.length, 6);
  assert.ok(!view(next).ranking.some(s => s.id === 6));
});

test('la plaza se reutiliza durante la mano, pero el reloj y el pago pertenecen a quien salió', () => {
  const { t, online, deal, send, view } = fixture(3, 180);
  send(1, 'refill', { amount: 500, seq: 0 });
  deal();
  const initial = t.hand;
  send(2, 'act', { a: 4 });
  send(3, 'act', { a: 3 });
  online.delete(1);
  online.delete(3);
  syncReservations(t, online, 2000);
  syncReservations(t, online, 122000);
  assert.deepEqual(view(2).seats.map(s => s.id), [2]);
  assert.equal(view(2).host, 2);
  assert.equal(view(2).hand.deadline, 181000);
  const id = enter(t, 'nueva', { name: 'Jugador 1' });
  online.add(id);
  assert.equal(id, 4);
  assert.equal(view(id).me.pending, false);
  assert.equal(view(id).me.lastBet, null);
  assert.ok(view(id).seats.every(s => !s.hand?.cards));
  assert.throws(() => send(id, 'act', { a: 4 }), TableError);
  assert.throws(() => send(id, 'show'), TableError);
  assert.throws(() => send(id, 'finish'), TableError);
  expire(t, 541000);
  assert.deepEqual(initial.players.map(p => p.steps.map(s => s.a)), [[0,0,-1],[4],[3]]);
  assert.ok(initial.players[0].steps.every(s => s.auto));
  assert.equal(expire(t, 999999), false);
  assert.equal(view(id).me.funds, 1000);
  assert.equal(view(id).me.net, 0);
  assert.equal(view(id).me.result, undefined);
  assert.deepEqual(view(id).scoreboard.map(s => s.id), [2, 4]);
  assert.equal(view(id).scoreboard[1].refilled, false);
  send(id, 'ready', { ante: 10, trips: 0 });
  send(2, 'repeat');
  assert.equal(t.round, 2);
  assert.deepEqual(t.hand.players.map(p => p.id), [2,4]);
  assert.equal(view(id).me.funds, 980);
  for (const i of online) send(i, 'act', { a: 4 });
  send(2, 'finish');
  const final = view(id);
  assert.equal(final.ranking.length, 4);
  for (const p of [initial.players[0], initial.players[2]]) {
    const row = final.ranking.find(s => s.id === p.id);
    assert.equal(row.hands, 1);
    assert.equal(row.count, p.steps.length);
    assert.equal(row.net, settle({ ...p, board: initial.board, d: initial.d }, p.play).net);
  }
  assert.equal(final.ranking.find(s => s.id === id).hands, 1);
  assert.equal(final.ranking.find(s => s.id === id).net, final.me.net);
  assert.doesNotMatch(JSON.stringify(final), /"key"|"releaseAt"|"cards"|"steps"|"departed"/);
});

test('apuestas, autoridad, capacidad, pagos y protección contra mensajes atrasados', () => {
  const { t, online, add, send, view, deal } = fixture(1);
  for (const x of [0, 4, 181, 5.2, '30']) assert.throws(() => newTable('ABC', x), TableError);
  deal();
  assert.equal(t.hand, null);
  send(1, 'unready');
  for (let i = 2; i <= 6; i++) add(i);
  assert.throws(() => add(7), TableError);
  assert.throws(() => send(2, 'deal'), TableError);
  assert.throws(() => send(1, 'ready', { ante: 1000, trips: 0 }), TableError);
  assert.throws(() => send(1, 'ready', { ante: 25, trips: -1 }), TableError);
  send(1, 'refill', { amount: 100, seq: 0 });
  assert.throws(() => send(1, 'refill', { amount: 100, seq: 0 }), TableError);
  deal();
  const { players, d, board } = t.hand;
  assert.equal(new Set([...d, ...board, ...players.flatMap(p => p.p)]).size, 19);
  assert.equal(view(1).me.funds, 1040);
  assert.equal(view(2).me.funds, 940);
  assert.throws(() => send(1, 'act', { a: -1 }), TableError);
  assert.throws(() => send(1, 'finish'), TableError);
  for (const i of online) send(i, 'act', { a: 4 });
  assert.equal(t.hand.stage, 3);
  for (const p of players) {
    const expected = settle({ ...p, board, d }, 4), me = view(p.id).me;
    assert.deepEqual(me.result, expected);
    assert.equal(me.funds, (p.id === 1 ? 1100 : 1000) + expected.net);
    assert.equal(me.net, expected.net);
  }
  assert.throws(() => send(1, 'act', { a: 4 }), TableError);
  assert.equal(expire(t, 100000), false);
  deal();
  assert.throws(() => send(1, 'show', { round: 1 }), TableError);
  assert.throws(() => send(2, 'act', { round: 1, a: 0 }), TableError);
  assert.equal(t.seats[0].hands, 1);
});

test('solo se decide una vez por etapa; un Play queda cerrado incluso si vence el reloj', () => {
  const { t, send, view, deal, online } = fixture(3);
  deal();
  send(1, 'act', { a: 3 });
  send(2, 'act', { a: 0 });
  assert.throws(() => send(2, 'act', { a: 3 }), TableError);
  online.delete(3);
  assert.equal(expire(t, 10999), false);
  assert.equal(expire(t, 11000), true);
  assert.equal(view(2).hand.board.length, 3);
  assert.throws(() => send(2, 'act', { stage: 0, a: 0 }), TableError);
  assert.throws(() => send(1, 'act', { a: 2 }), TableError);
  send(2, 'act', { a: 2 });
  expire(t, 40000);
  assert.deepEqual(t.hand.players.map(p => p.steps.map(s => s.a)), [[3], [0, 2], [0, 0, -1]]);
  assert.ok(t.hand.players[2].steps.every(s => s.auto));
  assert.equal(view(3).me.result.play, -1);
  assert.equal(view(3).me.funds, 1000 + view(3).me.net);
  assert.equal(t.hand.deadline, null);
});

test('una apuesta sin fondos no altera la decisión ni el reloj y se puede recargar en plena mano', () => {
  const { send, view } = fixture();
  send(1, 'ready', { ante: 500, trips: 0 });
  send(2, 'ready', { ante: 10, trips: 0 });
  const before = view(1);
  assert.throws(() => send(1, 'act', { a: 4 }), TableError);
  assert.deepEqual(view(1), before);
  send(1, 'refill', { amount: 2000, seq: 0 });
  send(1, 'act', { a: 4 });
  assert.equal(view(1).me.funds, 0);
  assert.equal(view(1).hand.deadline, before.hand.deadline);
  assert.equal(view(2).me.funds, 980);
});

test('el marcador usa decisiones de manos cerradas y reinicia solo al aceptar la recarga', () => {
  const { t, view, send, deal } = fixture();
  const row = id => view(2).scoreboard.find(s => s.id === id);
  const zero = { id: 1, name: 'Jugador 1', good: 0, count: 0, net: 0, refilled: true };
  deal();
  expire(t, 40000);
  const first = row(1), other = row(2);
  assert.equal(first.count, 3);
  assert.equal(first.net, view(1).me.result.net);
  assert.equal(first.refilled, false);
  deal();
  send(1, 'act', { a: 0 });
  send(2, 'act', { a: 4 });
  assert.deepEqual(row(1), first);
  assert.throws(() => send(1, 'refill', { seq: 0, amount: 0 }), TableError);
  assert.deepEqual(row(1), first);
  send(1, 'refill', { seq: 0, amount: 250 });
  assert.deepEqual(row(1), zero);
  assert.deepEqual(row(2), other);
  assert.equal(view(1).me.net, first.net);
  assert.equal(enter(t, 'key1', { resume: true }), 1);
  assert.deepEqual(view(1).scoreboard, [other, zero]);
  send(1, 'act', { a: 2 });
  const good = view(1).me.steps.filter(step => plays[step.action] === step.a).length;
  const second = { ...zero, count: 2, good, net: view(1).me.result.net };
  assert.deepEqual(row(1), second);
  assert.equal(view(1).me.net, first.net + second.net);
  assert.throws(() => send(1, 'refill', { seq: 0, amount: 250 }), TableError);
  assert.throws(() => send(1, 'refill', { seq: 1, amount: -1 }), TableError);
  assert.deepEqual(row(1), second);
  assert.equal(expire(t, 50000), false);
  const before = row(2);
  send(1, 'refill', { seq: 1, amount: 100 });
  assert.deepEqual(view(2).scoreboard, [before, zero]);
  send(1, 'finish');
  assert.equal(view(1).scoreboard, undefined);
  assert.deepEqual(view(2).ranking.find(s => s.id === 1), {
    id: 1, name: first.name, hands: 2, count: 5, good: first.good + second.good, net: first.net + second.net
  });
});

test('mesas sin línea base: conserva totales y ordena por precisión, decisiones y llegada', () => {
  const { t, view, send } = fixture(5);
  Object.assign(t.seats[0], { count: 2, good: 1, net: 20, refills: 2 });
  Object.assign(t.seats[1], { count: 4, good: 2, net: -50 });
  Object.assign(t.seats[2], { count: 1, good: 1, net: -100 });
  Object.assign(t.seats[3], { count: 2, good: 1, net: 300 });
  const scores = view(5).scoreboard;
  assert.deepEqual(scores.map(s => s.id), [3, 2, 1, 4, 5]);
  assert.deepEqual(scores[2], { id: 1, name: 'Jugador 1', count: 2, good: 1, net: 20, refilled: true });
  send(1, 'refill', { amount: 500, seq: 2 });
  assert.deepEqual(view(5).scoreboard.map(s => s.id), [3, 2, 4, 1, 5]);
  assert.equal(view(1).me.net, 20);
});

test('solo inicia al último listo; cambiar, repetir y recibir mensajes duplicados no cobra de más', () => {
  const { t, online, send, view } = fixture(3);
  assert.throws(() => send(1, 'repeat'), TableError);
  send(1, 'ready', { ante: 100, trips: 0 });
  send(2, 'ready', { ante: 25, trips: 10 });
  assert.throws(() => send(1, 'deal'), TableError);
  assert.equal(t.hand, null);
  send(1, 'unready');
  send(3, 'ready', { ante: 50, trips: 0 });
  assert.equal(view(1).me.bet, null);
  assert.equal(view(2).me.funds, 1000);
  send(1, 'ready', { ante: 10, trips: 0 });
  assert.equal(t.round, 1);
  assert.equal(view(1).me.funds, 980);
  assert.equal(view(2).me.funds, 940);
  for (const id of online) send(id, 'act', { a: 4 });
  const before = view(2).me.funds;
  assert.throws(() => send(2, 'repeat', { stage: 0 }), TableError);
  delete t.seats[1].lastBet;
  assert.deepEqual(view(2).me.lastBet, { ante: 25, trips: 10 });
  send(2, 'repeat', { ante: 500, trips: 0 });
  assert.throws(() => send(2, 'repeat'), TableError);
  assert.equal(view(2).me.funds, before);
  send(1, 'repeat');
  online.delete(3);
  assert.equal(dealIfReady(t, online, 5000), true);
  assert.equal(dealIfReady(t, online, 5000), false);
  assert.equal(t.round, 2);
  assert.equal(view(2).me.funds, before - 60);
  assert.equal(t.hand.players.length, 2);
  assert.throws(() => send(1, 'repeat', { round: 1 }), TableError);
  assert.throws(() => send(2, 'ready', { round: 1, ante: 10, trips: 0 }), TableError);
  expire(t, 40000);
  assert.throws(() => send(1, 'repeat', { round: 1 }), TableError);
  assert.equal(view(1).me.bet, null);
  assert.equal(view(2).me.funds, before + view(2).me.result.net);
});

test('no queda listo al repetir sin saldo y se conserva la última apuesta si se salta una mano', () => {
  const { t, online, send, view } = fixture(3);
  send(1, 'ready', { ante: 500, trips: 0 });
  for (const id of [2, 3]) send(id, 'ready', { ante: 10, trips: 0 });
  expire(t, 40000);
  assert.throws(() => send(1, 'repeat'), TableError);
  assert.equal(view(1).me.bet, null);
  assert.equal(view(1).me.funds, 0);
  online.delete(1);
  for (const id of [2, 3]) send(id, 'repeat');
  online.add(1);
  assert.equal(view(1).me.pending, false);
  assert.deepEqual(view(1).me.lastBet, { ante: 500, trips: 0 });
  assert.equal(view(1).me.funds, 0);
});

test('pistas, cartas y pagos privados; revelar después de Fold y clasificación sin recargas', () => {
  const { t, send, view, deal, add } = fixture();
  deal();
  const first = t.hand;
  const [p1, p2] = t.hand.players;
  send(1, 'coach', { enabled: false });
  send(2, 'hint');
  assert.deepEqual(view(2).me.hint, advancedDecision(p2.p, []));
  assert.equal(view(1).me.hint, undefined);
  assert.equal(view(1).seats[1].hand.cards, undefined);
  send(2, 'show', { id: 1 });
  add(3);
  assert.deepEqual(view(3).seats[1].hand.cards, p2.p);
  assert.equal(view(3).seats[0].hand.cards, undefined);
  assert.equal(view(3).hand.dealer, undefined);
  assert.throws(() => send(3, 'show'), TableError);
  for (const stage of [0, 1]) {
    for (const id of [1, 2]) send(id, 'act', { a: 0, stage });
  }
  send(1, 'act', { a: -1 });
  assert.equal(view(2).seats[0].hand.cards, undefined);
  assert.equal(view(2).hand.dealer, undefined);
  send(1, 'show');
  assert.deepEqual(view(2).seats[0].hand.cards, p1.p);
  send(2, 'act', { a: 1 });
  assert.equal(view(1).me.steps, undefined);
  assert.ok(view(2).me.steps[0].hint);
  assert.ok(view(3).hand.dealer);
  deal();
  assert.ok(view(3).me.pending);
  assert.ok(view(3).seats.every(s => !s.hand.shown));
  assert.equal(view(3).seats[0].hand.cards, undefined);
  expire(t, 40000);
  const second = t.hand;
  send(1, 'refill', { amount: 100000, seq: 0 });
  send(1, 'finish');
  const final = view(3);
  assert.equal(final.hand, null);
  assert.ok(final.seats.every(s => !s.hand));
  assert.ok(!JSON.stringify(final).includes('key1'));
  assert.equal(final.ranking.find(s => s.id === 1).net, view(1).me.funds - 101000);
  assert.equal(final.ranking.find(s => s.id === 2).count, 6);
  assert.equal(final.ranking.find(s => s.id === 3).hands, 1);
  const expected = [first, second].reduce((total, h) => {
    const player = h.players[0];
    return total + [[], h.board.slice(0, 3), h.board].filter((board, i) =>
      plays[advancedDecision(player.p, board).action] === [0, 0, -1][i]).length;
  }, 0);
  assert.equal(final.ranking.find(s => s.id === 1).good, expected);
  const accuracy = final.ranking.map(s => s.good / s.count);
  assert.deepEqual(accuracy, [...accuracy].sort((a,b) => b-a));
  assert.throws(() => send(1, 'refill', { amount: 1, seq: 1 }), TableError);
});
