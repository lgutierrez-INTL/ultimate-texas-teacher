import {
  actionSets, advancedDecision, chips, DEFAULT_BANK, drawCards, MAX_BANK, plays, settle, visible
} from './rules.generated.mjs';

export class TableError extends Error {}
export class SeatExpired extends TableError {}
const reservation = 120_000;

function requireMove(valid, message) {
  if (!valid) throw new TableError(message);
}

function text(value, limit) {
  requireMove(typeof value === 'string', 'Escribe un texto válido.');
  const clean = value.trim().replace(/\s+/g, ' ');
  requireMove(clean.length > 0 && clean.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(clean),
    `Escribe de 1 a ${limit} caracteres visibles.`);
  return clean;
}

export function newTable(code, seconds) {
  requireMove(Number.isInteger(seconds) && seconds >= 5 && seconds <= 180, 'Elige de 5 a 180 segundos.');
  return { code, seconds, seats: [], nextId: 1, chat: [], round: 0, hand: null, closed: false };
}

export function enter(t, key, hello) {
  const existing = t.seats.find(s => s.key === key);
  if (existing) {
    delete existing.releaseAt;
    return existing.id;
  }
  if (hello.resume) throw new SeatExpired('La reserva de tu asiento venció. Vuelve a entrar como jugador nuevo.');
  requireMove(!t.closed, 'Esta sesión ya terminó.');
  requireMove(t.seats.length < 6, 'La mesa ya tiene seis jugadores.');
  const name = text(hello.name, 20);
  requireMove(!t.seats.some(s => s.name.toLowerCase() === name.toLowerCase()), 'Ese nombre ya está ocupado.');
  const id = t.nextId++;
  t.seats.push({
    id, key, name, funds: DEFAULT_BANK, net: 0, hands: 0, good: 0, count: 0,
    coach: true, bet: null, refills: 0, lastChat: 0
  });
  return id;
}

// Reconcile before admitting a socket, even if its hello beats a delayed alarm.
export function syncReservations(t, online, now) {
  if (t.closed) return false;
  // Older tables have consecutive IDs and no recorded disconnect times.
  t.nextId ??= t.seats.length + 1;
  let changed = false;
  for (const s of t.seats) {
    if (online.has(s.id)) {
      if (s.releaseAt !== undefined) {
        delete s.releaseAt;
        changed = true;
      }
    } else if (s.releaseAt === undefined) {
      s.releaseAt = now + reservation;
      changed = true;
    } else if (now >= s.releaseAt) {
      const { id, name, funds, net, hands, good, count } = s;
      for (const m of t.chat) if (m.id === id) m.name = name;
      // The hand still owns its cards and decisions, but the seat key is gone.
      if (hands || t.hand?.players.some(p => p.id === id)) {
        (t.departed ??= []).push({ id, name, funds, net, hands, good, count });
      }
      t.seats = t.seats.filter(seat => seat.id !== id);
      changed = true;
    }
  }
  return changed;
}

function activeSeat(t, id) {
  const s = t.seats.find(seat => seat.id === id);
  requireMove(s, 'Asiento no disponible.');
  return s;
}

const participant = (t, id) => t.seats.find(s => s.id === id) ?? t.departed?.find(s => s.id === id);
const host = (t, online) => t.seats.find(s => online.has(s.id))?.id;
const pending = (h, p) => h.stage < 3 && p.play === null && p.steps.length === h.stage;

// Tables created before lastBet was stored still have each stake in the last hand.
function lastBet(t, s) {
  if (s.lastBet) return s.lastBet;
  const p = t.hand?.players.find(x => x.id === s.id);
  return p ? { ante: p.ante, trips: p.trips } : null;
}

const covers = (s, bet) => bet && chips.includes(bet.ante) &&
  (bet.trips === 0 || chips.includes(bet.trips)) && 2 * bet.ante + bet.trips <= s.funds;

export function dealIfReady(t, online, now) {
  if (t.closed || (t.hand && t.hand.stage !== 3)) return false;
  const connected = t.seats.filter(s => online.has(s.id));
  if (connected.length < 2 || !connected.every(s => covers(s, s.bet))) return false;
  const deck = drawCards(connected.length * 2 + 7);
  const players = connected.map(s => {
    const { ante, trips } = s.bet;
    s.lastBet = { ante, trips };
    s.funds -= 2 * ante + trips;
    return {
      id: s.id, ante, trips, p: deck.splice(0, 2), shown: false,
      play: null, steps: [], hint: false
    };
  });
  for (const s of t.seats) {
    if (!s.lastBet) s.lastBet = lastBet(t, s);
    s.bet = null;
  }
  t.round++;
  t.hand = { players, d: deck.splice(0, 2), board: deck, stage: 0, deadline: now + t.seconds * 1000 };
  return true;
}

function decide(t, p, a, auto) {
  const h = t.hand, s = participant(t, p.id);
  requireMove(pending(h, p) && actionSets[h.stage].includes(a), 'Esa jugada ya no está disponible.');
  const cost = Math.max(0, a) * p.ante;
  requireMove(cost <= s.funds, 'Saldo insuficiente para Play. Recarga o elige otra jugada.');
  const advice = advancedDecision(p.p, visible(h, h.stage));
  p.steps.push({ ...advice, s: h.stage, a, auto, hint: p.hint });
  p.hint = false;
  if (a !== 0) p.play = a;
  s.funds -= cost;
}

function advance(t, now) {
  const h = t.hand;
  if (h.players.some(p => pending(h, p))) return;
  if (h.players.some(p => p.play === null)) {
    h.stage++;
    h.deadline = now + t.seconds * 1000;
    return;
  }
  h.stage = 3;
  h.deadline = null;
  for (const p of h.players) {
    const s = participant(t, p.id);
    p.result = settle({ ...p, board: h.board, d: h.d }, p.play);
    s.funds += (2 + Math.max(0, p.play)) * p.ante + p.trips + p.result.net;
    s.net += p.result.net;
    s.hands++;
    s.good += p.steps.filter(step => plays[step.action] === step.a).length;
    s.count += p.steps.length;
  }
}

export function expire(t, now) {
  const h = t.hand;
  if (!h?.deadline || now < h.deadline) return false;
  // A delayed alarm may cover more than one stage. A completed Play is never pending.
  while (h.deadline && now >= h.deadline) {
    for (const p of h.players) if (pending(h, p)) decide(t, p, h.stage === 2 ? -1 : 0, true);
    advance(t, h.deadline);
  }
  return true;
}

export function command(t, id, msg, online, now) {
  const s = activeSeat(t, id), h = t.hand, p = h?.players.find(x => x.id === id);
  requireMove(!t.closed, 'La sesión ya terminó.');
  requireMove(msg.round === t.round, 'La mesa cambió de mano.');
  switch (msg.type) {
    case 'chat': {
      const body = text(msg.text, 240);
      requireMove(now - s.lastChat >= 600, 'Espera un momento para enviar otro mensaje.');
      s.lastChat = now;
      t.chat.push({ id, text: body, time: now });
      if (t.chat.length > 40) t.chat.shift();
      break;
    }
    case 'coach':
      requireMove(typeof msg.enabled === 'boolean', 'Ajuste de entrenador no válido.');
      s.coach = msg.enabled;
      break;
    case 'refill':
      requireMove(msg.seq === s.refills && Number.isInteger(msg.amount) &&
        msg.amount >= 1 && msg.amount <= MAX_BANK && Number.isSafeInteger((s.funds + msg.amount) * 2),
      'Recarga no válida o ya aplicada.');
      s.funds += msg.amount;
      s.refills++;
      // Only settled hands are in these totals, so an open hand still counts in full.
      s.scoreStart = { good: s.good, count: s.count, net: s.net };
      break;
    case 'show':
      requireMove(p, 'No participas en esta mano.');
      p.shown = true;
      break;
    case 'hint':
    case 'act':
      requireMove(p && msg.stage === h.stage && pending(h, p), 'No tienes una decisión pendiente en esa etapa.');
      if (msg.type === 'hint') {
        requireMove(s.coach, 'Activa tu entrenador primero.');
        p.hint = true;
      } else {
        decide(t, p, msg.a, false);
        advance(t, now);
      }
      break;
    case 'ready':
    case 'repeat':
    case 'unready':
    case 'finish':
      requireMove((!h || h.stage === 3) && msg.stage === h?.stage, 'Espera al cierre de la mano.');
      if (msg.type === 'ready' || msg.type === 'repeat') {
        requireMove(!s.bet, 'Ya estás listo. Elige Cambiar para corregir tu apuesta.');
        const bet = msg.type === 'repeat' ? lastBet(t, s) : { ante: msg.ante, trips: msg.trips };
        requireMove(bet, 'Elige tu primera apuesta.');
        requireMove(covers(s, bet), 'Apuesta no válida o saldo insuficiente. Recarga o reduce tu apuesta.');
        s.bet = bet;
        dealIfReady(t, online, now);
      } else if (msg.type === 'unready') {
        s.bet = null;
      } else {
        requireMove(id === host(t, online), 'Solo el anfitrión puede hacerlo.');
        t.closed = true;
        t.hand = null;
        for (const seat of t.seats) seat.bet = null;
      }
      break;
    default:
      throw new TableError('Acción desconocida.');
  }
}

const precision = s => s.count ? s.good / s.count : -1;
const byPrecision = (a, b) => precision(b) - precision(a) || b.count - a.count || a.id - b.id;

function scoreboard(t) {
  return t.seats.map(({ id, name, good, count, net, refills, scoreStart }) => ({
    id, name, refilled: refills > 0,
    good: good - (scoreStart?.good ?? 0),
    count: count - (scoreStart?.count ?? 0),
    net: net - (scoreStart?.net ?? 0)
  })).sort(byPrecision);
}

function ranking(t) {
  return t.seats.concat(t.departed ?? []).map(({ id, name, good, count, hands, net }) => ({ id, name, good, count, hands, net }))
    .sort(byPrecision);
}

// Allowlist the wire format. Never serialize the stored table, even for the host.
export function snapshot(t, id, online, now) {
  const h = t.hand, s = activeSeat(t, id), done = h?.stage === 3;
  const mine = h?.players.find(p => p.id === id);
  const me = {
    id, funds: s.funds, net: s.net, refills: s.refills, bet: s.bet, coach: s.coach,
    pending: !!mine && pending(h, mine), lastBet: t.closed ? null : lastBet(t, s)
  };
  if (mine) {
    me.result = mine.result;
    if (s.coach) {
      me.steps = mine.steps;
      if (me.pending && mine.hint) me.hint = advancedDecision(mine.p, visible(h, h.stage));
    }
  }
  return {
    type: 'state', code: t.code, seconds: t.seconds, now, host: host(t, online),
    round: t.round, closed: t.closed, me, chat: t.chat,
    scoreboard: t.closed ? undefined : scoreboard(t),
    ranking: t.closed ? ranking(t) : undefined,
    hand: h && {
      stage: h.stage, deadline: h.deadline,
      board: done ? h.board : visible(h, h.stage), dealer: done ? h.d : undefined
    },
    seats: t.seats.map(seat => {
      const p = h?.players.find(x => x.id === seat.id);
      return {
        id: seat.id, name: seat.name, online: online.has(seat.id), ready: !!seat.bet,
        stake: seat.bet ? seat.bet.ante * 2 + seat.bet.trips : undefined,
        hand: p && {
          ante: p.ante, trips: p.trips, play: p.play, pending: pending(h, p),
          shown: p.shown, cards: p.shown || seat.id === id ? p.p : undefined,
          auto: p.steps.at(-1)?.auto
        }
      };
    })
  };
}
