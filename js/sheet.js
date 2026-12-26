/* Bottom sheet shared by the map and the screens. Needs css/sheet.css; examples in prototyp/blad-demo.html.

   const h = Sheet.open({
     title,              // string (shown as text) or an element (for example a name field); optional
     label,              // accessible name when title is missing or an element
     content,            // element or HTML string (the caller escapes user text)
     render(body, h),    // alternative to content; runs again on h.setContent() without arguments
     snaps,              // e.g. ['peek', 'half', 'full'] or fractions of the viewport height such as 0.35.
                         // Omit for one sheet as tall as its content, at most about 90 % of the viewport.
     initial,            // start snap; default the first in snaps
     modal,              // default true. false: no backdrop, the page behind stays interactive
     dismissible,        // default true. Drag down, backdrop tap and Escape close the sheet
     closeButton,        // default true when modal or dismissible
     bottomOffset,       // px or CSS length kept free below the sheet, e.g. for a tab bar. Default 0 for modal
                         // sheets and the CSS variable --sheet-bottom-offset (set on :root) for non-modal ones
     id,                 // opening the same id again replaces the open sheet without a new slide-in
     onSnap(snap, height), onClose(reason)   // reason: 'api' 'button' 'drag' 'backdrop' 'escape' 'replace'
   });
   h.close()  h.setSnap(snap)  h.snap()  h.setContent(content?)  h.setTitle(title)  h.height()  h.isOpen()  h.el  h.body
   Sheet.top()  Sheet.closeAll()  Sheet.settle()

   h.height() is where the sheet is heading when it is animating and the live value during a drag. bottomOffset is
   not included.
   setContent keeps the scroll position; set h.body.scrollTop = 0 for new content.
   Classes for use in the content: sheet-sticky (header that stays at the top), sheet-foot (buttons that stay at the
   bottom, last in the content). Class on h.el: sheet-dodge hides the sheet while something is dragged on the map. */

const Sheet = (() => { // KARTA:blad
  const DURATION = 260, GAP = 20, HALF = 0.52, CONTENT_MAX = 0.9, SLOP = 4, KEYBOARD_MIN = 80;
  const INTERACTIVE = 'button, a, input, select, textarea, label, [contenteditable]';
  const FIELDS = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]), textarea, [contenteditable]';
  const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  const stack = [];           // open sheets, bottom to top
  const closing = new Set();  // closed sheets that are still sliding out
  let serial = 0, pageGuard = null;

  const make = (tag, cls, parent) => { const n = document.createElement(tag); n.className = cls; if (parent) parent.appendChild(n); return n; };
  const px = v => parseFloat(v) || 0;
  const activeField = s => { const a = document.activeElement; return a && s.panel.contains(a) && a.matches(FIELDS) ? a : null; };

  // ── Heights ──
  function measure(s) {
    const keyboard = keyboardFor(s);
    s.layer.classList.toggle('sheet-kb', !!keyboard);
    s.panel.style.bottom = '';
    const css = getComputedStyle(s.layer), total = s.layer.clientHeight, offset = px(getComputedStyle(s.panel).bottom);
    if (keyboard) s.panel.style.bottom = keyboard.bottom + 'px';
    const avail = total - offset - px(css.paddingTop), full = avail - GAP;
    const room = Math.max(120, keyboard ? total - keyboard.bottom - keyboard.top - GAP : full);
    const size = snap => {
      const h = snap === 'peek' ? s.head.offsetHeight + px(css.paddingBottom) : snap === 'half' ? avail * HALF : snap === 'full' ? full : total * snap;
      return Math.round(Math.min(h, full, room));
    };
    return { bottom: keyboard ? keyboard.bottom : offset, size, max: Math.round(Math.min(avail * CONTENT_MAX, room)) };
  }
  // iOS keeps position: fixed elements behind the keyboard; only visualViewport tells how much is covered.
  function keyboardFor(s) {
    const v = window.visualViewport;
    if (!v || !activeField(s) || Math.abs((v.scale || 1) - 1) > 0.01) return null;
    const bottom = Math.round(s.layer.clientHeight - v.height - v.offsetTop);
    return bottom > KEYBOARD_MIN ? { bottom, top: v.offsetTop } : null;
  }
  function layout(s, animate) {
    if (s.drag) return;
    const m = measure(s), target = s.snaps ? m.size(s.snap) : null;
    if (target === s.target && m.max === s.max && m.bottom === s.bottom) return;
    Object.assign(s, { target, max: m.max, bottom: m.bottom });
    const set = () => { s.panel.style.maxHeight = s.snaps ? 'none' : m.max + 'px'; s.panel.style.height = s.snaps ? target + 'px' : ''; };
    if (animate) set(); else still(s, set);
  }
  // Applies a change without transition, also ending one that is running.
  function still(s, change) {
    s.layer.classList.add('sheet-still'); change(); s.panel.offsetHeight; s.layer.classList.remove('sheet-still');
  }
  const heightOf = s => !s.open ? 0 : s.drag ? s.drag.h : s.snaps ? s.target : s.panel.offsetHeight;

  function goSnap(s, snap) {
    const changed = snap !== s.snap;
    s.snap = snap; layout(s, true);
    if (changed && s.o.onSnap) s.o.onSnap(snap, heightOf(s));
  }
  function nextSnap(s) {
    const { size } = measure(s), order = [...s.snaps].sort((a, b) => size(a) - size(b));
    goSnap(s, order[(order.indexOf(s.snap) + 1) % order.length]);
  }

  // ── Dragging (shared by the header, which uses pointer events, and the body, which uses touch events) ──
  function dragStart(s, y) {
    const m = measure(s), sizes = s.snaps ? s.snaps.map(m.size) : [s.panel.offsetHeight];
    const h = s.layer.getBoundingClientRect().bottom - m.bottom - s.panel.getBoundingClientRect().top;
    s.drag = { y, start: h, h, size: m.size, lo: Math.min(...sizes), hi: Math.max(...sizes), track: [] };
    s.layer.classList.add('sheet-dragging');
    dragMove(s, y);
  }
  function dragMove(s, y) {
    const d = s.drag, now = performance.now();
    d.track.push([now, y]); while (now - d.track[0][0] > 100) d.track.shift();
    d.h = Math.min(d.hi, d.start - (y - d.y));
    let below = Math.max(0, d.lo - d.h);
    if (below && !s.o.dismissible) { below = Math.min(24, below * 0.25); d.h = d.lo - below; }
    if (s.snaps) s.panel.style.height = Math.max(d.lo, d.h) + 'px';
    s.panel.style.transform = below ? `translateY(${below}px)` : '';
    if (s.backdrop) s.backdrop.style.opacity = below ? Math.max(0, 1 - below / d.lo) : '';
  }
  function dragEnd(s, cancelled) {
    const d = s.drag, now = performance.now(), t = d.track.filter(p => now - p[0] <= 100);
    const span = t.length > 1 ? now - t[0][0] : 0;
    const speed = cancelled || span < 10 ? 0 : (t[t.length - 1][1] - t[0][1]) / span;
    const aim = d.h - speed * 150;
    s.panel.offsetHeight;
    s.drag = null; s.layer.classList.remove('sheet-dragging');
    s.panel.style.transform = ''; if (s.backdrop) s.backdrop.style.opacity = '';
    if (!cancelled && s.o.dismissible && d.h < d.lo && d.lo - aim > Math.min(90, d.lo / 2)) return close(s, 'drag');
    s.target = null;  // the drag has changed the height, so the layout must be applied again
    goSnap(s, !s.snaps || cancelled ? s.snap : [...s.snaps].sort((a, b) => Math.abs(d.size(a) - aim) - Math.abs(d.size(b) - aim))[0]);
  }

  function wireHeader(s) {
    const head = s.head; let p = null, dragged = false;
    const capture = id => { try { head.setPointerCapture(id); } catch (e) { /* the pointer is already gone */ } };
    head.addEventListener('pointerdown', e => {
      if (s.drag || e.button || e.target.closest('input, select, textarea, [contenteditable]')) return;
      p = { id: e.pointerId, y: e.clientY }; dragged = false;
      if (!e.target.closest(INTERACTIVE)) capture(p.id);
    });
    head.addEventListener('pointermove', e => {
      if (!p || e.pointerId !== p.id || !s.open) return;
      if (!s.drag && Math.abs(e.clientY - p.y) >= SLOP) { dragged = true; capture(p.id); dragStart(s, p.y); }
      if (s.drag) dragMove(s, e.clientY);
    });
    const end = e => {
      if (!p || e.pointerId !== p.id) return;
      p = null; if (s.drag) dragEnd(s, e.type === 'pointercancel');
      setTimeout(() => { dragged = false; }, 50);
    };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
    head.addEventListener('click', e => { if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); } }, true);
    head.addEventListener('click', e => {
      const hit = e.target.closest(INTERACTIVE);
      if (s.open && s.snaps && s.snaps.length > 1 && (!hit || hit === s.grab)) nextSnap(s);
    });
  }

  // Touch events are needed here: once the browser starts scrolling it cancels the pointer, and only an early
  // preventDefault on touchmove can turn a downward pull at the top of the content into a drag of the sheet.
  function wireTouch(s) {
    let t = null;
    const finish = cancelled => { if (t && t.mode === 'drag' && s.drag) dragEnd(s, cancelled); t = null; };
    s.layer.addEventListener('touchstart', e => {
      if (e.touches.length > 1) { finish(true); t = { mode: 'block' }; return; }
      t = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: s.body.contains(e.target) ? null : 'block' };
      if (t.mode) return;
      for (let n = e.target; n !== s.body; n = n.parentElement) if (n.matches('input[type=range]') || getComputedStyle(n).touchAction === 'none') t.mode = 'native';
    }, { passive: true });
    s.layer.addEventListener('touchmove', e => {
      if (!t) return;
      const q = e.touches[0];
      if (!t.mode) {
        const dx = q.clientX - t.x, dy = q.clientY - t.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return;
        t.mode = Math.abs(dx) > Math.abs(dy) || canScroll(e.target, s.body, dy) ? 'native' : dy > 0 && s.open ? 'drag' : 'block';
        if (t.mode === 'drag') dragStart(s, t.y);
      }
      if (t.mode === 'native') return;
      if (e.cancelable) e.preventDefault();
      if (t.mode === 'drag' && s.drag) dragMove(s, q.clientY);
    }, { passive: false });
    s.layer.addEventListener('touchend', e => { if (!e.touches.length) finish(false); });
    s.layer.addEventListener('touchcancel', () => finish(true));
  }
  function canScroll(from, body, dy) {
    if (!body.contains(from)) from = body;  // the content may have been replaced during the touch
    for (let n = from; n; n = n.parentElement) {
      if (n === body || /auto|scroll/.test(getComputedStyle(n).overflowY)) {
        if (dy > 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
      }
      if (n === body) return false;
    }
    return false;
  }

  // ── Open and close ──
  function open(options) {
    const o = { modal: true, dismissible: true, ...options };
    const before = o.id != null && stack.find(q => q.o.id === o.id);
    const s = { o, open: true, snaps: o.snaps && o.snaps.length ? [...o.snaps] : null, serial: ++serial };
    if (s.snaps) {
      const bad = s.snaps.find(q => !['peek', 'half', 'full'].includes(q) && !(q > 0 && q <= 1));
      if (bad !== undefined) throw new Error('Sheet: unknown snap ' + bad);
      s.snap = s.snaps.includes(o.initial) ? o.initial : before && s.snaps.includes(before.snap) ? before.snap : s.snaps[0];
    }
    if (before) { close(before, 'replace'); remove(before); }
    build(s);
    s.from = document.activeElement;
    document.body.appendChild(s.layer);
    try { fill(s, o.content); } catch (e) { s.open = false; s.layer.remove(); throw e; }
    if (!s.open) { s.layer.remove(); return s.handle; }  // render closed the sheet
    stack.push(s);
    syncStack();
    layout(s);
    if (before) still(s, () => s.layer.classList.add('sheet-in')); else { s.panel.offsetHeight; s.layer.classList.add('sheet-in'); }
    if (o.modal) s.panel.focus({ preventScroll: true });
    s.observer = new ResizeObserver(() => { if (s.open) layout(s); });
    s.observer.observe(s.head); s.observer.observe(s.layer);
    return s.handle;
  }

  function build(s) {
    const o = s.o, layer = s.layer = make('div', 'sheet-layer ' + (o.modal ? 'sheet-modal' : 'sheet-nonmodal'));
    if (o.bottomOffset != null) layer.style.setProperty('--sheet-bottom', typeof o.bottomOffset === 'number' ? o.bottomOffset + 'px' : o.bottomOffset);
    if (o.modal) {
      s.backdrop = make('div', 'sheet-backdrop', layer);
      // The press must also start here. Otherwise the click that follows a sheet opened on pointerup would close it.
      let pressed = false;
      s.backdrop.addEventListener('pointerdown', () => { pressed = true; });
      s.backdrop.addEventListener('click', () => { if (pressed && o.dismissible) close(s, 'backdrop'); pressed = false; });
    }
    const panel = s.panel = make('section', 'sheet-panel', layer);
    panel.tabIndex = -1; panel.setAttribute('role', 'dialog');
    if (o.modal) panel.setAttribute('aria-modal', 'true');
    if (o.id != null) panel.dataset.sheetId = o.id;
    s.head = make('div', 'sheet-head', panel);
    s.grab = make(s.snaps && s.snaps.length > 1 ? 'button' : 'div', 'sheet-grab', s.head);
    if (s.grab.tagName === 'BUTTON') { s.grab.type = 'button'; s.grab.setAttribute('aria-label', 'Ändra panelens höjd'); }
    const row = make('div', 'sheet-row', s.head);
    s.title = make('div', 'sheet-title', row);
    if (o.closeButton != null ? o.closeButton : o.modal || o.dismissible) {
      const x = make('button', 'sheet-close', row); x.type = 'button'; x.setAttribute('aria-label', 'Stäng');
      x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      x.addEventListener('click', () => close(s, 'button'));
    }
    s.body = make('div', 'sheet-body', panel);
    s.handle = {
      el: panel, body: s.body,
      close: () => close(s, 'api'), isOpen: () => s.open, height: () => Math.round(heightOf(s)), snap: () => s.snap,
      setSnap(snap) {
        if (!s.open) return;
        if (!s.snaps || !s.snaps.includes(snap)) { console.warn('Sheet: snap not in this sheet:', snap); return; }
        goSnap(s, snap);
      },
      setContent(content) { if (s.open) fill(s, content); },
      setTitle(title) { if (s.open) setTitle(s, title); }
    };
    setTitle(s, o.title);
    wireHeader(s); wireTouch(s);
    panel.addEventListener('keydown', e => trapTab(s, e));
    panel.addEventListener('focusin', () => { if (activeField(s)) { guardPage(s.o.modal ? Infinity : 800); onViewport(); } });
    panel.addEventListener('focusout', () => { if (pageGuard) guardPage(800); });
  }
  function setTitle(s, title) {
    s.title.textContent = '';
    s.panel.removeAttribute('aria-labelledby'); s.panel.removeAttribute('aria-label');
    if (title instanceof Element) s.title.appendChild(title);
    else if (title) { const h = make('h2', 'sheet-h', s.title); h.id = 'sheet-h-' + s.serial; h.textContent = title; s.panel.setAttribute('aria-labelledby', h.id); return; }
    s.panel.setAttribute('aria-label', s.o.label || 'Panel');
  }
  function fill(s, content) {
    if (content === undefined) { if (s.o.render) s.o.render(s.body, s.handle); }
    else if (content instanceof Node) s.body.replaceChildren(content);
    else s.body.innerHTML = content == null ? '' : content;
  }

  function close(s, reason) {
    if (!s.open) return;
    // Ends typing first, so that the change event reaches the caller while the sheet is still open.
    const field = document.activeElement; if (field && s.panel.contains(field)) field.blur();
    if (!s.open) return;
    const held = document.activeElement;
    if (pageGuard) guardPage(800);
    s.open = false; s.drag = null;
    stack.forEach(q => { if (q.from && s.layer.contains(q.from)) q.from = s.from; });
    const i = stack.indexOf(s); if (i >= 0) stack.splice(i, 1);
    if (s.observer) s.observer.disconnect();
    s.layer.classList.remove('sheet-in', 'sheet-dragging'); s.layer.inert = true;
    syncStack();
    if (s.o.modal && (!held || held === document.body) && s.from && s.from.isConnected) s.from.focus({ preventScroll: true });
    closing.add(s); s.timer = setTimeout(remove, DURATION + 40, s);
    if (s.o.onClose) s.o.onClose(reason);
  }
  function remove(s) { clearTimeout(s.timer); closing.delete(s); s.layer.remove(); }

  // Sheets below a modal one cannot be reached, and the page keeps still while any modal sheet is open.
  function syncStack() {
    const last = stack.map(s => !!s.o.modal).lastIndexOf(true), first = stack.findIndex(s => s.o.modal);
    stack.forEach((s, i) => {
      s.layer.inert = i < last;
      s.layer.style.zIndex = (first >= 0 && i >= first ? 200 : 40) + i;
      s.layer.classList.toggle('sheet-over', first >= 0 && i > first);
    });
    document.documentElement.classList.toggle('sheet-locked', last >= 0);
  }

  // ── Keyboard and focus ──
  function trapTab(s, e) {
    if (e.key !== 'Tab' || !s.o.modal) return;
    const list = [...s.panel.querySelectorAll(FOCUSABLE)].filter(n => !n.disabled && n.getClientRects().length), a = document.activeElement;
    const edge = e.shiftKey ? list[0] : list[list.length - 1];
    if (!list.length || a === edge || (a === s.panel && e.shiftKey)) { e.preventDefault(); (list.length ? e.shiftKey ? list[list.length - 1] : list[0] : s.panel).focus(); }
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].o.dismissible) { e.preventDefault(); close(stack[i], 'escape'); return; }
      if (stack[i].o.modal) return;
    }
  });
  // iOS scrolls the window to reveal a focused field although the sheet is fixed. The page is put back while typing
  // and shortly afterwards.
  function guardPage(ms) {
    const now = performance.now();
    if (!pageGuard || now > pageGuard.until) pageGuard = { x: window.scrollX, y: window.scrollY };
    pageGuard.until = now + ms;
  }
  function holdPage() {
    if (!pageGuard || performance.now() > pageGuard.until) { pageGuard = null; return; }
    if (window.scrollX !== pageGuard.x || window.scrollY !== pageGuard.y) window.scrollTo({ left: pageGuard.x, top: pageGuard.y, behavior: 'instant' });
  }
  function onViewport(e) {
    holdPage();
    stack.forEach(s => { layout(s); if (!e || e.type !== 'scroll') revealField(s); });
  }
  function revealField(s) {
    const f = activeField(s); if (!f || !s.body.contains(f) || !s.layer.classList.contains('sheet-kb')) return;
    const r = f.getBoundingClientRect(), b = s.body.getBoundingClientRect(), tall = q => { const n = s.body.querySelector(q); return n && !n.contains(f) ? n.offsetHeight : 0; };
    const over = b.top + tall('.sheet-sticky') + 30 - r.top, under = r.bottom - (b.bottom - tall('.sheet-foot') - 16);
    if (under > 0) s.body.scrollTop += under; else if (over > 0) s.body.scrollTop -= over;
  }
  window.addEventListener('resize', onViewport);
  window.addEventListener('scroll', holdPage, { passive: true });
  if (window.visualViewport) ['resize', 'scroll'].forEach(n => window.visualViewport.addEventListener(n, onViewport));

  return {
    open,
    top: () => stack.length ? stack[stack.length - 1].handle : null,
    closeAll() { [...stack].reverse().forEach(s => close(s, 'api')); },
    // Ends all running transitions at once, for screenshots and tests.
    settle() { [...closing].forEach(remove); stack.forEach(s => still(s, () => {})); }
  };
})();
