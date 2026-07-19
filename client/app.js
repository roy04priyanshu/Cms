// NHPC Contract Management System (CMS) — Frontend Controller

// ── Auth helpers ─────────────────────────────────────────────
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

// Attach Authorization header to every API request
async function apiFetch(url, options = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    clearAuth();
    window.location.replace('login.html');
    throw new Error('Session expired');
  }
  return res;
}

// ── State ────────────────────────────────────────────────────
let vendorsList = [];
let contractsList = [];
let invoicesList = [];
let paymentsList = [];
let dashboardContractFilter = 'all';
const API_BASE = '';

// ── Boot ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Guard: redirect to login if no token
  if (!getToken()) {
    window.location.replace('login.html');
    return;
  }

  // Populate top-nav user info
  const user = getUser();
  if (user) {
    const nameEl = document.getElementById('topnav-user-name');
    if (nameEl) nameEl.textContent = user.full_name || user.username;
  }

  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      clearAuth();
      window.location.replace('login.html');
    });
  }

  updateSystemTime();
  setInterval(updateSystemTime, 1000);

  // Navigation — top nav buttons use class tnav-btn
  document.querySelectorAll('.tnav-btn').forEach(btn => {
    btn.addEventListener('click', e => showSection(e.currentTarget.getAttribute('data-target')));
  });

  document.querySelectorAll('.contract-filter-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      dashboardContractFilter = btn.dataset.contractFilter;
      renderContractOverview();
    });
  });

  // Modal: close on overlay click and Escape key
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m.id));
    }
  });

  // Close split-button dropdowns when clicking outside them
  document.addEventListener('click', e => {
    if (!e.target.closest('.split-btn-wrap')) closeAllDropdowns();
  });

  // Open Add Contract modal
  const addContractBtn = document.getElementById('btn-open-add-contract');
  if (addContractBtn) addContractBtn.addEventListener('click', () => openModal('add-contract-modal'));

  // Form handlers
  const formHandlers = [
    ['add-vendor-form',          handleAddVendor],
    ['add-contract-form',        handleAddContract],
    ['add-invoice-form',         handleAddInvoice],
    ['add-payment-form',         handleRecordPayment],
    ['extend-contract-form',     handleExtendContract],
    ['terminate-contract-form',  handleTerminateContract],
    ['close-contract-form',      handleCloseContract],
    ['reactivate-contract-form', handleReactivateContract],
  ];
  formHandlers.forEach(([id, fn]) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('submit', fn);
  });

  // Load data
  if (document.getElementById('contracts-tbody')) {
    loadVendors();
    loadContracts();
    loadInvoices();
    loadPayments();
  }
});

// ── UI Helpers ───────────────────────────────────────────────
function updateSystemTime() {
  const el = document.getElementById('system-time');
  if (el) el.textContent = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

function showSection(sectionId) {
  document.querySelectorAll('.cms-section').forEach(s => s.classList.remove('active'));
  const sec = document.getElementById(sectionId);
  if (sec) sec.classList.add('active');
  document.querySelectorAll('.tnav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-target') === sectionId);
  });
}

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) { modal.classList.add('active'); modal.querySelector('input,select,textarea')?.focus(); }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('active');
}

function showToast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast-alert toast-${type}`;
  el.textContent = message;
  document.body.appendChild(el);
  el.style.display = 'block';
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 4000);
}

function formatCurrency(val) {
  if (val === null || val === undefined || isNaN(val)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(val);
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const parts = dateStr.split('T')[0].split('-');
  return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : dateStr;
}

function formatDateForInput(dateStr) {
  if (!dateStr) return '';
  return dateStr.split('T')[0];
}

// Show skeleton loading rows
// tableOrTbodyId: can be the id of a <tbody> directly, or a <table> id —
// in either case we always find/create the <tbody> inside it.
function showSkeletonRows(tableOrTbodyId, cols) {
  let el = document.getElementById(tableOrTbodyId);
  if (!el) return;
  // If it's a table, get its tbody (create one if missing)
  if (el.tagName === 'TABLE') {
    if (!el.tBodies.length) {
      const tb = document.createElement('tbody');
      el.appendChild(tb);
    }
    el = el.tBodies[0];
  }
  el.innerHTML = Array.from({ length: 4 }, () =>
    `<tr class="skeleton-row">${Array.from({ length: cols }, () =>
      `<td><span class="skeleton skeleton-cell" style="width:${60 + Math.random() * 30 | 0}%">&nbsp;</span></td>`
    ).join('')}</tr>`
  ).join('');
}

// Show empty state
function showEmptyState(tbodyEl, cols, message = 'No records found.') {
  tbodyEl.innerHTML = `<tr class="empty-state-row"><td colspan="${cols}">${message}</td></tr>`;
}

// Expose globals for inline onclick in HTML
window.openModal = openModal;
window.closeModal = closeModal;
window.showSection = showSection;
window.calculateInvoiceTotal = calculateInvoiceTotal;
window.calculateNetPayment = calculateNetPayment;
window.loadInvoiceDetailsForPayment = loadInvoiceDetailsForPayment;
window.updateInvoiceStatus = updateInvoiceStatus;

// ── Dashboard ────────────────────────────────────────────────
async function loadDashboardStats() {
  try {
    const res = await apiFetch(`${API_BASE}/api/dashboard-stats`);
    if (!res.ok) throw new Error();
    const stats = await res.json();
    document.getElementById('stat-active-contracts').textContent = stats.activeContracts;
    document.getElementById('stat-total-paid').textContent = formatCurrency(stats.totalAmountPaid);
    document.getElementById('stat-pending-invoices').textContent = stats.pendingInvoices;
  } catch (err) {
    if (err.message !== 'Session expired') console.error('Dashboard stats error', err);
  }
}

// ── Contract overview dashboard ─────────────────────────────
function isClosedContract(c) {
  return c.is_closed_yn === 'Y' || c.terminated_yn === 'Y';
}

function isRunningContract(c) {
  return c.is_active_yn === 'Y' && !isClosedContract(c);
}

function isContractAttentionRequired(c) {
  if (isClosedContract(c) || !c.valid_upto) return false;
  const due = new Date(`${formatDateForInput(c.valid_upto)}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((due - today) / 86400000);
  return days <= 30;
}

function overviewStatus(c) {
  if (c.terminated_yn === 'Y') return { label: 'Terminated', cls: 'overview-tag-danger' };
  if (c.is_closed_yn === 'Y') return { label: 'Closed', cls: 'overview-tag-closed' };
  if (c.is_active_yn === 'Y') return { label: 'Running', cls: 'overview-tag-running' };
  return { label: 'Awaiting activation', cls: 'overview-tag-neutral' };
}

function renderContractOverview() {
  const all = contractsList || [];
  const running = all.filter(isRunningContract);
  const closed = all.filter(isClosedContract);
  const totalValue = all.reduce((sum, c) => sum + Number(c.contract_amount || 0), 0);
  const totalPaid = all.reduce((sum, c) => sum + Number(c.total_paid || 0), 0);
  const outstanding = Math.max(totalValue - totalPaid, 0);
  const percentage = totalValue > 0 ? Math.min(Math.round((totalPaid / totalValue) * 100), 100) : 0;
  const attention = all.filter(isContractAttentionRequired);

  const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  set('overview-total-contracts', all.length);
  set('overview-total-caption', `${running.length} currently in execution`);
  set('overview-running-contracts', running.length);
  set('overview-closed-contracts', closed.length);
  set('overview-attention-contracts', attention.length);
  set('overview-contract-value', formatCurrency(totalValue));
  set('overview-paid-value', formatCurrency(totalPaid));
  set('overview-outstanding-value', formatCurrency(outstanding));
  set('overview-payment-percent', `${percentage}%`);
  set('overview-payment-copy', `${formatCurrency(totalPaid)} paid against the current contract portfolio.`);
  ['all', 'running', 'closed'].forEach(key => set(`filter-count-${key}`, key === 'all' ? all.length : key === 'running' ? running.length : closed.length));

  const ring = document.getElementById('overview-payment-ring');
  if (ring) ring.style.setProperty('--payment-progress', `${percentage * 3.6}deg`);
  const bar = document.getElementById('overview-payment-bar');
  if (bar) bar.style.width = `${percentage}%`;

  const statuses = [
    { label: 'Running', count: running.length, cls: 'status-bar-running' },
    { label: 'Closed', count: all.filter(c => c.is_closed_yn === 'Y').length, cls: 'status-bar-closed' },
    { label: 'Terminated', count: all.filter(c => c.terminated_yn === 'Y').length, cls: 'status-bar-terminated' },
    { label: 'Awaiting activation', count: all.filter(c => !isClosedContract(c) && c.is_active_yn !== 'Y').length, cls: 'status-bar-inactive' },
  ];
  const bars = document.getElementById('overview-status-bars');
  if (bars) bars.innerHTML = statuses.map(s => {
    const width = all.length ? Math.round((s.count / all.length) * 100) : 0;
    return `<div class="status-bar-row"><div><span>${s.label}</span><strong>${s.count}</strong></div><div class="status-bar-track"><span class="${s.cls}" style="width:${width}%"></span></div></div>`;
  }).join('');

  document.querySelectorAll('.contract-filter-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.contractFilter === dashboardContractFilter));
  const visible = dashboardContractFilter === 'running' ? running : dashboardContractFilter === 'closed' ? closed : all;
  const list = document.getElementById('overview-contract-list');
  if (!list) return;
  if (!visible.length) {
    list.innerHTML = '<div class="overview-empty">No contracts match this view.</div>';
    return;
  }
  list.innerHTML = visible.map(c => {
    const status = overviewStatus(c);
    const value = Number(c.contract_amount || 0);
    const paid = Number(c.total_paid || 0);
    const progress = value > 0 ? Math.min(Math.round((paid / value) * 100), 100) : 0;
    const attentionTag = isContractAttentionRequired(c) ? '<span class="overview-attention-dot" title="Expired or ending within 30 days">Attention</span>' : '';
    const extensionAmount = Number(c.total_extension_amount || 0);
    const extensionInfo = c.extended_yn === 'Y'
      ? `<span class="overview-extension-info">Extended to ${formatDate(c.latest_extension_to || c.valid_upto)}${extensionAmount > 0 ? ` · +${formatCurrency(extensionAmount)}` : ' · time only'}</span>`
      : '';
    return `<a class="overview-contract-row" href="contract-detail.html?id=${c.id}">
      <div class="overview-contract-name"><strong>${c.erp_subcontract_no}</strong><span>${c.vendor_name || 'Vendor not available'}</span>${extensionInfo}</div>
      <div class="overview-contract-date"><span>Valid up to</span><strong>${formatDate(c.valid_upto)}</strong></div>
      <div class="overview-contract-progress"><div><span>Payment progress</span><strong>${progress}%</strong></div><div class="mini-progress-track"><span style="width:${progress}%"></span></div></div>
      <div class="overview-contract-value"><span>${formatCurrency(value)}</span><small>${formatCurrency(paid)} paid</small></div>
      <div class="overview-contract-state"><span class="overview-status-tag ${status.cls}">${status.label}</span>${attentionTag}</div>
      <span class="overview-row-arrow">→</span>
    </a>`;
  }).join('');
}

// ── Vendors ──────────────────────────────────────────────────
async function loadVendors() {
  const table = document.getElementById('vendors-table');
  if (!table) return;
  showSkeletonRows('vendors-table', 6);
  const tbody = table.tBodies[0];
  try {
    const res = await apiFetch(`${API_BASE}/api/vendors`);
    if (!res.ok) throw new Error();
    vendorsList = await res.json();
    tbody.innerHTML = '';
    if (vendorsList.length === 0) { showEmptyState(tbody, 6, 'No vendors registered yet.'); return; }
    vendorsList.forEach(v => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${v.erp_ven_id}</strong></td>
        <td>${v.vendor_name}</td>
        <td>${v.email || '-'}</td>
        <td>${v.contact_person_name || '-'}</td>
        <td>${v.contact_no || '-'}</td>
        <td><span class="badge ${v.status === 'Active' ? 'badge-active' : 'badge-danger'}">${v.status}</span></td>
      `;
      tbody.appendChild(tr);
    });
    populateVendorDropdowns();
  } catch (err) {
    if (err.message !== 'Session expired') showEmptyState(tbody, 6, 'Failed to load vendors.');
  }
}

function populateVendorDropdowns() {
  const sel = document.getElementById('contract-vendor-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">— Select Vendor —</option>';
  vendorsList.filter(v => v.status === 'Active').forEach(v => {
    const o = document.createElement('option');
    o.value = v.vendor_id;
    o.textContent = `${v.vendor_name} (${v.erp_ven_id})`;
    sel.appendChild(o);
  });
}

async function handleAddVendor(e) {
  e.preventDefault();
  try {
    const res = await apiFetch(`${API_BASE}/api/vendors`, {
      method: 'POST',
      body: JSON.stringify({
        erp_ven_id:            document.getElementById('vendor-erp-id').value.trim(),
        vendor_name:           document.getElementById('vendor-name').value.trim(),
        email:                 document.getElementById('vendor-email').value.trim(),
        status:                document.getElementById('vendor-status').value,
        contact_person_name:   document.getElementById('vendor-contact-person').value.trim(),
        contact_no:            document.getElementById('vendor-contact-no').value.trim(),
        contact2_person_name:  document.getElementById('vendor-contact2-person').value.trim(),
        contact2_no:           document.getElementById('vendor-contact2-no').value.trim(),
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add vendor');
    showToast('Vendor profile added successfully.');
    closeModal('add-vendor-modal');
    document.getElementById('add-vendor-form').reset();
    loadVendors();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Contracts ────────────────────────────────────────────────

// State icon: single letter pill at start of row
// E = Extended, A = Active, N.A = Not Active, C = Closed, T = Terminated
function contractStateIcon(c) {
  if (c.terminated_yn === 'Y') return { letter: 'T', cls: 'state-t', title: 'Terminated' };
  if (c.is_closed_yn  === 'Y') return { letter: 'C', cls: 'state-c', title: 'Closed' };
  if (c.extended_yn   === 'Y') return { letter: 'E', cls: 'state-e', title: `Extended (${c.total_ext_no}x)` };
  if (c.is_active_yn  === 'Y') return { letter: 'A', cls: 'state-a', title: 'Active' };
  return                              { letter: 'N.A', cls: 'state-n', title: 'Not Active' };
}

function contractStatusBadge(c) {
  if (c.terminated_yn === 'Y') return '<span class="badge badge-danger">Terminated</span>';
  if (c.is_closed_yn  === 'Y') return '<span class="badge badge-danger">Closed</span>';
  if (c.is_active_yn  !== 'Y') return '<span class="badge badge-info">Inactive</span>';
  return '<span class="badge badge-active">Active</span>';
}

function canActivateContract(c) {
  return c.is_active_yn !== 'Y' && c.is_closed_yn !== 'Y' && c.terminated_yn !== 'Y';
}

// Document checks are read-only indicators. The contract detail page is the
// controlled place to upload, replace, or download the actual evidence.
function documentCheckItem(label, required, available) {
  if (!required) return `<span class="document-check document-check-na" title="${label} is not required">${label}: N/A</span>`;
  const state = Number(available) === 1;
  return `<span class="document-check ${state ? 'document-check-ok' : 'document-check-missing'}" title="${label}: ${state ? 'document on file' : 'document missing'}"><span aria-hidden="true">${state ? '☑' : '☐'}</span>${label}</span>`;
}

function contractDocumentChecklist(c) {
  return `<div class="document-checklist">
    ${documentCheckItem('LOA', true, c.has_loa_document)}
    ${documentCheckItem('PBG / BG', c.pbg_req === 'Y', c.has_pbg_document)}
    ${documentCheckItem('Agreement', c.agreement_req === 'Y', c.has_agreement_document)}
    ${documentCheckItem('Integrity Pact', c.integrity_pact_req === 'Y', c.has_integrity_pact_document)}
    ${documentCheckItem('NDA', c.nda_required === 'Y', c.has_nda_document)}
  </div>`;
}

// Build the split-button dropdown for each contract row
// Primary button = most logical next action; chevron opens more options
function buildActionsCell(c) {
  const id = c.id;
  const isClosed     = c.is_closed_yn  === 'Y';
  const isTerminated = c.terminated_yn === 'Y';
  const isActive     = c.is_active_yn  === 'Y';
  const canActivate  = canActivateContract(c);

  if (isTerminated) {
    // No further actions possible
    return '<span class="no-actions">—</span>';
  }

  // If not active, not closed, not terminated: only show Activate button
  if (canActivate && !isActive && !isClosed) {
    return `<button class="btn btn-sm btn-primary" onclick="activateContract(${id})">Activate</button>`;
  }

  // Determine which items go in the dropdown
  const items = [];
  if (isActive) {
    items.push(`<button class="dd-item"                  onclick="openCloseModal(${id})"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>Close</button>`);
    items.push(`<button class="dd-item"                  onclick="openExtendModal(${id})"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg>Extend</button>`);
    items.push(`<button class="dd-item dd-item--danger"  onclick="openTerminateModal(${id})"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>Terminate</button>`);
  }
  if (isClosed) {
    items.push(`<button class="dd-item dd-item--success" onclick="openReactivateModal(${id})"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>Reactivate</button>`);
    items.push(`<button class="dd-item dd-item--danger"  onclick="openTerminateModal(${id})"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>Terminate</button>`);
  }

  if (items.length === 0) return '<span class="no-actions">—</span>';

  // Primary label shown on the main button (first logical action)
  const primaryLabel = isClosed ? 'Reactivate' : 'Close';
  const primaryOnclick = isClosed
    ? `openReactivateModal(${id})`
    : `openCloseModal(${id})`;

  // Remove the primary from the dropdown so it's not duplicated
  const ddItems = items.filter(i => !i.includes(`>${primaryLabel}<`));

  return `
    <div class="split-btn-wrap">
      <button class="split-btn-main btn btn-sm"
              onclick="${primaryOnclick}">${primaryLabel}</button>
      <button class="split-btn-chevron btn btn-sm"
              onclick="toggleDropdown(this)" aria-label="More actions" aria-expanded="false">
        <span class="chevron-icon">▾</span>
      </button>
      <div class="split-btn-dropdown">
        ${ddItems.join('')}
      </div>
    </div>`;
}

async function loadContracts() {
  const tbody = document.getElementById('contracts-tbody');
  if (!tbody) return;
  showSkeletonRows('contracts-tbody', 12);
  try {
    const res = await apiFetch(`${API_BASE}/api/contracts`);
    if (!res.ok) throw new Error();
    contractsList = await res.json();
    tbody.innerHTML = '';
    if (contractsList.length === 0) {
      showEmptyState(tbody, 12, 'No contracts found.');
      populateContractDropdowns();
      renderContractOverview();
      return;
    }
    contractsList.forEach(c => {
      const state   = contractStateIcon(c);
      const badge   = contractStatusBadge(c);
      const balance = parseFloat(c.contract_amount || 0) - parseFloat(c.total_paid || 0);

      // To Date: show extended indicator if contract has been extended
      const toDateStr = formatDate(c.valid_upto);
      const toDateCell = c.extended_yn === 'Y'
        ? `<span class="date-extended" title="Extended date">${toDateStr}</span>`
        : toDateStr;

      const actionsCell = buildActionsCell(c);
      const documentsCell = contractDocumentChecklist(c);
      const detailsBtn  = `<a href="contract-detail.html?id=${c.id}" class="btn btn-sm btn-primary">Details</a>`;
      const balanceCls = balance < 0 ? 'amount-cell amount-negative'
                       : balance === 0 ? 'amount-cell amount-zero'
                       : 'amount-cell';

      const tr = document.createElement('tr');
      tr.dataset.contractId = c.id;
      tr.innerHTML = `
        <td class="col-state">
          <span class="state-icon ${state.cls}" title="${state.title}">${state.letter}</span>
        </td>
        <td><a href="contract-detail.html?id=${c.id}" class="relation-link"><strong>${c.erp_subcontract_no}</strong></a></td>
        <td class="loa-no-cell">${c.loa_no}</td>
        <td class="date-cell">${formatDate(c.start_date)}</td>
        <td class="date-cell">${toDateCell}</td>
        <td>${badge}</td>
        <td class="amount-cell">${formatCurrency(c.contract_amount)}</td>
        <td class="amount-cell amount-paid">${formatCurrency(c.total_paid)}</td>
        <td class="${balanceCls}">${formatCurrency(balance)}</td>
        <td class="col-documents">${documentsCell}</td>
        <td class="col-details">${detailsBtn}</td>
        <td class="col-actions">${actionsCell}</td>
      `;
      tbody.appendChild(tr);
    });
    populateContractDropdowns();
    renderContractOverview();
  } catch (err) {
    if (err.message !== 'Session expired') {
      showEmptyState(tbody, 12, 'Failed to load contracts.');
      renderContractOverview();
    }
  }
}

// ── Split-button dropdown helpers ────────────────────────────
function toggleDropdown(chevronBtn) {
  const wrap   = chevronBtn.closest('.split-btn-wrap');
  const dd     = wrap.querySelector('.split-btn-dropdown');
  const isOpen = dd.classList.contains('open');
  // Close all others first
  closeAllDropdowns();
  if (!isOpen) {
    dd.classList.add('open');
    chevronBtn.setAttribute('aria-expanded', 'true');
  }
}

function closeAllDropdowns() {
  document.querySelectorAll('.split-btn-dropdown.open').forEach(dd => {
    dd.classList.remove('open');
    const chevron = dd.closest('.split-btn-wrap')?.querySelector('.split-btn-chevron');
    if (chevron) chevron.setAttribute('aria-expanded', 'false');
  });
}

// Expose for inline onclick
window.toggleDropdown      = toggleDropdown;
window.activateContract    = activateContract;
window.openExtendModal     = openExtendModal;
window.openTerminateModal  = openTerminateModal;
window.openCloseModal      = openCloseModal;
window.openReactivateModal = openReactivateModal;

async function activateContract(id) {
  try {
    const res  = await apiFetch(`${API_BASE}/api/contracts/${id}/activate`, { method: 'PATCH' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Activation failed');
    showToast('Contract activated successfully.');
    loadContracts();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Payment-summary fetch & modal fill ───────────────────────
async function fetchAndFillSummary(contractId, prefix) {
  // Fill with loading placeholders while fetching
  ['name','vendor','total','paid','balance','pending-inv'].forEach(k => {
    const el = document.getElementById(`${prefix}-sum-${k}`);
    if (el) el.textContent = '…';
  });
  try {
    const res = await apiFetch(`${API_BASE}/api/contracts/${contractId}/summary`);
    if (!res.ok) return null;
    const s = await res.json();
    const set = (k, v) => { const el = document.getElementById(`${prefix}-sum-${k}`); if (el) el.textContent = v; };
    set('name',        s.erp_subcontract_no);
    set('vendor',      s.vendor_name);
    set('total',       formatCurrency(s.contract_amount));
    set('paid',        formatCurrency(s.total_paid));
    set('balance',     formatCurrency(s.balance));
    set('pending-inv', s.pending_invoices > 0
          ? `${s.pending_invoices} invoice(s) pending validation`
          : 'None');
    return s;
  } catch (err) {
    if (err.message !== 'Session expired') console.warn('Summary fetch failed', err.message);
    return null;
  }
}

// ── Extend modal ─────────────────────────────────────────────
async function openExtendModal(id) {
  _actionContractId = id;
  closeAllDropdowns();
  document.getElementById('main-ext-to-date').value = '';
  document.getElementById('main-ext-amount').value = '0';
  document.getElementById('err-main-ext-to').textContent = '';
  openModal('extend-contract-modal');
  const contractSummary = await fetchAndFillSummary(id, 'ext');
  if (contractSummary && contractSummary.valid_upto) {
    // Pre-fill From Date with current contract valid_upto date
    document.getElementById('main-ext-from-dt').value = formatDateForInput(contractSummary.valid_upto);
  }
}

async function handleExtendContract(e) {
  e.preventDefault();
  const from = document.getElementById('main-ext-from-dt').value;
  const to = document.getElementById('main-ext-to-date').value;
  const amount = parseFloat(document.getElementById('main-ext-amount').value) || 0;
  const errTo = document.getElementById('err-main-ext-to');
  let valid = true;

  if (!to) {
    errTo.textContent = 'To Date is required.';
    valid = false;
  } else if (from && to <= from) {
    errTo.textContent = 'To Date must be after From Date.';
    valid = false;
  } else {
    errTo.textContent = '';
  }

  if (amount < 0) {
    showToast('Extension amount cannot be negative.', 'danger');
    valid = false;
  }

  if (!valid) return;

  try {
    const res = await apiFetch(`${API_BASE}/api/contracts/${_actionContractId}/extensions`, {
      method: 'POST',
      body: JSON.stringify({
        ext_from_dt: from,
        ext_to_date: to,
        ext_amount: amount
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Extension failed.');
    showToast('Contract extended successfully.');
    closeModal('extend-contract-modal');
    loadContracts();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Terminate modal ──────────────────────────────────────────
let _actionContractId = null;  // shared across all three action modals

async function openTerminateModal(id) {
  _actionContractId = id;
  closeAllDropdowns();
  // Reset form
  document.getElementById('terminate-contract-form').reset();
  document.getElementById('err-term-date').textContent   = '';
  document.getElementById('err-term-letter').textContent = '';
  openModal('terminate-contract-modal');
  await fetchAndFillSummary(id, 'term');
}

async function handleTerminateContract(e) {
  e.preventDefault();
  const termDate   = document.getElementById('term-date').value;
  const letterNo   = document.getElementById('term-letter-no').value.trim();
  let valid = true;
  if (!termDate)  { document.getElementById('err-term-date').textContent   = 'Date is required.';             valid = false; }
  if (!letterNo)  { document.getElementById('err-term-letter').textContent = 'Letter number is required.';    valid = false; }
  if (!valid) return;

  try {
    const res = await apiFetch(`${API_BASE}/api/contracts/${_actionContractId}/terminate`, {
      method: 'POST',
      body: JSON.stringify({ termination_date: termDate, termination_letter_no: letterNo })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Termination failed.');
    showToast('Contract terminated.', 'danger');
    closeModal('terminate-contract-modal');
    loadContracts();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Close modal ──────────────────────────────────────────────
async function openCloseModal(id) {
  _actionContractId = id;
  closeAllDropdowns();
  openModal('close-contract-modal');
  await fetchAndFillSummary(id, 'close');
}

async function handleCloseContract(e) {
  e.preventDefault();
  try {
    const res = await apiFetch(`${API_BASE}/api/contracts/${_actionContractId}/close`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Close failed.');
    showToast('Contract closed successfully.');
    closeModal('close-contract-modal');
    loadContracts();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Reactivate modal ─────────────────────────────────────────
async function openReactivateModal(id) {
  _actionContractId = id;
  closeAllDropdowns();
  openModal('reactivate-contract-modal');
  await fetchAndFillSummary(id, 'react');
}

async function handleReactivateContract(e) {
  e.preventDefault();
  try {
    const res = await apiFetch(`${API_BASE}/api/contracts/${_actionContractId}/reactivate`, { method: 'PATCH' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Reactivation failed.');
    showToast('Contract reactivated successfully.');
    closeModal('reactivate-contract-modal');
    loadContracts();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

function populateContractDropdowns() {
  const sel = document.getElementById('invoice-contract-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">— Select ERP Subcontract Number —</option>';
  contractsList.filter(c => c.is_closed_yn === 'N' && c.terminated_yn === 'N').forEach(c => {
    const o = document.createElement('option');
    o.value = c.id;
    o.textContent = `${c.erp_subcontract_no} (${c.loa_no})`;
    sel.appendChild(o);
  });
}

// Contract form validation helper
function validateContractForm() {
  let valid = true;
  const required = [
    ['contract-vendor-id',    'err-contract-vendor',    'Vendor is required.'],
    ['contract-subcontract-no','err-contract-subno',    'ERP Subcontract No is required.'],
    ['contract-loa-no',       'err-contract-loano',     'LOA No is required.'],
    ['contract-loa-date',     'err-contract-loadate',   'LOA Date is required.'],
    ['contract-start-date',   'err-contract-startdate', 'Start Date is required.'],
    ['contract-valid-upto',   'err-contract-validupto', 'Valid Upto is required.'],
    ['contract-amount',       'err-contract-amount',    'Contract Amount is required.'],
  ];
  required.forEach(([fieldId, errId, msg]) => {
    const el = document.getElementById(fieldId);
    const err = document.getElementById(errId);
    if (!el || !el.value.trim()) { if (err) err.textContent = msg; el?.classList.add('input-error'); valid = false; }
    else { if (err) err.textContent = ''; el?.classList.remove('input-error'); }
  });
  // Date range check
  const start = document.getElementById('contract-start-date')?.value;
  const end   = document.getElementById('contract-valid-upto')?.value;
  const errEnd = document.getElementById('err-contract-validupto');
  if (start && end && end <= start) {
    if (errEnd) errEnd.textContent = 'Valid Upto must be after Start Date.';
    document.getElementById('contract-valid-upto')?.classList.add('input-error');
    valid = false;
  }
  // Amount >= 0
  const amt = parseFloat(document.getElementById('contract-amount')?.value);
  const errAmt = document.getElementById('err-contract-amount');
  if (!isNaN(amt) && amt < 0) {
    if (errAmt) errAmt.textContent = 'Amount must be ≥ 0.';
    document.getElementById('contract-amount')?.classList.add('input-error');
    valid = false;
  }
  return valid;
}

async function handleAddContract(e) {
  e.preventDefault();
  if (!validateContractForm()) return;
  try {
    const res = await apiFetch(`${API_BASE}/api/contracts`, {
      method: 'POST',
      body: JSON.stringify({
        vendor_id:         document.getElementById('contract-vendor-id').value,
        erp_subcontract_no:document.getElementById('contract-subcontract-no').value.trim(),
        loa_no:            document.getElementById('contract-loa-no').value.trim(),
        loa_date:          document.getElementById('contract-loa-date').value,
        start_date:        document.getElementById('contract-start-date').value,
        valid_upto:        document.getElementById('contract-valid-upto').value,
        contract_amount:   parseFloat(document.getElementById('contract-amount').value),
        payment_cycle:     document.getElementById('contract-payment-cycle').value.trim(),
        desc:              document.getElementById('contract-desc').value.trim(),
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create contract');
    showToast('Contract created and PBG initialised successfully.');
    closeModal('add-contract-modal');
    document.getElementById('add-contract-form').reset();
    loadContracts();
    loadDashboardStats();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Invoices ─────────────────────────────────────────────────
async function loadInvoices() {
  const table = document.getElementById('invoices-table');
  if (!table) return;
  showSkeletonRows('invoices-table', 7);
  const tbody = table.tBodies[0];
  try {
    const res = await apiFetch(`${API_BASE}/api/invoices`);
    if (!res.ok) throw new Error();
    invoicesList = await res.json();
    tbody.innerHTML = '';
    if (invoicesList.length === 0) { showEmptyState(tbody, 7, 'No invoices submitted yet.'); populateInvoiceDropdownsForPayments(); return; }
    invoicesList.forEach(inv => {
      let badge, actions;
      if (inv.approval_status === 'Pending Validation') {
        badge = '<span class="badge badge-pending">Pending Audit</span>';
        actions = `
          <button class="btn btn-primary btn-sm" onclick="updateInvoiceStatus(${inv.invoice_id},'Approved')">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="updateInvoiceStatus(${inv.invoice_id},'Rejected')">Reject</button>`;
      } else if (inv.approval_status === 'Approved') {
        badge = '<span class="badge badge-active">Approved</span>';
        actions = '-';
      } else {
        badge = '<span class="badge badge-danger">Rejected</span>';
        actions = '-';
      }
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${inv.invoice_no}</strong></td>
        <td>${inv.erp_subcontract_no}</td>
        <td>${inv.vendor_name}</td>
        <td>${formatDate(inv.invoice_date)}</td>
        <td class="amount-cell"><strong>${formatCurrency(inv.total_invoice_amount)}</strong></td>
        <td>${badge}</td>
        <td>${actions}</td>
      `;
      tbody.appendChild(tr);
    });
    populateInvoiceDropdownsForPayments();
  } catch (err) {
    if (err.message !== 'Session expired') showEmptyState(tbody, 7, 'Failed to load invoices.');
  }
}

function calculateInvoiceTotal() {
  const gross = parseFloat(document.getElementById('invoice-gross-amount')?.value) || 0;
  const tax   = parseFloat(document.getElementById('invoice-tax-amount')?.value) || 0;
  const el = document.getElementById('invoice-calculated-total');
  if (el) el.textContent = (gross + tax).toFixed(2);
}

async function handleAddInvoice(e) {
  e.preventDefault();
  try {
    const res = await apiFetch(`${API_BASE}/api/invoices`, {
      method: 'POST',
      body: JSON.stringify({
        contract_id:   document.getElementById('invoice-contract-id').value,
        invoice_no:    document.getElementById('invoice-no').value.trim(),
        invoice_date:  document.getElementById('invoice-date').value,
        received_date: document.getElementById('invoice-received-date').value,
        gross_amount:  parseFloat(document.getElementById('invoice-gross-amount').value),
        tax_amount:    parseFloat(document.getElementById('invoice-tax-amount').value) || 0,
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit invoice');
    showToast('Invoice submitted for audit successfully.');
    closeModal('add-invoice-modal');
    document.getElementById('add-invoice-form').reset();
    document.getElementById('invoice-calculated-total').textContent = '0.00';
    loadInvoices();
    loadDashboardStats();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

async function updateInvoiceStatus(invoiceId, status) {
  try {
    const res = await apiFetch(`${API_BASE}/api/invoices/${invoiceId}/status`, {
      method: 'POST',
      body: JSON.stringify({ approval_status: status })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update invoice status');
    showToast(`Invoice marked as ${status}.`);
    loadInvoices();
    loadDashboardStats();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}

// ── Payments ─────────────────────────────────────────────────
async function loadPayments() {
  const table = document.getElementById('payments-table');
  if (!table) return;
  showSkeletonRows('payments-table', 7);
  const tbody = table.tBodies[0];
  try {
    const res = await apiFetch(`${API_BASE}/api/payments`);
    if (!res.ok) throw new Error();
    paymentsList = await res.json();
    tbody.innerHTML = '';
    if (paymentsList.length === 0) { showEmptyState(tbody, 7, 'No payments recorded yet.'); populateInvoiceDropdownsForPayments(); return; }
    paymentsList.forEach(p => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${p.invoice_no}</strong></td>
        <td>${p.vendor_name}</td>
        <td>${formatDate(p.process_date)}</td>
        <td>${formatDate(p.payment_date)}</td>
        <td class="amount-cell">${formatCurrency(p.amount_processed)}</td>
        <td class="amount-cell" style="font-weight:700;">${formatCurrency(p.net_pay)}</td>
        <td>${p.utr_no}</td>
      `;
      tbody.appendChild(tr);
    });
    populateInvoiceDropdownsForPayments();
  } catch (err) {
    if (err.message !== 'Session expired') showEmptyState(tbody, 7, 'Failed to load payments.');
  }
}

function populateInvoiceDropdownsForPayments() {
  const sel = document.getElementById('payment-invoice-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">— Select Approved Invoice Number —</option>';
  const paidIds = new Set(paymentsList.map(p => p.invoice_id));
  invoicesList
    .filter(inv => inv.approval_status === 'Approved' && !paidIds.has(inv.invoice_id))
    .forEach(inv => {
      const o = document.createElement('option');
      o.value = inv.invoice_id;
      o.textContent = `${inv.invoice_no} — ₹${inv.total_invoice_amount} (SC: ${inv.erp_subcontract_no})`;
      sel.appendChild(o);
    });
}

function loadInvoiceDetailsForPayment() {
  const id = parseInt(document.getElementById('payment-invoice-id').value);
  const panel = document.getElementById('payment-invoice-info-panel');
  if (!id) { panel.classList.add('hidden'); return; }
  const inv = invoicesList.find(i => i.invoice_id === id);
  if (inv) {
    document.getElementById('pay-info-inv-val').textContent    = formatCurrency(inv.total_invoice_amount);
    document.getElementById('pay-info-inv-gross').textContent  = formatCurrency(inv.gross_amount);
    document.getElementById('pay-info-inv-tax').textContent    = formatCurrency(inv.tax_amount);
    document.getElementById('pay-info-sc-no').textContent      = inv.erp_subcontract_no;
    document.getElementById('pay-info-vendor-name').textContent= inv.vendor_name;
    document.getElementById('payment-amount-processed').value  = inv.gross_amount;
    calculateNetPayment();
    panel.classList.remove('hidden');
  }
}

function calculateNetPayment() {
  const base  = parseFloat(document.getElementById('payment-amount-processed')?.value) || 0;
  const ld    = parseFloat(document.getElementById('payment-ld-amt')?.value) || 0;
  const other = parseFloat(document.getElementById('payment-other-ded-amt')?.value) || 0;
  const tds   = parseFloat(document.getElementById('payment-tds-amt')?.value) || 0;
  const it    = parseFloat(document.getElementById('payment-income-tax-amt')?.value) || 0;
  const el = document.getElementById('payment-calculated-net');
  if (el) el.textContent = (base - ld - other - tds - it).toFixed(2);
}

async function handleRecordPayment(e) {
  e.preventDefault();
  try {
    const res = await apiFetch(`${API_BASE}/api/payments`, {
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
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to record payment');
    showToast('Payment recorded successfully.');
    closeModal('add-payment-modal');
    document.getElementById('add-payment-form').reset();
    document.getElementById('payment-calculated-net').textContent = '0.00';
    document.getElementById('payment-invoice-info-panel').classList.add('hidden');
    loadPayments();
    loadContracts();
    loadDashboardStats();
  } catch (err) {
    if (err.message !== 'Session expired') showToast(err.message, 'danger');
  }
}
