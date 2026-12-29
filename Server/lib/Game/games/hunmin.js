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

﻿var Const = require('../../const');
var Lizard = require('../../sub/lizard');
var DB;
var DIC;

const ROBOT_START_DELAY = [850, 560, 300, 180, 120];
const ROBOT_TYPE_COEF = [160, 105, 55, 30, 20];
const ROBOT_LENGTH_LIMIT = [ 4, 6, 11, 28, Infinity ];
// ㄱ, ㄴ, ㄷ, ㅁ, ㅂ, ㅅ, ㅇ, ㅈ, ㅊ, ㅌ, ㅍ, ㅎ
const HUNMIN_LIST = [ 4352, 4354, 4355, 4358, 4359, 4361, 4363, 4364, 4366, 4368, 4369, 4370 ];

exports.init = function(_DB, _DIC){
	DB = _DB;
	DIC = _DIC;
};
exports.getTitle = function(){
	var R = new Lizard.Tail();
	var my = this;
	
	my.game.done = [];
	setTimeout(function(){
		R.go("①②③④⑤⑥⑦⑧⑨⑩");
	}, 500);
	return R;
};
exports.roundReady = function(){
	var my = this;
	
	clearTimeout(my.game.turnTimer);
	my.game.round++;
	my.game.roundTime = my.time * 1000;
	if(my.game.round <= my.round){
		my.game.theme = getTheme(2, my.game.done);
		my.game.chain = [];
		if(my.opts.mission) my.game.mission = getMission(my.game.theme);
		my.game.done.push(my.game.theme);
		my.byMaster('roundReady', {
			round: my.game.round,
			theme: my.game.theme,
			mission: my.game.mission
		}, true);
		my.game.turnTimer = setTimeout(my.turnStart, my.getRoundReadyDelay());
	}else{
		my.roundEnd();
	}
};
exports.turnStart = function(force){
	var my = this;
	var speed;
	var si;
	
	if(!my.game.chain) return;
	my.game.roundTime = Math.min(my.game.roundTime, Math.max(10000, 150000 - my.game.chain.length * 1500));
	speed = my.getTurnSpeed(my.game.roundTime);
	clearTimeout(my.game.turnTimer);
	clearTimeout(my.game.robotTimer);
	my.game.late = false;
	my.game.turnTime = 15000 - 1400 * speed;
	my.game.turnAt = (new Date()).getTime();
	my.byMaster('turnStart', {
		turn: my.game.turn,
		speed: speed,
		roundTime: my.game.roundTime,
		turnTime: my.game.turnTime,
		mission: my.game.mission,
		seq: force ? my.game.seq : undefined
	}, true);
	my.game.turnTimer = setTimeout(my.turnEnd, Math.min(my.game.roundTime, my.game.turnTime + 100));
	if(si = my.game.seq[my.game.turn]) if(si.robot){
		si._done = [];
		si._robotGaveUp = false;
		my.readyRobot(si);
	}
};
exports.turnEnd = function(){
	var my = this;
	var target = DIC[my.game.seq[my.game.turn]] || my.game.seq[my.game.turn];
	var score;
	
	if(my.game.loading){
		my.game.turnTimer = setTimeout(my.turnEnd, 100);
		return;
	}
	if(!my.game.theme) return;
	
	my.game.late = true;
	if(target) if(target.game){
		score = Const.getPenalty(my.game.chain, target.game.score);
		target.game.score += score;
	}
	getAuto.call(my, my.game.theme, 3).then(function(words){
		my.byMaster('turnEnd', {
			ok: false,
			target: target ? target.id : null,
			score: score,
			hints: (words || []).map(function(w){ return w && w._id; }).filter(Boolean).slice(0, 9)
		}, true);
		my.game._rrt = setTimeout(my.roundReady, 3000);
	});
	clearTimeout(my.game.robotTimer);
};
exports.submit = function(client, text, data){
	var score, l = 'ko', t;
	var my = this;
	var tv = (new Date()).getTime();
	var mgt = my.game.seq[my.game.turn];
	
	if(!mgt) return;
	if(!mgt.robot) if(mgt != client.id) return;
	if(!my.game.theme) return;
	if(isChainable(text, my.game.theme)){
		if(my.game.chain.indexOf(text) == -1){
			my.game.loading = true;
			function onDB($doc){
				function preApproved(){
					if(my.game.late) return;
					if(!my.game.chain) return;
					
					my.game.loading = false;
					my.game.late = true;
					clearTimeout(my.game.turnTimer);
					t = tv - my.game.turnAt;
					score = my.getScore(text, t);
					my.game.chain.push(text);
					my.game.roundTime -= t;
					client.game.score += score;
					client.publish('turnEnd', {
						ok: true,
						value: text,
						mean: $doc.mean,
						theme: $doc.theme,
						wc: $doc.type,
						score: score,
						bonus: (my.game.mission === true) ? score - my.getScore(text, t, true) : 0
					}, true);
					if(my.game.mission === true){
						my.game.mission = getMission(my.game.theme);
					}
					setTimeout(my.turnNext, my.game.turnTime / 6);
					if(!client.robot){
						client.invokeWordPiece(text, 1);
					}
				}
				function denied(code){
					my.game.loading = false;
					client.publish('turnError', { code: code || 404, value: text }, true);
				if(client.robot) setTimeout(function(){
					if(!my.game.late) my.readyRobot(client);
				}, 25);
				}
				if($doc){
					if(!my.opts.injeong && ($doc.flag & Const.KOR_FLAG.INJEONG)) denied();
					else if(my.opts.strict && (!$doc.type.match(Const.KOR_STRICT) || $doc.flag >= 4)) denied(406);
					else if(my.opts.loanword && ($doc.flag & Const.KOR_FLAG.LOANWORD)) denied(405);
					else preApproved();
				}else{
					denied();
				}
			}
			DB.kkutu[l].findOne([ '_id', text ], [ 'type', Const.KOR_GROUP ]).on(onDB);
		}else{
			client.publish('turnError', { code: 409, value: text }, true);
		}
	}else{
		client.chat(text);
	}
};
exports.getScore = function(text, delay, ignoreMission){
	var my = this;
	var tr = 1 - delay / my.game.turnTime;
	var score = Const.getPreScore(text, my.game.chain, tr);
	var arr;
	
	if(!ignoreMission) if(arr = text.match(new RegExp(my.game.mission, "g"))){
		score += score * 0.5 * arr.length;
		my.game.mission = true;
	}
	return Math.round(score);
};
exports.readyRobot = function(robot){
	var my = this;
	var level = Math.max(0, Math.min(4, Number(robot.level) || 0));
	var turnAt = my.game.turnAt;
	var turn = my.game.turn;
	var theme = my.game.theme;
	var done = robot._done || (robot._done = []);
	function active(){
		return my.game && my.game.chain && !my.game.late &&
			my.game.turnAt === turnAt && my.game.turn === turn &&
			my.game.theme === theme && my.game.seq[turn] === robot;
	}
	function send(text){
		if(!active() || done.includes(text)) return;
		if(text.indexOf('T.T') !== -1) robot._robotGaveUp = text;
		done.push(text);
		// The lookup runs during the typing delay, not before it.
		var elapsed = Date.now() - turnAt;
		var length = robot._robotGaveUp ? 0 : text.length;
		var target = ROBOT_START_DELAY[level] + length * ROBOT_TYPE_COEF[level];
		var available = Math.min(my.game.turnTime, my.game.roundTime || my.game.turnTime);
		var delay = Math.max(0, Math.min(target, available - 150) - elapsed);
		clearTimeout(my.game.robotTimer);
		my.game.robotTimer = setTimeout(function(){
			if(!active()) return;
			if(robot._robotGaveUp) my.byMaster('turnError', {value: text}, true);
			else my.turnRobot(robot, text);
		}, delay);
	}
	if(done.length >= 24 || robot._robotGaveUp) return;
	getAuto.call(my, my.game.theme, 2).then(function(list){
		if(!active()) return;
		list = (list || []).filter(function(w){
			return w && typeof w._id === 'string' && !done.includes(w._id) && !my.game.chain.includes(w._id);
		});
		if(!list.length) return send(`${theme}… T.T`);
		list.sort(function(a,b){ return b._id.length - a._id.length || (b.hit || 0) - (a.hit || 0); });
		var fitting = list.filter(function(w){ return w._id.length <= ROBOT_LENGTH_LIMIT[level]; });
		if(!fitting.length) fitting = list;
		var selected;
		if(robot.style === "long") selected = fitting[0];
		else if(robot.style === "attack"){
			fitting.sort(function(a,b){ return (b.hit || 0) - (a.hit || 0); });
			selected = fitting[0];
		}
		else if(level === 4) selected = fitting[Math.floor(Math.random() * Math.min(5, fitting.length))];
		else if(level === 3) selected = fitting[Math.floor(Math.random()*Math.min(4, fitting.length))];
		else if(level === 2) selected = fitting[Math.floor(Math.random()*Math.min(12, fitting.length))];
		else{
			fitting.sort(function(a,b){return (b.hit || 0) - (a.hit || 0);});
			selected = fitting[Math.floor(Math.random()*Math.min(level ? 12 : 20, fitting.length))];
		}
		send(selected._id);
	});
};

function isChainable(text, theme){
	return toRegex(theme).exec(text) != null;
}
function toRegex(theme){
	var arg = theme.split('').map(toRegexText).join('');
	
	return new RegExp(`^(${arg})$`);
}
function toRegexText(item){
	var c = item.charCodeAt();
	var a = 44032 + 588 * (c - 4352), b = a + 587;
	
	return `[\\u${a.toString(16)}-\\u${b.toString(16)}]`;
}
function getMission(theme){
	var flag;
	
	if(!theme) return;
	if(Math.random() < 0.5) flag = 0;
	else flag = 1;
	
	return String.fromCharCode(44032 + 588 * (theme.charCodeAt(flag) - 4352));
}
function getAuto(theme, type){
	/* type
		0 무작위 단어 하나
		1 존재 여부
		2 단어 목록
	*/
	var my = this;
	var R = new Lizard.Tail();
	var bool = type == 1;
	
	var aqs = [[ '_id', toRegex(theme) ]];
	var aft;
	var raiser;
	var lst = false;
	
	if(!my.opts.injeong) aqs.push([ 'flag', { '$nand': Const.KOR_FLAG.INJEONG } ]);
	if(my.opts.loanword) aqs.push([ 'flag', { '$nand': Const.KOR_FLAG.LOANWORD } ]);
	if(my.opts.strict) aqs.push([ 'type', Const.KOR_STRICT ], [ 'flag', { $lte: 3 } ]);
	else aqs.push([ 'type', Const.KOR_GROUP ]);
	if(my.game.chain) aqs.push([ '_id', { '$nin': my.game.chain } ]);
	raiser = DB.kkutu[my.rule.lang].find.apply(this, aqs);
	if(type == 2){
		var current = my.game.seq && my.game.seq[my.game.turn];
		var robotLevel = current && current.robot ? Math.max(0, Math.min(4, Number(current.level) || 0)) : 0;
		raiser.sort([ (current && (current.style === 'long' || (robotLevel >= 3 && current.style !== 'attack'))) ? 'length(_id)' : 'hit', -1 ]);
	}
	if(type == 3) raiser.sort([ 'hit', -1 ]);
	raiser.limit(bool ? 1 : (type == 3 ? 256 : (type == 2 ? 400 : 123)));
	switch(type){
		case 0:
		default:
			aft = function($md){
				R.go($md[Math.floor(Math.random() * $md.length)]);
			};
			break;
		case 1:
			aft = function($md){
				R.go($md.length ? true : false);
			};
			break;
		case 2:
			aft = function($md){
				R.go($md);
			};
			break;
		case 3: // Timed-out turn: up to nine hints.
			aft = function($md){
				R.go($md.filter(function(w){
                    return w && typeof w._id === 'string' && Array.from(w._id).length <= 10;
                }).slice(0, 9));
			};
			break;
	}
	raiser.on(aft);
	
	return R;
}
function getTheme(len, ex){
	var res = "";
	var c, d;
	
	while(len > 0){
		c = String.fromCharCode(HUNMIN_LIST[Math.floor(Math.random() * HUNMIN_LIST.length)]);
		if(ex.includes(d = res + c)) continue;
		res = d;
		len--;
	}
	return res;
}