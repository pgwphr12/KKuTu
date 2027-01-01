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
            return !!(room && window.MODE && ['XBB','KBB','EBB'].includes(window.MODE[room.mode]));
        }
        function canAnimate() { return !panel.classList.contains('lag-guard') && !isCrossword() && (isWordMotionMode() || isFreeMode()); }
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
        function isTransientDisplay() {
            return display.classList.contains('k3-accepted') || !!display.querySelector('.game-fail-text');
        }
        function measure() {
            rafId = 0;
            if (!canMeasure() || isTransientDisplay()) return;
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
        function closeMouth(item) {
            if (!visible() || display.querySelector('.game-fail-text')) return;
            const accepted = item.firstChild && item.firstChild.nodeValue;
            if (!accepted || display.textContent.trim() !== accepted.trim()) return;
            panel.classList.remove('k3-shut');
            const bounds = panel.getBoundingClientRect();
            const left = panel.querySelector('.jjoEyeL').getBoundingClientRect();
            const right = panel.querySelector('.jjoEyeR').getBoundingClientRect();
            panel.style.setProperty('--blink-left', (left.left - bounds.left + 16) + 'px');
            panel.style.setProperty('--blink-right', (right.left - bounds.left + 16) + 'px');
            panel.style.setProperty('--blink-y', (left.top - bounds.top + 13) + 'px');
            // Keep the closed edge aligned if the next prompt resets a tall board.
            const height = bar.getBoundingClientRect().height;
            const contentHeight = parseFloat(window.getComputedStyle(bar).height);
            panel.style.setProperty('--jaw-drop', (height - 37) + 'px');
            panel.style.setProperty('--k3-start-height', contentHeight + 'px');
            // Use the allotted turn time, not the remaining countdown.
            const turn = Number(window.$data.turnTime) || 8100;
            const duration = Math.max(240, Math.min(650, Math.round(turn * 0.065)));
            panel.style.setProperty('--k3-duration', duration + 'ms');
            // Keep the widening inside the visible game area on narrow screens.
            const area = root.getBoundingClientRect();
            const room = Math.max(0, Math.min(bounds.left - area.left, area.right - bounds.right));
            const spread = Math.min(0.158, 2 * room / bounds.width);
            panel.style.setProperty('--k3-spread', String(spread));
            display.classList.add('k3-accepted');
            panel.classList.add('k3-shut');
        }
        panel.addEventListener('animationend', function (event) {
            if (event.target !== panel || event.animationName !== 'k3Jaw') return;
            panel.classList.remove('k3-shut');
            if (display.classList.contains('k3-accepted')) resetBoard();
        });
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
            if (display.querySelector('.game-fail-text')) {
                lastText = display.textContent || '';
                updateMode();
                resetBoard();
                return;
            }
            if (display.classList.contains('k3-accepted')) return;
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
            if (panel.classList.contains('lag-guard')) return;
            var needsUpdate = false;
            for (var i = 0; i < changes.length; i++) {
                var m = changes[i];
                if (m.type !== 'attributes') {
                    // A prompt may repeat the same text. Use the DOM replacement,
                    // not string equality, to release the previous answer.
                    display.classList.remove('k3-accepted');
                    if (display.querySelector('.game-fail-text')) {
                        panel.classList.remove('k3-shut');
                        resetBoard();
                    }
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
        window.kkutuSyncLagGuard = function () {
            var data = window.$data;
            var enabled = !!(data && ((data.opts && data.opts.lagguard) ||
                (data.room && data.room.opts && data.room.opts.lagguard)));
            if (enabled === panel.classList.contains('lag-guard')) return;
            panel.classList.toggle('lag-guard', enabled);
            if (enabled) {
                if (rafId) window.cancelAnimationFrame(rafId);
                if (observationFrame) window.cancelAnimationFrame(observationFrame);
                rafId = observationFrame = 0;
                window.clearTimeout(settleMeasureTimer);
                window.clearTimeout(freeMeasureTail);
                settleMeasureTimer = freeMeasureTail = 0;
                restoreFlight();
                panel.classList.remove('k3-shut');
                display.classList.remove('k3-accepted', 'p112-k3-word-beat', 'p112-k3-reverse', 'p112-k3-consuming', 'p112-k3-mouth-open');
                panelHeight = 0;
                lastWrapLines = 1;
                panel.style.removeProperty('height');
                bar.style.removeProperty('--p112-k3-bar-height');
                display.style.removeProperty('--p112-k3-ink-height');
                display.style.removeProperty('font-size');
            } else {
                scheduleMeasure(true);
            }
        };
        window.kkutuSyncLagGuard();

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
                    closeMouth(node);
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
                panel.classList.remove('k3-shut');
                display.classList.remove('k3-accepted');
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
