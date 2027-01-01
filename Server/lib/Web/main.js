/**
 * Rule the words! KKuTu Online
 * Copyright (C) 2017 JJoriping(op@jjo.kr)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <http://www.gnu.org/licenses/>.
 */

/**
 * 볕뉘 수정사항:
 * Login 을 Passport 로 수행하기 위한 수정
 */

var WS		 = require("ws");
var Express	 = require("express");
var Exession = require("express-session");
var Redission= require("connect-redis")(Exession);
var Redis	 = require("redis");
var Parser	 = require("body-parser");
var DDDoS	 = require("dddos");
var Server	 = Express();
var DB		 = require("./db");
var SessionGuard = require("../sub/p114-session");
//볕뉘 수정 구문삭제 (28)
var JLog	 = require("../sub/jjlog");
var WebInit	 = require("../sub/webinit");
var GLOBAL	 = require("../sub/global.json");
var Secure = require('../sub/secure');
//볕뉘 수정
var passport = require('passport');
//볕뉘 수정 끝
var Const	 = require("../const");
var https	 = require('https');
var fs		 = require('fs');
var path	 = require('path');
var Net      = require('net');

var Language = {
	'ko_KR': require("./lang/ko_KR.json"),
	'en_US': require("./lang/en_US.json")
};
//볕뉘 수정
var ROUTES = [
	"major", "consume", "admin", "login", "p114-profile", "p115-board"
];
//볕뉘 수정 끝
var page = WebInit.page;
var gameServers = [];

WebInit.MOBILE_AVAILABLE = [
	"portal", "main", "kkutu"
];

require("../sub/checkpub");

JLog.info("<< KKuTu Web >>");
Server.set('views', __dirname + "/views");
Server.set('view engine', "pug");
// Cloudflare/WAF: trust X-Forwarded-Proto so req.protocol reflects the visitor-facing HTTPS connection.
Server.set("trust proxy", process.env.KKUTU_TRUST_PROXY === "loopback" ? "loopback" : false);
Server.use(function(req, res, next){
	if(Const.WAF && process.env.KKUTU_TRUST_PROXY === 'loopback' && /^(127\\.0\\.0\\.1|::1|::ffff:127\\.0\\.0\\.1)$/.test(req.socket.remoteAddress || '') && req.headers['cf-connecting-ip']){
		Object.defineProperty(req, 'ip', { value: req.headers['cf-connecting-ip'], configurable: true });
	}
	next();
});
// Preserve old bookmarks. The browser carries the original fragment through the redirect.
Server.get('/tos.html', function(req, res){ res.redirect(302, '/legal/agreement'); });
Server.use(Express.static(__dirname + "/public"));
Server.use(Parser.urlencoded({ extended: true }));
// Federation v2 uses signed JSON peer requests. It remains inert unless
// KKUTU_FEDERATION_ENABLED=true and all peer keys are configured.
Server.use(Parser.json({ limit: '256kb' }));
Server.use(Exession({
	/* use only for redis-installed

	store: new Redission({
		client: Redis.createClient(),
		ttl: 3600 * 12
	}),*/
	secret: (() => { const value = process.env.KKUTU_SESSION_SECRET; if (!value || value.length < 32) throw new Error('Set KKUTU_SESSION_SECRET (at least 32 characters)'); return value; })(),
	resave: false,
	saveUninitialized: true
}));
//볕뉘 수정
Server.use(passport.initialize());
Server.use(passport.session());
Server.use((req, res, next) => {
	if(req.session.passport) {
		delete req.session.passport;
	}
	next();
});
Server.use((req, res, next) => {
	if(Const.IS_SECURED || Const.WAF) {
		if(req.protocol == 'http') {
			let url = 'https://'+req.get('host')+req.path;
			res.status(302).redirect(url);
		} else {
			next();
		}
	} else {
		next();
	}
});
//볕뉘 수정 끝
/* use this if you want

DDDoS = new DDDoS({
	maxWeight: 6,
	checkInterval: 10000,
	rules: [{
		regexp: "^/(cf|dict|gwalli)",
		maxWeight: 20,
		errorData: "429 Too Many Requests"
	}, {
		regexp: ".*",
		errorData: "429 Too Many Requests"
	}]
});
DDDoS.rules[0].logFunction = DDDoS.rules[1].logFunction = function(ip, path){
	JLog.warn(`DoS from IP ${ip} on ${path}`);
};
Server.use(DDDoS.express());*/

WebInit.init(Server, true);
DB.ready = function(){
	setInterval(function(){
		var q = [ 'createdAt', { $lte: Date.now() - 3600000 * 12 } ];

		DB.session.remove(q).on();
	}, 600000);
	setInterval(function(){
		gameServers.forEach(function(v){
			if(v.socket) v.socket.send(`{"type":"seek"}`);
			else v.seek = undefined;
		});
	}, 4000);
	JLog.success("DB is ready.");

	DB.kkutu_shop_desc.find().on(function($docs){
		var i, j;

		for(i in Language) flush(i);
		function flush(lang){
			var db;

			Language[lang].SHOP = db = {};
			for(j in $docs){
				db[$docs[j]._id] = [ $docs[j][`name_${lang}`], $docs[j][`desc_${lang}`] ];
			}
		}
	});
// MC_EDITOR_LOCAL_GATEWAY_V1
if(Const.IS_SECURED || Const.WAF) {
    // The public advertised EDGE_PORT remains unchanged (443).
    const localPortText = process.env.KKT_LOCAL_PROXY_PORT;
    const localMode = localPortText !== undefined;
    if(localMode && (!/^[0-9]+$/.test(localPortText) || Number(localPortText) < 1024 || Number(localPortText) > 65535)) {
        throw new Error('Invalid KKT_LOCAL_PROXY_PORT');
    }
    const edgePort = localMode ? Number(localPortText) : (Const.EDGE_PORT || 443);
    const edgeServer = localMode ? require('http').createServer(Server) : https.createServer(Secure(), Server);
    if(Const.WAF_GATEWAY) attachWafGateway(edgeServer);
    const ready = function(){ JLog.success('Web gateway listening on ' + edgePort + (localMode ? ' (loopback proxy)' : ' (HTTPS)')); };
    if(localMode) edgeServer.listen(edgePort, '127.0.0.1', ready);
    else edgeServer.listen(edgePort, ready);
} else {
    Server.listen(Const.MAIN_PORTS[0]);
}
};

// 포트 번호로 서버를 찾기 위한 안전한 보조 객체 선언
if (typeof gameServersMap === 'undefined') {
    var gameServersMap = {};
}

Const.MAIN_PORTS.forEach(function(v, i){
	var serverKey = v.toString();
	var masterPort = (Const.MASTER_PORTS && Const.MASTER_PORTS[i]) || v;
	// WAF_GATEWAY에서는 외부 TLS를 443에서 종료하고 내부 게임 서버에는 plain WS로 연결한다.
	var protocol = Const.WAF_GATEWAY ? 'ws' : ((Const.IS_SECURED || Const.WAF) ? 'wss' : 'ws');
	var clientObj = new GameClient(serverKey, `${protocol}://${GLOBAL.GAME_SERVER_HOST}:${masterPort}/${serverKey}`);
	gameServers[i] = clientObj;
	gameServersMap[v] = clientObj;
	gameServersMap[serverKey] = clientObj;
});

function GameClient(id, url){
    var my = this;

    my.id = id;
    my.socket = new WS(url, { perMessageDeflate: false, rejectUnauthorized: false });
// ... 하단 코드 ...

	my.send = function(type, data){
		if(!data) data = {};
		data.type = type;

		my.socket.send(JSON.stringify(data));
	};
	my.socket.on('open', function(){
		JLog.info(`Game server #${my.id} connected`);
	});
	my.socket.on('error', function(err){
		JLog.warn(`Game server #${my.id} has an error: ${err.toString()}`);
	});
	my.socket.on('close', function(code){
		JLog.error(`Game server #${my.id} closed: ${code}`);
		my.socket.removeAllListeners();
		delete my.socket;
	});
	my.socket.on('message', function(data){
		var _data = data;
		var i;

		data = JSON.parse(data);

		switch(data.type){
			case "seek":
				my.seek = data.value;
				break;
			case "narrate-friend":
				for(i in data.list){
					gameServers[i].send('narrate-friend', { id: data.id, s: data.s, stat: data.stat, list: data.list[i] });
				}
				break;
			default:
		}
	});
}
// Cloudflare orange-cloud single-port gateway.
// Browser -> Cloudflare -> :443 only. Master/Room sockets stay on local internal ports.
function attachWafGateway(edgeServer){
	edgeServer.on('upgrade', function(req, socket, head){
		var rawUrl = req.url || '/';
		// Unified federation uses distinct public WS paths. The internal Master
		// and Room workers still look up bare session IDs in PostgreSQL.
		// Forwarding /game2/ or /room2/ verbatim makes every session look unknown.
		var integratedMaster = /^\/game2\/unified-[a-f0-9]{48}$/.test(rawUrl);
		var integratedRoom = /^\/room2\/unified-[a-f0-9]{48}&[1-9][0-9]*&[0-9]+$/.test(rawUrl);
		var integratedPrefix = rawUrl.indexOf('/game2/') === 0 || rawUrl.indexOf('/room2/') === 0;
		if(integratedPrefix && !integratedMaster && !integratedRoom){socket.destroy();return;}
		var upstreamPath = integratedPrefix ? rawUrl.replace(/^\/(?:game2|room2)\//, '/') : rawUrl;
		var clean = upstreamPath.charAt(0) === '/' ? upstreamPath.slice(1) : upstreamPath;
		var amp = clean.split('&');
		var isRoom = integratedPrefix ? integratedRoom : amp.length >= 3;
		var chan = isRoom ? Number(amp[1]) : 0;
		var targetPort;

		if(isRoom){
			if(!chan || chan < 1){
				socket.destroy();
				return;
			}
			targetPort = Number(Const.ROOM_PORTS[0]) + chan - 1;
		}else{
			targetPort = Number((Const.MASTER_PORTS && Const.MASTER_PORTS[0]) || Const.MAIN_PORTS[0]);
		}

		var upstream = Net.connect({ host: GLOBAL.GAME_SERVER_HOST, port: targetPort }, function(){
			var requestLine = req.method + ' ' + upstreamPath + ' HTTP/' + req.httpVersion + '\r\n';
			var headers = '';
			for(var i=0; i<req.rawHeaders.length; i += 2){
				headers += req.rawHeaders[i] + ': ' + req.rawHeaders[i + 1] + '\r\n';
			}
			upstream.write(requestLine + headers + '\r\n');
			if(head && head.length) upstream.write(head);
			socket.pipe(upstream);
			upstream.pipe(socket);
		});

		upstream.on('error', function(err){
			JLog.warn('WAF gateway upstream error :' + targetPort + ' ' + err.toString());
			try { socket.destroy(); } catch(e) {}
		});
		socket.on('error', function(){
			try { upstream.destroy(); } catch(e) {}
		});
	});
}

require('./unified-server').install(Server, DB, {});
// Additive partner federation protocol. This does not replace unified-server.
require('../federation/mount').install(Server, DB);
const withdraw = require('./routes/withdraw');
Server.use(withdraw.checkSession(DB));
withdraw.run(Server, DB);
ROUTES.forEach(function(v){
	require(`./routes/${v}`).run(Server, WebInit.page);
});
require('./routes/wordportal').run(Server, WebInit.page, require('./routes/p115-board').actor);
require('../sub/p114-guest-network').start();
require('./routes/punishments').run(Server);
Server.get("/", function(req, res){
	var server = req.query.server;
	var wantsGame = (server !== undefined && Const.MAIN_PORTS[server]);
    var moderationIp = require("../sub/p114-private").address(req);

    function databaseFailure(){
        JLog.warn('Unable to verify game login session.');
        res.status(503).send('로그인 세션을 확인할 수 없습니다. 잠시 후 새로고침해 주세요.');
    }
    SessionGuard.lookup(DB,req.session.id,function(dbProfile){
        var expressProfile=SessionGuard.profileOf({profile:req.session.profile});
        var profile=SessionGuard.authenticated(dbProfile) && expressProfile && expressProfile.id===dbProfile.id
            ? expressProfile : dbProfile;
        if(SessionGuard.authenticated(profile)){
            // Renew the exact signed session ID before returning an authenticated game page.
            const saved = Object.assign({}, profile, {sid:req.session.id});
            return DB.session.update(['_id',req.session.id]).set({profile:saved,createdAt:Date.now()}).on(function(){
                req.session.profile=saved;
                req.session.save(function(err){
                    if(err)return databaseFailure();
                    onFinish({profile:saved});
                });
            },null,databaseFailure);
        }
        onFinish(null);
    },databaseFailure);

	function onFinish($doc){
		var id = req.session.id;
		var authenticated = SessionGuard.authenticated($doc && $doc.profile);
		// 게스트도 일반 게임 서버에 접속할 수 있습니다.
        // /unified/join 의 별도 로그인 정책은 이 라우트에서 변경하지 않습니다.
        var ipPolicy=require("../sub/p114-private").read('ips',moderationIp);
        if(wantsGame && ipPolicy.banned)return res.status(403).send('이 IP는 게임 이용이 제한되었습니다.');
        const loginRequired = !!(wantsGame && !authenticated && require('../sub/p114-private').guestRestricted(moderationIp,ipPolicy));
        if(loginRequired) res.set('Cache-Control','no-store');

		if(authenticated){
			$doc.profile.sid = req.session.id;
			req.session.profile = $doc.profile;
			id = req.session.id;
		}else{
			delete req.session.profile;

			// The game master already assigns a guest identity to this session.
		}

		// 로그인 사용자는 정상적으로 kkutu 화면을 렌더링한다.
		page(req, res, wantsGame ? "kkutu" : "portal", {
			'_page': "kkutu",
			'loginRequired': loginRequired,
			'loginNotice': loginRequired ? require('../sub/p114-private').loginNotice : '',
			'authenticated': authenticated,
			'_id': wantsGame && authenticated ? 'auth-' + id : id,
			'PORT': Const.WAF_GATEWAY ? (Const.EDGE_PORT || 443) : ((Const.MASTER_PORTS && Const.MASTER_PORTS[server]) || Const.MAIN_PORTS[server]),
			'ROOM_PORT': Const.WAF_GATEWAY ? (Const.EDGE_PORT || 443) : Const.ROOM_PORTS[server],
			'HOST': req.hostname,
			'PROTOCOL': Const.IS_SECURED || Const.WAF ? 'wss' : 'ws',
			'TEST': req.query.test,
			'MOREMI_PART': Const.MOREMI_PART,
			'AVAIL_EQUIP': Const.AVAIL_EQUIP,
			'CATEGORIES': Const.CATEGORIES,
			'GROUPS': Const.GROUPS,
			'MODE': Const.GAME_TYPE,
			'RULE': Const.RULE,
			'OPTIONS': Const.OPTIONS,
			'KO_INJEONG': Const.KO_INJEONG,
			'EN_INJEONG': Const.EN_INJEONG,
			'KO_THEME': Const.KO_THEME,
			'EN_THEME': Const.EN_THEME,
			'IJP_EXCEPT': Const.IJP_EXCEPT,
			'ogImage': (process.env.KKUTU_PUBLIC_ORIGIN || "http://localhost:8080") + "/img/kkutu/logo.png",
			'ogURL': (process.env.KKUTU_PUBLIC_ORIGIN || "http://localhost:8080") + "/",
			'ogTitle': "글자로 놀자! 파얼끄투",
			'ogDescription': "끝말잇기가 이렇게 박진감 넘치는 게임이었다니!"
		});
	}
});

// 사운드팩 목록: /media/kkutu/<팩이름>/ 폴더를 자동 탐색
// Separate server-provided lobby tracks. The folder is not a sound pack.
Server.get("/lobby-bgms", async function(req,res){
    const dir=path.join(__dirname,"public","media","lobby-bgm");
    res.setHeader("Cache-Control","no-store");
    try{
        const entries=await fs.promises.readdir(dir,{withFileTypes:true});
        const rows=await Promise.all(entries.filter(entry=>entry.isFile()&&!entry.name.startsWith(".")&&/\.(mp3|ogg|wav)$/i.test(entry.name)).map(async entry=>{
            try{
                const info=await fs.promises.stat(path.join(dir,entry.name));
                if(!info.size)return null;
                return {id:entry.name,name:entry.name.replace(/\.(mp3|ogg|wav)$/i,""),url:"/media/lobby-bgm/"+encodeURIComponent(entry.name)+"?v="+Math.floor(info.mtimeMs)+"-"+info.size};
            }catch(e){return null;}
        }));
        res.json(rows.filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,"ko",{numeric:true})));
    }catch(error){
        if(error.code==="ENOENT")return res.json([]);
        JLog.warn("Unable to list server lobby BGM: "+error.message);
        res.status(503).json([]);
    }
});
Server.get("/soundpacks", function(req, res){
	var baseDir = path.join(__dirname, "public", "media", "kkutu");
	fs.readdir(baseDir, function(err, files){
		if(err) return res.send([]);
		var dirs = files.filter(function(name){
			try { return fs.statSync(path.join(baseDir, name)).isDirectory(); }
			catch(e) { return false; }
		});
		var packs = dirs.map(function(name){
			var dir = path.join(baseDir, name);
			var packFiles = [];
			try { packFiles = fs.readdirSync(dir); } catch(e) {}
			return { name: name, files: packFiles };
		});
		res.send(packs);
	});
});

Server.get("/servers", function(req, res){
	var list = [];

	gameServers.forEach(function(v, i){
		list[i] = v.seek;
	});
	res.send({ list: list, max: Const.KKUTU_MAX });
});

//볕뉘 수정 구문 삭제(274~353)

Server.get("/legal/:page", function(req, res){
	const titles = {
        agreement: '서비스 이용약관',
        privacy: '개인정보 처리방침',
        copyright: '저작권 안내',
        'word-sources': '단어 출처 안내'
    };
    if (!Object.prototype.hasOwnProperty.call(titles, req.params.page)) return res.sendStatus(404);
    page(req, res, "legal/"+req.params.page, { heading: titles[req.params.page] });
});
