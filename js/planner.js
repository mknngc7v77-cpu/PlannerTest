/* Werkstatt-Planer – Ansicht „Planer“: Zeitleiste, Baukasten, Swipe-Navigation, Drag & Drop, Tap-to-Place, Kalender-Fundstellen */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art, Forms = WP.Forms;

  const HOUR_H = 80;
  const PPM = HOUR_H / 60;
  const LONG_PRESS_BLOCK = 320;
  const LONG_PRESS_TRAY = 200;

  const P = {
    anchor: U.todayISO(),
    range: { start: 360, end: 1380 },
    dates: [],
    didScroll: false,
    pendingRender: false,
    els: {},
    finder: null // { tid, title, color, list: [blockId], index: number }
  };

  /* ================= Hilfen ================= */
  const visibleDates = () => (Store.settings.view === '3day' ? [P.anchor, U.addDays(P.anchor, 1), U.addDays(P.anchor, 2)] : [P.anchor]);
  const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

  function computeRange(dates) {
    const s = Store.settings;
    let start = s.dayStartHour * 60, end = s.dayEndHour * 60;
    dates.forEach((d) => Store.blocksOn(d).forEach((b) => {
      if (b.status === 'skipped') return;
      start = Math.min(start, Math.floor(b.startMinutes / 60) * 60);
      end = Math.max(end, Math.ceil((b.startMinutes + b.durationMinutes) / 60) * 60);
    }));
    return { start: start, end: Math.min(1440, Math.max(end, start + 60)) };
  }

  function layoutColumn(items) {
    let cluster = [], cols = [], clusterEnd = -1;
    const finalize = () => { cluster.forEach((it) => { it.cols = cols.length; }); };
    items.forEach((it) => {
      if (cluster.length && it.start >= clusterEnd) { finalize(); cluster = []; cols = []; clusterEnd = -1; }
      let ci = cols.findIndex((end) => end <= it.start);
      if (ci < 0) { ci = cols.length; cols.push(0); }
      cols[ci] = it.end;
      it.col = ci;
      cluster.push(it);
      clusterEnd = Math.max(clusterEnd, it.end);
    });
    if (cluster.length) finalize();
    return items;
  }

  function blockKindInfo(b) {
    const t = Store.getTemplate(b.taskTemplateId);
    if (b.isFixedInstance) return { kind: 'fixed', t: t };
    if (t && t.scheduleType === 'weekly_quota') return { kind: 'quota', t: t };
    if (t && t.kind === 'single') return { kind: 'single', t: t };
    return { kind: 'free', t: t };
  }

  function nextFreeSlot(date, dur) {
    const s = Store.settings;
    let from = s.dayStartHour * 60;
    const to = s.dayEndHour * 60;
    if (date === U.todayISO()) from = Math.max(from, Math.ceil(nowMinutes() / 15) * 15);
    const busy = Store.blocksOn(date).filter((b) => b.status !== 'skipped').map((b) => [b.startMinutes, b.startMinutes + b.durationMinutes])
      .concat(Store.blockedOn(date).map((b) => [b.startMinutes, b.startMinutes + b.durationMinutes]));
    for (let m = from; m + dur <= to; m += 15) {
      if (!busy.some((x) => m < x[1] && m + dur > x[0])) return m;
    }
    return null;
  }

  function overlappingBlocked(date, start, dur) {
    return Store.blockedOn(date).filter((b) => start < b.startMinutes + b.durationMinutes && start + dur > b.startMinutes);
  }

  function shiftRange(dir) {
    const step = Store.settings.view === '3day' ? 3 : 1;
    P.anchor = U.addDays(P.anchor, dir * step);
    P.didScroll = false;
    render();
  }

  /* ================= Rendering ================= */
  function render() {
    if (Drag.active) { P.pendingRender = true; return; }
    P.pendingRender = false;
    P.dates = visibleDates();
    Store.ensureFixedInstances(P.dates);
    renderHead();
    renderFinderBar();
    renderTimeline();
    renderTray();
    if (!P.didScroll) { scrollToSensible(); P.didScroll = true; }
  }

  function renderHead() {
    const today = U.todayISO();
    const is3 = Store.settings.view === '3day';
    const title = is3 ? U.fmtRange(P.dates[0], P.dates[2]) : U.fmtDateLong(P.anchor);
    let rel = '';
    if (!is3) {
      if (P.anchor === today) rel = 'Heute · ';
      else if (P.anchor === U.addDays(today, 1)) rel = 'Morgen · ';
      else if (P.anchor === U.addDays(today, -1)) rel = 'Gestern · ';
    } else if (P.dates.indexOf(today) >= 0) rel = 'mit Heute · ';
    P.els.title.textContent = title;
    P.els.sub.textContent = rel + 'KW ' + U.isoWeekNumber(P.anchor);
    P.els.today.hidden = P.anchor === today;
    U.$$('[data-seg="view"] .seg-btn', P.els.root).forEach((b) => {
      const on = b.dataset.value === Store.settings.view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
  }

  function renderFinderBar() {
    const bar = P.els.finder;
    if (!bar) return;
    if (!P.finder || !P.finder.list.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    const f = P.finder;
    const total = f.list.length;
    const cur = f.index + 1;
    bar.hidden = false;
    bar.innerHTML =
      '<span class="dot" style="background:' + f.color + '"></span>' +
      '<span class="find-title">' + U.esc(f.title) + '</span>' +
      '<span class="find-count">' + cur + ' / ' + total + '</span>' +
      (total > 1
        ? '<button type="button" class="icon-btn icon-btn-xs" data-find="-1" aria-label="Vorheriger Eintrag">' + Art.icon('chevL') + '</button>' +
          '<button type="button" class="icon-btn icon-btn-xs" data-find="1" aria-label="Nächster Eintrag">' + Art.icon('chevR') + '</button>'
        : '') +
      '<button type="button" class="icon-btn icon-btn-xs" data-find="close" aria-label="Schließen">' + Art.icon('close') + '</button>';
  }

  function renderTimeline() {
    const today = U.todayISO();
    const range = P.range = computeRange(P.dates);
    const height = (range.end - range.start) * PPM;
    const multi = P.dates.length > 1;
    const highlightId = P.finder && P.finder.list[P.finder.index] ? P.finder.list[P.finder.index] : null;

    let head = '<div class="tl-head-spacer"></div>';
    P.dates.forEach((d) => {
      const blocks = Store.blocksOn(d);
      const active = blocks.filter((b) => b.status !== 'skipped');
      const done = active.filter((b) => b.status === 'done').length;
      const skipped = blocks.length - active.length;
      const dd = U.parseISODate(d);
      head += '<div class="tl-dh' + (d === today ? ' is-today' : '') + '">' +
        '<span class="tl-dh-date"><span class="wd">' + (multi ? U.WD_SHORT[U.weekdayMon0(d)] : U.WD_LONG[U.weekdayMon0(d)]) + '</span> <b>' + dd.getDate() + '.</b></span>' +
        (active.length ? '<span class="tl-dh-count">' + done + '/' + active.length + '</span>' : '') +
        (skipped ? '<button type="button" class="skip-pill" data-skipped="' + d + '" aria-label="Übersprungen">↺ ' + skipped + '</button>' : '') +
        '</div>';
    });
    P.els.tlHead.innerHTML = head;
    P.els.tlHead.classList.toggle('multi', multi);

    let hours = '';
    for (let m = range.start; m <= range.end; m += 60) {
      hours += '<div class="tl-hour" style="top:' + ((m - range.start) * PPM) + 'px"><span>' + U.fmtTime(m) + '</span></div>';
    }

    let cols = '';
    P.dates.forEach((d) => {
      let inner = '';
      Store.blockedOn(d).forEach((bt) => {
        const s = Math.max(bt.startMinutes, range.start), e = Math.min(bt.startMinutes + bt.durationMinutes, range.end);
        if (e <= s) return;
        inner += '<div class="tl-blocked" style="top:' + ((s - range.start) * PPM) + 'px;height:' + ((e - s) * PPM) + 'px">' +
          '<span>' + U.esc(bt.title) + '</span></div>';
      });
      const items = layoutColumn(Store.blocksOn(d).filter((b) => b.status !== 'skipped')
        .map((b) => ({ b: b, start: b.startMinutes, end: b.startMinutes + b.durationMinutes })));
      items.forEach((it) => { inner += blockHTML(it, range, multi, highlightId); });
      if (d === today) {
        const nm = nowMinutes();
        inner += '<div class="tl-now" style="top:' + ((nm - range.start) * PPM) + 'px"' + (nm < range.start || nm > range.end ? ' hidden' : '') + '><span class="tl-now-dot"></span></div>';
      }
      cols += '<div class="tl-col' + (d === today ? ' is-today' : '') + '" data-date="' + d + '">' + inner + '</div>';
    });

    P.els.tlBody.innerHTML =
      '<div class="tl-grid' + (multi ? ' multi' : '') + '" style="height:' + height + 'px;--hh:' + HOUR_H + 'px">' +
        '<div class="tl-hours">' + hours + '</div>' +
        '<div class="tl-cols">' + cols + '</div>' +
      '</div>';
  }

  function blockHTML(it, range, multi, highlightId) {
    const b = it.b;
    const c = Store.blockColor(b);
    const info = blockKindInfo(b);
    const top = (b.startMinutes - range.start) * PPM;
    const h = Math.max(b.durationMinutes * PPM, 18) - 2;
    const w = 100 / it.cols;
    const compact = h < 38;
    const lines = Math.max(1, Math.floor((h - 22) / 16));
    const time = U.fmtTime(b.startMinutes) + '–' + U.fmtTime(b.startMinutes + b.durationMinutes);
    const anchor = info.kind === 'fixed' ? '<span class="blk-ic">' + Art.icon('anchor') + '</span>' : '';
    const isHit = highlightId && b.id === highlightId;
    return '<div class="blk' + (b.status === 'done' ? ' is-done' : '') + (b.status === 'missed' ? ' is-missed' : '') +
      (compact ? ' is-compact' : '') + (info.kind === 'fixed' ? ' is-fixed' : '') + (it.cols > 1 ? ' is-split' : '') +
      (isHit ? ' is-found' : '') + '"' +
      ' role="button" tabindex="0" data-id="' + b.id + '"' +
      ' aria-label="' + U.esc(b.title + ', ' + time) + '"' +
      ' style="top:' + top + 'px;height:' + h + 'px;left:calc(' + (it.col * w) + '% + 2px);width:calc(' + w + '% - 4px);--c:' + c.bg + ';--t:' + c.text + ';--lines:' + lines + '">' +
      '<div class="blk-inner">' +
        (compact
          ? '<div class="blk-title one">' + anchor + U.esc(b.title) + ' <span class="blk-time-inline">' + U.fmtTime(b.startMinutes) + '</span></div>'
          : '<div class="blk-title">' + anchor + U.esc(b.title) + '</div><div class="blk-time">' + time + (multi ? '' : ' · ' + U.fmtDurShort(b.durationMinutes)) + '</div>') +
      '</div>' +
      (b.status === 'done' ? Art.img('stamp', 'blk-stamp', 'Erledigt') : '') +
      (b.status === 'missed' ? '<span class="blk-missed-mark" aria-label="Nicht geschafft">' + Art.icon('xMark') + '</span>' : '') +
      '<span class="blk-grip" aria-hidden="true">' + Art.icon('grip') + '</span>' +
      (h >= 30 ? '<span class="blk-resize" aria-hidden="true"></span>' : '') +
      '</div>';
  }

  function updateNowLine() {
    const today = U.todayISO();
    if (P.lastToday && P.lastToday !== today) {
      if (P.anchor === P.lastToday) P.anchor = today;
      P.lastToday = today;
      render();
      return;
    }
    P.lastToday = today;
    const el = P.els.tlBody.querySelector('.tl-now');
    if (!el) return;
    const nm = nowMinutes();
    el.style.top = ((nm - P.range.start) * PPM) + 'px';
    el.hidden = nm < P.range.start || nm > P.range.end;
  }

  function scrollToMinutes(min) {
    P.els.timeline.scrollTop = Math.max(0, (min - P.range.start) * PPM);
  }

  function scrollToSensible() {
    const today = U.todayISO();
    let target;
    if (P.dates.indexOf(today) >= 0) target = nowMinutes() - 90;
    else {
      const first = P.dates.map((d) => Store.blocksOn(d).filter((b) => b.status !== 'skipped')[0]).filter(Boolean)
        .sort((a, b) => a.startMinutes - b.startMinutes)[0];
      target = first ? first.startMinutes - 60 : 8 * 60;
    }
    scrollToMinutes(target);
  }

  /* ---------- PDF-Style Fundstellen-Sprung ---------- */
  function jumpToTemplate(tid) {
    const t = Store.getTemplate(tid);
    if (!t) return;
    const res = Store.occurrencesForTemplate(tid);
    if (!res.list.length) {
      UI.toast('Noch nicht im Kalender');
      return;
    }
    P.finder = {
      tid: tid,
      title: t.title,
      color: Store.taskColor(t).bg,
      list: res.list.map((b) => b.id),
      index: res.currentIndex
    };
    WP.App.show('planner');
    focusFinderCurrent();
  }

  function focusFinderCurrent() {
    if (!P.finder || !P.finder.list.length) return;
    const bid = P.finder.list[P.finder.index];
    const b = Store.getBlock(bid);
    if (!b) { P.finder = null; render(); return; }
    P.anchor = b.date;
    P.didScroll = true;
    render();
    scrollToMinutes(b.startMinutes - 90);
  }

  function stepFinder(delta) {
    if (!P.finder || !P.finder.list.length) return;
    const n = P.finder.list.length;
    P.finder.index = (P.finder.index + delta + n) % n;
    focusFinderCurrent();
  }

  /* ---------- Baukasten (nach Ziel-Priorität sortiert) ---------- */
  function trayFilterChips(active) {
    let html = '<button type="button" class="fchip' + (active === 'all' ? ' on' : '') + '" data-filter="all">Alle</button>';
    Store.l1Goals(false).forEach((g) => {
      const c = Store.goalColor(g.id).bg;
      const pTag = g.priority != null ? '#' + g.priority + ' ' : '';
      html += '<button type="button" class="fchip' + (active === 'goal:' + g.id ? ' on' : '') + '" data-filter="goal:' + g.id + '"><span class="dot" style="background:' + c + '"></span>' + pTag + U.esc(g.title.length > 20 ? g.title.slice(0, 19) + '…' : g.title) + '</button>';
    });
    html += '<button type="button" class="fchip' + (active === 'none' ? ' on' : '') + '" data-filter="none"><span class="dot" style="background:' + Store.STONE + '"></span>Ohne Ziel</button>';
    return html;
  }

  function validFilter(f) {
    if (f === 'all' || f === 'none') return f;
    if (f && f.indexOf('goal:') === 0) {
      const g = Store.getGoal(f.slice(5));
      if (g && !g.parentId && g.status === 'active' && !g.completed) return f;
    }
    return 'all';
  }

  function chipHTML(it) {
    const c = Store.taskColor(it.t);
    const badge = it.kind === 'quota' ? '<b class="cc-badge">' + it.left + '/' + it.target + '</b>' : '<span class="cc-kind">1×</span>';
    const stack = it.kind === 'quota' ? Math.min(it.left, 3) : 1;
    const prio = it.prio != null ? '<span class="cc-prio">#' + it.prio + '</span>' : '';
    return '<div class="chip-card stack-' + stack + '" role="button" tabindex="0" data-tid="' + it.t.id + '" style="--c:' + c.bg + ';--t:' + c.text + '">' +
      '<span class="cc-bar"></span>' +
      '<div class="cc-body"><div class="cc-title">' + prio + U.esc(it.t.title) + '</div>' +
      '<div class="cc-meta">' + U.fmtDurShort(it.t.durationMinutes) + ' · ' + badge + '</div></div>' +
      '</div>';
  }

  function renderTray() {
    const s = Store.settings;
    const ws = U.weekStart(P.anchor);
    const filter = validFilter(s.trayFilter);
    const all = Store.trayItems(ws, 'all');
    const items = filter === 'all' ? all : Store.trayItems(ws, filter);
    const units = all.reduce((n, it) => n + it.left, 0);
    P.els.tray.classList.toggle('collapsed', !s.trayOpen);
    P.els.trayToggle.setAttribute('aria-expanded', String(s.trayOpen));
    P.els.trayToggle.innerHTML =
      '<span class="tray-title">' + Art.icon('tray') + ' Baukasten</span>' +
      '<span class="tray-sum">KW ' + U.isoWeekNumber(P.anchor) + ' · ' + (units ? units + ' offen' : 'leer') + '</span>' +
      '<span class="tray-chev">' + Art.icon(s.trayOpen ? 'chevD' : 'chevU') + '</span>';
    P.els.trayFilters.innerHTML = trayFilterChips(filter);
    if (!all.length) {
      P.els.trayItems.innerHTML = '<div class="tray-empty">' + Art.img('empty', 'empty-art', '') +
        '<div><p class="empty-title">Alles verplant</p></div></div>';
      P.els.trayItems.classList.add('is-empty');
    } else if (!items.length) {
      P.els.trayItems.innerHTML = '<div class="tray-empty small"><p class="empty-sub">Leer</p></div>';
      P.els.trayItems.classList.add('is-empty');
    } else {
      P.els.trayItems.innerHTML = items.map(chipHTML).join('');
      P.els.trayItems.classList.remove('is-empty');
    }
  }

  /* ================= Sheets ================= */
  function openBlockSheet(id) {
    const api = UI.openSheet({ title: 'Block', className: 'sheet-block' });
    const draw = () => {
      const b = Store.getBlock(id);
      if (!b) { api.close(); return; }
      const info = blockKindInfo(b);
      const c = Store.blockColor(b);
      const t = info.t;
      const goal = Store.getGoal(b.goalId);
      api.setTitle(b.title);
      api.setSubtitle(U.fmtDateMedium(b.date) + ' · ' + U.fmtTime(b.startMinutes) + '–' + U.fmtTime(b.startMinutes + b.durationMinutes));
      const done = b.status === 'done';
      const missed = b.status === 'missed';
      api.body.innerHTML =
        '<div class="bs-head" style="--c:' + c.bg + '">' +
          '<span class="bs-bar"></span>' +
          '<div class="bs-info">' +
            '<p class="bs-goal">' + (goal ? '<span class="dot" style="background:' + Store.goalColor(goal.id).bg + '"></span>' + U.esc(goal.title) : '<span class="dot" style="background:' + Store.STONE + '"></span>Ohne Ziel') + '</p>' +
            (t && t.notes ? '<p class="bs-notes">' + U.esc(t.notes) + '</p>' : '') +
          '</div>' +
          (done ? Art.img('stamp', 'bs-stamp', 'Erledigt') : '') +
        '</div>' +
        '<div class="bs-status-row">' +
          '<button type="button" class="btn ' + (done ? 'btn-primary' : 'btn-stamp') + ' btn-lg" data-act="toggle-done">' +
            (done ? Art.icon('undo') + ' Offen' : Art.icon('check') + ' Geschafft') + '</button>' +
          '<button type="button" class="btn ' + (missed ? 'btn-danger' : 'btn-ghost') + ' btn-lg" data-act="toggle-missed">' +
            Art.icon('xMark') + (missed ? ' Offen' : ' Nicht') + '</button>' +
        '</div>' +
        '<div class="bs-grid">' +
          '<span class="label">Beginn</span>' +
          '<div class="adj-row"><button type="button" class="step-btn" data-act="start" data-d="-15">−15</button>' +
            '<select class="input input-time" data-sel="start" aria-label="Beginn">' + U.timeOptions(b.startMinutes, 0, 1440 - 15) + '</select>' +
            '<button type="button" class="step-btn" data-act="start" data-d="15">+15</button></div>' +
          '<span class="label">Dauer</span>' +
          '<div class="adj-row"><button type="button" class="step-btn" data-act="dur" data-d="-15">−15</button>' +
            '<span class="adj-val">' + U.fmtDuration(b.durationMinutes) + '</span>' +
            '<button type="button" class="step-btn" data-act="dur" data-d="15">+15</button></div>' +
        '</div>' +
        '<div class="chips dur-chips center">' + [15, 30, 45, 60, 90, 120].map((m) => '<button type="button" class="chip' + (m === b.durationMinutes ? ' on' : '') + '" data-act="setdur" data-m="' + m + '">' + U.fmtDurShort(m) + '</button>').join('') + '</div>' +
        '<div class="bs-actions">' +
          (info.kind !== 'fixed' && !done ? '<button type="button" class="btn btn-ghost" data-act="tray">' + Art.icon('tray') + ' In Baukasten</button>' : '') +
          (info.kind === 'fixed' ? '<button type="button" class="btn btn-ghost" data-act="skip">' + Art.icon('skip') + ' Überspringen</button>' : '') +
          (info.kind === 'quota' ? '<button type="button" class="btn btn-ghost" data-act="skip">' + Art.icon('skip') + ' Auslassen</button>' : '') +
          (t ? '<button type="button" class="btn btn-ghost" data-act="edit">' + Art.icon('edit') + ' Bearbeiten</button>' : '') +
          (info.kind === 'single' ? '<button type="button" class="btn btn-ghost btn-danger-text" data-act="delete-task">' + Art.icon('trash') + ' Löschen</button>' : '') +
          (info.kind === 'free' ? '<button type="button" class="btn btn-ghost btn-danger-text" data-act="delete-block">' + Art.icon('trash') + ' Löschen</button>' : '') +
        '</div>';
    };
    draw();

    api.body.addEventListener('change', (e) => {
      if (e.target.matches('[data-sel="start"]')) {
        const b = Store.getBlock(id);
        try { Store.setBlockTime(id, Number(e.target.value), b.durationMinutes); draw(); } catch (err) { UI.handleError(err); }
      }
    });
    api.body.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const b = Store.getBlock(id);
      if (!b) return api.close();
      const act = el.dataset.act;
      try {
        if (act === 'toggle-done') {
          const toDone = b.status !== 'done';
          Store.setBlockStatus(id, toDone ? 'done' : 'planned');
          if (toDone) {
            api.close();
            UI.toast('Abgestempelt', { action: { label: 'Rückgängig', fn: () => Store.setBlockStatus(id, 'planned') } });
            stampAnimation(id);
          } else draw();
        } else if (act === 'toggle-missed') {
          const toMissed = b.status !== 'missed';
          Store.setBlockStatus(id, toMissed ? 'missed' : 'planned');
          draw();
        } else if (act === 'start') {
          Store.setBlockTime(id, b.startMinutes + Number(el.dataset.d), b.durationMinutes); draw();
        } else if (act === 'dur') {
          Store.setBlockTime(id, b.startMinutes, b.durationMinutes + Number(el.dataset.d)); draw();
        } else if (act === 'setdur') {
          Store.setBlockTime(id, b.startMinutes, Number(el.dataset.m)); draw();
        } else if (act === 'tray') {
          const snap = Store.returnToTray(id);
          api.close();
          UI.toast('Im Baukasten', { action: { label: 'Rückgängig', fn: () => Store.restoreBlocks([snap]) } });
        } else if (act === 'skip') {
          Store.setBlockStatus(id, 'skipped');
          api.close();
          UI.toast('Übersprungen', { action: { label: 'Rückgängig', fn: () => Store.setBlockStatus(id, 'planned') } });
        } else if (act === 'delete-task') {
          const ok = await UI.confirm({ title: 'Aufgabe löschen?', message: '„' + U.esc(b.title) + '“ entfernen?', confirmText: 'Löschen', danger: true });
          if (ok) { Store.deleteTemplate(b.taskTemplateId); api.close(); UI.toast('Gelöscht'); }
        } else if (act === 'delete-block') {
          const snap = Store.returnToTray(id);
          api.close();
          UI.toast('Gelöscht', { action: { label: 'Rückgängig', fn: () => Store.restoreBlocks([snap]) } });
        } else if (act === 'edit') {
          api.close();
          Forms.editTask(b.taskTemplateId);
        }
      } catch (err) { UI.handleError(err); }
    });
  }

  function stampAnimation(id) {
    requestAnimationFrame(() => {
      const el = P.els.tlBody.querySelector('.blk[data-id="' + id + '"] .blk-stamp');
      if (el) el.classList.add('stamp-in');
    });
  }

  function openPlaceSheet(date, start) {
    let filter = validFilter(Store.settings.trayFilter);
    const api = UI.openSheet({
      title: 'Platzieren',
      subtitle: U.fmtDateMedium(date) + ' · ' + U.fmtTime(start),
      className: 'sheet-place'
    });
    const draw = () => {
      const items = Store.trayItems(U.weekStart(date), filter);
      const hits = overlappingBlocked(date, start, 15);
      let list;
      if (!items.length) {
        list = '<div class="tray-empty">' + Art.img('empty', 'empty-art', '') + '<div><p class="empty-title">Baukasten leer</p></div></div>';
      } else {
        list = '<div class="pick-list">' + items.map((it) => {
          const c = Store.taskColor(it.t);
          const end = Math.min(1440, start + it.t.durationMinutes);
          const prio = it.prio != null ? '<span class="cc-prio">#' + it.prio + '</span>' : '';
          return '<button type="button" class="pick-row" data-tid="' + it.t.id + '" style="--c:' + c.bg + '">' +
            '<span class="pick-bar"></span><span class="pick-main"><span class="pick-title">' + prio + U.esc(it.t.title) + '</span>' +
            '<span class="pick-meta">' + U.fmtTime(start) + '–' + U.fmtTime(end) + ' · ' + U.fmtDurShort(it.t.durationMinutes) +
            (it.kind === 'quota' ? ' · <b>' + it.left + '/' + it.target + '</b>' : '') + '</span></span>' +
            '<span class="pick-go">' + Art.icon('plus') + '</span></button>';
        }).join('') + '</div>';
      }
      api.body.innerHTML =
        (hits.length ? '<p class="note-warn">' + Art.icon('info') + ' Sperrzeit: ' + U.esc(hits[0].title) + '</p>' : '') +
        '<div class="fchips scroll-x">' + trayFilterChips(filter) + '</div>' + list +
        '<div class="place-footer">' +
          '<button type="button" class="btn btn-primary" data-act="new-task">' + Art.icon('plus') + ' Aufgabe</button>' +
          '<button type="button" class="btn btn-ghost" data-act="new-blocked">' + Art.icon('plus') + ' Sperrblock</button>' +
        '</div>';
    };
    draw();
    api.body.addEventListener('click', (e) => {
      const f = e.target.closest('[data-filter]');
      if (f) { filter = f.dataset.filter; draw(); return; }
      const row = e.target.closest('[data-tid]');
      if (row) {
        try {
          const b = Store.placeFromTemplate(row.dataset.tid, date, start);
          api.close();
          UI.toast(U.fmtTime(b.startMinutes) + ' platziert', { action: { label: 'Rückgängig', fn: () => Store.returnToTray(b.id) } });
        } catch (err) { UI.handleError(err); }
        return;
      }
      const a = e.target.closest('[data-act]');
      if (a && a.dataset.act === 'new-task') { api.close(); Forms.quickAdd({ tab: 'task', placeAt: { date: date, start: start } }); }
      if (a && a.dataset.act === 'new-blocked') { api.close(); Forms.quickAdd({ tab: 'blocked', placeAt: { date: date, start: start } }); }
    });
  }

  function openChipSheet(tid) {
    const t = Store.getTemplate(tid);
    if (!t) return;
    const c = Store.taskColor(t);
    const date = P.anchor;
    const slot = nextFreeSlot(date, t.durationMinutes);
    const q = t.scheduleType === 'weekly_quota' ? Store.quotaInfo(t, U.weekStart(date)) : null;
    const api = UI.openSheet({ title: t.title, subtitle: U.fmtDurShort(t.durationMinutes) + (q ? ' · ' + q.left + '/' + q.target + ' (KW ' + U.isoWeekNumber(date) + ')' : ''), className: 'sheet-chip' });
    api.body.innerHTML =
      '<div class="bs-head" style="--c:' + c.bg + '"><span class="bs-bar"></span><div class="bs-info"><p class="bs-goal"><span class="dot" style="background:' + c.bg + '"></span>' + U.esc(Store.goalTitle(t.goalId)) + '</p>' +
      (t.notes ? '<p class="bs-notes">' + U.esc(t.notes) + '</p>' : '') + '</div></div>' +
      (slot != null
        ? '<button type="button" class="btn btn-primary btn-block btn-lg" data-act="auto">' + Art.icon('clock') + ' ' + U.fmtDateMedium(date) + ', ' + U.fmtTime(slot) + '</button>'
        : '<p class="hint center">Keine freie Lücke am ' + U.fmtDateMedium(date) + '</p>') +
      '<div class="bs-actions"><button type="button" class="btn btn-ghost" data-act="edit">' + Art.icon('edit') + ' Bearbeiten</button></div>';
    api.body.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'auto') {
        try {
          const b = Store.placeFromTemplate(tid, date, slot);
          api.close();
          UI.toast(U.fmtTime(slot) + ' platziert', { action: { label: 'Rückgängig', fn: () => Store.returnToTray(b.id) } });
        } catch (err) { UI.handleError(err); }
      } else if (a.dataset.act === 'edit') { api.close(); Forms.editTask(tid); }
    });
  }

  function openSkippedSheet(date) {
    const api = UI.openSheet({ title: 'Übersprungen', subtitle: U.fmtDateMedium(date) });
    const draw = () => {
      const list = Store.blocksOn(date).filter((b) => b.status === 'skipped');
      if (!list.length) { api.close(); return; }
      api.body.innerHTML = '<div class="pick-list">' + list.map((b) => {
        const c = Store.blockColor(b);
        return '<div class="pick-row static" style="--c:' + c.bg + '"><span class="pick-bar"></span><span class="pick-main"><span class="pick-title">' + U.esc(b.title) + '</span>' +
          '<span class="pick-meta">' + U.fmtTime(b.startMinutes) + '–' + U.fmtTime(b.startMinutes + b.durationMinutes) + '</span></span>' +
          '<button type="button" class="btn btn-small btn-ghost" data-restore="' + b.id + '">' + Art.icon('restore') + '</button></div>';
      }).join('') + '</div>';
    };
    draw();
    api.body.addEventListener('click', (e) => {
      const r = e.target.closest('[data-restore]');
      if (!r) return;
      try { Store.setBlockStatus(r.dataset.restore, 'planned'); draw(); } catch (err) { UI.handleError(err); }
    });
  }

  /* ================= Abend-Sweep ================= */
  function sweep() {
    const today = U.todayISO();
    const date = P.dates.indexOf(today) >= 0 ? today : P.anchor;
    const removed = Store.sweepDay(date);
    if (!removed.length) {
      UI.toast('Nichts aufzuräumen');
      return;
    }
    UI.toast(removed.length + ' zurück im Baukasten', {
      action: { label: 'Rückgängig', fn: () => Store.restoreBlocks(removed) }
    });
    if (!Store.settings.trayOpen) Store.updateSettings({ trayOpen: true });
  }

  /* ================= Horizontaler Swipe (Tag / 3 Tage wechseln) ================= */
  const Swipe = { active: false, tracking: false, id: null, x0: 0, y0: 0, dx: 0, recent: 0 };

  function bindSwipe() {
    const zone = [P.els.timeline, P.els.root.querySelector('.p-head-row1')];
    const onStart = (e) => {
      if (Drag.active || Drag.st) return;
      if (e.target.closest('.blk-grip, .blk-resize, button')) return;
      const pt = e.touches ? e.touches[0] : e;
      if (!e.touches && e.button !== 0) return;
      Swipe.tracking = true;
      Swipe.active = false;
      Swipe.x0 = pt.clientX;
      Swipe.y0 = pt.clientY;
      Swipe.dx = 0;
    };
    const onMove = (e) => {
      if (!Swipe.tracking) return;
      if (Drag.active) { Swipe.tracking = false; resetSwipeVisual(); return; }
      const pt = e.touches ? e.touches[0] : e;
      const dx = pt.clientX - Swipe.x0;
      const dy = pt.clientY - Swipe.y0;
      if (!Swipe.active) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
          Swipe.tracking = false;
          return;
        }
        if (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          Swipe.active = true;
          abortCandidate(); // falls Long-Press auf Block lief, abbrechen
        } else return;
      }
      if (e.cancelable) e.preventDefault();
      Swipe.dx = dx;
      const damp = U.clamp(dx * 0.45, -90, 90);
      P.els.tlBody.style.transition = 'none';
      P.els.tlBody.style.transform = 'translateX(' + damp + 'px)';
    };
    const onEnd = () => {
      if (!Swipe.tracking) return;
      const wasActive = Swipe.active;
      const dx = Swipe.dx;
      Swipe.tracking = false;
      Swipe.active = false;
      resetSwipeVisual();
      if (wasActive) {
        Swipe.recent = Date.now();
        if (dx <= -52) shiftRange(1);       // nach links wischen → vorwärts (nächster Tag / nächste 3 Tage)
        else if (dx >= 52) shiftRange(-1);  // nach rechts wischen → rückwärts
      }
    };
    const resetSwipeVisual = () => {
      P.els.tlBody.style.transition = 'transform 0.18s ease';
      P.els.tlBody.style.transform = '';
      setTimeout(() => { if (P.els.tlBody) P.els.tlBody.style.transition = ''; }, 200);
    };

    zone.forEach((el) => {
      if (!el) return;
      el.addEventListener('touchstart', onStart, { passive: true });
      el.addEventListener('touchmove', onMove, { passive: false });
      el.addEventListener('touchend', onEnd);
      el.addEventListener('touchcancel', onEnd);
      // Desktop-Trackpad / horizontales Scrollen
      let wheelLock = 0;
      el.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5 && Math.abs(e.deltaX) > 26) {
          e.preventDefault();
          const now = Date.now();
          if (now - wheelLock < 360) return;
          wheelLock = now;
          shiftRange(e.deltaX > 0 ? 1 : -1);
        }
      }, { passive: false });
    });

    // Tastatur-Navigation links/rechts (Desktop)
    document.addEventListener('keydown', (e) => {
      if (WP.App.currentView !== 'planner' || UI.topSheet()) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') shiftRange(-1);
      else if (e.key === 'ArrowRight') shiftRange(1);
    });
  }

  /* ================= Drag & Drop (Pointer Events, Maus + Touch) ================= */
  const Drag = { st: null, active: false, recent: 0, raf: 0 };

  function onPointerDown(e, src) {
    if (Drag.st) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = {
      id: e.pointerId, type: e.pointerType || 'mouse',
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      src: src, timer: null, lockTouch: !!src.handle, entered: false
    };
    if (st.type !== 'mouse' && !src.handle) {
      st.timer = setTimeout(() => {
        if (Drag.st === st && !Drag.active && !Swipe.active) { st.lockTouch = true; activate(); }
      }, src.kind === 'tray' ? LONG_PRESS_TRAY : LONG_PRESS_BLOCK);
    }
    Drag.st = st;
    if (src.handle && st.type === 'mouse') e.preventDefault();
  }

  function onPointerMove(e) {
    const st = Drag.st;
    if (!st || e.pointerId !== st.id) return;
    st.x = e.clientX; st.y = e.clientY;
    if (!Drag.active) {
      const dx = st.x - st.x0, dy = st.y - st.y0, dist = Math.hypot(dx, dy);
      if (st.type === 'mouse') { if (dist > 4) activate(); }
      else if (st.src.handle) { if (dist > 3) activate(); }
      else if (st.src.kind === 'tray') {
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) { st.lockTouch = true; activate(); }
        else if (Math.abs(dx) > 10) abortCandidate();
      } else if (dist > 8) abortCandidate();
      if (!Drag.active) return;
    }
    if (e.cancelable) e.preventDefault();
    update();
  }

  function onPointerUp(e) {
    const st = Drag.st;
    if (!st || e.pointerId !== st.id) return;
    clearTimeout(st.timer);
    if (Drag.active) {
      st.x = e.clientX; st.y = e.clientY;
      const target = computeTarget();
      cleanup();
      applyDrop(target);
    } else {
      Drag.st = null;
    }
  }

  function onPointerCancel(e) {
    const st = Drag.st;
    if (!st || e.pointerId !== st.id) return;
    clearTimeout(st.timer);
    if (Drag.active) cleanup(); else Drag.st = null;
  }

  function abortCandidate() {
    if (Drag.st) clearTimeout(Drag.st.timer);
    Drag.st = null;
  }

  function activate() {
    const st = Drag.st;
    if (!st || Drag.active) return;
    clearTimeout(st.timer);
    Drag.active = true;
    Swipe.tracking = false;
    Swipe.active = false;
    st.cols = U.$$('.tl-col', P.els.tlBody).map((el) => ({ el: el, date: el.dataset.date }));
    if (st.src.kind === 'block') {
      const b = Store.getBlock(st.src.id);
      if (!b) { cleanup(); return; }
      st.title = b.title; st.dur = b.durationMinutes; st.date = b.date; st.startMin = b.startMinutes;
      st.color = Store.blockColor(b);
      st.isFixed = b.isFixedInstance;
      st.canTray = !b.isFixedInstance && b.status !== 'done';
      const r = st.src.el.getBoundingClientRect();
      st.grabDy = U.clamp(st.y0 - r.top, 0, r.height);
      st.src.el.classList.add('is-dragging');
    } else {
      const t = Store.getTemplate(st.src.id);
      if (!t) { cleanup(); return; }
      st.title = t.title; st.dur = t.durationMinutes; st.color = Store.taskColor(t);
      st.tpl = t;
      st.grabDy = st.type === 'mouse' ? 10 : 16;
      st.src.el.classList.add('is-dragging');
    }
    st.ghost = U.html('<div class="drag-ghost" style="--c:' + st.color.bg + ';--t:' + st.color.text + '"><span class="dg-title"></span><span class="dg-time"></span></div>');
    st.ghost.querySelector('.dg-title').textContent = st.title;
    document.getElementById('drag-layer').appendChild(st.ghost);
    st.ph = U.html('<div class="drop-ph" style="--c:' + st.color.bg + '"></div>');
    document.body.classList.add('is-dragging-block');
    if (st.src.kind === 'block' && st.src.mode === 'move' && st.canTray) P.els.tray.classList.add('drop-ready');
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* */ }
    Drag.raf = requestAnimationFrame(autoScroll);
    update();
  }

  function computeTarget() {
    const st = Drag.st;
    if (!st) return null;
    const x = st.x, y = st.y;
    const tlR = P.els.timeline.getBoundingClientRect();
    if (st.src.kind === 'block' && st.src.mode === 'move' && st.canTray) {
      const tr = P.els.tray.getBoundingClientRect();
      if (y >= tr.top && x >= tr.left && x <= tr.right) return { kind: 'tray' };
    }
    if (st.src.mode === 'resize') {
      const col = st.cols.find((c) => c.date === st.date);
      if (!col) return null;
      const r = col.el.getBoundingClientRect();
      const end = U.snap(P.range.start + (y - r.top) / PPM);
      const dur = U.clamp(end - st.startMin, 15, Math.min(720, 1440 - st.startMin));
      return { kind: 'resize', date: st.date, start: st.startMin, dur: dur, colEl: col.el };
    }
    if (y < tlR.top - 24 || y > tlR.bottom + 4 || x < tlR.left - 20 || x > tlR.right + 20) return null;
    if (!st.cols.length) return null;
    let best = null, bestD = Infinity;
    st.cols.forEach((c) => {
      const r = c.el.getBoundingClientRect();
      const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (d < bestD) { bestD = d; best = { c: c, r: r }; }
    });
    const start = U.clamp(U.snap(P.range.start + (y - st.grabDy - best.r.top) / PPM), 0, 1440 - st.dur);
    const tgt = { kind: 'slot', date: best.c.date, start: start, dur: st.dur, colEl: best.c.el, valid: true };
    if (st.src.kind === 'tray' && st.tpl.scheduleType === 'weekly_quota') {
      if (Store.quotaInfo(st.tpl, U.weekStart(tgt.date)).left <= 0) { tgt.valid = false; tgt.reason = 'KW ' + U.isoWeekNumber(tgt.date) + ' voll'; }
    } else if (st.src.kind === 'block' && tgt.date !== st.date) {
      const b = Store.getBlock(st.src.id);
      const t = b && Store.getTemplate(b.taskTemplateId);
      if (t && t.scheduleType === 'weekly_quota' && !b.isFixedInstance && U.weekStart(tgt.date) !== U.weekStart(b.date) &&
          Store.quotaInfo(t, U.weekStart(tgt.date)).left <= 0) { tgt.valid = false; tgt.reason = 'KW ' + U.isoWeekNumber(tgt.date) + ' voll'; }
    }
    return tgt;
  }

  function update() {
    const st = Drag.st;
    if (!st || !Drag.active) return;
    const tgt = computeTarget();
    st.target = tgt;
    const tlR = P.els.timeline.getBoundingClientRect();
    if (st.y < tlR.bottom - 60) st.entered = true;
    let label;
    if (!tgt) label = st.src.kind === 'tray' ? 'Auf Zeitleiste ziehen' : 'Abbrechen';
    else if (tgt.kind === 'tray') label = '↩ Baukasten';
    else if (tgt.valid === false) label = tgt.reason;
    else label = U.fmtTime(tgt.start) + ' – ' + U.fmtTime(tgt.start + tgt.dur) + (P.dates.length > 1 || tgt.date !== P.anchor ? ' · ' + U.WD_SHORT[U.weekdayMon0(tgt.date)] : '');
    st.ghost.querySelector('.dg-time').textContent = label;
    st.ghost.classList.toggle('invalid', !!tgt && tgt.valid === false);
    st.ghost.classList.toggle('to-tray', !!tgt && tgt.kind === 'tray');

    const gw = st.ghost.offsetWidth || 180, gh = st.ghost.offsetHeight || 48;
    const lift = st.type === 'mouse' ? 22 : 64;
    const gx = U.clamp(st.x - gw / 2, 8, window.innerWidth - gw - 8);
    const gy = Math.max(8, st.y - lift - gh);
    st.ghost.style.transform = 'translate3d(' + gx + 'px,' + gy + 'px,0)';

    if (tgt && (tgt.kind === 'slot' || tgt.kind === 'resize')) {
      if (st.ph.parentNode !== tgt.colEl) tgt.colEl.appendChild(st.ph);
      st.ph.style.top = ((tgt.start - P.range.start) * PPM) + 'px';
      st.ph.style.height = (Math.max(tgt.dur * PPM, 18) - 2) + 'px';
      st.ph.classList.toggle('invalid', tgt.valid === false);
      st.ph.hidden = false;
    } else {
      st.ph.hidden = true;
    }
    P.els.tray.classList.toggle('drop-hover', !!tgt && tgt.kind === 'tray');
  }

  function autoScroll() {
    const st = Drag.st;
    if (!st || !Drag.active) return;
    const tl = P.els.timeline;
    const r = tl.getBoundingClientRect();
    const edge = 56;
    let v = 0;
    if (st.y < r.top + edge && st.y > r.top - 120) v = -Math.ceil((r.top + edge - st.y) / 5);
    else if (st.y > r.bottom - edge && st.y < r.bottom + 6 && (st.src.kind === 'block' || st.entered)) v = Math.ceil((st.y - (r.bottom - edge)) / 5);
    if (v) {
      const before = tl.scrollTop;
      tl.scrollTop = before + U.clamp(v, -16, 16);
      if (tl.scrollTop !== before) update();
    }
    Drag.raf = requestAnimationFrame(autoScroll);
  }

  function cleanup() {
    const st = Drag.st;
    cancelAnimationFrame(Drag.raf);
    if (st) {
      clearTimeout(st.timer);
      if (st.ghost) st.ghost.remove();
      if (st.ph) st.ph.remove();
      if (st.src && st.src.el) st.src.el.classList.remove('is-dragging');
    }
    document.body.classList.remove('is-dragging-block');
    P.els.tray.classList.remove('drop-ready', 'drop-hover');
    const wasActive = Drag.active;
    Drag.active = false;
    Drag.st = null;
    if (wasActive) Drag.recent = Date.now();
    if (P.pendingRender) render();
  }

  function applyDrop(tgt) {
    if (!tgt) return;
    const st = { src: Drag.lastSrc };
    try {
      if (tgt.kind === 'tray') {
        const snap = Store.returnToTray(Drag.lastSrc.id);
        if (snap) UI.toast('Im Baukasten', { action: { label: 'Rückgängig', fn: () => Store.restoreBlocks([snap]) } });
      } else if (tgt.valid === false) {
        UI.toast(tgt.reason, { kind: 'warn' });
      } else if (tgt.kind === 'resize') {
        Store.setBlockTime(st.src.id, tgt.start, tgt.dur);
      } else if (tgt.kind === 'slot') {
        if (st.src.kind === 'tray') {
          const b = Store.placeFromTemplate(st.src.id, tgt.date, tgt.start);
          UI.toast(U.fmtTime(b.startMinutes) + '–' + U.fmtTime(b.startMinutes + b.durationMinutes), { action: { label: 'Rückgängig', fn: () => Store.returnToTray(b.id) } });
        } else {
          Store.moveBlock(st.src.id, tgt.date, tgt.start);
        }
      }
    } catch (err) { UI.handleError(err); }
  }

  /* ================= Ereignisse binden ================= */
  function bind() {
    const els = P.els;

    els.root.querySelector('.p-head').addEventListener('click', (e) => {
      if (e.target.closest('#btn-today')) { P.anchor = U.todayISO(); P.didScroll = false; render(); return; }
      if (e.target.closest('#btn-sweep')) { sweep(); return; }
      if (e.target.closest('#btn-stats')) { WP.App.show('stats'); return; }
    });
    UI.bindSegmented(els.root, 'view', (v) => { Store.updateSettings({ view: v }); });

    // Fundstellen-Leiste (PDF-Style)
    if (els.finder) {
      els.finder.addEventListener('click', (e) => {
        const b = e.target.closest('[data-find]');
        if (!b) return;
        const v = b.dataset.find;
        if (v === 'close') { P.finder = null; render(); }
        else stepFinder(Number(v));
      });
    }

    // Zeitleiste: Tippen
    els.timeline.addEventListener('click', (e) => {
      if (Date.now() - Drag.recent < 450 || Date.now() - Swipe.recent < 350) return;
      const sk = e.target.closest('[data-skipped]');
      if (sk) { openSkippedSheet(sk.dataset.skipped); return; }
      const blk = e.target.closest('.blk');
      if (blk) { openBlockSheet(blk.dataset.id); return; }
      const col = e.target.closest('.tl-col');
      if (col) {
        const r = col.getBoundingClientRect();
        const m = U.clamp(U.snapFloor(P.range.start + (e.clientY - r.top) / PPM), 0, 1425);
        openPlaceSheet(col.dataset.date, m);
      }
    });
    els.timeline.addEventListener('keydown', (e) => {
      const blk = e.target.closest && e.target.closest('.blk');
      if (blk && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openBlockSheet(blk.dataset.id); }
    });

    els.timeline.addEventListener('pointerdown', (e) => {
      const blk = e.target.closest('.blk');
      if (!blk) return;
      const resize = e.target.closest('.blk-resize');
      const grip = e.target.closest('.blk-grip');
      const src = { kind: 'block', id: blk.dataset.id, el: blk, mode: resize ? 'resize' : 'move', handle: !!(resize || grip) };
      Drag.lastSrc = src;
      onPointerDown(e, src);
    });

    // Baukasten
    els.trayToggle.addEventListener('click', () => Store.updateSettings({ trayOpen: !Store.settings.trayOpen }));
    els.trayFilters.addEventListener('click', (e) => {
      const f = e.target.closest('[data-filter]');
      if (f) Store.updateSettings({ trayFilter: f.dataset.filter });
    });
    els.trayItems.addEventListener('pointerdown', (e) => {
      const chip = e.target.closest('.chip-card');
      if (!chip) return;
      const src = { kind: 'tray', id: chip.dataset.tid, el: chip, mode: 'move', handle: false };
      Drag.lastSrc = src;
      onPointerDown(e, src);
    });
    els.trayItems.addEventListener('click', (e) => {
      if (Date.now() - Drag.recent < 450) return;
      const chip = e.target.closest('.chip-card');
      if (chip) openChipSheet(chip.dataset.tid);
    });
    els.trayItems.addEventListener('keydown', (e) => {
      const chip = e.target.closest && e.target.closest('.chip-card');
      if (chip && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openChipSheet(chip.dataset.tid); }
    });

    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('touchmove', (e) => {
      if (Drag.st && (Drag.active || Drag.st.lockTouch) && e.cancelable) e.preventDefault();
    }, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (Drag.st || e.target.closest('.blk, .chip-card')) e.preventDefault(); });
    document.addEventListener('selectstart', (e) => { if (Drag.st) e.preventDefault(); });

    bindSwipe();
    setInterval(updateNowLine, 30000);
  }

  const Planner = {
    init() {
      const root = document.getElementById('view-planner');
      P.els = {
        root: root,
        title: root.querySelector('#p-date'),
        sub: root.querySelector('#p-sub'),
        today: root.querySelector('#btn-today'),
        finder: root.querySelector('#cal-finder'),
        timeline: root.querySelector('#timeline'),
        tlHead: root.querySelector('#tl-head'),
        tlBody: root.querySelector('#tl-body'),
        tray: root.querySelector('#tray'),
        trayToggle: root.querySelector('#tray-toggle'),
        trayFilters: root.querySelector('#tray-filters'),
        trayItems: root.querySelector('#tray-items')
      };
      root.querySelector('.p-view-seg').innerHTML = UI.segmented('view', [{ value: 'day', label: 'Tag' }, { value: '3day', label: '3 Tage' }], Store.settings.view, 'seg-small');
      P.lastToday = U.todayISO();
      bind();
    },
    render: render,
    shiftRange: shiftRange,
    jumpToTemplate: jumpToTemplate,
    stepFinder: stepFinder,
    goToday() { P.anchor = U.todayISO(); P.didScroll = false; render(); },
    get anchor() { return P.anchor; },
    setAnchor(d) { P.anchor = d; P.didScroll = false; render(); },
    get isDragging() { return Drag.active; },
    _P: P, _Drag: Drag, PPM: PPM
  };

  WP.Planner = Planner;
})(window.WP = window.WP || {});
