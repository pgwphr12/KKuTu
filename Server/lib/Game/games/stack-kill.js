// P1.1.2d live reply query. GPL-3.0-or-later, same as KKuTu.
'use strict';
function escapeRE(s){return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');}
exports.prefixPattern = function(prefixes){
    return '^(' + prefixes.map(escapeRE).join('|') + ').';
};
exports.query = function(room, char, subChar, submitted, Const, prefixes, includeUsed){
    var type = Const.GAME_TYPE[room.mode], pattern;
    var chars = (prefixes || [char, subChar]).filter(function(c, i, a){return typeof c === 'string' && c && a.indexOf(c) === i;});
    if(!chars.length || room.opts.unknown) return null;
    var alt = chars.map(escapeRE).join('|');
    if(type === 'KKU') pattern = exports.prefixPattern(prefixes || chars);
    else if(type === 'KAP') pattern = '.(' + alt + ')$';
    else if(type === 'EKT') pattern = '^(?=.{4})(' + alt + ')';
    else if(type === 'ESH') pattern = '^(' + alt + ').{3}';
    else if(type === 'KSH') pattern = '^(' + alt + ').';
    else if(type === 'KKT') {
        var length = room.opts.sami ? (room.game.wordLength === 3 ? 2 : 3) : room.game.wordLength;
        if(!Number.isInteger(length) || length < 2) return null;
        pattern = '^(' + alt + ').{' + (length-1) + '}$';
    } else return null;
    // Never use/update the static manner cache: this is a round-local decision.
    var used = (room.game.chain || []).slice();used.push(submitted);
    var args = [['_id', new RegExp(pattern)]];
    if(!includeUsed) args.push(['_id', {'$nin': used}]);
    if(!room.opts.injeong) args.push(['flag', {'$nand': Const.KOR_FLAG.INJEONG}]);
    if(room.rule.lang === 'ko'){
        if(room.opts.loanword) args.push(['flag', {'$nand': Const.KOR_FLAG.LOANWORD}]);
        if(room.opts.strict) args.push(['type', Const.KOR_STRICT], ['flag', {'$lte': 3}]);
        else args.push(['type', Const.KOR_GROUP]);
    }else args.push(['_id', Const.ENG_ID]);
    return args;
};
