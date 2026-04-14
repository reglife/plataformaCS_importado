#!/bin/sh
set -e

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
    echo "Database is reachable!"
    break
  fi
  RETRY_COUNT=$((RETRY_COUNT + 1))
  echo "Database not ready yet... retry $RETRY_COUNT/$MAX_RETRIES"
  sleep 2
done

echo "Running database migrations..."
node node_modules/prisma/build/index.js migrate deploy || echo "WARNING: Migration failed, continuing anyway..."

echo "Starting application..."
exec node server.js
