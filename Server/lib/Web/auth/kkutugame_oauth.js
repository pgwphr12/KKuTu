/**
 * KKuTuGame OAuth login for ParEolKKuTu.
 *
 * Uses Authorization Code + PKCE (S256). Provider access tokens stay in the
 * server-side Express session and are never added to the browser profile.
 */
const crypto = require('crypto');
const querystring = require('querystring');
const request = require('request');

const ISSUER = 'https://kkutugame.kr';
const AUTHORIZE_ENDPOINT = ISSUER + '/oauth/authorize';
const TOKEN_ENDPOINT = ISSUER + '/oauth/token';
const USERINFO_ENDPOINT = ISSUER + '/oauth/userinfo';
const DEFAULT_CALLBACK_URL = 'http://localhost:8080/login/kkutugame/callback';
const STATE_MAX_AGE = 10 * 60 * 1000;
const REQUEST_TIMEOUT = 15000;

function base64Url(buffer) {
    return buffer.toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
}

function createPkce() {
    // 32 random bytes become a 43-character verifier, within RFC 7636 limits.
    const verifier = base64Url(crypto.randomBytes(32));
    const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
    return { verifier: verifier, challenge: challenge };
}

function safeEqual(left, right) {
    if (typeof left !== 'string' || typeof right !== 'string') return false;
    const a = Buffer.from(left, 'utf8');
    const b = Buffer.from(right, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function redirectLoginFail(res) {
    if (!res.headersSent) res.redirect('/loginfail');
}

function destroyPartialSession(req, res) {
    if (req.session && typeof req.session.destroy === 'function') {
        return req.session.destroy(function() {
            redirectLoginFail(res);
        });
    }
    redirectLoginFail(res);
}

function finishLogin(req, res, MainDB, GLOBAL, JLog, userInfo, accessToken) {
    const sub = typeof userInfo.sub === 'string' ? userInfo.sub.trim() : '';
    if (!sub || sub.length > 512) {
        JLog.warn('KKuTuGame OAuth rejected: userinfo did not contain a valid sub.');
        return redirectLoginFail(res);
    }

    const nickname = typeof userInfo.nickname === 'string' && userInfo.nickname.trim()
        ? userInfo.nickname.trim()
        : '끄투게임 사용자';
    const picture = typeof userInfo.picture === 'string' ? userInfo.picture : '';

    // Namespace the issuer-local sub to prevent collisions with other providers.
    const profile = {
        authType: 'kkutugame',
        id: 'kkutugame-' + sub,
        name: nickname,
        title: nickname,
        image: picture,
        // Existing client UI uses this flag to detect an authenticated profile.
        // The real provider token is stored separately on the server session.
        token: true
    };

    // Rotate the session ID after successful authentication to prevent fixation.
    req.session.regenerate(function(regenerateError) {
        if (regenerateError) {
            JLog.warn('KKuTuGame OAuth session regeneration failed.');
            return redirectLoginFail(res);
        }

        const now = Date.now();
        profile.sid = req.session.id;
        req.session.profile = profile;
        req.session.admin = GLOBAL.ADMIN.indexOf(profile.id) !== -1;
        req.session.authType = profile.authType;
        req.session.kkutugameAccessToken = {
            value: accessToken,
            expiresAt: now + 60 * 60 * 1000
        };

        MainDB.users.findOne([ '_id', profile.id ]).on(function(user) {
            if (user && user.nickname) {
                profile.nickname = user.nickname;
                profile.title = user.nickname;
                profile.name = user.nickname;
            }

            req.session.profile = profile;
            MainDB.users.update([ '_id', profile.id ]).set([ 'lastLogin', now ]).on(function() {
                MainDB.session.upsert([ '_id', req.session.id ]).set({
                    profile: profile,
                    createdAt: now
                }).on(function() {
                    req.session.save(function(saveError) {
                        if (saveError) {
                            JLog.warn('KKuTuGame OAuth session save failed.');
                            return destroyPartialSession(req, res);
                        }
                        res.redirect('/');
                    });
                }, null, function() {
                    JLog.warn('KKuTuGame OAuth game-session database write failed.');
                    destroyPartialSession(req, res);
                });
            }, null, function() {
                JLog.warn('KKuTuGame OAuth user login timestamp update failed.');
                destroyPartialSession(req, res);
            });
        }, null, function() {
            JLog.warn('KKuTuGame OAuth user lookup failed.');
            destroyPartialSession(req, res);
        });
    });
}

module.exports = function registerKkutuGameOAuth(Server, MainDB, GLOBAL, JLog, strategyList) {
    const clientID = (process.env.KKUTUGAME_CLIENT_ID || '').trim();
    const clientSecret = (process.env.KKUTUGAME_CLIENT_SECRET || '').trim();
    const callbackURL = (process.env.KKUTUGAME_CALLBACK_URL || DEFAULT_CALLBACK_URL).trim();

    if (clientID && clientSecret) {
        strategyList.kkutugame = {
            vendor: 'kkutugame',
            displayName: 'withKKuTuGame',
            color: '#3E7657',
            fontColor: '#FFFFFF'
        };
        JLog.info('KKuTuGame OAuth login button enabled.');
    } else {
        JLog.warn('KKuTuGame OAuth credentials are not configured; login button is hidden.');
    }

    Server.get('/login/kkutugame', function(req, res) {
        if (!clientID || !clientSecret) {
            JLog.error('KKuTuGame OAuth is not configured. Set KKUTUGAME_CLIENT_ID and KKUTUGAME_CLIENT_SECRET.');
            return redirectLoginFail(res);
        }

        const pkce = createPkce();
        const state = crypto.randomBytes(32).toString('hex');
        req.session.kkutugameOAuthPending = {
            state: state,
            codeVerifier: pkce.verifier,
            createdAt: Date.now()
        };

        req.session.save(function(saveError) {
            if (saveError) {
                JLog.warn('KKuTuGame OAuth state could not be saved in the session.');
                return redirectLoginFail(res);
            }

            const authorizeQuery = querystring.stringify({
                response_type: 'code',
                client_id: clientID,
                redirect_uri: callbackURL,
                scope: 'profile',
                state: state,
                code_challenge: pkce.challenge,
                code_challenge_method: 'S256'
            });
            res.redirect(AUTHORIZE_ENDPOINT + '?' + authorizeQuery);
        });
    });

    Server.get('/login/kkutugame/callback', function(req, res) {
        const pending = req.session && req.session.kkutugameOAuthPending;

        // Consume state and verifier before processing any callback outcome.
        if (req.session) delete req.session.kkutugameOAuthPending;

        function continueCallback(saveError) {
            if (saveError) {
                JLog.warn('KKuTuGame OAuth callback session could not be saved.');
                return redirectLoginFail(res);
            }
            if (!pending || !pending.state || !pending.codeVerifier ||
                typeof pending.createdAt !== 'number' ||
                Date.now() - pending.createdAt > STATE_MAX_AGE ||
                !safeEqual(req.query.state, pending.state)) {
                JLog.warn('KKuTuGame OAuth callback rejected: invalid or expired state.');
                return redirectLoginFail(res);
            }
            if (req.query.iss !== ISSUER) {
                JLog.warn('KKuTuGame OAuth callback rejected: issuer mismatch.');
                return redirectLoginFail(res);
            }
            if (req.query.error) {
                // Includes access_denied when the user declines consent.
                JLog.info('KKuTuGame OAuth authorization was not completed.');
                return redirectLoginFail(res);
            }
            if (typeof req.query.code !== 'string' || !req.query.code) {
                JLog.warn('KKuTuGame OAuth callback rejected: authorization code missing.');
                return redirectLoginFail(res);
            }
            if (!clientID || !clientSecret) {
                JLog.error('KKuTuGame OAuth callback received without server credentials.');
                return redirectLoginFail(res);
            }

            request.post({
                url: TOKEN_ENDPOINT,
                form: {
                    grant_type: 'authorization_code',
                    client_id: clientID,
                    client_secret: clientSecret,
                    redirect_uri: callbackURL,
                    code: req.query.code,
                    code_verifier: pending.codeVerifier
                },
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Accept: 'application/json'
                },
                json: true,
                timeout: REQUEST_TIMEOUT,
                strictSSL: true,
                followRedirect: false
            }, function(tokenError, tokenResponse, tokenBody) {
                if (tokenError || !tokenResponse || tokenResponse.statusCode < 200 || tokenResponse.statusCode >= 300 ||
                    !tokenBody || typeof tokenBody.access_token !== 'string' || !tokenBody.access_token) {
                    JLog.warn('KKuTuGame OAuth token exchange failed.');
                    return redirectLoginFail(res);
                }

                const accessToken = tokenBody.access_token;
                request.get({
                    url: USERINFO_ENDPOINT,
                    headers: {
                        Authorization: 'Bearer ' + accessToken,
                        Accept: 'application/json'
                    },
                    json: true,
                    timeout: REQUEST_TIMEOUT,
                    strictSSL: true,
                    followRedirect: false
                }, function(userError, userResponse, userInfo) {
                    if (userError || !userResponse || userResponse.statusCode < 200 || userResponse.statusCode >= 300 ||
                        !userInfo || typeof userInfo !== 'object') {
                        JLog.warn('KKuTuGame OAuth userinfo request failed.');
                        return redirectLoginFail(res);
                    }
                    finishLogin(req, res, MainDB, GLOBAL, JLog, userInfo, accessToken);
                });
            });
        }

        if (!req.session || typeof req.session.save !== 'function') {
            return redirectLoginFail(res);
        }
        req.session.save(continueCallback);
    });

    JLog.info('KKuTuGame OAuth routes registered.');
};
