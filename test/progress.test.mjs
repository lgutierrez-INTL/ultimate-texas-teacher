import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { practiceCopy, settle } from '../worker/rules.generated.mjs';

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
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].replaceAll('\r\n', '\n');
  const hash = createHash('sha256').update(script).digest('base64');
  assert.equal(html.match(/script-src ([^;]+);/)[1], `'sha256-${hash}'`, 'Vuelve a ejecutar npm run configure con el destino actual.');
});
