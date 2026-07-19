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

    const renameSQL = `ALTER TABLE contract_pbg CHANGE COLUMN pbg_validity_date bg_validity_date DATE DEFAULT NULL`;
    await connection.query(renameSQL);
    console.log('Renamed column to bg_validity_date!');

    console.log('Migration complete!');
  } catch (err) {
    console.error('Migration failed:', err);
  } finally {
    await connection.end();
  }
}

migrate();
