import { DurableObject } from 'cloudflare:workers';
import {
  generateRegistrationOptions, generateAuthenticationOptions,
  verifyRegistrationResponse, verifyAuthenticationResponse
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { practiceCopy } from '../src/rules.mjs';

const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
export async function keyDigest(secret) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))));
}

const algorithms = [-7, -257];
const ceremonies = ['options', 'register', 'login', 'confirm', 'backup'];
const challengeLife = 120_000;
const sessionLife = 8 * 60 * 60 * 1000;
const reply = (status, message) => Response.json({ message }, { status });
const invalid = () => reply(400, 'Solicitud de cuenta no válida.');
const denied = () => reply(401, 'No se pudo verificar la llave. Revisa el usuario e inténtalo de nuevo.');
const busy = () => reply(429, 'Demasiados intentos. Espera dos minutos antes de volver a intentar.');
const tooLarge = () => reply(413, 'La copia supera el límite de 2 MB. Exporta tu historial antes de salir.');

export async function accountRequest(request, env, url) {
  const headers = {
    'Access-Control-Allow-Origin': env.APP_ORIGIN,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Player',
    'Access-Control-Max-Age': '600',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin'
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const action = url.pathname.slice('/cuenta/'.length);
  const user = request.headers.get('X-Player');
  if (url.search || ![...ceremonies, 'load', 'save', 'logout'].includes(action) ||
      request.method !== 'POST' || request.headers.get('Content-Type') !== 'application/json') {
    return Response.json({ message: 'Solicitud de cuenta no válida.' }, { status: 400, headers });
  }
  if (!user || !/^[a-z0-9][a-z0-9_-]{2,19}$/.test(user)) {
    return Response.json({ message: 'Usa de 3 a 20 letras sin acentos, números, guion o guion bajo.' }, { status: 400, headers });
  }
  const access = ceremonies.includes(action);
  const key = request.headers.get('CF-Connecting-IP') || 'local';
  const result = access && !(await env.ACCOUNT_ATTEMPTS.limit({ key })).success
    ? busy() : await env.ACCOUNTS.getByName(user).fetch(request);
  return new Response(result.body, { status: result.status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

export class Account extends DurableObject {
  async fetch(request) {
    const action = new URL(request.url).pathname.slice('/cuenta/'.length);
    const max = action === 'save' ? 2_000_000 : 32_768;
    const size = Number(request.headers.get('Content-Length'));
    if (!size || !request.body) return invalid();
    if (size > max) return tooLarge();
    let data;
    try { data = await request.json(); }
    catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      return invalid();
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid();
    return this.ctx.blockConcurrencyWhile(async () => {
      const store = this.ctx.storage, now = Date.now();
      const user = request.headers.get('X-Player');
      const origin = this.env.APP_ORIGIN, rpID = new URL(origin).hostname;
      const sessions = (await store.get('sessions') ?? []).filter(s => s.until > now);
      const mode = action === 'options' ? data.mode : action;
      const needsSession = !['register', 'login'].includes(mode);
      let digest;
      if (needsSession) {
        const auth = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/);
        digest = auth && await keyDigest(auth[1]);
        if (!sessions.some(s => s.digest === digest)) return reply(401, 'La sesión venció. Vuelve a verificar tu llave.');
      }
      if (ceremonies.includes(action)) {
        const account = await store.get('account');
        const challenges = (await store.get('challenges') ?? []).filter(c => c.until > now);
        if (needsSession && !account) return denied();
        if (needsSession && account.backup) return reply(409, 'Ya tienes una llave de respaldo registrada.');
        async function issue(purpose) {
          if (challenges.length >= 8) return busy();
          const options = purpose === 'register' || purpose === 'backup' ? await generateRegistrationOptions({
            rpID, rpName: 'Ultimate Texas Teacher', userName: user, userDisplayName: user,
            timeout: challengeLife, supportedAlgorithmIDs: algorithms,
            ...(purpose === 'backup' ? {
              userID: isoBase64URL.toBuffer(account.handle),
              excludeCredentials: [{ id: account.credential.id }]
            } : {}),
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
          }) : await generateAuthenticationOptions({ rpID, timeout: challengeLife, userVerification: 'required' });
          challenges.push({ challenge: options.challenge, mode: purpose, digest, handle: options.user?.id, until: now + challengeLife });
          await store.put('challenges', challenges);
          await store.setAlarm(challenges[0].until);
          return Response.json(options);
        }
        if (action === 'options') {
          if (!['register', 'login', 'confirm'].includes(mode)) return invalid();
          if (mode === 'register' && account) return reply(409, 'Ese usuario ya existe. Inicia sesión o elige otro.');
          return issue(mode);
        }
        const index = challenges.findIndex(c => c.mode === action && c.challenge === data.challenge && c.digest === digest);
        if (index < 0) return denied();
        const [attempt] = challenges.splice(index, 1);
        // Consume before verification, including failed ceremonies and concurrent submissions.
        await store.put('challenges', challenges);
        const response = data.credential;
        const creating = action === 'register' || action === 'backup';
        if (action === 'register' && account) return denied();
        const credential = [account?.credential, account?.backup].find(key => key && key.id === response?.id);
        if (!creating && (!credential || response?.response?.userHandle !== account.handle)) return denied();
        const check = { response, expectedChallenge: attempt.challenge, expectedOrigin: origin,
          expectedRPID: rpID, expectedTopOrigin: origin, requireUserVerification: true };
        let verified;
        try {
          verified = creating
            ? await verifyRegistrationResponse({ ...check, supportedAlgorithmIDs: algorithms })
            : await verifyAuthenticationResponse({ ...check, credential });
        } catch (err) {
          console.warn('Verificación de llave rechazada:', err.name);
          return denied();
        }
        if (!verified.verified) return denied();
        if (!creating) credential.counter = verified.authenticationInfo.newCounter;
        if (action === 'confirm') {
          await store.put('account', account);
          // Only a fresh assertion in this session can authorize enrollment.
          return issue('backup');
        }
        if (action === 'backup') {
          const backup = verified.registrationInfo.credential;
          if (backup.id === account.credential.id || attempt.handle !== account.handle) return denied();
          await store.put('account', { ...account, backup });
          return Response.json({ hasBackup: true });
        }
        const identity = account ?? { handle: attempt.handle, credential: verified.registrationInfo.credential };
        const token = hex(crypto.getRandomValues(new Uint8Array(32)));
        sessions.push({ digest: await keyDigest(token), until: now + sessionLife });
        await store.put({ account: identity, sessions: sessions.slice(-8) });
        const state = await store.get('progress');
        return Response.json({ token, hasBackup: !!identity.backup, revision: state?.revision ?? 0, progress: state?.progress ?? null });
      }
      if (action === 'logout') {
        await store.put('sessions', sessions.filter(s => s.digest !== digest));
        return Response.json({ signedOut: true });
      }
      const state = await store.get('progress');
      const revision = state?.revision ?? 0;
      if (action === 'load') return Response.json({ revision, hasBackup: !!(await store.get('account'))?.backup,
        progress: state?.progress ?? null });
      if (action !== 'save' || !Number.isSafeInteger(data.revision) ||
          typeof data.writeId !== 'string' || !/^[a-f0-9-]{36}$/.test(data.writeId)) return invalid();
      if (data.revision !== revision) {
        if (state?.writeId === data.writeId && data.revision === revision - 1) return Response.json({ revision });
        return reply(409, 'Otro dispositivo guardó cambios. Revisa tu cuenta antes de continuar.');
      }
      const progress = practiceCopy(data.progress);
      if (!progress) return reply(422, 'Los datos de práctica no son válidos. No se modificó tu copia.');
      await store.put('progress', { revision: revision + 1, writeId: data.writeId, progress });
      return Response.json({ revision: revision + 1 });
    });
  }

  async alarm() {
    const store = this.ctx.storage, now = Date.now();
    let next = Infinity;
    for (const name of ['challenges', 'sessions']) {
      const entries = (await store.get(name) ?? []).filter(entry => entry.until > now);
      if (entries.length) {
        await store.put(name, entries);
        next = Math.min(next, entries[0].until);
      } else await store.delete(name);
    }
    if (next !== Infinity) await store.setAlarm(next);
  }
}
