'use strict';

const request = require('request');
const OAuth2Strategy = require('passport-oauth2').Strategy;
const authConfig = require('../../sub/auth.json');

const fileConfig = authConfig.osu || {};
const env = name => typeof process.env[name] === 'string' ? process.env[name].trim() : '';
const setting = (name, fallback) => {
    const environmentValue = env(name);
    if (environmentValue) return environmentValue;
    if (typeof fallback === 'number' && Number.isFinite(fallback)) return String(fallback);
    return typeof fallback === 'string' ? fallback.trim() : '';
};

// osu! uses OAuth 2.0 authorization-code flow.
class OsuOAuth2Strategy extends OAuth2Strategy {
    constructor(options, verify) {
        super(options, verify);
        this.name = 'osu';
    }
}

module.exports.config = {
    strategy: OsuOAuth2Strategy,
    color: '#FF66AA',
    fontColor: '#FFFFFF',
    vendor: 'osu',
    displayName: 'withOsu'
};

module.exports.strategyConfig = {
    clientID: setting('OSU_CLIENT_ID', fileConfig.clientID),
    clientSecret: setting('OSU_CLIENT_SECRET', fileConfig.clientSecret),
    callbackURL: setting('OSU_CALLBACK_URL', fileConfig.callbackURL || '/login/osu/callback'),
    authorizationURL: 'https://osu.ppy.sh/oauth/authorize',
    tokenURL: 'https://osu.ppy.sh/oauth/token',
    passReqToCallback: true,
    scope: ['public', 'identify']
};

module.exports.strategy = (processLogin, MainDB) => {
    return (req, accessToken, refreshToken, profile, done) => {
        request.get({
            url: 'https://osu.ppy.sh/api/v2/me/osu',
            headers: {
                Authorization: 'Bearer ' + accessToken,
                Accept: 'application/json'
            },
            json: true,
            timeout: 10000
        }, (error, response, osuProfile) => {
            if (error) return done(error);
            if (!response || response.statusCode < 200 || response.statusCode >= 300) {
                const statusError = new Error('osu! 사용자 정보 요청 실패');
                statusError.statusCode = response && response.statusCode;
                return done(statusError);
            }
            if (!osuProfile || (typeof osuProfile.id !== 'number' && typeof osuProfile.id !== 'string')) {
                return done(new Error('osu! 사용자 정보에 id가 없습니다.'));
            }

            const id = String(osuProfile.id);
            const name = String(osuProfile.username || osuProfile.name || ('osu-' + id)).trim();
            if (!name) return done(new Error('osu! 사용자 이름이 비어 있습니다.'));

            const user = {
                authType: 'osu',
                id: 'osu-' + id,
                name,
                title: name,
                image: typeof osuProfile.avatar_url === 'string' ? osuProfile.avatar_url : '',
                exordial: ''
            };
            processLogin(req, accessToken, MainDB, user, done);
        });
    };
};
