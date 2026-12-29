'use strict';
// Persistent requests. Existing users.friends JSON remains the source of friend lists.
const LIMIT=100;
function validId(id){return typeof id==='string' && id.length>0 && id.length<=160 && !/^guest(?:__|:)/.test(id);}
function validAccount(client){return client&&!client.guest&&validId(client.id)&&!(client.profile&&(client.profile.guest||client.profile.federationGuest));}
function friends(value){
    if(typeof value==='string')try{value=JSON.parse(value);}catch(err){value=null;}
    return Object.assign(Object.create(null),value&&typeof value==='object'&&!Array.isArray(value)?value:{});
}
function own(object,key){return Object.prototype.hasOwnProperty.call(object,key);}
function name(row){return row.nickname || row._id;}
const STATE_QUERY=
"SELECT u.friends, "+
"COALESCE((SELECT json_agg(json_build_object('id',f._id,'name',f.nickname,'server',f.server)) "+
"FROM users f JOIN jsonb_object_keys(CASE WHEN jsonb_typeof(u.friends::jsonb)='object' THEN u.friends::jsonb ELSE '{}'::jsonb END) k(id) ON f._id=k.id),'[]'::json) AS friend_meta, "+
"COALESCE((SELECT json_agg(json_build_object('id',other._id,'name',other.nickname,'incoming',r.recipient=u._id,'createdAt',r.created_at) ORDER BY r.created_at DESC) "+
"FROM p114_friend_requests r JOIN users other ON other._id=CASE WHEN r.recipient=u._id THEN r.sender ELSE r.recipient END WHERE r.recipient=u._id OR r.sender=u._id),'[]'::json) AS requests "+
"FROM users u WHERE u._id=$1";
class FriendService{
    constructor(pool, users, serverId, log){
        this.pool=pool;this.users=users;this.serverId=String(serverId);this.log=log;
        // CREATE is additive and preserves existing account data.
        this.ready=this.pool.query("CREATE TABLE IF NOT EXISTS p114_friend_requests (sender text NOT NULL, recipient text NOT NULL, created_at bigint NOT NULL, PRIMARY KEY(sender,recipient), CHECK(sender<>recipient))")
            .then(()=>this.pool.query('CREATE INDEX IF NOT EXISTS p114_friend_requests_recipient_idx ON p114_friend_requests(recipient)'));
        this.ready.catch(err=>this.log.warn('[Friends] setup failed: '+err.message));
    }
    notice(client,value){if(client)client.send('friendNotice',{value});}
    async transaction(work){
        await this.ready;
        const connection=await this.pool.connect();
        var releaseError=null;
        try{
            await connection.query('BEGIN');
            const result=await work(connection);
            await connection.query('COMMIT');
            return result;
        }catch(err){
            try{await connection.query('ROLLBACK');}catch(rollbackError){releaseError=rollbackError;this.log.warn('[Friends] rollback failed: '+rollbackError.message);}
            throw err;
        }finally{connection.release(releaseError);}
    }
    async lockPair(connection,a,b){
        const result=await connection.query("SELECT _id,nickname,friends FROM users WHERE _id=ANY($1::text[]) ORDER BY _id FOR UPDATE",[[a,b]]);
        return [result.rows.find(r=>r._id===a),result.rows.find(r=>r._id===b)];
    }
    async state(client){
        if(!validAccount(client))return;
        await this.ready;
        const result=await this.pool.query(STATE_QUERY,[client.id]);
        if(this.users[client.id]!==client)return;
        const row=result.rows[0];
        if(!row)return;
        client.friends=friends(row.friends);
        const meta=(row.friend_meta||[]).map(friend=>{
            const local=this.users[friend.id],server=String(friend.server==null?'':friend.server);
            const online=!!local || (!!server && server!==this.serverId);
            return {id:friend.id,name:local&&local.profile?(local.profile.title||local.profile.name):(friend.name||client.friends[friend.id]||friend.id),
                online:online,server:local?this.serverId:(online?server:''),place:local?Number(local.place||0):null};
        });
        client.send('friendState',{friends:client.friends,meta,requests:row.requests||[]});
    }
    async refresh(client){
        try{await this.state(client);}catch(err){this.log.warn('[Friends] list failed: '+err.message);this.notice(client,'친구 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');}
    }
    async refreshPair(a,b){
        const clients=[this.users[a],this.users[b]].filter(validAccount);
        await Promise.all(clients.map(c=>this.refresh(c)));
    }
    async resolve(target){
        if(typeof target!=='string'||!target.trim()||target.length>160)return null;
        target=target.trim();
        const exact=await this.pool.query('SELECT _id FROM users WHERE _id=$1',[target]);
        if(exact.rows.length)return validId(exact.rows[0]._id)?exact.rows[0]._id:null;
        const nick=await this.pool.query('SELECT _id FROM users WHERE nickname=$1 LIMIT 2',[target]);
        if(nick.rows.length!==1)return null;
        return validId(nick.rows[0]._id)?nick.rows[0]._id:null;
    }
    async request(client,target){
        await this.ready;
        const id=await this.resolve(target);
        if(!id || id===client.id)return this.notice(client,'유효한 친구 닉네임 또는 ID를 입력해 주세요. 같은 닉네임이 있으면 ID로 추가하세요.');
        const result=await this.transaction(async connection=>{
            const [a,b]=await this.lockPair(connection,client.id,id);
            if(!a||!b)return '유저를 찾을 수 없습니다.';
            const af=friends(a.friends),bf=friends(b.friends);
            if(own(af,id)||own(bf,client.id))return '이미 친구로 등록된 유저입니다.';
            if(Object.keys(af).length>=LIMIT||Object.keys(bf).length>=LIMIT)return '친구 목록의 최대 인원은 100명입니다.';
            const reversed=await connection.query('SELECT 1 FROM p114_friend_requests WHERE sender=$1 AND recipient=$2',[id,client.id]);
            if(reversed.rows.length)return '상대가 이미 친구 요청을 보냈습니다. 받은 요청에서 확인해 주세요.';
            const pending=await connection.query('SELECT (SELECT count(*) FROM p114_friend_requests WHERE sender=$1) AS sent,(SELECT count(*) FROM p114_friend_requests WHERE recipient=$2) AS received',[client.id,id]);
            if(Number(pending.rows[0].sent)>=LIMIT||Number(pending.rows[0].received)>=LIMIT)return '대기 중인 친구 요청이 너무 많습니다.';
            const inserted=await connection.query('INSERT INTO p114_friend_requests(sender,recipient,created_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING sender',[client.id,id,Date.now()]);
            return inserted.rows.length?'친구 요청을 보냈습니다.':'이미 보낸 요청입니다.';
        });
        this.notice(client,result);
        await this.refreshPair(client.id,id);
    }
    async respond(client,sender,accepted){
        if(!validId(sender)||sender===client.id||typeof accepted!=='boolean')return;
        const result=await this.transaction(async connection=>{
            const [a,b]=await this.lockPair(connection,client.id,sender);
            const request=await connection.query('SELECT 1 FROM p114_friend_requests WHERE sender=$1 AND recipient=$2 FOR UPDATE',[sender,client.id]);
            if(!request.rows.length)return '이미 처리된 요청입니다.';
            if(accepted){
                if(!a||!b)return '유저 정보를 불러오지 못했습니다.';
                const af=friends(a.friends),bf=friends(b.friends);
                if((!own(af,sender)&&Object.keys(af).length>=LIMIT)||(!own(bf,client.id)&&Object.keys(bf).length>=LIMIT))return '친구 목록의 최대 인원은 100명입니다.';
                if(!own(af,sender))af[sender]=name(b);
                if(!own(bf,client.id))bf[client.id]=name(a);
                await connection.query('UPDATE users SET friends=$1::json WHERE _id=$2',[JSON.stringify(af),client.id]);
                await connection.query('UPDATE users SET friends=$1::json WHERE _id=$2',[JSON.stringify(bf),sender]);
                await connection.query('DELETE FROM p114_friend_requests WHERE (sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)',[sender,client.id]);
                return '친구 요청을 수락했습니다.';
            }
            await connection.query('DELETE FROM p114_friend_requests WHERE sender=$1 AND recipient=$2',[sender,client.id]);
            return '친구 요청을 거절했습니다.';
        });
        this.notice(client,result);
        if(accepted&&result==='친구 요청을 수락했습니다.')this.notice(this.users[sender],'친구 요청이 수락되었습니다.');
        await this.refreshPair(client.id,sender);
    }
    async cancel(client,recipient){
        if(!validId(recipient))return;
        await this.ready;
        const result=await this.pool.query('DELETE FROM p114_friend_requests WHERE sender=$1 AND recipient=$2',[client.id,recipient]);
        this.notice(client,result.rowCount?'친구 요청을 취소했습니다.':'이미 처리된 요청입니다.');
        await this.refreshPair(client.id,recipient);
    }
    async remove(client,target){
        if(!validId(target)||target===client.id)return;
        await this.transaction(async connection=>{
            const [a,b]=await this.lockPair(connection,client.id,target);
            for(const [row,other] of [[a,target],[b,client.id]]){
                if(!row)continue;
                const list=friends(row.friends);
                delete list[other];
                await connection.query('UPDATE users SET friends=$1::json WHERE _id=$2',[JSON.stringify(list),row._id]);
            }
            await connection.query('DELETE FROM p114_friend_requests WHERE (sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)',[client.id,target]);
        });
        this.notice(client,'친구를 삭제했습니다.');
        await this.refreshPair(client.id,target);
    }
    async edit(client,target,memo){
        if(!validId(target)||typeof memo!=='string')return;
        await this.transaction(async connection=>{
            const result=await connection.query('SELECT _id,friends FROM users WHERE _id=$1 FOR UPDATE',[client.id]);
            if(!result.rows.length)return;
            const list=friends(result.rows[0].friends);
            if(!own(list,target))return;
            list[target]=Array.from(memo).slice(0,50).join('');
            await connection.query('UPDATE users SET friends=$1::json WHERE _id=$2',[JSON.stringify(list),client.id]);
        });
        await this.refresh(client);
    }
    async handle(client,msg){
        if(!validAccount(client))return;
        try{
            switch(msg.type){
                case 'friendList':return await this.state(client);
                case 'friendAdd':return await this.request(client,msg.target);
                case 'friendAddRes':return await this.respond(client,msg.from,msg.res);
                case 'friendCancel':return await this.cancel(client,msg.id);
                case 'friendDenyAll':
                    await this.ready;
                    await this.pool.query('DELETE FROM p114_friend_requests WHERE recipient=$1',[client.id]);
                    return await this.refresh(client);
                case 'friendRemove':return await this.remove(client,msg.id);
                case 'friendEdit':return await this.edit(client,msg.id,msg.memo);
            }
        }catch(err){this.log.warn('[Friends] request failed: '+err.message);this.notice(client,'친구 요청 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.');}
    }
}
module.exports=FriendService;
