const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

function createPool() {
  const ssl = process.env.POSTGRES_SSL === 'true' ? {
    rejectUnauthorized: true,
    ca: fs.readFileSync(process.env.POSTGRES_CA_FILE || path.resolve(__dirname, '../../certificates/rds-global-bundle.pem'), 'utf8'),
  } : undefined;
  const pool = new Pool({
    host: process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT || 5432),
    user: process.env.POSTGRES_USER || 'checkout_lab',
    database: process.env.POSTGRES_DB || 'checkout_lab',
    password: process.env.POSTGRES_PASSWORD,
    ssl, max: 5, connectionTimeoutMillis: 5000,
  });
  pool.on('error', () => console.error(JSON.stringify({ event: 'database_connection_error' })));
  return pool;
}

// Multiple replicas may start together. Serialize schema creation in PostgreSQL.
async function migrate(pool, name, run) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`schema:${name}`]);
    await run(client);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

module.exports = { createPool, migrate };
