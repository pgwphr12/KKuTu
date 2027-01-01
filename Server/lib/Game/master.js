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

var Cluster = require("cluster");
var ContentFilter = require("../Web/public/js/p111b_content_filter.js");
var File = require('fs');
var WebSocket = require('ws');
var https = require('https');
var HTTPS_Server;
// var Heapdump = require("heapdump");
var KKuTu = require('./kkutu');
var Moderation = require('./p114-admin');
var ProfileStore = require('../sub/p114-private');
var SessionGuard = require('../sub/p114-session');
var FriendService = require('./p114-friends');
var Friends;
var GLOBAL = require("../sub/global.json");
var Const = require("../const");
var JLog = require('../sub/jjlog');
var Secure = require('../sub/secure');
var Recaptcha = require('../sub/recaptcha');

var MainDB;

var Server;
var DIC = {};
var DNAME = {};
var ROOM = {};

var T_ROOM = {};
var T_USER = {};

var SID, channels, Community;
var WDIC = {};

const DEVELOP = exports.DEVELOP = global.test || false;
const GuestPolicy = require('./guest-policy');
const GUEST_PERMISSION = exports.GUEST_PERMISSION = {
	'create': true,
	'enter': true,
	'talk': false,
	'practice': true,
	'ready': true,
	'start': true,
	'invite': true,
	'inviteRes': true,
	'kick': true,
	'kickVote': true,
	'wp': true
};
const ENABLE_ROUND_TIME = exports.ENABLE_ROUND_TIME = [ 10, 30, 60, 90, 120, 150 ];
const ENABLE_FORM = exports.ENABLE_FORM = [ "S", "J" ];
const MODE_LENGTH = exports.MODE_LENGTH = Const.GAME_TYPE.length;
const PORT = process.env['KKUTU_PORT'];

/* Chat link blocking [S] */
function isAllowedChatHost(host){
	host = String(host || "").toLowerCase().replace(/\.$/, "");
	var allowed = (process.env.KKUTU_ALLOWED_CHAT_HOSTS || "").split(",").map(function(h){ return h.trim().toLowerCase(); }).filter(Boolean);
	for(var i=0; i<allowed.length; i++){
		if(host === allowed[i] || host.slice(-(allowed[i].length + 1)) === "." + allowed[i]) return true;
	}
	return false;
}
function hasBlockedChatLink(value){
	if(typeof value != "string") return false;

	// zero-width 문자와 유니코드 점을 정규화하고, 공백 삽입 우회도 검사한다.
	var text = value
		.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
		.replace(/[。．｡]/g, ".")
		.toLowerCase();
	var compact = text.replace(/\s+/g, "");
	var m;

	// http/https/ftp 링크의 호스트를 직접 검사한다.
	var schemeHost = /(?:https?|ftp):\/\/([^\/?#:]+)(?::\d{2,5})?/gi;
	while((m = schemeHost.exec(compact))){
		if(!isAllowedChatHost(m[1])) return true;
	}

	// 일반 도메인(example.com, example.co.kr 등)도 검사한다.
	var domain = /(?:^|[^a-z0-9@_-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(?=[^a-z0-9-]|$)/gi;
	while((m = domain.exec(compact))){
		if(!isAllowedChatHost(m[1])) return true;
	}

	// IP 주소 기반 링크는 모두 차단한다.
	if(/(?:^|[^\d])(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5})?(?:\/[^\s]*)?/i.test(compact)) return true;

	return false;
}
function rejectBlockedChatLink(client, value){
	if(!hasBlockedChatLink(value)) return false;

	JLog.warn(`[ChatLinkBlock] #${client.id}: ${value}`);
	client.send('chat', {
		profile: { title: "시스템" },
		value: "채팅에 허용되지 않은 링크를 올릴 수 없습니다."
	});
	return true;
}
/* Chat link blocking [E] */


process.on('uncaughtException', function(err){
	var text = `:${PORT} [${new Date().toLocaleString()}] ERROR: ${err.toString()}\n${err.stack}\n`;
	
	File.appendFile("/jjolol/KKUTU_ERROR.log", text, function(res){
		JLog.error(`ERROR OCCURRED ON THE MASTER!`);
		console.log(text);
	});
});
function processAdmin(id, value){
	var cmd, temp, i, j;
	
	value = value.replace(/^(#\w+\s+)?(.+)/, function(v, p1, p2){
		if(p1) cmd = p1.slice(1).trim();
		return p2;
	});
	switch(cmd){
		case "yell":
            return null;
		case "kill":
			if(temp = DIC[value]){
				temp.socket.send('{"type":"error","code":410}');
				temp.socket.close();
			}
			return null;
		case "tailroom":
			if(temp = ROOM[value]){
				if(T_ROOM[value] == id){
					i = true;
					delete T_ROOM[value];
				}else T_ROOM[value] = id;
				if(DIC[id]) DIC[id].send('tail', { a: i ? "trX" : "tr", rid: temp.id, id: id, msg: { pw: temp.password, players: temp.players } });
			}
			return null;
		case "tailuser":
			if(temp = DIC[value]){
				if(T_USER[value] == id){
					i = true;
					delete T_USER[value];
				}else T_USER[value] = id;
				temp.send('test');
				if(DIC[id]) DIC[id].send('tail', { a: i ? "tuX" : "tu", rid: temp.id, id: id, msg: temp.getData() });
			}
			return null;
		case "dump":
			if(DIC[id]) DIC[id].send('yell', { value: "This feature is not supported..." });
			/*Heapdump.writeSnapshot("/home/kkutu_memdump_" + Date.now() + ".heapsnapshot", function(err){
				if(err){
					JLog.error("Error when dumping!");
					return JLog.error(err.toString());
				}
				if(DIC[id]) DIC[id].send('yell', { value: "DUMP OK" });
				JLog.success("Dumping success.");
			});*/
			return null;
		/* Enhanced User Block System [S] */
		case 'ban':
			try {
				var args = value.split(",");
				if(args.length == 2){
					MainDB.users.update([ '_id', args[0].trim() ]).set([ 'black', args[1].trim() ]).on();
				}else if(args.length == 3){
					MainDB.users.update([ '_id', args[0].trim() ]).set([ 'black', args[1].trim() ], [ 'blockedUntil', addDate(parseInt(args[2].trim())) ]).on();				
				}else return null;
				
				JLog.info(`[Block] 사용자 #${args[0].trim()}(이)가 이용제한 처리되었습니다.`);
				
				if(temp = DIC[args[0].trim()]){
					temp.socket.send('{"type":"error","code":410}');
					temp.socket.close();
				}
			}catch(e){
				processAdminErrorCallback(e, id);
			}
			return null;
		case 'ipban':
			try {
				var args = value.split(",");
				if(args.length == 2){
					MainDB.ip_block.update([ '_id', args[0].trim() ]).set([ 'reasonBlocked', args[1].trim() ]).on();
				}else if(args.length == 3){
					MainDB.ip_block.update([ '_id', args[0].trim() ]).set([ 'reasonBlocked', args[1].trim() ], [ 'ipBlockedUntil', addDate(parseInt(args[2].trim())) ]).on();				
				}else return null;
				
				JLog.info(`[Block] IP 주소 ${args[0].trim()}(이)가 이용제한 처리되었습니다.`);
			}catch(e){
				processAdminErrorCallback(e, id);
			}
			return null;
		case 'unban':
			try {
				MainDB.users.update([ '_id', value ]).set([ 'black', null ], [ 'blockedUntil', 0 ]).on();								
				JLog.info(`[Block] 사용자 #${value}(이)가 이용제한 해제 처리되었습니다.`);
			}catch(e){
				processAdminErrorCallback(e, id);
			}
			return null;
		case 'ipunban':
			try {
				MainDB.ip_block.update([ '_id', value ]).set([ 'reasonBlocked', null ], [ 'ipBlockedUntil', 0 ]).on();								
				JLog.info(`[Block] IP 주소 ${value}(이)가 이용제한 해제 처리되었습니다.`);
			}catch(e){
				processAdminErrorCallback(e, id);
			}
			return null;
		/* Enhanced User Block System [E] */
	}
	return value;
}
/* Enhanced User Block System [S] */
function addDate(num){
	if(isNaN(num)) return;
	return Date.now() + num * 24 * 60 * 60 * 1000;
}

function processAdminErrorCallback(error, id){
	DIC[id].send('notice', { value: `명령을 처리하는 도중 오류가 발생하였습니다: ${error}` });
	JLog.warn(`[Block] 명령을 처리하는 도중 오류가 발생하였습니다: ${error}`);
}
/* Enhanced User Block System [E] */
function checkTailUser(id, place, msg){
	var temp;
	
	if(temp = T_USER[id]){
		if(!DIC[temp]){
			delete T_USER[id];
			return;
		}
		DIC[temp].send('tail', { a: "user", rid: place, id: id, msg: msg });
	}
}
function narrateFriends(id, friends, stat){
	if(!friends) return;
	var fl = Object.keys(friends);
	
	if(!fl.length) return;
	
	MainDB.users.find([ '_id', { $in: fl } ], [ 'server', /^\w+$/ ]).limit([ 'server', true ]).on(function($fon){
		var i, sf = {}, s;
		
		for(i in $fon){
			if(!sf[s = $fon[i].server]) sf[s] = [];
			sf[s].push($fon[i]._id);
		}
		if(DIC[id]) DIC[id].send('friends', { list: sf });
		
		if(sf[SID]){
			KKuTu.narrate(sf[SID], 'friend', { id: id, s: SID, stat: stat });
			delete sf[SID];
		}
		for(i in WDIC){
			WDIC[i].send('narrate-friend', { id: id, s: SID, stat: stat, list: sf });
			break;
		}
	});
}
Cluster.on('message', function(worker, msg){
	var temp;
	
	switch(msg.type){
		case "admin":
			if(DIC[msg.id] && DIC[msg.id].admin) processAdmin(msg.id, msg.value);
			break;
		case "tail-report":
			if(temp = T_ROOM[msg.place]){
				if(!DIC[temp]) delete T_ROOM[msg.place];
				DIC[temp].send('tail', { a: "room", rid: msg.place, id: msg.id, msg: msg.msg });
			}
			checkTailUser(msg.id, msg.place, msg.msg);
			break;
		case "okg":
			if(DIC[msg.id]) DIC[msg.id].onOKG(msg.time);
			break;
		case "kick":
			if(DIC[msg.target]) DIC[msg.target].socket.close();
			break;
		case "invite":
            var inviteRoom = ROOM[msg.place];
            if(!inviteRoom || inviteRoom.master!==msg.id || inviteRoom.gaming || inviteRoom.players.length>=inviteRoom.limit){
                worker.send({type:"invite-error",target:msg.id,code:429});
                break;
            }
			if(!DIC[msg.target]){
				worker.send({ type: "invite-error", target: msg.id, code: 417 });
				break;
			}
			if(DIC[msg.target].place != 0){
				worker.send({ type: "invite-error", target: msg.id, code: 417 });
				break;
			}
			if(!GUEST_PERMISSION.invite) if(DIC[msg.target].guest){
				worker.send({ type: "invite-error", target: msg.id, code: 422 });
				break;
			}
			if(DIC[msg.target]._invited && DIC[msg.target]._invitedUntil>Date.now()){
				worker.send({ type: "invite-error", target: msg.id, code: 419 });
				break;
			}
			DIC[msg.target]._invited = msg.place;
            DIC[msg.target]._invitedUntil=Date.now()+120000;
            DIC[msg.target]._invitedBy=msg.id;
            DIC[msg.target].send('invited',{
                from:msg.place, sender:msg.id, senderName:DIC[msg.id]&&DIC[msg.id].profile.title,
                title:inviteRoom.title, expires:DIC[msg.target]._invitedUntil
            });
            if(DIC[msg.id])DIC[msg.id].send('friendNotice',{value:'방 초대를 보냈습니다.'});
			break;
		case "room-reserved":
			// Room worker가 RESERVED 등록을 끝낸 뒤 클라이언트에게 접속 지시.
			// Cloudflare 443 gateway에서 빠른 재접속으로 생기는 예약 race를 방지한다.
			if(DIC[msg.target] && msg.preRoom){
				DIC[msg.target].send('preRoom', msg.preRoom);
			}
			break;
		case "room-new":
			if(ROOM[msg.room.id] || !DIC[msg.target]){ // 이미 그런 ID의 방이 있다... 그 방은 없던 걸로 해라.
				worker.send({ type: "room-invalid", room: msg.room });
			}else{
				ROOM[msg.room.id] = new KKuTu.Room(msg.room, msg.room.channel);
			}
			break;
		case "room-come":
			if(ROOM[msg.id] && DIC[msg.target]){
				ROOM[msg.id].come(DIC[msg.target]);
			}else{
				JLog.warn(`Wrong room-come id=${msg.id}&target=${msg.target}`);
			}
			break;
		case "room-spectate":
			if(ROOM[msg.id] && DIC[msg.target]){
				ROOM[msg.id].spectate(DIC[msg.target], msg.pw);
			}else{
				JLog.warn(`Wrong room-spectate id=${msg.id}&target=${msg.target}`);
			}
			break;
		case "room-go":
			if(DIC[msg.target] && DIC[msg.target].place != msg.id){
				if(msg.removed) delete ROOM[msg.id];
				break;
			}
			if(ROOM[msg.id] && DIC[msg.target]){
				ROOM[msg.id].go(DIC[msg.target]);
			}else{
				// 나가기 말고 연결 자체가 끊겼을 때 생기는 듯 하다.
				JLog.warn(`Wrong room-go id=${msg.id}&target=${msg.target}`);
				if(ROOM[msg.id] && ROOM[msg.id].players){
					// 이 때 수동으로 지워준다.
					var x = ROOM[msg.id].players.indexOf(msg.target);
					
					if(x != -1){
						ROOM[msg.id].players.splice(x, 1);
						JLog.warn(`^ OK`);
					}
				}
				if(msg.removed) delete ROOM[msg.id];
			}
			break;
		case "user-publish":
			if(temp = DIC[msg.data.id]){
				for(var i in msg.data){
					temp[i] = msg.data[i];
				}
			}
			break;
		case "room-publish":
			if(temp = ROOM[msg.data.room.id]){
				for(var i in msg.data.room){
					temp[i] = msg.data.room[i];
				}
				temp.password = msg.password;
			}
			KKuTu.publish('room', msg.data);
			break;
		case "room-expired":
			if(msg.create && ROOM[msg.id]){
				for(var i in ROOM[msg.id].players){
					var $c = DIC[ROOM[msg.id].players[i]];
					
					if($c) $c.send('roomStuck');
				}
				delete ROOM[msg.id];
			}
			break;
		case "room-invalid":
			delete ROOM[msg.room.id];
			break;
		default:
			JLog.warn(`Unhandled IPC message type: ${msg.type}`);
	}
});
exports.init = function(_SID, CHAN){
	SID = _SID; channels = CHAN;
	MainDB = require('../Web/db');
	MainDB.ready = function(redis,pgPool){
        // Revoke all game connections whose login was deleted, including other devices.
        setInterval(function(){
            const clients = Object.values(DIC).filter(c => c.accountSession && !c.guest);
            if (!clients.length) return;
            const ids = clients.map(c => c.accountSession);
            MainDB.session.find(['_id', {$in:ids}]).limit(['_id', true]).on(rows => {
                const valid = new Set(rows.map(row => row._id));
                for (const client of clients) {
                    if (!valid.has(client.accountSession) && client.socket) client.socket.close();
                }
            });
        }, 2000);
        Friends = new FriendService(pgPool,DIC,SID,JLog);
        Community = require('./p115-community')(MainDB,DIC,JLog);
        setInterval(function(){
            for(var id in DIC){
                var client=DIC[id];
                if(!client || client.guest || !client.profile)continue;
                if(!Moderation.allowed(client))continue;
                var avatar=ProfileStore.publicAvatar(client.id);
                if((client.profile.customAvatar||'') !== avatar)client.updateProfile({customAvatar:avatar});
            }
        },3000);
		JLog.success("Master DB is ready.");
		
		MainDB.users.update([ 'server', SID ]).set([ 'server', "" ]).on();
		if(Const.IS_SECURED || (Const.WAF && !Const.WAF_GATEWAY)) {
			const options = Secure();
			HTTPS_Server = https.createServer(options)
				.listen(global.test ? (Const.TEST_PORT + 416) : process.env['KKUTU_PORT']);
			Server = new WebSocket.Server({server: HTTPS_Server});
		} else {
			Server = new WebSocket.Server({
				port: global.test ? (Const.TEST_PORT + 416) : process.env['KKUTU_PORT'],
				perMessageDeflate: false
			});
		}
		Server.on('connection', function(socket, info){
			var key = info.url.slice(1);
			var $c;
			
			socket.on('error', function(err){
				JLog.warn("Error on #" + key + " on ws: " + err.toString());
			});
			// 웹 서버
			if(info.headers.host.startsWith(GLOBAL.GAME_SERVER_HOST + ":")){
				if(WDIC[key]) WDIC[key].socket.close();
				WDIC[key] = new KKuTu.WebServer(socket);
				JLog.info(`New web server #${key}`);
				WDIC[key].socket.on('close', function(){
					JLog.alert(`Exit web server #${key}`);
					WDIC[key].socket.removeAllListeners();
					delete WDIC[key];
				});
				return;
			}
			if(Object.keys(DIC).length >= Const.KKUTU_MAX){
				socket.send(`{ "type": "error", "code": "full" }`);
				return;
			}
			var requested=SessionGuard.key(key);
            key=requested.id;
            SessionGuard.lookup(MainDB,key,function(profile){
                if(socket.readyState!==1)return;
                if(requested.required && !SessionGuard.authenticated(profile))return SessionGuard.reject(socket);
                $c = new KKuTu.Client(socket, profile, key);
				$c.admin = GLOBAL.ADMIN.indexOf($c.id) != -1;
				/* Enhanced User Block System [S] */
				$c.remoteAddress = Const.WAF
					? (info.headers['cf-connecting-ip'] || info.headers['x-forwarded-for'] || info.connection.remoteAddress)
					: (GLOBAL.USER_BLOCK_OPTIONS.USE_X_FORWARDED_FOR ? (info.headers['x-forwarded-for'] || info.connection.remoteAddress) : info.connection.remoteAddress);
                $c.legacyRemoteAddress = $c.remoteAddress;
                $c.remoteAddress = ProfileStore.address(info);
                if(!Moderation.allowed($c))return;

				/* Enhanced User Block System [E] */
				
				if(DEVELOP && !Const.TESTER.includes($c.id)){
					$c.sendError(500);
					$c.socket.close();
					return;
				}
				if($c.guest){
					if(KKuTu.NIGHT){
						$c.sendError(440);
						$c.socket.close();
						return;
					}
				}
				/* Enhanced User Block System [S] */
				if(GLOBAL.USER_BLOCK_OPTIONS.USE_MODULE && ((GLOBAL.USER_BLOCK_OPTIONS.BLOCK_IP_ONLY_FOR_GUEST && $c.guest) || !GLOBAL.USER_BLOCK_OPTIONS.BLOCK_IP_ONLY_FOR_GUEST)){
					MainDB.ip_block.findOne([ '_id', $c.legacyRemoteAddress ]).on(function($body){
						if ($body && $body.reasonBlocked) {
							if($body.ipBlockedUntil < Date.now()) {
								MainDB.ip_block.update([ '_id', $c.legacyRemoteAddress ]).set([ 'ipBlockedUntil', 0 ], [ 'reasonBlocked', null ]).on();
								JLog.info(`IP 주소 ${$c.remoteAddress}의 이용제한이 해제되었습니다.`);
							}
							else {
								$c.socket.send(JSON.stringify({
									type: 'error',
									code: 446,
									reasonBlocked: !$body.reasonBlocked ? GLOBAL.USER_BLOCK_OPTIONS.DEFAULT_BLOCKED_TEXT : $body.reasonBlocked,
									ipBlockedUntil: !$body.ipBlockedUntil ? GLOBAL.USER_BLOCK_OPTIONS.BLOCKED_FOREVER : $body.ipBlockedUntil
								}));
								$c.socket.close();
								return;
							}
						}
					});
				}
				/* Enhanced User Block System [E] */
				if($c.isAjae === null){
					$c.sendError(441);
					$c.socket.close();
					return;
				}
				$c.refresh().then(function(ref){
					if(socket.readyState !== 1) return;
					// Only this server can reclaim its own stale presence record.
					if(ref.result === 409 && String(ref.black) === String(SID)) ref.result = 200;
					/* Enhanced User Block System [S] */
					let isBlockRelease = false;
					
					if(ref.blockedUntil < Date.now()) {
						MainDB.users.update([ '_id', $c.id ]).set([ 'blockedUntil', 0 ], [ 'black', null ]).on();
						JLog.info(`사용자 #${$c.id}의 이용제한이 해제되었습니다.`);
						isBlockRelease = true;
					}
					/* Enhanced User Block System [E] */						
					
					/* Enhanced User Block System [S] */
					if(ref.result == 200 || isBlockRelease){
					/* Enhanced User Block System [E] */
						const previous = DIC[$c.id];
						if(previous && previous !== $c){
							previous.sendError(408);
							previous.detach(408);
							previous.socket.terminate();
						}
						DIC[$c.id] = $c;
						DNAME[($c.profile.title || $c.profile.name).replace(/\s/g, "")] = $c.id;
						if(!$c.guest) MainDB.users.update([ '_id', $c.id ]).set([ 'server', SID ]).on();

						if (($c.guest && GLOBAL.GOOGLE_RECAPTCHA_TO_GUEST) || GLOBAL.GOOGLE_RECAPTCHA_TO_USER) {
							$c.socket.send(JSON.stringify({
								type: 'recaptcha',
								siteKey: GLOBAL.GOOGLE_RECAPTCHA_SITE_KEY
							}));
						} else {
							$c.passRecaptcha = true;

							joinNewUser($c);
						}
					} else {
						/* Enhanced User Block System [S] */
						if(ref.blockedUntil) $c.send('error', {
							code: ref.result, message: ref.black, blockedUntil: ref.blockedUntil
						});
						else $c.send('error', {
							code: ref.result, message: ref.black
						});
						/* Enhanced User Block System [E] */
						
						$c._error = ref.result;
						$c.socket.close();
						// JLog.info("Black user #" + $c.id);
					}
				});
			},function(){SessionGuard.reject(socket);});
		});
		Server.on('error', function (err) {
			JLog.warn("Error on ws: " + err.toString());
		});
		KKuTu.init(MainDB, DIC, ROOM, GUEST_PERMISSION, CHAN);
	};
};

function joinNewUser($c) {
	$c.send('welcome', {
		id: $c.id,
		guest: $c.guest,
		guestRoomTitles: $c.guest ? GuestPolicy.TITLES : undefined,
		box: $c.box,
		playTime: $c.data.playTime,
		okg: $c.okgCount,
		users: KKuTu.getUserList(),
		rooms: KKuTu.getRoomList(),
		friends: $c.friends,
		admin: $c.admin,
		nickname: $c.nickname,
		exordial: $c.exordial,
		requireNickname: $c.requireNickname === true,
		test: global.test,
		caj: $c._checkAjae ? true : false
	});
	narrateFriends($c.id, $c.friends, "on");
    if(Friends && !$c.guest)Friends.refresh($c);
	KKuTu.publish('conn', {user: $c.getData()});

	JLog.info("New user #" + $c.id);
}

KKuTu.onClientMessage = function ($c, msg) {
	if (!msg) return;

	// Cloudflare/WAF WebSocket keepalive. Handle this before reCAPTCHA gating.
	if (msg.type === 'heartbeat') {
		$c._lastHeartbeat = Date.now();
		return;
	}
	
	if ($c.passRecaptcha) {
		processClientRequest($c, msg);
	} else {
		if (msg.type === 'recaptcha') {
			Recaptcha.verifyRecaptcha(msg.token, $c.remoteAddress, function (success) {
				if (success) {
					$c.passRecaptcha = true;

					joinNewUser($c);

					processClientRequest($c, msg);
				} else {
					JLog.warn(`Recaptcha failed from IP ${$c.remoteAddress}`);

					$c.sendError(447);
					$c.socket.close();
				}
			});
		}
	}
};

function processClientRequest($c, msg) {
    if(!Moderation.allowed($c))return;
	var stable = true;
	var temp;
	var now = (new Date()).getTime();

	// 최초 닉네임을 정하기 전에는 프로필 설정 외의 게임 동작을 허용하지 않는다.
	if($c.requireNickname && msg.type !== 'updateProfile' && msg.type !== 'setMoremi' && msg.type !== 'refresh'){
		$c.send('nicknameRequired');
		return;
	}
	
	switch (msg.type) {
		case 'adminCommand':
            if($c.admin){
                const previous = Moderation.canBypass($c);
                Moderation.execute($c,msg.value,DIC,KKuTu.publish,MainDB.users,Community.announce);
                if(previous !== Moderation.canBypass($c)){
                    for(const channel in channels){
                        channels[channel].send({type:'chat-bypass',id:$c.id,enabled:Moderation.canBypass($c)});
                    }
                }
            }
            break;
        case 'yell':
            return;
		case 'refresh':
			$c.refresh();
			break;
		case 'displayFilter':
			$c.uncensored = msg.disabled === true;
			break;
		case 'talk':
			if ($c.guest) return $c.sendError(401);
			if (!msg.value) return;
			if (!msg.value.substr) return;
			if (!GUEST_PERMISSION.talk) if ($c.guest) {
				$c.send('error', {code: 401});
				return;
			}
			if(typeof msg.value !== 'string')return;
            if(!Moderation.chat($c,msg.value))return;
			// 관리자 #명령은 채팅이 아니므로 링크 검사 대상에서 제외한다.
			if (!($c.admin && msg.value.charAt(0) == "#") && rejectBlockedChatLink($c, msg.value)) return;
			if ($c.admin) {
				if (!processAdmin($c.id, msg.value)) break;
			}
			const rawChat = msg.value;
			if(!Moderation.canBypass($c)) msg.value = ContentFilter.mask(rawChat);
			checkTailUser($c.id, $c.place, msg);
			if (msg.whisper) {
				msg.whisper.split(',').forEach(v => {
					if (temp = DIC[DNAME[v]]) {
						temp.send('chat', {
							from: $c.profile.title || $c.profile.name,
							profile: $c.profile,
							value: msg.value, rawChat: rawChat, chatBypass: Moderation.canBypass($c)
						});
					} else {
						$c.sendError(424, v);
					}
				});
			} else {
				$c.chat(rawChat);
			}
			break;
		case 'communityList':
		case 'communityRead':
			if(Community) Community.handle($c,msg);
			break;
		case 'friendList':
		case 'friendAdd':
		case 'friendAddRes':
        case 'friendCancel':
        case 'friendDenyAll':
		case 'friendEdit':
		case 'friendRemove':
            if(Friends && !$c.guest)Friends.handle($c,msg);
            break;
		case 'enter':
		case 'setRoom':
			if ($c.guest && (msg.type === 'setRoom' || !msg.id)) {
				if (!GuestPolicy.isAllowedTitle(msg.title)) return $c.sendError(431);
				msg.title = msg.title.trim();
			}
			if (!msg.title) stable = false;
			if (!msg.limit) stable = false;
			if (!msg.round) stable = false;
			if (!msg.time) stable = false;
			if (!msg.opts) stable = false;

			msg.code = false;
			msg.limit = Number(msg.limit);
			msg.mode = Number(msg.mode);
			msg.round = Number(msg.round);
			msg.time = Number(msg.time);

			if (isNaN(msg.limit)) stable = false;
			if (isNaN(msg.mode)) stable = false;
			if (isNaN(msg.round)) stable = false;
			if (isNaN(msg.time)) stable = false;

			if (stable) {
				if (msg.title.length > 20) stable = false;
				if (msg.password.length > 20) stable = false;
				if (msg.limit < 2 || msg.limit > 8) {
					msg.code = 432;
					stable = false;
				}
				if (msg.mode < 0 || msg.mode >= MODE_LENGTH) stable = false;
				if (msg.round < 1 || msg.round > 10) {
					msg.code = 433;
					stable = false;
				}
				if (ENABLE_ROUND_TIME.indexOf(msg.time) == -1) stable = false;
			}
			if (msg.type == 'enter') {
				if (msg.id || stable) $c.enter(msg, msg.spectate);
				else $c.sendError(msg.code || 431);
			} else if (msg.type == 'setRoom') {
				if (stable) $c.setRoom(msg);
				else $c.sendError(msg.code || 431);
			}
			break;
		case 'inviteRes':
            if($c._invited == null || Number($c._invited)!==Number(msg.from) || typeof msg.res!=='boolean')return;
            var invitedRoom=$c._invited,inviteOwner=$c._invitedBy,expires=$c._invitedUntil;
            delete $c._invited;delete $c._invitedBy;delete $c._invitedUntil;
            var roomToJoin=ROOM[invitedRoom];
            if(Date.now()>expires || !roomToJoin || roomToJoin.master!==inviteOwner || roomToJoin.gaming){
                return $c.send('friendNotice',{value:'초대가 만료되었거나 방을 이용할 수 없습니다.'});
            }
            if(!GUEST_PERMISSION.inviteRes && $c.guest)return;
            if(msg.res){
                if($c.place)return $c.send('friendNotice',{value:'로비에서 방 초대를 수락해 주세요.'});
                $c.enter({id:invitedRoom},false,true);
            }else if(DIC[inviteOwner]){
                DIC[inviteOwner].send('friendNotice',{value:'방 초대가 거절되었습니다.'});
            }
            break;
		/* 망할 셧다운제
		case 'caj':
			if(!$c._checkAjae) return;
			clearTimeout($c._checkAjae);
			if(msg.answer == "yes") $c.confirmAjae(msg.input);
			else if(KKuTu.NIGHT){
				$c.sendError(440);
				$c.socket.close();
			}
			break;
		*/
		case 'test':
			checkTailUser($c.id, $c.place, msg);
			break;
		case 'setMoremi':
			// The master owns account settings. Never trust profile objects from clients.
			if($c.guest || !$c.profile || typeof msg.enabled !== 'boolean') return;
			if(!msg.enabled && !ProfileStore.publicAvatar($c.id)){
				return $c.send('moremiSetting', {error:403});
			}
			MainDB.users.update([ '_id', $c.id ]).set([ 'useMoremi', msg.enabled ]).on(function(){
				$c.useMoremi = msg.enabled;
				$c.updateProfile({ useMoremi: msg.enabled });
				$c.send('moremiSetting', { enabled: msg.enabled });
			}, null, function(err){
				JLog.warn('[Moremi] Failed to save user setting: ' + (err && err.message || err));
				$c.send('moremiSetting', { error: 500 });
			});
			break;
		case 'updateProfile':
			if($c.guest || !$c.profile) return;

			var exordialUpdate = (msg.exordial !== undefined && msg.exordial !== null) ? String(msg.exordial).slice(0, 100) : undefined;
			if(msg.nickname !== undefined && msg.nickname !== null){
				var claimedNickname = String(msg.nickname).trim().slice(0, 12);
				MainDB.users.findOne([ '_id', $c.id ]).on(function(row){
					var safeProfile = {};
					if(exordialUpdate !== undefined) safeProfile.exordial = exordialUpdate;
					if(row && row.nickname === claimedNickname){
						var oldName = ($c.profile.title || $c.profile.name || "").replace(/\s/g, "");
						if(oldName && DNAME[oldName] === $c.id) delete DNAME[oldName];
						safeProfile.nickname = claimedNickname;
						$c.requireNickname = row.requireNickname === true;
						DNAME[claimedNickname.replace(/\s/g, "")] = $c.id;
					}
					$c.updateProfile(safeProfile);
				});
			}else if(exordialUpdate !== undefined){
				$c.updateProfile({ exordial: exordialUpdate });
			}
			break;
		default:
			break;
	}
}

KKuTu.onClientClosed = function($c, code, room){
	if(DIC[$c.id] !== $c) return;
	delete DIC[$c.id];
	if(room && channels[room.channel]){
		channels[room.channel].send({type:'disconnect-player', target:$c.id, roomId:room.id});
	}
	if(!$c.guest && code !== 408) MainDB.users.update([ '_id', $c.id ], [ 'server', SID ]).set([ 'server', "" ]).on();
	if($c.profile) delete DNAME[($c.profile.title || $c.profile.name || "").replace(/\s/g, "")];
	if($c.socket) $c.socket.removeAllListeners();
	if($c.friends) narrateFriends($c.id, $c.friends, "off");
	KKuTu.publish('disconn', { id: $c.id });

	JLog.alert("Exit #" + $c.id);
};
