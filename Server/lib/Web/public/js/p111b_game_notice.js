/* 파얼끄투 P1.1.1b: 브라우저 alert 대신 게임 내 알림 다이얼로그 사용 */
(function () {
    'use strict';

    // 공통 알림창이 설치되었다면 게임 전용 alert 오버라이드는 실행하지 않습니다.
    // 동일 페이지에 여러 알림 UI가 중복 생성되는 것을 막습니다.
    if (window.__p111bUniversalAlertInstalled) return;

    var messages = [];
    var opened = false;
    var dialog = null;
    var textNode = null;
    var okButton = null;
    var closeButton = null;
    var lastMessage = null;
    var MAX_PENDING = 30;

    function toMessage(value) {
        if (value === undefined) return 'undefined';
        if (value === null) return 'null';
        try { return String(value); }
        catch (error) { return '[메시지를 표시할 수 없습니다]'; }
    }

    function center() {
        if (!opened || !dialog) return;
        // CSS가 50% 위치와 transform을 사용하여 화면 중앙에 고정한다.
        dialog.style.left = '50%';
        dialog.style.top = '50%';
        dialog.style.transform = 'translate(-50%, -50%)';
    }

    function hide() {
        if (!opened || !dialog) return;
        opened = false;
        dialog.style.display = 'none';
        dialog.classList.remove('dialog-front');
        lastMessage = null;
        if (messages.length) window.setTimeout(showNext, 0);
    }

    function setup() {
        if (dialog) return true;
        dialog = document.getElementById('GameAlertDiag');
        if (!dialog) return false;
        textNode = document.getElementById('game-alert-message');
        okButton = document.getElementById('game-alert-ok');
        if (!textNode || !okButton) return false;
        okButton.addEventListener('click', hide);
        var head = dialog.querySelector('.dialog-head');
        if (head) {
            closeButton = document.createElement('button');
            closeButton.type = 'button';
            closeButton.className = 'closeBtn game-alert-close';
            closeButton.setAttribute('aria-label', '알림 닫기');
            closeButton.title = '닫기';
            head.appendChild(closeButton);
            closeButton.addEventListener('click', hide);
        }
        window.addEventListener('resize', center);
        document.addEventListener('keydown', function (event) {
            if (!opened) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                hide();
            } else if (event.key === 'Enter' && dialog.contains(document.activeElement)) {
                event.preventDefault();
                hide();
            }
        }, true);
        return true;
    }

    function showNext() {
        if (opened || !messages.length) return;
        if (!setup()) return;
        var message = messages.shift();
        textNode.textContent = message; // 외부/서버 메시지를 HTML로 해석하지 않음
        opened = true;
        lastMessage = message;
        dialog.style.display = 'block';
        dialog.classList.add('dialog-front');
        center();
    }

    function queueAlert(value) {
        var message = toMessage(value);
        // 같은 오류가 빠르게 반복되며 대기열이 무한히 늘어나는 현상 방지
        if (lastMessage === message || messages[messages.length - 1] === message) return;
        if (messages.length >= MAX_PENDING) return;
        messages.push(message);
        showNext();
    }

    // 게임 내 alert() 호출은 기존의 반환값(undefined)을 유지하되 UI는 비차단 처리.
    // confirm()/prompt()는 동기적 결과를 게임 코드가 사용하므로 그대로 둔다.
    window.alert = function (message) {
        queueAlert(message);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { showNext(); }, { once: true });
    } else {
        showNext();
    }
})();
