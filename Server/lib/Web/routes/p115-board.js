'use strict';
const crypto = require('crypto');
const DB = require('../db');
const SessionGuard = require('../../sub/p114-session');
const Store = require('../../sub/p114-private');
const GLOBAL = require('../../sub/global.json');
const JLog = require('../../sub/jjlog');

const PAGE_SIZE = 20;
const recentWrites = new Map();
let schemaReady;
const SCHEMA = `
    SELECT pg_advisory_xact_lock(11522001);
    CREATE TABLE IF NOT EXISTS p115_board_posts (
        id bigserial PRIMARY KEY,
        category text NOT NULL CHECK (category IN ('free','inquiry')),
        author_id text NOT NULL,
        author_name text NOT NULL,
        title text NOT NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS p115_board_comments (
        id bigserial PRIMARY KEY,
        post_id bigint NOT NULL REFERENCES p115_board_posts(id) ON DELETE CASCADE,
        author_id text NOT NULL,
        author_name text NOT NULL,
        is_admin boolean NOT NULL DEFAULT false,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS p115_board_posts_category_idx
        ON p115_board_posts(category, id DESC);
    CREATE INDEX IF NOT EXISTS p115_board_posts_author_idx
        ON p115_board_posts(author_id, id DESC);
    CREATE INDEX IF NOT EXISTS p115_board_comments_post_idx
        ON p115_board_comments(post_id, id);
    CREATE TABLE IF NOT EXISTS p115_community_announcements(
        id bigserial PRIMARY KEY, body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS p115_community_seen(
        user_id text NOT NULL, kind text NOT NULL, seen_id bigint NOT NULL,
        PRIMARY KEY(user_id,kind)
    );
    CREATE TABLE IF NOT EXISTS p115_community_start(
        marker integer PRIMARY KEY, first_id bigint NOT NULL
    );
    INSERT INTO p115_community_start(marker,first_id)
        SELECT 1,COALESCE(MAX(id),0) FROM p115_board_comments WHERE 1=1
        ON CONFLICT(marker) DO NOTHING;
`;

function query(sql, params) {
    if (!DB.boardQuery) return Promise.reject(new Error('Board database is unavailable'));
    return DB.boardQuery(sql, params);
}
function ensureSchema() {
    if (!schemaReady) {
        schemaReady = query(SCHEMA).catch(err => {
            schemaReady = null;
            throw err;
        });
    }
    return schemaReady;
}
class BoardError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
function deny(status, message) {
    throw new BoardError(status, message);
}
function readSession(req) {
    return new Promise((resolve, reject) => {
        SessionGuard.lookup(DB, req.session.id, resolve, reject);
    });
}
function readUser(id) {
    return new Promise((resolve, reject) => {
        DB.users.findOne(['_id', id]).on(resolve, null, reject);
    });
}
async function actor(req) {
    const stored = await readSession(req);
    const expressProfile = SessionGuard.profileOf({profile: req.session.profile});
    const profile = SessionGuard.authenticated(stored) ? stored : expressProfile;
    if (!SessionGuard.authenticated(profile)) return null;

    const account = await readUser(profile.id);
    const state = Store.restriction({id: profile.id, guest: false, remoteAddress: Store.address(req)});
    const blocked = account && account.black && (!account.blockedUntil || Number(account.blockedUntil) > Date.now());
    const muted = Store.muted({id: profile.id, noChat: false});
    const name = String(account && account.nickname || profile.nickname || profile.title || profile.name || '사용자')
        .replace(/[\x00-\x1f\x7f]/g, '').slice(0, 60);
    return {
        id: profile.id,
        name: name || '사용자',
        admin: Array.isArray(GLOBAL.ADMIN) && GLOBAL.ADMIN.includes(profile.id),
        canWrite: !state && !blocked && !muted
    };
}
function text(value, max, label, singleLine) {
    if (typeof value !== 'string') deny(400, label + '을 입력해 주세요.');
    value = value.replace(/\r\n?/g, '\n').trim();
    if (!value || Array.from(value).length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) ||
        (singleLine && /[\n\t]/.test(value))) {
        deny(400, label + ' 형식이나 길이가 올바르지 않습니다. (최대 ' + max + '자)');
    }
    return value;
}
function category(value) {
    return value === 'inquiry' ? 'inquiry' : 'free';
}
function requestedCategory(value) {
    if (value !== 'free' && value !== 'inquiry') deny(400, '게시판 종류를 확인해 주세요.');
    return value;
}
function identifier(value) {
    if (typeof value !== 'string' || !/^[1-9][0-9]{0,14}$/.test(value)) deny(404, '글을 찾을 수 없습니다.');
    return value;
}
function requireLogin(ctx) {
    if (!ctx.user) deny(403, '로그인 후 이용할 수 있습니다.');
}
function requireWrite(ctx) {
    requireLogin(ctx);
    if (!ctx.user.canWrite) deny(403, '게시판 쓰기 권한이 제한되었습니다.');
}
function csrf(req) {
    const supplied = req.body && req.body.csrf;
    const expected = req.session.boardCsrf;
    if (typeof supplied !== 'string' || typeof expected !== 'string' ||
        !(/^[a-f0-9]{48}$/).test(supplied) || supplied.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
        deny(403, '요청이 만료되었습니다. 게시판을 다시 열어 주세요.');
    }
    const origin = req.get('origin');
    if (req.get('sec-fetch-site') === 'cross-site') deny(403, '잘못된 요청입니다.');
    if (origin) {
        let host;
        try { host = new URL(origin).host; } catch (err) { deny(403, '잘못된 요청입니다.'); }
        if (host !== req.get('host')) deny(403, '잘못된 요청입니다.');
    }
}
function throttle(user) {
    const now = Date.now();
    if ((recentWrites.get(user.id) || 0) + 3000 > now) deny(429, '잠시 후 다시 작성해 주세요.');
    recentWrites.set(user.id, now);
    if (recentWrites.size > 2000) {
        for (const [id, time] of recentWrites) if (now - time > 60000) recentWrites.delete(id);
    }
}
const formatDate = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
});
function publicPost(row) {
    return Object.assign({}, row, {date: formatDate.format(new Date(row.created_at))});
}
function render(res, ctx, values, status) {
    res.status(status || 200).render('p115-board', Object.assign({
        user: ctx && ctx.user || null, csrf: ctx && ctx.csrf || '',
        active: 'free', screen: 'error', title: '게시판'
    }, values));
}
function access(ctx) {
    return [ctx.user ? ctx.user.id : '', !!(ctx.user && ctx.user.admin)];
}
function handler(fn) {
    return async function(req, res) {
        res.set('Cache-Control', 'private, no-store');
        let ctx;
        try {
            await ensureSchema();
            ctx = {user: await actor(req)};
            if (req.method === 'POST') csrf(req);
            else if (!req.session.boardCsrf) req.session.boardCsrf = crypto.randomBytes(24).toString('hex');
            ctx.csrf = req.session.boardCsrf;
            await fn(req, res, ctx);
        } catch (err) {
            if (err instanceof BoardError) return render(res, ctx, {screen:'error', message:err.message}, err.status);
            JLog.warn('Board request failed: ' + (err.code || err.name || 'error'));
            return render(res, ctx, {screen:'error',message:'게시판에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'}, 503);
        }
    };
}
const visibility = "(p.category = 'free' OR p.author_id = $2 OR $3::boolean)";
const summary = `p.id, p.category, p.title, p.author_name, p.created_at,
    (SELECT count(*)::integer FROM p115_board_comments c WHERE c.post_id=p.id) AS comments,
    EXISTS(SELECT 1 FROM p115_board_comments c WHERE c.post_id=p.id AND c.is_admin) AS answered`;

exports.ensureSchema = ensureSchema;
exports.actor = actor;
exports.run = function(app) {
    app.get('/board', handler(async (req, res, ctx) => {
        const active = category(req.query.category);
        const page = /^\d{1,4}$/.test(String(req.query.page || '')) ? Math.max(1, Math.min(1000, Number(req.query.page))) : 1;
        if (active === 'inquiry' && !ctx.user) {
            return render(res, ctx, {screen:'list',active,posts:[],page:1,more:false});
        }
        const result = await query(`SELECT ${summary} FROM p115_board_posts p
            WHERE p.category=$1 AND ${visibility}
            ORDER BY p.id DESC LIMIT $4 OFFSET $5`, [active, ...access(ctx), PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]);
        render(res, ctx, {screen:'list',active,posts:result.rows.slice(0,PAGE_SIZE).map(publicPost),page,more:result.rows.length>PAGE_SIZE});
    }));
    app.get('/board/write', handler(async (req, res, ctx) => {
        requireWrite(ctx);
        render(res, ctx, {screen:'write',active:category(req.query.category)});
    }));
    app.post('/board/posts', handler(async (req, res, ctx) => {
        requireWrite(ctx);
        const type = requestedCategory(req.body.category);
        const title = text(req.body.title, 80, '제목', true);
        const body = text(req.body.body, 4000, '내용');
        throttle(ctx.user);
        const result = await query('INSERT INTO p115_board_posts(category,author_id,author_name,title,body) VALUES($1,$2,$3,$4,$5) RETURNING id',
            [type,ctx.user.id,ctx.user.name,title,body]);
        res.redirect(303,'/board/' + result.rows[0].id);
    }));
    app.get('/board/:id', handler(async (req, res, ctx) => {
        const id = identifier(req.params.id);
        const result = await query(`SELECT ${summary},p.author_id,p.body FROM p115_board_posts p
            WHERE p.id=$1 AND ${visibility}`, [id,...access(ctx)]);
        if (!result.rows.length) deny(404,'글을 찾을 수 없습니다.');
        const post=publicPost(result.rows[0]);
        const comments=await query('SELECT id,author_id,author_name,is_admin,body,created_at FROM p115_board_comments WHERE post_id=$1 ORDER BY id', [id]);
        render(res,ctx,{screen:'post',active:post.category,post,replies:comments.rows.map(publicPost)});
    }));
    app.post('/board/:id/comments', handler(async (req,res,ctx) => {
        requireWrite(ctx);
        const id=identifier(req.params.id);
        const body=text(req.body.body,1000,'댓글');
        throttle(ctx.user);
        const result=await query(`INSERT INTO p115_board_comments(post_id,author_id,author_name,is_admin,body)
            SELECT p.id,$2,$4,$3,$5 FROM p115_board_posts p WHERE p.id=$1 AND ${visibility}
            RETURNING id`, [id,ctx.user.id,ctx.user.admin,ctx.user.name,body]);
        if (!result.rowCount) deny(404,'글을 찾을 수 없습니다.');
        res.redirect(303,'/board/' + id);
    }));
    app.post('/board/:id/delete', handler(async (req,res,ctx) => {
        requireLogin(ctx);
        const id=identifier(req.params.id);
        const result=await query('DELETE FROM p115_board_posts WHERE id=$1 AND (author_id=$2 OR $3::boolean) RETURNING category',[id,...access(ctx)]);
        if(!result.rowCount) deny(404,'글을 찾을 수 없습니다.');
        res.redirect(303,'/board?category=' + result.rows[0].category);
    }));
    app.post('/board/:id/comments/:commentId/delete', handler(async (req,res,ctx) => {
        requireLogin(ctx);
        const id=identifier(req.params.id), commentId=identifier(req.params.commentId);
        const result=await query(`DELETE FROM p115_board_comments c USING p115_board_posts p
            WHERE c.id=$4 AND c.post_id=p.id AND p.id=$1 AND ${visibility}
            AND (c.author_id=$2 OR $3::boolean) RETURNING c.id`, [id,...access(ctx),commentId]);
        if(!result.rowCount) deny(404,'댓글을 찾을 수 없습니다.');
        res.redirect(303,'/board/' + id);
    }));
};
