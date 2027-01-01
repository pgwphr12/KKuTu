'use strict';
// P1.1.4: durable moderation and approved avatars, outside the public web root.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const zlib = require('zlib');
const root = path.resolve(__dirname, '../data/p114-private');
function key(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function file(group, id) { return path.join(root, group, key(id) + '.json'); }
function read(group, id) {
    try { return JSON.parse(fs.readFileSync(file(group,id), 'utf8')); }
    catch (err) { if (err.code === 'ENOENT') return {}; throw err; }
}
function save(group, id, value) {
    const target = file(group,id);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    const temp = target + '.' + process.pid + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
    try { fs.writeFileSync(temp, JSON.stringify(value), {mode:0o600,flag:'wx'}); fs.renameSync(temp,target); }
    finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
function ip(value) {
    let raw = String(value || '').trim().toLowerCase();
    if (raw.startsWith('::ffff:') && net.isIP(raw.slice(7)) === 4) raw = raw.slice(7);
    if (net.isIP(raw) === 6) return new URL('http://[' + raw + ']/').hostname.slice(1,-1);
    return net.isIP(raw) === 4 ? raw : '';
}
function address(info) {
    return ip((info.socket || info.connection || {}).remoteAddress);
}
function recordPunishment(record, type, release, name, operator, reason, until, now) {
    const history = Array.isArray(record.banHistory) ? record.banHistory : [];
    const category = value => value === '뮤트' || value === 'IP차단' ? value : '밴';
    const last = history.findLast(entry => !entry.action && category(entry.type) === category(type));
    const active = last && !last.endedAt && (!last.until || last.until > now);
    if (active) {
        last.endedAt = now;
        last.result = release ? '해제' : '변경';
    }
    if (release) {
        history.push({
            name: name === '비공개' && active ? last.name : name,
            operator, reason:reason || '사유 없음', at:now, until:0,
            type:(active ? last.type : type) + ' 해제', action:'release'
        });
    } else {
        history.push({name, operator, reason:reason || '사유 없음', at:now, until, type});
    }
    record.banHistory = history;
}
function setBan(group, id, release, duration, name, operator, reason) {
    const record = read(group, id);
    const now = Date.now();
    if (release && !record.banned && !(record.bannedUntil > now)) return false;
    const type = group === 'ips' ? 'IP 밴' : duration || (release && record.bannedUntil > now) ? '임시밴' : '영구밴';
    record.banned = !release && !duration;
    record.bannedUntil = !release && duration ? now + duration : 0;
    recordPunishment(record, type, release, name, operator, reason, record.bannedUntil, now);
    save(group,id,record);
    return true;
}
function setMute(id, release, name, operator, reason) {
    const record = read('users', id);
    if (Boolean(record.muted) === !release) return false;
    record.muted = !release;
    recordPunishment(record, '뮤트', release, name, operator, reason, 0, Date.now());
    save('users',id,record);
    return true;
}
function setLoginOnly(ip, release, name, operator, reason) {
    const record = read('ips',ip);
    if (Boolean(record.loginOnly) === !release) return false;
    record.loginOnly = !release;
    recordPunishment(record, 'IP차단', release, name, operator, reason, 0, Date.now());
    save('ips',ip,record);
    return true;
}
function listPunishments(now = Date.now()) {
    const items = [];
    for (const group of ['users','ips']) {
        const dir = path.join(root,group);
        if (!fs.existsSync(dir)) continue;
        for (const fileName of fs.readdirSync(dir)) {
            if (!/^[a-f0-9]{64}\.json$/.test(fileName)) continue;
            const record = JSON.parse(fs.readFileSync(path.join(dir,fileName),'utf8'));
            if (!Array.isArray(record.banHistory)) continue;
            for (const entry of record.banHistory) {
                items.push({
                    name: entry.name, operator:entry.operator, type:entry.type,
                    reason:entry.reason || "사유 없음",
                    at:entry.at, until:entry.until, endedAt:entry.endedAt, action:entry.action,
                    status:entry.action === "release" ? "해제" : entry.endedAt ? entry.result : entry.until && entry.until <= now ? '만료' : '적용 중'
                });
            }
        }
    }
    return items.sort((a,b) => b.at - a.at);
}
const guestNetwork = require('./p114-guest-network');
const loginNotice = '[#449] 로그인하지 않은 상태에서는 해외 IP, 공개 프록시 또는 로그인이 필요한 IP로 접속할 수 없습니다.\n접속 위치를 확인할 수 없는 경우에도 로그인이 필요합니다.\n우측 상단의 로그인 버튼을 눌러 로그인해 주세요.';
function guestRestricted(ip, block){
    return block.loginOnly === true || guestNetwork.requiresLogin(ip);
}
function restriction(client) {
    const user = read('users', client.id);
    const block = client.remoteAddress ? read('ips', client.remoteAddress) : {};
    if (user.banned || block.banned) return '차단된 계정 또는 IP입니다.';
    if (user.bannedUntil > Date.now()) return '임시 차단된 계정입니다. 해제 시각 ' +
        new Date(user.bannedUntil).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
    if (client.guest && guestRestricted(client.remoteAddress, block)) return loginNotice;
    return '';
}
function muted(client) { return read('users', client.id).muted === true || client.noChat; }
function avatar(id) { return read('avatars', id); }
function publicAvatar(id) {
    const record = avatar(id);
    return record.approved && record.approved.token ? '/profile-image/' + key(id) + '/' + record.approved.token + '.png' : '';
}
function records() {
    try {
        return fs.readdirSync(path.join(root,'avatars')).filter(n=>/^[a-f0-9]{64}\.json$/.test(n))
            .map(n=>JSON.parse(fs.readFileSync(path.join(root,'avatars',n),'utf8')));
    } catch(err) { if(err.code==='ENOENT') return []; throw err; }
}
function findAvatar(hash) {
    if(!/^[a-f0-9]{64}$/.test(hash)) return {};
    try { return JSON.parse(fs.readFileSync(path.join(root,'avatars',hash+'.json'),'utf8')); }
    catch(err) { if(err.code==='ENOENT') return {}; throw err; }
}
function checksum(buffer){
    let crc=0xffffffff;
    for(const byte of buffer){
        crc^=byte;
        for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    return (crc^0xffffffff)>>>0;
}
function png(data) {
    if(typeof data !== 'string' || data.length > 225000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw Error('PNG 이미지 용량 초과 또는 형식 오류');
    const b=Buffer.from(data,'base64');
    if(b.length<45 || !b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw Error('PNG 형식만 사용할 수 있습니다.');
    let offset=8, header, end=false, pieces=[], encoded=[b.subarray(0,8)];
    while(offset+12<=b.length){
        const length=b.readUInt32BE(offset), type=b.toString('ascii',offset+4,offset+8), next=offset+12+length;
        if(next>b.length || checksum(b.subarray(offset+4,next-4))!==b.readUInt32BE(next-4)) throw Error('손상된 PNG');
        const payload=b.subarray(offset+8,offset+8+length);
        if(type==='IHDR'){
            if(header || offset!==8 || length!==13 || payload.readUInt32BE(0)!==192 || payload.readUInt32BE(4)!==192 ||
               payload[8]!==8 || ![2,6].includes(payload[9]) || payload[10] || payload[11] || payload[12]) throw Error('192×192 RGB/RGBA PNG만 허용됩니다.');
            header=payload; encoded.push(b.subarray(offset,next));
        } else if(type==='IDAT'){ if(!header || end)throw Error('PNG 순서 오류'); pieces.push(payload);encoded.push(b.subarray(offset,next)); }
        else if(type==='IEND'){ if(length || !pieces.length || next!==b.length)throw Error('PNG 종료 오류');encoded.push(b.subarray(offset,next));end=true;break; }
        else if(type[0]===type[0].toUpperCase()) throw Error('지원하지 않는 PNG');
        offset=next;
    }
    if(!end) throw Error('PNG가 완전하지 않습니다.');
    const stride=1+192*(header[9]===6?4:3);
    const pixels=zlib.inflateSync(Buffer.concat(pieces),{maxOutputLength:192*stride});
    if(pixels.length!==192*stride) throw Error('잘못된 PNG 크기');
    for(let row=0;row<192;row++)if(pixels[row*stride]>4)throw Error('잘못된 PNG 필터');
    // Only IHDR, IDAT and IEND are retained. Other embedded metadata is removed.
    return Buffer.concat(encoded).toString('base64');
}
module.exports={guestRestricted,loginNotice,read,save,setBan,setMute,setLoginOnly,listPunishments,key,ip,address,restriction,muted,avatar,publicAvatar,records,findAvatar,png};

module.exports.removeAvatar = function(id) {
    fs.rmSync(file('avatars', id), {force:true});
};
