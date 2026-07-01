#!/bin/sh
set -e

echo "=== RegLife CS Starting ==="
echo "Waiting for database to be ready..."
MAX_RETRIES=30
RETRY_COUNT=0

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
  if node -e "
    const url = process.env.DATABASE_URL || '';
    const net = require('net');
    try {
      const u = new URL(url);
      const client = net.createConnection({ host: u.hostname, port: parseInt(u.port || '5432') }, () => {
        client.end();
        process.exit(0);
      });
      client.on('error', () => process.exit(1));
      client.setTimeout(2000, () => { client.destroy(); process.exit(1); });
    } catch(e) { process.exit(1); }
  " 2>/dev/null; then
    echo "Database server is reachable!"
    break
  fi
  RETRY_COUNT=$((RETRY_COUNT + 1))
  echo "Database not ready yet... retry $RETRY_COUNT/$MAX_RETRIES"
  sleep 2
done

echo "Running database setup..."
node -e "
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function run() {
  const url = process.env.DATABASE_URL || '';
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace('/', '');

  // Step 1: Ensure database exists (connect to 'postgres' default db)
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const adminClient = new Client({ connectionString: adminUrl.toString() });

  try {
    await adminClient.connect();
    const res = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = \$1', [dbName]
    );
    if (res.rowCount === 0) {
      console.log('Creating database: ' + dbName);
      await adminClient.query('CREATE DATABASE \"' + dbName + '\"');
      console.log('Database created!');
    } else {
      console.log('Database ' + dbName + ' already exists');
    }
  } catch(e) {
    console.error('DB creation error:', e.message);
  } finally {
    await adminClient.end();
  }

  // Step 2: Run migration SQL directly
  const appClient = new Client({ connectionString: url });
  // Surface Postgres NOTICEs (ex.: 'column already exists, skipping') pra deixar
  // claro se cada migration idempotente realmente alterou algo ou foi no-op.
  appClient.on('notice', (n) => console.log('   [pg] ' + (n && n.message ? n.message : n)));
  try {
    await appClient.connect();

    // Check if tables already exist
    const tableCheck = await appClient.query(
      \"SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'cs_members')\"
    );

    if (tableCheck.rows[0].exists) {
      console.log('Tables already exist, skipping migration');
    } else {
      console.log('Running initial migration...');
      const sqlPath = path.join(__dirname, 'prisma', 'migrations', '0001_init', 'migration.sql');
      const sql = fs.readFileSync(sqlPath, 'utf8');
      await appClient.query(sql);
      console.log('Migration completed successfully!');

      // Also record it in prisma migrations table so prisma knows
      await appClient.query('CREATE TABLE IF NOT EXISTS \"_prisma_migrations\" (\"id\" VARCHAR(36) NOT NULL, \"checksum\" VARCHAR(64) NOT NULL, \"finished_at\" TIMESTAMPTZ, \"migration_name\" VARCHAR(255) NOT NULL, \"logs\" TEXT, \"rolled_back_at\" TIMESTAMPTZ, \"started_at\" TIMESTAMPTZ NOT NULL DEFAULT now(), \"applied_steps_count\" INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (\"id\"))').catch(() => {});
      await appClient.query(\"INSERT INTO \\\"_prisma_migrations\\\" (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (gen_random_uuid(), 'manual', now(), '0001_init', 1)\").catch(() => {});
    }

    // Step 3: Run incremental migrations (idempotent — safe to run every boot).
    // Le todos os diretorios em prisma/migrations em ordem alfabetica e aplica
    // o migration.sql de cada um (exceto 0001_init, que ja foi tratado acima).
    // Toda migration nova precisa usar CREATE TABLE IF NOT EXISTS / CREATE INDEX
    // IF NOT EXISTS / ALTER TABLE ... ADD COLUMN IF NOT EXISTS para ser segura
    // de rodar a cada boot.
    const migrationsDir = path.join(__dirname, 'prisma', 'migrations');
    const allDirs = fs.readdirSync(migrationsDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name !== '0001_init')
      .map(d => d.name)
      .sort();
    console.log('=== Aplicando ' + allDirs.length + ' migration(s) incremental(is) ===');
    let okCount = 0, errCount = 0;
    for (const name of allDirs) {
      const file = path.join(migrationsDir, name, 'migration.sql');
      if (!fs.existsSync(file)) {
        console.warn('[migration] ' + name + ' -> SKIP (sem migration.sql)');
        continue;
      }
      try {
        const sql = fs.readFileSync(file, 'utf8');
        console.log('[migration] ' + name + ' -> rodando...');
        await appClient.query(sql);
        console.log('[migration] ' + name + ' -> OK');
        okCount++;
      } catch(e) {
        console.error('[migration] ' + name + ' -> ERRO: ' + e.message);
        if (e.detail) console.error('             detail: ' + e.detail);
        errCount++;
      }
    }
    console.log('=== Migrations: ' + okCount + ' OK, ' + errCount + ' erro(s) ===');
  } catch(e) {
    console.error('Migration error:', e.message);
    // Show the first part of the error for debugging
    if (e.detail) console.error('Detail:', e.detail);
  } finally {
    await appClient.end();
  }
}

run().catch(e => console.error('Setup failed:', e));
" || echo "WARNING: Database setup had issues"

echo "Starting application on port \${PORT:-3000}..."
exec node server.js
