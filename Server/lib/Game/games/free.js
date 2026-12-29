/**
 * KKuTu - Fool Mode (XBB)
 * Ported for the legacy KKuTu rule engine.
 */
var Const = require('../../const');
var Lizard = require('../../sub/lizard');
var DB;
var DIC;

const ROBOT_START_DELAY = [850, 560, 300, 180, 120];
const ROBOT_TYPE_COEF = [160, 105, 55, 30, 20];
const ROBOT_THINK_COEF = [2, 1, 0.5, 0.1, 0];

exports.init = function(_DB, _DIC){
    DB = _DB;
    DIC = _DIC;
};

exports.getTitle = function(){
    var R = new Lizard.Tail();
    setTimeout(function(){ R.go("①②③④⑤⑥⑦⑧⑨⑩"); }, 10);
    return R;
};

exports.roundReady = function(){
    var my = this;
    clearTimeout(my.game.turnTimer);
    clearTimeout(my.game.robotTimer);
    my.game.round++;
    my.game.roundTime = my.time * 1000;
    my.game.chain = [];

    if(my.game.round <= my.round){
        if(my.opts.mission) my.game.mission = getMission(my.rule.lang);
        else delete my.game.mission;

        my.byMaster('roundReady', {
            round: my.game.round,
            mission: my.game.mission
        }, true);
        my.game.turnTimer = setTimeout(my.turnStart, my.getRoundReadyDelay());
    }else{
        my.roundEnd();
    }
};

exports.turnStart = function(force){
    var my = this;
    var speed, si;

    if(!my.game.chain) return;
    my.game.roundTime = Math.min(my.game.roundTime, Math.max(10000, 150000 - my.game.chain.length * 1500));
    speed = my.getTurnSpeed(my.game.roundTime);
    clearTimeout(my.game.turnTimer);
    clearTimeout(my.game.robotTimer);
    my.game.late = false;
    my.game.loading = false;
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
        my.readyRobot(si);
    }
};

exports.turnEnd = function(){
    var my = this;
    var target, score = 0;

    if(!my.game.seq) return;
    target = DIC[my.game.seq[my.game.turn]] || my.game.seq[my.game.turn];

    if(my.game.loading){
        clearTimeout(my.game.turnTimer);
        my.game.turnTimer = setTimeout(my.turnEnd, 100);
        return;
    }
    clearTimeout(my.game.turnTimer);
    my.game.late = true;

    if(target && target.game){
        score = Const.getPenalty(my.game.chain, target.game.score);
        target.game.score += score;
    }

    my.byMaster('turnEnd', {
        ok: false,
        target: target ? target.id : null,
        score: score
    }, true);
    my.game._rrt = setTimeout(my.roundReady, 3000);
    clearTimeout(my.game.robotTimer);
};

exports.submit = function(client, text){
    var my = this;
    var tv = (new Date()).getTime();
    var mgt = my.game.seq && my.game.seq[my.game.turn];
    var t, score, bonus = 0;
    var wordSerial, submittedRound;

    if(!mgt) return;
    if(!mgt.robot){
        if(mgt != client.id) return;
    }else if(!client.robot || mgt.id != client.id){
        return;
    }
    if(my.game.late || !my.game.chain) return;
    if(typeof text !== 'string' || !text.trim().length) return;

    // 브라우저/DB 계층의 문자열 처리 문제를 피하기 위해 surrogate(이모지 등)는 거부한다.
    if(/[\uD800-\uDFFF]/.test(text)){
        return client.publish('turnError', { code: 404, value: text }, true);
    }

    if(!acceptsLanguage(my.rule.lang, text)){
        return client.publish('turnError', { code: my.rule.lang === 'ko' ? 489 : 490, value: text }, true);
    }
    // Free modes allow invented words and repetitions.
    my.game.loading = false;
    my.game.late = true;
    clearTimeout(my.game.turnTimer);
    t = tv - my.game.turnAt;
    score = my.getScore(text, t);
    if(my.game.mission === true){
        bonus = score - my.getScore(text, t, true);
    }

    my.game.chain.push(text);
    wordSerial = my.game.freeWordSerial = (my.game.freeWordSerial || 0) + 1;
    submittedRound = my.game.round;
    my.game.roundTime -= t;
    client.game.score += score;

    client.publish('turnEnd', {
        ok: true,
        value: text,
        mean: "",
        theme: "",
        wc: "unknown",
        freeWordSerial: wordSerial,
        score: score,
        bonus: bonus,
        baby: 0
    }, true);

    if(my.game.mission === true){
        my.game.mission = getMission(my.rule.lang);
    }
    // 아무거나(XBB)는 어떤 문자열이든 정답으로 인정한다.
    // 뜻 조회는 별도의 비동기 요청으로 처리해 정답 판정과 다음 턴을 막지 않는다.
    setTimeout(my.turnNext, my.game.turnTime / 6);
    if(!DB || !DB.kkutu || text.length > 256) return;
    // XBB의 my.rule.lang은 'etc'이므로 DB.kkutu['etc']를 조회하면 안 된다.
    // 영문 입력은 en 우선(없으면 ko), 나머지는 ko를 조회한다.
    var firstLang = my.rule.lang === 'etc' ? (/^[A-Za-z]+$/.test(text) && DB.kkutu.en ? 'en' : 'ko') : my.rule.lang;
    function lookupWord(lang){
        var collection = DB.kkutu[lang];
        if(!collection) return;
        try{
            collection.findOne([ '_id', text ]).on(function(doc){
                // English words prefer the English dictionary; if that entry
                // has no useful meaning or category, also check the Korean DB.
                var theme = doc && typeof doc.theme === 'string' ? doc.theme.trim() : '';
                // Injeong words may have no theme until the optional IJG SQL is applied.
                // The &2 flag means injeong; never change the DB value here.
                if(doc && !theme && (Number(doc.flag || 0) & 2) === 2) theme = 'IJG';
                var hasMeaning = !!(doc && hasRealMeaning(doc.mean));
                if((!doc || (!hasMeaning && !theme)) && my.rule.lang === 'etc' && lang === 'en' && DB.kkutu.ko){
                    return lookupWord('ko');
                }
                // Free mode accepts arbitrary input, but sends extra details
                // for any dictionary word with a meaning OR a known theme.
                if(!doc || (!hasMeaning && !theme)) return;
                if(!my.game.chain || my.game.round !== submittedRound) return;
                my.byMaster('freeWordInfo', {
                    freeWordSerial: wordSerial,
                    value: text,
                    mean: hasMeaning ? doc.mean : '',
                    theme: theme,
                    wc: doc.type || 'unknown'
                }, true);
            });
        }catch(e){
            // 조회 장애로 게임 진행이 중단되어서는 안 된다.
        }
    }
    lookupWord(firstLang);
};

function acceptsLanguage(lang, text){
    if(lang === 'ko') return /^[가-힣ㄱ-ㅎㅏ-ㅣ\s]+$/.test(text);
    if(lang === 'en') return /^[A-Za-z\s]+$/.test(text);
    return true;
}
function hasRealMeaning(mean){
    if(typeof mean !== 'string') return false;
    // DB에서 사용하던 빈 뜻 표기: ＂1＂ 및 ＂1＂［1］（1）.
    var body = mean.replace(/＂[0-9]+＂/g, '')
        .replace(/［[0-9]+］/g, '')
        .replace(/（[0-9]+）/g, '')
        .replace(/\s/g, '').trim();
    return body.length > 0 && body !== '-' && body !== '없음' &&
        body !== '뜻정보가없습니다';
}

exports.getScore = function(text, delay, ignoreMission){
    var my = this;
    var tr = 1 - delay / my.game.turnTime;
    var score, arr;

    if(!text || !my.game.chain) return 0;
    score = Const.getPreScore(text, my.game.chain, tr);

    if(!ignoreMission && my.game.mission){
        arr = text.match(new RegExp(escapeRegExp(my.game.mission), 'g'));
        if(arr && arr.length){
            score += score * 0.5 * arr.length;
            my.game.mission = true;
        }
    }
    return Math.round(score);
};

exports.readyRobot = function(robot){
    var my = this;
    var level = Math.max(0, Math.min(4, robot.level || 0));
    var delay = ROBOT_START_DELAY[level];
    var pool = missionPool(my.rule.lang);
    var len;

    switch(level){
        case 0: len = 2 + Math.floor(Math.random() * 2); break;
        case 1: len = 3 + Math.floor(Math.random() * 3); break;
        case 2: len = 5 + Math.floor(Math.random() * 4); break;
        case 3: len = 8 + Math.floor(Math.random() * 7); break;
        default: len = 12 + Math.floor(Math.random() * 9); break;
    }

    if(robot.style === "long") len = [3,5,8,14,20][level];
    // Free allows invented strings AND real injeong words. Alternate the two
    // approaches randomly so the original nonsense-word AI remains available.
    var chars = [];
    for(var i=0; i<len; i++) chars.push(pool[Math.floor(Math.random() * pool.length)]);
    if(my.game.mission && chars.indexOf(my.game.mission) === -1){
        chars[Math.floor(Math.random() * chars.length)] = my.game.mission;
    }
    var invented = chars.join('');
    var turnAt = my.game.turnAt;
    var selected = false;
    var fallbackTimer = null;

    function finish(text){
        if(selected) return;
        selected = true;
        if(fallbackTimer) clearTimeout(fallbackTimer);
        // Ignore DB responses from a previous turn; never double-submit.
        if(!my.game || my.game.late || my.game.turnAt !== turnAt ||
            !my.game.seq || my.game.seq[my.game.turn] !== robot) return;
        delay += 300 * ROBOT_THINK_COEF[level] + text.length * ROBOT_TYPE_COEF[level];
        if(robot._done) robot._done.push(text);
        var available = Math.min(my.game.turnTime, my.game.roundTime || my.game.turnTime);
        var remaining = Math.max(0, Math.min(delay, available - 150) - (Date.now() - turnAt));
        my.game.robotTimer = setTimeout(function(){
            if(my.game && !my.game.late && my.game.turnAt === turnAt &&
                my.game.seq && my.game.seq[my.game.turn] === robot) my.turnRobot(robot, text);
        }, remaining);
    }

    if(robot.style === 'long' || my.rule.lang === 'en' || (robot.style !== 'attack' && Math.random() >= 0.5) || !DB || !DB.kkutu || !DB.kkutu.ko){
        finish(invented);
        return;
    }

    // The indexed _id range and small LIMIT avoid loading 800K+ dictionary
    // entries or querying the entire injeong DB in every bot turn.
    var start = String.fromCharCode(0xAC00 + Math.floor(Math.random() * 11172));
    fallbackTimer = setTimeout(function(){ finish(invented); }, 240);
    try{
        DB.kkutu.ko.find([ '_id', { $gte: start } ], [ 'type', 'INJEONG' ])
            .sort([ '_id', 1 ]).limit(40).on(function(rows){
                if(selected) return;
                if(!Array.isArray(rows)) return finish(invented);
                var candidates = rows.filter(function(doc){
                    return doc && typeof doc._id === 'string' &&
                        doc._id.length >= 2 && doc._id.length <= 100 && acceptsLanguage(my.rule.lang, doc._id) &&
                        !/[\uD800-\uDFFF]/.test(doc._id);
                });
                if(!candidates.length) return finish(invented);
                if(my.game.mission){
                    var missionMatches = candidates.filter(function(doc){
                        return doc._id.indexOf(my.game.mission) !== -1;
                    });
                    if(missionMatches.length) candidates = missionMatches;
                }
                finish(candidates[Math.floor(Math.random() * candidates.length)]._id);
            });
    }catch(e){
        finish(invented);
    }
};

function missionPool(lang){
    return lang === 'etc' ? Const.MISSION_XBB : Const['MISSION_' + lang];
}
function getMission(lang){
    var pool = missionPool(lang);
    return pool[Math.floor(Math.random() * pool.length)];
}
function escapeRegExp(v){
    return String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
