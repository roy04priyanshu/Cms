const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'nhpc_cms',
};

const fields = [
  ['bg_validity_date', 'DATE DEFAULT NULL AFTER pbg_acc_date'],
  ['bg_extended', "CHAR(1) NOT NULL DEFAULT 'N' AFTER bg_validity_date"],
  ['nda_required', "CHAR(1) NOT NULL DEFAULT 'N' AFTER bg_extended"],
  ['nda_submitted', "CHAR(1) NOT NULL DEFAULT 'N' AFTER nda_required"],
  ['renewal_pending', "CHAR(1) NOT NULL DEFAULT 'N' AFTER nda_submitted"],
];

async function migrate() {
  const conn = await mysql.createConnection(config);
  try {
    for (const [name, definition] of fields) {
      const [rows] = await conn.query(
        `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'contract_pbg' AND column_name = ?`,
        [name]
      );
      if (!rows.length) {
        await conn.query(`ALTER TABLE contract_pbg ADD COLUMN ${name} ${definition}`);
        console.log(`Added ${name}`);
      }
    }
    console.log('PBG schema is up to date.');
  } finally {
    await conn.end();
  }
}

migrate().catch(err => { console.error('Migration failed:', err.message); process.exitCode = 1; });
