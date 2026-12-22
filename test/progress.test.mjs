import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { advancedDecision, practiceCopy, settle, visible } from '../src/rules.mjs';
import { career, stageTrend, trainingSet } from '../src/training.mjs';
import { buildPage } from '../scripts/build.mjs';

function practice() {
  const hand = {
    id: 1, p: [0, 1], d: [2, 3], board: [12, 13, 20, 24, 26], ante: 25, trips: 10,
    time: 1234, steps: [{ s: 0, a: 0, hint: true }, { s: 1, a: 2, hint: false, rule_id: 'F01', ev: [-1, 2], n: 9, w: 4, l: 1 }]
  };
  return { selected: 0, sessions: [{
    created: 123, initial: 1000, ante: 100, trips: 0, sound: true, showLast: false,
    hands: [hand], active: { ...hand, id: 2, steps: [], hint: true }, refills: [{ time: 1235, value: 100 }]
  }] };
}

test('copia solo la práctica, conserva el análisis y reconstruye el pago y la mano en curso', () => {
  const input = practice(), h = input.sessions[0].hands[0];
  h.result = { net: 1000000 };
  input.chat = ['privado'];
  input.sessions[0].seat = 'reserva';
  h.steps[0].why = 'texto externo';
  const clean = practiceCopy(input), session = clean.sessions[0];
  assert.deepEqual(session.hands[0].result, settle(h, 2));
  assert.deepEqual(session.hands[0].steps[1], h.steps[1]);
  assert.equal(session.active.hint, true);
  assert.equal(session.active.result, undefined);
  assert.doesNotMatch(JSON.stringify(clean), /privado|reserva|texto externo/);
  assert.deepEqual(practiceCopy(clean), clean);
});

test('no admite copias parciales, decisiones fuera de etapa, fechas o importes inválidos', () => {
  for (const change of [
    s => { s.active.d = [0, 1]; },
    s => { s.hands[0].steps[0].a = 4; },
    s => { s.hands[0].steps[1].ev = ['texto', 1]; },
    s => { s.hands[0].time = -1; },
    s => { s.refills[0].value = -100; },
    s => { s.ante = 37; },
    s => { s.active.steps.push({ s: 0, a: 3 }); },
    s => { s.hands.push(null); }
  ]) {
    const input = practice();
    change(input.sessions[0]);
    assert.equal(practiceCopy(input), null);
  }
});

test('la política del archivo autónomo permite exactamente el script integrado', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.replaceAll('\r\n', '\n') === buildPage(), 'El HTML no está actualizado. Ejecuta npm run build.');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].replaceAll('\r\n', '\n');
  const hash = createHash('sha256').update(script).digest('base64');
  assert.equal(html.match(/script-src ([^;]+);/)[1], `'sha256-${hash}'`);
});

function hand(time, cards, choices) {
  const h = { time, p: cards, d: [6,17], board: [5,20,24,32,46], ante:25, trips:0,
    steps: choices.map((a,s) => ({ s,a })) };
  h.result = settle(h, choices.at(-1));
  return h;
}

test('suma aciertos, no fichas; ordena las sesiones por cierre y conserva el récord tras un error', () => {
  const losses = Array.from({length:9}, (_,i) => hand(i,[3,16],[4]));
  assert.ok(losses.every(h => h.result.net < 0));
  losses[0].steps[0].hint = true;
  const wonWrong = hand(10,[12,25],[3]);
  assert.ok(wonWrong.result.net > 0);
  const sessions = [{ hands:losses, active:hand(12,[3,13],[0]) }, { hands:[], refills:[{value:1000}] }];
  const before = career(sessions);
  assert.deepEqual([before.xp,before.level,before.streak], [90,1,9]);
  sessions[1].hands.push(wonWrong);
  sessions[0].hands.push(hand(11,[3,13],[0,0,-1]));
  const after = career(sessions);
  assert.deepEqual([after.xp,after.level,after.streak,after.best], [120,2,3,9]);
  assert.deepEqual(career(sessions),after);
});

test('muestra solo las últimas 100 manos por etapa y entrena cinco casos de la etapa con más errores', () => {
  const hands = [hand(0,[12,25],[3]), hand(1,[12,25],[3]),
    ...Array.from({length:99}, (_,i) => hand(i+2,[12,25],[4])),hand(101,[3,13],[0,0,1])];
  const player = career([{hands}]);
  const blocks = stageTrend(player);
  assert.equal(blocks.length,5);
  assert.deepEqual([blocks[0].start,blocks.at(-1).end], [3,102]);
  assert.deepEqual(blocks[0].by.map(b => b.n), [20,0,0]);
  assert.deepEqual(blocks.at(-1).by.map(b => b.good), [20,1,0]);
  assert.equal(player.focus.s,2);
  const review = trainingSet(player);
  assert.equal(review[0].h,hands.at(-1));
  assert.equal(review.length,5);
  for (const {h,d} of review) {
    assert.equal(d.s,2);
    assert.equal(d.action,advancedDecision(h.p,visible(h,d.s)).action);
  }
  const starter = trainingSet(career([{hands:[]}]));
  assert.deepEqual(starter.map(({d}) => d.s), [0,1,2,0,1]);
});
