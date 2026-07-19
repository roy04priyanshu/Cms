const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const multer = require('multer');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error('FATAL: JWT_SECRET is not set in .env');
  process.exit(1);
}

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json());

// Serve static files from the client directory
app.use(express.static(path.join(__dirname, '../client')));

// Create MySQL database connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'nhpc_cms',
  port: parseInt(process.env.DB_PORT || '3306'),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Test connection on startup
(async () => {
  try {
    const connection = await pool.getConnection();
    console.log('Connected to MySQL database successfully.');
    connection.release();
  } catch (error) {
    console.error('Database connection failed:', error.message);
  }
})();

// Helper to format dates for SQL (YYYY-MM-DD) or null
function formatDate(dateVal) {
  if (!dateVal || dateVal === '') return null;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().split('T')[0];
}

const YES_NO = new Set(['Y', 'N']);
const INVOICE_STATUSES = new Set(['Pending Validation', 'Approved', 'Rejected']);

function isPositiveMoney(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

function isNonNegativeMoney(value) {
  return value === '' || value == null || (Number.isFinite(Number(value)) && Number(value) >= 0);
}

function isValidDate(value) {
  return Boolean(value) && formatDate(value) !== null;
}

function isDateBefore(left, right) {
  return formatDate(left) < formatDate(right);
}

async function getContractForUpdate(conn, contractId) {
  const [rows] = await conn.query('SELECT * FROM contracts WHERE id = ? FOR UPDATE', [contractId]);
  return rows[0] || null;
}

function contractAllowsTransactions(contract) {
  return contract && contract.is_active_yn === 'Y' && contract.is_closed_yn === 'N' && contract.terminated_yn === 'N';
}

// ----------------------------------------------------
// AUTH MIDDLEWARE
// ----------------------------------------------------
function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    return res.status(401).json({ error: 'Invalid token. Please log in.' });
  }
}

// ----------------------------------------------------
// AUTH ENDPOINTS (public — no middleware)
// ----------------------------------------------------
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  try {
    const [rows] = await pool.query(
      'SELECT user_id, username, password_hash, role, full_name, status FROM users WHERE username = ?',
      [username]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const user = rows[0];

    if (user.status !== 'active') {
      return res.status(403).json({ error: 'Your account is inactive. Contact your administrator.' });
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const payload = {
      user_id: user.user_id,
      username: user.username,
      role: user.role,
      full_name: user.full_name
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });

    res.json({
      token,
      user: {
        user_id: user.user_id,
        username: user.username,
        role: user.role,
        full_name: user.full_name
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Login failed due to a server error.' });
  }
});

// Apply auth middleware to all /api/* routes defined after this point
app.use('/api', requireAuth);

// ----------------------------------------------------
// DASHBOARD ENDPOINTS
// ----------------------------------------------------
app.get('/api/dashboard-stats', async (req, res) => {
  try {
    const [activeRes] = await pool.query(
      "SELECT COUNT(*) as count FROM contracts WHERE is_active_yn = 'Y' AND is_closed_yn = 'N' AND terminated_yn = 'N'"
    );
    const [paidRes] = await pool.query(
      "SELECT COALESCE(SUM(amount_processed), 0) as total FROM payments WHERE status = 'Processed'"
    );
    const [pendingInvoicesRes] = await pool.query(
      "SELECT COUNT(*) as count FROM invoices WHERE approval_status = 'Pending Validation'"
    );

    res.json({
      activeContracts: activeRes[0].count,
      totalAmountPaid: parseFloat(paidRes[0].total),
      pendingInvoices: pendingInvoicesRes[0].count
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
  }
});

// ----------------------------------------------------
// VENDORS ENDPOINTS
// ----------------------------------------------------
app.get('/api/vendors', async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM vendors ORDER BY vendor_name ASC");
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve vendors' });
  }
});

app.post('/api/vendors', async (req, res) => {
  const {
    erp_ven_id,
    vendor_name,
    email,
    contact_no,
    contact_person_name,
    contact2_no,
    contact2_person_name,
    status
  } = req.body;

  if (!erp_ven_id || !vendor_name) {
    return res.status(400).json({ error: 'ERP Vendor ID and Vendor Name are required' });
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO vendors (
        erp_ven_id, vendor_name, email, contact_no, contact_person_name,
        contact2_no, contact2_person_name, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        erp_ven_id,
        vendor_name,
        email || null,
        contact_no || null,
        contact_person_name || null,
        contact2_no || null,
        contact2_person_name || null,
        status || 'Active'
      ]
    );
    res.status(201).json({ message: 'Vendor added successfully', vendor_id: result.insertId });
  } catch (err) {
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      res.status(400).json({ error: 'Vendor with this ERP Vendor ID already exists' });
    } else {
      res.status(500).json({ error: 'Failed to add vendor' });
    }
  }
});

// ----------------------------------------------------
// CONTRACTS ENDPOINTS
// ----------------------------------------------------
app.get('/api/contracts', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*, v.vendor_name,
             p.pbg_req, p.agreement_req, p.integrity_pact_req, p.nda_required,
             (SELECT COALESCE(SUM(e.ext_amount), 0) FROM extensions e WHERE e.contract_id = c.id) AS total_extension_amount,
             (SELECT MAX(e.ext_to_date) FROM extensions e WHERE e.contract_id = c.id) AS latest_extension_to,
             EXISTS(SELECT 1 FROM contract_documents d WHERE d.contract_id = c.id AND d.doc_type = 'LOA') AS has_loa_document,
             EXISTS(SELECT 1 FROM contract_documents d WHERE d.contract_id = c.id AND d.doc_type = 'PBG') AS has_pbg_document,
             EXISTS(SELECT 1 FROM contract_documents d WHERE d.contract_id = c.id AND d.doc_type = 'Agreement') AS has_agreement_document,
             EXISTS(SELECT 1 FROM contract_documents d WHERE d.contract_id = c.id AND d.doc_type = 'Integrity Pact') AS has_integrity_pact_document,
             EXISTS(SELECT 1 FROM contract_documents d WHERE d.contract_id = c.id AND d.doc_type = 'NDA') AS has_nda_document
      FROM contracts c
      JOIN vendors v ON c.vendor_id = v.vendor_id
      LEFT JOIN contract_pbg p ON p.contract_id = c.id
      ORDER BY c.loa_date DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve contracts' });
  }
});

app.get('/api/contracts/:id', async (req, res) => {
  const { id } = req.params;
  try {
    // 1. Contract + Vendor info
    const [contractRows] = await pool.query(`
      SELECT c.*, v.vendor_name, v.erp_ven_id as vendor_erp_id
      FROM contracts c
      JOIN vendors v ON c.vendor_id = v.vendor_id
      WHERE c.id = ?
    `, [id]);

    if (contractRows.length === 0) {
      return res.status(404).json({ error: 'Contract not found' });
    }

    const contract = contractRows[0];

    // 2. PBG
    const [pbgRows] = await pool.query("SELECT * FROM contract_pbg WHERE contract_id = ?", [id]);
    const pbg = pbgRows.length > 0 ? pbgRows[0] : null;

    // 3. Extensions
    const [extensions] = await pool.query(
      "SELECT * FROM extensions WHERE contract_id = ? ORDER BY ext_from_dt ASC", [id]
    );

    // 4. Invoices
    const [invoices] = await pool.query(
      "SELECT * FROM invoices WHERE contract_id = ? ORDER BY invoice_date DESC", [id]
    );

    // 5. Payments
    const [payments] = await pool.query(`
      SELECT p.*, i.invoice_no, i.total_invoice_amount
      FROM payments p
      JOIN invoices i ON p.invoice_id = i.invoice_id
      WHERE i.contract_id = ?
      ORDER BY p.payment_date DESC
    `, [id]);

    // 6. Termination
    const [terminationRows] = await pool.query(
      "SELECT * FROM contract_terminations WHERE contract_id = ?", [id]
    );
    const termination = terminationRows.length > 0 ? terminationRows[0] : null;

    res.json({ contract, pbg, extensions, invoices, payments, termination });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve contract details' });
  }
});

app.post('/api/contracts', async (req, res) => {
  const {
    vendor_id,
    desc,
    erp_subcontract_no,
    loa_date,
    loa_no,
    start_date,
    contract_amount,
    valid_upto,
    payment_cycle
  } = req.body;

  if (!vendor_id || !erp_subcontract_no?.trim() || !loa_date || !loa_no?.trim() || !start_date || contract_amount == null || !valid_upto) {
    return res.status(400).json({ error: 'Missing required contract fields' });
  }
  if (!isPositiveMoney(contract_amount)) {
    return res.status(400).json({ error: 'Contract amount must be greater than zero.' });
  }
  if (![loa_date, start_date, valid_upto].every(isValidDate) || isDateBefore(valid_upto, start_date) || formatDate(valid_upto) === formatDate(start_date)) {
    return res.status(400).json({ error: 'Provide valid dates and make Valid Upto later than Start Date.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Insert contract — always starts as inactive (is_active_yn = 'N')
    const [contractResult] = await conn.query(
      `INSERT INTO contracts (
        vendor_id, \`desc\`, erp_subcontract_no, loa_date, loa_no,
        start_date, contract_amount, valid_upto, is_active_yn,
        extended_yn, total_ext_no, terminated_yn, is_closed_yn,
        payment_status, payment_cycle, total_paid
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'N', 'N', 0, 'N', 'N', 'Pending', ?, 0.00)`,
      [
        vendor_id,
        desc || null,
        erp_subcontract_no,
        formatDate(loa_date),
        loa_no,
        formatDate(start_date),
        contract_amount,
        formatDate(valid_upto),
        payment_cycle || null
      ]
    );

    const contractId = contractResult.insertId;

    // 2. Initialize default PBG
    await conn.query(
      `INSERT INTO contract_pbg (contract_id, pbg_req, agreement_req, integrity_pact_req)
       VALUES (?, 'Y', 'Y', 'Y')`,
      [contractId]
    );

    await conn.commit();
    res.status(201).json({ message: 'Contract created successfully', contract_id: contractId });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      res.status(400).json({ error: 'Contract with this ERP Subcontract Number already exists' });
    } else {
      res.status(500).json({ error: 'Failed to create contract' });
    }
  } finally {
    conn.release();
  }
});

// GET /api/contracts/:id/summary — payment summary for action confirmation modal
app.get('/api/contracts/:id/summary', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(`
      SELECT c.id, c.erp_subcontract_no, c.contract_amount, c.total_paid,
             c.is_active_yn, c.is_closed_yn, c.terminated_yn, c.extended_yn,
             c.total_ext_no, c.valid_upto, c.start_date, c.payment_status,
             v.vendor_name,
             (c.contract_amount - c.total_paid) AS balance,
             (SELECT COUNT(*) FROM invoices i WHERE i.contract_id = c.id) AS total_invoices,
             (SELECT COUNT(*) FROM invoices i WHERE i.contract_id = c.id AND i.approval_status = 'Pending Validation') AS pending_invoices,
             (SELECT COALESCE(SUM(p.net_pay),0) FROM payments p JOIN invoices i ON p.invoice_id = i.invoice_id WHERE i.contract_id = c.id) AS total_net_paid
      FROM contracts c
      JOIN vendors v ON c.vendor_id = v.vendor_id
      WHERE c.id = ?
    `, [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Contract not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch contract summary.' });
  }
});

// PATCH /api/contracts/:id/activate — mark a contract as active
app.patch('/api/contracts/:id/activate', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      "SELECT id, is_active_yn, is_closed_yn, terminated_yn FROM contracts WHERE id = ?", [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Contract not found' });
    }

    const contract = rows[0];
    if (contract.is_closed_yn === 'Y' || contract.terminated_yn === 'Y') {
      return res.status(400).json({ error: 'Cannot activate a closed or terminated contract' });
    }
    if (contract.is_active_yn === 'Y') {
      return res.status(400).json({ error: 'Contract is already active' });
    }

    const [pbgRows] = await pool.query('SELECT pbg_req, pbg_no, pbg_amount, pbg_sub_date, bg_validity_date FROM contract_pbg WHERE contract_id = ?', [id]);
    const pbg = pbgRows[0];
    if (pbg?.pbg_req === 'Y' && (!pbg.pbg_no || !isPositiveMoney(pbg.pbg_amount) || !pbg.pbg_sub_date || !pbg.bg_validity_date)) {
      return res.status(400).json({ error: 'Record the required PBG number, amount, submission date and validity date before activating this contract.' });
    }

    await pool.query(
      "UPDATE contracts SET is_active_yn = 'Y' WHERE id = ?", [id]
    );

    res.json({ message: 'Contract activated successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to activate contract' });
  }
});

// ----------------------------------------------------
// CONTRACT PBG DETAILS ENDPOINT
// ----------------------------------------------------
app.post('/api/contracts/:id/pbg', async (req, res) => {
  const { id } = req.params;
  const {
    pbg_req, pbg_sub_by, pbg_amount, pbg_no, pbg_type,
    pbg_sub_date, pbg_acc_date, bg_validity_date, bg_extended,
    nda_required, nda_submitted, renewal_pending,
    agreement_req, agreement_date,
    integrity_pact_req, integrity_pact_date,
    other_pack1_details, other_pact1_date,
    other_pack2_details, other_pact2_date
  } = req.body;

  if (![pbg_req, bg_extended, nda_required, nda_submitted, renewal_pending, agreement_req, integrity_pact_req]
    .every(v => v == null || YES_NO.has(v))) {
    return res.status(400).json({ error: 'Yes/No fields must contain Y or N.' });
  }
  if (!isNonNegativeMoney(pbg_amount)) {
    return res.status(400).json({ error: 'PBG amount cannot be negative.' });
  }
  for (const date of [pbg_sub_date, pbg_acc_date, bg_validity_date, agreement_date, integrity_pact_date, other_pact1_date, other_pact2_date]) {
    if (date && !isValidDate(date)) return res.status(400).json({ error: 'One or more dates are invalid.' });
  }
  if (pbg_req === 'Y') {
    if (!pbg_no?.trim() || !isPositiveMoney(pbg_amount) || !pbg_sub_date || !bg_validity_date) {
      return res.status(400).json({ error: 'PBG number, amount, submission date and validity date are required when PBG is required.' });
    }
    if (isDateBefore(bg_validity_date, pbg_sub_date) || (pbg_acc_date && isDateBefore(pbg_acc_date, pbg_sub_date))) {
      return res.status(400).json({ error: 'PBG acceptance and validity dates cannot be earlier than its submission date.' });
    }
  }

  try {
    const [contracts] = await pool.query('SELECT contract_amount FROM contracts WHERE id = ?', [id]);
    if (contracts.length === 0) return res.status(404).json({ error: 'Contract not found.' });
    if (pbg_req === 'Y' && Number(pbg_amount) > Number(contracts[0].contract_amount)) {
      return res.status(400).json({ error: 'PBG amount cannot exceed the current contract amount.' });
    }
    const [result] = await pool.query(
      `UPDATE contract_pbg
       SET pbg_req = ?, pbg_sub_by = ?, pbg_amount = ?, pbg_no = ?, pbg_type = ?,
           pbg_sub_date = ?, pbg_acc_date = ?, bg_validity_date = ?,
           bg_extended = ?, nda_required = ?, nda_submitted = ?, renewal_pending = ?,
           agreement_req = ?, agreement_date = ?,
           integrity_pact_req = ?, integrity_pact_date = ?, other_pack1_details = ?,
           other_pact1_date = ?, other_pack2_details = ?, other_pact2_date = ?
       WHERE contract_id = ?`,
      [
        pbg_req || 'N',
        pbg_sub_by || null,
        pbg_amount || null,
        pbg_no || null,
        pbg_type || null,
        formatDate(pbg_sub_date),
        formatDate(pbg_acc_date),
        formatDate(bg_validity_date),
        bg_extended || 'N',
        nda_required || 'N',
        nda_submitted || 'N',
        renewal_pending || 'N',
        agreement_req || 'N',
        formatDate(agreement_date),
        integrity_pact_req || 'N',
        formatDate(integrity_pact_date),
        other_pack1_details || null,
        formatDate(other_pact1_date),
        other_pack2_details || null,
        formatDate(other_pact2_date),
        id
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'PBG details not found for this contract' });
    }

    res.json({ message: 'PBG details updated successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update PBG details' });
  }
});

// ----------------------------------------------------
// CONTRACT EXTENSIONS ENDPOINT
// ----------------------------------------------------
app.post('/api/contracts/:id/extensions', async (req, res) => {
  const { id } = req.params;
  const { ext_from_dt, ext_to_date, ext_amount, change_order_no, change_order_date } = req.body;

  if (!ext_from_dt || !ext_to_date) {
    return res.status(400).json({ error: 'Extension From Date and To Date are required' });
  }

  if (!isValidDate(ext_from_dt) || !isValidDate(ext_to_date) || !isDateBefore(ext_from_dt, ext_to_date)) {
    return res.status(400).json({ error: 'Extension To Date must be later than Extension From Date.' });
  }

  const extensionAmount = Number(ext_amount) || 0;
  if (extensionAmount < 0) {
    return res.status(400).json({ error: 'Extension amount cannot be negative' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const contract = await getContractForUpdate(conn, id);
    if (!contract) {
      await conn.rollback();
      return res.status(404).json({ error: 'Contract not found.' });
    }
    if (!contractAllowsTransactions(contract)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Only active, open contracts can be extended.' });
    }
    if (formatDate(ext_from_dt) < formatDate(contract.valid_upto)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Extension From Date cannot be before the current Valid Upto date.' });
    }

    await conn.query(
      `INSERT INTO extensions (contract_id, ext_from_dt, ext_to_date, ext_amount, change_order_no, change_order_date)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, formatDate(ext_from_dt), formatDate(ext_to_date), extensionAmount, change_order_no || null, formatDate(change_order_date)]
    );

    await conn.query(
      `UPDATE contracts
       SET extended_yn = 'Y',
           total_ext_no = total_ext_no + 1,
           valid_upto = ?,
           contract_amount = contract_amount + ?,
           payment_status = CASE
             WHEN total_paid >= (contract_amount + ?) THEN 'Fully Paid'
             WHEN total_paid > 0 THEN 'Partially Paid'
             ELSE 'Pending'
           END
       WHERE id = ?`,
      [formatDate(ext_to_date), extensionAmount, extensionAmount, id]
    );

    await conn.commit();
    res.status(201).json({ message: 'Contract extension added successfully' });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Failed to add contract extension' });
  } finally {
    conn.release();
  }
});

// GET extensions for a specific contract
app.get('/api/contracts/:id/extensions', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      "SELECT * FROM extensions WHERE contract_id = ? ORDER BY ext_from_dt ASC", [id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve extensions' });
  }
});

// GET invoices for a specific contract
app.get('/api/contracts/:id/invoices', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      "SELECT * FROM invoices WHERE contract_id = ? ORDER BY invoice_date DESC", [id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve invoices for contract' });
  }
});

// GET payments for a specific contract
app.get('/api/contracts/:id/payments', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(`
      SELECT p.*, i.invoice_no, i.total_invoice_amount
      FROM payments p
      JOIN invoices i ON p.invoice_id = i.invoice_id
      WHERE i.contract_id = ?
      ORDER BY p.payment_date DESC
    `, [id]);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve payments for contract' });
  }
});

// ----------------------------------------------------
// CONTRACT TERMINATIONS ENDPOINT
// ----------------------------------------------------
app.post('/api/contracts/:id/terminate', async (req, res) => {
  const { id } = req.params;
  const { termination_date, termination_letter_no } = req.body;

  if (!termination_date || !termination_letter_no) {
    return res.status(400).json({ error: 'Termination Date and Letter Number are required' });
  }
  if (!isValidDate(termination_date)) return res.status(400).json({ error: 'Termination Date is invalid.' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const contract = await getContractForUpdate(conn, id);
    if (!contract) {
      await conn.rollback();
      return res.status(404).json({ error: 'Contract not found.' });
    }
    if (contract.is_closed_yn === 'Y') {
      await conn.rollback();
      return res.status(400).json({ error: 'A closed contract cannot be terminated.' });
    }

    await conn.query(
      `INSERT INTO contract_terminations (contract_id, termination_date, termination_letter_no)
       VALUES (?, ?, ?)`,
      [id, formatDate(termination_date), termination_letter_no]
    );

    await conn.query("UPDATE contracts SET terminated_yn = 'Y', is_active_yn = 'N' WHERE id = ?", [id]);

    await conn.commit();
    res.json({ message: 'Contract terminated successfully' });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      res.status(400).json({ error: 'Contract is already terminated' });
    } else {
      res.status(500).json({ error: 'Failed to terminate contract' });
    }
  } finally {
    conn.release();
  }
});

// ----------------------------------------------------
// CLOSE CONTRACT ENDPOINT
// ----------------------------------------------------
app.post('/api/contracts/:id/close', async (req, res) => {
  const { id } = req.params;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const contract = await getContractForUpdate(conn, id);
    if (!contract) { await conn.rollback(); return res.status(404).json({ error: 'Contract not found' }); }
    if (contract.terminated_yn === 'Y') { await conn.rollback(); return res.status(400).json({ error: 'Terminated contracts cannot be closed.' }); }
    if (contract.is_closed_yn === 'Y') { await conn.rollback(); return res.status(400).json({ error: 'Contract is already closed.' }); }
    const [openInvoices] = await conn.query(
      "SELECT COUNT(*) AS count FROM invoices i LEFT JOIN payments p ON p.invoice_id = i.invoice_id WHERE i.contract_id = ? AND (i.approval_status = 'Pending Validation' OR (i.approval_status = 'Approved' AND p.pay_id IS NULL))", [id]
    );
    if (openInvoices[0].count > 0) { await conn.rollback(); return res.status(400).json({ error: 'Resolve all pending and approved unpaid invoices before closing this contract.' }); }
    await conn.query("UPDATE contracts SET is_closed_yn = 'Y', is_active_yn = 'N' WHERE id = ?", [id]);
    await conn.commit();
    res.json({ message: 'Contract closed successfully' });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Failed to close contract' });
  } finally {
    conn.release();
  }
});

// ----------------------------------------------------
// INVOICES ENDPOINTS
// ----------------------------------------------------
app.get('/api/invoices', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT i.*, c.erp_subcontract_no, v.vendor_name
      FROM invoices i
      JOIN contracts c ON i.contract_id = c.id
      JOIN vendors v ON c.vendor_id = v.vendor_id
      ORDER BY i.received_date DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve invoices' });
  }
});

app.post('/api/invoices', async (req, res) => {
  const { contract_id, invoice_no, invoice_date, received_date, gross_amount, tax_amount } = req.body;

  if (!contract_id || !invoice_no?.trim() || !invoice_date || !received_date || gross_amount == null) {
    return res.status(400).json({ error: 'Missing required invoice fields' });
  }
  if (!isPositiveMoney(gross_amount) || !isNonNegativeMoney(tax_amount)) {
    return res.status(400).json({ error: 'Gross amount must be greater than zero and tax cannot be negative.' });
  }
  if (!isValidDate(invoice_date) || !isValidDate(received_date) || isDateBefore(received_date, invoice_date)) {
    return res.status(400).json({ error: 'Received Date must be on or after Invoice Date.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const contract = await getContractForUpdate(conn, contract_id);
    if (!contract) { await conn.rollback(); return res.status(404).json({ error: 'Contract not found.' }); }
    if (!contractAllowsTransactions(contract)) { await conn.rollback(); return res.status(400).json({ error: 'Invoices can only be added to an active, open contract.' }); }
    const [result] = await conn.query(
      `INSERT INTO invoices (contract_id, invoice_no, invoice_date, received_date, gross_amount, tax_amount, approval_status)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending Validation')`,
      [contract_id, invoice_no, formatDate(invoice_date), formatDate(received_date), gross_amount, tax_amount || 0.00]
    );
    await conn.commit();
    res.status(201).json({ message: 'Invoice added successfully', invoice_id: result.insertId });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      res.status(400).json({ error: 'Invoice number already exists' });
    } else {
      res.status(500).json({ error: 'Failed to add invoice' });
    }
  } finally {
    conn.release();
  }
});

app.post('/api/invoices/:id/status', async (req, res) => {
  const { id } = req.params;
  const { approval_status } = req.body;

  if (!INVOICE_STATUSES.has(approval_status)) {
    return res.status(400).json({ error: 'Approval status is required' });
  }

  try {
    const [rows] = await pool.query(
      'SELECT i.approval_status, p.pay_id FROM invoices i LEFT JOIN payments p ON p.invoice_id = i.invoice_id WHERE i.invoice_id = ?', [id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Invoice not found' });
    if (rows[0].pay_id) return res.status(400).json({ error: 'A paid invoice status cannot be changed.' });
    if (rows[0].approval_status !== 'Pending Validation') return res.status(400).json({ error: 'Only invoices pending validation can be approved or rejected.' });
    if (approval_status === 'Pending Validation') return res.status(400).json({ error: 'Choose Approved or Rejected.' });
    const [result] = await pool.query(
      "UPDATE invoices SET approval_status = ? WHERE invoice_id = ?",
      [approval_status, id]
    );
    res.json({ message: 'Invoice status updated successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update invoice status' });
  }
});

// ----------------------------------------------------
// PAYMENTS ENDPOINTS
// ----------------------------------------------------
app.get('/api/payments', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.*, i.invoice_no, i.contract_id, c.erp_subcontract_no, v.vendor_name
      FROM payments p
      JOIN invoices i ON p.invoice_id = i.invoice_id
      JOIN contracts c ON i.contract_id = c.id
      JOIN vendors v ON c.vendor_id = v.vendor_id
      ORDER BY p.payment_date DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve payments' });
  }
});

app.post('/api/payments', async (req, res) => {
  const {
    invoice_id, process_date, amount_processed,
    ld_amt, other_deduction_detail, other_ded_amt,
    tds_amt, income_tax_amt, utr_no, payment_date
  } = req.body;

  if (!invoice_id || !process_date || amount_processed == null || !utr_no?.trim() || !payment_date) {
    return res.status(400).json({ error: 'Missing required payment fields' });
  }
  const deductions = [ld_amt, other_ded_amt, tds_amt, income_tax_amt];
  if (!isPositiveMoney(amount_processed) || deductions.some(v => !isNonNegativeMoney(v))) {
    return res.status(400).json({ error: 'Payment amount must be greater than zero and deductions cannot be negative.' });
  }
  if (!isValidDate(process_date) || !isValidDate(payment_date) || isDateBefore(payment_date, process_date)) {
    return res.status(400).json({ error: 'Payment Date must be on or after Process Date.' });
  }
  if (Number(amount_processed) < deductions.reduce((total, value) => total + Number(value || 0), 0)) {
    return res.status(400).json({ error: 'Total deductions cannot exceed the processed amount.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [invoiceRows] = await conn.query(
      `SELECT i.*, c.id AS contract_id, c.contract_amount, c.total_paid, c.is_active_yn, c.is_closed_yn, c.terminated_yn
       FROM invoices i JOIN contracts c ON c.id = i.contract_id WHERE i.invoice_id = ? FOR UPDATE`, [invoice_id]
    );
    if (invoiceRows.length === 0) { await conn.rollback(); return res.status(404).json({ error: 'Invoice not found.' }); }
    const invoice = invoiceRows[0];
    if (invoice.approval_status !== 'Approved') { await conn.rollback(); return res.status(400).json({ error: 'Only approved invoices can be paid.' }); }
    if (!contractAllowsTransactions(invoice)) { await conn.rollback(); return res.status(400).json({ error: 'Payments can only be recorded for an active, open contract.' }); }
    if (Number(amount_processed) > Number(invoice.total_invoice_amount)) { await conn.rollback(); return res.status(400).json({ error: 'Processed amount cannot exceed the approved invoice value.' }); }
    if (Number(amount_processed) > Number(invoice.contract_amount) - Number(invoice.total_paid)) { await conn.rollback(); return res.status(400).json({ error: 'Processed amount would exceed the remaining contract value.' }); }
    if (isDateBefore(process_date, invoice.invoice_date)) { await conn.rollback(); return res.status(400).json({ error: 'Process Date cannot be earlier than the Invoice Date.' }); }

    await conn.query(
      `INSERT INTO payments (
        invoice_id, process_date, amount_processed, ld_amt, other_deduction_detail,
        other_ded_amt, tds_amt, income_tax_amt, utr_no, payment_date, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Processed')`,
      [
        invoice_id,
        formatDate(process_date),
        amount_processed,
        ld_amt || 0.00,
        other_deduction_detail || null,
        other_ded_amt || 0.00,
        tds_amt || 0.00,
        income_tax_amt || 0.00,
        utr_no,
        formatDate(payment_date)
      ]
    );

    const contractId = invoice.contract_id;

    await conn.query(
      `UPDATE contracts c
       SET c.total_paid = (
         SELECT COALESCE(SUM(p.amount_processed), 0)
         FROM payments p
         JOIN invoices i ON p.invoice_id = i.invoice_id
         WHERE i.contract_id = c.id
       )
       WHERE c.id = ?`,
      [contractId]
    );

    await conn.query(
      `UPDATE contracts c
       SET c.payment_status = CASE
             WHEN c.total_paid >= c.contract_amount THEN 'Fully Paid'
             WHEN c.total_paid > 0 THEN 'Partially Paid'
             ELSE 'Pending'
           END
       WHERE c.id = ?`,
      [contractId]
    );

    await conn.commit();
    res.status(201).json({ message: 'Payment recorded successfully' });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    if (err.code === 'ER_DUP_ENTRY') {
      res.status(400).json({ error: 'A payment has already been recorded for this invoice' });
    } else {
      res.status(500).json({ error: 'Failed to record payment' });
    }
  } finally {
    conn.release();
  }
});

// ----------------------------------------------------
// REACTIVATE CONTRACT ENDPOINT
// ----------------------------------------------------
// PATCH /api/contracts/:id/reactivate
// Reopens a closed contract (is_closed_yn = 'N', is_active_yn = 'Y').
// Terminated contracts cannot be reactivated.
app.patch('/api/contracts/:id/reactivate', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      "SELECT id, is_closed_yn, terminated_yn, is_active_yn FROM contracts WHERE id = ?",
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    const c = rows[0];
    if (c.terminated_yn === 'Y') {
      return res.status(400).json({ error: 'Terminated contracts cannot be reactivated.' });
    }
    if (c.is_closed_yn === 'N' && c.is_active_yn === 'Y') {
      return res.status(400).json({ error: 'Contract is already active.' });
    }
    await pool.query(
      "UPDATE contracts SET is_closed_yn = 'N', is_active_yn = 'Y' WHERE id = ?",
      [id]
    );
    res.json({ message: 'Contract reactivated successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reactivate contract.' });
  }
});

// ----------------------------------------------------
// DOCUMENT UPLOAD ENDPOINTS
// ----------------------------------------------------

// Multer storage — saves to /uploads/<contractId>/<timestamp>-<originalname>
const UPLOADS_DIR = path.join(__dirname, '../uploads');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dest = path.join(UPLOADS_DIR, String(req.params.id));
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    // Sanitise original filename — keep extension, replace unsafe chars
    const ext  = path.extname(file.originalname).toLowerCase();
    const base = path.basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .substring(0, 80);
    cb(null, `${Date.now()}-${base}${ext}`);
  },
});

const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'image/gif',
  'text/plain',
]);

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB cap
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type not allowed: ${file.mimetype}`));
    }
  },
});

// GET  /api/contracts/:id/documents — list all documents for a contract
app.get('/api/contracts/:id/documents', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      `SELECT doc_id, contract_id, doc_name, doc_type, file_size, mime_type,
              uploaded_by, uploaded_at
       FROM contract_documents
       WHERE contract_id = ?
       ORDER BY uploaded_at DESC`,
      [id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to retrieve documents.' });
  }
});

// POST /api/contracts/:id/documents — upload a document
app.post('/api/contracts/:id/documents', (req, res, next) => {
  upload.single('document')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File is too large. Maximum size is 20 MB.' });
      }
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }
    next();
  });
}, async (req, res) => {
  const { id } = req.params;

  if (!req.file) {
    return res.status(400).json({ error: 'No file received. Please attach a file.' });
  }

  const { doc_type } = req.body;
  // file_path stored relative to project root so it's portable
  const relativePath = path.relative(
    path.join(__dirname, '..'),
    req.file.path
  ).replace(/\\/g, '/');

  try {
    const [contracts] = await pool.query('SELECT id FROM contracts WHERE id = ?', [id]);
    if (contracts.length === 0) {
      fs.unlink(req.file.path, () => {});
      return res.status(404).json({ error: 'Contract not found.' });
    }
    const [result] = await pool.query(
      `INSERT INTO contract_documents
         (contract_id, doc_name, doc_type, file_path, file_size, mime_type, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.file.originalname,
        doc_type || 'Other',
        relativePath,
        req.file.size,
        req.file.mimetype,
        req.user?.full_name || req.user?.username || 'System',
      ]
    );
    res.status(201).json({
      message: 'Document uploaded successfully.',
      doc_id: result.insertId,
      doc_name: req.file.originalname,
      file_size: req.file.size,
    });
  } catch (err) {
    // Clean up the saved file if DB insert fails
    fs.unlink(req.file.path, () => {});
    console.error(err);
    res.status(500).json({ error: 'Failed to save document record.' });
  }
});

// GET /api/documents/:doc_id/download — download a document
// Accepts token via Authorization header OR ?token= query param
// (query param needed because browser <a href> can't send headers)
app.get('/api/documents/:doc_id/download', async (req, res) => {
  // Manually verify token for this endpoint (supports ?token= fallback)
  const tokenFromQuery = req.query.token;
  if (tokenFromQuery) {
    try {
      const decoded = jwt.verify(tokenFromQuery, JWT_SECRET);
      req.user = decoded;
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }
  }
  // If token came via header it was already verified by requireAuth middleware
  // but this route is mounted after app.use('/api', requireAuth) so it's covered
  const { doc_id } = req.params;
  try {
    const [rows] = await pool.query(
      "SELECT doc_name, file_path, mime_type FROM contract_documents WHERE doc_id = ?",
      [doc_id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const doc = rows[0];
    const absPath = path.join(__dirname, '..', doc.file_path);
    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ error: 'File not found on server.' });
    }
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.doc_name)}"`);
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.sendFile(absPath);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to download document.' });
  }
});

// DELETE /api/documents/:doc_id — delete a document record + file
app.delete('/api/documents/:doc_id', async (req, res) => {
  const { doc_id } = req.params;
  try {
    const [rows] = await pool.query(
      "SELECT file_path FROM contract_documents WHERE doc_id = ?",
      [doc_id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const absPath = path.join(__dirname, '..', rows[0].file_path);
    await pool.query("DELETE FROM contract_documents WHERE doc_id = ?", [doc_id]);
    // Remove file from disk (best-effort)
    fs.unlink(absPath, () => {});
    res.json({ message: 'Document deleted successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete document.' });
  }
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
