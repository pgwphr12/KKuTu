'use strict';
const Store = require('../sub/p114-private');
function answer(client, value){client.send('adminResult',{value});}
function close(client, value){client.send('moderationDenied',{value});client.socket.close(1008);}
function allowed(client){
    const reason=Store.restriction(client);
    if(reason){close(client,reason);return false;}
    return true;
}
function chat(client,text){
    if(Store.muted(client)){client.send('chat',{notice:true,code:443});return false;}
    if(Array.from(text).length>50){answer(client,'채팅은 최대 50자까지 보낼 수 있습니다.');return false;}
    return true;
}
function execute(client,value,users,publish){
    if(!client.admin || client.guest || typeof value!=='string')return;
    const match=/^\/(공지|뮤트해제|뮤트|강제\s*참여|밴해제|밴|ip밴해제|ip밴|ip차단해제|ip차단)(?:\s+(.*))?$/i.exec(value.trim());
    if(!match)return answer(client,'관리자 명령어를 확인하세요.');
    const command=match[1].toLowerCase().replace(/\s/g,''),arg=(match[2]||'').trim();
    if(command==='공지'){
        if(!arg || Array.from(arg).length>500)return answer(client,'/공지 내용 (최대 500자)');
        // The legacy yell renderer accepts markup; escape it before publishing.
        publish('yell',{value:arg.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])});
        return;
    }
    if(command==='강제참여'){
        client.forceJoin=!client.forceJoin;client.send('forceJoin',{enabled:client.forceJoin});
        return answer(client,'강제 참여 '+(client.forceJoin?'켜짐':'꺼짐'));
    }
    if(!arg || arg.length>160 || /\s/.test(arg))return answer(client,'유저 ID 또는 IP 주소를 입력하세요.');
    const target=users[arg],isIP=command.startsWith('ip'),release=command.endsWith('해제');
    if(isIP){
        const ip=Store.ip(arg)||(target&&target.remoteAddress);
        if(!ip)return answer(client,'접속 중인 유저 ID 또는 IP 주소가 필요합니다.');
        if(!release&&ip===client.remoteAddress)return answer(client,'자신의 접속 IP는 차단할 수 없습니다.');
        const record=Store.read('ips',ip);
        record[command.startsWith('ip밴')?'banned':'loginOnly']=!release;
        Store.save('ips',ip,record);
        for(const id in users){const u=users[id];if(u.remoteAddress===ip)allowed(u);}
    }else{
        if(arg===client.id&&!release)return answer(client,'자신에게 차단을 적용할 수 없습니다.');
        // Explicit IDs may be offline; account records are keyed to the exact ID.
        const record=Store.read('users',arg);
        record[command.startsWith('뮤트')?'muted':'banned']=!release;
        Store.save('users',arg,record);
        if(target)allowed(target);
    }
    answer(client,'설정이 저장되었습니다.');
}
module.exports={allowed,chat,execute};
