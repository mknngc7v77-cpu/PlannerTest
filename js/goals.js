/* Werkstatt-Planer – Ansicht „Ziele & Aufgaben“ (Baumansicht, Ohne Ziel, Sperrblöcke) */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art, Forms = WP.Forms;

  let rootEl = null;
  let showArchived = false;

  function isCollapsed(key) {
    return !!(Store.settings.collapsed && Store.settings.collapsed[key]);
  }

  function toggleCollapsed(key) {
    const next = Object.assign({}, Store.settings.collapsed || {});
    if (next[key]) delete next[key];
    else next[key] = true;
    Store.updateSettings({ collapsed: next });
  }

  function taskRowHTML(t, weekStartIso) {
    const c = Store.goalColor(t.goalId);
    let badge = '';
    if (t.kind === 'single') {
      badge = t.completed ? '<span class="t-tag done">Erledigt</span>' : '<span class="t-tag">Einzeln</span>';
    } else if (t.scheduleType === 'fixed') {
      badge = '<span class="t-tag fixed">' + Art.icon('anchor') + ' ' + U.esc(U.fmtDays(t.fixedDays)) + ' · ' + U.fmtTime(t.fixedStartMinutes) + '</span>';
    } else {
      const q = Store.quotaInfo(t, weekStartIso);
      badge = '<span class="t-tag quota">' + q.used + '/' + q.target + ' diese Woche (' + q.left + ' übrig)</span>';
    }
    const isSingle = t.kind === 'single';
    return '<div class="task-row' + (t.completed ? ' is-done' : '') + (t.archived ? ' is-archived' : '') + '" data-tid="' + t.id + '">' +
      (isSingle
        ? '<button type="button" class="task-check' + (t.completed ? ' on' : '') + '" data-toggle-task="' + t.id + '" aria-label="' + (t.completed ? 'Als offen markieren' : 'Als erledigt markieren') + '">' + (t.completed ? Art.icon('check') : '') + '</button>'
        : '<span class="task-dot" style="background:' + c.bg + '" aria-hidden="true"></span>') +
      '<button type="button" class="task-main" data-edit-task="' + t.id + '">' +
        '<span class="task-title">' + U.esc(t.title) + (t.archived ? ' <em>(archiviert)</em>' : '') + '</span>' +
        '<span class="task-meta">' + U.fmtDuration(t.durationMinutes) + ' · ' + badge + '</span>' +
      '</button>' +
      '<button type="button" class="icon-btn icon-btn-sm" data-edit-task="' + t.id + '" aria-label="Aufgabe bearbeiten">' + Art.icon('edit') + '</button>' +
    '</div>';
  }

  function goalMetaHTML(g, totals) {
    const parts = [];
    if (g.targetDate) parts.push('<span class="gm-pill">Ziel: ' + U.fmtDateDE(g.targetDate) + '</span>');
    parts.push('<span class="gm-pill"><b>' + U.fmtHours(totals.minutes) + '</b> investiert</span>');
    parts.push('<span class="gm-pill">' + totals.count + ' ' + (totals.count === 1 ? 'Block' : 'Blöcke') + ' erledigt</span>');
    if (g.status === 'archived') parts.push('<span class="gm-pill arch">Archiviert</span>');
    return '<div class="goal-meta">' + parts.join('') + '</div>';
  }

  function filterTasks(list) {
    return list.filter((t) => showArchived || !t.archived);
  }

  function renderSubGoal(c, weekStartIso) {
    const col = Store.goalColor(c.id);
    const totals = Store.goalTotals(c.id, false);
    const tasks = filterTasks(Store.templatesForGoal(c.id));
    const key = 'g:' + c.id;
    const closed = isCollapsed(key);

    return '<article class="goal-card goal-l2' + (c.status === 'archived' ? ' is-archived' : '') + (closed ? ' is-collapsed' : '') + '" style="--c:' + col.bg + '">' +
      '<div class="goal-head">' +
        '<button type="button" class="goal-toggle" data-collapse="' + key + '" aria-expanded="' + (!closed) + '">' +
          '<span class="goal-chev">' + Art.icon(closed ? 'chevR' : 'chevD') + '</span>' +
          '<div class="goal-titles">' +
            '<span class="goal-level">Ziel 2. Ordnung</span>' +
            '<h4 class="goal-title">' + U.esc(c.title) + '</h4>' +
            goalMetaHTML(c, totals) +
          '</div>' +
        '</button>' +
        '<button type="button" class="icon-btn icon-btn-sm" data-edit-goal="' + c.id + '" aria-label="Unterziel bearbeiten">' + Art.icon('edit') + '</button>' +
      '</div>' +
      '<div class="goal-body"' + (closed ? ' hidden' : '') + '>' +
        (c.description ? '<p class="goal-desc">' + U.esc(c.description) + '</p>' : '') +
        (tasks.length
          ? '<div class="task-list">' + tasks.map((t) => taskRowHTML(t, weekStartIso)).join('') + '</div>'
          : '<p class="empty-inline">Noch keine Aufgaben verknüpft.</p>') +
        '<div class="goal-foot">' +
          '<button type="button" class="btn-link" data-add-task="' + c.id + '">' + Art.icon('plus') + ' Aufgabe zu diesem Unterziel</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderL1Goal(g, weekStartIso) {
    const col = Store.goalColor(g.id);
    const totals = Store.goalTotals(g.id, true);
    const directTasks = filterTasks(Store.templatesForGoal(g.id));
    const children = Store.childGoals(g.id, showArchived);
    const key = 'g:' + g.id;
    const closed = isCollapsed(key);

    return '<article class="goal-card goal-l1' + (g.status === 'archived' ? ' is-archived' : '') + (closed ? ' is-collapsed' : '') + '" style="--c:' + col.bg + '">' +
      '<div class="goal-head">' +
        '<button type="button" class="goal-toggle" data-collapse="' + key + '" aria-expanded="' + (!closed) + '">' +
          '<span class="goal-chev">' + Art.icon(closed ? 'chevR' : 'chevD') + '</span>' +
          '<div class="goal-titles">' +
            '<span class="goal-level">Ziel 1. Ordnung</span>' +
            '<h3 class="goal-title">' + U.esc(g.title) + '</h3>' +
            goalMetaHTML(g, totals) +
          '</div>' +
        '</button>' +
        '<button type="button" class="icon-btn icon-btn-sm" data-edit-goal="' + g.id + '" aria-label="Ziel bearbeiten">' + Art.icon('edit') + '</button>' +
      '</div>' +
      '<div class="goal-body"' + (closed ? ' hidden' : '') + '>' +
        (g.description ? '<p class="goal-desc">' + U.esc(g.description) + '</p>' : '') +
        (directTasks.length
          ? '<div class="task-list">' + directTasks.map((t) => taskRowHTML(t, weekStartIso)).join('') + '</div>'
          : (!children.length ? '<p class="empty-inline">Noch keine Aufgaben oder Unterziele angelegt.</p>' : '')) +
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
        '<span class="task-meta">' + U.esc(when) + ' · ' + time + ' (' + U.fmtDuration(b.durationMinutes) + ')</span>' +
      '</button>' +
      '<button type="button" class="icon-btn icon-btn-sm" data-edit-blocked="' + b.id + '" aria-label="Sperrblock bearbeiten">' + Art.icon('edit') + '</button>' +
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
    const l1 = Store.l1Goals(showArchived);
    const freeTasks = filterTasks(Store.templatesForGoal(null));
    const blocked = Store.allBlocked();
    const archCount = countArchived();
    const freeClosed = isCollapsed('sec:free');
    const blkClosed = isCollapsed('sec:blocked');

    let goalsHTML;
    if (!l1.length) {
      goalsHTML = '<div class="card empty-card">' +
        Art.img('empty', 'empty-art', '') +
        '<p class="empty-title">Keine SMART-Ziele angelegt</p>' +
        '<p class="empty-sub">Ziele sind optional – du kannst Aufgaben auch direkt ohne Ziel planen oder hier dein erstes Ziel anlegen.</p>' +
        '<button type="button" class="btn btn-primary" data-new-goal="1">' + Art.icon('plus') + ' Erstes Ziel anlegen</button>' +
      '</div>';
    } else {
      goalsHTML = '<div class="goal-list">' + l1.map((g) => renderL1Goal(g, weekStartIso)).join('') + '</div>';
    }

    rootEl.innerHTML =
      '<div class="page-scroll">' +
        '<header class="page-head">' +
          '<div><h1 class="page-title">Ziele &amp; Aufgaben</h1><p class="page-sub">SMART-Hierarchie, wiederkehrende Regeln &amp; Sperrzeiten</p></div>' +
          '<button type="button" class="btn btn-small btn-ghost" data-new-goal="1">' + Art.icon('plus') + ' Ziel</button>' +
        '</header>' +
        '<div class="ornament-divider">' + Art.img('ornament', 'ornament-img', '') + '</div>' +

        '<section class="sec">' +
          '<div class="sec-head"><h2 class="sec-title">SMART-Ziele</h2>' +
            (archCount ? '<button type="button" class="btn-link" data-toggle-arch="1">' + (showArchived ? 'Archiv ausblenden' : 'Archiv zeigen (' + archCount + ')') + '</button>' : '') +
          '</div>' +
          goalsHTML +
        '</section>' +

        '<section class="sec">' +
          '<article class="goal-card goal-free' + (freeClosed ? ' is-collapsed' : '') + '" style="--c:' + Store.STONE + '">' +
            '<div class="goal-head">' +
              '<button type="button" class="goal-toggle" data-collapse="sec:free" aria-expanded="' + (!freeClosed) + '">' +
                '<span class="goal-chev">' + Art.icon(freeClosed ? 'chevR' : 'chevD') + '</span>' +
                '<div class="goal-titles">' +
                  '<span class="goal-level">Unabhängig</span>' +
                  '<h3 class="goal-title">Ohne Ziel</h3>' +
                  '<div class="goal-meta"><span class="gm-pill">' + freeTasks.length + ' ' + (freeTasks.length === 1 ? 'Aufgabe' : 'Aufgaben') + '</span></div>' +
                '</div>' +
              '</button>' +
              '<button type="button" class="icon-btn icon-btn-sm" data-add-task="" aria-label="Freie Aufgabe anlegen">' + Art.icon('plus') + '</button>' +
            '</div>' +
            '<div class="goal-body"' + (freeClosed ? ' hidden' : '') + '>' +
              (freeTasks.length
                ? '<div class="task-list">' + freeTasks.map((t) => taskRowHTML(t, weekStartIso)).join('') + '</div>'
                : '<p class="empty-inline">Keine unabhängigen Aufgaben vorhanden.</p>') +
              '<div class="goal-foot">' +
                '<button type="button" class="btn-link" data-add-task="">' + Art.icon('plus') + ' Freie Aufgabe anlegen</button>' +
              '</div>' +
            '</div>' +
          '</article>' +
        '</section>' +

        '<section class="sec">' +
          '<article class="goal-card goal-blocked' + (blkClosed ? ' is-collapsed' : '') + '">' +
            '<div class="goal-head">' +
              '<button type="button" class="goal-toggle" data-collapse="sec:blocked" aria-expanded="' + (!blkClosed) + '">' +
                '<span class="goal-chev">' + Art.icon(blkClosed ? 'chevR' : 'chevD') + '</span>' +
                '<div class="goal-titles">' +
                  '<span class="goal-level">Externe Zeitfenster</span>' +
                  '<h3 class="goal-title">Sperrblöcke</h3>' +
                  '<div class="goal-meta"><span class="gm-pill">' + blocked.length + ' ' + (blocked.length === 1 ? 'Eintrag' : 'Einträge') + '</span></div>' +
                '</div>' +
              '</button>' +
              '<button type="button" class="icon-btn icon-btn-sm" data-new-blocked="1" aria-label="Sperrblock anlegen">' + Art.icon('plus') + '</button>' +
            '</div>' +
            '<div class="goal-body"' + (blkClosed ? ' hidden' : '') + '>' +
              (blocked.length
                ? '<div class="blocked-list">' + blocked.map(renderBlockedRow).join('') + '</div>'
                : '<p class="empty-inline">Keine Sperrblöcke definiert (z. B. Arbeit oder Pendeln).</p>') +
              '<div class="goal-foot">' +
                '<button type="button" class="btn-link" data-new-blocked="1">' + Art.icon('plus') + ' Sperrblock anlegen</button>' +
              '</div>' +
            '</div>' +
          '</article>' +
        '</section>' +
      '</div>';
  }

  function bind() {
    rootEl.addEventListener('click', (e) => {
      const col = e.target.closest('[data-collapse]');
      if (col) { toggleCollapsed(col.dataset.collapse); return; }
      const togTask = e.target.closest('[data-toggle-task]');
      if (togTask) {
        Store.toggleTemplateCompleted(togTask.dataset.toggleTask);
        return;
      }
      const editTask = e.target.closest('[data-edit-task]');
      if (editTask) { Forms.editTask(editTask.dataset.editTask); return; }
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
      if (e.target.closest('[data-toggle-arch]')) { showArchived = !showArchived; render(); }
    });
  }

  WP.GoalsView = {
    init() {
      rootEl = document.getElementById('view-goals');
      bind();
    },
    render: render
  };
})(window.WP = window.WP || {});
