'use strict';
function profileOf(row){
    var profile=row && row.profile;
    if(typeof profile==='string'){
        try{profile=JSON.parse(profile);}catch(e){return null;}
    }
    return profile && typeof profile.id==='string' && profile.id ? profile : null;
}
function authenticated(profile){
    profile=profileOf({profile:profile});
    return !!(profile && !profile.guest && !profile.federationGuest && !/^guest(?:__|:)/.test(profile.id));
}
// An absent record is distinct from a PostgreSQL failure. Retry one read, then fail closed.
function lookup(db, id, callback, failure){
    var completed=false, attempts=0;
    function finish(profile){if(completed)return;completed=true;callback(profile);}
    function fail(error){if(completed)return;completed=true;failure(error);}
    function run(){
        attempts++;
        db.session.findOne(['_id',id]).limit(['profile',true]).on(function(row){
            var profile=profileOf(row);
            if(!profile && attempts===1)return setTimeout(run,150);
            finish(profile);
        },null,function(err){
            if(attempts===1)return setTimeout(run,150);
            fail(err);
        });
    }
    run();
}
function write(db, id, profile, callback, failure){
    var saved=Object.assign({},profile,{sid:id});
    db.session.upsert(['_id',id]).set({profile:saved,createdAt:Date.now()}).on(function(){callback(saved);},null,failure);
}
function key(raw){
    var required=raw.indexOf('auth-')===0;
    return {id:required?raw.slice(5):raw,required:required};
}
function reject(socket){
    if(socket.readyState===1)socket.send(JSON.stringify({type:'error',code:500,message:' 로그인 세션을 확인하지 못했습니다. 새로고침 후 다시 접속해 주세요.'}));
    socket.close(1011);
}
module.exports={profileOf,authenticated,lookup,write,key,reject};
