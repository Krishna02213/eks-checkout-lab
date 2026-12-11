const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const config = { region: process.env.AWS_REGION || 'ap-south-1', maxAttempts: 3 };
// The SDK obtains temporary credentials from the pod's IAM role.
const s3 = new S3Client(config);
const sqs = new SQSClient(config);

async function uploadDocument(key, content, contentType) {
  await s3.send(new PutObjectCommand({ Bucket: process.env.DOCUMENTS_BUCKET, Key: key, Body: content, ContentType: contentType }));
}
async function downloadDocument(key) {
  const result = await s3.send(new GetObjectCommand({ Bucket: process.env.DOCUMENTS_BUCKET, Key: key }));
  return Buffer.from(await result.Body.transformToByteArray());
}

// Called by the fake test-mode payment endpoint inside the transaction that marks an order paid.
async function recordPaidEvent(client, orderId) {
  const result = await client.query('SELECT status, payment_id FROM orders WHERE id = $1', [orderId]);
  if (result.rows[0]?.status !== 'paid') throw new Error('Payment must be verified before recording a paid event');
  await client.query(`INSERT INTO order_events (order_id, payload)
    VALUES ($1::uuid, jsonb_build_object('type', 'order.paid', 'eventId', $2::text, 'orderId', $2::text, 'paymentId', $3::text))
    ON CONFLICT (order_id) DO NOTHING`, [orderId, orderId, result.rows[0].payment_id]);
}

function startEventRelay(pool) {
  if (!process.env.ORDER_QUEUE_URL) return () => {};
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query('SELECT order_id, payload FROM order_events WHERE published_at IS NULL ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 5');
      for (const row of result.rows) {
        const sent = await sqs.send(new SendMessageCommand({ QueueUrl: process.env.ORDER_QUEUE_URL, MessageBody: JSON.stringify(row.payload) }));
        await client.query('UPDATE order_events SET published_at = NOW(), queue_message_id = $2 WHERE order_id = $1', [row.order_id, sent.MessageId]);
        console.log(JSON.stringify({ event: 'order_event_queued', orderId: row.order_id, queueMessageId: sent.MessageId }));
      }
      await client.query('COMMIT');
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => {});
      console.error(JSON.stringify({ event: 'order_event_publish_error', code: error.name }));
    } finally { client?.release(); busy = false; }
  }, 2000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { uploadDocument, downloadDocument, recordPaidEvent, startEventRelay };
