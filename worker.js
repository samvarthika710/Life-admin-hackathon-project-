/* LifePilot server
   - Accounts: email + password, PBKDF2-SHA256 hashed, HTTP-only session cookies
   - Records: Cloudflare D1 (SQL) table `records`, one row per task/document/...
   - Files:   Cloudflare R2 bucket (binding FILES), metadata in D1 table `files`
   - Everything is scoped to the signed-in user on the server. */

const SESSION_COOKIE = 'lp_session';
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 20000;
const MAX_STATE_BYTES = 2 * 1024 * 1024;
const MAX_FILE_BYTES = 3 * 1024 * 1024;
const COLLECTIONS = ['tasks', 'documents', 'bills', 'reminders', 'events', 'logs', 'approvals', 'notifications', 'automations'];

let schemaReady = null;

function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        avatar TEXT,
        demo INTEGER NOT NULL DEFAULT 0,
        settings TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS records (
        user_id TEXT NOT NULL,
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, collection, id)
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT,
        type TEXT,
        size INTEGER,
        created_at TEXT NOT NULL
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS email_jobs (
        user_id TEXT NOT NULL,
        job_key TEXT NOT NULL,
        provider_id TEXT,
        send_at TEXT NOT NULL,
        signature TEXT,
        status TEXT NOT NULL DEFAULT 'scheduled',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, job_key)
      )`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS email_status (
        user_id TEXT PRIMARY KEY,
        last_error TEXT,
        last_success_at TEXT,
        updated_at TEXT NOT NULL
      )`),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_records_user ON records(user_id)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_files_user ON files(user_id)')
    ]).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

/* ---------------- small helpers ---------------- */
const enc = new TextEncoder();

function json(data, status, extraHeaders) {
  const headers = new Headers(extraHeaders || {});
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status: status || 200, headers });
}

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function randomHex(bytes) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(buf).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeParse(text, fallback) {
  try { return JSON.parse(text); } catch (e) { return fallback; }
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function sessionCookie(token, url, maxAge) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  return origin === url.origin;
}

/* ---------------- passwords ---------------- */
async function hashPassword(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: iterations, hash: 'SHA-256' },
    key,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

async function createPasswordHash(password) {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]) || PBKDF2_ITERATIONS;
  const candidate = await hashPassword(String(password || ''), parts[2], iterations);
  return constantTimeEqual(candidate, parts[3]);
}

/* ---------------- users and sessions ---------------- */
function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatar: row.avatar || null,
    demo: !!row.demo,
    createdAt: row.created_at,
    settings: safeParse(row.settings, null)
  };
}

const DEFAULT_SETTINGS = {
  theme: 'dark',
  language: 'en-IN',
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD MMM YYYY',
  emailNotifications: false,
  browserNotifications: false,
  reminderDefaults: [7, 3, 1, 0],
  aiPermissionCreate: true,
  aiPermissionDelete: false,
  aiPermissionPayment: false,
  briefingTime: '08:00'
};

async function createSession(env, userId, url) {
  const token = randomHex(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now.toISOString()),
    env.DB.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)')
      .bind(token, userId, now.toISOString(), expires.toISOString())
  ]);
  return { cookie: sessionCookie(token, url, SESSION_DAYS * 86400), token };
}

async function currentSession(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'
  ).bind(token, new Date().toISOString()).first();
  if (!row) return null;
  return { token, user: row };
}

async function requireUser(request, env) {
  const session = await currentSession(request, env);
  if (!session) throw fail(401, 'Please sign in again.');
  return session;
}

function readBody(request, limit) {
  return request.text().then((text) => {
    if (!text) return {};
    if (text.length > limit) throw fail(413, 'That request is too large.');
    const parsed = safeParse(text, null);
    if (!parsed || typeof parsed !== 'object') throw fail(400, 'Invalid request body.');
    return parsed;
  });
}

/* ---------------- records ---------------- */
function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function runStatements(env, statements) {
  for (const part of chunk(statements, 40)) {
    if (part.length) await env.DB.batch(part);
  }
}

async function saveState(env, user, body) {
  const collections = body.collections;
  if (!collections || typeof collections !== 'object') throw fail(400, 'Missing collections.');

  const statements = [];
  const deleteStmts = [];
  const insertStmts = [];
  const now = new Date().toISOString();

  for (const name of COLLECTIONS) {
    deleteStmts.push(env.DB.prepare('DELETE FROM records WHERE user_id = ? AND collection = ?').bind(user.id, name));
    const rows = Array.isArray(collections[name]) ? collections[name] : [];
    if (rows.length > 5000) throw fail(413, 'Too many records in one collection.');
    for (const rec of rows) {
      if (!rec || typeof rec !== 'object' || !rec.id) continue;
      const data = JSON.stringify(rec);
      insertStmts.push(
        env.DB.prepare('INSERT OR REPLACE INTO records (user_id, collection, id, data, updated_at) VALUES (?,?,?,?,?)')
          .bind(user.id, name, String(rec.id), data, rec.updatedAt || rec.createdAt || now)
      );
    }
  }

  const profile = body.profile;
  if (profile && typeof profile === 'object') {
    const name = String(profile.name || user.name).trim().slice(0, 120);
    if (name.length >= 2) {
      statements.push(
        env.DB.prepare('UPDATE users SET name = ?, avatar = ?, settings = ?, updated_at = ? WHERE id = ?')
          .bind(name, profile.avatar ? String(profile.avatar).slice(0, 200000) : null, JSON.stringify(profile.settings || {}), now, user.id)
      );
    }
  }

  const all = deleteStmts.concat(statements, insertStmts);
  /* One atomic batch so a reader never sees a half-written workspace. */
  if (all.length <= 900) {
    await env.DB.batch(all);
  } else {
    await runStatements(env, all);
  }
  return { savedAt: now };
}

async function loadState(env, user) {
  const [rows, files] = await Promise.all([
    env.DB.prepare('SELECT collection, data FROM records WHERE user_id = ?').bind(user.id).all(),
    env.DB.prepare('SELECT id, name, type, size, created_at FROM files WHERE user_id = ?').bind(user.id).all()
  ]);
  const collections = {};
  COLLECTIONS.forEach((name) => { collections[name] = []; });
  for (const row of (rows.results || [])) {
    const record = safeParse(row.data, null);
    if (record && collections[row.collection]) collections[row.collection].push(record);
  }
  return {
    collections,
    files: (files.results || []).map((f) => ({
      id: f.id, name: f.name, type: f.type, size: f.size, createdAt: f.created_at
    }))
  };
}

/* ---------------- email reminders ----------------
   Resend holds each reminder and sends it at the scheduled time, so emails
   arrive even when nobody has the site open. Jobs are stored in D1 so edits,
   paid bills and completed tasks cancel or reschedule the right email. */

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function emailConfig(env) {
  return {
    apiKey: env.RESEND_API_KEY || '',
    from: env.EMAIL_FROM || 'LifePilot <onboarding@resend.dev>',
    baseUrl: (env.RESEND_BASE_URL || 'https://api.resend.com').replace(/\/+$/, ''),
    siteUrl: (env.SITE_URL || 'https://lifepilot-9dp4k1.freebuff.site').replace(/\/+$/, '')
  };
}

async function sendEmail(env, { to, subject, html, text, scheduledAt }) {
  const config = emailConfig(env);
  const payload = { from: config.from, to: [to], subject, html, text };
  if (scheduledAt) payload.scheduled_at = scheduledAt;
  const res = await fetch(`${config.baseUrl}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = safeParse(await res.text(), {});
  if (!res.ok) throw new Error(data.message || data.error || `The email service returned ${res.status}.`);
  if (!data.id) throw new Error('The email service did not confirm the message.');
  return data.id;
}

async function cancelEmail(env, providerId) {
  const config = emailConfig(env);
  const res = await fetch(`${config.baseUrl}/emails/${encodeURIComponent(providerId)}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}` }
  });
  if (!res.ok) throw new Error(`Cancel returned ${res.status}.`);
  return true;
}

function addDaysStr(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* 09:00 in the user's own timezone, expressed as a UTC timestamp. */
function nineAmLocal(dateStr, timeZone) {
  let guess = Date.parse(`${dateStr}T09:00:00Z`);
  const zone = timeZone || 'UTC';
  for (let i = 0; i < 3; i++) {
    let parts;
    try {
      parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date(guess));
    } catch (e) {
      return Date.parse(`${dateStr}T09:00:00Z`);
    }
    const hour = Number((parts.find((p) => p.type === 'hour') || {}).value || 0);
    const minute = Number((parts.find((p) => p.type === 'minute') || {}).value || 0);
    const diff = 9 * 60 - (hour * 60 + minute);
    if (diff === 0) break;
    guess += diff * 60000;
  }
  return guess;
}

function emailDateLabel(dateStr) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(`${dateStr}T00:00:00Z`));
  } catch (e) {
    return dateStr;
  }
}

function emailMoney(value) {
  try { return '\u20B9' + Number(value).toLocaleString('en-IN'); } catch (e) { return '\u20B9' + Number(value); }
}

function emailShell({ heading, intro, rows, ctaUrl, ctaLabel, footnote }) {
  const rowsHtml = rows.map(([label, value]) => `<tr><td style="padding:7px 0;color:#94A3B8;font-size:13px">${escapeHtml(label)}</td><td style="padding:7px 0;color:#E2E8F0;font-size:13px;text-align:right;font-weight:600">${escapeHtml(value)}</td></tr>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#0B1020;padding:24px 12px;font-family:Inter,-apple-system,Segoe UI,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#151B2D;border:1px solid #26304A;border-radius:14px">
    <tr><td style="padding:20px 24px;border-bottom:1px solid #26304A">
      <span style="display:inline-block;width:22px;height:22px;border-radius:7px;background:#8B5CF6;vertical-align:middle"></span>
      <b style="color:#F8FAFC;font-size:15px;margin-left:8px;vertical-align:middle">LifePilot</b>
    </td></tr>
    <tr><td style="padding:24px">
      <h1 style="margin:0 0 8px;color:#F8FAFC;font-size:20px;line-height:1.35">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 18px;color:#94A3B8;font-size:14px;line-height:1.65">${escapeHtml(intro)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #26304A;border-bottom:1px solid #26304A;margin-bottom:20px">${rowsHtml}</table>
      <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#8B5CF6;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:9px">${escapeHtml(ctaLabel)}</a>
    </td></tr>
    <tr><td style="padding:16px 24px;border-top:1px solid #26304A;color:#64748B;font-size:11.5px;line-height:1.7">
      ${escapeHtml(footnote)}<br>You receive this because email reminders are on for your LifePilot account. Turn them off in Settings \u2192 Notifications.
    </td></tr>
  </table></body></html>`;
}

/* Decides which emails should exist right now. Pure so it can be tested. */
export function planEmailJobs(user, collections, nowMs) {
  const settings = user.settings || {};
  const leads = (Array.isArray(settings.reminderDefaults) ? settings.reminderDefaults : [7, 3, 1, 0])
    .map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 30);
  const leadSet = Array.from(new Set(leads.length ? leads : [0]));
  const items = [];

  (collections.bills || []).forEach((b) => {
    if (!b || !b.dueDate || b.status === 'paid') return;
    items.push({ kind: 'bill', id: b.id, title: b.title || 'Bill', date: b.dueDate, amount: b.amount, issuer: b.issuer, label: 'Bill due' });
  });
  (collections.tasks || []).forEach((t) => {
    if (!t || !t.dueDate || t.status === 'completed') return;
    items.push({ kind: 'task', id: t.id, title: t.title || 'Task', date: t.dueDate, label: 'Deadline' });
  });
  (collections.documents || []).forEach((d) => {
    if (!d) return;
    const date = d.renewalDate || d.dueDate;
    if (!date) return;
    items.push({
      kind: 'doc', id: d.id, title: d.title || 'Document', date, amount: d.amount, issuer: d.issuer,
      label: d.renewalDate ? 'Renewal' : 'Document due'
    });
  });

  const horizon = 30 * 86400000;
  const jobs = {};
  for (const item of items) {
    const dateStr = String(item.date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    for (const lead of leadSet) {
      const sendAtMs = nineAmLocal(addDaysStr(dateStr, -lead), settings.timezone);
      if (!(sendAtMs > nowMs + 120000 && sendAtMs <= nowMs + horizon)) continue;
      const key = `${item.kind}:${item.id}:d${lead}`;
      jobs[key] = {
        key, lead, dateStr, item,
        sendAt: new Date(sendAtMs).toISOString(),
        signature: JSON.stringify([item.title, item.amount == null ? null : item.amount, item.issuer || null, dateStr, lead])
      };
    }
  }
  return jobs;
}

function buildReminderEmail(job, config) {
  const item = job.item;
  const when = job.lead === 0 ? 'today' : `in ${job.lead} day${job.lead === 1 ? '' : 's'}`;
  const verb = item.label === 'Renewal' ? 'renews' : 'is due';
  const heading = `${item.title} ${verb} ${when}`;
  const rows = [[item.label, emailDateLabel(job.dateStr)]];
  if (item.amount) rows.push(['Amount', emailMoney(item.amount)]);
  if (item.issuer) rows.push(['From', item.issuer]);
  rows.push(['Reminder', job.lead === 0 ? 'On the day' : `${job.lead} day${job.lead === 1 ? '' : 's'} before`]);
  const intro = item.kind === 'bill'
    ? `This is your ${job.lead === 0 ? 'final' : `${job.lead}-day`} reminder from LifePilot. Here are the details saved for this bill.`
    : `A ${item.label.toLowerCase()} in your LifePilot workspace is coming up. Here is what is saved for it.`;
  const ctaUrl = `${config.siteUrl}/app#${item.kind === 'bill' ? 'bills' : item.kind === 'task' ? 'tasks' : 'documents'}`;
  const html = emailShell({
    heading, intro, rows, ctaUrl,
    ctaLabel: 'Open LifePilot',
    footnote: 'Your records stay in your private LifePilot account.'
  });
  const text = [heading, '', item.label + ': ' + emailDateLabel(job.dateStr),
    item.amount ? 'Amount: ' + emailMoney(item.amount) : null,
    item.issuer ? 'From: ' + item.issuer : null,
    '', 'Open LifePilot: ' + ctaUrl].filter(Boolean).join('\n');
  return { subject: `LifePilot \u00B7 ${heading}`, html, text };
}

async function recordEmailResult(env, userId, error) {
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO email_status (user_id, last_error, last_success_at, updated_at) VALUES (?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET last_error = excluded.last_error,
    last_success_at = COALESCE(excluded.last_success_at, email_status.last_success_at), updated_at = excluded.updated_at`)
    .bind(userId, error || null, error ? null : now, now).run();
}

async function syncEmailJobs(env, user, collections) {
  const config = emailConfig(env);
  const settings = user.settings || {};
  const existingRows = await env.DB.prepare('SELECT job_key, provider_id, send_at, signature, status FROM email_jobs WHERE user_id = ?').bind(user.id).all();
  const existing = new Map((existingRows.results || []).map((r) => [r.job_key, r]));
  const active = !!config.apiKey && !user.demo && settings.emailNotifications === true;

  if (!active) {
    let canceled = 0;
    for (const row of existing.values()) {
      if (row.status !== 'scheduled' || !row.provider_id || canceled >= 20) continue;
      try { await cancelEmail(env, row.provider_id); canceled++; } catch (e) { /* already sent or gone */ }
    }
    if (existing.size) await env.DB.prepare('DELETE FROM email_jobs WHERE user_id = ?').bind(user.id).run();
    return { scheduled: 0, created: 0, canceled };
  }

  const desired = planEmailJobs(user, collections, Date.now());
  const nowIso = new Date().toISOString();
  let created = 0;
  let canceled = 0;
  let failed = 0;

  for (const [key, job] of Object.entries(desired)) {
    const row = existing.get(key);
    if (row && row.status === 'scheduled' && row.send_at === job.sendAt && row.signature === job.signature && row.provider_id) {
      existing.delete(key);
      continue;
    }
    if (created >= 20) continue;
    if (row && row.provider_id) {
      try { await cancelEmail(env, row.provider_id); canceled++; } catch (e) { /* already sent */ }
    }
    try {
      const email = buildReminderEmail(job, config);
      const id = await sendEmail(env, Object.assign({ to: user.email }, email, { scheduledAt: job.sendAt }));
      await env.DB.prepare(`INSERT OR REPLACE INTO email_jobs (user_id, job_key, provider_id, send_at, signature, status, updated_at)
        VALUES (?,?,?,?,?,?,?)`).bind(user.id, key, id, job.sendAt, job.signature, 'scheduled', nowIso).run();
      created++;
    } catch (err) {
      failed++;
      await recordEmailResult(env, user.id, err.message);
    }
    existing.delete(key);
  }

  for (const [key, row] of existing) {
    if (row.status === 'scheduled' && row.provider_id && canceled < 20) {
      try { await cancelEmail(env, row.provider_id); canceled++; } catch (e) { /* already sent */ }
    }
    await env.DB.prepare('DELETE FROM email_jobs WHERE user_id = ? AND job_key = ?').bind(user.id, key).run();
  }

  if (created && !failed) await recordEmailResult(env, user.id, null);
  return { scheduled: Object.keys(desired).length, created, canceled, failed };
}

async function handleEmailStatus(request, env) {
  const session = await requireUser(request, env);
  const config = emailConfig(env);
  const settings = safeParse(session.user.settings, {}) || {};
  const jobs = await env.DB.prepare("SELECT job_key, send_at FROM email_jobs WHERE user_id = ? AND status = 'scheduled' ORDER BY send_at ASC LIMIT 3").bind(session.user.id).all();
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM email_jobs WHERE user_id = ? AND status = 'scheduled'").bind(session.user.id).first();
  const status = await env.DB.prepare('SELECT last_error, last_success_at FROM email_status WHERE user_id = ?').bind(session.user.id).first();
  return json({
    configured: !!config.apiKey,
    from: config.from,
    email: session.user.email,
    demo: !!session.user.demo,
    enabled: settings.emailNotifications === true,
    reminderDefaults: Array.isArray(settings.reminderDefaults) ? settings.reminderDefaults : [7, 3, 1, 0],
    timezone: settings.timezone || 'Asia/Kolkata',
    scheduledCount: count ? count.n : 0,
    next: (jobs.results || []).map((j) => j.send_at),
    lastError: status ? status.last_error : null,
    lastSuccessAt: status ? status.last_success_at : null
  });
}

async function handleEmailTest(request, env) {
  const session = await requireUser(request, env);
  const config = emailConfig(env);
  if (!config.apiKey) throw fail(503, 'Email reminders are not switched on yet, so a test email cannot be sent.');
  if (session.user.demo) throw fail(400, 'Demo accounts use a placeholder email address. Create a real account to receive email reminders.');
  try {
    const id = await sendEmail(env, {
      to: session.user.email,
      subject: 'LifePilot \u00B7 test reminder email',
      html: emailShell({
        heading: 'Email reminders are working',
        intro: 'This is a test from your LifePilot settings. Real reminders arrive 7, 3, 1 and 0 days before a bill, deadline or renewal.',
        rows: [['Sent to', session.user.email], ['Next step', 'Open Settings \u2192 Notifications to choose the advance notice.']],
        ctaUrl: `${config.siteUrl}/app#settings`,
        ctaLabel: 'Open LifePilot settings',
        footnote: 'No action is needed for this test message.'
      }),
      text: 'Email reminders are working. This is a test from your LifePilot settings.'
    });
    await recordEmailResult(env, session.user.id, null);
    return json({ ok: true, id, to: session.user.email });
  } catch (err) {
    await recordEmailResult(env, session.user.id, err.message);
    throw fail(502, err.message);
  }
}

async function handleEmailSync(request, env) {
  const session = await requireUser(request, env);
  const state = await loadState(env, session.user);
  const user = Object.assign(publicUser(session.user), { settings: safeParse(session.user.settings, {}) || {} });
  const result = await syncEmailJobs(env, user, state.collections);
  return json(Object.assign({ ok: true }, result));
}

/* ---------------- accounts ---------------- */
async function handleSignup(request, env, url) {
  const body = await readBody(request, 10000);
  const name = String(body.name || '').trim();
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');

  if (name.length < 2) throw fail(400, 'Please enter your full name.');
  if (!validEmail(email)) throw fail(400, 'Please enter a valid email address.');
  if (password.length < 6) throw fail(400, 'Password must be at least 6 characters.');

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) throw fail(409, 'An account with this email already exists. Try logging in.');

  const id = 'usr_' + randomHex(8);
  const now = new Date().toISOString();
  const passwordHash = await createPasswordHash(password);
  await env.DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, avatar, demo, settings, created_at, updated_at) VALUES (?,?,?,?,NULL,0,?,?,?)'
  ).bind(id, name, email, passwordHash, JSON.stringify(DEFAULT_SETTINGS), now, now).run();

  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  const session = await createSession(env, id, url);
  return json({ user: publicUser(row) }, 200, { 'Set-Cookie': session.cookie });
}

async function handleLogin(request, env, url) {
  const body = await readBody(request, 10000);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!row) throw fail(401, 'No account found for that email. Create one in the Sign up tab.');
  if (!(await verifyPassword(password, row.password_hash))) throw fail(401, 'Incorrect password. Please try again.');

  const session = await createSession(env, row.id, url);
  return json({ user: publicUser(row) }, 200, { 'Set-Cookie': session.cookie });
}

async function handleDemo(request, env, url) {
  const id = 'usr_' + randomHex(8);
  const now = new Date().toISOString();
  const email = `demo-${randomHex(6)}@demo.lifepilot.app`;
  const passwordHash = await createPasswordHash(randomHex(24));
  await env.DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, avatar, demo, settings, created_at, updated_at) VALUES (?,?,?,?,NULL,1,?,?,?)'
  ).bind(id, 'Aarav Mehta', email, passwordHash, JSON.stringify(DEFAULT_SETTINGS), now, now).run();

  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  const session = await createSession(env, id, url);
  return json({ user: publicUser(row) }, 200, { 'Set-Cookie': session.cookie });
}

async function handleLogout(request, env, url) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', url, 0) });
}

async function handleProfile(request, env) {
  const session = await requireUser(request, env);
  const body = await readBody(request, 300000);
  const name = String(body.name || session.user.name).trim();
  const email = normalizeEmail(body.email || session.user.email);
  const avatar = body.avatar === undefined ? session.user.avatar : body.avatar;

  if (name.length < 2) throw fail(400, 'Please enter your full name.');
  if (!validEmail(email)) throw fail(400, 'That email does not look valid.');

  if (email !== session.user.email) {
    const clash = await env.DB.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').bind(email, session.user.id).first();
    if (clash) throw fail(409, 'Another account already uses that email.');
  }

  await env.DB.prepare('UPDATE users SET name = ?, email = ?, avatar = ?, updated_at = ? WHERE id = ?')
    .bind(name, email, avatar || null, new Date().toISOString(), session.user.id).run();

  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(session.user.id).first();
  return json({ user: publicUser(row) });
}

async function handlePassword(request, env) {
  const session = await requireUser(request, env);
  const body = await readBody(request, 10000);
  const next = String(body.next || '');
  if (!(await verifyPassword(String(body.current || ''), session.user.password_hash))) {
    throw fail(400, 'Current password is incorrect.');
  }
  if (next.length < 6) throw fail(400, 'New password must be at least 6 characters.');
  const hash = await createPasswordHash(next);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(hash, new Date().toISOString(), session.user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').bind(session.user.id, session.token)
  ]);
  return json({ ok: true });
}

async function handleDeleteAccount(request, env, url) {
  const session = await requireUser(request, env);
  const userId = session.user.id;
  const files = await env.DB.prepare('SELECT id FROM files WHERE user_id = ?').bind(userId).all();
  for (const row of (files.results || [])) {
    try { await env.FILES.delete(`${userId}/${row.id}`); } catch (e) { /* object may already be gone */ }
  }
  const jobs = await env.DB.prepare("SELECT provider_id FROM email_jobs WHERE user_id = ? AND status = 'scheduled'").bind(userId).all();
  for (const row of (jobs.results || [])) {
    if (row.provider_id) { try { await cancelEmail(env, row.provider_id); } catch (e) { /* already sent */ } }
  }
  await runStatements(env, [
    env.DB.prepare('DELETE FROM records WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM files WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM email_jobs WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM email_status WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId)
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', url, 0) });
}

/* ---------------- files ---------------- */
async function handleFileUpload(request, env) {
  const session = await requireUser(request, env);
  const body = await readBody(request, MAX_FILE_BYTES * 2);
  const dataUrl = String(body.dataUrl || '');
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) throw fail(400, 'That file could not be uploaded.');

  let bytes;
  try {
    const binary = atob(dataUrl.slice(comma + 1));
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch (e) {
    throw fail(400, 'That file could not be decoded.');
  }
  if (!bytes.length) throw fail(400, 'The file is empty.');
  if (bytes.length > MAX_FILE_BYTES) throw fail(413, 'Files must be under 3 MB.');

  const id = 'file_' + randomHex(8);
  const key = `${session.user.id}/${id}`;
  const type = String(body.type || 'application/octet-stream').slice(0, 120);
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  const createdAt = new Date().toISOString();
  await env.DB.prepare('INSERT INTO files (id, user_id, name, type, size, created_at) VALUES (?,?,?,?,?,?)')
    .bind(id, session.user.id, String(body.name || 'document').slice(0, 200), type, bytes.length, createdAt).run();

  return json({ file: { id, name: String(body.name || '').slice(0, 200), type, size: bytes.length, createdAt } });
}

async function handleFileGet(request, env, id) {
  const session = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT * FROM files WHERE id = ? AND user_id = ?').bind(id, session.user.id).first();
  if (!row) throw fail(404, 'That file was not found.');
  const object = await env.FILES.get(`${session.user.id}/${id}`);
  if (!object) throw fail(404, 'That file was not found.');
  const headers = new Headers();
  headers.set('Content-Type', row.type || 'application/octet-stream');
  headers.set('Cache-Control', 'private, max-age=300');
  headers.set('X-Content-Type-Options', 'nosniff');
  const filename = String(row.name || 'document').replace(/["\\\r\n]/g, '');
  headers.set('Content-Disposition', `inline; filename="${filename}"`);
  return new Response(object.body, { headers });
}

async function handleFileDelete(request, env, id) {
  const session = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT id FROM files WHERE id = ? AND user_id = ?').bind(id, session.user.id).first();
  if (row) {
    try { await env.FILES.delete(`${session.user.id}/${id}`); } catch (e) { /* ignore */ }
    await env.DB.prepare('DELETE FROM files WHERE id = ? AND user_id = ?').bind(id, session.user.id).run();
  }
  return json({ ok: true });
}

/* ---------------- router ---------------- */
async function handleApi(request, env, url, ctx) {
  if (!env.DB) return json({ error: 'The database is not connected yet.' }, 503);
  await ensureSchema(env);

  const method = request.method;
  const path = url.pathname.replace(/\/+$/, '') || '/api';

  if (method !== 'GET' && method !== 'HEAD' && !sameOrigin(request, url)) {
    return json({ error: 'Cross-site request blocked.' }, 403);
  }

  try {
    if (path === '/api/session' && method === 'GET') {
      const session = await currentSession(request, env);
      return json({ user: session ? publicUser(session.user) : null });
    }
    if (path === '/api/signup' && method === 'POST') return await handleSignup(request, env, url);
    if (path === '/api/login' && method === 'POST') return await handleLogin(request, env, url);
    if (path === '/api/demo' && method === 'POST') return await handleDemo(request, env, url);
    if (path === '/api/logout' && method === 'POST') return await handleLogout(request, env, url);

    if (path === '/api/state' && method === 'GET') {
      const session = await requireUser(request, env);
      const state = await loadState(env, session.user);
      const user = Object.assign(publicUser(session.user), { settings: safeParse(session.user.settings, {}) || {} });
      const job = syncEmailJobs(env, user, state.collections)
        .catch((err) => console.error('[LifePilot email]', err && err.message ? err.message : err));
      if (ctx) ctx.waitUntil(job);
      return json(Object.assign({ user: publicUser(session.user) }, state));
    }
    if (path === '/api/state' && method === 'POST') {
      const session = await requireUser(request, env);
      const body = await readBody(request, MAX_STATE_BYTES);
      const result = await saveState(env, session.user, body);
      const settings = (body.profile && body.profile.settings) || safeParse(session.user.settings, {}) || {};
      try {
        await syncEmailJobs(env, Object.assign(publicUser(session.user), { settings }), body.collections || {});
      } catch (err) {
        console.error('[LifePilot email]', err && err.message ? err.message : err);
      }
      return json({ ok: true, savedAt: result.savedAt });
    }

    if (path === '/api/email/status' && method === 'GET') return await handleEmailStatus(request, env);
    if (path === '/api/email/test' && method === 'POST') return await handleEmailTest(request, env);
    if (path === '/api/email/sync' && method === 'POST') return await handleEmailSync(request, env);

    if (path === '/api/account/profile' && method === 'POST') return await handleProfile(request, env);
    if (path === '/api/account/password' && method === 'POST') return await handlePassword(request, env);
    if (path === '/api/account/delete' && method === 'POST') return await handleDeleteAccount(request, env, url);

    if (path === '/api/files' && method === 'POST') return await handleFileUpload(request, env);
    if (path.startsWith('/api/files/')) {
      const id = decodeURIComponent(path.slice('/api/files/'.length));
      if (!id) throw fail(400, 'Missing file id.');
      if (method === 'GET') return await handleFileGet(request, env, id);
      if (method === 'DELETE') return await handleFileDelete(request, env, id);
    }

    throw fail(404, 'Unknown endpoint.');
  } catch (err) {
    if (err && err.status) return json({ error: err.message }, err.status);
    console.error('[LifePilot API]', path, err && err.stack ? err.stack : err);
    return json({ error: 'Something went wrong on the server. Please try again.' }, 500);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url, ctx);
    }
    return env.ASSETS.fetch(request);
  }
};
