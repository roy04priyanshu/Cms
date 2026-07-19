const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

// Configuration - matches server.js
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

    // Add pbg_validity_date to contract_pbg
    const alterTableSQL = `
      ALTER TABLE contract_pbg 
      ADD COLUMN pbg_validity_date DATE DEFAULT NULL
      AFTER pbg_acc_date
    `;

    await connection.query(alterTableSQL);
    console.log('Added pbg_validity_date to contract_pbg successfully!');

    console.log('Migration complete!');
  } catch (err) {
    if (err.code === 'ER_DUP_FIELDNAME') {
      console.log('pbg_validity_date column already exists, skipping migration');
    } else {
      console.error('Migration failed:', err);
    }
  } finally {
    await connection.end();
  }
}

migrate();
