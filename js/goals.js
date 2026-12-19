/* Werkstatt-Planer – Ansicht „Ziele“: Priorisierung (Long-Press), 2s-Erledigt-Delay, Harada-Zugang, Kalender-Sprung */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art, Forms = WP.Forms;

  const DONE_DELAY_MS = 2000;
  const LONG_PRESS_MS = 450;

  let rootEl = null;
  let showArchived = false;
  let prioMode = false;
  let prioOrder = []; // Liste der in Priorisierungs-Modus angeklickten L1-Goal-IDs (Index + 1 = Prio)
  const pendingDone = new Map(); // 'task:id' | 'goal:id' → { timer }

  function isCollapsed(key) {
    return !!(Store.settings.collapsed && Store.settings.collapsed[key]);
  }

  function toggleCollapsed(key) {
    const next = Object.assign({}, Store.settings.collapsed || {});
    if (next[key]) delete next[key];
    else next[key] = true;
    Store.updateSettings({ collapsed: next });
  }

  /* ---------- 2-Sekunden-Delay für Erledigt → Hub ---------- */
  function handleCheckTask(id) {
    const key = 'task:' + id;
    if (pendingDone.has(key)) {
      clearTimeout(pendingDone.get(key).timer);
      pendingDone.delete(key);
      Store.setTemplateCompleted(id, false);
      return;
    }
    const t = Store.getTemplate(id);
    if (!t || t.kind !== 'single') return;
    if (!t.completed) {
      const timer = setTimeout(() => {
        pendingDone.delete(key);
        render();
      }, DONE_DELAY_MS);
      pendingDone.set(key, { timer: timer });
      Store.setTemplateCompleted(id, true);
    } else {
      Store.setTemplateCompleted(id, false);
    }
  }

  function handleCheckGoal(id) {
    const key = 'goal:' + id;
    if (pendingDone.has(key)) {
      clearTimeout(pendingDone.get(key).timer);
      pendingDone.delete(key);
      Store.setGoalCompleted(id, false);
      return;
    }
    const g = Store.getGoal(id);
    if (!g) return;
    if (!g.completed) {
      const timer = setTimeout(() => {
        pendingDone.delete(key);
        render();
      }, DONE_DELAY_MS);
      pendingDone.set(key, { timer: timer });
      Store.setGoalCompleted(id, true);
    } else {
      Store.setGoalCompleted(id, false);
    }
  }

  /* ---------- Priorisierungs-Modus (Long-Press auf Ziel 1. Ordnung) ---------- */
  function enterPrioMode() {
    if (prioMode) return;
    if (Store.l1Goals(false, false).length < 2) {
      UI.toast('Mindestens 2 Ziele zum Priorisieren nötig');
      return;
    }
    prioMode = true;
    prioOrder = [];
    try { if (navigator.vibrate) navigator.vibrate(14); } catch (e) { /* */ }
    render();
  }

  function exitPrioMode() {
    prioMode = false;
    prioOrder = [];
    render();
  }

  function togglePrioGoal(id) {
    const idx = prioOrder.indexOf(id);
    if (idx >= 0) prioOrder.splice(idx, 1);
    else prioOrder.push(id);
    Store.setGoalPriorities(prioOrder);
  }

  function resetPrio() {
    prioOrder = [];
    Store.setGoalPriorities([]);
  }

  /* ---------- Aufgaben-Detail-Sheet mit „Im Kalender anzeigen“ ---------- */
  function openTaskSheet(tid) {
    const t = Store.getTemplate(tid);
    if (!t) return;
    const c = Store.taskColor(t);
    const occ = Store.occurrencesForTemplate(tid);
    const cnt = occ.list.length;
    let schedLabel = 'Einzeln';
    if (t.kind === 'recurring' && t.scheduleType === 'fixed') {
      schedLabel = U.fmtDays(t.fixedDays) + ' · ' + U.fmtTime(t.fixedStartMinutes);
    } else if (t.kind === 'recurring') {
      const q = Store.quotaInfo(t, U.weekStart(U.todayISO()));
      schedLabel = t.weeklyTargetCount + '×/Woche · ' + q.left + ' übrig';
    }

    const api = UI.openSheet({
      title: t.title,
      subtitle: U.fmtDuration(t.durationMinutes) + ' · ' + schedLabel,
      className: 'sheet-task-act'
    });
    api.body.innerHTML =
      '<div class="bs-head" style="--c:' + c.bg + '">' +
        '<span class="bs-bar"></span>' +
        '<div class="bs-info">' +
          '<p class="bs-goal"><span class="dot" style="background:' + c.bg + '"></span>' + U.esc(Store.goalTitle(t.goalId)) + '</p>' +
          (t.notes ? '<p class="bs-notes">' + U.esc(t.notes) + '</p>' : '') +
        '</div>' +
      '</div>' +
      '<div class="bs-actions">' +
        '<button type="button" class="btn btn-primary btn-block" data-act="cal"' + (cnt === 0 ? ' disabled' : '') + '>' +
          Art.icon('calJump') + ' Im Kalender anzeigen' + (cnt > 0 ? ' <span class="btn-badge">' + cnt + '</span>' : ' <span class="btn-badge">0</span>') +
        '</button>' +
        '<button type="button" class="btn btn-ghost btn-block" data-act="edit">' + Art.icon('edit') + ' Bearbeiten</button>' +
        (t.kind === 'single' && !t.completed
          ? '<button type="button" class="btn btn-ghost btn-block" data-act="done">' + Art.icon('check') + ' Abhaken</button>'
          : '') +
      '</div>';

    api.body.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'cal') {
        api.close();
        WP.Planner.jumpToTemplate(tid);
      } else if (a.dataset.act === 'edit') {
        api.close();
        Forms.editTask(tid);
      } else if (a.dataset.act === 'done') {
        api.close();
        handleCheckTask(tid);
      }
    });
  }

  /* ---------- Rendering ---------- */
  function taskRowHTML(t, weekStartIso) {
    const c = Store.taskColor(t);
    const fading = pendingDone.has('task:' + t.id);
    let badge = '';
    if (t.kind === 'single') {
      badge = '';
    } else if (t.scheduleType === 'fixed') {
      badge = '<span class="t-tag fixed">' + Art.icon('anchor') + ' ' + U.esc(U.fmtDays(t.fixedDays)) + ' · ' + U.fmtTime(t.fixedStartMinutes) + '</span>';
    } else {
      const q = Store.quotaInfo(t, weekStartIso);
      badge = '<span class="t-tag quota">' + q.used + '/' + q.target + ' KW</span>';
    }
    const isSingle = t.kind === 'single';
    return '<div class="task-row' + (t.completed ? ' is-done' : '') + (fading ? ' is-fading-done' : '') + (t.archived ? ' is-archived' : '') + '" data-tid="' + t.id + '">' +
      (isSingle
        ? '<button type="button" class="task-check' + (t.completed ? ' on' : '') + '" data-toggle-task="' + t.id + '" aria-label="Abhaken">' + (t.completed ? Art.icon('check') : '') + '</button>'
        : '<span class="task-dot" style="background:' + c.bg + '" aria-hidden="true"></span>') +
      '<button type="button" class="task-main" data-open-task="' + t.id + '">' +
        '<span class="task-title">' + (isSingle ? '<span class="dot inline-dot" style="background:' + c.bg + '"></span>' : '') + U.esc(t.title) + (t.archived ? ' <em>(Archiv)</em>' : '') + '</span>' +
        '<span class="task-meta">' + U.fmtDurShort(t.durationMinutes) + (badge ? ' · ' + badge : '') + '</span>' +
      '</button>' +
      (fading ? '<span class="delay-bar" aria-hidden="true"></span>' : '') +
    '</div>';
  }

  function goalMetaHTML(g, totals) {
    const parts = [];
    if (g.priority != null) parts.push('<span class="gm-pill gm-prio">#' + g.priority + '</span>');
    if (g.targetDate) parts.push('<span class="gm-pill">' + U.fmtDateDE(g.targetDate) + '</span>');
    if (totals.minutes > 0) parts.push('<span class="gm-pill"><b>' + U.fmtHours(totals.minutes) + '</b></span>');
    if (g.status === 'archived') parts.push('<span class="gm-pill arch">Archiv</span>');
    return parts.length ? '<div class="goal-meta">' + parts.join('') + '</div>' : '';
  }

  function filterTasks(list) {
    return list.filter((t) => {
      if (!showArchived && t.archived) return false;
      if (t.kind === 'single' && t.completed && !pendingDone.has('task:' + t.id)) return false;
      return true;
    });
  }

  function visibleL1Goals() {
    return Store.l1Goals(showArchived, true).filter((g) => !g.completed || pendingDone.has('goal:' + g.id));
  }

  function visibleSubGoals(parentId) {
    return Store.childGoals(parentId, showArchived, true).filter((c) => !c.completed || pendingDone.has('goal:' + c.id));
  }

  function renderSubGoal(c, weekStartIso) {
    const col = Store.goalColor(c.id);
    const totals = Store.goalTotals(c.id, false);
    const tasks = filterTasks(Store.templatesForGoal(c.id));
    const key = 'g:' + c.id;
    const closed = isCollapsed(key);
    const fading = pendingDone.has('goal:' + c.id);

    return '<article class="goal-card goal-l2' + (c.status === 'archived' ? ' is-archived' : '') +
      (c.completed ? ' is-done' : '') + (fading ? ' is-fading-done' : '') + (closed ? ' is-collapsed' : '') + '" style="--c:' + col.bg + '">' +
      '<div class="goal-head">' +
        '<button type="button" class="task-check goal-check' + (c.completed ? ' on' : '') + '" data-toggle-goal="' + c.id + '" aria-label="Unterziel abhaken">' + (c.completed ? Art.icon('check') : '') + '</button>' +
        '<button type="button" class="goal-toggle" data-collapse="' + key + '" aria-expanded="' + (!closed) + '">' +
          '<span class="goal-chev">' + Art.icon(closed ? 'chevR' : 'chevD') + '</span>' +
          '<div class="goal-titles">' +
            '<h4 class="goal-title">' + U.esc(c.title) + '</h4>' +
            goalMetaHTML(c, totals) +
          '</div>' +
        '</button>' +
        '<button type="button" class="icon-btn icon-btn-xs" data-edit-goal="' + c.id + '" aria-label="Bearbeiten">' + Art.icon('edit') + '</button>' +
      '</div>' +
      (fading ? '<span class="delay-bar" aria-hidden="true"></span>' : '') +
      '<div class="goal-body"' + (closed ? ' hidden' : '') + '>' +
        (c.description ? '<p class="goal-desc">' + U.esc(c.description) + '</p>' : '') +
        (tasks.length ? '<div class="task-list">' + tasks.map((t) => taskRowHTML(t, weekStartIso)).join('') + '</div>' : '') +
        '<div class="goal-foot">' +
          '<button type="button" class="btn-link" data-add-task="' + c.id + '" aria-label="Aufgabe hinzufügen">' + Art.icon('plus') + ' Aufgabe</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderL1Goal(g, weekStartIso) {
    const col = Store.goalColor(g.id);
    const totals = Store.goalTotals(g.id, true);
    const directTasks = filterTasks(Store.templatesForGoal(g.id));
    const children = visibleSubGoals(g.id);
    const key = 'g:' + g.id;
    const closed = prioMode || isCollapsed(key);
    const fading = pendingDone.has('goal:' + g.id);

    if (prioMode) {
      const rankIdx = prioOrder.indexOf(g.id);
      const num = rankIdx >= 0 ? rankIdx + 1 : null;
      return '<article class="goal-card goal-l1 is-prio-item' + (num ? ' is-ranked' : '') + '" data-prio-card="' + g.id + '" style="--c:' + col.bg + '">' +
        '<div class="goal-head prio-head" data-prio-toggle="' + g.id + '">' +
          '<div class="goal-titles"><h3 class="goal-title">' + U.esc(g.title) + '</h3></div>' +
          '<button type="button" class="prio-check' + (num ? ' on' : '') + '" data-prio-toggle="' + g.id + '" aria-pressed="' + (!!num) + '">' +
            (num ? '<b>' + num + '</b>' : '') +
          '</button>' +
        '</div>' +
      '</article>';
    }

    return '<article class="goal-card goal-l1' + (g.status === 'archived' ? ' is-archived' : '') +
      (g.completed ? ' is-done' : '') + (fading ? ' is-fading-done' : '') + (closed ? ' is-collapsed' : '') +
      '" data-l1-id="' + g.id + '" style="--c:' + col.bg + '">' +
      '<div class="goal-head">' +
        '<button type="button" class="task-check goal-check' + (g.completed ? ' on' : '') + '" data-toggle-goal="' + g.id + '" aria-label="Ziel abhaken">' + (g.completed ? Art.icon('check') : '') + '</button>' +
        '<button type="button" class="goal-toggle" data-collapse="' + key + '" aria-expanded="' + (!closed) + '">' +
          '<span class="goal-chev">' + Art.icon(closed ? 'chevR' : 'chevD') + '</span>' +
          '<div class="goal-titles">' +
            '<h3 class="goal-title">' + U.esc(g.title) + '</h3>' +
            goalMetaHTML(g, totals) +
          '</div>' +
        '</button>' +
        '<button type="button" class="icon-btn icon-btn-xs" data-edit-goal="' + g.id + '" aria-label="Bearbeiten">' + Art.icon('edit') + '</button>' +
      '</div>' +
      (fading ? '<span class="delay-bar" aria-hidden="true"></span>' : '') +
      '<div class="goal-body"' + (closed ? ' hidden' : '') + '>' +
        (g.description ? '<p class="goal-desc">' + U.esc(g.description) + '</p>' : '') +
        (directTasks.length ? '<div class="task-list">' + directTasks.map((t) => taskRowHTML(t, weekStartIso)).join('') + '</div>' : '') +
        (children.length ? '<div class="subgoal-list">' + children.map((c) => renderSubGoal(c, weekStartIso)).join('') + '</div>' : '') +
        '<div class="goal-foot">' +
          '<button type="button" class="btn-link" data-add-task="' + g.id + '">' + Art.icon('plus') + ' Aufgabe</button>' +
          '<button type="button" class="btn-link" data-add-subgoal="' + g.id + '">' + Art.icon('plus') + ' Unterziel</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderBlockedRow(b) {
    const when = b.recurring ? U.fmtDays(b.days) : (b.date ? U.fmtDateDE(b.date) : 'Einmalig');
    const time = U.fmtTime(b.startMinutes) + '–' + U.fmtTime(b.startMinutes + b.durationMinutes);
    return '<div class="blocked-row">' +
      '<span class="blocked-swatch" aria-hidden="true"></span>' +
      '<button type="button" class="task-main" data-edit-blocked="' + b.id + '">' +
        '<span class="task-title">' + U.esc(b.title) + '</span>' +
        '<span class="task-meta">' + U.esc(when) + ' · ' + time + '</span>' +
      '</button>' +
    '</div>';
  }

  function countArchived() {
    let n = 0;
    Store.S.goals.forEach((g) => { if (g.status === 'archived') n++; });
    Store.S.templates.forEach((t) => { if (t.archived) n++; });
    return n;
  }

  function render() {
    if (!rootEl) return;
    const weekStartIso = U.weekStart(U.todayISO());
    const l1 = visibleL1Goals();
    const freeTasks = filterTasks(Store.templatesForGoal(null));
    const blocked = Store.allBlocked();
    const archCount = countArchived();
    const freeClosed = isCollapsed('sec:free');
    const blkClosed = isCollapsed('sec:blocked');

    let goalsHTML;
    if (!l1.length) {
      goalsHTML = '<div class="card empty-card">' +
        Art.img('empty', 'empty-art', '') +
        '<p class="empty-title">Keine Ziele</p>' +
        '<button type="button" class="btn btn-primary btn-small" data-new-goal="1">' + Art.icon('plus') + ' Ziel</button>' +
      '</div>';
    } else {
      goalsHTML = '<div class="goal-list">' + l1.map((g) => renderL1Goal(g, weekStartIso)).join('') + '</div>';
    }

    rootEl.innerHTML =
      '<div class="page-scroll">' +
        '<header class="page-head">' +
          '<h1 class="page-title">Ziele</h1>' +
          '<div class="page-head-actions">' +
            '<button type="button" class="btn btn-small btn-ghost" data-open-harada="1">' + Art.icon('grid') + ' Harada</button>' +
            '<button type="button" class="icon-btn icon-btn-sm" data-new-goal="1" aria-label="Neues Ziel">' + Art.icon('plus') + '</button>' +
          '</div>' +
        '</header>' +
        '<div class="ornament-divider">' + Art.img('ornament', 'ornament-img', '') + '</div>' +

        (prioMode
          ? '<div class="prio-bar">' +
              '<span class="prio-bar-title">Priorisieren (1–' + l1.length + ')</span>' +
              '<div class="prio-bar-btns">' +
                '<button type="button" class="btn btn-small btn-ghost" data-prio-reset="1">Reset</button>' +
                '<button type="button" class="btn btn-small btn-primary" data-prio-done="1">Fertig</button>' +
              '</div>' +
            '</div>'
          : '') +

        '<section class="sec">' +
          (archCount && !prioMode
            ? '<div class="sec-head"><span></span><button type="button" class="btn-link" data-toggle-arch="1">' + (showArchived ? 'Archiv aus' : 'Archiv (' + archCount + ')') + '</button></div>'
            : '') +
          goalsHTML +
        '</section>' +

        (!prioMode ?
        '<section class="sec">' +
          '<article class="goal-card goal-free' + (freeClosed ? ' is-collapsed' : '') + '" style="--c:' + Store.STONE + '">' +
            '<div class="goal-head">' +
              '<button type="button" class="goal-toggle" data-collapse="sec:free" aria-expanded="' + (!freeClosed) + '">' +
                '<span class="goal-chev">' + Art.icon(freeClosed ? 'chevR' : 'chevD') + '</span>' +
                '<div class="goal-titles"><h3 class="goal-title">Ohne Ziel</h3></div>' +
              '</button>' +
              '<button type="button" class="icon-btn icon-btn-xs" data-add-task="" aria-label="Aufgabe hinzufügen">' + Art.icon('plus') + '</button>' +
            '</div>' +
            '<div class="goal-body"' + (freeClosed ? ' hidden' : '') + '>' +
              (freeTasks.length
                ? '<div class="task-list">' + freeTasks.map((t) => taskRowHTML(t, weekStartIso)).join('') + '</div>'
                : '<p class="empty-inline">Leer</p>') +
            '</div>' +
          '</article>' +
        '</section>' +

        '<section class="sec">' +
          '<article class="goal-card goal-blocked' + (blkClosed ? ' is-collapsed' : '') + '">' +
            '<div class="goal-head">' +
              '<button type="button" class="goal-toggle" data-collapse="sec:blocked" aria-expanded="' + (!blkClosed) + '">' +
                '<span class="goal-chev">' + Art.icon(blkClosed ? 'chevR' : 'chevD') + '</span>' +
                '<div class="goal-titles"><h3 class="goal-title">Sperrblöcke</h3></div>' +
              '</button>' +
              '<button type="button" class="icon-btn icon-btn-xs" data-new-blocked="1" aria-label="Sperrblock hinzufügen">' + Art.icon('plus') + '</button>' +
            '</div>' +
            '<div class="goal-body"' + (blkClosed ? ' hidden' : '') + '>' +
              (blocked.length
                ? '<div class="blocked-list">' + blocked.map(renderBlockedRow).join('') + '</div>'
                : '<p class="empty-inline">Leer</p>') +
            '</div>' +
          '</article>' +
        '</section>' : '') +
      '</div>';
  }

  /* ---------- Long-Press Erkennung auf Ziel 1. Ordnung ---------- */
  let lpTimer = null, lpX = 0, lpY = 0, lpFired = 0;

  function cancelLP() {
    if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
  }

  function bind() {
    rootEl.addEventListener('pointerdown', (e) => {
      if (prioMode) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const card = e.target.closest('[data-l1-id]');
      if (!card) return;
      // Nicht bei Druck auf eine Aufgabe oder Unterziel auslösen, sondern auf Kopf/Rahmen des Ziels 1. Ordnung
      if (e.target.closest('.task-row, .goal-l2, .goal-check, [data-edit-goal]')) return;
      lpX = e.clientX; lpY = e.clientY;
      cancelLP();
      lpTimer = setTimeout(() => {
        lpTimer = null;
        lpFired = Date.now();
        enterPrioMode();
      }, LONG_PRESS_MS);
    });
    rootEl.addEventListener('pointermove', (e) => {
      if (!lpTimer) return;
      if (Math.hypot(e.clientX - lpX, e.clientY - lpY) > 10) cancelLP();
    });
    rootEl.addEventListener('pointerup', cancelLP);
    rootEl.addEventListener('pointercancel', cancelLP);

    rootEl.addEventListener('click', (e) => {
      if (Date.now() - lpFired < 400) return;
      if (e.target.closest('[data-prio-done]')) { exitPrioMode(); return; }
      if (e.target.closest('[data-prio-reset]')) { resetPrio(); return; }
      const pt = e.target.closest('[data-prio-toggle]');
      if (pt && prioMode) { togglePrioGoal(pt.dataset.prioToggle); return; }
      if (prioMode) return;

      const togTask = e.target.closest('[data-toggle-task]');
      if (togTask) { handleCheckTask(togTask.dataset.toggleTask); return; }
      const togGoal = e.target.closest('[data-toggle-goal]');
      if (togGoal) { handleCheckGoal(togGoal.dataset.toggleGoal); return; }
      const col = e.target.closest('[data-collapse]');
      if (col) { toggleCollapsed(col.dataset.collapse); return; }
      const openTask = e.target.closest('[data-open-task]');
      if (openTask) { openTaskSheet(openTask.dataset.openTask); return; }
      const editGoal = e.target.closest('[data-edit-goal]');
      if (editGoal) { Forms.editGoal(editGoal.dataset.editGoal); return; }
      const editBlk = e.target.closest('[data-edit-blocked]');
      if (editBlk) { Forms.editBlocked(editBlk.dataset.editBlocked); return; }
      const addTask = e.target.closest('[data-add-task]');
      if (addTask) { Forms.newTask({ goalId: addTask.dataset.addTask || null }); return; }
      const addSub = e.target.closest('[data-add-subgoal]');
      if (addSub) { Forms.newGoal({ parentId: addSub.dataset.addSubgoal }); return; }
      if (e.target.closest('[data-new-goal]')) { Forms.newGoal(); return; }
      if (e.target.closest('[data-new-blocked]')) { Forms.quickAdd({ tab: 'blocked' }); return; }
      if (e.target.closest('[data-open-harada]')) { WP.Harada.open(); return; }
      if (e.target.closest('[data-toggle-arch]')) { showArchived = !showArchived; render(); }
    });
  }

  WP.GoalsView = {
    init() {
      rootEl = document.getElementById('view-goals');
      bind();
    },
    render: render,
    enterPrioMode: enterPrioMode,
    exitPrioMode: exitPrioMode,
    get prioMode() { return prioMode; }
  };
})(window.WP = window.WP || {});
