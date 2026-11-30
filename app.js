/* LifePilot — application shell, dashboard and AI assistant.
   All statistics below are derived from stored records, never hardcoded. */

const App = (function () {
  const views = {};
  const handlers = {};
  const changeHandlers = {};
  const inputHandlers = {};
  const state = {
    route: 'dashboard',
    taskView: 'board',
    taskPriority: 'all',
    calKinds: ['event', 'task', 'bill'],
    taskQuery: '',
    taskFilter: 'open',
    taskSort: 'due',
    docQuery: '',
    docCategory: 'all',
    docStatus: 'all',
    calView: 'month',
    calDate: new Date(),
    chat: [],
    thinking: false,
    planOpen: false,
    settingsTab: 'profile',
    sidebarOpen: false,
    popover: null,
    lastReply: null
  };
  let user = null;

  const NAV = [
    { group: 'Workspace', items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'home' },
      { id: 'assistant', label: 'AI Assistant', icon: 'sparkles' },
      { id: 'documents', label: 'Smart Documents', icon: 'file' },
      { id: 'calendar', label: 'Smart Calendar', icon: 'calendar' },
      { id: 'tasks', label: 'My Tasks', icon: 'tasks' }
    ] },
    { group: 'Life admin', items: [
      { id: 'reminders', label: 'Reminder Center', icon: 'bell' },
      { id: 'bills', label: 'Bills & Payments', icon: 'wallet' }
    ] },
    { group: 'Intelligence', items: [
      { id: 'automations', label: 'Automation Center', icon: 'zap' },
      { id: 'analytics', label: 'Reports & Analytics', icon: 'chart' }
    ] }
  ];

  const PAGE_META = {
    dashboard: { title: 'Dashboard', crumb: 'Everything on your plate today' },
    assistant: { title: 'AI Personal Assistant', crumb: 'Ask, then confirm — nothing happens without you' },
    documents: { title: 'Smart Documents', crumb: 'Upload → understand → organise' },
    calendar: { title: 'Smart Calendar', crumb: 'Events, deadlines and conflicts' },
    tasks: { title: 'My Tasks', crumb: 'Every responsibility in one place' },
    reminders: { title: 'Reminder Center', crumb: 'Nudges before it is too late' },
    bills: { title: 'Bills & Payments', crumb: 'Track, never pay silently' },
    automations: { title: 'AI Automation Center', crumb: 'Workflows, approvals and history' },
    analytics: { title: 'Reports & Analytics', crumb: 'Built from your own records' },
    settings: { title: 'Profile & Settings', crumb: 'Your data, your rules' }
  };

  /* ---------------- helpers ---------------- */
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));
  const esc = Utils.esc;

  function toast(message, kind, title) {
    let wrap = $('#toasts');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'toasts'; document.body.appendChild(wrap); }
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'success');
    const iconName = kind === 'error' ? 'alert' : kind === 'info' ? 'sparkles' : 'check';
    el.innerHTML = `<span class="ico">${ic(iconName, 18)}</span><div><strong>${esc(title || (kind === 'error' ? 'Something went wrong' : kind === 'info' ? 'LifePilot' : 'Done'))}</strong><div class="small muted">${esc(message)}</div></div>`;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(6px)'; el.style.transition = '.2s'; setTimeout(() => el.remove(), 220); }, 4600);
  }

  function modal(opts) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<form class="modal ${opts.size || ''}" autocomplete="off">
      <div class="modal-head">
        <div><h3>${esc(opts.title)}</h3>${opts.subtitle ? `<p class="small muted" style="margin-top:4px">${opts.subtitle}</p>` : ''}</div>
        <button type="button" class="icon-btn" data-close aria-label="Close">${ic('x', 18)}</button>
      </div>
      <div class="modal-body">${opts.body}</div>
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="submit" class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}">${esc(opts.submitText || 'Save')}</button>
      </div>
    </form>`;
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    const form = wrap.querySelector('form');
    function close() {
      wrap.remove();
      if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('no-scroll');
      if (opts.onClose) opts.onClose();
    }
    wrap.querySelectorAll('[data-close]').forEach(b => { b.onclick = close; });
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Enter' && e.target.tagName === 'TEXTAREA' && !e.metaKey && !e.ctrlKey) e.stopPropagation();
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const data = {};
      new FormData(form).forEach((v, k) => { data[k] = typeof v === 'string' ? v.trim() : v; });
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const keep = await opts.onSubmit(data, form, close);
        if (keep !== false) close();
      } catch (err) {
        toast(err.message || 'Please check the form and try again.', 'error', 'Could not save');
      } finally {
        btn.disabled = false;
      }
    });
    const first = form.querySelector('input:not([type=hidden]),select,textarea');
    if (first) setTimeout(() => first.focus(), 60);
    return { close, form, root: wrap };
  }

  function confirmAction(opts) {
    return modal({
      title: opts.title,
      body: `<p class="small" style="color:var(--muted);line-height:1.6">${opts.message}</p>`,
      submitText: opts.confirmText || 'Delete',
      danger: opts.danger !== false,
      onSubmit: async () => { await opts.onConfirm(); }
    });
  }

  function field(label, input, full) {
    return `<label class="field ${full ? 'full' : ''}"><span>${label}</span>${input}</label>`;
  }
  function emptyState(title, text, iconName, actionHtml) {
    return `<div class="empty">${ic(iconName || 'inbox', 26)}<h4>${esc(title)}</h4><p>${text}</p>${actionHtml ? `<div class="mt-16">${actionHtml}</div>` : ''}</div>`;
  }
  function priorityPill(p) {
    const map = { urgent: 'pill-urgent', high: 'pill-high', medium: 'pill-medium', low: 'pill-low' };
    return `<span class="pill ${map[p] || 'pill-neutral'}">${esc((p || 'medium').replace(/^./, c => c.toUpperCase()))}</span>`;
  }
  function statusPill(s) {
    const map = { completed: ['pill-success', 'Completed'], todo: ['pill-neutral', 'To do'], in_progress: ['pill-medium', 'In progress'], overdue: ['pill-error', 'Overdue'] };
    const m = map[s] || ['pill-neutral', s];
    return `<span class="pill ${m[0]}">${m[1]}</span>`;
  }
  function taskRow(t, opts) {
    const overdue = t.dueDate && Utils.daysUntil(t.dueDate) < 0 && t.status !== 'completed';
    return `<div class="task-row ${t.status === 'completed' ? 'completed' : ''}" data-id="${t.id}">
      <button class="check ${t.status === 'completed' ? 'done' : ''}" data-act="task-toggle" data-id="${t.id}" aria-label="Toggle complete">${ic('check', 12)}</button>
      <div class="main-col">
        <b>${esc(t.title)}</b>
        ${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}
        <div class="tags">
          ${priorityPill(t.priority)}
          ${statusPill(overdue ? 'overdue' : t.status)}
          ${t.dueDate ? `<span>${ic('clock', 11)} ${overdue ? `<span style="color:#FCA5A5">${Utils.daysLabel(Utils.daysUntil(t.dueDate))}</span>` : Utils.daysLabel(Utils.daysUntil(t.dueDate))}</span>` : '<span>No deadline</span>'}
          ${t.category ? `<span class="dim">· ${esc(t.category)}</span>` : ''}
          ${t.source === 'ai' ? '<span class="pill pill-violet" style="font-size:10px">AI</span>' : ''}
          ${t.source === 'document' ? '<span class="pill pill-violet" style="font-size:10px">From document</span>' : ''}
        </div>
      </div>
      <div class="actions">
        <button class="icon-btn" data-act="task-edit" data-id="${t.id}" aria-label="Edit task">${ic('edit', 15)}</button>
        <button class="icon-btn" data-act="task-delete" data-id="${t.id}" aria-label="Delete task">${ic('trash', 15)}</button>
      </div>
    </div>`;
  }

  /* ---------------- shell ---------------- */
  function navCounts() {
    const openTasks = Store.all('tasks').filter(t => t.status !== 'completed').length;
    const unpaid = Store.all('bills').filter(b => b.status !== 'paid').length;
    const activeRem = Store.all('reminders').filter(r => r.status === 'active').length;
    const review = Store.all('documents').filter(d => d.status === 'needs_review').length;
    return { tasks: openTasks, bills: unpaid, reminders: activeRem, documents: review };
  }

  function sidebarHtml() {
    const counts = navCounts();
    const initials = (user.name || 'LP').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return `
      <div class="brand"><span class="brand-mark">${ic('logo', 17)}</span> LifePilot</div>
      <nav class="nav-group">
        ${NAV.map(g => `<div class="nav-label">${g.group}</div>${g.items.map(it => {
          const c = counts[it.id] || 0;
          return `<a class="nav-item ${state.route === it.id ? 'active' : ''}" href="#${it.id}">
            ${ic(it.icon, 16)}<span>${it.label}</span>${c ? `<span class="count">${c}</span>` : ''}
          </a>`;
        }).join('')}`).join('')}
        <a class="nav-item ${state.route === 'settings' ? 'active' : ''}" href="#settings">${ic('settings', 16)}<span>Settings</span></a>
      </nav>
      <div class="sidebar-foot">
        <div class="profile-chip" data-act="toggle-menu">
          <div class="avatar">${esc(initials)}</div>
          <div class="who">
            <b>${esc(user.name)}</b>
            <span>${esc(user.email)}</span>
            ${user.demo ? '<span class="demo-tag">Demo account</span>' : ''}
          </div>
          ${ic('chevronDown', 14)}
        </div>
      </div>`;
  }

  function shellHtml() {
    const initials = (user.name || 'LP').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return `
      <div class="app-shell">
        <aside class="sidebar" id="sidebar"></aside>
        <div class="sidebar-scrim" id="scrim" data-act="close-sidebar"></div>
        <div class="main">
          <header class="topbar">
            <button class="icon-btn mobile-bar" data-act="toggle-sidebar" aria-label="Open menu">${ic('menu', 18)}</button>
            <div>
              <div class="page-title" id="pageTitle">Dashboard</div>
              <div class="crumb" id="pageCrumb"></div>
            </div>
            <div class="top-search">
              ${ic('search', 15)}
              <input id="globalSearch" placeholder="Search tasks, bills, documents…" aria-label="Search">
            </div>
            <button class="icon-btn" data-act="toggle-notifs" aria-label="Notifications" style="position:relative">
              ${ic('bell', 18)}<span class="badge-dot" id="notifDot"></span>
            </button>
            <button class="icon-btn" data-act="toggle-menu" aria-label="Account menu" style="color:var(--text)">
              <span class="avatar" style="width:28px;height:28px;font-size:11px">${esc(initials)}</span>
            </button>
          </header>
          <main class="view" id="view"></main>
        </div>
      </div>
      <div id="popovers"></div>`;
  }

  function updateShell() {
    const sb = $('#sidebar'); if (sb) sb.innerHTML = sidebarHtml();
    const dot = $('#notifDot');
    if (dot) dot.style.display = Store.unreadCount() ? 'block' : 'none';
    const meta = PAGE_META[state.route] || PAGE_META.dashboard;
    const t = $('#pageTitle'), c = $('#pageCrumb');
    if (t) t.textContent = meta.title;
    if (c) c.textContent = meta.crumb;
  }

  /* ---------------- motion: route transitions + counting numbers ---------------- */
  const Motion = (() => {
    const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const easeOut = t => 1 - Math.pow(1 - t, 3);

    /* counts the leading number of an element up from zero, keeping any prefix/suffix text */
    function count(el) {
      const node = Array.prototype.find.call(el.childNodes, n => n.nodeType === 3 && /\d/.test(n.nodeValue || ''));
      if (!node) return;
      const m = /^(\D*)(\d[\d,]*)([\s\S]*)$/.exec(node.nodeValue || '');
      if (!m) return;
      const target = Number(m[2].replace(/,/g, ''));
      if (!isFinite(target) || target < 2) return;
      const head = m[1], raw = m[2], tail = m[3];
      if (reduced()) return;
      const grouped = raw.indexOf(',') !== -1;
      const fmt = n => grouped ? n.toLocaleString('en-IN') : String(n);
      const dur = Math.min(900, 420 + target * 8);
      let start = 0;
      node.nodeValue = head + '0' + tail;
      const step = now => {
        if (!start) start = now;
        const t = Math.min(1, (now - start) / dur);
        if (node.parentNode !== el) { node.nodeValue = head + raw + tail; return; }
        node.nodeValue = head + fmt(Math.round(target * easeOut(t))) + tail;
        if (t < 1) requestAnimationFrame(step);
        else node.nodeValue = head + raw + tail;
      };
      requestAnimationFrame(step);
    }

    /* fades a new view in, staggers its blocks and animates its numbers.
       In-place re-renders (typing in a filter, toggling a task) stay still
       so the page never flickers under the pointer. */
    function enter(host, opts) {
      if (!host || (opts && opts.silent)) return;
      host.classList.remove('view-enter');
      void host.offsetWidth; /* restart the animation */
      host.classList.add('view-enter');
      clearTimeout(enter.timer);
      enter.timer = setTimeout(() => host.classList.remove('view-enter'), 950);
      if (reduced()) return;
      host.querySelectorAll('.kpi-value, .score-num, .ring-num, .stat-card .value, .mini-stat b, .kpi-strip .kpi b, .chart-foot b').forEach(count);
    }

    return { enter, count };
  })();

  function render() {
    const view = views[state.route] || views.dashboard;
    const host = $('#view');
    if (!host) return;
    const routeChanged = state._motionRoute !== state.route;
    state._motionRoute = state.route;
    host.innerHTML = view();
    Motion.enter(host, { silent: !routeChanged });
    updateShell();
    document.dispatchEvent(new CustomEvent('app:render', { detail: { route: state.route } }));
    const scroller = $('#chatScroll');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  function go(route) {
    if (location.hash === '#' + route) { state.route = route; render(); }
    else location.hash = '#' + route;
  }

  function closePopover() {
    state.popover = null;
    const host = $('#popovers');
    if (host) host.innerHTML = '';
  }

  function renderPopover() {
    const host = $('#popovers');
    if (!host) return;
    if (!state.popover) { host.innerHTML = ''; return; }
    if (state.popover === 'notifs') {
      const list = Store.all('notifications').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      host.innerHTML = `<div class="popover" style="position:relative;top:0;right:0">
        <div class="popover-head"><b>Notifications</b>
          <div class="row gap-6">
            <button class="btn btn-xs btn-ghost" data-act="mark-read">Mark all read</button>
            <button class="icon-btn" data-act="close-popover" aria-label="Close">${ic('x', 15)}</button>
          </div>
        </div>
        <div class="popover-body">
          ${list.length ? list.slice(0, 8).map(n => `<div class="notif ${n.read ? '' : 'unread'}">
            <div class="ico">${ic(n.kind === 'error' ? 'alert' : n.kind === 'warn' ? 'clock' : 'bell', 13)}</div>
            <div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><time>${Utils.relTime(n.createdAt)}</time></div>
          </div>`).join('') : '<div style="padding:22px 15px" class="small muted">No notifications yet. They appear here when a bill or deadline approaches.</div>'}
        </div>
      </div>`;
    } else if (state.popover === 'menu') {
      host.innerHTML = `<div class="popover" style="position:relative;top:0;right:0;width:270px">
        <div style="padding:15px;border-bottom:1px solid var(--border-soft)">
          <div class="row gap-10">
            <div class="avatar">${esc((user.name || 'LP').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase())}</div>
            <div style="min-width:0"><b style="font-size:13px;display:block">${esc(user.name)}</b><span class="tiny muted" style="display:block;overflow:hidden;text-overflow:ellipsis">${esc(user.email)}</span></div>
          </div>
          ${user.demo ? '<div class="notice warn mt-12" style="font-size:11.5px">Sample account. Records are demo data in your demo cloud account.</div>' : ''}
        </div>
        <div style="padding:7px">
          <button class="nav-item" style="width:100%;text-align:left" data-act="go" data-route="settings">${ic('settings', 15)} Settings</button>
          <button class="nav-item" style="width:100%;text-align:left" data-act="go" data-route="assistant">${ic('sparkles', 15)} Ask the assistant</button>
          <button class="nav-item" style="width:100%;text-align:left" data-act="export-data">${ic('download', 15)} Export my data</button>
          <button class="nav-item" style="width:100%;text-align:left;color:#FCA5A5" data-act="logout">${ic('logout', 15)} Log out</button>
        </div>
      </div>`;
    }
  }

  function togglePopover(name) {
    state.popover = state.popover === name ? null : name;
    renderPopover();
  }

  /* ---------------- dashboard ---------------- */
  function statCard(kind, iconName, label, value, foot, spark) {
    return `<div class="stat-card ${kind}">
      <div class="spark">${ic(iconName, 15)}</div>
      <div class="label">${label}</div>
      <div class="value">${value}</div>
      <div class="foot">${foot}</div>
      ${spark ? `<div class="stat-trend">${spark}</div>` : ''}
    </div>`;
  }

  views.dashboard = function () {
    const tasks = Store.all('tasks');
    const bills = Store.all('bills');
    const events = Store.all('events');
    const documents = Store.all('documents');
    const reminders = Store.all('reminders');
    const logs = Store.all('logs').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const today = Utils.today();
    const firstName = esc((user.name || '').split(' ')[0] || 'there');

    const open = tasks.filter(t => t.status !== 'completed');
    const completed = tasks.filter(t => t.status === 'completed');
    const overdueTasks = open.filter(t => t.dueDate && Utils.daysUntil(t.dueDate) < 0);
    const unpaid = bills.filter(b => b.status !== 'paid');
    const overdueBills = unpaid.filter(b => b.dueDate && Utils.daysUntil(b.dueDate) < 0);
    const upcomingEvents = events.filter(e => e.start && e.start.slice(0, 10) >= today).sort((a, b) => a.start.localeCompare(b.start));
    const next7 = Array.from({ length: 7 }, (_, i) => Utils.addDays(today, i));
    const prev7 = Array.from({ length: 7 }, (_, i) => Utils.addDays(today, -14 + i));

    const brief = AiCore.buildBriefing({ user, tasks, bills, events, documents, reminders });

    /* ---------- real series, no invented numbers ---------- */
    const dayLabels = next7.map(d => Utils.DAYS[Utils.parseDate(d).getDay()]);
    const doneSeries = next7.map(d => tasks.filter(t => t.status === 'completed' && (t.completedAt || '').slice(0, 10) === d).length);
    const createdSeries = next7.map(d => tasks.filter(t => (t.createdAt || '').slice(0, 10) === d).length);
    const prevDone = prev7.reduce((n, d) => n + tasks.filter(t => t.status === 'completed' && (t.completedAt || '').slice(0, 10) === d).length, 0);
    const weekDone = doneSeries.reduce((a, b) => a + b, 0);
    const dueSoonCount = open.filter(t => t.dueDate && Utils.daysUntil(t.dueDate) >= 0 && Utils.daysUntil(t.dueDate) <= 7).length;
    const efficiency = weekDone + dueSoonCount ? Math.round(weekDone / (weekDone + dueSoonCount) * 100) : 0;
    const focusScore = open.length
      ? Math.max(0, Math.min(100, Math.round(100 - (overdueTasks.length * 12) - Math.max(0, dueSoonCount - 3) * 4)))
      : 100;

    function deltaPct(cur, prev) {
      if (!prev) return cur ? '<span class="kpi-delta up">' + ic('trend', 12) + ' new this week</span>' : '<span class="kpi-delta flat">no change</span>';
      const d = Math.round((cur - prev) / prev * 100);
      if (d === 0) return '<span class="kpi-delta flat">no change vs last week</span>';
      return `<span class="kpi-delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}% vs last week</span>`;
    }

    /* stacked performance bars */
    function perfBars() {
      const rows = next7.map(d => {
        const done = tasks.filter(t => t.status === 'completed' && (t.completedAt || '').slice(0, 10) === d).length;
        const due = open.filter(t => t.dueDate === d).length;
        const billsDue = unpaid.filter(b => b.dueDate === d).length;
        return { d, label: Utils.fmtDate(d, 'long'), short: Utils.DAYS[Utils.parseDate(d).getDay()], done, due, billsDue, total: done + due + billsDue };
      });
      const max = Math.max(1, ...rows.map(r => r.total));
      return `<div class="stack-bars">${rows.map(r => `
        <div class="sb-col" title="${esc(r.label)} · ${r.done} completed, ${r.due} due, ${r.billsDue} bills">
          <div class="sb-track"><div class="sb-stack" style="height:${Math.max(3, Math.round(r.total / max * 100))}%">
            ${r.done ? `<i class="sb-seg violet" style="flex:${r.done}"></i>` : ''}
            ${r.due ? `<i class="sb-seg green" style="flex:${r.due}"></i>` : ''}
            ${r.billsDue ? `<i class="sb-seg amber" style="flex:${r.billsDue}"></i>` : ''}
          </div></div>
          <span class="sb-lbl">${esc(r.short)}</span>
        </div>`).join('')}</div>`;
    }

    /* priority groups — the "priority task" surface, always on the dashboard */
    const prioGroups = [
      { key: 'urgent', label: 'Urgent priority', cls: 'p-urgent' },
      { key: 'high', label: 'High priority', cls: 'p-high' },
      { key: 'medium', label: 'Medium priority', cls: 'p-medium' },
      { key: 'low', label: 'Low priority', cls: 'p-low' }
    ];
    function priorityGroupsHtml() {
      return `<div class="pri-groups">${prioGroups.map(g => {
        const items = open.filter(t => (t.priority || 'medium') === g.key)
          .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
          .slice(0, 3);
        const total = open.filter(t => (t.priority || 'medium') === g.key).length;
        return `<div class="pri-group ${g.cls}">
          <div class="pri-group-head"><span class="dot"></span>${g.label}<span class="n">${total}</span></div>
          ${items.length ? items.map(t => {
            const n = t.dueDate ? Utils.daysUntil(t.dueDate) : null;
            return `<div class="pri-row">
              <button class="check" data-act="task-toggle" data-id="${t.id}" aria-label="Complete task">${ic('check', 11)}</button>
              <div class="info">
                <b title="${esc(t.title)}">${esc(t.title)}</b>
                <div class="meta">
                  <span>${n === null ? 'No deadline' : n < 0 ? `<span style="color:#FFA2A2">${Utils.daysLabel(n)}</span>` : Utils.fmtDate(t.dueDate, 'short')}</span>
                  ${t.category ? `<span>· ${esc(t.category)}</span>` : ''}
                  ${t.source === 'document' ? '<span class="pill pill-violet" style="font-size:9px">Doc</span>' : ''}
                </div>
              </div>
              <button class="icon-btn" style="width:26px;height:26px" data-act="task-edit" data-id="${t.id}" aria-label="Edit task">${ic('edit', 13)}</button>
            </div>`;
          }).join('') : `<div class="pri-empty">Nothing here — ${g.key === 'urgent' ? 'nice work.' : 'add one when it matters.'}</div>`}
        </div>`;
      }).join('')}</div>`;
    }

    /* AI recommendations derived from the same records */
    const recs = [];
    if (overdueTasks.length) recs.push({ cls: 'danger', icon: 'alert', text: `<b>${overdueTasks.length} overdue ${overdueTasks.length === 1 ? 'task' : 'tasks'}.</b> Start with “${esc(overdueTasks[0].title)}” before anything new.` });
    const nextBill = unpaid.filter(b => b.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    if (nextBill) recs.push({ cls: Utils.daysUntil(nextBill.dueDate) <= 3 ? 'warn' : '', icon: 'wallet', text: `<b>${esc(nextBill.title)}</b> · ${Utils.money(nextBill.amount)} is ${Utils.daysLabel(Utils.daysUntil(nextBill.dueDate)).toLowerCase()}.` });
    const renewal = documents.filter(d => d.renewalDate && Utils.daysUntil(d.renewalDate) >= 0 && Utils.daysUntil(d.renewalDate) <= 30).sort((a, b) => a.renewalDate.localeCompare(b.renewalDate))[0];
    if (renewal) recs.push({ icon: 'file', text: `<b>${esc(renewal.title)}</b> renews in ${Utils.daysUntil(renewal.renewalDate)} days — schedule it this week.` });
    const todayEvents = events.filter(e => (e.start || '').slice(0, 10) === today);
    if (todayEvents.length) recs.push({ icon: 'calendar', text: `<b>${todayEvents.length} ${todayEvents.length === 1 ? 'event' : 'events'} today</b>, first at ${Utils.timeLabel((todayEvents[0].start || '').slice(11, 16))}. Block 30 minutes before it.` });
    if (!recs.length) recs.push({ icon: 'sparkles', text: 'Nothing urgent. Use the quiet day to plan next week and clear one low-priority task.' });

    /* bills grouped like a payment sheet */
    const billGroups = [
      { label: 'Overdue', items: unpaid.filter(b => b.dueDate && Utils.daysUntil(b.dueDate) < 0) },
      { label: 'Within 7 days', items: unpaid.filter(b => b.dueDate && Utils.daysUntil(b.dueDate) >= 0 && Utils.daysUntil(b.dueDate) <= 7) },
      { label: 'Later', items: unpaid.filter(b => b.dueDate && Utils.daysUntil(b.dueDate) > 7) }
    ].filter(g => g.items.length);
    const billRows = billGroups.map(g => `<div class="bill-group-head"><span>${g.label}</span><span>${g.items.length}</span></div>
      ${g.items.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')).slice(0, 3).map(b => {
        const n = Utils.daysUntil(b.dueDate);
        return `<div class="bill-row">
          <span class="b-ico">${ic('repeat', 13)}</span>
          <div class="b-main">
            <b>${esc(b.title)}</b>
            <span>${n === null ? 'No date' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 0 ? Math.abs(n) + ' days late' : 'In ' + n + ' days'}${b.recurring && b.recurring !== 'none' ? ' · ' + esc(b.recurring) : ''} · ${esc(b.category || 'General')}</span>
          </div>
          <span class="b-amt neg">-${Utils.money(b.amount)}</span>
          <button class="bill-pay" data-act="bill-paid" data-id="${b.id}" title="Records the payment — LifePilot never moves money">Mark paid</button>
        </div>`;
      }).join('')}`).join('');

    /* documents with a real detail score (how many fields are filled) */
    const docs = documents.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 4);
    function docScore(d) {
      const filled = [d.amount, d.dueDate || d.renewalDate, d.issuer, d.category, d.extractedText].filter(Boolean).length;
      return Math.round(filled / 5 * 100);
    }

    /* today's schedule for the rail */
    const todayItems = [];
    todayEvents.forEach(e => todayItems.push({ time: (e.start || '').slice(11, 16) || '23:59', kind: 'event', title: e.title, sort: (e.start || '').slice(11, 16) || '23:59', act: 'event-open', id: e.id }));
    open.filter(t => t.dueDate === today).forEach(t => todayItems.push({ time: 'Any', kind: 'task', title: t.title, sort: '23:58', act: 'task-edit', id: t.id }));
    unpaid.filter(b => b.dueDate === today).forEach(b => todayItems.push({ time: 'Due', kind: 'bill', title: b.title, sort: '23:57', act: 'bill-open', id: b.id }));
    todayItems.sort((a, b) => a.sort.localeCompare(b.sort));

    const heatDays = Array.from({ length: 28 }, (_, i) => {
      const d = Utils.addDays(today, -27 + i);
      return { label: Utils.fmtDate(d, 'long'), count: logs.filter(l => (l.createdAt || '').slice(0, 10) === d).length };
    });

    const weekStrip = Array.from({ length: 7 }, (_, i) => Utils.addDays(today, -2 + i));

    return `
      ${user.demo ? `<div class="notice warn mb-16">${ic('shield', 15)}<div><b>Demo account with sample records.</b> Everything below is sample data saved to a private demo account. <button class="btn btn-xs btn-ghost" style="vertical-align:middle;margin-left:6px" data-act="reset-demo">Reset sample data</button></div></div>` : ''}

      <div class="page-head">
        <div>
          <h1>${brief.greeting}, ${firstName}!</h1>
          <p>${Utils.fmtDate(today, 'long')} · ${open.length} open ${open.length === 1 ? 'task' : 'tasks'}${overdueTasks.length ? ` · <span style="color:#FFA2A2">${overdueTasks.length} overdue</span>` : ''}${unpaid.length ? ` · ${unpaid.length} unpaid ${unpaid.length === 1 ? 'bill' : 'bills'}` : ''}</p>
        </div>
        <div class="row gap-8 wrap">
          <button class="btn btn-ghost btn-sm" data-act="new-event">${ic('calendar', 14)} Add event</button>
          <button class="btn btn-primary btn-sm" data-act="new-task">${ic('plus', 14)} New task</button>
          <button class="btn btn-primary btn-sm" data-act="upload-doc">${ic('upload', 14)} Upload document</button>
        </div>
      </div>

      <div class="week-strip mb-16">
        ${weekStrip.map(d => {
          const isToday = d === today;
          const count = events.filter(e => (e.start || '').slice(0, 10) === d).length + open.filter(t => t.dueDate === d).length;
          return `<button class="day-pill ${isToday ? 'today' : ''}" data-act="cal-goto" data-date="${d}">
            <span>${Utils.DAYS[Utils.parseDate(d).getDay()]}</span>
            <b>${Utils.parseDate(d).getDate()}</b>
            <em>${isToday ? 'Today' : count ? count + ' item' + (count === 1 ? '' : 's') : 'Clear'}</em>
          </button>`;
        }).join('')}
      </div>

      <div class="mb-16">
        <div class="capture">
          <span class="cap-ico">${ic('sparkles', 16)}</span>
          <input id="quickCapture" placeholder="Capture anything — “pay electricity bill on 12 Dec”, “remind me to call the bank tomorrow”…" aria-label="Quick capture">
          <button class="btn btn-primary btn-sm" data-act="quick-capture">${ic('zap', 13)} Capture</button>
        </div>
        <div class="capture-hint">One line in, a real task or reminder out. LifePilot proposes the details and waits for your confirmation.</div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top">
            <div><div class="kpi-label">Open tasks</div><div class="kpi-value">${open.length}<small>of ${tasks.length}</small></div></div>
            <div class="kpi-ico">${ic('tasks', 17)}</div>
          </div>
          <div class="kpi-foot">${deltaPct(createdSeries.reduce((a, b) => a + b, 0), prev7.reduce((n, d) => n + tasks.filter(t => (t.createdAt || '').slice(0, 10) === d).length, 0))}
            <span class="kpi-spark">${Charts.sparkline(createdSeries, { color: '#A78BFA', width: 62 })}</span>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div><div class="kpi-label">Events ahead</div><div class="kpi-value">${upcomingEvents.filter(e => e.start.slice(0, 10) <= Utils.addDays(today, 7)).length}<small>next 7 days</small></div></div>
            <div class="kpi-ico sky">${ic('calendar', 17)}</div>
          </div>
          <div class="kpi-foot">
            <span class="kpi-delta flat">${upcomingEvents.length ? 'Next: ' + esc((upcomingEvents[0].title || '').slice(0, 22)) : 'Nothing scheduled'}</span>
            <span class="kpi-spark">${Charts.sparkline(next7.map(d => events.filter(e => (e.start || '').slice(0, 10) === d).length), { color: '#38BDF8', width: 62 })}</span>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div><div class="kpi-label">Overdue</div><div class="kpi-value">${overdueTasks.length + overdueBills.length}<small>need action</small></div></div>
            <div class="kpi-ico rose">${ic('alert', 17)}</div>
          </div>
          <div class="kpi-foot">
            <span class="kpi-delta ${overdueTasks.length + overdueBills.length ? 'down' : 'up'}">${overdueTasks.length} tasks · ${overdueBills.length} bills</span>
            <span class="kpi-spark">${Charts.sparkline(next7.map(d => open.filter(t => t.dueDate === d).length), { color: '#FB7185', width: 62 })}</span>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <div><div class="kpi-label">Completed</div><div class="kpi-value">${completed.length}<small>${tasks.length ? Math.round(completed.length / tasks.length * 100) : 0}%</small></div></div>
            <div class="kpi-ico green">${ic('check', 17)}</div>
          </div>
          <div class="kpi-foot">${deltaPct(weekDone, prevDone)}
            <span class="kpi-spark">${Charts.sparkline(doneSeries, { color: '#4ADE80', width: 62 })}</span>
          </div>
        </div>
      </div>

      <div class="dash-cols">
        <div class="dash-col">
          <div class="brief-card">
            <div class="tag">${ic('sparkles', 13)} AI daily briefing</div>
            <div class="greet">${brief.greeting}, ${firstName} — here is what matters today.</div>
            <div class="body">${brief.summary}</div>
            ${brief.bullets.length ? `<ul class="brief-list">${brief.bullets.map(b => `<li>${ic('arrow', 12)}<span>${b}</span></li>`).join('')}</ul>` : ''}
            ${state.planOpen ? `<div class="divider"></div>
              <div class="tiny dim" style="text-transform:uppercase;letter-spacing:.09em;font-weight:700;margin-bottom:8px">Your generated daily plan</div>
              <ol style="margin:0;padding-left:18px;display:grid;gap:7px;font-size:12.5px;color:#C9D2E2">
                ${brief.priorities.length ? brief.priorities.map(t => `<li><b>${esc(t.title)}</b> — ${t.dueDate ? Utils.daysLabel(Utils.daysUntil(t.dueDate)).toLowerCase() : 'no deadline'}, ${esc(t.priority)} priority</li>`).join('') : '<li>Nothing is open. Use the free time to plan next week.</li>'}
              </ol>
              <div class="tiny dim mt-12">Built from ${open.length} open tasks, ${unpaid.length} unpaid bills and ${brief.eventsToday.length} event(s) today.</div>` : ''}
            <div class="row gap-8 mt-16 wrap">
              <button class="btn btn-soft btn-sm" data-act="gen-plan">${ic('zap', 14)} ${state.planOpen ? 'Refresh my daily plan' : 'Generate my daily plan'}</button>
              <button class="btn btn-ghost btn-sm" data-act="go" data-route="assistant">${ic('sparkles', 14)} Ask a question</button>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Priority tasks</h3><div class="sub">Grouped by priority, nearest deadline first</div></div>
              <div class="row gap-6">
                <button class="btn btn-xs btn-ghost" data-act="go" data-route="tasks">Open board</button>
              </div>
            </div>
            ${priorityGroupsHtml()}
            <div class="row gap-8 mt-12 wrap">
              <button class="btn btn-ghost btn-sm" data-act="new-task">${ic('plus', 13)} Add a task</button>
              <span class="tiny dim">${open.length ? focusScore + '/100 focus score today' : 'No open tasks'}</span>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Focus performance</h3><div class="sub">Completed, due and bills across the next 7 days</div></div>
              <span class="live-dot"><i></i> live</span>
            </div>
            ${perfBars()}
            <div class="row between wrap gap-8 mt-12">
              <div class="legend-inline">
                <span><i style="background:#A78BFA"></i> Completed</span>
                <span><i style="background:#4ADE80"></i> Tasks due</span>
                <span><i style="background:#FCD34D"></i> Bills due</span>
              </div>
              <span class="tiny dim">${weekDone} done this week · ${dueSoonCount} due</span>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Your week</h3><div class="sub">Tasks completed per day · last 7 days</div></div>
              <span class="pill pill-violet">${ic('trend', 11)} ${weekDone} done</span>
            </div>
            ${Charts.area({ values: doneSeries, labels: dayLabels, height: 132, color: '#A78BFA', ariaLabel: 'Tasks completed per day over the last seven days', suffix: ' done' })}
            <div class="row between wrap gap-8 mt-12" style="align-items:center">
              <div class="heat-legend">Less ${[0, 1, 2, 3].map(l => `<span class="hm hm-${l}"></span>`).join('')} More</div>
              <span class="tiny dim">${logs.length} logged actions · 4 weeks</span>
            </div>
            <div class="mt-8">${Charts.heatmap(heatDays, { ariaLabel: 'Activity heatmap for the last four weeks' })}</div>
            <div class="chart-foot"><span><b style="color:#CBD5E1">${weekDone}</b> completed</span><span><b style="color:#CBD5E1">${createdSeries.reduce((a, b) => a + b, 0)}</b> added</span><span><b style="color:${overdueTasks.length ? '#FFA2A2' : '#CBD5E1'}">${overdueTasks.length}</b> overdue</span></div>
          </div>
        </div>

        <div class="dash-col">
          <div class="card">
            <div class="card-head"><div><h3>Focus efficiency</h3><div class="sub">Done vs still due this week</div></div><span class="pill pill-violet">${ic('target', 11)} this week</span></div>
            <div class="gauge">
              ${Charts.ring(efficiency, { label: 'on track', color: efficiency >= 70 ? '#4ADE80' : efficiency >= 40 ? '#A78BFA' : '#FBBF24' })}
              <div class="gauge-copy">
                <div class="big">${weekDone} of ${weekDone + dueSoonCount} done</div>
                <p>${efficiency >= 70 ? 'Ahead of the week — keep the rhythm.' : efficiency >= 40 ? 'Halfway there. Close one more today.' : 'A lot is still open. Start with the top priority task.'}</p>
              </div>
            </div>
            <div class="kpi-strip mt-16">
              <div class="kpi"><span>Done 7d</span><b>${weekDone}</b><em>${doneSeries.filter(v => v > 0).length} active days</em></div>
              <div class="kpi"><span>Due 7d</span><b>${dueSoonCount}</b><em>open tasks</em></div>
              <div class="kpi"><span>Overdue</span><b style="color:${overdueTasks.length ? '#FFA2A2' : 'inherit'}">${overdueTasks.length}</b><em>needs action</em></div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><h3>AI recommendations</h3><div class="sub">Rule-based, from your own records</div></div></div>
            <div class="rec-list">
              ${recs.slice(0, 4).map(r => `<div class="rec-item ${r.cls || ''}"><span class="ico">${ic(r.icon, 12)}</span><span>${r.text}</span></div>`).join('')}
            </div>
            <button class="btn btn-ghost btn-sm btn-block mt-12" data-act="go" data-route="assistant">${ic('bot', 13)} Open the assistant</button>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Smart calendar</h3><div class="sub">${Utils.fmtDate(today, 'long')}</div></div>
              <button class="btn btn-xs btn-ghost" data-act="go" data-route="calendar">Open</button>
            </div>
            ${todayItems.length ? `<div class="rail-item-list">${todayItems.slice(0, 5).map(i => `<div class="rail-item">
              <span class="time">${esc(i.time)}</span>
              <span class="sq ${i.kind}"></span>
              <span class="txt" data-act="${i.act}" data-id="${i.id}" style="cursor:pointer">${esc(i.title)}</span>
            </div>`).join('')}</div>` : `<div class="tiny dim" style="padding:6px 0 10px">Nothing scheduled today. Add an event or leave the space open.</div>`}
            <div class="row gap-8 mt-12 wrap">
              <button class="btn btn-soft btn-sm" data-act="new-event">${ic('plus', 13)} Add event</button>
              <button class="btn btn-ghost btn-sm" data-act="new-reminder">${ic('bell', 13)} Reminder</button>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Bills due soon</h3><div class="sub">${unpaid.length} unpaid · ${Utils.money(unpaid.reduce((n, b) => n + Number(b.amount || 0), 0))}</div></div>
              <button class="btn btn-xs btn-ghost" data-act="go" data-route="bills">All bills</button>
            </div>
            ${billRows || `<div class="tiny dim" style="padding:6px 0">No unpaid bills. Everything is settled.</div>`}
            <p class="tiny dim mt-12">Marking paid only records that you paid elsewhere — LifePilot never moves money.</p>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Documents</h3><div class="sub">${documents.length} stored · ${documents.filter(d => d.status === 'needs_review').length} to confirm</div></div>
              <button class="btn btn-xs btn-ghost" data-act="go" data-route="documents">Open</button>
            </div>
            ${docs.length ? `<div class="doc-rows">${docs.map(d => `<div class="doc-row" data-act="doc-open" data-id="${d.id}">
              <div class="d-ico">${(d.fileType || '').includes('pdf') ? 'PDF' : (d.fileType || '').includes('image') ? 'IMG' : 'DOC'}</div>
              <div style="min-width:0">
                <span class="d-name">${esc(d.title)}</span>
                <span class="d-sub">${d.amount ? Utils.money(d.amount) : 'No amount'} · ${esc(d.category || 'General')}</span>
              </div>
              <div class="d-side">
                <span class="pill ${d.status === 'needs_review' ? 'pill-warn' : 'pill-success'}">${d.status === 'needs_review' ? 'Review' : 'Confirmed'}</span>
                <span class="d-score">${docScore(d)}% detail</span>
              </div>
            </div>`).join('')}</div>` : `<div class="tiny dim" style="padding:6px 0">No documents yet. Upload a bill and LifePilot reads the details.</div>`}
          </div>

          <div class="card">
            <div class="card-head"><h3>Quick actions</h3></div>
            <div class="quick-grid">
              <button class="quick-btn" data-act="upload-doc">${ic('upload', 17)} Upload</button>
              <button class="quick-btn" data-act="new-task">${ic('plus', 17)} Task</button>
              <button class="quick-btn" data-act="new-bill">${ic('wallet', 17)} Bill</button>
              <button class="quick-btn" data-act="new-event">${ic('calendar', 17)} Event</button>
              <button class="quick-btn" data-act="go" data-route="assistant">${ic('sparkles', 17)} Ask AI</button>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div><h3>Recent AI activity</h3><div class="sub">Every action is logged</div></div>
              <button class="btn btn-xs btn-ghost" data-act="go" data-route="automations">History</button>
            </div>
            ${logs.length ? `<div class="activity-feed">${logs.slice(0, 4).map(l => {
              const cls = l.status === 'failed' ? 'failed' : l.status === 'pending_approval' ? 'pending' : 'completed';
              return `<div class="act-item">
                <div class="ico ${cls}">${ic(cls === 'failed' ? 'alert' : cls === 'pending' ? 'clock' : 'check', 13)}</div>
                <div class="t"><b>${esc(l.action)}</b><span>${esc(l.relatedLabel || l.detail || '')}</span></div>
                <time>${Utils.relTime(l.createdAt)}</time>
              </div>`;
            }).join('')}</div>` : emptyState('No activity yet', 'Upload a document or ask the assistant to do something.', 'zap')}
          </div>
        </div>
      </div>`;
  };

  /* ---------------- assistant ---------------- */
  function chatContext() {
    return {
      user,
      tasks: Store.all('tasks'),
      bills: Store.all('bills'),
      events: Store.all('events'),
      documents: Store.all('documents'),
      reminders: Store.all('reminders'),
      activeDocumentId: state.activeDocumentId || null
    };
  }

  function initialChat() {
    if (state.chat.length) return;
    const b = AiCore.buildBriefing(chatContext());
    state.chat.push({
      role: 'ai',
      html: `<p>Hi ${esc((user.name || '').split(' ')[0])} — I'm your LifePilot agent. I work directly on your own records: I can create tasks and reminders, read your uploaded documents, build a plan, and tell you what is about to bite.</p><p style="margin-top:8px;color:var(--muted);font-size:12.5px">${b.summary.replace(/^[^.]*\.\s*/, '')}</p>`
    });
  }

  function messageHtml(m, idx) {
    if (m.role === 'user') {
      return `<div class="msg user"><div class="av">You</div><div class="bubble">${esc(m.text)}</div></div>`;
    }
    return `<div class="msg ai"><div class="av">${ic('bot', 15)}</div><div>
      <div class="bubble">${m.html}</div>
      ${m.action ? `<div class="action-card">
        <div class="hd">${ic('zap', 12)} Proposed action · awaits your confirmation</div>
        <div class="kv">${(m.fields || []).map(f => `<span>${esc(f[0])}</span><div>${esc(f[1])}</div>`).join('')}</div>
        <div class="acts">
          <button class="btn btn-primary btn-sm" data-act="ai-confirm" data-idx="${idx}">${ic('check', 14)} ${esc(m.action.label)}</button>
          <button class="btn btn-ghost btn-sm" data-act="ai-cancel" data-idx="${idx}">Cancel</button>
        </div>
        <div class="tiny dim" style="margin-top:9px">Nothing is saved until you confirm.</div>
      </div>` : ''}
    </div></div>`;
  }

  views.assistant = function () {
    initialChat();
    const suggestions = ['What should I complete today?', 'Show my overdue tasks', 'Which payments are due this week?', 'Summarise my latest document', 'Organise my schedule for tomorrow', 'Find my upcoming document renewals'];

    return `
      <div class="page-head">
        <div><h1>AI Personal Assistant</h1><p>Ask in plain language. I propose an action, you confirm, then I save it and log it.</p></div>
        <span class="pill pill-violet">${ic('bot', 12)} On-device agent</span>
      </div>
      <div class="chat-shell">
        <div class="chat-scroll" id="chatScroll">
          <div class="chat-inner" id="chatInner">
            ${state.chat.map(messageHtml).join('')}
            ${state.thinking ? `<div class="msg ai"><div class="av">${ic('bot', 15)}</div><div class="bubble"><div class="typing"><i></i><i></i><i></i></div></div></div>` : ''}
          </div>
        </div>
        <div class="chat-input-wrap">
          <div class="chat-input-inner">
            <div class="chips">${suggestions.map(s => `<button class="chip" data-act="chat-chip" data-text="${esc(s)}">${esc(s)}</button>`).join('')}</div>
            <div class="chat-input">
              <textarea id="chatText" rows="1" placeholder="e.g. Remind me to pay my electricity bill on December 5" aria-label="Message"></textarea>
              <button class="send" data-act="chat-send" aria-label="Send">${ic('send', 16)}</button>
            </div>
            <p class="tiny dim mt-8" style="line-height:1.5">Built-in rule engine running in your browser against your own records — no third-party AI service or API key is used, and your records stay in your private LifePilot account. Actions always require your confirmation.</p>
          </div>
        </div>
      </div>`;
  };

  function sendChat(text) {
    const msg = String(text || '').trim();
    if (!msg) return;
    state.chat.push({ role: 'user', text: msg });
    state.thinking = true;
    render();
    const input = $('#chatText');
    if (input) input.value = '';
    setTimeout(() => {
      let reply;
      try {
        reply = AiCore.parseCommand(msg, chatContext());
      } catch (e) {
        reply = { reply: 'Something went wrong while reading that. Please try rephrasing.' };
      }
      state.thinking = false;
      state.chat.push({ role: 'ai', html: reply.reply, action: reply.action || null, fields: reply.action ? reply.action.fields : null });
      if (reply.followUps && reply.followUps.length) state.lastReply = reply.followUps;
      Store.log({ action: 'Assistant query', detail: msg.slice(0, 160), status: 'completed', approval: 'not_required' });
      render();
      const sc = $('#chatScroll'); if (sc) sc.scrollTop = sc.scrollHeight;
    }, 420);
  }

  /* Writes a confirmed proposal to the right collection and logs it. */
  function commitProposal(a) {
    if (a.kind === 'task') {
      const rec = Store.create('tasks', Object.assign({ source: 'ai', status: 'todo', description: '' }, a.data));
      Store.log({ action: 'Task created', detail: `“${rec.title}” created from an assistant request after confirmation.`, status: 'completed', approval: 'approved', relatedType: 'task', relatedId: rec.id, relatedLabel: rec.title });
      Store.notify({ key: `task_created_${rec.id}`, kind: 'info', title: 'Task created', body: rec.title });
      Store.bumpAutomation('task_prioritization');
      return {
        rec,
        message: `Task saved to My Tasks — <b>${esc(rec.title)}</b>${rec.dueDate ? ', due ' + Utils.fmtDate(rec.dueDate) : ''}.`,
        toast: ['Task saved and logged in AI activity.', 'Task created']
      };
    }
    if (a.kind === 'reminder') {
      const rec = Store.create('reminders', Object.assign({ status: 'active' }, a.data));
      Store.log({ action: 'Reminder scheduled', detail: `“${rec.title}” set for ${Utils.fmtDateTime(rec.dateTime)}.`, status: 'completed', approval: 'approved', relatedType: 'reminder', relatedId: rec.id, relatedLabel: rec.title });
      return {
        rec,
        message: `Reminder saved for <b>${Utils.fmtDate(rec.dateTime, 'long')}</b> at ${Utils.timeLabel(rec.dateTime.slice(11, 16))}.`,
        toast: ['Reminder saved.', 'Reminder created']
      };
    }
    const conflicts = Store.all('events').filter(e => e.start && a.data.start && e.start.slice(0, 10) === a.data.start.slice(0, 10) && ((e.start < a.data.end) && (e.end > a.data.start)));
    const rec = Store.create('events', a.data);
    Store.log({ action: 'Event added', detail: `“${rec.title}” added to the calendar.`, status: 'completed', approval: 'approved', relatedType: 'event', relatedId: rec.id, relatedLabel: rec.title });
    return {
      rec,
      message: `Event added on ${Utils.fmtDate(rec.start, 'long')}.`,
      warning: conflicts.length ? `Note: this overlaps “${esc(conflicts[0].title)}”. Nothing was moved.` : null,
      toast: ['Event added to your calendar.', 'Calendar updated']
    };
  }

  function executeAction(idx) {
    const m = state.chat[idx];
    if (!m || !m.action) return;
    const a = m.action;
    try {
      const result = commitProposal(a);
      m.html += `<p style="margin-top:10px;color:#86EFAC;font-size:12.5px">${ic('check', 12)} ${result.message}</p>`;
      if (result.warning) m.html += `<p style="margin-top:6px;color:#FCD34D;font-size:12.5px">${result.warning}</p>`;
      m.action = null;
      m.fields = null;
      Store.syncNotifications();
      render();
      toast(result.toast[0], 'success', result.toast[1]);
    } catch (err) {
      toast(err.message, 'error', 'Action failed');
      Store.log({ action: a.kind === 'task' ? 'Task creation' : a.kind === 'reminder' ? 'Reminder creation' : 'Event creation', detail: 'The action failed after confirmation.', status: 'failed', approval: 'approved', error: err.message });
      render();
    }
  }

  function stripHtml(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /* one-line capture: parse, propose, confirm, then write */
  function quickCapture(text) {
    const raw = String(text || '').trim();
    if (!raw) { toast('Try “pay electricity bill on 12 Dec” or “remind me to call the bank tomorrow”.', 'info', 'Nothing to capture'); return; }
    let reply;
    try { reply = AiCore.parseCommand(raw, chatContext()); }
    catch (err) { toast('That sentence could not be read. Try rephrasing it.', 'error', 'Could not parse'); return; }
    if (!reply.action) {
      toast(stripHtml(reply.reply).slice(0, 220), 'info', 'LifePilot');
      return;
    }
    const a = reply.action;
    modal({
      title: 'Capture this?',
      subtitle: 'Read from one line. Nothing is saved until you confirm.',
      body: `<div class="action-card" style="margin-top:0;max-width:none">
          <div class="hd">${ic('sparkles', 12)} Proposed ${esc(a.kind)}</div>
          <div class="kv">${(a.fields || []).map(f => `<span>${esc(f[0])}</span><div>${esc(f[1])}</div>`).join('')}</div>
        </div>
        <p class="tiny dim mt-8">You can edit the details afterwards in ${a.kind === 'task' ? 'My Tasks' : a.kind === 'reminder' ? 'the Reminder Center' : 'the Calendar'}.</p>`,
      submitText: a.label,
      onSubmit: () => {
        const result = commitProposal(a);
        const input = $('#quickCapture');
        if (input) input.value = '';
        Store.syncNotifications();
        render();
        toast(result.toast[0], 'success', result.toast[1]);
      }
    });
  }

  /* ---------------- global wiring ---------------- */
  function bind() {
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (!el) {
        if (!e.target.closest('.popover') && !e.target.closest('[data-act="toggle-notifs"]') && !e.target.closest('[data-act="toggle-menu"]')) closePopover();
        return;
      }
      const act = el.dataset.act;
      const fn = handlers[act];
      if (fn) { e.preventDefault(); fn(el, e); }
    });

    document.addEventListener('change', e => {
      const el = e.target.closest('[data-change]');
      if (!el) return;
      const fn = changeHandlers[el.dataset.change];
      if (fn) fn(el);
    });

    let inputTimer = null;
    document.addEventListener('input', e => {
      const el = e.target.closest('[data-input]');
      if (!el) return;
      const fn = inputHandlers[el.dataset.input];
      if (!fn) return;
      clearTimeout(inputTimer);
      inputTimer = setTimeout(() => fn(el), 180);
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { closePopover(); const sb = $('#sidebar'); if (sb) { sb.classList.remove('open'); $('#scrim').classList.remove('show'); } }
      if (e.key === 'Enter' && e.target && e.target.id === 'chatText' && !e.shiftKey) { e.preventDefault(); sendChat(e.target.value); }
      if (e.key === 'Enter' && e.target && e.target.id === 'quickCapture') { e.preventDefault(); quickCapture(e.target.value); }
      if (e.key === 'Enter' && e.target && e.target.id === 'globalSearch') {
        state.taskQuery = e.target.value.trim();
        state.taskFilter = 'all';
        go('tasks');
      }
    });

    window.addEventListener('hashchange', () => {
      const r = (location.hash || '#dashboard').slice(1);
      state.route = PAGE_META[r] ? r : 'dashboard';
      state.planOpen = false;
      closePopover();
      const sb = $('#sidebar'); if (sb) sb.classList.remove('open');
      const scrim = $('#scrim'); if (scrim) scrim.classList.remove('show');
      render();
      window.scrollTo({ top: 0 });
    });
  }

  /* ---------------- core handlers ---------------- */
  function registerCoreHandlers() {
    handlers['go'] = el => go(el.dataset.route || 'dashboard');
    handlers['toggle-sidebar'] = () => {
      const sb = $('#sidebar'); const scrim = $('#scrim');
      sb.classList.toggle('open'); scrim.classList.toggle('show', sb.classList.contains('open'));
    };
    handlers['close-sidebar'] = () => {
      $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('show');
    };
    handlers['toggle-notifs'] = () => togglePopover('notifs');
    handlers['toggle-menu'] = () => togglePopover('menu');
    handlers['close-popover'] = () => closePopover();
    handlers['mark-read'] = () => { Store.markAllRead(); renderPopover(); updateShell(); };
    handlers['gen-plan'] = () => {
      state.planOpen = !state.planOpen;
      Store.log({ action: 'Daily briefing generated', detail: 'Briefing and daily plan rebuilt from live tasks, bills and events.', status: 'completed', approval: 'not_required' });
      Store.bumpAutomation('daily_briefing');
      render();
      toast('Daily plan built from your live records.', 'success', 'Plan ready');
    };
    handlers['task-toggle'] = el => {
      const t = Store.find('tasks', el.dataset.id);
      if (!t) return;
      const completed = t.status === 'completed';
      Store.update('tasks', t.id, { status: completed ? 'todo' : 'completed', completedAt: completed ? null : Utils.nowISO() });
      Store.log({ action: completed ? 'Task reopened' : 'Task completed', detail: `“${t.title}” marked ${completed ? 'open' : 'completed'} by you.`, status: 'completed', approval: 'not_required', relatedType: 'task', relatedId: t.id, relatedLabel: t.title });
      Store.syncNotifications();
      render();
    };
    handlers['export-data'] = () => downloadData();
    handlers['logout'] = async () => {
      await Store.logout();
      location.href = 'auth.html';
    };
    handlers['reset-demo'] = () => confirmAction({
      title: 'Reset sample data?',
      message: 'This replaces every task, document, bill, reminder, event and log in this demo account with a fresh set of clearly-labelled sample records.',
      confirmText: 'Reset sample data',
      danger: false,
      onConfirm: () => { Store.resetDemo(); render(); toast('Sample data has been reset.', 'success', 'Demo reset'); }
    });
    handlers['quick-capture'] = () => { const input = $('#quickCapture'); quickCapture(input ? input.value : ''); };
    handlers['chat-chip'] = el => { const ta = $('#chatText'); if (ta) { ta.value = el.dataset.text; } sendChat(el.dataset.text); };
    handlers['chat-send'] = () => sendChat($('#chatText').value);
    handlers['ai-confirm'] = el => executeAction(Number(el.dataset.idx));
    handlers['ai-cancel'] = el => {
      const idx = Number(el.dataset.idx);
      const m = state.chat[idx];
      if (m) {
        Store.log({ action: 'Action rejected', detail: `You cancelled the proposed ${m.action ? m.action.kind : 'action'}.`, status: 'rejected', approval: 'rejected' });
        m.html += '<p style="margin-top:10px;font-size:12.5px;color:var(--muted)">Cancelled — nothing was saved.</p>';
        m.action = null; m.fields = null;
      }
      render();
      toast('Cancelled. No changes were made.', 'info');
    };
  }

  function downloadData() {
    const data = Store.exportData();
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lifepilot-export-${Utils.today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Your data has been exported as JSON.', 'success', 'Export ready');
  }

  /* ---------------- boot ---------------- */
  function start() {
    user = Store.user();
    if (!user) { location.replace('auth.html'); return; }
    if (user.settings && user.settings.theme === 'midnight') document.documentElement.classList.add('theme-midnight');
    Utils.setDateStyle((user.settings && user.settings.dateFormat) || 'DD MMM YYYY');
    Store.syncNotifications();
    const briefingAutomation = Store.automation('daily_briefing');
    if (briefingAutomation && briefingAutomation.enabled) Store.bumpAutomation('daily_briefing');
    const root = document.getElementById('app');
    root.innerHTML = shellHtml();
    registerCoreHandlers();
    bind();
    const hash = (location.hash || '#dashboard').slice(1);
    state.route = PAGE_META[hash] ? hash : 'dashboard';
    render();
    if (state.route === 'assistant') {
      const sc = $('#chatScroll'); if (sc) sc.scrollTop = sc.scrollHeight;
    }
  }

  return {
    start, render, go, toast, modal, confirmAction, field, emptyState, priorityPill, statusPill, taskRow,
    views, handlers, state,
    on: (name, fn) => { handlers[name] = fn; },
    onChange: (name, fn) => { changeHandlers[name] = fn; },
    onInput: (name, fn) => { inputHandlers[name] = fn; },
    getUser: () => user,
    downloadData,
    sendChat, chatContext
  };
})();
