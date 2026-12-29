/**
 * Rule the words! KKuTu Online
 * Copyright (C) 2017 JJoriping(op@jjo.kr)
 * 
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 * 
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 * 
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <http://www.gnu.org/licenses/>.
 */

const MainDB	 = require("../db");
const JLog	 = require("../../sub/jjlog");
// const Ajae	 = require("../../sub/ajaejs").checkAjae;
const passport = require('passport');
const glob = require('glob-promise');
const GLOBAL	 = require("../../sub/global.json");
const config = require('../../sub/auth.json');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const querystring = require('querystring');
const request = require('request');

const KKUTUGAME_ISSUER = 'https://kkutugame.kr';
const KKUTUGAME_AUTHORIZE_URL = KKUTUGAME_ISSUER + '/oauth/authorize';
const KKUTUGAME_TOKEN_URL = KKUTUGAME_ISSUER + '/oauth/token';
const KKUTUGAME_USERINFO_URL = KKUTUGAME_ISSUER + '/oauth/userinfo';
const KKUTUGAME_REVOKE_URL = KKUTUGAME_ISSUER + '/oauth/revoke';

function loadKkutugameConfig() {
    const configPath = path.resolve(__dirname, '..', '..', 'sub', 'kkutugame-oauth.json');
    let fileConfig = {};
    try {
        fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        if (!fileConfig || typeof fileConfig !== 'object' || Array.isArray(fileConfig)) fileConfig = {};
    } catch (error) {
        if (error.code !== 'ENOENT') JLog.error('KKuTuGame OAuth config could not be read: ' + error.message);
    }

    // Environment variables override the dedicated config file. Values are
    // trimmed so whitespace-only credentials never enable the login button.
    const readValue = function(environmentName, configName, fallback) {
        const value = global.process.env[environmentName] || fileConfig[configName] || fallback || '';
        return typeof value === 'string' ? value.trim() : '';
    };

    return {
        clientID: readValue('KKUTUGAME_CLIENT_ID', 'clientID', ''),
        clientSecret: readValue('KKUTUGAME_CLIENT_SECRET', 'clientSecret', ''),
        callbackURL: readValue('KKUTUGAME_CALLBACK_URL', 'callbackURL', '')
    };
}

function hasConfiguredValue(value) {
    return (typeof value === 'string' || typeof value === 'number') && String(value).trim().length > 0;
}

// Check only the credential fields actually used by each existing Passport
// strategy. Kakao, for example, does not require a clientSecret.
function isStrategyConfigured(auth) {
    if (!auth || !auth.strategyConfig) return false;
    const credentialFields = [
        'clientID', 'clientSecret',
        'consumerKey', 'consumerSecret',
        'channelID', 'channelSecret',
        'callbackURL'
    ];
    const requiredFields = credentialFields.filter(function(field) {
        return Object.prototype.hasOwnProperty.call(auth.strategyConfig, field);
    });
    return requiredFields.length > 0 && requiredFields.every(function(field) {
        return hasConfiguredValue(auth.strategyConfig[field]);
    });
}

function isKkutugameConfigured(oauthConfig) {
    return !!(oauthConfig && hasConfiguredValue(oauthConfig.clientID) &&
        hasConfiguredValue(oauthConfig.clientSecret) && hasConfiguredValue(oauthConfig.callbackURL));
}

function base64url(value) {
    return Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function parseOAuthJson(body) {
    if (body && typeof body === 'object') return body;
    if (typeof body !== 'string') return null;
    try { return JSON.parse(body); } catch (error) { return null; }
}

function safeStateEquals(expected, received) {
    if (typeof expected !== 'string' || typeof received !== 'string') return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(received);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function applyOAuthCookiePolicy(req) {
    if (!req.session || !req.session.cookie) return;
    req.session.cookie.httpOnly = true;
    req.session.cookie.sameSite = 'lax';
    if (req.secure) req.session.cookie.secure = true;
}

function revokeKkutugameToken(token, config, callback) {
    if (!token || !config.clientID || !config.clientSecret) return callback();
    request.post({
        url: KKUTUGAME_REVOKE_URL,
        form: {
            client_id: config.clientID,
            client_secret: config.clientSecret,
            token: token
        },
        headers: { 'Accept': 'application/json' },
        timeout: 5000
    }, function(error, response) {
        if (error || !response || response.statusCode < 200 || response.statusCode >= 300) {
            JLog.warn('KKuTuGame OAuth token revocation failed.');
        }
        callback();
    });
}

function finishKkutugameLogin(req, res, userInfo, accessToken, oauthConfig) {
    const sub = String(userInfo.sub);
    const nickname = (typeof userInfo.nickname === 'string' && userInfo.nickname.trim())
        ? userInfo.nickname.trim()
        : '끄투게임 사용자';
    const picture = (typeof userInfo.picture === 'string') ? userInfo.picture : '';
    const profile = {
        authType: 'kkutugame',
        id: 'kkutugame-' + sub,
        name: nickname,
        title: nickname,
        image: picture
    };

    // 로그인 완료 시 세션 ID를 교체해 세션 고정 공격을 방지합니다.
    req.session.regenerate(function(regenerateError) {
        if (regenerateError) {
            JLog.warn('KKuTuGame OAuth session regeneration failed.');
            return revokeKkutugameToken(accessToken, oauthConfig, function() { res.redirect('/loginfail'); });
        }
        applyOAuthCookiePolicy(req);
        // Access Token은 서버 세션에만 보관하며 SESSION.profile에는 넣지 않습니다.
        req.session.kkutugameAccessToken = accessToken;
        req.session.kkutugameTokenExpiresAt = Date.now() + (60 * 60 * 1000);

        const now = Date.now();
        MainDB.users.findOne([ '_id', profile.id ]).on(function($body) {
            if ($body && $body.nickname) profile.nickname = profile.title = profile.name = $body.nickname;
            profile.sid = req.session.id;
            req.session.profile = profile;
            req.session.createdAt=Date.now();
            req.session.admin = GLOBAL.ADMIN.includes(profile.id);
            req.session.authType = profile.authType;

            MainDB.users.update([ '_id', profile.id ]).set([ 'lastLogin', now ]).on();
            MainDB.session.upsert([ '_id', req.session.id ]).set({
                'profile': profile,
                'createdAt': now
            }).on(function() {
                req.session.save(function(saveError) {
                    if (saveError) {
                        JLog.warn('KKuTuGame OAuth session save failed: ' + saveError.toString());
                        return revokeKkutugameToken(accessToken, oauthConfig, function() { res.redirect('/loginfail'); });
                    }
                    res.redirect('/');
                });
            },null,function(){
                revokeKkutugameToken(accessToken,oauthConfig,function(){res.redirect('/loginfail');});
            });
        },null,function(){
            revokeKkutugameToken(accessToken,oauthConfig,function(){res.redirect('/loginfail');});
        });
    });
}

function process(req, accessToken, MainDB, $p, done) {
    $p.token = accessToken;
    // Passport may regenerate the session after done(). Compose the profile
    // first, then let its callback save the final session ID exactly once.
    MainDB.users.findOne(['_id',$p.id]).on(function(row){
        if(row && row.nickname)$p.nickname=$p.title=$p.name=row.nickname;
        MainDB.users.update(['_id',$p.id]).set(['lastLogin',Date.now()]).on();
        done(null,$p);
    },null,function(err){
        done(err instanceof Error?err:new Error('Unable to read account profile'));
    });
}

exports.run = (Server, page) => {
    //passport configure
    passport.serializeUser((user, done) => {
        done(null, user);
    });

    passport.deserializeUser((obj, done) => {
        done(null, obj);
    });

    // OSU is optional. Add an empty config entry without rewriting auth.json;
    // auth_osu.js remains skipped until client credentials are supplied.
    if (!config.osu) config.osu = {};

    const strategyList = {};
    
	for (let i in config) {
		try {
			let auth = require(path.resolve(__dirname, '..', 'auth', 'auth_' + i + '.js'))
            if (!isStrategyConfigured(auth)) {
                JLog.info(`OAuth Strategy ${i} skipped: required credentials are not configured.`);
                continue;
            }
			Server.get('/login/' + auth.config.vendor, passport.authenticate(auth.config.vendor))
			Server.get('/login/' + auth.config.vendor + '/callback',
				passport.authenticate(auth.config.vendor, {
					failureRedirect: '/loginfail'
				}),
				function(req, res){
					// Passport가 로그인 완료 과정에서 세션 ID를 재생성할 수 있으므로
					// 최종 세션 ID 기준으로 게임 세션 DB를 다시 동기화한다.
					var profile = req.user || req.session.profile;
					if(!profile || !profile.id) return res.redirect('/loginfail');

					profile.sid = req.session.id;
					req.session.profile = profile;
                    req.session.createdAt=Date.now();
					req.session.admin = GLOBAL.ADMIN.includes(profile.id);
					req.session.authType = profile.authType;

					MainDB.session.upsert([ '_id', req.session.id ]).set({
						'profile': profile,
						'createdAt': Date.now()
					}).on(function(){
						req.session.save(function(err){
							if(err){
								JLog.warn('Login session save failed: ' + err.toString());
                                return res.redirect('/loginfail');
							}
							res.redirect('/');
						});
					},null,function(){res.redirect('/loginfail');});
				}
			)
			passport.use(new auth.config.strategy(auth.strategyConfig, auth.strategy(process, MainDB /*, Ajae */)));
			strategyList[auth.config.vendor] = {
				vendor: auth.config.vendor,
				displayName: auth.config.displayName,
				color: auth.config.color,
				fontColor: auth.config.fontColor
			};

			JLog.info(`OAuth Strategy ${i} loaded successfully.`)
		} catch (error) {
			JLog.error(`OAuth Strategy ${i} is not loaded`)
			JLog.error(error.message)
		}
	}

    // KKuTuGame uses its own OAuth authorization-code flow with PKCE.
    // It is intentionally separate from Passport and from auth.json.
    // Add the provider only when all required settings are present, keeping it
    // as the final button in the login-provider list.
const loginList = {};
	const loginOrder = [
	    'daldalso',
	    'naver',
	    'google',
	    'roblox',
        'kakao',
        'discord',
        'github',
        'osu',
        'kkutugame'
];

loginOrder.forEach(function(key) {
    if (strategyList[key]) {
        loginList[key] = strategyList[key];
    }
});

    const initialKkutugameConfig = loadKkutugameConfig();
    if (isKkutugameConfigured(initialKkutugameConfig)) {
        loginList.kkutugame = {
            vendor: 'kkutugame',
            displayName: 'withKkutugame',
            color: '#F47A20',
            fontColor: '#FFFFFF'
        };
        JLog.info('KKuTuGame OAuth login button enabled.');
    } else {
        JLog.info('KKuTuGame OAuth login button hidden: credentials are not configured.');
    }

    Server.get('/login/kkutugame', function(req, res) {
        const oauthConfig = loadKkutugameConfig();
        if (!isKkutugameConfigured(oauthConfig)) {
            return res.redirect('/login?desc=kkutugameNotConfigured');
        }

        const state = crypto.randomBytes(32).toString('hex');
        const verifier = base64url(crypto.randomBytes(32));
        const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
        req.session.kkutugameOAuth = { state: state, verifier: verifier, createdAt: Date.now() };
        applyOAuthCookiePolicy(req);

        const params = querystring.stringify({
            response_type: 'code',
            client_id: oauthConfig.clientID,
            redirect_uri: oauthConfig.callbackURL,
            scope: 'profile',
            state: state,
            code_challenge: challenge,
            code_challenge_method: 'S256'
        });
        req.session.save(function(saveError) {
            if (saveError) {
                JLog.warn('KKuTuGame OAuth state save failed: ' + saveError.toString());
                return res.redirect('/loginfail');
            }
            res.redirect(KKUTUGAME_AUTHORIZE_URL + '?' + params);
        });
    });

    Server.get('/login/kkutugame/callback', function(req, res) {
        res.set('Cache-Control', 'no-store');
        res.set('Pragma', 'no-cache');
        const pending = req.session && req.session.kkutugameOAuth;
        const receivedState = req.query.state;
        const stateValid = !!(pending && pending.createdAt && typeof pending.verifier === 'string' && pending.verifier.length >= 43 && Date.now() - pending.createdAt <= 10 * 60 * 1000 && safeStateEquals(pending.state, receivedState));
        if (req.session) delete req.session.kkutugameOAuth;
        applyOAuthCookiePolicy(req);

        if (!req.session) return res.redirect('/loginfail');
        req.session.save(function(saveError) {
            if (saveError) {
                JLog.warn('KKuTuGame OAuth state cleanup failed: ' + saveError.toString());
                return res.redirect('/loginfail');
            }
            if (!stateValid) return res.redirect('/loginfail');
            if (req.query.iss !== KKUTUGAME_ISSUER) return res.redirect('/loginfail');
            if (req.query.error === 'access_denied') return res.redirect('/login?desc=kkutugameLoginCanceled');
            if (req.query.error || typeof req.query.code !== 'string' || !req.query.code) return res.redirect('/loginfail');

            const oauthConfig = loadKkutugameConfig();
            if (!isKkutugameConfigured(oauthConfig)) return res.redirect('/loginfail');

            request.post({
                url: KKUTUGAME_TOKEN_URL,
                form: {
                    grant_type: 'authorization_code',
                    client_id: oauthConfig.clientID,
                    client_secret: oauthConfig.clientSecret,
                    redirect_uri: oauthConfig.callbackURL,
                    code: req.query.code,
                    code_verifier: pending.verifier
                },
                headers: { 'Accept': 'application/json' },
                timeout: 10000
            }, function(tokenError, tokenResponse, tokenBody) {
                const tokenData = parseOAuthJson(tokenBody);
                if (tokenError || !tokenResponse || tokenResponse.statusCode < 200 || tokenResponse.statusCode >= 300 || !tokenData || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
                    JLog.warn('KKuTuGame OAuth token exchange failed.');
                    return res.redirect('/loginfail');
                }

                const accessToken = tokenData.access_token;
                request.get({
                    url: KKUTUGAME_USERINFO_URL,
                    headers: {
                        'Authorization': 'Bearer ' + accessToken,
                        'Accept': 'application/json'
                    },
                    json: true,
                    timeout: 10000
                }, function(userInfoError, userInfoResponse, userInfo) {
                    if (userInfoError || !userInfoResponse || userInfoResponse.statusCode < 200 || userInfoResponse.statusCode >= 300 || !userInfo || (typeof userInfo.sub !== 'string' && typeof userInfo.sub !== 'number') || !String(userInfo.sub).trim()) {
                        JLog.warn('KKuTuGame OAuth userinfo request failed.');
                        return revokeKkutugameToken(accessToken, oauthConfig, function() { res.redirect('/loginfail'); });
                    }
                    finishKkutugameLogin(req, res, userInfo, accessToken, oauthConfig);
                });
            });
        });
    });
	
	Server.get("/login", (req, res) => {
		if(global.isPublic){
			page(req, res, "login", { '_id': req.session.id, 'text': req.query.desc, 'loginList': loginList});
		}else{
			let now = Date.now();
			let id = req.query.id || "ADMIN";
			let lp = {
				id: id,
				title: "LOCAL #" + id,
				birth: [ 4, 16, 0 ],
				_age: { min: 20, max: undefined }
			};
			MainDB.session.upsert([ '_id', req.session.id ]).set([ 'profile', JSON.stringify(lp) ], [ 'createdAt', now ]).on(function($res){
				MainDB.users.update([ '_id', id ]).set([ 'lastLogin', now ]).on();
				req.session.admin = true;
				req.session.profile = lp;
				res.redirect("/");
			});
		}
	});

	Server.get("/logout", (req, res) => {
        const accessToken = req.session.kkutugameAccessToken;
        const oauthConfig = loadKkutugameConfig();
        if (!req.session.profile && !accessToken) return res.redirect("/");

        const destroySession = function() {
            req.session.destroy(function(error) {
                if (error) JLog.warn('Logout session destroy failed: ' + error.toString());
                res.redirect('/');
            });
        };

        if (accessToken) {
            revokeKkutugameToken(accessToken, oauthConfig, destroySession);
        } else {
            destroySession();
        }
	});

	Server.get("/loginfail", (req, res) => {
		page(req, res, "loginfail");
	});
}
