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

echo "Ensuring database exists..."
node -e "
  const { Client } = require('pg');
  const url = process.env.DATABASE_URL || '';
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace('/', '');

  // Connect to default 'postgres' database to create our DB
  parsed.pathname = '/postgres';
  const client = new Client({ connectionString: parsed.toString() });

  async function run() {
    try {
      await client.connect();
      const res = await client.query(
        \"SELECT 1 FROM pg_database WHERE datname = \$1\", [dbName]
      );
      if (res.rowCount === 0) {
        console.log('Creating database: ' + dbName);
        await client.query('CREATE DATABASE \"' + dbName + '\"');
        console.log('Database created!');
      } else {
        console.log('Database ' + dbName + ' already exists');
      }
    } catch(e) {
      console.error('DB creation error (may already exist):', e.message);
    } finally {
      await client.end();
    }
  }
  run();
" || echo "WARNING: Could not ensure database exists"

echo "Running database migrations..."
node node_modules/prisma/build/index.js migrate deploy || echo "WARNING: Migration failed, continuing anyway..."

echo "Starting application on port ${PORT:-3000}..."
exec node server.js
