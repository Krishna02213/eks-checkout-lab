locals {
  lab_name = "checkout-lab"
}

# SQS queue: Order puts order.paid events here; the worker reads them.
resource "aws_sqs_queue" "orders" {
  name = "${local.lab_name}-orders"
  # A message being processed is hidden from other readers for 60s.
  visibility_timeout_seconds = 60
  # Long polling: wait up to 20s for messages (fewer empty calls).
  receive_wait_time_seconds = 20
  # Keep unread messages for 1 day; encrypt them.
  message_retention_seconds = 86400
  sqs_managed_sse_enabled   = true
}
