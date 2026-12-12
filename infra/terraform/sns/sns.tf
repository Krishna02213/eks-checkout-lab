# Email that receives the SNS 'Order paid' messages; set in an ignored .tfvars file (sns/local.auto.tfvars).
variable "notification_email" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Email that must confirm the SNS subscription; keep it in an ignored tfvars file."
}

locals {
  lab_name = "checkout-lab"
}

# KMS encryption key for the SNS topic; rotated automatically.
resource "aws_kms_key" "notifications" {
  description             = "Encrypt checkout lab SNS notifications"
  enable_key_rotation     = true
  deletion_window_in_days = 7
}

# SNS topic: the worker publishes 'Order paid' here; SNS emails the subscribers.
resource "aws_sns_topic" "orders" {
  name              = "${local.lab_name}-orders"
  kms_master_key_id = aws_kms_key.notifications.arn
}

# Email subscription, created only if notification_email is set. AWS sends a confirmation link first.
resource "aws_sns_topic_subscription" "email" {
  for_each  = nonsensitive(var.notification_email != "") ? toset(["demo"]) : toset([])
  topic_arn = aws_sns_topic.orders.arn
  protocol  = "email"
  endpoint  = var.notification_email
}
