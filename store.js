/* LifePilot — cloud persistence layer.
   Real records, real CRUD, real derived statistics. Records live in the
   LifePilot SQL database (Cloudflare D1) behind a session-cookie API, so the
   same account and data work on every device. */

const Utils = (() => {
  const pad = n => String(n).padStart(2, '0');

  function ymd(d) {
    const x = d instanceof Date ? d : new Date(d);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  }
  function today() { return ymd(new Date()); }
  function parseDate(s) {
    if (!s) return null;
    const d = new Date(s.length <= 10 ? s + 'T00:00:00' : s);
    return isNaN(d.getTime()) ? null : d;
  }
  function addDays(s, n) {
    const d = parseDate(s) || new Date();
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  function daysUntil(s) {
    const d = parseDate(s); if (!d) return null;
    const t = parseDate(today());
    return Math.round((d - t) / 86400000);
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let dateStyle = 'DD MMM YYYY';
  function setDateStyle(s) { dateStyle = s || 'DD MMM YYYY'; }

  function fmtDate(s, style) {
    const d = parseDate(s); if (!d) return '—';
    if (style === 'long') return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    if (style === 'short') return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    if (style === 'month') return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    if (dateStyle === 'DD MMM') return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso); if (isNaN(d.getTime())) return '—';
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${fmtTime(d.toISOString())}`;
  }
  function fmtTime(iso) {
    if (!iso) return '';
    const d = iso.length > 10 ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return '';
    let h = d.getHours(); const m = d.getMinutes();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return `${h}:${pad(m)} ${ap}`;
  }
  function timeLabel(hhmm) {
    if (!hhmm) return '';
    const [h0, m] = hhmm.split(':').map(Number);
    const ap = h0 >= 12 ? 'PM' : 'AM';
    const h = h0 % 12 === 0 ? 12 : h0 % 12;
    return `${h}:${pad(m || 0)} ${ap}`;
  }
  function money(n, opts) {
    const num = Number(n) || 0;
    const dec = (opts && opts.decimals) ? 2 : 0;
    return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function relTime(iso) {
    const d = new Date(iso); if (isNaN(d.getTime())) return '';
    const diff = Date.now() - d.getTime();
    const mins = Math.round(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} hr${hrs > 1 ? 's' : ''} ago`;
    const days = Math.round(hrs / 24);
    if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`;
    return fmtDate(iso);
  }
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid(prefix) {
    return `${prefix || 'rec'}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
  function nowISO() { return new Date().toISOString(); }
  function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }
  function daysLabel(n) {
    if (n === null) return 'No date';
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    if (n < 0) return `${Math.abs(n)} days overdue`;
    return `in ${n} days`;
  }

  return { pad, ymd, today, parseDate, addDays, daysUntil, fmtDate, fmtDateTime, fmtTime, timeLabel, money, relTime, esc, uid, nowISO, plural, daysLabel, setDateStyle, MONTHS, DAYS };
})();

const Store = (() => {
  const COLLECTIONS = ['users', 'tasks', 'documents', 'bills', 'reminders', 'events', 'logs', 'approvals', 'notifications', 'automations'];
  const API = '/api';

  const db = blank();
  let currentUserId = null;
  let syncTimer = null;
  let syncing = false;
  let syncQueued = false;

  function blank() {
    const o = { version: 2, files: {} };
    COLLECTIONS.forEach(c => { o[c] = []; });
    return o;
  }
  function resetCache() {
    const fresh = blank();
    COLLECTIONS.forEach(c => { db[c] = fresh[c]; });
    db.files = {};
  }

  async function request(path, opts) {
    opts = opts || {};
    let res;
    try {
      res = await fetch(API + path, {
        method: opts.method || 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: opts.body ? { 'Content-Type': 'application/json' } : {},
        body: opts.body ? JSON.stringify(opts.body) : undefined
      });
    } catch (e) {
      throw new Error('LifePilot cannot reach its server. Check your connection and try again.');
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      const err = new Error(data.error || 'The server could not complete that request.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function user() {
    if (!currentUserId) return null;
    return db.users.find(u => u.id === currentUserId) || null;
  }

  /* Replaces the in-memory cache with one user's server state. */
  function hydrate(u, state) {
    const fresh = blank();
    COLLECTIONS.forEach(c => { db[c] = fresh[c]; });
    db.files = {};
    db.users = [u];
    currentUserId = u.id;
    const collections = (state && state.collections) || {};
    COLLECTIONS.forEach(c => {
      if (c === 'users') return;
      db[c] = Array.isArray(collections[c]) ? collections[c] : [];
    });
    (state && state.files || []).forEach(f => { db.files[f.id] = Object.assign({ userId: u.id }, f); });
  }

  /* Called once when a page loads: restores the session and loads the records. */
  async function init() {
    const session = await request('/session');
    if (!session.user) { currentUserId = null; resetCache(); return null; }
    const state = await request('/state');
    hydrate(session.user, state);
    return user();
  }

  function snapshot() {
    const u = user();
    const collections = {};
    COLLECTIONS.forEach(c => {
      if (c === 'users') return;
      collections[c] = u ? db[c].filter(r => r.userId === u.id) : [];
    });
    return {
      profile: u ? { name: u.name, avatar: u.avatar || null, settings: u.settings || {} } : null,
      collections
    };
  }

  /* Every mutation schedules a cloud save; writes are debounced and retried. */
  function scheduleSync() {
    if (!currentUserId) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { syncTimer = null; flush(); }, 300);
  }
  async function flush() {
    if (!currentUserId) return;
    if (syncing) { syncQueued = true; return; }
    syncing = true;
    try {
      await request('/state', { method: 'POST', body: snapshot() });
    } catch (e) {
      console.warn('[LifePilot] cloud save failed, retrying', e);
      if (e.status === 401) { currentUserId = null; location.replace('auth.html'); return; }
      setTimeout(() => { if (currentUserId) flush(); }, 4000);
    } finally {
      syncing = false;
      if (syncQueued) { syncQueued = false; flush(); }
    }
  }
  function persist() { scheduleSync(); }

  /* Saves immediately and resolves once the cloud write finished (or failed). */
  async function syncNow() {
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    await flush();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      if (!currentUserId || !syncTimer) return;
      clearTimeout(syncTimer);
      syncTimer = null;
      try {
        fetch(API + '/state', {
          method: 'POST', keepalive: true, credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snapshot())
        });
      } catch (e) { /* the page is already unloading */ }
    });
  }

  /* ---------------- auth (real server accounts) ---------------- */
  async function signup({ name, email, password }) {
    name = (name || '').trim();
    email = (email || '').trim().toLowerCase();
    if (name.length < 2) throw new Error('Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Please enter a valid email address.');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');
    const data = await request('/signup', { method: 'POST', body: { name, email, password } });
    hydrate(data.user, { collections: {} });
    seedAutomations(currentUserId);
    await syncNow();
    return user();
  }

  async function login({ email, password }) {
    email = (email || '').trim().toLowerCase();
    if (!email || !password) throw new Error('Enter your email and password.');
    const data = await request('/login', { method: 'POST', body: { email, password } });
    const state = await request('/state');
    hydrate(data.user, state);
    return user();
  }

  async function loginDemo() {
    const data = await request('/demo', { method: 'POST', body: {} });
    const state = await request('/state');
    hydrate(data.user, state);
    const hasData = COLLECTIONS.some(c => c !== 'users' && db[c].length);
    if (!hasData) { seedAutomations(currentUserId); seedDemoData(currentUserId); }
    await syncNow();
    return user();
  }

  async function logout() {
    try { await request('/logout', { method: 'POST' }); } catch (e) { /* sign out locally anyway */ }
    currentUserId = null;
    resetCache();
  }

  function defaultSettings() {
    return {
      theme: 'dark',
      language: 'en-IN',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      dateFormat: 'DD MMM YYYY',
      emailNotifications: false,
      browserNotifications: false,
      reminderDefaults: [7, 3, 1, 0],
      aiPermissionCreate: true,
      aiPermissionDelete: false,
      aiPermissionPayment: false,
      briefingTime: '08:00'
    };
  }

  async function updateUser(patch) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    const data = await request('/account/profile', {
      method: 'POST',
      body: {
        name: patch.name === undefined ? u.name : patch.name,
        email: patch.email === undefined ? u.email : patch.email,
        avatar: patch.avatar === undefined ? u.avatar : patch.avatar
      }
    });
    u.name = data.user.name;
    u.email = data.user.email;
    u.avatar = data.user.avatar;
    return u;
  }
  function updateSettings(patch) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    u.settings = Object.assign({}, u.settings, patch);
    persist();
    return u.settings;
  }
  async function changePassword(current, next) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    if (!next || next.length < 6) throw new Error('New password must be at least 6 characters.');
    await request('/account/password', { method: 'POST', body: { current: current || '', next } });
  }

  /* ---------------- generic CRUD ---------------- */
  function all(col) {
    const u = user();
    if (!u) return [];
    return db[col].filter(r => r.userId === u.id);
  }
  function find(col, id) {
    const u = user(); if (!u) return null;
    return db[col].find(r => r.id === id && r.userId === u.id) || null;
  }
  function create(col, data) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    const rec = Object.assign({ id: Utils.uid(col.slice(0, 3)), userId: u.id, createdAt: Utils.nowISO(), updatedAt: Utils.nowISO() }, data);
    db[col].push(rec);
    persist();
    return rec;
  }
  function update(col, id, patch) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    const rec = db[col].find(r => r.id === id && r.userId === u.id);
    if (!rec) throw new Error('That record no longer exists.');
    Object.assign(rec, patch, { updatedAt: Utils.nowISO() });
    persist();
    return rec;
  }
  function remove(col, id) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    const i = db[col].findIndex(r => r.id === id && r.userId === u.id);
    if (i < 0) throw new Error('That record no longer exists.');
    db[col].splice(i, 1);
    persist();
  }

  /* ---------------- files (private cloud storage) ---------------- */
  async function saveFile(fileData) {
    const u = user(); if (!u) throw new Error('You are signed out.');
    const data = await request('/files', { method: 'POST', body: fileData });
    const rec = Object.assign({ userId: u.id }, data.file);
    db.files[rec.id] = rec;
    return rec.id;
  }
  function getFile(id) { return db.files[id] || null; }
  function fileUrl(id) { return `${API}/files/${encodeURIComponent(id)}`; }
  function deleteFile(id) {
    if (db.files[id]) delete db.files[id];
    request(`/files/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(e => console.warn('[LifePilot] file delete failed', e));
  }
  function storageBytes() {
    try { return new Blob([JSON.stringify(snapshot())]).size; } catch (e) { return 0; }
  }

  /* ---------------- activity log / notifications / approvals ---------------- */
  function log(entry) {
    const u = user();
    return create('logs', Object.assign({
      action: 'Action',
      detail: '',
      status: 'completed',
      approval: 'not_required',
      relatedType: null,
      relatedId: null,
      relatedLabel: null,
      error: null
    }, entry));
  }
  function notify(entry) {
    const u = user(); if (!u) return null;
    if (entry.key && db.notifications.some(n => n.userId === u.id && n.key === entry.key)) return null;
    return create('notifications', Object.assign({ key: null, kind: 'info', read: false }, entry));
  }
  function markAllRead() {
    const u = user(); if (!u) return;
    db.notifications.forEach(n => { if (n.userId === u.id) n.read = true; });
    persist();
  }
  function unreadCount() { return all('notifications').filter(n => !n.read).length; }

  function syncNotifications() {
    const u = user(); if (!u) return;
    all('bills').forEach(b => {
      if (b.status === 'paid') return;
      const d = Utils.daysUntil(b.dueDate);
      if (d === null) return;
      if (d < 0) notify({ key: `bill_overdue_${b.id}`, kind: 'error', title: `${b.title} is overdue`, body: `${Utils.money(b.amount)} was due ${Utils.fmtDate(b.dueDate)}. Mark it paid from Bills & Payments.` });
      else if (d <= 3) notify({ key: `bill_soon_${b.id}_${d}`, kind: 'warn', title: `${b.title} due ${Utils.daysLabel(d).toLowerCase()}`, body: `${Utils.money(b.amount)} is due on ${Utils.fmtDate(b.dueDate)}.` });
    });
    all('tasks').forEach(t => {
      if (t.status === 'completed' || !t.dueDate) return;
      const d = Utils.daysUntil(t.dueDate);
      if (d !== null && d < 0) notify({ key: `task_overdue_${t.id}`, kind: 'error', title: `Overdue: ${t.title}`, body: `This task was due ${Utils.fmtDate(t.dueDate)}.` });
      else if (d === 0) notify({ key: `task_today_${t.id}`, kind: 'warn', title: `Due today: ${t.title}`, body: 'This task is scheduled for today.' });
    });
    all('documents').forEach(doc => {
      const dateStr = doc.renewalDate || doc.dueDate;
      if (!dateStr) return;
      const d = Utils.daysUntil(dateStr);
      if (d !== null && d >= 0 && d <= 30) notify({ key: `doc_expiry_${doc.id}_${d}`, kind: 'warn', title: `${doc.title} needs attention`, body: `${doc.renewalDate ? 'Renews' : 'Due'} ${Utils.fmtDate(dateStr)} (${Utils.daysLabel(d).toLowerCase()}).` });
    });
    all('reminders').forEach(r => {
      if (r.status === 'done' || r.status === 'dismissed') return;
      const d = Utils.daysUntil(r.dateTime);
      if (d !== null && d >= 0 && d <= 1) notify({ key: `reminder_${r.id}_${d}`, kind: 'info', title: r.title, body: `${Utils.fmtDate(r.dateTime)} ${Utils.timeLabel((r.dateTime || '').slice(11, 16) || '')}`.trim() });
    });
  }

  /* ---------------- automations ---------------- */
  const AUTOMATION_DEFS = [
    { key: 'document_processing', name: 'Document Processing', desc: 'Reads every uploaded bill or letter, extracts the key fields and prepares a task and reminder for your approval.', flow: ['Upload', 'Read text', 'Extract fields', 'You confirm', 'Task + reminder'] },
    { key: 'deadline_management', name: 'Deadline Management', desc: 'Watches confirmed deadlines and keeps a task plus a reminder chain in place so nothing slips.', flow: ['Deadline found', 'Create task', 'Schedule reminders', 'Update dashboard'] },
    { key: 'task_prioritization', name: 'Task Prioritisation', desc: 'Scores new tasks by deadline and type, then asks before changing priority on something important.', flow: ['New task', 'Score urgency', 'Suggest priority', 'You approve'] },
    { key: 'daily_briefing', name: 'Morning Briefing', desc: 'Builds your briefing from live tasks, bills, events and renewals each time you open the dashboard.', flow: ['Read your data', 'Find risks', 'Rank priorities', 'Write briefing'] },
    { key: 'duplicate_detection', name: 'Duplicate Detection', desc: 'Compares a new upload against your library and asks before creating a second record or reminder.', flow: ['New upload', 'Compare records', 'Flag match', 'You decide'] }
  ];
  function seedAutomations(userId) {
    AUTOMATION_DEFS.forEach(def => {
      if (db.automations.some(a => a.userId === userId && a.key === def.key)) return;
      db.automations.push(Object.assign({
        id: Utils.uid('aut'), userId, enabled: true, runs: 0, lastRunAt: null, createdAt: Utils.nowISO()
      }, def));
    });
    persist();
  }
  function automation(key) { return all('automations').find(a => a.key === key) || null; }
  function toggleAutomation(key, enabled) {
    const a = automation(key);
    if (a) update('automations', a.id, { enabled });
    return a;
  }
  function bumpAutomation(key) {
    const a = automation(key);
    if (a) update('automations', a.id, { runs: (a.runs || 0) + 1, lastRunAt: Utils.nowISO() });
  }

  /* ---------------- demo data ---------------- */
  function seedDemoData(userId) {
    const T = Utils.today();
    const push = (col, arr) => arr.forEach(r => db[col].push(Object.assign({
      id: Utils.uid(col.slice(0, 3)), userId, createdAt: Utils.nowISO(), updatedAt: Utils.nowISO()
    }, r)));

    const tasks = [
      { title: 'Submit final project report', description: 'Upload the case-study PDF and the presentation deck to the college portal.', priority: 'urgent', status: 'todo', dueDate: Utils.addDays(T, 3), category: 'Study', source: 'manual', demo: true },
      { title: 'Pay electricity bill', description: 'BESCOM bill for November. Pay online before the due date.', priority: 'high', status: 'todo', dueDate: Utils.addDays(T, 5), category: 'Finance', source: 'document', demo: true },
      { title: 'Buy medicines', description: 'Pick up the prescription refill before the doctor visit.', priority: 'medium', status: 'in_progress', dueDate: Utils.addDays(T, 1), category: 'Health', source: 'manual', demo: true },
      { title: 'Renew health insurance', description: 'Compare the renewal premium and confirm the policy.', priority: 'high', status: 'todo', dueDate: Utils.addDays(T, 40), category: 'Finance', source: 'manual', demo: true },
      { title: 'Call bank about auto-debit', description: 'The electricity auto-debit failed last month.', priority: 'medium', status: 'todo', dueDate: Utils.addDays(T, -2), category: 'Finance', source: 'manual', demo: true },
      { title: 'Pay mobile postpaid bill', description: '₹599 monthly plan.', priority: 'high', status: 'todo', dueDate: Utils.addDays(T, -3), category: 'Finance', source: 'manual', demo: true },
      { title: 'Review monthly budget', description: 'Reconcile October spending.', priority: 'low', status: 'completed', dueDate: Utils.addDays(T, -6), category: 'Finance', source: 'manual', demo: true, completedAt: Utils.addDays(T, -6) },
      { title: 'Update resume', description: 'Add the freelance project and new certifications.', priority: 'low', status: 'todo', dueDate: Utils.addDays(T, 12), category: 'Career', source: 'manual', demo: true },
      { title: 'Submit college fee receipt', description: 'Semester fee receipt verification at the accounts desk.', priority: 'high', status: 'todo', dueDate: Utils.addDays(T, 8), category: 'Study', source: 'ai', demo: true }
    ];
    push('tasks', tasks);

    const bills = [
      { title: 'Electricity Bill', issuer: 'BESCOM', amount: 1250, dueDate: Utils.addDays(T, 5), status: 'unpaid', recurring: 'monthly', category: 'Utility', demo: true },
      { title: 'College Fee Payment', issuer: 'Sunrise Institute of Technology', amount: 5000, dueDate: Utils.addDays(T, 8), status: 'unpaid', recurring: 'none', category: 'Education', demo: true },
      { title: 'Internet Bill', issuer: 'FiberNet Broadband', amount: 799, dueDate: Utils.addDays(T, 10), status: 'unpaid', recurring: 'monthly', category: 'Utility', demo: true },
      { title: 'Mobile Postpaid Bill', issuer: 'AirTel', amount: 599, dueDate: Utils.addDays(T, -3), status: 'unpaid', recurring: 'monthly', category: 'Utility', demo: true },
      { title: 'Water Bill', issuer: 'City Water Board', amount: 420, dueDate: Utils.addDays(T, 18), status: 'unpaid', recurring: 'quarterly', category: 'Utility', demo: true },
      { title: 'Health Insurance Premium', issuer: 'SecureLife Insurance', amount: 8400, dueDate: Utils.addDays(T, 40), status: 'unpaid', recurring: 'yearly', category: 'Insurance', demo: true },
      { title: 'Electricity Bill (October)', issuer: 'BESCOM', amount: 1120, dueDate: Utils.addDays(T, -26), status: 'paid', recurring: 'monthly', category: 'Utility', demo: true, paidAt: Utils.addDays(T, -27) },
      { title: 'Internet Bill (October)', issuer: 'FiberNet Broadband', amount: 799, dueDate: Utils.addDays(T, -24), status: 'paid', recurring: 'monthly', category: 'Utility', demo: true, paidAt: Utils.addDays(T, -25) }
    ];
    push('bills', bills);

    const events = [
      { title: 'Doctor appointment', description: 'Dr. Rao — general check-up. Carry the prescription list.', start: `${T}T15:00`, end: `${T}T15:45`, location: 'Sunrise Clinic, Indiranagar', category: 'Health', demo: true },
      { title: 'Project review call', description: 'Walk through the final report with the mentor.', start: `${Utils.addDays(T, 1)}T11:00`, end: `${Utils.addDays(T, 1)}T11:30`, location: 'Google Meet', category: 'Study', demo: true },
      { title: 'College fee help desk', description: 'Fee receipt verification window.', start: `${Utils.addDays(T, 4)}T10:00`, end: `${Utils.addDays(T, 4)}T13:00`, location: 'Admin Block, Counter 3', category: 'Study', demo: true },
      { title: 'Team stand-up', description: 'Weekly freelance sync.', start: `${Utils.addDays(T, -1)}T09:30`, end: `${Utils.addDays(T, -1)}T09:50`, location: 'Slack huddle', category: 'Work', demo: true }
    ];
    push('events', events);

    const reminders = [
      { title: 'Pay electricity bill', category: 'bill', dateTime: `${Utils.addDays(T, 5)}T09:00`, offsets: [7, 3, 1, 0], repeat: 'none', status: 'active', linkedType: 'bill', linkedId: bills[0].id ? null : null, demo: true },
      { title: 'Doctor appointment at 3 PM', category: 'appointment', dateTime: `${Utils.addDays(T, 0)}T14:00`, offsets: [1, 0], repeat: 'none', status: 'active', linkedType: 'event', linkedId: null, demo: true },
      { title: 'Submit final project report', category: 'task', dateTime: `${Utils.addDays(T, 3)}T08:00`, offsets: [3, 1, 0], repeat: 'none', status: 'active', linkedType: 'task', linkedId: null, demo: true },
      { title: 'Internet bill due', category: 'bill', dateTime: `${Utils.addDays(T, 10)}T09:00`, offsets: [3, 1, 0], repeat: 'monthly', status: 'active', linkedType: 'bill', linkedId: null, demo: true },
      { title: 'Passport renewal window opens', category: 'document', dateTime: `${Utils.addDays(T, 30)}T09:00`, offsets: [30, 7, 1], repeat: 'none', status: 'active', linkedType: 'document', linkedId: null, demo: true },
      { title: 'Snoozed: review monthly budget', category: 'custom', dateTime: `${Utils.addDays(T, 2)}T19:00`, offsets: [1, 0], repeat: 'none', status: 'snoozed', linkedType: null, linkedId: null, demo: true }
    ];
    push('reminders', reminders);

    const documents = [
      {
        title: 'Electricity Bill — November', category: 'Utility', issuer: 'BESCOM', amount: 1250,
        dueDate: Utils.addDays(T, 5), renewalDate: null, issueDate: Utils.addDays(T, -6),
        notes: '212 kWh consumed. Late fee of ₹50 applies after the due date.',
        instructions: 'Pay before the due date to avoid a late payment fee.',
        status: 'confirmed', fileName: 'bescom-bill-november.txt', fileType: 'text/plain', fileSize: 684, demo: true,
        extractedText: 'BESCOM — Bangalore Electricity Supply Company Limited\nElectricity Bill / Tax Invoice\nConsumer: Aarav Mehta\nAccount No: 4432-8891\nBill Date: ' + Utils.fmtDate(Utils.addDays(T, -6)) + '\nDue Date: ' + Utils.fmtDate(Utils.addDays(T, 5)) + '\nUnits consumed: 212 kWh\nAmount Payable: ₹1,250\nPay before the due date to avoid a late payment fee of ₹50.'
      },
      {
        title: 'Water Bill — review needed', category: 'Utility', issuer: 'City Water Board', amount: 420,
        dueDate: Utils.addDays(T, 18), renewalDate: null, issueDate: null,
        notes: 'The upload was blurry — confirm the amount and due date before saving.',
        instructions: '', status: 'needs_review', fileName: 'water-bill.png', fileType: 'image/png', fileSize: 184320, demo: true,
        extractedText: 'CITY WATER BOARD\nQuarterly water charges\nAmount: ₹420\nDue: ' + Utils.fmtDate(Utils.addDays(T, 18))
      }
    ];
    push('documents', documents);

    const logs = [
      { action: 'Document processed', detail: 'Read “Electricity Bill — November” and extracted the amount and due date.', status: 'completed', approval: 'approved', relatedType: 'document', relatedLabel: 'Electricity Bill — November', createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString() },
      { action: 'Task created', detail: 'Added “Pay electricity bill” from a confirmed document.', status: 'completed', approval: 'approved', relatedType: 'task', relatedLabel: 'Pay electricity bill', createdAt: new Date(Date.now() - 1000 * 60 * 11).toISOString() },
      { action: 'Reminder scheduled', detail: 'Reminder chain created at 7, 3, 1 and 0 days before the electricity bill due date.', status: 'completed', approval: 'approved', relatedType: 'reminder', relatedLabel: 'Pay electricity bill', createdAt: new Date(Date.now() - 1000 * 60 * 10).toISOString() },
      { action: 'Priority suggestion', detail: 'Suggested raising “Call bank about auto-debit” to Urgent because it is already overdue.', status: 'pending_approval', approval: 'pending', relatedType: 'task', relatedLabel: 'Call bank about auto-debit', createdAt: new Date(Date.now() - 1000 * 60 * 48).toISOString() },
      { action: 'Duplicate check', detail: 'Compared “Water Bill — review needed” with the existing library. No duplicate found.', status: 'completed', approval: 'not_required', relatedType: 'document', relatedLabel: 'Water Bill — review needed', createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString() },
      { action: 'Document extraction', detail: 'Could not read a due date from an uploaded image. Asked the user to enter it manually.', status: 'failed', approval: 'not_required', relatedType: 'document', relatedLabel: 'Unknown upload', error: 'Due date not found in the extracted text.', createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString() }
    ];
    logs.forEach(l => db.logs.push(Object.assign({ id: Utils.uid('log'), userId, updatedAt: l.createdAt }, l)));

    const callTask = tasks[4];
    db.approvals.push(Object.assign({
      id: Utils.uid('apr'), userId, createdAt: Utils.nowISO(), updatedAt: Utils.nowISO(),
      kind: 'priority_change', title: 'Raise “Call bank about auto-debit” to Urgent',
      reason: 'This task is 2 days overdue and blocks the electricity auto-debit fix.',
      status: 'pending', payload: { taskTitle: callTask.title, suggestedPriority: 'urgent', matchedTaskId: null }
    }));

    persist();
  }

  function resetDemo() {
    const u = user(); if (!u) return;
    COLLECTIONS.forEach(c => {
      if (c === 'users') return;
      db[c] = db[c].filter(r => r.userId !== u.id);
    });
    Object.keys(db.files).forEach(fid => { if (db.files[fid].userId === u.id) delete db.files[fid]; });
    seedAutomations(u.id);
    seedDemoData(u.id);
    persist();
  }

  function clearUserData() {
    const u = user(); if (!u) return;
    COLLECTIONS.forEach(c => {
      if (c === 'users') return;
      db[c] = db[c].filter(r => r.userId !== u.id);
    });
    Object.keys(db.files).forEach(fid => { if (db.files[fid].userId === u.id) delete db.files[fid]; });
    persist();
  }

  async function deleteAccount() {
    if (!user()) throw new Error('You are signed out.');
    await request('/account/delete', { method: 'POST' });
    currentUserId = null;
    resetCache();
  }

  function exportData() {
    const u = user(); if (!u) return null;
    const payload = { exportedAt: Utils.nowISO(), account: { name: u.name, email: u.email, createdAt: u.createdAt }, settings: u.settings };
    COLLECTIONS.forEach(c => { if (c !== 'users') payload[c] = all(c); });
    return payload;
  }

  return {
    init, syncNow, user, signup, login, loginDemo, logout,
    updateUser, updateSettings, changePassword, defaultSettings,
    all, find, create, update, remove,
    saveFile, getFile, fileUrl, deleteFile, storageBytes,
    log, notify, markAllRead, unreadCount, syncNotifications,
    automation, toggleAutomation, bumpAutomation, AUTOMATION_DEFS,
    seedDemoData, resetDemo, clearUserData, deleteAccount, exportData,
    _raw: () => db
  };
})();
