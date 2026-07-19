// NHPC CMS — Contract Detail Page Controller

// ── Auth helpers (same pattern as login.js / app.js) ─────────
function getToken() {
  return localStorage.getItem('cms_token') || sessionStorage.getItem('cms_token');
}
function getUser() {
  const raw = localStorage.getItem('cms_user') || sessionStorage.getItem('cms_user');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function clearAuth() {
  ['cms_token', 'cms_user'].forEach(k => {
    localStorage.removeItem(k);
    sessionStorage.removeItem(k);
  });
}
async function apiFetch(url, opts = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(url, { ...opts, headers });
  if (res.status === 401) { clearAuth(); window.location.replace('login.html'); throw new Error('Session expired'); }
  return res;
}

// ── Utilities ────────────────────────────────────────────────
function formatDate(d) {
  if (!d) return '—';
  const p = d.split('T')[0].split('-');
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : d;
}
function formatCurrency(v) {
  if (v == null || isNaN(v)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(v);
}
function showToast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast-alert toast-${type}`;
  el.textContent = msg;
  document.body.appendChild(el);
  el.style.display = 'block';
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 4000);
}
function openModal(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.add('active'); m.querySelector('input,select,textarea')?.focus(); }
}
function closeModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.remove('active');
}
function showEmptyRow(tbody, cols, msg) {
  tbody.innerHTML = `<tr class="empty-state-row"><td colspan="${cols}">${msg}</td></tr>`;
}

// expose for inline onclick
window.openModal = openModal;
window.closeModal = closeModal;

// ── Page state ───────────────────────────────────────────────
let contractId = null;
let contractData = null;  // full response from /api/contracts/:id
let contractInvoices = [];
let contractPayments = [];

// ── Boot ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  if (!getToken()) { window.location.replace('login.html'); return; }

  // Sidebar user info
  const user = getUser();
  if (user) {
    const n = document.getElementById('sidebar-user-name');
    const r = document.getElementById('sidebar-user-role');
    if (n) n.textContent = user.full_name || user.username;
    if (r) r.textContent = user.role ? user.role.toUpperCase() : '';
  }

  // Logout
  document.getElementById('logout-btn')?.addEventListener('click', () => {
    clearAuth(); window.location.replace('login.html');
  });

  // System clock
  const tick = () => {
    const el = document.getElementById('system-time');
    if (el) el.textContent = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  };
  tick(); setInterval(tick, 1000);

  // Tab navigation
  document.querySelectorAll('.tab-hdr').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-hdr').forEach(h => h.classList.remove('active'));
      document.querySelectorAll('.tab-body').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.getAttribute('data-tab'))?.classList.add('active');
    });
  });

  // Modal: close on overlay click + Escape
  document.querySelectorAll('.modal-overlay').forEach(ov => {
    ov.addEventListener('click', e => { if (e.target === ov) closeModal(ov.id); });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape')
      document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m.id));
  });

  // Wire forms
  document.getElementById('edit-pbg-form')?.addEventListener('submit', handleUpdatePBG);
  document.getElementById('add-invoice-form')?.addEventListener('submit', handleAddInvoice);
  document.getElementById('add-payment-form')?.addEventListener('submit', handleRecordPayment);
  document.getElementById('upload-doc-form')?.addEventListener('submit', handleUploadDocument);

  // Drag-and-drop on the dropzone
  const dropzone = document.getElementById('doc-dropzone');
  if (dropzone) {
    dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      const file = e.dataTransfer.files[0];
      if (file) triggerDroppedUpload(file);
    });
  }

  // Read contract id from URL
  const params = new URLSearchParams(window.location.search);
  contractId = params.get('id');
  if (!contractId || isNaN(parseInt(contractId))) {
    showDetailError('No contract ID supplied in URL. Return to the contracts list and click Details.');
    return;
  }

  loadContractDetail();
});

// ── Load & render contract ───────────────────────────────────
async function loadContractDetail() {
  console.log('loadContractDetail starting');
  document.getElementById('detail-loading').style.display = 'block';
  document.getElementById('detail-body').style.display = 'none';
  document.getElementById('detail-error').style.display = 'none';

  try {
    console.log('fetching /api/contracts/' + contractId);
    const res = await apiFetch(`/api/contracts/${contractId}`);
    console.log('got response, ok:', res.ok);
    if (!res.ok) {
      const d = await res.json();
      throw new Error(d.error || 'Failed to load contract');
    }
    contractData = await res.json();
    console.log('got contract data:', contractData);
    console.log('calling renderDetail');
    renderDetail(contractData);
    console.log('renderDetail done');
    document.getElementById('detail-loading').style.display = 'none';
    document.getElementById('detail-body').style.display = 'block';
    console.log('showing detail body');
  } catch (err) {
    console.error('Error in loadContractDetail:', err);
    if (err.message !== 'Session expired') showDetailError(err.message);
  }
}

function showDetailError(msg) {
  document.getElementById('detail-loading').style.display = 'none';
  const errEl = document.getElementById('detail-error');
  errEl.textContent = msg;
  errEl.style.display = 'block';
}

function renderDetail(data) {
  console.log('renderDetail called');
  try {
    const c = data.contract;
    console.log('contract:', c);

    // Page title + header badge
    document.getElementById('page-contract-title').textContent = c.erp_subcontract_no;
    document.title = `NHPC-CMS — ${c.erp_subcontract_no}`;
    document.getElementById('header-subtitle').textContent = c.erp_subcontract_no;

    const isClosed     = c.is_closed_yn === 'Y';
    const isTerminated = c.terminated_yn === 'Y';
    const isInactive   = c.is_active_yn !== 'Y';

    let badgeHtml = '<span class="badge badge-active">Active</span>';
    if (isTerminated)     badgeHtml = '<span class="badge badge-danger">Terminated</span>';
    else if (isClosed)    badgeHtml = '<span class="badge badge-danger">Closed</span>';
    else if (isInactive)  badgeHtml = '<span class="badge badge-info">Inactive</span>';
    document.getElementById('page-contract-badge').innerHTML = badgeHtml;

    // Overview fields
    document.getElementById('detail-contract-subno').textContent = c.erp_subcontract_no;
    document.getElementById('detail-desc').textContent         = c.desc || '(No description)';
    document.getElementById('detail-vendor').textContent       = `${c.vendor_name} (${c.vendor_erp_id})`;
    document.getElementById('detail-loa-no').textContent       = c.loa_no;
    document.getElementById('detail-loa-date').textContent     = formatDate(c.loa_date);
    document.getElementById('detail-start-date').textContent   = formatDate(c.start_date);
    document.getElementById('detail-valid-upto').textContent   = formatDate(c.valid_upto);
    document.getElementById('detail-amount').textContent       = formatCurrency(c.contract_amount);
    document.getElementById('detail-cycle').textContent        = c.payment_cycle || 'Milestone basis';
    document.getElementById('detail-total-paid').textContent   = formatCurrency(c.total_paid);

    document.getElementById('detail-payment-status').innerHTML = (() => {
      const cls = c.payment_status === 'Fully Paid' ? 'badge-active' : (c.payment_status === 'Partially Paid' ? 'badge-pending' : 'badge-neutral');
      return `<span class="badge ${cls}">${c.payment_status}</span>`;
    })();

    document.getElementById('detail-termination-status').innerHTML = isTerminated
      ? '<span class="badge badge-danger">Terminated</span>'
      : '<span class="badge badge-active">In Force</span>';

    document.getElementById('detail-workflow-status').innerHTML = isClosed
      ? '<span class="badge badge-neutral">Closed</span>'
      : (isTerminated ? '<span class="badge badge-danger">Terminated</span>'
        : (isInactive  ? '<span class="badge badge-info">Inactive</span>'
                       : '<span class="badge badge-active">Execution</span>'));

    // ── Sub-sections ────────────────────────────────────────────
    // Disable add-buttons on closed/terminated contracts
    const canAct = !isClosed && !isTerminated;
    document.getElementById('btn-add-invoice').disabled   = !canAct;
    document.getElementById('btn-add-payment').disabled   = !canAct;
    // Upload: allow on closed for audit trail, block only terminated
    document.getElementById('btn-upload-doc').disabled = isTerminated;

    console.log('calling renderPBG');
    renderPBG(data.pbg);
    console.log('calling renderExtensions');
    renderExtensions(data.extensions);

    // Cache for payment modal
    contractInvoices = data.invoices;
    contractPayments = data.payments;

    console.log('calling renderInvoices');
    renderInvoices(data.invoices);
    console.log('calling renderPayments');
    renderPayments(data.payments);
    console.log('calling populatePaymentInvoiceDropdown');
    populatePaymentInvoiceDropdown(data.invoices, data.payments);

    // Load documents independently (not bundled in the main contract response)
    console.log('calling loadDocuments');
    loadDocuments();
  } catch (e) {
    console.error('Error in renderDetail:', e);
    alert('Error: ' + e.message);
  }
}

// ── PBG ──────────────────────────────────────────────────────
function renderPBG(pbg) {
  if (!pbg) return;
  const yn = v => v === 'Y' ? 'Yes' : 'No';
  document.getElementById('pbg-req').textContent          = yn(pbg.pbg_req);
  document.getElementById('pbg-sub-by').textContent       = pbg.pbg_sub_by || '—';
  document.getElementById('pbg-amount').textContent       = pbg.pbg_amount ? formatCurrency(pbg.pbg_amount) : '—';
  document.getElementById('pbg-no').textContent           = pbg.pbg_no || '—';
  document.getElementById('pbg-type').textContent         = pbg.pbg_type || '—';
  document.getElementById('pbg-sub-date').textContent     = formatDate(pbg.pbg_sub_date);
  document.getElementById('pbg-acc-date').textContent     = formatDate(pbg.pbg_acc_date);
  const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  setText('bg-validity-date', formatDate(pbg.bg_validity_date));
  setText('bg-extended', yn(pbg.bg_extended));
  setText('nda-required', yn(pbg.nda_required));
  setText('nda-submitted', yn(pbg.nda_submitted));
  setText('renewal-pending', yn(pbg.renewal_pending));
  document.getElementById('pbg-agree-req').textContent    = yn(pbg.agreement_req);
  document.getElementById('pbg-agree-date').textContent   = formatDate(pbg.agreement_date);
  document.getElementById('pbg-ip-req').textContent       = yn(pbg.integrity_pact_req);
  document.getElementById('pbg-ip-date').textContent      = formatDate(pbg.integrity_pact_date);
  document.getElementById('pbg-pact1-details').textContent= pbg.other_pack1_details || '—';
  document.getElementById('pbg-pact1-date').textContent   = formatDate(pbg.other_pact1_date);
  document.getElementById('pbg-pact2-details').textContent= pbg.other_pack2_details || '—';
  document.getElementById('pbg-pact2-date').textContent   = formatDate(pbg.other_pact2_date);

  // Pre-fill form
  const fv = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
  fv('pbg-form-req',        pbg.pbg_req || 'Y');
  fv('pbg-form-type',       pbg.pbg_type || '');
  fv('pbg-form-sub-by',     pbg.pbg_sub_by || '');
  fv('pbg-form-no',         pbg.pbg_no || '');
  fv('pbg-form-amount',     pbg.pbg_amount || '');
  fv('pbg-form-sub-date',   pbg.pbg_sub_date   ? pbg.pbg_sub_date.split('T')[0]   : '');
  fv('pbg-form-acc-date',   pbg.pbg_acc_date   ? pbg.pbg_acc_date.split('T')[0]   : '');
  fv('bg-form-validity-date', pbg.bg_validity_date ? pbg.bg_validity_date.split('T')[0] : '');
  fv('bg-form-extended',    pbg.bg_extended || 'N');
  fv('nda-form-required',   pbg.nda_required || 'N');
  fv('nda-form-submitted',  pbg.nda_submitted || 'N');
  fv('renewal-form-pending', pbg.renewal_pending || 'N');
  fv('pbg-form-agree-req',  pbg.agreement_req || 'Y');
  fv('pbg-form-agree-date', pbg.agreement_date ? pbg.agreement_date.split('T')[0] : '');
  fv('pbg-form-ip-req',     pbg.integrity_pact_req || 'Y');
  fv('pbg-form-ip-date',    pbg.integrity_pact_date ? pbg.integrity_pact_date.split('T')[0] : '');
  fv('pbg-form-pack1',      pbg.other_pack1_details || '');
  fv('pbg-form-pact1-date', pbg.other_pact1_date ? pbg.other_pact1_date.split('T')[0] : '');
  fv('pbg-form-pack2',      pbg.other_pack2_details || '');
  fv('pbg-form-pact2-date', pbg.other_pact2_date ? pbg.other_pact2_date.split('T')[0] : '');
}

function openEditPBGModal() {
  openModal('edit-pbg-modal');
  
  // If bg validity date isn't set yet, pre-fill it with contract's valid upto + 90 days
  const bgInput = document.getElementById('bg-form-validity-date');
  if (bgInput && !bgInput.value && contractData && contractData.contract && contractData.contract.valid_upto) {
    const validUpto = new Date(contractData.contract.valid_upto);
    validUpto.setDate(validUpto.getDate() + 90);
    // Format to YYYY-MM-DD
    const yyyy = validUpto.getFullYear();
    const mm = String(validUpto.getMonth() + 1).padStart(2, '0');
    const dd = String(validUpto.getDate()).padStart(2, '0');
    bgInput.value = `${yyyy}-${mm}-${dd}`;
  }
}

// ── Extensions ───────────────────────────────────────────────
function renderExtensions(exts) {
  const tbody = document.querySelector('#detail-extensions-table tbody');
  if (!tbody) return;
  if (!exts || exts.length === 0) { showEmptyRow(tbody, 3, 'No extension history recorded.'); return; }
  tbody.innerHTML = exts.map(e => `
    <tr>
      <td>${formatDate(e.ext_from_dt)}</td>
      <td>${formatDate(e.ext_to_date)}</td>
      <td class="amount-cell">${formatCurrency(e.ext_amount)}</td>
    </tr>`).join('');
}

// ── Invoices ─────────────────────────────────────────────────
function renderInvoices(invs) {
  const tbody = document.querySelector('#detail-invoices-table tbody');
  if (!tbody) return;
  if (!invs || invs.length === 0) { showEmptyRow(tbody, 7, 'No invoices submitted.'); return; }
  tbody.innerHTML = invs.map(inv => {
    const badge = inv.approval_status === 'Pending Validation'
      ? '<span class="badge badge-pending">Pending Audit</span>'
      : inv.approval_status === 'Approved'
        ? '<span class="badge badge-active">Approved</span>'
        : '<span class="badge badge-danger">Rejected</span>';
    return `<tr>
      <td><strong>${inv.invoice_no}</strong></td>
      <td>${formatDate(inv.invoice_date)}</td>
      <td>${formatDate(inv.received_date)}</td>
      <td class="amount-cell">${formatCurrency(inv.gross_amount)}</td>
      <td class="amount-cell">${formatCurrency(inv.tax_amount)}</td>
      <td class="amount-cell"><strong>${formatCurrency(inv.total_invoice_amount)}</strong></td>
      <td>${badge}</td>
    </tr>`;
  }).join('');
}

// ── Payments ─────────────────────────────────────────────────
function renderPayments(pays) {
  const tbody = document.querySelector('#detail-payments-table tbody');
  if (!tbody) return;
  if (!pays || pays.length === 0) { showEmptyRow(tbody, 8, 'No disbursements recorded.'); return; }
  tbody.innerHTML = pays.map(p => `
    <tr>
      <td><strong>${p.utr_no}</strong></td>
      <td>${p.invoice_no}</td>
      <td>${formatDate(p.process_date)}</td>
      <td class="amount-cell">${formatCurrency(p.amount_processed)}</td>
      <td class="amount-cell">${formatCurrency(p.ld_amt)}</td>
      <td class="amount-cell">${formatCurrency(p.other_ded_amt)}</td>
      <td class="amount-cell" style="font-weight:700;">${formatCurrency(p.net_pay)}</td>
      <td>${formatDate(p.payment_date)}</td>
    </tr>`).join('');
}

// ── Payment modal invoice dropdown ───────────────────────────
function populatePaymentInvoiceDropdown(invs, pays) {
  const sel = document.getElementById('payment-invoice-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">— Select Approved Invoice —</option>';
  const paidIds = new Set((pays || []).map(p => p.invoice_id));
  (invs || [])
    .filter(i => i.approval_status === 'Approved' && !paidIds.has(i.invoice_id))
    .forEach(i => {
      const o = document.createElement('option');
      o.value = i.invoice_id;
      o.textContent = `${i.invoice_no} — ${formatCurrency(i.total_invoice_amount)}`;
      sel.appendChild(o);
    });
}

function loadInvoiceInfo() {
  const id = parseInt(document.getElementById('payment-invoice-id').value);
  const panel = document.getElementById('pay-info-panel');
  if (!id) { panel.classList.add('hidden'); return; }
  const inv = contractInvoices.find(i => i.invoice_id === id);
  if (inv) {
    document.getElementById('pay-info-val').textContent   = formatCurrency(inv.total_invoice_amount);
    document.getElementById('pay-info-gross').textContent = formatCurrency(inv.gross_amount);
    document.getElementById('pay-info-tax').textContent   = formatCurrency(inv.tax_amount);
    document.getElementById('payment-amount-processed').value = inv.gross_amount;
    calcNetPay();
    panel.classList.remove('hidden');
  }
}

function calcInvTotal() {
  const g = parseFloat(document.getElementById('invoice-gross-amount')?.value) || 0;
  const t = parseFloat(document.getElementById('invoice-tax-amount')?.value) || 0;
  const el = document.getElementById('inv-calc-total');
  if (el) el.textContent = (g + t).toFixed(2);
}

function calcNetPay() {
  const base  = parseFloat(document.getElementById('payment-amount-processed')?.value) || 0;
  const ld    = parseFloat(document.getElementById('payment-ld-amt')?.value) || 0;
  const other = parseFloat(document.getElementById('payment-other-ded-amt')?.value) || 0;
  const tds   = parseFloat(document.getElementById('payment-tds-amt')?.value) || 0;
  const it    = parseFloat(document.getElementById('payment-income-tax-amt')?.value) || 0;
  const el = document.getElementById('pay-calc-net');
  if (el) el.textContent = (base - ld - other - tds - it).toFixed(2);
}

// Expose helper functions to window for inline onclick
window.calcInvTotal = calcInvTotal;
window.calcNetPay = calcNetPay;
window.loadInvoiceInfo = loadInvoiceInfo;

// Helpers to open modals and disable if contract locked
function openDetailInvoiceModal() {
  if (document.getElementById('btn-add-invoice')?.disabled) return;
  openModal('add-invoice-modal');
}
function openDetailPaymentModal() {
  if (document.getElementById('btn-add-payment')?.disabled) return;
  openModal('add-payment-modal');
}
window.openDetailInvoiceModal  = openDetailInvoiceModal;
window.openDetailPaymentModal  = openDetailPaymentModal;
window.openEditPBGModal        = openEditPBGModal;
window.onDocFileSelected       = onDocFileSelected;
window.deleteDocument          = deleteDocument;
window.openDocumentUpload      = openDocumentUpload;

// ── Form handlers ────────────────────────────────────────────
async function handleUpdatePBG(e) {
  e.preventDefault();
  const g = id => document.getElementById(id)?.value;
  try {
    const res = await apiFetch(`/api/contracts/${contractId}/pbg`, {
      method: 'POST',
      body: JSON.stringify({
        pbg_req:             g('pbg-form-req'),
        pbg_sub_by:          g('pbg-form-sub-by'),
        pbg_amount:          parseFloat(g('pbg-form-amount')) || null,
        pbg_no:              g('pbg-form-no'),
        pbg_type:            g('pbg-form-type'),
        pbg_sub_date:        g('pbg-form-sub-date'),
        pbg_acc_date:        g('pbg-form-acc-date'),
        bg_validity_date:    g('bg-form-validity-date'),
        bg_extended:         g('bg-form-extended'),
        nda_required:          g('nda-form-required'),
        nda_submitted:         g('nda-form-submitted'),
        renewal_pending:       g('renewal-form-pending'),
        agreement_req:       g('pbg-form-agree-req'),
        agreement_date:      g('pbg-form-agree-date'),
        integrity_pact_req:  g('pbg-form-ip-req'),
        integrity_pact_date: g('pbg-form-ip-date'),
        other_pack1_details: g('pbg-form-pack1'),
        other_pact1_date:    g('pbg-form-pact1-date'),
        other_pack2_details: g('pbg-form-pack2'),
        other_pact2_date:    g('pbg-form-pact2-date'),
      })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Failed to update PBG');
    showToast('PBG details updated successfully.');
    closeModal('edit-pbg-modal');
    loadContractDetail();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

async function handleAddInvoice(e) {
  e.preventDefault();
  try {
    const res = await apiFetch('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        contract_id:   contractId,
        invoice_no:    document.getElementById('invoice-no').value.trim(),
        invoice_date:  document.getElementById('invoice-date').value,
        received_date: document.getElementById('invoice-received-date').value,
        gross_amount:  parseFloat(document.getElementById('invoice-gross-amount').value),
        tax_amount:    parseFloat(document.getElementById('invoice-tax-amount').value) || 0,
      })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Failed to submit invoice');
    showToast('Invoice submitted for audit.');
    closeModal('add-invoice-modal');
    document.getElementById('add-invoice-form').reset();
    document.getElementById('inv-calc-total').textContent = '0.00';
    loadContractDetail();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

async function handleRecordPayment(e) {
  e.preventDefault();
  try {
    const res = await apiFetch('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        invoice_id:             document.getElementById('payment-invoice-id').value,
        process_date:           document.getElementById('payment-process-date').value,
        amount_processed:       parseFloat(document.getElementById('payment-amount-processed').value),
        ld_amt:                 parseFloat(document.getElementById('payment-ld-amt').value) || 0,
        other_deduction_detail: document.getElementById('payment-other-ded-detail').value.trim(),
        other_ded_amt:          parseFloat(document.getElementById('payment-other-ded-amt').value) || 0,
        tds_amt:                parseFloat(document.getElementById('payment-tds-amt').value) || 0,
        income_tax_amt:         parseFloat(document.getElementById('payment-income-tax-amt').value) || 0,
        utr_no:                 document.getElementById('payment-utr-no').value.trim(),
        payment_date:           document.getElementById('payment-date').value,
      })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Failed to record payment');
    showToast('Payment recorded successfully.');
    closeModal('add-payment-modal');
    document.getElementById('add-payment-form').reset();
    document.getElementById('pay-calc-net').textContent = '0.00';
    document.getElementById('pay-info-panel').classList.add('hidden');
    loadContractDetail();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Close Contract (moved to main page — stub kept for safety) ──
async function handleCloseContract() { /* handled in app.js via main page */ }

// ── Reactivate Contract (moved to main page — stub kept for safety) ──
async function handleReactivateContract() { /* handled in app.js via main page */ }

// ── Documents — Load & Render ────────────────────────────────
async function loadDocuments() {
  try {
    const res = await apiFetch(`/api/contracts/${contractId}/documents`);
    if (!res.ok) return; // silent — documents tab may not be visible
    const docs = await res.json();
    renderDocuments(docs);
  } catch (err) {
    if (err.message !== 'Session expired') console.warn('Could not load documents:', err.message);
  }
}

function formatFileSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024)       return `${bytes} B`;
  if (bytes < 1048576)    return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

function docTypeIcon(mime) {
  if (!mime) return '📄';
  if (mime === 'application/pdf')               return '📕';
  if (mime.includes('word'))                    return '📘';
  if (mime.includes('excel') || mime.includes('spreadsheet')) return '📗';
  if (mime.startsWith('image/'))               return '🖼';
  if (mime === 'text/plain')                   return '📝';
  return '📄';
}

function renderDocuments(docs) {
  const tbody   = document.getElementById('doc-list-tbody');
  const listWrap = document.getElementById('doc-list-wrap');
  const dropzone = document.getElementById('doc-dropzone');
  if (!tbody) return;

  renderRequiredDocuments(docs || []);

  if (!docs || docs.length === 0) {
    listWrap.style.display = 'none';
    dropzone.style.display = 'block';
    return;
  }

  // Show table, hide full-page dropzone (keep drag-drop wired at JS level)
  dropzone.style.display = 'none';
  listWrap.style.display = 'block';

  tbody.innerHTML = docs.map(d => `
    <tr>
      <td>
        <span class="doc-icon">${docTypeIcon(d.mime_type)}</span>
        <a href="/api/documents/${d.doc_id}/download?token=${getToken()}"
           class="doc-name-link" target="_blank" title="Download ${escHtml(d.doc_name)}">
          ${escHtml(d.doc_name)}
        </a>
      </td>
      <td><span class="badge badge-neutral">${escHtml(d.doc_type || 'Other')}</span></td>
      <td class="doc-size">${formatFileSize(d.file_size)}</td>
      <td>${escHtml(d.uploaded_by || '—')}</td>
      <td>${formatDate(d.uploaded_at)}</td>
      <td>
        <button class="btn btn-sm btn-danger" onclick="deleteDocument(${d.doc_id}, '${escHtml(d.doc_name).replace(/'/g, "\\'")}')">
          Delete
        </button>
      </td>
    </tr>`).join('');
}

function requiredDocumentDefinitions() {
  const pbg = contractData?.pbg || {};
  return [
    { type: 'LOA', label: 'Letter of Award', required: true, description: 'Award / LOA issued for this contract' },
    { type: 'PBG', label: 'PBG / Bank Guarantee', required: pbg.pbg_req === 'Y', description: 'Performance security issued by the bank' },
    { type: 'Agreement', label: 'Contract Agreement', required: pbg.agreement_req === 'Y', description: 'Signed agreement or contract document' },
    { type: 'Integrity Pact', label: 'Integrity Pact', required: pbg.integrity_pact_req === 'Y', description: 'Signed integrity pact, where applicable' },
    { type: 'NDA', label: 'NDA', required: pbg.nda_required === 'Y', description: 'Non-disclosure agreement, where applicable' },
  ];
}

function renderRequiredDocuments(docs) {
  const list = document.getElementById('required-documents-list');
  const count = document.getElementById('required-documents-count');
  if (!list) return;
  const definitions = requiredDocumentDefinitions();
  const required = definitions.filter(item => item.required);
  const isLocked = Boolean(document.getElementById('btn-upload-doc')?.disabled);
  const uploadedCount = required.filter(item => docs.some(doc => doc.doc_type === item.type)).length;
  if (count) count.textContent = `${uploadedCount} of ${required.length} required files on file`;

  list.innerHTML = definitions.map(item => {
    const matching = docs.filter(doc => doc.doc_type === item.type);
    const uploaded = matching.length > 0;
    const state = !item.required ? 'na' : uploaded ? 'complete' : 'missing';
    const stateLabel = !item.required ? 'Not required' : uploaded ? 'On file' : 'Upload required';
    const buttonLabel = uploaded ? 'Add another' : 'Upload file';
    const fileHint = uploaded ? `${matching.length} file${matching.length > 1 ? 's' : ''} uploaded` : item.description;
    return `<article class="required-document-card required-document-${state}">
      <span class="required-document-check" aria-label="${stateLabel}">${state === 'complete' ? '✓' : state === 'na' ? '–' : ''}</span>
      <div class="required-document-copy"><strong>${item.label}</strong><span>${fileHint}</span></div>
      <span class="required-document-status">${stateLabel}</span>
      <button class="btn btn-sm required-document-upload" type="button" onclick="openDocumentUpload('${item.type}')" ${isLocked ? 'disabled' : ''}>${buttonLabel}</button>
    </article>`;
  }).join('');
}

function openDocumentUpload(docType) {
  if (document.getElementById('btn-upload-doc')?.disabled) return;
  const select = document.getElementById('doc-type-select');
  if (select) select.value = docType;
  openModal('upload-doc-modal');
}

function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Documents — Upload ───────────────────────────────────────

// Called when user picks a file via the file-input inside the modal
function onDocFileSelected(input) {
  const label = document.getElementById('file-pick-label');
  const area  = document.getElementById('file-pick-area');
  if (input.files && input.files[0]) {
    label.textContent = input.files[0].name;
    area.classList.add('file-picked');
  } else {
    label.textContent = 'Click to choose a file…';
    area.classList.remove('file-picked');
  }
  document.getElementById('err-doc-file').textContent = '';
}

// Drag-and-drop bypasses the modal — uploads immediately
async function triggerDroppedUpload(file) {
  const docType = 'Other'; // default for drag-drop
  await uploadFile(file, docType);
}

async function handleUploadDocument(e) {
  e.preventDefault();
  const fileInput = document.getElementById('doc-file-input');
  const errEl     = document.getElementById('err-doc-file');
  const docType   = document.getElementById('doc-type-select').value;

  if (!fileInput.files || !fileInput.files[0]) {
    errEl.textContent = 'Please choose a file to upload.';
    return;
  }

  const file = fileInput.files[0];
  closeModal('upload-doc-modal');

  // Reset modal for next use
  document.getElementById('upload-doc-form').reset();
  document.getElementById('file-pick-label').textContent = 'Click to choose a file…';
  document.getElementById('file-pick-area').classList.remove('file-picked');

  await uploadFile(file, docType);
}

async function uploadFile(file, docType) {
  const MAX_MB = 20;
  if (file.size > MAX_MB * 1024 * 1024) {
    showToast(`File is too large. Maximum allowed size is ${MAX_MB} MB.`, 'danger');
    return;
  }

  const progressWrap = document.getElementById('doc-upload-progress');
  const progressBar  = document.getElementById('doc-progress-bar');
  const progressPct  = document.getElementById('doc-progress-pct');
  const progressName = document.getElementById('doc-progress-filename');

  // Show progress
  progressName.textContent = file.name;
  progressBar.style.width  = '0%';
  progressPct.textContent  = '0%';
  progressWrap.style.display = 'block';

  const formData = new FormData();
  formData.append('document', file);
  formData.append('doc_type', docType);

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener('progress', e => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        progressBar.style.width = `${pct}%`;
        progressPct.textContent = `${pct}%`;
      }
    });

    xhr.addEventListener('load', () => {
      progressWrap.style.display = 'none';
      if (xhr.status === 201) {
        showToast(`"${file.name}" uploaded successfully.`);
        loadDocuments();
      } else {
        let msg = 'Upload failed.';
        try { msg = JSON.parse(xhr.responseText).error || msg; } catch {}
        showToast(msg, 'danger');
      }
      resolve();
    });

    xhr.addEventListener('error', () => {
      progressWrap.style.display = 'none';
      showToast('Upload failed — network error.', 'danger');
      resolve();
    });

    xhr.open('POST', `/api/contracts/${contractId}/documents`);
    xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);
    xhr.send(formData);
  });
}

// ── Documents — Delete ───────────────────────────────────────
async function deleteDocument(docId, docName) {
  if (!confirm(`Delete "${docName}"? This cannot be undone.`)) return;
  try {
    const res = await apiFetch(`/api/documents/${docId}`, { method: 'DELETE' });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Failed to delete document.');
    showToast(`"${docName}" deleted.`);
    loadDocuments();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}
