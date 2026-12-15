/* Werkstatt-Planer – Anwendungsstart, Navigation & Service Worker */
(function (WP) {
  'use strict';

  const U = WP.U, DB = WP.DB, Store = WP.Store, UI = WP.UI, Art = WP.Art;
  const Planner = WP.Planner, GoalsView = WP.GoalsView, StatsView = WP.StatsView, Forms = WP.Forms;

  let currentView = 'planner';

  function show(view) {
    if (['planner', 'goals', 'stats'].indexOf(view) < 0) view = 'planner';
    currentView = view;
    ['planner', 'goals', 'stats'].forEach((v) => {
      const el = document.getElementById('view-' + v);
      if (el) el.hidden = v !== view;
    });
    U.$$('#tabbar [data-tab]').forEach((b) => {
      const on = b.dataset.tab === view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    renderActive();
  }

  function renderActive() {
    if (currentView === 'planner') Planner.render();
    else if (currentView === 'goals') GoalsView.render();
    else if (currentView === 'stats') StatsView.render();
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    // Nur auf http(s) registrieren (nicht bei file://)
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    let userRequestedUpdate = false;
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            UI.toast('Neue Version bereit', {
              duration: 9000,
              action: {
                label: 'Aktualisieren',
                fn: () => { userRequestedUpdate = true; nw.postMessage({ type: 'SKIP_WAITING' }); }
              }
            });
          }
        });
      });
    }).catch((err) => {
      console.warn('[SW] Registrierung übersprungen:', err && err.message ? err.message : err);
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Beim allerersten Installieren (clients.claim) niemals unerwartet neu laden!
      if (!userRequestedUpdate || refreshing) return;
      refreshing = true;
      location.reload();
    });
  }

  function showStorageBanner(mode) {
    const banner = document.getElementById('storage-banner');
    if (!banner) return;
    if (mode === 'memory') {
      banner.textContent = 'Hinweis: Dein Browser blockiert lokalen Speicher (z. B. Privatmodus). Änderungen werden beim Schließen nicht gesichert – nutze regelmäßig das JSON-Backup.';
      banner.hidden = false;
    } else if (mode === 'localstorage') {
      banner.textContent = 'Hinweis: IndexedDB ist blockiert – Daten werden ersatzweise im Browser-Speicher gesichert.';
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  async function boot() {
    Store.onPersistError = () => {
      UI.toast('Speichern fehlgeschlagen – prüfe den Speicherplatz oder sichere per Backup.', { kind: 'warn', duration: 6000 });
    };

    try {
      const mode = await Store.init();
      showStorageBanner(mode);
      DB.requestPersistence();
    } catch (err) {
      console.error('[App] Initialisierung fehlgeschlagen', err);
      UI.toast('Speicher konnte nicht geöffnet werden.', { kind: 'warn', duration: 8000 });
    }

    // Grafiken im Hintergrund prüfen (SVG-Fallback greift bei Fehler auch sofort per error-Event)
    Art.check().then(() => { if (document.getElementById('app') && !document.getElementById('app').hidden) renderActive(); });

    Planner.init();
    GoalsView.init();
    StatsView.init();

    Store.on(() => renderActive());

    // Tabbar & globaler „+“-Button
    document.getElementById('tabbar').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) { show(tab.dataset.tab); return; }
      if (e.target.closest('#btn-fab')) {
        const defaultTab = currentView === 'goals' ? 'task' : 'task';
        Forms.quickAdd({ tab: defaultTab });
      }
    });

    // Doppeltipp-Zoom auf iOS auf UI-Schaltflächen unterbinden
    let lastTouchEnd = 0;
    document.addEventListener('touchend', (e) => {
      if (e.target.closest('input, textarea, select')) return;
      const now = Date.now();
      if (now - lastTouchEnd <= 300) e.preventDefault();
      lastTouchEnd = now;
    }, { passive: false });

    // Sichtbarkeit wiederherstellen → Uhrzeitlinie & Datum aktualisieren
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) renderActive();
    });

    const loader = document.getElementById('app-loader');
    if (loader) loader.remove();
    document.getElementById('app').hidden = false;
    show('planner');
    registerSW();
  }

  WP.App = { show: show, renderActive: renderActive, get currentView() { return currentView; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.WP = window.WP || {});
