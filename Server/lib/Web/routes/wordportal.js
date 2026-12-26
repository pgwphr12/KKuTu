'use strict';
const crypto = require('crypto');
const DB = require('../db');
const GLOBAL = require('../../sub/global.json');
const types = {word:'단어 추가', edit:'단어 수정', meaning:'뜻 수정', remove:'단어 삭제', topic:'주제 추가', criteria:'주제 기준 수정'};
const states = {pending:'검토 대기', approved:'승인', rejected:'반려'};
const schema = `
 SELECT pg_advisory_xact_lock(11622009);
 CREATE TABLE IF NOT EXISTS word_requests (
 id bigserial PRIMARY KEY, author_id text NOT NULL, lang text NOT NULL,
 kind text NOT NULL, subject text NOT NULL, detail text NOT NULL, source text NOT NULL,
 state text NOT NULL DEFAULT 'pending', reason text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS word_requests_lang ON word_requests(lang,id DESC);
 CREATE INDEX IF NOT EXISTS word_requests_author ON word_requests(author_id,id DESC);
`;
let ready;
const query = (sql,args=[])=>DB.boardQuery(sql,args);
const valid = (obj,key)=>typeof key==='string' && Object.hasOwn(obj,key);
function field(value,max,optional=false){
 if(typeof value!=='string' || value.length>max || value.includes('\0')) return null;
 return value.trim() || (optional?'':null);
}
async function publicActor(req){
 const profile=req.session.profile;
 if(!profile || !profile.id || profile.guest) return null;
 const account=await new Promise((resolve,reject)=>DB.users.findOne(['_id',profile.id]).on(resolve,null,reject));
 if(!account || account.black) return null;
 return {id:profile.id, name:account.nickname || profile.name || '사용자', canWrite:true,
  admin:Array.isArray(GLOBAL.ADMIN) && GLOBAL.ADMIN.includes(profile.id)};
}
exports.run = function(app, page, actor=publicActor){
 const path='/wordportal';
 async function handle(req,res){
  res.set('Cache-Control','private, no-store');
  res.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  const post=req.method==='POST';
  const data=post?req.body:req.query;
  const lang=data.lang==='en'?'en':'ko';
  const url=path+'?lang='+lang;
  const view=valid(types,data.view)||['all','mine','guide'].includes(data.view)?data.view:'home';
  const user=await actor(req);
  if(!ready) ready=query(schema).catch(err=>{ready=null;throw err});
  await ready;
  const token=req.session.wordCsrf;
  if(post){
   const origin=req.get('origin');
   if(!user || !user.canWrite || !token || data.csrf!==token || req.get('sec-fetch-site')==='cross-site' ||
     (origin && !['http://','https://'].some(p=>origin===p+req.get('host')))) return res.sendStatus(403);
   if(data.action==='review'){
    if(!user.admin) return res.sendStatus(403);
    const reason=field(data.reason,500,data.state==='approved');
    if(!['approved','rejected'].includes(data.state)||reason===null||!/^\d{1,15}$/.test(data.id)) return res.sendStatus(400);
    const result=await query("UPDATE word_requests SET state=$1,reason=$2 WHERE id=$3 AND lang=$4 AND state='pending' RETURNING id",[data.state,reason,data.id,lang]);
    if(!result.rowCount) return res.status(409).send('이미 처리되었거나 없는 요청입니다.');
    return res.redirect(303,url+'&view=all');
   }
   const subject=field(data.subject,100), detail=field(data.detail,1500), source=field(data.source,400,true);
   if(!valid(types,view)||!subject||!detail||source===null||/[\r\n]/.test(subject)) return res.status(400).send('요청 내용을 확인해 주세요.');
   if(['word','edit','remove','meaning'].includes(view) && !(lang==='ko'?/^[가-힣]+$/:/^[a-zA-Z]+$/).test(subject))
    return res.status(400).send('선택한 언어의 글자로만 단어를 입력해 주세요.');
   if(req.session.lastWordRequest>Date.now()-3000) return res.status(429).send('잠시 후 다시 요청해 주세요.');
   req.session.lastWordRequest=Date.now();
   await query('INSERT INTO word_requests(author_id,lang,kind,subject,detail,source) VALUES($1,$2,$3,$4,$5,$6)',[user.id,lang,view,subject,detail,source]);
   return res.redirect(303,url+'&view=mine');
  }
  if(!token) req.session.wordCsrf=crypto.randomBytes(32).toString('hex');
  let rows=[];
  const index=Math.min(100000,Math.max(0,parseInt(data.p,10)||0));
  if(view==='mine'||view==='all'){
   if(view==='mine'&&!user) return res.redirect('/login');
   const params=[lang,index*20];
   const filter=view==='mine'?' AND author_id=$3':'';
   if(filter) params.push(user.id);
   rows=(await query('SELECT id,kind,subject,detail,source,state,reason,created_at FROM word_requests WHERE lang=$1'+filter+' ORDER BY id DESC LIMIT 21 OFFSET $2',params)).rows;
  }
  res.render('wordportal',{user,lang,url,view,types,states,rows,index,csrf:req.session.wordCsrf});
 }
 const route=(req,res)=>handle(req,res).catch(()=>res.status(503).send('요청 페이지에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'));
 app.get(path,route);
 app.post(path,route);
};
