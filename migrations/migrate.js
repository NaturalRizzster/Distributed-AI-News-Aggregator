const fs = require('fs');
const path = require('path');
const { pool, closePool } = require('../src/config/database');

const MIGRATIONS_DIR = __dirname;

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function getAppliedMigrations(client) {
  const { rows } = await client.query(
    'SELECT filename FROM schema_migrations ORDER BY filename ASC'
  );
  return new Set(rows.map((row) => row.filename));
}

async function runMigrations() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);
    const applied = await getAppliedMigrations(client);

    let appliedCount = 0;

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[migrate] Skipping already applied migration: ${file}`);
        continue;
      }

      const sqlPath = path.join(MIGRATIONS_DIR, file);
      const sql = fs.readFileSync(sqlPath, 'utf8');

      console.log(`[migrate] Applying migration: ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        appliedCount += 1;
        console.log(`[migrate] Applied migration: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    if (appliedCount === 0) {
      console.log('[migrate] Database schema is already up to date.');
    } else {
      console.log(`[migrate] Successfully applied ${appliedCount} migration(s).`);
    }
  } finally {
    client.release();
    await closePool();
  }
}

if (require.main === module) {
  runMigrations().catch((err) => {
    console.error('[migrate] Migration failed:', err.message);
    process.exit(1);
  });
}

module.exports = { runMigrations };
