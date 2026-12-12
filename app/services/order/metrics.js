// Prometheus metrics for the Order Service, served at GET /metrics (pod port only; the
// public ingress sends /metrics to the website, not here). Grafana Alloy scrapes it
// (pod annotations in the Helm chart) and ships it to Grafana Cloud.
//
// Counters count events seen by THIS pod since it started: sum them over pods with
// sum(increase(...)). Gauges are read from PostgreSQL on every scrape, so every pod reports
// the same value: use max(...) in dashboards.
const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register, prefix: 'checkout_order_' });

const ordersCreated = new client.Counter({
  name: 'checkout_orders_created_total',
  help: 'New orders created (replays of the same checkout are not counted).',
  registers: [register],
});
const payments = new client.Counter({
  name: 'checkout_payments_total',
  help: 'Payment attempts by result (success or failure).',
  labelNames: ['result'],
  registers: [register],
});
// Start both series at 0 so rate() and alerts work before the first payment.
payments.inc({ result: 'success' }, 0);
payments.inc({ result: 'failure' }, 0);

function registerDatabaseGauges(pool) {
  // Business totals for "today" (midnight to now, India time).
  new client.Gauge({
    name: 'checkout_orders_today',
    help: 'Orders created today (Asia/Kolkata), by status (pending or paid).',
    labelNames: ['status'],
    registers: [register],
    async collect() {
      const { rows } = await pool.query(`SELECT status, COUNT(*)::int AS n FROM orders
        WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
        GROUP BY status`);
      this.reset();
      for (const status of ['pending', 'paid']) this.set({ status }, rows.find(r => r.status === status)?.n || 0);
    },
  });
  // "Active users": distinct carts changed (item added/updated/removed or checkout) in the last 15 minutes.
  new client.Gauge({
    name: 'checkout_active_users',
    help: 'Distinct carts active in the last 15 minutes.',
    registers: [register],
    async collect() {
      const { rows } = await pool.query(`SELECT CASE WHEN to_regclass('public.carts') IS NULL THEN 0
        ELSE (SELECT COUNT(*)::int FROM carts WHERE updated_at > NOW() - INTERVAL '15 minutes') END AS n`);
      this.set(rows[0].n);
    },
  });
}

module.exports = { register, ordersCreated, payments, registerDatabaseGauges };
