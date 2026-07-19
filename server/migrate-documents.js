/**
 * migrate-documents.js
 * Creates the contract_documents table and the uploads directory.
 * Run once: node server/migrate-documents.js
 */
const mysql = require('mysql2/promise');
const path  = require('path');
const fs    = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

(async () => {
  const conn = await mysql.createConnection({
    host:     process.env.DB_HOST,
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port:     parseInt(process.env.DB_PORT || 3306),
  });

  try {
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS \`contract_documents\` (
        \`doc_id\`      INT          NOT NULL AUTO_INCREMENT,
        \`contract_id\` INT          NOT NULL,
        \`doc_name\`    VARCHAR(255) NOT NULL,
        \`doc_type\`    VARCHAR(100) DEFAULT NULL,
        \`file_path\`   VARCHAR(500) NOT NULL,
        \`file_size\`   INT          DEFAULT NULL,
        \`mime_type\`   VARCHAR(100) DEFAULT NULL,
        \`uploaded_by\` VARCHAR(150) DEFAULT NULL,
        \`uploaded_at\` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`doc_id\`),
        KEY \`contract_id\` (\`contract_id\`),
        CONSTRAINT \`contract_documents_ibfk_1\`
          FOREIGN KEY (\`contract_id\`) REFERENCES \`contracts\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    console.log('✓ contract_documents table ready.');

    // Ensure uploads directory exists
    const uploadsDir = path.join(__dirname, '../uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
      console.log('✓ uploads/ directory created.');
    } else {
      console.log('✓ uploads/ directory already exists.');
    }
  } catch (e) {
    console.error('✗ Migration failed:', e.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
})();
