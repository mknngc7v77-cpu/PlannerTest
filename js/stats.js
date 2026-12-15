/* Werkstatt-Planer – Ansicht „Bilanz, Backup & Einstellungen“ */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art, DB = WP.DB;

  let rootEl = null;
  let weekStart = U.weekStart(U.todayISO());

  function hourOptions(selected, from, to) {
    let html = '';
    for (let h = from; h <= to; h++) {
      html += '<option value="' + h + '"' + (h === selected ? ' selected' : '') + '>' + U.pad2(h) + ':00 Uhr</option>';
    }
    return html;
  }

  function renderBalance() {
    const end = U.addDays(weekStart, 6);
    const curWs = U.weekStart(U.todayISO());
    const stats = Store.weekStats(weekStart);
    const totalAll = stats.totalDone + stats.totalPlanned;
    const kw = U.isoWeekNumber(weekStart);

    // Visueller Farbbalken: erledigt (kräftig) + geplant (schraffiert/heller)
    let barHTML = '';
    if (stats.totalDone > 0) {
      barHTML = '<div class="bal-bar" role="img" aria-label="Farbbalance erledigter Stunden">' +
        stats.rows.filter((r) => r.done > 0).map((r) => {
          const pct = (r.done / stats.totalDone) * 100;
          return '<span class="bal-seg" style="width:' + pct.toFixed(2) + '%;background:' + r.color + '" title="' + U.esc(r.title) + ': ' + U.fmtHours(r.done) + '"></span>';
        }).join('') +
      '</div>';
    } else if (totalAll > 0) {
      barHTML = '<div class="bal-bar is-planned" role="img" aria-label="Farbbalance geplanter Stunden">' +
        stats.rows.filter((r) => r.planned > 0).map((r) => {
          const pct = (r.planned / totalAll) * 100;
          return '<span class="bal-seg" style="width:' + pct.toFixed(2) + '%;background:' + r.color + '" title="' + U.esc(r.title) + ': ' + U.fmtHours(r.planned) + ' geplant"></span>';
        }).join('') +
      '</div><p class="hint center">Noch nichts abgestempelt – Balken zeigt die geplante Verteilung.</p>';
    } else {
      barHTML = '<div class="bal-bar is-empty"><span>In dieser Woche sind noch keine Blöcke eingetragen.</span></div>';
    }

    let rowsHTML = '';
    if (stats.rows.length) {
      rowsHTML = '<div class="bal-list">' + stats.rows.map((r) => {
        const share = stats.totalDone > 0 ? Math.round((r.done / stats.totalDone) * 100) : 0;
        const childrenHTML = r.children.length
          ? '<div class="bal-children">' + r.children.map((c) =>
              '<div class="bal-child"><span class="dot" style="background:' + c.color + '"></span>' +
              '<span class="bal-child-title">' + U.esc(c.title) + '</span>' +
              '<span class="bal-nums"><b>' + U.fmtHours(c.done) + '</b>' + (c.planned ? ' <small>+' + U.fmtHours(c.planned) + ' gepl.</small>' : '') + '</span></div>'
            ).join('') + '</div>'
          : '';
        return '<div class="bal-row">' +
          '<div class="bal-row-main">' +
            '<span class="bal-swatch" style="background:' + r.color + '"></span>' +
            '<div class="bal-info"><div class="bal-name">' + U.esc(r.title) + (r.archived ? ' <em>(archiviert)</em>' : '') + '</div>' +
            '<div class="bal-sub">' +
              '<b>' + U.fmtHours(r.done) + '</b> erledigt' +
              (stats.totalDone > 0 && r.done > 0 ? ' (' + share + ' %)' : '') +
              (r.planned > 0 ? ' · ' + U.fmtHours(r.planned) + ' geplant' : '') +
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
        '<button type="button" class="btn btn-small btn-ghost" data-w="0"' + (weekStart === curWs ? ' disabled' : '') + '>Diese Woche</button>' +
      '</div>' +
      '<div class="kpi-row">' +
        '<div class="kpi"><span class="kpi-val">' + U.fmtHours(stats.totalDone) + '</span><span class="kpi-lbl">Erledigt</span></div>' +
        '<div class="kpi"><span class="kpi-val">' + U.fmtHours(stats.totalPlanned) + '</span><span class="kpi-lbl">Noch geplant</span></div>' +
        '<div class="kpi"><span class="kpi-val">' + U.fmtHours(totalAll) + '</span><span class="kpi-lbl">Gesamt</span></div>' +
      '</div>' +
      barHTML +
      rowsHTML +
    '</section>';
  }

  function storageLabel() {
    if (DB.mode === 'indexeddb') return 'IndexedDB (lokal auf diesem Gerät)';
    if (DB.mode === 'localstorage') return 'Lokaler Browser-Speicher (Ausweichmodus)';
    return 'Nur Arbeitsspeicher – Daten gehen beim Schließen verloren!';
  }

  function formatBackupDate(iso) {
    if (!iso) return 'Noch keine Sicherung erstellt';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'Unbekannt';
    return U.fmtDateDE(U.toISODate(d)) + ', ' + U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes()) + ' Uhr';
  }

  function render() {
    if (!rootEl) return;
    const s = Store.settings;
    const canShare = !!(navigator.share && typeof File === 'function');

    rootEl.innerHTML =
      '<div class="page-scroll">' +
        '<header class="page-head">' +
          '<div><h1 class="page-title">Bilanz &amp; Werkstatt</h1><p class="page-sub">Wochen-Farbbalance, lokale Sicherung &amp; Einstellungen</p></div>' +
        '</header>' +
        '<div class="ornament-divider">' + Art.img('ornament', 'ornament-img', '') + '</div>' +

        '<section class="sec">' +
          '<h2 class="sec-title">Wochen-Farbbalance</h2>' +
          renderBalance() +
        '</section>' +

        '<section class="sec">' +
          '<h2 class="sec-title">1-Klick-JSON-Backup</h2>' +
          '<div class="card">' +
            '<p class="card-text">Alle Daten bleiben ausschließlich lokal auf deinem Gerät. Sichere deinen Stand regelmäßig als JSON-Datei (z. B. in Apple „Dateien“ oder iCloud Drive).</p>' +
            '<p class="meta-line">Letzte Sicherung: <b>' + U.esc(formatBackupDate(s.lastBackupAt)) + '</b></p>' +
            '<div class="btn-row">' +
              '<button type="button" class="btn btn-primary" id="btn-export">' + Art.icon(canShare ? 'share' : 'download') + ' Backup exportieren</button>' +
              '<button type="button" class="btn btn-ghost" id="btn-import">' + Art.icon('upload') + ' Backup importieren</button>' +
              '<input type="file" id="import-file" accept=".json,application/json" hidden>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="sec">' +
          '<h2 class="sec-title">Zeitleiste &amp; Ansicht</h2>' +
          '<div class="card">' +
            '<div class="field-row">' +
              '<label class="field"><span class="label">Tagesbeginn</span>' +
                '<select class="input" id="set-start">' + hourOptions(s.dayStartHour, 0, 14) + '</select></label>' +
              '<label class="field"><span class="label">Tagesende</span>' +
                '<select class="input" id="set-end">' + hourOptions(s.dayEndHour, 15, 24) + '</select></label>' +
            '</div>' +
            '<p class="hint">Blöcke außerhalb dieses Fensters erweitern die Zeitleiste automatisch.</p>' +
          '</div>' +
        '</section>' +

        '<section class="sec">' +
          '<h2 class="sec-title">Daten &amp; Neustart</h2>' +
          '<div class="card">' +
            '<p class="meta-line">Speicherort: <b>' + U.esc(storageLabel()) + '</b></p>' +
            '<p class="meta-line">Bestand: ' + Store.S.goals.size + ' Ziele · ' + Store.S.templates.size + ' Aufgaben · ' + Store.S.blocks.size + ' Blöcke · ' + Store.S.blocked.size + ' Sperrblöcke</p>' +
            '<div class="stack-actions">' +
              '<button type="button" class="btn btn-danger btn-block" id="btn-reset-empty">' + Art.icon('trash') + ' Demo-Daten leeren / Komplett neu starten</button>' +
              '<button type="button" class="btn btn-ghost btn-block" id="btn-reset-demo">' + Art.icon('restore') + ' Beispiel-Daten wiederherstellen</button>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';
  }

  /* ---------- Export ---------- */
  async function exportBackup() {
    const payload = Store.exportData();
    const json = JSON.stringify(payload, null, 2);
    const filename = 'werkstatt-planer-backup-' + U.todayISO() + '.json';
    const blob = new Blob([json], { type: 'application/json' });

    // Versuche natives iOS/Web Share-Menü mit File-Objekt
    if (navigator.share && typeof File === 'function') {
      try {
        const file = new File([blob], filename, { type: 'application/json' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'Werkstatt-Planer Backup',
            text: 'Lokale Sicherung vom ' + U.fmtDateDE(U.todayISO())
          });
          Store.updateSettings({ lastBackupAt: payload.exportedAt });
          UI.toast('Backup geteilt / gesichert');
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return; // Nutzer hat Teilen abgebrochen
        console.warn('[Backup] navigator.share fehlgeschlagen, nutze Download:', err);
      }
    }

    // Klassischer Datei-Download
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    Store.updateSettings({ lastBackupAt: payload.exportedAt });
    UI.toast('Datei „' + filename + '“ heruntergeladen');
  }

  /* ---------- Import ---------- */
  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => UI.toast('Datei konnte nicht gelesen werden.', { kind: 'warn' });
    reader.onload = async () => {
      let parsed;
      try {
        parsed = JSON.parse(String(reader.result || ''));
      } catch (e) {
        UI.toast('Ungültige JSON-Datei: ' + e.message, { kind: 'warn', duration: 5000 });
        return;
      }
      const res = Store.validateBackup(parsed);
      if (!res.ok) {
        UI.openSheet({
          title: 'Backup ungültig',
          className: 'sheet-dialog',
          body: '<p class="dialog-msg">Die Datei konnte nicht importiert werden:</p>' +
            '<ul class="err-list">' + res.errors.map((e) => '<li>' + U.esc(e) + '</li>').join('') + '</ul>' +
            '<div class="dialog-actions"><button type="button" class="btn btn-primary btn-block" data-close="1">Verstanden</button></div>',
          onMount(api) { api.body.querySelector('[data-close]').addEventListener('click', () => api.close()); }
        });
        return;
      }

      const sum = res.summary;
      const warnHTML = res.warnings.length
        ? '<div class="note-warn"><b>Hinweise:</b><ul>' + res.warnings.slice(0, 5).map((w) => '<li>' + U.esc(w) + '</li>').join('') + '</ul></div>'
        : '';
      const ok = await UI.confirm({
        title: 'Backup wiederherstellen?',
        message: 'Bestehende lokale Daten werden vollständig durch diese Sicherung' +
          (res.exportedAt ? ' (vom ' + U.esc(formatBackupDate(res.exportedAt)) + ')' : '') + ' ersetzt:<br><br>' +
          '<b>' + sum.goals + '</b> Ziele · <b>' + sum.taskTemplates + '</b> Aufgaben · <b>' + sum.timeBlocks + '</b> Blöcke · <b>' + sum.blockedTimes + '</b> Sperrblöcke' + warnHTML,
        confirmText: 'Jetzt wiederherstellen',
        danger: true
      });
      if (!ok) return;
      try {
        await Store.importBackup(res);
        UI.toast('Backup erfolgreich wiederhergestellt');
      } catch (err) {
        UI.handleError(err);
      }
    };
    reader.readAsText(file);
  }

  /* ---------- Events ---------- */
  function bind() {
    rootEl.addEventListener('click', async (e) => {
      const w = e.target.closest('[data-w]');
      if (w) {
        const d = Number(w.dataset.w);
        weekStart = d === 0 ? U.weekStart(U.todayISO()) : U.addDays(weekStart, d);
        render();
        return;
      }
      if (e.target.closest('#btn-export')) { exportBackup(); return; }
      if (e.target.closest('#btn-import')) {
        const inp = rootEl.querySelector('#import-file');
        if (inp) { inp.value = ''; inp.click(); }
        return;
      }
      if (e.target.closest('#btn-reset-empty')) {
        const ok = await UI.confirm({
          title: 'Alle Daten löschen & neu starten?',
          message: 'Alle Ziele, Aufgaben, geplanten Blöcke und Sperrblöcke werden unwiderruflich gelöscht. Tipp: Erstelle vorher ein JSON-Backup.',
          confirmText: 'Ja, komplett leeren',
          danger: true
        });
        if (!ok) return;
        try {
          await Store.resetAll(false);
          UI.toast('Werkstatt geleert – bereit für deine eigenen Ziele');
        } catch (err) { UI.handleError(err); }
        return;
      }
      if (e.target.closest('#btn-reset-demo')) {
        const ok = await UI.confirm({
          title: 'Beispiel-Daten wiederherstellen?',
          message: 'Deine aktuellen Daten werden durch das ursprüngliche Demo-Set ersetzt.',
          confirmText: 'Demo-Daten laden',
          danger: true
        });
        if (!ok) return;
        try {
          await Store.resetAll(true);
          UI.toast('Beispiel-Daten geladen');
        } catch (err) { UI.handleError(err); }
      }
    });

    rootEl.addEventListener('change', (e) => {
      if (e.target.id === 'import-file' && e.target.files && e.target.files[0]) {
        handleImportFile(e.target.files[0]);
      } else if (e.target.id === 'set-start' || e.target.id === 'set-end') {
        const st = Number(rootEl.querySelector('#set-start').value);
        const en = Number(rootEl.querySelector('#set-end').value);
        if (en <= st) {
          UI.toast('Das Tagesende muss nach dem Tagesbeginn liegen.', { kind: 'warn' });
          render();
          return;
        }
        Store.updateSettings({ dayStartHour: st, dayEndHour: en });
        UI.toast('Zeitleiste aktualisiert: ' + U.pad2(st) + ':00 – ' + U.pad2(en) + ':00');
      }
    });
  }

  WP.StatsView = {
    init() {
      rootEl = document.getElementById('view-stats');
      bind();
    },
    render: render
  };
})(window.WP = window.WP || {});
