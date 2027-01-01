'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const dir = path.resolve(__dirname, '../data/p114-private/network');
const files = {
    v4: 'https://www.ipdeny.com/ipblocks/data/aggregated/kr-aggregated.zone',
    v6: 'https://www.ipdeny.com/ipv6/ipaddresses/aggregated/kr-aggregated.zone',
    proxies: 'https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/all/data.txt'
};
const local = new net.BlockList();
for (const cidr of ['127.0.0.0/8','10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','169.254.0.0/16','::1/128','fc00::/7','fe80::/10']) {
    const [ip, bits] = cidr.split('/');
    local.addSubnet(ip, Number(bits), net.isIPv6(ip) ? 'ipv6' : 'ipv4');
}
const cache = {};
function parse(key, text) {
    const lines = text.trim().split(/\r?\n/);
    if(key === 'proxies'){
        const ips = new Set();
        for(const line of lines){
            const match = /^(?:https?|socks[45]):\/\/(\d+\.\d+\.\d+\.\d+):\d+$/.exec(line.trim());
            if(match && net.isIPv4(match[1])) ips.add(match[1]);
        }
        if(!ips.size) throw Error('Invalid proxy list');
        return ips;
    }
    const version = key === 'v4' ? 4 : 6;
    const blocks = new net.BlockList();
    for(const line of lines){
        const [ip,bits] = line.trim().split('/');
        if(net.isIP(ip) !== version || !/^\d+$/.test(bits) || Number(bits) < 8) throw Error('Invalid country list');
        blocks.addSubnet(ip,Number(bits),'ipv'+version);
    }
    if(lines.length < 50) throw Error('Incomplete country list');
    return blocks;
}
function list(key){
    const now = Date.now();
    if(cache[key] && now < cache[key].next) return cache[key].data;
    const entry = cache[key] || {};
    entry.next = now + 30000;
    const file = path.join(dir,key+'.txt');
    try {
        const modified = fs.statSync(file).mtimeMs;
        if(entry.modified !== modified){
            entry.data = parse(key,fs.readFileSync(file,'utf8'));
            entry.modified = modified;
        }
    }catch(err){
        if(err.code !== 'ENOENT') console.warn('[guest-network] Cannot read '+key);
    }
    cache[key] = entry;
    return entry.data;
}
function requiresLogin(ip){
    const version = net.isIP(ip);
    if(!version) return true;
    if(local.check(ip,'ipv'+version)) return false;
    const country = list('v'+version);
    if(!country || !country.check(ip,'ipv'+version)) return true;
    return version === 4 && !!list('proxies')?.has(ip);
}
async function refresh(key){
    const file = path.join(dir,key+'.txt');
    const temp = file+'.'+process.pid+'.tmp';
    try {
        const response = await fetch(files[key],{signal:AbortSignal.timeout(15000)});
        if(!response.ok) throw Error('HTTP '+response.status);
        const text = await response.text();
        if(text.length > 3000000) throw Error('Oversized list');
        parse(key,text);
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(temp,text,{mode:0o600});
        fs.renameSync(temp,file);
        delete cache[key];
    }catch(err){
        console.warn('[guest-network] Cannot update '+key);
    }
}
function start(){
    for(const key of Object.keys(files)){
        refresh(key);
        setInterval(()=>refresh(key),key === 'proxies' ? 1800000 : 86400000).unref();
    }
}
module.exports = {requiresLogin,start};
