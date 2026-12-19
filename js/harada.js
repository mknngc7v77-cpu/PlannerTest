/* Werkstatt-Planer – Harada-Methode Studio (Open Window 64 & Ziel-Kompass) */
(function (WP) {
  'use strict';

  const U = WP.U, UI = WP.UI, Store = WP.Store, Art = WP.Art;

  // Mapping der 8 umgebenden Zellen (0..7) auf ihre Positionen im 3x3 Block (row, col)
  // Reihenfolge im Uhrzeigersinn ab oben-links (übersichtlich & intuitiv)
  const RING_POS = [
    [0, 0], [0, 1], [0, 2],
    [1, 0],         [1, 2],
    [2, 0], [2, 1], [2, 2]
  ];
  const CELL_TO_RING = {
    '0,0': 0, '0,1': 1, '0,2': 2,
    '1,0': 3,           '1,2': 4,
    '2,0': 5, '2,1': 6, '2,2': 7
  };

  function openHelp() {
    UI.openSheet({
      title: 'Harada-Methode',
      className: 'sheet-dialog',
      layerClass: 'layer-top',
      body:
        '<p class="dialog-msg"><strong>1. Kompass:</strong> Definiere ein klares Hauptziel, prüfe Nutzen aus 4 Perspektiven (Ich/Andere × Greifbar/Ungreifbar) und notiere Hindernisse samt Lösung.</p>' +
        '<p class="dialog-msg"><strong>2. Open Window 64 (9×9):</strong> Zerlege das Hauptziel in <strong>8 Säulen</strong> und jede Säule in <strong>8 konkrete Handlungen</strong> (= 64 Bausteine).</p>' +
        '<p class="dialog-msg"><strong>3. Übernehmen:</strong> Wandle fertige Säulen und Handlungen direkt in Ziele &amp; Aufgaben für deinen Planer um.</p>' +
        '<div class="dialog-actions"><button type="button" class="btn btn-primary btn-block" data-close="1">OK</button></div>',
      onMount(api) { api.body.querySelector('[data-close]').addEventListener('click', () => api.close()); }
    });
  }

  function openStudio() {
    let charts = Store.listHaradaCharts();
    if (!charts.length) {
      Store.saveHaradaChart(Store.normHarada({ mainGoal: '' }));
      charts = Store.listHaradaCharts();
    }
    let activeId = charts[0].id;
    let tab = 'grid';        // 'grid' | 'compass'
    let gridMode = 'focus';  // 'focus' | 'full'
    let focusBlock = -1;     // -1 = Zentrum (Hauptziel + 8 Säulen), 0..7 = Säulen-Block

    const api = UI.openSheet({
      title: 'Harada-Methode',
      className: 'sheet-full sheet-harada'
    });

    // „?“-Hilfe-Button in den Sheet-Header setzen
    const head = api.el.querySelector('.sheet-head');
    const helpBtn = U.html('<button type="button" class="icon-btn icon-btn-sm harada-help-btn" aria-label="Hilfe">' + Art.icon('help') + '</button>');
    helpBtn.addEventListener('click', openHelp);
    head.insertBefore(helpBtn, head.querySelector('.sheet-close'));

    const getChart = () => {
      let c = Store.getHaradaChart(activeId);
      if (!c) {
        charts = Store.listHaradaCharts();
        if (!charts.length) {
          c = Store.saveHaradaChart(Store.normHarada({ mainGoal: '' }));
        } else c = charts[0];
        activeId = c.id;
      }
      return c;
    };

    function countFilled(chart) {
      let pCount = 0, aCount = 0;
      chart.pillars.forEach((p) => {
        if (p.title) pCount++;
        p.actions.forEach((a) => { if (a.text) aCount++; });
      });
      return { pillars: pCount, actions: aCount };
    }

    function renderBoardBar(chart) {
      const list = Store.listHaradaCharts();
      const opts = list.map((c, i) =>
        '<option value="' + c.id + '"' + (c.id === chart.id ? ' selected' : '') + '>' +
        U.esc(c.mainGoal ? (c.mainGoal.length > 34 ? c.mainGoal.slice(0, 33) + '…' : c.mainGoal) : 'Board ' + (i + 1)) +
        '</option>').join('');
      return '<div class="h-bar">' +
        '<select class="input h-select" data-h-switch="1" aria-label="Board wählen">' + opts + '</select>' +
        '<button type="button" class="icon-btn icon-btn-sm" data-h-new="1" aria-label="Neues Board" title="Neues Board">' + Art.icon('plus') + '</button>' +
        (list.length > 1 ? '<button type="button" class="icon-btn icon-btn-sm" data-h-del="1" aria-label="Board löschen">' + Art.icon('trash') + '</button>' : '') +
      '</div>';
    }

    function renderMinimap(chart) {
      let cells = '';
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const isCenter = r === 1 && c === 1;
          const idx = isCenter ? -1 : CELL_TO_RING[r + ',' + c];
          const active = focusBlock === idx;
          let filled = 0;
          if (isCenter) {
            filled = chart.pillars.filter((p) => p.title).length;
          } else {
            filled = chart.pillars[idx].actions.filter((a) => a.text).length;
          }
          const lbl = isCenter ? 'Ziel' : (idx + 1);
          cells += '<button type="button" class="h-mini-cell' + (isCenter ? ' is-center' : '') + (active ? ' on' : '') + (filled > 0 ? ' has-data' : '') + '" data-focus="' + idx + '">' +
            '<span>' + lbl + '</span><small>' + filled + '/8</small></button>';
        }
      }
      return '<div class="h-minimap-wrap">' +
        '<div class="h-minimap" role="navigation" aria-label="Block-Auswahl">' + cells + '</div>' +
        '<div class="h-mini-info">' +
          '<div class="h-mini-title">' + (focusBlock < 0 ? 'Zentrum · 8 Säulen' : 'Säule ' + (focusBlock + 1) + ' · 8 Aktionen') + '</div>' +
          '<div class="h-mini-sub">' + (focusBlock < 0
            ? (chart.mainGoal ? U.esc(chart.mainGoal) : 'Hauptziel festlegen')
            : (chart.pillars[focusBlock].title ? U.esc(chart.pillars[focusBlock].title) : 'Säule benennen')) + '</div>' +
          (focusBlock >= 0 ? '<button type="button" class="btn-link" data-focus="-1">← Zurück zum Zentrum</button>' : '') +
        '</div>' +
      '</div>';
    }

    function renderFocusGrid(chart) {
      let cells = '';
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const isCenter = r === 1 && c === 1;
          if (focusBlock < 0) {
            if (isCenter) {
              cells += '<button type="button" class="h-cell is-goal" data-edit-main="1">' +
                '<span class="h-cell-tag">Ziel</span>' +
                '<span class="h-cell-txt">' + (chart.mainGoal ? U.esc(chart.mainGoal) : '<em>Hauptziel…</em>') + '</span>' +
              '</button>';
            } else {
              const pi = CELL_TO_RING[r + ',' + c];
              const p = chart.pillars[pi];
              const aCnt = p.actions.filter((a) => a.text).length;
              cells += '<div class="h-cell is-pillar' + (p.title ? ' filled' : '') + '">' +
                '<button type="button" class="h-cell-main" data-edit-pillar="' + pi + '">' +
                  '<span class="h-cell-tag">' + (pi + 1) + (p.linkedGoalId ? ' ✓' : '') + '</span>' +
                  '<span class="h-cell-txt">' + (p.title ? U.esc(p.title) : '<em>Säule ' + (pi + 1) + '</em>') + '</span>' +
                '</button>' +
                '<button type="button" class="h-cell-zoom" data-focus="' + pi + '" aria-label="Säule ' + (pi + 1) + ' öffnen">' + aCnt + '/8 ›</button>' +
              '</div>';
            }
          } else {
            const p = chart.pillars[focusBlock];
            if (isCenter) {
              cells += '<button type="button" class="h-cell is-pillar-center" data-edit-pillar="' + focusBlock + '">' +
                '<span class="h-cell-tag">Säule ' + (focusBlock + 1) + '</span>' +
                '<span class="h-cell-txt">' + (p.title ? U.esc(p.title) : '<em>Säule benennen…</em>') + '</span>' +
              '</button>';
            } else {
              const ai = CELL_TO_RING[r + ',' + c];
              const a = p.actions[ai];
              const imported = a.linkedTemplateId && Store.getTemplate(a.linkedTemplateId);
              cells += '<button type="button" class="h-cell is-action' + (a.text ? ' filled' : '') + (imported ? ' is-linked' : '') + '" data-edit-action="' + focusBlock + ':' + ai + '">' +
                '<span class="h-cell-tag">' + (a.type === 'routine' ? '↻' : '•') + (imported ? ' ✓' : '') + '</span>' +
                '<span class="h-cell-txt">' + (a.text ? U.esc(a.text) : '<em>Aktion ' + (ai + 1) + '</em>') + '</span>' +
              '</button>';
            }
          }
        }
      }
      return renderMinimap(chart) + '<div class="h-grid-3">' + cells + '</div>';
    }

    function renderFull9x9(chart) {
      let blocksHTML = '';
      for (let br = 0; br < 3; br++) {
        for (let bc = 0; bc < 3; bc++) {
          const isCenterBlock = br === 1 && bc === 1;
          const pi = isCenterBlock ? -1 : CELL_TO_RING[br + ',' + bc];
          let inner = '';
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
              const ic = r === 1 && c === 1;
              if (isCenterBlock) {
                if (ic) {
                  inner += '<div class="h9-cell is-goal">' + U.esc(chart.mainGoal || 'Ziel') + '</div>';
                } else {
                  const pIdx = CELL_TO_RING[r + ',' + c];
                  inner += '<div class="h9-cell is-pillar">' + U.esc(chart.pillars[pIdx].title || (pIdx + 1)) + '</div>';
                }
              } else {
                const p = chart.pillars[pi];
                if (ic) {
                  inner += '<div class="h9-cell is-pillar">' + U.esc(p.title || (pi + 1)) + '</div>';
                } else {
                  const aIdx = CELL_TO_RING[r + ',' + c];
                  const txt = p.actions[aIdx].text;
                  inner += '<div class="h9-cell is-action' + (txt ? ' filled' : '') + '">' + U.esc(txt) + '</div>';
                }
              }
            }
          }
          blocksHTML += '<button type="button" class="h9-block' + (isCenterBlock ? ' is-center' : '') + '" data-zoom-block="' + pi + '">' + inner + '</button>';
        }
      }
      return '<div class="h9-wrap"><div class="h9-grid">' + blocksHTML + '</div></div>';
    }

    function renderCompass(chart) {
      const p = chart.perspectives;
      const obs = chart.obstacles || [];
      return '<div class="h-compass">' +
        '<label class="field"><span class="label">Hauptziel</span>' +
          '<textarea class="input input-serif" rows="2" data-c="mainGoal" placeholder="Langfristiges Ziel…">' + U.esc(chart.mainGoal) + '</textarea></label>' +
        '<div class="field-row">' +
          '<label class="field"><span class="label">Zieldatum</span><input class="input" type="date" data-c="targetDate" value="' + (chart.targetDate || '') + '"></label>' +
          '<div class="field"><span class="label">Farbe</span><div class="swatches swatches-tight">' +
            Store.PALETTE_ORDER.slice(0, 6).map((k) => {
              const pal = Store.PALETTE[k];
              return '<button type="button" class="swatch swatch-xs' + (k === chart.colorKey ? ' on' : '') + '" data-hcolor="' + k + '" style="--c:' + pal.base + ';--l:' + pal.light + '"><span></span></button>';
            }).join('') +
          '</div></div>' +
        '</div>' +
        '<div class="h-sec-title">4 Perspektiven</div>' +
        '<div class="h-matrix">' +
          '<label class="h-quad"><span>Ich · Greifbar</span><textarea class="input" rows="2" data-p="selfTangible" placeholder="Messbarer Erfolg…">' + U.esc(p.selfTangible) + '</textarea></label>' +
          '<label class="h-quad"><span>Ich · Ungreifbar</span><textarea class="input" rows="2" data-p="selfIntangible" placeholder="Gefühl, Haltung…">' + U.esc(p.selfIntangible) + '</textarea></label>' +
          '<label class="h-quad"><span>Andere · Greifbar</span><textarea class="input" rows="2" data-p="othersTangible" placeholder="Nutzen für andere…">' + U.esc(p.othersTangible) + '</textarea></label>' +
          '<label class="h-quad"><span>Andere · Ungreifbar</span><textarea class="input" rows="2" data-p="othersIntangible" placeholder="Wirkung, Vorbild…">' + U.esc(p.othersIntangible) + '</textarea></label>' +
        '</div>' +
        '<div class="h-sec-head"><span class="h-sec-title">Hindernisse &amp; Lösungen</span>' +
          '<button type="button" class="icon-btn icon-btn-xs" data-add-obs="1" aria-label="Hinzufügen">' + Art.icon('plus') + '</button></div>' +
        '<div class="h-obs-list">' +
          (obs.length ? obs.map((o, i) =>
            '<div class="h-obs-row">' +
              '<input class="input" type="text" data-obs-p="' + i + '" placeholder="Hindernis…" value="' + U.esc(o.problem) + '">' +
              '<input class="input" type="text" data-obs-s="' + i + '" placeholder="Lösung…" value="' + U.esc(o.solution) + '">' +
              '<button type="button" class="icon-btn icon-btn-xs" data-del-obs="' + i + '" aria-label="Entfernen">' + Art.icon('close') + '</button>' +
            '</div>').join('') : '<p class="empty-inline">Noch keine Einträge</p>') +
        '</div>' +
      '</div>';
    }

    function draw() {
      const chart = getChart();
      const cnt = countFilled(chart);
      api.setSubtitle(cnt.pillars + '/8 Säulen · ' + cnt.actions + '/64 Aktionen');
      api.body.innerHTML =
        renderBoardBar(chart) +
        '<div class="h-top-controls">' +
          UI.segmented('htab', [{ value: 'grid', label: 'Mandala 64' }, { value: 'compass', label: 'Kompass' }], tab, 'seg-small') +
          (tab === 'grid'
            ? UI.segmented('hmode', [{ value: 'focus', label: '3×3' }, { value: 'full', label: '9×9' }], gridMode, 'seg-small h-mode-seg')
            : '') +
        '</div>' +
        '<div class="h-stage">' +
          (tab === 'grid'
            ? (gridMode === 'focus' ? renderFocusGrid(chart) : renderFull9x9(chart))
            : renderCompass(chart)) +
        '</div>' +
        '<div class="h-foot">' +
          '<button type="button" class="btn btn-primary btn-block" data-h-promote="1"' + (!chart.mainGoal ? ' disabled' : '') + '>' + Art.icon('plus') + ' In Ziele &amp; Aufgaben übernehmen</button>' +
        '</div>';

      UI.bindSegmented(api.body, 'htab', (v) => { tab = v; draw(); });
      if (tab === 'grid') UI.bindSegmented(api.body, 'hmode', (v) => { gridMode = v; draw(); });
    }

    function openCellEditor(opts) {
      const chart = getChart();
      const isAction = opts.kind === 'action';
      const curText = opts.kind === 'main' ? chart.mainGoal
        : opts.kind === 'pillar' ? chart.pillars[opts.pi].title
        : chart.pillars[opts.pi].actions[opts.ai].text;
      const curType = isAction ? chart.pillars[opts.pi].actions[opts.ai].type : 'single';

      UI.openSheet({
        title: opts.title,
        className: 'sheet-dialog',
        layerClass: 'layer-top',
        body:
          '<form class="form" novalidate>' +
            '<textarea class="input" name="txt" rows="3" maxlength="300" placeholder="' + U.esc(opts.placeholder || '') + '">' + U.esc(curText) + '</textarea>' +
            (isAction ? UI.segmented('atype', [{ value: 'single', label: 'Einzeln' }, { value: 'routine', label: 'Routine (×/Woche)' }], curType, 'seg-small') : '') +
            '<button type="submit" class="btn btn-primary btn-block">Speichern</button>' +
          '</form>',
        onMount(sub) {
          if (isAction) UI.bindSegmented(sub.body, 'atype', () => {});
          const ta = sub.body.querySelector('textarea');
          setTimeout(() => { try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {} }, 40);
          sub.body.querySelector('form').addEventListener('submit', (e) => {
            e.preventDefault();
            const val = ta.value.trim();
            if (opts.kind === 'main') chart.mainGoal = val;
            else if (opts.kind === 'pillar') chart.pillars[opts.pi].title = val;
            else {
              chart.pillars[opts.pi].actions[opts.ai].text = val;
              chart.pillars[opts.pi].actions[opts.ai].type = UI.segValue(sub.body, 'atype') || 'single';
            }
            Store.saveHaradaChart(chart);
            sub.close();
            draw();
          });
        }
      });
    }

    function openPromoteSheet() {
      const chart = getChart();
      let rows = '<div class="h-prom-goal"><span class="dot" style="background:' + Store.colorFromKey(chart.colorKey, 1).bg + '"></span><strong>' + U.esc(chart.mainGoal) + '</strong>' +
        (chart.linkedGoalId && Store.getGoal(chart.linkedGoalId) ? ' <em>(verknüpft)</em>' : ' <em>(neu)</em>') + '</div>';
      let anyItems = false;
      chart.pillars.forEach((p, pi) => {
        const filledActions = p.actions.map((a, ai) => ({ a: a, ai: ai })).filter((x) => x.a.text);
        if (!p.title && !filledActions.length) return;
        anyItems = true;
        const pLinked = p.linkedGoalId && Store.getGoal(p.linkedGoalId);
        rows += '<div class="h-prom-group">';
        if (p.title) {
          rows += '<label class="h-prom-row is-p"><input type="checkbox" data-prom-p="' + pi + '"' + (pLinked ? ' checked disabled' : ' checked') + '><span>' + U.esc(p.title) + (pLinked ? ' ✓' : '') + '</span></label>';
        }
        filledActions.forEach((x) => {
          const aLinked = x.a.linkedTemplateId && Store.getTemplate(x.a.linkedTemplateId);
          rows += '<label class="h-prom-row is-a"><input type="checkbox" data-prom-a="' + pi + ':' + x.ai + '"' + (aLinked ? ' checked disabled' : ' checked') + '>' +
            '<span>' + U.esc(x.a.text) + ' <small>' + (x.a.type === 'routine' ? '↻ Routine' : 'Einzeln') + (aLinked ? ' · ✓' : '') + '</small></span></label>';
        });
        rows += '</div>';
      });
      if (!anyItems) rows += '<p class="empty-inline">Nur Hauptziel wird übernommen.</p>';

      UI.openSheet({
        title: 'In Ziele übernehmen',
        className: 'sheet-dialog',
        layerClass: 'layer-top',
        body: '<div class="h-prom-list">' + rows + '</div>' +
          '<button type="button" class="btn btn-primary btn-block" data-confirm-prom="1">Übernehmen</button>',
        onMount(sub) {
          sub.body.querySelector('[data-confirm-prom]').addEventListener('click', () => {
            const pillars = U.$$('[data-prom-p]:checked:not(:disabled)', sub.body).map((el) => Number(el.dataset.promP));
            const actions = U.$$('[data-prom-a]:checked:not(:disabled)', sub.body).map((el) => {
              const parts = el.dataset.promA.split(':').map(Number);
              return { pi: parts[0], ai: parts[1] };
            });
            try {
              const r = Store.promoteHaradaToGoals(chart.id, { pillars: pillars, actions: actions });
              sub.close();
              draw();
              UI.toast(r.createdGoals + ' Ziel(e), ' + r.createdTasks + ' Aufgabe(n) übernommen');
            } catch (err) { UI.handleError(err); }
          });
        }
      });
    }

    draw();

    // Events
    api.body.addEventListener('change', (e) => {
      const chart = getChart();
      if (e.target.matches('[data-h-switch]')) {
        activeId = e.target.value;
        focusBlock = -1;
        draw();
        return;
      }
      if (e.target.matches('[data-c]')) {
        chart[e.target.dataset.c] = e.target.value || null;
        Store.saveHaradaChart(chart);
        api.setSubtitle(countFilled(chart).pillars + '/8 Säulen · ' + countFilled(chart).actions + '/64 Aktionen');
        const promBtn = api.body.querySelector('[data-h-promote]');
        if (promBtn) promBtn.disabled = !chart.mainGoal;
      } else if (e.target.matches('[data-p]')) {
        chart.perspectives[e.target.dataset.p] = e.target.value;
        Store.saveHaradaChart(chart);
      } else if (e.target.matches('[data-obs-p]')) {
        const i = Number(e.target.dataset.obsP);
        if (chart.obstacles[i]) { chart.obstacles[i].problem = e.target.value; Store.saveHaradaChart(chart); }
      } else if (e.target.matches('[data-obs-s]')) {
        const i = Number(e.target.dataset.obsS);
        if (chart.obstacles[i]) { chart.obstacles[i].solution = e.target.value; Store.saveHaradaChart(chart); }
      }
    });

    api.body.addEventListener('click', async (e) => {
      const chart = getChart();
      if (e.target.closest('[data-h-new]')) {
        const c = Store.saveHaradaChart(Store.normHarada({ mainGoal: '' }));
        activeId = c.id; focusBlock = -1; tab = 'grid'; gridMode = 'focus';
        draw();
        return;
      }
      if (e.target.closest('[data-h-del]')) {
        const ok = await UI.confirm({ title: 'Board löschen?', message: 'Harada-Board entfernen?', confirmText: 'Löschen', danger: true });
        if (ok) { Store.deleteHaradaChart(chart.id); activeId = null; focusBlock = -1; draw(); }
        return;
      }
      const f = e.target.closest('[data-focus]');
      if (f) { focusBlock = Number(f.dataset.focus); draw(); return; }
      const zb = e.target.closest('[data-zoom-block]');
      if (zb) { focusBlock = Number(zb.dataset.zoomBlock); gridMode = 'focus'; draw(); return; }
      if (e.target.closest('[data-edit-main]')) {
        openCellEditor({ kind: 'main', title: 'Hauptziel', placeholder: 'Was willst du erreichen?' });
        return;
      }
      const ep = e.target.closest('[data-edit-pillar]');
      if (ep) {
        const pi = Number(ep.dataset.editPillar);
        openCellEditor({ kind: 'pillar', pi: pi, title: 'Säule ' + (pi + 1), placeholder: 'Teilbereich / Unterziel…' });
        return;
      }
      const ea = e.target.closest('[data-edit-action]');
      if (ea) {
        const parts = ea.dataset.editAction.split(':').map(Number);
        openCellEditor({ kind: 'action', pi: parts[0], ai: parts[1], title: 'Aktion ' + (parts[1] + 1), placeholder: 'Konkrete Handlung / Gewohnheit…' });
        return;
      }
      const hc = e.target.closest('[data-hcolor]');
      if (hc) {
        chart.colorKey = hc.dataset.hcolor;
        Store.saveHaradaChart(chart);
        draw();
        return;
      }
      if (e.target.closest('[data-add-obs]')) {
        chart.obstacles.push({ problem: '', solution: '' });
        Store.saveHaradaChart(chart);
        draw();
        return;
      }
      const dob = e.target.closest('[data-del-obs]');
      if (dob) {
        chart.obstacles.splice(Number(dob.dataset.delObs), 1);
        Store.saveHaradaChart(chart);
        draw();
        return;
      }
      if (e.target.closest('[data-h-promote]')) {
        openPromoteSheet();
      }
    });
  }

  WP.Harada = { open: openStudio };
})(window.WP = window.WP || {});
