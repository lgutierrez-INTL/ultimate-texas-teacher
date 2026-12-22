import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { settle } from '../src/rules.mjs';

const base = 'http://localhost:8788/';
const click = (p, cmd) => p.click(`[data-cmd="${cmd}"]`);
const saved = p => p.evaluate(() => localStorage.getItem('mesanorte.uth.v1'));
const hole = p => p.locator('.player-zone .face, .room-seat.self .face').evaluateAll(cards => cards.map(c => c.ariaLabel));
const fit = async p => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
const dollars = text => Number(text.match(/[-+]*\$[\d,.]+/)[0].replace(/[$,]/g, ''));
const balance = async p => dollars(await p.innerText('.wallet strong'));

async function chooseBet(p, ante, trips = 0) {
  await click(p, 'room-change');
  await click(p, 'room-ante:' + ante);
  await click(p, 'room-trips:' + trips);
  await p.click('#room-stakes [type=submit]');
}

async function checkSeats(p, count) {
  await fit(p);
  assert.equal(await p.locator('.room-arena .room-seat').count(), count);
  const issues = await p.evaluate(() => {
    const errors = [];
    const nodes = [...document.querySelectorAll('.seat-plate,.room-arena .card,.room-arena .minis>span,.empty-card,.seat-label,.arena-intro,.room-result,.turn,.room-bets')];
    const label = e => `${e.parentElement.className} > ${e.className}`;
    for (const [i, node] of nodes.entries()) {
      const a = node.getBoundingClientRect();
      if (a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight) errors.push('fuera: '+label(node));
      for (const other of nodes.slice(i+1)) {
        const b = other.getBoundingClientRect();
        if (a.right>b.left && a.left<b.right && a.bottom>b.top && a.top<b.bottom) errors.push(label(node)+' sobre '+label(other));
      }
    }
    const self = document.querySelector('.room-seat.self').getBoundingClientRect();
    const table = document.querySelector('.room-arena').getBoundingClientRect();
    if (Math.abs(self.bottom-table.bottom)>1 || Math.abs(self.left+self.right-table.left-table.right)>1) errors.push('puesto propio descentrado');
    for (const s of document.querySelectorAll('.seat-plate,.seat-status,.seat-info,.seat-name')) {
      if (s.scrollHeight>s.clientHeight+1 || s.scrollWidth>s.clientWidth+1) errors.push('desbordamiento: '+label(s));
    }
    return errors;
  });
  assert.deepEqual(issues, [], `${JSON.stringify(p.viewportSize())}: ${issues.join('; ')}`);
}

async function pages(t) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const errors = [];
  t.after(async () => {
    await browser.close();
    assert.deepEqual(errors, []);
  });
  return async width => {
    const p = await browser.newPage({ viewport: { width, height: 830 }, reducedMotion: 'reduce' });
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.text().includes('Content Security Policy')) errors.push(m.text()); });
    p.setDefaultTimeout(7000);
    return p;
  };
}

async function virtualPasskeys(p) {
  const client = await p.context().newCDPSession(p);
  await client.send('WebAuthn.enable');
  const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true
  } });
  return async (method, args = {}) => client.send(`WebAuthn.${method}`, { authenticatorId, ...args });
}

test('cuenta con llave: dos dispositivos, guardado sin red, conflicto y regreso al invitado', async t => {
  const page = await pages(t), a = await page(1280), b = await page(360);
  const first = await virtualPasskeys(a), second = await virtualPasskeys(b);
  const user = 'ana' + Date.now();
  await Promise.all([a.goto(base), b.goto(base)]);
  await click(a, 'continue');
  await click(a, 'deal');
  await click(a, 'hint');
  const guest = await saved(a), cards = await hole(a);
  await click(a, 'account');
  await click(a, 'account:register');
  await a.fill('#account-user', user);
  await a.check('#account-form [name=copy]');
  await a.click('#account-form button');
  await a.waitForSelector('#account-open.good');
  assert.deepEqual(await hole(a), cards);
  assert.equal(await saved(a), guest);
  const { credentials } = await first('getCredentials');
  assert.equal(credentials.length, 1);
  await second('addCredential', { credential: credentials[0] });
  await click(b, 'account');
  await fit(b);
  await b.fill('#account-user', user.toUpperCase());
  await b.click('#account-form button');
  await b.waitForSelector('#account-open.good');
  await click(b, 'continue');
  assert.deepEqual(await hole(b), cards);
  assert.equal(await saved(b), null);
  await b.context().setOffline(true);
  await click(b, 'act:4');
  await b.waitForSelector('#sync-warning:not(:empty)');
  await b.context().setOffline(false);
  await b.waitForSelector('#account-open.good');
  const net = dollars(await b.innerText('.turn.result strong'));
  await click(a, 'act:3');
  await a.waitForSelector('#sync-warning:has-text("Otro dispositivo")');
  await click(a, 'account');
  await click(a, 'account:load');
  await click(a, 'account:discard-load');
  await a.waitForSelector('#account-open.good');
  assert.match(await a.innerText('.reviewline'), /Play 4×.*con pista/s);
  assert.equal(await balance(a), 1000 + net);
  await click(a, 'account');
  await click(a, 'account:logout');
  await a.waitForSelector('#account-open:not(.good)');
  assert.equal(await saved(a), guest);
  assert.deepEqual(await hole(a), cards);
  assert.equal(await a.locator('.turn .actions button').count(), 3);
  assert.equal(await b.evaluate(() => localStorage.length + sessionStorage.length), 0);
  await b.reload();
  assert.match(await b.innerText('.feature'), /Empezar mi práctica/);
  await click(b, 'account');
  await b.fill('#account-user', user);
  await b.click('#account-form button');
  await b.waitForSelector('#account-open.good');
  assert.match(await b.innerText('.feature'), /1 mano cerrada/);
  assert.equal(await balance(b), 1000 + net);
});

test('crear una cuenta sin importar no comparte el historial ni sustituye otra cuenta', async t => {
  const page = await pages(t), p = await page(320);
  await virtualPasskeys(p);
  const user = 'beto' + Date.now();
  await p.goto(base);
  await fit(p);
  await click(p, 'continue');
  await click(p, 'deal');
  await click(p, 'act:4');
  const guest = await saved(p);
  await click(p, 'account');
  await click(p, 'account:register');
  await p.fill('#account-user', user);
  await p.click('#account-form button');
  await p.waitForSelector('#account-open.good');
  assert.equal(await p.isVisible('.wager-bar'), true);
  assert.equal(await saved(p), guest);
  await click(p, 'account');
  await click(p, 'account:logout');
  await p.waitForSelector('#account-open:not(.good)');
  await click(p, 'account');
  await click(p, 'account:register');
  await p.fill('#account-user', user);
  await p.click('#account-form button');
  await p.waitForSelector('#account-message:has-text("ya existe")');
  assert.equal(await saved(p), guest);
  assert.equal(await p.isVisible('.turn.result'), true);
});

test('una segunda llave requiere verificar la primera y permite entrar sin sustituirla', async t => {
  const page = await pages(t), a = await page(390), b = await page(1280);
  const primary = await virtualPasskeys(a), other = await virtualPasskeys(b);
  const user = 'sol' + Date.now();
  await Promise.all([a.goto(base),b.goto(base)]);
  await click(a, 'account');
  await click(a, 'account:register');
  await a.fill('#account-user',user);
  await a.click('#account-form button');
  await a.waitForSelector('#account-open.good');
  await click(a, 'account');
  await click(a, 'account:backup');
  await click(a, 'account:confirm');
  await a.waitForSelector('[data-cmd="account:enroll"]');
  const { credentials } = await primary('getCredentials');
  await other('addCredential',{credential:credentials[0]});
  await primary('removeVirtualAuthenticator');
  await virtualPasskeys(a);
  await click(a, 'account:enroll');
  await a.waitForSelector('#account-panel:has-text("Llave de respaldo registrada")');
  await click(a, 'account:logout');
  await a.waitForSelector('#account-open:not(.good)');
  for (const p of [a,b]) {
    await click(p, 'account');
    await p.fill('#account-user',user);
    await p.click('#account-form button');
    await p.waitForSelector('#account-open.good');
    await click(p,'account');
    assert.match(await p.innerText('#account-panel'), /Llave de respaldo registrada/);
    assert.equal(await p.locator('[data-cmd="account:backup"]').count(),0);
  }
});

test('inicio, nivel, rachas y cinco repasos sin alterar la práctica del invitado', async t => {
  const page = await pages(t), p = await page(390);
  await p.goto(base);
  const hand = {p:[3,16],d:[6,17],board:[5,20,24,32,46],ante:25,trips:0};
  const hands = Array.from({length:9}, (_,i) => ({
    ...hand, id:i+1, time:100+i, steps:[{s:0,a:4}], result:settle(hand,4)
  }));
  const s = {created:1, initial:10000, ante:25, trips:0, hands, refills:[], active:{...hand,id:10,steps:[]}};
  await p.evaluate(s => localStorage.setItem('mesanorte.uth.v1',JSON.stringify({sessions:[s],selected:0})),s);
  await p.reload();
  assert.match(await p.innerText('.xp-meter'),/90 XP/);
  await click(p, 'continue');
  await click(p, 'act:4');
  assert.match(await p.innerText('.hand-xp'), /nivel 2.*\+10 XP.*Racha 10/);
  await click(p, 'again');
  await click(p, 'deal');
  await click(p, 'act:3');
  const snapshot = await saved(p);
  await p.reload();
  assert.deepEqual(await p.locator('.runs b').allTextContents(),['0 aciertos','10 aciertos']);
  assert.match(await p.innerText('.drill-option'), /Preflop/);
  await click(p, 'challenge');
  for(let i=1;i<=5;i++){
    assert.match(await p.innerText('#dialogTitle'),new RegExp(`${i} de 5`));
    assert.equal(await p.locator('.drill .face').count(),2);
    await click(p, 'try:3');
    await p.waitForSelector('#modal .lesson');
    if(i<5)await click(p, 'next-review');
  }
  assert.match(await p.innerText('.review-final'),/0\/5/);
  await p.keyboard.press('Escape');
  await click(p, 'tab:progreso');
  assert.equal(await p.innerText('.medal strong'),'2');
  assert.deepEqual(await p.locator('.trend td').allTextContents(),['90.9%','—','—']);
  assert.equal(await saved(p),snapshot);
  await click(p,'tab:inicio');
  await click(p,'friends');
  assert.equal(await p.isVisible('#room-create'),true);
});

test('el reto muestra las comunitarias encima de las dos cartas propias en flop y river', async t => {
  const page = await pages(t), p = await page(390);
  await p.goto(new URL('../index.html', import.meta.url).href);
  await click(p, 'challenge');
  assert.equal(await p.locator('.drill .face').count(), 2);
  for (const count of [3, 5]) {
    await click(p, 'try:0');
    await click(p, 'next-review');
    const board = p.locator('.board-drill'), player = p.locator('.drill:not(.board-drill)');
    assert.equal(await board.locator('.face').count(), count);
    assert.equal(await player.locator('.face').count(), 2);
    const community = await board.boundingBox(), holeCards = await player.boundingBox();
    assert.ok(community.y + community.height <= holeCards.y);
  }
});

test('la mesa compacta mantiene en pantalla saldo, cartas, análisis y acciones en ambas orientaciones', async t => {
  const page = await pages(t), p = await page(390);
  await p.goto(base);
  await click(p,'continue');
  async function checkTable() {
    for (const [width,height] of [[320,568],[360,640],[390,844],[568,320],[844,390],[640,815],[768,1024]]) {
      await p.setViewportSize({width,height});
      await fit(p);
      const clipped = await p.evaluate(() => {
        const nodes = document.querySelectorAll('.wallet,.solo .card,.solo .board,.solo .turn button,.solo .wager-bar button,.solo .coach-tools button');
        return [...nodes].filter(node => {
          const r = node.getBoundingClientRect();
          return r.height && (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || node.scrollWidth > node.clientWidth+2);
        }).map(node => node.dataset.cmd || node.className);
      });
      assert.deepEqual(clipped,[],`${width}x${height}: ${clipped.join(', ')}`);
    }
  }
  await checkTable();
  await click(p, 'deal');
  assert.equal(await p.isVisible('#analysis-body'), false);
  await click(p, 'analysis');
  assert.equal(await p.isVisible('#analysis-body'), true);
  assert.equal(await p.locator('#analysis-body .rule-id').count(),0);
  await click(p,'hint');
  await p.waitForSelector('#analysis-body .rule-id');
  await checkTable();
  await click(p,'act:4');
  await checkTable();
});

test('archivo autónomo: sesiones, cálculo avanzado, pagos, historial y recarga sin red', async t => {
  const page = await pages(t), p = await page(375);
  await p.context().setOffline(true);
  await p.goto(new URL('../index.html', import.meta.url).href);
  await fit(p);
  await click(p, 'continue');
  await click(p, 'deal');
  const own = await hole(p);
  assert.equal(own.length, 2);
  await click(p, 'hint');
  await p.waitForSelector('.coach .rule-id');
  await p.reload();
  await click(p, 'continue');
  assert.deepEqual(await hole(p), own);
  await click(p, 'act:0');
  await click(p, 'act:2');
  await p.waitForSelector('.result');
  const first = JSON.parse(await saved(p)).sessions[0].hands[0];
  assert.equal(first.steps[0].hint, true);
  assert.equal(first.steps[1].n, 1070190);
  assert.equal(first.result.play, 2);
  await click(p, 'tab:historial');
  await click(p, 'detail:1');
  await p.waitForSelector('#modal .decision');
  await click(p, 'close');
  await click(p, 'reload');
  await p.fill('#initial', '500');
  await p.click('#recharge [type=submit]');
  await click(p, 'tab:mesa');
  await click(p, 'new-session');
  await p.click('#start-session [type=submit]');
  await click(p, 'sessions');
  await click(p, 'resume:0');
  const local = JSON.parse(await saved(p));
  assert.equal(local.sessions.length, 2);
  assert.equal(local.selected, 0);
  assert.deepEqual(local.sessions[0].hands, [first]);
  assert.equal(await balance(p), 1500 + first.result.net);
});

test('Edge: enlace y código, corte de red, recarga de pestaña y vuelta a la partida individual', async t => {
  const page = await pages(t), a = await page(1280), b = await page(360), c = await page(390);
  await a.goto(base);
  await click(a, 'continue');
  await click(a, 'deal');
  const local = await saved(a);
  await click(a, 'tab:amigos');
  await a.fill('#room-create [name=player]', 'Ana');
  await a.fill('#room-create [name=seconds]', '60');
  await a.click('#room-create button');
  await a.waitForSelector('#room-bets');
  const link = a.url(), code = await a.locator('#room-title code').textContent();
  assert.equal(link, base + '#mesa=' + code);
  assert.equal(await a.locator('[data-cmd="room-deal"]').count(), 0);
  await b.goto(link);
  await fit(b);
  assert.equal(await b.inputValue('#room-join [name=code]'), code);
  await b.fill('#room-join [name=player]', 'Beto <b>');
  await b.click('#room-join button');
  await click(b, 'room-change');
  await click(b, 'room-ante:1000');
  assert.ok(await b.isDisabled('#room-stakes [type=submit]'));
  assert.match(await b.innerText('#bet-warning'), /Te faltan/);
  await b.keyboard.press('Escape');
  assert.equal(await b.locator('.ready-sum').count(), 0);
  await chooseBet(b, 25, 10);
  await b.waitForSelector('.ready-sum:has-text("$60")');
  await click(b, 'room-change');
  await click(b, 'room-ante:50');
  await b.click('#room-stakes [data-cmd=close]');
  await a.waitForSelector('.room-row:has-text("0/2 listos")');
  assert.equal(await b.locator('.wallet strong').innerText().then(s => s.trim()), '$1,000');
  await chooseBet(a, 100);
  await a.waitForSelector('.ready-sum');
  await chooseBet(b, 25, 10);
  await b.waitForSelector('.self .face');
  await checkSeats(b, 2);
  await checkSeats(a, 2);
  const original = await hole(b);
  assert.equal(new Set([...original, ...await hole(a)]).size, 4);
  assert.equal(await b.locator('.wallet strong').innerText().then(s => s.trim()), '$940');
  assert.equal(await a.locator('.room-seat:not(.self) .back').count(), 2);
  await click(b, 'room-coach');
  await b.waitForSelector('#room-coach:has-text("Desactivado")');
  await click(a, 'room-hint');
  await a.waitForSelector('#room-coach .rule-id');
  await b.fill('#room-chat input', 'Texto pendiente');
  await a.fill('#room-chat input', '<b>Hola</b>');
  await a.click('#room-chat button');
  await b.waitForSelector('#messages p');
  assert.equal(await b.locator('#messages p').textContent(), 'Ana: <b>Hola</b>');
  assert.equal(await b.inputValue('#room-chat input'), 'Texto pendiente');
  assert.equal(await b.locator('#room-coach .rule-id').count(), 0);
  await click(a, 'room-show');
  await b.waitForSelector('.room-seat:not(.self) .minis');
  await b.context().setOffline(true);
  await a.waitForSelector('.room-seat:has-text("Sin conexión")');
  await b.context().setOffline(false);
  await a.waitForSelector('.room-seat:has-text("Sin conexión")', { state: 'detached' });
  await b.waitForSelector('#room-title .good');
  assert.deepEqual(await hole(b), original);
  await b.reload();
  await b.waitForSelector('#room-coach:has-text("Desactivado")');
  assert.deepEqual(await hole(b), original);
  assert.equal(await a.locator('.room-seat:not(.self) .back').count(), 2);
  await c.goto(base);
  await click(c, 'tab:amigos');
  await c.fill('#room-join [name=player]', 'Caro');
  await c.fill('#room-join [name=code]', code.toLowerCase());
  await c.click('#room-join button');
  await c.waitForSelector('.room-note:has-text("siguiente mano")');
  assert.equal(await c.locator('.turn .actions').count(), 0);
  await click(b, 'room-refill');
  await b.fill('#room-funds input', '500');
  await b.click('#room-funds button');
  await b.waitForSelector('.wallet:has-text("1,440")');
  await click(a, 'room-act:4');
  await click(b, 'room-act:0');
  await b.waitForSelector('.board .face');
  await click(b, 'room-act:2');
  await a.waitForSelector('.dealer-zone .face');
  await click(b, 'room-change');
  await b.getByRole('dialog', { name: /Tu apuesta · Mano #0002/ }).waitFor();
  assert.equal(await b.getAttribute('[data-cmd="room-ante:25"]', 'aria-pressed'), 'true');
  assert.equal(await b.getAttribute('[data-cmd="room-trips:10"]', 'aria-pressed'), 'true');
  await click(b, 'room-trips:0');
  assert.match(await b.innerText('#bet-summary'), /\$50 MXN/);
  await b.getByRole('button', { name: 'Cancelar' }).click();
  await chooseBet(a, 25);
  await b.waitForSelector('[data-cmd="room-repeat"]:has-text("$60")');
  await click(b, 'room-repeat');
  await c.waitForSelector('.room-row:has-text("2/3 listos")');
  assert.equal(await c.locator('[data-cmd="room-repeat"]').count(), 0);
  await chooseBet(c, 50);
  await c.waitForSelector('.self .face');
  await b.waitForSelector('.self .seat-status:has-text("$60")');
  await b.waitForSelector('.room-result:has-text("Trips $10")');
  assert.equal(await c.locator('.room-seat:not(.self) .minis').count(), 0);
  await click(a, 'room-act:4');
  await click(b, 'room-act:4');
  await click(c, 'room-act:3');
  await click(a, 'room-finish');
  await click(a, 'room-end');
  await b.waitForSelector('.room-report');
  assert.equal(await b.locator('.room-report tbody tr').count(), 3);
  await fit(b);
  await click(a, 'room-leave');
  assert.equal(await saved(a), local);
  assert.equal(await a.locator('.player-zone .face').count(), 2);
});

test('saldo insuficiente al repetir y doble toque del último listo sin Play involuntario', async t => {
  const page = await pages(t), a = await page(390), b = await page(1280);
  await a.setViewportSize({width:390,height:844});
  await a.goto(base);
  await click(a, 'tab:amigos');
  await a.fill('#room-create [name=player]', 'Ana');
  await a.click('#room-create button');
  await a.waitForSelector('#room-bets');
  await b.goto(a.url());
  await b.fill('#room-join [name=player]', 'Beto');
  await b.click('#room-join button');
  await chooseBet(a, 500);
  await chooseBet(b, 10);
  await click(b, 'room-act:4');
  await click(a, 'room-act:0');
  await a.waitForSelector('.board .face');
  await a.getByRole('button', { name: /Check/ }).press('Enter');
  await click(a, 'room-act:-1');
  await a.waitForSelector('[data-cmd="room-repeat"]:disabled');
  await a.waitForSelector('.room-play .bad:has-text("Saldo insuficiente")');
  assert.equal(await a.locator('.ready-sum').count(), 0);
  await click(a, 'room-refill');
  await a.fill('#room-funds input', '3000');
  await a.click('#room-funds button');
  await click(b, 'room-repeat');
  await a.waitForSelector('.room-row:has-text("1/2 listos")');
  const box = await a.locator('[data-cmd="room-repeat"]:enabled').boundingBox();
  const x = box.x + box.width/2, y = box.y + box.height/2;
  await a.mouse.click(x, y);
  await a.waitForSelector('.turn .actions');
  await a.mouse.click(x, y);
  await a.fill('#room-chat input', 'Mano dos');
  await a.click('#room-chat button');
  await b.waitForSelector('#messages p');
  assert.equal(await b.locator('.room-seat:not(.self) .back').count(), 2);
  await b.waitForSelector('.room-seat:not(.self) .seat-status:has-text("Decidiendo")');
  assert.match(await a.innerText('.wallet strong'), /\$2,000/);
  assert.equal(await a.locator('.turn .actions button').count(), 3);
});

test('marcador en vivo: una recarga cambia solo una fila y no la clasificación final', async t => {
  const page = await pages(t), a = await page(1280), b = await page(360);
  await a.goto(base);
  await click(a, 'tab:amigos');
  await a.fill('#room-create [name=player]', 'Ana <b>');
  await a.fill('#room-create [name=seconds]', '120');
  await a.click('#room-create button');
  await a.waitForSelector('#room-bets');
  await b.goto(a.url());
  await b.fill('#room-join [name=player]', 'Beto');
  await b.click('#room-join button');
  await chooseBet(a, 25);
  await chooseBet(b, 10);
  const row = (p, name) => p.locator('#score-rows tr').filter({ hasText: name }).locator('td');
  await click(b, 'room-score');
  assert.deepEqual(await b.locator('#room-scoreboard th').allTextContents(), ['Nombre','% de aciertos','Ganancia neta (MXN)']);
  assert.deepEqual(await row(b, 'Ana').allTextContents(), ['Ana <b>', '—', '$0']);
  assert.equal(await b.locator('#score-rows b').count(), 0);
  assert.match(await b.innerText('#room-clock'), /^\d+ s$/);
  await click(b, 'payout');
  await b.getByRole('dialog', { name: 'Tabla de pagos' }).waitFor();
  assert.equal(await b.isVisible('#room-scoreboard'), false);
  await b.keyboard.press('Escape');
  await click(b, 'room-act:4');
  await b.locator('#score-toggle').press('Enter');
  await click(a, 'room-act:0');
  await a.waitForSelector('.board .face');
  await a.getByRole('button', { name: /Check/ }).press('Enter');
  await click(a, 'room-act:-1');
  await b.waitForSelector('#score-rows td:has-text("-$50")');
  assert.equal(await b.innerText('#room-clock'), '');
  const beto = await row(b, 'Beto').allTextContents();
  const ana = await row(b, 'Ana').allTextContents();
  assert.match(ana[1], /%$/);
  await click(a, 'room-refill');
  assert.match(await a.innerText('#modal'), /solo tu fila.*Recargó/);
  await a.keyboard.press('Escape');
  assert.deepEqual(await row(b, 'Ana').allTextContents(), ana);
  await a.locator('[data-cmd="room-refill"]').press('Enter');
  await a.fill('#room-funds input', '500');
  await a.click('#room-funds button');
  await b.waitForSelector('#score-rows .badge');
  assert.deepEqual(await row(b, 'Ana').allTextContents(), ['Ana <b> Recargó', '—', '$0']);
  assert.deepEqual(await row(b, 'Beto').allTextContents(), beto);
  assert.equal(await a.innerText('#room-net'), 'Neto de sesión -$50');
  await a.reload();
  await click(a, 'room-score');
  await a.waitForSelector('#score-rows .badge');
  await click(a, 'room-repeat');
  await click(b, 'room-repeat');
  await click(b, 'room-act:4');
  await click(b, 'room-score');
  await click(a, 'room-act:4');
  await b.waitForSelector('#score-rows tr:has-text("Ana") td:nth-child(2):has-text("%")');
  assert.equal(await b.isVisible('#score-rows .badge'), true);
  assert.equal(await row(b, 'Ana').last().innerText(), (await a.innerText('.room-result b')).split(' · ').at(-1));
  await b.keyboard.press('Escape');
  assert.equal(await b.getAttribute('#score-toggle', 'aria-expanded'), 'false');
  const net = (await a.innerText('#room-net')).replace('Neto de sesión ','');
  await click(a, 'room-finish');
  await click(a, 'room-end');
  await b.waitForSelector('.room-report');
  const final = await b.locator('.room-report tr').filter({ hasText: 'Ana' }).locator('td').allTextContents();
  assert.match(final[1], /\/4$/);
  assert.deepEqual(final.slice(2), ['2', net]);
});

test('la pestaña con reserva vencida puede volver como jugador nuevo sin reintentos', async t => {
  const page = await pages(t), a = await page(390), b = await page(1280);
  await a.goto(base);
  await click(a, 'tab:amigos');
  await a.fill('#room-create [name=player]', 'Ana <b>');
  await a.click('#room-create button');
  await a.waitForSelector('#room-bets');
  const link = a.url();
  await b.goto(link);
  await b.fill('#room-join [name=player]', 'Beto');
  await b.click('#room-join button');
  await b.waitForSelector('#room-bets');
  await a.fill('#room-chat input', 'Antes de salir');
  await a.click('#room-chat button');
  await b.waitForSelector('#messages p');
  await click(a, 'room-exit');
  await a.waitForSelector('#modal:has-text("2 minutos")');
  await click(a, 'room-leave');
  await b.waitForSelector('.room-seat.offline');
  await b.waitForSelector('#room-title:has-text("1/6")', {timeout:135000});
  await b.waitForSelector('#notice:has-text("Se liberó")');
  assert.equal(await b.locator('.room-seat').count(), 1);
  assert.equal(await b.innerText('#messages p'), 'Ana <b> · salió (#1): Antes de salir');
  await b.waitForSelector('[data-cmd="room-finish"]');
  await click(a, 'tab:amigos');
  await click(a, 'room-return');
  await a.waitForSelector('#room-error:has-text("venció")');
  assert.equal(a.url(), link);
  assert.equal(await a.locator('[data-cmd="room-return"]').count(), 0);
  assert.equal(await a.evaluate(()=>sessionStorage.getItem('uth.seat.'+new URLSearchParams(location.hash.slice(1)).get('mesa'))), null);
  await a.reload();
  await a.fill('#room-join [name=player]', 'Ana <b>');
  await a.click('#room-join button');
  await a.waitForSelector('.room-seat.self:has-text("Ana <b>")');
  await b.waitForSelector('#room-title:has-text("2/6")');
  await checkSeats(a, 2);
  await checkSeats(b, 2);
  await a.fill('#room-chat input', 'Nuevo ingreso');
  await a.click('#room-chat button');
  await b.waitForSelector('#messages p:nth-child(2)');
  assert.deepEqual(await b.locator('#messages p').allTextContents(), [
    'Ana <b> · salió (#1): Antes de salir', 'Ana <b>: Nuevo ingreso'
  ]);
  await click(b, 'room-finish');
  await click(b, 'room-end');
  await a.waitForSelector('.room-report');
});

test('seis puestos y nombres largos sin cruces de naipes, placas, crupier o controles', async t => {
  const page = await pages(t), a = await page(1280), seated = [a];
  await a.goto(base);
  await click(a, 'tab:amigos');
  await a.fill('#room-create [name=player]', 'W'.repeat(20));
  await a.fill('#room-create [name=seconds]', '120');
  await a.click('#room-create button');
  await a.waitForSelector('#room-bets');
  for (let i=1; i<6; i++) {
    const p = await page(390);
    await p.goto(a.url());
    await p.fill('#room-join [name=player]', 'W'.repeat(19)+i);
    await p.click('#room-join button');
    await p.waitForSelector('#room-bets');
    seated.push(p);
    await a.locator('.room-seat').nth(i).waitFor();
    await checkSeats(a, i+1);
    await checkSeats(p, i+1);
  }
  await Promise.all(seated.map(p => chooseBet(p, 100, 250)));
  await Promise.all(seated.map(p => p.waitForSelector('.self .face')));
  await click(seated[2], 'room-show');
  await Promise.all(seated.map(p => click(p, 'room-act:0')));
  await a.waitForSelector('.board .face');
  assert.equal(await a.locator('.room-seat:not(.self) .back').count(), 8);
  assert.equal(await a.locator('.room-seat:not(.self) .minis').count(), 1);
  async function checkSizes() {
    for (const [width,height] of [[320,568],[320,640],[360,740],[390,844],[600,760],[650,760],[680,770],[1024,768],[1101,768],[1280,720],[1440,920]]) {
      await a.setViewportSize({width,height});
      await checkSeats(a, 6);
    }
  }
  await checkSizes();
  await click(a, 'room-score');
  for (const [width,height] of [[320,568],[390,844],[1280,720]]) {
    await a.setViewportSize({width,height});
    await fit(a);
    assert.equal(await a.locator('#score-rows tr').count(), 6);
    assert.ok(await a.evaluate(() => {
      const panel = document.getElementById('room-scoreboard');
      const bounds = panel.getBoundingClientRect();
      return panel.scrollWidth === panel.clientWidth && bounds.top >= document.querySelector('.stagebar').getBoundingClientRect().bottom &&
        bounds.bottom <= document.querySelector('.turn').getBoundingClientRect().top &&
        [...document.querySelectorAll('.stagebar > *')].every(el => el.offsetHeight <= el.parentElement.clientHeight);
    }));
  }
  await a.keyboard.press('Escape');
  await Promise.all(seated.map(p => click(p, 'room-act:2')));
  await a.waitForSelector('[data-cmd="room-repeat"]');
  await checkSizes();
});
