'use strict';
const Store = require('../../sub/p114-private');
const GLOBAL = require('../../sub/global.json');
const crypto = require('crypto');
function user(req) {
    const profile=req.session && req.session.profile;
    return profile && profile.id && !profile.guest && !profile.federationGuest && !/^guest:/.test(profile.id) ? profile : null;
}
function admin(req) { const p=user(req);return p && GLOBAL.ADMIN.includes(p.id); }
function authorized(req,res,operator) {
    if(!user(req) || (operator && !admin(req))) {res.status(403).json({error:'권한이 없습니다.'});return false;}
    return true;
}
function writeAllowed(req,res,operator) {
    if(!authorized(req,res,operator))return false;
    const origin=req.get('origin');
    let host='';try{host=new URL(origin).host;}catch(err){}
    if(!host || host!==req.get('host') || req.get('sec-fetch-site')==='cross-site'){res.status(403).json({error:'잘못된 요청입니다.'});return false;}
    return true;
}
function status(r){return {mode:r.mode||'account',pending:!!r.pending,approved:!!r.approved,rejected:r.rejected||false};}
function image(res,record){
    if(!record)return res.sendStatus(404);
    res.set({'Content-Type':'image/png','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});
    res.send(Buffer.from(record.png,'base64'));
}
exports.run=function(app){
    app.get('/profile-image/status',(req,res)=>{
        if(!authorized(req,res))return;
        res.set('Cache-Control','no-store').json(status(Store.avatar(user(req).id)));
    });
    app.post('/profile-image/upload',(req,res)=>{
        if(!writeAllowed(req,res))return;
        try{
            const p=user(req), r=Store.avatar(p.id);
            r.id=p.id;r.name=String(p.title||p.name||p.id).slice(0,100);
            r.pending={token:crypto.randomBytes(16).toString('hex'),png:Store.png(req.body.png),submitted:Date.now()};
            r.rejected=false;
            Store.save('avatars',p.id,r);res.json(status(r));
        }catch(err){res.status(400).json({error:'이미지를 확인해 주세요. 최대 192×192 PNG만 제출할 수 있습니다.'});}
    });
    app.post('/profile-image/mode',(req,res)=>{
        if(!writeAllowed(req,res))return;
        const p=user(req),r=Store.avatar(p.id),mode=req.body.mode;
        if(!['account','custom'].includes(mode) || (mode==='custom'&&!r.approved))return res.status(400).json({error:'관리자 승인 후 사용할 수 있습니다.'});
        r.id=p.id;r.mode=mode;Store.save('avatars',p.id,r);res.json(status(r));
    });
    app.get('/profile-image/:hash/:version.png',(req,res)=>{
        const r=Store.findAvatar(req.params.hash);
        if(!r.approved || r.approved.token!==req.params.version)return res.sendStatus(404);
        image(res,r.approved);
    });
    app.get('/profile-image-review',(req,res)=>{
        if(!authorized(req,res,true))return;
        res.set('Cache-Control','no-store').sendFile(require('path').resolve(__dirname,'../views/p114-avatar-review.html'));
    });
    app.get('/profile-image-review/list',(req,res)=>{
        if(!authorized(req,res,true))return;
        res.set('Cache-Control','no-store').json(Store.records().filter(r=>r.pending||r.approved).map(r=>({
            id:r.id,name:r.name,pending:r.pending&&r.pending.token,approved:r.approved&&r.approved.token,hash:Store.key(r.id)
        })));
    });
    app.get('/profile-image-review/preview/:hash/:token',(req,res)=>{
        if(!authorized(req,res,true))return;
        const r=Store.findAvatar(req.params.hash),entry=[r.pending,r.approved].find(v=>v&&v.token===req.params.token);
        image(res,entry);
    });
    app.post('/profile-image-review/action',(req,res)=>{
        if(!writeAllowed(req,res,true))return;
        const r=Store.findAvatar(req.body.hash),action=req.body.action,token=req.body.token;
        if(!r.id)return res.sendStatus(404);
        if(action==='revoke'){
            if(!r.approved||r.approved.token!==token)return res.sendStatus(409);
            delete r.approved;r.mode='account';
        }else{
            if(!r.pending||r.pending.token!==token)return res.sendStatus(409);
            if(action==='approve'){r.approved=r.pending;r.rejected=false;}
            else if(action==='reject'){r.rejected=true;}
            else return res.sendStatus(400);
            delete r.pending;
        }
        Store.save('avatars',r.id,r);res.json({ok:true});
    });
};
