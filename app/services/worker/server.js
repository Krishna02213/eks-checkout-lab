const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
const http = require('node:http');
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
const { createPool, migrate } = require('../shared/database');
const config = { region: process.env.AWS_REGION || 'ap-south-1', maxAttempts: 3 };
const sqs = new SQSClient(config);
const sns = new SNSClient(config);
const pool = createPool();
const validId = value => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);
let stopping = false;
let ready = false;
let server;
const abort = new AbortController();

async function notify(message) {
  const event = JSON.parse(message.Body);
  if (!validId(event.orderId) || !validId(event.eventId) || !['order.paid', 'lab.notification_test'].includes(event.type)) throw new Error('InvalidOrderEvent');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`notify:${event.eventId}`]);
    const seen = await client.query('SELECT event_id FROM notification_receipts WHERE event_id = $1', [event.eventId]);
    if (!seen.rowCount) {
      const order = (await client.query('SELECT status, total FROM orders WHERE id = $1', [event.orderId])).rows[0];
      if (!order || (event.type === 'order.paid' && order.status !== 'paid')) throw new Error('OrderPaymentNotVerified');
      const test = event.type === 'lab.notification_test';
      const sent = await sns.send(new PublishCommand({
        TopicArn: process.env.ORDER_TOPIC_ARN,
        Subject: `${test ? 'LAB TEST' : 'Order paid'}: ${event.orderId}`,
        Message: JSON.stringify({ ...event, queueMessageId: message.MessageId, amountPaise: order.total,
          note: test ? 'Infrastructure notification test. This does not verify or complete payment.' : 'Payment verified.' }, null, 2),
      }));
      await client.query('INSERT INTO notification_receipts (event_id, order_id, sns_message_id) VALUES ($1, $2, $3)', [event.eventId, event.orderId, sent.MessageId]);
      console.log(JSON.stringify({ event: 'notification_sent', orderId: event.orderId, eventType: event.type, queueMessageId: message.MessageId, snsMessageId: sent.MessageId }));
    }
    await client.query('COMMIT');
    await sqs.send(new DeleteMessageCommand({ QueueUrl: process.env.ORDER_QUEUE_URL, ReceiptHandle: message.ReceiptHandle }));
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}

async function start() {
  if (!process.env.ORDER_QUEUE_URL || !process.env.ORDER_TOPIC_ARN) throw new Error('MissingQueueOrTopic');
  await migrate(pool, 'worker', async client => {
    await client.query(`CREATE TABLE IF NOT EXISTS notification_receipts (
      event_id TEXT PRIMARY KEY, order_id UUID NOT NULL, sns_message_id TEXT NOT NULL,
      notified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  });
  ready = true;
  server = http.createServer((req, res) => {
    res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: ready ? 'ok' : 'stopping' }));
  }).listen(Number(process.env.WORKER_PORT || 3003), process.env.HOST || '127.0.0.1');
  server.on('error', () => { console.error('Worker port unavailable.'); stopping = true; abort.abort(); });
  console.log(JSON.stringify({ event: 'worker_started' }));
  while (!stopping) {
    try {
      const batch = await sqs.send(new ReceiveMessageCommand({ QueueUrl: process.env.ORDER_QUEUE_URL, MaxNumberOfMessages: 1, WaitTimeSeconds: 20, VisibilityTimeout: 60 }), { abortSignal: abort.signal });
      for (const message of batch.Messages || []) {
        try { await notify(message); }
        catch (error) { console.error(JSON.stringify({ event: 'notification_failed', queueMessageId: message.MessageId, code: error.name, reason: error.message })); }
      }
    } catch (error) {
      if (stopping) break;
      console.error(JSON.stringify({ event: 'queue_receive_failed', code: error.name }));
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
}
function stop() { stopping = true; ready = false; abort.abort(); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);
start().catch(error => { console.error(JSON.stringify({ event: 'worker_startup_failed', code: error.name })); process.exitCode = 1; }).finally(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  sqs.destroy(); sns.destroy(); await pool.end();
});
