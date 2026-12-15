'use strict';

// P1.1.2d additive adapter for @kkutugame/federation-kit 2.x.
// This module is intentionally disabled until all required environment values
// are present. It does not replace the legacy unified integration.
const fs = require('fs');
const path = require('path');
const { mountFederation } = require('./index.cjs');

function value(name) {
  return typeof process.env[name] === 'string' ? process.env[name].trim() : '';
}

function pem(name) {
  const raw = value(name);
  return raw ? raw.replace(/\\n/g, '\n') : '';
}

function loadPeers() {
  const raw = value('KKUTU_FEDERATION_PEERS_JSON');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('peers must be an object');
    return parsed;
  } catch (error) {
    throw new Error('KKUTU_FEDERATION_PEERS_JSON is invalid: ' + error.message);
  }
}

function configured() {
  return Boolean(value('KKUTU_FEDERATION_SERVER_ID') &&
    pem('KKUTU_FEDERATION_PRIVATE_KEY') &&
    pem('KKUTU_FEDERATION_PUBLIC_KEY') &&
    value('KKUTU_FEDERATION_IDENTITY_KEY') &&
    value('KKUTU_FEDERATION_PEERS_JSON'));
}

function install(app, DB) {
  if (value('KKUTU_FEDERATION_ENABLED').toLowerCase() !== 'true') return null;
  if (!configured()) {
    console.warn('[Federation] disabled: required environment values are missing.');
    return null;
  }

  const serverId = value('KKUTU_FEDERATION_SERVER_ID');
  const privateKey = pem('KKUTU_FEDERATION_PRIVATE_KEY');
  const publicKey = pem('KKUTU_FEDERATION_PUBLIC_KEY');
  const identityKey = value('KKUTU_FEDERATION_IDENTITY_KEY');
  const peers = loadPeers();

  // Room and progression adapters are deliberately opt-in. The existing KKuTu
  // room engine runs in the game process, not the web process, so guessing its
  // internal state here would expose incorrect room data.
  const getLocalRooms = () => [];
  const applyProgressionAward = async () => {
    throw Object.assign(new Error('progression_sync_not_configured'), { status: 501 });
  };

  const federation = mountFederation(app, {
    serverId,
    privateKey,
    publicKey,
    peers,
    getLocalRooms,
    authorizeLocalRequest: req => Boolean(req.session && req.session.profile &&
      req.session.profile.id && !req.session.profile.guest &&
      !req.session.profile.federationGuest),
    applyProgressionAward,
    consumeNonce: undefined
  });

  // Keep the identity key server-side and expose only a helper to the adapter.
  federation.deriveFederatedSubject = fields => {
    return require('./index.cjs').deriveFederatedSubject({ ...fields, identityKey });
  };
  federation.identityKeyConfigured = true;
  console.log('[Federation] v2 protocol enabled for server ' + serverId + '.');
  return federation;
}

module.exports = { install, configured };
