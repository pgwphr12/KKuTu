/* GPL-3.0-or-later. KKuTu menu exit painting; actual close logic stays synchronous. */
(function () {
  'use strict';
  if (window.kkutuMenuExit || !window.jQuery) return;
  var $ = window.jQuery, pending = new WeakMap();
  var paint = ('display position float clear box-sizing width height min-width min-height max-width max-height ' +
    'margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left ' +
    'border-top border-right border-bottom border-left border-radius background color opacity ' +
    'font font-family font-size font-weight line-height letter-spacing text-align text-decoration white-space ' +
    'vertical-align overflow overflow-x overflow-y flex flex-direction flex-wrap align-items justify-content gap ' +
    'grid-template-columns grid-template-rows object-fit box-shadow text-shadow visibility transform transform-origin top left right bottom').split(' ');
  function cancel(element) {
    var job = pending.get(element);
    if (!job) return;
    pending.delete(element);
    if (job.animation) job.animation.cancel();
    job.ghost.remove();
  }
  function close(element) {
    if (!element || !element.isConnected || typeof element.animate !== 'function') return;
    var rect = element.getBoundingClientRect(), style = getComputedStyle(element);
    if (!rect.width || !rect.height || style.display === 'none' || +style.opacity === 0) return;
    cancel(element);
    var ghost = element.cloneNode(true), originals = [element].concat([].slice.call(element.querySelectorAll('*')));
    var copies = [ghost].concat([].slice.call(ghost.querySelectorAll('*')));
    // Preserve ID-scoped skinning without duplicate IDs, handlers or focusable controls.
    for (var i = 0; i < copies.length; i++) {
      var copy = copies[i], source = originals[i], computed = getComputedStyle(source);
      copy.removeAttribute('id'); copy.removeAttribute('name'); copy.removeAttribute('autofocus');
      [].slice.call(copy.attributes).forEach(function (a) { if (/^on/i.test(a.name)) copy.removeAttribute(a.name); });
      for (var k = 0; k < paint.length; k++) copy.style.setProperty(paint[k], computed.getPropertyValue(paint[k]));
      copy.style.setProperty('animation', 'none', 'important');
      copy.style.setProperty('transition', 'none', 'important');
      copy.style.setProperty('pointer-events', 'none', 'important');
      if ('value' in source && 'value' in copy) copy.value = source.value;
      if ('checked' in source && 'checked' in copy) copy.checked = source.checked;
    }
    ghost.className = 'kkutu-dialog-exit-ghost';
    ghost.setAttribute('aria-hidden', 'true'); ghost.setAttribute('inert', '');
    var w = element.offsetWidth, h = element.offsetHeight;
    var fixed = {position:'fixed',display:'block',boxSizing:'border-box',margin:'0',
      width:w+'px',height:h+'px',minWidth:'0',minHeight:'0',maxWidth:'none',maxHeight:'none',
      left:(rect.x+(rect.width-w)/2)+'px',top:(rect.y+(rect.height-h)/2)+'px',right:'auto',bottom:'auto',
      transform:'none',transformOrigin:'50% 50%',scale:'1 1',zIndex:style.zIndex};
    var overlay = element.closest('#p111b-ui-dialog-overlay');
    if (overlay) fixed.zIndex = getComputedStyle(overlay).zIndex;
    for (var key in fixed) ghost.style[key] = fixed[key];
    // No copied media/frame/script is allowed to start a new playback or script.
    [].forEach.call(ghost.querySelectorAll('script,iframe,video,audio'), function (e) { e.remove(); });
    document.body.appendChild(ghost);
    var animation = ghost.animate([
      {opacity:style.opacity,scale:(rect.width/w)+' '+(rect.height/h)},
      {opacity:0,scale:(rect.width/w)+' 0.66'}
    ], {duration:180,easing:'cubic-bezier(0.4, 0, 1, 1)',fill:'forwards'});
    var job = {ghost:ghost,animation:animation}; pending.set(element,job);
    function remove() { if (pending.get(element) === job) { pending.delete(element); ghost.remove(); } }
    animation.finished.then(remove,remove);
  }
  var hide = $.fn.hide, show = $.fn.show;
  $.fn.hide = function () {
    if (!arguments.length || arguments[0] == null) this.each(function () { if (this.matches && this.matches('.dialog,#p111b-global-alert')) close(this); });
    return hide.apply(this,arguments);
  };
  $.fn.show = function () {
    this.each(function () { if (this.matches && this.matches('.dialog,#p111b-global-alert')) cancel(this); });
    return show.apply(this,arguments);
  };
  window.kkutuMenuExit = {close:close,cancel:cancel};
})();
