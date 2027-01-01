'use strict';

// Only the authenticated game connection determines whose posts can be read.
module.exports = function createCommunity(DB, users, log) {
    const ensureSchema = require('../Web/routes/p115-board').ensureSchema;
    const query = (sql, args) => DB.boardQuery(sql, args);
    ensureSchema().catch(() => log.warn('[Community] schema unavailable'));

    async function list(client) {
        await ensureSchema();
        const account = client.guest ? null : client.id;
        const seen = client.guest ? (client.communitySeen || {}) :
            Object.fromEntries((await query(
                'SELECT kind, seen_id FROM p115_community_seen WHERE user_id=$1', [account]
            )).rows.map(row => [row.kind, Number(row.seen_id)]));
        const result = await query(
            'SELECT id, body, created_at FROM p115_community_announcements ORDER BY id DESC LIMIT 100', []);
        const items = result.rows.map(row => ({
            kind:'notice', id:Number(row.id), text:row.body, at:row.created_at
        }));
        if(account){
            const comments = await query(
                'SELECT c.id, c.post_id, c.author_name, p.title, c.created_at ' +
                'FROM p115_board_comments c JOIN p115_board_posts p ON p.id=c.post_id ' +
                'WHERE p.author_id=$1 AND c.author_id<>$1 AND c.id>(SELECT first_id FROM p115_community_start WHERE marker=1) ' +
                'ORDER BY c.id DESC LIMIT 100', [account]);
            for(const row of comments.rows){
                items.push({kind:'comment', id:Number(row.id), postId:Number(row.post_id),
                    text:row.title, author:row.author_name, at:row.created_at});
            }
        }
        if(users[client.id] !== client) return;
        items.sort((a,b) => new Date(b.at)-new Date(a.at) || b.id-a.id);
        const visible = items.slice(0,100);
        const latest = {};
        for(const item of visible){
            item.unread = item.id > (seen[item.kind] || 0);
            latest[item.kind] = Math.max(latest[item.kind] || 0,item.id);
        }
        latest.notice = Math.max(latest.notice || 0, (client.communityLatest || {}).notice || 0);
        client.communityLatest = latest;
        client.send('communityList',{items:visible});
    }

    async function read(client, ids) {
        if(!ids || !client.communityLatest) return;
        for(const kind of ['notice','comment']){
            const id = ids[kind];
            if(!Number.isSafeInteger(id) || id < 1 || id > (client.communityLatest[kind] || 0)) continue;
            if(client.guest){
                client.communitySeen = client.communitySeen || {};
                client.communitySeen[kind] = Math.max(client.communitySeen[kind] || 0,id);
            }else{
                await query('INSERT INTO p115_community_seen(user_id,kind,seen_id) VALUES($1,$2,$3) ' +
                    'ON CONFLICT(user_id,kind) DO UPDATE SET seen_id=excluded.seen_id ' +
                    'WHERE p115_community_seen.seen_id < excluded.seen_id RETURNING seen_id', [client.id,kind,id]);
            }
        }
    }

    function handle(client,msg) {
        if(client.communityPending && msg.type === 'communityList') return;
        const now = Date.now();
        if(msg.type === 'communityList' && now - (client.communityLast || 0) < 1000) return;
        client.communityLast = now;
        if(msg.type === 'communityList') client.communityPending = true;
        const task = msg.type === 'communityRead' ? read(client,msg.ids) : list(client);
        task.catch(()=>log.warn('[Community] notification request failed'))
            .finally(()=>{if(msg.type === 'communityList') client.communityPending=false;});
    }

    async function announce(text) {
        await ensureSchema();
        const result = await query('INSERT INTO p115_community_announcements(body) VALUES($1) RETURNING id,created_at',[text]);
        const row = result.rows[0];
        for(const client of Object.values(users)){
            if(!client.passRecaptcha) continue;
            const id = Number(row.id);
            client.communityLatest = Object.assign({},client.communityLatest,{notice:id});
            client.send('communityNotice',{kind:'notice',id,text,at:row.created_at,unread:true});
        }
    }
    return {handle, announce};
};
