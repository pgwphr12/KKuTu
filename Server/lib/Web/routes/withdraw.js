'use strict';

const crypto = require('crypto');
const lifetime = 5 * 60 * 1000;
const phrase = '확실합니다.';

function member(req) {
    const profile = req.session && req.session.profile;
    if (!profile || profile.guest || profile.federationGuest ||
        typeof profile.id !== 'string' || !profile.id || /^guest(?:__|:)/.test(profile.id)) return null;
    return profile.id;
}

const related = [
    ['p114_friend_requests', 'sender = $1 OR recipient = $1'],
    ['p115_board_comments', 'author_id = $1'],
    ['p115_board_posts', 'author_id = $1'],
    ['word_requests', 'author_id = $1'],
    ['kkutu_injeong', 'writer = $1'],
    ['kkutu_coupon_log', 'uid = $1']
];

async function erase(pool, redis, sid, id) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const session = await client.query(
            "SELECT 1 FROM session WHERE _id=$1 AND profile::jsonb->>'id'=$2 FOR UPDATE", [sid, id]);
        if (!session.rowCount) throw new Error('Session expired');
        await client.query('SELECT _id FROM users WHERE _id=$1 FOR UPDATE', [id]);
        for (const [table, condition] of related) {
            const result = await client.query('SELECT to_regclass($1) AS relation', [table]);
            if (result.rows[0].relation) await client.query('DELETE FROM ' + table + ' WHERE ' + condition, [id]);
        }
        await client.query("UPDATE users SET friends = friends::jsonb - $1::text WHERE friends::jsonb ? $1::text", [id]);
        await client.query("DELETE FROM session WHERE profile::jsonb->>'id'=$1", [id]);
        await client.query('DELETE FROM users WHERE _id=$1', [id]);
        if (redis) {
            await new Promise((resolve, reject) => {
                redis.zrem('KKuTu_Score', id, err => err ? reject(err) : resolve());
            });
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

exports.run = function(server, db) {
    const challenges = new Map();
    const active = new Set();
    setInterval(() => {
        for (const [sid, challenge] of challenges) {
            if (challenge.expires <= Date.now()) challenges.delete(sid);
        }
    }, lifetime).unref();

    function issue(req, res, step) {
        const token = crypto.randomBytes(32).toString('hex');
        challenges.set(req.session.id, {token, id: member(req), step, expires: Date.now() + lifetime});
        res.json({token});
    }

    server.post('/account/withdraw/:step', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const id = member(req);
        if (!id || !req.body || !req.is('application/json') || req.get('X-Account-Action') !== 'withdraw') {
            return res.sendStatus(403);
        }
        const sid = req.session.id;
        const step = req.params.step;
        if (active.has(id)) return res.sendStatus(409);
        if (step === 'start') return issue(req, res, 'confirm');
        const challenge = challenges.get(sid);
        if (!challenge || challenge.id !== id || challenge.step !== step ||
            challenge.expires <= Date.now() || challenge.token !== req.body.token) {
            return res.sendStatus(403);
        }
        challenges.delete(sid);
        if (step === 'confirm') return issue(req, res, 'finish');
        if (req.body.phrase !== phrase) return res.sendStatus(400);
        active.add(id);
        try {
            if (db.eraseLocalAccount) db.eraseLocalAccount(sid, id, related);
            else await erase(db.accountPool, db.scoreRedis, sid, id);
            for (const [key, value] of challenges) {
                if (value.id === id) challenges.delete(key);
            }
            let cleanupPending = false;
            try {
                if (db.removeAvatar) db.removeAvatar(id);
            } catch (err) {
                cleanupPending = true;
            }
            req.session.destroy(err => {
                res.clearCookie('connect.sid');
                res.json({deleted: true, cleanupPending: cleanupPending || !!err});
            });
        } catch (err) {
            res.sendStatus(503);
        } finally {
            active.delete(id);
        }
    });
};

exports.checkSession = function(db) {
    return function(req, res, next) {
        const id = member(req);
        if (!id) return next();
        db.session.findOne(['_id', req.session.id]).limit(['profile', true]).on(row => {
            if (row && row.profile && row.profile.id === id) return next();
            req.session.destroy(() => {
                res.clearCookie('connect.sid');
                if (req.method === 'GET') return res.redirect('/');
                res.sendStatus(401);
            });
        }, null, () => res.sendStatus(503));
    };
};
