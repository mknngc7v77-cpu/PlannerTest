/* Werkstatt-Planer – Formulare (Aufgabe, Ziel, Sperrblock) & Schnellerfassung */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art;
  const Forms = {};
  const DUR_CHIPS = [15, 30, 45, 60, 90, 120];

  const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trim() + '…' : s);

  Forms.goalOptions = function (selectedId, opts) {
    opts = opts || {};
    let html = opts.noNone ? '' : '<option value="">Ohne Ziel</option>';
    Store.l1Goals(false).forEach((g) => {
      const pTag = g.priority != null ? '#' + g.priority + ' ' : '';
      html += '<option value="' + g.id + '"' + (g.id === selectedId ? ' selected' : '') + '>' + pTag + U.esc(short(g.title, 54)) + '</option>';
      Store.childGoals(g.id, false).forEach((c) => {
        html += '<option value="' + c.id + '"' + (c.id === selectedId ? ' selected' : '') + '>\u2003↳ ' + U.esc(short(c.title, 50)) + '</option>';
      });
    });
    const sel = Store.getGoal(selectedId);
    if (sel && (sel.status === 'archived' || sel.completed)) {
      html += '<option value="' + sel.id + '" selected>(' + (sel.completed ? 'erledigt' : 'archiviert') + ') ' + U.esc(short(sel.title, 46)) + '</option>';
    }
    return html;
  };

  function taskSwatchesHTML(selectedKey) {
    const autoBtn = '<button type="button" class="swatch swatch-sm swatch-auto' + (!selectedKey ? ' on' : '') + '" data-tcolor="" title="Farbe vom Ziel" aria-label="Farbe vom Ziel"><span>Auto</span></button>';
    return autoBtn + Store.PALETTE_ORDER.map((k) => {
      const p = Store.PALETTE[k];
      return '<button type="button" class="swatch swatch-sm' + (k === selectedKey ? ' on' : '') + '" data-tcolor="' + k + '" title="' + p.name + '" aria-label="' + p.name + '" style="--c:' + p.base + ';--l:' + p.light + '"><span></span></button>';
    }).join('');
  }

  /* ================= Aufgabe ================= */
  Forms.taskForm = function (container, tpl, opts) {
    opts = opts || {};
    const isEdit = !!tpl;
    const t = tpl || {
      title: '', notes: '', durationMinutes: 30, goalId: opts.presetGoalId || null, colorKey: null,
      kind: 'single', scheduleType: 'unscheduled', fixedDays: [], fixedStartMinutes: 18 * 60, weeklyTargetCount: 3
    };
    let duration = t.durationMinutes;
    let quota = t.weeklyTargetCount || 3;
    let taskColorKey = t.colorKey || null;
    const startDefault = t.fixedStartMinutes != null ? t.fixedStartMinutes : (opts.placeAt ? opts.placeAt.start : 18 * 60);
    const daysDefault = t.fixedDays && t.fixedDays.length ? t.fixedDays : (opts.placeAt ? [U.weekdayMon0(opts.placeAt.date)] : []);

    container.innerHTML =
      '<form class="form" novalidate autocomplete="off">' +
        '<label class="field"><span class="label">Titel</span>' +
          '<input class="input" name="title" type="text" maxlength="300" enterkeyhint="done" placeholder="Aufgabe…" value="' + U.esc(t.title) + '"></label>' +
        '<div class="field"><span class="label">Dauer <b class="dur-val">' + U.fmtDuration(duration) + '</b></span>' +
          '<div class="dur-row"><div class="chips dur-chips">' +
            DUR_CHIPS.map((m) => '<button type="button" class="chip' + (m === duration ? ' on' : '') + '" data-dur="' + m + '">' + U.fmtDurShort(m) + '</button>').join('') +
          '</div>' +
          '<div class="stepper"><button type="button" class="step-btn" data-step="-15" aria-label="15 Minuten weniger">−</button><button type="button" class="step-btn" data-step="15" aria-label="15 Minuten mehr">+</button></div></div>' +
        '</div>' +
        '<label class="field"><span class="label">Ziel</span><select class="input" name="goalId">' + Forms.goalOptions(t.goalId) + '</select></label>' +
        '<div class="field"><span class="label">Farbe <i class="tcolor-name">' + (taskColorKey && Store.PALETTE[taskColorKey] ? Store.PALETTE[taskColorKey].name : 'Vom Ziel') + '</i></span>' +
          '<div class="swatches swatches-wrap">' + taskSwatchesHTML(taskColorKey) + '</div>' +
        '</div>' +
        '<div class="field"><span class="label">Art</span>' +
          UI.segmented('kind', [{ value: 'single', label: 'Einzeln' }, { value: 'recurring', label: 'Regelmäßig' }], t.kind) + '</div>' +
        '<div class="sub-box rec-box"' + (t.kind === 'recurring' ? '' : ' hidden') + '>' +
          UI.segmented('sched', [{ value: 'fixed', label: 'Feste Zeit' }, { value: 'weekly_quota', label: '×/Woche' }], t.scheduleType === 'fixed' ? 'fixed' : 'weekly_quota', 'seg-small') +
          '<div class="fixed-box"' + (t.scheduleType === 'fixed' ? '' : ' hidden') + '>' +
            UI.dayChips('fixed', daysDefault) +
            '<label class="field inline"><span class="label">Beginn</span><select class="input input-time" name="fixedStart">' + U.timeOptions(U.snap(startDefault)) + '</select></label>' +
          '</div>' +
          '<div class="quota-box"' + (t.scheduleType === 'fixed' ? ' hidden' : '') + '>' +
            '<div class="quota-row"><button type="button" class="step-btn" data-q="-1" aria-label="weniger">−</button>' +
            '<span class="quota-val"><b>' + quota + '×</b> / Woche</span>' +
            '<button type="button" class="step-btn" data-q="1" aria-label="mehr">+</button></div>' +
          '</div>' +
        '</div>' +
        '<label class="field"><span class="label">Notizen</span><textarea class="input" name="notes" rows="2" maxlength="4000" placeholder="Optional…">' + U.esc(t.notes || '') + '</textarea></label>' +
        (opts.placeAt ? '<p class="hint">' + Art.icon('clock') + ' ' + U.fmtDateMedium(opts.placeAt.date) + ', ' + U.fmtTime(opts.placeAt.start) + '</p>' : '') +
        '<div class="form-actions"><button type="submit" class="btn btn-primary btn-block">' + (isEdit ? 'Speichern' : 'Anlegen') + '</button></div>' +
        (isEdit ? '<div class="form-secondary">' +
          (t.archived
            ? '<button type="button" class="btn btn-ghost" data-act="unarchive">' + Art.icon('restore') + ' Aktivieren</button>'
            : '<button type="button" class="btn btn-ghost" data-act="archive">' + Art.icon('archive') + ' Archiv</button>') +
          '<button type="button" class="btn btn-ghost btn-danger-text" data-act="delete">' + Art.icon('trash') + ' Löschen</button></div>' : '') +
      '</form>';

    const form = container.querySelector('form');
    const durVal = form.querySelector('.dur-val');
    const setDur = (m) => {
      duration = U.clamp(m, 15, 720);
      durVal.textContent = U.fmtDuration(duration);
      U.$$('.dur-chips .chip', form).forEach((c) => c.classList.toggle('on', Number(c.dataset.dur) === duration));
    };
    form.querySelector('.dur-chips').addEventListener('click', (e) => {
      const c = e.target.closest('[data-dur]');
      if (c) setDur(Number(c.dataset.dur));
    });
    U.$$('[data-step]', form).forEach((b) => b.addEventListener('click', () => setDur(duration + Number(b.dataset.step))));
    U.$$('[data-q]', form).forEach((b) => b.addEventListener('click', () => {
      quota = U.clamp(quota + Number(b.dataset.q), 1, 21);
      form.querySelector('.quota-val b').textContent = quota + '×';
    }));
    form.querySelector('.swatches').addEventListener('click', (e) => {
      const s = e.target.closest('[data-tcolor]');
      if (!s) return;
      taskColorKey = s.dataset.tcolor || null;
      U.$$('[data-tcolor]', form).forEach((x) => x.classList.toggle('on', x === s));
      form.querySelector('.tcolor-name').textContent = taskColorKey ? Store.PALETTE[taskColorKey].name : 'Vom Ziel';
    });
    UI.bindSegmented(form, 'kind', (v) => { form.querySelector('.rec-box').hidden = v !== 'recurring'; });
    UI.bindSegmented(form, 'sched', (v) => {
      form.querySelector('.fixed-box').hidden = v !== 'fixed';
      form.querySelector('.quota-box').hidden = v === 'fixed';
    });
    UI.bindDayChips(form, 'fixed');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const kind = UI.segValue(form, 'kind');
      const sched = UI.segValue(form, 'sched');
      const data = {
        id: isEdit ? t.id : undefined,
        title: form.title.value,
        notes: form.notes.value,
        goalId: form.goalId.value || null,
        colorKey: taskColorKey,
        durationMinutes: duration,
        kind: kind,
        scheduleType: kind === 'single' ? 'unscheduled' : sched,
        fixedDays: UI.dayChipsValue(form, 'fixed'),
        fixedStartMinutes: Number(form.fixedStart.value),
        weeklyTargetCount: quota
      };
      try {
        const saved = Store.saveTemplate(data);
        if (opts.onSaved) opts.onSaved(saved, isEdit);
      } catch (err) { UI.handleError(err); }
    });

    if (isEdit) {
      form.querySelector('.form-secondary').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'archive') {
          Store.archiveTemplate(t.id, true);
          UI.toast('Archiviert', { action: { label: 'Rückgängig', fn: () => Store.archiveTemplate(t.id, false) } });
          if (opts.onDone) opts.onDone();
        } else if (b.dataset.act === 'unarchive') {
          Store.archiveTemplate(t.id, false);
          UI.toast('Reaktiviert');
          if (opts.onDone) opts.onDone();
        } else if (b.dataset.act === 'delete') {
          const ok = await UI.confirm({
            title: 'Aufgabe löschen?',
            message: '„' + U.esc(t.title) + '“ und offene Blöcke werden entfernt.',
            confirmText: 'Löschen', danger: true
          });
          if (ok) { Store.deleteTemplate(t.id); UI.toast('Gelöscht'); if (opts.onDone) opts.onDone(); }
        }
      });
    }
    return form;
  };

  /* ================= Ziel ================= */
  Forms.goalForm = function (container, goal, opts) {
    opts = opts || {};
    const isEdit = !!goal;
    const g = goal || { title: '', description: '', targetDate: null, parentId: opts.presetParentId || null, colorKey: nextFreeColor(), status: 'active' };
    const hasChildren = isEdit && Store.childGoals(g.id, true, true).length > 0;
    let colorKey = g.colorKey;

    const parentOpts = '<option value="">Ziel 1. Ordnung</option>' +
      Store.l1Goals(false).filter((p) => p.id !== g.id).map((p) =>
        '<option value="' + p.id + '"' + (p.id === g.parentId ? ' selected' : '') + '>↳ ' + U.esc(short(p.title, 50)) + '</option>').join('');

    container.innerHTML =
      '<form class="form" novalidate autocomplete="off">' +
        '<label class="field"><span class="label">Ziel (SMART)</span>' +
          '<textarea class="input input-serif" name="title" rows="3" maxlength="600" placeholder="Bis zum … erreiche ich …">' + U.esc(g.title) + '</textarea></label>' +
        '<label class="field"><span class="label">Notizen</span><textarea class="input" name="description" rows="2" maxlength="4000" placeholder="Optional…">' + U.esc(g.description || '') + '</textarea></label>' +
        '<div class="field-row">' +
          '<label class="field"><span class="label">Zieldatum</span><input class="input" type="date" name="targetDate" value="' + (g.targetDate || '') + '"></label>' +
          '<label class="field"><span class="label">Ebene</span><select class="input" name="parentId"' + (hasChildren ? ' disabled' : '') + '>' + parentOpts + '</select></label>' +
        '</div>' +
        '<div class="field color-field"><span class="label">Farbe <i class="color-name">' + Store.PALETTE[colorKey].name + '</i></span><div class="swatches swatches-wrap">' +
          Store.PALETTE_ORDER.map((k) => {
            const p = Store.PALETTE[k];
            return '<button type="button" class="swatch swatch-sm' + (k === colorKey ? ' on' : '') + '" data-color="' + k + '" aria-label="' + p.name + '" title="' + p.name + '" style="--c:' + p.base + ';--l:' + p.light + '"><span></span></button>';
          }).join('') + '</div></div>' +
        '<div class="field inherit-field" hidden><span class="hint inherit-hint"></span></div>' +
        '<div class="form-actions"><button type="submit" class="btn btn-primary btn-block">' + (isEdit ? 'Speichern' : 'Anlegen') + '</button></div>' +
        (isEdit ? '<div class="form-secondary">' +
          (g.status === 'archived'
            ? '<button type="button" class="btn btn-ghost" data-act="unarchive">' + Art.icon('restore') + ' Aktivieren</button>'
            : '<button type="button" class="btn btn-ghost" data-act="archive">' + Art.icon('archive') + ' Archiv</button>') +
          '<button type="button" class="btn btn-ghost btn-danger-text" data-act="delete">' + Art.icon('trash') + ' Löschen</button></div>' : '') +
      '</form>';

    const form = container.querySelector('form');
    const updateColorUI = () => {
      const pid = form.parentId.value;
      form.querySelector('.color-field').hidden = !!pid;
      const inh = form.querySelector('.inherit-field');
      inh.hidden = !pid;
      if (pid) {
        const p = Store.getGoal(pid);
        const pal = Store.PALETTE[p.colorKey];
        inh.querySelector('.inherit-hint').innerHTML = '<span class="dot" style="background:' + pal.light + '"></span> Erbt abgestuften Farbton (' + pal.name + ')';
      }
    };
    form.parentId.addEventListener('change', updateColorUI);
    updateColorUI();
    form.querySelector('.swatches').addEventListener('click', (e) => {
      const s = e.target.closest('[data-color]');
      if (!s) return;
      colorKey = s.dataset.color;
      U.$$('.swatch', form).forEach((x) => x.classList.toggle('on', x === s));
      form.querySelector('.color-name').textContent = Store.PALETTE[colorKey].name;
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const saved = Store.saveGoal({
          id: isEdit ? g.id : undefined,
          title: form.title.value,
          description: form.description.value,
          targetDate: form.targetDate.value || null,
          parentId: hasChildren ? null : (form.parentId.value || null),
          colorKey: colorKey,
          status: g.status
        });
        if (opts.onSaved) opts.onSaved(saved, isEdit);
      } catch (err) { UI.handleError(err); }
    });

    if (isEdit) {
      form.querySelector('.form-secondary').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'archive') {
          Store.archiveGoal(g.id, true);
          UI.toast('Archiviert', { action: { label: 'Rückgängig', fn: () => Store.archiveGoal(g.id, false) } });
          if (opts.onDone) opts.onDone();
        } else if (b.dataset.act === 'unarchive') {
          Store.archiveGoal(g.id, false);
          UI.toast('Reaktiviert');
          if (opts.onDone) opts.onDone();
        } else if (b.dataset.act === 'delete') {
          const ok = await UI.confirm({
            title: 'Ziel löschen?',
            message: 'Verknüpfte Aufgaben bleiben ohne Ziel erhalten.',
            confirmText: 'Löschen', danger: true
          });
          if (ok) { Store.deleteGoal(g.id); UI.toast('Gelöscht'); if (opts.onDone) opts.onDone(); }
        }
      });
    }
    return form;
  };

  function nextFreeColor() {
    const used = new Set(Store.l1Goals(false).map((g) => g.colorKey));
    return Store.PALETTE_ORDER.find((k) => !used.has(k)) || 'deepTeal';
  }

  /* ================= Sperrblock ================= */
  Forms.blockedForm = function (container, item, opts) {
    opts = opts || {};
    const isEdit = !!item;
    const b = item || {
      title: '', recurring: true, days: [0, 1, 2, 3, 4], date: opts.presetDate || U.todayISO(),
      startMinutes: opts.presetStart != null ? opts.presetStart : 8 * 60, durationMinutes: 60
    };
    const end = b.startMinutes + b.durationMinutes;
    let endOpts = '';
    for (let m = 15; m <= 1440; m += 15) endOpts += '<option value="' + m + '"' + (m === end ? ' selected' : '') + '>' + U.fmtTime(m) + '</option>';

    container.innerHTML =
      '<form class="form" novalidate autocomplete="off">' +
        '<label class="field"><span class="label">Bezeichnung</span><input class="input" name="title" type="text" maxlength="200" placeholder="Arbeit, Pendeln…" value="' + U.esc(b.title) + '"></label>' +
        '<div class="chips suggest">' + ['Arbeit', 'Pendeln', 'Termin', 'Sport', 'Familie'].map((s) => '<button type="button" class="chip" data-s="' + s + '">' + s + '</button>').join('') + '</div>' +
        '<div class="field">' +
          UI.segmented('rec', [{ value: 'yes', label: 'Wöchentlich' }, { value: 'no', label: 'Einmalig' }], b.recurring ? 'yes' : 'no') + '</div>' +
        '<div class="sub-box days-box"' + (b.recurring ? '' : ' hidden') + '>' + UI.dayChips('blocked', b.days) + '</div>' +
        '<label class="field date-box"' + (b.recurring ? ' hidden' : '') + '><span class="label">Datum</span><input class="input" type="date" name="date" value="' + (b.date || U.todayISO()) + '"></label>' +
        '<div class="field-row">' +
          '<label class="field"><span class="label">Von</span><select class="input input-time" name="start">' + U.timeOptions(b.startMinutes) + '</select></label>' +
          '<label class="field"><span class="label">Bis</span><select class="input input-time" name="end">' + endOpts + '</select></label>' +
        '</div>' +
        '<div class="form-actions"><button type="submit" class="btn btn-primary btn-block">' + (isEdit ? 'Speichern' : 'Anlegen') + '</button></div>' +
        (isEdit ? '<div class="form-secondary"><button type="button" class="btn btn-ghost btn-danger-text" data-act="delete">' + Art.icon('trash') + ' Löschen</button></div>' : '') +
      '</form>';

    const form = container.querySelector('form');
    form.querySelector('.suggest').addEventListener('click', (e) => {
      const c = e.target.closest('[data-s]');
      if (c) form.title.value = c.dataset.s;
    });
    UI.bindSegmented(form, 'rec', (v) => {
      form.querySelector('.days-box').hidden = v !== 'yes';
      form.querySelector('.date-box').hidden = v === 'yes';
    });
    UI.bindDayChips(form, 'blocked');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const start = Number(form.start.value), endV = Number(form.end.value);
      if (endV <= start) { UI.toast('Ende muss nach Beginn liegen.', { kind: 'warn' }); return; }
      try {
        const saved = Store.saveBlockedTime({
          id: isEdit ? b.id : undefined,
          title: form.title.value || 'Gesperrt',
          recurring: UI.segValue(form, 'rec') === 'yes',
          days: UI.dayChipsValue(form, 'blocked'),
          date: form.date.value,
          startMinutes: start,
          durationMinutes: endV - start
        });
        if (opts.onSaved) opts.onSaved(saved, isEdit);
      } catch (err) { UI.handleError(err); }
    });
    if (isEdit) {
      form.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        const ok = await UI.confirm({ title: 'Sperrblock löschen?', message: '„' + U.esc(b.title) + '“ entfernen?', confirmText: 'Löschen', danger: true });
        if (ok) { Store.deleteBlockedTime(b.id); UI.toast('Gelöscht'); if (opts.onDone) opts.onDone(); }
      });
    }
    return form;
  };

  /* ================= Sheets ================= */
  function focusFirst(api) {
    const el = api.body.querySelector('input[name="title"], textarea[name="title"]');
    if (el && !el.value) { try { el.focus({ preventScroll: true }); } catch (e) { /* */ } }
  }

  Forms.quickAdd = function (opts) {
    opts = opts || {};
    const tab = opts.tab || 'task';
    UI.openSheet({
      title: 'Neu',
      className: 'sheet-form',
      body: UI.segmented('qa', [{ value: 'task', label: 'Aufgabe' }, { value: 'goal', label: 'Ziel' }, { value: 'blocked', label: 'Sperrblock' }], tab, 'seg-tabs') +
        '<div class="qa-panel"></div>',
      onMount(api) {
        const panel = api.body.querySelector('.qa-panel');
        const show = (which) => {
          if (which === 'goal') {
            Forms.goalForm(panel, null, { presetParentId: opts.presetParentId, onSaved: () => { api.close(); UI.toast('Ziel angelegt'); } });
          } else if (which === 'blocked') {
            Forms.blockedForm(panel, null, {
              presetDate: opts.placeAt ? opts.placeAt.date : undefined, presetStart: opts.placeAt ? opts.placeAt.start : undefined,
              onSaved: () => { api.close(); UI.toast('Sperrblock angelegt'); }
            });
          } else {
            Forms.taskForm(panel, null, {
              presetGoalId: opts.presetGoalId, placeAt: opts.placeAt,
              onSaved: (t) => {
                api.close();
                if (opts.placeAt && t.scheduleType !== 'fixed') {
                  try {
                    Store.placeFromTemplate(t.id, opts.placeAt.date, opts.placeAt.start);
                    UI.toast('Platziert: ' + U.fmtTime(opts.placeAt.start));
                    return;
                  } catch (err) { UI.handleError(err); return; }
                }
                UI.toast(t.scheduleType === 'fixed' ? 'Anker angelegt' : 'Im Baukasten bereit');
              }
            });
          }
        };
        UI.bindSegmented(api.body, 'qa', show);
        show(tab);
        setTimeout(() => focusFirst(api), 60);
      }
    });
  };

  Forms.editTask = function (id) {
    const t = Store.getTemplate(id);
    if (!t) return;
    UI.openSheet({
      title: 'Aufgabe', className: 'sheet-form',
      onMount(api) {
        Forms.taskForm(api.body, U.clone(t), {
          onSaved: () => { api.close(); UI.toast('Gespeichert'); },
          onDone: () => api.close()
        });
      }
    });
  };
  Forms.newTask = function (opts) {
    Forms.quickAdd({ tab: 'task', presetGoalId: opts && opts.goalId });
  };
  Forms.editGoal = function (id) {
    const g = Store.getGoal(id);
    if (!g) return;
    UI.openSheet({
      title: g.parentId ? 'Unterziel' : 'Ziel', className: 'sheet-form',
      onMount(api) {
        Forms.goalForm(api.body, U.clone(g), { onSaved: () => { api.close(); UI.toast('Gespeichert'); }, onDone: () => api.close() });
      }
    });
  };
  Forms.newGoal = function (opts) {
    Forms.quickAdd({ tab: 'goal', presetParentId: opts && opts.parentId });
  };
  Forms.editBlocked = function (id) {
    const b = Store.S.blocked.get(id);
    if (!b) return;
    UI.openSheet({
      title: 'Sperrblock', className: 'sheet-form',
      onMount(api) {
        Forms.blockedForm(api.body, U.clone(b), { onSaved: () => { api.close(); UI.toast('Gespeichert'); }, onDone: () => api.close() });
      }
    });
  };

  WP.Forms = Forms;
})(window.WP = window.WP || {});
