// P1.1.2d room-rule UI; GPL-3.0-or-later. No game/modal geometry changes.
(function(){
    'use strict';
    document.addEventListener('change', function(event){
        var e = event.target;
        if(!e || !e.checked || !/^(room|quick)-(stackkill|unknown)$/.test(e.id)) return;
        var split = e.id.split('-'), other = document.getElementById(split[0] + '-' + (split[1] === 'stackkill' ? 'unknown' : 'stackkill'));
        if(other) other.checked = false;
    });
}());
