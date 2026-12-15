/* Werkstatt-Planer – Persistenz-Schicht
 * Primär IndexedDB. Falls nicht verfügbar (z. B. sehr restriktiver Privatmodus) automatischer
 * Rückfall auf localStorage, notfalls auf reinen Arbeitsspeicher (mit Warnhinweis in der UI).
 */
(function (WP) {
  'use strict';

  const DB_NAME = 'werkstatt-planer';
  const DB_VERSION = 1;
  const STORES = ['goals', 'taskTemplates', 'timeBlocks', 'blockedTimes', 'meta'];
  const OPEN_TIMEOUT_MS = 5000;

  function reqP(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /* ================= IndexedDB ================= */
  function IDBAdapter() {
    this.mode = 'indexeddb';
    this.db = null;
  }

  IDBAdapter.prototype.open = function () {
    const self = this;
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window) || !window.indexedDB) return reject(new Error('IndexedDB nicht verfügbar'));
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error('IndexedDB antwortet nicht (Timeout)')); }
      }, OPEN_TIMEOUT_MS);
      let req;
      try {
        req = window.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        clearTimeout(timer);
        return reject(e);
      }
      req.onupgradeneeded = (ev) => {
        const db = req.result;
        const old = ev.oldVersion || 0;
        if (old < 1) {
          db.createObjectStore('goals', { keyPath: 'id' });
          db.createObjectStore('taskTemplates', { keyPath: 'id' });
          const tb = db.createObjectStore('timeBlocks', { keyPath: 'id' });
          tb.createIndex('date', 'date', { unique: false });
          tb.createIndex('taskTemplateId', 'taskTemplateId', { unique: false });
          // null/undefined werden nicht indiziert → nur feste Anker-Instanzen sind eindeutig
          tb.createIndex('occurrenceKey', 'occurrenceKey', { unique: true });
          db.createObjectStore('blockedTimes', { keyPath: 'id' });
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onblocked = () => {
        console.warn('[DB] Öffnen blockiert – andere Instanz offen?');
      };
      req.onerror = () => {
        clearTimeout(timer);
        if (!settled) { settled = true; reject(req.error || new Error('IndexedDB-Fehler')); }
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        if (settled) { try { db.close(); } catch (e) { /* */ } return; }
        settled = true;
        db.onversionchange = () => {
          try { db.close(); } catch (e) { /* */ }
          if (WP.UI && WP.UI.toast) WP.UI.toast('Die App wurde in einem anderen Fenster aktualisiert. Bitte neu laden.', { duration: 8000 });
        };
        self.db = db;
        resolve(self);
      };
    });
  };

  IDBAdapter.prototype.loadAll = function () {
    const db = this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES, 'readonly');
      const out = {};
      STORES.forEach((s) => {
        const req = tx.objectStore(s).getAll();
        req.onsuccess = () => { out[s] = req.result || []; };
      });
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen'));
    });
  };

  IDBAdapter.prototype._write = function (stores, fn) {
    const db = this.db;
    return new Promise((resolve, reject) => {
      let tx;
      try {
        tx = db.transaction(stores, 'readwrite');
      } catch (e) {
        return reject(e);
      }
      try {
        fn(tx);
      } catch (e) {
        try { tx.abort(); } catch (e2) { /* */ }
        return reject(e);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = (ev) => { reject(tx.error || (ev && ev.target && ev.target.error)); };
      tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen'));
    });
  };

  IDBAdapter.prototype.putMany = function (store, values) {
    if (!values.length) return Promise.resolve();
    return this._write([store], (tx) => {
      const os = tx.objectStore(store);
      values.forEach((v) => os.put(v));
    });
  };

  IDBAdapter.prototype.deleteMany = function (store, ids) {
    if (!ids.length) return Promise.resolve();
    return this._write([store], (tx) => {
      const os = tx.objectStore(store);
      ids.forEach((id) => os.delete(id));
    });
  };

  IDBAdapter.prototype.replaceAll = function (data) {
    return this._write(STORES, (tx) => {
      STORES.forEach((s) => {
        const os = tx.objectStore(s);
        os.clear();
        (data[s] || []).forEach((v) => os.put(v));
      });
    });
  };

  /* ================= localStorage (Rückfall) ================= */
  function LSAdapter() {
    this.mode = 'localstorage';
    this.prefix = 'werkstatt-planer:';
  }
  LSAdapter.prototype.open = function () {
    const k = this.prefix + '__test';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return Promise.resolve(this);
  };
  LSAdapter.prototype._read = function (store) {
    try {
      const raw = window.localStorage.getItem(this.prefix + store);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  };
  LSAdapter.prototype._save = function (store, map) {
    window.localStorage.setItem(this.prefix + store, JSON.stringify(map));
  };
  LSAdapter.prototype._key = (store) => (store === 'meta' ? 'key' : 'id');
  LSAdapter.prototype.loadAll = function () {
    const out = {};
    STORES.forEach((s) => { out[s] = Object.values(this._read(s)); });
    return Promise.resolve(out);
  };
  LSAdapter.prototype.putMany = function (store, values) {
    try {
      const map = this._read(store), k = this._key(store);
      values.forEach((v) => { map[v[k]] = v; });
      this._save(store, map);
      return Promise.resolve();
    } catch (e) { return Promise.reject(e); }
  };
  LSAdapter.prototype.deleteMany = function (store, ids) {
    try {
      const map = this._read(store);
      ids.forEach((id) => { delete map[id]; });
      this._save(store, map);
      return Promise.resolve();
    } catch (e) { return Promise.reject(e); }
  };
  LSAdapter.prototype.replaceAll = function (data) {
    try {
      STORES.forEach((s) => {
        const map = {}, k = this._key(s);
        (data[s] || []).forEach((v) => { map[v[k]] = v; });
        this._save(s, map);
      });
      return Promise.resolve();
    } catch (e) { return Promise.reject(e); }
  };

  /* ================= Arbeitsspeicher (letzter Rückfall) ================= */
  function MemAdapter() { this.mode = 'memory'; }
  MemAdapter.prototype.open = function () { return Promise.resolve(this); };
  MemAdapter.prototype.loadAll = function () {
    const out = {};
    STORES.forEach((s) => { out[s] = []; });
    return Promise.resolve(out);
  };
  MemAdapter.prototype.putMany = () => Promise.resolve();
  MemAdapter.prototype.deleteMany = () => Promise.resolve();
  MemAdapter.prototype.replaceAll = () => Promise.resolve();

  /* ================= Öffentliche API ================= */
  const DB = {
    STORES: STORES,
    adapter: null,
    lastError: null,

    async init() {
      const attempts = [
        () => new IDBAdapter().open(),
        () => new IDBAdapter().open(), // ein zweiter Versuch hilft bei sporadischen iOS-Hängern
        () => new LSAdapter().open(),
        () => new MemAdapter().open()
      ];
      for (let i = 0; i < attempts.length; i++) {
        try {
          const a = await attempts[i]();
          // Lesetest: manche Umgebungen öffnen, scheitern aber beim Lesen
          const data = await a.loadAll();
          DB.adapter = a;
          return { adapter: a, data: data };
        } catch (e) {
          DB.lastError = e;
          console.warn('[DB] Speicher-Variante fehlgeschlagen:', e && e.message ? e.message : e);
        }
      }
      throw new Error('Kein Speicher verfügbar');
    },

    get mode() { return DB.adapter ? DB.adapter.mode : 'none'; },

    put(store, value) { return DB.adapter.putMany(store, [value]); },
    putMany(store, values) { return DB.adapter.putMany(store, values); },
    del(store, id) { return DB.adapter.deleteMany(store, [id]); },
    delMany(store, ids) { return DB.adapter.deleteMany(store, ids); },
    replaceAll(data) { return DB.adapter.replaceAll(data); },
    loadAll() { return DB.adapter.loadAll(); },

    async requestPersistence() {
      try {
        if (navigator.storage && navigator.storage.persist) {
          const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
          if (already) return true;
          return await navigator.storage.persist();
        }
      } catch (e) { /* nicht unterstützt */ }
      return false;
    }
  };

  WP.DB = DB;
})(window.WP = window.WP || {});
