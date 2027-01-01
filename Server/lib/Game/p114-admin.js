'use strict';
const Store = require('../sub/p114-private');
function answer(client, value){client.send('adminResult',{value});}
function close(client, value){client.send('moderationDenied',{value});client.socket.close(1008);}
function allowed(client){
    const reason=Store.restriction(client);
    if(reason === Store.loginNotice){
        client.send('error',{code:449, message:reason});
        client.socket.close(1008);
        return false;
    }
    if(reason){close(client,reason);return false;}
    return true;
}
function chat(client,text){
    if(Store.muted(client)){client.send('chat',{notice:true,code:443});return false;}
    if(Array.from(text).length>50){answer(client,'채팅은 최대 50자까지 보낼 수 있습니다.');return false;}
    return true;
}
function canBypass(client){
    return client.admin === true && !client.guest && client.chatBypass === true;
}
function displayName(user) {
    const profile = user && user.profile || {};
    const name = String(user && user.nickname || profile.nickname || profile.title || profile.name || '').trim();
    if (!name || name === 'anonymous' || name === '닉네임 없음' || name === user.id ||
        name === profile.id || Store.ip(name) || name.startsWith('guest__')) return '비공개';
    return name.slice(0, 64);
}
function execute(client,value,users,publish,accounts,announce){
    if(!client.admin || client.guest || typeof value!=='string')return;
    const match=/^\/(관리자|임시밴|검열우회|공지|뮤트해제|뮤트|강제\s*참여|밴해제|밴|ip밴해제|ip밴|ip차단해제|ip차단)(?:\s+(.*))?$/i.exec(value.trim());
    if(!match)return answer(client,'관리자 명령어를 확인하세요.');
    const command=match[1].toLowerCase().replace(/\s/g,''),arg=(match[2]||'').trim();
    if(command==='검열우회'){
        client.chatBypass = !canBypass(client);
        client.send('chatBypass',{enabled:client.chatBypass});
        return answer(client,'내 채팅 및 귓속말 검열 우회 '+(client.chatBypass?'켜짐':'꺼짐'));
    }
    if(command==='관리자'){
        return answer(client, [
            '관리자 명령어',
            '/검열우회 · 내 채팅 및 귓속말 검열 우회 전환',
            '/공지 내용 · 전체 공지',
            '/뮤트 유저ID [사유] · /뮤트해제 유저ID [사유]',
            '/강제 참여 · 만석인 방 입장 허용 전환',
            '/임시밴 유저ID 또는 닉네임 시간 [사유] · 예시 /임시밴 유저 1m (s 초, m 분, h 시간)',
            '/밴 유저ID [사유] · /밴해제 유저ID [사유]',
            '/IP밴 IP 또는 유저ID [사유] · /IP밴해제 IP 또는 유저ID [사유]',
            '/IP차단 IP 또는 유저ID [사유] · /IP차단해제 IP 또는 유저ID [사유] (로그인 필수 전환)'
        ].join('\n'));
    }
    if(command==='공지'){
        if(!arg || Array.from(arg).length>500)return answer(client,'/공지 내용 (최대 500자)');
        // The legacy yell renderer accepts markup; escape it before publishing.
        publish('yell',{community:true,value:arg.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])});
        if(announce) announce(arg).catch(()=>answer(client,'공지 알림 저장에 실패했습니다.'));
        return;
    }
    if(command==='강제참여'){
        client.forceJoin=!client.forceJoin;client.send('forceJoin',{enabled:client.forceJoin});
        return answer(client,'강제 참여 '+(client.forceJoin?'켜짐':'꺼짐'));
    }
    let subject = arg, duration = 0, reason = '';
    if(command !== '임시밴'){
        const names = Object.values(users).map(displayName).filter(name => name !== '비공개');
        const match = names.filter(name => arg === name || arg.startsWith(name+' ')).sort((a,b)=>b.length-a.length)[0];
        const first = arg.split(/\s+/)[0];
        subject = Object.hasOwn(users,first) || Store.ip(first) ? first : match || first;
        reason = arg.slice(subject.length).trim();
    }
    if(command === '임시밴'){
        const parts = /^(.+?)\s+([1-9]\d*)([smh])(?:\s+(.+))?$/i.exec(arg);
        if(!parts) return answer(client,'/임시밴 유저 시간 (예시 1s, 1m, 1h)');
        subject = parts[1].trim();
        reason = (parts[4] || "").trim();
        duration = Number(parts[2]) * {s:1000,m:60000,h:3600000}[parts[3].toLowerCase()];
        if(!Number.isSafeInteger(duration) || Date.now() + duration > 8640000000000000)
            return answer(client,'시간 범위를 확인하세요.');
    }
    if(Array.from(reason).length > 200) return answer(client,'사유는 최대 200자입니다.');
    if(reason && ((Object.hasOwn(users,subject) && reason.includes(subject)) || /\b(?:\d{1,3}\.){3}\d{1,3}\b|[a-f0-9]*:[a-f0-9]*:|[0-9]{12,}/i.test(reason)))
        return answer(client,'공개 사유에서 계정 ID와 IP 주소를 빼 주세요.');
    if(!subject || subject.length > 160) return answer(client,'유저 ID 또는 IP 주소를 입력하세요.');
    let target = Object.hasOwn(users, subject) ? users[subject] : null;
    if(!target && !Store.ip(subject)){
        const matches = Object.values(users).filter(u => displayName(u) !== '비공개' && displayName(u) === subject);
        if(matches.length > 1) return answer(client,'같은 이름의 유저가 있습니다. 유저 ID를 입력하세요.');
        if(matches.length) target = matches[0];
    }
    const id = target ? target.id : subject;
    const isIP = command.startsWith('ip'), release = command.endsWith('해제');
    const operator = displayName(client);
    if(reason && (reason.includes(id) || (target && target.remoteAddress && reason.includes(target.remoteAddress))))
        return answer(client,'공개 사유에서 계정 ID와 IP 주소를 빼 주세요.');
    if(isIP){
        const ip = Store.ip(subject) || (target && target.remoteAddress);
        if(!ip) return answer(client,'접속 중인 유저 ID 또는 IP 주소가 필요합니다.');
        if(!release && ip === client.remoteAddress) return answer(client,'자신의 접속 IP는 차단할 수 없습니다.');
        const changed = command.startsWith('ip밴')
            ? Store.setBan('ips',ip,release,0,displayName(target),operator,reason)
            : Store.setLoginOnly(ip,release,displayName(target),operator,reason);
        if(!changed) return answer(client,release ? '해제할 제한이 없습니다.' : '이미 적용된 제한입니다.');
        for(const u of Object.values(users)) if(u.remoteAddress === ip) allowed(u);
    } else {
        if(id === client.id && !release) return answer(client,'자신에게 차단을 적용할 수 없습니다.');
        if(!target && /\s/.test(id)) return answer(client,'접속 중인 닉네임 또는 유저 ID를 입력하세요.');
        {
            const isMute = command.startsWith('뮤트');
            const apply = function(account){
                if(isMute){
                    if(!account && !release) return answer(client,'유저를 찾을 수 없습니다.');
                    const changed = Store.setMute(id,release,displayName(account),operator,reason);
                    if(!changed) return answer(client,release ? '뮤트 상태가 아닙니다.' : '이미 뮤트 상태입니다.');
                    return answer(client,release ? '뮤트를 해제했습니다.' : '뮤트를 적용했습니다.');
                }

                if(!account && duration) return answer(client,'유저를 찾을 수 없습니다.');
                if(!Store.setBan('users',id,release,duration,displayName(account),operator,reason))
                    return answer(client,'해제할 차단이 없습니다.');
                if(users[id]) allowed(users[id]);
                answer(client,release ? '차단을 해제했습니다.' : duration ? '임시밴을 적용했습니다.' : '영구밴을 적용했습니다.');
            };
            if(!target && accounts && !release){
                return accounts.findOne(['_id',id]).limit(['nickname',true]).on(
                    row => apply(row && {id:id,nickname:row.nickname}), null,
                    () => answer(client,'계정 조회에 실패했습니다.'));
            }
            return apply(target);
        }
    }
    answer(client,'설정이 저장되었습니다.');
}
module.exports={allowed,chat,execute,canBypass};
