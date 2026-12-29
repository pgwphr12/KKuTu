/* P1.1.2 - KKuTu3-style tiny popup of available words (up to 9); game timing unchanged.
 * Word width adapts to longest displayed hint. Per-hint 10-character cap.
 */
(function () {
    'use strict';
    if (typeof $lib === 'undefined' || typeof jQuery === 'undefined') return;
    var $ = jQuery;
    var MAX_HINTS = 9;
    var MAX_HINT_CHARACTERS = 10; // Also set in Server/lib/Game/games/{classic,daneo,hunmin}.js
    var modeNames = ['Classic', 'Daneo', 'Hunmin'];
    var $panel = null;

    function ensurePanel() {
        var $box = $('.GameBox').first();
        if (!$box.length) return null;
        if (!$panel || !$panel.length || !$panel[0].isConnected) {
            $panel = $('<section>', {
                'class': 'p112-turn-hints-panel',
                role: 'status',
                'aria-live': 'polite',
                'aria-label': '사용 가능했던 낱말'
            }).hide();
            $('<div>', { 'class': 'p112-turn-hints-heading' }).appendTo($panel);
            $('<div>', { 'class': 'p112-turn-hints-grid', role: 'list' }).appendTo($panel);
            $box.append($panel);
        }
        return $panel;
    }
    function hideHints() {
        if ($panel && $panel.length) $panel.hide().removeClass('p112-turn-hints-visible');
    }
    function normalize(data) {
        var values = data && Array.isArray(data.hints) ? data.hints : [];
        // Servers not updated yet may still send one hint. Show it in the NEW panel.
        if (!values.length && data && data.hint) values = [data.hint];
        var unique = Object.create(null);
        return values.map(function (w) {
            return typeof w === 'string' ? w : (w && w._id);
        }).filter(function (w) {
            if (typeof w !== 'string' || !w || unique[w]) return false;
            if (Array.from(w).length > MAX_HINT_CHARACTERS) return false;
            unique[w] = true;
            return true;
        }).slice(0, MAX_HINTS);
    }
    function showHints(data) {
        var items = normalize(data);
        if (!items.length) return hideHints();
        var $p = ensurePanel();
        if (!$p) return;
        var $head = $p.find('.p112-turn-hints-heading').empty();
        $('<div>', { 'class': 'p112-turn-hints-title', text: '사용 가능했던 낱말' }).appendTo($head);
        var $grid = $p.find('.p112-turn-hints-grid').empty();
        items.forEach(function (word, index) {
            var $item = $('<div>', { 'class': 'p112-turn-hints-item', role: 'listitem' });
            $('<div>', { 'class': 'p112-turn-hints-word', text: typeof badWords==='function' ? badWords(word) : word, title: typeof badWords==='function' ? badWords(word) : word }).appendTo($item);
            $grid.append($item);
        });
        // Intrinsic max-content width needs the popup to be measurable first.
        // Keep it invisible until correctly positioned to avoid a flicker.
        $p.removeClass('p112-turn-hints-visible').css({
            visibility: 'hidden', left: '0px', right: 'auto', top: '0px'
        }).show();
        var panelWidth = $p[0].getBoundingClientRect().width;
        var box = $p.parent()[0].getBoundingClientRect();
        var board = document.querySelector('.GameBox .jjoDisplayBar');
        var top = 6;
        var desiredX = 6;
        if (board) {
            var boardRect = board.getBoundingClientRect();
            desiredX = boardRect.right - box.left + 7;
            top = Math.max(6, boardRect.top - box.top + 9);
        }
        // Protect both the .GameBox boundary and the actual viewport.
        var leftLimit = Math.max(6, 6 - box.left);
        var rightLimit = Math.min(box.width - panelWidth - 6,
            window.innerWidth - box.left - panelWidth - 6);
        var x = Math.max(leftLimit, Math.min(desiredX, Math.max(leftLimit, rightLimit)));
        $p.css({ left: x + 'px', top: top + 'px', visibility: 'visible' });
        void $p[0].offsetWidth;
        $p.addClass('p112-turn-hints-visible');
    }
    modeNames.forEach(function (name) {
        if (!$lib[name] || typeof $lib[name].turnEnd !== 'function') return;
        var originalEnd = $lib[name].turnEnd;
        $lib[name].turnEnd = function (id, data) {
            // Original code prints a SINGLE hint directly onto .jjo-display.
            // Prevent only that rendering; leave score, sounds, timers and animations untouched.
            var originalHint = data && data.hint;
            if (data) data.hint = null;
            try {
                originalEnd.apply(this, arguments);
            } finally {
                if (data) data.hint = originalHint;
            }
            if (data && !data.ok) showHints(data);
            else hideHints();
        };
        ['roundReady', 'turnStart'].forEach(function (event) {
            if (typeof $lib[name][event] !== 'function') return;
            var original = $lib[name][event];
            $lib[name][event] = function () {
                hideHints();
                return original.apply(this, arguments);
            };
        });
    });
    // If the game leaves the room, prevent the panel from lingering.
    if (typeof MutationObserver === 'function') {
        $(function () {
            var box = $('.GameBox').first()[0];
            if (!box) return;
            new MutationObserver(function () {
                if (!box.offsetParent) hideHints();
            }).observe(box, { attributes: true, attributeFilter: ['style', 'class'] });
        });
    }
})();
