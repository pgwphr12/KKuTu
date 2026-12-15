/* P1.1.2c KKuTu3 word motion v14. (frame-batched glyph observation)
 *
 * Applies visuals AFTER legacy game DOM writes. No game function is replaced;
 * original per-letter insertion / sound / pushHistory scheduling is untouched.
 */
(function (window, document) {
    'use strict';
    if (!window.MutationObserver || !window.requestAnimationFrame) return;

    function init() {
        var root = document.querySelector('.GameBox');
        var display = root && root.querySelector('.jjo-display');
        var panel = display && display.closest('.jjoriping');
        var bar = panel && panel.querySelector('.jjoDisplayBar');
        var history = root && root.querySelector('.history');
        if (!display || !panel || !bar || !history || display.dataset.p112K3Bound === '14') return;
        display.dataset.p112K3Bound = '14';
        panel.classList.add('p112-k3-word-motion');
        document.documentElement.classList.add('p112-k3-no-screen-shake');

        // Keep the project's visual effects independent of the OS reduced-motion setting.
        var panelHeight = 0;
        var baseBarHeight = 80;
        var baseInkHeight = 23;
        var baseScrollHeight = 39;
        var lastText = display.textContent || '';
        var beatMode = false;
        var rafId = 0;
        // One visual reconciliation per display frame; never per jQuery style tick.
        var observationFrame = 0;
        var lastFreeMeasuredChars = 0;
        var freeMeasureTail = 0;
        var settleMeasureTimer = 0;
        // A new line is revealed only when the currently rendered letters wrap.
        // Never size the board from the future full word.
        var lastWrapLines = 1;
        var activeFlight = null;
        var historySeen = new WeakSet();
        var observer;
        function isCrossword() { return panel.classList.contains('cw'); }
        // Only word-chain modes use pushDisplay and the falling/history animation.
        // Non-word modes (quiz, typing, crossword, board, free input) can change
        // the same .jjo-display rapidly; observing/laying them out is expensive.
        function isWordMotionMode() {
            var room = window.$data && window.$data.room;
            if (!room || !window.MODE || !window.RULE) return false;
            var key = window.MODE[room.mode];
            var config = key && window.RULE[key];
            return !!(config && (config.rule === 'Classic' ||
                config.rule === 'Hunmin' || config.rule === 'Daneo'));
        }
        // Free (XBB, 아무거나) also uses the stretching word-display mouth.
        // Measure its visible characters in small batches instead of per glyph;
        // this restores long-word height without the previous performance cost.
        function isFreeMode() {
            var room = window.$data && window.$data.room;
            return !!(room && window.MODE && window.MODE[room.mode] === 'XBB');
        }
        function canAnimate() { return !isCrossword() && (isWordMotionMode() || isFreeMode()); }
        function canMeasure() { return canAnimate(); }
        function visible() { return !!panel.getClientRects().length && panel.getBoundingClientRect().width > 0; }
        function recordBase() {
            if (panelHeight || !visible() || isCrossword()) return;
            // Snapshot original panel height once it becomes visible: downstream UI stays put.
            panelHeight = panel.getBoundingClientRect().height;
            baseBarHeight = parseFloat(window.getComputedStyle(bar).height) || 80;
            baseInkHeight = 23; // Original .jjo-display content-box height.
            baseScrollHeight = baseInkHeight + (parseFloat(window.getComputedStyle(display).paddingTop) || 8)
                + (parseFloat(window.getComputedStyle(display).paddingBottom) || 8);
            panel.style.height = panelHeight + 'px';
            // A single expansion tracks the dark slot and both graph bars together.
            bar.style.removeProperty('height');
            bar.style.setProperty('--p112-k3-bar-height', baseBarHeight + 'px');
        }
        function updateMode() {
            var chars = display.querySelectorAll(':scope > .display-text');
            beatMode = !!chars.length;
            display.classList.toggle('p112-k3-word-beat', beatMode && !isCrossword());
            if (!beatMode || isCrossword()) {
                display.classList.remove('p112-k3-reverse');
                return false;
            }
            display.classList.toggle('p112-k3-reverse', chars[0].style.cssFloat === 'right');
            var newlyRevealed = false;
            for (var i = 0; i < chars.length; i++) {
                var el = chars[i];
                // Legacy hide/show uses inline display:none. Do not force a
                // computed-style/layout read for every glyph on every frame.
                if (el.style.display !== 'none' &&
                    !el.classList.contains('p112-k3-beat-enter')) {
                    el.classList.add('p112-k3-beat-enter');
                    newlyRevealed = true;
                }
            }
            return newlyRevealed;
        }
        // Reset on a new turn, not after an arbitrary delay. This keeps the
        // timer and word board in their original positions for short prompts.
        function resetBoard() {
            lastWrapLines = 1;
            lastFreeMeasuredChars = 0;
            if (settleMeasureTimer) {
                window.clearTimeout(settleMeasureTimer);
                settleMeasureTimer = 0;
            }
            if (freeMeasureTail) {
                window.clearTimeout(freeMeasureTail);
                freeMeasureTail = 0;
            }
            // Crossword class changes are watched by stateObserver. Toggling
            // this class in crossword creates a self-sustaining microtask loop.
            var crossword = isCrossword();
            if (!crossword) panel.classList.add('p112-k3-instant-reset');
            display.style.setProperty('--p112-k3-ink-height', baseInkHeight + 'px');
            bar.style.setProperty('--p112-k3-bar-height', baseBarHeight + 'px');
            if (!crossword) {
                void bar.offsetHeight;
                panel.classList.remove('p112-k3-instant-reset');
            }
        }
        // Count actual visual rows rather than relying on approximate scrollHeight
        // thresholds. A one-row word never stretches, and very long words have
        // no fixed 140px cutoff. The source input DOM is never changed here.
        function visualLineCount(text) {
            // BEAT mode inserts individual floating glyph DIVs. Since they are
            // laid out as flex items, count their *actual* row offset positions.
            if (beatMode) {
                var glyphs = display.querySelectorAll(':scope > .display-text');
                var rows = [];
                for (var i = 0; i < glyphs.length; i++) {
                    if (glyphs[i].style.display === 'none') continue;
                    var y = glyphs[i].offsetTop; // unaffected by glyph transforms
                    if (!rows.some(function (previous) { return Math.abs(previous - y) < 2; })) rows.push(y);
                }
                return Math.max(1, rows.length);
            }
            // Plain text and the mission-highlight labels have the same
            // typography. Mirror the actual final width to measure wrapping
            // independently from the animated height on the live board.
            var clone = display.cloneNode(false);
            clone.classList.remove('p112-k3-word-beat', 'p112-k3-reverse', 'p112-k3-consuming', 'p112-k3-mouth-open');
            clone.removeAttribute('id');
            clone.textContent = text;
            clone.style.setProperty('position', 'absolute', 'important');
            clone.style.setProperty('visibility', 'hidden', 'important');
            clone.style.setProperty('pointer-events', 'none', 'important');
            clone.style.setProperty('height', 'auto', 'important');
            clone.style.setProperty('min-height', '0', 'important');
            clone.style.setProperty('max-height', 'none', 'important');
            clone.style.setProperty('overflow', 'visible', 'important');
            clone.style.setProperty('width', window.getComputedStyle(display).width, 'important');
            clone.setAttribute('aria-hidden', 'true');
            bar.appendChild(clone);
            var tops = [];
            var range = document.createRange();
            range.selectNodeContents(clone);
            var rects = range.getClientRects();
            for (var r = 0; r < rects.length; r++) {
                if (!rects[r].height || !rects[r].width) continue;
                var top = rects[r].top;
                if (!tops.some(function (previous) { return Math.abs(previous - top) < 2; })) tops.push(top);
            }
            // In browsers without text-range rectangles, use inner height.
            var result = Math.max(1, tops.length);
            if (!tops.length) {
                var style = window.getComputedStyle(clone);
                var line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.26 || 25;
                var padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
                result = Math.max(1, Math.round((clone.scrollHeight - padding) / line));
            }
            range.detach();
            clone.remove();
            return result;
        }
        // Hook only to RESET at the start of a new word. The word passed to
        // pushDisplay is NOT used to reserve height or predict future lines.
        // The original sound, per-letter timers and game rules stay unchanged.
        function installHeightPrediction() {
            if (typeof window.pushDisplay !== 'function' || window.pushDisplay.p112K3HeightHook) return;
            var original = window.pushDisplay;
            var wrapped = function () {
                if (canMeasure()) resetBoard();
                return original.apply(this, arguments);
            };
            wrapped.p112K3HeightHook = true;
            window.pushDisplay = wrapped;
        }
        function measure() {
            rafId = 0;
            if (!canMeasure()) return;
            recordBase();
            if (!panelHeight) return;
            if (panel.style.height !== panelHeight + 'px') panel.style.height = panelHeight + 'px';
            var current = (display.textContent || '').trim();
            if (!current) {
                if (lastWrapLines !== 1) resetBoard();
                return;
            }
            // Both BEAT glyphs and ordinary text must grow only after a real
            // line wraps. Never reserve future lines or cap long descriptions.
            var lines = visualLineCount(current);
            if (lines === lastWrapLines) return;
            // Font-size pulse / glyph insertion can momentarily alter line
            // breaks. Recalculate from the final visible lines each time;
            // otherwise a borderline one-line word stays expanded by mistake.
            lastWrapLines = lines;
            var style = window.getComputedStyle(display);
            var lineHeight = parseFloat(style.lineHeight);
            if (!(lineHeight > 0)) lineHeight = (parseFloat(style.fontSize) || 20) * 1.26;
            var growth = Math.ceil((lines - 1) * (beatMode ? Math.max(23, lineHeight) : lineHeight));
            panel.style.setProperty('--p112-k3-expand-duration', '220ms');
            display.style.setProperty('--p112-k3-ink-height', (baseInkHeight + growth) + 'px');
            bar.style.setProperty('--p112-k3-bar-height', (baseBarHeight + growth) + 'px');
        }
        function scheduleMeasure(force) {
            if (!canMeasure()) return;
            // Coalesce rapid Free glyph events into one frame instead of
            // ignoring up to five new characters (which missed the first wrap).
            if (isFreeMode() && !force) {
                var now = window.performance && window.performance.now ? window.performance.now() : Date.now();
                if (now - lastFreeMeasuredChars < 45) return;
                lastFreeMeasuredChars = now;
            }
            if (!rafId) rafId = window.requestAnimationFrame(measure);
        }
        function scheduleFreeFinalMeasure() {
            // Sample while typing and once at the end. This captures the final
            // wrap even if fewer than five glyphs were added since last sample.
            if (!isFreeMode()) return;
            if (freeMeasureTail) window.clearTimeout(freeMeasureTail);
            freeMeasureTail = window.setTimeout(function () {
                freeMeasureTail = 0;
                if (isFreeMode()) scheduleMeasure(true);
            }, 130);
        }
        function observeText() {
            observer.observe(display, { childList: true, characterData: true, subtree: true,
                attributes: true, attributeFilter: ['style'] });
        }
        // Long words use their original insertion. Do not add ghost glyphs here.
        // The core's per-character timeout and sound sequence remain authoritative.
        function releaseDisplayDuringFlight(flight) {
            if (!flight || flight.sourceReleased) return;
            flight.sourceReleased = true;
            display.classList.remove('p112-k3-mouth-open');
            if (display.dataset.p112K3Hidden === flight.id) {
                display.classList.remove('p112-k3-consuming');
                delete display.dataset.p112K3Hidden;
            }
        }
        function restoreFlight() {
            if (!activeFlight) return;
            var old = activeFlight;
            activeFlight = null;
            window.clearTimeout(old.timer);
            if (old.animation) old.animation.cancel();
            if (old.ghost.parentNode) old.ghost.remove();
            releaseDisplayDuringFlight(old);
            if (old.item && old.item.isConnected) {
                old.item.classList.remove('p112-k3-history-pending');
                old.item.classList.add('p112-k3-history-arrived');
            }
        }
        function flyWordToHistory(item) {
            if (!canAnimate() || !visible()) return;            if (!item || !item.isConnected) return;
            restoreFlight();
            var word = (display.textContent || '').trim();
            // A short-word BEAT mode may hide the displayed divs when the next
            // turn starts. The history node still contains the accepted word.
            var accepted = item.firstChild && item.firstChild.nodeType === 3
                ? item.firstChild.nodeValue.trim() : '';
            // Never animate errors/failed words or an accepted history word from
            // an unrelated display state. Only the displayed ACCEPTED word flies.
            if (display.querySelector('.game-fail-text')) return;
            var sourceMatches = !!accepted && word === accepted;
            if (!sourceMatches) return;
            var s = display.getBoundingClientRect();
            var d = item.getBoundingClientRect();
            if (!s.width || !s.height) return;

            var ghost = document.createElement('div');
            ghost.className = 'p112-k3-flight-ghost';
            ghost.textContent = word;
            var width = Math.min(s.width, Math.max(78, Math.min(460, 29 * word.length + 30)));
            var height = Math.min(Math.max(38, s.height), 122);
            ghost.style.fontSize = (word.length <= 6 ? 28 : 21) + 'px';
            var sx = s.left + s.width / 2;
            var sy = s.top + Math.min(s.height, 55) / 2;
            ghost.style.width = width + 'px';
            ghost.style.height = height + 'px';
            ghost.style.left = (sx - width / 2) + 'px';
            ghost.style.top = (sy - height / 2) + 'px';
            document.body.appendChild(ghost);

            // Keep real DOM/meaning and history timing intact; only their visibility is animated.
            var id = String(Date.now()) + ':' + Math.random().toString(36).slice(2);
            var flight = { id: id, ghost: ghost, animation: null, timer: 0, item: item };
            activeFlight = flight;
            if (sourceMatches) {
                display.dataset.p112K3Hidden = id;
                display.classList.add('p112-k3-consuming');
                display.classList.remove('p112-k3-mouth-open');
                void display.offsetWidth;
                display.classList.add('p112-k3-mouth-open');
            }
            item.classList.add('p112-k3-history-pending');

            var targetX = d.left + (d.width > 10 ? d.width / 2 : 100);
            var targetY = (d.height ? d.top + d.height / 2 : sy + 65);
            var dx = Math.max(-window.innerWidth, Math.min(window.innerWidth, targetX - sx));
            var dy = Math.max(-window.innerHeight, Math.min(window.innerHeight, targetY - sy));
            var steps = [
                { offset: 0, opacity: .99, transform: 'translate3d(0,0,0) scale(1)' },
                { offset: .17, opacity: 1, transform: 'translate3d(0,-3px,0) scale(1.31)' },
                { offset: .38, opacity: 1, transform: 'translate3d(0,6px,0) scale(.70)' },
                { offset: .57, opacity: 1, transform: 'translate3d(0,10px,0) scale(.12)' },
                { offset: .75, opacity: 1, transform: 'translate3d(' + (dx*.35) + 'px,' + (dy*.38) + 'px,0) scale(.24)' },
                { offset: 1, opacity: 0, transform: 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(.48)' }
            ];
            if (ghost.animate) {
                flight.animation = ghost.animate(steps, { duration: 540, easing: 'cubic-bezier(.23,.72,.25,1)', fill: 'both' });
                flight.animation.onfinish = function () { if (activeFlight === flight) restoreFlight(); };
            }
            flight.timer = window.setTimeout(function () { if (activeFlight === flight) restoreFlight(); }, 590);
        }
        function onTextChange() {
            // Legacy crossword, quiz, typing and board modes do not use the
            // word-consumption animation. Never measure or animate their DOM.
            if (!canAnimate()) {
                lastText = display.textContent || '';
                // Revert the board's one-time measured height when switching
                // from chain play to a different game type. Do this only once
                // so the style observer cannot recursively trigger itself.
                if (panelHeight) {
                    panelHeight = 0;
                    lastWrapLines = 1;
                    panel.style.removeProperty('height');
                    bar.style.removeProperty('--p112-k3-bar-height');
                    display.style.removeProperty('--p112-k3-ink-height');
                    display.classList.remove('p112-k3-word-beat', 'p112-k3-reverse');
                }
                return;
            }
            // Beat glyphs were inserted in advance, hidden. Each reveal can
            // change flex wrapping without changing display.textContent.
            var newlyRevealed = updateMode();
            if (newlyRevealed) scheduleMeasure();
            var now = display.textContent || '';
            if (now !== lastText) {
                var prev = lastText;
                lastText = now;
                if (activeFlight) releaseDisplayDuringFlight(activeFlight);
                // A replaced word or a new turn's short prompt must clear the
                // previous long-board height. Progressive typing either grows
                // from the left or (reverse mode) from the right.
                if (canMeasure() && (!now || (prev && !now.startsWith(prev) && !now.endsWith(prev)))) {
                    resetBoard();
                }
                scheduleMeasure();
                scheduleFreeFinalMeasure();
                // Recheck after the original font-size pulse has settled.
                if (settleMeasureTimer) window.clearTimeout(settleMeasureTimer);
                settleMeasureTimer = window.setTimeout(function () {
                    settleMeasureTimer = 0;
                    scheduleMeasure(true);
                }, 1100);
            }
        }
        // The legacy client animates inline font-size/margin-top with jQuery.
        // Those style writes may occur dozens of times for every character.
        // Ignore them once a glyph has appeared, and coalesce structural
        // changes / first reveal into one requestAnimationFrame callback.
        function onDisplayMutations(changes) {
            var needsUpdate = false;
            for (var i = 0; i < changes.length; i++) {
                var m = changes[i];
                if (m.type !== 'attributes') {
                    needsUpdate = true;
                    break;
                }
                var node = m.target;
                if (node.parentNode === display &&
                    node.classList && node.classList.contains('display-text') &&
                    !node.classList.contains('p112-k3-beat-enter') &&
                    node.style.display !== 'none') {
                    needsUpdate = true;
                    break;
                }
            }
            if (!needsUpdate || observationFrame) return;
            observationFrame = window.requestAnimationFrame(function () {
                observationFrame = 0;
                onTextChange();
            });
        }
        observer = new window.MutationObserver(onDisplayMutations);
        observeText();
        installHeightPrediction();

        // Called by the browser exactly after legacy pushHistory() inserts its node.
        // No change to the original pushHistory() scheduling.
        var historyObserver = new window.MutationObserver(function (changes) {
            if (!canAnimate()) return;
            for (var c = 0; c < changes.length; c++) {
                var added = changes[c].addedNodes;
                for (var i = 0; i < added.length; i++) {
                    var node = added[i];
                    if (node.nodeType !== 1 || !node.classList.contains('history-item')) continue;
                    if (historySeen.has(node)) continue;
                    historySeen.add(node);
                    flyWordToHistory(node);
                }
            }
        });
        Array.prototype.forEach.call(history.querySelectorAll('.history-item'), function (n) {
            historySeen.add(n);
        });
        historyObserver.observe(history, { childList: true });

        var lastCrosswordState = isCrossword();
        var stateObserver = new window.MutationObserver(function () {
            var crossword = isCrossword();
            // Only react to actual entry/exit, never our own temporary class.
            if (crossword === lastCrosswordState) return;
            lastCrosswordState = crossword;
            if (crossword) {
                restoreFlight();
                resetBoard();
                panel.style.removeProperty('height');
                bar.style.removeProperty('height');
                display.classList.remove('p112-k3-word-beat', 'p112-k3-reverse');
            } else if (canAnimate()) scheduleMeasure();
        });
        stateObserver.observe(panel, { attributes: true, attributeFilter: ['class'] });
        // History details: the legacy .expl tooltip is clipped by .history-holder
        // (overflow:hidden). Render a viewport-fixed tooltip outside that region.
        // Original history data/word insertion, timing and animations are unchanged.
        (function installHistoryDetails() {
            var tip = document.createElement('div');
            tip.className = 'p112-history-details';
            tip.setAttribute('role', 'tooltip');
            tip.hidden = true;
            document.body.appendChild(tip);
            var active = null;
            var lastX = 0, lastY = 0;
            function sourceWord(item) {
                var child = item.firstChild;
                while (child) {
                    if (child.nodeType === 3 && child.nodeValue.trim()) return child.nodeValue.trim();
                    child = child.nextSibling;
                }
                return item.getAttribute('data-word') || '';
            }
            function position(x, y) {
                if (tip.hidden) return;
                lastX = x; lastY = y;
                var bounds = tip.getBoundingClientRect();
                var edge = 9;
                var left = Math.max(edge, Math.min(x + 15, window.innerWidth - bounds.width - edge));
                var top = y + 18;
                if (top + bounds.height > window.innerHeight - edge) top = y - bounds.height - 12;
                top = Math.max(edge, Math.min(top, window.innerHeight - bounds.height - edge));
                tip.style.left = left + 'px'; tip.style.top = top + 'px';
            }
            function show(item, x, y, forceRefresh) {
                if (!item || item.classList.contains('p112-k3-history-pending')) return;
                if (active !== item || forceRefresh) {
                    active = item;
                    tip.replaceChildren();
                    var heading = document.createElement('div');
                    heading.className = 'p112-history-details-word';
                    heading.textContent = sourceWord(item) || '단어';
                    tip.appendChild(heading);
                    var details = document.createElement('div');
                    details.className = 'p112-history-details-mean';
                    var original = item.querySelector('.history-mean');
                    if (original) {
                        // Clone the already-rendered definition, including its meaning
                        // levels and <분류> labels; do not read raw HTML strings.
                        for (var c = original.firstChild; c; c = c.nextSibling) {
                            details.appendChild(c.cloneNode(true));
                        }
                    }
                    if (!details.textContent.trim()) details.textContent = '뜻 정보 없음';
                    tip.appendChild(details);
                    tip.hidden = false;
                    tip.scrollTop = 0;
                }
                position(x, y);
            }
            function hide() { active = null; tip.hidden = true; }
            function findItem(target) {
                if (!(target instanceof Element)) target = target && target.parentElement;
                var item = target && target.closest('.history-item');
                return item && history.contains(item) ? item : null;
            }
            history.addEventListener('pointerover', function (e) {
                var item = findItem(e.target);
                if (item && e.pointerType !== 'touch') show(item, e.clientX, e.clientY);
            });
            history.addEventListener('pointermove', function (e) {
                if (e.pointerType === 'touch') return;
                var item = findItem(e.target);
                if (item) show(item, e.clientX, e.clientY);
                else if (active) hide();
            });
            history.addEventListener('pointerout', function (e) {
                var item = findItem(e.target);
                if (item && item === active && !item.contains(e.relatedTarget)) hide();
            });
            history.addEventListener('focusin', function (e) {
                var item = findItem(e.target);
                if (item) { var r = item.getBoundingClientRect(); show(item, r.left+r.width/2, r.top+r.height/2); }
            });
            history.addEventListener('focusout', function (e) {
                if (active && !active.contains(e.relatedTarget)) hide();
            });
            // Free-mode metadata arrives after the word is accepted. Refresh the
            // visible tooltip once when that same entry gets its new meaning/theme.
            history.addEventListener('p112-history-info-updated', function (e) {
                if (active && active === e.target) show(active, lastX, lastY, true);
            });
            // A long definition can be scrolled with the wheel over its history item.
            history.addEventListener('wheel', function (e) {
                if (active && !tip.hidden && tip.scrollHeight > tip.clientHeight) {
                    tip.scrollTop += e.deltaY;
                    e.preventDefault();
                }
            }, { passive: false });
            window.addEventListener('scroll', hide, { passive: true });
            window.addEventListener('blur', hide);
            window.addEventListener('resize', function () { if (active) position(lastX,lastY); });
        })();

        window.addEventListener('resize', scheduleMeasure, { passive: true });
        updateMode();
        scheduleMeasure();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})(window, document);
