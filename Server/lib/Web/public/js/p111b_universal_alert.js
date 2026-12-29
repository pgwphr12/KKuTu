/*
 * 파얼끄투 P1.1.1b 공통 비차단 대화 상자.
 * alert: 기존 window.alert 함수에서 동일한 창 사용 (반환값 undefined).
 * confirm/prompt: 기존 동기 API를 덮어쓰지 않고, 호출부가 Promise를 await하도록 변환.
 */
(function () {
  'use strict';
  if (window.__p111bUniversalAlertInstalled) return;
  window.__p111bUniversalAlertInstalled = true;

  var pending = [];
  var current = null;
  var root = null;
  var panel = null;
  var titleNode = null;
  var messageNode = null;
  var inputNode = null;
  var acceptButton = null;
  var cancelButton = null;
  var closeButton = null;
  var priorFocus = null;
  var maxPending = 100;

  function asText(value) {
    try { return String(value); }
    catch (err) { return '메시지를 표시할 수 없습니다.'; }
  }
  function element(tag, cls, text) {
    var el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function mount() {
    if (root) return true;
    if (!document.body) return false;
    root = element('div', 'p111b-ui-dialog-overlay');
    root.id = 'p111b-ui-dialog-overlay';
    root.hidden = true;
    root.style.display = 'none';
    panel = element('section', 'p111b-ui-dialog-panel');
    panel.setAttribute('role', 'alertdialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'p111b-ui-dialog-title');
    panel.setAttribute('aria-describedby', 'p111b-ui-dialog-message');

    var heading = element('div', 'p111b-ui-dialog-head');
    titleNode = element('strong', 'p111b-ui-dialog-title', '알림');
    titleNode.id = 'p111b-ui-dialog-title';
    closeButton = element('button', 'p111b-ui-dialog-close', '×');
    closeButton.type = 'button';
    closeButton.title = '닫기';
    closeButton.setAttribute('aria-label', '닫기');
    heading.appendChild(titleNode);
    heading.appendChild(closeButton);

    messageNode = element('div', 'p111b-ui-dialog-message');
    messageNode.id = 'p111b-ui-dialog-message';
    inputNode = element('input', 'p111b-ui-dialog-input');
    inputNode.type = 'text';
    inputNode.autocomplete = 'off';
    inputNode.setAttribute('aria-label', '입력');
    var actions = element('div', 'p111b-ui-dialog-actions');
    cancelButton = element('button', 'p111b-ui-dialog-cancel', '취소');
    cancelButton.type = 'button';
    acceptButton = element('button', 'p111b-ui-dialog-ok', '확인');
    acceptButton.type = 'button';
    actions.appendChild(cancelButton);
    actions.appendChild(acceptButton);
    panel.appendChild(heading);
    panel.appendChild(messageNode);
    panel.appendChild(inputNode);
    panel.appendChild(actions);
    root.appendChild(panel);
    document.body.appendChild(root);

    acceptButton.addEventListener('click', function () { finish(true); });
    cancelButton.addEventListener('click', function () { finish(false); });
    closeButton.addEventListener('click', function () { finish(false); });
    document.addEventListener('keydown', function (event) {
      if (!current) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        finish(true);
      } else if (event.key === 'Tab') {
        var focusables = current.type === 'alert'
          ? [closeButton, acceptButton]
          : (current.type === 'prompt' ? [closeButton, inputNode, cancelButton, acceptButton] : [closeButton, cancelButton, acceptButton]);
        var idx = focusables.indexOf(document.activeElement);
        if (event.shiftKey && idx <= 0) { event.preventDefault(); focusables[focusables.length - 1].focus(); }
        else if (!event.shiftKey && idx === focusables.length - 1) { event.preventDefault(); focusables[0].focus(); }
      }
    }, true);
    return true;
  }

  function showNext() {
    if (current || !pending.length || !mount()) return;
    if (window.kkutuMenuExit) window.kkutuMenuExit.cancel(panel);
    current = pending.shift();
    priorFocus = document.activeElement;
    titleNode.textContent = current.type === 'confirm' ? '확인' : (current.type === 'prompt' ? '입력' : '알림');
    messageNode.textContent = current.message;
    inputNode.style.display = current.type === 'prompt' ? 'block' : 'none';
    inputNode.value = current.type === 'prompt' ? current.defaultValue : '';
    cancelButton.style.display = current.type === 'alert' ? 'none' : 'inline-block';
    panel.setAttribute('role', current.type === 'alert' ? 'alertdialog' : 'dialog');
    root.hidden = false;
    root.style.display = 'flex';
    // Replay for each queued message, even if hide/show shares one paint.
    if (typeof panel.getAnimations === 'function') {
      var openingAnimations = panel.getAnimations();
      for (var ai = 0; ai < openingAnimations.length; ai++) {
        if (openingAnimations[ai].animationName === 'p112-alert-unfold') {
          openingAnimations[ai].currentTime = 0;
          openingAnimations[ai].play();
        }
      }
    }
    if (current.type === 'prompt') {
      inputNode.focus();
      inputNode.select();
    } else {
      (current.type === 'confirm' ? cancelButton : acceptButton).focus();
    }
  }

  function finish(accepted) {
    if (!current) return;
    var item = current;
    var result = item.type === 'prompt' ? (accepted ? inputNode.value : null) : !!accepted;
    if (window.kkutuMenuExit) window.kkutuMenuExit.close(panel);
    current = null;
    root.hidden = true;
    root.style.display = 'none';
    if (priorFocus && typeof priorFocus.focus === 'function') {
      try { priorFocus.focus(); } catch (ignore) {}
    }
    priorFocus = null;
    if (item.resolve) item.resolve(result);
    if (pending.length) window.setTimeout(showNext, 0);
  }

  function enqueue(type, message, defaultValue) {
    if (pending.length >= maxPending) {
      return type === 'alert' ? undefined : Promise.resolve(type === 'prompt' ? null : false);
    }
    if (type === 'alert') {
      pending.push({ type: type, message: asText(message) });
      showNext();
      return undefined;
    }
    return new Promise(function (resolve) {
      pending.push({ type: type, message: asText(message), defaultValue: defaultValue === undefined ? '' : asText(defaultValue), resolve: resolve });
      showNext();
    });
  }
  function universalAlert(value) { enqueue('alert', value); }
  window.parkeolruAlert = universalAlert;
  window.parkeolruConfirm = function (message) { return enqueue('confirm', message); };
  window.parkeolruPrompt = function (message, value) { return enqueue('prompt', message, value); };

  // alert() 재정의를 막아 기존 페이지에서도 일관된 알림 표시.
  try {
    var descriptor = Object.getOwnPropertyDescriptor(window, 'alert');
    if (!descriptor || descriptor.configurable) {
      Object.defineProperty(window, 'alert', {
        configurable: true, enumerable: true,
        get: function () { return universalAlert; },
        set: function () { /* 이전 스크립트의 덮어쓰기 방지 */ }
      });
    } else window.alert = universalAlert;
  } catch (err) { try { window.alert = universalAlert; } catch (ignore) {} }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showNext);
  } else showNext();
})();
