// P1.1.2d room-rule UI; GPL-3.0-or-later. No game/modal geometry changes.
(function(){
    'use strict';
    document.addEventListener('change', function(event){
        var e = event.target;
        if(!e || !e.checked || !/^(room|quick)-(stackkill|unknown|robloxdueum|freedueum)$/.test(e.id)) return;
        var split = e.id.split('-');
        var opposite = {stackkill:'unknown', unknown:'stackkill', robloxdueum:'freedueum', freedueum:'robloxdueum'};
        var other = document.getElementById(split[0] + '-' + opposite[split[1]]);
        if(other) other.checked = false;
    });

    // The animated dialog has its own coordinate system. Keep the tooltip in the viewport.
    var activePanel, tip;
    function hideTip(){
        if(!tip) return;
        tip.remove();
        activePanel = tip = null;
    }
    function positionTip(event){
        var margin = 8;
        var width = document.documentElement.clientWidth;
        var height = document.documentElement.clientHeight;
        var box = tip.getBoundingClientRect();
        var top = event.clientY + 18;
        if(top + box.height > height - margin) top = event.clientY - box.height - 10;
        tip.style.left = Math.max(margin, Math.min(event.clientX + 10, width - box.width - margin)) + 'px';
        tip.style.top = Math.max(margin, Math.min(top, height - box.height - margin)) + 'px';
    }
    document.addEventListener('mousemove', function(event){
        var panel = event.target.closest('#RoomDiag .dialog-opt, #QuickDiag .dialog-opt');
        if(panel !== activePanel){
            hideTip();
            if(!panel) return;
            var description = panel.querySelector('.expl');
            if(!description) return;
            activePanel = panel;
            tip = document.createElement('div');
            tip.setAttribute('role', 'tooltip');
            tip.innerHTML = description.innerHTML;
            tip.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' +
                'max-width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;' +
                'white-space:normal;overflow-wrap:anywhere;line-height:1.5;font-size:13px;' +
                'padding:6px 9px;color:#eee;background:rgba(0,0,0,.85);border-radius:5px';
            document.body.appendChild(tip);
        }
        if(tip) positionTip(event);
    });
    document.addEventListener('mouseleave', hideTip);
    document.addEventListener('scroll', hideTip, true);
    document.addEventListener('mousedown', hideTip, true);
    window.addEventListener('blur', hideTip);
    window.addEventListener('resize', hideTip);
}());
