/* LifePilot — on-device assistant + document understanding.
   No text ever leaves the browser. Extraction is rule-based and never invents
   a value: anything it cannot find is returned as null and flagged as missing. */

const AiCore = (() => {
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const MON_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const esc = Utils.esc;

  function iso(y, m, d) {
    if (!y || !m || !d) return null;
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function monthFromWord(w) {
    const s = String(w || '').toLowerCase().replace(/\./g, '');
    let i = MONTHS.findIndex(m => m === s || m.startsWith(s.slice(0, 3)) && s.length >= 3);
    if (i < 0) i = MON_SHORT.indexOf(s.slice(0, 3));
    return i >= 0 ? i + 1 : null;
  }
  function normDateToken(str) {
    const s = String(str || '').trim().replace(/,/g, '');
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) {
      let a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      if (a > 12) return iso(y, b, a);
      if (b > 12) return iso(y, a, b);
      return iso(y, b, a); // day-first is the norm on Indian bills
    }
    m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
    if (m) return iso(+m[3], monthFromWord(m[2]), +m[1]);
    m = s.match(/^([A-Za-z]+)\s+(\d{1,2})\s+(\d{4})$/);
    if (m) return iso(+m[3], monthFromWord(m[1]), +m[2]);
    return null;
  }

  /* ---------- natural-language date/time ---------- */
  function parseWhen(raw) {
    const text = String(raw || '');
    const s = text.toLowerCase();
    const result = { date: null, time: null };
    const tm = s.match(/\b(?:at|by|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || s.match(/\b(?:at|@)\s*(\d{1,2}):(\d{2})\b/);
    if (tm) {
      let h = +tm[1];
      const mi = tm[2] ? +tm[2] : 0;
      const ap = tm[3];
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (h >= 0 && h < 24 && mi < 60) result.time = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    }
    const today = Utils.today();
    if (/\btoday\b/.test(s)) result.date = today;
    else if (/\btomorrow\b/.test(s)) result.date = Utils.addDays(today, 1);
    else if (/day after tomorrow/.test(s)) result.date = Utils.addDays(today, 2);
    else if (/\bnext week\b/.test(s)) result.date = Utils.addDays(today, 7);
    else {
      let m = s.match(/\bin\s+(\d{1,2})\s*(day|days|week|weeks|month|months)\b/);
      if (m) {
        const n = +m[1];
        const unit = m[2];
        const mult = unit.startsWith('day') ? 1 : unit.startsWith('week') ? 7 : 30;
        result.date = Utils.addDays(today, n * mult);
      }
    }
    if (!result.date) {
      const dm = text.match(/(\d{4}-\d{1,2}-\d{1,2})|(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/);
      if (dm) result.date = normDateToken(dm[0]);
    }
    if (!result.date) {
      const dm = text.match(new RegExp(`(\\d{1,2})\\s+(${MONTHS.join('|')}|${MON_SHORT.join('|')})[a-z]*\\.?,?\\s*(\\d{4})?`, 'i'));
      if (dm) {
        const day = +dm[1], mon = monthFromWord(dm[2]);
        const year = dm[3] ? +dm[3] : new Date().getFullYear();
        let d = iso(year, mon, day);
        if (d && !dm[3] && d < today) d = iso(year + 1, mon, day);
        result.date = d;
      } else {
        const dm2 = text.match(new RegExp(`(${MONTHS.join('|')}|${MON_SHORT.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{4})?`, 'i'));
        if (dm2) {
          const mon = monthFromWord(dm2[1]), day = +dm2[2];
          const year = dm2[3] ? +dm2[3] : new Date().getFullYear();
          let d = iso(year, mon, day);
          if (d && !dm2[3] && d < today) d = iso(year + 1, mon, day);
          result.date = d;
        }
      }
    }
    if (!result.date) {
      const wd = s.match(/\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
      if (wd) {
        const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const target = names.indexOf(wd[2]);
        const base = new Date();
        let delta = (target - base.getDay() + 7) % 7;
        if (delta === 0 || wd[1]) delta += 7;
        result.date = Utils.addDays(today, delta);
      }
    }
    return result;
  }

  /* ---------- document extraction ---------- */
  const DATE_TOKEN = /(\d{4}-\d{1,2}-\d{1,2})|(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})|(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+\d{4})|((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})/gi;

  function guessType(text) {
    const s = text.toLowerCase();
    if (/electricity|kwh|power bill|energy charge|bescom|electricity bill/.test(s)) return { category: 'Utility', title: 'Electricity Bill' };
    if (/water bill|water board|water charge|kld/.test(s)) return { category: 'Utility', title: 'Water Bill' };
    if (/broadband|internet|fiber|wifi|data plan/.test(s)) return { category: 'Utility', title: 'Internet Bill' };
    if (/insurance|policy|premium|sum insured|cover/.test(s)) return { category: 'Insurance', title: 'Insurance Document' };
    if (/college|university|tuition|semester|fee receipt|institute|academic/.test(s)) return { category: 'Education', title: 'College Fee Document' };
    if (/subscription|netflix|spotify|annual plan|auto-renew/.test(s)) return { category: 'Subscription', title: 'Subscription Notice' };
    if (/hospital|clinic|doctor|prescription|appointment/.test(s)) return { category: 'Health', title: 'Medical Document' };
    if (/rent|lease|tenancy|landlord/.test(s)) return { category: 'Housing', title: 'Rent Document' };
    return { category: 'General', title: 'Uploaded Document' };
  }

  function findIssuer(text) {
    const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
    const kw = /(limited|ltd\.?|pvt|inc\.?|board|corporation|company|institute|university|college|bank|insurance|telecom|broadband|fibernet|bescom|authority|services)/i;
    for (const line of lines.slice(0, 12)) {
      if (kw.test(line) && line.length <= 80) return line.replace(/\s+/g, ' ');
    }
    return lines[0] && lines[0].length <= 80 ? lines[0].replace(/\s+/g, ' ') : null;
  }

  function findAmount(text) {
    let m = text.match(/(?:₹|rs\.?\s*|inr\s*)([\d,]+(?:\.\d{1,2})?)/i);
    if (!m) m = text.match(/(?:amount|total|payable|grand total|due amount|amount due|bill amount)\s*[:\-]?\s*(?:₹|rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)/i);
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ''));
    return isNaN(n) || n <= 0 ? null : n;
  }

  function findDates(text) {
    const out = { dueDate: null, renewalDate: null, issueDate: null, all: [] };
    DATE_TOKEN.lastIndex = 0;
    let m;
    while ((m = DATE_TOKEN.exec(text))) {
      const value = normDateToken(m[0]);
      if (!value) continue;
      const before = text.slice(Math.max(0, m.index - 60), m.index).toLowerCase();
      out.all.push(value);
      if (!out.dueDate && /(due|pay by|pay before|last date|payment date|before)\s*[:\-]?\s*$/.test(before)) out.dueDate = value;
      else if (!out.renewalDate && /(renew|expiry|expires|valid till|valid upto|valid until)\s*[:\-]?\s*$/.test(before)) out.renewalDate = value;
      else if (!out.issueDate && /(bill date|issue date|issued|invoice date|date of issue|dated)\s*[:\-]?\s*$/.test(before)) out.issueDate = value;
    }
    if (!out.dueDate) {
      const m2 = text.match(/(?:due date|pay by|pay before|last date)\s*[:\-]?\s*([^\n]{4,30})/i);
      if (m2) { const v = normDateToken(m2[1].trim()); if (v) out.dueDate = v; }
    }
    if (!out.renewalDate) {
      const m3 = text.match(/(?:renewal date|expiry date|valid till|valid upto)\s*[:\-]?\s*([^\n]{4,30})/i);
      if (m3) { const v = normDateToken(m3[1].trim()); if (v) out.renewalDate = v; }
    }
    if (!out.issueDate && out.all.length && out.all[0] !== out.dueDate) out.issueDate = out.all[0];
    return out;
  }

  function findInstructions(text) {
    const lines = text.split(/[\n.]+/).map(l => l.trim()).filter(Boolean);
    const hit = lines.find(l => /(late fee|penalty|pay before|avoid|please note|must|important|disconnect|carry)/i.test(l));
    return hit ? hit.slice(0, 180) : null;
  }

  function extractDocument(text) {
    const clean = String(text || '').replace(/\r/g, '');
    const type = guessType(clean);
    const dates = findDates(clean);
    const amount = findAmount(clean);
    const issuer = findIssuer(clean);
    const instructions = findInstructions(clean);
    const fields = {
      title: type.title,
      category: type.category,
      issuer,
      amount,
      dueDate: dates.dueDate,
      renewalDate: dates.renewalDate,
      issueDate: dates.issueDate,
      instructions,
      notes: null
    };
    const check = ['issuer', 'amount', 'dueDate', 'renewalDate', 'issueDate', 'instructions'];
    const found = check.filter(k => fields[k] !== null && fields[k] !== undefined && fields[k] !== '');
    const missing = check.filter(k => !found.includes(k));
    return {
      fields,
      found,
      missing,
      confidence: Math.round((found.length / check.length) * 100),
      wordCount: clean.split(/\s+/).filter(Boolean).length
    };
  }

  /* ---------- briefing ---------- */
  function buildBriefing(ctx) {
    const tasks = ctx.tasks || [], bills = ctx.bills || [], events = ctx.events || [], documents = ctx.documents || [], reminders = ctx.reminders || [];
    const today = Utils.today();
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const first = (ctx.user && ctx.user.name ? ctx.user.name.split(' ')[0] : 'there');

    const open = tasks.filter(t => t.status !== 'completed');
    const todayTasks = open.filter(t => t.dueDate && Utils.daysUntil(t.dueDate) <= 0);
    const overdueTasks = open.filter(t => t.dueDate && Utils.daysUntil(t.dueDate) < 0);
    const eventsToday = events.filter(e => (e.start || '').slice(0, 10) === today);
    const unpaid = bills.filter(b => b.status !== 'paid');
    const billsSoon = unpaid.filter(b => { const d = Utils.daysUntil(b.dueDate); return d !== null && d >= 0 && d <= 7; });
    const billsOverdue = unpaid.filter(b => { const d = Utils.daysUntil(b.dueDate); return d !== null && d < 0; });
    const reviewDocs = documents.filter(d => d.status === 'needs_review');
    const renewals = documents.filter(d => { const dd = d.renewalDate || d.dueDate; const n = Utils.daysUntil(dd); return n !== null && n >= 0 && n <= 30; });
    const dueReminders = reminders.filter(r => (r.status === 'active') && Utils.daysUntil(r.dateTime) !== null && Utils.daysUntil(r.dateTime) <= 0);

    const responsibilities = new Set();
    todayTasks.forEach(t => responsibilities.add('t' + t.id));
    eventsToday.forEach(e => responsibilities.add('e' + e.id));
    billsSoon.forEach(b => responsibilities.add('b' + b.id));

    const bullets = [];
    todayTasks.slice(0, 3).forEach(t => bullets.push(`<b>${esc(t.title)}</b> — ${t.dueDate && Utils.daysUntil(t.dueDate) < 0 ? 'overdue since ' + Utils.fmtDate(t.dueDate) : 'due today'}`));
    billsSoon.slice(0, 2).forEach(b => bullets.push(`<b>${esc(b.title)}</b> — ${Utils.money(b.amount)} due ${Utils.daysLabel(Utils.daysUntil(b.dueDate)).toLowerCase()}`));
    eventsToday.slice(0, 2).forEach(e => bullets.push(`<b>${esc(e.title)}</b> at ${Utils.timeLabel((e.start || '').slice(11, 16))}${e.location ? ' · ' + esc(e.location) : ''}`));
    if (reviewDocs.length) bullets.push(`<b>${Utils.plural(reviewDocs.length, 'document')}</b> need your confirmation before I can create tasks`);
    if (renewals.length && bullets.length < 6) bullets.push(`<b>${esc(renewals[0].title)}</b> ${renewals[0].renewalDate ? 'renews' : 'expires'} ${Utils.fmtDate(renewals[0].renewalDate || renewals[0].dueDate)}`);

    let summary;
    if (!open.length && !unpaid.length && !eventsToday.length) {
      summary = `${greeting}, ${esc(first)}. Everything on your plate is clear right now — no open tasks, unpaid bills or events scheduled for today. Upload a document or ask me to set something up.`;
    } else {
      const parts = [];
      parts.push(`You have <b>${responsibilities.size || 1} ${responsibilities.size === 1 ? 'responsibility' : 'responsibilities'}</b> today`);
      if (overdueTasks.length) parts[0] += ` and <b>${overdueTasks.length} overdue</b> ${overdueTasks.length === 1 ? 'task' : 'tasks'}`;
      parts.push('. ');
      if (billsSoon.length) parts.push(`Your ${esc(billsSoon[0].title.toLowerCase())} of ${Utils.money(billsSoon[0].amount)} is due ${Utils.daysLabel(Utils.daysUntil(billsSoon[0].dueDate)).toLowerCase()}. `);
      if (eventsToday.length) parts.push(`You have ${esc(eventsToday[0].title.toLowerCase())} at ${Utils.timeLabel((eventsToday[0].start || '').slice(11, 16))}. `);
      if (open.length) parts.push(`${Utils.plural(open.length, 'task')} ${open.length === 1 ? 'is' : 'are'} still open.`);
      summary = `${greeting}, ${esc(first)}. ${parts.join('')}`;
    }

    const priorities = open.slice().sort((a, b) => priorityScore(b) - priorityScore(a)).slice(0, 5);
    return { greeting, summary, bullets, priorities, todayTasks, billsSoon, eventsToday, reviewDocs, counts: { responsibilities: responsibilities.size, overdue: overdueTasks.length, dueReminders: dueReminders.length } };
  }

  function priorityScore(t) {
    const w = { urgent: 40, high: 28, medium: 16, low: 6 }[t.priority] || 10;
    const d = t.dueDate ? Utils.daysUntil(t.dueDate) : 30;
    let s = w;
    if (d !== null) {
      if (d < 0) s += 45 + Math.min(20, Math.abs(d));
      else if (d === 0) s += 34;
      else if (d <= 2) s += 24;
      else if (d <= 7) s += 12;
    }
    if (t.status === 'in_progress') s += 4;
    return s;
  }

  function suggestPriority(title, dueDate) {
    const s = String(title || '').toLowerCase();
    const d = dueDate ? Utils.daysUntil(dueDate) : null;
    let p = 'medium';
    if (/urgent|asap|immediately|today|deadline|exam|submission|submit/.test(s)) p = 'urgent';
    else if (/bill|pay|fee|insurance|renew|appointment|doctor/.test(s)) p = 'high';
    if (d !== null && d <= 1) p = 'urgent';
    else if (d !== null && d <= 4 && p !== 'urgent') p = 'high';
    else if (d !== null && d > 21 && p !== 'high') p = 'low';
    return p;
  }

  function guessCategoryText(title) {
    const s = String(title || '').toLowerCase();
    if (/bill|pay|fee|insurance|bank|premium|tax|budget/.test(s)) return 'Finance';
    if (/doctor|medicine|health|hospital|clinic|gym/.test(s)) return 'Health';
    if (/project|college|study|exam|assignment|report|course/.test(s)) return 'Study';
    if (/meeting|client|work|office|standup|email|resume/.test(s)) return 'Work';
    if (/grocery|home|clean|repair|family/.test(s)) return 'Home';
    return 'Personal';
  }

  /* ---------- assistant ---------- */
  function cleanupTitle(text, verbs) {
    let t = String(text || '');
    t = t.replace(/^[,\s]+/, '');
    t = t.replace(/\b(please|kindly)\b/gi, '');
    t = t.replace(/^(can you\s+|could you\s+)?/i, '');
    t = t.replace(/^(create|add|make|set up|new|schedule|book|remind me|reminder|set)\s+/i, '');
    t = t.replace(/^(me\s+)?to\s+/i, '');
    t = t.replace(/^(a|an|the)\s+/i, '');
    t = t.replace(/^(new\s+)?(task|todo|to-do|reminder|event|meeting|appointment)\s*(for|to|about|regarding|:)?\s*/i, '');
    t = t.replace(/\s+(?:on|by|before|at|due|starting)?\s*(?:today|tomorrow|the day after tomorrow|next\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*\d{0,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s*\d{0,4}|\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?\s*$/i, '');
    t = t.replace(/\s{2,}/g, ' ').replace(/[.,;]+$/, '').trim();
    if (t) t = t[0].toUpperCase() + t.slice(1);
    return t;
  }

  function taskList(tasks, limit) {
    const open = tasks.filter(t => t.status !== 'completed')
      .sort((a, b) => (Utils.daysUntil(a.dueDate) ?? 99) - (Utils.daysUntil(b.dueDate) ?? 99));
    if (!open.length) return '<p>You have no open tasks. Nice.</p>';
    return '<ul>' + open.slice(0, limit || 6).map(t => {
      const d = t.dueDate ? Utils.daysUntil(t.dueDate) : null;
      return `<li><b>${esc(t.title)}</b> — ${esc(t.priority)}, ${d === null ? 'no date' : d < 0 ? `<span style="color:#FCA5A5">${Utils.daysLabel(d).toLowerCase()}</span>` : Utils.daysLabel(d).toLowerCase()}</li>`;
    }).join('') + '</ul>';
  }

  function parseCommand(raw, ctx) {
    const text = String(raw || '').trim();
    const s = text.toLowerCase();
    const tasks = ctx.tasks || [], bills = ctx.bills || [], events = ctx.events || [], documents = ctx.documents || [], reminders = ctx.reminders || [];
    const today = Utils.today();
    const when = parseWhen(text);

    if (!text) return { reply: 'Ask me anything about your tasks, bills, documents or schedule.' };

    if (/^(hi|hello|hey|yo|good morning|good evening)\b/.test(s) && text.length < 24) {
      return { reply: `Hi ${esc((ctx.user && ctx.user.name || '').split(' ')[0])}! I can create tasks and reminders, tell you what is due, summarise a document, or build a plan for today. What would you like to do?` };
    }

    if (/overdue|past due|late payment/.test(s)) {
      const ot = tasks.filter(t => t.status !== 'completed' && t.dueDate && Utils.daysUntil(t.dueDate) < 0);
      const ob = bills.filter(b => b.status !== 'paid' && b.dueDate && Utils.daysUntil(b.dueDate) < 0);
      if (!ot.length && !ob.length) return { reply: 'Nothing is overdue right now — every task and bill is inside its due date.' };
      let html = `<p>You have <b>${ot.length}</b> overdue ${ot.length === 1 ? 'task' : 'tasks'} and <b>${ob.length}</b> overdue ${ob.length === 1 ? 'bill' : 'bills'}.</p>`;
      if (ob.length) html += '<ul>' + ob.map(b => `<li><b>${esc(b.title)}</b> — ${Utils.money(b.amount)}, was due ${Utils.fmtDate(b.dueDate)}</li>`).join('') + '</ul>';
      if (ot.length) html += taskList(ot, 5);
      return { reply: html, followUps: ['Show my payments due this week', 'What should I complete today?'] };
    }

    if (/(what|which).*(should i|do i need|need to).*(complete|do|finish)|today'?s plan|my plan|daily plan|plan for today|help me (plan|organi[sz]e)|what.*on my plate/.test(s)) {
      const due = tasks.filter(t => t.status !== 'completed' && t.dueDate && Utils.daysUntil(t.dueDate) <= 0);
      const evs = events.filter(e => (e.start || '').slice(0, 10) === today);
      const bs = bills.filter(b => b.status !== 'paid' && b.dueDate && Utils.daysUntil(b.dueDate) <= 3);
      const b = buildBriefing(ctx);
      let html = `<p>${b.summary}</p>`;
      if (b.bullets.length) html += `<p style="margin-top:10px"><b>Suggested order for today:</b></p><ul>${b.bullets.map(x => `<li>${x}</li>`).join('')}</ul>`;
      if (!due.length && !evs.length && !bs.length) html += '<p>Nothing is actually scheduled for today. Want me to create a task or block time?</p>';
      return { reply: html, followUps: ['Show my overdue tasks', 'Which payments are due this week?'] };
    }

    if (/tomorrow/.test(s) && /(plan|organi[sz]e|schedule|prepare|help)/.test(s)) {
      const tom = Utils.addDays(today, 1);
      const due = tasks.filter(t => t.status !== 'completed' && t.dueDate === tom);
      const evs = events.filter(e => (e.start || '').slice(0, 10) === tom);
      const bs = bills.filter(b => b.status !== 'paid' && b.dueDate === tom);
      let html = `<p><b>Tomorrow (${Utils.fmtDate(tom, 'long')})</b> currently has ${due.length + evs.length + bs.length} item${due.length + evs.length + bs.length === 1 ? '' : 's'}.</p>`;
      if (evs.length) html += '<ul>' + evs.map(e => `<li>${esc(e.title)} — ${Utils.timeLabel((e.start || '').slice(11, 16))}</li>`).join('') + '</ul>';
      if (due.length) html += taskList(due, 5);
      if (bs.length) html += '<ul>' + bs.map(x => `<li>${esc(x.title)} — ${Utils.money(x.amount)} due</li>`).join('') + '</ul>';
      if (!due.length && !evs.length && !bs.length) html += '<p>It is completely open. I can create a task or a reminder for tomorrow if you tell me what you need.</p>';
      return { reply: html, followUps: ['Remind me to review my plan tomorrow at 9 am'] };
    }

    if (/(payment|bill)s?.*(due|week|upcoming|left)|which payments|how much.*owe|total.*bill/.test(s)) {
      const unpaid = bills.filter(b => b.status !== 'paid').sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
      if (!unpaid.length) return { reply: 'You have no unpaid bills recorded. Add one from Bills & Payments when something new arrives.' };
      const dueSoon = unpaid.filter(b => { const d = Utils.daysUntil(b.dueDate); return d !== null && d <= 7; });
      const total = unpaid.reduce((n, b) => n + Number(b.amount || 0), 0);
      let html = `<p>You have <b>${unpaid.length}</b> unpaid ${unpaid.length === 1 ? 'bill' : 'bills'} totalling <b>${Utils.money(total)}</b>.${dueSoon.length ? ` <b>${dueSoon.length}</b> of them fall due within 7 days.` : ''}</p>`;
      html += '<ul>' + unpaid.slice(0, 6).map(b => {
        const d = Utils.daysUntil(b.dueDate);
        return `<li><b>${esc(b.title)}</b> — ${Utils.money(b.amount)}, ${d < 0 ? `<span style="color:#FCA5A5">overdue</span>` : 'due ' + Utils.fmtDate(b.dueDate)}</li>`;
      }).join('') + '</ul>';
      return { reply: html, followUps: ['Remind me to pay my electricity bill', 'Show my upcoming document renewals'] };
    }

    if (/renew|expir/.test(s)) {
      const docs = documents.filter(d => d.renewalDate || d.dueDate);
      if (!docs.length) return { reply: 'No renewal or expiry dates are stored yet. Upload the document and I will read the date from it.' };
      return {
        reply: '<p>Here are the renewal and expiry dates I have on file:</p><ul>' +
          docs.sort((a, b) => (a.renewalDate || a.dueDate).localeCompare(b.renewalDate || b.dueDate)).slice(0, 6)
            .map(d => `<li><b>${esc(d.title)}</b> — ${Utils.fmtDate(d.renewalDate || d.dueDate)} (${Utils.daysLabel(Utils.daysUntil(d.renewalDate || d.dueDate)).toLowerCase()})</li>`).join('') +
          '</ul>'
      };
    }

    if (/summar/.test(s)) {
      let doc = null;
      const named = documents.find(d => s.includes(String(d.title || '').toLowerCase().slice(0, 12)));
      if (named) doc = named;
      else if (ctx.activeDocumentId) doc = documents.find(d => d.id === ctx.activeDocumentId);
      if (!doc) doc = documents.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
      if (!doc) return { reply: 'I do not have any documents yet. Upload a bill or letter in Smart Documents and I will read it.' };
      return { reply: summarizeDoc(doc) };
    }

    if (/(show|list|see).*(task|todo)/.test(s) && !/(create|add|new)/.test(s)) {
      return { reply: `<p>Here are your open tasks:</p>${taskList(tasks, 8)}` };
    }

    if (/(remind me|set a reminder|create a reminder|reminder to|don'?t let me forget)/.test(s)) {
      const title = cleanupTitle(text) || 'Reminder';
      const date = when.date || Utils.addDays(today, 1);
      const time = when.time || '09:00';
      return {
        reply: `I can set that reminder. Here is what I understood — check the details before I save it.`,
        action: {
          kind: 'reminder',
          label: 'Create reminder',
          data: { title, category: guessReminderCategory(title), dateTime: `${date}T${time}`, offsets: [1, 0], repeat: 'none', status: 'active' },
          fields: [['Reminder', title], ['When', `${Utils.fmtDate(date, 'long')} at ${Utils.timeLabel(time)}`], ['Repeats', 'Once']]
        }
      };
    }

    if (/(add|create|schedule|book).*(event|meeting|appointment)|^(schedule|book)\b/.test(s)) {
      let title = cleanupTitle(text) || 'New event';
      if (/^with\b/i.test(title)) title = 'Meeting ' + title;
      else if (/(meeting|appointment)/i.test(s) && !/(meeting|appointment)/i.test(title)) title = title.replace(/^./, c => c.toUpperCase());
      const date = when.date || Utils.addDays(today, 1);
      const startTime = when.time || '10:00';
      const [h, m] = startTime.split(':').map(Number);
      const endTime = `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      return {
        reply: 'Here is the event I would add to your calendar. Adjust anything before saving.',
        action: {
          kind: 'event',
          label: 'Add to calendar',
          data: { title, description: '', start: `${date}T${startTime}`, end: `${date}T${endTime}`, location: '', category: guessCategoryText(title) },
          fields: [['Event', title], ['Date', Utils.fmtDate(date, 'long')], ['Time', `${Utils.timeLabel(startTime)} – ${Utils.timeLabel(endTime)}`]]
        }
      };
    }

    if (/(create|add|make|new).*(task|todo)|task (for|to|about)|^(task|todo)\b|i need to|i have to|remember to/.test(s)) {
      const title = cleanupTitle(text) || 'New task';
      const date = when.date || null;
      const priority = suggestPriority(title, date);
      const category = guessCategoryText(title);
      return {
        reply: `Got it. I would create this task${date ? ` with a deadline of ${Utils.fmtDate(date, 'long')}` : ''} and priority <b>${priority}</b>.`,
        action: {
          kind: 'task',
          label: 'Create task',
          data: { title, description: '', priority, status: 'todo', dueDate: date || '', category, source: 'ai' },
          fields: [['Task', title], ['Priority', priority], ['Due', date ? Utils.fmtDate(date, 'long') : 'No deadline'], ['Category', category]]
        }
      };
    }

    if (/help|what can you do|capabilities|commands/.test(s)) {
      return { reply: helpReply() };
    }

    const fb = buildBriefing(ctx);
    return {
      reply: `<p>I am not sure I understood that one. I work from your real data, so try asking something like:</p>${helpReply()}<p style="margin-top:10px">${fb.summary}</p>`,
      followUps: ['What should I complete today?', 'Which payments are due this week?', 'Show my overdue tasks']
    };
  }

  function guessReminderCategory(title) {
    const s = String(title).toLowerCase();
    if (/bill|pay|fee|premium/.test(s)) return 'bill';
    if (/appointment|doctor|meeting|call/.test(s)) return 'appointment';
    if (/renew|expir|document|passport|licence|license/.test(s)) return 'document';
    if (/subscription|netflix|plan/.test(s)) return 'subscription';
    if (/task|submit|deadline|report/.test(s)) return 'task';
    return 'custom';
  }

  function helpReply() {
    return '<ul>' +
      '<li>“Remind me to pay my electricity bill on December 5”</li>' +
      '<li>“What should I complete today?”</li>' +
      '<li>“Show my overdue tasks.”</li>' +
      '<li>“Which payments are due this week?”</li>' +
      '<li>“Summarise my electricity bill.”</li>' +
      '<li>“Create a task for my project submission.”</li>' +
      '<li>“Organise my schedule for tomorrow.”</li>' +
      '<li>“Find my upcoming document renewals.”</li>' +
      '</ul>';
  }

  function summarizeDoc(doc) {
    const lines = [];
    lines.push(`<p><b>${esc(doc.title)}</b> — ${esc(doc.category || 'General')}${doc.issuer ? ' from ' + esc(doc.issuer) : ''}.</p>`);
    const facts = [];
    if (doc.amount) facts.push(`<li>Amount: <b>${Utils.money(doc.amount)}</b></li>`);
    if (doc.dueDate) facts.push(`<li>Due date: <b>${Utils.fmtDate(doc.dueDate, 'long')}</b> (${Utils.daysLabel(Utils.daysUntil(doc.dueDate)).toLowerCase()})</li>`);
    if (doc.renewalDate) facts.push(`<li>Renews: <b>${Utils.fmtDate(doc.renewalDate, 'long')}</b></li>`);
    if (doc.issueDate) facts.push(`<li>Issued: ${Utils.fmtDate(doc.issueDate, 'long')}</li>`);
    if (doc.instructions) facts.push(`<li>Note: ${esc(doc.instructions)}</li>`);
    if (facts.length) lines.push('<ul>' + facts.join('') + '</ul>');
    else lines.push('<p>No amount or date could be read from this document. You can enter the details manually in Smart Documents.</p>');
    if (doc.status === 'needs_review') lines.push('<p style="margin-top:8px">This document is still waiting for your confirmation, so no task or reminder has been created from it yet.</p>');
    return lines.join('');
  }

  return { extractDocument, parseWhen, parseCommand, buildBriefing, priorityScore, suggestPriority, guessCategoryText, summarizeDoc, guessReminderCategory };
})();
