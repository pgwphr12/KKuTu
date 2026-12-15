'use strict';

const crypto = require('node:crypto');

function b64(value) { return Buffer.from(value).toString('base64url'); }
function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
}
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function generateServerKeys() { return crypto.generateKeyPairSync('ed25519'); }

function normalizeProvider(value) {
  const provider = String(value || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9._-]{0,39}$/.test(provider)) throw new TypeError('provider must be a short stable identifier.');
  return provider;
}
function deriveFederatedSubject({ localUserId, identityKey, provider = 'discord', identityNamespace = provider }) {
  if (!localUserId || !identityKey) throw new TypeError('localUserId and identityKey are required.');
  if (String(identityKey).length < 32) throw new TypeError('identityKey must contain at least 32 characters.');
  const namespace = normalizeProvider(identityNamespace);
  return crypto.createHmac('sha256', identityKey).update(namespace + '\0' + localUserId).digest('base64url');
}

function levelFromTotalXp(totalXp) {
  if (!Number.isSafeInteger(totalXp) || totalXp < 0) throw new TypeError('totalXp must be a non-negative safe integer.');
  let level = 1;
  while (level < 10000 && totalXp >= 50 * level * (level + 1)) level++;
  return { level, xp: totalXp - 50 * level * (level - 1), levelXp: 50 * level * (level - 1), nextLevelXp: 100 * level };
}

function createIdentityAssertion({ serverId, audience, localUserId, nickname, provider, identityNamespace = provider, authenticated, privateKey, identityKey, now = Date.now(), ttlSeconds = 180 }) {
  if (!serverId || !audience || !localUserId || !nickname || !privateKey || !identityKey) throw new TypeError('Identity assertion fields are incomplete.');
  provider = normalizeProvider(provider);
  const issuedAt = Math.floor(now / 1000), ttl = Math.max(30, Math.min(Number(ttlSeconds) || 180, 300));
  const header = b64(stableJson({ alg: 'EdDSA', typ: 'JWT' }));
  const displayName = String(nickname).trim().slice(0, 40);
  if (!displayName) throw new TypeError('nickname must not be empty.');
  const claims = {
    iss: serverId,
    aud: audience,
    sub: deriveFederatedSubject({ localUserId, identityKey, provider, identityNamespace }),
    name: displayName,
    auth: { authenticated: provider !== 'guest' && authenticated === true, provider },
    iat: issuedAt,
    exp: issuedAt + ttl,
    jti: crypto.randomBytes(16).toString('base64url')
  };
  const payload = b64(stableJson(claims)), input = header + '.' + payload;
  return input + '.' + crypto.sign(null, Buffer.from(input), privateKey).toString('base64url');
}

function verifyIdentityAssertion(token, { publicKey, issuer, audience, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > 4096 || !publicKey) throw new Error('invalid_assertion');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('invalid_assertion');
  let header, claims, signature;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    signature = Buffer.from(parts[2], 'base64url');
  } catch { throw new Error('invalid_assertion'); }
  if (header.alg !== 'EdDSA' || header.typ !== 'JWT' || !crypto.verify(null, Buffer.from(parts[0] + '.' + parts[1]), publicKey, signature)) throw new Error('invalid_assertion');
  const time = Math.floor(now / 1000);
  if (claims.iss !== issuer || claims.aud !== audience || !claims.sub || !claims.name || !claims.jti || !claims.auth || !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) || claims.exp <= time || claims.exp - claims.iat > 300 || claims.iat > time + 30) throw new Error('invalid_assertion');
  try { normalizeProvider(claims.auth.provider); } catch { throw new Error('invalid_assertion'); }
  if (typeof claims.auth.authenticated !== 'boolean' || (claims.auth.provider === 'guest' && claims.auth.authenticated)) throw new Error('invalid_assertion');
  return { serverId: claims.iss, subject: claims.sub, nickname: String(claims.name).slice(0, 40), login: { authenticated: claims.auth.authenticated, provider: claims.auth.provider } };
}

function requestSignatureInput(method, path, timestamp, nonce, body) {
  return [method.toUpperCase(), path, String(timestamp), nonce, hash(body)].join('\n');
}
function signPeerRequest({ method, path, timestamp, nonce, body = '', privateKey }) {
  return crypto.sign(null, Buffer.from(requestSignatureInput(method, path, timestamp, nonce, body)), privateKey).toString('base64url');
}

function createPeerClient({ serverId, privateKey, peers, fetchImpl = globalThis.fetch, timeoutMs = 5000 }) {
  if (!serverId || !privateKey || !peers || typeof peers !== 'object' || typeof fetchImpl !== 'function') throw new TypeError('serverId, privateKey, peers, and fetch are required.');
  return {
    async request(peerId, path, { method = 'POST', body = {} } = {}) {
      const peer = peers[peerId];
      if (!peer || !peer.origin || !peer.publicKey) throw new Error('unknown_peer');
      if (!/^\/federation\/v1\/[a-z0-9/_-]+$/.test(path)) throw new Error('invalid_federation_path');
      const base = new URL(peer.origin);
      if ((base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) || base.pathname !== '/' || base.search || base.hash) throw new Error('invalid_peer_origin');
      const url = new URL(path, base);
      if (url.origin !== new URL(peer.origin).origin || !['GET', 'POST'].includes(method)) throw new Error('invalid_federation_request');
      const bodyText = method === 'GET' ? '' : stableJson(body);
      const timestamp = Date.now().toString(), nonce = crypto.randomBytes(16).toString('base64url');
      const signature = signPeerRequest({ method, path: url.pathname, timestamp, nonce, body: bodyText, privateKey });
      const headers = { 'X-Federation-Server': serverId, 'X-Federation-Timestamp': timestamp, 'X-Federation-Nonce': nonce, 'X-Federation-Signature': signature, Accept: 'application/json' };
      if (method !== 'GET') headers['Content-Type'] = 'application/json';
      const response = await fetchImpl(url, { method, headers, ...(method === 'GET' ? {} : { body: bodyText }), signal: AbortSignal.timeout(timeoutMs) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(data.error || 'peer_request_failed'), { status: response.status, peerId });
      return data;
    }
  };
}

function createPeerVerifier({ serverId, peers, now = Date.now, nonceTtlMs = 60000, maxNonces = 10000, consumeNonce }) {
  const nonces = new Map();
  return async function verifyPeer(req, res, next) {
    const peerId = req.get('X-Federation-Server'), peer = peers[peerId];
    const timestamp = Number(req.get('X-Federation-Timestamp')), nonce = req.get('X-Federation-Nonce'), signature = req.get('X-Federation-Signature');
    const path = req.path, bodyText = req.method === 'GET' ? '' : stableJson(req.body || {}), current = now();
    if (!peer || !Number.isFinite(timestamp) || Math.abs(current - timestamp) > 30000 || !/^[A-Za-z0-9_-]{20,30}$/.test(nonce || '') || !signature) return res.status(401).json({ error: 'invalid_peer_signature' });
    for (const [key, expiresAt] of nonces) if (expiresAt <= current) nonces.delete(key);
    const nonceKey = peerId + ':' + nonce;
    if (nonces.has(nonceKey)) return res.status(401).json({ error: 'replayed_peer_request' });
    let valid = false;
    try { valid = crypto.verify(null, Buffer.from(requestSignatureInput(req.method, path, timestamp, nonce, bodyText)), peer.publicKey, Buffer.from(signature, 'base64url')); } catch { valid = false; }
    if (!valid) return res.status(401).json({ error: 'invalid_peer_signature' });
    if (consumeNonce) {
      try { if (await consumeNonce(peerId, nonce, current + nonceTtlMs) !== true) return res.status(401).json({ error: 'replayed_peer_request' }); }
      catch (error) { return next(error); }
    } else {
      if (nonces.size >= maxNonces) nonces.delete(nonces.keys().next().value);
      nonces.set(nonceKey, current + nonceTtlMs);
    }
    req.federationPeer = { id: peerId, name: peer.name || peerId };
    req.federationAudience = serverId;
    return next();
  };
}

function mountFederation(app, options) {
  const { serverId, privateKey, publicKey, peers = {}, getLocalRooms = () => [], authorizeLocalRequest = () => false, applyProgressionAward, maxAwardXp = 500, consumeNonce, fetchImpl } = options || {};
  if (!app || typeof app.get !== 'function' || typeof app.post !== 'function' || !serverId || !privateKey || !publicKey) throw new TypeError('Express app, serverId, privateKey, and publicKey are required.');
  const verifyPeer = createPeerVerifier({ serverId, peers, consumeNonce });
  const client = createPeerClient({ serverId, privateKey, peers, fetchImpl });
  const snapshotsByPeer = new Map();
  const manifest = { serverId, protocol: 'kkutu-federation/1', publicKey, capabilities: ['identity-assertion', 'room-directory'], cosmeticSharing: false };
  app.get('/federation/v1/manifest', (_req, res) => res.set('Cache-Control', 'no-store').json(manifest));
  app.get('/federation/v1/rooms', async (req, res, next) => {
    try {
      if (!(await authorizeLocalRequest(req))) return res.status(401).json({ error: 'local_session_required' });
      const local = await getLocalRooms();
      const remote = [...snapshotsByPeer.entries()].flatMap(([peerId, rooms]) => rooms.filter(room => Date.now() - room.refreshedAt < 90000).map(room => ({ ...room, serverId: peerId })));
      return res.set('Cache-Control', 'no-store').json({ protocol: manifest.protocol, rooms: [...local.map(room => ({ ...room, serverId })), ...remote] });
    } catch (error) { return next(error); }
  });
  app.post('/federation/v1/rooms/snapshot', verifyPeer, (req, res) => {
    const rooms = req.body && req.body.rooms;
    if (!Array.isArray(rooms) || rooms.length > 200 || rooms.some(room => !room || typeof room.id !== 'string' || !/^[a-f0-9]{16}$/.test(room.id) || typeof room.title !== 'string' || room.title.length > 60 || !Number.isInteger(room.players) || room.players < 0 || room.players > 100 || !Number.isInteger(room.capacity) || room.capacity < 1 || room.capacity > 100 || room.players > room.capacity || !['waiting', 'playing'].includes(room.status))) return res.status(400).json({ error: 'invalid_room_snapshot' });
    // Player IDs, names, login tokens and cosmetic data are intentionally not accepted.
    snapshotsByPeer.set(req.federationPeer.id, rooms.map(room => ({ id: room.id, title: room.title, players: room.players, capacity: room.capacity, status: room.status, mode: String(room.mode || '').slice(0, 32), refreshedAt: Date.now() })));
    return res.json({ ok: true, count: rooms.length });
  });
  app.post('/federation/v1/identity/verify', verifyPeer, (req, res) => {
    try {
      const identity = verifyIdentityAssertion(req.body && req.body.assertion, { issuer: req.federationPeer.id, audience: serverId, publicKey: peers[req.federationPeer.id].publicKey });
      return res.json({ ok: true, player: { serverId: identity.serverId, subject: identity.subject, nickname: identity.nickname, login: identity.login } });
    } catch { return res.status(401).json({ error: 'invalid_identity_assertion' }); }
  });
  app.post('/federation/v1/progression/award', verifyPeer, async (req, res, next) => {
    try {
      if (typeof applyProgressionAward !== 'function') return res.status(501).json({ error: 'progression_sync_not_configured' });
      const award = req.body || {};
      if (typeof award.eventId !== 'string' || !/^[A-Za-z0-9._:-]{16,128}$/.test(award.eventId) || typeof award.subject !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(award.subject) || typeof award.gameId !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(award.gameId) || !Number.isInteger(award.xpDelta) || award.xpDelta < 0 || award.xpDelta > maxAwardXp || !Number.isSafeInteger(award.awardedAt) || award.awardedAt > Date.now() + 30000 || award.awardedAt < Date.now() - 7 * 24 * 60 * 60 * 1000) return res.status(400).json({ error: 'invalid_progression_award' });
      const progression = await applyProgressionAward({ eventId: award.eventId, subject: award.subject, gameId: award.gameId, xpDelta: award.xpDelta, awardedAt: award.awardedAt, sourceServerId: req.federationPeer.id });
      return res.json({ ok: true, progression });
    } catch (error) { return next(error); }
  });
  const publicRooms = async () => (await getLocalRooms()).map(room => ({ id: room.id, title: room.title, players: room.players, capacity: room.capacity, status: room.status, mode: String(room.mode || '').slice(0, 32) }));
  const publishProgressionAward = (peerId, award) => client.request(peerId, '/federation/v1/progression/award', { body: award });
  const publishProgressionAwardToPeers = async award => Promise.allSettled(Object.keys(peers).map(peerId => publishProgressionAward(peerId, award)));
  return { manifest, client, createIdentityAssertion: fields => createIdentityAssertion({ ...fields, privateKey, serverId }), publishRoomSnapshot: async peerId => client.request(peerId, '/federation/v1/rooms/snapshot', { body: { rooms: await publicRooms() } }), publishProgressionAward, publishProgressionAwardToPeers };
}

module.exports = { generateServerKeys, deriveFederatedSubject, levelFromTotalXp, createIdentityAssertion, verifyIdentityAssertion, signPeerRequest, createPeerClient, createPeerVerifier, mountFederation };
