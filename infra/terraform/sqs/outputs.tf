# Copied into helm/checkout-lab/values.yaml (aws.queueUrl).
output "queue_url" {
  value = aws_sqs_queue.orders.url
}

output "queue_arn" {
  value = aws_sqs_queue.orders.arn
}
