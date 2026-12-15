// P1.1.2d room rules patch; GPL-3.0-or-later, same as KKuTu.
'use strict';
exports.entryError = function(room, client){
    var opts = room.opts || {};
    if(opts.noguest && client.guest) return 484;
    if(opts.nomidjoin && room.gaming) return 485;
    return 0;
};
exports.optionError = function(opts, client){
    opts = opts || {};
    if(opts.stackkill && opts.unknown) return 483;
    if(opts.noguest && client.guest) return 484;
    return 0;
};
