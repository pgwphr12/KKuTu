/* P1.1.2 — monitor-refresh-synchronized legacy jQuery effects.
 * Only replaces the scheduling of jQuery .animate(); timing/duration and queue behavior remain intact.
 * Falls back to the library's original implementation on browsers without rAF.
 */
(function(window, $){
    "use strict";
    if(!$ || !$.fx || !$.fx.tick || !$.timers ||
       !window.requestAnimationFrame || !window.cancelAnimationFrame) return;
    function schedule(){
        return window.kkutuGameFrames ? window.kkutuGameFrames.request(pulse) : window.requestAnimationFrame(pulse);
    }
    var running = false;
    var nextFrame = null;
    function pulse(){
        nextFrame = null;
        if(!running) return;
        $.fx.tick();
        if(running && $.timers.length){ nextFrame = schedule(); }
        else running = false;
    }
    $.fx.start = function(timer){
        if(!running){ running = true; nextFrame = schedule(); }
        if(timer) timer.id = nextFrame;
    };
    $.fx.stop = function(){
        running = false;
        if(nextFrame !== null){
            if(window.kkutuGameFrames) window.kkutuGameFrames.cancel(nextFrame);
            else window.cancelAnimationFrame(nextFrame);
            nextFrame = null;
        }
    };
})(window, window.jQuery);
