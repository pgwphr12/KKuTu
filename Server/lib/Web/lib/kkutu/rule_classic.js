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

function classicPrompt(data, wordLength){
    if(!data.prefixes) return getCharText(data.char, data.subChar, wordLength);
    if(MODE[$data.room.mode] === 'KKU') return data.prefixes.join(' / ');
    return getCharText(data.char, data.prefixes.slice(1).join(', '), wordLength);
}
$lib.Classic.roundReady = function(data){
	var i, len = $data.room.game.title.length;
	var $l;
	
	clearBoard();
	$data._roundTime = $data.room.time * 1000;
	$stage.game.display.html(classicPrompt(data));
	$stage.game.chain.show().html($data.chain = 0);
	if($data.room.opts.mission){
		$stage.game.items.show().css('opacity', 1).html($data.mission = data.mission);
	}
	if(MODE[$data.room.mode] == "KAP"){
		$(".jjoDisplayBar .graph-bar").css({ 'float': "right", 'text-align': "left" });
	}
	drawRound(data.round);
	playSound('round_start');
	recordEvent('roundReady', { data: data });
};
$lib.Classic.turnStart = function(data){
	$data.room.game.turn = data.turn;
	if(data.seq) $data.room.game.seq = data.seq;
	if(!($data._tid = $data.room.game.seq[data.turn])) return;
	if($data._tid.robot) $data._tid = $data._tid.id;
	data.id = $data._tid;
	
	$stage.game.display.html($data._char = classicPrompt(data, data.wordLength));
	$("#game-user-"+data.id).addClass("game-user-current");
	if(!$data._replay){
		$stage.game.here.css('display', (data.id == $data.id) ? "block" : "none");
		if(data.id == $data.id){
			if(!mobile) $stage.talk.focus();
		}
	}
	$stage.game.items.html($data.mission = data.mission);
	
	ws.onmessage = _onMessage;
	stopSmoothTurnTimer();
	clearTrespasses();
	$data._chars = data.prefixes || [ data.char, data.subChar ];
	$data._speed = data.speed;
	startSmoothTurnTimer();
	$data.turnTime = data.turnTime;
	$data._turnTime = data.turnTime;
	$data._roundTime = data.roundTime;
	$data._turnSound = playSound("T"+data.speed);
	recordEvent('turnStart', {
		data: data
	});
};
$lib.Classic.turnGoing = function(elapsed){
	if(!$data.room){ stopSmoothTurnTimer(); return; }
	elapsed = (typeof elapsed === 'number' && isFinite(elapsed)) ? Math.max(0, elapsed) : TICK;
	$data._turnTime = Math.max(0, $data._turnTime - elapsed);
	$data._roundTime = Math.max(0, $data._roundTime - elapsed);
	
	$stage.game.turnBar[0].style.width = $data._timePercent();
	$stage.game.roundBar[0].style.width = Math.min(100, $data._roundTime/$data.room.time*0.1) + "%";
	var turnText = ($data._turnTime*0.001).toFixed(3) + L['SECOND'];
	var roundText = ($data._roundTime*0.001).toFixed(3) + L['SECOND'];
	if($data._peTurnText !== turnText){ $stage.game.turnBar[0].textContent = turnText; $data._peTurnText = turnText; }
	if($data._peRoundText !== roundText){ $stage.game.roundBar[0].textContent = roundText; $data._peRoundText = roundText; }
	
	if(!$stage.game.roundBar.hasClass("round-extreme")) if($data._roundTime <= 5000) $stage.game.roundBar.addClass("round-extreme");
};
$lib.Classic.turnEnd = function(id, data){
	var $sc = $("<div>")
		.addClass("deltaScore")
		.html((data.score > 0) ? ("+" + (data.score - data.bonus)) : data.score);
	var $uc = $(".game-user-current");
	var hi;
	
	if($data._turnSound) $data._turnSound.stop();
	addScore(id, data.score);
	stopSmoothTurnTimer();
	if(data.ok){
		checkFailCombo();
		clearTimeout($data._fail);
		$stage.game.here.hide();
		$stage.game.chain.html(++$data.chain);
		pushDisplay(data.value, data.mean, data.theme, data.wc, undefined, data.knockout);
	}else{
		checkFailCombo(id);
		$sc.addClass("lost");
		$(".game-user-current").addClass("game-user-bomb");
		$stage.game.here.hide();
		playSound('timeout');
	}
	if(data.hint){
		data.hint = data.hint._id;
		if(MODE[$data.room.mode] === 'KKU'){
            var prefix = $data._chars.find(function(value){
                return value && data.hint.startsWith(value);
            }) || '';
            $stage.game.display.empty()
                .append($("<label>").text(prefix))
                .append($("<label>").css('color', "#AAAAAA").text(data.hint.slice(prefix.length)));
        }else{
        hi = data.hint.indexOf($data._chars[0]);
        for(let i = 1; hi === -1 && i < $data._chars.length; i++){
            hi = data.hint.indexOf($data._chars[i]);
        }
		
		if(MODE[$data.room.mode] == "KAP") $stage.game.display.empty()
			.append($("<label>").css('color', "#AAAAAA").html(data.hint.slice(0, hi)))
			.append($("<label>").html(data.hint.slice(hi)));
		else $stage.game.display.empty()
			.append($("<label>").html(data.hint.slice(0, hi + 1)))
			.append($("<label>").css('color', "#AAAAAA").html(data.hint.slice(hi + 1)));
        }
	}
	if(data.bonus){
		mobile ? $sc.html("+" + (b.score - b.bonus) + "+" + b.bonus) : addTimeout(function(){
			var $bc = $("<div>")
				.addClass("deltaScore bonus")
				.html("+" + data.bonus);
			
			drawObtainedScore($uc, $bc);
		}, 500);
	}
	drawObtainedScore($uc, $sc).removeClass("game-user-current");
	updateScore(id, getScore(id));
};
