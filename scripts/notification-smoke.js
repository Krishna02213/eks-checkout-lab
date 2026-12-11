// Run in an Order pod with its IAM role to test the infrastructure without faking a payment.
const { randomUUID } = require('node:crypto');
const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');
const orderId = process.argv[2];
if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) throw new Error('Supply an existing order UUID');
const client = new SQSClient({ region: process.env.AWS_REGION || 'ap-south-1' });
client.send(new SendMessageCommand({
  QueueUrl: process.env.ORDER_QUEUE_URL,
  MessageBody: JSON.stringify({ type: 'lab.notification_test', eventId: randomUUID(), orderId }),
})).then(result => console.log(JSON.stringify({ event: 'notification_test_queued', orderId, queueMessageId: result.MessageId })))
  .catch(error => { console.error(error.name); process.exitCode = 1; })
  .finally(() => client.destroy());
