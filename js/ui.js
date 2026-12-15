/* Werkstatt-Planer – UI-Grundbausteine: Bottom-Sheets, Dialoge, Toasts */
(function (WP) {
  'use strict';

  const U = WP.U, Art = WP.Art;
  const UI = {};

  /* ---------- Tastatur-Offset (iOS) ---------- */
  function updateKeyboardOffset() {
    const vv = window.visualViewport;
    if (!vv) return;
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', kb + 'px');
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateKeyboardOffset);
    window.visualViewport.addEventListener('scroll', updateKeyboardOffset);
  }

  /* ---------- Bottom-Sheets ---------- */
  const stack = [];

  UI.openSheet = function (opts) {
    const root = document.getElementById('sheet-root');
    const layer = U.html(
      '<div class="sheet-layer ' + (opts.layerClass || '') + '">' +
        '<div class="sheet-backdrop"></div>' +
        '<section class="sheet ' + (opts.className || '') + '" role="dialog" aria-modal="true" aria-label="' + U.esc(opts.title || '') + '">' +
          '<div class="sheet-grab" aria-hidden="true"><span></span></div>' +
          '<header class="sheet-head">' +
            '<div class="sheet-titles"><h2 class="sheet-title">' + U.esc(opts.title || '') + '</h2>' +
            (opts.subtitle ? '<p class="sheet-sub">' + opts.subtitle + '</p>' : '<p class="sheet-sub" hidden></p>') + '</div>' +
            '<button type="button" class="icon-btn sheet-close" aria-label="Schließen">' + Art.icon('close') + '</button>' +
          '</header>' +
          '<div class="sheet-body"></div>' +
        '</section>' +
      '</div>');
    const sheet = layer.querySelector('.sheet');
    const body = layer.querySelector('.sheet-body');
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);

    let closed = false;
    const api = {
      el: sheet, body: body, layer: layer,
      close(result) {
        if (closed) return;
        closed = true;
        const i = stack.indexOf(api);
        if (i >= 0) stack.splice(i, 1);
        layer.classList.remove('open');
        const rm = () => { if (layer.parentNode) layer.parentNode.removeChild(layer); };
        setTimeout(rm, 280);
        if (opts.onClose) opts.onClose(result);
      },
      setTitle(t) { layer.querySelector('.sheet-title').textContent = t; },
      setSubtitle(html) {
        const p = layer.querySelector('.sheet-sub');
        p.innerHTML = html || '';
        p.hidden = !html;
      },
      get closed() { return closed; }
    };

    layer.querySelector('.sheet-backdrop').addEventListener('click', () => api.close());
    layer.querySelector('.sheet-close').addEventListener('click', () => api.close());

    // Wisch-nach-unten zum Schließen (Griff & Kopfzeile)
    let sy = null, dy = 0;
    const grabZone = [layer.querySelector('.sheet-grab'), layer.querySelector('.sheet-head')];
    grabZone.forEach((z) => {
      z.addEventListener('touchstart', (e) => { sy = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; }, { passive: true });
      z.addEventListener('touchmove', (e) => {
        if (sy == null) return;
        dy = Math.max(0, e.touches[0].clientY - sy);
        sheet.style.transform = 'translateY(' + dy + 'px)';
      }, { passive: true });
      z.addEventListener('touchend', () => {
        sheet.style.transition = '';
        sheet.style.transform = '';
        if (dy > 90) api.close();
        sy = null;
      });
    });

    root.appendChild(layer);
    stack.push(api);
    updateKeyboardOffset();
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('open')));
    if (opts.onMount) opts.onMount(api);
    return api;
  };

  UI.closeAllSheets = function () {
    stack.slice().forEach((s) => s.close());
  };
  UI.topSheet = () => stack[stack.length - 1] || null;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
  });

  /** Auswahl-Dialog → Promise<value|null> */
  UI.choose = function (opts) {
    return new Promise((resolve) => {
      let result = null;
      const btns = opts.options.map((o, i) =>
        '<button type="button" class="btn ' + (o.danger ? 'btn-danger' : o.primary ? 'btn-primary' : 'btn-ghost') + ' btn-block" data-i="' + i + '">' + U.esc(o.label) + '</button>').join('');
      UI.openSheet({
        title: opts.title,
        className: 'sheet-dialog',
        layerClass: 'layer-top',
        body: (opts.message ? '<p class="dialog-msg">' + opts.message + '</p>' : '') + '<div class="dialog-actions">' + btns + '</div>',
        onMount(api) {
          api.body.addEventListener('click', (e) => {
            const b = e.target.closest('[data-i]');
            if (!b) return;
            result = opts.options[Number(b.dataset.i)].value;
            api.close();
          });
        },
        onClose() { resolve(result); }
      });
    });
  };

  /** Sicherheitsabfrage → Promise<boolean> */
  UI.confirm = function (opts) {
    return UI.choose({
      title: opts.title,
      message: opts.message,
      options: [
        { label: opts.confirmText || 'OK', value: true, danger: !!opts.danger, primary: !opts.danger },
        { label: opts.cancelText || 'Abbrechen', value: false }
      ]
    }).then((v) => v === true);
  };

  /* ---------- Toasts ---------- */
  let toastTimer = null;
  UI.toast = function (msg, opts) {
    opts = opts || {};
    const root = document.getElementById('toast-root');
    if (!root) return;
    root.innerHTML = '';
    const el = U.html('<div class="toast ' + (opts.kind ? 'toast-' + opts.kind : '') + '" role="status"><span class="toast-msg"></span></div>');
    el.querySelector('.toast-msg').textContent = msg;
    if (opts.action) {
      const b = U.html('<button type="button" class="toast-action"></button>');
      b.textContent = opts.action.label;
      b.addEventListener('click', () => {
        clearTimeout(toastTimer);
        el.classList.remove('show');
        setTimeout(() => el.remove(), 250);
        opts.action.fn();
      });
      el.appendChild(b);
    }
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, opts.duration || (opts.action ? 5500 : 3000));
  };

  UI.handleError = function (err) {
    console.error(err);
    UI.toast(err && err.isUserError ? err.message : 'Da ist etwas schiefgelaufen: ' + (err && err.message ? err.message : err), { kind: 'warn' });
  };

  /* ---------- Formular-Helfer ---------- */
  UI.segmented = function (name, options, value, cls) {
    return '<div class="seg ' + (cls || '') + '" role="radiogroup" data-seg="' + name + '">' +
      options.map((o) => '<button type="button" role="radio" class="seg-btn' + (o.value === value ? ' on' : '') + '" aria-checked="' + (o.value === value) + '" data-value="' + U.esc(o.value) + '">' + o.label + '</button>').join('') +
      '</div>';
  };
  UI.bindSegmented = function (root, name, onChange) {
    const seg = root.querySelector('[data-seg="' + name + '"]');
    if (!seg) return;
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn');
      if (!b) return;
      seg.querySelectorAll('.seg-btn').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      onChange(b.dataset.value);
    });
  };
  UI.segValue = (root, name) => {
    const b = root.querySelector('[data-seg="' + name + '"] .seg-btn.on');
    return b ? b.dataset.value : null;
  };

  UI.dayChips = function (name, selected) {
    return '<div class="day-chips" data-days="' + name + '">' +
      U.WD_SHORT.map((d, i) => '<button type="button" class="day-chip' + (selected.indexOf(i) >= 0 ? ' on' : '') + '" aria-pressed="' + (selected.indexOf(i) >= 0) + '" data-day="' + i + '">' + d + '</button>').join('') +
      '</div>';
  };
  UI.bindDayChips = function (root, name) {
    const box = root.querySelector('[data-days="' + name + '"]');
    if (!box) return;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.day-chip');
      if (!b) return;
      b.classList.toggle('on');
      b.setAttribute('aria-pressed', String(b.classList.contains('on')));
    });
  };
  UI.dayChipsValue = (root, name) => U.$$('[data-days="' + name + '"] .day-chip.on', root).map((b) => Number(b.dataset.day));

  WP.UI = UI;
})(window.WP = window.WP || {});
