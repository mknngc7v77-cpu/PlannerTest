/* Werkstatt-Planer – Datenmodell & Fachlogik
 * Strikte Trennung: TaskTemplate (Regel/Vorlage) ↔ TimeBlock (konkreter Kalendereintrag).
 * Alle Farben entstammen ausschließlich der vorgegebenen 8-Farben-Palette in abgestuften Intensitäten.
 */
(function (WP) {
  'use strict';

  const U = WP.U, DB = WP.DB;
  const SCHEMA_VERSION = 2;

  /* Vorgegebene 8-Farben-Palette (#42847D, #30615B, #D9D9D9, #8A8A74, #B58E5B, #587B72, #799272, #58503D) */
  const PALETTE = {
    deepTeal:   { name: 'Tannengrün',    base: '#30615B', light: '#62918B' },
    teal:       { name: 'Petrol',        base: '#42847D', light: '#78B0AA' },
    eucalyptus: { name: 'Eukalyptus',    base: '#587B72', light: '#89A8A0' },
    moss:       { name: 'Moosgrün',      base: '#799272', light: '#A5B9A0' },
    olive:      { name: 'Olivgrau',      base: '#8A8A74', light: '#B3B3A1' },
    ochre:      { name: 'Ocker-Messing', base: '#B58E5B', light: '#D1B48C' },
    umber:      { name: 'Umbra',         base: '#58503D', light: '#8A816C' },
    stone:      { name: 'Steingrau',     base: '#8F8F8F', light: '#BFBFBF' }
  };
  const PALETTE_ORDER = ['deepTeal', 'teal', 'eucalyptus', 'moss', 'olive', 'ochre', 'umber', 'stone'];
  const LEGACY_COLORS = {
    indigo: 'deepTeal',
    sage: 'moss',
    terracotta: 'umber',
    plum: 'eucalyptus'
  };
  const STONE = '#8A8A74';

  function resolveColorKey(k, fallback) {
    if (!k) return fallback || null;
    if (PALETTE[k]) return k;
    if (LEGACY_COLORS[k]) return LEGACY_COLORS[k];
    return fallback || null;
  }

  const DEFAULT_SETTINGS = {
    dayStartHour: 6,
    dayEndHour: 23,
    view: 'day',
    trayOpen: true,
    trayFilter: 'all',
    collapsed: {},
    lastBackupAt: null
  };

  const S = {
    goals: new Map(),
    templates: new Map(),
    blocks: new Map(),
    blocked: new Map(),
    occ: new Map(), // occurrenceKey → blockId
    harada: [],     // Harada-Charts (gespeichert in meta['haradaCharts'])
    settings: Object.assign({}, DEFAULT_SETTINGS),
    initialized: false
  };

  /* ---------- Fehler, Events, Persistenz ---------- */
  function UserError(msg) {
    const e = new Error(msg);
    e.isUserError = true;
    return e;
  }

  const listeners = [];
  function emit(type) {
    listeners.forEach((fn) => {
      try { fn(type || 'change'); } catch (e) { console.error(e); }
    });
  }

  let pending = 0;
  function persist(promise) {
    pending++;
    return promise.then(() => { pending--; }).catch((err) => {
      pending--;
      console.error('[Store] Speichern fehlgeschlagen', err);
      if (Store.onPersistError) Store.onPersistError(err);
    });
  }
  const saveGoals = (arr) => persist(DB.putMany('goals', arr));
  const saveTemplates = (arr) => persist(DB.putMany('taskTemplates', arr));
  const saveBlocks = (arr) => persist(DB.putMany('timeBlocks', arr));
  const saveBlocked = (arr) => persist(DB.putMany('blockedTimes', arr));
  const saveHarada = () => persist(DB.put('meta', { key: 'haradaCharts', value: S.harada }));
  const delBlocks = (ids) => persist(DB.delMany('timeBlocks', ids));
  const nowStamp = () => new Date().toISOString();

  /* ---------- Normalisierung ---------- */
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 2000);
  const int = (v, d) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : d;
  };

  function normGoal(g) {
    const prio = g.priority != null && Number.isFinite(Number(g.priority)) && Number(g.priority) > 0
      ? Math.round(Number(g.priority)) : null;
    const completed = !!g.completed;
    return {
      id: str(g.id, 100),
      parentId: g.parentId ? str(g.parentId, 100) : null,
      title: str(g.title, 600),
      description: str(g.description, 4000),
      targetDate: U.isISODate(g.targetDate) ? g.targetDate : null,
      colorKey: resolveColorKey(g.colorKey, 'deepTeal'),
      priority: g.parentId ? null : prio,
      status: g.status === 'archived' ? 'archived' : 'active',
      completed: completed,
      completedAt: completed ? (g.completedAt ? String(g.completedAt) : nowStamp()) : null,
      createdAt: g.createdAt ? String(g.createdAt) : nowStamp()
    };
  }

  function normDays(days) {
    if (!Array.isArray(days)) return [];
    const set = new Set();
    days.forEach((d) => {
      const n = int(d, -1);
      if (n >= 0 && n <= 6) set.add(n);
    });
    return Array.from(set).sort((a, b) => a - b);
  }

  function normTemplate(t) {
    const kind = t.kind === 'recurring' ? 'recurring' : 'single';
    let scheduleType = 'unscheduled';
    if (kind === 'recurring') scheduleType = t.scheduleType === 'fixed' ? 'fixed' : 'weekly_quota';
    const completed = kind === 'single' ? !!t.completed : false;
    return {
      id: str(t.id, 100),
      goalId: t.goalId ? str(t.goalId, 100) : null,
      colorKey: resolveColorKey(t.colorKey, null),
      title: str(t.title, 300),
      notes: str(t.notes, 4000),
      durationMinutes: U.clamp(U.snap(int(t.durationMinutes, 30)), 15, 720),
      kind: kind,
      scheduleType: scheduleType,
      fixedDays: scheduleType === 'fixed' ? normDays(t.fixedDays) : [],
      fixedStartMinutes: scheduleType === 'fixed' ? U.clamp(U.snap(int(t.fixedStartMinutes, 1080)), 0, 1425) : null,
      weeklyTargetCount: scheduleType === 'weekly_quota' ? U.clamp(int(t.weeklyTargetCount, 1), 1, 21) : null,
      completed: completed,
      completedAt: completed ? (t.completedAt ? String(t.completedAt) : nowStamp()) : null,
      archived: !!t.archived,
      createdAt: t.createdAt ? String(t.createdAt) : nowStamp(),
      activeFrom: U.isISODate(t.activeFrom) ? t.activeFrom : U.todayISO()
    };
  }

  function normBlock(b) {
    const start = U.clamp(U.snap(int(b.startMinutes, 540)), 0, 1425);
    const status = ['planned', 'done', 'missed', 'skipped'].indexOf(b.status) >= 0 ? b.status : 'planned';
    return {
      id: str(b.id, 100),
      taskTemplateId: b.taskTemplateId ? str(b.taskTemplateId, 100) : null,
      title: str(b.title, 300),
      goalId: b.goalId ? str(b.goalId, 100) : null,
      colorKey: resolveColorKey(b.colorKey, null),
      date: b.date,
      startMinutes: start,
      durationMinutes: U.clamp(U.snap(int(b.durationMinutes, 30)), 15, 1440 - start),
      status: status,
      isFixedInstance: !!b.isFixedInstance,
      occurrenceKey: b.occurrenceKey ? str(b.occurrenceKey, 220) : null,
      customized: !!b.customized,
      createdAt: b.createdAt ? String(b.createdAt) : nowStamp()
    };
  }

  function normBlocked(b) {
    const recurring = !!b.recurring;
    const start = U.clamp(U.snap(int(b.startMinutes, 480)), 0, 1425);
    return {
      id: str(b.id, 100),
      title: str(b.title, 200) || 'Gesperrt',
      recurring: recurring,
      days: recurring ? normDays(b.days) : [],
      date: !recurring && U.isISODate(b.date) ? b.date : null,
      startMinutes: start,
      durationMinutes: U.clamp(U.snap(int(b.durationMinutes, 60)), 15, 1440 - start),
      createdAt: b.createdAt ? String(b.createdAt) : nowStamp()
    };
  }

  function normHarada(c) {
    c = c && typeof c === 'object' ? c : {};
    const pillars = [];
    for (let i = 0; i < 8; i++) {
      const p = Array.isArray(c.pillars) && c.pillars[i] ? c.pillars[i] : {};
      const actions = [];
      for (let j = 0; j < 8; j++) {
        const a = Array.isArray(p.actions) && p.actions[j] ? p.actions[j] : {};
        actions.push({
          text: str(a.text, 200),
          type: a.type === 'routine' ? 'routine' : 'single',
          linkedTemplateId: a.linkedTemplateId ? str(a.linkedTemplateId, 100) : null
        });
      }
      pillars.push({
        title: str(p.title, 200),
        linkedGoalId: p.linkedGoalId ? str(p.linkedGoalId, 100) : null,
        actions: actions
      });
    }
    const persp = c.perspectives && typeof c.perspectives === 'object' ? c.perspectives : {};
    const obstacles = Array.isArray(c.obstacles)
      ? c.obstacles.slice(0, 12).map((o) => ({ problem: str(o && o.problem, 300), solution: str(o && o.solution, 300) }))
      : [];
    return {
      id: str(c.id, 100) || U.uid(),
      mainGoal: str(c.mainGoal, 400),
      targetDate: U.isISODate(c.targetDate) ? c.targetDate : null,
      colorKey: resolveColorKey(c.colorKey, 'deepTeal'),
      linkedGoalId: c.linkedGoalId ? str(c.linkedGoalId, 100) : null,
      perspectives: {
        selfTangible: str(persp.selfTangible, 400),
        selfIntangible: str(persp.selfIntangible, 400),
        othersTangible: str(persp.othersTangible, 400),
        othersIntangible: str(persp.othersIntangible, 400)
      },
      obstacles: obstacles,
      pillars: pillars,
      createdAt: c.createdAt ? String(c.createdAt) : nowStamp(),
      updatedAt: c.updatedAt ? String(c.updatedAt) : nowStamp()
    };
  }

  function normSettings(s) {
    s = s || {};
    const out = Object.assign({}, DEFAULT_SETTINGS);
    out.dayStartHour = U.clamp(int(s.dayStartHour, 6), 0, 22);
    out.dayEndHour = U.clamp(int(s.dayEndHour, 23), out.dayStartHour + 1, 24);
    out.view = s.view === '3day' ? '3day' : 'day';
    out.trayOpen = s.trayOpen !== false;
    out.trayFilter = typeof s.trayFilter === 'string' ? s.trayFilter : 'all';
    out.collapsed = s.collapsed && typeof s.collapsed === 'object' ? s.collapsed : {};
    out.lastBackupAt = s.lastBackupAt || null;
    return out;
  }

  /* ---------- Laden ---------- */
  function loadInto(data) {
    S.goals.clear(); S.templates.clear(); S.blocks.clear(); S.blocked.clear(); S.occ.clear();
    (data.goals || []).forEach((g) => { if (g && g.id) S.goals.set(g.id, normGoal(g)); });
    (data.taskTemplates || []).forEach((t) => { if (t && t.id) S.templates.set(t.id, normTemplate(t)); });
    (data.timeBlocks || []).forEach((b) => {
      if (!b || !b.id || !U.isISODate(b.date)) return;
      const nb = normBlock(b);
      if (nb.occurrenceKey) {
        if (S.occ.has(nb.occurrenceKey)) return;
        S.occ.set(nb.occurrenceKey, nb.id);
      }
      S.blocks.set(nb.id, nb);
    });
    (data.blockedTimes || []).forEach((b) => { if (b && b.id) S.blocked.set(b.id, normBlocked(b)); });
    S.settings = normSettings({});
    S.harada = [];
    S.initialized = false;
    (data.meta || []).forEach((m) => {
      if (m.key === 'settings') S.settings = normSettings(m.value);
      if (m.key === 'initialized') S.initialized = !!m.value;
      if (m.key === 'haradaCharts' && Array.isArray(m.value)) S.harada = m.value.map(normHarada);
    });
  }

  function addBlockMem(b) {
    S.blocks.set(b.id, b);
    if (b.occurrenceKey) S.occ.set(b.occurrenceKey, b.id);
  }
  function removeBlockMem(id) {
    const b = S.blocks.get(id);
    if (!b) return;
    if (b.occurrenceKey && S.occ.get(b.occurrenceKey) === id) S.occ.delete(b.occurrenceKey);
    S.blocks.delete(id);
  }

  /* ---------- Ziele: Abfragen & Prioritätssortierung ---------- */
  const byCreated = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
  const byPriority = (a, b) => {
    const pa = a.priority != null ? a.priority : 1e9;
    const pb = b.priority != null ? b.priority : 1e9;
    if (pa !== pb) return pa - pb;
    return byCreated(a, b);
  };

  function getGoal(id) { return id ? S.goals.get(id) || null : null; }

  /** Ziele 1. Ordnung (sortiert nach Priorität 1..n, danach Erstellungsdatum) */
  function l1Goals(includeArchived, includeCompleted) {
    return Array.from(S.goals.values())
      .filter((g) => !g.parentId &&
        (includeArchived || g.status === 'active') &&
        (includeCompleted || !g.completed))
      .sort(byPriority);
  }

  function childGoals(id, includeArchived, includeCompleted) {
    return Array.from(S.goals.values())
      .filter((g) => g.parentId === id &&
        (includeArchived || g.status === 'active') &&
        (includeCompleted || !g.completed))
      .sort(byCreated);
  }

  function rootGoalId(goalId) {
    const g = getGoal(goalId);
    if (!g) return null;
    if (g.parentId && getGoal(g.parentId)) return g.parentId;
    return g.id;
  }

  function goalActive(goalId) {
    if (!goalId) return true;
    const g = getGoal(goalId);
    if (!g) return true;
    if (g.status === 'archived' || g.completed) return false;
    if (g.parentId) {
      const p = getGoal(g.parentId);
      if (p && (p.status === 'archived' || p.completed)) return false;
    }
    return true;
  }

  function colorFromKey(key, level) {
    const p = PALETTE[resolveColorKey(key, 'deepTeal')] || PALETTE.deepTeal;
    const hex = level === 2 ? p.light : p.base;
    return { bg: hex, text: U.textOn(hex), level: level || 1, key: resolveColorKey(key, 'deepTeal') };
  }

  function goalColor(goalId) {
    const g = getGoal(goalId);
    if (!g) return { bg: STONE, text: U.textOn(STONE), level: 0, key: null };
    if (!g.parentId || !getGoal(g.parentId)) return colorFromKey(g.colorKey, 1);
    const parent = getGoal(g.parentId);
    return colorFromKey(parent.colorKey, 2);
  }

  /** Farbe einer Aufgabe: eigene colorKey überschreibt Ziel-Farbe */
  function taskColor(t) {
    if (!t) return { bg: STONE, text: U.textOn(STONE), level: 0, key: null };
    if (t.colorKey && PALETTE[t.colorKey]) return colorFromKey(t.colorKey, 1);
    return goalColor(t.goalId);
  }

  /** Farbe eines TimeBlocks: eigene/Vorlagen-Farbe überschreibt Ziel-Farbe */
  function blockColor(b) {
    if (!b) return { bg: STONE, text: U.textOn(STONE), level: 0, key: null };
    if (b.colorKey && PALETTE[b.colorKey]) return colorFromKey(b.colorKey, 1);
    const t = getTemplate(b.taskTemplateId);
    if (t && t.colorKey && PALETTE[t.colorKey]) return colorFromKey(t.colorKey, 1);
    return goalColor(b.goalId);
  }

  function goalTitle(goalId) {
    const g = getGoal(goalId);
    return g ? g.title : 'Ohne Ziel';
  }

  function goalPriorityOf(goalId) {
    const rid = rootGoalId(goalId);
    const g = rid ? getGoal(rid) : null;
    return g && g.priority != null ? g.priority : null;
  }

  /** Sortierindex aller Ziele entsprechend der Priorität 1..n */
  function goalOrderIndex() {
    const idx = new Map();
    let i = 0;
    l1Goals(true, true).forEach((g) => {
      idx.set(g.id, i++);
      childGoals(g.id, true, true).forEach((c) => idx.set(c.id, i++));
    });
    return idx;
  }

  /* ---------- Vorlagen & Blöcke: Abfragen ---------- */
  function getTemplate(id) { return id ? S.templates.get(id) || null : null; }
  function templatesForGoal(goalId) {
    return Array.from(S.templates.values())
      .filter((t) => (t.goalId || null) === (goalId || null) || (!goalId && t.goalId && !getGoal(t.goalId)))
      .sort(byCreated);
  }
  function templateUsable(t) {
    return !!t && !t.archived && goalActive(t.goalId);
  }
  function blocksOn(date) {
    const out = [];
    S.blocks.forEach((b) => { if (b.date === date) out.push(b); });
    return out.sort((a, b) => a.startMinutes - b.startMinutes || a.durationMinutes - b.durationMinutes);
  }
  function blocksOfTemplate(tid) {
    const out = [];
    S.blocks.forEach((b) => { if (b.taskTemplateId === tid) out.push(b); });
    return out;
  }
  function blockedOn(date) {
    const wd = U.weekdayMon0(date);
    return Array.from(S.blocked.values())
      .filter((b) => (b.recurring ? b.days.indexOf(wd) >= 0 : b.date === date))
      .sort((a, b) => a.startMinutes - b.startMinutes);
  }
  function hasActiveSingleBlock(tid) {
    for (const b of S.blocks.values()) {
      if (b.taskTemplateId === tid && b.status !== 'skipped') return b;
    }
    return null;
  }

  /** Alle Kalender-Einträge einer Aufgabe (chronologisch) + Index des aktuellsten Eintrags */
  function occurrencesForTemplate(tid) {
    const t = getTemplate(tid);
    if (!t) return { list: [], currentIndex: -1 };
    const today = U.todayISO();
    // Bei festen Anker-Blöcken Fenster ±45 Tage sicherstellen
    if (t.kind === 'recurring' && t.scheduleType === 'fixed' && templateUsable(t)) {
      const dates = [];
      for (let d = -30; d <= 45; d++) dates.push(U.addDays(today, d));
      ensureFixedInstances(dates);
    }
    const list = blocksOfTemplate(tid)
      .filter((b) => b.status !== 'skipped')
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMinutes - b.startMinutes));
    if (!list.length) return { list: list, currentIndex: -1 };
    // Aktuellster Eintrag: letzter Eintrag <= heute, sonst nächster zukünftiger
    let idx = -1;
    for (let i = 0; i < list.length; i++) {
      if (list[i].date <= today) idx = i;
    }
    if (idx < 0) idx = 0;
    return { list: list, currentIndex: idx };
  }

  /** Erledigte Ziele und Einzelaufgaben für Hub → „Erledigt“ */
  function completedItems() {
    const items = [];
    S.goals.forEach((g) => {
      if (g.completed) {
        items.push({
          kind: 'goal', id: g.id, title: g.title, level: g.parentId ? 2 : 1,
          parentTitle: g.parentId && getGoal(g.parentId) ? getGoal(g.parentId).title : null,
          color: goalColor(g.id).bg,
          completedAt: g.completedAt || g.createdAt
        });
      }
    });
    S.templates.forEach((t) => {
      if (t.kind === 'single' && t.completed && !t.archived) {
        items.push({
          kind: 'task', id: t.id, title: t.title, durationMinutes: t.durationMinutes,
          goalTitle: t.goalId && getGoal(t.goalId) ? getGoal(t.goalId).title : null,
          color: taskColor(t).bg,
          completedAt: t.completedAt || t.createdAt
        });
      }
    });
    return items.sort((a, b) => (a.completedAt > b.completedAt ? -1 : a.completedAt < b.completedAt ? 1 : 0));
  }

  /* ---------- Feste Anker-Blöcke ---------- */
  function occurrenceKey(tid, date) { return tid + '@' + date; }

  function ensureFixedInstances(dates) {
    const fixed = Array.from(S.templates.values()).filter((t) =>
      templateUsable(t) && t.kind === 'recurring' && t.scheduleType === 'fixed' && t.fixedDays.length);
    if (!fixed.length) return 0;
    const created = [];
    dates.forEach((date) => {
      const wd = U.weekdayMon0(date);
      fixed.forEach((t) => {
        if (date < t.activeFrom || t.fixedDays.indexOf(wd) < 0) return;
        const key = occurrenceKey(t.id, date);
        if (S.occ.has(key)) return;
        const b = normBlock({
          id: U.uid(), taskTemplateId: t.id, title: t.title, goalId: t.goalId, colorKey: t.colorKey,
          date: date, startMinutes: t.fixedStartMinutes, durationMinutes: t.durationMinutes,
          status: 'planned', isFixedInstance: true, occurrenceKey: key
        });
        addBlockMem(b);
        created.push(b);
      });
    });
    if (created.length) saveBlocks(created);
    return created.length;
  }

  /* ---------- Wochen-Kontingente ---------- */
  function quotaUsed(tid, weekStartIso) {
    let n = 0;
    const end = U.addDays(weekStartIso, 6);
    S.blocks.forEach((b) => {
      if (b.taskTemplateId === tid && !b.isFixedInstance && b.date >= weekStartIso && b.date <= end) n++;
    });
    return n;
  }
  function quotaInfo(t, weekStartIso) {
    const used = quotaUsed(t.id, weekStartIso);
    const target = t.weeklyTargetCount || 0;
    return { used: used, target: target, left: Math.max(0, target - used) };
  }

  /* ---------- Baukasten (Tray) – sortiert nach Ziel-Priorität ---------- */
  function trayItems(weekStartIso, filter) {
    const order = goalOrderIndex();
    const items = [];
    S.templates.forEach((t) => {
      if (!templateUsable(t)) return;
      if (t.kind === 'single') {
        if (t.completed || hasActiveSingleBlock(t.id)) return;
        items.push({ kind: 'single', t: t, left: 1, target: 1, prio: goalPriorityOf(t.goalId) });
      } else if (t.scheduleType === 'weekly_quota') {
        const q = quotaInfo(t, weekStartIso);
        if (q.left > 0) items.push({ kind: 'quota', t: t, left: q.left, target: q.target, used: q.used, prio: goalPriorityOf(t.goalId) });
      }
    });
    const f = filter || 'all';
    const filtered = items.filter((it) => {
      if (f === 'all') return true;
      if (f === 'none') return !getGoal(it.t.goalId);
      if (f.indexOf('goal:') === 0) return rootGoalId(it.t.goalId) === f.slice(5);
      return true;
    });
    const oi = (it) => (getGoal(it.t.goalId) ? order.get(it.t.goalId) : 9999);
    return filtered.sort((a, b) => oi(a) - oi(b) || (a.kind === b.kind ? 0 : a.kind === 'quota' ? -1 : 1) || a.t.title.localeCompare(b.t.title, 'de'));
  }

  /* ---------- Block-Aktionen ---------- */
  function clampStart(start, dur) { return U.clamp(U.snap(start), 0, 1440 - dur); }

  function placeFromTemplate(tid, date, start) {
    const t = getTemplate(tid);
    if (!t) throw UserError('Aufgabe nicht gefunden.');
    if (!templateUsable(t)) throw UserError('Aufgabe ist archiviert oder abgeschlossen.');
    if (t.kind === 'single') {
      if (t.completed) throw UserError('Bereits erledigt.');
      if (hasActiveSingleBlock(t.id)) throw UserError('Bereits verplant.');
    } else if (t.scheduleType === 'weekly_quota') {
      const ws = U.weekStart(date);
      if (quotaInfo(t, ws).left <= 0) throw UserError('KW ' + U.isoWeekNumber(date) + ' ausgeschöpft.');
    } else {
      throw UserError('Fester Anker-Block erscheint automatisch.');
    }
    const b = normBlock({
      id: U.uid(), taskTemplateId: t.id, title: t.title, goalId: t.goalId, colorKey: t.colorKey,
      date: date, startMinutes: clampStart(start, t.durationMinutes), durationMinutes: t.durationMinutes,
      status: 'planned', isFixedInstance: false, occurrenceKey: null
    });
    addBlockMem(b);
    saveBlocks([b]);
    emit('blocks');
    return b;
  }

  function moveBlock(id, date, start) {
    const b = S.blocks.get(id);
    if (!b) throw UserError('Block nicht gefunden.');
    const t = getTemplate(b.taskTemplateId);
    if (date !== b.date && t && t.scheduleType === 'weekly_quota' && !b.isFixedInstance &&
        U.weekStart(date) !== U.weekStart(b.date)) {
      if (quotaInfo(t, U.weekStart(date)).left <= 0) {
        throw UserError('KW ' + U.isoWeekNumber(date) + ' ausgeschöpft.');
      }
    }
    const newStart = clampStart(start, b.durationMinutes);
    if (b.date === date && b.startMinutes === newStart) return b;
    b.date = date;
    b.startMinutes = newStart;
    if (b.isFixedInstance) b.customized = true;
    saveBlocks([b]);
    emit('blocks');
    return b;
  }

  function setBlockTime(id, start, duration) {
    const b = S.blocks.get(id);
    if (!b) throw UserError('Block nicht gefunden.');
    const dur = U.clamp(U.snap(duration), 15, 720);
    const st = U.clamp(U.snap(start), 0, 1440 - 15);
    b.startMinutes = st;
    b.durationMinutes = Math.min(dur, 1440 - st);
    if (b.isFixedInstance) b.customized = true;
    saveBlocks([b]);
    emit('blocks');
    return b;
  }

  function setBlockStatus(id, status) {
    const b = S.blocks.get(id);
    if (!b) throw UserError('Block nicht gefunden.');
    b.status = status;
    saveBlocks([b]);
    const t = getTemplate(b.taskTemplateId);
    if (t && t.kind === 'single') {
      const c = status === 'done';
      if (t.completed !== c) {
        t.completed = c;
        t.completedAt = c ? nowStamp() : null;
        saveTemplates([t]);
      }
    }
    emit('blocks');
    return b;
  }

  function returnToTray(id) {
    const b = S.blocks.get(id);
    if (!b) return null;
    if (b.isFixedInstance) throw UserError('Feste Anker können nur übersprungen werden.');
    const snapshot = U.clone(b);
    removeBlockMem(id);
    delBlocks([id]);
    const t = getTemplate(b.taskTemplateId);
    if (t && t.kind === 'single' && t.completed) { t.completed = false; t.completedAt = null; saveTemplates([t]); }
    emit('blocks');
    return snapshot;
  }

  function deleteBlock(id) {
    const b = S.blocks.get(id);
    if (!b) return null;
    if (b.isFixedInstance) return setBlockStatus(id, 'skipped');
    return returnToTray(id);
  }

  function restoreBlocks(list) {
    const restored = [];
    list.forEach((raw) => {
      const b = normBlock(raw);
      if (S.blocks.has(b.id)) return;
      if (b.occurrenceKey && S.occ.has(b.occurrenceKey)) return;
      addBlockMem(b);
      restored.push(b);
      const t = getTemplate(b.taskTemplateId);
      if (t && t.kind === 'single' && b.status === 'done' && !t.completed) {
        t.completed = true; t.completedAt = nowStamp(); saveTemplates([t]);
      }
    });
    saveBlocks(restored);
    emit('blocks');
    return restored.length;
  }

  function sweepDay(date) {
    const removed = blocksOn(date).filter((b) => b.status === 'planned' && !b.isFixedInstance);
    if (!removed.length) return [];
    const snaps = removed.map((b) => U.clone(b));
    removed.forEach((b) => removeBlockMem(b.id));
    delBlocks(removed.map((b) => b.id));
    emit('blocks');
    return snaps;
  }

  /* ---------- Vorlagen CRUD ---------- */
  function validateTemplate(t) {
    if (!t.title) throw UserError('Bitte einen Titel eingeben.');
    if (t.kind === 'recurring' && t.scheduleType === 'fixed' && !t.fixedDays.length) {
      throw UserError('Mindestens einen Wochentag wählen.');
    }
    if (t.goalId && !getGoal(t.goalId)) t.goalId = null;
  }

  function saveTemplate(data) {
    const old = data.id && S.templates.has(data.id) ? U.clone(S.templates.get(data.id)) : null;
    const merged = Object.assign({}, old || {}, data);
    merged.id = old ? old.id : (data.id || U.uid());
    if (old) { merged.createdAt = old.createdAt; merged.activeFrom = old.activeFrom; }
    const t = normTemplate(merged);
    validateTemplate(t);
    S.templates.set(t.id, t);
    saveTemplates([t]);

    if (old) {
      const today = U.todayISO();
      const scheduleChanged = old.kind !== t.kind || old.scheduleType !== t.scheduleType ||
        old.fixedDays.join() !== t.fixedDays.join() || old.fixedStartMinutes !== t.fixedStartMinutes ||
        old.durationMinutes !== t.durationMinutes;
      const changed = [], removed = [];
      blocksOfTemplate(t.id).forEach((b) => {
        if (b.isFixedInstance && b.date >= today && scheduleChanged &&
            (t.scheduleType !== 'fixed' || (b.status === 'planned' && !b.customized))) {
          if (b.status !== 'done') { removed.push(b.id); return; }
        }
        let dirty = false;
        if (b.colorKey !== t.colorKey) { b.colorKey = t.colorKey; dirty = true; }
        if (b.status === 'planned') {
          if (b.title !== t.title) { b.title = t.title; dirty = true; }
          if (b.goalId !== t.goalId) { b.goalId = t.goalId; dirty = true; }
          if (!b.isFixedInstance && old.durationMinutes !== t.durationMinutes && b.date >= today) {
            b.durationMinutes = Math.min(t.durationMinutes, 1440 - b.startMinutes);
            dirty = true;
          }
        }
        if (dirty) changed.push(b);
      });
      removed.forEach(removeBlockMem);
      if (removed.length) delBlocks(removed);
      if (changed.length) saveBlocks(changed);
    }
    emit('templates');
    return t;
  }

  function setTemplateCompleted(id, completed) {
    const t = getTemplate(id);
    if (!t || t.kind !== 'single') return null;
    t.completed = !!completed;
    t.completedAt = t.completed ? nowStamp() : null;
    saveTemplates([t]);
    const changed = [];
    blocksOfTemplate(id).forEach((b) => {
      if (t.completed && b.status === 'planned') { b.status = 'done'; changed.push(b); }
      if (!t.completed && b.status === 'done') { b.status = 'planned'; changed.push(b); }
    });
    if (changed.length) saveBlocks(changed);
    emit('templates');
    return t;
  }

  function toggleTemplateCompleted(id) {
    const t = getTemplate(id);
    if (!t || t.kind !== 'single') return null;
    return setTemplateCompleted(id, !t.completed);
  }

  function removeFuturePlanned(templateIds) {
    const today = U.todayISO();
    const set = new Set(templateIds);
    const ids = [];
    S.blocks.forEach((b) => {
      if (set.has(b.taskTemplateId) && b.status === 'planned' && b.date >= today) ids.push(b.id);
    });
    ids.forEach(removeBlockMem);
    if (ids.length) delBlocks(ids);
  }

  function archiveTemplate(id, archived) {
    const t = getTemplate(id);
    if (!t) return;
    t.archived = archived !== false;
    if (!t.archived && t.scheduleType === 'fixed') t.activeFrom = U.todayISO();
    saveTemplates([t]);
    if (t.archived) removeFuturePlanned([id]);
    emit('templates');
  }

  function deleteTemplate(id) {
    const t = getTemplate(id);
    if (!t) return;
    const remove = [], keep = [];
    blocksOfTemplate(id).forEach((b) => {
      if (b.status === 'planned') remove.push(b.id);
      else { b.taskTemplateId = null; keep.push(b); }
    });
    remove.forEach(removeBlockMem);
    if (remove.length) delBlocks(remove);
    if (keep.length) saveBlocks(keep);
    S.templates.delete(id);
    persist(DB.del('taskTemplates', id));
    emit('templates');
  }

  /* ---------- Ziele CRUD + Priorisierung + Abhaken ---------- */
  function saveGoal(data) {
    const old = data.id && S.goals.has(data.id) ? U.clone(S.goals.get(data.id)) : null;
    const merged = Object.assign({}, old || {}, data);
    merged.id = old ? old.id : (data.id || U.uid());
    if (old) merged.createdAt = old.createdAt;
    const g = normGoal(merged);
    if (!g.title) throw UserError('Bitte das Ziel formulieren.');
    if (g.parentId) {
      const p = getGoal(g.parentId);
      if (!p || p.parentId || p.id === g.id) throw UserError('Unterziele nur unter Ziel 1. Ordnung möglich.');
      if (childGoals(g.id, true, true).length) throw UserError('Ziel hat selbst Unterziele.');
      g.colorKey = p.colorKey;
      g.priority = null;
    }
    S.goals.set(g.id, g);
    const changed = [g];
    if (!g.parentId) {
      childGoals(g.id, true, true).forEach((c) => {
        if (c.colorKey !== g.colorKey) { c.colorKey = g.colorKey; changed.push(c); }
      });
    }
    saveGoals(changed);
    emit('goals');
    return g;
  }

  /** Setzt Prioritäten 1..k für Ziele 1. Ordnung (nicht enthaltene erhalten null) */
  function setGoalPriorities(orderedL1Ids) {
    const rank = new Map();
    (orderedL1Ids || []).forEach((id, i) => rank.set(id, i + 1));
    const changed = [];
    S.goals.forEach((g) => {
      if (g.parentId) return;
      const next = rank.has(g.id) ? rank.get(g.id) : null;
      if (g.priority !== next) {
        g.priority = next;
        changed.push(g);
      }
    });
    if (changed.length) saveGoals(changed);
    emit('goals');
  }

  function setGoalCompleted(id, completed) {
    const g = getGoal(id);
    if (!g) return null;
    g.completed = !!completed;
    g.completedAt = g.completed ? nowStamp() : null;
    const affected = [g];
    if (g.completed && !g.parentId) {
      // Wenn Ziel 1. Ordnung abgeschlossen, offene künftige Blöcke aufräumen
      const ids = new Set([g.id].concat(childGoals(g.id, true, true).map((c) => c.id)));
      const tids = Array.from(S.templates.values()).filter((t) => ids.has(t.goalId)).map((t) => t.id);
      removeFuturePlanned(tids);
    } else if (g.completed && g.parentId) {
      const tids = Array.from(S.templates.values()).filter((t) => t.goalId === g.id).map((t) => t.id);
      removeFuturePlanned(tids);
    }
    saveGoals(affected);
    emit('goals');
    return g;
  }

  function archiveGoal(id, archived) {
    const g = getGoal(id);
    if (!g) return;
    const status = archived === false ? 'active' : 'archived';
    const affected = [g].concat(g.parentId ? [] : childGoals(id, true, true));
    affected.forEach((x) => { x.status = status; });
    saveGoals(affected);
    const ids = new Set(affected.map((x) => x.id));
    const tids = Array.from(S.templates.values()).filter((t) => ids.has(t.goalId)).map((t) => t.id);
    if (status === 'archived') removeFuturePlanned(tids);
    else {
      const today = U.todayISO();
      const changed = [];
      tids.forEach((tid) => {
        const t = S.templates.get(tid);
        if (t.scheduleType === 'fixed' && t.activeFrom < today) { t.activeFrom = today; changed.push(t); }
      });
      if (changed.length) saveTemplates(changed);
    }
    emit('goals');
  }

  function deleteGoal(id) {
    const g = getGoal(id);
    if (!g) return;
    const goalsChanged = [];
    childGoals(id, true, true).forEach((c) => { c.parentId = null; goalsChanged.push(c); });
    const tChanged = [];
    S.templates.forEach((t) => { if (t.goalId === id) { t.goalId = null; tChanged.push(t); } });
    const bChanged = [];
    S.blocks.forEach((b) => { if (b.goalId === id) { b.goalId = null; bChanged.push(b); } });
    S.goals.delete(id);
    persist(DB.del('goals', id));
    if (goalsChanged.length) saveGoals(goalsChanged);
    if (tChanged.length) saveTemplates(tChanged);
    if (bChanged.length) saveBlocks(bChanged);
    emit('goals');
  }

  /* ---------- Sperrblöcke CRUD ---------- */
  function saveBlockedTime(data) {
    const old = data.id && S.blocked.has(data.id) ? S.blocked.get(data.id) : null;
    const merged = Object.assign({}, old || {}, data);
    merged.id = old ? old.id : (data.id || U.uid());
    if (old) merged.createdAt = old.createdAt;
    const b = normBlocked(merged);
    if (b.recurring && !b.days.length) throw UserError('Mindestens einen Wochentag wählen.');
    if (!b.recurring && !b.date) throw UserError('Datum wählen.');
    S.blocked.set(b.id, b);
    saveBlocked([b]);
    emit('blocked');
    return b;
  }
  function deleteBlockedTime(id) {
    S.blocked.delete(id);
    persist(DB.del('blockedTimes', id));
    emit('blocked');
  }

  /* ---------- Harada-Methode CRUD & Übernahme ---------- */
  function listHaradaCharts() { return S.harada; }
  function getHaradaChart(id) { return S.harada.find((c) => c.id === id) || null; }

  function saveHaradaChart(chart) {
    const n = normHarada(Object.assign({}, chart, { updatedAt: nowStamp() }));
    const i = S.harada.findIndex((c) => c.id === n.id);
    if (i >= 0) S.harada[i] = n;
    else S.harada.unshift(n);
    saveHarada();
    emit('harada');
    return n;
  }

  function deleteHaradaChart(id) {
    S.harada = S.harada.filter((c) => c.id !== id);
    saveHarada();
    emit('harada');
  }

  /** Übernimmt Hauptziel, gewählte Säulen & Aktionen aus Harada direkt als Ziele & Aufgaben */
  function promoteHaradaToGoals(chartId, selection) {
    const chart = getHaradaChart(chartId);
    if (!chart) throw UserError('Harada-Board nicht gefunden.');
    if (!chart.mainGoal) throw UserError('Bitte zuerst ein Hauptziel eintragen.');
    let createdGoals = 0, createdTasks = 0;

    // 1) Hauptziel (Ebene 1) anlegen oder wiederverwenden
    let l1 = chart.linkedGoalId ? getGoal(chart.linkedGoalId) : null;
    if (!l1) {
      l1 = saveGoal({
        title: chart.mainGoal,
        targetDate: chart.targetDate,
        colorKey: chart.colorKey || 'deepTeal',
        parentId: null
      });
      chart.linkedGoalId = l1.id;
      createdGoals++;
    }

    // 2) Ausgewählte Säulen (Ebene 2) + Aktionen (Aufgaben)
    const selPillars = selection && selection.pillars ? selection.pillars : [];
    const selActions = selection && selection.actions ? selection.actions : [];

    selPillars.forEach((pi) => {
      const p = chart.pillars[pi];
      if (!p || !p.title) return;
      let g2 = p.linkedGoalId ? getGoal(p.linkedGoalId) : null;
      if (!g2) {
        g2 = saveGoal({ title: p.title, parentId: l1.id, targetDate: chart.targetDate });
        p.linkedGoalId = g2.id;
        createdGoals++;
      }
    });

    selActions.forEach((item) => {
      const p = chart.pillars[item.pi];
      const a = p && p.actions[item.ai];
      if (!a || !a.text) return;
      if (a.linkedTemplateId && getTemplate(a.linkedTemplateId)) return;
      // Ziel zuordnen: falls Säule bereits übernommen → Säule (Ebene 2), sonst Hauptziel (Ebene 1)
      let targetGoalId = (p.linkedGoalId && getGoal(p.linkedGoalId)) ? p.linkedGoalId : l1.id;
      const isRoutine = a.type === 'routine';
      const tpl = saveTemplate({
        title: a.text,
        goalId: targetGoalId,
        durationMinutes: 30,
        kind: isRoutine ? 'recurring' : 'single',
        scheduleType: isRoutine ? 'weekly_quota' : 'unscheduled',
        weeklyTargetCount: isRoutine ? 3 : null
      });
      a.linkedTemplateId = tpl.id;
      createdTasks++;
    });

    saveHaradaChart(chart);
    return { createdGoals: createdGoals, createdTasks: createdTasks };
  }

  /* ---------- Statistik ---------- */
  function goalTotals(goalId, includeChildren) {
    const ids = new Set([goalId]);
    if (includeChildren) childGoals(goalId, true, true).forEach((c) => ids.add(c.id));
    let minutes = 0, count = 0;
    S.blocks.forEach((b) => {
      if (b.status === 'done' && ids.has(b.goalId)) { minutes += b.durationMinutes; count++; }
    });
    return { minutes: minutes, count: count };
  }

  function weekStats(weekStartIso) {
    const dates = U.weekDates(weekStartIso);
    ensureFixedInstances(dates);
    const end = dates[6];
    const rows = new Map();
    const row = (key) => {
      if (!rows.has(key)) {
        const g = key === 'none' ? null : getGoal(key);
        rows.set(key, {
          id: key, title: g ? g.title : 'Ohne Ziel', color: goalColor(g ? g.id : null).bg,
          priority: g ? g.priority : null,
          archived: g ? g.status === 'archived' : false,
          done: 0, planned: 0, missed: 0, doneCount: 0, missedCount: 0, children: new Map()
        });
      }
      return rows.get(key);
    };
    let totalDone = 0, totalPlanned = 0, totalMissed = 0, doneCount = 0, missedCount = 0;
    S.blocks.forEach((b) => {
      if (b.date < weekStartIso || b.date > end || b.status === 'skipped') return;
      const root = rootGoalId(b.goalId) || 'none';
      const r = row(root);
      if (b.status === 'done') { r.done += b.durationMinutes; r.doneCount++; totalDone += b.durationMinutes; doneCount++; }
      else if (b.status === 'missed') { r.missed += b.durationMinutes; r.missedCount++; totalMissed += b.durationMinutes; missedCount++; }
      else { r.planned += b.durationMinutes; totalPlanned += b.durationMinutes; }
      const g = getGoal(b.goalId);
      if (g && g.parentId && root !== 'none') {
        if (!r.children.has(g.id)) r.children.set(g.id, { id: g.id, title: g.title, color: goalColor(g.id).bg, done: 0, planned: 0, missed: 0 });
        const c = r.children.get(g.id);
        if (b.status === 'done') c.done += b.durationMinutes;
        else if (b.status === 'missed') c.missed += b.durationMinutes;
        else c.planned += b.durationMinutes;
      }
    });
    const order = goalOrderIndex();
    const list = Array.from(rows.values()).sort((a, b) => {
      const oa = a.id === 'none' ? 1e6 : (order.has(a.id) ? order.get(a.id) : 1e5);
      const ob = b.id === 'none' ? 1e6 : (order.has(b.id) ? order.get(b.id) : 1e5);
      return oa - ob;
    });
    list.forEach((r) => { r.children = Array.from(r.children.values()); });
    return {
      rows: list,
      totalDone: totalDone, totalPlanned: totalPlanned, totalMissed: totalMissed,
      doneCount: doneCount, missedCount: missedCount
    };
  }

  /* ---------- Einstellungen ---------- */
  function updateSettings(patch) {
    S.settings = normSettings(Object.assign({}, S.settings, patch));
    persist(DB.put('meta', { key: 'settings', value: S.settings }));
    emit('settings');
  }

  /* ---------- Backup ---------- */
  function exportData() {
    return {
      app: 'werkstatt-planer',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowStamp(),
      data: {
        goals: Array.from(S.goals.values()).map(U.clone),
        taskTemplates: Array.from(S.templates.values()).map(U.clone),
        timeBlocks: Array.from(S.blocks.values()).map(U.clone),
        blockedTimes: Array.from(S.blocked.values()).map(U.clone),
        haradaCharts: S.harada.map(U.clone),
        settings: U.clone(S.settings)
      }
    };
  }

  function validateBackup(obj) {
    const errors = [], warnings = [];
    const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
    if (!isObj(obj)) return { ok: false, errors: ['Kein gültiges JSON-Objekt.'], warnings: warnings };
    if (obj.app !== 'werkstatt-planer') errors.push('Keine Werkstatt-Planer-Sicherung.');
    if (typeof obj.schemaVersion !== 'number') errors.push('Feld „schemaVersion“ fehlt.');
    else if (obj.schemaVersion > SCHEMA_VERSION) errors.push('Neuere App-Version (Schema ' + obj.schemaVersion + ').');
    const d = obj.data;
    if (!isObj(d)) {
      errors.push('Feld „data“ fehlt.');
      return { ok: false, errors: errors, warnings: warnings };
    }
    ['goals', 'taskTemplates', 'timeBlocks', 'blockedTimes'].forEach((k) => {
      if (!Array.isArray(d[k])) errors.push('Liste „' + k + '“ fehlt.');
    });
    if (errors.length) return { ok: false, errors: errors, warnings: warnings };

    const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
    const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
    const check = (list, name, fn) => {
      const ids = new Set();
      list.forEach((it, i) => {
        const where = name + '[' + i + ']';
        if (!isObj(it)) { errors.push(where + ': kein Objekt'); return; }
        if (!isStr(it.id)) errors.push(where + ': „id“ fehlt');
        else if (ids.has(it.id)) errors.push(where + ': doppelte id');
        else ids.add(it.id);
        fn(it, where);
      });
      return ids;
    };
    const goalIds = check(d.goals, 'goals', (g, w) => {
      if (!isStr(g.title)) errors.push(w + ': „title“ fehlt');
      if (g.parentId != null && typeof g.parentId !== 'string') errors.push(w + ': „parentId“ ungültig');
      if (g.status != null && ['active', 'archived'].indexOf(g.status) < 0) errors.push(w + ': „status“ ungültig');
    });
    const tplIds = check(d.taskTemplates, 'taskTemplates', (t, w) => {
      if (!isStr(t.title)) errors.push(w + ': „title“ fehlt');
      if (['single', 'recurring'].indexOf(t.kind) < 0) errors.push(w + ': „kind“ ungültig');
      if (['unscheduled', 'fixed', 'weekly_quota'].indexOf(t.scheduleType) < 0) errors.push(w + ': „scheduleType“ ungültig');
      if (!isNum(t.durationMinutes) || t.durationMinutes <= 0) errors.push(w + ': „durationMinutes“ ungültig');
      if (t.scheduleType === 'fixed' && (!Array.isArray(t.fixedDays) || !isNum(t.fixedStartMinutes))) errors.push(w + ': feste Tage/Uhrzeit fehlen');
      if (t.scheduleType === 'weekly_quota' && !isNum(t.weeklyTargetCount)) errors.push(w + ': „weeklyTargetCount“ fehlt');
    });
    check(d.timeBlocks, 'timeBlocks', (b, w) => {
      if (!U.isISODate(b.date)) errors.push(w + ': „date“ ungültig');
      if (!isNum(b.startMinutes) || b.startMinutes < 0 || b.startMinutes >= 1440) errors.push(w + ': „startMinutes“ ungültig');
      if (!isNum(b.durationMinutes) || b.durationMinutes <= 0) errors.push(w + ': „durationMinutes“ ungültig');
      if (['planned', 'done', 'missed', 'skipped'].indexOf(b.status) < 0) errors.push(w + ': „status“ ungültig');
    });
    check(d.blockedTimes, 'blockedTimes', (b, w) => {
      if (typeof b.recurring !== 'boolean') errors.push(w + ': „recurring“ fehlt');
      else if (b.recurring && !Array.isArray(b.days)) errors.push(w + ': „days“ fehlt');
      else if (!b.recurring && !U.isISODate(b.date)) errors.push(w + ': „date“ ungültig');
      if (!isNum(b.startMinutes) || !isNum(b.durationMinutes)) errors.push(w + ': Zeitangaben fehlen');
    });
    if (errors.length) return { ok: false, errors: errors.slice(0, 12), errorCount: errors.length, warnings: warnings };

    const goals = d.goals.map(normGoal);
    const gmap = new Map(goals.map((g) => [g.id, g]));
    goals.forEach((g) => {
      if (g.parentId) {
        const p = gmap.get(g.parentId);
        if (!p || p.parentId || p.id === g.id) {
          warnings.push('Ziel ohne Elternziel → Ebene 1.');
          g.parentId = null;
        } else g.colorKey = p.colorKey;
      }
    });
    const templates = d.taskTemplates.map(normTemplate);
    templates.forEach((t) => {
      if (t.goalId && !goalIds.has(t.goalId)) { t.goalId = null; }
    });
    const occ = new Set();
    const blocks = [];
    d.timeBlocks.map(normBlock).forEach((b) => {
      if (b.taskTemplateId && !tplIds.has(b.taskTemplateId)) b.taskTemplateId = null;
      if (b.goalId && !goalIds.has(b.goalId)) b.goalId = null;
      if (b.occurrenceKey) {
        if (occ.has(b.occurrenceKey)) return;
        occ.add(b.occurrenceKey);
      }
      blocks.push(b);
    });
    const blocked = d.blockedTimes.map(normBlocked);
    const haradaCharts = Array.isArray(d.haradaCharts) ? d.haradaCharts.map(normHarada) : [];
    return {
      ok: true, errors: [], warnings: warnings,
      exportedAt: obj.exportedAt || null,
      data: {
        goals: goals, taskTemplates: templates, timeBlocks: blocks,
        blockedTimes: blocked, haradaCharts: haradaCharts, settings: normSettings(d.settings)
      },
      summary: { goals: goals.length, taskTemplates: templates.length, timeBlocks: blocks.length, blockedTimes: blocked.length }
    };
  }

  async function replaceEverything(data, settings) {
    const payload = {
      goals: data.goals || [],
      taskTemplates: data.taskTemplates || [],
      timeBlocks: data.timeBlocks || [],
      blockedTimes: data.blockedTimes || [],
      meta: [
        { key: 'settings', value: normSettings(settings) },
        { key: 'initialized', value: true },
        { key: 'haradaCharts', value: (data.haradaCharts || []).map(normHarada) }
      ]
    };
    await DB.replaceAll(payload);
    loadInto(payload);
    S.initialized = true;
    emit('reset');
  }

  async function importBackup(validated) {
    const settings = Object.assign({}, validated.data.settings);
    await replaceEverything(validated.data, settings);
  }

  /* ---------- Demo-Daten ---------- */
  function buildDemo(today) {
    const id = () => U.uid();
    const ts = (n) => new Date(Date.now() - (100 - n) * 1000).toISOString();
    const g1 = normGoal({
      id: id(), parentId: null, colorKey: 'deepTeal', priority: 1, status: 'active', createdAt: ts(1), targetDate: '2030-01-01',
      title: 'Bis zum 01.10.2028 auf mind. 15 passende Stellen bewerben und bis 01.01.2030 eine unbefristete Zielrolle antreten.',
      description: ''
    });
    const g2 = normGoal({
      id: id(), parentId: g1.id, colorKey: 'deepTeal', status: 'active', createdAt: ts(2), targetDate: '2027-06-30',
      title: 'Weiterbildungen X und Y bis 30.06.2027 sehr gut absolvieren.',
      description: ''
    });
    const g3 = normGoal({
      id: id(), parentId: null, colorKey: 'moss', priority: 2, status: 'active', createdAt: ts(3), targetDate: '2027-03-31',
      title: 'Ausdauer aufbauen: 10 km unter 55 Minuten laufen.',
      description: ''
    });
    const T = (o, n) => normTemplate(Object.assign({ id: id(), createdAt: ts(10 + n), activeFrom: today, notes: '' }, o));
    const tSeminar = T({ goalId: g2.id, title: 'Live-Seminar Datenanalyse', durationMinutes: 90, kind: 'recurring', scheduleType: 'fixed', fixedDays: [1, 3], fixedStartMinutes: 18 * 60 + 30 }, 1);
    const tModul = T({ goalId: g2.id, title: 'Lernmodul durcharbeiten', durationMinutes: 60, kind: 'recurring', scheduleType: 'weekly_quota', weeklyTargetCount: 3 }, 2);
    const tPortale = T({ goalId: g1.id, title: 'Stellenportale sichten', durationMinutes: 30, kind: 'recurring', scheduleType: 'weekly_quota', weeklyTargetCount: 2 }, 3);
    const tCV = T({ goalId: g1.id, title: 'Lebenslauf aktualisieren', durationMinutes: 60, kind: 'single', scheduleType: 'unscheduled' }, 4);
    const tLauf = T({ goalId: g3.id, title: 'Grundlagenlauf 6 km', durationMinutes: 45, kind: 'recurring', scheduleType: 'weekly_quota', weeklyTargetCount: 3 }, 5);
    const tSteuer = T({ goalId: null, colorKey: 'ochre', title: 'Steuerunterlagen sortieren', durationMinutes: 30, kind: 'single', scheduleType: 'unscheduled' }, 6);
    const tRueck = T({ goalId: null, colorKey: 'olive', title: 'Wochenrückblick', durationMinutes: 30, kind: 'recurring', scheduleType: 'fixed', fixedDays: [6], fixedStartMinutes: 18 * 60 }, 7);

    const yesterday = U.addDays(today, -1), tomorrow = U.addDays(today, 1);
    const B = (o) => normBlock(Object.assign({ id: id(), status: 'planned', isFixedInstance: false, occurrenceKey: null }, o));
    const blocks = [
      B({ taskTemplateId: tModul.id, title: tModul.title, goalId: g2.id, date: yesterday, startMinutes: 19 * 60, durationMinutes: 60, status: 'done' }),
      B({ taskTemplateId: tPortale.id, title: tPortale.title, goalId: g1.id, date: yesterday, startMinutes: 17 * 60 + 30, durationMinutes: 30, status: 'done' }),
      B({ taskTemplateId: tModul.id, title: tModul.title, goalId: g2.id, date: today, startMinutes: 17 * 60, durationMinutes: 60 }),
      B({ taskTemplateId: tLauf.id, title: tLauf.title, goalId: g3.id, date: today, startMinutes: 19 * 60, durationMinutes: 45 }),
      B({ taskTemplateId: tCV.id, title: tCV.title, goalId: g1.id, date: tomorrow, startMinutes: 19 * 60, durationMinutes: 60 })
    ];
    const blocked = [
      normBlocked({ id: id(), title: 'Hauptjob', recurring: true, days: [0, 1, 2, 3, 4], startMinutes: 8 * 60, durationMinutes: 8 * 60 + 30 })
    ];
    return {
      goals: [g1, g2, g3],
      taskTemplates: [tSeminar, tModul, tPortale, tCV, tLauf, tSteuer, tRueck],
      timeBlocks: blocks,
      blockedTimes: blocked,
      haradaCharts: []
    };
  }

  async function resetAll(withDemo) {
    const data = withDemo ? buildDemo(U.todayISO()) : { goals: [], taskTemplates: [], timeBlocks: [], blockedTimes: [], haradaCharts: [] };
    const keep = { dayStartHour: S.settings.dayStartHour, dayEndHour: S.settings.dayEndHour };
    await replaceEverything(data, keep);
  }

  /* ---------- Init ---------- */
  async function init() {
    const res = await DB.init();
    loadInto(res.data);
    if (!S.initialized) {
      try {
        await resetAll(true);
      } catch (e) {
        console.error('[Store] Demo-Daten konnten nicht gespeichert werden', e);
        loadInto(Object.assign(buildDemo(U.todayISO()), { meta: [] }));
        S.initialized = true;
      }
    }
    return DB.mode;
  }

  const Store = {
    SCHEMA_VERSION, PALETTE, PALETTE_ORDER, STONE, S,
    init, on: (fn) => listeners.push(fn), emit,
    get settings() { return S.settings; },
    get pendingWrites() { return pending; },
    onPersistError: null,
    // Abfragen
    getGoal, l1Goals, childGoals, rootGoalId, goalActive, goalColor, taskColor, blockColor, colorFromKey, goalTitle, goalPriorityOf,
    getTemplate, templatesForGoal, templateUsable, blocksOn, blocksOfTemplate, blockedOn, occurrencesForTemplate, completedItems,
    getBlock: (id) => S.blocks.get(id) || null,
    allTemplates: () => Array.from(S.templates.values()).sort(byCreated),
    allBlocked: () => Array.from(S.blocked.values()).sort((a, b) => a.startMinutes - b.startMinutes),
    ensureFixedInstances, quotaInfo, trayItems, goalTotals, weekStats,
    // Aktionen
    placeFromTemplate, moveBlock, setBlockTime, setBlockStatus, returnToTray, deleteBlock, restoreBlocks, sweepDay,
    saveTemplate, setTemplateCompleted, toggleTemplateCompleted, archiveTemplate, deleteTemplate,
    saveGoal, setGoalPriorities, setGoalCompleted, archiveGoal, deleteGoal,
    saveBlockedTime, deleteBlockedTime,
    listHaradaCharts, getHaradaChart, saveHaradaChart, deleteHaradaChart, promoteHaradaToGoals, normHarada,
    updateSettings,
    exportData, validateBackup, importBackup, resetAll, buildDemo,
    _normBlock: normBlock
  };

  WP.Store = Store;
})(window.WP = window.WP || {});
