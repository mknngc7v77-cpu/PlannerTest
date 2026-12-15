/* Werkstatt-Planer – Ikonen & grafische Fallbacks
 * Fehlt eine Grafik in ./assets/, wird automatisch eine harmonische SVG-Variante gezeigt.
 */
(function (WP) {
  'use strict';

  const ic = (body, extra) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '>' + body + '</svg>';

  const ICONS = {
    chevL: ic('<path d="M15 5l-7 7 7 7"/>'),
    chevR: ic('<path d="M9 5l7 7-7 7"/>'),
    chevD: ic('<path d="M5 9l7 7 7-7"/>'),
    chevU: ic('<path d="M5 15l7-7 7 7"/>'),
    plus: ic('<path d="M12 5v14M5 12h14"/>', ' stroke-width="2.2"'),
    close: ic('<path d="M6 6l12 12M18 6L6 18"/>'),
    check: ic('<path d="M5 12.5l4.5 4.5L19 7"/>', ' stroke-width="2.2"'),
    anchor: ic('<circle cx="12" cy="5" r="2"/><path d="M12 7v13M8 11h8M5 14a7 7 0 0 0 14 0"/>'),
    broom: ic('<path d="M14 3l-3.5 8"/><path d="M6.5 11h8l2 3.5c.6 1.1-.1 2.5-1.4 2.5H5.9c-1.3 0-2-1.4-1.4-2.5z"/><path d="M7 17l-1 4M10.5 17l-.5 4M14 17l.5 4"/>'),
    chart: ic('<path d="M4 20h16"/><rect x="5" y="11" width="3.2" height="7" rx=".6"/><rect x="10.4" y="6" width="3.2" height="12" rx=".6"/><rect x="15.8" y="9" width="3.2" height="9" rx=".6"/>'),
    calendar: ic('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    tree: ic('<path d="M5 5h6M5 5v14M5 12h4M5 19h4"/><rect x="11" y="3" width="9" height="4" rx="1"/><rect x="11" y="10" width="9" height="4" rx="1"/><rect x="11" y="17" width="9" height="4" rx="1"/>'),
    grip: ic('<circle cx="9" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="17" r="1.2"/><circle cx="15" cy="17" r="1.2"/>', ' fill="currentColor" stroke="none"'),
    edit: ic('<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>'),
    trash: ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    archive: ic('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>'),
    undo: ic('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
    share: ic('<path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M6 11H5v10h14V11h-1"/>'),
    download: ic('<path d="M12 3v12M7.5 10.5L12 15l4.5-4.5"/><path d="M5 20h14"/>'),
    upload: ic('<path d="M12 15V3M7.5 7.5L12 3l4.5 4.5"/><path d="M5 20h14"/>'),
    clock: ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    leaf: ic('<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19c3-4 6-7 10-9"/>'),
    skip: ic('<path d="M5 6l8 6-8 6z"/><path d="M17 6v12"/>'),
    tray: ic('<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>'),
    restore: ic('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/>'),
    gear: ic('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/>'),
    info: ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>')
  };

  /* ---------- SVG-Fallbacks für Grafiken ---------- */
  const STAMP_SVG =
    '<svg viewBox="0 0 100 100" aria-hidden="true">' +
    '<path fill="#943E2E" d="M50 4c5 0 7 4 11 5s9-1 12 2 2 8 5 11 8 3 10 7-1 8 0 12 5 6 5 10-4 6-5 10 2 9 0 12-7 4-10 7-1 8-5 11-8 0-12 1-6 5-11 5-7-4-11-5-9 1-12-2-2-8-5-11-8-3-10-7 1-8 0-12-5-6-5-10 4-6 5-10-2-9 0-12 7-4 10-7 1-8 5-11 8 0 12-1 6-5 11-5z"/>' +
    '<circle cx="50" cy="50" r="33" fill="none" stroke="#F4D9C8" stroke-opacity=".75" stroke-width="2.2"/>' +
    '<circle cx="50" cy="50" r="27" fill="none" stroke="#F4D9C8" stroke-opacity=".45" stroke-width="1"/>' +
    '<path d="M36 51l9 9 19-21" fill="none" stroke="#FAF0E6" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  const ORNAMENT_SVG =
    '<svg viewBox="0 0 600 40" preserveAspectRatio="xMidYMid meet" aria-hidden="true" fill="none" stroke="#B88B4A" stroke-width="1.6" stroke-linecap="round">' +
    '<path d="M20 20H255M345 20H580" stroke-width="1"/>' +
    '<path d="M40 24H250M350 24H560" stroke-width=".6" opacity=".7"/>' +
    '<path d="M255 20c-12-14-30-14-38 0M345 20c12-14 30-14 38 0"/>' +
    '<path d="M255 20c-12 14-30 14-38 0M345 20c12 14 30 14 38 0"/>' +
    '<path d="M215 20c-8-6-16-6-22 0M385 20c8-6 16-6 22 0" opacity=".8"/>' +
    '<circle cx="300" cy="20" r="11"/><circle cx="300" cy="20" r="4.5" fill="#B88B4A"/>' +
    '<path d="M300 5v-3M300 35v3M285 20h-6M315 20h6"/>' +
    '<path d="M289 9l-4-4M311 9l4-4M289 31l-4 4M311 31l4 4" opacity=".8"/>' +
    '</svg>';

  const EMPTY_SVG =
    '<svg viewBox="0 0 220 150" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M110 140C110 105 112 70 110 30" stroke="#3A5A40" stroke-width="2.4"/>' +
    '<path d="M110 110c-20-4-36-18-40-34 18 2 34 14 40 34zM110 92c20-6 34-20 36-36-18 4-32 16-36 36zM110 66c-14-6-24-18-24-32 13 4 22 16 24 32zM110 58c13-6 21-17 22-30-12 4-20 14-22 30z" fill="#6B8A72" fill-opacity=".85" stroke="#3A5A40" stroke-width="1.4"/>' +
    '<circle cx="110" cy="24" r="9" fill="#C69C56" stroke="#9E7328" stroke-width="1.4"/>' +
    '<circle cx="110" cy="24" r="3.4" fill="#943E2E"/>' +
    '<path d="M60 140h100" stroke="#B88B4A" stroke-width="1.2"/><path d="M75 145h70" stroke="#B88B4A" stroke-width=".7"/>' +
    '</svg>';

  const ASSETS = {
    stamp: { src: './assets/stamp-done.png', svg: STAMP_SVG, ok: null },
    ornament: { src: './assets/ornament-header.png', svg: ORNAMENT_SVG, ok: null },
    empty: { src: './assets/empty-state.png', svg: EMPTY_SVG, ok: null }
  };

  function probe(name) {
    const a = ASSETS[name];
    return new Promise((resolve) => {
      const img = new Image();
      const done = (ok) => { a.ok = ok; resolve(ok); };
      img.onload = () => done(img.naturalWidth > 0);
      img.onerror = () => done(false);
      img.src = a.src;
      setTimeout(() => { if (a.ok === null) done(false); }, 4000);
    });
  }

  const Art = {
    icon: (name) => ICONS[name] || '',
    ICONS: ICONS,
    check() { return Promise.all(Object.keys(ASSETS).map(probe)); },
    /** liefert <img> oder – bei fehlender Datei – die SVG-Variante */
    img(name, cls, alt) {
      const a = ASSETS[name];
      if (a.ok === false) return '<span class="art-fallback ' + (cls || '') + '" role="img" aria-label="' + (alt || '') + '">' + a.svg + '</span>';
      return '<img class="' + (cls || '') + '" src="' + a.src + '" alt="' + (alt || '') + '" draggable="false" data-art="' + name + '">';
    },
    svg: (name) => ASSETS[name].svg
  };

  // Sicherheitsnetz: falls ein <img> später doch scheitert → SVG einsetzen
  document.addEventListener('error', (ev) => {
    const el = ev.target;
    if (el && el.tagName === 'IMG' && el.dataset && el.dataset.art && ASSETS[el.dataset.art]) {
      const a = ASSETS[el.dataset.art];
      a.ok = false;
      const span = document.createElement('span');
      span.className = 'art-fallback ' + el.className;
      span.innerHTML = a.svg;
      el.replaceWith(span);
    }
  }, true);

  WP.Art = Art;
})(window.WP = window.WP || {});
