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

var Const = require('../../const');
var StackKill = require('./stack-kill');
var Lizard = require('../../sub/lizard');
var DB;
var DIC;

// 봇은 DB에 가능한 단어가 있으면 인기도(hit)와 관계없이 답한다.
// 가장 높은 단계(4)는 조회된 긴 단어와 긴 한방 단어를 우선한다.
const ROBOT_START_DELAY = [850, 560, 300, 180, 120];
const ROBOT_TYPE_COEF = [160, 105, 55, 30, 20];
const ROBOT_LENGTH_LIMIT = [ 4, 6, 11, 28, Infinity ];
const ROBOT_RETRY_LIMIT = 24;
const RIEUL_TO_NIEUN = [4449, 4450, 4457, 4460, 4462, 4467];
const RIEUL_TO_IEUNG = [4451, 4455, 4456, 4461, 4466, 4469];
const NIEUN_TO_IEUNG = [4455, 4461, 4466, 4469];

exports.init = function(_DB, _DIC){
	DB = _DB;
	DIC = _DIC;
};
exports.getTitle = function(){
	var R = new Lizard.Tail();
	var my = this;
	var l = my.rule;
	var EXAMPLE;
	var eng, ja;
	
	if(!l){
		R.go("undefinedd");
		return R;
	}
	if(!l.lang){
		R.go("undefinedd");
		return R;
	}
	EXAMPLE = Const.EXAMPLE_TITLE[l.lang];
	my.game.dic = {};
	
	switch(Const.GAME_TYPE[my.mode]){
		case 'EKT':
		case 'ESH':
			eng = "^" + String.fromCharCode(97 + Math.floor(Math.random() * 26));
			break;
		case 'KKT':
			my.game.wordLength = 3;
		case 'KKU':
		case 'KSH':
			ja = 44032 + 588 * Math.floor(Math.random() * 18);
			eng = "^[\\u" + ja.toString(16) + "-\\u" + (ja + 587).toString(16) + "]";
			break;
		case 'KAP':
			ja = 44032 + 588 * Math.floor(Math.random() * 18);
			eng = "[\\u" + ja.toString(16) + "-\\u" + (ja + 587).toString(16) + "]$";
			break;
	}
	function tryTitle(h){
		if(h > 50){
			R.go(EXAMPLE);
			return;
		}
		DB.kkutu[l.lang].find(
			[ '_id', new RegExp(eng + ".{" + Math.max(1, my.round - 1) + "}$") ],
			// [ 'hit', { '$lte': h } ],
			(l.lang == "ko") ? [ 'type', Const.KOR_GROUP ] : [ '_id', Const.ENG_ID ]
			// '$where', eng+"this._id.length == " + Math.max(2, my.round) + " && this.hit <= " + h
		).limit(20).on(function($md){
			var list;
			
			if($md.length){
				list = shuffle($md);
				checkTitle(list.shift()._id).then(onChecked);
			
				function onChecked(v){
					if(v) R.go(v);
					else if(list.length) checkTitle(list.shift()._id).then(onChecked);
					else R.go(EXAMPLE);
				}
			}else{
				tryTitle(h + 10);
			}
		});
	}
	function checkTitle(title){
		var R = new Lizard.Tail();
		var i, list = [];
		var len;
		
		/* ���ϰ� �ʹ� �ɸ��ٸ� �ּ��� Ǯ��.
		R.go(true);
		return R;
		*/
		if(title == null){
			R.go(EXAMPLE);
		}else{
			len = title.length;
			for(i=0; i<len; i++) list.push(getAuto.call(my, title[i], getSubChar.call(my, title[i]), 1));
			
			Lizard.all(list).then(function(res){
				for(i in res) if(!res[i]) return R.go(EXAMPLE);
				
				return R.go(title);
			});
		}
		return R;
	}
	tryTitle(10);
	
	return R;
};
exports.roundReady = function(){
	var my = this;
	if(!my.game.title) return;
	
	clearTimeout(my.game.turnTimer);
	my.game.round++;
	my.game.roundTime = my.time * 1000;
	if(my.game.round <= my.round){
		my.game.char = my.game.title[my.game.round - 1];
		my.game.subChar = getSubChar.call(my, my.game.char);
		my.game.chain = [];
		if(my.opts.mission) my.game.mission = getMission(my.rule.lang);
		if(my.opts.sami) my.game.wordLength = 2;
		
		my.byMaster('roundReady', {
			round: my.game.round,
			char: my.game.char,
			subChar: my.game.subChar,
            prefixes: displayPrefixes(my),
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
	if(my.opts.sami) my.game.wordLength = (my.game.wordLength == 3) ? 2 : 3;
	
	my.byMaster('turnStart', {
		turn: my.game.turn,
		char: my.game.char,
		subChar: my.game.subChar,
            prefixes: displayPrefixes(my),
		speed: speed,
		roundTime: my.game.roundTime,
		turnTime: my.game.turnTime,
		mission: my.game.mission,
		wordLength: my.game.wordLength,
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
	var target;
	var score;
	
	if(!my.game.seq) return;
	target = DIC[my.game.seq[my.game.turn]] || my.game.seq[my.game.turn];
	
	if(my.game.loading){
		my.game.turnTimer = setTimeout(my.turnEnd, 100);
		return;
	}
	my.game.late = true;
	if(target) if(target.game){
		score = Const.getPenalty(my.game.chain, target.game.score);
		target.game.score += score;
	}
	if(my.opts.unknown){
		my.byMaster('turnEnd', {
			ok: false,
			target: target ? target.id : null,
			score: score
		}, true);
		my.game._rrt = setTimeout(my.roundReady, 3000);
	}else{
		getAuto.call(my, my.game.char, my.game.subChar, 3).then(function(words){
			my.byMaster('turnEnd', {
				ok: false,
				target: target ? target.id : null,
				score: score,
				hints: (words || []).map(function(w){ return w && w._id; }).filter(Boolean).slice(0, 9)
			}, true);
			my.game._rrt = setTimeout(my.roundReady, 3000);
		});
	}
	clearTimeout(my.game.robotTimer);
};
function isUnknownWord(text){
    return typeof text === 'string' && /^[\u1100-\u11ff\u3131-\u318e\ua960-\ua97c\uac00-\ud7a3\ud7b0-\ud7c6\ud7cb-\ud7fbA-Za-z0-9+*/.\-]+$/.test(text);
}
exports.submit = function(client, text){
	var score, l, t;
	var my = this;
	var tv = (new Date()).getTime();
	var submittedGame = my.game, submittedChain = my.game.chain, submittedAt = my.game.turnAt, submittedTurn = my.game.turn;
	function currentSubmission(){return my.game === submittedGame && my.game.chain === submittedChain && !my.game.late && my.game.turnAt === submittedAt && my.game.turn === submittedTurn;}
	var mgt = my.game.seq[my.game.turn];
	
	if(!mgt) return;
	if(!mgt.robot) if(mgt != client.id) return;
	if(!my.game.char) return;
    if(my.opts.unknown && !isUnknownWord(text))return client.publish('turnError',{code:488,value:text},true);
	
	if(!isChainable(text, my.mode, my.game.char, my.game.subChar)){
		if(client.robot) return my.readyRobot(client);
		return client.chat(text);
	}
	text = text.replace(/\s/g, '');
	if(/[\uD800-\uDFFF]/.test(text)) return client.publish('turnError', { code: 404, value: text }, true);
	if(my.game.chain.indexOf(text) != -1) return client.publish('turnError', { code: 409, value: text }, true);
	
	l = my.rule.lang;
	my.game.loading = true;
	function onDB($doc){
		if(my.opts.stackkill && !currentSubmission()) return;
		if(!my.game.chain) return;
		var preChar = getChar.call(my, text);
		var preSubChar = getSubChar.call(my, preChar);
		var firstMove = my.game.chain.length < 1;
		
		function preApproved(){
			function approved(knockout){
				if(my.game.late) return;
				if(!my.game.chain) return;
				if(!my.game.dic) return;
				
				my.game.loading = false;
				my.game.late = true;
				clearTimeout(my.game.turnTimer);
				t = tv - my.game.turnAt;
				score = my.getScore(text, t);
				my.game.dic[text] = (my.game.dic[text] || 0) + 1;
				my.game.chain.push(text);
				my.game.roundTime -= t;
				my.game.char = preChar;
				my.game.subChar = preSubChar;
				client.game.score += score;
				client.publish('turnEnd', {
					ok: true,
					value: text,
					mean: $doc.mean,
					theme: $doc.theme,
					wc: $doc.type,
					score: score,
					bonus: (my.game.mission === true) ? score - my.getScore(text, t, true) : 0,
					baby: $doc.baby,
                    knockout: knockout === true
				}, true);
				if(my.game.mission === true){
					my.game.mission = getMission(my.rule.lang);
				}
				setTimeout(my.turnNext, my.game.turnTime / 6);
				if(!client.robot && !my.opts.unknown){
					client.invokeWordPiece(text, 1);
					DB.kkutu[l].update([ '_id', text ]).set([ 'hit', $doc.hit + 1 ]).on();
				}
			}
            // A knockout has no dictionary reply, even if previously played words are allowed.
            // Stack-kill protection additionally excludes all words used this round.
            var protect = my.opts.stackkill;
            if(protect || (!my.opts.unknown && !firstMove && !my.opts.manner)){
                var query = StackKill.query(my, preChar, preSubChar, text, Const,
                    koreanPrefixes.call(my, preChar, preSubChar), !protect);
                if(!query) return protect ? denied(483) : approved();
                var finished = false;
                var checkTimer = setTimeout(function(){finish(null, true);}, 4000);
                function finish(words, failed){
                    if(finished) return;finished = true;clearTimeout(checkTimer);
                    if(!currentSubmission()) return;
                    if(!protect) return approved(!failed && Array.isArray(words) && !words.length);
                    if(failed) denied(486);
                    else if(words && words.length) approved();
                    else denied(487);
                }
                DB.kkutu[l].find.apply(DB.kkutu[l], query).limit(1).on(function(words){
                    finish(words, false);
                }, null, function(){finish(null, true);});
                return;
            }
			if(my.opts.unknown){
				if(my.opts.manner){
					var validNext = isUnknownWord(preChar);
					if(!validNext) return denied(403);
				}
				approved();
			}else if(firstMove || my.opts.manner) getAuto.call(my, preChar, preSubChar, 1).then(function(w){
				if(w) approved();
				else{
					my.game.loading = false;
					client.publish('turnError', { code: firstMove ? 402 : 403, value: text }, true);
					if(client.robot) setTimeout(function(){
						if(!my.game.late) my.readyRobot(client);
					}, 25);
				}
			});
			else approved();
		}
		function denied(code){
			my.game.loading = false;
			client.publish('turnError', { code: code || 404, value: text }, true);
			if(client.robot){
				setTimeout(function(){ if(!my.game.late) my.readyRobot(client); }, 25);
			}
		}
		if(my.opts.unknown){
			if($doc) denied(410);
			else{
				$doc = { mean: "���� ����", theme: "", type: "unknown", hit: 0, baby: 0, flag: 0 };
				preApproved();
			}
		}else if($doc){
			if(!my.opts.injeong && ($doc.flag & Const.KOR_FLAG.INJEONG)) denied();
			else if(my.opts.strict && (!$doc.type.match(Const.KOR_STRICT) || $doc.flag >= 4)) denied(406);
			else if(my.opts.loanword && ($doc.flag & Const.KOR_FLAG.LOANWORD)) denied(405);
			else preApproved();
		}else{
			denied();
		}
	}
	function isChainable(){
		var type = Const.GAME_TYPE[my.mode];
		var char = my.game.char, subChar = my.game.subChar;
		var l = char.length;
		
		if(!text) return false;
		if(type === 'KKU'){
            return koreanPrefixes.call(my, char, subChar).some(prefix =>
                text.length > prefix.length && text.startsWith(prefix));
        }
        if(text.length <= l) return false;
		if(my.game.wordLength && text.length != my.game.wordLength) return false;
		if(type == "KAP" || l === 1){
            const edge = type === "KAP" ? text.slice(-1) : text[0];
            return koreanPrefixes.call(my, char, subChar).includes(edge);
        }
		switch(l){
			case 2: return (text.substr(0, 2) == char);
			case 3: return (text.substr(0, 3) == char) || (text.substr(0, 2) == char.slice(1));
			default: return false;
		}
	}
	if(my.opts.unknown){
		DB.kkutu[l].findOne([ '_id', text ]).on(onDB);
	}else{
		DB.kkutu[l].findOne([ '_id', text ],
			(l == "ko") ? [ 'type', Const.KOR_GROUP ] : [ '_id', Const.ENG_ID ]
		).on(onDB);
	}
};
exports.getScore = function(text, delay, ignoreMission){
	var my = this;
	var tr = 1 - delay / my.game.turnTime;
	var score, arr;
	
	if(!text || !my.game.chain || !my.game.dic) return 0;
	score = Const.getPreScore(text, my.game.chain, tr);
	
	if(my.game.dic[text]) score *= 15 / (my.game.dic[text] + 15);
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
	var originalChar = my.game.char;
	var gameType = Const.GAME_TYPE[my.mode];
	var reverse = gameType == 'KAP';
	var done = robot._done || (robot._done = []);
	var prefix = my.game.char;

	function active(){
		return my.game && my.game.chain && !my.game.late &&
			my.game.turnAt === turnAt && my.game.turn === turn &&
			my.game.char === originalChar && my.game.seq[turn] === robot;
	}
	function send(text){
		if(!active() || done.includes(text)) return;
		done.push(text);
		// The lookup runs during the typing delay, not before it.
		var elapsed = Date.now() - turnAt;
		var target = ROBOT_START_DELAY[level] + (robot._robotGaveUp ? 0 : text.length) * ROBOT_TYPE_COEF[level];
		var available = Math.min(my.game.turnTime, my.game.roundTime || my.game.turnTime);
		var delay = Math.max(0, Math.min(target, available - 150) - elapsed);
		clearTimeout(my.game.robotTimer);
		my.game.robotTimer = setTimeout(function(){
			if(!active()) return;
			if(robot._robotGaveUp) my.byMaster('turnError', {value: text}, true);
			else my.turnRobot(robot, text);
		}, delay);
	}
	function giveUp(){
		if(robot._robotGaveUp || !active()) return;
		robot._robotGaveUp = reverse ? `T.T …${prefix}` : `${prefix}… T.T`;
		send(robot._robotGaveUp);
	}
	if(!active()) return;
	if(done.length >= ROBOT_RETRY_LIMIT) return giveUp();

	// '아무거나' 모드는 DB에 없는 단어를 사용해야 정상이다.
	if(my.opts.unknown){
		var length = gameType == 'KKT' ? Math.max(1, (my.game.wordLength || 3) - 1) :
			[ 2, 4, 7, 12, 20 ][level];
		var generated = '';
		for(var i=0; i<length; i++){
			if(my.game.mission && i === 0) generated += my.game.mission;
			else if(my.rule.lang == 'ko') generated += String.fromCharCode(0xAC00 + Math.floor(Math.random() * 11172));
			else generated += String.fromCharCode(97 + Math.floor(Math.random() * 26));
		}
		send(reverse ? generated + prefix : prefix + generated);
		return;
	}

	getAuto.call(my, my.game.char, my.game.subChar, 2).then(function(list){
		if(!active()) return;
		list = (list || []).filter(function(w){
			return w && typeof w._id === 'string' &&
				!done.includes(w._id) && !my.game.chain.includes(w._id);
		});
		if(!list.length) return giveUp();
		list.sort(function(a, b){
			return b._id.length - a._id.length || (b.hit || 0) - (a.hit || 0);
		});

		var style = robot.style || "balanced";
		var fitting = list.filter(function(w){ return w._id.length <= ROBOT_LENGTH_LIMIT[level]; });
		if(!fitting.length) fitting = list;
		if(style === "long") return send(fitting[0]._id);
		if(style === "attack"){
			// Pick rare endings before length. A longer word wins only within the same threat level.
			var endings = new Map();
			fitting.forEach(function(entry){
				var word = entry._id, char = getChar.call(my, word);
				if(!char) return;
				var item = endings.get(char);
				if(!item) endings.set(char, {word: word, char: char, frequency: 1});
				else {
					item.frequency++;
					if(word.length > item.word.length) item.word = word;
				}
			});
			var checks = Array.from(endings.values()).sort(function(a,b){
				return a.frequency - b.frequency || a.word.length - b.word.length;
			}).slice(0, [6, 8, 10, 12, 16][level]);
			if(!checks.length) return send(fitting[0]._id);
			var canFinish = !my.opts.manner && !my.opts.stackkill && my.game.chain.length > 0;
			var prefixes = new Set(), filters, patterns = [];
			checks.forEach(function(check){
				var sub = getSubChar.call(my, check.char);
				var keys = koreanPrefixes.call(my, check.char, sub);
				var args = StackKill.query(my, check.char, sub, check.word, Const, keys);
				if(!args) return;
				check.pattern = args[0][1];
				check.keys = keys;
				check.count = 0;
				keys.forEach(function(key){ prefixes.add(key); });
				patterns.push(check.pattern.source);
				filters = args.slice(2);
			});
			if(!patterns.length) return send(checks[0].word);
			// One query for all candidate replies. Only IDs are needed, never definitions.
			var union = patterns.join('|');
			if(gameType === 'KSH' || gameType === 'KKU' || gameType === 'KKT' || gameType === 'ESH'){
				var suffix = gameType === 'KKT' ? patterns[0].slice(patterns[0].lastIndexOf(')') + 1) : gameType === 'ESH' ? '.{3}' : '.';
				union = StackKill.prefixPattern(Array.from(prefixes)).slice(0,-1) + suffix;
			}
			var db = DB.kkutu[my.rule.lang];
			var args = [['_id',new RegExp(union)], ['_id',{'$nin':my.game.chain.slice()}]].concat(filters);
			var query = db.find.apply(db,args);
			var grouped = typeof query.countByEdge === 'function';
			if(grouped) query.countByEdge(gameType === 'KAP', gameType === 'KKU' || gameType === 'EKT' ? 4 : 1);
			else query.limit(['_id',true]).limit(8193);
			query.on(function(rows){
				if(!active()) return;
				var best;
				if(Array.isArray(rows) && (grouped || rows.length < 8193)){
					checks.forEach(function(check){
						if(!check.pattern) return;
						for(var i=0; i<rows.length; i++){
							var reply = rows[i]._id;
							if(grouped){
								var matches = gameType === 'KKU' || gameType === 'EKT' ?
									check.pattern.test(reply) : check.keys.includes(reply);
								if(matches) check.count += Number(rows[i].total);
							}else if(reply !== check.word && check.pattern.test(reply)) check.count++;
						}
						if(grouped && check.pattern.test(check.word)) check.count--;
						if(check.count <= 0 && !canFinish) return;
						if(!best || check.count < best.count ||
							(check.count === best.count && check.word.length > best.word.length)) best = check;
					});
				}
				// Incomplete counts must not be treated as verified knockouts.
				send(best ? best.word : checks[0].word);
			}, null, function(){ if(active()) send(checks[0].word); });
			return;
		}

		// Balanced bots mix common answers with longer ones, even at the highest difficulty.
		var selected;
		if(level < 2 || Math.random() < 0.6){
			fitting.sort(function(a,b){return (b.hit || 0) - (a.hit || 0);});
		}
		var pool = Math.min([20,12,10,6,4][level], fitting.length);
		selected = fitting[Math.floor(Math.random() * pool)];
		send(selected._id);
	});
};
function getMission(l){
	var arr = (l == "ko") ? Const.MISSION_ko : Const.MISSION_en;
	
	if(!arr) return "-";
	return arr[Math.floor(Math.random() * arr.length)];
}
function getAuto(char, subc, type, excludeWord){
	/* type
		0 ������ �ܾ� �ϳ�
		1 ���� ����
		2 �ܾ� ���
	*/
	var my = this;
	var R = new Lizard.Tail();
	var gameType = Const.GAME_TYPE[my.mode];
	var adv, adc;
	var key = gameType + "_" + keyByOptions(my.opts);
	var MAN = DB.kkutu_manner[my.rule.lang];
	var bool = type == 1;
	
	adc = koreanPrefixes.call(my, char, subc).join('|');
	switch(gameType){
		case 'KKU':
            adv = StackKill.prefixPattern(koreanPrefixes.call(my, char, subc));
            break;
        case 'EKT':
            adv = `^(${adc})..`;
			break;
		case 'KSH':
			adv = `^(${adc}).`;
			break;
		case 'ESH':
			adv = `^(${adc})...`;
			break;
		case 'KKT':
			adv = `^(${adc}).{${my.game.wordLength-1}}$`;
			break;
		case 'KAP':
			adv = `.(${adc})$`;
			break;
	}
	if(!char){
		console.log(`Undefined char detected! key=${key} type=${type} adc=${adc}`);
	}
	if(gameType === 'KKU' || my.opts.robloxdueum || my.opts.freedueum){
        produce();
        return R;
    }
	MAN.findOne([ '_id', char || "��" ]).on(function($mn){
		if($mn && bool && (!my.game.chain || !my.game.chain.length)){
			if($mn[key] == null) produce();
			else R.go($mn[key]);
		}else{
			produce();
		}
	});
	function produce(){
		var aqs = [[ '_id', new RegExp(adv) ]];
		var aft;
		var lst;
		
		if(!my.opts.injeong) aqs.push([ 'flag', { '$nand': Const.KOR_FLAG.INJEONG } ]);
		if(my.rule.lang == "ko"){
			if(my.opts.loanword) aqs.push([ 'flag', { '$nand': Const.KOR_FLAG.LOANWORD } ]);
			if(my.opts.strict) aqs.push([ 'type', Const.KOR_STRICT ], [ 'flag', { $lte: 3 } ]);
			else aqs.push([ 'type', Const.KOR_GROUP ]);
		}else{
			aqs.push([ '_id', Const.ENG_ID ]);
		}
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
			case 3: // Timed-out turn: up to nine valid hints.
				aft = function($md){
					R.go($md.filter(function(w){
                    return w && typeof w._id === 'string' && Array.from(w._id).length <= 10;
                }).slice(0, 9));
				};
				break;
		}
		var exclusions = my.game.chain ? my.game.chain.slice() : [];
		if(excludeWord) exclusions.push(excludeWord);
		if(exclusions.length) aqs.push([ '_id', { '$nin': exclusions } ]);
		var search = DB.kkutu[my.rule.lang].find.apply(this, aqs);
		var attacking = type === 2 && my.game.seq && my.game.seq[my.game.turn] && my.game.seq[my.game.turn].style === "attack";
		if(type == 3) search.sort([ 'hit', -1 ]);
		if(type == 2){
			var current = my.game.seq && my.game.seq[my.game.turn];
			var robotLevel = current && current.robot ? Math.max(0, Math.min(4, Number(current.level) || 0)) : 0;
			// 3~4단계는 DB에서 긴 단어를 직접 우선 조회한다.
			if(current && (current.style === "long" || (robotLevel >= 3 && current.style !== "attack"))) search.sort([ 'length(_id)', -1 ]);
			else if(attacking) search.limit(['hit', true]);
			else search.sort([ 'hit', -1 ]);
		}
		search.limit(bool ? 1 : (type == 3 ? 256 : (type == 2 ? (attacking ? 1600 : 400) : 123))).on(function($md){
			if(gameType !== 'KKU' && !my.opts.robloxdueum && !my.opts.freedueum && (!my.game.chain || !my.game.chain.length)) forManner($md);
			aft($md);
		});
		function forManner(list){
			lst = list;
			MAN.upsert([ '_id', char ]).set([ key, lst.length ? true : false ]).on(null, null, onFail);
		}
		function onFail(){
			MAN.createColumn(key, "boolean").on(function(){
				forManner(lst);
			});
		}
	}
	return R;
}
function keyByOptions(opts){
	var arr = [];
	
	if(opts.injeong) arr.push('X');
	if(opts.loanword) arr.push('L');
	if(opts.strict) arr.push('S');

	return arr.join('');
}
function shuffle(arr){
	var i, r = [];
	
	for(i in arr) r.push(arr[i]);
	r.sort(function(a, b){ return Math.random() - 0.5; });
	
	return r;
}
function getChar(text){
	var my = this;
	
	switch(Const.GAME_TYPE[my.mode]){
		case 'KKU': return text.slice(-3);
		case 'EKT': return text.slice(text.length - 3);
		case 'ESH':
		case 'KKT':
		case 'KSH': return text.slice(-1);
		case 'KAP': return text.charAt(0);
	}
};
// A two-syllable ending must also allow a two-syllable prefix.
function displayPrefixes(room){
    const type = Const.GAME_TYPE[room.mode];
    if(type !== 'KKU' && (!room.opts.freedueum || room.rule.lang !== 'ko')) return;
    const prefixes = koreanPrefixes.call(room, room.game.char, room.game.subChar);
    if(type === 'KKU' || prefixes.length > 1) return prefixes;
}
function koreanPrefixes(char, subChar){
    const options = new Set([char]);
    if(subChar) options.add(subChar);
    for(const prefix of [...options]){
        if(this.opts.freedueum){
            const code = prefix.charCodeAt(0) - 0xAC00;
            const initial = Math.floor(code / 588);
            if(initial === 5 || initial === 2){
                // Keep the vowel, final consonant and remaining syllables.
                const alternatives = initial === 5 ? [2, 11] : [11, 5];
                const change = target => String.fromCharCode(0xAC00 + target * 588 + code % 588) + prefix.slice(1);
                for(const target of alternatives) options.add(change(target));
            }
            continue;
        }
        if(prefix.length < 2) continue;
        const changed = getSubChar.call(this, prefix[0]);
        if(changed) options.add(changed + prefix.slice(1));
    }
    return [...options];
}
function getSubChar(char){
	var my = this;
	var r;
	var c = char.charCodeAt();
	var k;
	var ca, cb, cc;
	
	switch(Const.GAME_TYPE[my.mode]){
		case "EKT":
			if(char.length > 2) r = char.slice(1);
			break;
		case "KKU":
			if(char.length === 3) return char.slice(1);
		case "KKT": case "KSH": case "KAP":
			k = c - 0xAC00;
			if(k < 0 || k > 11171) break;
			ca = [ Math.floor(k/28/21), Math.floor(k/28)%21, k%28 ];
			cb = [ ca[0] + 0x1100, ca[1] + 0x1161, ca[2] + 0x11A7 ];
			cc = false;
			if(cb[0] == 4357){ // ������ ��, ��
				cc = true;
				if(my.opts.freedueum || RIEUL_TO_NIEUN.includes(cb[1])) cb[0] = 4354;
				else if(my.opts.robloxdueum || RIEUL_TO_IEUNG.includes(cb[1])) cb[0] = 4363;
				else cc = false;
			}else if(cb[0] == 4354){ // ������ ��
				if(my.opts.freedueum || NIEUN_TO_IEUNG.includes(cb[1])){
					cb[0] = 4363;
					cc = true;
				}
			}
			if(cc){
				cb[0] -= 0x1100; cb[1] -= 0x1161; cb[2] -= 0x11A7;
				r = String.fromCharCode(((cb[0] * 21) + cb[1]) * 28 + cb[2] + 0xAC00);
			}
			break;
		case "ESH": default:
			break;
	}
	return r;
}