/*
 * Data-saver bootstrap. Inlined in <head> so it runs before images are
 * requested. Source of truth: localStorage('data-saver') = 'on' | 'off';
 * when unset, the browser's own Save-Data preference decides.
 *
 * In saver mode each <source data-saver-srcset> has its srcset replaced by the
 * capped list as the parser inserts it, so lazy images only ever fetch the
 * small renditions. (An eager hero may already be in flight via the preload
 * scanner on the very first visit; later visits are covered.)
 */
(function () {
  var root = document.documentElement;
  var KEY = 'data-saver';
  function stored() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }
  function wanted() {
    var s = stored();
    if (s === 'on' || s === 'off') return s === 'on';
    var c = navigator.connection;
    return !!(c && c.saveData);
  }
  function swap(el, on) {
    if (on) {
      if (!el.hasAttribute('data-full-srcset')) el.setAttribute('data-full-srcset', el.getAttribute('srcset') || '');
      el.setAttribute('srcset', el.getAttribute('data-saver-srcset'));
    } else if (el.hasAttribute('data-full-srcset')) {
      el.setAttribute('srcset', el.getAttribute('data-full-srcset'));
    }
  }
  function applyAll(scope, on) {
    if (scope.nodeType !== 1) return;
    if (scope.hasAttribute('data-saver-srcset')) swap(scope, on);
    var list = scope.querySelectorAll('[data-saver-srcset]');
    for (var i = 0; i < list.length; i++) swap(list[i], on);
  }
  var observer = null;
  function set(on) {
    root.setAttribute('data-saver', on ? 'on' : 'off');
    applyAll(root, on);
    if (on && !observer) {
      observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var nodes = records[i].addedNodes;
          for (var j = 0; j < nodes.length; j++) applyAll(nodes[j], true);
        }
      });
      observer.observe(root, {childList: true, subtree: true});
    } else if (!on && observer) {
      observer.disconnect();
      observer = null;
    }
  }
  set(wanted());
  window.__dataSaver = {
    get on() {
      return root.getAttribute('data-saver') === 'on';
    },
    toggle: function () {
      var next = !this.on;
      try {
        localStorage.setItem(KEY, next ? 'on' : 'off');
      } catch (e) {}
      set(next);
      window.dispatchEvent(new CustomEvent('datasaverchange', {detail: {on: next}}));
      return next;
    },
  };
})();
