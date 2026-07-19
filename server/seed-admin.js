/**
 * seed-admin.js
 * One-shot script: creates the users table if it doesn't exist,
 * then inserts (or updates) the default admin account.
 *
 * Run once:  node server/seed-admin.js
 */

const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'Admin@1234';   // change after first login
const ADMIN_FULLNAME = 'System Administrator';
const ADMIN_ROLE     = 'admin';

(async () => {
  const conn = await mysql.createConnection({
    host:     process.env.DB_HOST || '127.0.0.1',
    user:     process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'nhpc_cms',
    port:     parseInt(process.env.DB_PORT || '3306'),
  });

  try {
    // 1. Ensure users table exists
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS \`users\` (
        \`user_id\`       INT          NOT NULL AUTO_INCREMENT,
        \`username\`      VARCHAR(100) NOT NULL,
        \`password_hash\` VARCHAR(255) NOT NULL,
        \`role\`          VARCHAR(50)  DEFAULT 'viewer',
        \`full_name\`     VARCHAR(150) DEFAULT NULL,
        \`status\`        VARCHAR(20)  DEFAULT 'active',
        PRIMARY KEY (\`user_id\`),
        UNIQUE KEY \`username\` (\`username\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    console.log('✓ users table ready');

    // 2. Hash password
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);

    // 3. Insert or update admin
    await conn.execute(`
      INSERT INTO \`users\` (username, password_hash, role, full_name, status)
      VALUES (?, ?, ?, ?, 'active')
      ON DUPLICATE KEY UPDATE
        password_hash = VALUES(password_hash),
        role          = VALUES(role),
        full_name     = VALUES(full_name),
        status        = 'active'
    `, [ADMIN_USERNAME, hash, ADMIN_ROLE, ADMIN_FULLNAME]);

    console.log(`✓ Admin user "${ADMIN_USERNAME}" created/updated successfully.`);
    console.log(`  Password: ${ADMIN_PASSWORD}  ← change this after first login`);
  } catch (err) {
    console.error('✗ Seed failed:', err.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
})();
