const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const dbConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'nhpc_cms',
  multipleStatements: true
};

async function migrate() {
  const connection = await mysql.createConnection(dbConfig);
  try {
    await connection.query('USE `nhpc_cms`');
    console.log('Database selected');

    const addColumnsSQL = `
      ALTER TABLE contract_pbg 
      ADD COLUMN bg_extended CHAR(1) DEFAULT 'N' AFTER bg_validity_date,
      ADD COLUMN nda_required CHAR(1) DEFAULT 'N' AFTER bg_extended,
      ADD COLUMN nda_submitted CHAR(1) DEFAULT 'N' AFTER nda_required,
      ADD COLUMN renewal_pending CHAR(1) DEFAULT 'N' AFTER nda_submitted
    `;
    await connection.query(addColumnsSQL);
    console.log('Added new columns: bg_extended, nda_required, nda_submitted, renewal_pending!');

    console.log('Migration complete!');
  } catch (err) {
    if (err.code === 'ER_DUP_FIELDNAME') {
      console.log('Columns already exist, skipping migration');
    } else {
      console.error('Migration failed:', err);
    }
  } finally {
    await connection.end();
  }
}

migrate();
