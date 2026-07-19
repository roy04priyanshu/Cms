const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: parseInt(process.env.DB_PORT || 3306)
  });

  try {
    // Check if column already exists
    const [cols] = await conn.execute(
      "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'is_active_yn'",
      [process.env.DB_NAME]
    );

    if (cols.length === 0) {
      await conn.execute(
        "ALTER TABLE contracts ADD COLUMN is_active_yn CHAR(1) NOT NULL DEFAULT 'N' AFTER valid_upto"
      );
      console.log('✓ is_active_yn column added.');
    } else {
      console.log('✓ is_active_yn column already exists, skipping.');
    }

    // Any existing contract whose start_date is today or in the past
    // is considered already active — flip them automatically
    const [result] = await conn.execute(
      "UPDATE contracts SET is_active_yn = 'Y' WHERE is_active_yn = 'N' AND is_closed_yn = 'N' AND terminated_yn = 'N' AND start_date <= CURDATE()"
    );
    console.log(`✓ Marked ${result.affectedRows} existing contract(s) as active.`);
  } catch (e) {
    console.error('✗ Migration failed:', e.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
})();
