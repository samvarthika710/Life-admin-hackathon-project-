/* LifePilot — feature modules. Every action writes to the same store the
   dashboard and analytics read from. */

(function () {
  const S = Store, U = Utils, esc = U.esc;
  const views = App.views;
  const state = App.state;

  /* small helpers */
  const optionList = (list, current) => list.map(o => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}"${String(v) === String(current) ? ' selected' : ''}>${esc(l)}</option>`;
  }).join('');

  function iconAction(act, id, icon, label, extra) {
    return `<button class="icon-btn" data-act="${act}" data-id="${id}" aria-label="${esc(label)}" title="${esc(label)}" ${extra || ''}>${ic(icon, 15)}</button>`;
  }

  const CATEGORIES = ['Utility', 'Education', 'Insurance', 'Subscription', 'Health', 'Housing', 'Finance', 'Work', 'Personal', 'General'];
  const PRIORITIES = [['urgent', 'Urgent'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
  const TASK_STATUS = [['todo', 'To do'], ['in_progress', 'In progress'], ['completed', 'Completed']];

  function billState(b) {
    if (b.status === 'paid') return { key: 'paid', label: 'Paid', pill: 'pill-success' };
    const d = U.daysUntil(b.dueDate);
    if (d === null) return { key: 'unpaid', label: 'Unpaid', pill: 'pill-neutral' };
    if (d < 0) return { key: 'overdue', label: 'Overdue', pill: 'pill-error' };
    if (d <= 7) return { key: 'due_soon', label: 'Due soon', pill: 'pill-warn' };
    return { key: 'unpaid', label: 'Unpaid', pill: 'pill-neutral' };
  }

  /* ============================================================
     DOCUMENTS
     ============================================================ */
  views.documents = function () {
    const docs = S.all('documents').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const q = state.docQuery.toLowerCase();
    const filtered = docs.filter(d => {
      if (state.docCategory !== 'all' && d.category !== state.docCategory) return false;
      if (state.docStatus !== 'all' && d.status !== state.docStatus) return false;
      if (!q) return true;
      return [d.title, d.issuer, d.category, d.notes, d.fileName].join(' ').toLowerCase().includes(q);
    });
    const cats = Array.from(new Set(docs.map(d => d.category).filter(Boolean)));
    const needsReview = docs.filter(d => d.status === 'needs_review').length;

    return `
      <div class="page-head">
        <div><h1>Smart Documents</h1><p>${docs.length} document${docs.length === 1 ? '' : 's'} · ${needsReview} waiting for your confirmation</p></div>
        <button class="btn btn-primary btn-sm" data-act="upload-doc">${ic('upload', 14)} Upload document</button>
      </div>

      <div class="card mb-16" style="padding:16px">
        <div class="row gap-16 wrap between">
          <div class="row gap-12" style="min-width:0">
            <div class="doc-ico" style="background:rgba(139,92,246,.14);color:var(--primary-2)">${ic('scan', 18)}</div>
            <div style="min-width:0">
              <b style="font-size:13.5px">Upload → understand → organise</b>
              <p class="small muted" style="margin-top:2px">PDF, JPG, PNG or TXT. LifePilot extracts the issuer, amount and dates, then asks you to confirm before it creates anything.</p>
            </div>
          </div>
          <span class="pill pill-warn">${ic('alert', 11)} Text-based extraction</span>
        </div>
      </div>

      <div class="toolbar">
        <div class="search">
          ${ic('search', 15)}
          <input class="input" id="docSearch" data-input="doc-search" placeholder="Search documents, issuers, notes…" value="${esc(state.docQuery)}">
        </div>
        <select class="select" data-change="doc-cat" aria-label="Filter by category">
          <option value="all">All categories</option>
          ${optionList(cats, state.docCategory)}
        </select>
        <select class="select" data-change="doc-status" aria-label="Filter by status">
          ${optionList([['all', 'All statuses'], ['needs_review', 'Needs review'], ['confirmed', 'Confirmed']], state.docStatus)}
        </select>
        ${(state.docQuery || state.docCategory !== 'all' || state.docStatus !== 'all') ? `<button class="btn btn-ghost btn-sm" data-act="doc-clear">Clear</button>` : ''}
      </div>

      ${filtered.length ? `<div class="doc-grid">${filtered.map(d => {
        const due = d.dueDate || d.renewalDate;
        const n = due ? U.daysUntil(due) : null;
        return `<div class="doc-card">
          <div class="doc-top">
            <div class="doc-ico">${(d.fileType || '').includes('pdf') ? 'PDF' : (d.fileType || '').includes('image') ? 'IMG' : 'TXT'}</div>
            <div class="info">
              <b title="${esc(d.title)}">${esc(d.title)}</b>
              <span>${esc(d.issuer || 'Issuer not detected')} · ${esc(d.category || 'General')}</span>
            </div>
            ${d.status === 'needs_review' ? '<span class="pill pill-warn">Review</span>' : '<span class="pill pill-success">Confirmed</span>'}
          </div>
          <div class="doc-fields">
            <div><span>Amount</span><b>${d.amount ? U.money(d.amount) : '<span class="missing-field">Not detected</span>'}</b></div>
            <div><span>${d.renewalDate ? 'Renews' : 'Due'}</span><b>${due ? U.fmtDate(due) : '<span class="missing-field">Not detected</span>'}</b></div>
            <div><span>Uploaded</span><b>${U.fmtDate(d.createdAt)}</b></div>
            <div><span>Time left</span><b>${n === null ? '—' : n < 0 ? '<span style="color:#FCA5A5">' + U.daysLabel(n) + '</span>' : U.daysLabel(n)}</b></div>
          </div>
          <div class="doc-foot">
            <div class="row gap-6">
              <button class="btn btn-xs btn-soft" data-act="doc-open" data-id="${d.id}">${ic('eye', 12)} Open</button>
              ${d.status === 'needs_review' ? `<button class="btn btn-xs btn-primary" data-act="doc-review" data-id="${d.id}">Confirm</button>` : ''}
            </div>
            <div class="row gap-2">
              ${iconAction('doc-task', d.id, 'tasks', 'Create task from this document')}
              ${iconAction('doc-delete', d.id, 'trash', 'Delete document')}
            </div>
          </div>
        </div>`;
      }).join('')}</div>` : App.emptyState(
        docs.length ? 'No documents match those filters' : 'No documents yet',
        docs.length ? 'Try a different category, status or search term.' : 'Upload a bill, receipt or renewal notice. LifePilot reads the details and prepares the follow-up work for you.',
        'file',
        `<button class="btn btn-primary btn-sm" data-act="upload-doc">${ic('upload', 14)} Upload your first document</button>`
      )}
    `;
  };

  function readFileAs(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('That file could not be read.'));
      if (file.type === 'text/plain' || /\.txt$/i.test(file.name)) r.readAsText(file);
      else r.readAsDataURL(file);
    });
  }

  const SAMPLE_BILL = () => [
    'BESCOM — Bangalore Electricity Supply Company Limited',
    'Electricity Bill / Tax Invoice',
    `Consumer: ${App.getUser().name}`,
    'Account No: 4432-8891',
    `Bill Date: ${U.fmtDate(U.addDays(U.today(), -6))}`,
    `Due Date: ${U.fmtDate(U.addDays(U.today(), 5))}`,
    'Units consumed: 212 kWh',
    'Amount Payable: ₹1,250',
    'Pay before the due date to avoid a late payment fee of ₹50.'
  ].join('\n');

  async function handleUpload(file) {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'text/plain'];
    if (!allowed.includes(file.type) && !/\.(pdf|jpe?g|png|txt)$/i.test(file.name)) {
      App.toast('Only PDF, JPG, PNG and TXT files are accepted.', 'error', 'Unsupported file');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      App.toast('Documents must be under 1.5 MB so they upload quickly.', 'error', 'File too large');
      return;
    }
    let dataUrl;
    try { dataUrl = await readFileAs(file); }
    catch (e) { App.toast(e.message, 'error', 'Upload failed'); return; }

    const isText = file.type === 'text/plain' || /\.txt$/i.test(file.name);
    const draft = {
      fileName: file.name,
      fileType: file.type || (isText ? 'text/plain' : 'application/octet-stream'),
      fileSize: file.size,
      dataUrl,
      extractedText: isText ? dataUrl : ''
    };
    openUploadModal(draft);
  }

  function openUploadModal(draft) {
    const canPreview = (draft.fileType || '').startsWith('image/') || (draft.fileType || '').includes('pdf');
    App.modal({
      title: 'Read this document',
      subtitle: 'Step 1 of 2 — confirm the text LifePilot should read.',
      size: 'lg',
      body: `
        <div class="notice mb-16">${ic('alert', 15)}<div>Scanned-image OCR is not enabled in this build, so LifePilot reads the text you paste below. Nothing else is invented — fields it cannot find stay empty.</div></div>
        <div class="extract-grid">
          <div>
            ${App.field('Document text', `<textarea class="textarea" name="text" rows="10" style="min-height:230px;font-family:ui-monospace,Menlo,monospace;font-size:12px" placeholder="Paste the text from the bill or letter here…">${esc(draft.extractedText)}</textarea>`, true)}
            <div class="row gap-8 wrap" style="margin-top:-6px">
              <button type="button" class="btn btn-ghost btn-xs" data-act="load-sample">Use a sample electricity bill</button>
              <span class="tiny dim">${esc(draft.fileName)} · ${(draft.fileSize / 1024).toFixed(0)} KB</span>
            </div>
          </div>
          <div>
            <div class="tiny dim" style="text-transform:uppercase;letter-spacing:.09em;font-weight:700;margin-bottom:7px">Attached file</div>
            ${canPreview ? (draft.fileType.startsWith('image/')
              ? `<img src="${draft.dataUrl}" alt="Uploaded document preview" style="width:100%;max-height:260px;object-fit:contain;border:1px solid var(--border);border-radius:10px;background:var(--bg-soft)">`
              : `<iframe src="${draft.dataUrl}" title="PDF preview" style="width:100%;height:260px;border:1px solid var(--border);border-radius:10px"></iframe>`)
              : `<pre class="source-text" style="max-height:260px">${esc((draft.dataUrl || '').slice(0, 1200))}</pre>`}
            <p class="tiny dim mt-8">The file is uploaded to your private cloud storage only after you confirm.</p>
          </div>
        </div>`,
      submitText: 'Extract details',
      onSubmit: (data) => {
        const text = (data.text || '').trim();
        if (text.length < 12) throw new Error('Paste at least a line or two of the document text so the details can be extracted.');
        draft.extractedText = text;
        openReviewModal(draft);
      }
    });
  }

  function openReviewModal(draft, existingDoc) {
    const result = AiCore.extractDocument(draft.extractedText || existingDoc && existingDoc.extractedText || '');
    const f = existingDoc ? {
      title: existingDoc.title, category: existingDoc.category, issuer: existingDoc.issuer,
      amount: existingDoc.amount, dueDate: existingDoc.dueDate, renewalDate: existingDoc.renewalDate,
      issueDate: existingDoc.issueDate, instructions: existingDoc.instructions, notes: existingDoc.notes
    } : result.fields;

    App.modal({
      title: 'Confirm the extracted details',
      subtitle: 'Step 2 of 2 — correct anything that looks wrong. Nothing is saved until you confirm.',
      size: 'lg',
      body: `
        <div class="row gap-8 wrap mb-16">
          <span class="pill pill-violet">${ic('sparkles', 11)} ${result.confidence}% of fields detected</span>
          ${result.missing.length ? `<span class="pill pill-warn">${result.missing.length} field${result.missing.length === 1 ? '' : 's'} missing — please fill in</span>` : '<span class="pill pill-success">All key fields found</span>'}
        </div>
        <div class="extract-grid">
          <div>
            <div class="form-grid">
              <label class="field full"><span>Document title</span><input class="input" name="title" value="${esc(f.title || '')}" required></label>
              <label class="field"><span>Category</span><select class="select" name="category">${optionList(CATEGORIES, f.category)}</select></label>
              <label class="field"><span>Issuer</span><input class="input" name="issuer" value="${esc(f.issuer || '')}" placeholder="Not detected"></label>
              <label class="field"><span>Amount (₹)</span><input class="input" name="amount" type="number" min="0" step="0.01" value="${f.amount ?? ''}" placeholder="Not detected"></label>
              <label class="field"><span>Due date</span><input class="input" name="dueDate" type="date" value="${f.dueDate || ''}"></label>
              <label class="field"><span>Renewal date</span><input class="input" name="renewalDate" type="date" value="${f.renewalDate || ''}"></label>
              <label class="field"><span>Issue date</span><input class="input" name="issueDate" type="date" value="${f.issueDate || ''}"></label>
              <label class="field full"><span>Important instruction</span><input class="input" name="instructions" value="${esc(f.instructions || '')}" placeholder="e.g. late fee after due date"></label>
              <label class="field full"><span>Notes</span><textarea class="textarea" name="notes" rows="2">${esc(f.notes || '')}</textarea></label>
            </div>
            ${existingDoc ? '' : `<div class="divider"></div>
            <div class="stack gap-8">
              <label class="checkbox"><input type="checkbox" name="makeTask" value="1" checked> Create a task for this${f.dueDate ? ' (due ' + U.fmtDate(f.dueDate) + ')' : ''}</label>
              <label class="checkbox"><input type="checkbox" name="makeReminder" value="1" checked> Schedule reminders before the due date</label>
            </div>`}
          </div>
          <div>
            <div class="tiny dim" style="text-transform:uppercase;letter-spacing:.09em;font-weight:700;margin-bottom:7px">Text LifePilot read</div>
            <div class="source-text">${esc((draft.extractedText || (existingDoc && existingDoc.extractedText) || '').slice(0, 2400))}</div>
            <p class="tiny dim mt-8">Missing dates or amounts are left blank on purpose — LifePilot never invents a figure.</p>
          </div>
        </div>`,
      submitText: existingDoc ? 'Save changes' : 'Confirm & save',
      onSubmit: (data) => {
        if (data.amount === '' || data.amount === undefined) data.amount = null;
        if (existingDoc) {
          S.update('documents', existingDoc.id, {
            title: data.title, category: data.category, issuer: data.issuer || null,
            amount: data.amount === null ? null : Number(data.amount),
            dueDate: data.dueDate || null, renewalDate: data.renewalDate || null,
            issueDate: data.issueDate || null, instructions: data.instructions || null,
            notes: data.notes || null, status: 'confirmed'
          });
          S.log({ action: 'Document updated', detail: `“${data.title}” details were corrected and confirmed.`, status: 'completed', approval: 'approved', relatedType: 'document', relatedId: existingDoc.id, relatedLabel: data.title });
          App.toast('Document details updated.', 'success');
          App.render();
          return;
        }
        const draftCopy = Object.assign({}, draft);
        delete draftCopy.dataUrl;
        const dup = S.all('documents').find(d =>
          (d.fileName && d.fileName === draft.fileName) ||
          (d.amount && data.amount && Number(d.amount) === Number(data.amount) && (d.issuer || '').toLowerCase() === (data.issuer || '').toLowerCase() && d.issuer)
        );
        const proceed = async () => {
          try {
            const fileId = draft.fileType === 'text/plain' ? null : await S.saveFile({ name: draft.fileName, type: draft.fileType, size: draft.fileSize, dataUrl: draft.dataUrl });
            const doc = S.create('documents', {
              title: data.title, category: data.category, issuer: data.issuer || null,
              amount: data.amount === null ? null : Number(data.amount),
              dueDate: data.dueDate || null, renewalDate: data.renewalDate || null,
              issueDate: data.issueDate || null, instructions: data.instructions || null,
              notes: data.notes || null, status: 'confirmed',
              fileName: draft.fileName, fileType: draft.fileType, fileSize: draft.fileSize,
              fileId, extractedText: draft.extractedText, demo: false
            });
            S.log({ action: 'Document processed', detail: `Read “${doc.title}” — issuer ${doc.issuer || 'unknown'}, amount ${doc.amount ? U.money(doc.amount) : 'not detected'}, due ${doc.dueDate ? U.fmtDate(doc.dueDate) : 'not detected'}.`, status: 'completed', approval: 'approved', relatedType: 'document', relatedId: doc.id, relatedLabel: doc.title });
            if (S.automation('document_processing') && S.automation('document_processing').enabled) S.bumpAutomation('document_processing');

            let task = null, reminder = null;
            if (data.makeTask) {
              task = S.create('tasks', {
                title: doc.amount ? `Pay ${doc.title}` : `Review ${doc.title}`,
                description: doc.issuer ? `${doc.issuer}${doc.amount ? ' · ' + U.money(doc.amount) : ''}` : '',
                priority: AiCore.suggestPriority(doc.title, doc.dueDate),
                status: 'todo', dueDate: doc.dueDate || '', category: doc.category === 'Education' ? 'Study' : 'Finance',
                source: 'document', documentId: doc.id
              });
              S.log({ action: 'Task created', detail: `“${task.title}” created from the confirmed document.`, status: 'completed', approval: 'approved', relatedType: 'task', relatedId: task.id, relatedLabel: task.title });
            }
            if (data.makeReminder && doc.dueDate) {
              reminder = S.create('reminders', {
                title: doc.amount ? `Pay ${doc.title}` : `${doc.title} deadline`,
                category: doc.category === 'Insurance' ? 'document' : 'bill',
                dateTime: `${doc.dueDate}T09:00`, offsets: S.user().settings.reminderDefaults || [7, 3, 1, 0],
                repeat: 'none', status: 'active', linkedType: 'document', linkedId: doc.id
              });
              S.log({ action: 'Reminder scheduled', detail: `Reminder chain for “${doc.title}” set ${(reminder.offsets || []).join(', ')} days before ${U.fmtDate(doc.dueDate)}.`, status: 'completed', approval: 'approved', relatedType: 'reminder', relatedId: reminder.id, relatedLabel: reminder.title });
            }
            S.notify({ key: `doc_confirmed_${doc.id}`, kind: 'info', title: 'Document confirmed', body: `${doc.title}${task ? ' — task and reminder created' : ''}.` });
            S.syncNotifications();
            App.toast(`Document saved${task ? ', task created' : ''}${reminder ? ' and reminder scheduled' : ''}.`, 'success', 'Workflow complete');
            App.go('documents');
            App.render();
          } catch (err) {
            App.toast(err.message, 'error', 'Could not save document');
          }
        };
        if (dup) {
          App.confirmAction({
            title: 'This looks like a duplicate',
            message: `“${dup.title}” already exists with a similar file or amount (${dup.amount ? U.money(dup.amount) : 'no amount'} · ${U.fmtDate(dup.dueDate)}). Saving again will create a second record, task and reminder.`,
            confirmText: 'Save anyway',
            danger: false,
            onConfirm: proceed
          });
        } else proceed();
      }
    });
  }

  function docOpenModal(doc) {
    const file = doc.fileId ? S.getFile(doc.fileId) : null;
    const src = doc.fileId ? S.fileUrl(doc.fileId) : '';
    let preview = '';
    if (file) {
      if ((file.type || '').startsWith('image/')) preview = `<img src="${src}" alt="Document preview" style="width:100%;border-radius:10px;border:1px solid var(--border)">`;
      else if ((file.type || '').includes('pdf')) preview = `<iframe src="${src}" title="PDF preview" style="width:100%;height:360px;border:1px solid var(--border);border-radius:10px"></iframe>`;
      else preview = `<p class="small muted">${ic('file', 13)} <a href="${src}" target="_blank" rel="noopener" style="color:var(--primary-2)">Open the original file</a></p>`;
    }
    const b = billState({ status: 'unpaid', dueDate: doc.dueDate });
    App.modal({
      title: doc.title,
      subtitle: `${esc(doc.category || 'General')} · ${esc(doc.issuer || 'Issuer not recorded')}`,
      size: 'lg',
      body: `
        <div class="row gap-8 wrap mb-16">
          <span class="pill ${doc.status === 'needs_review' ? 'pill-warn' : 'pill-success'}">${doc.status === 'needs_review' ? 'Needs review' : 'Confirmed'}</span>
          ${doc.demo ? '<span class="pill pill-neutral">Sample record</span>' : ''}
          <span class="pill pill-neutral">${esc(doc.fileName || 'No file')}</span>
          ${doc.dueDate ? `<span class="pill ${b.pill}">${doc.dueDate ? U.daysLabel(U.daysUntil(doc.dueDate)) : ''}</span>` : ''}
        </div>
        <div class="doc-fields" style="border-top:0;padding-top:0;margin-bottom:16px">
          <div><span>Amount</span><b>${doc.amount ? U.money(doc.amount) : 'Not detected'}</b></div>
          <div><span>Due date</span><b>${doc.dueDate ? U.fmtDate(doc.dueDate) : 'Not detected'}</b></div>
          <div><span>Renewal</span><b>${doc.renewalDate ? U.fmtDate(doc.renewalDate) : '—'}</b></div>
          <div><span>Issued</span><b>${doc.issueDate ? U.fmtDate(doc.issueDate) : '—'}</b></div>
        </div>
        ${doc.instructions ? `<p class="small muted mb-16">${ic('alert', 12)} ${esc(doc.instructions)}</p>` : ''}
        ${doc.notes ? `<p class="small muted mb-16">${esc(doc.notes)}</p>` : ''}
        ${preview}
        <div class="divider"></div>
        <div class="row gap-8 wrap">
          <button type="button" class="btn btn-soft btn-sm" data-act="doc-review" data-id="${doc.id}">${ic('edit', 14)} Edit / re-confirm</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="doc-task" data-id="${doc.id}">${ic('tasks', 14)} Create task</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="doc-reminder" data-id="${doc.id}">${ic('bell', 14)} Create reminder</button>
          <button type="button" class="btn btn-ghost btn-sm" style="color:#FCA5A5" data-act="doc-delete" data-id="${doc.id}">${ic('trash', 14)} Delete</button>
        </div>
        <p class="tiny dim mt-12">Stored in your private cloud storage. Delete removes the file and the record.</p>`,
      submitText: 'Close',
      onSubmit: () => {}
    });
  }

  App.on('upload-doc', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.jpg,.jpeg,.png,.txt';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) handleUpload(input.files[0]);
      input.remove();
    });
    input.click();
  });
  App.on('load-sample', () => {
    const ta = document.querySelector('.modal textarea[name="text"]');
    if (ta) { ta.value = SAMPLE_BILL(); ta.focus(); App.toast('Sample bill text loaded — press “Extract details”.', 'info', 'Ready'); }
  });
  App.on('doc-open', el => { const d = S.find('documents', el.dataset.id); if (d) docOpenModal(d); });
  App.on('doc-review', el => {
    const d = S.find('documents', el.dataset.id);
    if (!d) return;
    const host = document.querySelector('.modal-backdrop');
    if (host) host.remove();
    openReviewModal({ extractedText: d.extractedText || '', fileName: d.fileName, fileType: d.fileType, fileSize: d.fileSize, fileId: d.fileId }, d);
  });
  App.on('doc-delete', el => {
    const d = S.find('documents', el.dataset.id); if (!d) return;
    App.confirmAction({
      title: 'Delete this document?',
      message: `“${d.title}” and its stored file will be removed. Tasks and reminders that were already created from it stay in place.`,
      confirmText: 'Delete document',
      onConfirm: () => {
        if (d.fileId) S.deleteFile(d.fileId);
        S.remove('documents', d.id);
        S.log({ action: 'Document deleted', detail: `“${d.title}” was deleted by you.`, status: 'completed', approval: 'not_required', relatedType: 'document', relatedLabel: d.title });
        const host = document.querySelector('.modal-backdrop'); if (host) host.remove();
        App.render();
        App.toast('Document and file deleted.', 'success');
      }
    });
  });
  App.on('doc-task', el => {
    const d = S.find('documents', el.dataset.id); if (!d) return;
    const host = document.querySelector('.modal-backdrop'); if (host) host.remove();
    openTaskModal(null, {
      title: d.amount ? `Pay ${d.title}` : `Review ${d.title}`,
      dueDate: d.dueDate || '',
      description: d.issuer || '',
      category: d.category === 'Education' ? 'Study' : 'Finance',
      source: 'document', documentId: d.id
    });
  });
  App.on('doc-reminder', el => {
    const d = S.find('documents', el.dataset.id); if (!d) return;
    const host = document.querySelector('.modal-backdrop'); if (host) host.remove();
    openReminderModal(null, { title: d.title, dateTime: d.dueDate ? `${d.dueDate}T09:00` : '', category: 'document', linkedType: 'document', linkedId: d.id });
  });
  App.on('doc-clear', () => { state.docQuery = ''; state.docCategory = 'all'; state.docStatus = 'all'; App.render(); });
  App.onChange('doc-cat', el => { state.docCategory = el.value; App.render(); });
  App.onChange('doc-status', el => { state.docStatus = el.value; App.render(); });
  App.onInput('doc-search', el => {
    state.docQuery = el.value;
    App.render();
    const again = document.getElementById('docSearch');
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });

  /* ============================================================
     TASKS
     ============================================================ */
  function filteredTasks() {
    let list = S.all('tasks');
    const q = state.taskQuery.toLowerCase();
    if (state.taskFilter === 'open') list = list.filter(t => t.status !== 'completed');
    if (state.taskFilter === 'completed') list = list.filter(t => t.status === 'completed');
    if (state.taskFilter === 'overdue') list = list.filter(t => t.status !== 'completed' && t.dueDate && U.daysUntil(t.dueDate) < 0);
    if (state.taskFilter === 'urgent') list = list.filter(t => t.status !== 'completed' && (t.priority === 'urgent' || (t.dueDate && U.daysUntil(t.dueDate) <= 2)));
    if (q) list = list.filter(t => [t.title, t.description, t.category].join(' ').toLowerCase().includes(q));
    if (state.taskSort === 'due') list = list.slice().sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || (AiCore.priorityScore(b) - AiCore.priorityScore(a)));
    if (state.taskSort === 'priority') list = list.slice().sort((a, b) => AiCore.priorityScore(b) - AiCore.priorityScore(a));
    if (state.taskSort === 'created') list = list.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (state.taskSort === 'title') list = list.slice().sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }

  views.tasks = function () {
    const all = S.all('tasks');
    const open = all.filter(t => t.status !== 'completed');
    const inProgress = all.filter(t => t.status === 'in_progress');
    const done = all.filter(t => t.status === 'completed');
    const overdue = open.filter(t => t.dueDate && U.daysUntil(t.dueDate) < 0);
    const board = state.taskView === 'board';
    let list = filteredTasks();
    if (state.taskPriority && state.taskPriority !== 'all') list = list.filter(t => (t.priority || 'medium') === state.taskPriority);
    const prios = [['urgent', 'Urgent'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
    const statusLabel = { todo: 'To do', in_progress: 'In progress', completed: 'Done' };

    function taskCard(t) {
      const n = t.dueDate ? U.daysUntil(t.dueDate) : null;
      const isDone = t.status === 'completed';
      return `<div class="board-card ${isDone ? 'st-done' : ''}" data-act="task-edit" data-id="${t.id}">
        <div class="row gap-6" style="align-items:flex-start">
          <button class="check ${isDone ? 'done' : ''}" data-act="task-toggle" data-id="${t.id}" aria-label="Toggle complete" style="width:15px;height:15px;border-radius:4px;border:1.5px solid #4A4A60;display:grid;place-items:center;background:${isDone ? 'var(--primary)' : 'transparent'};cursor:pointer;flex:none;margin-top:1px">${ic('check', 10)}</button>
          <b style="flex:1;min-width:0">${esc(t.title)}</b>
        </div>
        <div class="meta">
          <span class="pill ${isDone ? 'pill-success' : t.status === 'in_progress' ? 'pill-medium' : 'pill-neutral'}" style="font-size:9.5px">${statusLabel[t.status] || 'To do'}</span>
          ${t.dueDate ? `<span style="${n < 0 && !isDone ? 'color:#FFA2A2' : ''}">${ic('clock', 10)} ${n === null ? '' : U.daysLabel(n)}</span>` : '<span>No date</span>'}
          ${t.category ? `<span>· ${esc(t.category)}</span>` : ''}
        </div>
      </div>`;
    }

    return `
      <div class="page-head">
        <div><h1>My Tasks</h1><p>${open.length} open · ${overdue.length} overdue · ${inProgress.length} in progress · ${done.length} done</p></div>
        <div class="row gap-8 wrap">
          <div class="segmented" role="group" aria-label="View">
            <button class="${board ? 'active' : ''}" data-act="task-view" data-view="board">${ic('columns', 13)} Board</button>
            <button class="${!board ? 'active' : ''}" data-act="task-view" data-view="list">${ic('list', 13)} List</button>
          </div>
          <button class="btn btn-primary btn-sm" data-act="new-task">${ic('plus', 14)} New task</button>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi-card">
          <div class="kpi-top"><div><div class="kpi-label">Total tasks</div><div class="kpi-value">${all.length}</div></div><div class="kpi-ico">${ic('tasks', 17)}</div></div>
          <div class="kpi-foot"><span class="kpi-delta flat">${all.length ? Math.round(done.length / all.length * 100) : 0}% completion</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><div><div class="kpi-label">To do</div><div class="kpi-value">${open.filter(t => (t.status || 'todo') === 'todo').length}</div></div><div class="kpi-ico sky">${ic('list', 17)}</div></div>
          <div class="kpi-foot"><span class="kpi-delta ${overdue.length ? 'down' : 'flat'}">${overdue.length ? overdue.length + ' overdue' : 'nothing overdue'}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><div><div class="kpi-label">In progress</div><div class="kpi-value">${inProgress.length}</div></div><div class="kpi-ico">${ic('clock', 17)}</div></div>
          <div class="kpi-foot"><span class="kpi-delta flat">${open.filter(t => t.priority === 'urgent').length} urgent open</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><div><div class="kpi-label">Done</div><div class="kpi-value">${done.length}</div></div><div class="kpi-ico green">${ic('check', 17)}</div></div>
          <div class="kpi-foot"><span class="kpi-delta up">${done.filter(t => (t.completedAt || '').slice(0, 10) === U.today()).length} completed today</span></div>
        </div>
      </div>

      <div class="toolbar">
        <div class="search">${ic('search', 15)}<input class="input" id="taskSearch" data-input="task-search" placeholder="Search tasks…" value="${esc(state.taskQuery)}"></div>
        <select class="select" data-change="task-filter" aria-label="Filter tasks">
          ${optionList([['all', 'All tasks'], ['open', 'Open'], ['overdue', 'Overdue'], ['urgent', 'Urgent & soon'], ['completed', 'Completed']], state.taskFilter)}
        </select>
        <select class="select" data-change="task-sort" aria-label="Sort tasks">
          ${optionList([['due', 'Sort: due date'], ['priority', 'Sort: priority'], ['created', 'Sort: newest'], ['title', 'Sort: title']], state.taskSort)}
        </select>
        ${state.taskQuery ? `<button class="btn btn-ghost btn-sm" data-act="task-clear">Clear</button>` : ''}
      </div>

      <div class="row gap-6 wrap mb-16">
        <span class="tiny dim" style="margin-right:4px">Priority</span>
        ${[['all', 'All']].concat(prios).map(([k, label]) => `<button class="pill ${(state.taskPriority || 'all') === k ? 'pill-violet' : 'pill-neutral'}" style="cursor:pointer;border-width:1px;padding:5px 11px;font-size:11px" data-act="task-priority" data-priority="${k}">${label}${k === 'all' ? ' · ' + list.length : ''}</button>`).join('')}
      </div>

      ${board ? `<div class="board">
        ${prios.map(([key, label]) => {
          const items = list.filter(t => (t.priority || 'medium') === key);
          const dot = key === 'urgent' ? '#EF4444' : key === 'high' ? '#F97316' : key === 'medium' ? '#8B5CF6' : '#64748B';
          return `<div class="board-col ${key}">
            <div class="board-head"><span class="dot" style="background:${dot};box-shadow:0 0 9px ${dot}99"></span>${label}<span class="n">${items.length}</span></div>
            ${items.length ? items.map(taskCard).join('') : '<div class="board-empty">Nothing here</div>'}
          </div>`;
        }).join('')}
      </div>`
      : `<div class="panel">${list.length ? `<div class="task-list">${list.map(t => App.taskRow(t)).join('')}</div>` : App.emptyState('No tasks here', all.length ? 'Nothing matches this filter. Try “All tasks” or clear the search.' : 'Create your first task, or upload a document and let LifePilot create one for you.', 'tasks', `<button class="btn btn-soft btn-sm" data-act="new-task">Add a task</button>`)}</div>`}

      <p class="tiny dim mt-12">Click any card to edit it · the board is grouped by priority so the most urgent work is always on screen.</p>
    `;
  };

  function openTaskModal(task, prefill) {
    const t = task || prefill || {};
    const isEdit = !!task;
    App.modal({
      title: isEdit ? 'Edit task' : 'New task',
      subtitle: isEdit ? 'Changes are saved immediately and logged.' : 'LifePilot will suggest a priority if you leave it on auto.',
      body: `
        <label class="field"><span>Task title</span><input class="input" name="title" value="${esc(t.title || '')}" required minlength="2" placeholder="e.g. Pay the electricity bill"></label>
        <label class="field"><span>Description</span><textarea class="textarea" name="description" rows="2" placeholder="Optional details">${esc(t.description || '')}</textarea></label>
        <div class="form-grid">
          <label class="field"><span>Priority</span><select class="select" name="priority">${optionList(PRIORITIES, t.priority || 'medium')}</select></label>
          <label class="field"><span>Status</span><select class="select" name="status">${optionList(TASK_STATUS, t.status || 'todo')}</select></label>
          <label class="field"><span>Deadline</span><input class="input" type="date" name="dueDate" value="${t.dueDate || ''}"></label>
          <label class="field"><span>Category</span><select class="select" name="category">${optionList(['Personal', 'Finance', 'Study', 'Work', 'Health', 'Home', 'Career'], t.category || 'Personal')}</select></label>
        </div>
        ${isEdit ? '' : `<label class="checkbox"><input type="checkbox" name="addReminder" value="1"> Also create a reminder the day before</label>`}`,
      submitText: isEdit ? 'Save changes' : 'Create task',
      onSubmit: (data) => {
        if (isEdit) {
          S.update('tasks', task.id, {
            title: data.title, description: data.description, priority: data.priority,
            status: data.status, dueDate: data.dueDate || '', category: data.category,
            completedAt: data.status === 'completed' ? (task.completedAt || U.nowISO()) : null
          });
          S.log({ action: 'Task updated', detail: `“${data.title}” was edited.`, status: 'completed', approval: 'not_required', relatedType: 'task', relatedId: task.id, relatedLabel: data.title });
          App.toast('Task updated.', 'success');
        } else {
          const rec = S.create('tasks', {
            title: data.title, description: data.description || '', priority: data.priority,
            status: data.status, dueDate: data.dueDate || '', category: data.category,
            source: prefill && prefill.source ? prefill.source : 'manual',
            documentId: prefill && prefill.documentId ? prefill.documentId : null
          });
          S.log({ action: 'Task created', detail: `“${rec.title}” added${rec.dueDate ? ' due ' + U.fmtDate(rec.dueDate) : ''}.`, status: 'completed', approval: 'not_required', relatedType: 'task', relatedId: rec.id, relatedLabel: rec.title });
          const suggested = AiCore.suggestPriority(rec.title, rec.dueDate);
          const rank = { low: 1, medium: 2, high: 3, urgent: 4 };
          const auto = S.automation('task_prioritization');
          if (auto && auto.enabled && rank[suggested] > rank[rec.priority]) {
            S.create('approvals', {
              kind: 'priority_change',
              title: `Raise “${rec.title}” to ${suggested}`,
              reason: `Deadline ${rec.dueDate ? U.fmtDate(rec.dueDate) : 'not set'} and wording suggest ${suggested} priority, but you chose ${rec.priority}.`,
              status: 'pending',
              entityType: 'task', entityId: rec.id,
              payload: { taskId: rec.id, suggestedPriority: suggested }
            });
            S.log({ action: 'Priority suggestion', detail: `Suggested ${suggested} priority for “${rec.title}”. Awaiting your approval.`, status: 'pending_approval', approval: 'pending', relatedType: 'task', relatedId: rec.id, relatedLabel: rec.title });
          }
          if (data.addReminder && rec.dueDate) {
            S.create('reminders', {
              title: `Deadline: ${rec.title}`, category: 'task', dateTime: `${U.addDays(rec.dueDate, -1)}T09:00`,
              offsets: [1, 0], repeat: 'none', status: 'active', linkedType: 'task', linkedId: rec.id
            });
          }
          App.toast('Task created and logged.', 'success');
        }
        S.syncNotifications();
        App.render();
      }
    });
  }

  App.on('new-task', () => openTaskModal(null));
  App.on('task-edit', el => { const t = S.find('tasks', el.dataset.id); if (t) openTaskModal(t); });
  App.on('task-delete', el => {
    const t = S.find('tasks', el.dataset.id); if (!t) return;
    App.confirmAction({
      title: 'Delete this task?',
      message: `“${t.title}” will be removed permanently. Related reminders will stay unless you delete them separately.`,
      confirmText: 'Delete task',
      onConfirm: () => {
        S.remove('tasks', t.id);
        S.log({ action: 'Task deleted', detail: `“${t.title}” was deleted by you.`, status: 'completed', approval: 'not_required', relatedType: 'task', relatedLabel: t.title });
        App.render();
        App.toast('Task deleted.', 'success');
      }
    });
  });
  App.on('task-view', el => { state.taskView = el.dataset.view; App.render(); });
  App.on('task-clear', () => { state.taskQuery = ''; state.taskFilter = 'all'; App.render(); });
  App.onChange('task-filter', el => { state.taskFilter = el.value; App.render(); });
  App.onChange('task-sort', el => { state.taskSort = el.value; App.render(); });
  App.onInput('task-search', el => {
    state.taskQuery = el.value;
    App.render();
    const again = document.getElementById('taskSearch');
    if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
  });

  /* ============================================================
     REMINDERS
     ============================================================ */
  views.reminders = function () {
    const all = S.all('reminders').sort((a, b) => (a.dateTime || '').localeCompare(b.dateTime || ''));
    const active = all.filter(r => r.status === 'active');
    const done = all.filter(r => r.status === 'done' || r.status === 'dismissed');
    const catLabels = { bill: 'Bill payment', appointment: 'Appointment', task: 'Task deadline', document: 'Document expiry', subscription: 'Subscription', custom: 'Custom' };
    const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';

    return `
      <div class="page-head">
        <div><h1>Reminder Center</h1><p>${active.length} active · ${done.length} completed or dismissed</p></div>
        <button class="btn btn-primary btn-sm" data-act="new-reminder">${ic('plus', 14)} New reminder</button>
      </div>

      <div class="notice mb-16" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div class="row gap-10" style="align-items:flex-start">${ic('bell', 15)}<div>
          <b>In-app reminders are real and are created from your records.</b>
          <p style="margin-top:2px">Browser notifications can only fire while this tab is open — there is no background scheduler in this build.</p>
        </div></div>
        ${perm === 'granted'
          ? '<span class="pill pill-success">Browser alerts on</span>'
          : perm === 'unsupported' ? '<span class="pill pill-neutral">Not supported</span>'
            : `<button class="btn btn-ghost btn-sm" data-act="enable-notifs">Enable browser alerts</button>`}
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Upcoming & active</h3><div class="sub">Sorted by next trigger</div></div></div>
        ${active.length ? `<div class="rem-list">${active.map(r => {
          const d = U.daysUntil(r.dateTime);
          const overdue = d !== null && d < 0;
          return `<div class="rem-row">
            <div class="rem-time"><b>${U.fmtDate(r.dateTime, 'short')}</b><span>${U.timeLabel((r.dateTime || '').slice(11, 16))}</span></div>
            <div class="rem-body">
              <b>${esc(r.title)}</b>
              <span>${catLabels[r.category] || 'Reminder'}${r.repeat && r.repeat !== 'none' ? ' · repeats ' + r.repeat : ''}${(r.offsets || []).length ? ' · ' + r.offsets.join('/') + ' days before' : ''}${overdue ? ' · <span style="color:#FCA5A5">missed</span>' : ' · ' + U.daysLabel(d).toLowerCase()}</span>
            </div>
            <div class="row gap-2">
              <button class="btn btn-xs btn-ghost" data-act="rem-snooze" data-id="${r.id}" title="Snooze one day">Snooze</button>
              <button class="btn btn-xs btn-soft" data-act="rem-done" data-id="${r.id}">Done</button>
              ${iconAction('rem-edit', r.id, 'edit', 'Edit reminder')}
              ${iconAction('rem-delete', r.id, 'trash', 'Delete reminder')}
            </div>
          </div>`;
        }).join('')}</div>` : App.emptyState('No active reminders', 'Create one for a payment, appointment or renewal — or upload a document and LifePilot will schedule the chain for you.', 'bell', `<button class="btn btn-soft btn-sm" data-act="new-reminder">Create a reminder</button>`)}
      </div>

      ${done.length ? `<div class="card mt-16">
        <div class="card-head"><h3>History</h3><span class="pill pill-neutral">${done.length}</span></div>
        <div class="rem-list">${done.slice(0, 10).map(r => `<div class="rem-row done">
          <div class="rem-time"><b>${U.fmtDate(r.dateTime, 'short')}</b><span>${r.status === 'dismissed' ? 'Dismissed' : 'Done'}</span></div>
          <div class="rem-body"><b>${esc(r.title)}</b><span>${catLabels[r.category] || 'Reminder'}</span></div>
          ${iconAction('rem-delete', r.id, 'trash', 'Delete reminder')}
        </div>`).join('')}</div>
      </div>` : ''}
    `;
  };

  function openReminderModal(rem, prefill) {
    const r = rem || prefill || {};
    const dt = r.dateTime || '';
    const isEdit = !!rem;
    App.modal({
      title: isEdit ? 'Edit reminder' : 'New reminder',
      subtitle: 'Reminders are checked against your tasks, bills and documents.',
      body: `
        <label class="field"><span>Reminder</span><input class="input" name="title" value="${esc(r.title || '')}" required minlength="2" placeholder="e.g. Pay the electricity bill"></label>
        <div class="form-grid">
          <label class="field"><span>Category</span><select class="select" name="category">${optionList([
            ['bill', 'Bill payment'], ['appointment', 'Appointment'], ['task', 'Task deadline'], ['document', 'Document expiry'], ['subscription', 'Subscription renewal'], ['custom', 'Custom']
          ], r.category || 'bill')}</select></label>
          <label class="field"><span>Repeat</span><select class="select" name="repeat">${optionList([['none', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']], r.repeat || 'none')}</select></label>
          <label class="field"><span>Date</span><input class="input" type="date" name="date" value="${dt.slice(0, 10) || ''}" required></label>
          <label class="field"><span>Time</span><input class="input" type="time" name="time" value="${dt.slice(11, 16) || '09:00'}" required></label>
        </div>
        <div class="field"><span style="display:block;font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:6px">Advance notice</span>
          <div class="row gap-12 wrap">${[7, 3, 1, 0].map(n => `<label class="checkbox"><input type="checkbox" name="off${n}" value="${n}" ${(r.offsets || [1, 0]).includes(n) ? 'checked' : ''}> ${n === 0 ? 'On the day' : n + ' days before'}</label>`).join('')}</div>
        </div>`,
      submitText: isEdit ? 'Save reminder' : 'Create reminder',
      onSubmit: (data) => {
        const offsets = [7, 3, 1, 0].filter(n => data['off' + n]);
        const payload = { title: data.title, category: data.category, repeat: data.repeat, dateTime: `${data.date}T${data.time || '09:00'}`, offsets };
        if (isEdit) {
          S.update('reminders', rem.id, payload);
          S.log({ action: 'Reminder updated', detail: `“${data.title}” rescheduled to ${U.fmtDateTime(payload.dateTime)}.`, status: 'completed', approval: 'not_required', relatedType: 'reminder', relatedId: rem.id, relatedLabel: data.title });
          App.toast('Reminder updated.', 'success');
        } else {
          const rec = S.create('reminders', Object.assign({ status: 'active', linkedType: r.linkedType || null, linkedId: r.linkedId || null }, payload));
          S.log({ action: 'Reminder scheduled', detail: `“${rec.title}” set for ${U.fmtDateTime(rec.dateTime)}.`, status: 'completed', approval: 'not_required', relatedType: 'reminder', relatedId: rec.id, relatedLabel: rec.title });
          S.notify({ key: `rem_created_${rec.id}`, kind: 'info', title: 'Reminder created', body: `${rec.title} · ${U.fmtDate(rec.dateTime)}` });
          App.toast('Reminder created.', 'success');
        }
        S.syncNotifications();
        App.render();
      }
    });
  }

  App.on('new-reminder', () => openReminderModal(null));
  App.on('rem-edit', el => { const r = S.find('reminders', el.dataset.id); if (r) openReminderModal(r); });
  App.on('rem-delete', el => {
    const r = S.find('reminders', el.dataset.id); if (!r) return;
    App.confirmAction({
      title: 'Delete reminder?',
      message: `“${r.title}” will stop appearing in your reminder center.`,
      confirmText: 'Delete',
      onConfirm: () => { S.remove('reminders', r.id); App.render(); App.toast('Reminder deleted.', 'success'); }
    });
  });
  App.on('rem-snooze', el => {
    const r = S.find('reminders', el.dataset.id); if (!r) return;
    const next = `${U.addDays(r.dateTime, 1)}${(r.dateTime || '').slice(10) || 'T09:00'}`;
    S.update('reminders', r.id, { dateTime: next, status: 'snoozed' });
    S.log({ action: 'Reminder snoozed', detail: `“${r.title}” moved to ${U.fmtDateTime(next)}.`, status: 'completed', approval: 'not_required', relatedType: 'reminder', relatedId: r.id, relatedLabel: r.title });
    App.render();
    App.toast('Snoozed by one day.', 'info');
  });
  App.on('rem-done', el => {
    const r = S.find('reminders', el.dataset.id); if (!r) return;
    S.update('reminders', r.id, { status: 'done', doneAt: U.nowISO() });
    S.log({ action: 'Reminder completed', detail: `“${r.title}” marked done.`, status: 'completed', approval: 'not_required', relatedType: 'reminder', relatedId: r.id, relatedLabel: r.title });
    App.render();
    App.toast('Reminder marked done.', 'success');
  });
  App.on('enable-notifs', async () => {
    if (typeof Notification === 'undefined') { App.toast('This browser does not support notifications.', 'error'); return; }
    const p = await Notification.requestPermission();
    if (p === 'granted') {
      S.updateSettings({ browserNotifications: true });
      App.toast('Browser alerts enabled while this tab is open.', 'success');
      new Notification('LifePilot reminders are on', { body: 'You will be alerted about due reminders while this tab is open.' });
    } else App.toast('Alerts were not enabled. In-app notifications still work.', 'info');
    App.render();
  });

  /* ============================================================
     CALENDAR
     ============================================================ */
  function calendarItems(monthDate) {
    const events = S.all('events');
    const tasks = S.all('tasks').filter(t => t.dueDate && t.status !== 'completed');
    const bills = S.all('bills').filter(b => b.dueDate && b.status !== 'paid');
    const items = [];
    events.forEach(e => items.push({ id: e.id, kind: 'event', title: e.title, date: (e.start || '').slice(0, 10), start: e.start, end: e.end, location: e.location, category: e.category, description: e.description, raw: e }));
    tasks.forEach(t => items.push({ id: t.id, kind: 'task', title: t.title, date: t.dueDate, allDay: true, raw: t }));
    bills.forEach(b => items.push({ id: b.id, kind: 'bill', title: `${b.title} · ${U.money(b.amount)}`, date: b.dueDate, allDay: true, raw: b }));
    return items;
  }

  function findConflicts(ev, ignoreId) {
    const events = S.all('events').filter(e => e.id !== ignoreId && e.start && e.end);
    return events.filter(e => (e.start.slice(0, 10) === ev.start.slice(0, 10)) && e.start < ev.end && e.end > ev.start);
  }

  function suggestedSlot(ev) {
    const conflicts = findConflicts(ev);
    if (!conflicts.length) return null;
    let end = ev.end;
    conflicts.forEach(c => { if (c.end > end) end = c.end; });
    const d = new Date(end);
    const dur = (new Date(ev.end) - new Date(ev.start)) / 60000;
    const newStart = new Date(d.getTime() + 15 * 60000);
    const newEnd = new Date(newStart.getTime() + dur * 60000);
    const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
    return { start: iso(newStart), end: iso(newEnd) };
  }

  function monthMatrix(base) {
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push(d);
    }
    return cells;
  }

  function mondayMatrix(base) {
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    const cells = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d); }
    return cells;
  }

  function calKinds() {
    return state.calKinds && state.calKinds.length ? state.calKinds : ['event', 'task', 'bill'];
  }

  views.calendar = function () {
    const base = state.calDate instanceof Date ? state.calDate : new Date();
    const today = U.today();
    const kinds = calKinds();
    const items = calendarItems().filter(i => kinds.includes(i.kind));
    const allEvents = S.all('events').filter(e => e.start && e.end);
    const conflictPairs = [];
    allEvents.forEach((e, i) => {
      allEvents.slice(i + 1).forEach(o => {
        if (e.start.slice(0, 10) === o.start.slice(0, 10) && e.start < o.end && e.end > o.start) conflictPairs.push([e, o]);
      });
    });
    const conflicts = conflictPairs.filter(([a, b]) => b.start >= today + 'T00:00' || a.start >= today + 'T00:00');
    const suggest = conflicts.length ? suggestedSlot(conflicts[0][1]) : null;
    const tzOffset = -new Date().getTimezoneOffset() / 60;
    const tzLabel = 'GMT' + (tzOffset >= 0 ? '+' : '') + (Number.isInteger(tzOffset) ? tzOffset : tzOffset.toFixed(1));

    /* ---------- left rail: mini month ---------- */
    const miniCells = mondayMatrix(base);
    const miniMonth = `${U.MONTHS[base.getMonth()]} ${base.getFullYear()}`;
    const mini = `<div class="mini-cal">
      <div class="mini-head">
        <b>${miniMonth}</b>
        <div class="row gap-2">
          <button class="icon-btn" style="width:24px;height:24px" data-act="mini-prev" aria-label="Previous month">${ic('chevronLeft', 13)}</button>
          <button class="icon-btn" style="width:24px;height:24px" data-act="mini-next" aria-label="Next month">${ic('chevronRight', 13)}</button>
        </div>
      </div>
      <div class="mini-grid">
        ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<div class="mini-dow">${d}</div>`).join('')}
        ${miniCells.map(d => {
          const key = U.ymd(d);
          const out = d.getMonth() !== base.getMonth();
          const hasEv = items.some(i => i.date === key);
          const sel = state.calView === 'day' ? key === U.ymd(base) : false;
          return `<button class="mini-day ${out ? 'out' : ''} ${key === today ? 'today' : ''} ${sel ? 'sel' : ''} ${hasEv ? 'has-ev' : ''}" data-act="cal-day" data-date="${key}" title="${U.fmtDate(key, 'long')}">${d.getDate()}</button>`;
        }).join('')}
      </div>
    </div>`;

    const todayItems = items.filter(i => i.date === today).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    const upcoming = items.filter(i => i.date >= today).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));

    const rail = `<div class="cal-rail">
      ${mini}
      <div class="rail-card">
        <div class="rail-head"><b>Today · ${items.filter(i => i.date === today).length}</b><button data-act="cal-today">Jump to today</button></div>
        ${todayItems.length ? todayItems.map(i => `<div class="rail-item">
          <span class="time">${i.start ? U.timeLabel(i.start.slice(11, 16)) : 'All day'}</span>
          <span class="sq ${i.kind}"></span>
          <span class="txt" data-act="${i.kind === 'event' ? 'event-open' : i.kind === 'task' ? 'task-edit' : 'bill-open'}" data-id="${i.id}" style="cursor:pointer">${esc(i.title)}</span>
        </div>`).join('') : '<div class="tiny dim" style="padding:8px 0">Nothing scheduled. Click a day to add something.</div>'}
        ${upcoming.length ? `<div class="rail-head" style="margin-top:10px;margin-bottom:5px"><b style="font-size:11px;color:var(--muted-2);text-transform:uppercase;letter-spacing:.08em">Next up</b></div>
        ${upcoming.slice(0, 3).map(i => `<div class="rail-item">
          <span class="time">${U.fmtDate(i.date, 'short')}</span>
          <span class="sq ${i.kind}"></span>
          <span class="txt">${esc(i.title)}</span>
        </div>`).join('')}` : ''}
      </div>
      <div class="rail-card">
        <div class="rail-head"><b>Time breakdown</b><span style="font-size:10px;color:var(--muted-2)">this month</span></div>
        ${(() => {
          const monthPrefix = today.slice(0, 7);
          const inMonth = items.filter(i => i.date.slice(0, 7) === monthPrefix);
          const rows = [['event', 'Events', '#8B5CF6'], ['task', 'Deadlines', '#38BDF8'], ['bill', 'Bills', '#F59E0B']];
          const max = Math.max(1, ...rows.map(([k]) => inMonth.filter(i => i.kind === k).length));
          return rows.map(([k, label, color]) => {
            const n = inMonth.filter(i => i.kind === k).length;
            return `<div class="tb-row"><span>${label}</span><div class="track"><i style="width:${Math.round(n / max * 100)}%;background:${color}"></i></div><b>${n}</b></div>`;
          }).join('');
        })()}
      </div>
      <div class="rail-card">
        <div class="rail-head"><b>My calendars</b></div>
        ${[['event', 'Events', '#8B5CF6'], ['task', 'Task deadlines', '#38BDF8'], ['bill', 'Bill due dates', '#F59E0B']].map(([k, label, color]) => `<label class="cal-kind"><input type="checkbox" data-change="cal-kind" data-kind="${k}" ${kinds.includes(k) ? 'checked' : ''}><span class="sq ${k}"></span>${label}</label>`).join('')}
      </div>
    </div>`;

    /* ---------- right pane ---------- */
    let body = '';
    const openAct = kind => kind === 'event' ? 'event-open' : kind === 'task' ? 'task-edit' : 'bill-open';

    if (state.calView === 'week' || state.calView === 'day') {
      let days;
      if (state.calView === 'week') {
        const start = new Date(base);
        start.setDate(base.getDate() - ((base.getDay() + 6) % 7));
        days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
      } else days = [base];
      const hours = Array.from({ length: 15 }, (_, i) => i + 7);
      const cols = days.length;
      body = `<div class="time-grid" style="--cols:${cols}">
        <div class="tg-corner"></div>
        ${days.map(d => {
          const key = U.ymd(d);
          return `<div class="tg-head ${key === today ? 'today' : ''}"><span>${U.DAYS[d.getDay()]}</span><b>${d.getDate()}</b></div>`;
        }).join('')}
        ${hours.map(h => {
          const hh = String(h).padStart(2, '0');
          return `<div class="tg-hour">${U.timeLabel(hh + ':00')}</div>` + days.map(d => {
            const key = U.ymd(d);
            const slot = items.filter(i => i.date === key && i.start && i.start.slice(11, 13) === hh);
            const allDay = h === 7 ? items.filter(i => i.date === key && !i.start) : [];
            return `<div class="tg-cell ${key === today ? 'today' : ''}" data-act="cal-day" data-date="${key}">
              ${allDay.map(i => `<div class="tg-ev ${i.kind}" data-act="${openAct(i.kind)}" data-id="${i.id}">${esc(i.title)}<small>All day</small></div>`).join('')}
              ${slot.map(i => `<div class="tg-ev ${i.kind}" data-act="${openAct(i.kind)}" data-id="${i.id}" title="${esc(i.title)}">${esc(i.title)}<small>${U.timeLabel(i.start.slice(11, 16))}${i.end ? '–' + U.timeLabel(i.end.slice(11, 16)) : ''}</small></div>`).join('')}
            </div>`;
          }).join('');
        }).join('')}
      </div>`;
    } else if (state.calView === 'month') {
      const cells = mondayMatrix(base);
      body = `<div class="month-wrap"><div class="cal-weekdays">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span>${d}</span>`).join('')}</div>
        <div class="cal-grid">${cells.map(d => {
        const key = U.ymd(d);
        const dayItems = items.filter(i => i.date === key);
        const out = d.getMonth() !== base.getMonth();
        return `<div class="cal-cell ${out ? 'out' : ''} ${key === today ? 'today' : ''}" data-act="cal-day" data-date="${key}">
          <div class="d">${d.getDate()}</div>
          ${dayItems.slice(0, 3).map(i => `<div class="cal-ev ${i.kind}" data-act="${openAct(i.kind)}" data-id="${i.id}" title="${esc(i.title)}">${esc(i.title)}</div>`).join('')}
          ${dayItems.length > 3 ? `<div class="tiny dim">+${dayItems.length - 3} more</div>` : ''}
        </div>`;
      }).join('')}</div></div>`;
    } else {
      const future = items.filter(i => i.date >= today).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
      const byDate = {};
      future.forEach(i => { (byDate[i.date] = byDate[i.date] || []).push(i); });
      body = `<div class="cal-agenda">${Object.keys(byDate).length ? Object.keys(byDate).sort().slice(0, 16).map(date => `<div class="agenda-day">
          <h5>${U.fmtDate(date, 'long')} ${date === today ? '<span class="pill pill-violet">Today</span>' : ''}</h5>
          ${byDate[date].map(i => `<div class="agenda-ev">
            <span class="t">${i.start ? U.timeLabel(i.start.slice(11, 16)) : 'All day'}</span>
            <span class="pill ${i.kind === 'event' ? 'pill-violet' : i.kind === 'task' ? 'pill-medium' : 'pill-warn'}">${i.kind === 'event' ? 'Event' : i.kind === 'task' ? 'Task' : 'Bill'}</span>
            <span style="flex:1">${esc(i.title)}</span>
            <button class="btn btn-xs btn-ghost" data-act="${openAct(i.kind)}" data-id="${i.id}">Open</button>
          </div>`).join('')}
        </div>`).join('') : App.emptyState('Nothing in your agenda', 'Add an event or set a deadline on a task and it will appear here.', 'calendar')}</div>`;
    }

    const label = state.calView === 'month'
      ? `${U.MONTHS[base.getMonth()]} ${base.getFullYear()}`
      : state.calView === 'day' ? U.fmtDate(U.ymd(base), 'long')
        : (() => {
          const start = new Date(base); start.setDate(base.getDate() - ((base.getDay() + 6) % 7));
          const end = new Date(start); end.setDate(start.getDate() + 6);
          return `${start.getDate()} ${U.MONTHS[start.getMonth()]} – ${end.getDate()} ${U.MONTHS[end.getMonth()]}`;
        })();

    return `
      <div class="page-head">
        <div><h1>Smart Calendar</h1><p>Events, deadlines and bills in one timeline · ${items.length} items tracked</p></div>
        <div class="row gap-8 wrap">
          <button class="btn btn-ghost btn-sm" data-act="new-reminder">${ic('bell', 14)} Reminder</button>
          <button class="btn btn-primary btn-sm" data-act="new-event">${ic('plus', 14)} Add event</button>
        </div>
      </div>

      ${conflicts.length ? `<div class="conflict">${ic('alert', 14)} <b>Schedule conflict:</b> “${esc(conflicts[0][1].title)}” overlaps “${esc(conflicts[0][0].title)}” on ${U.fmtDate(conflicts[0][0].start)}.
        ${suggest ? `<button class="btn btn-xs btn-ghost" style="margin-left:8px" data-act="apply-suggestion" data-id="${conflicts[0][1].id}" data-start="${suggest.start}" data-end="${suggest.end}">Move to ${U.timeLabel(suggest.start.slice(11, 16))}</button>` : ''}
        <span class="tiny" style="display:block;margin-top:4px">Suggested only — LifePilot never moves an event without your approval.</span>
      </div>` : ''}

      <div class="cal-layout">
        ${rail}
        <div class="cal-main">
          <div class="cal-toolbar">
            <div class="row gap-8">
              <span class="m">${label}</span>
              <span class="tz">${tzLabel}</span>
            </div>
            <div class="row gap-8 wrap">
              <div class="segmented">
                ${['day', 'week', 'month', 'agenda'].map(v => `<button class="${state.calView === v ? 'active' : ''}" data-act="cal-view" data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}
              </div>
              <button class="icon-btn" data-act="cal-prev" aria-label="Previous">${ic('chevronLeft', 15)}</button>
              <button class="btn btn-xs btn-ghost" data-act="cal-today">Today</button>
              <button class="icon-btn" data-act="cal-next" aria-label="Next">${ic('chevronRight', 15)}</button>
            </div>
          </div>
          ${body}
        </div>
      </div>
      <p class="tiny dim mt-12">Click any empty slot to add an event · click a coloured block to edit it · tasks and bills appear automatically from their deadlines.</p>
    `;
  };

  function openEventModal(ev, prefillDate) {
    const e = ev || {};
    const isEdit = !!ev;
    const start = e.start || (prefillDate ? `${prefillDate}T10:00` : `${U.today()}T10:00`);
    const end = e.end || (prefillDate ? `${prefillDate}T11:00` : `${U.today()}T11:00`);
    App.modal({
      title: isEdit ? 'Edit event' : 'New event',
      subtitle: 'Conflicts are detected and suggested fixes only apply when you approve them.',
      body: `
        <label class="field"><span>Event title</span><input class="input" name="title" value="${esc(e.title || '')}" required minlength="2" placeholder="e.g. Doctor appointment"></label>
        <div class="form-grid">
          <label class="field"><span>Starts</span><input class="input" type="datetime-local" name="start" value="${start}" required></label>
          <label class="field"><span>Ends</span><input class="input" type="datetime-local" name="end" value="${end}" required></label>
          <label class="field"><span>Location</span><input class="input" name="location" value="${esc(e.location || '')}" placeholder="Optional"></label>
          <label class="field"><span>Category</span><select class="select" name="category">${optionList(['Personal', 'Health', 'Study', 'Work', 'Finance', 'Home'], e.category || 'Personal')}</select></label>
        </div>
        <label class="field"><span>Description</span><textarea class="textarea" name="description" rows="2">${esc(e.description || '')}</textarea></label>
        ${isEdit ? '' : `<label class="checkbox"><input type="checkbox" name="addReminder" value="1" checked> Create a reminder one hour before</label>`}`,
      submitText: isEdit ? 'Save event' : 'Add event',
      onSubmit: (data) => {
        if (data.end <= data.start) throw new Error('The end time must be after the start time.');
        const payload = { title: data.title, start: data.start, end: data.end, location: data.location || '', category: data.category, description: data.description || '' };
        const conflicts = findConflicts(payload, isEdit ? ev.id : null);
        if (isEdit) {
          S.update('events', ev.id, payload);
          S.log({ action: 'Event updated', detail: `“${data.title}” changed to ${U.fmtDateTime(data.start)}.`, status: 'completed', approval: 'not_required', relatedType: 'event', relatedId: ev.id, relatedLabel: data.title });
          App.toast('Event updated.', 'success');
        } else {
          const rec = S.create('events', payload);
          S.log({ action: 'Event added', detail: `“${rec.title}” scheduled for ${U.fmtDateTime(rec.start)}.`, status: 'completed', approval: 'not_required', relatedType: 'event', relatedId: rec.id, relatedLabel: rec.title });
          if (data.addReminder) {
            S.create('reminders', { title: rec.title, category: 'appointment', dateTime: rec.start.slice(0, 11) + String(Math.max(0, Number(rec.start.slice(11, 13)) - 1)).padStart(2, '0') + rec.start.slice(13, 16), offsets: [0], repeat: 'none', status: 'active', linkedType: 'event', linkedId: rec.id });
          }
          App.toast(conflicts.length ? 'Event added — note the conflict with “' + conflicts[0].title + '”.' : 'Event added to your calendar.', conflicts.length ? 'info' : 'success');
        }
        S.syncNotifications();
        App.render();
      }
    });
  }

  App.on('new-event', () => openEventModal(null));
  App.on('event-open', el => { const e = S.find('events', el.dataset.id); if (e) openEventModal(e); });
  App.on('cal-view', el => { state.calView = el.dataset.view; App.render(); });
  App.on('task-priority', el => { state.taskPriority = el.dataset.priority || 'all'; App.render(); });
  App.on('cal-goto', el => {
    state.calDate = U.parseDate(el.dataset.date) || new Date();
    state.calView = 'week';
    App.go('calendar');
  });
  App.on('mini-prev', () => {
    const d = new Date(state.calDate); d.setDate(1); d.setMonth(d.getMonth() - 1);
    state.calDate = d; App.render();
  });
  App.on('mini-next', () => {
    const d = new Date(state.calDate); d.setDate(1); d.setMonth(d.getMonth() + 1);
    state.calDate = d; App.render();
  });
  App.onChange('cal-kind', el => {
    const kinds = (state.calKinds && state.calKinds.length ? state.calKinds.slice() : ['event', 'task', 'bill']);
    const k = el.dataset.kind;
    if (el.checked) { if (!kinds.includes(k)) kinds.push(k); }
    else { const idx = kinds.indexOf(k); if (idx > -1) kinds.splice(idx, 1); }
    state.calKinds = kinds.length ? kinds : ['event', 'task', 'bill'];
    App.render();
  });
  App.on('cal-prev', () => {
    const d = new Date(state.calDate);
    if (state.calView === 'month') d.setMonth(d.getMonth() - 1);
    else if (state.calView === 'week') d.setDate(d.getDate() - 7);
    else if (state.calView === 'day') d.setDate(d.getDate() - 1);
    else d.setDate(d.getDate() - 1);
    state.calDate = d; App.render();
  });
  App.on('cal-next', () => {
    const d = new Date(state.calDate);
    if (state.calView === 'month') d.setMonth(d.getMonth() + 1);
    else if (state.calView === 'week') d.setDate(d.getDate() + 7);
    else d.setDate(d.getDate() + 1);
    state.calDate = d; App.render();
  });
  App.on('cal-today', () => { state.calDate = new Date(); App.render(); });
  App.on('cal-day', el => openEventModal(null, el.dataset.date));
  App.on('apply-suggestion', el => {
    const ev = S.find('events', el.dataset.id); if (!ev) return;
    const start = el.dataset.start, end = el.dataset.end;
    App.confirmAction({
      title: 'Move this event?',
      message: `“${ev.title}” would move to ${U.fmtDateTime(start)} – ${U.timeLabel(start.slice(11, 16))}–${U.timeLabel(end.slice(11, 16))}. Nothing moves unless you confirm.`,
      confirmText: 'Move event',
      danger: false,
      onConfirm: () => {
        S.update('events', ev.id, { start, end });
        S.log({ action: 'Event rescheduled', detail: `“${ev.title}” moved to ${U.fmtDateTime(start)} after your approval of the suggested slot.`, status: 'completed', approval: 'approved', relatedType: 'event', relatedId: ev.id, relatedLabel: ev.title });
        App.render();
        App.toast('Event moved to the suggested slot.', 'success');
      }
    });
  });

  /* ============================================================
     BILLS
     ============================================================ */
  views.bills = function () {
    const bills = S.all('bills').sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
    const unpaid = bills.filter(b => b.status !== 'paid');
    const paid = bills.filter(b => b.status === 'paid').sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
    const overdue = unpaid.filter(b => b.dueDate && U.daysUntil(b.dueDate) < 0);
    const monthPrefix = U.today().slice(0, 7);
    const monthTotal = bills.filter(b => (b.dueDate || '').slice(0, 7) === monthPrefix || (b.paidAt || '').slice(0, 7) === monthPrefix).reduce((n, b) => n + Number(b.amount || 0), 0);
    const unpaidTotal = unpaid.reduce((n, b) => n + Number(b.amount || 0), 0);
    const paidTotal = paid.reduce((n, b) => n + Number(b.amount || 0), 0);
    const spendMonths = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i));
      const prefix = U.ymd(d).slice(0, 7);
      return { label: U.MONTHS[d.getMonth()], value: bills.filter(b => (b.dueDate || '').slice(0, 7) === prefix).reduce((n, b) => n + Number(b.amount || 0), 0) };
    });
    const catTotals = {};
    bills.filter(b => (b.dueDate || '').slice(0, 7) === monthPrefix || (b.paidAt || '').slice(0, 7) === monthPrefix)
      .forEach(b => { const k = b.category || 'Other'; catTotals[k] = (catTotals[k] || 0) + Number(b.amount || 0); });
    const catSegments = Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]).slice(0, 5)
      .map((k, i) => ({ label: k, value: catTotals[k], color: Charts.COLORS[i] }));

    return `
      <div class="page-head">
        <div><h1>Bills & Payments</h1><p>LifePilot tracks and reminds — it never moves money</p></div>
        <div class="row gap-8">
          <button class="btn btn-ghost btn-sm" data-act="bill-import">${ic('download', 14)} Import from document</button>
          <button class="btn btn-primary btn-sm" data-act="new-bill">${ic('plus', 14)} Add bill</button>
        </div>
      </div>

      <div class="notice mb-16">${ic('shield', 15)}<div><b>Tracking only.</b> No payment is ever executed from LifePilot. “Mark as paid” just records that you paid it elsewhere.</div></div>

      <div class="bill-summary">
        <div class="mini-stat"><span>Unpaid</span><b>${U.money(unpaidTotal)}</b><div class="delta">${unpaid.length} bill${unpaid.length === 1 ? '' : 's'}</div></div>
        <div class="mini-stat"><span>Overdue</span><b style="color:${overdue.length ? '#FCA5A5' : 'inherit'}">${U.money(overdue.reduce((n, b) => n + Number(b.amount || 0), 0))}</b><div class="delta">${overdue.length} bill${overdue.length === 1 ? '' : 's'} past due</div></div>
        <div class="mini-stat"><span>This month</span><b>${U.money(monthTotal)}</b><div class="delta">${U.fmtDate(U.today(), 'month')}</div></div>
        <div class="mini-stat"><span>Paid so far</span><b>${U.money(paidTotal)}</b><div class="delta">${paid.length} payment${paid.length === 1 ? '' : 's'} recorded</div></div>
      </div>

      <div class="grid-2 mb-16">
        <div class="chart-card">
          <h4>Monthly spend</h4>
          <div class="cs">Bills by due month (₹)</div>
          ${bills.length ? Charts.bars(spendMonths, { format: v => U.money(v) }) : App.emptyState('No bills yet', 'Add a bill and the monthly trend appears here.', 'wallet')}
        </div>
        <div class="chart-card">
          <h4>Where your money goes</h4>
          <div class="cs">This month by category</div>
          ${Charts.donut({ segments: catSegments, center: U.money(monthTotal), centerSub: 'this month', ariaLabel: 'Bills by category this month', format: v => U.money(v), emptyText: 'No bills this month' })}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Upcoming & unpaid</h3><div class="sub">${unpaid.length} open</div></div></div>
        ${unpaid.length ? `<div class="table-scroll"><table class="data-table">
          <thead><tr><th>Bill</th><th>Category</th><th>Amount</th><th>Due</th><th>Status</th><th></th></tr></thead>
          <tbody>${unpaid.map(b => {
            const st = billState(b);
            return `<tr>
              <td><div class="cell-main"><b>${esc(b.title)}</b><span>${esc(b.issuer || '')}${b.recurring && b.recurring !== 'none' ? ' · ' + b.recurring : ''}</span></div></td>
              <td><span class="pill pill-neutral">${esc(b.category || 'General')}</span></td>
              <td><b>${U.money(b.amount)}</b></td>
              <td><div class="cell-main"><b>${U.fmtDate(b.dueDate)}</b><span>${U.daysLabel(U.daysUntil(b.dueDate))}</span></div></td>
              <td><span class="pill ${st.pill}">${st.label}</span></td>
              <td><div class="icon-actions">
                <button class="btn btn-xs btn-soft" data-act="bill-paid" data-id="${b.id}">${ic('check', 11)} Mark paid</button>
                ${iconAction('bill-edit', b.id, 'edit', 'Edit bill')}
                ${iconAction('bill-delete', b.id, 'trash', 'Delete bill')}
              </div></td>
            </tr>`;
          }).join('')}</tbody></table></div>` : App.emptyState('No unpaid bills', 'Add a bill manually or import one from a confirmed document.', 'wallet', `<button class="btn btn-soft btn-sm" data-act="new-bill">Add a bill</button>`)}
      </div>

      <div class="card mt-16">
        <div class="card-head"><h3>Payment history</h3><span class="pill pill-success">${paid.length} paid</span></div>
        ${paid.length ? `<div class="table-scroll"><table class="data-table">
          <thead><tr><th>Bill</th><th>Amount</th><th>Due date</th><th>Paid on</th><th></th></tr></thead>
          <tbody>${paid.map(b => `<tr>
            <td><div class="cell-main"><b>${esc(b.title)}</b><span>${esc(b.issuer || '')}</span></div></td>
            <td>${U.money(b.amount)}</td>
            <td>${U.fmtDate(b.dueDate)}</td>
            <td>${b.paidAt ? U.fmtDate(b.paidAt) : '—'}</td>
            <td><div class="icon-actions">
              <button class="btn btn-xs btn-ghost" data-act="bill-unpay" data-id="${b.id}">Undo</button>
              ${iconAction('bill-delete', b.id, 'trash', 'Delete bill')}
            </div></td>
          </tr>`).join('')}</tbody></table></div>
        <div class="divider"></div>
        <p class="tiny dim">Total recorded as paid: ${U.money(paidTotal)}</p>` : App.emptyState('No payments recorded yet', 'When you mark a bill paid it appears here with the date you recorded it.', 'card')}
      </div>
    `;
  };

  function openBillModal(bill, prefill) {
    const b = bill || prefill || {};
    const isEdit = !!bill;
    App.modal({
      title: isEdit ? 'Edit bill' : 'Add bill',
      subtitle: 'LifePilot tracks this bill and reminds you before it is due.',
      body: `
        <label class="field"><span>Bill name</span><input class="input" name="title" value="${esc(b.title || '')}" required minlength="2" placeholder="e.g. Electricity bill"></label>
        <div class="form-grid">
          <label class="field"><span>Issuer</span><input class="input" name="issuer" value="${esc(b.issuer || '')}" placeholder="e.g. BESCOM"></label>
          <label class="field"><span>Amount (₹)</span><input class="input" type="number" min="0" step="0.01" name="amount" value="${b.amount ?? ''}" required></label>
          <label class="field"><span>Due date</span><input class="input" type="date" name="dueDate" value="${b.dueDate || ''}" required></label>
          <label class="field"><span>Repeats</span><select class="select" name="recurring">${optionList([['none', 'One-off'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['yearly', 'Yearly']], b.recurring || 'none')}</select></label>
          <label class="field"><span>Category</span><select class="select" name="category">${optionList(['Utility', 'Education', 'Insurance', 'Subscription', 'Housing', 'Other'], b.category || 'Utility')}</select></label>
          <label class="field"><span>Status</span><select class="select" name="status">${optionList([['unpaid', 'Unpaid'], ['paid', 'Paid']], b.status || 'unpaid')}</select></label>
        </div>
        ${isEdit ? '' : `<label class="checkbox"><input type="checkbox" name="addReminder" value="1" checked> Create a reminder 3 days before it is due</label>`}`,
      submitText: isEdit ? 'Save bill' : 'Add bill',
      onSubmit: (data) => {
        const payload = { title: data.title, issuer: data.issuer || '', amount: Number(data.amount), dueDate: data.dueDate, recurring: data.recurring, category: data.category, status: data.status };
        if (isEdit) {
          S.update('bills', bill.id, Object.assign(payload, { paidAt: data.status === 'paid' ? (bill.paidAt || U.today()) : null }));
          S.log({ action: 'Bill updated', detail: `“${data.title}” updated.`, status: 'completed', approval: 'not_required', relatedType: 'bill', relatedId: bill.id, relatedLabel: data.title });
          App.toast('Bill updated.', 'success');
        } else {
          const rec = S.create('bills', Object.assign(payload, { paidAt: data.status === 'paid' ? U.today() : null }));
          S.log({ action: 'Bill added', detail: `“${rec.title}” for ${U.money(rec.amount)} due ${U.fmtDate(rec.dueDate)}.`, status: 'completed', approval: 'not_required', relatedType: 'bill', relatedId: rec.id, relatedLabel: rec.title });
          if (data.addReminder) {
            S.create('reminders', { title: `Pay ${rec.title}`, category: 'bill', dateTime: `${U.addDays(rec.dueDate, -3)}T09:00`, offsets: [3, 1, 0], repeat: rec.recurring === 'none' ? 'none' : rec.recurring, status: 'active', linkedType: 'bill', linkedId: rec.id });
          }
          App.toast('Bill added.', 'success');
        }
        S.syncNotifications();
        App.render();
      }
    });
  }

  App.on('new-bill', () => openBillModal(null));
  App.on('bill-edit', el => { const b = S.find('bills', el.dataset.id); if (b) openBillModal(b); });
  App.on('bill-open', el => { const b = S.find('bills', el.dataset.id); if (b) openBillModal(b); });
  App.on('bill-paid', el => {
    const b = S.find('bills', el.dataset.id); if (!b) return;
    App.confirmAction({
      title: 'Mark this bill as paid?',
      message: `“${b.title}” (${U.money(b.amount)}) will move to your payment history and its reminders stop being active. LifePilot does not move any money — this only records the payment.`,
      confirmText: 'Mark as paid',
      danger: false,
      onConfirm: () => {
        S.update('bills', b.id, { status: 'paid', paidAt: U.today() });
        S.all('reminders').filter(r => r.linkedType === 'bill' && r.linkedId === b.id && r.status === 'active').forEach(r => S.update('reminders', r.id, { status: 'done' }));
        S.log({ action: 'Bill marked paid', detail: `“${b.title}” recorded as paid on ${U.fmtDate(U.today())}. You completed the payment outside LifePilot.`, status: 'completed', approval: 'not_required', relatedType: 'bill', relatedId: b.id, relatedLabel: b.title });
        S.syncNotifications();
        App.render();
        App.toast('Payment recorded. No money was moved by LifePilot.', 'success');
      }
    });
  });
  App.on('bill-unpay', el => {
    const b = S.find('bills', el.dataset.id); if (!b) return;
    S.update('bills', b.id, { status: 'unpaid', paidAt: null });
    S.log({ action: 'Payment undone', detail: `“${b.title}” moved back to unpaid.`, status: 'completed', approval: 'not_required', relatedType: 'bill', relatedId: b.id, relatedLabel: b.title });
    App.render();
    App.toast('Bill moved back to unpaid.', 'info');
  });
  App.on('bill-delete', el => {
    const b = S.find('bills', el.dataset.id); if (!b) return;
    App.confirmAction({
      title: 'Delete this bill?',
      message: `“${b.title}” will be removed from your records. This cannot be undone.`,
      confirmText: 'Delete bill',
      onConfirm: () => { S.remove('bills', b.id); App.render(); App.toast('Bill deleted.', 'success'); }
    });
  });
  App.on('bill-import', () => {
    const docs = S.all('documents').filter(d => d.status === 'confirmed' && (d.amount || d.dueDate));
    if (!docs.length) { App.toast('No confirmed documents with an amount or due date yet. Upload one first.', 'info'); App.go('documents'); return; }
    App.modal({
      title: 'Import a bill from a document',
      subtitle: 'Only confirmed documents are listed. Nothing is created until you save.',
      body: `<label class="field"><span>Document</span><select class="select" name="docId" required>${docs.map(d => `<option value="${d.id}">${esc(d.title)} · ${d.amount ? U.money(d.amount) : 'no amount'} · ${d.dueDate ? U.fmtDate(d.dueDate) : 'no date'}</option>`).join('')}</select></label>
        <label class="checkbox"><input type="checkbox" name="makeReminder" value="1" checked> Create a reminder 3 days before</label>`,
      submitText: 'Import bill',
      onSubmit: (data) => {
        const doc = S.find('documents', data.docId);
        if (!doc) throw new Error('That document no longer exists.');
        const dup = S.all('bills').find(b => b.title === doc.title || (b.amount === doc.amount && b.dueDate === doc.dueDate));
        if (dup) throw new Error(`A bill for “${dup.title}” already exists with the same amount or date.`);
        const rec = S.create('bills', { title: doc.title, issuer: doc.issuer || '', amount: doc.amount || 0, dueDate: doc.dueDate || '', recurring: 'none', category: doc.category || 'Utility', status: 'unpaid', documentId: doc.id });
        S.log({ action: 'Bill imported', detail: `“${rec.title}” imported from the confirmed document.`, status: 'completed', approval: 'approved', relatedType: 'bill', relatedId: rec.id, relatedLabel: rec.title });
        if (data.makeReminder && rec.dueDate) S.create('reminders', { title: `Pay ${rec.title}`, category: 'bill', dateTime: `${U.addDays(rec.dueDate, -3)}T09:00`, offsets: [3, 1, 0], repeat: 'none', status: 'active', linkedType: 'bill', linkedId: rec.id });
        S.syncNotifications();
        App.render();
        App.toast('Bill imported from your document.', 'success');
      }
    });
  });

  /* ============================================================
     AUTOMATIONS
     ============================================================ */
  views.automations = function () {
    const autos = S.all('automations');
    const logs = S.all('logs').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const approvals = S.all('approvals').filter(a => a.status === 'pending');
    const completed = logs.filter(l => l.status === 'completed').length;
    const failed = logs.filter(l => l.status === 'failed').length;
    const active = autos.filter(a => a.enabled).length;

    return `
      <div class="page-head">
        <div><h1>AI Automation Center</h1><p>${active} of ${autos.length} automations enabled · ${approvals.length} waiting for approval</p></div>
        <button class="btn btn-ghost btn-sm" data-act="export-data">${ic('download', 14)} Export activity</button>
      </div>

      <div class="stats-grid" style="grid-template-columns:repeat(4,1fr)">
        <div class="stat-card p1"><div class="spark">${ic('zap', 15)}</div><div class="label">Active automations</div><div class="value">${active}</div><div class="foot">${autos.length - active} paused</div></div>
        <div class="stat-card p4"><div class="spark">${ic('check', 15)}</div><div class="label">Completed actions</div><div class="value">${completed}</div><div class="foot">Logged in this account</div></div>
        <div class="stat-card p3"><div class="spark">${ic('alert', 15)}</div><div class="label">Failed actions</div><div class="value">${failed}</div><div class="foot">Each with an error reason</div></div>
        <div class="stat-card p2"><div class="spark">${ic('clock', 15)}</div><div class="label">Pending approvals</div><div class="value">${approvals.length}</div><div class="foot">Awaiting your decision</div></div>
      </div>

      ${approvals.length ? `<div class="card mb-16">
        <div class="card-head"><div><h3>Waiting for your approval</h3><div class="sub">Nothing changes until you decide</div></div><span class="pill pill-warn">${approvals.length}</span></div>
        ${approvals.map(a => `<div class="approval-card">
          <b>${esc(a.title)}</b>
          <p>${esc(a.reason || '')}</p>
          <div class="row gap-8">
            <button class="btn btn-primary btn-xs" data-act="approval-approve" data-id="${a.id}">${ic('check', 12)} Approve</button>
            <button class="btn btn-ghost btn-xs" data-act="approval-reject" data-id="${a.id}">Reject</button>
          </div>
        </div>`).join('')}
      </div>` : ''}

      <div class="auto-grid mb-16">
        ${autos.map(a => `<div class="auto-card ${a.enabled ? '' : 'paused'}">
          <div class="auto-head">
            <div class="ico">${ic(a.key === 'document_processing' ? 'scan' : a.key === 'deadline_management' ? 'clock' : a.key === 'task_prioritization' ? 'target' : a.key === 'daily_briefing' ? 'sparkles' : 'repeat', 17)}</div>
            <div style="flex:1;min-width:0"><b>${esc(a.name)}</b><span>${a.enabled ? 'Active' : 'Paused'}${a.runs ? ` · ran ${a.runs}×` : ''}${a.lastRunAt ? ' · ' + U.relTime(a.lastRunAt) : ''}</span></div>
            <label class="switch" title="${a.enabled ? 'Pause' : 'Enable'}">
              <input type="checkbox" ${a.enabled ? 'checked' : ''} data-change="auto-toggle" data-key="${a.key}" aria-label="${esc(a.name)}">
              <span class="track"></span><span class="thumb"></span>
            </label>
          </div>
          <p>${esc(a.desc)}</p>
          <div class="auto-flow">${(a.flow || []).map((f, i) => `${i ? ic('arrow', 10) : ''}<span>${esc(f)}</span>`).join('')}</div>
        </div>`).join('')}
      </div>

      <div class="card">
        <div class="card-head"><div><h3>AI activity log</h3><div class="sub">Every action, its status and its approval state</div></div><span class="pill pill-neutral">${logs.length} entries</span></div>
        ${logs.length ? `<div class="table-scroll"><table class="data-table">
          <thead><tr><th>Action</th><th>Related record</th><th>Status</th><th>Approval</th><th>When</th><th></th></tr></thead>
          <tbody>${logs.slice(0, 40).map(l => {
            const statusMap = { completed: ['pill-success', 'Completed'], pending_approval: ['pill-warn', 'Pending approval'], failed: ['pill-error', 'Failed'], rejected: ['pill-neutral', 'Rejected'], processing: ['pill-medium', 'Processing'] };
            const st = statusMap[l.status] || ['pill-neutral', l.status];
            const ap = l.approval === 'approved' ? 'Approved' : l.approval === 'pending' ? 'Pending' : l.approval === 'rejected' ? 'Rejected' : 'Not required';
            return `<tr>
              <td><div class="cell-main"><b>${esc(l.action)}</b><span>${esc((l.detail || '').slice(0, 90))}${l.error ? ' · ' + esc(l.error) : ''}</span></div></td>
              <td class="small muted">${esc(l.relatedLabel || '—')}</td>
              <td><span class="pill ${st[0]}">${st[1]}</span></td>
              <td class="small muted">${ap}</td>
              <td class="small muted nowrap">${U.relTime(l.createdAt)}</td>
              <td class="text-right">${l.action === 'Task created' && l.relatedId ? `<button class="btn btn-xs btn-ghost" data-act="undo-log" data-id="${l.id}">${ic('undo', 11)} Undo</button>` : ''}</td>
            </tr>`;
          }).join('')}</tbody></table></div>` : App.emptyState('No activity yet', 'Actions appear here the moment LifePilot or you create, change or complete something.', 'zap')}
      </div>
    `;
  };

  App.onChange('auto-toggle', el => {
    S.toggleAutomation(el.dataset.key, el.checked);
    S.log({ action: el.checked ? 'Automation enabled' : 'Automation paused', detail: `${el.dataset.key.replace(/_/g, ' ')} was ${el.checked ? 'enabled' : 'paused'} by you.`, status: 'completed', approval: 'not_required' });
    App.render();
    App.toast(el.checked ? 'Automation enabled.' : 'Automation paused. Nothing will run until you resume it.', 'info');
  });

  App.on('approval-approve', el => {
    const a = S.find('approvals', el.dataset.id); if (!a) return;
    const task = a.entityId ? S.find('tasks', a.entityId) : null;
    if (task && a.payload && a.payload.suggestedPriority) {
      S.update('tasks', task.id, { priority: a.payload.suggestedPriority });
    }
    S.update('approvals', a.id, { status: 'approved', decidedAt: U.nowISO() });
    S.log({ action: 'Approval granted', detail: `${a.title}. ${task ? 'Task priority updated to ' + a.payload.suggestedPriority + '.' : ''}`, status: 'completed', approval: 'approved', relatedType: task ? 'task' : null, relatedId: task ? task.id : null, relatedLabel: task ? task.title : a.title });
    App.render();
    App.toast('Approved and applied.', 'success');
  });
  App.on('approval-reject', el => {
    const a = S.find('approvals', el.dataset.id); if (!a) return;
    S.update('approvals', a.id, { status: 'rejected', decidedAt: U.nowISO() });
    S.log({ action: 'Approval rejected', detail: `${a.title} — you kept the current settings.`, status: 'rejected', approval: 'rejected' });
    App.render();
    App.toast('Rejected. Nothing changed.', 'info');
  });
  App.on('undo-log', el => {
    const l = S.find('logs', el.dataset.id); if (!l || !l.relatedId) return;
    const task = S.find('tasks', l.relatedId);
    if (!task) { App.toast('That task no longer exists.', 'info'); return; }
    App.confirmAction({
      title: 'Undo this action?',
      message: `The task “${task.title}” will be deleted. You can always create it again.`,
      confirmText: 'Undo',
      onConfirm: () => {
        S.remove('tasks', task.id);
        S.log({ action: 'Action undone', detail: `“${task.title}” was removed by undoing the original AI task creation.`, status: 'completed', approval: 'approved' });
        App.render();
        App.toast('Action undone.', 'success');
      }
    });
  });

  /* ============================================================
     ANALYTICS
     ============================================================ */
  function barChart(rows, opts) {
    const max = Math.max(1, ...rows.map(r => r.value));
    return `<div class="bars">${rows.map(r => `<div class="col">
      <div class="val">${r.value}</div>
      <div class="fill ${opts && opts.alt ? 'alt' : ''}" style="height:${Math.max(3, Math.round(r.value / max * 100))}%"></div>
      <div class="lbl">${esc(r.label)}</div>
    </div>`).join('')}</div>`;
  }

  views.analytics = function () {
    const tasks = S.all('tasks');
    const bills = S.all('bills');
    const docs = S.all('documents');
    const reminders = S.all('reminders');
    const completed = tasks.filter(t => t.status === 'completed');
    const open = tasks.filter(t => t.status !== 'completed');
    const overdue = open.filter(t => t.dueDate && U.daysUntil(t.dueDate) < 0);

    const last14 = Array.from({ length: 14 }, (_, i) => {
      const date = U.addDays(U.today(), -13 + i);
      return {
        label: U.DAYS[U.parseDate(date).getDay()],
        full: U.fmtDate(date, 'short'),
        value: completed.filter(t => (t.completedAt || '').slice(0, 10) === date).length
      };
    });
    const ahead7 = Array.from({ length: 7 }, (_, i) => U.addDays(U.today(), i));
    const workload = ahead7.map(d => ({
      label: U.DAYS[U.parseDate(d).getDay()],
      value: open.filter(t => t.dueDate === d).length + S.all('events').filter(e => (e.start || '').slice(0, 10) === d).length
    }));
    const catTotals = {};
    bills.filter(b => (b.dueDate || '').slice(0, 7) === U.today().slice(0, 7) || (b.paidAt || '').slice(0, 7) === U.today().slice(0, 7))
      .forEach(b => { const k = b.category || 'Other'; catTotals[k] = (catTotals[k] || 0) + Number(b.amount || 0); });
    const catSegments = Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]).slice(0, 5)
      .map((k, i) => ({ label: k, value: catTotals[k], color: Charts.COLORS[i] }));
    const monthSpendTotal = Object.keys(catTotals).reduce((n, k) => n + catTotals[k], 0);

    const priorities = ['urgent', 'high', 'medium', 'low'].map(p => ({ label: p[0].toUpperCase() + p.slice(1), value: tasks.filter(t => t.priority === p).length }));

    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - (5 - i));
      const prefix = U.ymd(d).slice(0, 7);
      const total = bills.filter(b => (b.dueDate || '').slice(0, 7) === prefix).reduce((n, b) => n + Number(b.amount || 0), 0);
      return { label: U.MONTHS[d.getMonth()], value: total };
    });


    const total = tasks.length;
    const pct = total ? Math.round(completed.length / total * 100) : 0;
    const r = 42, c = 2 * Math.PI * r;
    const upcoming = open.filter(t => t.dueDate && U.daysUntil(t.dueDate) >= 0 && U.daysUntil(t.dueDate) <= 14)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6);

    const hasTasks = tasks.length > 0;

    return `
      <div class="page-head">
        <div><h1>Reports & Analytics</h1><p>Everything below is calculated from your stored records</p></div>
        <span class="pill pill-neutral">${total} tasks · ${docs.length} documents · ${reminders.length} reminders</span>
      </div>

      <div class="stats-grid mb-16">
        ${['Total tasks|' + total + '|All records', 'Completed|' + completed.length + '|' + pct + '% completion', 'Pending|' + open.length + '|Still open', 'Overdue|' + overdue.length + '|Needs attention'].map((s, i) => {
          const [label, value, foot] = s.split('|');
          return `<div class="stat-card p${i + 1}"><div class="label">${label}</div><div class="value">${value}</div><div class="foot">${foot}</div></div>`;
        }).join('')}
      </div>

      ${!hasTasks ? App.emptyState('No data to chart yet', 'Create a few tasks, upload a document and add a bill — the charts fill in immediately from your records.', 'chart', `<button class="btn btn-soft btn-sm" data-act="new-task">Add your first task</button>`) : `
      <div class="grid-2 mb-16">
        <div class="chart-card">
          <div class="row between" style="align-items:flex-start">
            <div><h4>Completion trend · 14 days</h4><div class="cs">Tasks you marked complete each day</div></div>
            <span class="live-dot"><i></i> live</span>
          </div>
          ${Charts.area({ values: last14.map(v => v.value), labels: last14.map(v => v.label), height: 160, color: '#A78BFA', ariaLabel: 'Tasks completed each day over the last fourteen days', suffix: ' completed' })}
          <div class="chart-foot"><span>${last14.reduce((n, v) => n + v.value, 0)} completed in 14 days</span><span>Peak: ${Math.max(0, ...last14.map(v => v.value))} in a day</span></div>
        </div>
        <div class="chart-card">
          <h4>Pending vs completed</h4>
          <div class="cs">${total} tasks in total</div>
          <div class="donut">
            <svg viewBox="0 0 100 100" width="118" height="118" role="img" aria-label="${pct}% of tasks completed">
              <circle cx="50" cy="50" r="${r}" fill="none" stroke="#202A43" stroke-width="11"/>
              <circle cx="50" cy="50" r="${r}" fill="none" stroke="#8B5CF6" stroke-width="11" stroke-linecap="round"
                stroke-dasharray="${(pct / 100 * c).toFixed(1)} ${c}" transform="rotate(-90 50 50)"/>
              <text x="50" y="48" text-anchor="middle" fill="#F8FAFC" font-size="16" font-weight="700">${pct}%</text>
              <text x="50" y="61" text-anchor="middle" fill="#94A3B8" font-size="7">completed</text>
            </svg>
            <div class="legend">
              <div><i style="background:#8B5CF6"></i> Completed · ${completed.length}</div>
              <div><i style="background:#3B465E"></i> Pending · ${open.length}</div>
              <div><i style="background:#EF4444"></i> Overdue · ${overdue.length}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2 mb-16">
        <div class="chart-card">
          <h4>Priority distribution</h4>
          <div class="cs">Across all tasks</div>
          ${priorities.map(p => {
            const pctP = total ? Math.round(p.value / total * 100) : 0;
            return `<div class="hbar"><span class="label">${p.label}</span><div class="track"><i style="width:${pctP}%;background:${p.label === 'Urgent' ? '#EF4444' : p.label === 'High' ? '#F59E0B' : p.label === 'Medium' ? '#8B5CF6' : '#64748B'}"></i></div><b>${p.value}</b></div>`;
          }).join('')}
        </div>
        <div class="chart-card">
          <h4>Next 7 days workload</h4>
          <div class="cs">Tasks due plus events scheduled</div>
          ${Charts.bars(workload, { alt: true })}
          <div class="chart-foot"><span>${workload.reduce((n, w) => n + w.value, 0)} items ahead</span><span>${open.length} open tasks</span></div>
        </div>
      </div>

      <div class="grid-2 mb-16">
        <div class="chart-card">
          <h4>Monthly bills</h4>
          <div class="cs">Totals from your bill records (₹)</div>
          ${bills.length ? Charts.bars(months, { format: v => U.money(v) }) : App.emptyState('No bills recorded', 'Add a bill to see your monthly totals.', 'wallet')}
        </div>
        <div class="chart-card">
          <h4>Spending by category</h4>
          <div class="cs">This month, paid and unpaid</div>
          ${Charts.donut({ segments: catSegments, center: U.money(monthSpendTotal), centerSub: 'this month', ariaLabel: 'Spending by category this month', format: v => U.money(v), emptyText: 'No bills this month' })}
        </div>
      </div>

      <div class="chart-card">
        <h4>Upcoming deadlines</h4>
        <div class="cs">Next 14 days</div>
        ${upcoming.length ? upcoming.map(t => `<div class="hbar"><span class="label" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.title)}</span><div class="track"><i style="width:${Math.max(6, 100 - Math.min(100, U.daysUntil(t.dueDate) / 14 * 100))}%;background:${U.daysUntil(t.dueDate) < 2 ? '#EF4444' : '#8B5CF6'}"></i></div><b>${U.daysUntil(t.dueDate)}d</b></div>`).join('') : App.emptyState('Nothing due soon', 'Deadlines in the next two weeks show up here.', 'clock')}
      </div>`}
    `;
  };

  /* ============================================================
     SETTINGS
     ============================================================ */
  const SETTINGS_TABS = [['profile', 'Profile'], ['preferences', 'Preferences'], ['notifications', 'Notifications'], ['privacy', 'Privacy & data'], ['permissions', 'AI permissions']];

  views.settings = function () {
    const u = App.getUser();
    const s = u.settings || {};
    const tab = state.settingsTab;
    const bytes = S.storageBytes();
    const recommended = Math.round(bytes / 1024);

    let body = '';
    if (tab === 'profile') {
      body = `<div class="settings-section">
        <h3>Your profile</h3>
        <p>Your account lives on the LifePilot server, so you can sign in from any device and find the same records.</p>
        <div class="avatar-row">
          <div class="avatar lg">${esc((u.name || 'LP').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase())}</div>
          <div>
            <div class="row gap-8"><b>${esc(u.name)}</b>${u.demo ? '<span class="pill pill-warn">Demo account</span>' : '<span class="pill pill-success">Cloud account</span>'}</div>
            <div class="small muted">Joined ${U.fmtDate(u.createdAt)}</div>
          </div>
        </div>
        <div class="form-grid">
          <label class="field"><span>Full name</span><input class="input" id="setName" value="${esc(u.name)}"></label>
          <label class="field"><span>Email</span><input class="input" type="email" id="setEmail" value="${esc(u.email)}"></label>
        </div>
        <button class="btn btn-primary btn-sm" data-act="save-profile">${ic('check', 13)} Save profile</button>
        <div class="divider"></div>
        <h3 style="font-size:14px">Password</h3>
        <p>Change the password used for your LifePilot account.</p>
        <button class="btn btn-ghost btn-sm" data-act="change-password">${ic('lock', 13)} Change password</button>
      </div>`;
    } else if (tab === 'preferences') {
      body = `<div class="settings-section">
        <h3>Preferences</h3>
        <p>Applies to your account on every device you sign in from.</p>
        <div class="form-grid">
          <label class="field"><span>Theme</span><select class="select" data-change="set-theme">${optionList([['dark', 'Dark (default)'], ['midnight', 'Midnight']], s.theme || 'dark')}</select></label>
          <label class="field"><span>Date format</span><select class="select" data-change="set-dateformat">${optionList([['DD MMM YYYY', '31 Dec 2026'], ['DD MMM', '31 Dec']], s.dateFormat || 'DD MMM YYYY')}</select></label>
          <label class="field"><span>Language</span><select class="select" data-change="set-language">${optionList([['en-IN', 'English (India)'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)']], s.language || 'en-IN')}</select></label>
          <label class="field"><span>Time zone</span><input class="input" id="setTz" value="${esc(s.timezone || '')}"></label>
          <label class="field"><span>Daily briefing time</span><input class="input" type="time" id="setBriefing" value="${esc(s.briefingTime || '08:00')}"></label>
        </div>
        <button class="btn btn-primary btn-sm" data-act="save-preferences">${ic('check', 13)} Save preferences</button>
        <p class="tiny dim mt-12">The interface is English-only in this build; the language choice is stored for future localisation.</p>
      </div>`;
    } else if (tab === 'notifications') {
      const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
      body = `<div class="settings-section">
        <h3>Notifications</h3>
        <p>In-app notifications are generated from your real records. Email reminders are different: they are scheduled with the email service and arrive even when this site is closed.</p>
        <div class="stack gap-12">
          <div class="row between" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px">
            <div><b style="font-size:13px">In-app notifications</b><div class="small muted">Always on — the bell in the header.</div></div>
            <span class="pill pill-success">Active</span>
          </div>
          <div class="row between" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px">
            <div><b style="font-size:13px">Browser notifications</b><div class="small muted">Only while this tab is open. Permission: ${perm}</div></div>
            ${perm === 'granted' ? '<span class="pill pill-success">Enabled</span>' : `<button class="btn btn-ghost btn-sm" data-act="enable-notifs">Enable</button>`}
          </div>
          <div id="emailPanel"><div class="row between" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px"><div class="small muted">Checking email reminder status…</div></div></div>
        </div>
        <div class="divider"></div>
        <h3 style="font-size:14px">Default advance notice</h3>
        <p>Used for email reminders and for the reminder chains created from documents.</p>
        <div class="row gap-12 wrap">${[7, 3, 1, 0].map(n => `<label class="checkbox"><input type="checkbox" data-change="set-offsets" data-days="${n}" ${(s.reminderDefaults || []).includes(n) ? 'checked' : ''}> ${n === 0 ? 'On the day' : n + ' days before'}</label>`).join('')}</div>
      </div>`;
    } else if (tab === 'privacy') {
      body = `<div class="settings-section">
        <h3>Privacy & data</h3>
        <p>Your records are stored in your private LifePilot cloud account. No third-party AI service receives your documents.</p>
        <div class="row between" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px;margin-bottom:12px">
          <div><b style="font-size:13px">Storage used</b><div class="small muted">${recommended} KB of records in your cloud account</div></div>
          <div class="bar-track" style="width:120px;margin:0"><i style="width:${Math.max(2, Math.min(100, Math.round(recommended / 5120 * 100)))}%"></i></div>
        </div>
        <div class="row gap-8 wrap mb-16">
          <button class="btn btn-ghost btn-sm" data-act="export-data">${ic('download', 13)} Export all data (JSON)</button>
          <button class="btn btn-ghost btn-sm" data-act="delete-documents">${ic('trash', 13)} Delete all documents</button>
          ${u.demo ? `<button class="btn btn-ghost btn-sm" data-act="reset-demo">${ic('refresh', 13)} Reset sample data</button>` : ''}
        </div>
        <div class="divider"></div>
        <h3 style="font-size:14px">Connected services</h3>
        <p>Email reminders are delivered through Resend. Calendar sync and cloud storage are not connected — each would need its own integration and your explicit consent.</p>
        <span class="pill pill-neutral">1 email service</span>
        <div class="divider"></div>
        <h3 style="font-size:14px;color:#FCA5A5">Delete this account</h3>
        <p>Removes your account, every task, document, bill, reminder, event and log, and all uploaded files from LifePilot. This cannot be undone.</p>
        <button class="btn btn-danger btn-sm" data-act="delete-account">${ic('trash', 13)} Delete account & all data</button>
      </div>`;
    } else {
      body = `<div class="settings-section">
        <h3>AI permissions</h3>
        <p>These gates are enforced before any agent action runs.</p>
        <div class="stack gap-12">
          <label class="checkbox" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px;justify-content:space-between">
            <span><b style="color:var(--text);font-size:13px">Create tasks and reminders</b><br><span class="small muted">The assistant still asks for confirmation before saving.</span></span>
            <input type="checkbox" data-change="set-ai-create" ${s.aiPermissionCreate !== false ? 'checked' : ''}>
          </label>
          <label class="checkbox" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px;justify-content:space-between">
            <span><b style="color:var(--text);font-size:13px">Delete records without a second check</b><br><span class="small muted">Off means every deletion keeps its confirmation step.</span></span>
            <input type="checkbox" data-change="set-ai-delete" ${s.aiPermissionDelete ? 'checked' : ''}>
          </label>
          <div class="notice warn">${ic('shield', 15)}<div><b>Payments are always off.</b> LifePilot can track a bill and remind you, but it has no ability to move money — in this build or any other.</div></div>
        </div>
        <div class="divider"></div>
        <h3 style="font-size:14px">Automations</h3>
        <p>Pause individual workflows from the Automation Center.</p>
        <button class="btn btn-ghost btn-sm" data-act="go" data-route="automations">${ic('zap', 13)} Open Automation Center</button>
      </div>`;
    }

    return `
      <div class="page-head"><div><h1>Profile & Settings</h1><p>${esc(u.email)}</p></div></div>
      <div class="settings-grid">
        <div class="settings-nav">
          ${SETTINGS_TABS.map(([id, label]) => `<button class="${tab === id ? 'active' : ''}" data-act="settings-tab" data-tab="${id}">${label}</button>`).join('')}
        </div>
        <div class="card">${body}</div>
      </div>`;
  };

  App.on('settings-tab', el => { state.settingsTab = el.dataset.tab; App.render(); });
  App.on('save-profile', async () => {
    const name = document.getElementById('setName').value.trim();
    const email = document.getElementById('setEmail').value.trim().toLowerCase();
    if (name.length < 2) { App.toast('Please enter your full name.', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { App.toast('That email does not look valid.', 'error'); return; }
    try {
      await S.updateUser({ name, email });
    } catch (err) {
      App.toast(err.message, 'error', 'Could not save profile');
      return;
    }
    App.render();
    App.toast('Profile saved.', 'success');
  });
  App.on('save-preferences', () => {
    S.updateSettings({ timezone: document.getElementById('setTz').value.trim(), briefingTime: document.getElementById('setBriefing').value || '08:00' });
    App.render();
    App.toast('Preferences saved.', 'success');
  });
  App.on('change-password', () => {
    App.modal({
      title: 'Change password',
      body: `
        <label class="field"><span>Current password</span><input class="input" type="password" name="current" required></label>
        <label class="field"><span>New password</span><input class="input" type="password" name="next" required minlength="6"></label>
        <label class="field"><span>Confirm new password</span><input class="input" type="password" name="confirm" required minlength="6"></label>`,
      submitText: 'Update password',
      onSubmit: async (data) => {
        if (data.next !== data.confirm) throw new Error('The new passwords do not match.');
        await S.changePassword(data.current, data.next);
        App.toast('Password updated.', 'success');
      }
    });
  });
  App.onChange('set-theme', el => {
    S.updateSettings({ theme: el.value });
    document.documentElement.classList.toggle('theme-midnight', el.value === 'midnight');
    App.toast('Theme updated.', 'success');
  });
  App.onChange('set-dateformat', el => {
    S.updateSettings({ dateFormat: el.value });
    U.setDateStyle(el.value);
    App.render();
    App.toast('Date format saved.', 'success');
  });
  App.onChange('set-language', el => { S.updateSettings({ language: el.value }); App.toast('Language preference saved.', 'success'); });
  App.onChange('set-offsets', () => {
    const days = Array.from(document.querySelectorAll('[data-change="set-offsets"]')).filter(x => x.checked).map(x => Number(x.dataset.days));
    S.updateSettings({ reminderDefaults: days.sort((a, b) => b - a) });
    App.toast('Default reminder schedule saved.', 'success');
  });
  App.onChange('set-ai-create', el => { S.updateSettings({ aiPermissionCreate: el.checked }); App.toast('AI permission updated.', 'success'); });
  App.onChange('set-ai-delete', el => { S.updateSettings({ aiPermissionDelete: el.checked }); App.toast('AI permission updated.', 'success'); });
  App.on('delete-documents', () => {
    const count = S.all('documents').length;
    if (!count) { App.toast('There are no documents to delete.', 'info'); return; }
    App.confirmAction({
      title: 'Delete all documents?',
      message: `This removes ${count} document record${count === 1 ? '' : 's'} and every stored file. Tasks and reminders already created from them will stay.`,
      confirmText: 'Delete all documents',
      onConfirm: () => {
        S.all('documents').forEach(d => { if (d.fileId) S.deleteFile(d.fileId); S.remove('documents', d.id); });
        S.log({ action: 'Documents cleared', detail: `${count} document(s) deleted from privacy settings.`, status: 'completed', approval: 'not_required' });
        App.render();
        App.toast('All documents deleted.', 'success');
      }
    });
  });
  App.on('delete-account', () => {
    App.modal({
      title: 'Delete your account',
      subtitle: 'This permanently removes your account, records and uploaded files from LifePilot.',
      body: `<div class="notice error mb-16">${ic('alert', 15)}<div>This cannot be undone. Tasks, documents, bills, reminders, events and logs will all be deleted.</div></div>
        <label class="field"><span>Type DELETE to confirm</span><input class="input" name="confirm" placeholder="DELETE" required></label>`,
      submitText: 'Delete everything',
      danger: true,
      onSubmit: async (data) => {
        if (data.confirm !== 'DELETE') throw new Error('Type DELETE exactly to confirm.');
        await S.deleteAccount();
        location.href = 'index.html';
      }
    });
  });

  /* ============================================================
     EMAIL REMINDERS
     ============================================================ */
  function emailPanelHtml(s) {
    const parts = (s.reminderDefaults || []).slice().sort((a, b) => b - a)
      .map(n => n === 0 ? 'on the day' : `${n} day${n === 1 ? '' : 's'} before`);
    const leads = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : (parts[0] || 'on the day');
    const statusPill = !s.configured
      ? '<span class="pill pill-neutral">Not configured</span>'
      : s.demo ? '<span class="pill pill-warn">Demo account</span>'
        : s.enabled ? '<span class="pill pill-success">On</span>' : '<span class="pill pill-neutral">Off</span>';

    let notice = '';
    if (!s.configured) {
      notice = `<div class="notice warn mt-12">${ic('alert', 15)}<div><b>Email delivery is not connected on this deployment yet.</b> A sending key has to be added in the hosting panel before mail can leave the site. Until then, reminders stay in-app only.</div></div>`;
    } else if (s.demo) {
      notice = `<div class="notice warn mt-12">${ic('shield', 15)}<div><b>This is a demo account.</b> Demo addresses are placeholders, so no reminder emails are sent. Create a real account to receive them.</div></div>`;
    }

    const next = (s.next && s.next.length) ? U.fmtDateTime(s.next[0]) : null;
    return `
      <div class="row between" style="padding:12px;border:1px solid var(--border-soft);border-radius:10px">
        <div><b style="font-size:13px">Email reminders</b><div class="small muted">${esc(s.email)}${s.enabled && s.scheduledCount ? ` · ${s.scheduledCount} scheduled` : ''}</div></div>
        ${statusPill}
      </div>
      <p class="tiny dim mt-8">Bills, deadlines and renewals are emailed ${esc(leads)} — sent at 9:00 AM (${esc(s.timezone || 'your time zone')}) even when LifePilot is closed.</p>
      ${next ? `<p class="tiny dim">Next email: ${esc(next)}</p>` : ''}
      ${s.lastError ? `<div class="notice error mt-8">${ic('alert', 14)}<div><b>The email service reported a problem.</b><div class="small">${esc(s.lastError)}</div></div></div>` : ''}
      ${notice}
      <div class="row gap-8 wrap mt-12">
        ${s.configured && !s.demo ? `<button class="btn ${s.enabled ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="email-toggle">${ic(s.enabled ? 'x' : 'bell', 13)} ${s.enabled ? 'Turn off email reminders' : 'Turn on email reminders'}</button>` : ''}
        ${s.configured && !s.demo ? `<button class="btn btn-ghost btn-sm" data-act="email-test">${ic('send', 13)} Send a test email</button>` : ''}
        <button class="btn btn-ghost btn-sm" data-act="email-refresh">${ic('refresh', 13)} Refresh</button>
      </div>`;
  }

  async function loadEmailPanel() {
    const host = document.getElementById('emailPanel');
    if (!host) return;
    try {
      const res = await fetch('/api/email/status', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('status');
      const status = await res.json();
      const target = document.getElementById('emailPanel');
      if (target) target.innerHTML = emailPanelHtml(status);
    } catch (e) {
      host.innerHTML = '<div class="notice warn">Could not load the email reminder status. Check your connection and refresh.</div>';
    }
  }

  App.on('email-refresh', () => loadEmailPanel());
  App.on('email-toggle', async () => {
    const current = App.getUser();
    const on = !(current.settings.emailNotifications === true);
    S.updateSettings({ emailNotifications: on });
    try { await S.syncNow(); } catch (e) { /* the panel will show the problem */ }
    await loadEmailPanel();
    if (on) App.toast('Every unpaid bill, open deadline and renewal is now scheduled for email reminders.', 'success', 'Email reminders on');
    else App.toast('Scheduled reminder emails were cancelled.', 'info', 'Email reminders off');
  });
  App.on('email-test', async () => {
    try {
      const res = await fetch('/api/email/test', { method: 'POST', credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'The test email could not be sent.');
      App.toast(`Sent to ${data.to}. Check the inbox and the spam folder.`, 'success', 'Test email sent');
    } catch (err) {
      App.toast(err.message, 'error', 'Test email failed');
    }
    await loadEmailPanel();
  });

  document.addEventListener('app:render', function () {
    if (App.state.route === 'settings' && App.state.settingsTab === 'notifications') loadEmailPanel();
  });

  /* ============================================================
     misc shared change/input wiring
     ============================================================ */
  function boot() {
    Store.init().then(function () {
      App.start();
    }).catch(function (err) {
      const root = document.getElementById('app');
      if (!root) return;
      root.innerHTML = '<div style="min-height:100vh;display:grid;place-items:center;padding:24px"><div style="max-width:440px;text-align:center">'
        + '<h2 style="font-size:18px;margin-bottom:8px">Could not load your workspace</h2>'
        + '<p style="color:#94A3B8;font-size:13px;line-height:1.6;margin-bottom:16px">' + Utils.esc(err.message || 'The server did not respond.') + '</p>'
        + '<button class="btn btn-primary btn-sm" onclick="location.reload()">Try again</button>'
        + '</div></div>';
    });
  }
  boot();
})();
