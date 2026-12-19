/* Werkstatt-Planer – Ansicht „Hub“ (KW-Übersicht, Reflexion, Erledigt) + separate „Einstellungen“ (⚙) */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art, DB = WP.DB;

  let rootEl = null;
  let weekStart = U.weekStart(U.todayISO());

  function hourOptions(selected, from, to) {
    let html = '';
    for (let h = from; h <= to; h++) {
      html += '<option value="' + h + '"' + (h === selected ? ' selected' : '') + '>' + U.pad2(h) + ':00</option>';
    }
    return html;
  }

  function storageLabel() {
    if (DB.mode === 'indexeddb') return 'IndexedDB (lokal)';
    if (DB.mode === 'localstorage') return 'Browser-Speicher';
    return 'Arbeitsspeicher (temporär)';
  }

  function formatShortDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return U.fmtDateDE(U.toISODate(d)) + ', ' + U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes());
  }

  /* ================= HUB: Wochen-Übersicht ================= */
  function renderBalance() {
    const end = U.addDays(weekStart, 6);
    const curWs = U.weekStart(U.todayISO());
    const stats = Store.weekStats(weekStart);
    const totalAll = stats.totalDone + stats.totalPlanned + stats.totalMissed;
    const kw = U.isoWeekNumber(weekStart);
    const reviewed = stats.doneCount + stats.missedCount;
    const rate = reviewed > 0 ? Math.round((stats.doneCount / reviewed) * 100) + ' %' : '—';

    let barHTML = '';
    if (stats.totalDone > 0) {
      barHTML = '<div class="bal-bar" role="img" aria-label="Farbbalance">' +
        stats.rows.filter((r) => r.done > 0).map((r) => {
          const pct = (r.done / stats.totalDone) * 100;
          return '<span class="bal-seg" style="width:' + pct.toFixed(2) + '%;background:' + r.color + '" title="' + U.esc(r.title) + ': ' + U.fmtHours(r.done) + '"></span>';
        }).join('') +
      '</div>';
    } else if (stats.totalPlanned > 0) {
      barHTML = '<div class="bal-bar is-planned" role="img" aria-label="Geplante Verteilung">' +
        stats.rows.filter((r) => r.planned > 0).map((r) => {
          const pct = (r.planned / stats.totalPlanned) * 100;
          return '<span class="bal-seg" style="width:' + pct.toFixed(2) + '%;background:' + r.color + '"></span>';
        }).join('') +
      '</div>';
    } else {
      barHTML = '<div class="bal-bar is-empty"><span>Keine Blöcke in KW ' + kw + '</span></div>';
    }

    let rowsHTML = '';
    if (stats.rows.length) {
      rowsHTML = '<div class="bal-list">' + stats.rows.map((r) => {
        const share = stats.totalDone > 0 && r.done > 0 ? ' (' + Math.round((r.done / stats.totalDone) * 100) + ' %)' : '';
        const pTag = r.priority != null ? '<span class="cc-prio">#' + r.priority + '</span>' : '';
        const childrenHTML = r.children.length
          ? '<div class="bal-children">' + r.children.map((c) =>
              '<div class="bal-child"><span class="dot" style="background:' + c.color + '"></span>' +
              '<span class="bal-child-title">' + U.esc(c.title) + '</span>' +
              '<span class="bal-nums"><b>' + U.fmtHours(c.done) + '</b>' + (c.planned ? ' <small>+' + U.fmtHours(c.planned) + '</small>' : '') + '</span></div>'
            ).join('') + '</div>'
          : '';
        return '<div class="bal-row">' +
          '<div class="bal-row-main">' +
            '<span class="bal-swatch" style="background:' + r.color + '"></span>' +
            '<div class="bal-info"><div class="bal-name">' + pTag + U.esc(r.title) + (r.archived ? ' <em>(Archiv)</em>' : '') + '</div>' +
            '<div class="bal-sub">' +
              '<b>' + U.fmtHours(r.done) + '</b>' + share +
              (r.planned > 0 ? ' · ' + U.fmtHours(r.planned) + ' gepl.' : '') +
              (r.missedCount > 0 ? ' · ' + r.missedCount + '× offen' : '') +
            '</div></div>' +
          '</div>' + childrenHTML +
        '</div>';
      }).join('') + '</div>';
    }

    return '<section class="card stats-card">' +
      '<div class="stats-week-nav">' +
        '<button type="button" class="icon-btn icon-btn-sm" data-w="-7" aria-label="Vorherige Woche">' + Art.icon('chevL') + '</button>' +
        '<div class="stats-week-label"><strong>KW ' + kw + '</strong><span>' + U.fmtRange(weekStart, end) + '</span></div>' +
        '<button type="button" class="icon-btn icon-btn-sm" data-w="7" aria-label="Nächste Woche">' + Art.icon('chevR') + '</button>' +
        (weekStart !== curWs ? '<button type="button" class="btn btn-small btn-ghost" data-w="0">Heute</button>' : '') +
      '</div>' +
      '<div class="kpi-row">' +
        '<div class="kpi"><span class="kpi-val">' + U.fmtHours(stats.totalDone) + '</span><span class="kpi-lbl">Erledigt</span></div>' +
        '<div class="kpi"><span class="kpi-val">' + U.fmtHours(stats.totalPlanned) + '</span><span class="kpi-lbl">Geplant</span></div>' +
        '<div class="kpi"><span class="kpi-val">' + rate + '</span><span class="kpi-lbl">Geschafft</span></div>' +
      '</div>' +
      barHTML +
      rowsHTML +
    '</section>';
  }

  /* ================= HUB: Erledigt-Bereich ================= */
  function renderDoneSection() {
    const items = Store.completedItems();
    if (!items.length) {
      return '<section class="sec">' +
        '<h2 class="sec-title">Erledigt</h2>' +
        '<div class="card"><p class="empty-inline center">Noch nichts abgeschlossen</p></div>' +
      '</section>';
    }
    const rows = items.map((it) => {
      const tag = it.kind === 'goal' ? (it.level === 2 ? 'Unterziel' : 'Ziel') : U.fmtDurShort(it.durationMinutes);
      const sub = (it.goalTitle || it.parentTitle ? (it.goalTitle || it.parentTitle).slice(0, 32) + ' · ' : '') + tag;
      return '<div class="done-row">' +
        '<span class="dot" style="background:' + it.color + '"></span>' +
        '<div class="done-main">' +
          '<div class="done-title">' + U.esc(it.title) + '</div>' +
          '<div class="done-meta">' + U.esc(sub) + ' · ' + U.esc(U.fmtDateDE(U.toISODate(new Date(it.completedAt)))) + '</div>' +
        '</div>' +
        '<button type="button" class="icon-btn icon-btn-xs" data-restore-done="' + it.kind + ':' + it.id + '" aria-label="Wiederherstellen" title="Wiederherstellen">' + Art.icon('restore') + '</button>' +
      '</div>';
    }).join('');
    return '<section class="sec">' +
      '<div class="sec-head"><h2 class="sec-title">Erledigt <span class="sec-cnt">' + items.length + '</span></h2></div>' +
      '<div class="card done-card">' + rows + '</div>' +
    '</section>';
  }

  /* ================= HUB Hauptansicht ================= */
  function render() {
    if (!rootEl) return;
    rootEl.innerHTML =
      '<div class="page-scroll">' +
        '<header class="page-head">' +
          '<h1 class="page-title">Hub</h1>' +
          '<div class="page-head-actions">' +
            '<button type="button" class="btn btn-small btn-primary" id="btn-reflect">' + Art.icon('reflect') + ' Reflexion</button>' +
            '<button type="button" class="icon-btn icon-btn-sm" id="btn-settings" aria-label="Einstellungen" title="Einstellungen">' + Art.icon('gear') + '</button>' +
          '</div>' +
        '</header>' +
        '<div class="ornament-divider">' + Art.img('ornament', 'ornament-img', '') + '</div>' +

        '<section class="sec">' +
          renderBalance() +
        '</section>' +

        renderDoneSection() +
      '</div>';
  }

  /* ================= REFLEXION (Tages-Zeitleiste + Klick & Swipe Ja/Nein) ================= */
  function openReflection(initialDate) {
    let date = initialDate || U.todayISO();
    const api = UI.openSheet({
      title: 'Reflexion',
      className: 'sheet-full sheet-reflect'
    });

    function draw() {
      Store.ensureFixedInstances([date]);
      const blocks = Store.blocksOn(date).filter((b) => b.status !== 'skipped');
      const done = blocks.filter((b) => b.status === 'done').length;
      const missed = blocks.filter((b) => b.status === 'missed').length;
      const total = blocks.length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      const today = U.todayISO();

      api.setSubtitle(U.fmtDateLong(date));

      let listHTML;
      if (!blocks.length) {
        listHTML = '<div class="card empty-card">' + Art.img('empty', 'empty-art', '') + '<p class="empty-title">Keine Blöcke an diesem Tag</p></div>';
      } else {
        listHTML = '<div class="ref-list">' + blocks.map((b) => {
          const c = Store.blockColor(b);
          const time = U.fmtTime(b.startMinutes) + '–' + U.fmtTime(b.startMinutes + b.durationMinutes);
          const isDone = b.status === 'done';
          const isMissed = b.status === 'missed';
          return '<div class="ref-wrap" data-ref-id="' + b.id + '">' +
            '<div class="ref-bg ref-bg-yes">' + Art.icon('check') + '<span>Geschafft</span></div>' +
            '<div class="ref-bg ref-bg-no"><span>Offen</span>' + Art.icon('xMark') + '</div>' +
            '<div class="ref-item' + (isDone ? ' is-yes' : '') + (isMissed ? ' is-no' : '') + '" style="--c:' + c.bg + '">' +
              '<span class="ref-bar"></span>' +
              '<div class="ref-time">' + U.fmtTime(b.startMinutes) + '<small>' + U.fmtTime(b.startMinutes + b.durationMinutes) + '</small></div>' +
              '<div class="ref-main">' +
                '<div class="ref-title">' + U.esc(b.title) + '</div>' +
                '<div class="ref-meta">' + U.esc(Store.goalTitle(b.goalId)) + ' · ' + U.fmtDurShort(b.durationMinutes) + '</div>' +
              '</div>' +
              '<div class="ref-btns">' +
                '<button type="button" class="ref-btn ref-no' + (isMissed ? ' on' : '') + '" data-ref-act="missed" data-id="' + b.id + '" aria-label="Nicht geschafft">' + Art.icon('xMark') + '</button>' +
                '<button type="button" class="ref-btn ref-yes' + (isDone ? ' on' : '') + '" data-ref-act="done" data-id="' + b.id + '" aria-label="Geschafft">' + Art.icon('check') + '</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';
      }

      api.body.innerHTML =
        '<div class="ref-nav">' +
          '<button type="button" class="icon-btn icon-btn-sm" data-rd="-1" aria-label="Vorheriger Tag">' + Art.icon('chevL') + '</button>' +
          '<div class="ref-nav-mid"><strong>' + U.fmtDateMedium(date) + '</strong><span>' + done + ' / ' + total + ' geschafft' + (missed ? ' · ' + missed + '× nein' : '') + '</span></div>' +
          '<button type="button" class="icon-btn icon-btn-sm" data-rd="1" aria-label="Nächster Tag">' + Art.icon('chevR') + '</button>' +
          (date !== today ? '<button type="button" class="btn btn-small btn-ghost" data-rd="0">Heute</button>' : '') +
        '</div>' +
        '<div class="ref-prog"><span style="width:' + pct + '%"></span></div>' +
        listHTML;
    }

    draw();

    // Klick-Buttons (X / Haken + Datum)
    api.body.addEventListener('click', (e) => {
      const rd = e.target.closest('[data-rd]');
      if (rd) {
        const v = Number(rd.dataset.rd);
        date = v === 0 ? U.todayISO() : U.addDays(date, v);
        draw();
        return;
      }
      const act = e.target.closest('[data-ref-act]');
      if (act) {
        const id = act.dataset.id;
        const target = act.dataset.refAct;
        const b = Store.getBlock(id);
        if (!b) return;
        const next = b.status === target ? 'planned' : target;
        Store.setBlockStatus(id, next);
        draw();
      }
    });

    // Swipe-Geste pro Aufgaben-Karte (rechts = Ja / done, links = Nein / missed)
    let sw = null;
    api.body.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('button')) return;
      const item = e.target.closest('.ref-item');
      if (!item) return;
      const wrap = item.closest('.ref-wrap');
      sw = {
        id: e.pointerId,
        blockId: wrap.dataset.refId,
        item: item,
        wrap: wrap,
        x0: e.clientX, y0: e.clientY,
        dx: 0, locked: false
      };
      try { item.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    });
    api.body.addEventListener('pointermove', (e) => {
      if (!sw || e.pointerId !== sw.id) return;
      const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (!sw.locked) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { sw = null; return; }
        if (Math.abs(dx) > 10) {
          sw.locked = true;
          sw.item.style.transition = 'none';
        } else return;
      }
      sw.dx = U.clamp(dx, -110, 110);
      sw.item.style.transform = 'translateX(' + sw.dx + 'px)';
      sw.wrap.classList.toggle('sw-yes', sw.dx > 20);
      sw.wrap.classList.toggle('sw-no', sw.dx < -20);
    });
    const finishSwipe = (e) => {
      if (!sw || e.pointerId !== sw.id) return;
      const cur = sw;
      sw = null;
      cur.item.style.transition = 'transform 0.18s ease';
      cur.item.style.transform = '';
      cur.wrap.classList.remove('sw-yes', 'sw-no');
      if (cur.locked && Math.abs(cur.dx) >= 58) {
        const nextStatus = cur.dx > 0 ? 'done' : 'missed';
        Store.setBlockStatus(cur.blockId, nextStatus);
        try { if (navigator.vibrate) navigator.vibrate(10); } catch (err) { /* */ }
        draw();
      }
    };
    api.body.addEventListener('pointerup', finishSwipe);
    api.body.addEventListener('pointercancel', finishSwipe);
  }

  /* ================= EINSTELLUNGEN (separat über ⚙) ================= */
  function openBackupHelp() {
    UI.openSheet({
      title: 'Lokaler Speicher & Backup',
      className: 'sheet-dialog',
      layerClass: 'layer-top',
      body:
        '<p class="dialog-msg">Alle Daten bleiben ausschließlich lokal auf diesem Gerät (IndexedDB). Über den Export kannst du jederzeit eine JSON-Sicherung in Apple „Dateien“ oder iCloud Drive ablegen und später wiederherstellen.</p>' +
        '<div class="dialog-actions"><button type="button" class="btn btn-primary btn-block" data-close="1">OK</button></div>',
      onMount(api) { api.body.querySelector('[data-close]').addEventListener('click', () => api.close()); }
    });
  }

  function openSettings() {
    const api = UI.openSheet({
      title: 'Einstellungen',
      className: 'sheet-full sheet-settings'
    });

    function draw() {
      const s = Store.settings;
      const canShare = !!(navigator.share && typeof File === 'function');
      api.body.innerHTML =
        '<section class="sec">' +
          '<div class="sec-head"><h2 class="sec-title">Backup</h2>' +
            '<button type="button" class="icon-btn icon-btn-xs" id="btn-backup-help" aria-label="Info">' + Art.icon('help') + '</button>' +
          '</div>' +
          '<div class="card">' +
            '<p class="meta-line">Letztes Backup: <b>' + U.esc(formatShortDateTime(s.lastBackupAt)) + '</b></p>' +
            '<div class="btn-row">' +
              '<button type="button" class="btn btn-primary" id="btn-export">' + Art.icon(canShare ? 'share' : 'download') + ' Export</button>' +
              '<button type="button" class="btn btn-ghost" id="btn-import">' + Art.icon('upload') + ' Import</button>' +
              '<input type="file" id="import-file" accept=".json,application/json" hidden>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="sec">' +
          '<h2 class="sec-title">Zeitleiste</h2>' +
          '<div class="card">' +
            '<div class="field-row">' +
              '<label class="field"><span class="label">Beginn</span>' +
                '<select class="input" id="set-start">' + hourOptions(s.dayStartHour, 0, 14) + '</select></label>' +
              '<label class="field"><span class="label">Ende</span>' +
                '<select class="input" id="set-end">' + hourOptions(s.dayEndHour, 15, 24) + '</select></label>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="sec">' +
          '<h2 class="sec-title">Daten</h2>' +
          '<div class="card">' +
            '<p class="meta-line">' + U.esc(storageLabel()) + ' · ' + Store.S.goals.size + ' Ziele · ' + Store.S.templates.size + ' Aufgaben · ' + Store.S.blocks.size + ' Blöcke</p>' +
            '<div class="stack-actions">' +
              '<button type="button" class="btn btn-danger btn-block" id="btn-reset-empty">' + Art.icon('trash') + ' Daten leeren / Neu starten</button>' +
              '<button type="button" class="btn btn-ghost btn-block" id="btn-reset-demo">' + Art.icon('restore') + ' Beispiel-Daten laden</button>' +
            '</div>' +
          '</div>' +
        '</section>';
    }

    draw();

    api.body.addEventListener('click', async (e) => {
      if (e.target.closest('#btn-backup-help')) { openBackupHelp(); return; }
      if (e.target.closest('#btn-export')) { await exportBackup(); draw(); return; }
      if (e.target.closest('#btn-import')) {
        const inp = api.body.querySelector('#import-file');
        if (inp) { inp.value = ''; inp.click(); }
        return;
      }
      if (e.target.closest('#btn-reset-empty')) {
        const ok = await UI.confirm({
          title: 'Alles löschen?',
          message: 'Alle Ziele, Aufgaben, Blöcke und Harada-Boards werden gelöscht.',
          confirmText: 'Leeren',
          danger: true
        });
        if (!ok) return;
        try {
          await Store.resetAll(false);
          UI.toast('Geleert');
          draw();
        } catch (err) { UI.handleError(err); }
        return;
      }
      if (e.target.closest('#btn-reset-demo')) {
        const ok = await UI.confirm({
          title: 'Beispiel-Daten laden?',
          message: 'Aktuelle Daten werden durch Beispiel-Daten ersetzt.',
          confirmText: 'Laden',
          danger: true
        });
        if (!ok) return;
        try {
          await Store.resetAll(true);
          UI.toast('Beispiel-Daten geladen');
          draw();
        } catch (err) { UI.handleError(err); }
      }
    });

    api.body.addEventListener('change', (e) => {
      if (e.target.id === 'import-file' && e.target.files && e.target.files[0]) {
        handleImportFile(e.target.files[0], draw);
      } else if (e.target.id === 'set-start' || e.target.id === 'set-end') {
        const st = Number(api.body.querySelector('#set-start').value);
        const en = Number(api.body.querySelector('#set-end').value);
        if (en <= st) {
          UI.toast('Ende muss nach Beginn liegen.', { kind: 'warn' });
          draw();
          return;
        }
        Store.updateSettings({ dayStartHour: st, dayEndHour: en });
        UI.toast(U.pad2(st) + ':00 – ' + U.pad2(en) + ':00');
      }
    });
  }

  /* ---------- Export / Import ---------- */
  async function exportBackup() {
    const payload = Store.exportData();
    const json = JSON.stringify(payload, null, 2);
    const filename = 'werkstatt-planer-backup-' + U.todayISO() + '.json';
    const blob = new Blob([json], { type: 'application/json' });

    if (navigator.share && typeof File === 'function') {
      try {
        const file = new File([blob], filename, { type: 'application/json' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Werkstatt-Planer Backup' });
          Store.updateSettings({ lastBackupAt: payload.exportedAt });
          UI.toast('Backup geteilt');
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    Store.updateSettings({ lastBackupAt: payload.exportedAt });
    UI.toast('Backup exportiert');
  }

  function handleImportFile(file, onDone) {
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => UI.toast('Datei nicht lesbar', { kind: 'warn' });
    reader.onload = async () => {
      let parsed;
      try { parsed = JSON.parse(String(reader.result || '')); }
      catch (e) { UI.toast('Ungültiges JSON', { kind: 'warn' }); return; }
      const res = Store.validateBackup(parsed);
      if (!res.ok) {
        UI.openSheet({
          title: 'Backup ungültig', className: 'sheet-dialog', layerClass: 'layer-top',
          body: '<ul class="err-list">' + res.errors.map((e) => '<li>' + U.esc(e) + '</li>').join('') + '</ul>' +
            '<button type="button" class="btn btn-primary btn-block" data-close="1">OK</button>',
          onMount(api) { api.body.querySelector('[data-close]').addEventListener('click', () => api.close()); }
        });
        return;
      }
      const sum = res.summary;
      const ok = await UI.confirm({
        title: 'Backup wiederherstellen?',
        message: '<b>' + sum.goals + '</b> Ziele · <b>' + sum.taskTemplates + '</b> Aufgaben · <b>' + sum.timeBlocks + '</b> Blöcke · <b>' + sum.blockedTimes + '</b> Sperrblöcke',
        confirmText: 'Wiederherstellen',
        danger: true
      });
      if (!ok) return;
      try {
        await Store.importBackup(res);
        UI.toast('Wiederhergestellt');
        if (onDone) onDone();
      } catch (err) { UI.handleError(err); }
    };
    reader.readAsText(file);
  }

  /* ---------- Hub Events ---------- */
  function bind() {
    rootEl.addEventListener('click', (e) => {
      const w = e.target.closest('[data-w]');
      if (w) {
        const d = Number(w.dataset.w);
        weekStart = d === 0 ? U.weekStart(U.todayISO()) : U.addDays(weekStart, d);
        render();
        return;
      }
      if (e.target.closest('#btn-settings')) { openSettings(); return; }
      if (e.target.closest('#btn-reflect')) { openReflection(); return; }
      const rest = e.target.closest('[data-restore-done]');
      if (rest) {
        const parts = rest.dataset.restoreDone.split(':');
        if (parts[0] === 'goal') Store.setGoalCompleted(parts[1], false);
        else Store.setTemplateCompleted(parts[1], false);
        UI.toast('Wiederhergestellt');
      }
    });
  }

  WP.StatsView = {
    init() {
      rootEl = document.getElementById('view-stats');
      bind();
    },
    render: render,
    openSettings: openSettings,
    openReflection: openReflection
  };
})(window.WP = window.WP || {});
